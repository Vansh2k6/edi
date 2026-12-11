/**
 * Vault node engine (FL v1.2, FL-D37). The signed-in browser IS the FL
 * node: it joins /fl/ws/node with client_kind "vault", and on each
 * round_start it fetches its OWN feature rows from GET /fl/vault-rows,
 * trains on base synthetic rows + live rows, and sends one update.
 *
 * Privacy shape (identical to the browser node): weight numbers live only
 * in local variables/refs inside this hook -- never in React state and
 * never rendered. UI state holds receipts, counters and status only.
 * Vault feature rows x[5] never leave this device and are never logged;
 * file names, categories and sizes are never sent in any FL frame.
 *
 * A page reload ends the node (WebSocket closes; nothing persists).
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { wsUrl } from '../head/useHeadStream';
import { modelHash, sha256HexPure } from '../engine/sha256';
import { PROFILES } from '../engine/profiles';
import {
  decodeFrame,
  encodeDataEvent,
  encodeHello,
  encodeUpdate,
  type DataEventKind,
  type RoundStartFrame,
} from '../engine/protocol';
import { trainLocal, type LinearModel } from '../engine/trainer';
import {
  nodeReducer,
  initialNodeState,
  receiptFromEvent,
  type NodeState,
} from '../node/nodeState';
import { fetchVaultRows, VaultApiError } from './vaultApi';
import { buildVaultTrainingSet, vaultRoundSeed } from './training';
import { subscribeVaultEvents } from './notify';

export interface VaultNodeJoinOptions {
  code: string;
  profile: string;
  nTrain: number;
}

export interface VaultCounters {
  filesSeen: number | null;
  newSinceLastRound: number | null;
  lastTrigger: string | null;
  lastTriggerAt: number | null;
  lastRound: number | null;
}

export type VaultNodeStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'training'
  | 'sign-in-again'
  | 'closed';

export interface VaultNodePublic {
  state: NodeState;
  connected: boolean;
  status: VaultNodeStatus;
  counters: VaultCounters;
  joinError: string | null;
  trainingRound: number | null;
  join: (opts: VaultNodeJoinOptions) => void;
  leave: () => void;
}

const INITIAL_COUNTERS: VaultCounters = {
  filesSeen: null,
  newSinceLastRound: null,
  lastTrigger: null,
  lastTriggerAt: null,
  lastRound: null,
};

/**
 * Standalone vault node hook (used by LearnPage and by tests through a
 * fake WebSocket/recorder). The context provider wraps this hook.
 */
