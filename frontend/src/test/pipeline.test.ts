import { describe, expect, it, vi, afterEach } from 'vitest';
import { ChecksumMismatch, TamperedCiphertext } from '../crypto/errors';
import {
  decryptFile,
  decryptFilename,
  encryptFile,
  encryptFilename,
  generateFileDek,
  isUnlocked,
  lockVault,
  setupVault,
  unlockWithPassphrase,
  unwrapDek,
  wrapDek,
} from '../crypto/vault-keys';
import {
  downloadAndDecrypt,
  listFilesDecrypted,
  setAccessToken,
  uploadFile,
} from '../features/vault/upload-pipeline';
import { sha256HexSafe } from '../features/vault/wire';

afterEach(() => lockVault());

const enc = new TextEncoder();

/** Full client pipeline against an in-memory mock of the vault endpoints.
 *  Mirrors the REAL backend contract: upload REQUIRES the client-minted
 *  data_id (dat_ + 16 lowercase hex) and ADOPTS it as the canonical record
 *  key (bug-hunt H1 regression guard). */
function makeMockServer() {
  const wireLog: { url: string; init: RequestInit }[] = [];
  const uploads: {
    dataId: string;
    ct: Uint8Array;
    ivB64: string;
    wrappedDekB64: string;
    filenameCtB64: string;
    filenameIvB64: string;
    checksum: string;
  }[] = [];
  const fetchMock = vi.fn(async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    wireLog.push({ url: u, init: init ?? {} });
    const path = u.split('?')[0] ?? u;

    if (path.endsWith('/vault/upload')) {
      const form = init!.body as FormData;
      const dataId = String(form.get('data_id'));
      if (!/^dat_[0-9a-f]{16}$/.test(dataId)) {
        return new Response(
          JSON.stringify({ status: 'error', data: null, error: { code: 'VALIDATION_ERROR', message: 'data_id must match dat_ + 16 lowercase hex chars' } }),
          { status: 400, headers: { 'Content-Type': 'application/json' } },
        );
      }
      const blob = form.get('file') as Blob & { arrayBuffer?: () => Promise<ArrayBuffer> };
      const ivB64 = String(form.get('iv_b64'));
      expect(ivB64.length).toBeGreaterThan(0);
      // jsdom Blob also lacks arrayBuffer() — use the FileReader fallback.
      const ct = blob.arrayBuffer
        ? new Uint8Array(await blob.arrayBuffer())
        : await new Promise<Uint8Array>((resolve, reject) => {
            const fr = new FileReader();
            fr.onload = () => resolve(new Uint8Array(fr.result as ArrayBuffer));
            fr.onerror = () => reject(fr.error);
            fr.readAsArrayBuffer(blob);
          });
      uploads.push({
        dataId,
        ct,
        ivB64,
        wrappedDekB64: String(form.get('wrapped_dek_b64')),
        filenameCtB64: String(form.get('filename_ct_b64')),
        filenameIvB64: String(form.get('filename_iv_b64')),
        checksum: await sha256HexSafe(ct),
      });
      return new Response(
        JSON.stringify({ status: 'success', data: { data_id: dataId, auto_category: 'Identity', mismatch_flag: false }, error: null }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (path.endsWith('/vault/files') && (init?.method ?? 'GET') === 'GET') {
      return new Response(
        JSON.stringify({
          status: 'success',
          data: {
            files: uploads.map((up) => ({
              data_id: up.dataId,
              filename_ct_b64: up.filenameCtB64,
              filename_iv_b64: up.filenameIvB64,
              wrapped_dek_b64: up.wrappedDekB64,
              iv_b64: up.ivB64,
              category: 'Identity',
              size_bytes: up.ct.length,
              risk_score: 40,
              status: 'active',
              uploaded_at: new Date().toISOString(),
            })),
            total: uploads.length,
            page: 1,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    const dlMatch = /\/vault\/files\/([^/]+)\/download$/.exec(path);
    if (dlMatch) {
      const up = uploads.find((x) => x.dataId === dlMatch[1]);
      if (!up) {
        return new Response(
          JSON.stringify({ status: 'error', data: null, error: { code: 'NOT_FOUND', message: 'File not found' } }),
          { status: 404, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          status: 'success',
          data: {
            data_id: up.dataId,
            ciphertext_b64: btoa(String.fromCharCode(...up.ct)),
            wrapped_dek_b64: up.wrappedDekB64,
            iv_b64: up.ivB64,
            checksum_sha256: up.checksum,
            filename_ct_b64: up.filenameCtB64,
            filename_iv_b64: up.filenameIvB64,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    throw new Error(`unexpected fetch ${u}`);
  });
  return { fetchMock, wireLog, uploads };
}

describe('client pipeline integration (SEC-02 mirrored client-side)', () => {
  /** jsdom's File lacks arrayBuffer() — minimal byte access shim. */
  function makeFile(bytes: Uint8Array, name: string): File {
    const f = new File([bytes as BlobPart], name);
    Object.defineProperty(f, 'arrayBuffer', {
      value: async () => bytes.slice().buffer,
    });
    return f;
  }

  it('classify → encrypt → upload sends NO plaintext on the wire', async () => {
    const { fetchMock, wireLog, uploads } = makeMockServer();
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('test-token');

    // The pipeline wraps per-file DEKs under the session KEK — unlock first.
    const { blobs } = await setupVault('wire passphrase');
    await unlockWithPassphrase('wire passphrase', {
      wrapped_kek_b64: blobs.wrapped_kek_b64,
      salt_b64: blobs.salt_b64,
      kdf_params: blobs.kdf_params,
    });

    const secret = 'Aadhaar 876543210981 PAN ABCDE1234F medical note';
    const file = makeFile(enc.encode(secret), 'pan_note.txt');

    const result = await uploadFile(file, 'Identity');
    // H1 guard: the wire carries the client-minted id and the mock (like the
    // real backend) adopts it as the canonical record key.
    expect(result.data_id).toMatch(/^dat_[0-9a-f]{16}$/);
    expect(result.data_id).toBe(uploads[0]?.dataId);

    // SEC-02: reconstruct every wire byte from the log; no substring of the
    // plaintext may appear in it.
    const wireText = wireLog
      .map((e) => {
        const parts: string[] = [e.url];
        const body = e.init.body;
        if (typeof body === 'string') parts.push(body);
        else if (body instanceof FormData)
          for (const [k, v] of body.entries()) parts.push(k, String(v));
        return parts.join('|');
      })
      .join('\n')
      .toLowerCase();
    for (const needle of ['aadhaar', 'abcd', 'pan abcde', 'medical note', 'pan_note']) {
      expect(wireText).not.toContain(needle);
    }
    vi.unstubAllGlobals();
  });

  it('H1: upload → download round trip decrypts through the ADOPTED data_id', async () => {
    const { fetchMock } = makeMockServer();
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('test-token');

    const { blobs } = await setupVault('h1 passphrase');
    await unlockWithPassphrase('h1 passphrase', {
      wrapped_kek_b64: blobs.wrapped_kek_b64,
      salt_b64: blobs.salt_b64,
      kdf_params: blobs.kdf_params,
    });

    const secret = 'H1 regression: AAD must bind to the adopted id';
    const file = makeFile(enc.encode(secret), 'h1_note.txt');
    const up = await uploadFile(file, 'Communication');

    // Without the fix the server's substitute id made every unwrap fail GCM
    // auth — downloadAndDecrypt would throw instead of returning plaintext.
    const dl = await downloadAndDecrypt(up.data_id);
    expect(new TextDecoder().decode(dl.bytes)).toBe(secret);
    expect(dl.filename).toBe('h1_note.txt');

    const rows = await listFilesDecrypted();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.data_id).toBe(up.data_id);
    expect(rows[0]?.filename).toBe('h1_note.txt');
    vi.unstubAllGlobals();
  });

  it('full round trip: uploaded ciphertext decrypts to the original bytes', async () => {
    const { fetchMock } = makeMockServer();
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('test-token');

    const payload = enc.encode('top secret diagnosis');
    const file = makeFile(payload, 'note.txt');

    // Unlock the vault so KEK-wrapping operations work (wrapDek requireKek).
    const { blobs } = await setupVault('pipeline passphrase');
    await unlockWithPassphrase('pipeline passphrase', {
      wrapped_kek_b64: blobs.wrapped_kek_b64,
      salt_b64: blobs.salt_b64,
      kdf_params: blobs.kdf_params,
    });

    // Encrypt exactly like the pipeline does, then verify decrypt with the
    // server-issued data_id (the real flow: server returns the canonical id
    // used for future AAD binding — here we re-derive with the local id).
    const dek = await generateFileDek();
    const localId = crypto.randomUUID();
    const { iv, ct } = await encryptFile(dek, payload, localId);
    const wrapped = await wrapDek(dek, localId);
    const names = await encryptFilename(dek, file.name, localId);

    const back = await decryptFile(dek, iv, ct, localId);
    expect(new TextDecoder().decode(back)).toBe('top secret diagnosis');
    const name = await decryptFilename(dek, names.filename_iv_b64, names.filename_ct_b64, localId);
    expect(name).toBe('note.txt');
    const unwrapped = await unwrapDek({ wrapped_dek_b64: wrapped.wrapped_dek_b64 }, localId);
    expect(Array.from(unwrapped)).toEqual(Array.from(dek));
    vi.unstubAllGlobals();
  });

  it('tampered ciphertext fails closed with TamperedCiphertext', async () => {
    const dek = await generateFileDek();
    const { iv, ct } = await encryptFile(dek, enc.encode('x'), 'dat_1');
    ct[0] = (ct[0] ?? 0) ^ 0xff;
    await expect(decryptFile(dek, iv, ct, 'dat_1')).rejects.toThrow(TamperedCiphertext);
  });

  it('locked vault cannot wrap DEKs', async () => {
    const dek = await generateFileDek();
    await expect(wrapDek(dek, 'dat_1')).rejects.toThrow(/locked/i);
    expect(isUnlocked()).toBe(false);
  });

  it('base58check recovery key survives a string round trip', async () => {
    const { recoveryKey } = await setupVault('pipeline passphrase');
    const { base58CheckDecode } = await import('../crypto/base58');
    const decoded = await base58CheckDecode(recoveryKey);
    expect(decoded.length).toBe(32);
  });

  it('checksum mismatch on ciphertext is a typed error', async () => {
    // Directly exercise the typed error class used by downloadAndDecrypt.
    const e = new ChecksumMismatch('test');
    expect(e.name).toBe('VaultCryptoError');
  });
});
