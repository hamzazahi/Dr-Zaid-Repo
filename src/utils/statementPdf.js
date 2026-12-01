// A patient's statement of account, as a PDF page.
//
// This is the document the clinic sends the patient: what they were charged,
// what they have paid, what is still owed, and - where a payment plan exists -
// when the next installment falls due. It is deliberately financial only: no
// clinical notes, no tooth numbers, nothing that should not leave the clinic
// in an email attachment.
//
// `writeStatement` draws one statement into an existing jsPDF document and
// returns nothing, so the same code produces a single patient's file and a
// combined run of every patient, one per page.

import { formatDate, patientRef } from './helpers';
import { summariseSchedule, INSTALLMENT_STATE } from './paymentPlan';
import { drawLetterhead, BRAND_NAVY } from './pdfBrand';

const BLUE = BRAND_NAVY;

// jsPDF's built-in fonts have no rupee glyph.
const rs = (n) => `Rs ${Math.round(Number(n) || 0).toLocaleString('en-US')}`;

export const statementFileName = (patient) => {
  const safe = (patient?.name || 'patient').replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase();
  return `statement_${safe}_${patientRef(patient?.id)}.pdf`;
};

export const writeStatement = (doc, autoTable, rec, clinic, schedules = [], logo = null) => {
  const p = rec.patient;
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const today = new Date().toISOString().split('T')[0];
  const headStyle = { fillColor: BLUE, textColor: 255, fontStyle: 'bold' };

  // ── Letterhead ──
  const top = drawLetterhead(doc, clinic, 'STATEMENT OF ACCOUNT', null, logo);

  // ── Who it is for, and as at when ──
  doc.setTextColor(60, 60, 60);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10);
  doc.text('BILL TO', 40, top + 28);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
  doc.text(p.name, 40, top + 44);
  let y = top + 58;
  if (p.phone) { doc.text(p.phone, 40, y); y += 14; }
  if (p.address) { doc.text(doc.splitTextToSize(p.address, 240), 40, y); }

  doc.setFontSize(9.5);
  doc.text(`Patient ref: ${patientRef(p.id)}`, pageW - 40, top + 28, { align: 'right' });
  doc.text(`Statement date: ${formatDate(today)}`, pageW - 40, top + 44, { align: 'right' });

  // ── The figure that matters, stated plainly ──
  const boxY = top + 84;
  doc.setDrawColor(220, 226, 233);
  doc.setFillColor(rec.outstanding > 0 ? 254 : 236, rec.outstanding > 0 ? 242 : 253, rec.outstanding > 0 ? 242 : 245);
  doc.roundedRect(40, boxY, pageW - 80, 52, 4, 4, 'FD');
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(90, 90, 90);
  doc.text('Balance due', 56, boxY + 21);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(18);
  doc.setTextColor(rec.outstanding > 0 ? 185 : 10, rec.outstanding > 0 ? 28 : 122, rec.outstanding > 0 ? 28 : 71);
  doc.text(rs(rec.outstanding), 56, boxY + 42);

  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(90, 90, 90);
  doc.text(`Total billed   ${rs(rec.billed)}`, pageW - 56, boxY + 21, { align: 'right' });
  doc.text(`Total paid     ${rs(rec.paid)}`, pageW - 56, boxY + 40, { align: 'right' });

  const section = (title, head, body, columnStyles, startY) => {
    const sy = startY ?? doc.lastAutoTable.finalY + 20;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5);
    doc.setTextColor(...BLUE);
    doc.text(title, 40, sy);
    autoTable(doc, {
      startY: sy + 6,
      head: [head],
      body: body.length ? body : [[`No ${title.toLowerCase()} on this account.`, ...head.slice(1).map(() => '')]],
      theme: 'striped',
      headStyles: headStyle,
      columnStyles,
      styles: { fontSize: 8.5, cellPadding: 4 },
      margin: { left: 40, right: 40 },
    });
  };

  section('Charges',
    ['Invoice', 'Date', 'Treated by', 'Total', 'Paid', 'Balance', 'Status'],
    [...rec.invoices].sort((a, b) => (a.date < b.date ? 1 : -1)).map((i) => [
      i.invoiceNumber, formatDate(i.date), i.dentistName || '-',
      rs(i.totalAmount), rs(i.paidAmount), rs(i.balanceDue), i.status,
    ]),
    { 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' } },
    boxY + 76);

  section('Payments received',
    ['Date', 'Amount', 'Method'],
    [...rec.payments].sort((a, b) => (a.date < b.date ? 1 : -1))
      .map((pay) => [formatDate(pay.date), rs(pay.amount), pay.method || '-']),
    { 1: { halign: 'right' } });

  // ── Payment plan, where one is running ──
  const planned = schedules.filter((s) => s.status !== 'Cancelled'
    && rec.invoices.some((i) => i.id === s.invoiceId));
  planned.forEach((sched) => {
    const inv = rec.invoices.find((i) => i.id === sched.invoiceId);
    const sum = summariseSchedule(sched, inv?.paidAmount ?? 0, today);
    section(`Payment plan${sched.category && sched.category !== 'General' ? ` - ${sched.category}` : ''}`,
      ['#', 'Due', 'Amount', 'Outstanding', 'State'],
      sum.rows.map((r) => [
        String(r.seq).padStart(2, '0'), formatDate(r.dueDate), rs(r.amount),
        r.outstanding > 0 ? rs(r.outstanding) : '-',
        r.state === INSTALLMENT_STATE.PAID ? 'Paid' : r.state,
      ]),
      { 2: { halign: 'right' }, 3: { halign: 'right' } });

    if (sum.nextDue) {
      const ny = doc.lastAutoTable.finalY + 14;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.setTextColor(60, 60, 60);
      doc.text(
        `Next installment: ${rs(sum.nextDue.outstanding)} due ${formatDate(sum.nextDue.dueDate)}`
        + (sum.overdue > 0 ? `  (${rs(sum.overdue)} overdue)` : ''),
        40, ny,
      );
    }
  });

  // ── Closing line ──
  // Don't offer to arrange a payment plan to someone already on one.
  const fy = Math.min(doc.lastAutoTable.finalY + 34, pageH - 70);
  doc.setDrawColor(220, 226, 233);
  doc.line(40, fy - 14, pageW - 40, fy - 14);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(90, 90, 90);
  let closing;
  if (rec.outstanding <= 0) {
    closing = 'This account is settled in full. Thank you.';
  } else if (planned.length > 0) {
    closing = `${rs(rec.outstanding)} remains on your payment plan. Please bring each installment on or before its due date.`;
  } else {
    closing = `Please settle ${rs(rec.outstanding)} at your next visit, or contact us to arrange a payment plan.`;
  }
  doc.text(closing, 40, fy);
};
