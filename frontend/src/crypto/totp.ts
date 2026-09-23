/** RFC 4226/6238 TOTP client — required by any real client for MFA login
 *  (the user's authenticator app does the same computation). WebCrypto
 *  HMAC-SHA1; base32 secret per the otpauth:// convention. */

const B32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Decode(s: string): Uint8Array {
  const clean = s.toUpperCase().replace(/=+$/, '').replace(/\s+/g, '');
  if (!/^[A-Z2-7]*$/.test(clean)) throw new Error('invalid base32');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const c of clean) {
    value = (value << 5) | B32_ALPHABET.indexOf(c);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

async function hmacSha1(keyBytes: Uint8Array, msg: Uint8Array): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes as BufferSource,
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, msg as BufferSource);
  return new Uint8Array(sig);
}

export async function hotp(base32Secret: string, counter: number): Promise<string> {
  const key = base32Decode(base32Secret);
  const msg = new Uint8Array(8);
  let c = counter;
  for (let i = 7; i >= 0; i--) {
    msg[i] = c & 0xff;
    c = Math.floor(c / 256);
  }
  const digest = await hmacSha1(key, msg);
  const offset = (digest[digest.length - 1] ?? 0) & 0x0f;
  const bin =
    (((digest[offset] ?? 0) & 0x7f) << 24) |
    ((digest[offset + 1] ?? 0) << 16) |
    ((digest[offset + 2] ?? 0) << 8) |
    (digest[offset + 3] ?? 0);
  return String(bin % 1_000_000).padStart(6, '0');
}

/** Unix seconds → 30 s stepped TOTP. */
export async function totp(base32Secret: string, unixSeconds: number): Promise<string> {
  return hotp(base32Secret, Math.floor(unixSeconds / 30));
}

export async function totpNow(base32Secret: string): Promise<string> {
  return totp(base32Secret, Date.now() / 1000);
}
