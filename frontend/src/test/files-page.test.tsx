import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import FilesPage from '../features/vault/FilesPage';
import { setAuth } from '../features/auth/api';
import { syncPipelineToken } from '../features/auth/unlock';
import {
  encryptFile,
  encryptFilename,
  generateFileDek,
  lockVault,
  setupVault,
  unlockWithPassphrase,
  wrapDek,
} from '../crypto/vault-keys';

afterEach(() => {
  lockVault();
  vi.unstubAllGlobals();
});

const enc = new TextEncoder();

describe('FilesPage filename decryption (M1)', () => {
  it('shows decrypted names when the vault is unlocked and (locked) when not', async () => {
    const { blobs } = await setupVault('files-page passphrase');
    await unlockWithPassphrase('files-page passphrase', {
      wrapped_kek_b64: blobs.wrapped_kek_b64,
      salt_b64: blobs.salt_b64,
      kdf_params: blobs.kdf_params,
    });

    const dataId = 'dat_' + 'ab'.repeat(8);
    const dek = await generateFileDek();
    const { iv, ct } = await encryptFile(dek, enc.encode('x'), dataId);
    const wrapped = await wrapDek(dek, dataId);
    const names = await encryptFilename(dek, 'blood_report.pdf', dataId);

    // Build the wire row the API serves (ciphertext-only, ADR-006).
    const row = {
      data_id: dataId,
      filename_ct_b64: names.filename_ct_b64,
      filename_iv_b64: names.filename_iv_b64,
      wrapped_dek_b64: wrapped.wrapped_dek_b64,
      iv_b64: btoa(String.fromCharCode(...iv)),
      category: 'Medical',
      size_bytes: ct.length,
      risk_score: 70,
      risk_category: 'high',
      status: 'active',
      uploaded_at: new Date().toISOString(),
    };

    const fetchMock = vi.fn(async (url: string | URL) => {
      expect(String(url)).toContain('/vault/files');
      return new Response(
        JSON.stringify({ status: 'success', data: { files: [row], total: 1, page: 1 } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', fetchMock);
    setAuth({ userId: 'u1', accessToken: 'tok' });
    syncPipelineToken(); // real bridge: pipeline fetches carry the bearer

    // Unlocked: the REAL filename must appear (before the fix the page
    // rendered row.filename — always undefined — so it showed '(locked)').
    render(<FilesPage />);
    await waitFor(() => expect(screen.getByText('blood_report.pdf')).toBeInTheDocument());

    // Locked: names fall back to '(locked)' — no plaintext risk.
    lockVault();
    vi.unstubAllGlobals();
    const fetchMock2 = vi.fn(async () =>
      new Response(
        JSON.stringify({ status: 'success', data: { files: [row], total: 1, page: 1 } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock2);
    render(<FilesPage />);
    await waitFor(() => expect(screen.getAllByText('(locked)').length).toBeGreaterThan(0));
  });
});
