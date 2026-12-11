/**
 * Wire protocol mirror (FL_ARCHITECTURE 7). `fl/privacyfl/protocol.py` is
 * the single source of truth; this module builds the same canonical frames
 * (sorted keys, compact separators) the Python codec emits, so the SHA-256
 * of the exact bytes sent matches on both sides.
 */

export const FRAME_LIMIT = 2048;

export class FrameError extends Error {}

export interface HelloFrame {
  type: 'hello';
  code: string;
  profile: string;
  client_kind: string;
  n_train: number;
  proto_version: number;
}

export interface UpdateFrame {
  type: 'update';
  round: number;
  w: number[];
  b: number;
  n: number;
  metrics: { train_loss: number; global_mae_on_local_val: number };
}

export function canonicalFrameBytes(obj: Record<string, unknown>): Uint8Array {
  return new TextEncoder().encode(stableStringify(obj));
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value === 'number' || typeof value === 'boolean' || typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (typeof value === 'object') {
    const keys = Object.keys(value as Record<string, unknown>).sort();
    const parts = keys
      .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${stableStringify((value as Record<string, unknown>)[k])}`);
    return `{${parts.join(',')}}`;
  }
  return 'null';
}

function assertWeights(w: readonly number[], b: number): void {
  if (!Array.isArray(w) || w.length !== 5) throw new FrameError('w must have exactly 5 numbers');
  for (const v of w) {
    if (!Number.isFinite(v)) throw new FrameError('w must be finite');
    if (Math.abs(v) > 5) throw new FrameError('w value out of bounds (|x| <= 5)');
  }
  if (!Number.isFinite(b)) throw new FrameError('b must be finite');
  if (Math.abs(b) > 5) throw new FrameError('b out of bounds (|b| <= 5)');
}

export function encodeHello(hello: HelloFrame): Uint8Array {
  const bytes = canonicalFrameBytes({
    type: 'hello',
    code: hello.code,
    profile: hello.profile,
    client_kind: hello.client_kind,
    n_train: hello.n_train,
    proto_version: hello.proto_version,
  });
  if (bytes.length > FRAME_LIMIT) throw new FrameError('frame too large');
  return bytes;
}

export function encodeUpdate(update: UpdateFrame): Uint8Array {
  assertWeights(update.w, update.b);
  if (!Number.isInteger(update.n) || update.n < 1 || update.n > 100000) {
    throw new FrameError('n must be an integer in 1..100000');
  }
  const bytes = canonicalFrameBytes({
    type: 'update',
    round: update.round,
    w: [...update.w],
    b: update.b,
    n: update.n,
    metrics: {
      train_loss: update.metrics.train_loss,
      global_mae_on_local_val: update.metrics.global_mae_on_local_val,
    },
  });
  if (bytes.length > FRAME_LIMIT) throw new FrameError('frame too large');
  return bytes;
}

export type DataEventKind = 'upload' | 'share' | 'revoke' | 'reclassify' | 'delete';

export const DATA_EVENT_KINDS: readonly DataEventKind[] = [
  'upload',
  'share',
  'revoke',
  'reclassify',
  'delete',
];

export function encodeDataEvent(kind: DataEventKind): Uint8Array {
  if (!DATA_EVENT_KINDS.includes(kind)) throw new FrameError('bad data_event kind');
  const bytes = canonicalFrameBytes({ type: 'data_event', kind });
  if (bytes.length > FRAME_LIMIT) throw new FrameError('frame too large');
  return bytes;
}

export function encodePingPong(type: 'ping' | 'pong'): Uint8Array {
  return canonicalFrameBytes({ type });
}

export interface RoundStartFrame {
  type: 'round_start';
  round: number;
  w: number[];
  b: number;
  model_sha256: string;
  hparams?: Record<string, unknown>;
}

export interface ReceiptFrame {
  type: 'receipt';
  round: number;
  update_sha256: string;
  bytes: number;
  n_floats: number;
  payload_class: string;
  checks: { schema: boolean; round: boolean; replay: boolean; bounds: boolean };
  accepted: boolean;
}

export interface WelcomeFrame {
  type: 'welcome';
  node_id: string;
  profile_params?: Record<string, unknown>;
  seed: number;
  config?: Record<string, unknown>;
}

export interface RoundEndFrame {
  type: 'round_end';
  round: number;
  model_sha256: string;
  global_mae: number;
  global_r2: number;
}

export interface SessionEndFrame {
  type: 'session_end';
  status: 'done' | 'aborted';
  artifact_content_sha256: string;
}

export type IncomingFrame =
  | WelcomeFrame
  | RoundStartFrame
  | ReceiptFrame
  | RoundEndFrame
  | SessionEndFrame
  | { type: 'error'; code: string; message: string }
  | { type: 'ping' }
  | { type: 'pong' };

/** Parse one server frame. Never throws into the stream loop. */
export function decodeFrame(text: string): { frame: IncomingFrame } | { error: string } {
  let obj: unknown;
  try {
    obj = JSON.parse(text);
  } catch {
    return { error: 'not JSON' };
  }
  if (!obj || typeof obj !== 'object') return { error: 'not an object' };
  const f = obj as Record<string, unknown>;
  const type = typeof f.type === 'string' ? f.type : '';
  switch (type) {
    case 'welcome':
      return {
        frame: {
          type: 'welcome',
          node_id: String(f.node_id ?? ''),
          profile_params: (f.profile_params && typeof f.profile_params === 'object'
            ? f.profile_params
            : {}) as Record<string, unknown>,
          seed: typeof f.seed === 'number' ? f.seed : 42,
          config: (f.config && typeof f.config === 'object' ? f.config : {}) as Record<
            string,
            unknown
          >,
        },
      };
    case 'round_start': {
      const w = Array.isArray(f.w) ? (f.w as number[]) : [];
      const b = typeof f.b === 'number' ? f.b : 0;
      try {
        assertWeights(w, b);
      } catch (e) {
        return { error: e instanceof Error ? e.message : 'bad weights' };
      }
      return {
        frame: {
          type: 'round_start',
          round: typeof f.round === 'number' ? f.round : 0,
          w,
          b,
          model_sha256: typeof f.model_sha256 === 'string' ? f.model_sha256 : '',
          hparams: (f.hparams && typeof f.hparams === 'object'
            ? f.hparams
            : {}) as Record<string, unknown>,
        },
      };
    }
    case 'receipt': {
      const checks = (f.checks && typeof f.checks === 'object' ? f.checks : {}) as Record<
        string,
        unknown
      >;
      return {
        frame: {
          type: 'receipt',
          round: typeof f.round === 'number' ? f.round : 0,
          update_sha256: typeof f.update_sha256 === 'string' ? f.update_sha256 : '',
          bytes: typeof f.bytes === 'number' ? f.bytes : 0,
          n_floats: typeof f.n_floats === 'number' ? f.n_floats : 6,
          payload_class: String(f.payload_class ?? ''),
          checks: {
            schema: checks.schema === true,
            round: checks.round === true,
            replay: checks.replay === true,
            bounds: checks.bounds === true,
          },
          accepted: f.accepted === true,
        },
      };
    }
    case 'round_end':
      return {
        frame: {
          type: 'round_end',
          round: typeof f.round === 'number' ? f.round : 0,
          model_sha256: typeof f.model_sha256 === 'string' ? f.model_sha256 : '',
          global_mae: typeof f.global_mae === 'number' ? f.global_mae : 0,
          global_r2: typeof f.global_r2 === 'number' ? f.global_r2 : 0,
        },
      };
    case 'session_end':
      return {
        frame: {
          type: 'session_end',
          status: f.status === 'aborted' ? 'aborted' : 'done',
          artifact_content_sha256:
            typeof f.artifact_content_sha256 === 'string' ? f.artifact_content_sha256 : '',
        },
      };
    case 'error':
      return {
        frame: { type: 'error', code: String(f.code ?? ''), message: String(f.message ?? '') },
      };
    case 'ping':
      return { frame: { type: 'ping' } };
    case 'pong':
      return { frame: { type: 'pong' } };
    default:
      return { error: `unknown type: ${type}` };
  }
}
