import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// /fl/live and /fl/node are public and use no WebCrypto (they must work on
// plain HTTP). Walk their static import graph and fail on any crypto import.

const SRC = resolve(import.meta.dirname, '..');
const ROOTS = [
  join(SRC, 'features', 'fl', 'public', 'LivePage.tsx'),
  join(SRC, 'features', 'fl', 'node', 'NodePage.tsx'),
];

const IMPORT_RE = /(?:from\s*|import\s*)['"]([^'"]+)['"]/g;

function importsOf(code: string): string[] {
  return [...code.matchAll(IMPORT_RE)].map((match) => match[1] as string);
}

function resolveLocal(from: string, spec: string): string | null {
  if (!spec.startsWith('.')) return null;
  const base = resolve(dirname(from), spec);
  const candidates = [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), join(base, 'index.tsx')];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

describe('FL bare routes', () => {
  it('LivePage and NodePage import graph never touches WebCrypto', () => {
    const seen = new Set<string>();
    const stack = [...ROOTS];
    while (stack.length > 0) {
      const file = stack.pop() as string;
      if (seen.has(file)) continue;
      seen.add(file);
      const code = readFileSync(file, 'utf-8');
      expect(code, `${file} uses crypto.subtle`).not.toMatch(/crypto\.subtle/);
      expect(code, `${file} imports a crypto module`).not.toMatch(
        /from\s+['"][^'"]*\/crypto(?:\/|['"])/,
      );
      for (const spec of importsOf(code)) {
        const local = resolveLocal(file, spec);
        if (local) stack.push(local);
      }
    }
    expect(seen.size).toBeGreaterThanOrEqual(ROOTS.length);
  });

  it('/fl/live and /fl/node graphs import no WebCrypto user modules', () => {
    const seen = new Set<string>();
    const stack = [...ROOTS];
    const WEBCRYPTO_MODULES = [
      /crypto\/vault-keys/,
      /crypto\/aes/,
      /crypto\/kdf/,
      /hash-wasm/,
    ];
    while (stack.length > 0) {
      const file = stack.pop() as string;
      if (seen.has(file)) continue;
      seen.add(file);
      const code = readFileSync(file, 'utf-8');
      for (const re of WEBCRYPTO_MODULES) {
        expect(code, `${file} imports a WebCrypto module (${re})`).not.toMatch(re);
      }
      expect(code, `${file} uses crypto.subtle`).not.toMatch(/crypto\.subtle/);
      for (const spec of importsOf(code)) {
        const local = resolveLocal(file, spec);
        if (local) stack.push(local);
      }
    }
    // The graph must actually reach the state modules (not vacuous).
    const joined = [...seen].join(' ');
    expect(joined).toContain('publicState.ts');
    expect(joined).toContain('nodeState.ts');
  });

  it('AppShell renders /fl/live and /fl/node bare', () => {
    const shell = readFileSync(join(SRC, 'shell', 'AppShell.tsx'), 'utf-8');
    expect(shell).toContain("'/fl/live'");
    expect(shell).toContain("'/fl/node'");
  });
});
