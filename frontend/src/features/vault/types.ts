/**
 * File metadata shapes shared between upload pipeline and UI.
 * Mirrors backend/app/api/schemas_vault.py response shapes.
 */
import type { PiiCategory, RiskTier } from './categories';

export interface VaultFileMeta {
  file_id: string;
  name: string;
  mime: string | null;
  size_bytes: number;
  category: PiiCategory;
  risk_tier: RiskTier;
  created_at: string;
  sha256: string;
  notes?: string;
}

export interface VaultStats {
  file_count: number;
  total_bytes: number;
  by_category: Record<PiiCategory, number>;
  by_risk_tier: Record<RiskTier, number>;
}

export interface UploadResult {
  file: VaultFileMeta;
}
