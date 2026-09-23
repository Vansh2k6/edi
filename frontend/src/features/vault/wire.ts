/** Wire helpers: base64, hex SHA-256 (async hash-wasm), byte casts. */
import { sha256 } from 'hash-wasm';

export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

export function fromBase64(s: string): Uint8Array {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}

export async function sha256HexSafe(bytes: Uint8Array): Promise<string> {
  return sha256(bytes);
}
