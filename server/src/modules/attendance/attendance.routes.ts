import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { currentUser } from '../../middleware/auth.js';
import { input, validate } from '../../middleware/validate.js';
import { Attendance, FULL_DAY_MINUTES } from '../../models/Attendance.js';
import { AppError } from '../../utils/AppError.js';
import { DATE_RE, MONTH_RE, addDays, monthRange, todayIn } from '../../utils/dates.js';
import { assertCanAccess, employeeFilter, visibleEmployeeIds } from '../../utils/scope.js';

export const attendanceRouter = Router();

/** GET /api/attendance/today — the caller's own record for today (or null). */
attendanceRouter.get('/today', async (req, res) => {
  const record = await Attendance.findOne({ employee: currentUser(req).id, date: todayIn(env.TIME_ZONE) });
  res.json({ record });
});

/**
 * POST /api/attendance/check-in
 * Uses the server clock, not the browser's, so employees cannot fake the time.
 */
attendanceRouter.post('/check-in', async (req, res) => {
  const employee = currentUser(req).id;
  const date = todayIn(env.TIME_ZONE);
  try {
    const record = await Attendance.create({ employee, date, checkIn: new Date() });
    res.status(201).json({ record });
  } catch (err) {
    // The unique (employee, date) index rejects a second check-in on the same day.
    if ((err as { code?: number }).code === 11000) throw AppError.conflict('You have already checked in today');
    throw err;
  }
});

/** POST /api/attendance/check-out — closes today's record and works out the hours. */
attendanceRouter.post('/check-out', async (req, res) => {
  const record = await Attendance.findOne({ employee: currentUser(req).id, date: todayIn(env.TIME_ZONE) });
  if (!record) throw AppError.badRequest('Please check in first');
  if (record.checkOut) throw AppError.conflict('You have already checked out today');

  record.checkOut = new Date();
  record.workMinutes = Math.round((record.checkOut.getTime() - record.checkIn.getTime()) / 60000);
  record.status = record.workMinutes >= FULL_DAY_MINUTES ? 'present' : 'half-day';
  await record.save();
  res.json({ record });
});

const listQuerySchema = z.object({
  from: z.string().regex(DATE_RE).optional(),
  to: z.string().regex(DATE_RE).optional(),
  employee: z.string().refine((v) => Types.ObjectId.isValid(v), 'Invalid employee').optional(),
});

/**
 * GET /api/attendance?from=&to=&employee=
 * Defaults to the last 30 days. Results are limited to employees the caller may see.
 */
attendanceRouter.get('/', validate(listQuerySchema, 'query'), async (req, res) => {
  const q = input<z.infer<typeof listQuerySchema>>(res, 'query');
  const caller = currentUser(req);
  const to = q.to ?? todayIn(env.TIME_ZONE);
  const from = q.from ?? addDays(to, -29);
  if (from > to) throw AppError.badRequest('"from" must be before "to"');

  let filter: Record<string, unknown>;
  if (q.employee) {
    await assertCanAccess(caller, q.employee);
    filter = { employee: q.employee };
  } else {
    filter = employeeFilter(await visibleEmployeeIds(caller));
  }

  const records = await Attendance.find({ ...filter, date: { $gte: from, $lte: to } })
    .populate('employee', 'name employeeCode')
    .sort({ date: -1, checkIn: -1 })
    .limit(1000);
  res.json({ records, from, to });
});

/**
 * GET /api/attendance/summary?month=YYYY-MM
 * Per-employee totals for a month: full days, half days and hours worked.
 */
attendanceRouter.get(
  '/summary',
  validate(z.object({ month: z.string().regex(MONTH_RE, 'Use YYYY-MM') }), 'query'),
  async (req, res) => {
    const { month } = input<{ month: string }>(res, 'query');
    const { start, end } = monthRange(month);
    const filter = employeeFilter(await visibleEmployeeIds(currentUser(req)));

    const summary = await Attendance.aggregate([
      { $match: { ...filter, date: { $gte: start, $lte: end } } },
      {
        $group: {
          _id: '$employee',
          presentDays: { $sum: { $cond: [{ $eq: ['$status', 'present'] }, 1, 0] } },
          halfDays: { $sum: { $cond: [{ $eq: ['$status', 'half-day'] }, 1, 0] } },
          workMinutes: { $sum: '$workMinutes' },
        },
      },
      // Attach the employee's name and code for display.
      { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'employee' } },
      { $unwind: '$employee' },
      {
        $project: {
          _id: 0,
          employee: { _id: '$employee._id', name: '$employee.name', employeeCode: '$employee.employeeCode' },
          presentDays: 1,
          halfDays: 1,
          workMinutes: 1,
        },
      },
      { $sort: { 'employee.employeeCode': 1 } },
    ]);
    res.json({ month, summary });
  },
);
