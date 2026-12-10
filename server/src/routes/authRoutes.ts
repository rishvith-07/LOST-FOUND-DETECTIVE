import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { db } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  refreshSchema,
  registerSchema,
  resetPasswordSchema,
  updateProfileSchema,
  verifyEmailSchema,
} from '../schemas/authSchemas.js';
import { recordAuditLog } from '../services/auditService.js';
import {
  getUserProfileById,
  loginUser,
  logoutUser,
  refreshAuthSession,
  registerUser,
  requestPasswordReset,
  resetPasswordWithToken,
  verifyEmailToken,
} from '../services/authService.js';
import { AppError, asyncHandler } from '../utils/errors.js';

export const authRouter = Router();

authRouter.post(
  '/register',
  validateBody(registerSchema),
  asyncHandler(async (req, res) => {
    const result = await registerUser({ ...req.body, ipAddress: req.ip });
    res.status(201).json({ success: true, data: result });
  })
);

authRouter.post(
  '/login',
  validateBody(loginSchema),
  asyncHandler(async (req, res) => {
    const result = await loginUser({ ...req.body, ipAddress: req.ip });
    res.json({ success: true, data: result });
  })
);

authRouter.post(
  '/refresh',
  validateBody(refreshSchema),
  asyncHandler(async (req, res) => {
    const result = await refreshAuthSession(req.body.refreshToken);
    res.json({ success: true, data: result });
  })
);

authRouter.post(
  '/logout',
  requireAuth,
  asyncHandler(async (req, res) => {
    await logoutUser(req.user!.userId, req.body?.refreshToken);
    res.json({ success: true, message: 'Logged out successfully.' });
  })
);

authRouter.post(
  '/verify-email',
  validateBody(verifyEmailSchema),
  asyncHandler(async (req, res) => {
    await verifyEmailToken(req.body.token);
    res.json({ success: true, message: 'Email verified successfully.' });
  })
);

authRouter.post(
  '/forgot-password',
  validateBody(forgotPasswordSchema),
  asyncHandler(async (req, res) => {
    const result = await requestPasswordReset(req.body.email);
    res.json({ success: true, data: result });
  })
);

authRouter.post(
  '/reset-password',
  validateBody(resetPasswordSchema),
  asyncHandler(async (req, res) => {
    await resetPasswordWithToken(req.body.token, req.body.password);
    res.json({ success: true, message: 'Password has been reset successfully.' });
  })
);

authRouter.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const profile = await getUserProfileById(req.user!.userId);
    res.json({ success: true, data: { user: profile } });
  })
);

authRouter.put(
  '/profile',
  requireAuth,
  validateBody(updateProfileSchema),
  asyncHandler(async (req, res) => {
    const updates = req.body;
    await db.query(
      `UPDATE profiles
       SET full_name = COALESCE($1, full_name),
           phone = COALESCE($2, phone),
           organization = COALESCE($3, organization),
           department = COALESCE($4, department),
           bio = COALESCE($5, bio),
           preferred_contact_method = COALESCE($6, preferred_contact_method),
           updated_at = NOW()
       WHERE user_id = $7`,
      [
        updates.fullName ?? null,
        updates.phone === undefined ? null : updates.phone,
        updates.organization ?? null,
        updates.department === undefined ? null : updates.department,
        updates.bio === undefined ? null : updates.bio,
        updates.preferredContactMethod ?? null,
        req.user!.userId,
      ]
    );

    const updated = await getUserProfileById(req.user!.userId);
    await recordAuditLog({
      actorUserId: req.user!.userId,
      actorRole: req.user!.role,
      action: 'PROFILE_UPDATED',
      resourceType: 'profiles',
      resourceId: req.user!.userId,
    });

    res.json({ success: true, data: { user: updated } });
  })
);

authRouter.put(
  '/change-password',
  requireAuth,
  validateBody(changePasswordSchema),
  asyncHandler(async (req, res) => {
    const userRow = await db.query<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = $1', [
      req.user!.userId,
    ]);
    const valid = await bcrypt.compare(req.body.currentPassword, userRow.rows[0].password_hash);
    if (!valid) {
      throw new AppError('Current password is incorrect.', 400, 'INVALID_CURRENT_PASSWORD');
    }

    const newHash = await bcrypt.hash(req.body.newPassword, 10);
    await db.query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2', [
      newHash,
      req.user!.userId,
    ]);

    await recordAuditLog({
      actorUserId: req.user!.userId,
      actorRole: req.user!.role,
      action: 'PASSWORD_CHANGED',
      resourceType: 'users',
      resourceId: req.user!.userId,
    });

    res.json({ success: true, message: 'Password updated successfully.' });
  })
);

authRouter.delete(
  '/account',
  requireAuth,
  asyncHandler(async (req, res) => {
    const anonymizedEmail = `deleted-${req.user!.userId}@redacted.local`;
    await db.transaction(async (tx) => {
      await tx.query(
        `UPDATE users
         SET deleted_at = NOW(), is_active = FALSE, email = $1, updated_at = NOW()
         WHERE id = $2`,
        [anonymizedEmail, req.user!.userId]
      );
      await tx.query(
        `UPDATE profiles SET full_name = 'Deleted User', phone = NULL, bio = NULL, updated_at = NOW() WHERE user_id = $1`,
        [req.user!.userId]
      );
      await tx.query('UPDATE user_tokens SET revoked_at = NOW() WHERE user_id = $1', [req.user!.userId]);
    });

    await recordAuditLog({
      actorUserId: req.user!.userId,
      actorRole: req.user!.role,
      action: 'ACCOUNT_DELETED',
      resourceType: 'users',
      resourceId: req.user!.userId,
    });

    res.json({ success: true, message: 'Account deleted and personal data anonymized.' });
  })
);
