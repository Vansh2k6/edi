/** Admin Overview page (/admin — DESIGN §19). */
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card } from '../../components/Card';
import MetricCard from '../../components/MetricCard';
import { StatusChip } from '../../components/StatusChip';
import { getAdminAlerts, getAdminStats, resolveAdminAlert, type AdminStats } from './api';
import type { SecurityAlert } from '../audit/api';
import '../vault/files.css';

function fmtBytes(n: number): string {
  if (n >= 1_048_576) return `${(n / 1_048_576).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
}

export function AdminOverviewPage() {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [alerts, setAlerts] = useState<SecurityAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const [s, a] = await Promise.all([getAdminStats(), getAdminAlerts()]);
      setStats(s);
      setAlerts(a.alerts.slice(0, 6));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Admin overview unavailable');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleResolve(id: string) {
    try {
      await resolveAdminAlert(id, 'resolved', 'Triaged from admin overview');
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not resolve alert');
    }
  }

  return (
    <div className="files-page">
      <header className="files-head">
        <div>
          <h1 className="page-title">Admin Overview</h1>
          <p className="page-sub">
            Metadata-only platform summary. Every admin action is recorded in the audit chain.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
          <Link to="/admin/users" className="btn btn-secondary btn-sm">
            Users
          </Link>
          <Link to="/admin/fl" className="btn btn-secondary btn-sm">
            Federated Learning
          </Link>
          <Link to="/admin/audit" className="btn btn-secondary btn-sm">
            Admin Audit
          </Link>
        </div>
      </header>

      {err && (
        <div className="files-error" role="alert">
          {err}
        </div>
      )}

      {loading && !stats ? (
        <div className="files-empty">Loading platform metrics…</div>
      ) : (
        <>
          <div className="metrics">
            <MetricCard label="Users" value={stats?.total_users ?? 0} />
            <MetricCard
              label="Encrypted files"
              value={stats?.total_files ?? 0}
              hint={fmtBytes(stats?.total_size_bytes ?? 0)}
            />
            <MetricCard label="Active shares" value={stats?.active_shares ?? 0} />
            <MetricCard
              label="Audit chain"
              value={stats?.audit_chain_valid ? 'Valid' : 'Broken'}
              hint={`${stats?.audit_records ?? 0} records · ${stats?.open_alerts ?? 0} open alerts`}
            />
          </div>

          <Card title="Recent system alerts">
            {alerts.length === 0 ? (
              <p className="page-sub">No system alerts.</p>
            ) : (
              <table className="files-table">
                <thead>
                  <tr>
                    <th>Severity</th>
                    <th>Type</th>
                    <th>Description</th>
                    <th>Status</th>
                    <th aria-label="actions" />
                  </tr>
                </thead>
                <tbody>
                  {alerts.map((a) => (
                    <tr key={a.alert_id}>
                      <td>
                        <span className={`chip chip-${a.severity}`}>{a.severity}</span>
                      </td>
                      <td className="mono">{a.alert_type}</td>
                      <td>{a.description}</td>
                      <td>
                        <StatusChip status={a.status} />
                      </td>
                      <td>
                        {a.status !== 'resolved' && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => void handleResolve(a.alert_id)}
                          >
                            Resolve
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </>
      )}
    </div>
  );
}

export default AdminOverviewPage;
