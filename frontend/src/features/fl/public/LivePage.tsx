import { useState } from 'react';

import { fmtNum, shortHash } from '../components/format';
import { initialPublicState, type PublicState } from './publicState';
import { readAndScrubFragment, usePublicStream } from './usePublicStream';
import '../fl.css';

export const FL_BANNER = 'Simulated — separate devices on synthetic data.';

const W = 680;
const H = 260;
const PAD = 44;

export function MaeCurve({ points }: { points: { round: number; mae: number }[] }) {
  if (points.length === 0) {
    return <p className="fl-muted">Waiting for the first round…</p>;
  }
  const hi = Math.max(1, ...points.map((p) => p.mae)) * 1.15;
  const minR = Math.min(...points.map((p) => p.round));
  const maxR = Math.max(...points.map((p) => p.round));
  const x = (r: number) => PAD + ((r - minR) / Math.max(1, maxR - minR)) * (W - PAD * 2);
  const y = (v: number) => 14 + ((hi - v) / hi) * (H - 48);
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.round).toFixed(1)},${y(p.mae).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="fl-svg" role="img" aria-label="Federated MAE by round">
      {[0.33, 0.66, 1].map((f) => (
        <g key={f}>
          <line x1={PAD} y1={y(hi * f)} x2={W - PAD} y2={y(hi * f)} stroke="var(--color-border)" strokeWidth="1" />
          <text x={PAD - 6} y={y(hi * f) + 4} textAnchor="end" fontSize="11" fill="var(--color-ink-muted)" className="tnum">
            {fmtNum(hi * f, 1)}
          </text>
        </g>
      ))}
      <path d={path} fill="none" stroke="var(--color-accent-strong)" strokeWidth="3" />
      {points.map((p) => (
        <circle key={p.round} cx={x(p.round)} cy={y(p.mae)} r="4" fill="var(--color-accent-strong)" stroke="var(--color-surface)" strokeWidth="1.5" />
      ))}
      <text x={PAD} y={H - 6} fontSize="11" fill="var(--color-ink-muted)">
        round {minR}
      </text>
      <text x={W - PAD} y={H - 6} textAnchor="end" fontSize="11" fill="var(--color-ink-muted)">
        round {maxR}
      </text>
    </svg>
  );
}

export default function LivePage() {
  const [token] = useState<string | null>(() => readAndScrubFragment('t'));
  const { state, connected } = usePublicStream(token);

  return <LiveView state={state} connected={connected} hasToken={!!token} />;
}

export function LiveView({
  state,
  connected,
  hasToken,
}: {
  state: PublicState;
  connected: boolean;
  hasToken: boolean;
}) {
  const cur = state.current;
  return (
    <main className="fl-live">
      <p className="fl-banner" role="note">
        {FL_BANNER}
      </p>
      <h1 className="fl-title">Live federated session</h1>
      <p className="fl-muted">
        Audience view — round summaries only. {connected ? 'Connected.' : hasToken ? 'Connecting…' : 'Waiting for an audience link.'}
      </p>
      <dl className="fl-live-stats">
        <div>
          <dt>Round</dt>
          <dd className="tnum">
            {cur ? `${cur.round}` : '—'}
            {state.roundsTotal ? ` / ${state.roundsTotal}` : ''}
          </dd>
        </div>
        <div>
          <dt>Model hash</dt>
          <dd className="mono">{cur ? shortHash(cur.modelSha256) : '—'}</dd>
        </div>
        <div>
          <dt>Nodes</dt>
          <dd className="tnum">{state.nodeCount ?? cur?.nodeCount ?? '—'}</dd>
        </div>
        <div>
          <dt>Global MAE</dt>
          <dd className="tnum">{cur ? fmtNum(cur.global.mae, 2) : '—'}</dd>
        </div>
        <div>
          <dt>R²</dt>
          <dd className="tnum">{cur ? fmtNum(cur.global.r2, 3) : '—'}</dd>
        </div>
        <div>
          <dt>High-risk accuracy</dt>
          <dd className="tnum">{cur ? `${(cur.global.acc * 100).toFixed(1)}%` : '—'}</dd>
        </div>
      </dl>
      <h2 className="fl-h2">Federated MAE</h2>
      <MaeCurve points={state.curve} />
      <p className="fl-muted">Lower is better. No device names, codes or model numbers appear on this screen.</p>
    </main>
  );
}

export { initialPublicState };
