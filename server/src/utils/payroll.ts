/**
 * Pure payroll maths — no database access, so it is easy to unit test.
 *
 * The rules are a simplified version of a typical Indian salary slip:
 *  - Gross       = Basic + HRA + Other allowances
 *  - PF          = 12% of Basic, with Basic capped at ₹15,000 (so max ₹1,800)
 *  - Prof. tax   = ₹200 per month when gross is ₹10,000 or more
 *                  (Maharashtra-style flat slab; real slabs vary by state)
 *  - LOP         = (Gross ÷ working days in month) × unpaid leave days
 *  - Net pay     = Gross − PF − Professional tax − LOP
 */

export const PF_RATE = 0.12;
export const PF_WAGE_CEILING = 15000;
export const PROFESSIONAL_TAX = 200;
export const PROFESSIONAL_TAX_THRESHOLD = 10000;

export interface SalaryStructure {
  basic: number;
  hra: number;
  allowances: number;
}

export interface PayslipBreakdown {
  earnings: SalaryStructure;
  gross: number;
  deductions: { pf: number; professionalTax: number; lop: number };
  totalDeductions: number;
  netPay: number;
  workingDays: number;
  lopDays: number;
}

/** Rounds to the nearest rupee. Salary slips do not show paise. */
const rupees = (n: number) => Math.round(n);

export const calculatePayslip = (salary: SalaryStructure, workingDays: number, lopDays: number): PayslipBreakdown => {
  if (workingDays <= 0) throw new Error('workingDays must be positive');

  // Unpaid days can never exceed the working days of the month.
  const safeLop = Math.min(Math.max(lopDays, 0), workingDays);
  const gross = salary.basic + salary.hra + salary.allowances;

  const pf = rupees(Math.min(salary.basic, PF_WAGE_CEILING) * PF_RATE);
  const professionalTax = gross >= PROFESSIONAL_TAX_THRESHOLD ? PROFESSIONAL_TAX : 0;
  const lop = rupees((gross / workingDays) * safeLop);

  const totalDeductions = pf + professionalTax + lop;

  return {
    earnings: { ...salary },
    gross,
    deductions: { pf, professionalTax, lop },
    totalDeductions,
    // Net pay never goes below zero, even for a month that is fully unpaid.
    netPay: Math.max(gross - totalDeductions, 0),
    workingDays,
    lopDays: safeLop,
  };
};
