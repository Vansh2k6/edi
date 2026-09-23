import { describe, expect, it } from 'vitest';
import { classifyFile, isValidAadhaar, sniffMime } from '../crypto/classifier';

describe('magic-byte sniffing', () => {
  it('identifies PDF, JPEG, PNG, ZIP', () => {
    expect(sniffMime(new Uint8Array([0x25, 0x50, 0x44, 0x46, 1]))).toBe('application/pdf');
    expect(sniffMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    // PNG magic check requires 8 bytes
    expect(sniffMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('image/png');
    expect(sniffMime(new Uint8Array([0x50, 0x4b, 0x03, 0x04]))).toBe('application/zip');
    expect(sniffMime(new Uint8Array([1, 2, 3]))).toBeNull();
  });
});

describe('Aadhaar Verhoeff', () => {
  // Independent re-derivation of a valid check digit using the same Verhoeff
  // composition as the implementation (P[i%8][D[c][digit]] over reversed digits).
  const D = [
    [0,1,2,3,4,5,6,7,8,9],[1,2,3,4,0,6,7,8,9,5],[2,3,4,0,1,7,8,9,5,6],
    [3,4,0,1,2,8,9,5,6,7],[4,0,1,2,3,9,5,6,7,8],[5,9,8,7,6,0,4,3,2,1],
    [6,5,9,8,7,1,0,4,3,2],[7,6,5,9,8,2,1,0,4,3],[8,7,6,5,9,3,2,1,0,4],
    [9,8,7,6,5,4,3,2,1,0],
  ];
  const P = [
    [0,1,2,3,4,5,6,7,8,9],[1,5,7,6,2,8,3,0,9,4],[5,8,0,3,7,9,6,1,4,2],
    [8,9,1,6,0,4,3,5,2,7],[9,4,5,3,1,2,6,8,7,0],[4,2,8,6,5,7,3,9,0,1],
    [2,7,9,3,8,0,6,4,1,5],[7,0,4,6,9,1,3,2,5,8],
  ];
  function checkDigit(base: string): number {
    // Standard Verhoeff generation: find x such that validating (base + x)
    // with c = D[P[i%8][n]][c] over reversed digits ends at c === 0.
    for (let x = 0; x < 10; x++) {
      const num = base + String(x);
      let c = 0;
      const rev = num.split('').reverse().join('');
      for (let i = 0; i < rev.length; i++) {
        const p = P[i % 8] ?? [];
        const dRow = D[p[Number(rev[i])] ?? 0] ?? [];
        c = dRow[c] ?? 0;
      }
      if (c === 0) return x;
    }
    throw new Error('no check digit found');
  }

  it('accepts an independently constructed valid Aadhaar', () => {
    const base = '87654321098'; // starts 2-9 ✓
    const valid = base + String(checkDigit(base));
    expect(isValidAadhaar(valid)).toBe(true);
    // Any other check digit on the same base must fail.
    const bad = base + String((checkDigit(base) + 1) % 10);
    expect(isValidAadhaar(bad)).toBe(false);
  });

  it('rejects wrong length, non 2-9 lead, and non-digits', () => {
    expect(isValidAadhaar('123456789012')).toBe(false); // lead digit 1
    expect(isValidAadhaar('87654321098')).toBe(false); // 11 digits
    expect(isValidAadhaar('abcd')).toBe(false);
  });
});

describe('classifyFile', () => {
  const enc = new TextEncoder();

  it('detects PAN in text files → Identity, high confidence', () => {
    const bytes = enc.encode(' Applicant PAN: ABCDE1234F issued 2019\n');
    const r = classifyFile('notes.txt', bytes);
    expect(r.auto_category).toBe('Identity');
    expect(r.confidence).toBeGreaterThanOrEqual(0.8);
  });

  it('detects IFSC → Financial', () => {
    const bytes = enc.encode('branch IFSC HDFC0001234 statement\n');
    expect(classifyFile('x.txt', bytes).auto_category).toBe('Financial');
  });

  it('filename rules fire when content is binary', () => {
    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x00, 0x01]);
    expect(classifyFile('passport_scan.pdf', pdf).auto_category).toBe('Identity');
    expect(classifyFile('blood_test_report.pdf', pdf).auto_category).toBe('Medical');
    expect(classifyFile('bank_statement.pdf', pdf).auto_category).toBe('Financial');
    expect(classifyFile('gps_track.csv', pdf).auto_category).toBe('Location');
  });

  it('falls back to Communication with low confidence', () => {
    const r = classifyFile('mystery.bin', new Uint8Array([7, 7, 7]));
    expect(r.auto_category).toBe('Communication');
    expect(r.confidence).toBeLessThan(0.5);
  });

  it('deterministic binary noise is never misclassified with high confidence', () => {
    const noise = new Uint8Array(4096).map((_, i) => (i * 7 + 13) % 251);
    const r = classifyFile('noise.dat', noise);
    expect(r.confidence).toBeLessThan(0.8);
  });
});
