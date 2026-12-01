import { useMemo, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Box,
  Typography,
  Card,
  CardContent,
  TextField,
  Button,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  InputAdornment,
  MenuItem,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Grid,
  Chip,
  FormHelperText,
  IconButton,
  Tooltip,
  Stack,
} from '@mui/material';

import { useClinicData } from '../hooks/useClinicData';
import { useNotification } from '../hooks/useNotification';
import { usePermissions } from '../hooks/usePermissions';
import { calculateAge, formatDate, patientRef } from '../utils/helpers';
import { BLOOD_GROUPS, PATIENT_STATUSES } from '../utils/constants';
import StatusBadge from '../components/common/StatusBadge';
import ConfirmDialog from '../components/common/ConfirmDialog';
import { colors } from '../theme/theme';
import TablePager from '../components/common/TablePager';
import { usePagedRows } from '../hooks/usePagedRows';
import { Search as SearchIcon, Add as AddIcon, FilterList as FilterListIcon, Person as PersonIcon, DeleteOutline as DeleteIcon } from '@mui/icons-material';

const EMPTY_FORM = {
  name: '',
  gender: 'Male',
  dob: '',
  phone: '',
  email: '',
  bloodGroup: 'O+',
  allergies: '',
  address: '',
  status: 'Active',
};

