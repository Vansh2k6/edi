/** Client-side Share Key cryptography (Phase 4, handbook §15.3, ADR-008/017).
 *
 *  A fresh random 256-bit Share Key is generated per share link. Selected file
 *  DEKs are unwrapped under the session KEK and re-wrapped under the Share Key
 *  with AAD bound to BOTH `shareId` and `dataId`, preventing replay across
 *  shares or files.
 *
 *  The Share Key lives ONLY in the URL hash fragment (`#key=...`) and client
 *  RAM — never sent to the server, never logged, never stored in web storage.
 *  Framework-agnostic: zero React or DOM dependencies.
 */
import {
  IV_LENGTH,
  decryptWithRaw,
  encryptWithRaw,
  fromBase64,
  generateRawKey,
  toBase64,
} from './aes';
import { base58CheckDecode, base58CheckEncode } from './base58';
import { ChecksumMismatch, TamperedCiphertext } from './errors';
import { LABELS } from './labels';
import { concatBytes, sha256Hex } from './sha2';

const MIN_WRAPPED_BYTES = IV_LENGTH + 16; // 12-byte IV + 16-byte GCM tag

/** Mint a client-side share_id matching `shr_` + 16 lowercase hex chars.
 *  Must exist before re-wrapping DEKs because AAD binds to it. */
export function mintShareId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return `shr_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

export function generateShareKey(): Uint8Array {
  return generateRawKey();
}

export async function encodeShareKey(shareKey: Uint8Array): Promise<string> {
  return base58CheckEncode(shareKey);
}

export async function decodeShareKey(shareKeyB58: string): Promise<Uint8Array> {
  const raw = await base58CheckDecode(shareKeyB58);
  if (raw.length !== 32) {
    throw new ChecksumMismatch('Share key must be 32 bytes');
  }
  return raw;
}

/** SHA-256 hex digest sent as `share_key_hash` at creation and `X-Share-Proof` on access. */
export async function hashShareKey(shareKey: Uint8Array): Promise<string> {
  return sha256Hex(shareKey);
}

function shareDekAad(shareId: string, dataId: string): Uint8Array {
  return new TextEncoder().encode(`${LABELS.SHARE}:${shareId}:${dataId}`);
}

/** Re-wrap a plaintext file DEK under the Share Key, binding AAD to shareId + dataId. */
export async function rewrapDekForShare(
  shareKey: Uint8Array,
  dek: Uint8Array,
  shareId: string,
  dataId: string,
): Promise<string> {
  const { iv, ct } = await encryptWithRaw(shareKey, dek, shareDekAad(shareId, dataId));
  return toBase64(concatBytes(iv, ct));
}

/** Unwrap a shared DEK using the Share Key, verifying shareId + dataId AAD. */
export async function unwrapDekFromShare(
  shareKey: Uint8Array,
  rewrappedDekB64: string,
  shareId: string,
  dataId: string,
): Promise<Uint8Array> {
  const blob = fromBase64(rewrappedDekB64);
  if (blob.length <= MIN_WRAPPED_BYTES) {
    throw new TamperedCiphertext('Invalid wrapped DEK length');
  }
  return decryptWithRaw(
    shareKey,
    blob.slice(0, IV_LENGTH),
    blob.slice(IV_LENGTH),
    shareDekAad(shareId, dataId),
  );
}

/** Extract the base58check key from a URL hash fragment (`#key=...`). */
export function extractShareKeyFromHash(hash: string): string | null {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!raw) return null;
  const key = new URLSearchParams(raw).get('key')?.trim() ?? '';
  return key.length > 0 ? key : null;
}

/** Construct a share link with the Share Key strictly in the URL hash fragment (I5). */
export function buildShareUrl(origin: string, shareId: string, shareKeyB58: string): string {
  const base = origin.replace(/\/+$/, '');
  return `${base}/share/${shareId}#key=${encodeURIComponent(shareKeyB58)}`;
}
