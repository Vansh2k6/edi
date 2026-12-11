import { useCallback, useEffect, useRef, useState } from 'react';

import { wsUrl } from '../admin/useAdminStream';
import { initialNodeState, nodeReducer, receiptFromEvent, type NodeState } from './nodeState';

/**
 * Node stream (Phase 4 browser node will use this). For Phase 3 the receipt
 * UI is built and tested; the page itself stays a placeholder until the
 * browser engine lands. Receipts ONLY: round_start/receipt are converted to
 * {round, direction, bytes, hash, verified} rows. No numbers reach state.
 *
 * Phase 4 note: after receiving round_start the page verifies model_sha256
 * against the numbers it holds in memory and calls markVerified() — the
 * row's `verified` flag must stay false until that check passes.
 */
export function useNodeStream() {
  const [state, setState] = useState<NodeState>(initialNodeState);
  const [connected, setConnected] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);

  const connect = useCallback((code: string, profile: string, nTrain: number) => {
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
      ws.send(
        JSON.stringify({
          type: 'hello',
          code,
          profile,
          client_kind: 'browser',
          n_train: nTrain,
          proto_version: 1,
        }),
      );
      setConnected(true);
      setState((prev) => nodeReducer(prev, { kind: 'welcome', profile, ownRows: nTrain }));
    };
    ws.onmessage = (ev) => {
      try {
        const frame = JSON.parse(String(ev.data)) as Record<string, unknown>;
        const row = receiptFromEvent(frame);
        if (row) setState((prev) => nodeReducer(prev, { kind: 'receipt', row }));
        if (frame.type === 'welcome') {
          const nTrainWelcome = typeof frame.n_train === 'number' ? frame.n_train : null;
          setState((prev) => nodeReducer(prev, { kind: 'welcome', profile, ownRows: nTrainWelcome ?? nTrain }));
        }
      } catch {
        /* ignore */
      }
    };
    ws.onclose = () => setConnected(false);
    ws.onerror = () => setConnected(false);
  }, []);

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

  return { state, connected, connect };
}
