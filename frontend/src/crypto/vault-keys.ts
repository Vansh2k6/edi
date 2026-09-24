/** Key hierarchy (ADR-002 Option A + ADR-003):
 *
 *   passphrase → Argon2id → PWK ── wraps ──> KEK (random 256-bit)
 *   Recovery Key (random 256-bit) ── wraps ──> KEK backup
 *   KEK ── wraps ──> per-file DEKs ── encrypt ──> file bytes + filename
 *
 * The server stores only opaque wrapped blobs. This module holds keys in
 * RAM ONLY — nothing here touches any persistent storage (invariant I4).
 */
import {
  decryptWithRaw,
  encryptWithRaw,
  fromBase64,
  generateRawKey,
  toBase64,
} from './aes';
import { base58CheckDecode, base58CheckEncode } from './base58';
import { WrongPassphrase } from './errors';
import { LABELS } from './labels';
import { derivePwkBytes, derivePwkKey, type KdfParams } from './kdf';

export interface WrappedBlobs {
  /** KEK wrapped by PWK (AES-256-GCM). */
  wrapped_kek_b64: string;
  /** KEK wrapped by Recovery Key (AES-256-GCM). */
  recovery_wrapped_kek_b64: string;
  recovery_iv_b64: string;
  salt_b64: string;
  kdf_params: KdfParams;
  /** One-time-display Recovery Key (base58check) when this object comes
   *  from a (re)wrap. Absent when the blobs were fetched from the server —
   *  the server never sees this value (ADR-002 Option A). */
  recoveryKeyB58?: string;
}

/** Module-scoped session keys. Cleared on lock/logout; never persisted. */
import { get as _getSession, set as _setSession } from './session-internal';

export function isUnlocked(): boolean {
  return _getSession() !== null;
}

export function lockVault(): void {
  _setSession(null);
}

// ---------------------------------------------------------------------------
// Onboarding
// ---------------------------------------------------------------------------

export async function setupVault(
  passphrase: string,
): Promise<{ blobs: WrappedBlobs; recoveryKey: string }> {
  const kek = generateRawKey();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const params = (await import('./kdf')).defaultKdfParams();

  const pwk = await derivePwkKey(passphrase, salt, params);
  const { iv: kekIv, ct: kekCt } = await encryptWithRaw(pwk, kek, new TextEncoder().encode(LABELS.PWK));

  const recoveryKey = generateRawKey();
  const { iv: recIv, ct: recCt } = await encryptWithRaw(
    recoveryKey,
    kek,
    new TextEncoder().encode(LABELS.META),
  );

  const recoveryKeyB58 = await base58CheckEncode(recoveryKey);

  return {
    blobs: {
      wrapped_kek_b64: toBase64(concatIvCt(kekIv, kekCt)),
      recovery_wrapped_kek_b64: toBase64(concatIvCt(recIv, recCt)),
      recovery_iv_b64: toBase64(recIv),
      salt_b64: toBase64(salt),
      kdf_params: params,
    },
    recoveryKey: recoveryKeyB58,
  };
}

// ---------------------------------------------------------------------------
// Unlock / recover
// ---------------------------------------------------------------------------

export async function unlockWithPassphrase(passphrase: string, blobs: StoredBlobs): Promise<void> {
  const kek = await unwrapKekWithPassphrase(passphrase, blobs);
  _setSession(kek); // wrong passphrase throws WrongPassphrase before assignment
}

export interface StoredBlobs {
  wrapped_kek_b64: string;
  salt_b64: string;
  kdf_params: KdfParams;
}

export async function unwrapKekWithPassphrase(
  passphrase: string,
  blobs: StoredBlobs,
): Promise<Uint8Array> {
  const salt = fromBase64(blobs.salt_b64);
  const pwk = await derivePwkKey(passphrase, salt, blobs.kdf_params);
  const blob = fromBase64(blobs.wrapped_kek_b64);
  try {
    return await decryptWithRaw(pwk, blob.slice(0, 12), blob.slice(12), new TextEncoder().encode(LABELS.PWK));
  } catch {
    // GCM auth failure with the PWK IS the wrong-passphrase oracle (ADR-003).
    throw new WrongPassphrase('Incorrect passphrase');
  }
}

export async function recoverWithRecoveryKey(
  recoveryKeyB58: string,
  recoveryWrappedB64: string,
  recoveryIvB64: string,
): Promise<void> {
  const recoveryKey = await base58CheckDecode(recoveryKeyB58);
  const blob = fromBase64(recoveryWrappedB64);
  // The blob is iv‖ct (concatIvCt). When a separate IV field arrives it MUST
  // match the embedded prefix — strip it; if the blob does not embed the IV
  // (ciphertext-only variant), keep it whole. Skipping the strip when an IV
  // is supplied would double-count the IV and fail GCM auth every time.
  const iv = recoveryIvB64 ? fromBase64(recoveryIvB64) : blob.slice(0, 12);
  const ct = !recoveryIvB64 || blobStartsWith(blob, iv) ? blob.slice(12) : blob;
  const kek = await decryptWithRaw(
    recoveryKey,
    iv,
    ct,
    new TextEncoder().encode(LABELS.META),
  );
  _setSession(kek);
}

