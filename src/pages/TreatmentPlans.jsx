import { useMemo, useState } from 'react';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  Checkbox,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Grid,
  IconButton,
  LinearProgress,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import {
  Add as AddIcon,
  FactCheck as PlanIcon,
  HourglassEmpty as ProposedIcon,
  Loop as ProgressIcon,
  CheckCircle as DoneIcon,
  RadioButtonUnchecked as UncheckedIcon,
  ExpandMore as ExpandMoreIcon,
  ExpandLess as ExpandLessIcon,
  DeleteOutline as DeleteIcon,
  Edit as EditIcon,
  ReceiptLong as ReceiptIcon,
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { useClinicData } from '../hooks/useClinicData';
import { usePermissions } from '../hooks/usePermissions';
import { useNotification } from '../hooks/useNotification';
import { formatCurrency, formatDate } from '../utils/helpers';
import { TREATMENT_TYPES, TREATMENT_COSTS, TOOTH_NUMBERS, PLAN_CATEGORIES, PLAN_CATEGORY_COLORS, PLAN_TEMPLATES, PLAN_PHASE_NAMES, PLAN_OPTIONS, groupPlanPhases } from '../utils/constants';
import { orthoCaseProgress, defaultDebondDate, ORTHO_PHASE } from '../utils/orthoCase';
import { colors } from '../theme/theme';

const AVATAR_COLORS = ['#2563EB', '#7C3AED', '#059669', '#D97706', '#DC2626', '#0D9488', '#DB2777'];
const avatarColor = (name) => AVATAR_COLORS[(name?.charCodeAt(0) || 0) % AVATAR_COLORS.length];

const STATUS_CFG = {
  Proposed:      { bg: '#F1F5F9', color: '#475569', dot: '#64748B' },
  Accepted:      { bg: '#EFF6FF', color: '#1D4ED8', dot: '#3B82F6' },
  'In Progress': { bg: '#FFFBEB', color: '#92400E', dot: '#F59E0B' },
  Completed:     { bg: '#ECFDF5', color: '#065F46', dot: '#10B981' },
};

function StatusPill({ status }) {
  const c = STATUS_CFG[status] || STATUS_CFG.Proposed;
  return (
    <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: '5px', px: '8px', py: '3px', borderRadius: '6px', bgcolor: c.bg }}>
      <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: c.dot }} />
      <Typography sx={{ fontSize: '0.7rem', fontWeight: 600, color: c.color }}>{status}</Typography>
    </Box>
  );
}

const EMPTY_ITEM = () => ({ procedure: 'Filling', toothNumber: '11', cost: TREATMENT_COSTS.Filling, kind: 'procedure' });

// A plan's category badge. Implant and Ortho cases read differently from
// general restorative work, so they are marked wherever a plan appears.
function CategoryPill({ category }) {
  if (!category || category === 'General') return null;
  const c = PLAN_CATEGORY_COLORS[category] || PLAN_CATEGORY_COLORS.General;
  return (
    <Box sx={{ display: 'inline-flex', px: '8px', py: '3px', borderRadius: '6px', bgcolor: c.bg }}>
      <Typography sx={{ fontSize: '0.7rem', fontWeight: 700, color: c.color, letterSpacing: '0.02em' }}>{category}</Typography>
    </Box>
  );
}

