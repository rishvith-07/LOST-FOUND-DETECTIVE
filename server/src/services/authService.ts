import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { db } from '../db/database.js';
import type { UserRole } from '../middleware/auth.js';
import { AppError } from '../utils/errors.js';
import { recordAuditLog } from './auditService.js';
import { sendEmail } from './emailService.js';

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function generateRandomToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

function signAccessToken(user: { id: string; email: string; role: UserRole }): string {
  return jwt.sign(
    { sub: user.id, email: user.email, role: user.role, type: 'access' },
    env.jwtAccessSecret,
    { expiresIn: env.jwtAccessExpiresIn as jwt.SignOptions['expiresIn'] }
  );
}

function signRefreshToken(user: { id: string; email: string; role: UserRole }): string {
  return jwt.sign(
    { sub: user.id, email: user.email, role: user.role, type: 'refresh', jti: crypto.randomUUID() },
    env.jwtRefreshSecret,
    { expiresIn: env.jwtRefreshExpiresIn as jwt.SignOptions['expiresIn'] }
  );
}

export interface SafeUserDTO {
  id: string;
  email: string;
  role: UserRole;
  fullName: string;
  phone: string | null;
  organization: string;
  department: string | null;
  bio: string | null;
  preferredContactMethod: string;
  isEmailVerified: boolean;
  isSuspended: boolean;
  createdAt: string;
}

export async function getUserProfileById(userId: string): Promise<SafeUserDTO> {
  const res = await db.query<{
    id: string;
    email: string;
    role: UserRole;
    full_name: string;
    phone: string | null;
    organization: string;
    department: string | null;
    bio: string | null;
    preferred_contact_method: string;
    is_email_verified: boolean;
    is_suspended: boolean;
    created_at: string;
  }>(
    `SELECT u.id, u.email, r.name AS role, p.full_name, p.phone, p.organization,
            p.department, p.bio, p.preferred_contact_method, u.is_email_verified,
            u.is_suspended, u.created_at
     FROM users u
     JOIN roles r ON u.role_id = r.id
     JOIN profiles p ON p.user_id = u.id
     WHERE u.id = $1 AND u.deleted_at IS NULL`,
    [userId]
  );

  const row = res.rows[0];
  if (!row) {
    throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
  }

  return {
    id: row.id,
    email: row.email,
    role: row.role,
    fullName: row.full_name,
    phone: row.phone,
    organization: row.organization,
    department: row.department,
    bio: row.bio,
    preferredContactMethod: row.preferred_contact_method,
    isEmailVerified: row.is_email_verified,
    isSuspended: row.is_suspended,
    createdAt: row.created_at,
  };
}

export async function registerUser(input: {
  fullName: string;
  email: string;
  password: string;
  phone?: string;
  organization: string;
  department?: string;
  role: 'student' | 'finder';
  ipAddress?: string;
}) {
  const existing = await db.query<{ id: string }>('SELECT id FROM users WHERE email = $1', [input.email]);
  if (existing.rows.length > 0) {
    throw new AppError('An account with this email already exists.', 409, 'EMAIL_EXISTS');
  }

  // Strictly enforce public registration role restriction
  const assignedRole: 'student' | 'finder' = input.role === 'finder' ? 'finder' : 'student';
  const roleRes = await db.query<{ id: string }>('SELECT id FROM roles WHERE name = $1', [assignedRole]);
  const roleId = roleRes.rows[0]?.id;
  if (!roleId) {
    throw new AppError('System role configuration missing.', 500, 'ROLE_NOT_FOUND');
  }

  const passwordHash = await bcrypt.hash(input.password, 10);
  const rawVerifyToken = generateRandomToken();

  const createdUserId = await db.transaction(async (tx) => {
    const userInsert = await tx.query<{ id: string }>(
      `INSERT INTO users (role_id, email, password_hash, is_email_verified)
       VALUES ($1, $2, $3, FALSE)
       RETURNING id`,
      [roleId, input.email, passwordHash]
    );
    const userId = userInsert.rows[0].id;

    await tx.query(
      `INSERT INTO profiles (user_id, full_name, phone, organization, department)
       VALUES ($1, $2, $3, $4, $5)`,
      [userId, input.fullName, input.phone || null, input.organization, input.department || null]
    );

    await tx.query('INSERT INTO notification_preferences (user_id) VALUES ($1)', [userId]);

    await tx.query(
      `INSERT INTO user_tokens (user_id, token_type, token_hash, expires_at)
       VALUES ($1, 'email_verify', $2, NOW() + INTERVAL '24 hours')`,
      [userId, hashToken(rawVerifyToken)]
    );

    return userId;
  });

  const verifyUrl = `${env.appUrl}/verify-email?token=${rawVerifyToken}`;
  await sendEmail({
    to: input.email,
    subject: 'Verify your Lost & Found Detective account',
    text: `Welcome ${input.fullName}! Verify your email using this link: ${verifyUrl}`,
  });

  const accessToken = signAccessToken({ id: createdUserId, email: input.email, role: assignedRole });
  const refreshToken = signRefreshToken({ id: createdUserId, email: input.email, role: assignedRole });

  await db.query(
    `INSERT INTO user_tokens (user_id, token_type, token_hash, expires_at)
     VALUES ($1, 'refresh', $2, NOW() + INTERVAL '7 days')`,
    [createdUserId, hashToken(refreshToken)]
  );

  await recordAuditLog({
    actorUserId: createdUserId,
    actorRole: assignedRole,
    action: 'USER_REGISTERED',
    resourceType: 'users',
    resourceId: createdUserId,
    details: { organization: input.organization, role: assignedRole },
    ipAddress: input.ipAddress,
  });

  const user = await getUserProfileById(createdUserId);
  return {
    user,
    accessToken,
    refreshToken,
    ...(env.nodeEnv !== 'production' ? { verificationTokenPreview: rawVerifyToken } : {}),
  };
}

