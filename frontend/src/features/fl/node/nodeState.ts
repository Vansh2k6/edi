/**
 * Node-channel state. Receives ONLY {round, direction, bytes, hash, verified}
 * (FL_ARCHITECTURE 10.4). This module deliberately has NO field that can
 * hold a weight value: no `w`, no `b`, no numbers. Phase 4's browser node
 * will feed it projected receipt events only. The type-level tests prove a
 * weight-bearing object cannot be assigned here.
 */

export interface ReceiptRow {
  round: number;
  direction: 'in' | 'out';
  bytes: number;
  /** Short hash shown to the user (model hash in, receipt hash out). */
  hash: string;
  verified: boolean;
}

export interface NodeInfoLine {
  text: string;
}

export interface NodeState {
  receipts: ReceiptRow[];
  lastReceipt: ReceiptRow | null;
  /** Own profile + own row count only. Never other nodes. */
  profile: string | null;
  ownRows: number | null;
  /** Set when a receipt check failed on this device. */
  hashMismatch: boolean;
}

export const initialNodeState: NodeState = {
  receipts: [],
  lastReceipt: null,
  profile: null,
  ownRows: null,
  hashMismatch: false,
};

export type NodeAction =
  | { kind: 'receipt'; row: ReceiptRow }
  | { kind: 'welcome'; profile: string; ownRows: number | null }
  | { kind: 'hash_mismatch' }
  | { kind: 'reset' };

export function nodeReducer(state: NodeState, action: NodeAction): NodeState {
  switch (action.kind) {
    case 'receipt':
      return { ...state, receipts: [...state.receipts, action.row], lastReceipt: action.row };
    case 'welcome':
      return { ...state, profile: action.profile, ownRows: action.ownRows };
    case 'hash_mismatch':
      return { ...state, hashMismatch: true };
    case 'reset':
      return initialNodeState;
    default:
      return state;
  }
}

/** Build a receipt row from a projected node event. Ignores any other field. */
export function receiptFromEvent(event: {
  type?: unknown;
  round?: unknown;
  update_sha256?: unknown;
  model_sha256?: unknown;
  bytes?: unknown;
  accepted?: unknown;
  checks?: unknown;
}): ReceiptRow | null {
  const round = typeof event.round === 'number' ? event.round : 0;
  const bytes = typeof event.bytes === 'number' ? event.bytes : 0;
  if (event.type === 'receipt') {
    const hash = typeof event.update_sha256 === 'string' ? event.update_sha256 : '';
    const checks = (event.checks ?? {}) as Record<string, unknown>;
    const verified =
      event.accepted === true &&
      checks.schema === true &&
      checks.round === true &&
      checks.replay === true &&
      checks.bounds === true;
    return { round, direction: 'out', bytes, hash, verified };
  }
  if (event.type === 'round_start') {
    const hash = typeof event.model_sha256 === 'string' ? event.model_sha256 : '';
    // The node page (Phase 4) verifies model_sha256 against the numbers it
    // holds in memory and only then records this row. Here we record the
    // projection-level fact: parameters arrived. `verified` is set by the
    // caller after its own hash check; default false keeps it honest.
    return { round, direction: 'in', bytes, hash, verified: false };
  }
  return null;
}

export function receiptText(row: ReceiptRow): string {
  if (row.direction === 'in') {
    return row.verified
      ? `Model weights received · round ${row.round} · 6 numbers · ${row.bytes} B · model ${shortHash(row.hash)} ✓ hash verified. Parameters only, no records.`
      : `Model weights received · round ${row.round} · 6 numbers · ${row.bytes} B · model ${shortHash(row.hash)}. Parameters only, no records.`;
  }
  return row.verified
    ? `Your update delivered · round ${row.round} · 6 numbers · ${row.bytes} B · receipt ${shortHash(row.hash)} ✓ matches what you sent. Parameters only, no records.`
    : `Your update delivered · round ${row.round} · 6 numbers · ${row.bytes} B · receipt ${shortHash(row.hash)}. Parameters only, no records.`;
}

function shortHash(hash: string): string {
  if (!hash) return '—';
  return hash.length > 8 ? `#${hash.slice(0, 8)}…` : `#${hash}`;
}

export const NODE_INFO_LINE =
  "This screen does not display model weights, and the server never sends you another device's weights. Your device needs the global weights to train, so it holds them in memory.";
