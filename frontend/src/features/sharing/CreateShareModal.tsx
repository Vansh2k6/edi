/** Create Share modal (DESIGN §11, handbook §15.8):
 *  - Multi-select active vault files
 *  - Expiry presets (1h / 24h / 7d / custom up to 720h)
 *  - Permission type (Read / Download — explicitly labelled advisory)
 *  - One-time copyable URL with Share Key strictly in the URL fragment
 */
import { useState } from 'react';
import {
  createShare,
  type AccessMode,
  type PermissionType,
  type ShareableFile,
} from './api';
import './sharing.css';

const EXPIRY_PRESETS = [
  { label: '1 hour', hours: 1 },
  { label: '24 hours', hours: 24 },
  { label: '7 days', hours: 168 },
] as const;

export function CreateShareModal({
  files,
  initialSelectedIds,
  onClose,
  onCreated,
}: {
  files: ShareableFile[];
  initialSelectedIds?: string[];
  onClose: () => void;
  onCreated: () => void;
}) {
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(initialSelectedIds ?? (files[0] ? [files[0].data_id] : [])),
  );
  const [preset, setPreset] = useState<number | 'custom'>(24);
  const [customHours, setCustomHours] = useState('48');
  const [permission, setPermission] = useState<PermissionType>('read');
  const [recipientLabel, setRecipientLabel] = useState('');
  const [accessMode, setAccessMode] = useState<AccessMode>('one_time');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  function toggleFile(dataId: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(dataId)) next.delete(dataId);
      else next.add(dataId);
      return next;
    });
  }

  const effectiveHours = preset === 'custom' ? Number(customHours) : preset;
  const validHours =
    Number.isInteger(effectiveHours) && effectiveHours >= 1 && effectiveHours <= 720;

  async function submit() {
    if (selected.size === 0 || !validHours) return;
    setErr(null);
    setBusy(true);
    try {
      const chosen = files.filter((f) => selected.has(f.data_id));
      const { shareUrl: url } = await createShare({
        files: chosen,
        expiresInHours: effectiveHours,
        permissionType: permission,
        recipientLabel: recipientLabel.trim() || undefined,
        accessMode,
      });
      setShareUrl(url);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not create share link');
    } finally {
      setBusy(false);
    }
  }

  async function copyUrl() {
    if (!shareUrl) return;
    setCopyError(null);
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
      setCopyError('Clipboard access is unavailable. Select the link above and copy it manually.');
    }
  }

  return (
    <div
      className="modal-scrim"
      role="dialog"
      aria-modal="true"
      aria-label="Create share link"
      onClick={shareUrl ? onCreated : onClose}
    >
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        {shareUrl ? (
          <>
            <h2 className="modal-title">Share link ready</h2>
            <p className="page-sub">
              The Share Key lives only in the link fragment below and is never stored on the
              server.
            </p>
            <div className="share-url-box mono" data-testid="generated-share-url">
              {shareUrl}
            </div>
            <div className="share-url-actions">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void copyUrl()}
              >
                {copied ? 'Copied' : 'Copy link'}
              </button>
            </div>
            {copyError && <p role="alert" className="files-error">{copyError}</p>}
            <div className="share-warning-box">
              Copy and send this link now. Once cleared from memory (or on page reload), it cannot
              be reconstructed.
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-primary" onClick={onCreated}>
                Done
              </button>
            </div>
          </>
        ) : (
          <>
            <h2 className="modal-title">Create share link</h2>
            <p className="page-sub">
              Selected file keys are re-wrapped locally in your browser for this link only.
            </p>

            <div className="field">
              <span className="field-label">Files ({selected.size} selected)</span>
              {files.length === 0 ? (
                <p className="sharing-subnote">No active files available to share.</p>
              ) : (
                <div className="share-file-checklist">
                  {files.map((f) => (
                    <label key={f.data_id} className="share-file-option">
                      <input
                        type="checkbox"
                        checked={selected.has(f.data_id)}
                        onChange={() => toggleFile(f.data_id)}
                      />
                      <span className="share-file-name">{f.filename}</span>
                      {f.category && <span className="share-file-cat">{f.category}</span>}
                    </label>
                  ))}
                </div>
              )}
            </div>

            <label className="field">
              <span className="field-label">Share with (person or recipient)</span>
              <input
                type="text"
                placeholder="e.g. Dr. Mehta, Tax Advisor"
                maxLength={100}
                value={recipientLabel}
                onChange={(e) => setRecipientLabel(e.target.value)}
              />
            </label>

            <div className="field">
              <span className="field-label">Access mode</span>
              <div className="share-presets">
                <button
                  type="button"
                  className={`chip-btn ${accessMode === 'one_time' ? 'chip-btn-active' : ''}`}
                  onClick={() => setAccessMode('one_time')}
                >
                  One-time access
                </button>
                <button
                  type="button"
                  className={`chip-btn ${accessMode === 'unlimited' ? 'chip-btn-active' : ''}`}
                  onClick={() => setAccessMode('unlimited')}
                >
                  All-time access
                </button>
              </div>
              <span className="share-advisory">
                {accessMode === 'one_time'
                  ? 'Locks automatically after the first file download and records the opening device.'
                  : 'Allows repeated downloads until the link expires or is revoked.'}
              </span>
            </div>

            <div className="field">
              <span className="field-label">Expires in</span>
              <div className="share-presets">
                {EXPIRY_PRESETS.map((p) => (
                  <button
                    key={p.hours}
                    type="button"
                    className={`chip-btn ${preset === p.hours ? 'chip-btn-active' : ''}`}
                    onClick={() => setPreset(p.hours)}
                  >
                    {p.label}
                  </button>
                ))}
                <button
                  type="button"
                  className={`chip-btn ${preset === 'custom' ? 'chip-btn-active' : ''}`}
                  onClick={() => setPreset('custom')}
                >
                  Custom
                </button>
              </div>
              {preset === 'custom' && (
                <label className="field">
                  <span className="field-label">Custom hours (1–720)</span>
                  <input
                    type="number"
                    min={1}
                    max={720}
                    value={customHours}
                    onChange={(e) => setCustomHours(e.target.value)}
                  />
                </label>
              )}
            </div>

            <label className="field">
              <span className="field-label">Permission (advisory)</span>
              <select
                value={permission}
                onChange={(e) => setPermission(e.target.value as PermissionType)}
              >
                <option value="read">Read — advisory (not technically enforced)</option>
                <option value="download">Download — advisory (not technically enforced)</option>
              </select>
              <span className="share-advisory">
                Advisory — not technically enforced. Any recipient who decrypts a file holds a copy.
              </span>
            </label>

            {busy && (
              <p className="sharing-subnote" role="status">
                Unwrapping &amp; re-wrapping keys locally…
              </p>
            )}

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
                className="btn btn-primary"
                disabled={busy || selected.size === 0 || !validHours}
                onClick={() => void submit()}
              >
                Generate link
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default CreateShareModal;
