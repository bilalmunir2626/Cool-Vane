import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import '@fontsource-variable/inter';
import '@fontsource/ibm-plex-sans-arabic/400.css';
import '@fontsource/ibm-plex-sans-arabic/500.css';
import '@fontsource/ibm-plex-sans-arabic/600.css';
import './styles/app.css';
import './styles/ui.css';
// The styles of all pages, always in this order. When every page only brought its own, the order depended
// on which page was opened first, and a few things then looked different (or a button was missing).
import './styles/leads.css';
import './styles/jobs.css';
import './styles/parts.css';
import './styles/dispatch.css';
import './styles/invoices.css';
import './styles/payroll.css';
import './styles/expenses.css';
import './styles/reports.css';
import './styles/team.css';
import './styles/install.css';
import './styles/alerts.css';
import './styles/visit.css';
import { I18nProvider } from './i18n/I18nProvider.jsx';
import { AuthProvider } from './auth/AuthProvider.jsx';
import { ToastProvider } from './components/ui/index.js';
import { isConfigured } from './lib/supabase.js';
import { startInstall } from './lib/install.js';
import { keepRunning } from './lib/keepRunning.js';
import App from './App.jsx';
import ConfigMissing from './pages/ConfigMissing.jsx';

startInstall();
keepRunning();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <I18nProvider>
      {isConfigured ? (
        <BrowserRouter>
          <ToastProvider>
            <AuthProvider>
              <App />
            </AuthProvider>
          </ToastProvider>
        </BrowserRouter>
      ) : (
        <ConfigMissing />
      )}
    </I18nProvider>
  </StrictMode>,
);
