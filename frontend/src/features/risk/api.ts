/** Privacy Risk API client (ARCHITECTURE §6.5, Phase 6). */
import { getAuth } from '../auth/api';

const API = '/api/v1/risk';

export type RiskLevel = 'low' | 'medium' | 'high' | 'critical';
export type ScoringMode = 'rule_only' | 'dual_demo';

export interface RiskModelInfo {
  version: string;
  model_type: string;
  feature_order: string[];
  coef: number[];
  intercept: number;
  is_demo: boolean;
  note?: string;
}

export interface RiskFactors {
  category_weight: number;
  share_factor: number;
  age_ratio: number;
  mismatch_flag: number;
  long_expiry_flag: number;
}

export interface RiskAssessment {
  data_id: string;
  demo_label: string | null;
  category: string;
  auto_category: string;
  mismatch_flag: boolean;
  active_shares: number;
  has_long_expiry_share: boolean;
  age_days: number;
  retention_days: number;
  rule_score: number;
  ml_score: number | null;
  risk_score: number;
  risk_category: RiskLevel;
  scoring_mode: ScoringMode;
  recommendation: string;
  factors: RiskFactors;
  assessed_at: string;
  is_demo: boolean;
}

export interface RiskSummary {
  overall_score: number;
  risk_category: RiskLevel;
  high_risk_count: number;
  total_files: number;
  risk_summary: Record<RiskLevel, number>;
  by_category: Record<string, number>;
  recommendations: string[];
  scoring_mode: ScoringMode;
  model_info: RiskModelInfo | null;
  is_demo: boolean;
}

export interface RiskScoresPage {
  assessments: RiskAssessment[];
  total: number;
  page: number;
  scoring_mode: ScoringMode;
  model_info: RiskModelInfo | null;
  is_demo: boolean;
}

interface Envelope<T> {
  status?: 'success' | 'error';
  data?: T;
  error?: { code: string; message: string } | null;
}

async function authCall<T>(path: string, init?: RequestInit): Promise<T> {
  const { accessToken } = getAuth();
  if (!accessToken) throw new Error('Not signed in');
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      Authorization: `Bearer ${accessToken}`,
      ...init?.headers,
    },
  });
  const body = (await res.json().catch(() => ({}))) as Envelope<T>;
  if (!res.ok || body.status !== 'success' || body.data === undefined || body.data === null) {
    throw new Error(body.error?.message ?? `Request failed: ${res.status}`);
  }
  return body.data;
}

function buildQuery(params: Record<string, string | number | boolean | undefined>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') qs.set(k, String(v));
  }
  const s = qs.toString();
  return s ? `?${s}` : '';
}

export function getRiskSummary(opts: { demo?: boolean; includeMlPreview?: boolean } = {}) {
  return authCall<RiskSummary>(
    `/summary${buildQuery({ demo: opts.demo, include_ml_preview: opts.includeMlPreview })}`,
  );
}

export function getRiskScores(
  opts: {
    category?: string;
    minScore?: number;
    maxScore?: number;
    page?: number;
    limit?: number;
    demo?: boolean;
    includeMlPreview?: boolean;
  } = {},
) {
  return authCall<RiskScoresPage>(
    `/scores${buildQuery({
      category: opts.category,
      min_score: opts.minScore,
      max_score: opts.maxScore,
      page: opts.page,
      limit: opts.limit,
      demo: opts.demo,
      include_ml_preview: opts.includeMlPreview,
    })}`,
  );
}

export function rescanRisk(dataId?: string) {
  return authCall<{ job_id: string; rescanned: number; scoring_mode: ScoringMode }>('/rescan', {
    method: 'POST',
    body: JSON.stringify(dataId ? { data_id: dataId } : {}),
  });
}
