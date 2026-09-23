import type {
  RiskSummary,
  SecurityAlert,
  VaultFile,
  VaultStats,
} from './types';

const DAY_MS = 86_400_000;
const iso = (daysAgo: number) =>
  new Date(Date.now() - daysAgo * DAY_MS).toISOString();

export const MOCK_FILES: VaultFile[] = [
  {
    data_id: 'dat_01',
    filename: 'passport_scan.pdf',
    category: 'Identity',
    size_bytes: 2_411_520,
    uploaded_at: iso(2),
    risk_score: 82,
    risk_category: 'high',
    status: 'active',
  },
  {
    data_id: 'dat_02',
    filename: 'bank_statement_mar.pdf',
    category: 'Financial',
    size_bytes: 184_320,
    uploaded_at: iso(5),
    risk_score: 41,
    risk_category: 'medium',
    status: 'shared',
  },
  {
    data_id: 'dat_03',
    filename: 'blood_report.pdf',
    category: 'Medical',
    size_bytes: 665_600,
    uploaded_at: iso(9),
    risk_score: 63,
    risk_category: 'medium',
    status: 'active',
  },
  {
    data_id: 'dat_04',
    filename: 'home_location_history.csv',
    category: 'Location',
    size_bytes: 32_768,
    uploaded_at: iso(14),
    risk_score: 88,
    risk_category: 'critical',
    status: 'active',
  },
  {
    data_id: 'dat_05',
    filename: 'chat_export.txt',
    category: 'Communication',
    size_bytes: 12_288,
    uploaded_at: iso(21),
    risk_score: 24,
    risk_category: 'low',
    status: 'archived',
  },
  {
    data_id: 'dat_06',
    filename: 'pan_card.jpg',
    category: 'Identity',
    size_bytes: 819_200,
    uploaded_at: iso(30),
    risk_score: 79,
    risk_category: 'high',
    status: 'active',
  },
];

export const MOCK_STATS: VaultStats = {
  total_files: MOCK_FILES.length,
  total_size_bytes: MOCK_FILES.reduce((a, f) => a + f.size_bytes, 0),
  active_shares: 2,
  overall_risk: 63,
};

export const MOCK_RISK_SUMMARY: RiskSummary = {
  low: 1,
  medium: 2,
  high: 2,
  critical: 1,
};

export const MOCK_ALERTS: SecurityAlert[] = [
  {
    alert_id: 'alr_01',
    severity: 'high',
    description:
      'Share link dat_02 was accessed from 3 distinct IPs within 1 hour.',
    created_at: iso(0),
    acknowledged: false,
  },
  {
    alert_id: 'alr_02',
    severity: 'medium',
    description: 'File age exceeded 50% of its category retention period.',
    created_at: iso(1),
    acknowledged: false,
  },
];
