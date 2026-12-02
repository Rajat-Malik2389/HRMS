import type { NextFunction, Request, Response } from 'express';

/**
 * Blocks NoSQL operator injection.
 *
 * Without this, a login body like { "email": { "$ne": "" } } could match any
 * user. We delete every key that starts with "$" or contains "." from the body,
 * params and query before they reach a handler.
 *
 * (Popular packages for this break on Express 5, where `req.query` is a
 * getter, so we clean the objects in place instead of replacing them.)
 */
const clean = (value: unknown): void => {
  if (!value || typeof value !== 'object') return;
  for (const key of Object.keys(value)) {
    if (key.startsWith('$') || key.includes('.')) {
      delete (value as Record<string, unknown>)[key];
    } else {
      clean((value as Record<string, unknown>)[key]);
    }
  }
};

export const sanitize = (req: Request, _res: Response, next: NextFunction) => {
  clean(req.body);
  clean(req.params);
  clean(req.query);
  next();
};
