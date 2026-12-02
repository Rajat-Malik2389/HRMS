import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env.js';
import { authenticate } from './middleware/auth.js';
import { errorHandler, notFound } from './middleware/error.js';
import { sanitize } from './middleware/sanitize.js';
import { attendanceRouter } from './modules/attendance/attendance.routes.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { dashboardRouter } from './modules/dashboard/dashboard.routes.js';
import { departmentsRouter } from './modules/departments/departments.routes.js';
import { employeesRouter } from './modules/employees/employees.routes.js';
import { leavesRouter } from './modules/leaves/leaves.routes.js';
import { payrollRouter } from './modules/payroll/payroll.routes.js';

/**
 * Builds the Express app without starting it. Tests import this directly
 * and call it with supertest, without opening a real port.
 */
export const createApp = () => {
  const app = express();

  // Needed behind a proxy (Render, Railway, Nginx) so rate limiting sees the real client IP.
  app.set('trust proxy', 1);

  // --- Security and parsing ---
  app.use(helmet()); // safe HTTP headers
  app.use(
    cors({
      origin: env.CLIENT_URL.split(',').map((o) => o.trim()), // only our frontend(s)
      credentials: true, // allow the refresh-token cookie
    }),
  );
  app.use(express.json({ limit: '100kb' })); // reject huge bodies
  app.use(cookieParser());
  app.use(sanitize); // strip MongoDB operators like $ne from input
  if (env.NODE_ENV === 'development') app.use(morgan('dev'));

  // --- Routes ---
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
  app.use('/api/auth', authRouter); // login/refresh are public; the rest check auth inside

  // Everything below requires a logged-in user.
  app.use('/api', authenticate);
  app.use('/api/dashboard', dashboardRouter);
  app.use('/api/employees', employeesRouter);
  app.use('/api/departments', departmentsRouter);
  app.use('/api/attendance', attendanceRouter);
  app.use('/api/leaves', leavesRouter);
  app.use('/api/payroll', payrollRouter);

  // --- Errors (must be last) ---
  app.use('/api', notFound);
  app.use(errorHandler);

  return app;
};
