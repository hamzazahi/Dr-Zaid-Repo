import { useCallback, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  Card,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  IconButton,
  InputAdornment,
  Menu,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import {
  Add as AddIcon,
  ReceiptLong as TotalIcon,
  CalendarMonth as MonthIcon,
  HourglassEmpty as PendingIcon,
  Category as CategoryIcon,
  Search as SearchIcon,
  MoreVert as MoreIcon,
  Tune as ManageIcon,
  DeleteOutline as RemoveIcon,
  ReceiptLong as BillIcon,
} from '@mui/icons-material';
import { useClinicData } from '../hooks/useClinicData';
import { useNotification } from '../hooks/useNotification';
import { formatCurrency, formatDate } from '../utils/helpers';
import { EXPENSE_KINDS, EXPENSE_KIND_BY_KEY } from '../utils/constants';
import ConfirmDialog from '../components/common/ConfirmDialog';
import { colors } from '../theme/theme';

const CATEGORIES = ['Rent', 'Salaries', 'Supplies', 'Lab Fees', 'Utilities', 'Equipment', 'Marketing', 'Maintenance', 'Other'];
const METHODS = ['Cash', 'Bank Transfer', 'Credit Card', 'Cheque'];

const CAT_COLOR = {
  Rent: '#7C3AED', Salaries: '#2563EB', Supplies: '#0D9488', 'Lab Fees': '#0369A1',
  Utilities: '#D97706', Equipment: '#DB2777', Marketing: '#DC2626', Maintenance: '#15803D', Other: '#475569',
};

const STATUS_CFG = {
  Paid:    { bg: '#ECFDF5', color: '#065F46', dot: '#10B981' },
  Pending: { bg: '#FFFBEB', color: '#92400E', dot: '#F59E0B' },
};

const DATE_INPUT_SX = {
  border: '1px solid #DFE4EC', borderRadius: '7px', bgcolor: '#FBFCFE', px: '12px', py: '14px',
  fontSize: '0.9rem', fontFamily: 'inherit', color: '#1F2937', width: '100%', boxSizing: 'border-box',
  colorScheme: 'light', cursor: 'pointer',
  '&:hover': { borderColor: '#0F4C81' }, '&:focus': { outline: 'none', borderColor: '#0F4C81' },
};

const todayStr = () => new Date().toISOString().split('T')[0];
const monthKey = (d) => (d || '').slice(0, 7);

function CategoryChip({ category }) {
  const color = CAT_COLOR[category] || CAT_COLOR.Other;
  return (
    <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: '6px', px: '8px', py: '3px', borderRadius: '6px', bgcolor: `${color}14` }}>
      <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: color }} />
      <Typography sx={{ fontSize: '0.7rem', fontWeight: 700, color }}>{category}</Typography>
    </Box>
  );
}

function StatusPill({ status }) {
  const c = STATUS_CFG[status] || STATUS_CFG.Paid;
  return (
    <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: '5px', px: '8px', py: '3px', borderRadius: '6px', bgcolor: c.bg }}>
      <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: c.dot }} />
      <Typography sx={{ fontSize: '0.7rem', fontWeight: 600, color: c.color }}>{status}</Typography>
    </Box>
  );
}

const emptyForm = (kind = 'Daily') => ({
  kind,
  date: todayStr(),
  category: EXPENSE_KIND_BY_KEY[kind]?.category || 'Other',
  vendor: '',
  description: '',
  amount: '',
  method: kind === 'Daily' ? 'Cash' : 'Bank Transfer',
  status: 'Paid',
  billNo: '',
  billDate: '',
});

const KIND_LABEL = Object.fromEntries(EXPENSE_KINDS.map((k) => [k.key, k.label]));

