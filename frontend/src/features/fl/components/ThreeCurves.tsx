import { useState } from 'react';

import { fmtNum } from './format';

export interface CurvePoint {
  round: number;
  mae: number;
}

const W = 680;
const H = 280;
const PAD = 44;

/**
 * Federated vs local-only mean vs centralised (oracle) MAE, with a dashed
 * ceiling. The local-only per-node curves appear on tap/click of a legend
 * entry — information never relies on hover.
 */
export function ThreeCurves({
  federated,
  localMean,
  perNodeLocal,
  centralised,
  ceiling,
}: {
  federated: CurvePoint[];
  localMean: CurvePoint[];
  perNodeLocal: Record<string, CurvePoint[]>;
  centralised: CurvePoint[];
  ceiling: number | null;
}) {
  const [selected, setSelected] = useState<string | null>(null);

  const all = [
    ...federated.map((p) => p.mae),
    ...localMean.map((p) => p.mae),
    ...centralised.map((p) => p.mae),
    ...(ceiling !== null ? [ceiling] : []),
  ];
  const hi = Math.max(1, ...all) * 1.1;
  const lo = 0;
  const rounds = federated.map((p) => p.round);
  const minR = rounds.length ? Math.min(...rounds) : 1;
  const maxR = rounds.length ? Math.max(...rounds) : 1;
  const x = (r: number) => PAD + ((r - minR) / Math.max(1, maxR - minR)) * (W - PAD * 2);
  const y = (v: number) => 16 + ((hi - v) / (hi - lo)) * (H - 56);
  const pathOf = (pts: CurvePoint[]) =>
    pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.round).toFixed(1)},${y(p.mae).toFixed(1)}`).join(' ');

  const legend: { id: string; label: string; swatch: string; dash?: boolean }[] = [
    { id: 'fed', label: 'Federated (global model)', swatch: 'var(--color-accent-strong)' },
    { id: 'local', label: 'Local-only mean', swatch: 'var(--series-2)' },
    { id: 'central', label: 'Centralised (oracle only)', swatch: 'var(--series-3)' },
    ...(ceiling !== null ? [{ id: 'ceiling', label: `Ceiling ${fmtNum(ceiling, 2)}`, swatch: 'var(--color-ink-faint)', dash: true }] : []),
    ...Object.keys(perNodeLocal).map((id, i) => ({
      id: `node:${id}`,
      label: `Local-only · ${id}`,
      swatch: `var(--series-${(i % 4) + 1})`,
    })),
  ];

  return (
    <section aria-label="Accuracy curves">
      <svg viewBox={`0 0 ${W} ${H}`} className="fl-svg" role="img" aria-label="Federated, local-only and centralised MAE by round">
        {[0.25, 0.5, 0.75, 1].map((f) => {
          const v = hi * f;
          return (
            <g key={f}>
              <line x1={PAD} y1={y(v)} x2={W - PAD} y2={y(v)} stroke="var(--color-border)" strokeWidth="1" />
              <text x={PAD - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--color-ink-muted)" className="tnum">
                {fmtNum(v, 1)}
              </text>
            </g>
          );
        })}
        {ceiling !== null && (
          <line x1={PAD} y1={y(ceiling)} x2={W - PAD} y2={y(ceiling)} stroke="var(--color-ink-faint)" strokeWidth="1.5" strokeDasharray="6 4" />
        )}
        {localMean.length > 0 && <path d={pathOf(localMean)} fill="none" stroke="var(--series-2)" strokeWidth="2.5" />}
        {centralised.length > 0 && <path d={pathOf(centralised)} fill="none" stroke="var(--series-3)" strokeWidth="2.5" strokeDasharray="7 4" />}
        {selected && selected.startsWith('node:') && perNodeLocal[selected.slice(5)] && (
          <path d={pathOf(perNodeLocal[selected.slice(5)] as CurvePoint[])} fill="none" stroke="var(--series-4)" strokeWidth="2.5" />
        )}
        {federated.length > 0 && <path d={pathOf(federated)} fill="none" stroke="var(--color-accent-strong)" strokeWidth="3" />}
        {federated.map((p) => (
          <circle key={p.round} cx={x(p.round)} cy={y(p.mae)} r="4" fill="var(--color-accent-strong)" stroke="var(--color-surface)" strokeWidth="1.5" />
        ))}
        <text x={PAD} y={H - 8} fontSize="11" fill="var(--color-ink-muted)">
          round {minR}
        </text>
        <text x={W - PAD} y={H - 8} textAnchor="end" fontSize="11" fill="var(--color-ink-muted)">
          round {maxR}
        </text>
      </svg>
      <div className="fl-legend" role="group" aria-label="Curve legend">
        {legend.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`fl-legend-btn fl-touch${selected === item.id ? ' is-active' : ''}`}
            aria-pressed={selected === item.id}
            onClick={() => setSelected(selected === item.id ? null : item.id)}
          >
            <span
              aria-hidden="true"
              className="fl-swatch"
              style={{ background: item.swatch, opacity: item.dash ? 0.5 : 1 }}
            />
            {item.label}
          </button>
        ))}
      </div>
      {selected && selected.startsWith('node:') && (
        <p className="fl-muted" role="status">
          Showing local-only curve for {selected.slice(5)}. Tap again to hide.
        </p>
      )}
      <p className="fl-muted">Lower is better. Lime = federated global model. Centralised and ceiling are oracle-only references.</p>
    </section>
  );
}
