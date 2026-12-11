import { createElement, Suspense } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Navigate, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { clearAuth, setAuth } from '../features/auth/api';
import { Sidebar, MobileTabBar } from '../shell/Sidebar';
import { FL_BANNER } from '../features/fl/head/HeadConsole';

/** Head console page (lazy chunk in App.tsx). Static import here is fine:
 *  this is a test file, not the production bundle. */
const HeadConsole = (await import('../features/fl/head/HeadConsole')).default;

const ME = (role: string) => ({
  status: 'success',
  data: {
    user_id: 'usr_1',
    email: 'head@example.com',
    name: 'Head User',
    mobile: null,
    role,
    mfa_status: 'active',
    onboarding_complete: true,
  },
  error: null,
});

afterEach(() => {
  clearAuth();
  vi.unstubAllGlobals();
});

function stubMe(role: string) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      new Response(JSON.stringify(ME(role)), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    ),
  );
}

function renderRoutes(entry: string) {
  return render(
    createElement(
      MemoryRouter,
      { initialEntries: [entry] },
      createElement(
        Routes,
        null,
        createElement(Route, { path: '/admin', element: createElement('div', null, 'Not Found') }),
        createElement(Route, { path: '/admin/users', element: createElement('div', null, 'Not Found') }),
        createElement(Route, { path: '/admin/audit', element: createElement('div', null, 'Not Found') }),
        createElement(Route, { path: '/admin/fl', element: createElement(Navigate, { to: '/fl/head', replace: true }) }),
        createElement(Route, {
          path: '/admin/fl/lab',
          element: createElement(Navigate, { to: '/fl/head', replace: true }),
        }),
        createElement(Route, {
          path: '/fl/head',
          element: createElement(
            Suspense,
            { fallback: createElement('p', null, 'Loading…') },
            createElement(HeadConsole),
          ),
        }),
        createElement(Route, { path: '*', element: createElement('div', null, 'Not Found') }),
      ),
    ),
  );
}

async function assertRedirectsTo(entry: string) {
  renderRoutes(entry);
  await waitFor(() => expect(screen.getByText(FL_BANNER)).toBeInTheDocument());
  expect(screen.getByRole('heading', { name: 'Head console' })).toBeInTheDocument();
  expect(screen.queryByText('Admin console')).not.toBeInTheDocument();
}

describe('FL v1.2 routes (Phase B)', () => {
  it.each(['/admin', '/admin/users', '/admin/audit'])('removed admin page %s renders Not Found', (path) => {
    setAuth({ userId: 'usr_1', accessToken: 'tok' });
    renderRoutes(path);
    expect(screen.getByText('Not Found')).toBeInTheDocument();
  });

  it('/admin/fl redirects to /fl/head', async () => {
    setAuth({ userId: 'usr_admin', accessToken: 'tok_admin' });
    stubMe('admin');
    await assertRedirectsTo('/admin/fl');
  });

  it('/admin/fl/lab redirects to /fl/head', async () => {
    setAuth({ userId: 'usr_admin', accessToken: 'tok_admin' });
    stubMe('admin');
    await assertRedirectsTo('/admin/fl/lab');
  });

  it('/fl/head loads for an admin and shows the Head console with the session strip', async () => {
    setAuth({ userId: 'usr_admin', accessToken: 'tok_admin' });
    stubMe('admin');
    renderRoutes('/fl/head');
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Head console' })).toBeInTheDocument());
    expect(screen.getByText(FL_BANNER)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /bank/ })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /hospital/ })[0]).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /gov/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /mobile/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create session' })).toBeInTheDocument();
  });

  it('/fl/head denies a normal user', async () => {
    setAuth({ userId: 'usr_1', accessToken: 'tok' });
    stubMe('user');
    renderRoutes('/fl/head');
    await waitFor(() =>
      expect(screen.getByText(/Admin access only\. Sign in with an admin/)).toBeInTheDocument(),
    );
  });

  it('sidebar and tab bar point admins to Head, not the removed pages', () => {
    const { unmount: unmountSidebar } = render(
      <MemoryRouter>
        <Sidebar isAdmin />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'FL Nodes' }).getAttribute('href')).toBe('/fl/head');
    expect(screen.queryByRole('link', { name: 'Overview' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Users' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Admin Audit' })).not.toBeInTheDocument();
    unmountSidebar();

    render(
      <MemoryRouter>
        <MobileTabBar isAdmin />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'FL Nodes' }).getAttribute('href')).toBe('/fl/head');
    expect(screen.queryByRole('link', { name: 'FL Lab' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'More' })).not.toBeInTheDocument();
  });
});
