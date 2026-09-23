import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import AppShell from '../shell/AppShell';

function renderShell() {
  return render(
    <MemoryRouter initialEntries={['/vault']}>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/vault" element={<div>Vault Dashboard</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe('AppShell', () => {
  it('shows the lock-state indicator (Unlocked by default mock)', () => {
    renderShell();
    expect(screen.getByText('Unlocked')).toBeInTheDocument();
  });

  it('renders primary nav for the user role', () => {
    renderShell();
    for (const item of ['Dashboard', 'Files', 'Sharing', 'Consent', 'Risk', 'Audit', 'Alerts', 'Settings']) {
      expect(screen.getByRole('link', { name: item })).toBeInTheDocument();
    }
  });

  it('hides admin group for non-admin mock session', () => {
    renderShell();
    expect(screen.queryByRole('link', { name: 'Overview' })).not.toBeInTheDocument();
  });

  it('routes /vault to the dashboard placeholder', () => {
    renderShell();
    expect(screen.getByText('Vault Dashboard')).toBeInTheDocument();
  });
});
