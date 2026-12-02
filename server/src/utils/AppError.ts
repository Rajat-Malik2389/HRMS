/**
 * An error we expect and want to show to the client (wrong password, not
 * found, no permission...). Anything that is NOT an AppError is treated as
 * an unexpected bug and returned as a generic 500 without leaking details.
 */
export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }

  static badRequest = (msg: string, details?: unknown) => new AppError(400, msg, details);
  static unauthorized = (msg = 'Please log in to continue') => new AppError(401, msg);
  static forbidden = (msg = 'You do not have permission to do this') => new AppError(403, msg);
  static notFound = (what = 'Resource') => new AppError(404, `${what} not found`);
  static conflict = (msg: string) => new AppError(409, msg);
}
