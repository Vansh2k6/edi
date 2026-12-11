import { useCallback, useEffect, useRef, useState } from 'react';

import { adminReducer, initialAdminState, parseAdminEvent, type AdminState } from './adminState';

/** WS origins for the three channels (FL_ARCHITECTURE 10.1, 14). */
export function wsUrl(channel: 'admin' | 'node' | 'public'): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/api/v1/fl/ws/${channel}`;
}

export interface AdminStream {
  state: AdminState;
  connected: boolean;
  error: string | null;
  startSession: (config?: Record<string, unknown>) => Promise<string | null>;
  control: (action: 'start' | 'abort' | 'revoke-codes', sessionId: string) => Promise<boolean>;
  addLocalNodes: (sessionId: string, profiles: string[], rogue?: 'rows' | 'poison') => Promise<boolean>;
  fetchArtifact: (sessionId: string) => Promise<Record<string, unknown> | null>;
  fetchLedger: (sessionId: string) => Promise<{ entries: Record<string, unknown>[]; head: string } | null>;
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
export function useAdminStream(getToken: () => string | null): AdminStream {
  const [state, setState] = useState<AdminState>(initialAdminState);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [joinCode, setJoinCode] = useState<string | null>(null);
  const [audienceToken, setAudienceToken] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const sinceRef = useRef(0);
  const tokenRef = useRef(getToken);
  tokenRef.current = getToken;

  const apply = useCallback((frame: unknown) => {
    if (frame && typeof frame === 'object') {
      const seq = (frame as Record<string, unknown>).seq;
      if (typeof seq === 'number') sinceRef.current = Math.max(sinceRef.current, seq);
    }
    const event = parseAdminEvent(frame);
    if (event) setState((prev) => adminReducer(prev, event));
  }, []);

  const connect = useCallback(
    (sid: string) => {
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
      };
      ws.onmessage = (ev) => {
        try {
          apply(JSON.parse(String(ev.data)));
        } catch {
          /* ignore non-JSON frames */
        }
      };
      ws.onerror = () => setError('Admin stream error');
      ws.onclose = () => setConnected(false);
    },
    [apply],
  );

  useEffect(() => () => {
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
    async (action: 'start' | 'abort' | 'revoke-codes', sid: string) => {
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
        return { entries, head: String(data.head ?? '') };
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
      setState(initialAdminState);
      connect(sid);
    },
    [connect],
  );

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
