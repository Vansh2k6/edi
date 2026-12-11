import { useCallback, useEffect, useRef, useState } from 'react';

import { headReducer, initialHeadState, parseHeadEvent, type HeadState } from './headState';

/** WS origins for the three channels (FL_ARCHITECTURE 10.1, 14). */
export function wsUrl(channel: 'admin' | 'node' | 'public'): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/api/v1/fl/ws/${channel}`;
}

export interface HeadStream {
  state: HeadState;
  connected: boolean;
  error: string | null;
  startSession: (config?: Record<string, unknown>) => Promise<string | null>;
  control: (action: 'start' | 'abort' | 'revoke-codes' | 'run-round' | 'stop', sessionId: string) => Promise<boolean>;
  addLocalNodes: (sessionId: string, profiles: string[], rogue?: 'rows' | 'poison') => Promise<boolean>;
  fetchArtifact: (sessionId: string) => Promise<Record<string, unknown> | null>;
  fetchLedger: (sessionId: string) => Promise<{ entries: Record<string, unknown>[]; head: string; canonical_bodies?: string[] } | null>;
  sessionId: string | null;
  joinCode: string | null;
  audienceToken: string | null;
  setSession: (id: string) => void;
}

/**
 * Admin stream hook. REST first (create session), then /ws/admin with the
 * access token in the FIRST message (never the URL, 8.3). Reconnect replay
 * uses `since` (last seq seen). Tokens stay in module memory via the auth
 * client; nothing is persisted (I4).
 */
export function useHeadStream(getToken: () => string | null): HeadStream {
  const [state, setState] = useState<HeadState>(initialHeadState);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [joinCode, setJoinCode] = useState<string | null>(null);
  const [audienceToken, setAudienceToken] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const heartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const reconnectRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeSessionRef = useRef<string | null>(null);
  const sinceRef = useRef(0);
  const tokenRef = useRef(getToken);
  tokenRef.current = getToken;

  const apply = useCallback((frame: unknown) => {
    if (frame && typeof frame === 'object') {
      const seq = (frame as Record<string, unknown>).seq;
      if (typeof seq === 'number') sinceRef.current = Math.max(sinceRef.current, seq);
    }
    const event = parseHeadEvent(frame);
    if (event) setState((prev) => headReducer(prev, event));
  }, []);

  const connect = useCallback(
    function openStream(sid: string) {
      activeSessionRef.current = sid;
      if (heartbeatRef.current) clearInterval(heartbeatRef.current);
      if (reconnectRef.current) clearTimeout(reconnectRef.current);
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          /* already closed */
        }
      }
      const ws = new WebSocket(wsUrl('admin'));
      wsRef.current = ws;
      ws.onopen = () => {
        const token = tokenRef.current();
        if (!token) {
          setError('Not signed in');
          ws.close();
          return;
        }
        ws.send(
          JSON.stringify({
            type: 'auth',
            access_token: token,
            session_id: sid,
            since: sinceRef.current || undefined,
          }),
        );
        setConnected(true);
        heartbeatRef.current = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'ping' }));
        }, 15000);
      };
      ws.onmessage = (ev) => {
        try {
          apply(JSON.parse(String(ev.data)));
        } catch {
          /* ignore non-JSON frames */
        }
      };
      ws.onerror = () => setError('Admin stream error');
      ws.onclose = event => {
        if (wsRef.current !== ws) return;
        if (heartbeatRef.current) clearInterval(heartbeatRef.current);
        setConnected(false);
        if (activeSessionRef.current === sid && event.code !== 4401 && event.code !== 4403) {
          reconnectRef.current = setTimeout(() => openStream(sid), 1500);
        }
      };
    },
    [apply],
  );

  useEffect(() => () => {
    activeSessionRef.current = null;
    if (heartbeatRef.current) clearInterval(heartbeatRef.current);
    if (reconnectRef.current) clearTimeout(reconnectRef.current);
    try {
      wsRef.current?.close();
    } catch {
      /* noop */
    }
  }, []);

  const rest = useCallback(
    async (path: string, init?: RequestInit) => {
      const token = tokenRef.current();
      const res = await fetch(path, {
        ...init,
        headers: {
          ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...init?.headers,
        },
      });
      const body = (await res.json().catch(() => ({}))) as {
        status?: string;
        data?: unknown;
        error?: { message?: string };
      };
      if (!res.ok || body.status !== 'success' || body.data === undefined) {
        throw new Error(body.error?.message ?? `Request failed: ${res.status}`);
      }
      return body.data as Record<string, unknown>;
    },
    [],
  );

  const startSession = useCallback(
    async (config?: Record<string, unknown>) => {
      try {
        const data = await rest('/api/v1/fl/sessions', {
          method: 'POST',
          body: JSON.stringify(config ?? {}),
        });
        const sid = String(data.session_id ?? '');
        sinceRef.current = 0;
        setState(initialHeadState);
        setError(null);
        setSessionId(sid || null);
        setJoinCode(typeof data.join_code === 'string' ? data.join_code : null);
        setAudienceToken(typeof data.audience_token === 'string' ? data.audience_token : null);
        if (sid) connect(sid);
        return sid || null;
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not create session');
        return null;
      }
    },
    [rest, connect],
  );

  const control = useCallback(
    async (action: 'start' | 'abort' | 'revoke-codes' | 'run-round' | 'stop', sid: string) => {
      try {
        await rest(`/api/v1/fl/sessions/${sid}/${action}`, { method: 'POST' });
        return true;
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Control action failed');
        return false;
      }
    },
    [rest],
  );

  const addLocalNodes = useCallback(
    async (sid: string, profiles: string[], rogue?: 'rows' | 'poison') => {
      try {
        await rest(`/api/v1/fl/sessions/${sid}/local-nodes`, {
          method: 'POST',
          body: JSON.stringify({ profiles, ...(rogue ? { rogue } : {}) }),
        });
        return true;
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not add simulated node');
        return false;
      }
    },
    [rest],
  );

  const fetchArtifact = useCallback(
    async (sid: string) => {
      try {
        const data = await rest(`/api/v1/fl/sessions/${sid}/artifact`);
        return data as Record<string, unknown>;
      } catch {
        return null;
      }
    },
    [rest],
  );

  const fetchLedger = useCallback(
    async (sid: string) => {
      try {
        const data = await rest(`/api/v1/fl/sessions/${sid}/transfer-log`);
        const entries = Array.isArray(data.entries)
          ? (data.entries as Record<string, unknown>[])
          : [];
        const canonical_bodies = Array.isArray(data.canonical_bodies) && data.canonical_bodies.every(x => typeof x === 'string')
          ? data.canonical_bodies as string[] : undefined;
        return { entries, head: String(data.head ?? ''), canonical_bodies };
      } catch {
        return null;
      }
    },
    [rest],
  );

  const setSession = useCallback(
    (sid: string) => {
      setSessionId(sid);
      sinceRef.current = 0;
      setState(initialHeadState);
      connect(sid);
    },
    [connect],
  );

  useEffect(() => {
    let cancelled = false;
    void rest('/api/v1/fl/active-session').then(data => {
      if (cancelled || activeSessionRef.current || !data.session || typeof data.session !== 'object') return;
      const saved = data.session as Record<string, unknown>;
      const sid = String(saved.session_id ?? '');
      if (!sid) return;
      setSessionId(sid);
      setJoinCode(typeof saved.join_code === 'string' && saved.join_code ? saved.join_code : null);
      setAudienceToken(typeof saved.audience_token === 'string' && saved.audience_token ? saved.audience_token : null);
      setState({ ...initialHeadState, status: saved.status === 'done' ? 'done' : saved.status === 'aborted' ? 'aborted' : saved.status === 'running' ? 'running' : 'lobby',
        config: saved.config as Record<string, unknown>, ledgerHead: String(saved.ledger_head ?? '') });
      connect(sid);
    }).catch(() => { /* A fresh Head has no session yet. */ });
    return () => { cancelled = true; };
  }, [rest, connect]);

  return {
    state,
    connected,
    error,
    startSession,
    control,
    addLocalNodes,
    fetchArtifact,
    fetchLedger,
    sessionId,
    joinCode,
    audienceToken,
    setSession,
  };
}
