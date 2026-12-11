import { useEffect, useRef, useState } from 'react';

import type { Aggregated, WeightsIn, WeightsOut } from '../admin/adminState';
import { allChecksPass, fmtChecks, fmtNum, shortHash } from './format';

export type ToastKind = 'in' | 'out' | 'aggregate';

export interface ToastItem {
  id: string;
  kind: ToastKind;
  text: string;
  detail: ToastDetail;
}

export interface ToastDetail {
  title: string;
  nodeLabel: string;
  round: number;
  numbers: number[] | null;
  n: number | null;
  hash: string;
  bytes: number | null;
  deltaNorm: number | null;
  checks: { schema: boolean; round: boolean; replay: boolean; bounds: boolean } | null;
  included: boolean | null;
  contributors: string[] | null;
}

function nums6(w: number[] | undefined, b: number | undefined): number[] {
  const five = (w ?? []).slice(0, 5);
  while (five.length < 5) five.push(0);
  return [...five, b ?? 0];
}

export function toastFromIn(e: WeightsIn, included: boolean | null): ToastItem {
  const label = e.nodeId || 'node';
  return {
    id: `in-${e.nodeId}-${e.round}-${e.frameSha256.slice(0, 8)}`,
    kind: 'in',
    text: `⬇ Weights received — ${label} · round ${e.round} · ${e.w ? 6 : 0} weights · ${e.bytes} B · ${shortHash(e.frameSha256)}`,
    detail: {
      title: 'Weights received',
      nodeLabel: label,
      round: e.round,
      numbers: nums6(e.w, e.b),
      n: e.n,
      hash: e.frameSha256,
      bytes: e.bytes,
      deltaNorm: e.deltaNorm,
      checks: e.checks,
      included,
      contributors: null,
    },
  };
}

export function toastFromOut(e: WeightsOut): ToastItem {
  const label = e.nodeId || 'node';
  return {
    id: `out-${e.nodeId}-${e.round}-${e.modelSha256.slice(0, 8)}`,
    kind: 'out',
    text: `⬆ Global model sent — ${label} · round ${e.round} · 6 weights · ${shortHash(e.modelSha256)}`,
    detail: {
      title: 'Global model sent',
      nodeLabel: label,
      round: e.round,
      numbers: nums6(e.w, e.b),
      n: null,
      hash: e.modelSha256,
      bytes: e.bytes,
      deltaNorm: null,
      checks: null,
      included: null,
      contributors: null,
    },
  };
}

export function toastFromAggregate(e: Aggregated): ToastItem {
  const count = e.contributors.length;
  return {
    id: `agg-${e.round}-${e.modelSha256.slice(0, 8)}`,
    kind: 'aggregate',
    text: `Σ Aggregated ${count}/${count} → model ${shortHash(e.modelSha256)}`,
    detail: {
      title: 'Aggregated',
      nodeLabel: 'coordinator',
      round: e.round,
      numbers: nums6(e.w, e.b),
      n: null,
      hash: e.modelSha256,
      bytes: null,
      deltaNorm: null,
      checks: null,
      included: true,
      contributors: e.contributors,
    },
  };
}

const AUTO_DISMISS_MS = 6000;

export function TransferToastStack({
  toasts,
  onDismiss,
  onOpen,
  muted,
  onToggleMute,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
  onOpen: (item: ToastItem) => void;
  muted: boolean;
  onToggleMute: () => void;
}) {
  return (
    <div className="fl-toasts" aria-live="polite" aria-label="Transfer notices">
      <button type="button" className="fl-touch" onClick={onToggleMute} aria-pressed={muted}>
        {muted ? 'Unmute notices' : 'Mute notices'}
      </button>
      {toasts.map((toast) => (
        <ToastCard key={toast.id} toast={toast} onDismiss={onDismiss} onOpen={onOpen} />
      ))}
    </div>
  );
}

