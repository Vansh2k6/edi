/** Admin Audit & Integrity page (/admin/audit — DESIGN §22). */
import { useCallback, useEffect, useState } from 'react';
import {
  exportAdminAuditCsv,
  getAdminAuditTrail,
  verifyAdminAuditIntegrity,
  type AuditIntegrity,
} from './api';
import type { AuditEntry } from '../audit/api';
import '../vault/files.css';
import '../audit/audit.css';

export function AdminAuditPage() {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [integrity, setIntegrity] = useState<AuditIntegrity | null>(null);
  const [actionFilter, setActionFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const [trail, check] = await Promise.all([
        getAdminAuditTrail(actionFilter.trim() || undefined),
        verifyAdminAuditIntegrity(),
      ]);
      setEntries(trail.entries);
      setIntegrity(check);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not load system audit');
    } finally {
      setLoading(false);
    }
  }, [actionFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function runIntegrityCheck() {
    setErr(null);
    try {
      setIntegrity(await verifyAdminAuditIntegrity());
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Integrity check failed');
    }
  }

  async function handleExport() {
    try {
      const csv = await exportAdminAuditCsv();
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'audit-trail.csv';
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Export failed');
    }
  }

  return (
    <div className="audit-page">
      <header className="audit-head">
        <div>
          <h1 className="page-title">Admin Audit</h1>
          <p className="page-sub">
            System-wide hash-chained audit trail with full HMAC verification and CSV export.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', flexWrap: 'wrap' }}>
          {integrity && (
            <span
              role="status"
              className={`audit-chain-badge ${integrity.chain_valid ? 'audit-chain-ok' : 'audit-chain-broken'}`}
            >
              {integrity.chain_valid
                ? `Valid (${integrity.checked} checked)`
                : `Broken at seq #${integrity.broken_at}`}
            </span>
          )}
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void runIntegrityCheck()}
          >
            Run Integrity Check
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleExport()}>
            Export CSV
          </button>
        </div>
      </header>

      <div className="audit-filters">
        <input
          className="audit-input"
          placeholder="Filter by action…"
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
        />
      </div>

      {err && (
        <div className="files-error" role="alert">
          {err}
        </div>
      )}

      {loading ? (
        <div className="files-empty">Loading system audit…</div>
      ) : entries.length === 0 ? (
        <div className="files-empty">
          <p className="files-empty-title">No audit records yet</p>
        </div>
      ) : (
        <div className="card audit-table-card">
          <table className="audit-table">
            <thead>
              <tr>
                <th>Seq</th>
                <th>Timestamp</th>
                <th>Subject</th>
                <th>Action</th>
                <th>Resource</th>
                <th>Chain</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((r) => (
                <tr key={r.audit_id}>
                  <td className="tnum mono">#{r.seq}</td>
                  <td className="tnum">{new Date(r.at).toLocaleString()}</td>
                  <td className="mono">{r.subject_ref}</td>
                  <td className="mono">{r.action}</td>
                  <td className="mono">{r.resource}</td>
                  <td>
                    <span className={`chip ${r.hash_chain_valid ? 'chip-low' : 'chip-critical'}`}>
                      {r.hash_chain_valid ? 'Valid' : 'Broken'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default AdminAuditPage;