function blobStartsWith(blob: Uint8Array, prefix: Uint8Array): boolean {
  if (blob.length < prefix.length) return false;
  return prefix.every((b, i) => blob[i] === b);
}

/** After unlock-via-recovery: set a new passphrase (re-wraps the KEK and
 *  re-issues the Recovery Key — returned once via `recoveryKeyB58`). */
export async function rewrapForNewPassphrase(
  passphrase: string,
): Promise<WrappedBlobs> {
  const current = _getSession();
  if (!current) throw new Error('Vault locked');
  return wrapKekWithPassphrase(current, passphrase);
}

export async function wrapKekWithPassphrase(
  kek: Uint8Array,
  passphrase: string,
): Promise<WrappedBlobs> {
  const { defaultKdfParams } = await import('./kdf');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const params = defaultKdfParams();
  const pwk = await derivePwkKey(passphrase, salt, params);
  const { iv, ct } = await encryptWithRaw(pwk, kek, new TextEncoder().encode(LABELS.PWK));
  const recoveryKey = generateRawKey();
  const { iv: recIv, ct: recCt } = await encryptWithRaw(
    recoveryKey,
    kek,
    new TextEncoder().encode(LABELS.META),
  );
  return {
    wrapped_kek_b64: toBase64(concatIvCt(iv, ct)),
    recovery_wrapped_kek_b64: toBase64(concatIvCt(recIv, recCt)),
    recovery_iv_b64: toBase64(recIv),
    salt_b64: toBase64(salt),
    kdf_params: params,
    // A fresh Recovery Key wraps the (possibly rotated) KEK. It MUST leave
    // this function or the backup is unusable — the caller shows it once.
    recoveryKeyB58: await base58CheckEncode(recoveryKey),
  } as WrappedBlobs;
}

// ---------------------------------------------------------------------------
// Per-file operations (used by the upload/download pipelines in Phase 3)
// ---------------------------------------------------------------------------

function requireKek(): Uint8Array {
  const kek = _getSession();
  if (!kek) throw new Error('Vault locked — unlock first');
  return kek;
}

export interface WrappedDek {
  wrapped_dek_b64: string; // iv || ct
}

export async function generateFileDek(): Promise<Uint8Array> {
  return generateRawKey();
}

/** Test-only export used by the test bridge (never by production code). */
export function _sessionKekForTest(): Uint8Array | null {
  return _getSession();
}

export async function wrapDek(dek: Uint8Array, dataId: string): Promise<WrappedDek> {
  const kek = requireKek();
  // ADR-017: wrapped DEK AAD binds to the file identity.
  const { iv, ct } = await encryptWithRaw(
    kek,
    dek,
    new TextEncoder().encode(`${LABELS.DEK_WRAP}:${dataId}`),
  );
  return { wrapped_dek_b64: toBase64(concatIvCt(iv, ct)) };
}

export async function unwrapDek(wrapped: WrappedDek, dataId: string): Promise<Uint8Array> {
  const kek = requireKek();
  const blob = fromBase64(wrapped.wrapped_dek_b64);
  return decryptWithRaw(
    kek,
    blob.slice(0, 12),
    blob.slice(12),
    new TextEncoder().encode(`${LABELS.DEK_WRAP}:${dataId}`),
  );
}

export async function encryptFile(dek: Uint8Array, plaintext: Uint8Array, dataId: string) {
  // ADR-017: file ciphertext AAD binds to data_id.
  const { iv, ct } = await encryptWithRaw(
    dek,
    plaintext,
    new TextEncoder().encode(`${LABELS.META}:${dataId}`),
  );
  return { iv, ct };
}

export async function decryptFile(
  dek: Uint8Array,
  iv: Uint8Array,
  ct: Uint8Array,
  dataId: string,
): Promise<Uint8Array> {
  return decryptWithRaw(dek, iv, ct, new TextEncoder().encode(`${LABELS.META}:${dataId}`));
}

export async function encryptFilename(dek: Uint8Array, filename: string, dataId: string) {
  const { iv, ct } = await encryptWithRaw(
    dek,
    new TextEncoder().encode(filename),
    new TextEncoder().encode(`${LABELS.META}:name:${dataId}`),
  );
  return { filename_iv_b64: toBase64(iv), filename_ct_b64: toBase64(ct) };
}

export async function decryptFilename(
  dek: Uint8Array,
  filenameIvB64: string,
  filenameCtB64: string,
  dataId: string,
): Promise<string> {
  const pt = await decryptWithRaw(
    dek,
    fromBase64(filenameIvB64),
    fromBase64(filenameCtB64),
    new TextEncoder().encode(`${LABELS.META}:name:${dataId}`),
  );
  return new TextDecoder().decode(pt);
}

// ---------------------------------------------------------------------------

function concatIvCt(iv: Uint8Array, ct: Uint8Array): Uint8Array {
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv, 0);
  out.set(ct, iv.length);
  return out;
}

export { derivePwkBytes };