// The clinic's own names, in one place. Adding a lab or an assistant is data,
// not a code change - and a name added by mistake can be taken off again.
// Names that come from the Staff page are not listed here: they are managed
// on that page, and removing one here would not remove the person.
function ManageListsDialog({ open, onClose, options, onAdd, onRemove, notify }) {
  const [drafts, setDrafts] = useState({});
  const [pendingRemove, setPendingRemove] = useState(null);

  const add = (kind) => {
    const name = (drafts[kind] || '').trim();
    if (!name) return;
    onAdd(kind, name);
    setDrafts((prev) => ({ ...prev, [kind]: '' }));
    notify(`"${name}" added to ${KIND_LABEL[kind]}.`, 'success');
  };

  return (
    <>
      <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 700, borderBottom: `1px solid ${colors.border}` }}>
          Your expense lists
          <Typography variant="caption" sx={{ display: 'block', color: colors.textSecondary, fontWeight: 400, mt: 0.25 }}>
            The names you pick from when recording an expense. Add your own - these are yours, not a fixed list.
          </Typography>
        </DialogTitle>
        <DialogContent sx={{ p: 3 }}>
          <Stack spacing={3}>
            {EXPENSE_KINDS.map((k) => {
              const names = options.filter((o) => o.kind === k.key).sort((a, b) => a.name.localeCompare(b.name));
              return (
                <Box key={k.key}>
                  <Typography sx={{ fontSize: '0.8rem', fontWeight: 700, color: k.color, mb: 1 }}>{k.label}</Typography>
                  <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 1.25 }}>
                    {names.length === 0 && (
                      <Typography variant="caption" sx={{ color: colors.textSecondary }}>
                        Nothing saved yet{k.key === 'Payroll' ? ' - staff from the Staff page are offered automatically.' : '.'}
                      </Typography>
                    )}
                    {names.map((o) => (
                      <Chip
                        key={o.id}
                        label={o.name}
                        size="small"
                        onDelete={() => setPendingRemove(o)}
                        deleteIcon={<RemoveIcon sx={{ fontSize: 16 }} />}
                        sx={{ bgcolor: `${k.color}14`, color: k.color, fontWeight: 600 }}
                      />
                    ))}
                  </Stack>
                  <Stack direction="row" spacing={1}>
                    <TextField
                      size="small"
                      fullWidth
                      placeholder={`Add a ${k.pickLabel.toLowerCase()}…`}
                      value={drafts[k.key] || ''}
                      onChange={(e) => setDrafts((prev) => ({ ...prev, [k.key]: e.target.value }))}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(k.key); } }}
                    />
                    <Button onClick={() => add(k.key)} variant="outlined" sx={{ fontWeight: 700, textTransform: 'none', whiteSpace: 'nowrap' }}>
                      Add
                    </Button>
                  </Stack>
                </Box>
              );
            })}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2, borderTop: `1px solid ${colors.border}` }}>
          <Button onClick={onClose} variant="contained" sx={{ fontWeight: 700 }}>Done</Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={Boolean(pendingRemove)}
        title={`Remove "${pendingRemove?.name || ''}" from the list?`}
        message="Expenses already recorded against this name are not affected - only the pick-list changes."
        onConfirm={() => { onRemove(pendingRemove.id); notify(`"${pendingRemove.name}" removed from the list.`, 'success'); }}
        onClose={() => setPendingRemove(null)}
      />
    </>
  );
}

