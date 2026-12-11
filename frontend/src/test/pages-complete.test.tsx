import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AdminAuditPage from '../features/admin/AdminAuditPage';
import AdminOverviewPage from '../features/admin/AdminOverviewPage';
import AdminUsersPage from '../features/admin/AdminUsersPage';
import AlertsPage from '../features/audit/AlertsPage';
import AuditPage from '../features/audit/AuditPage';
import { clearAuth, setAuth } from '../features/auth/api';
import SettingsPage from '../features/settings/SettingsPage';
import FileDetailPage from '../features/vault/FileDetailPage';

afterEach(() => {
  clearAuth();
  vi.unstubAllGlobals();
});

const SAMPLE_ENTRY = {
  seq: 1,
  audit_id: 'aud_1122334455667788',
  subject_ref: 'sub_aabbccddeeff0011',
  action: 'vault.upload',
  resource: 'dat_0123456789abcdef',
  at: new Date().toISOString(),
  ip_hash: 'abc123',
  payload: '{}',
  prev_hmac: '0'.repeat(64),
  hmac: 'f'.repeat(64),
  hash_chain_valid: true,
};

const SAMPLE_ALERT = {
  alert_id: 'alt_1122334455667788',
  user_id: 'usr_1',
  severity: 'high',
  alert_type: 'login_lockout',
  description: 'Account temporarily locked after repeated failed login attempts.',
  status: 'open',
  resolution_note: null,
  created_at: new Date().toISOString(),
};

