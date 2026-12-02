import { Leave, type LeaveType } from '../../models/Leave.js';
import { PAID_LEAVE_TYPES, User, type PaidLeaveType } from '../../models/User.js';
import { AppError } from '../../utils/AppError.js';
import { countWorkingDays } from '../../utils/dates.js';
import { isManagerOf } from '../../utils/scope.js';

const isPaid = (type: LeaveType): type is PaidLeaveType => (PAID_LEAVE_TYPES as readonly string[]).includes(type);

interface Caller {
  id: string;
  role: string;
}

/**
 * Creates a leave request after checking:
 *  1. it contains at least one working day,
 *  2. it does not overlap another pending/approved leave,
 *  3. there is enough balance (for paid leave types).
 * The balance is only deducted when the leave is approved.
 */
export const applyForLeave = async (
  employeeId: string,
  data: { type: LeaveType; startDate: string; endDate: string; reason: string },
) => {
  const days = countWorkingDays(data.startDate, data.endDate);
  if (days === 0) throw AppError.badRequest('The selected dates fall on a weekend');

  // Two ranges overlap when each one starts before the other ends.
  const overlapping = await Leave.exists({
    employee: employeeId,
    status: { $in: ['pending', 'approved'] },
    startDate: { $lte: data.endDate },
    endDate: { $gte: data.startDate },
  });
  if (overlapping) throw AppError.conflict('You already have a leave request for some of these dates');

  if (isPaid(data.type)) {
    const user = await User.findById(employeeId).select('leaveBalance').lean();
    const balance = user?.leaveBalance?.[data.type] ?? 0;
    if (balance < days) {
      throw AppError.badRequest(`Not enough ${data.type} leave: ${balance} day(s) left, ${days} requested`);
    }
  }

  return Leave.create({ ...data, employee: employeeId, days });
};

/**
 * Approves or rejects a pending leave.
 *
 * Who can decide: HR/admin for anyone, a manager only for their direct reports,
 * and nobody for their own leave.
 *
 * Concurrency: the status is changed with a conditional update
 * (`status: 'pending'` in the filter), so if two approvers click at the same
 * time only one of them wins. For paid leave, the balance is then deducted
 * with another conditional update that only succeeds if enough days remain;
 * if it fails, the leave is put back to pending. This keeps the data correct
 * without needing a MongoDB transaction (which requires a replica set).
 */
export const decideLeave = async (
  caller: Caller,
  leaveId: string,
  decision: 'approved' | 'rejected',
  note?: string,
) => {
  const leave = await Leave.findById(leaveId);
  if (!leave) throw AppError.notFound('Leave request');
  if (String(leave.employee) === caller.id) throw AppError.forbidden('You cannot approve your own leave');

  const canDecide =
    caller.role === 'admin' ||
    caller.role === 'hr' ||
    (caller.role === 'manager' && (await isManagerOf(caller.id, String(leave.employee))));
  if (!canDecide) throw AppError.forbidden('Only the reporting manager or HR can decide this request');

  // Step 1: claim the request. Fails if someone else already decided it.
  const updated = await Leave.findOneAndUpdate(
    { _id: leaveId, status: 'pending' },
    { status: decision, decidedBy: caller.id, decidedAt: new Date(), decisionNote: note },
    { new: true },
  );
  if (!updated) throw AppError.conflict('This request has already been decided or cancelled');

  // Step 2: deduct the balance for paid leave.
  if (decision === 'approved' && isPaid(updated.type)) {
    const field = `leaveBalance.${updated.type}`;
    const result = await User.updateOne(
      { _id: updated.employee, [field]: { $gte: updated.days } },
      { $inc: { [field]: -updated.days } },
    );
    if (result.modifiedCount === 0) {
      // Not enough balance any more — undo step 1.
      await Leave.updateOne(
        { _id: leaveId },
        { status: 'pending', $unset: { decidedBy: 1, decidedAt: 1, decisionNote: 1 } },
      );
      throw AppError.badRequest('The employee no longer has enough leave balance for this request');
    }
  }

  return updated.populate([
    { path: 'employee', select: 'name employeeCode' },
    { path: 'decidedBy', select: 'name' },
  ]);
};

/**
 * Employee cancels their own leave. Allowed while pending, or when approved
 * but not started yet — in that case the deducted days are given back.
 */
export const cancelLeave = async (caller: Caller, leaveId: string, today: string) => {
  const leave = await Leave.findById(leaveId);
  if (!leave) throw AppError.notFound('Leave request');
  if (String(leave.employee) !== caller.id) throw AppError.forbidden('You can only cancel your own leave');

  const wasApproved = leave.status === 'approved';
  if (wasApproved && leave.startDate <= today) {
    throw AppError.badRequest('This leave has already started and cannot be cancelled. Please contact HR.');
  }
  if (!['pending', 'approved'].includes(leave.status)) {
    throw AppError.badRequest(`A ${leave.status} request cannot be cancelled`);
  }

  // Conditional update so a cancel and an approval cannot both succeed.
  const cancelled = await Leave.findOneAndUpdate(
    { _id: leaveId, status: leave.status },
    { status: 'cancelled' },
    { new: true },
  );
  if (!cancelled) throw AppError.conflict('This request changed while you were cancelling it. Please refresh.');

  if (wasApproved && isPaid(cancelled.type)) {
    await User.updateOne({ _id: caller.id }, { $inc: { [`leaveBalance.${cancelled.type}`]: cancelled.days } });
  }
  return cancelled;
};
