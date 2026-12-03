import { lazy, Suspense, useEffect } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { Box, Grid, Skeleton } from '@mui/material';
import { usePermissions } from '../hooks/usePermissions';

// Route guard for doctor-only screens: a role without view access is sent
// back to the dashboard (the database would refuse the data anyway - this
// keeps the UI honest).
function RequireAccess({ path, children }) {
  const { canView } = usePermissions();
  if (!canView(path)) return <Navigate to="/" replace />;
  return children;
}

// Route-level code splitting: each page is its own chunk, so the first load
// stays small. The importers are kept in one map so they can also be PREFETCHED
// - see warmRoutes below. Without that, every click on a sidebar link swapped
// the page for a loading skeleton while its chunk downloaded, which read as the
// whole screen flashing on each navigation.
const load = {
  Dashboard: () => import('../pages/Dashboard'),
  Patients: () => import('../pages/Patients'),
  PatientProfile: () => import('../pages/PatientProfile'),
  Appointments: () => import('../pages/Appointments'),
  Treatments: () => import('../pages/Treatments'),
  TreatmentPlans: () => import('../pages/TreatmentPlans'),
  Recalls: () => import('../pages/Recalls'),
  OnlineBooking: () => import('../pages/OnlineBooking'),
  Billing: () => import('../pages/Billing'),
  Payments: () => import('../pages/Payments'),
  Expenses: () => import('../pages/Expenses'),
  Insurance: () => import('../pages/Insurance'),
  Memberships: () => import('../pages/Memberships'),
  Reports: () => import('../pages/Reports'),
  Prescriptions: () => import('../pages/Prescriptions'),
  Inventory: () => import('../pages/Inventory'),
  LabWork: () => import('../pages/LabWork'),
  Documents: () => import('../pages/Documents'),
  Forms: () => import('../pages/Forms'),
  PerioChart: () => import('../pages/PerioChart'),
  Settings: () => import('../pages/Settings'),
  Staff: () => import('../pages/Staff'),
  AuditLog: () => import('../pages/AuditLog'),
  Locations: () => import('../pages/Locations'),
  Marketing: () => import('../pages/Marketing'),
  Assistant: () => import('../pages/Assistant'),
  Imaging: () => import('../pages/Imaging'),
  Orthodontics: () => import('../pages/Orthodontics'),
  PatientRecords: () => import('../pages/PatientRecords'),
  OverduePayments: () => import('../pages/OverduePayments'),
  Referrals: () => import('../pages/Referrals'),
};

const Dashboard = lazy(load.Dashboard);
const Patients = lazy(load.Patients);
const PatientProfile = lazy(load.PatientProfile);
const Appointments = lazy(load.Appointments);
const Treatments = lazy(load.Treatments);
const TreatmentPlans = lazy(load.TreatmentPlans);
const Recalls = lazy(load.Recalls);
const OnlineBooking = lazy(load.OnlineBooking);
const Billing = lazy(load.Billing);
const Payments = lazy(load.Payments);
const Expenses = lazy(load.Expenses);
const Insurance = lazy(load.Insurance);
const Memberships = lazy(load.Memberships);
const Reports = lazy(load.Reports);
const Prescriptions = lazy(load.Prescriptions);
const Inventory = lazy(load.Inventory);
const LabWork = lazy(load.LabWork);
const Documents = lazy(load.Documents);
const Forms = lazy(load.Forms);
const PerioChart = lazy(load.PerioChart);
const Settings = lazy(load.Settings);
const Staff = lazy(load.Staff);
const AuditLog = lazy(load.AuditLog);
const Locations = lazy(load.Locations);
const Marketing = lazy(load.Marketing);
const Assistant = lazy(load.Assistant);
const Imaging = lazy(load.Imaging);
const Orthodontics = lazy(load.Orthodontics);
const PatientRecords = lazy(load.PatientRecords);
const OverduePayments = lazy(load.OverduePayments);
const Referrals = lazy(load.Referrals);

// Fetch every page chunk once the app is idle, so a click lands on a page that
// is already in memory and the skeleton never appears. Runs after the first
// paint and in the background, so it costs the initial load nothing.
let warmed = false;
const warmRoutes = () => {
  if (warmed) return;
  warmed = true;
  const queue = Object.values(load);
  const next = () => {
    const fn = queue.shift();
    if (!fn) return;
    // Failures are harmless: the route still loads on demand when visited.
    Promise.resolve().then(fn).catch(() => {}).finally(() => {
      if (queue.length) schedule(next);
    });
  };
  const schedule = (cb) => (window.requestIdleCallback
    ? window.requestIdleCallback(cb, { timeout: 2000 })
    : setTimeout(cb, 120));
  schedule(next);
};

// Page-shaped skeleton: mirrors the standard module layout (title, stat cards,
// content card) so lazy-loaded routes feel instant instead of flashing a spinner.
function RouteFallback() {
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }} aria-busy="true" aria-label="Loading page">
      <Box>
        <Skeleton variant="text" width={220} height={34} />
        <Skeleton variant="text" width={320} height={20} />
      </Box>
      <Grid container spacing={2}>
        {[0, 1, 2, 3].map((i) => (
          <Grid item xs={6} md={3} key={i}>
            <Skeleton variant="rounded" height={84} sx={{ borderRadius: '12px' }} />
          </Grid>
        ))}
      </Grid>
      <Skeleton variant="rounded" height={320} sx={{ borderRadius: '12px' }} />
    </Box>
  );
}

export default function AppRoutes() {
  // Warm the page chunks once, in the background, so navigation is instant.
  useEffect(() => { warmRoutes(); }, []);

  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/patients" element={<Patients />} />
        <Route path="/patients/:id" element={<PatientProfile />} />
        <Route path="/patient-records" element={<PatientRecords />} />
        <Route path="/appointments" element={<Appointments />} />
        <Route path="/treatments" element={<Treatments />} />
        <Route path="/treatment-plans" element={<TreatmentPlans />} />
        <Route path="/recalls" element={<Recalls />} />
        <Route path="/online-booking" element={<OnlineBooking />} />
        <Route path="/billing" element={<Billing />} />
        <Route path="/payments" element={<Payments />} />
        <Route path="/overdue" element={<OverduePayments />} />
        <Route path="/expenses" element={<RequireAccess path="/expenses"><Expenses /></RequireAccess>} />
        <Route path="/insurance" element={<Insurance />} />
        <Route path="/memberships" element={<Memberships />} />
        <Route path="/prescriptions" element={<Prescriptions />} />
        <Route path="/inventory" element={<Inventory />} />
        <Route path="/lab-work" element={<LabWork />} />
        <Route path="/documents" element={<Documents />} />
        <Route path="/forms" element={<Forms />} />
        <Route path="/perio" element={<PerioChart />} />
        <Route path="/imaging" element={<Imaging />} />
        <Route path="/orthodontics" element={<Orthodontics />} />
        <Route path="/referrals" element={<Referrals />} />
        <Route path="/marketing" element={<Marketing />} />
        <Route path="/assistant" element={<Assistant />} />
        <Route path="/locations" element={<RequireAccess path="/locations"><Locations /></RequireAccess>} />
        <Route path="/reports" element={<Reports />} />
        <Route path="/staff" element={<RequireAccess path="/staff"><Staff /></RequireAccess>} />
        <Route path="/audit-log" element={<RequireAccess path="/audit-log"><AuditLog /></RequireAccess>} />
        <Route path="/settings" element={<RequireAccess path="/settings"><Settings /></RequireAccess>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