const Patients = () => {
  const { patients, addPatient, deletePatient } = useClinicData();
  const { notify } = useNotification();
  const { isDoctor } = usePermissions();
  const navigate = useNavigate();
  const location = useLocation();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [openModal, setOpenModal] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState({});
  const [confirmTarget, setConfirmTarget] = useState(null);

  const handleDelete = (patient) => {
    deletePatient(patient.id);
    notify(`Patient "${patient.name}" and all their records were deleted.`, 'success');
  };

  // Open the register dialog once when navigated here with that intent.
  // Done in render (keyed off location.key) rather than an effect to avoid
  // the cascading-render anti-pattern.
  const [appliedNavKey, setAppliedNavKey] = useState(location.key);
  if (location.key !== appliedNavKey) {
    setAppliedNavKey(location.key);
    if (location.state?.openRegister) setOpenModal(true);
  }

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (formErrors[name]) setFormErrors((prev) => ({ ...prev, [name]: '' }));
  };

  const validate = () => {
    const errors = {};
    if (!form.name.trim()) errors.name = 'Full name is required.';
    if (!form.phone.trim()) errors.phone = 'Phone number is required.';
    if (form.dob && new Date(form.dob) > new Date()) errors.dob = 'Date of birth cannot be in the future.';
    if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) errors.email = 'Invalid email address.';
    return errors;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const errors = validate();
    if (Object.keys(errors).length > 0) { setFormErrors(errors); return; }
    try {
      const created = await addPatient(form);
      setOpenModal(false);
      setForm(EMPTY_FORM);
      setFormErrors({});
      notify(`Patient "${created.name}" registered successfully.`, 'success');
      navigate(`/patients/${created.id}`);
    } catch (err) {
      console.error('Register patient failed:', err);
      notify('Could not save the patient - please try again.', 'error');
    }
  };

  const handleClose = () => {
    setOpenModal(false);
    setForm(EMPTY_FORM);
    setFormErrors({});
  };

  const filteredPatients = useMemo(() =>
    patients.filter((p) => {
      const q = searchQuery.toLowerCase();
      const matchSearch = !q || p.name.toLowerCase().includes(q) ||
        p.phone.includes(q) || (p.email && p.email.toLowerCase().includes(q));
      const matchStatus = statusFilter === 'All' || p.status === statusFilter;
      return matchSearch && matchStatus;
    }),
    [patients, searchQuery, statusFilter]
  );

  // A clinic's full patient list is hundreds of rows. Paging keeps the page
  // responsive; the search and status filter still run over everyone.
  const patientPager = usePagedRows(filteredPatients, 25);

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
        <Box>
          <Typography variant="h5" fontWeight={700} color="text.primary">Patient Directory</Typography>
          <Typography variant="body2" color="text.secondary">
            Manage patient records, demographics, and history.
          </Typography>
        </Box>
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setOpenModal(true)}>
          Register Patient
        </Button>
      </Box>

      <Card>
        <CardContent sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'center', p: '16px 20px !important' }}>
          <TextField
            placeholder="Search by name, phone, or email…"
            size="small"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            sx={{ flexGrow: 1, minWidth: 240 }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon sx={{ fontSize: 18, color: 'text.secondary' }} />
                </InputAdornment>
              ),
            }}
          />
          <TextField
            select
            label="Status Filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            size="small"
            sx={{ minWidth: 170 }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <FilterListIcon sx={{ fontSize: 18, color: 'text.secondary' }} />
                </InputAdornment>
              ),
            }}
          >
            <MenuItem value="All">All Patients</MenuItem>
            {PATIENT_STATUSES.map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
          </TextField>
          <Typography variant="body2" color="text.secondary" sx={{ ml: 'auto' }}>
            {filteredPatients.length} record{filteredPatients.length !== 1 ? 's' : ''}
          </Typography>
        </CardContent>
      </Card>

      <TableContainer component={Paper}>
        <Table sx={{ minWidth: 800 }}>
          <TableHead>
            <TableRow>
              <TableCell>Patient ID</TableCell>
              <TableCell>Full Name</TableCell>
              <TableCell>Gender</TableCell>
              <TableCell>Age</TableCell>
              <TableCell>Phone</TableCell>
              <TableCell>Registered</TableCell>
              <TableCell>Allergies</TableCell>
              <TableCell>Status</TableCell>
              <TableCell align="right">Actions</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {filteredPatients.length === 0 ? (
              <TableRow>
                <TableCell colSpan={9} align="center" sx={{ py: 6 }}>
                  <PersonIcon sx={{ fontSize: 36, color: 'text.disabled', mb: 1, display: 'block', mx: 'auto' }} />
                  <Typography variant="body2" color="text.secondary">No patients match your search.</Typography>
                </TableCell>
              </TableRow>
            ) : (
              patientPager.paged.map((patient) => (
                <TableRow key={patient.id} hover>
                  <TableCell sx={{ fontFamily: 'monospace', fontSize: '0.8rem', color: colors.textSecondary }}>
                    {patientRef(patient.id)}
                  </TableCell>
                  <TableCell>
                    <Typography
                      variant="body2"
                      fontWeight={600}
                      sx={{ color: colors.primary, cursor: 'pointer', '&:hover': { textDecoration: 'underline' } }}
                      onClick={() => navigate(`/patients/${patient.id}`)}
                    >
                      {patient.name}
                    </Typography>
                  </TableCell>
                  <TableCell>{patient.gender}</TableCell>
                  <TableCell>{patient.dob ? `${calculateAge(patient.dob)} yrs` : '-'}</TableCell>
                  <TableCell>{patient.phone}</TableCell>
                  <TableCell>{formatDate(patient.registrationDate)}</TableCell>
                  <TableCell>
                    {patient.allergies && patient.allergies.toLowerCase() !== 'none' ? (
                      <Chip
                        label={patient.allergies}
                        size="small"
                        sx={{ bgcolor: '#FEF2F2', color: colors.error, border: `1px solid #FEE2E2`, fontWeight: 600 }}
                      />
                    ) : (
                      <Typography variant="body2" color="text.secondary">None</Typography>
                    )}
                  </TableCell>
                  <TableCell><StatusBadge status={patient.status} /></TableCell>
                  <TableCell align="right">
                    <Stack direction="row" spacing={0.5} justifyContent="flex-end" alignItems="center">
                      <Button
                        variant="outlined"
                        size="small"
                        onClick={() => navigate(`/patients/${patient.id}`)}
                        sx={{ textTransform: 'none' }}
                      >
                        View Profile
                      </Button>
                      {/* Deleting a patient cascades to every record they own, so
                          it's limited to the doctor/owner role. */}
                      {isDoctor && (
                        <Tooltip title="Delete patient">
                          <IconButton
                            size="small"
                            aria-label={`Delete ${patient.name}`}
                            onClick={() => setConfirmTarget(patient)}
                            sx={{ color: colors.textLight, '&:hover': { color: colors.error, bgcolor: '#FEF2F2' } }}
                          >
                            <DeleteIcon sx={{ fontSize: 18 }} />
                          </IconButton>
                        </Tooltip>
                      )}
                    </Stack>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
        <TablePager pager={patientPager} label="Patients per page" />
      </TableContainer>

      <Dialog open={openModal} onClose={handleClose} maxWidth="md" fullWidth>
        <DialogTitle sx={{ fontWeight: 700, borderBottom: `1px solid ${colors.border}` }}>
          Register New Patient
        </DialogTitle>
        <form onSubmit={handleSubmit} noValidate>
          <DialogContent sx={{ p: 3 }}>
            <Grid container spacing={2.5}>
              <Grid item xs={12} sm={6}>
                <TextField
                  label="Full Name"
                  name="name"
                  value={form.name}
                  onChange={handleInputChange}
                  fullWidth
                  required
                  error={Boolean(formErrors.name)}
                  helperText={formErrors.name}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  label="Date of Birth (optional)"
                  name="dob"
                  type="date"
                  value={form.dob}
                  onChange={handleInputChange}
                  fullWidth
                  InputLabelProps={{ shrink: true }}
                  error={Boolean(formErrors.dob)}
                  helperText={formErrors.dob || 'Leave blank if the patient did not provide it.'}
                  inputProps={{ max: new Date().toISOString().split('T')[0] }}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField select label="Gender" name="gender" value={form.gender} onChange={handleInputChange} fullWidth required>
                  {['Male', 'Female', 'Other'].map((g) => <MenuItem key={g} value={g}>{g}</MenuItem>)}
                </TextField>
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField select label="Blood Group" name="bloodGroup" value={form.bloodGroup} onChange={handleInputChange} fullWidth>
                  {BLOOD_GROUPS.map((bg) => <MenuItem key={bg} value={bg}>{bg}</MenuItem>)}
                </TextField>
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  label="Phone Number"
                  name="phone"
                  value={form.phone}
                  onChange={handleInputChange}
                  fullWidth
                  required
                  placeholder="+92 300 1234567"
                  error={Boolean(formErrors.phone)}
                  helperText={formErrors.phone}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  label="Email Address"
                  name="email"
                  type="email"
                  value={form.email}
                  onChange={handleInputChange}
                  fullWidth
                  error={Boolean(formErrors.email)}
                  helperText={formErrors.email}
                />
              </Grid>
              <Grid item xs={12}>
                <TextField
                  label="Allergies"
                  name="allergies"
                  value={form.allergies}
                  onChange={handleInputChange}
                  fullWidth
                  placeholder="List allergies or enter 'None'"
                />
                <FormHelperText>Enter known drug or material allergies. This will be flagged in the patient profile.</FormHelperText>
              </Grid>
              <Grid item xs={12}>
                <TextField
                  label="Residential Address"
                  name="address"
                  value={form.address}
                  onChange={handleInputChange}
                  fullWidth
                  multiline
                  rows={2}
                />
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions sx={{ p: 2.5, borderTop: `1px solid ${colors.border}` }}>
            <Button onClick={handleClose} color="inherit" sx={{ fontWeight: 600 }}>Cancel</Button>
            <Button type="submit" variant="contained" sx={{ fontWeight: 700, px: 3 }}>
              Register Patient
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        title="Delete this patient?"
        message={confirmTarget
          ? `"${confirmTarget.name}" and all of their records - appointments, invoices, treatments, prescriptions and more - will be permanently deleted. This cannot be undone.`
          : ''}
        confirmLabel="Delete patient"
        onConfirm={() => handleDelete(confirmTarget)}
        onClose={() => setConfirmTarget(null)}
      />
    </Box>
  );
};

export default Patients;
