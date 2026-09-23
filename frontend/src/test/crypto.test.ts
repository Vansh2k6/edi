import { describe, expect, it } from 'vitest';
import { ChecksumMismatch, TamperedCiphertext } from '../crypto/errors';
import {
  base58CheckDecode,
  base58CheckEncode,
  isValidBase58Check,
} from '../crypto/base58';
import {
  decryptWithRaw,
  encryptWithRaw,
  generateRawKey,
  importAesKey,
} from '../crypto/aes';
import { LABELS } from '../crypto/labels';
import {
  defaultKdfParams,
  derivePwkBytes,
  derivePwkKey,
} from '../crypto/kdf';
import { randomBytes } from '../crypto/aes';

describe('base58check', () => {
  it('round-trips arbitrary bytes', async () => {
    const bytes = randomBytes(32);
    const s = await base58CheckEncode(bytes);
    expect(Array.from(await base58CheckDecode(s))).toEqual(Array.from(bytes));
    expect(await isValidBase58Check(s)).toBe(true);
  });

  it('rejects corruption via checksum', async () => {
    const s = await base58CheckEncode(randomBytes(32));
    const flipped = (s[0] === '1' ? '2' : '1') + s.slice(1);
    expect(await isValidBase58Check(flipped)).toBe(false);
    await expect(base58CheckDecode(flipped)).rejects.toThrow(ChecksumMismatch);
  });

  it('rejects non-alphabet input', async () => {
    expect(await isValidBase58Check('0OIl-outside-alphabet')).toBe(false);
  });
});

describe('aes-256-gcm', () => {
  it('round-trips with AAD', async () => {
    const key = generateRawKey();
    const msg = new TextEncoder().encode('top secret');
    const { iv, ct } = await encryptWithRaw(key, msg, new TextEncoder().encode(LABELS.DEK_WRAP));
    const pt = await decryptWithRaw(key, iv, ct, new TextEncoder().encode(LABELS.DEK_WRAP));
    expect(Array.from(pt)).toEqual(Array.from(msg));
  });

  it('fails on 1-bit tamper (AEAD auth)', async () => {
    const key = generateRawKey();
    const { iv, ct } = await encryptWithRaw(key, new TextEncoder().encode('data'));
    ct[0] = (ct[0] ?? 0) ^ 0x01;
    await expect(decryptWithRaw(key, iv, ct)).rejects.toThrow(TamperedCiphertext);
  });

  it('fails with wrong key', async () => {
    const { iv, ct } = await encryptWithRaw(generateRawKey(), new TextEncoder().encode('data'));
    await expect(decryptWithRaw(generateRawKey(), iv, ct)).rejects.toThrow(TamperedCiphertext);
  });

  it('fails on AAD mismatch (context binding, ADR-017)', async () => {
    const key = generateRawKey();
    const { iv, ct } = await encryptWithRaw(key, new TextEncoder().encode('data'), new TextEncoder().encode('dat_01'));
    await expect(
      decryptWithRaw(key, iv, ct, new TextEncoder().encode('dat_02')),
    ).rejects.toThrow(TamperedCiphertext);
  });

  it('generates unique 96-bit IVs across 10,000 encryptions', async () => {
    const key = await importAesKey(generateRawKey());
    const ivs = new Set<string>();
    for (let i = 0; i < 10_000; i++) {
      const { iv } = await encryptWithRaw(key, new Uint8Array([1]));
      ivs.add(iv.join(','));
    }
    expect(ivs.size).toBe(10_000);
  }, 30_000);
});

describe('kdf', () => {
  it('argon2id+HKDF is deterministic for same passphrase/salt', async () => {
    const salt = randomBytes(16);
    const a = await derivePwkBytes('correct horse battery staple', salt);
    const b = await derivePwkBytes('correct horse battery staple', salt);
    expect(a).toEqual(b);
  });

  it('different passphrases derive different PWKs', async () => {
    const salt = randomBytes(16);
    const a = await derivePwkBytes('passphrase-one', salt);
    const b = await derivePwkBytes('passphrase-two', salt);
    expect(a).not.toEqual(b);
  });

  it('derives an AES-GCM key usable for wrapping', async () => {
    const key = await derivePwkKey('pw', randomBytes(16), defaultKdfParams());
    const { iv, ct } = await encryptWithRaw(key, new Uint8Array([9, 9, 9]));
    const pt = await decryptWithRaw(key, iv, ct);
    expect(Array.from(pt)).toEqual([9, 9, 9]);
  });
});
