import { useMemo, useState } from 'react';
import {
  Avatar,
  Box,
  Button,
  Card,
  Chip,
  Grid,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  NotificationsActive as OverdueIcon,
  Phone as PhoneIcon,
  Chat as WhatsAppIcon,
  RequestQuote as StatementIcon,
  Payment as CollectIcon,
  PictureAsPdf as PdfIcon,
  TableChart as CsvIcon,
  People as PeopleIcon,
  HourglassEmpty as AgeIcon,
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { useClinicData } from '../hooks/useClinicData';
import { useNotification } from '../hooks/useNotification';
import { formatCurrency, formatDate, patientRef } from '../utils/helpers';
import { summariseSchedule } from '../utils/paymentPlan';
import { writeStatement, statementFileName } from '../utils/statementPdf';
import { drawLetterhead, drawFooters, loadClinicLogo, BRAND_NAVY } from '../utils/pdfBrand';
import TablePager from '../components/common/TablePager';
import { usePagedRows } from '../hooks/usePagedRows';
import { colors } from '../theme/theme';

const rs = (n) => `Rs ${Math.round(Number(n) || 0).toLocaleString('en-US')}`;
const AVATAR_COLORS = ['#2563EB', '#7C3AED', '#059669', '#D97706', '#DC2626', '#0D9488', '#DB2777'];
const avatarColor = (name) => AVATAR_COLORS[(name?.charCodeAt(0) || 0) % AVATAR_COLORS.length];
const initials = (name) => (name || '?').split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase();

const csvEscape = (v) => {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const daysBetween = (fromStr, toStr) => {
  const a = new Date(`${fromStr}T00:00:00`);
  const b = new Date(`${toStr}T00:00:00`);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return 0;
  return Math.max(0, Math.round((b - a) / 864e5));
};

// Standard ageing buckets, so "chase these first" is obvious at a glance.
const BUCKETS = [
  { key: '1-30', label: '1 - 30 days', min: 1, max: 30, color: '#D97706', bg: '#FFFBEB' },
  { key: '31-60', label: '31 - 60 days', min: 31, max: 60, color: '#EA580C', bg: '#FFF7ED' },
  { key: '60+', label: 'Over 60 days', min: 61, max: Infinity, color: '#DC2626', bg: '#FEF2F2' },
];
const bucketFor = (days) => BUCKETS.find((b) => days >= b.min && days <= b.max) || BUCKETS[0];

// A phone number as WhatsApp expects it: digits only, with Pakistan's country
// code in place of a leading 0.
const waNumber = (phone) => {
  const digits = (phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('92')) return digits;
  if (digits.startsWith('0')) return '92' + digits.slice(1);
  return digits;
};

export default function OverduePayments() {
  const { patients, invoices, payments, paymentSchedules, locations } = useClinicData();
  const { notify } = useNotification();
  const navigate = useNavigate();

  const [query, setQuery] = useState('');
  const [bucketFilter, setBucketFilter] = useState('All');
  const [sortBy, setSortBy] = useState('days');

  const today = new Date().toISOString().split('T')[0];
  const clinic = useMemo(() => locations?.find((l) => l.isPrimary) || locations?.[0], [locations]);
  const clinicName = clinic?.name || 'Dr. Zaid Dental Care';

  // One row per PATIENT, not per invoice: the front desk makes one call, not
  // one call per bill. The oldest unpaid invoice sets how overdue they are.
  const rows = useMemo(() => {
    const byPatient = new Map();

    invoices.forEach((inv) => {
      const balance = Number(inv.balanceDue) || 0;
      if (balance <= 0 || inv.status === 'Waived') return;
      if (!inv.dueDate || inv.dueDate >= today) return; // not yet due

      const patient = patients.find((p) => p.id === inv.patientId);
      const key = inv.patientId;
      if (!byPatient.has(key)) {
        byPatient.set(key, {
          patientId: key,
          patient,
          name: patient?.name || inv.patientName,
          phone: patient?.phone || '',
          overdue: 0,
          invoices: [],
          oldestDue: inv.dueDate,
        });
      }
      const row = byPatient.get(key);
      row.overdue += balance;
      row.invoices.push(inv);
      if (inv.dueDate < row.oldestDue) row.oldestDue = inv.dueDate;
    });

    // A missed installment is money owed too, even when the invoice as a whole
    // is not yet past its own due date.
    paymentSchedules.filter((s) => s.status !== 'Cancelled').forEach((sched) => {
      const inv = invoices.find((i) => i.id === sched.invoiceId);
      if (!inv || (Number(inv.balanceDue) || 0) <= 0) return;
      const summary = summariseSchedule(sched, inv.paidAmount ?? 0, today);
      if (summary.overdue <= 0) return;

      const patient = patients.find((p) => p.id === inv.patientId);
      const key = inv.patientId;
      if (!byPatient.has(key)) {
        const firstLate = summary.rows.find((r) => r.outstanding > 0 && r.dueDate < today);
        byPatient.set(key, {
          patientId: key,
          patient,
          name: patient?.name || inv.patientName,
          phone: patient?.phone || '',
          overdue: summary.overdue,
          invoices: [inv],
          oldestDue: firstLate?.dueDate || today,
          fromPlan: true,
        });
      } else {
        const row = byPatient.get(key);
        if (!row.invoices.some((i) => i.id === inv.id)) {
          row.invoices.push(inv);
          row.overdue += summary.overdue;
        }
        row.fromPlan = true;
      }
    });

    return [...byPatient.values()].map((r) => {
      const paid = payments
        .filter((p) => p.patientId === r.patientId)
        .map((p) => p.date)
        .sort();
      const days = daysBetween(r.oldestDue, today);
      return { ...r, days, bucket: bucketFor(days), lastPaid: paid[paid.length - 1] || '' };
    });
  }, [invoices, patients, payments, paymentSchedules, today]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = rows.filter((r) => {
      if (bucketFilter !== 'All' && r.bucket.key !== bucketFilter) return false;
      if (!q) return true;
      return [r.name, r.phone].some((v) => (v || '').toLowerCase().includes(q));
    });
    return list.sort((a, b) => (sortBy === 'amount' ? b.overdue - a.overdue : b.days - a.days));
  }, [rows, query, bucketFilter, sortBy]);

  const pager = usePagedRows(visible, 25);

  const totals = useMemo(() => ({
    patients: rows.length,
    amount: rows.reduce((s, r) => s + r.overdue, 0),
    oldest: rows.reduce((m, r) => Math.max(m, r.days), 0),
    byBucket: BUCKETS.map((b) => ({
      ...b,
      count: rows.filter((r) => r.bucket.key === b.key).length,
      amount: rows.filter((r) => r.bucket.key === b.key).reduce((s, r) => s + r.overdue, 0),
    })),
  }), [rows]);

  // ── Contacting the patient ───────────────────────────────────────────────
  const callHref = (phone) => `tel:${(phone || '').replace(/\s/g, '')}`;

  const whatsappHref = (row) => {
    const num = waNumber(row.phone);
    if (!num) return '';
    const message =
      `Assalam o Alaikum ${row.name}, this is ${clinicName}. `
      + `Our records show an outstanding balance of ${rs(row.overdue)} on your account, `
      + `due since ${formatDate(row.oldestDue)}. `
      + `Please let us know a convenient time to settle it, or contact us to arrange a payment plan. `
      + `Thank you.`;
    return `https://wa.me/${num}?text=${encodeURIComponent(message)}`;
  };

  // ── A printable call list ────────────────────────────────────────────────
  const downloadPdf = async () => {
    try {
      const { jsPDF } = await import('jspdf');
      const autoTable = (await import('jspdf-autotable')).default;
      const logo = await loadClinicLogo();
      const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' });
      const top = drawLetterhead(
        doc, clinic, 'OVERDUE ACCOUNTS',
        `${visible.length} patient${visible.length !== 1 ? 's' : ''} · ${rs(visible.reduce((s, r) => s + r.overdue, 0))} outstanding`,
        logo,
      );
      autoTable(doc, {
        startY: top + 20,
        head: [['Patient', 'Phone', 'Overdue since', 'Days', 'Bills', 'Last payment', 'Amount due']],
        body: visible.length
          ? visible.map((r) => [
            r.name, r.phone || '-', formatDate(r.oldestDue), r.days, r.invoices.length,
            r.lastPaid ? formatDate(r.lastPaid) : 'Never', rs(r.overdue),
          ])
          : [['No overdue accounts.', '', '', '', '', '', '']],
        theme: 'striped',
        headStyles: { fillColor: BRAND_NAVY, textColor: 255, fontStyle: 'bold' },
        columnStyles: { 3: { halign: 'right' }, 4: { halign: 'right' }, 6: { halign: 'right' } },
        styles: { fontSize: 8.5, cellPadding: 4 },
      });
      drawFooters(doc, clinicName, `Overdue accounts · ${formatDate(today)}`);
      doc.save(`overdue-accounts_${today}.pdf`);
      notify(`Call list downloaded - ${visible.length} patient${visible.length !== 1 ? 's' : ''}.`, 'success');
    } catch (err) {
      console.error('Overdue PDF failed:', err);
      notify('Could not generate the list. Please try again.', 'error');
    }
  };

  const downloadCsv = () => {
    const data = [
      ['Patient', 'Ref', 'Phone', 'Overdue since', 'Days overdue', 'Bills', 'Last payment', 'Amount due'],
      ...visible.map((r) => [
        r.name, patientRef(r.patientId), r.phone, r.oldestDue, r.days,
        r.invoices.length, r.lastPaid, r.overdue,
      ]),
    ];
    const csv = data.map((r) => r.map(csvEscape).join(',')).join('\n');
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `overdue-accounts_${today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Overdue list exported to CSV.', 'success');
  };

  const downloadStatement = async (row) => {
    try {
      const { jsPDF } = await import('jspdf');
      const autoTable = (await import('jspdf-autotable')).default;
      const logo = await loadClinicLogo();
      const pInvoices = invoices.filter((i) => i.patientId === row.patientId);
      const rec = {
        patient: row.patient || { id: row.patientId, name: row.name, phone: row.phone },
        invoices: pInvoices,
        payments: payments.filter((p) => p.patientId === row.patientId),
        billed: pInvoices.reduce((s, i) => s + (Number(i.totalAmount) || 0), 0),
        paid: pInvoices.reduce((s, i) => s + (Number(i.paidAmount) || 0), 0),
        outstanding: pInvoices.reduce((s, i) => s + (Number(i.balanceDue) || 0), 0),
      };
      const doc = new jsPDF({ unit: 'pt', format: 'a4' });
      writeStatement(doc, autoTable, rec, clinic, paymentSchedules, logo);
      drawFooters(doc, clinicName, `Statement for ${row.name}`);
      doc.save(statementFileName(rec.patient));
      notify(`Statement downloaded for ${row.name}.`, 'success');
    } catch (err) {
      console.error('Statement failed:', err);
      notify('Could not generate the statement. Please try again.', 'error');
    }
  };

  const cards = [
    { label: 'Patients Overdue', value: totals.patients, icon: <PeopleIcon />, bg: '#FEF2F2', color: colors.error },
    { label: 'Total Overdue', value: formatCurrency(totals.amount), icon: <OverdueIcon />, bg: '#FEF2F2', color: colors.error },
    { label: 'Oldest', value: totals.oldest ? `${totals.oldest} days` : '-', icon: <AgeIcon />, bg: '#FFFBEB', color: '#D97706' },
  ];

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 2 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Box sx={{ p: 1.25, borderRadius: '12px', bgcolor: '#FEF2F2', color: colors.error, display: 'flex' }}>
            <OverdueIcon />
          </Box>
          <Box>
            <Typography sx={{ fontWeight: 800, fontSize: '1.25rem', color: colors.textPrimary, letterSpacing: '-0.02em' }}>
              Overdue Payments
            </Typography>
            <Typography variant="body2" sx={{ color: colors.textSecondary, mt: 0.25 }}>
              Patients past their due date, oldest first - with their number, so you can call them.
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
            variant="contained"
            startIcon={<PdfIcon sx={{ fontSize: 18 }} />}
            onClick={downloadPdf}
            disabled={visible.length === 0}
            sx={{ borderRadius: '8px', fontWeight: 700, textTransform: 'none' }}
          >
            Call list PDF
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

      {/* How old the debt is - chase the right end first. */}
      <Card sx={{ borderRadius: '12px' }}>
        <Box sx={{ p: '16px 20px' }}>
          <Typography variant="caption" sx={{ color: colors.textSecondary, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em', fontSize: '0.68rem' }}>
            How long overdue
          </Typography>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mt: 1.25 }}>
            {totals.byBucket.map((b) => {
              const active = bucketFilter === b.key;
              return (
                <Box
                  key={b.key}
                  onClick={() => setBucketFilter(active ? 'All' : b.key)}
                  sx={{
                    flex: 1, px: 2, py: 1.25, borderRadius: '10px', bgcolor: b.bg, cursor: 'pointer',
                    border: `1px solid ${active ? b.color : 'transparent'}`,
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  }}
                >
                  <Box>
                    <Typography variant="body2" sx={{ fontWeight: 700, color: b.color }}>{b.label}</Typography>
                    <Typography variant="caption" sx={{ color: colors.textSecondary }}>
                      {b.count} patient{b.count !== 1 ? 's' : ''}
                    </Typography>
                  </Box>
                  <Typography sx={{ fontWeight: 800, color: b.color }}>{formatCurrency(b.amount)}</Typography>
                </Box>
              );
            })}
          </Stack>
          {bucketFilter !== 'All' && (
            <Typography variant="caption" sx={{ color: colors.textSecondary, display: 'block', mt: 1 }}>
              Showing {bucketFilter} only — click the band again to show everyone.
            </Typography>
          )}
        </Box>
      </Card>

      <TableContainer component={Card} sx={{ borderRadius: '12px' }}>
        <Box sx={{ px: 2.5, py: 2, borderBottom: `1px solid ${colors.border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
          <Typography variant="subtitle2" fontWeight={700}>
            {visible.length} to contact
          </Typography>
          <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap>
            <TextField
              size="small"
              placeholder="Search name or phone…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              sx={{ minWidth: 220 }}
            />
            <Button
              size="small"
              onClick={() => setSortBy(sortBy === 'days' ? 'amount' : 'days')}
              sx={{ textTransform: 'none', fontWeight: 700, fontSize: '0.78rem', borderRadius: '8px', px: 1.75, border: `1px solid ${colors.border}`, color: colors.textSecondary }}
            >
              Sort: {sortBy === 'days' ? 'oldest first' : 'largest first'}
            </Button>
          </Stack>
        </Box>
        <Box sx={{ overflowX: 'auto' }}>
          <Table sx={{ minWidth: 960 }}>
            <TableHead>
              <TableRow>
                <TableCell>Patient</TableCell>
                <TableCell>Phone</TableCell>
                <TableCell>Overdue since</TableCell>
                <TableCell align="right">Days</TableCell>
                <TableCell align="right">Bills</TableCell>
                <TableCell>Last payment</TableCell>
                <TableCell align="right">Amount due</TableCell>
                <TableCell align="right">Contact</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {visible.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} align="center" sx={{ py: 6 }}>
                    <Typography variant="body2" fontWeight={600} sx={{ mb: 0.5 }}>
                      {rows.length === 0 ? 'Nothing overdue' : 'No one matches this filter'}
                    </Typography>
                    <Typography variant="caption" sx={{ color: colors.textSecondary }}>
                      {rows.length === 0
                        ? 'Every patient is either paid up or still within their due date.'
                        : 'Try a different search or band.'}
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : pager.paged.map((r) => (
                <TableRow key={r.patientId} hover>
                  <TableCell>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
                      <Avatar sx={{ width: 32, height: 32, fontSize: '0.74rem', fontWeight: 700, bgcolor: avatarColor(r.name) }}>
                        {initials(r.name)}
                      </Avatar>
                      <Box sx={{ minWidth: 0 }}>
                        <Typography
                          variant="body2"
                          onClick={() => navigate(`/patients/${r.patientId}`)}
                          sx={{ fontWeight: 700, fontSize: '0.86rem', color: colors.primary, cursor: 'pointer', '&:hover': { textDecoration: 'underline' } }}
                        >
                          {r.name}
                        </Typography>
                        <Typography variant="caption" sx={{ color: colors.textSecondary, fontFamily: 'monospace' }}>
                          {patientRef(r.patientId)}
                        </Typography>
                      </Box>
                    </Box>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2" sx={{ fontSize: '0.84rem', fontFamily: 'monospace' }}>
                      {r.phone || <Box component="span" sx={{ color: colors.error }}>no number</Box>}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2" sx={{ fontSize: '0.82rem' }}>{formatDate(r.oldestDue)}</Typography>
                  </TableCell>
                  <TableCell align="right">
                    <Chip
                      label={r.days}
                      size="small"
                      sx={{ height: 22, fontWeight: 800, fontSize: '0.72rem', bgcolor: r.bucket.bg, color: r.bucket.color }}
                    />
                  </TableCell>
                  <TableCell align="right"><Typography variant="body2">{r.invoices.length}</Typography></TableCell>
                  <TableCell>
                    <Typography variant="body2" sx={{ fontSize: '0.82rem', color: r.lastPaid ? 'inherit' : colors.error }}>
                      {r.lastPaid ? formatDate(r.lastPaid) : 'Never paid'}
                    </Typography>
                  </TableCell>
                  <TableCell align="right">
                    <Typography sx={{ fontWeight: 800, color: colors.error }}>{formatCurrency(r.overdue)}</Typography>
                  </TableCell>
                  <TableCell align="right">
                    <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                      {r.phone && (
                        <>
                          <Tooltip title={`Call ${r.phone}`}>
                            <Button
                              size="small"
                              component="a"
                              href={callHref(r.phone)}
                              sx={{ minWidth: 0, px: 1, color: colors.textSecondary }}
                            >
                              <PhoneIcon sx={{ fontSize: 17 }} />
                            </Button>
                          </Tooltip>
                          <Tooltip title="WhatsApp a reminder">
                            <Button
                              size="small"
                              component="a"
                              href={whatsappHref(r)}
                              target="_blank"
                              rel="noopener noreferrer"
                              sx={{ minWidth: 0, px: 1, color: '#0D9488' }}
                            >
                              <WhatsAppIcon sx={{ fontSize: 17 }} />
                            </Button>
                          </Tooltip>
                        </>
                      )}
                      <Tooltip title="Download their statement">
                        <Button size="small" onClick={() => downloadStatement(r)} sx={{ minWidth: 0, px: 1, color: colors.textSecondary }}>
                          <StatementIcon sx={{ fontSize: 17 }} />
                        </Button>
                      </Tooltip>
                      <Tooltip title="Take a payment">
                        <Button size="small" onClick={() => navigate('/billing')} sx={{ minWidth: 0, px: 1, color: colors.primary }}>
                          <CollectIcon sx={{ fontSize: 17 }} />
                        </Button>
                      </Tooltip>
                    </Stack>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
        <TablePager pager={pager} label="Patients per page" />
      </TableContainer>
    </Box>
  );
}
