import type { NextFunction, Request, Response } from 'express';
import type { z } from 'zod';
import { AppError } from '../utils/AppError.js';

type Part = 'body' | 'query' | 'params';

/**
 * Validates part of the request with a Zod schema before the handler runs.
 * Unknown fields are stripped, so a client cannot sneak in fields such as
 * `role: "admin"` that the schema does not allow.
 *
 * The parsed (and type-converted) value is stored on `res.locals[part]`,
 * because Express 5 makes `req.query` read-only.
 */
export const validate =
  (schema: z.ZodType, part: Part = 'body') =>
  (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req[part] ?? {});
    if (!result.success) {
      const details = result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
      throw AppError.badRequest(details[0]?.message ?? 'Invalid input', details);
    }
    res.locals[part] = result.data;
    next();
  };

/**
 * Reads the value that `validate()` already parsed and checked.
 * Example: const { email } = input<LoginInput>(res);
 */
export const input = <T = Record<string, unknown>>(res: Response, part: Part = 'body'): T => res.locals[part] as T;
