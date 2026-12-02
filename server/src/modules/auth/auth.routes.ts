import { Router, type CookieOptions, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { env, isProduction } from '../../config/env.js';
import { authenticate, currentUser } from '../../middleware/auth.js';
import { input, validate } from '../../middleware/validate.js';
import { User } from '../../models/User.js';
import { AppError } from '../../utils/AppError.js';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from '../../utils/jwt.js';

export const authRouter = Router();

const REFRESH_COOKIE = 'hrms_refresh';

/** The refresh cookie is httpOnly (no JS access) and only sent to /api/auth. */
const refreshCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: isProduction, // HTTPS only in production
  sameSite: isProduction ? 'none' : 'lax', // 'none' lets a frontend on another domain (e.g. Vercel) send it
  path: '/api/auth',
  maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
};

/** Max 10 login attempts per IP every 15 minutes, to slow down password guessing. */
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.NODE_ENV === 'test' ? 1000 : 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Too many login attempts. Please try again in 15 minutes.' },
});

/** Sets a fresh refresh cookie and returns a new access token + profile. */
const issueSession = async (res: Response, userId: string) => {
  const user = await User.findById(userId).populate('department', 'name').populate('manager', 'name email');
  if (!user) throw AppError.unauthorized();
  res.cookie(REFRESH_COOKIE, signRefreshToken(String(user._id), user.tokenVersion), refreshCookieOptions);
  return { accessToken: signAccessToken({ sub: String(user._id), role: user.role }), user };
};

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  password: z.string().min(1, 'Password is required'),
});

/** POST /api/auth/login */
authRouter.post('/login', loginLimiter, validate(loginSchema), async (_req, res) => {
  const { email, password } = input<z.infer<typeof loginSchema>>(res);

  // The password field has select:false, so ask for it explicitly here.
  const user = await User.findOne({ email }).select('+password');

  // Same message for "no such user" and "wrong password", so attackers cannot
  // find out which emails exist.
  if (!user || !(await user.comparePassword(password))) throw AppError.unauthorized('Invalid email or password');
  if (user.status !== 'active') throw AppError.forbidden('Your account is deactivated. Please contact HR.');

  res.json(await issueSession(res, String(user._id)));
});

/**
 * POST /api/auth/refresh
 * Called by the frontend when the access token expires. The refresh token is
 * rotated (a new one is issued each time).
 */
authRouter.post('/refresh', async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE];
  if (!token) throw AppError.unauthorized();

  let payload;
  try {
    payload = verifyRefreshToken(token);
  } catch {
    throw AppError.unauthorized('Session expired, please log in again');
  }

  const user = await User.findById(payload.sub).select('status tokenVersion');
  // A version mismatch means the user logged out or changed their password after this token was issued.
  if (!user || user.status !== 'active' || user.tokenVersion !== payload.ver) {
    res.clearCookie(REFRESH_COOKIE, { ...refreshCookieOptions, maxAge: undefined });
    throw AppError.unauthorized('Session expired, please log in again');
  }

  res.json(await issueSession(res, String(user._id)));
});

/** POST /api/auth/logout — logs out on every device by bumping tokenVersion. */
authRouter.post('/logout', authenticate, async (req, res) => {
  await User.updateOne({ _id: currentUser(req).id }, { $inc: { tokenVersion: 1 } });
  res.clearCookie(REFRESH_COOKIE, { ...refreshCookieOptions, maxAge: undefined });
  res.status(204).end();
});

/** GET /api/auth/me — profile of the logged-in user. */
authRouter.get('/me', authenticate, async (req, res) => {
  const user = await User.findById(currentUser(req).id)
    .populate('department', 'name')
    .populate('manager', 'name email');
  if (!user) throw AppError.notFound('User');
  res.json({ user });
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z
    .string()
    .min(8, 'New password must be at least 8 characters')
    .regex(/[A-Za-z]/, 'New password must contain a letter')
    .regex(/\d/, 'New password must contain a number'),
});

/** PATCH /api/auth/password — change own password, then sign out other devices. */
authRouter.patch('/password', authenticate, validate(changePasswordSchema), async (req, res) => {
  const { currentPassword, newPassword } = input<z.infer<typeof changePasswordSchema>>(res);
  const user = await User.findById(currentUser(req).id).select('+password');
  if (!user || !(await user.comparePassword(currentPassword))) throw AppError.badRequest('Current password is incorrect');

  user.password = newPassword; // hashed by the pre-save hook
  user.tokenVersion += 1; // invalidate refresh tokens on other devices
  await user.save();

  // Keep this device signed in with a fresh session.
  res.json(await issueSession(res, String(user._id)));
});
