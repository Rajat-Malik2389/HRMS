import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../config/env.js';
import type { Role } from '../models/User.js';

/**
 * Two-token login:
 *  - Access token  (15 min)  → sent in the Authorization header on every API call.
 *                              Kept in memory on the client, never in localStorage.
 *  - Refresh token (7 days)  → stored in an httpOnly cookie that JavaScript cannot
 *                              read, so an XSS bug cannot steal it. Used only to get
 *                              a new access token.
 */

export interface AccessPayload {
  sub: string; // user id
  role: Role;
}

export interface RefreshPayload {
  sub: string;
  ver: number; // must match user.tokenVersion, otherwise the token was revoked
}

export const signAccessToken = (payload: AccessPayload): string =>
  jwt.sign(payload, env.JWT_ACCESS_SECRET, { expiresIn: env.ACCESS_TOKEN_TTL as SignOptions['expiresIn'] });

/** `version` is the user's current tokenVersion (see the User model). */
export const signRefreshToken = (userId: string, version: number): string => {
  const payload: RefreshPayload = { sub: userId, ver: version };
  return jwt.sign(payload, env.JWT_REFRESH_SECRET, { expiresIn: `${env.REFRESH_TOKEN_TTL_DAYS}d` });
};

export const verifyAccessToken = (token: string): AccessPayload =>
  jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessPayload;

export const verifyRefreshToken = (token: string): RefreshPayload =>
  jwt.verify(token, env.JWT_REFRESH_SECRET) as RefreshPayload;
