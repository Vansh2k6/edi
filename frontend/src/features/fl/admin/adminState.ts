/**
 * Admin-channel state (head PC only). Fed by project_admin (FL_ARCHITECTURE
 * 10.2). This is the ONLY role state allowed to hold weight values.
 * Separate reducer per role (FL-D13) — a UI bug here cannot leak numbers
 * into the node or audience screens because they never import this module.
 */

export interface Checks {
  schema: boolean;
  round: boolean;
  replay: boolean;
  bounds: boolean;
}

export interface WeightsOut {
  round: number;
  nodeId: string;
  w: number[];
  b: number;
  modelSha256: string;
  bytes: number;
  ledgerI: number | null;
  raw?: string;
  t: string;
}

export interface WeightsIn {
  round: number;
  nodeId: string;
  w: number[];
  b: number;
  n: number;
  metrics: { trainLoss: number; globalMaeOnLocalVal: number };
  bytes: number;
  frameSha256: string;
  deltaNorm: number | null;
  checks: Checks;
  ledgerI: number | null;
  raw?: string;
  t: string;
}

/** Phase 5 secagg: a masked vector. Plain per-node weights never exist here. */
export interface MaskedIn {
  round: number;
  nodeId: string;
  masked: number[];
  n: number;
  metrics: { trainLoss: number; globalMaeOnLocalVal: number };
  bytes: number;
  frameSha256: string;
  ledgerI: number | null;
  t: string;
}

export interface Aggregated {
  round: number;
  w: number[];
  b: number;
  contributors: string[];
  modelSha256: string;
  fedavgCheck: { recomputed: number[]; match: boolean } | null;
  t: string;
}

export interface NodeInfo {
  nodeId: string;
  profile: string;
  clientKind: string;
  nTrain: number | null;
  status: 'connected' | 'left' | 'timed-out';
  lastDeltaNorm: number | null;
  messagesIn: number;
  messagesOut: number;
  bytesIn: number;
  bytesOut: number;
  lastSeenRound: number | null;
}

export interface GlobalMetrics {
  mae: number;
  r2: number;
  acc: number;
}

export interface Baselines {
  localMean: number;
  perNode: Record<string, number>;
  centralised: number;
  ceiling: number;
}

export interface Violation {
  round: number;
  nodeId: string;
  code: string;
  bytes: number;
  kind: 'violation' | 'timeout' | 'skipped';
  t: string;
}

export interface ArtifactInfo {
  artifact: Record<string, unknown> | null;
  contentSha256: string | null;
  hmacOk: boolean | null;
  metrics: GlobalMetrics | null;
  ledgerHead: string | null;
}

export type AdminEvent =
  | { type: 'weights_out'; data: WeightsOut }
  | { type: 'weights_in'; data: WeightsIn }
  | { type: 'masked_in'; data: MaskedIn }
  | { type: 'round_dropped_secagg'; data: { round: number; reason: string; missing: string[] } }
  | { type: 'aggregated'; data: Aggregated }
  | { type: 'session_created'; data: { config: Record<string, unknown>; status: string } }
  | { type: 'session_started'; data: { config: Record<string, unknown>; status: string } }
  | { type: 'session_done'; data: { status: string; ledgerHead: string | null } }
  | { type: 'session_aborted'; data: { status: string; ledgerHead: string | null } }
  | { type: 'node_joined'; data: { nodeId: string; profile: string; clientKind: string; nTrain: number | null } }
  | { type: 'node_left'; data: { nodeId: string; profile: string; clientKind: string } }
  | { type: 'metrics'; data: { round: number; global: GlobalMetrics; baselines: Baselines | null; perNode: Record<string, GlobalMetrics>; ceilingWeights: number[] | null } }
  | { type: 'node_timeout' | 'round_skipped' | 'violation'; data: { round: number; nodeId: string; code: string; bytes: number } };

