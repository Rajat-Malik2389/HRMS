import { Types } from 'mongoose';
import { User } from '../models/User.js';
import { AppError } from './AppError.js';

interface Caller {
  id: string;
  role: string;
}

/**
 * Decides whose data a user is allowed to see:
 *  - admin / hr → everyone (returns null = "no filter")
 *  - manager    → themselves + their direct reports
 *  - employee   → only themselves
 *
 * Every list endpoint (attendance, leaves, payslips, dashboard) uses this,
 * so the visibility rule lives in exactly one place.
 */
export const visibleEmployeeIds = async (caller: Caller): Promise<Types.ObjectId[] | null> => {
  if (caller.role === 'admin' || caller.role === 'hr') return null;
  const self = new Types.ObjectId(caller.id);
  if (caller.role === 'manager') {
    const team = await User.find({ manager: self }).distinct('_id');
    return [self, ...team];
  }
  return [self];
};

/** Builds a Mongo filter on the `employee` field from the visible ids. */
export const employeeFilter = (ids: Types.ObjectId[] | null) => (ids ? { employee: { $in: ids } } : {});

/** Throws 403 unless the caller may see this employee's records. */
export const assertCanAccess = async (caller: Caller, employeeId: string): Promise<void> => {
  const ids = await visibleEmployeeIds(caller);
  if (ids && !ids.some((id) => id.equals(employeeId))) throw AppError.forbidden();
};

/** True if `managerId` is the direct reporting manager of `employeeId`. */
export const isManagerOf = async (managerId: string, employeeId: string): Promise<boolean> =>
  !!(await User.exists({ _id: employeeId, manager: managerId }));
