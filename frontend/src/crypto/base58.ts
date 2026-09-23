/** Base58 (Bitcoin alphabet) with 4-byte SHA-256 checksum — Recovery Key format. */
import { ChecksumMismatch } from './errors';
import { sha256Bytes } from './sha2';

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

function toBase58(bytes: Uint8Array): string {
  if (bytes.length === 0) return '';
  let num = 0n;
  for (const b of bytes) num = (num << 8n) | BigInt(b);
  let out = '';
  while (num > 0n) {
    out = ALPHABET[Number(num % 58n)] + out;
    num /= 58n;
  }
  // leading zero bytes → '1' chars
  for (const b of bytes) {
    if (b === 0) out = '1' + out;
    else break;
  }
  return out;
}

function fromBase58(s: string): Uint8Array {
  let num = 0n;
  for (const c of s) {
    const idx = ALPHABET.indexOf(c);
    if (idx < 0) throw new Error(`invalid base58 character: ${c}`);
    num = num * 58n + BigInt(idx);
  }
  const bytes: number[] = [];
  while (num > 0n) {
    bytes.unshift(Number(num % 256n));
    num /= 256n;
  }
  for (const c of s) {
    if (c === '1') bytes.unshift(0);
    else break;
  }
  return new Uint8Array(bytes);
}

/** Group into blocks of 4 for display (DESIGN.md recovery-key rule). */
export function groupBase58(s: string, size = 4): string {
  return (s.match(new RegExp(`.{1,${size}}`, 'g')) ?? []).join(' ');
}

export async function base58CheckEncode(bytes: Uint8Array): Promise<string> {
  const checksum = (await sha256Bytes(await sha256Bytes(bytes))).slice(0, 4);
  return toBase58(new Uint8Array([...bytes, ...checksum]));
}

export async function isValidBase58Check(s: string): Promise<boolean> {
  try {
    await base58CheckDecode(s);
    return true;
  } catch {
    return false;
  }
}

export async function base58CheckDecode(s: string): Promise<Uint8Array> {
  const raw = fromBase58(s.replace(/\s+/g, ''));
  if (raw.length < 5) throw new ChecksumMismatch('base58 payload too short');
  const payload = raw.slice(0, -4);
  const checksum = raw.slice(-4);
  const expected = (await sha256Bytes(await sha256Bytes(payload))).slice(0, 4);
  for (let i = 0; i < 4; i++) {
    if (checksum[i] !== expected[i]) throw new ChecksumMismatch('base58 checksum mismatch');
  }
  return payload;
}
