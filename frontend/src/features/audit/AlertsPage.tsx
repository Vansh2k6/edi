/** Security Alerts page (/alerts — Phase 5, DESIGN §16). */
import { useCallback, useEffect, useState } from 'react';
import { StatusChip } from '../../components/StatusChip';
import { acknowledgeAlert, getUserAlerts, type SecurityAlert } from './api';
import '../vault/files.css';
import './audit.css';

const SEVERITIES = ['all', 'critical', 'high', 'medium', 'low'] as const;

export function AlertsPage() {
  const [alerts, setAlerts] = useState<SecurityAlert[]>([]);
  const [severity, setSeverity] = useState<(typeof SEVERITIES)[number]>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'acknowledged'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getUserAlerts({
        severity: severity === 'all' ? undefined : severity,
        status: statusFilter === 'all' ? undefined : statusFilter,
      });
      setAlerts(res.alerts);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load alerts');
    } finally {
      setLoading(false);
    }
  }, [severity, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleAck(alertId: string) {
    setError(null);
    try {
      await acknowledgeAlert(alertId);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not acknowledge alert');
    }
  }

  return (
    <div className="audit-page">
      <header className="audit-head">
        <div>
          <h1 className="page-title">Security Alerts</h1>
          <p className="page-sub">
            Lockouts, anomalous login bursts, and integrity alerts for your account.
          </p>
        </div>
      </header>

      <div className="risk-filters" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 'var(--space-3)' }}>
        <div className="files-toolbar" role="tablist" aria-label="Severity filter">
          {SEVERITIES.map((s) => (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={severity === s}
              className={`chip-btn ${severity === s ? 'chip-btn-active' : ''}`}
              onClick={() => setSeverity(s)}
            >
              {s === 'all' ? 'All severities' : s.charAt(0).toUpperCase() + s.slice(1)}
            </button>
          ))}
        </div>

        <div className="files-toolbar" role="group" aria-label="Status filter">
          {(['all', 'open', 'acknowledged'] as const).map((st) => (
            <button
              key={st}
              type="button"
              className={`chip-btn ${statusFilter === st ? 'chip-btn-active' : ''}`}
              onClick={() => setStatusFilter(st)}
            >
              {st === 'all' ? 'All states' : st === 'open' ? 'Unread' : 'Acknowledged'}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="files-error" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <div className="files-empty">Loading alerts…</div>
      ) : alerts.length === 0 ? (
        <div className="files-empty">
          <p className="files-empty-title">No security alerts</p>
          <p className="page-sub">Your vault has no open security alerts matching this filter.</p>
        </div>
      ) : (
        <div className="alerts-list">
          {alerts.map((a) => (
            <article
              key={a.alert_id}
              className={`alert-card ${a.severity === 'critical' ? 'alert-card-critical' : ''}`}
            >
              <div>
                <div className="alert-meta">
                  <span className={`chip chip-${a.severity}`}>{a.severity.toUpperCase()}</span>
                  <StatusChip status={a.status} />
                  <span className="mono page-sub">{a.alert_type}</span>
                </div>
                <p style={{ fontWeight: 500 }}>{a.description}</p>
                <p className="page-sub tnum">{new Date(a.created_at).toLocaleString()}</p>
              </div>
              {a.status === 'open' && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => void handleAck(a.alert_id)}
                >
                  Acknowledge
                </button>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

export default AlertsPage;
