import { Router } from 'express';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { authorize, currentUser } from '../../middleware/auth.js';
import { input, validate } from '../../middleware/validate.js';
import { LEAVE_STATUSES, LEAVE_TYPES, Leave } from '../../models/Leave.js';
import { User } from '../../models/User.js';
import { DATE_RE, todayIn } from '../../utils/dates.js';
import { applyForLeave, cancelLeave, decideLeave } from './leaves.service.js';

export const leavesRouter = Router();

const populate = [
  { path: 'employee', select: 'name employeeCode' },
  { path: 'decidedBy', select: 'name' },
];

const applySchema = z
  .object({
    type: z.enum(LEAVE_TYPES),
    startDate: z.string().regex(DATE_RE, 'Use YYYY-MM-DD'),
    endDate: z.string().regex(DATE_RE, 'Use YYYY-MM-DD'),
    reason: z.string().trim().min(3, 'Please add a short reason').max(500),
  })
  .refine((d) => d.startDate <= d.endDate, { message: 'End date must be on or after the start date', path: ['endDate'] })
  // Leave can be applied for today or later. Past dates go through HR.
  .refine((d) => d.startDate >= todayIn(env.TIME_ZONE), { message: 'Start date cannot be in the past', path: ['startDate'] });

/** POST /api/leaves — apply for leave. */
leavesRouter.post('/', validate(applySchema), async (req, res) => {
  const leave = await applyForLeave(currentUser(req).id, input<z.infer<typeof applySchema>>(res));
  res.status(201).json({ leave: await leave.populate(populate) });
});

/** GET /api/leaves/mine — the caller's own requests and remaining balance. */
leavesRouter.get('/mine', async (req, res) => {
  const id = currentUser(req).id;
  const [leaves, user] = await Promise.all([
    Leave.find({ employee: id }).populate(populate).sort({ startDate: -1 }).limit(200),
    User.findById(id).select('leaveBalance').lean(),
  ]);
  res.json({ leaves, balance: user?.leaveBalance });
});

/**
 * GET /api/leaves/approvals?status=pending
 * Requests the caller is allowed to decide: their team (manager) or everyone (HR/admin).
 * The caller's own requests are never included.
 */
leavesRouter.get(
  '/approvals',
  authorize('admin', 'hr', 'manager'),
  validate(z.object({ status: z.enum(LEAVE_STATUSES).default('pending') }), 'query'),
  async (req, res) => {
    const caller = currentUser(req);
    const { status } = input<{ status: string }>(res, 'query');

    let employeeIds;
    if (caller.role === 'manager') {
      employeeIds = await User.find({ manager: caller.id }).distinct('_id');
    } else {
      employeeIds = await User.find({ _id: { $ne: caller.id } }).distinct('_id');
    }

    const leaves = await Leave.find({ employee: { $in: employeeIds }, status })
      .populate(populate)
      .sort({ startDate: status === 'pending' ? 1 : -1 })
      .limit(200);
    res.json({ leaves });
  },
);

const decisionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  note: z.string().trim().max(300).optional(),
});

/** PATCH /api/leaves/:id/decision — approve or reject. */
leavesRouter.patch(
  '/:id/decision',
  authorize('admin', 'hr', 'manager'),
  validate(decisionSchema),
  async (req, res) => {
    const { decision, note } = input<z.infer<typeof decisionSchema>>(res);
    const leave = await decideLeave(currentUser(req), req.params.id as string, decision, note);
    res.json({ leave });
  },
);

/** PATCH /api/leaves/:id/cancel — employee cancels their own request. */
leavesRouter.patch('/:id/cancel', async (req, res) => {
  const leave = await cancelLeave(currentUser(req), req.params.id as string, todayIn(env.TIME_ZONE));
  res.json({ leave: await leave.populate(populate) });
});
