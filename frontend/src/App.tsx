import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';

import Login from './features/auth/Login';
import Signup from './features/auth/Signup';
import { useLiveSession } from './features/auth/session';
import DashboardPage from './features/dashboard/DashboardPage';
import LivePage from './features/fl/LivePage';
import NodePage from './features/fl/NodePage';
import FilesPage from './features/vault/FilesPage';
import AppShell from './shell/AppShell';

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
        <Route path="/vault" element={<DashboardPage />} />
        <Route path="/vault/files" element={<FilesPage />} />
        <Route path="/sharing" element={<Placeholder title="Sharing — Phase 4" />} />
        <Route path="/consent" element={<Placeholder title="Consent — Phase 8" />} />
        <Route path="/risk" element={<Placeholder title="Risk — Phase 6" />} />
        <Route path="/audit" element={<Placeholder title="Audit — Phase 5" />} />
        <Route path="/alerts" element={<Placeholder title="Alerts — Phase 5" />} />
        <Route path="/settings" element={<Placeholder title="Settings" />} />
        <Route path="/admin" element={<Placeholder title="Admin Overview" />} />
        <Route path="/admin/users" element={<Placeholder title="Admin Users" />} />
        <Route path="/admin/fl" element={<Placeholder title="Federated Learning" />} />
        <Route path="/admin/audit" element={<Placeholder title="Admin Audit" />} />
        {/* Public FL screens render bare (AppShell skips chrome and auth gate). */}
        <Route path="/fl/live" element={<LivePage />} />
        <Route path="/fl/node" element={<NodePage />} />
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
