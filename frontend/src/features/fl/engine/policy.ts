/**
 * Risk policy (FL_ARCHITECTURE 5.1, 5.5). Mirrors `fl/privacyfl/policy.py`
 * exactly, including the tuned multipliers from decision 2 in
 * `fl/FL_DECISIONS_LOG.md`.
 */

export const FEATURES = [
  'category_sensitivity',
  'active_shares_count',
  'age_retention_ratio',
  'classification_mismatch',
  'has_long_expiry_share',
] as const;

export const CATEGORIES = [
  'Identity',
  'Financial',
  'Medical',
  'Location',
  'Communication',
] as const;

export const W_CAT: Record<string, number> = {
  Identity: 1.0,
  Medical: 1.0,
  Financial: 0.85,
  Location: 0.6,
  Communication: 0.6,
};

export const AGE_CAP = 1.5;

export function shareScore(count: number): number {
  if (count <= 0) return 0;
  if (count === 1) return 0.5;
  if (count <= 4) return 1.0;
  return 2.0;
}

export interface Multipliers {
  mCat: number;
  mShares: number;
  mAge: number;
  mMis: number;
  mExp: number;
  gamma: number;
}

export interface OrgScoreInput {
  wCat: number;
  shareCount: number;
  ageRaw: number;
  mismatch: number;
  longExpiry: number;
  noise: number;
  mult: Multipliers;
}

export function orgScore(input: OrgScoreInput): number {
  const s = shareScore(Math.trunc(input.shareCount));
  const a = Math.min(input.ageRaw, AGE_CAP);
  const c = input.mismatch;
  const r = input.longExpiry;
  const m = input.mult;
  const raw =
    40 * m.mCat * input.wCat +
    15 * m.mShares * s +
    10 * m.mAge * a +
    15 * m.mMis * c +
    20 * m.mExp * r +
    m.gamma * c * r +
    input.noise;
  return Math.max(0, Math.min(100, raw));
}

export function globalRuleScore(input: Omit<OrgScoreInput, 'noise' | 'mult'>): number {
  const s = shareScore(Math.trunc(input.shareCount));
  const a = Math.min(input.ageRaw, AGE_CAP);
  const score =
    40 * input.wCat + 15 * s + 10 * a + 15 * input.mismatch + 20 * input.longExpiry;
  return Math.min(100, score);
}
