import bcrypt from 'bcryptjs';
import { Schema, model, type HydratedDocument, type InferSchemaType, type Model, Types } from 'mongoose';

/** The four roles, from most to least access. */
export const ROLES = ['admin', 'hr', 'manager', 'employee'] as const;
export type Role = (typeof ROLES)[number];

/** Paid leave types that have a yearly balance. "unpaid" has no balance. */
export const PAID_LEAVE_TYPES = ['casual', 'sick', 'earned'] as const;
export type PaidLeaveType = (typeof PAID_LEAVE_TYPES)[number];

/** Default yearly balance given to every new employee. */
export const DEFAULT_LEAVE_BALANCE: Record<PaidLeaveType, number> = { casual: 12, sick: 8, earned: 15 };

/**
 * One collection holds both the login account and the employee record.
 * In a small/medium company every employee has exactly one login, so keeping
 * them together avoids a join on almost every request.
 */
const userSchema = new Schema(
  {
    // Human-friendly ID shown on payslips, e.g. "EMP0007". Generated in the service.
    employeeCode: { type: String, required: true, unique: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // `select: false` means the hash is never returned unless a query asks for it explicitly.
    password: { type: String, required: true, minlength: 8, select: false },
    role: { type: String, enum: ROLES, default: 'employee' },
    phone: { type: String, trim: true },
    designation: { type: String, trim: true, default: '' },
    department: { type: Schema.Types.ObjectId, ref: 'Department' },
    // The reporting manager approves this person's leave requests.
    manager: { type: Schema.Types.ObjectId, ref: 'User' },
    dateOfJoining: { type: String, required: true }, // "YYYY-MM-DD"
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },

    // Monthly salary structure in rupees. Used to generate payslips.
    salary: {
      basic: { type: Number, default: 0, min: 0 },
      hra: { type: Number, default: 0, min: 0 },
      allowances: { type: Number, default: 0, min: 0 },
    },

    // Remaining paid leave days for the current year.
    leaveBalance: {
      casual: { type: Number, default: DEFAULT_LEAVE_BALANCE.casual, min: 0 },
      sick: { type: Number, default: DEFAULT_LEAVE_BALANCE.sick, min: 0 },
      earned: { type: Number, default: DEFAULT_LEAVE_BALANCE.earned, min: 0 },
    },

    /**
     * Increased on logout / password change. Every refresh token carries the
     * version it was issued with, so bumping this number invalidates all
     * existing refresh tokens (logs the user out on every device).
     */
    tokenVersion: { type: Number, default: 0 },
  },
  {
    timestamps: true,
    // Remove the password hash and internal fields whenever a user is sent as JSON.
    toJSON: {
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.password;
        delete ret.tokenVersion;
        delete ret.__v;
        return ret;
      },
    },
  },
);

// Indexes for the most common filters on the employee list.
userSchema.index({ department: 1, status: 1 });
userSchema.index({ manager: 1 });

/** Hash the password whenever it is set or changed. Plain text is never stored. */
userSchema.pre('save', async function hashPassword() {
  if (!this.isModified('password')) return;
  this.password = await bcrypt.hash(this.password, 12);
});

interface UserMethods {
  comparePassword(candidate: string): Promise<boolean>;
}

userSchema.methods.comparePassword = function comparePassword(this: { password: string }, candidate: string) {
  return bcrypt.compare(candidate, this.password);
};

export type UserFields = InferSchemaType<typeof userSchema> & { _id: Types.ObjectId };
export type UserDoc = HydratedDocument<UserFields, UserMethods>;
export const User = model<UserFields, Model<UserFields, object, UserMethods>>('User', userSchema);
