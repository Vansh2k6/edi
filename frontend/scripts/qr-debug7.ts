/** Debug: diff the encoder's function map against selfcheck's isFn. */
import { qrFunctionMap } from '../src/features/auth/qr';

const payload = 'K'.repeat(59);
const map = qrFunctionMap(payload);
const size = map.length;
const v = (size - 17) / 4;

const AL: Record<number, number[]> = { 1: [], 2: [18], 3: [22], 4: [26], 5: [30], 6: [34], 7: [22, 38], 8: [24, 42], 9: [26, 46], 10: [28, 50] };
const isFn = (r: number, c: number) => {
  if (r <= 8 && c <= 8) return true;
  if (r <= 8 && c >= size - 8) return true;
  if (r >= size - 8 && c <= 8) return true;
  if (r === 6 || c === 6) return true;
  const centers = [6, ...(AL[v] ?? [])];
  const overlapsFinder = (r2: number, c2: number) =>
    (r2 <= 8 && c2 <= 8) || (r2 <= 8 && c2 >= size - 9) || (r2 >= size - 9 && c2 <= 8);
  for (const rr of centers) for (const cc of centers) {
    if (overlapsFinder(rr, cc)) continue;
    if (Math.abs(r - rr) <= 2 && Math.abs(c - cc) <= 2) return true;
  }
  return false;
};

const diffs: string[] = [];
for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
  const enc = map[r][c] === null;
  if (enc !== isFn(r, c)) diffs.push(`(${r},${c}) enc=${enc ? 'fn' : 'data'} chk=${isFn(r, c) ? 'fn' : 'data'}`);
}
console.log('diffs:', diffs.length);
for (const d of diffs.slice(0, 12)) console.log(' ', d);
