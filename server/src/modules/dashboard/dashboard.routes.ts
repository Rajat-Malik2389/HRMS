import { Router } from 'express';
import { env } from '../../config/env.js';
import { currentUser } from '../../middleware/auth.js';
import { Attendance } from '../../models/Attendance.js';
import { Leave } from '../../models/Leave.js';
import { User } from '../../models/User.js';
import { addDays, monthRange, todayIn } from '../../utils/dates.js';
import { employeeFilter, visibleEmployeeIds } from '../../utils/scope.js';

export const dashboardRouter = Router();

/**
 * GET /api/dashboard
 * One request returns everything the dashboard shows. The numbers cover:
 *  - admin/HR → the whole company
 *  - manager  → their team (including themselves)
 *  - employee → only themselves
 * The frontend decides which cards to show based on `scope`.
 */
dashboardRouter.get('/', async (req, res) => {
  const caller = currentUser(req);
  const today = todayIn(env.TIME_ZONE);
  const visible = await visibleEmployeeIds(caller);
  const byEmployee = employeeFilter(visible);
  const activeUsers = { status: 'active', ...(visible ? { _id: { $in: visible } } : {}) };
  const weekStart = addDays(today, -6);
  const { start: monthStart } = monthRange(today.slice(0, 7));

  // Pending approvals: everyone except me (HR/admin) or my direct reports (manager).
  const approvalScope =
    caller.role === 'manager'
      ? { employee: { $in: await User.find({ manager: caller.id }).distinct('_id') } }
      : { employee: { $ne: caller.id } };

  // Independent queries run in parallel.
  const [headcount, presentToday, onLeaveToday, pendingApprovals, trend, departments, me, myToday, myMonth, upcomingLeaves] =
    await Promise.all([
      User.countDocuments(activeUsers),
      Attendance.countDocuments({ ...byEmployee, date: today }),
      Leave.countDocuments({ ...byEmployee, status: 'approved', startDate: { $lte: today }, endDate: { $gte: today } }),
      caller.role === 'employee' ? Promise.resolve(0) : Leave.countDocuments({ ...approvalScope, status: 'pending' }),
      // Attendance per day for the last 7 days (for the chart).
      Attendance.aggregate<{ _id: string; present: number; halfDay: number }>([
        { $match: { ...byEmployee, date: { $gte: weekStart, $lte: today } } },
        {
          $group: {
            _id: '$date',
            present: { $sum: { $cond: [{ $eq: ['$status', 'present'] }, 1, 0] } },
            halfDay: { $sum: { $cond: [{ $eq: ['$status', 'half-day'] }, 1, 0] } },
          },
        },
      ]),
      // Headcount per department.
      User.aggregate<{ name: string; count: number }>([
        { $match: activeUsers },
        { $group: { _id: '$department', count: { $sum: 1 } } },
        { $lookup: { from: 'departments', localField: '_id', foreignField: '_id', as: 'dept' } },
        { $project: { _id: 0, count: 1, name: { $ifNull: [{ $first: '$dept.name' }, 'Unassigned'] } } },
        { $sort: { count: -1 } },
      ]),
      User.findById(caller.id).select('leaveBalance').lean(),
      Attendance.findOne({ employee: caller.id, date: today }).lean(),
      Attendance.countDocuments({ employee: caller.id, date: { $gte: monthStart, $lte: today } }),
      Leave.find({ ...byEmployee, status: 'approved', endDate: { $gte: today } })
        .populate('employee', 'name')
        .sort({ startDate: 1 })
        .limit(5)
        .lean(),
    ]);

  // Fill missing days with zeros so the chart always shows 7 bars.
  const trendMap = new Map(trend.map((t) => [t._id, t]));
  const attendanceTrend = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(weekStart, i);
    const t = trendMap.get(date);
    return { date, present: t?.present ?? 0, halfDay: t?.halfDay ?? 0 };
  });

  res.json({
    scope: visible === null ? 'company' : caller.role === 'manager' ? 'team' : 'self',
    today,
    stats: { headcount, presentToday, onLeaveToday, pendingApprovals },
    attendanceTrend,
    departments,
    upcomingLeaves,
    me: {
      leaveBalance: me?.leaveBalance,
      checkedIn: !!myToday,
      checkedOut: !!myToday?.checkOut,
      daysPresentThisMonth: myMonth,
    },
  });
});
