/** Client upload pipeline (T3.3) + download/decrypt (T3.6), wired to the
 *  FastAPI backend. Runs in the browser; the Web Worker offload is the next
 *  slice — the pipeline is already async and phase-labeled for progress UI.
 *
 *  Upload: classify → DEK → encrypt (AAD=data_id) → SHA-256(ciphertext)
 *          → wrap DEK (AAD=data_id) → encrypt filename → POST multipart.
 *  Download: fetch → verify checksum BEFORE decrypt (ADR-017) → unwrap DEK
 *          → decrypt → checksum plaintext implicit via AEAD auth. */
import {
  encryptFile,
  encryptFilename,
  generateFileDek,
  unwrapDek,
  wrapDek,
  decryptFile,
  decryptFilename,
} from '../../crypto/vault-keys';
import { fromBase64, sha256HexSafe, toBase64 } from './wire';
import { ChecksumMismatch } from '../../crypto/errors';
import { classifyFile } from '../../crypto/classifier';
import type { DataCategory } from '../mocks/types';
import { notifyVaultEvent } from '../fl/vault/notify';

const API = '/api/v1';

/** Mint a data_id matching the server contract (dat_ + 16 lowercase hex
 *  chars): 8 random bytes, the same collision space as the backend's own
 *  generator. The id must exist BEFORE encryption because file, DEK-wrap,
 *  and filename AAD all bind to it (ADR-017). Exported for tests. */
export function mintDataId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return `dat_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

export interface UploadContext {
  dataId: string; // client-generated id used for AAD binding
  category: DataCategory;
}

export interface UploadResult {
  data_id: string;
  auto_category: DataCategory;
  mismatch_flag: boolean;
}

export interface UploadProgress {
  phase: 'classifying' | 'encrypting' | 'uploading';
  percent: number;
}

export async function uploadFile(
  file: File,
  chosenCategory: DataCategory,
  onProgress?: (p: UploadProgress) => void,
): Promise<UploadResult> {
  onProgress?.({ phase: 'classifying', percent: 5 });
  const raw = new Uint8Array(await file.arrayBuffer());
  const classification = classifyFile(file.name, raw);
  // ADR-007: the ONLY classification data that leaves the browser is
  // {auto_category, confidence} — never file contents or extracted PII.
  const mismatch = classification.auto_category !== chosenCategory;

  onProgress?.({ phase: 'encrypting', percent: 25 });
  // Client mints data_id BEFORE encrypting: ciphertext, wrapped-DEK, and
  // filename AAD all bind to it (ADR-017). The server adopts this id as the
  // canonical record key — a server-minted substitute would break every
  // later unwrap/decrypt (GCM auth failure).
  const localId = mintDataId();
  const dek = await generateFileDek();
  const { iv, ct } = await encryptFile(dek, raw, localId);
  const checksum = await sha256HexSafe(ct);
  const wrapped = await wrapDek(dek, localId);
  const names = await encryptFilename(dek, file.name, localId);

  onProgress?.({ phase: 'uploading', percent: 60 });
  const form = new FormData();
  form.append('file', new Blob([ct as BlobPart], { type: 'application/octet-stream' }), 'enc.bin');
  form.set('user_category', chosenCategory);
  form.set('data_id', localId);
  form.set('auto_category', classification.auto_category);
  form.set('confidence', String(classification.confidence));
  form.set('wrapped_dek_b64', wrapped.wrapped_dek_b64);
  form.set('iv_b64', toBase64(iv));
  form.set('filename_ct_b64', names.filename_ct_b64);
  form.set('filename_iv_b64', names.filename_iv_b64);

  const res = await fetch(`${API}/vault/upload`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${getAccessToken()}`,
      'X-Checksum-SHA256': checksum,
    },
    body: form,
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body?.error?.message ?? 'Upload failed');
  notifyVaultEvent('upload');
  onProgress?.({ phase: 'uploading', percent: 100 });
  // Surface the advisory mismatch (user category vs. classifier guess) for
  // the UI: "You filed this as X — it looks like Y" warning (DESIGN.md).
  return { ...body.data, mismatch_flag: mismatch } as UploadResult;
}

export interface DownloadResult {
  filename: string;
  bytes: Uint8Array;
}

export async function downloadAndDecrypt(dataId: string): Promise<DownloadResult> {
  const res = await fetch(`${API}/vault/files/${dataId}/download`, {
    headers: { Authorization: `Bearer ${getAccessToken()}` },
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body?.error?.message ?? 'Download failed');
  const d = body.data;

  // Verify ciphertext checksum BEFORE decryption (ADR-017).
  const ct = fromBase64(d.ciphertext_b64);
  const actual = await sha256HexSafe(ct);
  if (actual !== d.checksum_sha256) {
    throw new ChecksumMismatch('Ciphertext checksum mismatch — blob tampered or corrupted');
  }

  const dek = await unwrapDek({ wrapped_dek_b64: d.wrapped_dek_b64 }, dataId);
  const iv = fromBase64(d.iv_b64);
  const plain = await decryptFile(dek, iv, ct, dataId);
  const filename = await decryptFilename(dek, d.filename_iv_b64 ?? '', d.filename_ct_b64 ?? '', dataId);
  return { filename, bytes: plain };
}

export interface DecryptedFileRow {
  data_id: string;
  filename: string;
  [key: string]: unknown;
}

/** List helper: decrypts filenames client-side (ADR-006). */
export async function listFilesDecrypted(
  params: Record<string, string> = {},
): Promise<DecryptedFileRow[]> {
  const qs = new URLSearchParams(params).toString();
  const res = await fetch(`${API}/vault/files?${qs}`, {
    headers: { Authorization: `Bearer ${getAccessToken()}` },
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body?.error?.message ?? 'List failed');
  const rows = body.data.files as Array<Record<string, unknown>>;
  return Promise.all(
    rows.map(async (row) => {
      try {
        const dek = await unwrapDek(
          { wrapped_dek_b64: row.wrapped_dek_b64 as string },
          row.data_id as string,
        );
        const filename = await decryptFilename(
          dek,
          row.filename_iv_b64 as string,
          row.filename_ct_b64 as string,
          row.data_id as string,
        );
        return { ...row, filename } as DecryptedFileRow;
      } catch {
        return { ...row, filename: '(locked)' } as DecryptedFileRow;
      }
    }),
  );
}

// --- auth glue (memory-only token, invariant I4) ---------------------------

let accessToken: string | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

function getAccessToken(): string {
  if (!accessToken) throw new Error('Not signed in');
  return accessToken;
}

export { classifyFile };
