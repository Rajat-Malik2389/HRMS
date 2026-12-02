import { Router } from 'express';
import { z } from 'zod';
import { authorize, currentUser } from '../../middleware/auth.js';
import { input, validate } from '../../middleware/validate.js';
import { Payslip } from '../../models/Payslip.js';
import { AppError } from '../../utils/AppError.js';
import { MONTH_RE } from '../../utils/dates.js';
import { emailEnabled } from '../../utils/mailer.js';
import { assertCanAccess, employeeFilter, visibleEmployeeIds } from '../../utils/scope.js';
import { buildPayslipPdf, emailPayslip, generatePayroll } from './payroll.service.js';

export const payrollRouter = Router();

const monthSchema = z.object({ month: z.string().regex(MONTH_RE, 'Use YYYY-MM') });

/** POST /api/payroll/generate { month } — HR/admin run payroll for a month. */
payrollRouter.post('/generate', authorize('admin', 'hr'), validate(monthSchema), async (req, res) => {
  const { month } = input<{ month: string }>(res);
  res.json(await generatePayroll(month, currentUser(req).id));
});

/**
 * GET /api/payroll?month=YYYY-MM
 * HR/admin see all payslips, managers see their team's, employees their own.
 * Without a month, returns the latest 24 payslips.
 */
payrollRouter.get('/', validate(monthSchema.partial(), 'query'), async (req, res) => {
  const { month } = input<{ month?: string }>(res, 'query');
  const filter = { ...employeeFilter(await visibleEmployeeIds(currentUser(req))), ...(month ? { month } : {}) };
  const payslips = await Payslip.find(filter)
    .populate('employee', 'name employeeCode email')
    .sort({ month: -1 })
    .limit(month ? 1000 : 24);
  res.json({ payslips, emailEnabled });
});

/** Loads a payslip and checks the caller may see it. */
const loadAccessible = async (callerReq: Parameters<typeof currentUser>[0], id: string) => {
  const payslip = await Payslip.findById(id).select('employee').lean();
  if (!payslip) throw AppError.notFound('Payslip');
  await assertCanAccess(currentUser(callerReq), String(payslip.employee));
};

/** GET /api/payroll/:id/pdf — download the salary slip as PDF. */
payrollRouter.get('/:id/pdf', async (req, res) => {
  const id = String(req.params.id);
  await loadAccessible(req, id);
  const { pdf, filename } = await buildPayslipPdf(id);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(pdf);
});

/** POST /api/payroll/:id/email — email the PDF to the employee (HR/admin). */
payrollRouter.post('/:id/email', authorize('admin', 'hr'), async (req, res) => {
  await emailPayslip(String(req.params.id));
  res.json({ ok: true, emailEnabled });
});
