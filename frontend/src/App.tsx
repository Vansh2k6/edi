import { Navigate, Route, Routes } from 'react-router-dom';

import Login from './features/auth/Login';
import Signup from './features/auth/Signup';
import { useLiveSession } from './features/auth/session';
import DashboardPage from './features/dashboard/DashboardPage';
import FilesPage from './features/vault/FilesPage';
import ComingSoon from './components/ComingSoon';
import { SkeletonPage } from './components/Skeleton';
import AppShell from './shell/AppShell';

/** Signed-in users have no business on /login — bounce to the vault. */
function RequireSignedOut({ children }: { children: React.ReactNode }) {
  const { me, loading } = useLiveSession();
  if (loading) return <SkeletonPage />;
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
        {/* Phases without implementations yet: planned-note + layout-shape
            skeleton preview. No dummy data — the sections stay honest. */}
        <Route
          path="/sharing"
          element={
            <ComingSoon title="Sharing" phase="Phase 4" skeleton="table">
              Create expiring, revocable share links for selected files. Keys are
              re-wrapped in your browser — the server never sees them.
            </ComingSoon>
          }
        />
        <Route
          path="/consent"
          element={
            <ComingSoon title="Consent" phase="Phase 8" skeleton="list">
              Review and approve application access requests, and revoke grants
              at any time — enforcement is immediate.
            </ComingSoon>
          }
        />
        <Route
          path="/risk"
          element={
            <ComingSoon title="Privacy Risk" phase="Phase 6" skeleton="metrics">
              A live risk score per file and for the whole vault, with
              recommendations for what to share and what to keep private.
            </ComingSoon>
          }
        />
        <Route
          path="/audit"
          element={
            <ComingSoon title="Audit Trail" phase="Phase 5" skeleton="table">
              A tamper-evident record of every access to your vault — logins,
              uploads, downloads and shares, verifiable end to end.
            </ComingSoon>
          }
        />
        <Route
          path="/alerts"
          element={
            <ComingSoon title="Security Alerts" phase="Phase 5" skeleton="list">
              Automatic alerts for unusual activity — download bursts, failed
              MFA attempts, or logins from new devices.
            </ComingSoon>
          }
        />
        <Route
          path="/settings"
          element={
            <ComingSoon title="Settings" phase="Phase 1–2" skeleton="text">
              Manage your profile, rotate your vault passphrase with your
              Recovery Key, and re-enroll two-factor authentication.
            </ComingSoon>
          }
        />
        <Route
          path="/admin"
          element={
            <ComingSoon title="Admin Overview" phase="Phase 8" skeleton="metrics">
              Administrative console — user management, system health, FL
              sessions and alert triage. Admin role required.
            </ComingSoon>
          }
        />
        <Route
          path="*"
          element={
            <ComingSoon title="Not Found" phase="—" skeleton="text">
              This page does not exist. Use the sidebar to get back on track.
            </ComingSoon>
          }
        />
      </Route>
    </Routes>
  );
}
