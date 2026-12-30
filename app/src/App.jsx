import { Suspense, lazy } from 'react';
import { Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth/AuthProvider.jsx';
import { useI18n } from './i18n/I18nProvider.jsx';
import { Alert, Splash } from './components/Ui.jsx';
import { Button, ShellSkeleton } from './components/ui/index.js';
import AppShell from './components/AppShell.jsx';
import { SECTIONS, firstPath } from './components/nav.js';
import AuthLayout from './pages/auth/AuthLayout.jsx';
import Login from './pages/auth/Login.jsx';
import Signup from './pages/auth/Signup.jsx';
import ForgotPassword from './pages/auth/ForgotPassword.jsx';
import ResetPassword from './pages/auth/ResetPassword.jsx';
import { DatabaseStep, NotOpen, TurnedOff } from './pages/team/AccessPages.jsx';
import Setup from './pages/Setup.jsx';

// App pages load only when opened, so the first screen appears faster.
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
const MyJobs = lazy(() => import('./pages/myjobs/MyJobsPage.jsx'));
const Settings = lazy(() => import('./pages/Settings.jsx'));
const Team = lazy(() => import('./pages/team/TeamPage.jsx'));
const Join = lazy(() => import('./pages/team/JoinPage.jsx'));
const Leads = lazy(() => import('./pages/leads/LeadsPage.jsx'));
const Customers = lazy(() => import('./pages/customers/CustomersPage.jsx'));
const Jobs = lazy(() => import('./pages/jobs/JobsPage.jsx'));
const Dispatch = lazy(() => import('./pages/dispatch/DispatchPage.jsx'));
const Invoices = lazy(() => import('./pages/invoices/InvoicesPage.jsx'));
const InvoicePrint = lazy(() => import('./pages/invoices/InvoicePrint.jsx'));
const Parts = lazy(() => import('./pages/parts/PartsPage.jsx'));
const Payroll = lazy(() => import('./pages/payroll/PayrollPage.jsx'));
const Expenses = lazy(() => import('./pages/expenses/ExpensesPage.jsx'));
const Reports = lazy(() => import('./pages/reports/ReportsPage.jsx'));
const ReportPrint = lazy(() => import('./pages/reports/ReportPrint.jsx'));
const Placeholder = lazy(() => import('./pages/Placeholder.jsx'));
const NotFound = lazy(() => import('./pages/NotFound.jsx'));
// Preview of every UI component. Only exists while developing (npm run dev), never on the live site.
const UiKit = import.meta.env.DEV ? lazy(() => import('./pages/UiKit.jsx')) : null;

// Pages for people who are signed out. Signed-in people are sent to the app.
function PublicOnly() {
  const { session } = useAuth();
  if (session === undefined) return <Splash />;
  if (session) return <Navigate to="/" replace />;
  return <Outlet />;
}

// Signed in, but no company yet: show the company setup page only.
// Someone whose access to a company was turned off can start their own here too.
function NeedsSetup() {
  const { session, membership } = useAuth();
  if (session === undefined || membership === undefined) return <Splash />;
  if (!session) return <Navigate to="/login" replace />;
  if (membership && !membership.turned_off_at) return <Navigate to="/" replace />;
  return <Outlet />;
}

// The main app: needs a session and a company.
function RequireCompany() {
  const { t } = useI18n();
  const { session, membership, membershipError, reloadMembership } = useAuth();
  if (session === undefined || membership === undefined) return <ShellSkeleton />;
  if (!session) return <Navigate to="/login" replace />;
  if (membershipError?.code === '42703') return <DatabaseStep />; // the last SQL file was not run yet
  if (membershipError) {
    return (
      <AuthLayout title={t('common.tryAgain')}>
        <div className="form">
          <Alert>{t('errors.loadCompany')}</Alert>
          <Button block size="lg" onClick={reloadMembership}>
            {t('common.tryAgain')}
          </Button>
        </div>
      </AuthLayout>
    );
  }
  if (!membership) return <Navigate to="/setup" replace />;
  if (membership.turned_off_at) return <TurnedOff />;
  return <Outlet />;
}

// The first page: the dashboard, a technician's own jobs, or the first section a person can open.
function Home() {
  const { access } = useAuth();
  if (access.isTechnician) return <MyJobs />;
  const path = firstPath(access);
  if (path === '/') return <Dashboard />;
  return path ? <Navigate to={path} replace /> : <NotOpen nothing />;
}

/** A page that only opens for people it was switched on for. admins: only for the owner and admins. */
function Only({ section, admins = false, children }) {
  const { access } = useAuth();
  if (admins ? access.isAdmin : access.can(section)) return children;
  // Technicians have one page: an old link to another one brings them back to it.
  return access.isTechnician ? <Navigate to="/" replace /> : <NotOpen />;
}

const PAGES = {
  leads: <Leads />,
  customers: <Customers />,
  jobs: <Jobs />,
  dispatch: <Dispatch />,
  invoices: <Invoices />,
  parts: <Parts />,
  payroll: <Payroll />,
  expenses: <Expenses />,
  reports: <Reports />,
};

export default function App() {
  return (
    <Routes>
      <Route element={<PublicOnly />}>
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
      </Route>
      <Route path="/reset-password" element={<ResetPassword />} />
      {/* The private link in an invitation. Works signed in and signed out. */}
      <Route
        path="/join/:token"
        element={
          <Suspense fallback={<Splash />}>
            <Join />
          </Suspense>
        }
      />
      <Route element={<NeedsSetup />}>
        <Route path="/setup" element={<Setup />} />
      </Route>
      <Route element={<RequireCompany />}>
        {/* The printable invoice is a clean page of its own, without the menu. */}
        <Route
          path="/invoices/:id/print"
          element={
            <Only section="invoices">
              <Suspense fallback={<Splash />}>
                <InvoicePrint />
              </Suspense>
            </Only>
          }
        />
        {/* So is the PDF of a report. */}
        <Route
          path="/reports/print"
          element={
            <Only section="reports">
              <Suspense fallback={<Splash />}>
                <ReportPrint />
              </Suspense>
            </Only>
          }
        />
        <Route element={<AppShell />}>
          <Route index element={<Home />} />
          {SECTIONS.map((item) => (
            <Route key={item.key} path={item.path} element={<Only section={item.section}>{PAGES[item.key] || <Placeholder item={item} />}</Only>} />
          ))}
          <Route path="/settings" element={<Settings />} />
          <Route
            path="/settings/team"
            element={
              <Only admins>
                <Team />
              </Only>
            }
          />
          {UiKit && (
            <Route path="/ui-kit" element={<UiKit />} />
          )}
          <Route path="*" element={<NotFound />} />
        </Route>
      </Route>
    </Routes>
  );
}
