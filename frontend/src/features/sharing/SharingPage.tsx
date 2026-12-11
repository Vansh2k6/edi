/** Sharing management page (/sharing — Phase 4, DESIGN §11, handbook §15.8).
 *
 *  Shows outgoing shares, item details, expiry/access counts, status chips,
 *  in-memory link copying (with honest note when cleared from memory),
 *  and immediate revocation behind a typed confirmation dialog.
 */
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { StatusChip } from '../../components/StatusChip';
import { isUnlocked } from '../../crypto/vault-keys';
import { syncPipelineToken } from '../auth/unlock';
import { listFilesDecrypted } from '../vault/upload-pipeline';
import { CreateShareModal } from './CreateShareModal';
import {
  getInMemoryShareUrl,
  getShareDetail,
  listShares,
  revokeShare,
  updateShare,
  type AccessMode,
  type ShareDetail,
  type ShareSummary,
  type ShareableFile,
} from './api';
import '../vault/files.css';
import './sharing.css';

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function SharingPage() {
  const [tab, setTab] = useState<'links' | 'consent'>('links');
  const [shares, setShares] = useState<ShareSummary[]>([]);
  const [files, setFiles] = useState<ShareableFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, ShareDetail>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<ShareSummary | null>(null);

  const unlocked = isUnlocked();

  const fileNameById = useMemo(() => {
    const m = new Map<string, string>();
    for (const f of files) m.set(f.data_id, f.filename);
    return m;
  }, [files]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      syncPipelineToken();
      const [shareList, fileRows] = await Promise.all([
        listShares(),
        listFilesDecrypted({ limit: '100' }).catch(() => []),
      ]);
      setShares(shareList);
      setFiles(
        fileRows
          .filter((r) => String(r.status) === 'active' && typeof r.wrapped_dek_b64 === 'string')
          .map((r) => ({
            data_id: r.data_id,
            filename: r.filename,
            wrapped_dek_b64: r.wrapped_dek_b64 as string,
            category: typeof r.category === 'string' ? r.category : undefined,
            size_bytes: typeof r.size_bytes === 'number' ? r.size_bytes : undefined,
          })),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load shares');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function toggleDetail(shareId: string) {
    if (expanded[shareId]) {
      setExpanded((prev) => {
        const next = { ...prev };
        delete next[shareId];
        return next;
      });
      return;
    }
    try {
      const detail = await getShareDetail(shareId);
      setExpanded((prev) => ({ ...prev, [shareId]: detail }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load share details');
    }
  }

  async function handleCopy(shareId: string) {
    const url = getInMemoryShareUrl(shareId);
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(shareId);
      window.setTimeout(() => setCopiedId((cur) => (cur === shareId ? null : cur)), 2000);
    } catch {
      setCopiedId(null);
      setError('Clipboard access is unavailable. Open the share details and copy the link manually if it is still available in this session.');
    }
  }

  async function handleToggleMode(s: ShareSummary) {
    const nextMode: AccessMode = s.access_mode === 'one_time' ? 'unlimited' : 'one_time';
    setUpdatingId(s.share_id);
    setError(null);
    try {
      const updated = await updateShare(s.share_id, { accessMode: nextMode });
      setShares((prev) => prev.map((row) => (row.share_id === s.share_id ? updated : row)));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update link access mode');
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <div className="sharing-page">
      <header className="sharing-head">
        <div>
          <h1 className="page-title">Sharing &amp; Consent</h1>
          <p className="page-sub">
            {unlocked
              ? 'Item-level share links and application consent grants. Keys are re-wrapped locally and never reach the server.'
              : 'Vault locked. Unlock on login to create new links; you can still inspect and revoke existing shares.'}
          </p>
        </div>
        {tab === 'links' && (
          <button
            type="button"
            className="btn btn-primary"
            disabled={!unlocked || files.length === 0}
            title={
              !unlocked
                ? 'Unlock the vault to create a share link'
                : files.length === 0
                  ? 'Upload an encrypted file first'
                  : 'Create a new share link'
            }
            onClick={() => setCreateOpen(true)}
          >
            Create share link
          </button>
        )}
      </header>

      <div className="files-toolbar" role="tablist" aria-label="Sharing sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'links'}
          className={`chip-btn ${tab === 'links' ? 'chip-btn-active' : ''}`}
          onClick={() => setTab('links')}
        >
          Link Shares
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'consent'}
          className={`chip-btn ${tab === 'consent' ? 'chip-btn-active' : ''}`}
          onClick={() => setTab('consent')}
        >
          App Consent
        </button>
      </div>

      {tab === 'consent' ? (
        <AppConsentSection />
      ) : (
        <>
          {error && (
            <div className="files-error" role="alert">
              {error}
            </div>
          )}

          {loading ? (
            <div className="files-empty">Loading…</div>
          ) : shares.length === 0 ? (
            <div className="files-empty">
              <p className="files-empty-title">No share links yet</p>
              <p className="page-sub">
                Share specific encrypted files via expiring, revocable links. Only someone with the
                link fragment can decrypt them.
              </p>
            </div>
          ) : (
            <div className="card sharing-card">
              <table className="sharing-table">
                <thead>
                  <tr>
                    <th>Shared File(s)</th>
                    <th>With Whom / Device</th>
                    <th>Access Mode</th>
                    <th>Expires</th>
                    <th>Status</th>
                    <th aria-label="actions" />
                  </tr>
                </thead>
                <tbody>
                  {shares.map((s) => {
                    const memUrl = getInMemoryShareUrl(s.share_id);
                    const detail = expanded[s.share_id];
                    const resolvedNames = (s.data_ids ?? []).map(
                      (id) => fileNameById.get(id) ?? id,
                    );
                    const fileSummary =
                      resolvedNames.length > 0
                        ? resolvedNames.join(', ')
                        : `${s.item_count} ${s.item_count === 1 ? 'file' : 'files'}`;
                    return (
                      <Fragment key={s.share_id}>
                        <tr>
                          <td>
                            <div>{fileSummary}</div>
                            <div className="sharing-subnote">
                              <span className="mono">{s.share_id}</span> · Created{' '}
                              {formatDateTime(s.created_at)}
                            </div>
                          </td>
                          <td>
                            <div>{s.recipient_label || 'Anyone with link'}</div>
                            <div className="sharing-subnote">
                              {s.access_mode === 'one_time'
                                ? s.last_device
                                  ? `Accessed on: ${s.last_device}`
                                  : 'Not opened yet'
                                : s.last_device
                                  ? `All-time · Last device: ${s.last_device}`
                                  : 'All-time access'}
                            </div>
                          </td>
                          <td>
                            <div>
                              <strong>
                                {s.access_mode === 'one_time' ? 'One-time' : 'All-time'}
                              </strong>
                            </div>
                            <div className="sharing-subnote tnum">
                              {s.access_count} {s.access_count === 1 ? 'access' : 'accesses'}
                            </div>
                          </td>
                          <td className="tnum">{formatDateTime(s.expires_at)}</td>
                          <td>
                            <StatusChip status={s.status} />
                          </td>
                          <td>
                            <div className="sharing-row-actions">
                              {s.status !== 'revoked' && (
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  disabled={updatingId === s.share_id}
                                  onClick={() => void handleToggleMode(s)}
                                >
                                  {s.access_mode === 'one_time'
                                    ? 'Switch to All-time'
                                    : 'Switch to One-time'}
                                </button>
                              )}
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => void toggleDetail(s.share_id)}
                              >
                                {detail ? 'Hide' : 'Details'}
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={!memUrl || s.status !== 'active'}
                                title={
                                  memUrl
                                    ? 'Copy link from this session memory'
                                    : 'Key is not in memory — links cannot be reconstructed after reload'
                                }
                                onClick={() => void handleCopy(s.share_id)}
                              >
                                {copiedId === s.share_id ? 'Copied' : 'Copy link'}
                              </button>
                              {s.status === 'active' && (
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  onClick={() => setRevokeTarget(s)}
                                >
                                  Revoke
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                        {detail && (
                          <tr className="sharing-detail-row">
                            <td colSpan={6}>
                              <div className="sharing-subnote">
                                Included items ({detail.items.length})
                                {!memUrl &&
                                  ' · Share link cannot be reconstructed because the Share Key is only held in memory at creation.'}
                              </div>
                              <div className="sharing-detail-list">
                                {detail.items.map((it) => (
                                  <span key={it.data_id} className="sharing-detail-pill">
                                    <span>{fileNameById.get(it.data_id) ?? '(locked)'}</span>
                                    <span className="mono">{it.data_id}</span>
                                  </span>
                                ))}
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

      {createOpen && (
        <CreateShareModal
          files={files}
          onClose={() => setCreateOpen(false)}
          onCreated={() => {
            setCreateOpen(false);
            void refresh();
          }}
        />
      )}

      {revokeTarget && (
        <RevokeConfirmModal
          share={revokeTarget}
          onClose={() => setRevokeTarget(null)}
          onRevoked={() => {
            setRevokeTarget(null);
            void refresh();
          }}
        />
      )}
    </div>
  );
}

function AppConsentSection() {
  return (
    <div className="sharing-consent-panel">
      <div className="files-empty">
        <p className="files-empty-title">Application Consent</p>
        <p className="page-sub">
          Registered organisations (banks, hospitals) will submit scoped access requests here
          (Phase 8). Approving a request re-wraps only the permitted DEKs locally with explicit
          purpose, expiry, and instant revocation.
        </p>
      </div>
      <div className="card sharing-consent-grid">
        <div>
          <h2 className="sharing-consent-title">Pending requests</h2>
          <p className="sharing-subnote">No pending application requests.</p>
        </div>
        <div>
          <h2 className="sharing-consent-title">Active &amp; past grants</h2>
          <p className="sharing-subnote">
            No application grants issued yet. Revoking any grant blocks future app data requests
            immediately.
          </p>
        </div>
      </div>
    </div>
  );
}

function RevokeConfirmModal({
  share,
  onClose,
  onRevoked,
}: {
  share: ShareSummary;
  onClose: () => void;
  onRevoked: () => void;
}) {
  const [confirmText, setConfirmText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const confirmed = confirmText.trim().toUpperCase() === 'REVOKE';

  async function handleRevoke() {
    if (!confirmed) return;
    setBusy(true);
    setErr(null);
    try {
      await revokeShare(share.share_id);
      onRevoked();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Revoke failed');
      setBusy(false);
    }
  }

  return (
    <div
      className="modal-scrim"
      role="dialog"
      aria-modal="true"
      aria-label="Revoke share link"
      onClick={onClose}
    >
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2 className="modal-title">Revoke share link</h2>
        <p className="page-sub">
          Share <span className="mono">{share.share_id}</span> will stop working immediately.
        </p>

        <div className="share-warning-box">
          Revoking blocks all future recipient access right away. Any copies a recipient already
          downloaded and decrypted cannot be recalled.
        </div>

        <label className="field">
          <span className="field-label">Type REVOKE to confirm</span>
          <input
            type="text"
            value={confirmText}
            placeholder="REVOKE"
            onChange={(e) => setConfirmText(e.target.value)}
          />
        </label>

        {err && (
          <div className="files-error" role="alert">
            {err}
          </div>
        )}

        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={!confirmed || busy}
            onClick={() => void handleRevoke()}
          >
            {busy ? 'Revoking…' : 'Revoke link'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default SharingPage;
