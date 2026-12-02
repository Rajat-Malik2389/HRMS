import { Schema, model, type InferSchemaType } from 'mongoose';

export const LEAVE_TYPES = ['casual', 'sick', 'earned', 'unpaid'] as const;
export type LeaveType = (typeof LEAVE_TYPES)[number];

export const LEAVE_STATUSES = ['pending', 'approved', 'rejected', 'cancelled'] as const;
export type LeaveStatus = (typeof LEAVE_STATUSES)[number];

/**
 * A leave request goes through: pending → approved / rejected,
 * and the employee can cancel it while it is pending (or approved but not started).
 */
const leaveSchema = new Schema(
  {
    employee: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: LEAVE_TYPES, required: true },
    startDate: { type: String, required: true }, // "YYYY-MM-DD"
    endDate: { type: String, required: true },
    // Working days only (weekends are not counted), worked out when the request is made.
    days: { type: Number, required: true, min: 1 },
    reason: { type: String, required: true, trim: true, maxlength: 500 },
    status: { type: String, enum: LEAVE_STATUSES, default: 'pending' },

    // Who approved or rejected it, when, and an optional note for the employee.
    decidedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    decidedAt: { type: Date },
    decisionNote: { type: String, trim: true, maxlength: 500 },
  },
  { timestamps: true },
);

// "My leaves" list and the overlap check both filter by employee + status.
leaveSchema.index({ employee: 1, status: 1, startDate: 1 });
// The approvals inbox lists all pending requests, newest first.
leaveSchema.index({ status: 1, createdAt: -1 });

export type LeaveFields = InferSchemaType<typeof leaveSchema>;
export const Leave = model('Leave', leaveSchema);
