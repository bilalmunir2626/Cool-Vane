import { Suspense, lazy } from 'react';
import { Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth/AuthProvider.jsx';
import { useI18n } from './i18n/I18nProvider.jsx';
import { Alert, Splash } from './components/Ui.jsx';
import { Button, ShellSkeleton } from './components/ui/index.js';
import AppShell from './components/AppShell.jsx';
import { PLACEHOLDER_PAGES } from './components/nav.js';
import AuthLayout from './pages/auth/AuthLayout.jsx';
import Login from './pages/auth/Login.jsx';
import Signup from './pages/auth/Signup.jsx';
import ForgotPassword from './pages/auth/ForgotPassword.jsx';
import ResetPassword from './pages/auth/ResetPassword.jsx';
import Setup from './pages/Setup.jsx';

// App pages load only when opened, so the first screen appears faster.
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
const Settings = lazy(() => import('./pages/Settings.jsx'));
const Leads = lazy(() => import('./pages/leads/LeadsPage.jsx'));
const Customers = lazy(() => import('./pages/customers/CustomersPage.jsx'));
const Jobs = lazy(() => import('./pages/jobs/JobsPage.jsx'));
const Dispatch = lazy(() => import('./pages/dispatch/DispatchPage.jsx'));
const Invoices = lazy(() => import('./pages/invoices/InvoicesPage.jsx'));
const InvoicePrint = lazy(() => import('./pages/invoices/InvoicePrint.jsx'));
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
function NeedsSetup() {
  const { session, membership } = useAuth();
  if (session === undefined || membership === undefined) return <Splash />;
  if (!session) return <Navigate to="/login" replace />;
  if (membership) return <Navigate to="/" replace />;
  return <Outlet />;
}

// The main app: needs a session and a company.
function RequireCompany() {
  const { t } = useI18n();
  const { session, membership, membershipError, reloadMembership } = useAuth();
  if (session === undefined || membership === undefined) return <ShellSkeleton />;
  if (!session) return <Navigate to="/login" replace />;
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
  return <Outlet />;
}

export default function App() {
  return (
    <Routes>
      <Route element={<PublicOnly />}>
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
      </Route>
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route element={<NeedsSetup />}>
        <Route path="/setup" element={<Setup />} />
      </Route>
      <Route element={<RequireCompany />}>
        {/* The printable invoice is a clean page of its own, without the menu. */}
        <Route
          path="/invoices/:id/print"
          element={
            <Suspense fallback={<Splash />}>
              <InvoicePrint />
            </Suspense>
          }
        />
        <Route element={<AppShell />}>
          <Route index element={<Dashboard />} />
          <Route path="/leads" element={<Leads />} />
          <Route path="/customers" element={<Customers />} />
          <Route path="/jobs" element={<Jobs />} />
          <Route path="/dispatch" element={<Dispatch />} />
          <Route path="/invoices" element={<Invoices />} />
          {PLACEHOLDER_PAGES.map((item) => (
            <Route key={item.key} path={item.path} element={<Placeholder item={item} />} />
          ))}
          <Route path="/settings" element={<Settings />} />
          {UiKit && (
            <Route path="/ui-kit" element={<UiKit />} />
          )}
          <Route path="*" element={<NotFound />} />
        </Route>
      </Route>
    </Routes>
  );
}
