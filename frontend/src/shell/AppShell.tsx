/** App shell driven by LIVE session state (replaces the static mock wiring).
 *
 *  - Signed-out users land on /login (rendered centered, no chrome); every
 *    other route redirects there.
 *  - Signed-in users on /login bounce back to /vault (RequireSignedOut in
 *    App.tsx handles that side).
 *  - The lock indicator reflects the real in-memory KEK holder (I4).
 *  - Sign out calls /auth/logout (blacklists the jti) and clears memory.
 */
import { lazy, Suspense, useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { lockVault as lockKeys } from '../crypto/vault-keys';
import { clearInMemoryShareUrls } from '../features/sharing/api';
import { refreshSession } from '../features/auth/session';

import { getShellChipState, subscribeShellChip } from '../features/fl/vault/notify';

// Vault node provider is a lazy chunk: the FL engine (trainer, generator,
// protocol) only loads after the user opts in on /vault/learn. The shell
// chip reads lightweight module state from notify.ts, not React state.
const VaultNodeProvider = lazy(() => import('../features/fl/vault/VaultNodeProvider'));

import { AmbientBackground } from '../components/AmbientBackground';
import { useLiveSession } from '../features/auth/session';
import { Sidebar, MobileTabBar } from './Sidebar';
import { TopBar } from './TopBar';
import './shell.css';

function LearningChip() {
  const [chip, setChip] = useState(getShellChipState);
  useEffect(() => subscribeShellChip(() => setChip(getShellChipState())), []);
  if (!chip.connected) return null;
  return (
    <span className="chip chip-status" role="status">
      Learning · round {chip.round ?? '—'}
    </span>
  );
}

export default function AppShell() {
  const { me, unlocked, loading, signOut } = useLiveSession();
  const location = useLocation();
  const navigate = useNavigate();
  // Auth ceremonies render bare without sidebar/topbar.
  const onAuthPage =
    location.pathname === '/login' ||
    location.pathname === '/signup' ||
    location.pathname === '/recover';
  // Public FL and recipient share routes render bare: no sidebar, no auth redirect.
  const onBareRoute =
    location.pathname === '/fl/live' ||
    location.pathname === '/fl/node' ||
    location.pathname === '/fl/head' ||
    location.pathname === '/fl/logs' ||
    location.pathname === '/terms' ||
    location.pathname === '/privacy' ||
    location.pathname === '/unlock' ||
    location.pathname.startsWith('/share/');

  if (onBareRoute) {
    return <Outlet />;
  }

  if (loading && !onAuthPage) {
    return (
      <div className="shell">
        <div className="main">
          <main className="content">
            <p className="page-sub">Loading session…</p>
          </main>
        </div>
      </div>
    );
  }

  if (!me) {
    // Signed out: /login and /signup render FULLY bare — the AuthFrame owns
    // the whole viewport (the padded .content wrapper squeezes it); every
    // other route bounces to /login.
    if (onAuthPage) {
      return <Outlet />;
    }
    return <Navigate to="/login" replace />;
  }

  return (
    <>
      <AmbientBackground intensity={0.6} />
      <Suspense fallback={null}>
        <VaultNodeProvider enabled={unlocked}>
          <div className="shell">
        <Sidebar isAdmin={me.role === 'admin'} />
        <div className="main">
          <LearningChip />
          <TopBar
            userName={me.name || me.email}
            email={me.email}
            unlocked={unlocked}
            onLockToggle={() => {
              if (unlocked) {
                lockKeys();
                clearInMemoryShareUrls();
                refreshSession();
              } else navigate('/unlock');
            }}
            onSignOut={() => void signOut()}
          />
          <main className="content">
            <Outlet />
          </main>
        </div>
            <MobileTabBar isAdmin={me.role === 'admin'} />
          </div>
        </VaultNodeProvider>
      </Suspense>
    </>
  );
}
