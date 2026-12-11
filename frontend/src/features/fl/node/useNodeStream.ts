import { useCallback, useEffect, useRef, useState } from 'react';

import { wsUrl } from '../admin/useAdminStream';
import { modelHash, sha256HexPure } from '../engine/sha256';
import { splitProfile } from '../engine/generator';
import { PROFILES } from '../engine/profiles';
import { decodeFrame, encodeHello, encodeUpdate, type RoundStartFrame } from '../engine/protocol';
import { mulberry32, streamSeed } from '../engine/prng';
import { trainLocal, type LinearModel } from '../engine/trainer';
import { initialNodeState, nodeReducer, receiptFromEvent, type NodeState } from './nodeState';

/**
 * Browser node engine (Phase 4). The page trains for real on synthetic
 * profile data generated locally, but the UI state only ever holds
 * receipts: {round, direction, bytes, hash, verified}. Weight numbers
 * live only in local variables inside this hook so the received model
 * can be hash-checked and trained on; they are never put into React
 * state and never rendered.
 */
export interface NodeJoinOptions {
  code: string;
  profile: string;
}

export function useNodeStream() {
  const [state, setState] = useState<NodeState>(initialNodeState);
  const [connected, setConnected] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [trainingRound, setTrainingRound] = useState<number | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const profileRef = useRef<string>('bank');
  const seedRef = useRef<number>(42);
  const configRef = useRef<Record<string, unknown>>({});
  const trainRef = useRef<{ x: number[][]; y: number[] } | null>(null);
  const valRef = useRef<{ x: number[][]; y: number[] } | null>(null);
  const pendingSentRef = useRef<Map<number, Uint8Array>>(new Map());
  const busyRef = useRef(false);

  const ensureData = useCallback((profileName: string) => {
    if (!trainRef.current) {
      const profile = PROFILES[profileName];
      if (!profile) return;
      const { train, val } = splitProfile(profile, seedRef.current);
      trainRef.current = { x: train.x, y: train.y };
      valRef.current = { x: val.x, y: val.y };
    }
  }, []);

  const onRoundStart = useCallback(
    async (frame: RoundStartFrame, rawBytes: number) => {
      const profileName = profileRef.current;
      ensureData(profileName);
      const train = trainRef.current;
      const val = valRef.current;
      if (!train || !val) return;
      // Hash-check the received numbers before trusting them.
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
      try {
        const cfg = { ...configRef.current, ...(frame.hparams ?? {}) };
        const init: LinearModel = { w: [...frame.w], b: frame.b };
        const result = await trainLocal(
          { ...train, ageRaw: [], category: [], shareCount: [], mismatch: [], longExpiry: [], profile: profileName },
          { ...val, ageRaw: [], category: [], shareCount: [], mismatch: [], longExpiry: [], profile: profileName },
          {
            epochs: typeof cfg.local_epochs === 'number' ? cfg.local_epochs : 2,
            lr: typeof cfg.lr === 'number' ? cfg.lr : 0.3,
            batch: typeof cfg.batch === 'number' ? cfg.batch : 32,
            nextUnit: mulberry32(streamSeed(seedRef.current, profileName, `train_r${frame.round}`)),
            init,
            onEpoch: () => new Promise<void>((resolve) => setTimeout(resolve, 0)),
          },
        );
        const sent = encodeUpdate({
          type: 'update',
          round: frame.round,
          w: result.model.w,
          b: result.model.b,
          n: result.n,
          metrics: {
            train_loss: Math.max(0, result.trainLoss),
            global_mae_on_local_val: Math.max(0, result.globalMaeOnLocalVal),
          },
        });
        pendingSentRef.current.set(frame.round, sent);
        wsRef.current?.send(new TextDecoder().decode(sent));
        // The server receipt (below) adds the single 'out' row once the
        // coordinator confirms it; the hash check is against `sent`.
      } catch {
        setJoinError('Training failed on this device.');
      } finally {
        busyRef.current = false;
        setTrainingRound(null);
      }
    },
    [ensureData],
  );

  const connect = useCallback(
    (code: string, profile: string, nTrain: number) => {
      void nTrain;
      profileRef.current = profile;
      trainRef.current = null;
      valRef.current = null;
      pendingSentRef.current.clear();
      setJoinError(null);
      setState(initialNodeState);
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          /* closed */
        }
      }
      const ws = new WebSocket(wsUrl('node'));
      wsRef.current = ws;
      ws.onopen = () => {
        const hello = encodeHello({
          type: 'hello',
          code,
          profile,
          client_kind: 'browser',
          n_train: nTrain,
          proto_version: 1,
        });
        ws.send(new TextDecoder().decode(hello));
        setConnected(true);
        const prof = PROFILES[profile];
        setState((prev) =>
          nodeReducer(prev, { kind: 'welcome', profile, ownRows: prof ? prof.nTrain : nTrain }),
        );
      };
      ws.onmessage = (ev) => {
        const decoded = decodeFrame(String(ev.data));
        if ('error' in decoded) return;
        const frame = decoded.frame;
        if (frame.type === 'welcome') {
          seedRef.current = frame.seed;
          configRef.current = frame.config ?? {};
          ensureData(profile);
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
          setJoinError(frame.code === 'PROFILE_TAKEN' ? 'That profile is already connected. Pick another.' : `Error: ${frame.code}`);
          return;
        }
        // Legacy projection-shaped frames (receiptFromEvent) are ignored:
        // the browser node speaks the flat node protocol directly.
        void receiptFromEvent;
      };
      ws.onclose = () => setConnected(false);
      ws.onerror = () => setConnected(false);
    },
    [ensureData, onRoundStart],
  );

  useEffect(
    () => () => {
      try {
        wsRef.current?.close();
      } catch {
        /* noop */
      }
    },
    [],
  );

  return { state, connected, connect, joinError, trainingRound };
}
