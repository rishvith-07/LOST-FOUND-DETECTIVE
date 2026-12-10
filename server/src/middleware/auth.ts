import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { db } from '../db/database.js';
import { AppError } from '../utils/errors.js';

export type UserRole = 'student' | 'finder' | 'admin' | 'super_admin';

export interface AuthenticatedUser {
  userId: string;
  email: string;
  role: UserRole;
  fullName: string;
  isEmailVerified: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

interface AccessTokenPayload {
  sub: string;
  email: string;
  role: UserRole;
  type: 'access';
}

export async function authenticateToken(token: string): Promise<AuthenticatedUser> {
  let decoded: AccessTokenPayload;
  try {
    decoded = jwt.verify(token, env.jwtAccessSecret) as AccessTokenPayload;
  } catch {
    throw new AppError('Invalid or expired access token.', 401, 'UNAUTHORIZED');
  }

  if (decoded.type !== 'access' || !decoded.sub) {
    throw new AppError('Invalid token payload.', 401, 'UNAUTHORIZED');
  }

  const res = await db.query<{
    id: string;
    email: string;
    role_name: UserRole;
    full_name: string;
    is_email_verified: boolean;
    is_active: boolean;
    is_suspended: boolean;
    deleted_at: string | null;
  }>(
    `SELECT u.id, u.email, r.name AS role_name, COALESCE(p.full_name, u.email) AS full_name,
            u.is_email_verified, u.is_active, u.is_suspended, u.deleted_at
     FROM users u
     JOIN roles r ON u.role_id = r.id
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE u.id = $1`,
    [decoded.sub]
  );

  const user = res.rows[0];
  if (!user || user.deleted_at || !user.is_active) {
    throw new AppError('Account is inactive or does not exist.', 401, 'ACCOUNT_INACTIVE');
  }

  if (user.is_suspended) {
    throw new AppError('Account has been suspended by an administrator.', 403, 'ACCOUNT_SUSPENDED');
  }

  return {
    userId: user.id,
    email: user.email,
    role: user.role_name,
    fullName: user.full_name,
    isEmailVerified: user.is_email_verified,
  };
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
    }
    const token = authHeader.slice(7).trim();
    req.user = await authenticateToken(token);
    next();
  } catch (err) {
    next(err);
  }
}

export async function optionalAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      req.user = await authenticateToken(token);
    }
    next();
  } catch {
    // Public routes ignore invalid/expired optional auth tokens
    next();
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError('Authentication required.', 401, 'UNAUTHORIZED'));
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      next(new AppError('You do not have permission to perform this action.', 403, 'FORBIDDEN'));
      return;
    }
    next();
  };
}
