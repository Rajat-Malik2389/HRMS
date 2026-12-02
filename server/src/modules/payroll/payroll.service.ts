import { Types } from 'mongoose';
import { env } from '../../config/env.js';
import { Leave } from '../../models/Leave.js';
import { Payslip } from '../../models/Payslip.js';
import { User } from '../../models/User.js';
import { countWorkingDays, intersectRange, monthRange } from '../../utils/dates.js';
import { sendMail } from '../../utils/mailer.js';
import { calculatePayslip } from '../../utils/payroll.js';
import { renderPayslipPdf } from '../../utils/pdf.js';
import { AppError } from '../../utils/AppError.js';

/**
 * Unpaid leave days per employee inside the month.
 * A leave from 28 Jan to 3 Feb only counts its February working days for February.
 */
const unpaidDaysByEmployee = async (month: string): Promise<Map<string, number>> => {
  const { start, end } = monthRange(month);
  const leaves = await Leave.find({
    type: 'unpaid',
    status: 'approved',
    startDate: { $lte: end },
    endDate: { $gte: start },
  }).lean();

  const result = new Map<string, number>();
  for (const leave of leaves) {
    const overlap = intersectRange(leave.startDate, leave.endDate, start, end);
    if (!overlap) continue;
    const key = String(leave.employee);
    result.set(key, (result.get(key) ?? 0) + countWorkingDays(overlap.start, overlap.end));
  }
  return result;
};

/**
 * Generates (or regenerates) payslips for every active employee who has a
 * salary and had joined by the end of that month.
 *
 * Simplification: mid-month joiners are paid for the full month. A real
 * payroll would pro-rate by joining date.
 */
export const generatePayroll = async (month: string, generatedBy: string) => {
  const { end } = monthRange(month);
  const workingDays = countWorkingDays(monthRange(month).start, end);
  const [employees, unpaid] = await Promise.all([
    User.find({ status: 'active', dateOfJoining: { $lte: end } }).select('salary').lean(),
    unpaidDaysByEmployee(month),
  ]);

  let generated = 0;
  let skipped = 0;

  // Prepare one upsert per employee and send them to MongoDB in a single bulkWrite.
  const operations = [];
  for (const emp of employees) {
    const salary = { basic: emp.salary?.basic ?? 0, hra: emp.salary?.hra ?? 0, allowances: emp.salary?.allowances ?? 0 };
    if (salary.basic + salary.hra + salary.allowances === 0) {
      skipped++; // no salary structure set yet
      continue;
    }
    const slip = calculatePayslip(salary, workingDays, unpaid.get(String(emp._id)) ?? 0);
    operations.push({
      updateOne: {
        filter: { employee: emp._id, month },
        update: { $set: { ...slip, generatedBy: new Types.ObjectId(generatedBy) }, $unset: { emailedAt: 1 as const } },
        upsert: true,
      },
    });
    generated++;
  }

  if (operations.length) await Payslip.bulkWrite(operations);
  return { month, generated, skipped, workingDays };
};

/** Loads a payslip with employee details and renders its PDF. */
export const buildPayslipPdf = async (payslipId: string) => {
  const payslip = await Payslip.findById(payslipId)
    .populate<{ employee: { _id: Types.ObjectId; name: string; employeeCode: string; email: string; designation?: string; department?: { name: string } } }>({
      path: 'employee',
      select: 'name employeeCode email designation department',
      populate: { path: 'department', select: 'name' },
    })
    .lean();
  if (!payslip) throw AppError.notFound('Payslip');

  const pdf = await renderPayslipPdf({
    companyName: env.COMPANY_NAME,
    month: payslip.month,
    employee: {
      name: payslip.employee.name,
      employeeCode: payslip.employee.employeeCode,
      email: payslip.employee.email,
      designation: payslip.employee.designation,
      department: payslip.employee.department?.name,
    },
    // Both sub-documents are required by the schema, so they are always present.
    earnings: payslip.earnings!,
    gross: payslip.gross,
    deductions: payslip.deductions!,
    totalDeductions: payslip.totalDeductions,
    netPay: payslip.netPay,
    workingDays: payslip.workingDays,
    lopDays: payslip.lopDays,
  });

  const filename = `payslip-${payslip.employee.employeeCode}-${payslip.month}.pdf`;
  return { payslip, pdf, filename };
};

/** Emails the payslip PDF to the employee and records when it was sent. */
export const emailPayslip = async (payslipId: string) => {
  const { payslip, pdf, filename } = await buildPayslipPdf(payslipId);
  await sendMail({
    to: payslip.employee.email,
    subject: `Your payslip for ${payslip.month}`,
    text: `Hi ${payslip.employee.name},\n\nPlease find attached your payslip for ${payslip.month}.\n\nRegards,\nHR Team, ${env.COMPANY_NAME}`,
    attachments: [{ filename, content: pdf }],
  });
  await Payslip.updateOne({ _id: payslipId }, { emailedAt: new Date() });
};
