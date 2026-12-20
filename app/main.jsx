import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import '@fontsource-variable/inter';
import '@fontsource/ibm-plex-sans-arabic/400.css';
import '@fontsource/ibm-plex-sans-arabic/500.css';
import '@fontsource/ibm-plex-sans-arabic/600.css';
import './styles/app.css';
import './styles/ui.css';
import { I18nProvider } from './i18n/I18nProvider.jsx';
import { AuthProvider } from './auth/AuthProvider.jsx';
import { ToastProvider } from './components/ui/index.js';
import { isConfigured } from './lib/supabase.js';
import App from './App.jsx';
import ConfigMissing from './pages/ConfigMissing.jsx';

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