export default function Expenses() {
  const {
    expenses, addExpense, updateExpenseStatus, deleteExpense,
    expenseOptions, addExpenseOption, deleteExpenseOption, staff,
  } = useClinicData();
  const { notify } = useNotification();
  const dateRef = useRef(null);

  const [openDialog, setOpenDialog] = useState(false);
  const [openLists, setOpenLists] = useState(false);
  const [form, setForm] = useState(emptyForm());
  const [formError, setFormError] = useState('');
  const [q, setQ] = useState('');
  const [catFilter, setCatFilter] = useState('All');
  const [kindFilter, setKindFilter] = useState('All');
  const [menuAnchor, setMenuAnchor] = useState(null);
  const [menuExpense, setMenuExpense] = useState(null);

  const stats = useMemo(() => {
    const thisMonth = monthKey(todayStr());
    return {
      total: expenses.reduce((s, e) => s + (e.amount || 0), 0),
      month: expenses.filter((e) => monthKey(e.date) === thisMonth).reduce((s, e) => s + (e.amount || 0), 0),
      pending: expenses.filter((e) => e.status === 'Pending').reduce((s, e) => s + (e.amount || 0), 0),
      count: expenses.length,
    };
  }, [expenses]);

  const breakdown = useMemo(() => {
    const map = {};
    expenses.forEach((e) => { map[e.category] = (map[e.category] || 0) + (e.amount || 0); });
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [expenses]);

  const filtered = useMemo(() => expenses.filter((e) => {
    const qLow = q.trim().toLowerCase();
    const matchQ = !qLow
      || e.vendor?.toLowerCase().includes(qLow)
      || e.description?.toLowerCase().includes(qLow)
      || e.category?.toLowerCase().includes(qLow)
      || e.billNo?.toLowerCase().includes(qLow);
    const matchCat = catFilter === 'All' || e.category === catFilter;
    const matchKind = kindFilter === 'All' || (e.kind || 'General') === kindFilter;
    return matchQ && matchCat && matchKind;
  }), [expenses, q, catFilter, kindFilter]);

  // The names this clinic uses for the kind of expense being entered. Payroll
  // also offers the people already on the Staff page, so an assistant who is
  // recorded there does not have to be typed in again.
  const namesFor = useCallback((kind) => {
    const saved = expenseOptions.filter((o) => o.kind === kind).map((o) => o.name);
    const fromStaff = kind === 'Payroll'
      ? staff.filter((m) => m.status !== 'Inactive').map((m) => m.name)
      : [];
    return [...new Set([...saved, ...fromStaff])].sort((a, b) => a.localeCompare(b));
  }, [expenseOptions, staff]);

  const kindTotals = useMemo(() => {
    const map = {};
    expenses.forEach((e) => {
      const k = e.kind || 'General';
      map[k] = (map[k] || 0) + (e.amount || 0);
    });
    return map;
  }, [expenses]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (formError) setFormError('');
  };

  // Switching what kind of expense this is resets the fields that belong to
  // the old kind: a bill number entered under Supplies must not survive a
  // switch to Daily and be filed against a cup of chai.
  const pickKind = (kind) => {
    setForm((prev) => ({
      ...emptyForm(kind),
      date: prev.date,
      amount: prev.amount,
      status: prev.status,
    }));
    setFormError('');
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const cfg = EXPENSE_KIND_BY_KEY[form.kind];
    const name = form.vendor.trim();
    if (!name) { setFormError(`${cfg?.pickLabel || 'Paid to'} is required.`); return; }
    if (!form.amount || Number(form.amount) <= 0) { setFormError('Please enter a valid amount.'); return; }
    if (cfg?.bill && form.billDate && form.billDate > todayStr()) {
      setFormError('The bill date cannot be in the future.'); return;
    }

    // A name typed in rather than picked is worth keeping: next time it is on
    // the list. Staff names already come from the Staff page, so they are not
    // copied into the payroll list.
    const known = namesFor(form.kind).some((n) => n.toLowerCase() === name.toLowerCase());
    if (!known) addExpenseOption(form.kind, name);

    addExpense({ ...form, vendor: name });
    setOpenDialog(false);
    setForm(emptyForm(form.kind));
    setFormError('');
    notify(
      `${formatCurrency(Number(form.amount))} recorded${known ? '' : ` - "${name}" saved to your list`}.`,
      'success',
    );
  };

  const openMenu = (ev, expense) => { setMenuAnchor(ev.currentTarget); setMenuExpense(expense); };
  const closeMenu = () => { setMenuAnchor(null); setMenuExpense(null); };
  const toggleStatus = () => {
    const next = menuExpense.status === 'Paid' ? 'Pending' : 'Paid';
    updateExpenseStatus(menuExpense.id, next);
    notify(`Expense marked ${next}.`, 'success');
    closeMenu();
  };
  // Capture the expense BEFORE closing the menu (closeMenu clears menuExpense),
  // then delete only after the user confirms.
  const [confirmTarget, setConfirmTarget] = useState(null);
  const askRemoveExpense = () => {
    setConfirmTarget(menuExpense);
    closeMenu();
  };
  const removeExpense = () => {
    deleteExpense(confirmTarget.id);
    notify('Expense deleted.', 'success');
  };

  const statCards = [
    { label: 'Total Spent',  value: formatCurrency(stats.total),   icon: <TotalIcon />,   bg: '#EEF2FF', color: colors.primary },
    { label: 'This Month',   value: formatCurrency(stats.month),   icon: <MonthIcon />,   bg: '#E0F2FE', color: '#0369A1' },
    { label: 'Pending',      value: formatCurrency(stats.pending), icon: <PendingIcon />, bg: '#FFFBEB', color: '#D97706' },
    { label: 'Entries',      value: stats.count,                   icon: <CategoryIcon />,bg: '#ECFDF5', color: colors.success },
  ];

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 2 }}>
        <Box>
          <Typography sx={{ fontWeight: 800, fontSize: '1.25rem', color: colors.textPrimary, letterSpacing: '-0.02em' }}>Expenses</Typography>
          <Typography variant="body2" sx={{ color: colors.textSecondary, mt: 0.25 }}>Daily costs, assistant payroll, lab and vendor payments, and supplies bills - all in one ledger.</Typography>
        </Box>
        <Stack direction="row" spacing={1}>
          <Button variant="outlined" startIcon={<ManageIcon sx={{ fontSize: 18 }} />} onClick={() => setOpenLists(true)} sx={{ borderRadius: '8px', fontWeight: 700, textTransform: 'none' }}>
            Manage lists
          </Button>
          <Button variant="contained" startIcon={<AddIcon sx={{ fontSize: 18 }} />} onClick={() => { setForm(emptyForm()); setOpenDialog(true); }} sx={{ borderRadius: '8px', fontWeight: 700 }}>
            Add Expense
          </Button>
        </Stack>
      </Box>

      {/* Stat cards */}
      <Grid container spacing={2}>
        {statCards.map((card) => (
          <Grid item xs={6} md={3} key={card.label}>
            <Card sx={{ borderRadius: '12px' }}>
              <Box sx={{ p: '18px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Box>
                  <Typography variant="caption" sx={{ color: colors.textSecondary, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em', fontSize: '0.68rem' }}>{card.label}</Typography>
                  <Typography sx={{ fontWeight: 800, fontSize: '1.4rem', color: colors.textPrimary, letterSpacing: '-0.02em', mt: 0.25 }}>{card.value}</Typography>
                </Box>
                <Box sx={{ p: 1.25, borderRadius: '10px', bgcolor: card.bg, color: card.color, display: 'flex', fontSize: 22 }}>{card.icon}</Box>
              </Box>
            </Card>
          </Grid>
        ))}
      </Grid>

      {/* The four shapes of spending. Each one filters the ledger below. */}
      <Card sx={{ borderRadius: '12px' }}>
        <Box sx={{ p: '16px 20px' }}>
          <Typography variant="caption" sx={{ color: colors.textSecondary, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', fontSize: '0.68rem' }}>
            Where the money goes
          </Typography>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ mt: 1.25 }}>
            {EXPENSE_KINDS.map((k) => {
              const active = kindFilter === k.key;
              return (
                <Box
                  key={k.key}
                  onClick={() => setKindFilter(active ? 'All' : k.key)}
                  sx={{
                    flex: 1, px: 2, py: 1.25, borderRadius: '10px', cursor: 'pointer',
                    bgcolor: `${k.color}0D`, border: `1px solid ${active ? k.color : 'transparent'}`,
                  }}
                >
                  <Typography variant="body2" sx={{ fontWeight: 700, color: k.color }}>{k.label}</Typography>
                  <Typography sx={{ fontWeight: 800, fontSize: '1.05rem', color: colors.textPrimary, mt: 0.25 }}>
                    {formatCurrency(kindTotals[k.key] || 0)}
                  </Typography>
                </Box>
              );
            })}
          </Stack>
          <Typography variant="caption" sx={{ color: colors.textSecondary, display: 'block', mt: 1.25 }}>
            {kindFilter === 'All'
              ? 'Click one to see only those entries.'
              : `Showing ${KIND_LABEL[kindFilter]} only - click it again to show everything.`}
          </Typography>
        </Box>
      </Card>

      {/* Category breakdown */}
      {breakdown.length > 0 && (
        <Card sx={{ borderRadius: '12px' }}>
          <Box sx={{ px: 2.5, py: 2 }}>
            <Typography variant="caption" sx={{ color: colors.textSecondary, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', display: 'block', mb: 1.5 }}>Spend by category</Typography>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              {breakdown.map(([cat, amount]) => (
                <Box key={cat} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, px: 1.25, py: 0.6, borderRadius: '999px', border: `1px solid ${CAT_COLOR[cat] || CAT_COLOR.Other}33`, bgcolor: `${CAT_COLOR[cat] || CAT_COLOR.Other}10` }}>
                  <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: CAT_COLOR[cat] || CAT_COLOR.Other }} />
                  <Typography sx={{ fontSize: '0.74rem', fontWeight: 600, color: colors.textPrimary }}>{cat}</Typography>
                  <Typography sx={{ fontSize: '0.74rem', fontWeight: 700, color: colors.textSecondary }}>{formatCurrency(amount)}</Typography>
                </Box>
              ))}
            </Stack>
          </Box>
        </Card>
      )}

      {/* Filters */}
      <Card sx={{ borderRadius: '12px' }}>
        <Box sx={{ px: 2, py: 1.75, display: 'flex', flexWrap: 'wrap', gap: 1.5, alignItems: 'center' }}>
          <TextField placeholder="Search name, description, bill no…" size="small" value={q} onChange={(e) => setQ(e.target.value)} sx={{ flexGrow: 1, minWidth: 220 }} InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon sx={{ fontSize: 17, color: colors.textLight }} /></InputAdornment> }} />
          <TextField select size="small" value={kindFilter} onChange={(e) => setKindFilter(e.target.value)} sx={{ minWidth: 165 }}>
            <MenuItem value="All">All Types</MenuItem>
            {EXPENSE_KINDS.map((k) => <MenuItem key={k.key} value={k.key}>{k.label}</MenuItem>)}
            <MenuItem value="General">Other / older</MenuItem>
          </TextField>
          <TextField select size="small" value={catFilter} onChange={(e) => setCatFilter(e.target.value)} sx={{ minWidth: 170 }}>
            <MenuItem value="All">All Categories</MenuItem>
            {CATEGORIES.map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}
          </TextField>
          <Typography variant="caption" sx={{ color: colors.textSecondary, ml: 'auto', fontWeight: 600 }}>{filtered.length} entr{filtered.length !== 1 ? 'ies' : 'y'}</Typography>
        </Box>
      </Card>

      {/* Table */}
      <Card sx={{ borderRadius: '12px', overflow: 'hidden' }}>
        <Box sx={{ px: 2.5, py: 2, borderBottom: `1px solid ${colors.border}` }}>
          <Typography variant="subtitle2" fontWeight={700}>Expense Ledger</Typography>
          <Typography variant="caption" sx={{ color: colors.textSecondary }}>{expenses.length} entries total</Typography>
        </Box>
        <Box sx={{ overflowX: 'auto' }}>
          <Table sx={{ minWidth: 880 }}>
            <TableHead>
              <TableRow>
                <TableCell>Date</TableCell>
                <TableCell>Type</TableCell>
                <TableCell>Paid To</TableCell>
                <TableCell>Bill</TableCell>
                <TableCell>Description</TableCell>
                <TableCell>Method</TableCell>
                <TableCell align="right">Amount</TableCell>
                <TableCell>Status</TableCell>
                <TableCell align="right">Action</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} sx={{ py: 8, textAlign: 'center', borderBottom: 0 }}>
                    <Box sx={{ width: 52, height: 52, borderRadius: '50%', bgcolor: colors.surfaceAlt, display: 'flex', alignItems: 'center', justifyContent: 'center', mx: 'auto', mb: 1.5 }}>
                      <TotalIcon sx={{ fontSize: 24, color: colors.textLight }} />
                    </Box>
                    <Typography variant="body2" fontWeight={600} sx={{ mb: 0.5 }}>{q || catFilter !== 'All' || kindFilter !== 'All' ? 'No expenses match your search' : 'No expenses recorded'}</Typography>
                    <Typography variant="caption" sx={{ color: colors.textSecondary }}>{q || catFilter !== 'All' || kindFilter !== 'All' ? 'Try adjusting your filters.' : 'Click "Add Expense" to record the first one.'}</Typography>
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell><Typography variant="body2" sx={{ fontSize: '0.82rem', color: colors.textSecondary }}>{formatDate(e.date)}</Typography></TableCell>
                    <TableCell>
                      {e.kind && e.kind !== 'General'
                        ? <Chip label={KIND_LABEL[e.kind] || e.kind} size="small" sx={{ height: 21, fontSize: '0.68rem', fontWeight: 700, bgcolor: `${EXPENSE_KIND_BY_KEY[e.kind]?.color || CAT_COLOR.Other}14`, color: EXPENSE_KIND_BY_KEY[e.kind]?.color || CAT_COLOR.Other }} />
                        : <CategoryChip category={e.category} />}
                    </TableCell>
                    <TableCell><Typography variant="body2" fontWeight={600} sx={{ fontSize: '0.84rem' }}>{e.vendor}</Typography></TableCell>
                    <TableCell>
                      {e.billNo || e.billDate ? (
                        <Box>
                          {e.billNo && <Typography variant="body2" sx={{ fontSize: '0.8rem', fontFamily: 'monospace', fontWeight: 600 }}>{e.billNo}</Typography>}
                          {e.billDate && <Typography variant="caption" sx={{ color: colors.textSecondary }}>{formatDate(e.billDate)}</Typography>}
                        </Box>
                      ) : <Typography variant="body2" sx={{ color: colors.textLight }}>-</Typography>}
                    </TableCell>
                    <TableCell sx={{ maxWidth: 280 }}><Typography variant="body2" sx={{ fontSize: '0.82rem', color: colors.textSecondary }} noWrap>{e.description || '-'}</Typography></TableCell>
                    <TableCell><Typography variant="body2" sx={{ fontSize: '0.82rem' }}>{e.method}</Typography></TableCell>
                    <TableCell align="right"><Typography sx={{ fontWeight: 700, color: colors.textPrimary }}>{formatCurrency(e.amount)}</Typography></TableCell>
                    <TableCell><StatusPill status={e.status} /></TableCell>
                    <TableCell align="right">
                      <IconButton size="small" onClick={(ev) => openMenu(ev, e)}><MoreIcon sx={{ fontSize: 18 }} /></IconButton>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </Box>
      </Card>

      {/* Row action menu */}
      <Menu anchorEl={menuAnchor} open={Boolean(menuAnchor)} onClose={closeMenu}>
        <MenuItem onClick={toggleStatus} sx={{ fontSize: '0.85rem' }}>
          Mark {menuExpense?.status === 'Paid' ? 'Pending' : 'Paid'}
        </MenuItem>
        <MenuItem onClick={askRemoveExpense} sx={{ fontSize: '0.85rem', color: colors.error }}>Delete</MenuItem>
      </Menu>

      {/* Add expense dialog. The kind chosen at the top decides what it asks
          for: a supplier's bill has a bill number and a bill date; a cup of
          chai does not. */}
      <Dialog open={openDialog} onClose={() => { setOpenDialog(false); setFormError(''); }} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 700, borderBottom: `1px solid ${colors.border}` }}>
          Add Expense
          <Typography variant="caption" sx={{ display: 'block', color: colors.textSecondary, fontWeight: 400, mt: 0.25 }}>Fields marked * are required.</Typography>
        </DialogTitle>
        <form onSubmit={handleSubmit} noValidate>
          <DialogContent sx={{ p: 3 }}>
            {formError && <Alert severity="error" sx={{ mb: 2, borderRadius: '8px' }}>{formError}</Alert>}

            <Typography sx={{ fontSize: '0.72rem', fontWeight: 700, color: colors.textSecondary, textTransform: 'uppercase', letterSpacing: '0.06em', mb: 1 }}>
              What kind of expense?
            </Typography>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 1 }}>
              {EXPENSE_KINDS.map((k) => {
                const active = form.kind === k.key;
                return (
                  <Box
                    key={k.key}
                    onClick={() => pickKind(k.key)}
                    sx={{
                      px: 1.5, py: 0.9, borderRadius: '8px', cursor: 'pointer', flexGrow: 1, textAlign: 'center',
                      bgcolor: active ? k.color : `${k.color}0D`,
                      color: active ? '#fff' : k.color,
                      border: `1px solid ${active ? k.color : `${k.color}33`}`,
                      fontWeight: 700, fontSize: '0.8rem',
                    }}
                  >
                    {k.label}
                  </Box>
                );
              })}
            </Stack>
            <Typography variant="caption" sx={{ color: colors.textSecondary, display: 'block', mb: 2 }}>
              {EXPENSE_KIND_BY_KEY[form.kind]?.blurb}
            </Typography>

            <Grid container spacing={2}>
              <Grid item xs={12}>
                {/* Pick a name the clinic already uses, or type a new one -
                    a new name is saved to the list when the expense is. */}
                <Autocomplete
                  freeSolo
                  options={namesFor(form.kind)}
                  value={form.vendor}
                  onInputChange={(_e, v) => { setForm((prev) => ({ ...prev, vendor: v })); if (formError) setFormError(''); }}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      label={`${EXPENSE_KIND_BY_KEY[form.kind]?.pickLabel || 'Paid to'} *`}
                      placeholder="Pick from your list, or type a new name"
                      fullWidth
                    />
                  )}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField label="Amount (PKR)" name="amount" type="number" value={form.amount} onChange={handleChange} fullWidth required inputProps={{ min: 0 }} />
              </Grid>
              <Grid item xs={12} sm={6}>
                <Typography sx={{ fontSize: '0.72rem', fontWeight: 600, color: colors.textSecondary, mb: 0.5 }}>Date paid</Typography>
                <Box ref={dateRef} component="input" type="date" name="date" value={form.date} max={todayStr()} onChange={handleChange} sx={DATE_INPUT_SX} />
              </Grid>

              {/* Supplies only: the supplier's own bill, which has its own
                  number and its own date - often not the day it was paid. */}
              {EXPENSE_KIND_BY_KEY[form.kind]?.bill && (
                <>
                  <Grid item xs={12} sm={6}>
                    <TextField
                      label="Bill No."
                      name="billNo"
                      value={form.billNo}
                      onChange={handleChange}
                      fullWidth
                      placeholder="e.g. 4471"
                      InputProps={{ startAdornment: <InputAdornment position="start"><BillIcon sx={{ fontSize: 17, color: colors.textLight }} /></InputAdornment> }}
                    />
                  </Grid>
                  <Grid item xs={12} sm={6}>
                    <Typography sx={{ fontSize: '0.72rem', fontWeight: 600, color: colors.textSecondary, mb: 0.5 }}>Date of bill</Typography>
                    <Box component="input" type="date" name="billDate" value={form.billDate} max={todayStr()} onChange={handleChange} sx={DATE_INPUT_SX} />
                  </Grid>
                </>
              )}

              <Grid item xs={12} sm={6}>
                <TextField select label="Payment Method" name="method" value={form.method} onChange={handleChange} fullWidth>
                  {METHODS.map((m) => <MenuItem key={m} value={m}>{m}</MenuItem>)}
                </TextField>
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField select label="Status" name="status" value={form.status} onChange={handleChange} fullWidth>
                  <MenuItem value="Paid">Paid</MenuItem>
                  <MenuItem value="Pending">Pending</MenuItem>
                </TextField>
              </Grid>
              <Grid item xs={12}>
                <TextField label="Description" name="description" value={form.description} onChange={handleChange} fullWidth multiline rows={2} placeholder="What was this for? (optional)" />
              </Grid>
              <Grid item xs={12}>
                <TextField select label="Accounting category" name="category" value={form.category} onChange={handleChange} fullWidth helperText="Used by the Reports page. The type above sets a sensible default.">
                  {CATEGORIES.map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}
                </TextField>
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions sx={{ p: 2, borderTop: `1px solid ${colors.border}` }}>
            <Button onClick={() => { setOpenDialog(false); setFormError(''); }} color="inherit" sx={{ fontWeight: 600 }}>Cancel</Button>
            <Button type="submit" variant="contained" sx={{ fontWeight: 700 }}>Record Expense</Button>
          </DialogActions>
        </form>
      </Dialog>

      {/* The clinic's own names, in one place to tidy up. */}
      <ManageListsDialog
        open={openLists}
        onClose={() => setOpenLists(false)}
        options={expenseOptions}
        onAdd={addExpenseOption}
        onRemove={deleteExpenseOption}
        notify={notify}
      />

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        title="Delete this expense?"
        message={confirmTarget ? `${confirmTarget.description || confirmTarget.category} (${formatCurrency(confirmTarget.amount)}) will be permanently removed.` : ''}
        onConfirm={removeExpense}
        onClose={() => setConfirmTarget(null)}
      />
    </Box>
  );
}
