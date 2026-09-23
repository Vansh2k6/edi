/**
 * Category constants shared by the classifier and vault UI.
 * Category names match the backend /vault/categories list (ARCH §16).
 */
export type PiiCategory =
  | 'Identity'
  | 'Financial'
  | 'Medical'
  | 'Location'
  | 'Communication';

export type RiskTier = 'low' | 'medium' | 'high' | 'critical';

export const CATEGORY_RISK_TIER: Record<PiiCategory, RiskTier> = {
  Identity: 'high',
  Financial: 'critical',
  Medical: 'high',
  Location: 'medium',
  Communication: 'low',
};
