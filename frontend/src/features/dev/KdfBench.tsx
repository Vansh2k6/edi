/** Argon2id benchmark (Phase 0). Measures derive time only. No storage, no network. */
import { useState } from 'react';

import { defaultKdfParams, derivePwkBytes, type KdfParams } from '../../crypto/kdf';

interface Row {
  label: string;
  params: KdfParams;
  ms: number;
  pass: boolean;
}

const SETS: { label: string; params: KdfParams }[] = [
  { label: 'current default', params: defaultKdfParams() },
  { label: 'm=19456 t=2 p=1', params: { m: 19456, t: 2, p: 1, version: 1 } },
  { label: 'm=32768 t=3 p=1', params: { m: 32768, t: 3, p: 1, version: 1 } },
];

const SALT = new Uint8Array(16).fill(7);
const PASSPHRASE = 'benchmark-passphrase';
const LIMIT_MS = 3000;

export default function KdfBench() {
  const [rows, setRows] = useState<Row[]>([]);
  const [running, setRunning] = useState(false);

  async function run() {
    setRunning(true);
    const out: Row[] = [];
    for (const set of SETS) {
      const start = performance.now();
      await derivePwkBytes(PASSPHRASE, SALT, set.params);
      const ms = performance.now() - start;
      out.push({ label: set.label, params: set.params, ms, pass: ms < LIMIT_MS });
    }
    setRows(out);
    setRunning(false);
  }

  return (
    <main style={{ maxWidth: 720, margin: '0 auto', padding: 24 }}>
      <h1 style={{ fontSize: 'var(--text-2xl)' }}>Argon2id benchmark</h1>
      <p className="page-sub" style={{ marginBottom: 16 }}>
        Measures derive time for three parameter sets. PASS means under {LIMIT_MS} ms.
      </p>
      <button type="button" onClick={() => void run()} disabled={running}>
        {running ? 'Running…' : 'Run benchmark'}
      </button>
      <table style={{ marginTop: 24, width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border)' }}>
            <th style={{ padding: 8 }}>Parameter set</th>
            <th style={{ padding: 8 }}>Time</th>
            <th style={{ padding: 8 }}>Result</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
              <td style={{ padding: 8 }}>{row.label}</td>
              <td style={{ padding: 8 }}>{row.ms.toFixed(0)} ms</td>
              <td style={{ padding: 8, color: row.pass ? 'var(--success)' : 'var(--danger)' }}>
                {row.pass ? 'PASS' : 'FAIL'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
