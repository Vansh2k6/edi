import type { WeightsIn } from '../admin/adminState';
import { seriesFor } from './TopologyView';
import { fmtNum } from './format';

const NAMES = ['w_category', 'w_shares', 'w_age', 'w_mismatch', 'w_expiry', 'b'];
const W = 640;
const LEFT = 110;
const RIGHT = 16;
const ROW_H = 30;

/** Global bars (one trace) + each node's latest update drawn as ticks. */
export function WeightBars({
  globalValues,
  latestPerNode,
}: {
  globalValues: number[] | null;
  latestPerNode: Record<string, WeightsIn>;
}) {
  const values = globalValues && globalValues.length === 6 ? globalValues : null;
  const maxAbs = Math.max(
    0.5,
    ...(values ?? []).map(Math.abs),
    ...Object.values(latestPerNode).flatMap((e) => [...e.w, e.b].map(Math.abs)),
  );
  const plotW = W - LEFT - RIGHT;
  const x = (v: number) => LEFT + ((v + maxAbs) / (2 * maxAbs)) * plotW;
  const zeroX = x(0);

  return (
    <section aria-label="Weight bars">
      <svg viewBox={`0 0 ${W} ${NAMES.length * ROW_H + 8}`} className="fl-svg" role="img" aria-label="Global model weights with per-node update ticks">
        <line x1={zeroX} y1={0} x2={zeroX} y2={NAMES.length * ROW_H} stroke="var(--color-border-strong)" strokeDasharray="3 3" />
        {NAMES.map((name, i) => {
          const y = i * ROW_H + 6;
          const gv = values ? (values[i] as number) : null;
          return (
            <g key={name}>
              <text x={LEFT - 8} y={y + 13} textAnchor="end" fontSize="11" fill="var(--color-ink-muted)" className="mono">
                {name}
              </text>
              {gv !== null && (
                <>
                  <rect
                    x={Math.min(zeroX, x(gv))}
                    y={y + 2}
                    width={Math.max(1, Math.abs(x(gv) - zeroX))}
                    height={12}
                    fill="var(--color-accent)"
                    opacity="0.85"
                  />
                  <text x={x(gv) + (gv >= 0 ? 5 : -5)} y={y + 13} textAnchor={gv >= 0 ? 'start' : 'end'} fontSize="11" fill="var(--color-ink)" className="mono tnum">
                    {fmtNum(gv, 3)}
                  </text>
                </>
              )}
              {Object.entries(latestPerNode).map(([nodeId, e], nodeIndex) => {
                const v = i < 5 ? (e.w[i] as number) : e.b;
                if (v === undefined) return null;
                const series = seriesFor(nodeIndex);
                const tickY = y + 20;
                return (
                  <g key={nodeId}>
                    <line x1={x(v)} y1={tickY - 4} x2={x(v)} y2={tickY + 4} stroke={series.colorVar} strokeWidth="2.5" />
                    <text x={x(v)} y={tickY - 6} textAnchor="middle" fontSize="9" fill={series.colorVar}>
                      {series.marker}
                    </text>
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>
      <p className="fl-muted">
        Lime bar = global model. Ticks with markers = each node's latest update (label + marker shape, not colour
        alone).
      </p>
    </section>
  );
}
