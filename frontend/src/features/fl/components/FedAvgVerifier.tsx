import { useMemo, useState } from 'react';

import {
  fedAvgMatches,
  recomputeFedAvg,
  type Aggregated,
  type WeightsIn,
} from '../admin/adminState';
import { fmtNum } from './format';

export function FedAvgVerifier({ weightsIn, aggregated }: { weightsIn: WeightsIn[]; aggregated: Aggregated[] }) {
  const rounds = useMemo(
    () => Array.from(new Set(aggregated.map((a) => a.round))).sort((a, b) => a - b),
    [aggregated],
  );
  const [selected, setSelected] = useState<number | null>(null);
  const round = selected ?? rounds[rounds.length - 1] ?? null;

  const agg = round !== null ? (aggregated.find((a) => a.round === round) ?? null) : null;
  const recomputed = round !== null ? recomputeFedAvg(weightsIn, round) : null;
  const match = fedAvgMatches(recomputed, agg);

  if (rounds.length === 0) {
    return (
      <section aria-label="FedAvg verifier">
        <p className="fl-muted">No aggregated rounds yet.</p>
      </section>
    );
  }

  return (
    <section aria-label="FedAvg verifier">
      <div className="fl-actions">
        <label>
          Round{' '}
          <select
            className="fl-touch"
            value={round ?? ''}
            onChange={(e) => setSelected(Number(e.target.value))}
            aria-label="Round to verify"
          >
            {rounds.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
        <span className={match === null ? 'fl-muted' : match ? 'fl-ok' : 'fl-bad'} role="status">
          {match === null
            ? '—'
            : match
              ? '✓ Browser recomputation matches the coordinator'
              : '✗ Mismatch — browser recomputation differs'}
        </span>
      </div>
      {recomputed && agg && (
        <div className="fl-table-wrap">
          <table className="fl-table">
            <thead>
              <tr>
                <th>Parameter</th>
                <th>Browser Σ nᵢwᵢ / Σ nᵢ</th>
                <th>Coordinator</th>
                <th>|Δ|</th>
              </tr>
            </thead>
            <tbody>
              {[...recomputed.w, recomputed.b].map((v, i) => {
                const coord = [...agg.w, agg.b][i] as number;
                return (
                  <tr key={i}>
                    <td className="mono">{i < 5 ? `w${i}` : 'b'}</td>
                    <td className="mono tnum">{fmtNum(v, 6)}</td>
                    <td className="mono tnum">{fmtNum(coord, 6)}</td>
                    <td className="mono tnum">{fmtNum(Math.abs(v - coord), 8)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="fl-muted mono">contributors: {(recomputed?.contributors ?? []).join(', ') || '—'}</p>
    </section>
  );
}
