import { Schema, model, type InferSchemaType } from 'mongoose';

/**
 * A generated salary slip for one employee for one month.
 * The amounts are copied into the payslip (not recalculated on every read),
 * so an old payslip stays the same even if the salary changes later.
 */
const payslipSchema = new Schema(
  {
    employee: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    month: { type: String, required: true }, // "YYYY-MM"

    earnings: {
      basic: { type: Number, required: true },
      hra: { type: Number, required: true },
      allowances: { type: Number, required: true },
    },
    gross: { type: Number, required: true },
    deductions: {
      pf: { type: Number, required: true },
      professionalTax: { type: Number, required: true },
      lop: { type: Number, required: true }, // loss of pay for unpaid leave
    },
    totalDeductions: { type: Number, required: true },
    netPay: { type: Number, required: true },

    workingDays: { type: Number, required: true },
    lopDays: { type: Number, required: true },

    generatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    emailedAt: { type: Date },
  },
  { timestamps: true },
);

// Only one payslip per employee per month. Re-generating updates the same document.
payslipSchema.index({ employee: 1, month: 1 }, { unique: true });
payslipSchema.index({ month: 1 });

export type PayslipFields = InferSchemaType<typeof payslipSchema>;
export const Payslip = model('Payslip', payslipSchema);
