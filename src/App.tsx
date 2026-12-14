import { Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router';
import { IonApp, IonSpinner, setupIonicReact } from '@ionic/react';

import { AuthProvider } from './contexts/AuthContext';
import { OfflineQueueProvider } from './hooks/useOfflineQueue';
import PrivateRoute from './components/PrivateRoute';
import ErrorBoundary from './components/ErrorBoundary';
import { PWAUpdatePrompt } from './components/PWAUpdatePrompt';
import { ConsentBanner } from './components/ConsentBanner';
import { PageViewTracker } from './components/PageViewTracker';
import { useHotjarStateChange } from './analytics/hotjar';
import { NEW_PASSWORD_PATH } from './utils/password-reset.utils';
import { CONSENT_PATH } from './utils/pending-consent';
import { lazyPage } from './utils/lazy-page';
import { loadDashboard } from './pages/load-dashboard';
/* Not lazy, unlike every other page. It is the page a new visitor sees
   first, and a lazy page is fetched only once the app has started: one more
   round trip, after all the others, before the page that matters most draws
   anything. It costs the first load 3 kB. */
import Login from './pages/Login';

/* Core CSS required for Ionic components to work properly */
import '@ionic/react/css/core.css';

/* Basic CSS for apps built with Ionic */
import '@ionic/react/css/normalize.css';
import '@ionic/react/css/structure.css';
import '@ionic/react/css/typography.css';

/* Optional CSS utils that can be commented out */
import '@ionic/react/css/padding.css';
import '@ionic/react/css/float-elements.css';
import '@ionic/react/css/text-alignment.css';
import '@ionic/react/css/text-transformation.css';
import '@ionic/react/css/flex-utils.css';
import '@ionic/react/css/display.css';
import './theme/fonts.css';
import './theme/variables.css';
import './theme/global.css';

setupIonicReact();

// Lazy-loaded pages for code-splitting. A tab opened before a deploy asks for
// chunks the deploy removed: see utils/lazy-page.ts for what happens then.
const Dashboard = lazyPage(loadDashboard);
const Upload = lazyPage(() => import('./pages/Upload'));
const FileView = lazyPage(() => import('./pages/FileView'));
const Ask = lazyPage(() => import('./pages/Ask'));
const Pricing = lazyPage(() => import('./pages/Pricing'));
const Account = lazyPage(() => import('./pages/Account'));
const SubscriptionSuccess = lazyPage(() => import('./pages/SubscriptionSuccess'));
const DropboxCallback = lazyPage(() => import('./pages/DropboxCallback'));
const NotFound = lazyPage(() => import('./pages/NotFound'));
const Legal = lazyPage(() => import('./pages/Legal'));
const PasswordReset = lazyPage(() => import('./pages/PasswordReset'));
const OAuthConsent = lazyPage(() => import('./pages/OAuthConsent'));

const PageLoader: React.FC = () => (
  <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh' }}>
    <IonSpinner color="primary" aria-label="Loading" />
  </div>
);

// Component to handle Hotjar state changes
const HotjarTracker: React.FC = () => {
  useHotjarStateChange();
  return null;
};

const App: React.FC = () => (
  <IonApp>
    <ErrorBoundary>
      <AuthProvider>
        <OfflineQueueProvider>
          <BrowserRouter>
            <PageViewTracker />
            <HotjarTracker />
            <Suspense fallback={<PageLoader />}>
              <Routes>
                <Route path="/login" element={<Login />} />
                {/* Not private: the first is for someone who cannot sign in,
                  and the second reads the session the link brought itself. */}
                <Route path="/forgot-password" element={<PasswordReset step="ask" />} />
                <Route path={NEW_PASSWORD_PATH} element={<PasswordReset step="choose" />} />
                {/* The two documents are pages of the site now. These addresses
                  are kept for whoever still has them, and lead there. */}
                <Route path="/terms" element={<Legal document="terms" />} />
                <Route path="/privacy" element={<Legal document="privacy" />} />
                {/* Where Supabase Auth sends a person whose assistant is
                  signing in (ADR 0020). Not a PrivateRoute: signed out, the
                  page keeps the request and sends them to sign in first. */}
                <Route path={CONSENT_PATH} element={<OAuthConsent />} />
                {/* There is no route for a share link. Links are opened on
                  the site, and one that arrives here at `/s/` and a token is
                  sent on from `main.tsx`, before any of this is rendered. */}
                <Route
                  path="/dashboard/:folderId?"
                  element={
                    <PrivateRoute>
                      <Dashboard />
                    </PrivateRoute>
                  }
                />
                <Route
                  path="/upload/:folderId?"
                  element={
                    <PrivateRoute>
                      <Upload />
                    </PrivateRoute>
                  }
                />
                <Route
                  path="/file/:fileId"
                  element={
                    <PrivateRoute>
                      <FileView />
                    </PrivateRoute>
                  }
                />
                <Route
                  path="/ask"
                  element={
                    <PrivateRoute>
                      <Ask />
                    </PrivateRoute>
                  }
                />
                <Route
                  path="/pricing"
                  element={
                    <PrivateRoute>
                      <Pricing />
                    </PrivateRoute>
                  }
                />
                <Route
                  path="/account"
                  element={
                    <PrivateRoute>
                      <Account />
                    </PrivateRoute>
                  }
                />
                <Route
                  path="/subscription/success"
                  element={
                    <PrivateRoute>
                      <SubscriptionSuccess />
                    </PrivateRoute>
                  }
                />
                <Route
                  path="/auth/dropbox/callback"
                  element={
                    <PrivateRoute>
                      <DropboxCallback />
                    </PrivateRoute>
                  }
                />
                <Route path="/" element={<Navigate to="/dashboard" replace />} />
                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
          </BrowserRouter>
        </OfflineQueueProvider>
      </AuthProvider>
    </ErrorBoundary>
    <PWAUpdatePrompt />
    <ConsentBanner />
  </IonApp>
);

export default App;