function ToastCard({
  toast,
  onDismiss,
  onOpen,
}: {
  toast: ToastItem;
  onDismiss: (id: string) => void;
  onOpen: (item: ToastItem) => void;
}) {
  useEffect(() => {
    const timer = window.setTimeout(() => onDismiss(toast.id), AUTO_DISMISS_MS);
    return () => window.clearTimeout(timer);
  }, [toast.id, onDismiss]);

  return (
    <div className={`fl-toast fl-toast-${toast.kind}`} role="status">
      <button
        type="button"
        className="fl-toast-main fl-touch"
        onClick={() => onOpen(toast)}
        aria-label={toast.text}
      >
        {toast.text}
      </button>
      <button
        type="button"
        className="fl-toast-close fl-touch"
        onClick={() => onDismiss(toast.id)}
        aria-label="Dismiss notice"
      >
        ×
      </button>
    </div>
  );
}

export function ToastDetailDrawer({ item, onClose }: { item: ToastItem | null; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (item) closeRef.current?.focus();
  }, [item]);
  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, onClose]);

  if (!item) return null;
  const d = item.detail;
  const names = ['category_sensitivity', 'active_shares_count', 'age_retention_ratio', 'classification_mismatch', 'has_long_expiry_share', 'intercept (b)'];

  return (
    <div className="fl-drawer-backdrop" onClick={onClose}>
      <aside
        className="fl-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={d.title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="fl-drawer-head">
          <h3>{d.title}</h3>
          <button type="button" ref={closeRef} className="fl-touch" onClick={onClose} aria-label="Close details">
            ×
          </button>
        </div>
        <p className="fl-muted">
          {d.nodeLabel} · round {d.round}
          {d.bytes !== null ? ` · ${d.bytes} B` : ''}
        </p>
        {d.numbers && (
          <dl className="fl-kv">
            {d.numbers.map((v, i) => (
              <div key={i} className="fl-kv-row">
                <dt className="mono">{names[i] ?? `w${i}`}</dt>
                <dd className="mono tnum">{fmtNum(v, 6)}</dd>
              </div>
            ))}
          </dl>
        )}
        <dl className="fl-kv">
          {d.n !== null && (
            <div className="fl-kv-row">
              <dt>n (private rows)</dt>
              <dd className="mono tnum">{d.n}</dd>
            </div>
          )}
          <div className="fl-kv-row">
            <dt>hash</dt>
            <dd className="mono">{d.hash ? `#${d.hash}` : '—'}</dd>
          </div>
          {d.deltaNorm !== null && (
            <div className="fl-kv-row">
              <dt>delta norm</dt>
              <dd className="mono tnum">{fmtNum(d.deltaNorm, 4)}</dd>
            </div>
          )}
          {d.checks && (
            <div className="fl-kv-row">
              <dt>checks</dt>
              <dd className="mono">{fmtChecks(d.checks)}</dd>
            </div>
          )}
          {d.included !== null && (
            <div className="fl-kv-row">
              <dt>included in aggregate</dt>
              <dd>{d.included ? 'Yes' : 'No'}</dd>
            </div>
          )}
          {d.contributors && (
            <div className="fl-kv-row">
              <dt>contributors</dt>
              <dd className="mono">{d.contributors.join(', ') || '—'}</dd>
            </div>
          )}
        </dl>
        {d.checks && (
          <p className={allChecksPass(d.checks) ? 'fl-ok' : 'fl-bad'}>
            {allChecksPass(d.checks) ? '✓ All checks passed' : '✗ A check failed — this update is excluded'}
          </p>
        )}
        <button type="button" className="fl-touch" onClick={onClose}>
          Close
        </button>
      </aside>
    </div>
  );
}

export function useToasts() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [muted, setMuted] = useState(false);
  const [open, setOpen] = useState<ToastItem | null>(null);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;

  const push = (item: ToastItem) => {
    if (mutedRef.current) return;
    setToasts((prev) => [...prev.filter((t) => t.id !== item.id), item].slice(-6));
  };
  const dismiss = (id: string) => setToasts((prev) => prev.filter((t) => t.id !== id));
  return { toasts, push, dismiss, muted, toggleMute: () => setMuted((m) => !m), open, setOpen };
}
