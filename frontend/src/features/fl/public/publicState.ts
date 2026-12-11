/**
 * Public/audience state. Fed by project_public (10.1): round, model hash,
 * node count, global metrics only. This module has no field that can hold
 * a weight value, a node id, a profile, or a sample count.
 */

export interface PublicRound {
  round: number;
  roundsTotal: number;
  modelSha256: string;
  nodeCount: number;
  global: { mae: number; r2: number; acc: number };
}

export interface PublicState {
  status: 'waiting' | 'live' | 'done';
  roundsTotal: number | null;
  nodeCount: number | null;
  current: PublicRound | null;
  /** Federated MAE curve points, ascending by round. */
  curve: { round: number; mae: number }[];
}

export const initialPublicState: PublicState = {
  status: 'waiting',
  roundsTotal: null,
  nodeCount: null,
  current: null,
  curve: [],
};

export type PublicFrame =
  | { type: 'session_started'; roundsTotal: number | null; nodeCount: number | null }
  | { type: 'round_done'; round: PublicRound }
  | { type: 'session_done' };

export function parsePublicFrame(frame: unknown): PublicFrame | null {
  if (!frame || typeof frame !== 'object') return null;
  const f = frame as Record<string, unknown>;
  const d = (f.data && typeof f.data === 'object' ? f.data : f) as Record<string, unknown>;
  const g = (d.global && typeof d.global === 'object' ? d.global : {}) as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  switch (f.type) {
    case 'session_started':
      return {
        type: 'session_started',
        roundsTotal: typeof d.rounds_total === 'number' ? d.rounds_total : null,
        nodeCount: typeof d.node_count === 'number' ? d.node_count : null,
      };
    case 'round_done':
      return {
        type: 'round_done',
        round: {
          round: num(d.round),
          roundsTotal: num(d.rounds_total),
          modelSha256: typeof d.model_sha256 === 'string' ? d.model_sha256 : '',
          nodeCount: num(d.node_count),
          global: { mae: num(g.mae), r2: num(g.r2), acc: num(g.acc) },
        },
      };
    case 'session_done':
      return { type: 'session_done' };
    default:
      return null;
  }
}

export function publicReducer(state: PublicState, frame: PublicFrame): PublicState {
  switch (frame.type) {
    case 'session_started':
      return { ...state, status: 'live', roundsTotal: frame.roundsTotal, nodeCount: frame.nodeCount };
    case 'round_done': {
      const exists = state.curve.some((p) => p.round === frame.round.round);
      const curve = exists
        ? state.curve.map((p) => (p.round === frame.round.round ? { round: p.round, mae: frame.round.global.mae } : p))
        : [...state.curve, { round: frame.round.round, mae: frame.round.global.mae }].sort(
            (a, b) => a.round - b.round,
          );
      return {
        ...state,
        status: 'live',
        roundsTotal: frame.round.roundsTotal || state.roundsTotal,
        nodeCount: frame.round.nodeCount,
        current: frame.round,
        curve,
      };
    }
    case 'session_done':
      return { ...state, status: 'done' };
    default:
      return state;
  }
}
