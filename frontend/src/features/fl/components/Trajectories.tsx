import type { Aggregated } from '../admin/adminState';
import { fmtNum } from './format';

const NAMES = ['category', 'shares', 'age', 'mismatch', 'expiry', 'intercept'];
const STROKES = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)', 'var(--series-4)', 'var(--color-ink-muted)', 'var(--color-accent-strong)'];
const W = 640;
const H = 240;
const PAD = 36;

/** Six small-multiple trajectories (one per number) with a dashed ceiling. */
export function Trajectories({
  aggregated,
  ceiling,
}: {
  aggregated: Aggregated[];
  ceiling: number[] | null;
}) {
  if (aggregated.length === 0) {
    return (
      <section aria-label="Weight trajectories">
        <p className="fl-muted">No rounds yet. Trajectories appear after the first aggregation.</p>
      </section>
    );
  }
  const rounds = aggregated.map((a) => a.round);
  const minR = Math.min(...rounds);
  const maxR = Math.max(...rounds);

  return (
    <section aria-label="Weight trajectories">
      <div className="fl-grid-2">
        {NAMES.map((name, idx) => {
          const series = aggregated.map((a) => ({
            round: a.round,
            value: idx < 5 ? (a.w[idx] as number) : a.b,
          }));
          const ceil = ceiling && ceiling.length === 6 ? (ceiling[idx] as number) : null;
          const all = [...series.map((s) => s.value), ...(ceil !== null ? [ceil] : [])];
          const lo = Math.min(...all, 0);
          const hi = Math.max(...all, 0);
          const span = hi - lo || 1;
          const x = (r: number) => PAD + ((r - minR) / Math.max(1, maxR - minR)) * (W - PAD * 2);
          const y = (v: number) => 12 + ((hi - v) / span) * (H - 40);

          const path = series.map((s, i) => `${i === 0 ? 'M' : 'L'}${x(s.round).toFixed(1)},${y(s.value).toFixed(1)}`).join(' ');

          return (
            <div key={name} className="fl-mini">
              <h4>
                {name} <span className="mono tnum">{fmtNum(series[series.length - 1]?.value ?? 0, 3)}</span>
              </h4>
              <svg viewBox={`0 0 ${W} ${H}`} className="fl-svg fl-mini-svg" role="img" aria-label={`${name} trajectory`}>
                <line x1={PAD} y1={y(0)} x2={W - PAD} y2={y(0)} stroke="var(--color-border)" strokeWidth="1" />
                {ceil !== null && (
                  <line
                    x1={PAD}
                    y1={y(ceil)}
                    x2={W - PAD}
                    y2={y(ceil)}
                    stroke="var(--color-ink-faint)"
                    strokeWidth="1.5"
                    strokeDasharray="5 4"
                  />
                )}
                <path d={path} fill="none" stroke={STROKES[idx]} strokeWidth="2.5" />
                {series.map((s) => (
                  <circle key={s.round} cx={x(s.round)} cy={y(s.value)} r="3.5" fill={STROKES[idx]} stroke="var(--color-surface)" strokeWidth="1" />
                ))}
                <text x={PAD} y={H - 6} fontSize="11" fill="var(--color-ink-muted)">
                  r{minR}
                </text>
                <text x={W - PAD} y={H - 6} textAnchor="end" fontSize="11" fill="var(--color-ink-muted)">
                  r{maxR}
                </text>
              </svg>
              {ceil !== null && <p className="fl-muted">Dashed = closed-form ceiling {fmtNum(ceil, 3)}</p>}
            </div>
          );
        })}
      </div>
    </section>
  );
}
