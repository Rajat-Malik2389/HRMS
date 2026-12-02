import type { NextFunction, Request, Response } from 'express';
import { User, type Role } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { verifyAccessToken } from '../utils/jwt.js';

/**
 * Checks the "Authorization: Bearer <token>" header and sets `req.user`.
 *
 * We also look the user up in the database. This costs one small query per
 * request but means a deactivated employee loses access immediately, instead
 * of keeping it until their access token expires.
 */
export const authenticate = async (req: Request, _res: Response, next: NextFunction) => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) throw AppError.unauthorized();

  let payload;
  try {
    payload = verifyAccessToken(header.slice(7));
  } catch {
    // Expired or tampered token. The client reacts to 401 by calling /auth/refresh.
    throw AppError.unauthorized('Session expired, please log in again');
  }

  const user = await User.findById(payload.sub).select('role name status').lean();
  if (!user || user.status !== 'active') throw AppError.unauthorized('Account is not active');

  // Use the role from the database, not the token, in case it changed since login.
  req.user = { id: String(user._id), role: user.role, name: user.name };
  next();
};

/**
 * Allows the request only for the given roles. Use after `authenticate`.
 * Example: router.post('/', authorize('admin', 'hr'), createEmployee)
 */
export const authorize =
  (...roles: Role[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) throw AppError.unauthorized();
    if (!roles.includes(req.user.role)) throw AppError.forbidden();
    next();
  };

/** HR and admin can see and manage everyone in the company. */
export const isHrOrAdmin = (role: Role): boolean => role === 'admin' || role === 'hr';

/**
 * Returns the logged-in user inside a route that is behind `authenticate`.
 * Throws 401 if it is somehow missing, so handlers never deal with `undefined`.
 */
export const currentUser = (req: Request): NonNullable<Request['user']> => {
  if (!req.user) throw AppError.unauthorized();
  return req.user;
};
