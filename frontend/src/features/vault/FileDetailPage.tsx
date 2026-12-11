/** File Detail page (/vault/files/:dataId — DESIGN §10).
 *
 *  Decrypts filename locally when unlocked, displays classification & risk
 *  breakdown, supports category override, risk rescan, share creation,
 *  download & decrypt, and crypto-shredding file deletion.
 */
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Card } from '../../components/Card';
import RiskChip from '../../components/RiskChip';
import StatusChip from '../../components/StatusChip';
import { decryptFilename, isUnlocked, unwrapDek } from '../../crypto/vault-keys';
import { getAuth } from '../auth/api';
import { syncPipelineToken } from '../auth/unlock';
import { rescanRisk, type RiskAssessment } from '../risk/api';
import { CreateShareModal } from '../sharing/CreateShareModal';
import { DATA_CATEGORIES, type DataCategory } from '../mocks/types';
import { notifyVaultEvent } from '../fl/vault/notify';
import { downloadAndDecrypt } from './upload-pipeline';
import './files.css';

interface FileDetailWire {
  data_id: string;
  filename_ct_b64: string;
  filename_iv_b64: string;
  wrapped_dek_b64: string;
  iv_b64: string;
  category: DataCategory;
  auto_category: DataCategory;
  confidence: number;
  mismatch_flag: boolean;
  size_bytes: number;
  risk_score: number;
  risk_category: string;
  status: string;
  uploaded_at: string;
  checksum_sha256: string;
}

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function FileDetailPage() {
  const { dataId = '' } = useParams<{ dataId: string }>();
  const navigate = useNavigate();
  const [file, setFile] = useState<FileDetailWire | null>(null);
  const [filename, setFilename] = useState('(locked)');
  const [risk, setRisk] = useState<RiskAssessment | null>(null);
  const [selectedCat, setSelectedCat] = useState<DataCategory>('Communication');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const unlocked = isUnlocked();

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      syncPipelineToken();
      const { accessToken } = getAuth();
      const headers: Record<string, string> = accessToken
        ? { Authorization: `Bearer ${accessToken}` }
        : {};
      const [fRes, rRes] = await Promise.all([
        fetch(`/api/v1/vault/files/${encodeURIComponent(dataId)}`, { headers }),
        fetch(`/api/v1/risk/scores/${encodeURIComponent(dataId)}?include_ml_preview=true`, {
          headers,
        }),
      ]);
      const fBody = await fRes.json();
      if (!fRes.ok || fBody.status !== 'success') {
        throw new Error(fBody.error?.message ?? 'File not found');
      }
      const wire = fBody.data as FileDetailWire;
      setFile(wire);
      setSelectedCat(wire.category);

      if (rRes.ok) {
        const rBody = await rRes.json();
        if (rBody.status === 'success') setRisk(rBody.data as RiskAssessment);
      }

      if (isUnlocked()) {
        try {
          const dek = await unwrapDek({ wrapped_dek_b64: wire.wrapped_dek_b64 }, wire.data_id);
          setFilename(
            await decryptFilename(dek, wire.filename_iv_b64, wire.filename_ct_b64, wire.data_id),
          );
        } catch {
          setFilename('(locked)');
        }
      } else {
        setFilename('(locked)');
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not load file');
    } finally {
      setLoading(false);
    }
  }, [dataId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleDownload() {
    if (!file) return;
    setBusy(true);
    setErr(null);
    try {
      const { filename: name, bytes } = await downloadAndDecrypt(file.data_id);
      const url = URL.createObjectURL(new Blob([bytes as BlobPart]));
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Download failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleOverride() {
    if (!file) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const { accessToken } = getAuth();
      const res = await fetch(
        `/api/v1/vault/files/${encodeURIComponent(file.data_id)}/classification`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
          },
          body: JSON.stringify({ user_category: selectedCat }),
        },
      );
      const body = await res.json();
      if (!res.ok || body.status !== 'success') {
        throw new Error(body.error?.message ?? 'Override failed');
      }
      notifyVaultEvent('reclassify');
      setMsg(`Category updated to ${selectedCat}.`);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Override failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleRescan() {
    if (!file) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await rescanRisk(file.data_id);
      setMsg('Risk assessment updated.');
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Rescan failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!file) return;
    setBusy(true);
    setErr(null);
    try {
      const { accessToken } = getAuth();
      const headers: Record<string, string> = accessToken
        ? { Authorization: `Bearer ${accessToken}` }
        : {};
      const res = await fetch(`/api/v1/vault/files/${encodeURIComponent(file.data_id)}`, {
        method: 'DELETE',
        headers,
      });
      if (!res.ok) throw new Error('Delete failed');
      notifyVaultEvent('delete');
      navigate('/vault/files', { replace: true });
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Delete failed');
      setBusy(false);
    }
  }

  if (loading) return <p className="page-sub">Loading file…</p>;
  if (!file) {
    return (
      <div className="files-page">
        <Link to="/vault/files" className="page-sub">
          ← Back to Files
        </Link>
        <div className="files-error" role="alert">
          {err ?? 'File not found'}
        </div>
      </div>
    );
  }

  return (
    <div className="files-page">
      <header className="files-head">
        <div>
          <Link to="/vault/files" className="page-sub">
            ← Back to Files
          </Link>
          <h1 className="page-title" style={{ marginTop: 'var(--space-2)' }}>
            {filename}
          </h1>
          <p className="page-sub mono">{file.data_id}</p>
        </div>
        <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!unlocked || busy}
            onClick={() => void handleDownload()}
          >
            Download &amp; Decrypt
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={!unlocked || file.status !== 'active'}
            onClick={() => setShareOpen(true)}
          >
            Share
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={busy}
            onClick={() => setDeleteConfirm(true)}
          >
            Delete
          </button>
        </div>
      </header>

      {msg && (
        <p className="page-sub" role="status">
          {msg}
        </p>
      )}
      {err && (
        <div className="files-error" role="alert">
          {err}
        </div>
      )}

      <div className="dash-grid">
        <Card title="Metadata & Classification">
          <dl style={{ display: 'grid', gridTemplateColumns: '140px 1fr', gap: '8px 12px', margin: 0 }}>
            <dt className="page-sub">Status</dt>
            <dd style={{ margin: 0 }}>
              <StatusChip status={file.status} />
            </dd>
            <dt className="page-sub">Size</dt>
            <dd className="tnum" style={{ margin: 0 }}>
              {fmtBytes(file.size_bytes)}
            </dd>
            <dt className="page-sub">Uploaded</dt>
            <dd className="tnum" style={{ margin: 0 }}>
              {new Date(file.uploaded_at).toLocaleString()}
            </dd>
            <dt className="page-sub">Auto-detected</dt>
            <dd style={{ margin: 0 }}>
              {file.auto_category} ({Math.round(file.confidence * 100)}%)
              {file.mismatch_flag ? ' — mismatch flagged' : ''}
            </dd>
            <dt className="page-sub">SHA-256 (ct)</dt>
            <dd className="mono" style={{ margin: 0, wordBreak: 'break-all' }}>
              {file.checksum_sha256}
            </dd>
          </dl>

          <div style={{ display: 'flex', gap: 'var(--space-2)', marginTop: 'var(--space-4)', alignItems: 'center' }}>
            <select
              aria-label="Override category"
              value={selectedCat}
              onChange={(e) => setSelectedCat(e.target.value as DataCategory)}
              style={{
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-md)',
                padding: '6px 10px',
                background: 'var(--color-surface)',
              }}
            >
              {DATA_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={busy || selectedCat === file.category}
              onClick={() => void handleOverride()}
            >
              Override Category
            </button>
          </div>
        </Card>

        <Card title="Privacy Risk Assessment">
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', marginBottom: 'var(--space-3)' }}>
            <RiskChip score={risk?.risk_score ?? file.risk_score} />
            <span className="page-sub">
              Rule: {risk?.rule_score ?? file.risk_score}
              {risk?.ml_score !== null && risk?.ml_score !== undefined
                ? ` · FL Preview: ${risk.ml_score}`
                : ''}
            </span>
          </div>
          {risk && (
            <>
              <p className="page-sub" style={{ marginBottom: 'var(--space-3)' }}>
                {risk.recommendation}
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)', marginBottom: 'var(--space-3)' }}>
                <span className="chip chip-status">W_cat: {risk.factors.category_weight}</span>
                <span className="chip chip-status">Shares: {risk.active_shares}</span>
                <span className="chip chip-status">Age ratio: {risk.factors.age_ratio}</span>
                <span className="chip chip-status">
                  Mismatch: {risk.factors.mismatch_flag ? 'Yes' : 'No'}
                </span>
              </div>
            </>
          )}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={busy}
            onClick={() => void handleRescan()}
          >
            Re-scan Risk
          </button>
        </Card>
      </div>

      {shareOpen && (
        <CreateShareModal
          files={[
            {
              data_id: file.data_id,
              filename,
              wrapped_dek_b64: file.wrapped_dek_b64,
              category: file.category,
              size_bytes: file.size_bytes,
            },
          ]}
          initialSelectedIds={[file.data_id]}
          onClose={() => setShareOpen(false)}
          onCreated={() => setShareOpen(false)}
        />
      )}

      {deleteConfirm && (
        <div className="modal-scrim" role="dialog" aria-modal="true" onClick={() => setDeleteConfirm(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2 className="modal-title">Delete encrypted file</h2>
            <p className="page-sub">
              This removes the encrypted blob and wrapped DEK (best-effort cryptographic erasure).
            </p>
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setDeleteConfirm(false)}>
                Cancel
              </button>
              <button type="button" className="btn btn-danger" disabled={busy} onClick={() => void handleDelete()}>
                Delete permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default FileDetailPage;
