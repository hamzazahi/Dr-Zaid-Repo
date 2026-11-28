import { useMemo, useState } from 'react';
import {
  Avatar,
  Box,
  Button,
  Card,
  Chip,
  Grid,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import {
  PictureAsPdf as PdfIcon,
  TableChart as CsvIcon,
  AssignmentInd as RecordsIcon,
  People as PeopleIcon,
  MedicalServices as TreatIcon,
  AccountBalanceWallet as MoneyIcon,
  RequestQuote as StatementIcon,
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { useClinicData } from '../hooks/useClinicData';
import { useNotification } from '../hooks/useNotification';
import { formatCurrency, formatDate, calculateAge, patientRef } from '../utils/helpers';
import { PATIENT_STATUSES } from '../utils/constants';
import { writeStatement, statementFileName } from '../utils/statementPdf';
import StatusBadge from '../components/common/StatusBadge';
import { colors } from '../theme/theme';

// jsPDF's built-in fonts have no rupee glyph, so money in a PDF is written
// "Rs 1,234" rather than with the symbol.
const rs = (n) => `Rs ${Math.round(Number(n) || 0).toLocaleString('en-US')}`;

const AVATAR_COLORS = ['#2563EB', '#7C3AED', '#059669', '#D97706', '#DC2626', '#0D9488', '#DB2777'];
const avatarColor = (name) => AVATAR_COLORS[(name?.charCodeAt(0) || 0) % AVATAR_COLORS.length];
const initials = (name) => (name || '?').split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase();

const csvEscape = (v) => {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export default function PatientRecords() {
  const { patients, treatments, invoices, payments, prescriptions, treatmentPlans, appointments, locations, paymentSchedules } = useClinicData();
  const { notify } = useNotification();
  const navigate = useNavigate();

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  // Sending reminders usually means only the patients who still owe something.
  const [owingOnly, setOwingOnly] = useState(false);
  const [busy, setBusy] = useState('');

  // Everything each patient has, gathered once so the table and the PDF read
  // from exactly the same figures.
  const records = useMemo(() => patients.map((p) => {
    const pTreatments = treatments.filter((t) => t.patientId === p.id);
    const pInvoices = invoices.filter((i) => i.patientId === p.id);
    const pPayments = payments.filter((pay) => pay.patientId === p.id);
    return {
      patient: p,
      treatments: pTreatments,
      invoices: pInvoices,
      payments: pPayments,
      prescriptions: prescriptions.filter((r) => r.patientId === p.id),
      plans: treatmentPlans.filter((pl) => pl.patientId === p.id),
      appointments: appointments.filter((a) => a.patientId === p.id),
      billed: pInvoices.reduce((s, i) => s + (Number(i.totalAmount) || 0), 0),
      paid: pInvoices.reduce((s, i) => s + (Number(i.paidAmount) || 0), 0),
      outstanding: pInvoices.reduce((s, i) => s + (Number(i.balanceDue) || 0), 0),
      lastVisit: pTreatments.map((t) => t.date).sort().slice(-1)[0] || '',
    };
  }), [patients, treatments, invoices, payments, prescriptions, treatmentPlans, appointments]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return records.filter((r) => {
      if (owingOnly && r.outstanding <= 0) return false;
      if (statusFilter !== 'All' && r.patient.status !== statusFilter) return false;
      if (!q) return true;
      return [r.patient.name, r.patient.phone, r.patient.email, patientRef(r.patient.id)]
        .some((v) => (v || '').toLowerCase().includes(q));
    });
  }, [records, query, statusFilter, owingOnly]);

  const totals = useMemo(() => ({
    patients: visible.length,
    treatments: visible.reduce((s, r) => s + r.treatments.length, 0),
    outstanding: visible.reduce((s, r) => s + r.outstanding, 0),
  }), [visible]);

  const clinic = useMemo(() => locations?.find((l) => l.isPrimary) || locations?.[0], [locations]);
  const clinicName = clinic?.name || 'Dr. Zaid Dental Clinic';

  // ── One patient's complete file as a PDF ──────────────────────────────────
  const downloadPatientPdf = async (rec) => {
    try {
      const { jsPDF } = await import('jspdf');
      const autoTable = (await import('jspdf-autotable')).default;
      const p = rec.patient;

      const doc = new jsPDF({ unit: 'pt', format: 'a4' });
      const pageW = doc.internal.pageSize.getWidth();
      const BLUE = [15, 76, 129];

      doc.setFillColor(...BLUE);
      doc.rect(0, 0, pageW, 72, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(17);
      doc.text(clinicName, 40, 38);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
      doc.text([clinic?.address, clinic?.phone].filter(Boolean).join('   |   ') || 'Dental Clinic', 40, 55);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(15);
      doc.text('PATIENT RECORD', pageW - 40, 44, { align: 'right' });

      const headStyle = { fillColor: BLUE, textColor: 255, fontStyle: 'bold' };
      const age = calculateAge(p.dob);

      // Demographics
      autoTable(doc, {
        startY: 92,
        head: [[`${p.name}`, patientRef(p.id)]],
        body: [
          ['Gender', p.gender || '-'],
          ['Date of birth', p.dob ? `${formatDate(p.dob)}${age ? ` (age ${age})` : ''}` : '-'],
          ['Phone', p.phone || '-'],
          ['Email', p.email || '-'],
          ['Address', p.address || '-'],
          ['Blood group', p.bloodGroup || '-'],
          ['Allergies', p.allergies || 'None'],
          ['Status', p.status],
          ['Registered', p.registrationDate ? formatDate(p.registrationDate) : '-'],
          ['Last visit', rec.lastVisit ? formatDate(rec.lastVisit) : 'No treatments recorded'],
        ],
        theme: 'striped',
        headStyles: headStyle,
        columnStyles: { 0: { fontStyle: 'bold', cellWidth: 130 } },
        styles: { fontSize: 9.5, cellPadding: 5 },
      });

      // Account summary
      autoTable(doc, {
        startY: doc.lastAutoTable.finalY + 14,
        head: [['Account', '']],
        body: [
          ['Total billed', rs(rec.billed)],
          ['Total paid', rs(rec.paid)],
          ['Outstanding balance', rs(rec.outstanding)],
        ],
        theme: 'striped',
        headStyles: headStyle,
        columnStyles: { 0: { fontStyle: 'bold', cellWidth: 130 }, 1: { halign: 'right' } },
        styles: { fontSize: 9.5, cellPadding: 5 },
      });

      // Each history section gets a heading, so the file reads as a record
      // rather than a run of unlabelled tables.
      const section = (title, head, body, columnStyles) => {
        const y = doc.lastAutoTable.finalY + 20;
        doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5);
        doc.setTextColor(...BLUE);
        doc.text(title, 40, y);
        autoTable(doc, {
          startY: y + 6,
          head: [head],
          body: body.length ? body : [[`No ${title.toLowerCase()} recorded.`, ...head.slice(1).map(() => '')]],
          theme: 'striped',
          headStyles: headStyle,
          columnStyles,
          styles: { fontSize: 8.5, cellPadding: 4 },
        });
      };

      section('Treatments',
        ['Date', 'Procedure', 'Tooth', 'Dentist', 'Fee'],
        [...rec.treatments].sort((a, b) => (a.date < b.date ? 1 : -1))
          .map((t) => [formatDate(t.date), t.type, t.toothNumber || '-', t.dentistName || '-', rs(t.cost)]),
        { 4: { halign: 'right' } });

      section('Invoices',
        ['Invoice', 'Date', 'Dentist', 'Total', 'Paid', 'Balance', 'Status'],
        [...rec.invoices].sort((a, b) => (a.date < b.date ? 1 : -1))
          .map((i) => [i.invoiceNumber, formatDate(i.date), i.dentistName || '-', rs(i.totalAmount), rs(i.paidAmount), rs(i.balanceDue), i.status]),
        { 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' } });

      section('Payments',
        ['Date', 'Amount', 'Method'],
        [...rec.payments].sort((a, b) => (a.date < b.date ? 1 : -1))
          .map((pay) => [formatDate(pay.date), rs(pay.amount), pay.method || '-']),
        { 1: { halign: 'right' } });

      section('Treatment plans',
        ['Plan', 'Category', 'Status', 'Created', 'Value'],
        rec.plans.map((pl) => [
          pl.title, pl.category || 'General', pl.status, formatDate(pl.createdDate),
          rs(pl.items.reduce((s, it) => s + (Number(it.cost) || 0), 0)),
        ]),
        { 4: { halign: 'right' } });

      section('Prescriptions',
        ['Date', 'Medication', 'Dosage', 'Duration'],
        [...rec.prescriptions].sort((a, b) => (a.date < b.date ? 1 : -1))
          .map((r) => [formatDate(r.date), r.medication, r.dosage || '-', r.duration || '-']),
        {});

      // Footer on every page
      const pages = doc.internal.getNumberOfPages();
      for (let i = 1; i <= pages; i += 1) {
        doc.setPage(i);
        doc.setFontSize(8); doc.setTextColor(130, 130, 130);
        doc.text(
          `${clinicName} · ${p.name} · generated ${formatDate(new Date().toISOString().split('T')[0])}`,
          40, doc.internal.pageSize.getHeight() - 24,
        );
        doc.text(`Page ${i} of ${pages}`, pageW - 40, doc.internal.pageSize.getHeight() - 24, { align: 'right' });
      }

      const safe = (p.name || 'patient').replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase();
      doc.save(`patient-record_${safe}_${patientRef(p.id)}.pdf`);
      notify(`Record downloaded for ${p.name}.`, 'success');
    } catch (err) {
      console.error('Patient record PDF failed:', err);
      notify('Could not generate the record. Please try again.', 'error');
    }
  };

  // ── One patient's statement of account, to send them ──────────────────────
  const downloadStatement = async (rec) => {
    try {
      const { jsPDF } = await import('jspdf');
      const autoTable = (await import('jspdf-autotable')).default;
      const doc = new jsPDF({ unit: 'pt', format: 'a4' });
      writeStatement(doc, autoTable, rec, clinic, paymentSchedules);
      doc.save(statementFileName(rec.patient));
      notify(`Statement downloaded for ${rec.patient.name}.`, 'success');
    } catch (err) {
      console.error('Statement PDF failed:', err);
      notify('Could not generate the statement. Please try again.', 'error');
    }
  };

  // ── Every patient in the list, one statement per page ─────────────────────
  // One file, so it downloads reliably and prints or splits cleanly.
  const downloadAllStatements = async () => {
    if (visible.length === 0) return;
    setBusy('combined');
    try {
      const { jsPDF } = await import('jspdf');
      const autoTable = (await import('jspdf-autotable')).default;
      const doc = new jsPDF({ unit: 'pt', format: 'a4' });
      visible.forEach((rec, idx) => {
        if (idx > 0) doc.addPage();
        writeStatement(doc, autoTable, rec, clinic, paymentSchedules);
      });
      doc.save(`statements_${visible.length}-patients_${new Date().toISOString().split('T')[0]}.pdf`);
      notify(`${visible.length} statement${visible.length !== 1 ? 's' : ''} in one file, a page each.`, 'success');
    } catch (err) {
      console.error('Combined statements failed:', err);
      notify('Could not generate the statements. Please try again.', 'error');
    } finally {
      setBusy('');
    }
  };

  // ── Every patient as its OWN file, for sending individually ───────────────
  // Browsers ask before saving several files at once, so the notice says so
  // before the first one lands rather than leaving the doctor guessing.
  const downloadSeparateStatements = async () => {
    if (visible.length === 0) return;
    setBusy('separate');
    notify(`Preparing ${visible.length} separate files - your browser will ask to allow multiple downloads.`, 'info');
    try {
      const { jsPDF } = await import('jspdf');
      const autoTable = (await import('jspdf-autotable')).default;
      for (const rec of visible) {
        const doc = new jsPDF({ unit: 'pt', format: 'a4' });
        writeStatement(doc, autoTable, rec, clinic, paymentSchedules);
        doc.save(statementFileName(rec.patient));
        // A short gap keeps the browser from dropping saves fired back to back.
        await new Promise((resolve) => { setTimeout(resolve, 350); });
      }
      notify(`${visible.length} statement${visible.length !== 1 ? 's' : ''} saved as separate files.`, 'success');
    } catch (err) {
      console.error('Separate statements failed:', err);
      notify('Could not finish the statements. Please try again.', 'error');
    } finally {
      setBusy('');
    }
  };

  // ── The whole filtered list as one summary PDF ────────────────────────────
  const downloadListPdf = async () => {
    try {
      const { jsPDF } = await import('jspdf');
      const autoTable = (await import('jspdf-autotable')).default;
      const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' });
      const pageW = doc.internal.pageSize.getWidth();
      const BLUE = [15, 76, 129];

      doc.setFillColor(...BLUE);
      doc.rect(0, 0, pageW, 64, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(16);
      doc.text(clinicName, 40, 34);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
      doc.text(`Patient list · ${visible.length} patient${visible.length !== 1 ? 's' : ''}`
        + (statusFilter !== 'All' ? ` · ${statusFilter}` : ''), 40, 50);

      autoTable(doc, {
        startY: 84,
        head: [['Ref', 'Name', 'Gender', 'Age', 'Phone', 'Status', 'Visits', 'Last visit', 'Billed', 'Outstanding']],
        body: visible.map((r) => [
          patientRef(r.patient.id), r.patient.name, r.patient.gender || '-',
          calculateAge(r.patient.dob) || '-', r.patient.phone || '-', r.patient.status,
          r.treatments.length, r.lastVisit ? formatDate(r.lastVisit) : '-',
          rs(r.billed), rs(r.outstanding),
        ]),
        theme: 'striped',
        headStyles: { fillColor: BLUE, textColor: 255, fontStyle: 'bold' },
        columnStyles: { 6: { halign: 'right' }, 8: { halign: 'right' }, 9: { halign: 'right' } },
        styles: { fontSize: 8.5, cellPadding: 4 },
      });

      doc.save(`patient-list_${new Date().toISOString().split('T')[0]}.pdf`);
      notify(`Downloaded ${visible.length} patient${visible.length !== 1 ? 's' : ''}.`, 'success');
    } catch (err) {
      console.error('Patient list PDF failed:', err);
      notify('Could not generate the list. Please try again.', 'error');
    }
  };

  const downloadCsv = () => {
    const rows = [
      ['Ref', 'Name', 'Gender', 'Date of birth', 'Age', 'Phone', 'Email', 'Address',
        'Blood group', 'Allergies', 'Status', 'Registered', 'Treatments', 'Last visit',
        'Billed', 'Paid', 'Outstanding'],
      ...visible.map((r) => [
        patientRef(r.patient.id), r.patient.name, r.patient.gender, r.patient.dob,
        calculateAge(r.patient.dob), r.patient.phone, r.patient.email, r.patient.address,
        r.patient.bloodGroup, r.patient.allergies, r.patient.status, r.patient.registrationDate,
        r.treatments.length, r.lastVisit, r.billed, r.paid, r.outstanding,
      ]),
    ];
    const csv = rows.map((r) => r.map(csvEscape).join(',')).join('\n');
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `patient-data_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Patient data exported to CSV.', 'success');
  };

  const cards = [
    { label: 'Patients', value: totals.patients, icon: <PeopleIcon />, bg: '#EEF2FF', color: colors.primary },
    { label: 'Treatments Recorded', value: totals.treatments, icon: <TreatIcon />, bg: '#F0FDF4', color: '#0D9488' },
    { label: 'Outstanding', value: formatCurrency(totals.outstanding), icon: <MoneyIcon />, bg: '#FEF2F2', color: colors.error },
  ];

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 2 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Box sx={{ p: 1.25, borderRadius: '12px', bgcolor: '#EEF2FF', color: colors.primary, display: 'flex' }}>
            <RecordsIcon />
          </Box>
          <Box>
            <Typography sx={{ fontWeight: 800, fontSize: '1.25rem', color: colors.textPrimary, letterSpacing: '-0.02em' }}>
              Patient Records
            </Typography>
            <Typography variant="body2" sx={{ color: colors.textSecondary, mt: 0.25 }}>
              Every patient&apos;s details, history and account - download one file or the whole list.
            </Typography>
          </Box>
        </Box>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          <Button
            variant="outlined"
            startIcon={<CsvIcon sx={{ fontSize: 18 }} />}
            onClick={downloadCsv}
            disabled={visible.length === 0}
            sx={{ borderRadius: '8px', fontWeight: 700, textTransform: 'none' }}
          >
            CSV
          </Button>
          <Button
            variant="outlined"
            startIcon={<PdfIcon sx={{ fontSize: 18 }} />}
            onClick={downloadListPdf}
            disabled={visible.length === 0 || Boolean(busy)}
            sx={{ borderRadius: '8px', fontWeight: 700, textTransform: 'none' }}
          >
            List PDF
          </Button>
          <Button
            variant="outlined"
            startIcon={<StatementIcon sx={{ fontSize: 18 }} />}
            onClick={downloadSeparateStatements}
            disabled={visible.length === 0 || Boolean(busy)}
            sx={{ borderRadius: '8px', fontWeight: 700, textTransform: 'none' }}
          >
            {busy === 'separate' ? 'Saving…' : 'Separate files'}
          </Button>
          <Button
            variant="contained"
            startIcon={<StatementIcon sx={{ fontSize: 18 }} />}
            onClick={downloadAllStatements}
            disabled={visible.length === 0 || Boolean(busy)}
            sx={{ borderRadius: '8px', fontWeight: 700, textTransform: 'none' }}
          >
            {busy === 'combined' ? 'Building…' : `All statements (${visible.length})`}
          </Button>
        </Stack>
      </Box>

      <Grid container spacing={2}>
        {cards.map((c) => (
          <Grid item xs={12} sm={4} key={c.label}>
            <Card sx={{ borderRadius: '12px' }}>
              <Box sx={{ p: '18px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Box>
                  <Typography variant="caption" sx={{ color: colors.textSecondary, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em', fontSize: '0.68rem' }}>
                    {c.label}
                  </Typography>
                  <Typography sx={{ fontWeight: 800, fontSize: '1.5rem', color: colors.textPrimary, letterSpacing: '-0.02em', mt: 0.25 }}>
                    {c.value}
                  </Typography>
                </Box>
                <Box sx={{ p: 1.25, borderRadius: '10px', bgcolor: c.bg, color: c.color, display: 'flex', fontSize: 22 }}>{c.icon}</Box>
              </Box>
            </Card>
          </Grid>
        ))}
      </Grid>

      <TableContainer component={Card} sx={{ borderRadius: '12px' }}>
        <Box sx={{ px: 2.5, py: 2, borderBottom: `1px solid ${colors.border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
          <Typography variant="subtitle2" fontWeight={700}>
            All Patients {visible.length !== patients.length ? `(${visible.length} of ${patients.length})` : `(${patients.length})`}
          </Typography>
          <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap>
            <TextField
              size="small"
              placeholder="Search name, phone, email or ref…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              sx={{ minWidth: 260 }}
            />
            <TextField
              select
              size="small"
              label="Status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              sx={{ minWidth: 150 }}
            >
              <MenuItem value="All">All</MenuItem>
              {PATIENT_STATUSES.map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
            </TextField>
            <Button
              size="small"
              onClick={() => setOwingOnly((v) => !v)}
              sx={{
                textTransform: 'none', fontWeight: 700, fontSize: '0.78rem', borderRadius: '8px', px: 1.75,
                border: `1px solid ${owingOnly ? colors.error : colors.border}`,
                bgcolor: owingOnly ? '#FEF2F2' : colors.surface,
                color: owingOnly ? colors.error : colors.textSecondary,
                '&:hover': { bgcolor: owingOnly ? '#FEF2F2' : colors.surfaceAlt },
              }}
            >
              Owing only
            </Button>
          </Stack>
        </Box>
        <Box sx={{ overflowX: 'auto' }}>
          <Table sx={{ minWidth: 900 }}>
            <TableHead>
              <TableRow>
                <TableCell>Patient</TableCell>
                <TableCell>Contact</TableCell>
                <TableCell>Status</TableCell>
                <TableCell align="right">Visits</TableCell>
                <TableCell>Last visit</TableCell>
                <TableCell align="right">Billed</TableCell>
                <TableCell align="right">Outstanding</TableCell>
                <TableCell align="right">Download</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {visible.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} align="center" sx={{ py: 6 }}>
                    <Typography variant="body2" fontWeight={600} sx={{ mb: 0.5 }}>
                      {patients.length === 0 ? 'No patients registered yet' : 'No patients match this search'}
                    </Typography>
                    <Typography variant="caption" sx={{ color: colors.textSecondary }}>
                      {patients.length === 0 ? 'Add a patient on the Patients page to see them here.' : 'Try a different name, phone number or status.'}
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : visible.map((r) => (
                <TableRow key={r.patient.id} hover>
                  <TableCell>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
                      <Avatar sx={{ width: 32, height: 32, fontSize: '0.74rem', fontWeight: 700, bgcolor: avatarColor(r.patient.name) }}>
                        {initials(r.patient.name)}
                      </Avatar>
                      <Box sx={{ minWidth: 0 }}>
                        <Typography
                          variant="body2"
                          onClick={() => navigate(`/patients/${r.patient.id}`)}
                          sx={{ fontWeight: 700, fontSize: '0.86rem', color: colors.primary, cursor: 'pointer', '&:hover': { textDecoration: 'underline' } }}
                        >
                          {r.patient.name}
                        </Typography>
                        <Typography variant="caption" sx={{ color: colors.textSecondary, fontFamily: 'monospace' }}>
                          {patientRef(r.patient.id)}
                          {calculateAge(r.patient.dob) ? ` · ${calculateAge(r.patient.dob)}y` : ''}
                          {r.patient.gender ? ` · ${r.patient.gender}` : ''}
                        </Typography>
                      </Box>
                    </Box>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2" sx={{ fontSize: '0.82rem' }}>{r.patient.phone || '-'}</Typography>
                    {r.patient.email && (
                      <Typography variant="caption" sx={{ color: colors.textSecondary }}>{r.patient.email}</Typography>
                    )}
                  </TableCell>
                  <TableCell><StatusBadge status={r.patient.status} /></TableCell>
                  <TableCell align="right"><Typography variant="body2">{r.treatments.length}</Typography></TableCell>
                  <TableCell>
                    <Typography variant="body2" sx={{ fontSize: '0.82rem', color: r.lastVisit ? 'inherit' : colors.textLight }}>
                      {r.lastVisit ? formatDate(r.lastVisit) : '-'}
                    </Typography>
                  </TableCell>
                  <TableCell align="right"><Typography variant="body2">{formatCurrency(r.billed)}</Typography></TableCell>
                  <TableCell align="right">
                    <Typography variant="body2" sx={{ fontWeight: 700, color: r.outstanding > 0 ? colors.error : colors.textSecondary }}>
                      {formatCurrency(r.outstanding)}
                    </Typography>
                  </TableCell>
                  <TableCell align="right">
                    <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                      <Button
                        size="small"
                        startIcon={<StatementIcon sx={{ fontSize: 16 }} />}
                        onClick={() => downloadStatement(r)}
                        sx={{ textTransform: 'none', fontWeight: 700, fontSize: '0.75rem', whiteSpace: 'nowrap' }}
                      >
                        Statement
                      </Button>
                      <Button
                        size="small"
                        color="inherit"
                        startIcon={<PdfIcon sx={{ fontSize: 16 }} />}
                        onClick={() => downloadPatientPdf(r)}
                        sx={{ textTransform: 'none', fontWeight: 600, fontSize: '0.75rem', whiteSpace: 'nowrap', color: colors.textSecondary }}
                      >
                        Record
                      </Button>
                    </Stack>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
        {visible.length > 0 && (
          <Box sx={{ px: 2.5, py: 1.5, borderTop: `1px solid ${colors.border}`, bgcolor: colors.surfaceAlt, display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
            <Chip label="Statement" size="small" sx={{ height: 20, fontSize: '0.65rem', fontWeight: 700 }} />
            <Typography variant="caption" sx={{ color: colors.textSecondary }}>
              Charges, payments, balance and any payment plan - the bill to send the patient.
            </Typography>
            <Chip label="Record" size="small" variant="outlined" sx={{ height: 20, fontSize: '0.65rem', fontWeight: 700 }} />
            <Typography variant="caption" sx={{ color: colors.textSecondary }}>
              The full clinical file, for the clinic.
            </Typography>
          </Box>
        )}
      </TableContainer>
    </Box>
  );
}
