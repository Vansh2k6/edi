/** API envelope per ARCHITECTURE §6. */
export interface ApiEnvelope<T> {
  status: 'success' | 'error';
  data: T | null;
  error: { code: string; message: string } | null;
}

export function isEnvelope(v: unknown): boolean {
  if (typeof v !== 'object' || v === null) return false;
  const o = v as Record<string, unknown>;
  return (
    (o.status === 'success' || o.status === 'error') &&
    'data' in o &&
    'error' in o
  );
}

/** The five data categories from ARCHITECTURE §10.2. */
export const DATA_CATEGORIES = [
  'Identity',
  'Financial',
  'Medical',
  'Location',
  'Communication',
] as const;
export type DataCategory = (typeof DATA_CATEGORIES)[number];

export type RiskCategory = 'low' | 'medium' | 'high' | 'critical';
export type FileStatus = 'active' | 'shared' | 'archived';

export interface VaultFile {
  data_id: string;
  /** Mocks show plaintext names; the real client decrypts filename ciphertext (ADR-006). */
  filename: string;
  category: DataCategory;
  size_bytes: number;
  uploaded_at: string; // ISO-8601
  risk_score: number; // 0–100
  risk_category: RiskCategory;
  status: FileStatus;
}

export interface VaultStats {
  total_files: number;
  total_size_bytes: number;
  active_shares: number;
  overall_risk: number;
}

export type RiskSummary = Record<RiskCategory, number>;

export interface SecurityAlert {
  alert_id: string;
  severity: RiskCategory;
  description: string;
  created_at: string;
  acknowledged: boolean;
}
