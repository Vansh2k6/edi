/** Live session state (replaces the static MOCK_SESSION wiring).
 *
 *  Single source of truth for what the shell renders: identity from
 *  GET /auth/me, key state from the in-memory KEK holder (I4 — the only
 *  place unlock state can live). Screens call `refreshSession()` after
 *  login/logout/unlock/lock.
 */
import { useCallback, useEffect, useState } from 'react';

import { clearAuth, getAuth, getMe, refresh, logout as apiLogout, type MeResponse } from './api';
import { isUnlocked, lockVault as lockKeys } from '../../crypto/vault-keys';
import { setAccessToken } from '../vault/upload-pipeline';
import { clearInMemoryShareUrls } from '../sharing/api';

export interface LiveSession {
  /** Null until /auth/me answers — the shell renders a signed-out shell. */
  me: MeResponse | null;
  unlocked: boolean;
  loading: boolean;
}

const listeners = new Set<() => void>();

/** Force every mounted shell to re-read identity + key state. */
export function refreshSession(): void {
  for (const fn of listeners) fn();
}

export function useLiveSession(): LiveSession & { signOut: () => Promise<void> } {
  const [state, setState] = useState<LiveSession>({
    me: null,
    unlocked: isUnlocked(),
    loading: true,
  });

  const reload = useCallback(async () => {
    try {
      if (!getAuth().accessToken) await refresh();
      const me = await getMe();
      setAccessToken(getAuth().accessToken);
      setState({ me, unlocked: isUnlocked(), loading: false });
    } catch {
      // Expired/invalid token: fall back to a signed-out shell (memory-only
      // token per I4 — nothing to restore automatically).
      clearAuth();
      lockKeys();
      setAccessToken(null);
      setState({ me: null, unlocked: false, loading: false });
    }
  }, []);

  useEffect(() => {
    listeners.add(reload);
    void reload();
    return () => {
      listeners.delete(reload);
    };
  }, [reload]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!getAuth().accessToken) return;
      void refresh().then(() => {
        setAccessToken(getAuth().accessToken);
        refreshSession();
      }).catch(() => { clearAuth(); lockKeys(); setAccessToken(null); refreshSession(); });
    }, 10 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);

  const signOut = useCallback(async () => {
    await apiLogout();
    lockKeys();
    clearAuth();
    setAccessToken(null);
    clearInMemoryShareUrls();
    refreshSession();
    setState({ me: null, unlocked: isUnlocked(), loading: false });
  }, []);

  return { ...state, signOut };
}
