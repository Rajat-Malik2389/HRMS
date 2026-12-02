import { describe, expect, it } from 'vitest';
import { addDays, countWorkingDays, intersectRange, isWeekend, monthRange, todayIn } from '../src/utils/dates.js';
import { calculatePayslip } from '../src/utils/payroll.js';
import { renderPayslipPdf } from '../src/utils/pdf.js';

describe('date helpers', () => {
  it('adds days across month and year boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('detects weekends', () => {
    expect(isWeekend('2026-12-05')).toBe(true); // Saturday
    expect(isWeekend('2026-12-06')).toBe(true); // Sunday
    expect(isWeekend('2026-12-07')).toBe(false); // Monday
  });

  it('counts only Monday–Friday as working days', () => {
    expect(countWorkingDays('2026-12-04', '2026-12-08')).toBe(3); // Fri, Mon, Tue
    expect(countWorkingDays('2026-12-05', '2026-12-06')).toBe(0); // weekend only
  });

  it('returns the first and last day of a month, including leap years', () => {
    expect(monthRange('2028-02')).toEqual({ start: '2028-02-01', end: '2028-02-29' });
    expect(monthRange('2026-11')).toEqual({ start: '2026-11-01', end: '2026-11-30' });
  });

  it('intersects date ranges', () => {
    expect(intersectRange('2026-01-28', '2026-02-03', '2026-02-01', '2026-02-28')).toEqual({
      start: '2026-02-01',
      end: '2026-02-03',
    });
    expect(intersectRange('2026-01-01', '2026-01-05', '2026-02-01', '2026-02-28')).toBeNull();
  });

  it('uses the company time zone for "today"', () => {
    // 20:00 UTC on 2 Dec is already 3 Dec in India (UTC+5:30).
    const moment = new Date('2026-12-02T20:00:00Z');
    expect(todayIn('Asia/Kolkata', moment)).toBe('2026-12-03');
    expect(todayIn('UTC', moment)).toBe('2026-12-02');
  });
});

describe('payslip calculation', () => {
  const salary = { basic: 30000, hra: 12000, allowances: 6000 }; // gross 48,000

  it('calculates PF on capped basic, professional tax and net pay', () => {
    const slip = calculatePayslip(salary, 22, 0);
    expect(slip.gross).toBe(48000);
    expect(slip.deductions.pf).toBe(1800); // 12% of the 15,000 ceiling
    expect(slip.deductions.professionalTax).toBe(200);
    expect(slip.deductions.lop).toBe(0);
    expect(slip.netPay).toBe(48000 - 1800 - 200);
  });

  it('deducts loss of pay for unpaid days', () => {
    const slip = calculatePayslip(salary, 20, 2);
    expect(slip.deductions.lop).toBe(4800); // 48,000 / 20 × 2
    expect(slip.netPay).toBe(48000 - 1800 - 200 - 4800);
  });

  it('skips professional tax below the threshold and never goes negative', () => {
    const small = calculatePayslip({ basic: 6000, hra: 2000, allowances: 0 }, 20, 0);
    expect(small.deductions.professionalTax).toBe(0);
    expect(small.deductions.pf).toBe(720);

    const allUnpaid = calculatePayslip(salary, 20, 25); // more unpaid days than working days
    expect(allUnpaid.lopDays).toBe(20);
    expect(allUnpaid.netPay).toBe(0);
  });

  it('rejects a month without working days', () => {
    expect(() => calculatePayslip(salary, 0, 0)).toThrow();
  });
});

describe('payslip PDF', () => {
  it('renders a valid PDF document', async () => {
    const pdf = await renderPayslipPdf({
      companyName: 'Acme Technologies Pvt. Ltd.',
      month: '2026-11',
      employee: { name: 'Priya Singh', employeeCode: 'EMP0004', email: 'priya@example.com', designation: 'Frontend Developer', department: 'Engineering' },
      ...calculatePayslip({ basic: 30000, hra: 12000, allowances: 6000 }, 21, 1),
    });
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.length).toBeGreaterThan(1500);
  });
});
