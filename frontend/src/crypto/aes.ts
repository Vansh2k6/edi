/** AES-256-GCM primitives over WebCrypto. 96-bit random IV per encryption,
 *  128-bit tag, optional AAD for context binding (ADR-017).
 *  Errors are typed: TamperedCiphertext on any auth failure. */
import { TamperedCiphertext } from './errors';

export const IV_LENGTH = 12; // 96 bits

export function generateRawKey(): Uint8Array {
  const k = new Uint8Array(32);
  crypto.getRandomValues(k);
  return k;
}

export function randomBytes(n: number): Uint8Array {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return b;
}

export async function importAesKey(raw: Uint8Array, extractable = false): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', raw as BufferSource, 'AES-GCM', extractable, [
    'encrypt',
    'decrypt',
  ]);
}

export interface SealedBytes {
  iv: Uint8Array;
  ct: Uint8Array;
}

export async function encryptWithRaw(
  rawKey: Uint8Array | CryptoKey,
  plaintext: Uint8Array,
  aad?: Uint8Array,
): Promise<SealedBytes> {
  const key = rawKey instanceof CryptoKey ? rawKey : await importAesKey(rawKey);
  const iv = randomBytes(IV_LENGTH);
  const ct = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: iv as BufferSource, additionalData: aad ? (aad as BufferSource) : undefined },
      key,
      plaintext as BufferSource,
    ),
  );
  return { iv, ct };
}

export async function decryptWithRaw(
  rawKey: Uint8Array | CryptoKey,
  iv: Uint8Array,
  ct: Uint8Array,
  aad?: Uint8Array,
): Promise<Uint8Array> {
  const key = rawKey instanceof CryptoKey ? rawKey : await importAesKey(rawKey);
  try {
    return new Uint8Array(
      await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: iv as BufferSource, additionalData: aad ? (aad as BufferSource) : undefined },
        key,
        ct as BufferSource,
      ),
    );
  } catch {
    // Any GCM auth failure is a tamper/wrong-key event — one typed error.
    throw new TamperedCiphertext('Authentication failed (wrong key, tampered data, or AAD mismatch)');
  }
}

/** HKDF-SHA256 over WebCrypto with domain-separation label. */
export async function hkdfDerive(
  ikm: Uint8Array,
  label: string,
  length = 32,
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', ikm as BufferSource, 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(0) as BufferSource,
      info: new TextEncoder().encode(label) as BufferSource,
    },
    key,
    length * 8,
  );
  return new Uint8Array(bits);
}

export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

export function fromBase64(s: string): Uint8Array {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}
