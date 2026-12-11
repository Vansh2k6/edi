/** Public Share Recipient page (/share/:shareId — Phase 4, DESIGN §12, I5/I12).
 *
 *  Security invariants:
 *  - I5: Reads `#key=...` from `window.location.hash` and immediately strips the
 *    fragment with `history.replaceState` so it never leaks in Referer,
 *    browser history, or server requests. Never renders the key in the DOM.
 *  - SEC-08: Invalid, missing-key, expired, and revoked links all render one
 *    neutral, indistinguishable "Link unavailable" banner.
 *  - No auto-download: files decrypt and save only on explicit button click.
 */
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { decodeShareKey, extractShareKeyFromHash } from '../../crypto/share';
import {
  accessPublicShare,
  detectDeviceName,
  downloadSharedFile,
  type PublicShareAccess,
} from './api';
import '../vault/files.css';
import './sharing.css';

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function formatExpiryCountdown(expiresAt: string, nowMs: number): string {
  const diffMs = new Date(expiresAt).getTime() - nowMs;
  if (!Number.isFinite(diffMs) || diffMs <= 0) return 'Expired';
  const totalMins = Math.floor(diffMs / 60_000);
  const days = Math.floor(totalMins / (60 * 24));
  const hours = Math.floor((totalMins % (60 * 24)) / 60);
  const mins = totalMins % 60;
  if (days > 0) return `Expires in ${days}d ${hours}h`;
  if (hours > 0) return `Expires in ${hours}h ${mins}m`;
  return `Expires in ${Math.max(1, mins)}m`;
}

export function RecipientSharePage() {
  const { shareId = '' } = useParams<{ shareId: string }>();
  const [state, setState] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [share, setShare] = useState<PublicShareAccess | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadErr, setDownloadErr] = useState<string | null>(null);
  const [consumedNotice, setConsumedNotice] = useState(false);
  const [deviceName, setDeviceName] = useState(() => detectDeviceName());
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Hold key material in refs (memory only, never rendered in DOM — I4/I5).
  const keyB58Ref = useRef<string | null>(null);
  const shareKeyRef = useRef<Uint8Array | null>(null);

  useEffect(() => {
    let active = true;

    async function load() {
      // Read fragment key once; strip from URL immediately (I5).
      const rawKey = keyB58Ref.current ?? extractShareKeyFromHash(window.location.hash);
      if (rawKey) {
        keyB58Ref.current = rawKey;
      }
      if (window.location.hash) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }

      if (!shareId || !rawKey) {
        if (active) setState('unavailable');
        return;
      }

      try {
        const keyBytes = await decodeShareKey(rawKey);
        shareKeyRef.current = keyBytes;
        const data = await accessPublicShare(shareId, keyBytes, detectDeviceName());
        if (!active) return;
        setShare(data);
        setState('ready');
      } catch {
        // Indistinguishable failure across bad shape, bad key, expired, revoked.
        if (active) setState('unavailable');
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [shareId]);

  useEffect(() => {
    if (state !== 'ready') return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [state]);

  async function handleDownload(dataId: string) {
    const key = shareKeyRef.current;
    if (!key) {
      setState('unavailable');
      return;
    }
    setDownloadingId(dataId);
    setDownloadErr(null);
    try {
      const { filename, bytes } = await downloadSharedFile(
        shareId,
        dataId,
        key,
        deviceName,
      );
      const url = URL.createObjectURL(new Blob([bytes as BlobPart]));
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      if (share?.access_mode === 'one_time') {
        setConsumedNotice(true);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      if (msg === 'Link unavailable') {
        setState('unavailable');
        setShare(null);
      } else {
        setDownloadErr(msg || 'Could not verify and decrypt file');
      }
    } finally {
      setDownloadingId(null);
    }
  }

  return (
    <main className="recipient-shell">
      <section className="recipient-card" aria-label="Shared files">
        <div className="recipient-brand">Privacy Vault · Shared Link</div>

        {state === 'loading' && (
          <>
            <h1 className="page-title">Opening share…</h1>
            <p className="page-sub">Verifying access and decrypting file metadata locally.</p>
          </>
        )}

        {state === 'unavailable' && (
          <div className="recipient-unavailable" role="status">
            <h1 className="modal-title">Link unavailable</h1>
            <p className="page-sub">
              This share link is invalid, has expired, or was revoked by its owner.
            </p>
          </div>
        )}

        {state === 'ready' && share && (
          <>
            <header>
              <h1 className="page-title">
                {share.items.length} {share.items.length === 1 ? 'shared file' : 'shared files'}
              </h1>
              <p className="page-sub">
                Filenames and contents decrypt in your browser using the link key.
              </p>
            </header>

            <div className="recipient-meta">
              <span className="tnum">{formatExpiryCountdown(share.expires_at, nowMs)}</span>
              <span>·</span>
              <span>
                <strong>
                  {share.access_mode === 'one_time' ? 'One-time access' : 'All-time access'}
                </strong>
              </span>
              {share.recipient_label && (
                <>
                  <span>·</span>
                  <span>For {share.recipient_label}</span>
                </>
              )}
              <span>·</span>
              <span>
                Permission: <strong>{share.permission_type}</strong> (advisory — not technically
                enforced)
              </span>
            </div>

            <label className="field" style={{ marginBottom: '0.75rem' }}>
              <span className="field-label">Your device name (recorded on download)</span>
              <input
                type="text"
                maxLength={80}
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
              />
            </label>

            {consumedNotice && (
              <div className="share-warning-box" role="status">
                File decrypted &amp; saved. This one-time link is now closed.
              </div>
            )}

            {downloadErr && (
              <div className="files-error" role="alert">
                {downloadErr}
              </div>
            )}

            <div className="recipient-items">
              {share.items.map((item) => (
                <div key={item.data_id} className="recipient-item">
                  <div className="recipient-item-info">
                    <span className="recipient-item-name">{item.filename}</span>
                    <span className="recipient-item-size tnum">{fmtBytes(item.size_bytes)}</span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={downloadingId === item.data_id}
                    onClick={() => void handleDownload(item.data_id)}
                  >
                    {downloadingId === item.data_id ? 'Decrypting…' : 'Download & Decrypt'}
                  </button>
                </div>
              ))}
            </div>

            <p className="recipient-footnote">
              Decryption runs locally in your browser. The owner may revoke future access at any
              time.
            </p>
          </>
        )}
      </section>
    </main>
  );
}

export default RecipientSharePage;
