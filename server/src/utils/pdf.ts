import PDFDocument from 'pdfkit';

export interface PayslipPdfData {
  companyName: string;
  month: string; // "YYYY-MM"
  employee: { name: string; employeeCode: string; designation?: string; department?: string; email: string };
  earnings: { basic: number; hra: number; allowances: number };
  gross: number;
  deductions: { pf: number; professionalTax: number; lop: number };
  totalDeductions: number;
  netPay: number;
  workingDays: number;
  lopDays: number;
}

// PDFKit's built-in fonts have no "₹" glyph, so amounts are printed as "Rs. 12,345".
const inr = (n: number) => `Rs. ${n.toLocaleString('en-IN')}`;

const monthLabel = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Builds an A4 salary slip and returns it as a Buffer (used for download and email). */
export const renderPayslipPdf = (p: PayslipPdfData): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const left = 50;
    const width = doc.page.width - 100;

    // Header
    doc.font('Helvetica-Bold').fontSize(18).text(p.companyName, { align: 'center' });
    doc.moveDown(0.3).font('Helvetica').fontSize(11).fillColor('#555').text(`Payslip for ${monthLabel(p.month)}`, { align: 'center' });
    doc.moveDown(1).strokeColor('#ccc').moveTo(left, doc.y).lineTo(left + width, doc.y).stroke();

    // Employee details in two columns
    doc.moveDown(0.8).fillColor('#000').fontSize(10);
    const detailsTop = doc.y;
    const row = (label: string, value: string, x: number, y: number) => {
      doc.font('Helvetica-Bold').text(label, x, y, { width: 110 });
      doc.font('Helvetica').text(value, x + 110, y, { width: 140 });
    };
    row('Employee name', p.employee.name, left, detailsTop);
    row('Employee code', p.employee.employeeCode, left, detailsTop + 18);
    row('Email', p.employee.email, left, detailsTop + 36);
    row('Designation', p.employee.designation || '—', left + width / 2, detailsTop);
    row('Department', p.employee.department || '—', left + width / 2, detailsTop + 18);
    row('Paid days', `${p.workingDays - p.lopDays} of ${p.workingDays} (LOP: ${p.lopDays})`, left + width / 2, detailsTop + 36);

    // Earnings and deductions table
    const tableTop = detailsTop + 75;
    const colW = width / 2;
    doc.rect(left, tableTop, width, 22).fill('#eef2ff');
    doc.fillColor('#000').font('Helvetica-Bold');
    doc.text('Earnings', left + 8, tableTop + 6);
    doc.text('Deductions', left + colW + 8, tableTop + 6);

    const earnings: [string, number][] = [
      ['Basic', p.earnings.basic],
      ['HRA', p.earnings.hra],
      ['Other allowances', p.earnings.allowances],
    ];
    const deductions: [string, number][] = [
      ['Provident fund (12%)', p.deductions.pf],
      ['Professional tax', p.deductions.professionalTax],
      ['Loss of pay', p.deductions.lop],
    ];

    doc.font('Helvetica');
    earnings.forEach(([label, amount], i) => {
      const y = tableTop + 30 + i * 20;
      doc.text(label, left + 8, y);
      doc.text(inr(amount), left + 8, y, { width: colW - 16, align: 'right' });
    });
    deductions.forEach(([label, amount], i) => {
      const y = tableTop + 30 + i * 20;
      doc.text(label, left + colW + 8, y);
      doc.text(inr(amount), left + colW + 8, y, { width: colW - 16, align: 'right' });
    });

    const totalsY = tableTop + 30 + 3 * 20 + 8;
    doc.strokeColor('#ccc').moveTo(left, totalsY - 4).lineTo(left + width, totalsY - 4).stroke();
    doc.font('Helvetica-Bold');
    doc.text('Gross earnings', left + 8, totalsY);
    doc.text(inr(p.gross), left + 8, totalsY, { width: colW - 16, align: 'right' });
    doc.text('Total deductions', left + colW + 8, totalsY);
    doc.text(inr(p.totalDeductions), left + colW + 8, totalsY, { width: colW - 16, align: 'right' });

    // Net pay box
    const netY = totalsY + 35;
    doc.rect(left, netY, width, 36).fill('#4f46e5');
    doc.fillColor('#fff').fontSize(13).text('Net pay', left + 12, netY + 11);
    doc.text(inr(p.netPay), left + 12, netY + 11, { width: width - 24, align: 'right' });

    doc
      .fillColor('#777')
      .font('Helvetica')
      .fontSize(8.5)
      .text('This is a system-generated payslip and does not require a signature.', left, netY + 60, {
        width,
        align: 'center',
      });

    doc.end();
  });
