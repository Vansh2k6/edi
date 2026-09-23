import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// AGENT.md invariant I4: no browser storage in frontend code.
// Mocks/tests excluded; components/features must stay clean.

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return walk(p);
    return p;
  });
}

function srcFiles(): string[] {
  // src/test/../ === frontend/src
  return walk(join(import.meta.dirname, '..'))
    .filter((f) => /\.(ts|tsx)$/.test(f))
    .filter((f) => !f.includes('test') && !f.includes('mocks'));
}

describe('security static checks', () => {
  it('never touches localStorage/sessionStorage (invariant I4)', () => {
    for (const f of srcFiles()) {
      const code = readFileSync(f, 'utf-8');
      expect(code, `${f} uses browser storage`).not.toMatch(
        /\b(localStorage|sessionStorage)\b/,
      );
    }
  });

  it('no inline event handler attributes in JSX strings (CSP hygiene, I12)', () => {
    for (const f of srcFiles()) {
      const code = readFileSync(f, 'utf-8');
      expect(code, `${f} uses an inline handler attribute`).not.toMatch(
        /<(button|div|span|input)[^>]*\son(click|change|load)=/,
      );
    }
  });
});
