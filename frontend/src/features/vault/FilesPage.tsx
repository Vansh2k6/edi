/** Files browser (ARCH §10.4): ciphertext-backed list with client-side
 *  filename decryption, category filter, upload modal (classifier + category
 *  choice), and download-and-verify decrypt. Empty/locked states are calm
 *  and explicit per DESIGN.md. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useInRouterContext } from 'react-router-dom';
import { CATEGORY_RISK_TIER, type PiiCategory } from './categories';
import { RiskChip } from '../../components/RiskChip';
import { StatusChip } from '../../components/StatusChip';
import {
  uploadFile,
  downloadAndDecrypt,
  listFilesDecrypted,
  type UploadProgress,
} from './upload-pipeline';
import { isUnlocked } from '../../crypto/vault-keys';
import { syncPipelineToken } from '../auth/unlock';
import { CreateShareModal } from '../sharing/CreateShareModal';
import './files.css';

type WireFile = {
  data_id: string;
  category: PiiCategory;
  size_bytes: number;
  risk_score: number;
  status: string;
  uploaded_at: string;
  wrapped_dek_b64: string;
  filename: string; // decrypted client-side, or '(locked)'
};

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export default function FilesPage() {
  const [files, setFiles] = useState<WireFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | PiiCategory>('all');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [shareFileId, setShareFileId] = useState<string | null>(null);

  const unlocked = isUnlocked();
  const inRouter = useInRouterContext();

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      syncPipelineToken(); // ensure the pipeline carries the current bearer
      // ADR-006: filenames decrypt client-side per row (wrapped DEKs unwrap
      // under the session KEK); rows that cannot decrypt render '(locked)'.
      const rows = await listFilesDecrypted({ limit: '100' });
      setFiles(rows as unknown as WireFile[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load files');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const visible = useMemo(
    () => (filter === 'all' ? files : files.filter((f) => f.category === filter)),
    [files, filter],
  );

  async function handleDownload(dataId: string) {
    setError(null);
    try {
      const { filename, bytes } = await downloadAndDecrypt(dataId);
      const url = URL.createObjectURL(new Blob([bytes as BlobPart]));
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Download failed');
    }
  }

  return (
    <div className="files-page">
      <header className="files-head">
        <div>
          <h1 className="page-title">Files</h1>
          <p className="page-sub">
            {unlocked
              ? 'Filenames decrypt locally — the server stores ciphertext only.'
              : 'Vault locked. Unlock to see filenames; metadata is still visible.'}
          </p>
        </div>
        <button
          className="btn btn-primary"
          onClick={() => setUploadOpen(true)}
          disabled={!unlocked}
          title={unlocked ? 'Upload and encrypt a file' : 'Unlock the vault to upload'}
        >
          Upload
        </button>
      </header>

      <div className="files-toolbar" role="tablist" aria-label="Category filter">
        {(['all', 'Identity', 'Financial', 'Medical', 'Location', 'Communication'] as const).map(
          (c) => (
            <button
              key={c}
              role="tab"
              aria-selected={filter === c}
              className={`chip-btn ${filter === c ? 'chip-btn-active' : ''}`}
              onClick={() => setFilter(c)}
            >
              {c === 'all' ? 'All' : c}
            </button>
          ),
        )}
      </div>

      {error && (
        <div className="files-error" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <div className="files-empty">Loading…</div>
      ) : visible.length === 0 ? (
        <div className="files-empty">
          <p className="files-empty-title">No files yet</p>
          <p className="page-sub">Encrypted uploads will appear here. Nothing leaves your device unencrypted.</p>
        </div>
      ) : (
        <div className="card files-card">
          <table className="files-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Category</th>
                <th>Risk</th>
                <th>Size</th>
                <th>Status</th>
                <th>Uploaded</th>
                <th aria-label="actions" />
              </tr>
            </thead>
            <tbody>
              {visible.map((f) => (
                <tr key={f.data_id}>
                  <td className="files-name">
                    {inRouter ? (
                      <Link to={`/vault/files/${f.data_id}`} style={{ textDecoration: 'underline' }}>
                        {f.filename ?? '(locked)'}
                      </Link>
                    ) : (
                      (f.filename ?? '(locked)')
                    )}
                  </td>
                  <td>{f.category}</td>
                  <td>
                    <RiskChip score={f.risk_score} />
                  </td>
                  <td>{fmtBytes(f.size_bytes)}</td>
                  <td>
                    <StatusChip status={f.status} />
                  </td>
                  <td>{new Date(f.uploaded_at).toLocaleDateString()}</td>
                  <td>
                    <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
                      <button
                        className="btn btn-secondary btn-sm"
                        disabled={!unlocked}
                        onClick={() => void handleDownload(f.data_id)}
                      >
                        Download
                      </button>
                      <button
                        className="btn btn-secondary btn-sm"
                        disabled={!unlocked || f.status !== 'active' || !f.wrapped_dek_b64}
                        title={
                          unlocked
                            ? 'Create an encrypted share link'
                            : 'Unlock the vault to share files'
                        }
                        onClick={() => setShareFileId(f.data_id)}
                      >
                        Share
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {uploadOpen && (
        <UploadModal
          onClose={() => setUploadOpen(false)}
          onDone={() => {
            setUploadOpen(false);
            void refresh();
          }}
        />
      )}

      {shareFileId && (
        <CreateShareModal
          files={files
            .filter((f) => f.status === 'active' && Boolean(f.wrapped_dek_b64))
            .map((f) => ({
              data_id: f.data_id,
              filename: f.filename,
              wrapped_dek_b64: f.wrapped_dek_b64,
              category: f.category,
              size_bytes: f.size_bytes,
            }))}
          initialSelectedIds={[shareFileId]}
          onClose={() => setShareFileId(null)}
          onCreated={() => setShareFileId(null)}
        />
      )}
    </div>
  );
}

function UploadModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [category, setCategory] = useState<PiiCategory>('Communication');
  const [progress, setProgress] = useState<UploadProgress | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function submit() {
    if (!file) return;
    setErr(null);
    try {
      await uploadFile(file, category, setProgress);
      onDone();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Upload failed');
    }
  }

  return (
    <div className="modal-scrim" role="dialog" aria-modal="true" aria-label="Upload file" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2 className="modal-title">Upload file</h2>
        <p className="page-sub">
          Encrypted in your browser before upload. The server never sees plaintext.
        </p>

        <label className="field">
          <span className="field-label">File</span>
          <input
            ref={inputRef}
            type="file"
            capture="environment"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          {file && file.size > 15 * 1024 * 1024 ? (
            <span className="field-hint warn">
              This file is over 15 MB. Upload may be slow on a phone.
            </span>
          ) : null}
        </label>

        <label className="field">
          <span className="field-label">Category</span>
          <select value={category} onChange={(e) => setCategory(e.target.value as PiiCategory)}>
            {(['Identity', 'Financial', 'Medical', 'Location', 'Communication'] as const).map((c) => (
              <option key={c} value={c}>
                {c} — {CATEGORY_RISK_TIER[c]} risk
              </option>
            ))}
          </select>
        </label>

        {progress && (
          <div className="progress" role="status">
            <div className="progress-label">
              {progress.phase === 'classifying'
                ? 'Classifying locally…'
                : progress.phase === 'encrypting'
                  ? 'Encrypting…'
                  : 'Uploading…'}
            </div>
            <div className="progress-track">
              <div
                className="progress-fill"
                style={{ '--progress': progress.percent / 100 } as React.CSSProperties}
              />
            </div>
          </div>
        )}

        {err && (
          <div className="files-error" role="alert">
            {err}
          </div>
        )}

        <div className="modal-actions">
          <button className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={!file} onClick={() => void submit()}>
            Encrypt &amp; Upload
          </button>
        </div>
      </div>
    </div>
  );
}
