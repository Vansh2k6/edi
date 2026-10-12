/** Vault dashboard fed by LIVE backend data (T3.8 slice).
 *
 *  GET /vault/stats      → metric cards + risk distribution
 *  GET /vault/files      → recent files (names decrypted client-side via
 *                          listFilesDecrypted — ADR-006; the wire never
 *                          carries plaintext names)
 *
 *  Empty/error states stay calm per DESIGN.md; a locked vault degrades to
 *  '(locked)' names instead of failing the page.
 */
import { useCallback, useEffect, useState } from 'react';

import MetricCard from '../../components/MetricCard';
import RiskChip from '../../components/RiskChip';
import { Card } from '../../components/Card';
import { Skeleton, SkeletonMetrics, SkeletonTable } from '../../components/Skeleton';
import { RiskBars } from './RiskBars';
import { listFilesDecrypted, type DecryptedFileRow } from '../vault/upload-pipeline';
import { syncPipelineToken } from '../auth/unlock';
import { useLiveSession } from '../auth/session';
import OnboardingSecretsOverlay from '../auth/OnboardingSecretsOverlay';
import './dashboard.css';

interface VaultStats {
  total_files: number;
  total_size_bytes: number;
  by_category: Record<string, number>;
  risk_summary: Record<string, number>;
  overall_risk: number;
}

function formatSize(bytes: number): string {
  if (bytes >= 1_048_576) return `${(bytes / 1_048_576).toFixed(1)} MB`;
  if (bytes >= 1_024) return `${Math.round(bytes / 1_024)} KB`;
  return `${bytes} B`;
}

function formatDate(isoStr: string): string {
  return new Date(isoStr).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function DashboardPage() {
  const { unlocked } = useLiveSession();
  const [stats, setStats] = useState<VaultStats | null>(null);
  const [recent, setRecent] = useState<DecryptedFileRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // The pipeline keeps its own bearer slot — sync it from the auth client
      // before any list/decrypt call (same bridge unlockVault performs).
      syncPipelineToken();
      const token = (await import('../auth/api')).getAuth().accessToken;
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const [statsRes, filesRes] = await Promise.all([
        fetch('/api/v1/vault/stats', { headers }),
        fetch('/api/v1/vault/files?limit=5', { headers }),
      ]);
      const statsBody = await statsRes.json();
      const filesBody = await filesRes.json();
      if (!statsRes.ok || statsBody.status !== 'success') {
        throw new Error(statsBody.error?.message ?? 'Could not load stats');
      }
      if (!filesRes.ok || filesBody.status !== 'success') {
        throw new Error(filesBody.error?.message ?? 'Could not load files');
      }
      setStats(statsBody.data as VaultStats);
      // Filenames decrypt client-side when unlocked; rows degrade to
      // '(locked)' otherwise (same helper the Files page uses).
      const rows = await listFilesDecrypted({ limit: '5' });
      setRecent(rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load dashboard');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // First paint: skeleton layout matching the real dashboard shape.
  if (loading && !stats) {
    return (
      <div aria-busy="true" aria-live="polite">
        <Skeleton className="skeleton-page-title" />
        <SkeletonMetrics />
        <div className="dash-grid">
          <Card title="Risk distribution">
            <SkeletonTable rows={4} cols={3} />
          </Card>
          <Card title="Recent files">
            <SkeletonTable rows={5} cols={4} />
          </Card>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <>
        <h1 className="page-title">Vault Dashboard</h1>
        <div className="files-error" role="alert">
          {error}
        </div>
      </>
    );
  }

  const riskSummary = stats?.risk_summary ?? { low: 0, medium: 0, high: 0, critical: 0 };

  return (
    <>
      {/* One-time post-signup dialog; the live dashboard loads underneath. */}
      <OnboardingSecretsOverlay />
      <h1 className="page-title">Vault Dashboard</h1>
      <div className="metrics">
        <MetricCard label="Total files" value={stats?.total_files ?? 0} />
        <MetricCard label="Storage" value={formatSize(stats?.total_size_bytes ?? 0)} />
        <MetricCard
          label="Vault keys"
          value={unlocked ? 'In memory' : 'Locked'}
          hint={unlocked ? 'Filenames decrypt locally' : 'Unlock to see filenames'}
        />
        <MetricCard
          label="Overall risk"
          value={stats?.overall_risk ?? 0}
          hint="Provisional score — rule engine lands in Phase 6"
        />
      </div>

      <div className="dash-grid">
        <Card title="Risk distribution">
          <RiskBars
            summary={{
              low: riskSummary.low ?? 0,
              medium: riskSummary.medium ?? 0,
              high: riskSummary.high ?? 0,
              critical: riskSummary.critical ?? 0,
            }}
          />
        </Card>

        <Card title="Recent files">
          {loading ? (
            <SkeletonTable rows={5} cols={4} />
          ) : recent.length === 0 ? (
            <p className="page-sub">
              No files yet — encrypted uploads from the Files page appear here.
            </p>
          ) : (
            <table className="filelist">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Category</th>
                  <th>Size</th>
                  <th>Risk</th>
                  <th>Uploaded</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((f) => (
                  <tr key={String(f.data_id)}>
                    <td className="file-name">{String(f.filename ?? '(locked)')}</td>
                    <td>{String(f.category)}</td>
                    <td className="file-size tnum">{formatSize(Number(f.size_bytes ?? 0))}</td>
                    <td>
                      <RiskChip score={Number(f.risk_score ?? 0)} />
                    </td>
                    <td className="file-date tnum">
                      {formatDate(String(f.uploaded_at ?? new Date().toISOString()))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </>
  );
}

export default DashboardPage;
