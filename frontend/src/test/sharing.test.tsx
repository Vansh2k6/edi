import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChecksumMismatch } from '../crypto/errors';
import {
  decodeShareKey,
  extractShareKeyFromHash,
} from '../crypto/share';
import {
  encryptFile,
  encryptFilename,
  generateFileDek,
  lockVault,
  setupVault,
  unlockWithPassphrase,
  wrapDek,
} from '../crypto/vault-keys';
import { clearAuth, setAuth } from '../features/auth/api';
import {
  accessPublicShare,
  clearInMemoryShareUrls,
  createShare,
  downloadSharedFile,
} from '../features/sharing/api';
import RecipientSharePage from '../features/sharing/RecipientSharePage';
import SharingPage from '../features/sharing/SharingPage';
import { sha256HexSafe, toBase64 } from '../features/vault/wire';
import AppShell from '../shell/AppShell';

afterEach(() => {
  clearAuth();
  clearInMemoryShareUrls();
  lockVault();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const enc = new TextEncoder();

async function setupUnlockedFixture() {
  const { blobs } = await setupVault('share-passphrase-123');
  await unlockWithPassphrase('share-passphrase-123', {
    wrapped_kek_b64: blobs.wrapped_kek_b64,
    salt_b64: blobs.salt_b64,
    kdf_params: blobs.kdf_params,
  });
  setAuth({ userId: 'usr_1', accessToken: 'tok_user' });

  const dataId = 'dat_1122334455667788';
  const dek = await generateFileDek();
  const plaintext = enc.encode('confidential blood test result');
  const { iv, ct } = await encryptFile(dek, plaintext, dataId);
  const wrappedDek = await wrapDek(dek, dataId);
  const names = await encryptFilename(dek, 'lab_report.pdf', dataId);
  const checksum = await sha256HexSafe(ct);

  return {
    dataId,
    plaintext,
    ct,
    ivB64: toBase64(iv),
    wrappedDekB64: wrappedDek.wrapped_dek_b64,
    filenameCtB64: names.filename_ct_b64,
    filenameIvB64: names.filename_iv_b64,
    checksum,
  };
}

describe('Phase 4 Sharing client + UI (SEC-03, SEC-08, I5)', () => {
  it('createShare → accessPublicShare → downloadSharedFile never sends Share Key on wire', async () => {
    const fx = await setupUnlockedFixture();
    const wireLog: { url: string; headers: HeadersInit | undefined; body: string | null }[] = [];
    const storedShares = new Map<
      string,
      {
        share_id: string;
        share_key_hash: string;
        permission_type: 'read' | 'download';
        expires_at: string;
        revoked_at: string | null;
        access_count: number;
        created_at: string;
        items: Array<{ data_id: string; rewrapped_dek_b64: string }>;
      }
    >();

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL, init?: RequestInit) => {
        const u = String(url);
        const bodyStr = typeof init?.body === 'string' ? init.body : null;
        wireLog.push({ url: u, headers: init?.headers, body: bodyStr });

        if (u === '/api/v1/shares' && init?.method === 'POST') {
          const parsed = JSON.parse(bodyStr!) as {
            share_id: string;
            share_key_hash: string;
            permission_type: 'read' | 'download';
            expires_in_hours: number;
            items: Array<{ data_id: string; rewrapped_dek_b64: string }>;
          };
          const rec = {
            share_id: parsed.share_id,
            share_key_hash: parsed.share_key_hash,
            permission_type: parsed.permission_type,
            expires_at: new Date(Date.now() + parsed.expires_in_hours * 3600_000).toISOString(),
            revoked_at: null,
            access_count: 0,
            created_at: new Date().toISOString(),
            items: parsed.items,
          };
          storedShares.set(rec.share_id, rec);
          return new Response(
            JSON.stringify({
              status: 'success',
              data: {
                share_id: rec.share_id,
                permission_type: rec.permission_type,
                expires_at: rec.expires_at,
                revoked_at: null,
                access_count: 0,
                item_count: rec.items.length,
                created_at: rec.created_at,
                status: 'active',
              },
              error: null,
            }),
            { status: 201 },
          );
        }

        const accessMatch = /^\/api\/v1\/shares\/([^/]+)\/access$/.exec(u);
        if (accessMatch) {
          const rec = storedShares.get(accessMatch[1]!);
          const proof = (init?.headers as Record<string, string>)['X-Share-Proof'];
          if (!rec || rec.revoked_at || proof !== rec.share_key_hash) {
            return new Response(
              JSON.stringify({
                status: 'error',
                data: null,
                error: { code: 'NOT_FOUND', message: 'Link unavailable' },
              }),
              { status: 404 },
            );
          }
          return new Response(
            JSON.stringify({
              status: 'success',
              data: {
                share_id: rec.share_id,
                permission_type: rec.permission_type,
                expires_at: rec.expires_at,
                items: rec.items.map((it) => ({
                  data_id: it.data_id,
                  filename_ct_b64: fx.filenameCtB64,
                  filename_iv_b64: fx.filenameIvB64,
                  rewrapped_dek_b64: it.rewrapped_dek_b64,
                  iv_b64: fx.ivB64,
                  size_bytes: fx.ct.length,
                })),
              },
              error: null,
            }),
            { status: 200 },
          );
        }

        const dlMatch = /^\/api\/v1\/shares\/([^/]+)\/download\/([^/]+)$/.exec(u);
        if (dlMatch) {
          const rec = storedShares.get(dlMatch[1]!);
          const item = rec?.items.find((it) => it.data_id === dlMatch[2]);
          if (!rec || !item) {
            return new Response(
              JSON.stringify({
                status: 'error',
                data: null,
                error: { code: 'NOT_FOUND', message: 'Link unavailable' },
              }),
              { status: 404 },
            );
          }
          return new Response(
            JSON.stringify({
              status: 'success',
              data: {
                data_id: fx.dataId,
                ciphertext_b64: toBase64(fx.ct),
                rewrapped_dek_b64: item.rewrapped_dek_b64,
                iv_b64: fx.ivB64,
                checksum_sha256: fx.checksum,
                filename_ct_b64: fx.filenameCtB64,
                filename_iv_b64: fx.filenameIvB64,
                expires_at: rec.expires_at,
              },
              error: null,
            }),
            { status: 200 },
          );
        }

        throw new Error(`Unexpected fetch ${u}`);
      }),
    );

    const { share, shareUrl } = await createShare({
      files: [
        {
          data_id: fx.dataId,
          filename: 'lab_report.pdf',
          wrapped_dek_b64: fx.wrappedDekB64,
        },
      ],
      expiresInHours: 24,
      permissionType: 'read',
      origin: 'https://vault.test',
    });

    const parsed = new URL(shareUrl);
    const keyB58 = extractShareKeyFromHash(parsed.hash)!;
    expect(keyB58).toBeTruthy();
    const shareKey = await decodeShareKey(keyB58);

    const access = await accessPublicShare(share.share_id, shareKey);
    expect(access.items).toHaveLength(1);
    expect(access.items[0]?.filename).toBe('lab_report.pdf');

    const dl = await downloadSharedFile(share.share_id, fx.dataId, shareKey);
    expect(dl.filename).toBe('lab_report.pdf');
    expect(new TextDecoder().decode(dl.bytes)).toBe('confidential blood test result');

    // SEC-03: neither the fragment key nor plaintext filename/content crossed the wire.
    const serializedWire = JSON.stringify(wireLog);
    expect(serializedWire).not.toContain(keyB58);
    expect(serializedWire).not.toContain('lab_report.pdf');
    expect(serializedWire).not.toContain('confidential blood test result');
  });

  it('downloadSharedFile verifies ciphertext checksum BEFORE decrypting', async () => {
    const fx = await setupUnlockedFixture();
    const { share, shareUrl } = await (async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string | URL, init?: RequestInit) => {
          const u = String(url);
          if (u === '/api/v1/shares' && init?.method === 'POST') {
            const parsed = JSON.parse(String(init.body));
            return new Response(
              JSON.stringify({
                status: 'success',
                data: {
                  share_id: parsed.share_id,
                  permission_type: 'read',
                  expires_at: new Date(Date.now() + 3600_000).toISOString(),
                  revoked_at: null,
                  access_count: 0,
                  item_count: 1,
                  created_at: new Date().toISOString(),
                  status: 'active',
                },
              }),
              { status: 201 },
            );
          }
          // Return tampered ciphertext with the original checksum
          const tamperedCt = fx.ct.slice();
          tamperedCt[0] = (tamperedCt[0] ?? 0) ^ 0xff;
          return new Response(
            JSON.stringify({
              status: 'success',
              data: {
                data_id: fx.dataId,
                ciphertext_b64: toBase64(tamperedCt),
                rewrapped_dek_b64: JSON.parse(String(init?.body ?? '{}')).rewrapped_dek_b64 ?? 'AAAA',
                iv_b64: fx.ivB64,
                checksum_sha256: fx.checksum,
                filename_ct_b64: fx.filenameCtB64,
                filename_iv_b64: fx.filenameIvB64,
                expires_at: new Date(Date.now() + 3600_000).toISOString(),
              },
            }),
            { status: 200 },
          );
        }),
      );
      return createShare({
        files: [
          { data_id: fx.dataId, filename: 'lab_report.pdf', wrapped_dek_b64: fx.wrappedDekB64 },
        ],
        expiresInHours: 1,
        permissionType: 'read',
      });
    })();

    const key = await decodeShareKey(extractShareKeyFromHash(new URL(shareUrl).hash)!);
    await expect(downloadSharedFile(share.share_id, fx.dataId, key)).rejects.toThrow(
      ChecksumMismatch,
    );
  });

  it('RecipientSharePage reads #key, strips URL fragment (I5), and never auto-downloads', async () => {
    const fx = await setupUnlockedFixture();
    // Create a real share payload first via mocked POST
    let storedRewrapped = '';
    let storedHash = '';
    let shareId = '';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL, init?: RequestInit) => {
        const u = String(url);
        if (u === '/api/v1/shares' && init?.method === 'POST') {
          const body = JSON.parse(String(init.body));
          shareId = body.share_id;
          storedHash = body.share_key_hash;
          storedRewrapped = body.items[0].rewrapped_dek_b64;
          return new Response(
            JSON.stringify({
              status: 'success',
              data: {
                share_id: shareId,
                permission_type: 'read',
                expires_at: new Date(Date.now() + 3600_000).toISOString(),
                revoked_at: null,
                access_count: 0,
                item_count: 1,
                created_at: new Date().toISOString(),
                status: 'active',
              },
            }),
            { status: 201 },
          );
        }
        if (u.endsWith('/access')) {
          const proof = (init?.headers as Record<string, string>)['X-Share-Proof'];
          if (proof !== storedHash) {
            return new Response(
              JSON.stringify({ status: 'error', data: null, error: { code: 'NOT_FOUND', message: 'Link unavailable' } }),
              { status: 404 },
            );
          }
          return new Response(
            JSON.stringify({
              status: 'success',
              data: {
                share_id: shareId,
                permission_type: 'read',
                expires_at: new Date(Date.now() + 3600_000).toISOString(),
                items: [
                  {
                    data_id: fx.dataId,
                    filename_ct_b64: fx.filenameCtB64,
                    filename_iv_b64: fx.filenameIvB64,
                    rewrapped_dek_b64: storedRewrapped,
                    iv_b64: fx.ivB64,
                    size_bytes: fx.ct.length,
                  },
                ],
              },
            }),
            { status: 200 },
          );
        }
        throw new Error(`Unexpected fetch ${u}`);
      }),
    );

    const { shareUrl } = await createShare({
      files: [{ data_id: fx.dataId, filename: 'lab_report.pdf', wrapped_dek_b64: fx.wrappedDekB64 }],
      expiresInHours: 1,
      permissionType: 'read',
    });

    // Clear auth/vault to simulate an unauthenticated recipient browser.
    clearAuth();
    lockVault();

    const hash = new URL(shareUrl).hash;
    const keyB58 = extractShareKeyFromHash(hash)!;
    window.history.replaceState(null, '', `/share/${shareId}${hash}`);
    const replaceSpy = vi.spyOn(window.history, 'replaceState');

    const { container } = render(
      <MemoryRouter initialEntries={[`/share/${shareId}`]}>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="/share/:shareId" element={<RecipientSharePage />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('lab_report.pdf')).toBeInTheDocument());
    // I5: fragment was stripped and key never rendered in the DOM.
    expect(replaceSpy).toHaveBeenCalled();
    expect(window.location.hash).toBe('');
    expect(container.textContent).not.toContain(keyB58);
    expect(screen.getByText(/advisory — not technically enforced/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Download & Decrypt' })).toBeInTheDocument();
    // Bare route: no sidebar navigation rendered.
    expect(screen.queryByRole('navigation', { name: 'Primary' })).not.toBeInTheDocument();
  });

  it('RecipientSharePage shows neutral Link unavailable when fragment key is missing or invalid', async () => {
    window.history.replaceState(null, '', '/share/shr_0123456789abcdef');
    render(
      <MemoryRouter initialEntries={['/share/shr_0123456789abcdef']}>
        <Routes>
          <Route path="/share/:shareId" element={<RecipientSharePage />} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByText('Link unavailable')).toBeInTheDocument());
  });

  it('SharingPage lists shares, opens CreateShareModal, and revokes with typed confirmation', async () => {
    const fx = await setupUnlockedFixture();
    let revoked = false;
    const sharesList = [
      {
        share_id: 'shr_aaaaaaaaaaaaaaaa',
        permission_type: 'read',
        expires_at: new Date(Date.now() + 86400_000).toISOString(),
        revoked_at: null as string | null,
        access_count: 2,
        item_count: 1,
        created_at: new Date().toISOString(),
        status: 'active',
      },
    ];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL, init?: RequestInit) => {
        const u = String(url);
        if (u === '/api/v1/shares' && (!init?.method || init.method === 'GET')) {
          return new Response(
            JSON.stringify({
              status: 'success',
              data: {
                shares: sharesList.map((s) => ({
                  ...s,
                  status: revoked ? 'revoked' : s.status,
                  revoked_at: revoked ? new Date().toISOString() : null,
                })),
                total: sharesList.length,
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
                    data_id: fx.dataId,
                    filename_ct_b64: fx.filenameCtB64,
                    filename_iv_b64: fx.filenameIvB64,
                    wrapped_dek_b64: fx.wrappedDekB64,
                    iv_b64: fx.ivB64,
                    category: 'Medical',
                    size_bytes: fx.ct.length,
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
        if (u === '/api/v1/shares/shr_aaaaaaaaaaaaaaaa' && init?.method === 'DELETE') {
          revoked = true;
          return new Response(
            JSON.stringify({
              status: 'success',
              data: {
                share_id: 'shr_aaaaaaaaaaaaaaaa',
                revoked: true,
                revoked_at: new Date().toISOString(),
              },
            }),
            { status: 200 },
          );
        }
        throw new Error(`Unexpected fetch ${u}`);
      }),
    );

    render(<SharingPage />);
    await waitFor(() => expect(screen.getByText('shr_aaaaaaaaaaaaaaaa')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Revoke' }));
    const confirmBtn = screen.getByRole('button', { name: 'Revoke link' });
    expect(confirmBtn).toBeDisabled();

    fireEvent.change(screen.getByPlaceholderText('REVOKE'), { target: { value: 'REVOKE' } });
    expect(confirmBtn).not.toBeDisabled();
    fireEvent.click(confirmBtn);

    await waitFor(() => expect(screen.getByText('Revoked')).toBeInTheDocument());

    // App Consent lives under Sharing as a tab (standalone /consent removed).
    fireEvent.click(screen.getByRole('tab', { name: 'App Consent' }));
    expect(screen.getByText('Application Consent')).toBeInTheDocument();
    expect(screen.getByText('Pending requests')).toBeInTheDocument();
  });
});
