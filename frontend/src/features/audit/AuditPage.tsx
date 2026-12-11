/** User Audit Trail page (/audit — Phase 5, DESIGN §15). */
import { Fragment, useCallback, useEffect, useState } from 'react';
import { getAuditTrail, type AuditEntry } from './api';
import '../vault/files.css';
import './audit.css';

export function AuditPage() {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [chainValid, setChainValid] = useState(true);
  const [actionFilter, setActionFilter] = useState('');
  const [resourceFilter, setResourceFilter] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getAuditTrail({
        action: actionFilter.trim() || undefined,
        resource: resourceFilter.trim() || undefined,
      });
      setEntries(res.entries);
      setChainValid(res.chain_valid);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load audit trail');
    } finally {
      setLoading(false);
    }
  }, [actionFilter, resourceFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="audit-page">
      <header className="audit-head">
        <div>
          <h1 className="page-title">Audit Trail</h1>
          <p className="page-sub">
            HMAC-SHA256 hash-chained log of your sensitive vault, share, and authentication
            actions.
          </p>
        </div>
        <span
          role="status"
          className={`audit-chain-badge ${chainValid ? 'audit-chain-ok' : 'audit-chain-broken'}`}
        >
          {chainValid ? '● Hash chain valid' : '● Integrity break detected'}
        </span>
      </header>

      <div className="audit-filters">
        <input
          className="audit-input"
          placeholder="Filter by action (e.g. vault.upload)"
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
        />
        <input
          className="audit-input"
          placeholder="Filter by resource id…"
          value={resourceFilter}
          onChange={(e) => setResourceFilter(e.target.value)}
        />
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void load()}>
          Refresh
        </button>
      </div>

      {error && (
        <div className="files-error" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <div className="files-empty">Loading audit events…</div>
      ) : entries.length === 0 ? (
        <div className="files-empty">
          <p className="files-empty-title">No matching audit entries</p>
          <p className="page-sub">
            Vault uploads, downloads, shares, and security actions appear here automatically.
          </p>
        </div>
      ) : (
        <div className="card audit-table-card">
          <table className="audit-table">
            <thead>
              <tr>
                <th>Seq</th>
                <th>Timestamp</th>
                <th>Action</th>
                <th>Resource</th>
                <th>IP Hash</th>
                <th>Chain</th>
                <th aria-label="inspect" />
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => {
                const open = expandedId === entry.audit_id;
                return (
                  <Fragment key={entry.audit_id}>
                    <tr>
                      <td className="tnum mono">#{entry.seq}</td>
                      <td className="tnum">{new Date(entry.at).toLocaleString()}</td>
                      <td className="mono">{entry.action}</td>
                      <td className="mono">{entry.resource}</td>
                      <td className="mono">{entry.ip_hash ?? '—'}</td>
                      <td>
                        <span className={`chip ${entry.hash_chain_valid ? 'chip-low' : 'chip-critical'}`}>
                          {entry.hash_chain_valid ? 'Valid' : 'Broken'}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setExpandedId(open ? null : entry.audit_id)}
                        >
                          {open ? 'Hide' : 'Proof'}
                        </button>
                      </td>
                    </tr>
                    {open && (
                      <tr className="audit-expand-row">
                        <td colSpan={7}>
                          <div>
                            <strong>Audit ID:</strong> <span className="mono">{entry.audit_id}</span>
                          </div>
                          <div>
                            <strong>Subject ref:</strong>{' '}
                            <span className="mono">{entry.subject_ref}</span>
                          </div>
                          <div>
                            <strong>Prev HMAC:</strong>{' '}
                            <span className="mono">{entry.prev_hmac}</span>
                          </div>
                          <div>
                            <strong>Record HMAC:</strong> <span className="mono">{entry.hmac}</span>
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
    </div>
  );
}

export default AuditPage;
