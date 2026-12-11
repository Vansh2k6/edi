import { useEffect, useState } from 'react';

import { parsePublicFrame, publicReducer, initialPublicState, type PublicState } from './publicState';
import { wsUrl } from '../admin/useAdminStream';

/**
 * Read the audience token from the URL fragment and scrub it immediately
 * (FL-D9). Returns the token; the fragment is removed from the address bar
 * and history entry in the same tick.
 */
export function readAndScrubFragment(key: string): string | null {
  const hash = window.location.hash;
  if (!hash || hash.length < 2) return null;
  const params = new URLSearchParams(hash.slice(1));
  const value = params.get(key);
  if (value) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
  return value;
}

/** Audience stream: /ws/public, token in the first message only. */
export function usePublicStream(token: string | null): { state: PublicState; connected: boolean } {
  const [state, setState] = useState<PublicState>(initialPublicState);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!token) return;
    const ws = new WebSocket(wsUrl('public'));
    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'auth', token }));
      setConnected(true);
    };
    ws.onmessage = (ev) => {
      try {
        const frame = parsePublicFrame(JSON.parse(String(ev.data)));
        if (frame) setState((prev) => publicReducer(prev, frame));
      } catch {
        /* ignore */
      }
    };
    ws.onclose = () => setConnected(false);
    ws.onerror = () => setConnected(false);
    return () => {
      try {
        ws.close();
      } catch {
        /* noop */
      }
    };
  }, [token]);

  return { state, connected };
}