export interface AdminState {
  status: 'idle' | 'lobby' | 'running' | 'done' | 'aborted';
  config: Record<string, unknown> | null;
  /** Latest global model (6 numbers: w[5] + b). */
  globalModel: { w: number[]; b: number; modelSha256: string; round: number } | null;
  ceilingWeights: number[] | null;
  nodes: Record<string, NodeInfo>;
  weightsIn: WeightsIn[];
  maskedIn: MaskedIn[];
  droppedRounds: { round: number; reason: string; missing: string[] }[];
  weightsOut: WeightsOut[];
  aggregated: Aggregated[];
  /** Per-round federated metric series, keyed by round number. */
  fedSeries: { round: number; metrics: GlobalMetrics }[];
  baselines: Baselines | null;
  perNodeMetrics: Record<string, Record<string, GlobalMetrics>>;
  violations: Violation[];
  artifact: ArtifactInfo;
  ledgerHead: string | null;
  /** Raw frames for the wire inspector (type + compact JSON). */
  wireFrames: { t: string; type: string; raw: string; violation: boolean }[];
}

export const initialAdminState: AdminState = {
  status: 'idle',
  config: null,
  globalModel: null,
  ceilingWeights: null,
  nodes: {},
  weightsIn: [],
  maskedIn: [],
  droppedRounds: [],
  weightsOut: [],
  aggregated: [],
  fedSeries: [],
  baselines: null,
  perNodeMetrics: {},
  violations: [],
  artifact: { artifact: null, contentSha256: null, hmacOk: null, metrics: null, ledgerHead: null },
  ledgerHead: null,
  wireFrames: [],
};