export async function loginUser(input: { email: string; password: string; ipAddress?: string }) {
  const res = await db.query<{
    id: string;
    email: string;
    password_hash: string;
    role: UserRole;
    is_active: boolean;
    is_suspended: boolean;
    deleted_at: string | null;
  }>(
    `SELECT u.id, u.email, u.password_hash, r.name AS role, u.is_active, u.is_suspended, u.deleted_at
     FROM users u
     JOIN roles r ON u.role_id = r.id
     WHERE u.email = $1`,
    [input.email]
  );

  const row = res.rows[0];
  if (!row || row.deleted_at) {
    throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
  }

  const matches = await bcrypt.compare(input.password, row.password_hash);
  if (!matches) {
    throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
  }

  if (!row.is_active) {
    throw new AppError('Account is deactivated.', 403, 'ACCOUNT_INACTIVE');
  }

  if (row.is_suspended) {
    throw new AppError('Account is suspended. Contact campus administration.', 403, 'ACCOUNT_SUSPENDED');
  }

  await db.query('UPDATE users SET last_login_at = NOW(), updated_at = NOW() WHERE id = $1', [row.id]);

  const accessToken = signAccessToken({ id: row.id, email: row.email, role: row.role });
  const refreshToken = signRefreshToken({ id: row.id, email: row.email, role: row.role });

  await db.query(
    `INSERT INTO user_tokens (user_id, token_type, token_hash, expires_at)
     VALUES ($1, 'refresh', $2, NOW() + INTERVAL '7 days')`,
    [row.id, hashToken(refreshToken)]
  );

  await recordAuditLog({
    actorUserId: row.id,
    actorRole: row.role,
    action: 'USER_LOGIN',
    resourceType: 'users',
    resourceId: row.id,
    ipAddress: input.ipAddress,
  });

  const user = await getUserProfileById(row.id);
  return { user, accessToken, refreshToken };
}

export async function refreshAuthSession(refreshToken: string) {
  let payload: { sub: string; email: string; role: UserRole; type: string };
  try {
    payload = jwt.verify(refreshToken, env.jwtRefreshSecret) as typeof payload;
  } catch {
    throw new AppError('Invalid or expired refresh token.', 401, 'INVALID_REFRESH_TOKEN');
  }

  if (payload.type !== 'refresh') {
    throw new AppError('Invalid token type.', 401, 'INVALID_REFRESH_TOKEN');
  }

  const tokenHash = hashToken(refreshToken);
  const tokenRes = await db.query<{ id: string; user_id: string }>(
    `SELECT id, user_id FROM user_tokens
     WHERE token_hash = $1 AND token_type = 'refresh'
       AND revoked_at IS NULL AND expires_at > NOW()`,
    [tokenHash]
  );

  const tokenRow = tokenRes.rows[0];
  if (!tokenRow) {
    throw new AppError('Refresh session has been revoked or expired.', 401, 'REFRESH_REVOKED');
  }

  // Rotate refresh token
  await db.query('UPDATE user_tokens SET revoked_at = NOW() WHERE id = $1', [tokenRow.id]);

  const user = await getUserProfileById(tokenRow.user_id);
  if (user.isSuspended) {
    throw new AppError('Account is suspended.', 403, 'ACCOUNT_SUSPENDED');
  }

  const newAccessToken = signAccessToken({ id: user.id, email: user.email, role: user.role });
  const newRefreshToken = signRefreshToken({ id: user.id, email: user.email, role: user.role });

  await db.query(
    `INSERT INTO user_tokens (user_id, token_type, token_hash, expires_at)
     VALUES ($1, 'refresh', $2, NOW() + INTERVAL '7 days')`,
    [user.id, hashToken(newRefreshToken)]
  );

  return { user, accessToken: newAccessToken, refreshToken: newRefreshToken };
}

