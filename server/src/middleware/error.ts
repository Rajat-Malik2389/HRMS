import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { isProduction } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

/** 404 for any /api route that does not exist. */
export const notFound = (req: Request, _res: Response, next: NextFunction) => {
  next(AppError.notFound(`Route ${req.method} ${req.originalUrl}`));
};

/**
 * The single place where errors become HTTP responses.
 * Express 5 forwards errors thrown in async handlers here automatically,
 * so handlers can simply `throw` instead of calling next(err).
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const errorHandler = (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  // Errors we threw on purpose.
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({ message: err.message, details: err.details });
  }

  // Duplicate value for a unique index, e.g. an email that already exists.
  if (typeof err === 'object' && err !== null && 'code' in err && err.code === 11000) {
    const field = Object.keys((err as { keyValue?: object }).keyValue ?? {})[0] ?? 'value';
    return res.status(409).json({ message: `This ${field} is already in use` });
  }

  // An invalid ObjectId in the URL, e.g. /employees/abc.
  if (err instanceof mongoose.Error.CastError) {
    return res.status(400).json({ message: `Invalid ${err.path}` });
  }

  // Schema rules (required, min, enum...) that Zod did not already catch.
  if (err instanceof mongoose.Error.ValidationError) {
    const first = Object.values(err.errors)[0];
    return res.status(400).json({ message: first?.message ?? 'Invalid data' });
  }

  // Anything else is a bug: log it, but never send stack traces to the client in production.
  console.error(err);
  return res.status(500).json({
    message: 'Something went wrong. Please try again.',
    ...(isProduction ? {} : { error: String(err) }),
  });
};
