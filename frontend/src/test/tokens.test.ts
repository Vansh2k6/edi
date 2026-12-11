import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(
  resolve(here, '../styles/tokens.css'),
  'utf-8',
);

describe('design tokens', () => {
  it('pins the DESIGN.md palette', () => {
    expect(css).toContain('--color-canvas: #F7F6F3');
    expect(css).toContain('--color-surface: #FFFFFF');
    expect(css).toContain('--color-sidebar: #111111');
    expect(css).toContain('--color-accent: #7EDB3A');
    expect(css).toContain('--color-accent-tint: #EEFBE7');
    expect(css).toContain('--color-ink: #151515');
    expect(css).toContain('--color-ink-muted: #777777');
    expect(css).toContain('--color-border: #E8E8E5');
  });

  it('defines the four-step risk scale', () => {
    expect(css).toContain('--color-risk-low: #7EDB3A');
    expect(css).toContain('--color-risk-medium: #F2B33D');
    expect(css).toContain('--color-risk-high: #F07A2F');
    expect(css).toContain('--color-risk-critical: #E5484D');
  });

  it('defines the ceremony surface', () => {
    expect(css).toContain('--color-ceremony: #0E0E0E');
  });

  it('defines the four FL node series tokens (10.3)', () => {
    expect(css).toContain('--series-1: #4F7CAC');
    expect(css).toContain('--series-2: #7A6AA6');
    expect(css).toContain('--series-3: #3E8C84');
    expect(css).toContain('--series-4: #B07A3F');
  });
});
