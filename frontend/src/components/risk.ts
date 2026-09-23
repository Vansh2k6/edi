import type { RiskCategory } from '../features/mocks/types';

/** Buckets from ARCHITECTURE §19.2: 0–29 low, 30–59 medium, 60–79 high, 80+ critical. */
export function riskBucket(score: number): RiskCategory {
  if (score >= 80) return 'critical';
  if (score >= 60) return 'high';
  if (score >= 30) return 'medium';
  return 'low';
}

export const RISK_LABEL: Record<RiskCategory, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
};
