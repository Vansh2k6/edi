import { describe, expect, it } from 'vitest';
import { hotp, totp, totpNow } from '../crypto/totp';

// RFC 6238 SHA-1 test vectors (secret = "12345678901234567890").
const RFC_SECRET_B32 = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

describe('HOTP/TOTP (RFC 4226 + 6238)', () => {
  it('matches RFC 6238 SHA-1 vectors at T=59, 1111111109, 1234567890', async () => {
    // T=59 → 94287082 → 6-digit 287082
    expect(await totp(RFC_SECRET_B32, 59)).toBe('287082');
    expect(await totp(RFC_SECRET_B32, 1111111109)).toBe('081804');
    expect(await totp(RFC_SECRET_B32, 1234567890)).toBe('005924');
  });

  it('hotp counter 0 matches RFC 4226 vector', async () => {
    expect(await hotp(RFC_SECRET_B32, 0)).toBe('755224');
  });

  it('totpNow agrees with totp at the current step', async () => {
    const step = Math.floor(Date.now() / 1000 / 30);
    expect(await totpNow(RFC_SECRET_B32)).toBe(await totp(RFC_SECRET_B32, step * 30));
  });

  it('base32 decoding rejects invalid alphabets', async () => {
    await expect(totp('abc1!@$', 59)).rejects.toThrow();
  });
});
