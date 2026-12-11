import { useEffect, useRef, useState } from 'react';

import type { WeightsIn, WeightsOut } from '../admin/adminState';
import { fmtNum } from './format';

const SERIES_VARS = ['--series-1', '--series-2', '--series-3', '--series-4'] as const;
const MARKERS = ['●', '◆', '▲', '■'] as const;

export function seriesFor(index: number): { colorVar: string; marker: string } {
  const i = ((index % 4) + 4) % 4;
  return { colorVar: `var(${SERIES_VARS[i]})`, marker: MARKERS[i] as string };
}

interface Packet {
  id: number;
  from: 'hub' | string;
  to: 'hub' | string;
  dir: 'out' | 'in';
  label: string;
  t: number;
}

/**
 * Admin-only topology: packets travel BOTH directions carrying the real 6
 * numbers, with an aggregation pulse. Hand-rolled SVG. Honours
 * prefers-reduced-motion (packets jump to their end state) and pauses
 * while the document is hidden.
 */
export function TopologyView({
  nodes,
  weightsIn,
  weightsOut,
  aggregatedRound,
}: {
  nodes: { nodeId: string; profile: string }[];
  weightsIn: WeightsIn[];
  weightsOut: WeightsOut[];
  aggregatedRound: number | null;
}) {
  const [packets, setPackets] = useState<Packet[]>([]);
  const [pulse, setPulse] = useState(0);
  const seq = useRef(0);
  const reducedRef = useRef(false);

  useEffect(() => {
    reducedRef.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  useEffect(() => {
    const last = weightsOut[weightsOut.length - 1];
    if (last) {
      seq.current += 1;
      setPackets((p) => [
        ...p.slice(-11),
        {
          id: seq.current,
          from: 'hub',
          to: last.nodeId,
          dir: 'out',
          label: `out r${last.round} [${[...last.w, last.b].map((v) => fmtNum(v, 2)).join(', ')}]`,
          t: Date.now(),
        },
      ]);
    }
  }, [weightsOut]);

  useEffect(() => {
    const last = weightsIn[weightsIn.length - 1];
    if (last) {
      seq.current += 1;
      setPackets((p) => [
        ...p.slice(-11),
        {
          id: seq.current,
          from: last.nodeId,
          to: 'hub',
          dir: 'in',
          label: `in r${last.round} [${[...last.w, last.b].map((v) => fmtNum(v, 2)).join(', ')}]`,
          t: Date.now(),
        },
      ]);
    }
  }, [weightsIn]);

  useEffect(() => {
    if (aggregatedRound !== null) setPulse((p) => p + 1);
  }, [aggregatedRound]);

  // Tick to advance packet positions; frozen when hidden or reduced-motion.
  const [, setTick] = useState(0);
  useEffect(() => {
    let raf = 0;
    let last = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden || reducedRef.current) return;
      if (now - last > 120) {
        last = now;
        setTick((t) => t + 1);
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const W = 640;
  const H = 260;
  const hub = { x: W / 2, y: H / 2 };
  const posOf = (nodeId: string) => {
    const idx = nodes.findIndex((n) => n.nodeId === nodeId);
    const i = idx < 0 ? 0 : idx;
    const angle = (i / Math.max(1, nodes.length)) * Math.PI * 2 - Math.PI / 2;
    return { x: hub.x + Math.cos(angle) * 210, y: hub.y + Math.sin(angle) * 95, index: i };
  };

  const packetPos = (pkt: Packet) => {
    const a = pkt.from === 'hub' ? hub : posOf(pkt.from);
    const b = pkt.to === 'hub' ? hub : posOf(pkt.to);
    if (reducedRef.current) return b;
    const age = (Date.now() - pkt.t) / 1400;
    const k = Math.min(1, Math.max(0, age));
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
  };

  return (
    <section aria-label="Topology">
      <svg viewBox={`0 0 ${W} ${H}`} className="fl-svg" role="img" aria-label="Nodes and coordinator with weight packets in both directions">
        {nodes.map((n) => {
          const p = posOf(n.nodeId);
          const series = seriesFor(p.index);
          return (
            <g key={n.nodeId}>
              <line x1={hub.x} y1={hub.y} x2={p.x} y2={p.y} stroke="var(--color-border-strong)" strokeWidth="1.5" />
              <circle cx={p.x} cy={p.y} r="26" fill="var(--color-surface)" stroke={series.colorVar} strokeWidth="2" />
              <text x={p.x} y={p.y - 2} textAnchor="middle" fontSize="13" fontWeight="600" fill="var(--color-ink)">
                {series.marker} {n.profile}
              </text>
              <text x={p.x} y={p.y + 14} textAnchor="middle" fontSize="10" fill="var(--color-ink-muted)" className="mono">
                {n.nodeId.slice(0, 10)}
              </text>
            </g>
          );
        })}
        <circle cx={hub.x} cy={hub.y} r="34" fill="var(--color-accent-tint)" stroke="var(--color-accent-strong)" strokeWidth="2" />
        <text x={hub.x} y={hub.y - 4} textAnchor="middle" fontSize="13" fontWeight="700" fill="var(--color-accent-ink)">
          Coordinator
        </text>
        <text x={hub.x} y={hub.y + 13} textAnchor="middle" fontSize="10" fill="var(--color-accent-ink)">
          Σ FedAvg
        </text>
        {pulse > 0 && !reducedRef.current && (
          <circle cx={hub.x} cy={hub.y} r={34 + ((pulse * 7) % 20)} fill="none" stroke="var(--color-accent)" strokeWidth="1.5" opacity="0.5" />
        )}
        {packets.map((pkt) => {
          const p = packetPos(pkt);
          const target = pkt.dir === 'out' ? pkt.to : pkt.from;
          const idx = nodes.findIndex((n) => n.nodeId === target);
          const series = seriesFor(idx < 0 ? 0 : idx);
          return (
            <g key={pkt.id}>
              <circle cx={p.x} cy={p.y} r="5" fill={series.colorVar} stroke="var(--color-surface)" strokeWidth="1.5" />
              <text x={p.x} y={p.y - 10} textAnchor="middle" fontSize="10" fill="var(--color-ink-soft)" className="mono">
                {pkt.dir === 'out' ? '⬆' : '⬇'} {pkt.label}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="fl-muted">
        Packets carry the real 6 numbers. Lime is used only for the coordinator/global model; each node also has a
        label and a marker shape, so colour is never the only distinction.
      </p>
    </section>
  );
}
