/** Privacy Risk Dashboard (/risk — Phase 6, DESIGN §14, ARCH §6.5 & §19).
 *
 *  Combines the deterministic 5-factor rule engine with an optional simulated
 *  FL dual-mode preview (`0.6 * Rule + 0.4 * ML`). When a user's vault is
 *  empty, automatically presents the demo dataset so the Risk view and FL
 *  comparison are immediately inspectable.
 */
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { Card } from '../../components/Card';
import MetricCard from '../../components/MetricCard';
import RiskChip from '../../components/RiskChip';
import { isUnlocked } from '../../crypto/vault-keys';
import { syncPipelineToken } from '../auth/unlock';
import { RiskBars } from '../dashboard/RiskBars';
import { listFilesDecrypted } from '../vault/upload-pipeline';
import {
  getRiskScores,
  getRiskSummary,
  rescanRisk,
  type RiskAssessment,
  type RiskSummary,
} from './api';
import '../vault/files.css';
import './risk.css';

const CATEGORIES = ['all', 'Identity', 'Financial', 'Medical', 'Location', 'Communication'] as const;

export function RiskPage() {
  const [summary, setSummary] = useState<RiskSummary | null>(null);
  const [assessments, setAssessments] = useState<RiskAssessment[]>([]);
  const [fileNames, setFileNames] = useState<Map<string, string>>(new Map());
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('all');
  const [minScore, setMinScore] = useState<number | undefined>(undefined);
  const [useDemo, setUseDemo] = useState<boolean>(false);
  const [hasRealFiles, setHasRealFiles] = useState<boolean>(true);
  const [includeMlPreview, setIncludeMlPreview] = useState<boolean>(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [rescanning, setRescanning] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const unlocked = isUnlocked();

  const load = useCallback(
    async (opts?: { forceDemo?: boolean }) => {
      setLoading(true);
      setError(null);
      try {
        syncPipelineToken();
        const wantDemo = opts?.forceDemo ?? useDemo;
        const sum = await getRiskSummary({
          demo: wantDemo,
          includeMlPreview,
        });

        // If the vault has 0 real files and the user hasn't forced real-only,
        // load the demo FL dataset so /risk is immediately populated.
        if (!wantDemo && sum.total_files === 0) {
          setHasRealFiles(false);
          setUseDemo(true);
          const [demoSum, demoScores] = await Promise.all([
            getRiskSummary({ demo: true }),
            getRiskScores({
              demo: true,
              category: category === 'all' ? undefined : category,
              minScore,
              limit: 100,
            }),
          ]);
          setSummary(demoSum);
          setAssessments(demoScores.assessments);
          setFileNames(new Map());
          return;
        }

        if (!wantDemo) setHasRealFiles(true);

        const [scoresRes, decryptedRows] = await Promise.all([
          getRiskScores({
            demo: wantDemo,
            includeMlPreview,
            category: category === 'all' ? undefined : category,
            minScore,
            limit: 100,
          }),
          wantDemo ? Promise.resolve([]) : listFilesDecrypted({ limit: '100' }).catch(() => []),
        ]);

        const nameMap = new Map<string, string>();
        for (const r of decryptedRows) nameMap.set(r.data_id, r.filename);
        setFileNames(nameMap);
        setSummary(sum);
        setAssessments(scoresRes.assessments);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not load risk scores');
      } finally {
        setLoading(false);
      }
    },
    [useDemo, includeMlPreview, category, minScore],
  );

  useEffect(() => {
    void load();
  }, [load]);

  async function handleRescan() {
    setRescanning(true);
    setStatusMsg(null);
    setError(null);
    try {
      const res = await rescanRisk();
      setStatusMsg(`Re-scanned ${res.rescanned} file(s) (job ${res.job_id}).`);
      await load({ forceDemo: false });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Rescan failed');
    } finally {
      setRescanning(false);
    }
  }

  const visibleSummary = summary?.risk_summary ?? {
    low: 0,
    medium: 0,
    high: 0,
    critical: 0,
  };

  const scoringModeLabel = useMemo(() => {
    if (!summary) return 'Rule-based';
    return summary.scoring_mode === 'dual_demo'
      ? `Dual: Rules + FL (${summary.model_info?.version ?? 'preview'})`
      : 'Rule-based only';
  }, [summary]);

  return (
    <div className="risk-page">
      <header className="risk-head">
        <div>
          <h1 className="page-title">Privacy Risk</h1>
          <p className="page-sub">
            Deterministic 5-factor exposure scoring paired with simulated FL dual-mode comparison
            (0.6 × Rule + 0.4 × ML).
          </p>
        </div>

        <div className="risk-head-actions">
          {hasRealFiles && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setIncludeMlPreview((v) => !v)}
              >
                {includeMlPreview ? 'Rule-only view' : 'Show FL preview'}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setUseDemo((d) => !d)}
              >
                {useDemo ? 'Show my vault' : 'Demo dataset'}
              </button>
              {!useDemo && (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={rescanning}
                  onClick={() => void handleRescan()}
                >
                  {rescanning ? 'Re-scanning…' : 'Re-scan All'}
                </button>
              )}
            </>
          )}
        </div>
      </header>

      {(summary?.is_demo || summary?.scoring_mode === 'dual_demo') && (
        <div className="risk-banner" role="note">
          <span>
            {summary?.is_demo
              ? 'Demo dataset active — showing simulated FL dual-mode scoring (0.6 × Rule + 0.4 × ML). Upload files in the Vault to score your own encrypted records.'
              : 'FL preview active — comparing deterministic rule scores with simulated FL linear weights (fl-demo-preview-v1).'}
          </span>
          {summary?.model_info && <span className="mono">{summary.model_info.version}</span>}
        </div>
      )}

      {statusMsg && (
        <p className="page-sub" role="status">
          {statusMsg}
        </p>
      )}

      {error && (
        <div className="files-error" role="alert">
          {error}
        </div>
      )}

      {loading && !summary ? (
        <div className="files-empty">Loading risk posture…</div>
      ) : (
        <>
          <div className="metrics">
            <MetricCard
              label="Overall risk"
              value={summary?.overall_score ?? 0}
              hint={`Category: ${(summary?.risk_category ?? 'low').toUpperCase()}`}
            />
            <MetricCard
              label="Scoring mode"
              value={summary?.scoring_mode === 'dual_demo' ? 'Dual (FL)' : 'Rules'}
              hint={scoringModeLabel}
            />
            <MetricCard
              label="High & critical"
              value={summary?.high_risk_count ?? 0}
              hint="Files scoring 60 or above"
            />
            <MetricCard
              label="Assessed files"
              value={summary?.total_files ?? 0}
              hint={summary?.is_demo ? 'Simulated demo records' : unlocked ? 'Live vault records' : 'Vault locked — names hidden'}
            />
          </div>

          <div className="risk-grid">
            <Card title="Risk distribution">
              <RiskBars summary={visibleSummary} />
            </Card>
            <Card title="Recommendations">
              {summary?.recommendations && summary.recommendations.length > 0 ? (
                <ul className="risk-recs">
                  {summary.recommendations.map((rec, i) => (
                    <li key={i} className="risk-rec-item">
                      {rec}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="page-sub">No recommendations right now.</p>
              )}
            </Card>
          </div>

          <div className="risk-filters">
            <div className="files-toolbar" role="tablist" aria-label="Risk category filter">
              {CATEGORIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  role="tab"
                  aria-selected={category === c}
                  className={`chip-btn ${category === c ? 'chip-btn-active' : ''}`}
                  onClick={() => setCategory(c)}
                >
                  {c === 'all' ? 'All' : c}
                </button>
              ))}
            </div>

            <div className="files-toolbar" role="group" aria-label="Severity filter">
              <button
                type="button"
                className={`chip-btn ${minScore === undefined ? 'chip-btn-active' : ''}`}
                onClick={() => setMinScore(undefined)}
              >
                All scores
              </button>
              <button
                type="button"
                className={`chip-btn ${minScore === 30 ? 'chip-btn-active' : ''}`}
                onClick={() => setMinScore(30)}
              >
                Medium+ (30+)
              </button>
              <button
                type="button"
                className={`chip-btn ${minScore === 60 ? 'chip-btn-active' : ''}`}
                onClick={() => setMinScore(60)}
              >
                High+ (60+)
              </button>
            </div>
          </div>

          {assessments.length === 0 ? (
            <div className="files-empty">
              <p className="files-empty-title">No matching assessments</p>
              <p className="page-sub">Try clearing the category or score filter.</p>
            </div>
          ) : (
            <div className="card risk-table-card">
              <table className="risk-table">
                <thead>
                  <tr>
                    <th>File</th>
                    <th>Category</th>
                    <th>Rule</th>
                    <th>FL (Demo)</th>
                    <th>Combined</th>
                    <th>Shares</th>
                    <th>Recommendation</th>
                    <th aria-label="factors" />
                  </tr>
                </thead>
                <tbody>
                  {assessments.map((a) => {
                    const label = a.demo_label ?? fileNames.get(a.data_id) ?? '(locked)';
                    const isOpen = expandedId === a.data_id;
                    return (
                      <Fragment key={a.data_id}>
                        <tr>
                          <td>
                            <div className="files-name">{label}</div>
                            <div className="sharing-subnote mono">{a.data_id}</div>
                          </td>
                          <td>{a.category}</td>
                          <td className="tnum">{a.rule_score.toFixed(1)}</td>
                          <td className="tnum">
                            {a.ml_score !== null ? a.ml_score.toFixed(1) : '—'}
                          </td>
                          <td>
                            <RiskChip score={a.risk_score} />
                          </td>
                          <td className="tnum">{a.active_shares}</td>
                          <td className="risk-rec-cell">{a.recommendation}</td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => setExpandedId(isOpen ? null : a.data_id)}
                            >
                              {isOpen ? 'Hide' : 'Factors'}
                            </button>
                          </td>
                        </tr>
                        {isOpen && (
                          <tr className="risk-factor-row">
                            <td colSpan={8}>
                              <div className="sharing-subnote">
                                Risk factors ({a.scoring_mode === 'dual_demo' ? '0.6 × Rule + 0.4 × FL' : 'Rule-only'})
                              </div>
                              <div className="risk-factors-grid">
                                <span className="risk-factor-pill tnum">
                                  Category weight: {a.factors.category_weight}
                                </span>
                                <span className="risk-factor-pill tnum">
                                  Share factor: {a.factors.share_factor} ({a.active_shares} active)
                                </span>
                                <span className="risk-factor-pill tnum">
                                  Age ratio: {a.factors.age_ratio} ({a.age_days}d / {a.retention_days}d)
                                </span>
                                <span className="risk-factor-pill tnum">
                                  Mismatch: {a.factors.mismatch_flag ? 'Yes (+15)' : 'No'}
                                </span>
                                <span className="risk-factor-pill tnum">
                                  Long expiry (&gt;30d): {a.factors.long_expiry_flag ? 'Yes (+20)' : 'No'}
                                </span>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default RiskPage;
