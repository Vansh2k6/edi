import { Navigate, Route, Routes } from 'react-router-dom';

import Login from './features/auth/Login';
import Signup from './features/auth/Signup';
import { useLiveSession } from './features/auth/session';
import DashboardPage from './features/dashboard/DashboardPage';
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
        <Route path="*" element={<Placeholder title="Not Found" />} />
      </Route>
    </Routes>
  );
}
