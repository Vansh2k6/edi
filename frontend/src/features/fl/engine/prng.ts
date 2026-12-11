/**
 * Portable deterministic PRNG (FL_ARCHITECTURE 5.2). Mirrors
 * `fl/privacyfl/prng.py` exactly: FNV-1a 32-bit, mulberry32, Box-Muller,
 * Fisher-Yates. Golden vectors live in `fl/spec/golden.json`.
 */

const U32 = 4294967296; // 2^32

export function fnv1a32(text: string): number {
  let h = 2166136261;
  const bytes = new TextEncoder().encode(text);
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i] as number;
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function streamSeed(sessionSeed: number, profile: string, purpose: string): number {
  return fnv1a32(`${sessionSeed}|${profile}|${purpose}`);
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / U32;
  };
}

export function gaussianUv(u1: number, u2: number): number {
  return Math.sqrt(-2 * Math.log(Math.max(u1, 1e-12))) * Math.cos(2 * Math.PI * u2);
}

export function gaussian(next: () => number): number {
  return gaussianUv(next(), next());
}

export function shuffle<T>(next: () => number, items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    let j = Math.floor(next() * (i + 1));
    if (j < 0) j = 0;
    else if (j > i) j = i;
    const tmp = out[i] as T;
    out[i] = out[j] as T;
    out[j] = tmp;
  }
  return out;
}