export function useVaultNode(): VaultNodePublic {
  const [state, setState] = useState<NodeState>(initialNodeState);
  const [connected, setConnected] = useState(false);
  const [status, setStatus] = useState<VaultNodeStatus>('idle');
  const [counters, setCounters] = useState<VaultCounters>(INITIAL_COUNTERS);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [trainingRound, setTrainingRound] = useState<number | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const connectionEpoch = useRef(0);
  const profileRef = useRef<string>('bank');
  const seedRef = useRef<number>(42);
  const configRef = useRef<Record<string, unknown>>({});
  const pendingSentRef = useRef<Map<number, Uint8Array>>(new Map());
  const busyRef = useRef(false);
  const lastFilesSeenRef = useRef<number | null>(null);
  const pendingEventsRef = useRef<number>(0);

  const onRoundStart = useCallback(async (frame: RoundStartFrame, rawBytes: number) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    const epoch = connectionEpoch.current;
    const profileName = profileRef.current;
    const profile = PROFILES[profileName];
    if (!profile) return;
    const computed = modelHash([...frame.w, frame.b]);
    if (computed !== frame.model_sha256) {
      setState((prev) => nodeReducer(prev, { kind: 'hash_mismatch' }));
      return;
    }
    setState((prev) =>
      nodeReducer(prev, {
        kind: 'receipt',
        row: { round: frame.round, direction: 'in', bytes: rawBytes, hash: frame.model_sha256, verified: true },
      }),
    );
    if (busyRef.current) return;
    busyRef.current = true;
    setTrainingRound(frame.round);
    setStatus('training');
    try {
      let rows: Awaited<ReturnType<typeof fetchVaultRows>>['rows'] = [];
      try {
        const fetched = await fetchVaultRows();
        rows = fetched.rows;
        if (epoch !== connectionEpoch.current) return;
      } catch (e) {
        if (e instanceof VaultApiError && e.status === 401) {
          setStatus('sign-in-again');
          setJoinError('Session expired — sign in again to keep learning.');
          return;
        }
        throw e;
      }
      const liveCount = rows.length;
      const built = buildVaultTrainingSet({
        profile,
        rows,
        sessionSeed: seedRef.current,
        round: frame.round,
        config: configRef.current,
      });
      const cfg = configRef.current;
      const init: LinearModel = { w: [...frame.w], b: frame.b };
      const result = await trainLocal(built.train, built.val, {
        epochs: typeof cfg.local_epochs === 'number' ? cfg.local_epochs : 2,
        lr: typeof cfg.lr === 'number' ? cfg.lr : 0.3,
        batch: typeof cfg.batch === 'number' ? cfg.batch : 32,
        sampleWeight: built.sampleWeight,
        nextUnit: vaultRoundSeed(seedRef.current, profileName, frame.round),
        init,
        onEpoch: () => new Promise<void>((resolve) => setTimeout(resolve, 0)),
      });
      const sent = encodeUpdate({
        type: 'update',
        round: frame.round,
        w: result.model.w,
        b: result.model.b,
        n: built.nReported,
        metrics: {
          train_loss: Math.max(0, result.trainLoss),
          global_mae_on_local_val: Math.max(0, result.globalMaeOnLocalVal),
        },
      });
      if (epoch !== connectionEpoch.current) return;
      pendingSentRef.current.set(frame.round, sent);
      wsRef.current?.send(new TextDecoder().decode(sent));

      const prevSeen = lastFilesSeenRef.current;
      lastFilesSeenRef.current = liveCount;
      setCounters({
        filesSeen: liveCount,
        newSinceLastRound: prevSeen === null ? liveCount : Math.max(0, liveCount - prevSeen),
        lastTrigger: countersRef.current.lastTrigger,
        lastTriggerAt: countersRef.current.lastTriggerAt,
        lastRound: frame.round,
      });
    } catch {
      if (epoch === connectionEpoch.current) setJoinError('Training failed on this device.');
    } finally {
      if (epoch === connectionEpoch.current) {
        busyRef.current = false;
        setTrainingRound(null);
        setStatus((prev) => (prev === 'training' ? 'connected' : prev));
      }
    }
  }, []);

  const countersRef = useRef<VaultCounters>(INITIAL_COUNTERS);
  countersRef.current = counters;

  const join = useCallback(
    ({ code, profile, nTrain }: VaultNodeJoinOptions) => {
      connectionEpoch.current += 1;
      busyRef.current = false;
      profileRef.current = profile;
      pendingSentRef.current.clear();
      setJoinError(null);
      setState(initialNodeState);
      setCounters(INITIAL_COUNTERS);
      lastFilesSeenRef.current = null;
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          /* already closed */
        }
      }
      setStatus('connecting');
      const ws = new WebSocket(wsUrl('node'));
      wsRef.current = ws;
      ws.onopen = () => {
        if (wsRef.current !== ws) return;
        const hello = encodeHello({
          type: 'hello',
          code,
          profile,
          client_kind: 'vault',
          n_train: nTrain,
          proto_version: 1,
        });
        ws.send(new TextDecoder().decode(hello));
        setConnected(true);
        setStatus('connected');
        const prof = PROFILES[profile];
        setState((prev) =>
          nodeReducer(prev, { kind: 'welcome', profile, ownRows: prof ? prof.nTrain : nTrain }),
        );
      };
      ws.onmessage = (ev) => {
        if (wsRef.current !== ws || ws.readyState !== WebSocket.OPEN) return;
        const decoded = decodeFrame(String(ev.data));
        if ('error' in decoded) return;
        const frame = decoded.frame;
        if (frame.type === 'welcome') {
          seedRef.current = frame.seed;
          configRef.current = frame.config ?? {};
          const prof = PROFILES[profile];
          setState((prev) =>
            nodeReducer(prev, { kind: 'welcome', profile, ownRows: prof ? prof.nTrain : null }),
          );
          return;
        }
        if (frame.type === 'round_start') {
          void onRoundStart(frame, new TextEncoder().encode(String(ev.data)).length);
          return;
        }
        if (frame.type === 'receipt') {
          const sent = pendingSentRef.current.get(frame.round);
          const sentHash = sent ? sha256HexPure(sent) : null;
          const verified =
            frame.accepted === true &&
            frame.checks.schema &&
            frame.checks.round &&
            frame.checks.replay &&
            frame.checks.bounds &&
            sentHash !== null &&
            sentHash === frame.update_sha256;
          if (sentHash !== null && sentHash !== frame.update_sha256) {
            setState((prev) => nodeReducer(prev, { kind: 'hash_mismatch' }));
          }
          pendingSentRef.current.delete(frame.round);
          setState((prev) =>
            nodeReducer(prev, {
              kind: 'receipt',
              row: {
                round: frame.round,
                direction: 'out',
                bytes: frame.bytes,
                hash: frame.update_sha256,
                verified,
              },
            }),
          );
          return;
        }
        if (frame.type === 'error') {
          setJoinError(
            frame.code === 'PROFILE_TAKEN'
              ? 'That profile is already connected. Pick another.'
              : `Error: ${frame.code}`,
          );
          return;
        }
        void receiptFromEvent;
      };
      ws.onclose = () => {
        if (wsRef.current !== ws) return;
        setConnected(false);
        setStatus((prev) => (prev === 'closed' ? prev : 'idle'));
      };
      ws.onerror = () => { if (wsRef.current === ws) setConnected(false); };
    },
    [onRoundStart],
  );

  const leave = useCallback(() => {
    connectionEpoch.current += 1;
    setStatus('closed');
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        /* already closed */
      }
      wsRef.current = null;
    }
    setConnected(false);
    wsRef.current = null;
    pendingSentRef.current.clear();
  }, []);

  // Vault events -> data_event{kind} on the open socket. The kind only.
  useEffect(
    () =>
      subscribeVaultEvents((kind: DataEventKind) => {
        const ws = wsRef.current;
        pendingEventsRef.current += 1;
        setCounters((prev) => ({
          ...prev,
          lastTrigger: kind,
          lastTriggerAt: Date.now(),
        }));
        if (!ws || ws.readyState !== WebSocket.OPEN) return;
        try {
          ws.send(new TextDecoder().decode(encodeDataEvent(kind)));
        } catch {
          /* socket closing; the event is dropped, never queued with data */
        }
      }),
    [],
  );

  useEffect(
    () => () => {
      connectionEpoch.current += 1;
      try {
        wsRef.current?.close();
      } catch {
        /* noop */
      }
    },
    [],
  );

  return { state, connected, status, counters, joinError, trainingRound, join, leave };
}
