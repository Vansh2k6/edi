import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearAuth, setAuth } from '../features/auth/api';
import RiskPage from '../features/risk/RiskPage';
import {
  encryptFile,
  encryptFilename,
  generateFileDek,
  lockVault,
  setupVault,
  unlockWithPassphrase,
  wrapDek,
} from '../crypto/vault-keys';
import { toBase64 } from '../features/vault/wire';

afterEach(() => {
  clearAuth();
  lockVault();
  vi.unstubAllGlobals();
});

const DEMO_ASSESSMENT = {
  data_id: 'dat_demo0000000001',
  demo_label: 'passport_scan_2025.pdf (demo)',
  category: 'Identity',
  auto_category: 'Identity',
  mismatch_flag: false,
  active_shares: 5,
  has_long_expiry_share: true,
  age_days: 420,
  retention_days: 365,
  rule_score: 100.0,
  ml_score: 98.0,
  risk_score: 99.2,
  risk_category: 'critical',
  scoring_mode: 'dual_demo',
  recommendation:
    'Immediate attention required. High-sensitivity document actively exposed across multiple open shares.',
  factors: {
    category_weight: 1.0,
    share_factor: 2.0,
    age_ratio: 1.5,
    mismatch_flag: 0,
    long_expiry_flag: 1,
  },
  assessed_at: new Date().toISOString(),
  is_demo: true,
};

describe('RiskPage (Phase 6 with demo FL preview)', () => {
  it('automatically loads demo FL dual-mode data when vault has 0 real files', async () => {
    setAuth({ userId: 'usr_1', accessToken: 'tok_user' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        const u = String(url);
        if (u.startsWith('/api/v1/risk/summary') && u.includes('demo=true')) {
          return new Response(
            JSON.stringify({
              status: 'success',
              data: {
                overall_score: 99.2,
                risk_category: 'critical',
                high_risk_count: 1,
                total_files: 1,
                risk_summary: { low: 0, medium: 0, high: 0, critical: 1 },
                by_category: { Identity: 1 },
                recommendations: [DEMO_ASSESSMENT.recommendation],
                scoring_mode: 'dual_demo',
                model_info: { version: 'fl-demo-preview-v1' },
                is_demo: true,
              },
            }),
            { status: 200 },
          );
        }
        if (u.startsWith('/api/v1/risk/summary')) {
          return new Response(
            JSON.stringify({
              status: 'success',
              data: {
                overall_score: 0,
                risk_category: 'low',
                high_risk_count: 0,
                total_files: 0,
                risk_summary: { low: 0, medium: 0, high: 0, critical: 0 },
                by_category: {},
                recommendations: [],
                scoring_mode: 'rule_only',
                model_info: null,
                is_demo: false,
              },
            }),
            { status: 200 },
          );
        }
        if (u.startsWith('/api/v1/risk/scores') && u.includes('demo=true')) {
          return new Response(
            JSON.stringify({
              status: 'success',
              data: {
                assessments: [DEMO_ASSESSMENT],
                total: 1,
                page: 1,
                scoring_mode: 'dual_demo',
                model_info: { version: 'fl-demo-preview-v1' },
                is_demo: true,
              },
            }),
            { status: 200 },
          );
        }
        throw new Error(`Unexpected fetch ${u}`);
      }),
    );

    render(<RiskPage />);
    await waitFor(() =>
      expect(screen.getByText('passport_scan_2025.pdf (demo)')).toBeInTheDocument(),
    );
    expect(screen.getByText(/Demo dataset active/i)).toBeInTheDocument();
    expect(screen.getByText('fl-demo-preview-v1')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Factors' }));
    expect(screen.getByText(/Share factor: 2/)).toBeInTheDocument();
  });

  it('renders real decrypted filenames and triggers POST /risk/rescan', async () => {
    const { blobs } = await setupVault('risk-passphrase');
    await unlockWithPassphrase('risk-passphrase', {
      wrapped_kek_b64: blobs.wrapped_kek_b64,
      salt_b64: blobs.salt_b64,
      kdf_params: blobs.kdf_params,
    });
    setAuth({ userId: 'usr_1', accessToken: 'tok_user' });

    const dataId = 'dat_aabbccddeeff0011';
    const dek = await generateFileDek();
    const { iv, ct } = await encryptFile(dek, new TextEncoder().encode('hello'), dataId);
    const wrapped = await wrapDek(dek, dataId);
    const names = await encryptFilename(dek, 'aadhaar_card.pdf', dataId);

    let rescannedCalled = false;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL, init?: RequestInit) => {
        const u = String(url);
        if (u.startsWith('/api/v1/risk/summary')) {
          return new Response(
            JSON.stringify({
              status: 'success',
              data: {
                overall_score: 40,
                risk_category: 'medium',
                high_risk_count: 0,
                total_files: 1,
                risk_summary: { low: 0, medium: 1, high: 0, critical: 0 },
                by_category: { Identity: 1 },
                recommendations: ['Review file sharing permissions and verify data retention period.'],
                scoring_mode: 'dual_demo',
                model_info: { version: 'fl-demo-preview-v1' },
                is_demo: false,
              },
            }),
            { status: 200 },
          );
        }
        if (u.startsWith('/api/v1/risk/scores')) {
          return new Response(
            JSON.stringify({
              status: 'success',
              data: {
                assessments: [
                  {
                    ...DEMO_ASSESSMENT,
                    data_id: dataId,
                    demo_label: null,
                    rule_score: 40,
                    ml_score: 42,
                    risk_score: 40.8,
                    risk_category: 'medium',
                    active_shares: 0,
                    is_demo: false,
                  },
                ],
                total: 1,
                page: 1,
                scoring_mode: 'dual_demo',
                model_info: { version: 'fl-demo-preview-v1' },
                is_demo: false,
              },
            }),
            { status: 200 },
          );
        }
        if (u.startsWith('/api/v1/vault/files')) {
          return new Response(
            JSON.stringify({
              status: 'success',
              data: {
                files: [
                  {
                    data_id: dataId,
                    filename_ct_b64: names.filename_ct_b64,
                    filename_iv_b64: names.filename_iv_b64,
                    wrapped_dek_b64: wrapped.wrapped_dek_b64,
                    iv_b64: toBase64(iv),
                    category: 'Identity',
                    size_bytes: ct.length,
                    risk_score: 40,
                    status: 'active',
                    uploaded_at: new Date().toISOString(),
                  },
                ],
                total: 1,
                page: 1,
              },
            }),
            { status: 200 },
          );
        }
        if (u === '/api/v1/risk/rescan' && init?.method === 'POST') {
          rescannedCalled = true;
          return new Response(
            JSON.stringify({
              status: 'success',
              data: { job_id: 'rsk_1234', rescanned: 1, scoring_mode: 'rule_only' },
            }),
            { status: 202 },
          );
        }
        throw new Error(`Unexpected fetch ${u}`);
      }),
    );

    render(<RiskPage />);
    await waitFor(() => expect(screen.getByText('aadhaar_card.pdf')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Re-scan All' }));
    await waitFor(() => expect(rescannedCalled).toBe(true));
    expect(screen.getByText(/Re-scanned 1 file\(s\)/)).toBeInTheDocument();
  });
});
