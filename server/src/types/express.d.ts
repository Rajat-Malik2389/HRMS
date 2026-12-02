import type { Role } from '../models/User.js';

/**
 * Adds `req.user` to Express's Request type.
 * It is set by the `authenticate` middleware after the access token is verified.
 */
declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        role: Role;
        name: string;
      };
    }
  }
}

export {};
