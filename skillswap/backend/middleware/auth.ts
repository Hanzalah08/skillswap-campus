import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import type { Request, Response, NextFunction } from 'express';
import { User } from '../config/db.ts';

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

export function getJwtSecret(): string {
  return process.env.JWT_SECRET?.trim() || EPHEMERAL_FALLBACK_SECRET;
}

export interface AuthUserPayload {
  userId: string;
  role: 'student' | 'admin';
  email: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUserPayload & {
    name: string;
    department: string;
    regNo: string;
    isBlocked: boolean;
  };
}

export function signAccessToken(payload: AuthUserPayload): string {
  return jwt.sign(payload, getJwtSecret(), { expiresIn: '7d' });
}

export function verifyToken(token: string): AuthUserPayload {
  return jwt.verify(token, getJwtSecret()) as AuthUserPayload;
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [
    `skillswap_session=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${7 * 24 * 60 * 60}`,
  ];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = ['skillswap_session=', 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    const token =
      authHeader && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : (req.cookies?.skillswap_session as string | undefined);

    if (!token) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }

    const decoded = verifyToken(token);
    const dbUser = await User.findById(decoded.userId).select('-passwordHash');
    if (!dbUser) {
      res.status(401).json({ error: 'Account not found.' });
      return;
    }
    if (dbUser.isBlocked) {
      res.status(403).json({ error: 'Your account has been suspended by an administrator.' });
      return;
    }

    req.user = {
      userId: String(dbUser._id),
      role: dbUser.role === 'admin' ? 'admin' : 'student',
      email: String(dbUser.email),
      name: String(dbUser.name),
      department: String(dbUser.department || ''),
      regNo: String(dbUser.regNo || ''),
      isBlocked: Boolean(dbUser.isBlocked),
    };
    next();
  } catch {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
  }
}

export function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.user || req.user.role !== 'admin') {
    res.status(403).json({ error: 'Administrator privileges required.' });
    return;
  }
  next();
}