export async function logoutUser(userId: string, refreshToken?: string): Promise<void> {
  if (refreshToken) {
    await db.query(
      `UPDATE user_tokens SET revoked_at = NOW()
       WHERE user_id = $1 AND token_hash = $2 AND token_type = 'refresh'`,
      [userId, hashToken(refreshToken)]
    );
  } else {
    await db.query(
      `UPDATE user_tokens SET revoked_at = NOW()
       WHERE user_id = $1 AND token_type = 'refresh' AND revoked_at IS NULL`,
      [userId]
    );
  }
}

export async function verifyEmailToken(rawToken: string): Promise<void> {
  const tokenHash = hashToken(rawToken);
  const res = await db.query<{ id: string; user_id: string }>(
    `SELECT id, user_id FROM user_tokens
     WHERE token_hash = $1 AND token_type = 'email_verify'
       AND used_at IS NULL AND revoked_at IS NULL AND expires_at > NOW()`,
    [tokenHash]
  );

  const row = res.rows[0];
  if (!row) {
    throw new AppError('Invalid or expired verification token.', 400, 'INVALID_VERIFY_TOKEN');
  }

  await db.transaction(async (tx) => {
    await tx.query('UPDATE users SET is_email_verified = TRUE, updated_at = NOW() WHERE id = $1', [row.user_id]);
    await tx.query('UPDATE user_tokens SET used_at = NOW() WHERE id = $1', [row.id]);
  });
}

export async function requestPasswordReset(email: string) {
  const res = await db.query<{ id: string; email: string }>('SELECT id, email FROM users WHERE email = $1 AND deleted_at IS NULL', [
    email,
  ]);

  if (res.rows.length === 0) {
    // Prevent email enumeration
    return { message: 'If an account with that email exists, a password reset link has been generated.' };
  }

  const user = res.rows[0];
  const rawToken = generateRandomToken();

  await db.query(
    `INSERT INTO user_tokens (user_id, token_type, token_hash, expires_at)
     VALUES ($1, 'password_reset', $2, NOW() + INTERVAL '1 hour')`,
    [user.id, hashToken(rawToken)]
  );

  const resetUrl = `${env.appUrl}/reset-password?token=${rawToken}`;
  await sendEmail({
    to: user.email,
    subject: 'Lost & Found Detective — Password Reset',
    text: `Reset your password using this link (valid for 1 hour): ${resetUrl}`,
  });

  return {
    message: 'If an account with that email exists, a password reset link has been generated.',
    ...(env.nodeEnv !== 'production' ? { resetTokenPreview: rawToken } : {}),
  };
}

export async function resetPasswordWithToken(rawToken: string, newPassword: string): Promise<void> {
  const tokenHash = hashToken(rawToken);
  const res = await db.query<{ id: string; user_id: string }>(
    `SELECT id, user_id FROM user_tokens
     WHERE token_hash = $1 AND token_type = 'password_reset'
       AND used_at IS NULL AND revoked_at IS NULL AND expires_at > NOW()`,
    [tokenHash]
  );

  const row = res.rows[0];
  if (!row) {
    throw new AppError('Invalid or expired password reset token.', 400, 'INVALID_RESET_TOKEN');
  }

  const passwordHash = await bcrypt.hash(newPassword, 10);

  await db.transaction(async (tx) => {
    await tx.query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2', [passwordHash, row.user_id]);
    await tx.query('UPDATE user_tokens SET used_at = NOW() WHERE id = $1', [row.id]);
    await tx.query("UPDATE user_tokens SET revoked_at = NOW() WHERE user_id = $1 AND token_type = 'refresh'", [
      row.user_id,
    ]);
  });

  await recordAuditLog({
    actorUserId: row.user_id,
    action: 'PASSWORD_RESET',
    resourceType: 'users',
    resourceId: row.user_id,
  });
}
