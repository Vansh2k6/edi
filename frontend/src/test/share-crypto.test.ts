import { describe, expect, it } from 'vitest';
import { ChecksumMismatch, TamperedCiphertext } from '../crypto/errors';
import { fromBase64 as rawFromBase64, toBase64 as rawToBase64 } from '../crypto/aes';
import { base58CheckEncode } from '../crypto/base58';
import {
  buildShareUrl,
  decodeShareKey,
  encodeShareKey,
  extractShareKeyFromHash,
  generateShareKey,
  hashShareKey,
  mintShareId,
  rewrapDekForShare,
  unwrapDekFromShare,
} from '../crypto/share';
import { generateFileDek } from '../crypto/vault-keys';

describe('share crypto (Phase 4, ADR-008/017)', () => {
  it('mints contract-shaped share_ids', () => {
    const a = mintShareId();
    const b = mintShareId();
    expect(a).toMatch(/^shr_[0-9a-f]{16}$/);
    expect(b).toMatch(/^shr_[0-9a-f]{16}$/);
    expect(a).not.toBe(b);
  });

  it('encodes, decodes, and checksum-validates 256-bit Share Keys', async () => {
    const key = generateShareKey();
    expect(key.length).toBe(32);
    const b58 = await encodeShareKey(key);
    const decoded = await decodeShareKey(b58);
    expect(Array.from(decoded)).toEqual(Array.from(key));

    // Flip one character -> ChecksumMismatch
    const badChar = b58[0] === '1' ? '2' : '1';
    const tampered = badChar + b58.slice(1);
    await expect(decodeShareKey(tampered)).rejects.toThrow(ChecksumMismatch);

    // Wrong byte length (16 bytes instead of 32) -> rejected
    const shortB58 = await base58CheckEncode(new Uint8Array(16));
    await expect(decodeShareKey(shortB58)).rejects.toThrow(ChecksumMismatch);
  });

  it('computes 64-hex SHA-256 access proof', async () => {
    const key = generateShareKey();
    const h = await hashShareKey(key);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashShareKey(key)).toBe(h);
  });

  it('rewraps and unwraps DEK with AAD bound to both shareId and dataId', async () => {
    const shareKey = generateShareKey();
    const otherKey = generateShareKey();
    const dek = await generateFileDek();
    const shareId = mintShareId();
    const dataId = 'dat_0123456789abcdef';

    const wrapped = await rewrapDekForShare(shareKey, dek, shareId, dataId);
    const unwrapped = await unwrapDekFromShare(shareKey, wrapped, shareId, dataId);
    expect(Array.from(unwrapped)).toEqual(Array.from(dek));

    // Wrong key -> TamperedCiphertext
    await expect(unwrapDekFromShare(otherKey, wrapped, shareId, dataId)).rejects.toThrow(
      TamperedCiphertext,
    );

    // AAD swap (different shareId or different dataId) -> TamperedCiphertext
    await expect(
      unwrapDekFromShare(shareKey, wrapped, mintShareId(), dataId),
    ).rejects.toThrow(TamperedCiphertext);
    await expect(
      unwrapDekFromShare(shareKey, wrapped, shareId, 'dat_fedcba9876543210'),
    ).rejects.toThrow(TamperedCiphertext);

    // 1-bit tamper in ciphertext -> TamperedCiphertext
    const bytes = rawFromBase64(wrapped);
    bytes[bytes.length - 1] = (bytes[bytes.length - 1] ?? 0) ^ 0x01;
    await expect(
      unwrapDekFromShare(shareKey, rawToBase64(bytes), shareId, dataId),
    ).rejects.toThrow(TamperedCiphertext);
  });

  it('places Share Key strictly in the URL hash fragment', async () => {
    const shareId = mintShareId();
    const b58 = await encodeShareKey(generateShareKey());
    const url = buildShareUrl('https://vault.local/', shareId, b58);
    const parsed = new URL(url);
    expect(parsed.pathname).toBe(`/share/${shareId}`);
    expect(parsed.search).toBe('');
    expect(parsed.hash).toBe(`#key=${b58}`);
    expect(extractShareKeyFromHash(parsed.hash)).toBe(b58);
    expect(extractShareKeyFromHash('')).toBeNull();
  });
});