export default function TreatmentPlans() {
  const { patients, dentists, treatmentPlans, addTreatmentPlan, updateTreatmentPlan, updateTreatmentPlanStatus, togglePlanItem, acceptPlanPhase } = useClinicData();
  const { canEdit } = usePermissions();
  const editable = canEdit('/treatment-plans');
  const { notify } = useNotification();
  const navigate = useNavigate();

  const [expanded, setExpanded] = useState(null);
  const [openDialog, setOpenDialog] = useState(false);
  const [form, setForm] = useState({ patientId: '', dentistId: 'dentist-1', title: '', category: 'General', bandingDate: '', debondDate: '', options: {}, items: [EMPTY_ITEM()] });
  const [formError, setFormError] = useState('');
  const [filter, setFilter] = useState('All');
  // When set, the dialog is editing this plan rather than creating one.
  const [editingPlan, setEditingPlan] = useState(null);
  // Phases already billed are locked: their invoice exists and may be part
  // paid, so re-pricing or deleting them behind it would desync the money.
  const lockedPhases = useMemo(
    () => new Set((editingPlan?.phases || []).filter((ph) => ph.invoiceId).map((ph) => Number(ph.phase))),
    [editingPlan],
  );

  const openEdit = (plan) => {
    setEditingPlan(plan);
    setForm({
      patientId: plan.patientId,
      dentistId: plan.dentistId || 'dentist-1',
      title: plan.title,
      category: plan.category || 'General',
      bandingDate: plan.bandingDate || '',
      debondDate: plan.debondDate || '',
      options: {},
      items: plan.items.map((it) => ({ ...it })),
    });
    setFormError('');
    setOpenDialog(true);
  };

  const closeDialog = () => { setOpenDialog(false); setEditingPlan(null); setFormError(''); };

  // Choosing Implant or Ortho loads that category's standard stages, in order,
  // at the default fees - a starting point the doctor edits before saving.
  // Switching back to General clears them rather than leaving ortho stages
  // behind on a restorative plan.
  const applyCategory = (category) => {
    const template = PLAN_TEMPLATES[category] || [];
    // An ortho case is a span: default the banding date to today and the
    // expected debond to the usual 18 months out, both editable.
    const banding = category === 'Ortho' ? new Date().toISOString().split('T')[0] : '';
    setForm((prev) => ({
      ...prev,
      category,
      title: prev.title || (category === 'General' ? '' : `${category} Case`),
      bandingDate: banding,
      debondDate: banding ? defaultDebondDate(banding) : '',
      options: {},
      items: template.length ? template.map((it) => ({ ...it })) : [EMPTY_ITEM()],
    }));
    setFormError('');
  };

  // Add-ons a case may or may not include - a retainer, for instance. Ticking
  // one inserts its stage into the right phase and its fee into the total;
  // unticking takes both out again. The patient is billed for what was chosen.
  const toggleOption = (opt) => {
    setForm((prev) => {
      const on = !prev.options?.[opt.key];
      const without = prev.items.filter((it) => it.procedure !== opt.procedure);
      const items = on
        ? [...without, {
            procedure: opt.procedure,
            toothNumber: '-',
            cost: TREATMENT_COSTS[opt.procedure] ?? 0,
            kind: 'procedure',
            phase: opt.phase,
          }].sort((a, b) => (a.phase || 1) - (b.phase || 1))
        : without;
      return { ...prev, options: { ...prev.options, [opt.key]: on }, items };
    });
    setFormError('');
  };

  // Changing the banding date carries the expected debond along with it, unless
  // the doctor has already set one deliberately.
  const setBanding = (bandingDate) => {
    setForm((prev) => ({
      ...prev,
      bandingDate,
      debondDate: !prev.debondDate || prev.debondDate === defaultDebondDate(prev.bandingDate)
        ? defaultDebondDate(bandingDate)
        : prev.debondDate,
    }));
    setFormError('');
  };

  const planTotal = (plan) => plan.items.reduce((s, it) => s + Number(it.cost || 0), 0);
  const planDone = (plan) => plan.items.filter((it) => it.done).length;

  const stats = useMemo(() => ({
    total: treatmentPlans.length,
    proposed: treatmentPlans.filter((p) => p.status === 'Proposed').length,
    active: treatmentPlans.filter((p) => p.status === 'Accepted' || p.status === 'In Progress').length,
    completed: treatmentPlans.filter((p) => p.status === 'Completed').length,
    value: treatmentPlans.reduce((s, p) => s + planTotal(p), 0),
  }), [treatmentPlans]);

  const formTotal = useMemo(() => form.items.reduce((s, it) => s + Number(it.cost || 0), 0), [form.items]);

  // Live case length while the dates are being set.
  const formOrtho = useMemo(
    () => (form.category === 'Ortho'
      ? orthoCaseProgress({ bandingDate: form.bandingDate, debondDate: form.debondDate })
      : null),
    [form.category, form.bandingDate, form.debondDate],
  );

  const visiblePlans = useMemo(
    () => (filter === 'All' ? treatmentPlans : treatmentPlans.filter((p) => (p.category || 'General') === filter)),
    [treatmentPlans, filter],
  );
  const categoryCounts = useMemo(() => {
    const counts = { All: treatmentPlans.length };
    PLAN_CATEGORIES.forEach((c) => { counts[c] = 0; });
    treatmentPlans.forEach((p) => { const c = p.category || 'General'; counts[c] = (counts[c] || 0) + 1; });
    return counts;
  }, [treatmentPlans]);

  // ── New plan form helpers ──
  const updateItem = (idx, field, value) => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.map((it, i) => {
        if (i !== idx) return it;
        const next = { ...it, [field]: value };
        if (field === 'procedure') next.cost = TREATMENT_COSTS[value] ?? it.cost;
        return next;
      }),
    }));
  };
  const addItem = () => setForm((prev) => ({ ...prev, items: [...prev.items, EMPTY_ITEM()] }));
  const removeItem = (idx) => setForm((prev) => ({ ...prev, items: prev.items.filter((_, i) => i !== idx) }));

  const resetForm = () => { setForm({ patientId: '', dentistId: 'dentist-1', title: '', category: 'General', bandingDate: '', debondDate: '', options: {}, items: [EMPTY_ITEM()] }); setFormError(''); };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.patientId) { setFormError('Please select a patient.'); return; }
    if (form.items.length === 0) { setFormError('Add at least one procedure item.'); return; }
    // A fee of zero is legitimate - a free review visit, a courtesy check -
    // and both the Implant and Ortho templates ship with one. Only a blank,
    // non-numeric or negative fee is wrong.
    if (form.items.some((it) => it.kind !== 'wait'
      && (it.cost === '' || it.cost == null || Number.isNaN(Number(it.cost)) || Number(it.cost) < 0))) {
      setFormError('Each procedure needs a valid fee (0 is allowed for a free visit).');
      return;
    }
    if (form.category === 'Ortho' && form.bandingDate && form.debondDate && form.debondDate < form.bandingDate) {
      setFormError('The expected debond date cannot be before the banding date.');
      return;
    }
    const patient = patients.find((p) => p.id === form.patientId);

    if (editingPlan) {
      const ok = updateTreatmentPlan(editingPlan.id, {
        title: form.title,
        dentistId: form.dentistId,
        bandingDate: form.bandingDate,
        debondDate: form.debondDate,
        items: form.items,
      });
      if (!ok) { setFormError('Could not save this plan. Please refresh and try again.'); return; }
      notify(
        `${form.title?.trim() || 'Plan'} updated for ${patient?.name}.`
        + (lockedPhases.size ? ` Billed phase${lockedPhases.size !== 1 ? 's' : ''} left unchanged.` : ''),
        'success',
      );
      closeDialog();
      resetForm();
      return;
    }

    addTreatmentPlan({ ...form, phaseNames: PLAN_PHASE_NAMES[form.category] || {} });
    closeDialog();
    resetForm();
    notify(`Treatment plan created for ${patient?.name}.`, 'success');
  };

  const handleAccept = (plan) => {
    updateTreatmentPlanStatus(plan.id, 'Accepted');
    notify(`Plan accepted - invoice generated for ${plan.patientName}.`, 'success');
  };

  // Bill one phase. The patient is agreeing to this stage of the case, not to
  // every stage months ahead.
  const handleAcceptPhase = (plan, ph) => {
    const ok = acceptPlanPhase(plan.id, ph.phase, { name: ph.name, total: ph.total });
    if (!ok) return;
    notify(
      `${ph.name || `Phase ${ph.phase}`} billed - ${formatCurrency(ph.total)} invoiced to ${plan.patientName}.`,
      'success',
    );
  };

  const statCards = [
    { label: 'Total Plans',  value: stats.total,     icon: <PlanIcon />,     bg: '#EEF2FF', color: colors.primary },
    { label: 'Proposed',     value: stats.proposed,  icon: <ProposedIcon />, bg: '#F1F5F9', color: '#475569' },
    { label: 'In Treatment', value: stats.active,    icon: <ProgressIcon />, bg: '#FFFBEB', color: '#D97706' },
    { label: 'Completed',    value: stats.completed, icon: <DoneIcon />,     bg: '#ECFDF5', color: colors.success },
  ];

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 2 }}>
        <Box>
          <Typography sx={{ fontWeight: 800, fontSize: '1.25rem', color: colors.textPrimary, letterSpacing: '-0.02em' }}>Treatment Plans</Typography>
          <Typography variant="body2" sx={{ color: colors.textSecondary, mt: 0.25 }}>Build multi-visit plans, accept &amp; bill them, and track procedure progress.</Typography>
        </Box>
        {editable ? (
          <Button variant="contained" startIcon={<AddIcon sx={{ fontSize: 18 }} />} onClick={() => setOpenDialog(true)} sx={{ borderRadius: '8px', fontWeight: 700 }}>
            New Plan
          </Button>
        ) : (
          <Box sx={{ px: 1.5, py: 0.75, borderRadius: '8px', bgcolor: '#F1F5F9', border: '1px solid #E2E8F0' }}>
            <Typography sx={{ fontSize: '0.78rem', fontWeight: 600, color: '#475569' }}>View only - plans are managed by the doctor</Typography>
          </Box>
        )}
      </Box>

      {/* Stat cards */}
      <Grid container spacing={2}>
        {statCards.map((card) => (
          <Grid item xs={6} md={3} key={card.label}>
            <Card sx={{ borderRadius: '12px' }}>
              <Box sx={{ p: '18px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Box>
                  <Typography variant="caption" sx={{ color: colors.textSecondary, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em', fontSize: '0.68rem' }}>{card.label}</Typography>
                  <Typography sx={{ fontWeight: 800, fontSize: '1.5rem', color: colors.textPrimary, letterSpacing: '-0.02em', mt: 0.25 }}>{card.value}</Typography>
                </Box>
                <Box sx={{ p: 1.25, borderRadius: '10px', bgcolor: card.bg, color: card.color, display: 'flex', fontSize: 22 }}>{card.icon}</Box>
              </Box>
            </Card>
          </Grid>
        ))}
      </Grid>

      {/* Category filter */}
      {treatmentPlans.length > 0 && (
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          {['All', ...PLAN_CATEGORIES].map((c) => {
            const active = filter === c;
            const cfg = PLAN_CATEGORY_COLORS[c];
            return (
              <Button
                key={c}
                size="small"
                onClick={() => setFilter(c)}
                sx={{
                  textTransform: 'none', fontWeight: 700, fontSize: '0.78rem', borderRadius: '8px',
                  px: 1.75, py: 0.5, minWidth: 0,
                  border: `1px solid ${active ? (cfg?.color || colors.primary) : colors.border}`,
                  bgcolor: active ? (cfg?.bg || '#EEF2FF') : colors.surface,
                  color: active ? (cfg?.color || colors.primary) : colors.textSecondary,
                  '&:hover': { bgcolor: active ? (cfg?.bg || '#EEF2FF') : colors.surfaceAlt },
                }}
              >
                {c} · {categoryCounts[c] ?? 0}
              </Button>
            );
          })}
        </Stack>
      )}

      {/* Plan list */}
      {treatmentPlans.length === 0 ? (
        <Card sx={{ borderRadius: '12px' }}>
          <Box sx={{ py: 8, textAlign: 'center' }}>
            <Box sx={{ width: 52, height: 52, borderRadius: '50%', bgcolor: colors.surfaceAlt, display: 'flex', alignItems: 'center', justifyContent: 'center', mx: 'auto', mb: 1.5 }}>
              <PlanIcon sx={{ fontSize: 24, color: colors.textLight }} />
            </Box>
            <Typography variant="body2" fontWeight={600} sx={{ mb: 0.5 }}>No treatment plans yet</Typography>
            <Typography variant="caption" sx={{ color: colors.textSecondary }}>Click "New Plan" to create the first multi-visit plan.</Typography>
          </Box>
        </Card>
      ) : (
        <Stack spacing={2}>
          {visiblePlans.length === 0 && (
            <Card sx={{ borderRadius: '12px' }}>
              <Box sx={{ py: 5, textAlign: 'center' }}>
                <Typography variant="body2" sx={{ color: colors.textSecondary }}>
                  No {filter} plans yet. Choose a category when creating a plan to start one.
                </Typography>
              </Box>
            </Card>
          )}
          {visiblePlans.map((plan) => {
            const total = planTotal(plan);
            const done = planDone(plan);
            const phases = groupPlanPhases(plan);
            const multiPhase = phases.length > 1;
            const ortho = plan.category === 'Ortho'
              ? orthoCaseProgress(
                  { bandingDate: plan.bandingDate, debondDate: plan.debondDate },
                  undefined,
                  plan.status === 'Completed',
                )
              : null;
            const pct = plan.items.length ? Math.round((done / plan.items.length) * 100) : 0;
            const isOpen = expanded === plan.id;
            const canChart = plan.status !== 'Proposed';
            return (
              <Card key={plan.id} sx={{ borderRadius: '12px', overflow: 'hidden' }}>
                {/* Plan header */}
                <Box sx={{ p: '16px 20px', display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
                  <Avatar sx={{ width: 38, height: 38, fontSize: '0.8rem', fontWeight: 700, bgcolor: avatarColor(plan.patientName) }}>
                    {plan.patientName?.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase()}
                  </Avatar>
                  <Box sx={{ minWidth: 180, flex: 1 }}>
                    <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap">
                      <Typography sx={{ fontWeight: 700, fontSize: '0.9rem' }}>{plan.title}</Typography>
                      <CategoryPill category={plan.category} />
                      <StatusPill status={plan.status} />
                    </Stack>
                    <Typography variant="caption" sx={{ color: colors.textSecondary }}>
                      {plan.patientName} · {plan.dentistName} · {formatDate(plan.createdDate)}
                    </Typography>
                    {/* An ortho case reads by its span, not its checklist. */}
                    {ortho && (
                      <Typography variant="caption" sx={{ display: 'block', color: ortho.overdueForDebond ? colors.error : colors.textSecondary, fontWeight: ortho.overdueForDebond ? 700 : 400 }}>
                        {ortho.phase}
                        {ortho.phase === ORTHO_PHASE.PLANNED
                          ? ` · bands on ${formatDate(plan.bandingDate)}`
                          : ortho.phase === ORTHO_PHASE.DUE
                            ? ` · was due ${formatDate(plan.debondDate)}`
                            : ` · month ${ortho.elapsedMonths} of ${ortho.totalMonths}, ${ortho.remainingMonths} to go`}
                      </Typography>
                    )}
                  </Box>

                  {/* Progress */}
                  <Box sx={{ minWidth: 150 }}>
                    <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
                      <Typography variant="caption" sx={{ color: colors.textSecondary }}>{done}/{plan.items.length} done</Typography>
                      <Typography variant="caption" fontWeight={700}>{pct}%</Typography>
                    </Stack>
                    <LinearProgress variant="determinate" value={pct} sx={{ height: 6, borderRadius: 999, bgcolor: colors.borderLight, '& .MuiLinearProgress-bar': { bgcolor: pct === 100 ? colors.success : colors.primary } }} />
                  </Box>

                  {/* Total */}
                  <Box sx={{ textAlign: 'right', minWidth: 90 }}>
                    <Typography variant="caption" sx={{ color: colors.textSecondary, display: 'block' }}>Plan total</Typography>
                    <Typography sx={{ fontWeight: 800, color: colors.textPrimary }}>{formatCurrency(total)}</Typography>
                  </Box>

                  {/* Actions */}
                  <Stack direction="row" gap={1} alignItems="center">
                    {plan.status === 'Proposed' && editable && !multiPhase && (
                      <Button size="small" variant="contained" startIcon={<ReceiptIcon sx={{ fontSize: 15 }} />} onClick={() => handleAccept(plan)} sx={{ fontWeight: 700, fontSize: '0.75rem', whiteSpace: 'nowrap' }}>
                        Accept &amp; Bill
                      </Button>
                    )}
                    {multiPhase && (
                      <Typography variant="caption" sx={{ color: colors.textSecondary, whiteSpace: 'nowrap' }}>
                        {/* Only phases carrying a fee can be billed; a phase of
                            waits alone would otherwise never complete. */}
                        {phases.filter((ph) => ph.invoiceId).length}/{phases.filter((ph) => ph.total > 0).length} phases billed
                      </Typography>
                    )}
                    {editable && (
                      <Button
                        size="small"
                        color="inherit"
                        startIcon={<EditIcon sx={{ fontSize: 15 }} />}
                        onClick={() => openEdit(plan)}
                        sx={{ fontWeight: 600, fontSize: '0.75rem', textTransform: 'none', color: colors.textSecondary }}
                      >
                        Edit
                      </Button>
                    )}
                    {plan.invoiceId && (
                      <Button size="small" onClick={() => navigate('/billing')} sx={{ fontWeight: 600, fontSize: '0.75rem', textTransform: 'none' }}>
                        View invoice
                      </Button>
                    )}
                    <IconButton size="small" onClick={() => setExpanded(isOpen ? null : plan.id)}>
                      {isOpen ? <ExpandLessIcon /> : <ExpandMoreIcon />}
                    </IconButton>
                  </Stack>
                </Box>

                {/* Items */}
                <Collapse in={isOpen} unmountOnExit>
                  <Box sx={{ borderTop: `1px solid ${colors.border}`, bgcolor: colors.surfaceAlt }}>
                    {!canChart && (
                      <Box sx={{ px: 2.5, pt: 1.5 }}>
                        <Typography variant="caption" sx={{ color: colors.textSecondary }}>
                          Accept the plan to start marking procedures complete.
                        </Typography>
                      </Box>
                    )}
                    {phases.map((ph) => (
                      <Box key={ph.phase}>
                        {/* A phase header only appears when the case actually
                            has phases - a single-phase plan reads as before. */}
                        {multiPhase && (
                          <Box sx={{ px: 2, pt: 1.75, pb: 0.5, display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
                            <Typography sx={{ fontSize: '0.7rem', fontFamily: 'monospace', color: colors.textLight }}>
                              {String(ph.phase).padStart(2, '0')}
                            </Typography>
                            <Typography sx={{ fontSize: '0.82rem', fontWeight: 700, flex: 1, minWidth: 120 }}>
                              {ph.name}
                            </Typography>
                            <Typography sx={{ fontSize: '0.82rem', fontWeight: 700, color: colors.textSecondary }}>
                              {formatCurrency(ph.total)}
                            </Typography>
                            {ph.invoiceId ? (
                              <Box sx={{ display: 'inline-flex', px: '8px', py: '3px', borderRadius: '6px', bgcolor: '#ECFDF5' }}>
                                <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, color: colors.success }}>Billed</Typography>
                              </Box>
                            ) : ph.total <= 0 ? (
                              <Typography variant="caption" sx={{ color: colors.textLight }}>No charge</Typography>
                            ) : editable ? (
                              <Button
                                size="small"
                                variant="contained"
                                startIcon={<ReceiptIcon sx={{ fontSize: 14 }} />}
                                onClick={() => handleAcceptPhase(plan, ph)}
                                sx={{ fontWeight: 700, fontSize: '0.7rem', py: 0.25, whiteSpace: 'nowrap' }}
                              >
                                Accept &amp; Bill
                              </Button>
                            ) : (
                              <Typography variant="caption" sx={{ color: colors.textLight }}>Not billed</Typography>
                            )}
                          </Box>
                        )}
                    <Stack sx={{ p: 1.5, pt: multiPhase ? 0.5 : 1.5 }} spacing={0.5}>
                      {ph.items.map((it, i) => {
                        // A wait is a healing period the clinic charts when it
                        // is confirmed - never a charge, and visibly not a
                        // procedure to be performed.
                        const isWait = it.kind === 'wait';
                        return (
                          <Box
                            key={it.id}
                            onClick={() => canChart && togglePlanItem(plan.id, it.id)}
                            sx={{
                              display: 'flex', alignItems: 'center', gap: 1.5, px: 1.5, py: 1, borderRadius: '8px',
                              bgcolor: isWait ? colors.surfaceAlt : colors.surface,
                              border: isWait ? `1px dashed ${colors.border}` : `1px solid ${colors.border}`,
                              cursor: canChart ? 'pointer' : 'default',
                              transition: 'background .12s ease',
                              '&:hover': canChart ? { bgcolor: isWait ? colors.borderLight : '#F8F9FF' } : {},
                            }}
                          >
                            {it.done
                              ? <DoneIcon sx={{ fontSize: 20, color: colors.success }} />
                              : <UncheckedIcon sx={{ fontSize: 20, color: canChart ? colors.textLight : colors.borderLight }} />}
                            <Typography sx={{ fontSize: '0.7rem', fontFamily: 'monospace', color: colors.textLight, minWidth: 18 }}>
                              {String(i + 1).padStart(2, '0')}
                            </Typography>
                            <Box sx={{ flex: 1, minWidth: 0 }}>
                              <Typography sx={{ fontSize: '0.85rem', fontWeight: isWait ? 500 : 600, fontStyle: isWait ? 'italic' : 'normal', color: isWait ? colors.textSecondary : colors.textPrimary, textDecoration: it.done ? 'line-through' : 'none', opacity: it.done ? 0.6 : 1 }}>
                                {it.procedure}
                              </Typography>
                              <Typography variant="caption" sx={{ color: colors.textSecondary }}>
                                {isWait ? 'Healing period - tick when confirmed' : `Tooth ${it.toothNumber}`}
                              </Typography>
                            </Box>
                            <Typography sx={{ fontWeight: 700, color: isWait ? colors.textLight : colors.textPrimary }}>
                              {isWait ? 'No charge' : formatCurrency(it.cost)}
                            </Typography>
                          </Box>
                        );
                      })}
                    </Stack>
                      </Box>
                    ))}
                  </Box>
                </Collapse>
              </Card>
            );
          })}
        </Stack>
      )}

      {/* New plan dialog */}
      <Dialog open={openDialog} onClose={closeDialog} maxWidth="md" fullWidth>
        <DialogTitle sx={{ fontWeight: 700, borderBottom: `1px solid ${colors.border}` }}>
          {editingPlan ? 'Edit Treatment Plan' : 'Create Treatment Plan'}
          <Typography variant="caption" sx={{ display: 'block', color: colors.textSecondary, fontWeight: 400, mt: 0.25 }}>
            {editingPlan
              ? 'Re-price, add or remove stages. Phases already billed are locked.'
              : 'Group multiple procedures into one plan. Fields marked * are required.'}
          </Typography>
        </DialogTitle>
        <form onSubmit={handleSubmit} noValidate>
          <DialogContent sx={{ p: 3 }}>
            {formError && <Alert severity="error" sx={{ mb: 2, borderRadius: '8px' }}>{formError}</Alert>}
            <Grid container spacing={2} sx={{ mb: 1 }}>
              <Grid item xs={12} sm={5}>
                <TextField select label="Patient" value={form.patientId} onChange={(e) => { setForm((p) => ({ ...p, patientId: e.target.value })); setFormError(''); }} fullWidth required>
                  {patients.map((p) => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}
                </TextField>
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField select label="Lead Dentist" value={form.dentistId} onChange={(e) => setForm((p) => ({ ...p, dentistId: e.target.value }))} fullWidth>
                  {dentists.map((d) => <MenuItem key={d.id} value={d.id}>{d.name}</MenuItem>)}
                </TextField>
              </Grid>
              <Grid item xs={12} sm={3}>
                <TextField label="Plan Title" value={form.title} onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))} placeholder="e.g. Full Mouth Rehab" fullWidth />
              </Grid>
              <Grid item xs={12}>
                <TextField
                  select
                  label="Category"
                  value={form.category}
                  onChange={(e) => applyCategory(e.target.value)}
                  fullWidth
                  helperText="Implant and Ortho load their standard stages below - edit, re-price or remove any of them before saving."
                >
                  {PLAN_CATEGORIES.map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}
                </TextField>
              </Grid>
              {/* Optional add-ons for this category. Off by default, so the
                  standard case keeps its usual price. */}
              {(PLAN_OPTIONS[form.category] || []).length > 0 && (
                <Grid item xs={12}>
                  <Box sx={{ px: 1.75, py: 1.25, borderRadius: '8px', border: `1px solid ${colors.border}`, bgcolor: colors.surfaceAlt }}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: colors.textSecondary, textTransform: 'uppercase', letterSpacing: '0.06em', fontSize: '0.66rem' }}>
                      Include with this case
                    </Typography>
                    <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap sx={{ mt: 0.5 }}>
                      {(PLAN_OPTIONS[form.category] || []).map((opt) => (
                        <FormControlLabel
                          key={opt.key}
                          control={(
                            <Checkbox
                              size="small"
                              checked={Boolean(form.options?.[opt.key])}
                              onChange={() => toggleOption(opt)}
                            />
                          )}
                          label={(
                            <Typography variant="body2" sx={{ fontSize: '0.86rem' }}>
                              {opt.label}
                              <Box component="span" sx={{ color: colors.textSecondary, ml: 0.75 }}>
                                +{formatCurrency(TREATMENT_COSTS[opt.procedure] ?? 0)}
                              </Box>
                            </Typography>
                          )}
                        />
                      ))}
                    </Stack>
                    <Typography variant="caption" sx={{ color: colors.textLight, display: 'block', mt: 0.25 }}>
                      Leave unticked and the case is billed without it.
                    </Typography>
                  </Box>
                </Grid>
              )}
              {/* An ortho case is a span. These two dates are the only ones
                  entered: the months of treatment, how far through the case is
                  and how many adjustment visits to expect all follow. */}
              {form.category === 'Ortho' && (
                <>
                  <Grid item xs={12} sm={4}>
                    <TextField
                      label="Banding date"
                      type="date"
                      value={form.bandingDate}
                      onChange={(e) => setBanding(e.target.value)}
                      fullWidth
                      InputLabelProps={{ shrink: true }}
                      helperText="When the appliance goes on."
                    />
                  </Grid>
                  <Grid item xs={12} sm={4}>
                    <TextField
                      label="Expected debond"
                      type="date"
                      value={form.debondDate}
                      onChange={(e) => { setForm((p) => ({ ...p, debondDate: e.target.value })); setFormError(''); }}
                      fullWidth
                      InputLabelProps={{ shrink: true }}
                      helperText="Defaults to 18 months out."
                    />
                  </Grid>
                  <Grid item xs={12} sm={4}>
                    <Box sx={{ px: 1.75, py: 1.25, borderRadius: '8px', border: `1px dashed ${colors.border}`, bgcolor: colors.surfaceAlt, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                      {formOrtho ? (
                        <>
                          <Typography sx={{ fontSize: '0.85rem', fontWeight: 700 }}>
                            {formOrtho.totalMonths} months of treatment
                          </Typography>
                          <Typography variant="caption" sx={{ color: colors.textSecondary }}>
                            about {formOrtho.expectedVisits} monthly adjustment visits
                          </Typography>
                        </>
                      ) : (
                        <Typography variant="caption" sx={{ color: colors.textSecondary }}>
                          Set both dates to see the case length.
                        </Typography>
                      )}
                    </Box>
                  </Grid>
                </>
              )}
            </Grid>

            <Typography variant="caption" sx={{ fontWeight: 700, color: colors.textSecondary, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Procedures</Typography>
            <Stack spacing={1.5} sx={{ mt: 1 }}>
              {form.items.map((it, idx) => {
                const locked = lockedPhases.has(Number(it.phase) || 1);
                return (
                <Stack key={idx} direction="row" spacing={1.5} alignItems="center">
                  {locked ? (
                    // Already invoiced: shown for context, not editable.
                    <Box sx={{ flex: 1, px: 1.5, py: 1, borderRadius: '8px', border: `1px solid ${colors.border}`, bgcolor: colors.surfaceAlt, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1 }}>
                      <Box sx={{ minWidth: 0 }}>
                        <Typography sx={{ fontSize: '0.84rem', fontWeight: 600, color: colors.textSecondary }}>{it.procedure}</Typography>
                        <Typography variant="caption" sx={{ color: colors.textLight }}>Billed already - locked</Typography>
                      </Box>
                      <Typography sx={{ fontSize: '0.84rem', fontWeight: 700, color: colors.textSecondary, whiteSpace: 'nowrap' }}>
                        {it.kind === 'wait' ? 'No charge' : formatCurrency(it.cost)}
                      </Typography>
                    </Box>
                  ) : it.kind === 'wait' ? (
                    // A healing period: named, unpriced, and removable if this
                    // case does not need it.
                    <Box sx={{ flex: 1, px: 1.5, py: 1, borderRadius: '8px', border: `1px dashed ${colors.border}`, bgcolor: colors.surfaceAlt }}>
                      <Typography sx={{ fontSize: '0.82rem', fontStyle: 'italic', color: colors.textSecondary }}>{it.procedure}</Typography>
                      <Typography variant="caption" sx={{ color: colors.textLight }}>Waiting period · no charge</Typography>
                    </Box>
                  ) : (
                    <>
                      <TextField select label="Procedure" value={it.procedure} onChange={(e) => updateItem(idx, 'procedure', e.target.value)} sx={{ flex: 1 }} size="small">
                        {TREATMENT_TYPES.map((t) => <MenuItem key={t} value={t}>{t}</MenuItem>)}
                      </TextField>
                      <TextField select label="Tooth" value={it.toothNumber} onChange={(e) => updateItem(idx, 'toothNumber', e.target.value)} sx={{ width: 110 }} size="small">
                        <MenuItem value="All">All</MenuItem>
                        <MenuItem value="-">-</MenuItem>
                        {TOOTH_NUMBERS.map((n) => <MenuItem key={n} value={n}>#{n}</MenuItem>)}
                      </TextField>
                      <TextField label="Fee (PKR)" type="number" value={it.cost} onChange={(e) => updateItem(idx, 'cost', e.target.value)} sx={{ width: 130 }} size="small" inputProps={{ min: 0 }} />
                    </>
                  )}
                  <IconButton size="small" onClick={() => removeItem(idx)} disabled={form.items.length === 1 || locked} sx={{ color: colors.error }}>
                    <DeleteIcon sx={{ fontSize: 19 }} />
                  </IconButton>
                </Stack>
                );
              })}
            </Stack>

            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: 2 }}>
              <Button startIcon={<AddIcon sx={{ fontSize: 17 }} />} onClick={addItem} sx={{ fontWeight: 600, textTransform: 'none' }}>Add procedure</Button>
              <Typography sx={{ fontWeight: 800, color: colors.textPrimary }}>Total: {formatCurrency(formTotal)}</Typography>
            </Box>
          </DialogContent>
          <DialogActions sx={{ p: 2, borderTop: `1px solid ${colors.border}` }}>
            <Button onClick={closeDialog} color="inherit" sx={{ fontWeight: 600 }}>Cancel</Button>
            <Button type="submit" variant="contained" sx={{ fontWeight: 700 }}>{editingPlan ? 'Save Changes' : 'Create Plan'}</Button>
          </DialogActions>
        </form>
      </Dialog>
    </Box>
  );
}
