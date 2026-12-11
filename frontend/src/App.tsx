import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';

import AlertsPage from './features/audit/AlertsPage';
import AuditPage from './features/audit/AuditPage';
import Login from './features/auth/Login';
import UnlockPage from './features/auth/UnlockPage';
import AccountInfoPage from './features/auth/AccountInfoPage';
import RecoverPage from './features/auth/RecoverPage';
import Signup from './features/auth/Signup';
import { useLiveSession } from './features/auth/session';
import DashboardPage from './features/dashboard/DashboardPage';
import RiskPage from './features/risk/RiskPage';
import SettingsPage from './features/settings/SettingsPage';
import RecipientSharePage from './features/sharing/RecipientSharePage';
import SharingPage from './features/sharing/SharingPage';
import FileDetailPage from './features/vault/FileDetailPage';
import FilesPage from './features/vault/FilesPage';
import AppShell from './shell/AppShell';

// FL routes are lazy so the FL chunk (incl. the ledger UI, charts and the QR
// library) never inflates the main bundle past the 5% budget (12.1).
// /fl/live and /fl/node graph must stay free of WebCrypto user modules.
const LivePage = lazy(() => import('./features/fl/public/LivePage'));
const NodePage = lazy(() => import('./features/fl/node/NodePage'));
const HeadArea = lazy(() => import('./features/fl/head/HeadArea'));
const LearnPage = lazy(() => import('./features/fl/vault/LearnPage'));

function flFallback() {
  return <p className="page-sub">Loading…</p>;
}

function Placeholder({ title }: { title: string }) {
  return <h1 style={{ fontSize: 'var(--text-2xl)' }}>{title}</h1>;
}

/** Signed-in users have no business on /login — bounce to the vault. */
function RequireSignedOut({ children }: { children: React.ReactNode }) {
  const { me, loading } = useLiveSession();
  if (loading) return <p className="page-sub">Loading…</p>;
  if (me) return <Navigate to="/vault" replace />;
  return <>{children}</>;
}

// Build-time gate: the bench chunk is only referenced when this is "1".
const BENCH_ENABLED = import.meta.env.VITE_ENABLE_BENCH === '1';
const KdfBench = BENCH_ENABLED ? lazy(() => import('./features/dev/KdfBench')) : null;

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route
          path="/login"
          element={
            <RequireSignedOut>
              <Login />
            </RequireSignedOut>
          }
        />
        <Route
          path="/signup"
          element={
            <RequireSignedOut>
              <Signup />
            </RequireSignedOut>
          }
        />
        <Route path="/recover" element={<RecoverPage />} />
        <Route path="/unlock" element={<UnlockPage />} />
        <Route path="/terms" element={<AccountInfoPage />} />
        <Route path="/privacy" element={<AccountInfoPage privacy />} />
        <Route path="/" element={<Navigate to="/vault" replace />} />
        <Route path="/vault" element={<DashboardPage />} />
        <Route path="/vault/files" element={<FilesPage />} />
        <Route path="/vault/files/:dataId" element={<FileDetailPage />} />
        <Route
          path="/vault/learn"
          element={
            <Suspense fallback={flFallback()}>
              <LearnPage />
            </Suspense>
          }
        />
        <Route path="/sharing" element={<SharingPage />} />
        <Route path="/share/:shareId" element={<RecipientSharePage />} />
        <Route path="/consent" element={<Navigate to="/sharing" replace />} />
        <Route path="/risk" element={<RiskPage />} />
        <Route path="/audit" element={<AuditPage />} />
        <Route path="/alerts" element={<AlertsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/admin" element={<Placeholder title="Not Found" />} />
        <Route path="/admin/users" element={<Placeholder title="Not Found" />} />
        <Route path="/admin/audit" element={<Placeholder title="Not Found" />} />
        <Route path="/admin/fl" element={<Navigate to="/fl/head" replace />} />
        <Route path="/admin/fl/lab" element={<Navigate to="/fl/head" replace />} />
        <Route
          path="/fl/head"
          element={
            <Suspense fallback={flFallback()}>
              <HeadArea initialTab="Network" />
            </Suspense>
          }
        />
        <Route
          path="/fl/logs"
          element={
            <Suspense fallback={flFallback()}>
              <HeadArea initialTab="Ledger" />
            </Suspense>
          }
        />
        {/* Public FL screens render bare (AppShell skips chrome and auth gate). */}
        <Route
          path="/fl/live"
          element={
            <Suspense fallback={flFallback()}>
              <LivePage />
            </Suspense>
          }
        />
        <Route
          path="/fl/node"
          element={
            <Suspense fallback={flFallback()}>
              <NodePage />
            </Suspense>
          }
        />
        {BENCH_ENABLED && KdfBench && (
          <Route
            path="/dev/kdf-bench"
            element={
              <Suspense fallback={<p className="page-sub">Loading benchmark…</p>}>
                <KdfBench />
              </Suspense>
            }
          />
        )}
        <Route path="*" element={<Placeholder title="Not Found" />} />
      </Route>
    </Routes>
  );
}
