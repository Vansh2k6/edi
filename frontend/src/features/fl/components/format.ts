/** Small shared formatters for FL screens. Pure functions, no React. */

export function shortHash(hash: string | null | undefined): string {
  if (!hash) return '—';
  return hash.length > 8 ? `#${hash.slice(0, 8)}…` : `#${hash}`;
}

export function fullHash(hash: string | null | undefined): string {
  return hash ? `#${hash}` : '—';
}

export function fmtNum(value: number | null | undefined, digits = 4): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return value.toFixed(digits);
}

export function fmtBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return '—';
  return `${bytes} B`;
}

export function fmtChecks(checks: { schema: boolean; round: boolean; replay: boolean; bounds: boolean } | null | undefined): string {
  if (!checks) return '—';
  const parts = [
    `schema ${checks.schema ? '✓' : '✗'}`,
    `round ${checks.round ? '✓' : '✗'}`,
    `replay ${checks.replay ? '✓' : '✗'}`,
    `bounds ${checks.bounds ? '✓' : '✗'}`,
  ];
  return parts.join(' · ');
}

export function allChecksPass(checks: { schema: boolean; round: boolean; replay: boolean; bounds: boolean } | null | undefined): boolean {
  return !!checks && checks.schema && checks.round && checks.replay && checks.bounds;
}
