import { render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { setAuth } from '../features/auth/api';
import {
  encryptFilename,
  generateFileDek,
  lockVault,
  setupVault,
  unlockWithPassphrase,
  wrapDek,
} from '../crypto/vault-keys';
import DashboardPage from '../features/dashboard/DashboardPage';

afterEach(() => {
  lockVault();
  vi.unstubAllGlobals();
});

const STATS = {
  status: 'success',
  data: {
    total_files: 1,
    total_size_bytes: 2048,
    by_category: { Identity: 1, Financial: 0, Medical: 0, Location: 0, Communication: 0 },
    risk_summary: { low: 0, medium: 0, high: 1, critical: 0 },
    overall_risk: 70,
  },
  error: null,
};

async function stubLiveBackend() {
  // Build one real encrypted row so the dashboard decrypts a true filename.
  const { blobs } = await setupVault('dashboard passphrase');
  await unlockWithPassphrase('dashboard passphrase', {
    wrapped_kek_b64: blobs.wrapped_kek_b64,
    salt_b64: blobs.salt_b64,
    kdf_params: blobs.kdf_params,
  });
  const dataId = 'dat_' + 'cd'.repeat(8);
  const dek = await generateFileDek();
  const wrapped = await wrapDek(dek, dataId);
  const names = await encryptFilename(dek, 'passport_scan.pdf', dataId);

  const row = {
    data_id: dataId,
    filename_ct_b64: names.filename_ct_b64,
    filename_iv_b64: names.filename_iv_b64,
    wrapped_dek_b64: wrapped.wrapped_dek_b64,
    iv_b64: btoa(String.fromCharCode(...new Uint8Array(12))),
    category: 'Identity',
    size_bytes: 2048,
    risk_score: 70,
    risk_category: 'high',
    status: 'active',
    uploaded_at: new Date().toISOString(),
  };
  const files = { status: 'success', data: { files: [row], total: 1, page: 1 }, error: null };

  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string | URL) => {
      const u = String(url);
      if (u.includes('/vault/stats')) {
        return new Response(JSON.stringify(STATS), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (u.includes('/vault/files')) {
        return new Response(JSON.stringify(files), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ status: 'error', error: { message: 'nope' } }), {
        status: 404,
      });
    }),
  );
  setAuth({ userId: 'u1', accessToken: 'tok' });
}

describe('DashboardPage (live data)', () => {
  it('renders metric cards and risk distribution from /vault/stats', async () => {
    await stubLiveBackend();
    render(<DashboardPage />);
    await waitFor(() => expect(screen.getByText('Total files')).toBeInTheDocument());
    expect(screen.getByText('Storage')).toBeInTheDocument();
    expect(screen.getByText('Vault keys')).toBeInTheDocument();
    expect(screen.getByText('Overall risk')).toBeInTheDocument();
    // risk distribution buckets render from the live risk_summary
    const distribution = screen.getByRole('heading', { name: 'Risk distribution' }).closest('section')!;
    await waitFor(() => expect(within(distribution).getByText('High')).toBeInTheDocument());
  });

  it('shows a decrypted recent file from /vault/files', async () => {
    await stubLiveBackend();
    render(<DashboardPage />);
    await waitFor(() =>
      expect(screen.getByText('passport_scan.pdf')).toBeInTheDocument(),
    );
  });

  it('shows a calm error state when the backend fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ status: 'error', error: { message: 'backend down' } }), {
          status: 500,
        }),
      ),
    );
    setAuth({ userId: 'u1', accessToken: 'tok' });
    render(<DashboardPage />);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('backend down'));
  });
});
