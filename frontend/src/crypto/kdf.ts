/** Argon2id (hash-wasm) + HKDF → PWK (Passphrase Wrapping Key), ADR-003.
 *  Parameters are versioned and travel with the wrapped KEK (kdf_params). */
import { argon2id } from 'hash-wasm';

import { hkdfDerive, importAesKey } from './aes';
import { LABELS } from './labels';

export interface KdfParams {
  /** memory in KiB */
  m: number;
  /** iterations */
  t: number;
  /** parallelism */
  p: number;
  version: number;
}

export function defaultKdfParams(): KdfParams {
  // ADR-015 baseline: m=64 MiB, t=3, p=1 (~0.5–1 s target); tuned in T2.2.
  return { m: 65536, t: 3, p: 1, version: 1 };
}

export async function derivePwkBytes(
  passphrase: string,
  salt: Uint8Array,
  params: KdfParams = defaultKdfParams(),
): Promise<Uint8Array> {
  const ikm = await argon2id({
    password: passphrase,
    salt,
    parallelism: params.p,
    iterations: params.t,
    memorySize: params.m,
    hashLength: 32,
    outputType: 'binary',
  });
  // Domain separation: PWK is the HKDF of the Argon2id output (ADR-003).
  return hkdfDerive(Uint8Array.from(ikm), LABELS.PWK, 32);
}

export async function derivePwkKey(
  passphrase: string,
  salt: Uint8Array,
  params: KdfParams = defaultKdfParams(),
): Promise<CryptoKey> {
  return importAesKey(await derivePwkBytes(passphrase, salt, params));
}
