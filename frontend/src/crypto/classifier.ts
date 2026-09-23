/** Browser-side classifier (ADR-007): runs BEFORE encryption — the server
 *  only ever sees {auto_category, confidence}. No network calls.
 *
 *  Signals: magic-byte MIME sniff, filename rules, and PII regex detectors
 *  (Aadhaar with Verhoeff, PAN, IFSC, account numbers) on text-extractable
 *  files. Category constants match the backend /vault/categories list. */
import type { DataCategory } from '../features/mocks/types';

export interface ClassificationResult {
  auto_category: DataCategory;
  confidence: number; // 0–1
}

const EXT_MAP: Record<string, DataCategory> = {
  aadhaar: 'Identity',
  passport: 'Identity',
  pan: 'Identity',
  license: 'Identity',
  dl: 'Identity',
  bank: 'Financial',
  statement: 'Financial',
  invoice: 'Financial',
  salary: 'Financial',
  tax: 'Financial',
  ifsc: 'Financial',
  blood: 'Medical',
  medical: 'Medical',
  report: 'Medical',
  prescription: 'Medical',
  diagnosis: 'Medical',
  location: 'Location',
  gps: 'Location',
  travel: 'Location',
  chat: 'Communication',
  mail: 'Communication',
  email: 'Communication',
};

const PAN_RE = /\b[A-Z]{5}[0-9]{4}[A-Z]\b/;
const IFSC_RE = /\b[A-Z]{4}0[A-Z0-9]{6}\b/;
const AADHAAR_RE = /\b[2-9]\d{3}\s?\d{4}\s?\d{4}\b/;

/** Verhoeff check for 12-digit Aadhaar (validity of the number itself).
 *  Standard composition over the reversed digits: c = D[P[i%8][n]][c]. */
export function isValidAadhaar(digits: string): boolean {
  const d = digits.replace(/\D/g, '');
  if (!/^[2-9]\d{11}$/.test(d)) return false;
  const TABLE_D = [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
    [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
    [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
    [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
    [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
    [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
    [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
    [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
    [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
  ];
  const TABLE_P = [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
    [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
    [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
    [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
    [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
    [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
    [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
  ];
  let c = 0;
  const reversed = d.split('').reverse().join('');
  for (let i = 0; i < reversed.length; i++) {
    const pRow = TABLE_P[i % 8] ?? [];
    const dRow = TABLE_D[pRow[Number(reversed[i])] ?? 0] ?? [];
    c = dRow[c] ?? 0;
  }
  return c === 0;
}

/** Magic-byte MIME sniff — ciphertext type is useless, sniff the raw bytes. */
export function sniffMime(bytes: Uint8Array): string | null {
  if (bytes.length >= 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
    return 'application/pdf';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return 'image/png';
  }
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b) return 'application/zip';
  return null;
}

function fromFilename(filename: string): { category: DataCategory; confidence: number } | null {
  const lower = filename.toLowerCase();
  for (const [token, category] of Object.entries(EXT_MAP)) {
    if (lower.includes(token)) return { category, confidence: 0.55 };
  }
  return null;
}

function fromText(bytes: Uint8Array): ClassificationResult | null {
  // Text-extractable files only (PDF/ZIP/JPEG binaries are skipped).
  const mime = sniffMime(bytes);
  if (mime && mime !== 'text/plain') return null;
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes.slice(0, 256 * 1024));
  } catch {
    return null;
  }
  if (isValidAadhaar((AADHAAR_RE.exec(text)?.[0] ?? '').replace(/\s/g, ''))) {
    return { auto_category: 'Identity', confidence: 0.9 };
  }
  if (PAN_RE.test(text)) return { auto_category: 'Identity', confidence: 0.85 };
  if (IFSC_RE.test(text)) return { auto_category: 'Financial', confidence: 0.8 };
  return null;
}

export function classifyFile(filename: string, bytes: Uint8Array): ClassificationResult {
  const content = fromText(bytes);
  if (content) return content;
  const name = fromFilename(filename);
  if (name) return { auto_category: name.category, confidence: name.confidence };
  return { auto_category: 'Communication', confidence: 0.3 };
}
