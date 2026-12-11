import { useState } from 'react';

import { canonicalJsonBytes, sha256HexPure } from '../engine/sha256';
import { fmtChecks, fmtNum } from './format';

export interface LedgerEntry {
  i: number;
  t?: string;
  dir: 'in' | 'out' | 'config' | string;
  round?: number;
  node_id?: string;
  profile?: string;
  w?: number[];
  b?: number;
  n?: number;
  bytes?: number;
  frame_sha256?: string;
  delta_norm?: number | null;
  checks?: { schema: boolean; round: boolean; replay: boolean; bounds: boolean };
  config_sha256?: string;
  prev: string;
  hash: string;
  [key: string]: unknown;
}

const ZERO = '0'.repeat(64);

function entryHash(prev: string, entryWithoutHash: Record<string, unknown>): string {
  const prevBytes = new TextEncoder().encode(prev);
  const body = canonicalJsonBytes(entryWithoutHash);
  const all = new Uint8Array(prevBytes.length + body.length);
  all.set(prevBytes, 0);
  all.set(body, prevBytes.length);
  return sha256HexPure(all);
}

/** Pure-JS chain verify (8.5): hash = sha256(prev || canonical(entry w/o hash)). */
export function verifyChain(entries: LedgerEntry[]): { ok: boolean; brokenAt: number | null } {
  let prev = ZERO;
  for (let index = 0; index < entries.length; index++) {
    const entry = entries[index] as LedgerEntry;
    if (entry.i !== index) return { ok: false, brokenAt: index };
    if (entry.prev !== prev) return { ok: false, brokenAt: index };
    const body: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(entry)) {
      if (k !== 'hash') body[k] = v;
    }
    if (entryHash(prev, body) !== entry.hash) return { ok: false, brokenAt: index };
    prev = entry.hash;
  }
  return { ok: true, brokenAt: null };
}

export function TransferLedger({ entries, head }: { entries: LedgerEntry[]; head?: string | null }) {
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const runVerify = () => {
    setBusy(true);
    // Yield so the button can paint "Verifying…" on long chains.
    window.setTimeout(() => {
      const { ok, brokenAt } = verifyChain(entries);
      setResult(
        ok
          ? `✓ Chain OK — ${entries.length} entries verified in the browser`
          : `✗ Chain broken at entry ${brokenAt} — first mismatch`,
      );
      setBusy(false);
    }, 0);
  };

  const download = () => {
    const payload = JSON.stringify({ entries, head: head ?? entries[entries.length - 1]?.hash ?? ZERO }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'fl-transfer-ledger.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section aria-label="Transfer ledger">
      <div className="fl-actions">
        <button type="button" className="fl-touch" onClick={runVerify} disabled={busy || entries.length === 0}>
          {busy ? 'Verifying…' : 'Verify chain'}
        </button>
        <button type="button" className="fl-touch" onClick={download} disabled={entries.length === 0}>
          Download ledger
        </button>
        {result && (
          <span className={result.startsWith('✓') ? 'fl-ok' : 'fl-bad'} role="status">
            {result}
          </span>
        )}
      </div>
      {entries.length === 0 ? (
        <p className="fl-muted">No transfers yet. Start a session to see entries here.</p>
      ) : (
        <div className="fl-table-wrap">
          <table className="fl-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Dir</th>
                <th>Node</th>
                <th>Round</th>
                <th>Weights (6)</th>
                <th>n</th>
                <th>Bytes</th>
                <th>Hash</th>
                <th>Checks</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.i}>
                  <td className="mono tnum">{e.i}</td>
                  <td aria-label={e.dir === 'in' ? 'received' : e.dir === 'out' ? 'sent' : 'config'}>
                    {e.dir === 'in' ? '⬇' : e.dir === 'out' ? '⬆' : '§'}
                  </td>
                  <td className="mono">{e.node_id ?? e.profile ?? '—'}</td>
                  <td className="tnum">{e.round ?? '—'}</td>
                  <td className="mono tnum">
                    {Array.isArray(e.w) && e.w.length
                      ? [...e.w, e.b ?? 0].map((v) => fmtNum(v, 3)).join(', ')
                      : e.config_sha256
                        ? `config #${e.config_sha256.slice(0, 8)}…`
                        : '—'}
                  </td>
                  <td className="tnum">{typeof e.n === 'number' ? e.n : '—'}</td>
                  <td className="tnum">{typeof e.bytes === 'number' ? `${e.bytes} B` : '—'}</td>
                  <td className="mono">#{String(e.hash ?? '').slice(0, 8)}…</td>
                  <td className="mono">{e.checks ? fmtChecks(e.checks) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {head && (
        <p className="fl-muted mono">
          ledger head <span className="tnum">#{head.slice(0, 16)}…</span>
        </p>
      )}
    </section>
  );
}