describe('Audit, Alerts, Settings, FileDetail, and Admin pages', () => {
  it('AuditPage renders hash-chained entries and proof expansion', async () => {
    setAuth({ userId: 'usr_1', accessToken: 'tok' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            status: 'success',
            data: { entries: [SAMPLE_ENTRY], total: 1, page: 1, chain_valid: true },
          }),
          { status: 200 },
        ),
      ),
    );
    render(<AuditPage />);
    await waitFor(() => expect(screen.getByText('vault.upload')).toBeInTheDocument());
    expect(screen.getByText(/Hash chain valid/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Proof' }));
    expect(screen.getByText(SAMPLE_ENTRY.hmac)).toBeInTheDocument();
  });

  it('AlertsPage renders alerts and acknowledges', async () => {
    setAuth({ userId: 'usr_1', accessToken: 'tok' });
    let acked = false;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string | URL, init?: RequestInit) => {
        if (init?.method === 'PATCH') {
          acked = true;
          return new Response(
            JSON.stringify({ status: 'success', data: { ...SAMPLE_ALERT, status: 'acknowledged' } }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({
            status: 'success',
            data: {
              alerts: [{ ...SAMPLE_ALERT, status: acked ? 'acknowledged' : 'open' }],
              total: 1,
            },
          }),
          { status: 200 },
        );
      }),
    );
    render(<AlertsPage />);
    await waitFor(() =>
      expect(screen.getByText(SAMPLE_ALERT.description)).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Acknowledge' }));
    await waitFor(() => expect(screen.getByText('acknowledged')).toBeInTheDocument());
  });

  it('SettingsPage updates profile and keeps login password separate from passphrase', async () => {
    setAuth({ userId: 'usr_1', accessToken: 'tok' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL, init?: RequestInit) => {
        const u = String(url);
        if (u.endsWith('/auth/me') && init?.method === 'PATCH') {
          return new Response(
            JSON.stringify({
              status: 'success',
              data: {
                user_id: 'usr_1',
                email: 'ada@example.com',
                name: 'Ada Updated',
                mobile: null,
                role: 'user',
                mfa_status: 'active',
                onboarding_complete: true,
              },
            }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({
            status: 'success',
            data: {
              user_id: 'usr_1',
              email: 'ada@example.com',
              name: 'Ada',
              mobile: null,
              role: 'user',
              mfa_status: 'active',
              onboarding_complete: true,
            },
          }),
          { status: 200 },
        );
      }),
    );
    render(<SettingsPage />);
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Change login password' })).toBeInTheDocument(),
    );
    expect(screen.getByRole('heading', { name: 'Change vault passphrase' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Ada Updated' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    await waitFor(() => expect(screen.getByText('Profile saved.')).toBeInTheDocument());
  });

  it('Admin pages render stats, users, and audit integrity', async () => {
    setAuth({ userId: 'usr_admin', accessToken: 'tok_admin' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        const u = String(url);
        if (u.endsWith('/admin/stats')) {
          return new Response(
            JSON.stringify({
              status: 'success',
              data: {
                total_users: 2,
                total_files: 3,
                total_size_bytes: 2048,
                active_shares: 1,
                open_alerts: 1,
                audit_chain_valid: true,
                audit_records: 5,
              },
            }),
            { status: 200 },
          );
        }
        if (u.includes('/admin/users')) {
          return new Response(
            JSON.stringify({
              status: 'success',
              data: {
                users: [
                  {
                    user_id: 'usr_1',
                    email: 'ada@example.com',
                    name: 'Ada',
                    role: 'user',
                    identity_status: 'verified',
                    mfa_status: 'active',
                    file_count: 3,
                    created_at: new Date().toISOString(),
                  },
                ],
                total: 1,
              },
            }),
            { status: 200 },
          );
        }
        if (u.includes('/admin/audit/integrity')) {
          return new Response(
            JSON.stringify({
              status: 'success',
              data: {
                chain_valid: true,
                checked: 5,
                broken_at: null,
                last_verified: new Date().toISOString(),
              },
            }),
            { status: 200 },
          );
        }
        if (u.includes('/admin/audit/trail')) {
          return new Response(
            JSON.stringify({ status: 'success', data: { entries: [SAMPLE_ENTRY], total: 1 } }),
            { status: 200 },
          );
        }
        if (u.includes('/admin/alerts')) {
          return new Response(
            JSON.stringify({ status: 'success', data: { alerts: [SAMPLE_ALERT], total: 1 } }),
            { status: 200 },
          );
        }
        throw new Error(`Unexpected fetch ${u}`);
      }),
    );

    render(
      <MemoryRouter>
        <AdminOverviewPage />
        <AdminUsersPage />
        <AdminAuditPage />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByText('Admin Overview')).toBeInTheDocument());
    await waitFor(() => expect(screen.getByText('ada@example.com')).toBeInTheDocument());
    await waitFor(() => expect(screen.getByText('Valid (5 checked)')).toBeInTheDocument());
  });

  it('FileDetailPage renders metadata and risk card', async () => {
    setAuth({ userId: 'usr_1', accessToken: 'tok' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        const u = String(url);
        if (u.includes('/vault/files/')) {
          return new Response(
            JSON.stringify({
              status: 'success',
              data: {
                data_id: 'dat_0123456789abcdef',
                filename_ct_b64: 'AAAA',
                filename_iv_b64: 'AAAA',
                wrapped_dek_b64: 'AAAA',
                iv_b64: 'AAAA',
                category: 'Identity',
                auto_category: 'Identity',
                confidence: 0.9,
                mismatch_flag: false,
                size_bytes: 512,
                risk_score: 40,
                risk_category: 'medium',
                status: 'active',
                uploaded_at: new Date().toISOString(),
                checksum_sha256: 'a'.repeat(64),
              },
            }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({
            status: 'success',
            data: {
              data_id: 'dat_0123456789abcdef',
              rule_score: 40,
              ml_score: 42,
              risk_score: 40.8,
              risk_category: 'medium',
              scoring_mode: 'dual_demo',
              recommendation: 'Review sharing permissions.',
              active_shares: 0,
              factors: {
                category_weight: 1.0,
                share_factor: 0,
                age_ratio: 0,
                mismatch_flag: 0,
                long_expiry_flag: 0,
              },
            },
          }),
          { status: 200 },
        );
      }),
    );

    render(
      <MemoryRouter initialEntries={['/vault/files/dat_0123456789abcdef']}>
        <Routes>
          <Route path="/vault/files/:dataId" element={<FileDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() =>
      expect(screen.getByText('Metadata & Classification')).toBeInTheDocument(),
    );
    expect(screen.getByText('Privacy Risk Assessment')).toBeInTheDocument();
  });
});