function num(v: unknown, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

function arr(v: unknown): number[] {
  if (!Array.isArray(v)) return [];
  return v.map((x) => (typeof x === 'number' ? x : 0));
}

function checks(v: unknown): Checks {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return {
    schema: !!o.schema,
    round: !!o.round,
    replay: !!o.replay,
    bounds: !!o.bounds,
  };
}

/** Map one project_admin frame to a typed admin event. Unknown → null. */
export function parseAdminEvent(frame: unknown): AdminEvent | null {
  if (!frame || typeof frame !== 'object') return null;
  const f = frame as Record<string, unknown>;
  const type = str(f.type);
  // Frames usually wrap data: {seq, t, type, data:{...}}. Accept flat too.
  const d = (f.data && typeof f.data === 'object' ? f.data : f) as Record<string, unknown>;
  const t = str(f.t, new Date(0).toISOString());

  switch (type) {
    case 'weights_out':
      return {
        type,
        data: {
          round: num(d.round),
          nodeId: str(d.node_id, str(d.nodeId)),
          w: arr(d.w),
          b: num(d.b),
          modelSha256: str(d.model_sha256, str(d.modelSha256)),
          bytes: num(d.bytes),
          ledgerI: typeof d.ledger_i === 'number' ? d.ledger_i : null,
          raw: typeof d.raw === 'string' ? d.raw : undefined,
          t,
        },
      };
    case 'weights_in': {
      const m = (d.metrics && typeof d.metrics === 'object' ? d.metrics : {}) as Record<string, unknown>;
      return {
        type,
        data: {
          round: num(d.round),
          nodeId: str(d.node_id, str(d.nodeId)),
          w: arr(d.w),
          b: num(d.b),
          n: num(d.n),
          metrics: {
            trainLoss: num(m.train_loss, num(m.trainLoss)),
            globalMaeOnLocalVal: num(m.global_mae_on_local_val, num(m.globalMaeOnLocalVal)),
          },
          bytes: num(d.bytes),
          frameSha256: str(d.frame_sha256, str(d.frameSha256)),
          deltaNorm: typeof d.delta_norm === 'number' ? d.delta_norm : null,
          checks: checks(d.checks),
          ledgerI: typeof d.ledger_i === 'number' ? d.ledger_i : null,
          raw: typeof d.raw === 'string' ? d.raw : undefined,
          t,
        },
      };
    }
    case 'masked_in': {
      const mm = (d.metrics && typeof d.metrics === 'object' ? d.metrics : {}) as Record<string, unknown>;
      return {
        type,
        data: {
          round: num(d.round),
          nodeId: str(d.node_id, str(d.nodeId)),
          masked: Array.isArray(d.masked) ? (d.masked as unknown[]).map((x) => num(x)) : [],
          n: num(d.n),
          metrics: {
            trainLoss: num(mm.train_loss, num(mm.trainLoss)),
            globalMaeOnLocalVal: num(mm.global_mae_on_local_val, num(mm.globalMaeOnLocalVal)),
          },
          bytes: num(d.bytes),
          frameSha256: str(d.frame_sha256, str(d.frameSha256)),
          ledgerI: typeof d.ledger_i === 'number' ? d.ledger_i : null,
          t,
        },
      };
    }
    case 'round_dropped_secagg':
      return {
        type,
        data: {
          round: num(d.round),
          reason: str(d.reason),
          missing: Array.isArray(d.missing) ? (d.missing as unknown[]).map(String) : [],
        },
      };
    case 'aggregated': {
      const fc = (d.fedavg_check && typeof d.fedavg_check === 'object' ? d.fedavg_check : null) as
        | Record<string, unknown>
        | null;
      return {
        type,
        data: {
          round: num(d.round),
          w: arr(d.w),
          b: num(d.b),
          contributors: Array.isArray(d.contributors) ? d.contributors.map(String) : [],
          modelSha256: str(d.model_sha256, str(d.modelSha256)),
          fedavgCheck: fc
            ? { recomputed: arr(fc.recomputed), match: !!fc.match }
            : null,
          t,
        },
      };
    }
    case 'session_created':
    case 'session_started':
      return {
        type,
        data: {
          config: (d.config && typeof d.config === 'object' ? d.config : {}) as Record<string, unknown>,
          status: str(d.status, type === 'session_started' ? 'running' : 'lobby'),
        },
      };
    case 'session_done':
    case 'session_aborted':
      return {
        type,
        data: {
          status: str(d.status),
          ledgerHead: typeof d.ledger_head === 'string' ? d.ledger_head : null,
        },
      };
    case 'node_joined':
      return {
        type,
        data: {
          nodeId: str(d.node_id, str(d.nodeId)),
          profile: str(d.profile),
          clientKind: str(d.client_kind, str(d.clientKind)),
          nTrain: typeof d.n_train === 'number' ? d.n_train : null,
        },
      };
    case 'node_left':
      return {
        type,
        data: {
          nodeId: str(d.node_id, str(d.nodeId)),
          profile: str(d.profile),
          clientKind: str(d.client_kind, str(d.clientKind)),
        },
      };
    case 'metrics': {
      const g = (d.global && typeof d.global === 'object' ? d.global : {}) as Record<string, unknown>;
      const global: GlobalMetrics = { mae: num(g.mae), r2: num(g.r2), acc: num(g.acc) };
      const bRaw = (d.baselines && typeof d.baselines === 'object' ? d.baselines : null) as
        | Record<string, unknown>
        | null;
      const baselines: Baselines | null = bRaw
        ? {
            localMean: num(bRaw.local_mean, num(bRaw.localMean)),
            perNode: (bRaw.per_node && typeof bRaw.per_node === 'object'
              ? Object.fromEntries(
                  Object.entries(bRaw.per_node as Record<string, unknown>).map(([k, v]) => [
                    k,
                    typeof v === 'number' ? v : num(v as Record<string, unknown>),
                  ]),
                )
              : {}) as Record<string, number>,
            centralised: num(bRaw.centralised),
            ceiling: num(bRaw.ceiling),
          }
        : null;
      const perNode: Record<string, GlobalMetrics> = {};
      if (d.per_node && typeof d.per_node === 'object') {
        for (const [k, v] of Object.entries(d.per_node as Record<string, unknown>)) {
          const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
          perNode[k] = { mae: num(o.mae), r2: num(o.r2), acc: num(o.acc) };
        }
      }
      return {
        type,
        data: {
          round: num(d.round),
          global,
          baselines,
          perNode,
          ceilingWeights: Array.isArray(d.ceiling_weights) ? arr(d.ceiling_weights) : null,
        },
      };
    }
    case 'node_timeout':
    case 'round_skipped':
    case 'violation':
      return {
        type,
        data: {
          round: num(d.round),
          nodeId: str(d.node_id, str(d.nodeId)),
          code: str(d.code),
          bytes: num(d.bytes),
        },
      };
    default:
      return null;
  }
}

export function adminReducer(state: AdminState, event: AdminEvent): AdminState {
  switch (event.type) {
    case 'session_created':
      return { ...state, status: 'lobby', config: event.data.config };
    case 'session_started':
      return { ...state, status: 'running', config: event.data.config ?? state.config };
    case 'session_done':
      return {
        ...state,
        status: 'done',
        ledgerHead: event.data.ledgerHead ?? state.ledgerHead,
        artifact: { ...state.artifact, ledgerHead: event.data.ledgerHead ?? state.ledgerHead },
      };
    case 'session_aborted':
      return {
        ...state,
        status: 'aborted',
        ledgerHead: event.data.ledgerHead ?? state.ledgerHead,
        artifact: { ...state.artifact, ledgerHead: event.data.ledgerHead ?? state.ledgerHead },
      };
    case 'node_joined': {
      const prev = state.nodes[event.data.nodeId];
      return {
        ...state,
        nodes: {
          ...state.nodes,
          [event.data.nodeId]: {
            nodeId: event.data.nodeId,
            profile: event.data.profile,
            clientKind: event.data.clientKind,
            nTrain: event.data.nTrain,
            status: 'connected',
            lastDeltaNorm: prev?.lastDeltaNorm ?? null,
            messagesIn: prev?.messagesIn ?? 0,
            messagesOut: prev?.messagesOut ?? 0,
            bytesIn: prev?.bytesIn ?? 0,
            bytesOut: prev?.bytesOut ?? 0,
            lastSeenRound: prev?.lastSeenRound ?? null,
          },
        },
      };
    }
    case 'node_left': {
      const prev = state.nodes[event.data.nodeId];
      if (!prev) return state;
      return {
        ...state,
        nodes: { ...state.nodes, [event.data.nodeId]: { ...prev, status: 'left' as const } },
      };
    }
    case 'weights_out': {
      const node = state.nodes[event.data.nodeId];
      const frame = {
        t: event.data.t,
        type: 'weights_out',
        raw: event.data.raw ?? JSON.stringify({ round: event.data.round, w: event.data.w, b: event.data.b }),
        violation: false,
      };
      return {
        ...state,
        globalModel: {
          w: event.data.w,
          b: event.data.b,
          modelSha256: event.data.modelSha256,
          round: event.data.round,
        },
        weightsOut: [...state.weightsOut, event.data],
        nodes: node
          ? {
              ...state.nodes,
              [event.data.nodeId]: {
                ...node,
                messagesOut: node.messagesOut + 1,
                bytesOut: node.bytesOut + event.data.bytes,
                lastSeenRound: event.data.round,
              },
            }
          : state.nodes,
        wireFrames: [...state.wireFrames, frame].slice(-500),
      };
    }
    case 'weights_in': {
      const node = state.nodes[event.data.nodeId];
      const bad = !event.data.checks.schema || !event.data.checks.bounds;
      const frame = {
        t: event.data.t,
        type: 'weights_in',
        raw:
          event.data.raw ??
          JSON.stringify({ round: event.data.round, w: event.data.w, b: event.data.b, n: event.data.n }),
        violation: bad,
      };
      return {
        ...state,
        weightsIn: [...state.weightsIn, event.data],
        nodes: node
          ? {
              ...state.nodes,
              [event.data.nodeId]: {
                ...node,
                messagesIn: node.messagesIn + 1,
                bytesIn: node.bytesIn + event.data.bytes,
                lastDeltaNorm: event.data.deltaNorm,
                lastSeenRound: event.data.round,
              },
            }
          : state.nodes,
        wireFrames: [...state.wireFrames, frame].slice(-500),
      };
    }
    case 'masked_in': {
      const node = state.nodes[event.data.nodeId];
      return {
        ...state,
        maskedIn: [...state.maskedIn, event.data],
        nodes: node
          ? { ...state.nodes, [event.data.nodeId]: { ...node, messagesIn: node.messagesIn + 1, bytesIn: node.bytesIn + event.data.bytes, lastSeenRound: event.data.round } }
          : state.nodes,
      };
    }
    case 'round_dropped_secagg':
      return {
        ...state,
        droppedRounds: [...state.droppedRounds, event.data],
        violations: [
          ...state.violations,
          { round: event.data.round, nodeId: event.data.missing.join(', ') || 'secagg', code: 'ROUND_DROPPED_SECAGG', bytes: 0, kind: 'skipped' as const, t: new Date().toISOString() },
        ],
      };
    case 'aggregated':
      return {
        ...state,
        globalModel: {
          w: event.data.w,
          b: event.data.b,
          modelSha256: event.data.modelSha256,
          round: event.data.round,
        },
        aggregated: [...state.aggregated, event.data],
      };
    case 'metrics': {
      const fedSeries = state.fedSeries.some((s) => s.round === event.data.round)
        ? state.fedSeries.map((s) => (s.round === event.data.round ? { round: s.round, metrics: event.data.global } : s))
        : [...state.fedSeries, { round: event.data.round, metrics: event.data.global }].sort(
            (a, b) => a.round - b.round,
          );
      const perNodeMetrics = { ...state.perNodeMetrics };
      for (const [nodeId, m] of Object.entries(event.data.perNode)) {
        perNodeMetrics[nodeId] = { ...(perNodeMetrics[nodeId] ?? {}), [String(event.data.round)]: m };
      }
      return {
        ...state,
        fedSeries,
        baselines: event.data.baselines ?? state.baselines,
        perNodeMetrics,
        ceilingWeights: event.data.ceilingWeights ?? state.ceilingWeights,
      };
    }
    case 'node_timeout':
    case 'round_skipped':
    case 'violation': {
      const kind = event.type === 'violation' ? 'violation' : event.type === 'node_timeout' ? 'timeout' : 'skipped';
      const node = state.nodes[event.data.nodeId];
      return {
        ...state,
        violations: [
          ...state.violations,
          { round: event.data.round, nodeId: event.data.nodeId, code: event.data.code, bytes: event.data.bytes, kind, t: new Date().toISOString() },
        ],
        nodes: node && kind === 'timeout'
          ? { ...state.nodes, [event.data.nodeId]: { ...node, status: 'timed-out' as const } }
          : state.nodes,
        wireFrames: [
          ...state.wireFrames,
          { t: new Date().toISOString(), type: event.type, raw: JSON.stringify(event.data), violation: true },
        ].slice(-500),
      };
    }
    default:
      return state;
  }
}

/* ---------------- selectors ---------------- */

export function selectGlobal(state: AdminState): { w: number[]; b: number; modelSha256: string; round: number } | null {
  return state.globalModel;
}

export function selectLatestInPerNode(state: AdminState): Record<string, WeightsIn> {
  const out: Record<string, WeightsIn> = {};
  for (const entry of state.weightsIn) out[entry.nodeId] = entry;
  return out;
}

export function selectFedSeries(state: AdminState): { round: number; mae: number }[] {
  return state.fedSeries.map((s) => ({ round: s.round, mae: s.metrics.mae }));
}

export function selectLocalMeanSeries(state: AdminState): { round: number; mae: number }[] {
  // Baselines carry a single final mean; per-round local-only is not on the
  // wire, so the curve shows the final mean as a reference line only.
  if (!state.baselines) return [];
  const maxRound = state.fedSeries.length ? state.fedSeries[state.fedSeries.length - 1]!.round : 1;
  return [{ round: 1, mae: state.baselines.localMean }, { round: Math.max(1, maxRound), mae: state.baselines.localMean }];
}

export function selectNodeCards(state: AdminState): NodeInfo[] {
  return Object.values(state.nodes).sort((a, b) => a.profile.localeCompare(b.profile));
}

export function selectViolations(state: AdminState): Violation[] {
  return state.violations;
}

/** Recompute FedAvg for one round from weights_in; null if no data. */
export function recomputeFedAvg(
  weightsIn: WeightsIn[],
  round: number,
): { w: number[]; b: number; contributors: string[] } | null {
  const rows = weightsIn.filter((x) => x.round === round && x.checks && x.checks.schema && x.checks.bounds);
  if (rows.length === 0) return null;
  const totalN = rows.reduce((s, r) => s + r.n, 0);
  if (totalN <= 0) return null;
  const w = [0, 0, 0, 0, 0];
  let b = 0;
  for (const r of rows) {
    const f = r.n / totalN;
    for (let i = 0; i < 5; i++) w[i] = (w[i] as number) + f * (r.w[i] as number);
    b += f * r.b;
  }
  return { w, b, contributors: rows.map((r) => r.nodeId) };
}

export function fedAvgMatches(
  recomputed: { w: number[]; b: number } | null,
  aggregated: Aggregated | null,
  tol = 1e-6,
): boolean | null {
  if (!recomputed || !aggregated) return null;
  for (let i = 0; i < 5; i++) {
    if (Math.abs((recomputed.w[i] as number) - (aggregated.w[i] as number)) > tol) return false;
  }
  return Math.abs(recomputed.b - aggregated.b) <= tol;
}
