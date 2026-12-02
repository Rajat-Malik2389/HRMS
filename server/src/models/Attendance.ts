import { Schema, model, type InferSchemaType } from 'mongoose';

/** Worked at least this many minutes → full day; less → half day. */
export const FULL_DAY_MINUTES = 6 * 60;

/**
 * One document per employee per day.
 * The unique index on (employee, date) means a second check-in on the same
 * day is rejected by MongoDB itself, even if two requests arrive together.
 */
const attendanceSchema = new Schema(
  {
    employee: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    date: { type: String, required: true }, // "YYYY-MM-DD" in the company time zone
    checkIn: { type: Date, required: true },
    checkOut: { type: Date },
    workMinutes: { type: Number, default: 0 },
    // "present" until checkout, then "present" or "half-day" based on hours worked.
    status: { type: String, enum: ['present', 'half-day'], default: 'present' },
  },
  { timestamps: true },
);

attendanceSchema.index({ employee: 1, date: 1 }, { unique: true });
// Used by the dashboard to count who is present on a given day.
attendanceSchema.index({ date: 1 });

export type AttendanceFields = InferSchemaType<typeof attendanceSchema>;
export const Attendance = model('Attendance', attendanceSchema);
