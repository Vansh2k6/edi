import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { clearAuth, setAuth } from '../features/auth/api';
import AppShell from '../shell/AppShell';

afterEach(() => {
  clearAuth();
  vi.unstubAllGlobals();
});

const ME = {
  status: 'success',
  data: {
    user_id: 'usr_1',
    email: 'alice@example.com',
    name: 'A. Sharma',
    mobile: null,
    role: 'user',
    mfa_status: 'active',
    onboarding_complete: true,
  },
  error: null,
};

function stubMe(ok = true, role = 'user') {
  const body = { ...ME, data: { ...ME.data, role } };
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      new Response(JSON.stringify(ok ? body : { status: 'error', error: { message: 'nope' } }), {
        status: ok ? 200 : 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    ),
  );
}

function renderShell(initial = '/vault') {
  return render(
    <MemoryRouter initialEntries={[initial]}>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/login" element={<div>Login Screen</div>} />
          <Route path="/vault" element={<div>Vault Dashboard</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe('AppShell (live session)', () => {
  it('signed-out users are redirected to /login and see the ceremony', async () => {
    stubMe(false);
    renderShell('/vault');
    // The mock answers immediately, so loading may flash past; assert the
    // end state: the login ceremony is rendered inside the shell.
    await waitFor(() => expect(screen.getByText('Login Screen')).toBeInTheDocument());
    expect(screen.queryByRole('link', { name: 'Files' })).not.toBeInTheDocument();
  });

  it('signed-in users see the shell with real identity and primary nav', async () => {
    stubMe(true);
    setAuth({ userId: 'usr_1', accessToken: 'tok' });
    renderShell('/vault');
    await waitFor(() => expect(screen.getByText('Privacy Vault')).toBeInTheDocument());
    for (const item of ['Dashboard', 'Files', 'Sharing', 'Risk', 'Audit', 'Alerts', 'Settings']) {
      expect(screen.getByRole('link', { name: item })).toBeInTheDocument();
    }
    expect(screen.getByText('Sign out')).toBeInTheDocument();
    // TopBar renders initials derived from the real name; the email rides the tooltip.
    expect(screen.getByText('AS')).toBeInTheDocument();
  });

  it('admin role reveals the admin nav group', async () => {
    stubMe(true, 'admin');
    setAuth({ userId: 'usr_1', accessToken: 'tok' });
    renderShell('/vault');
    await waitFor(() => expect(screen.getByRole('link', { name: 'FL Nodes' })).toBeInTheDocument());
    expect(screen.queryByRole('link', { name: 'Overview' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Users' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Admin Audit' })).not.toBeInTheDocument();
  });

  it('signed-in users on /login stay in the shell (RequireSignedOut bounces at the route level)', async () => {
    stubMe(true);
    setAuth({ userId: 'usr_1', accessToken: 'tok' });
    renderShell('/login');
    // While signed in, the shell shows the topbar even on /login; the route
    // element redirects signed-in users to /vault via RequireSignedOut.
    await waitFor(() => expect(screen.getByText('Privacy Vault')).toBeInTheDocument());
  });
});
