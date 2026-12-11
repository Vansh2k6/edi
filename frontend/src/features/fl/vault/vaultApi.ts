/**
 * Authenticated fetch for the vault node: the same memory-only token and
 * envelope as the rest of the app (auth/api.ts), with the shared refresh
 * retry on 401. Token lives in module memory only (invariant I4); nothing
 * here touches browser storage.
 */
import { getAuth, refresh, setAuth } from '../../auth/api';

const API = '/api/v1/fl';

interface Envelope<T> {
  status?: 'success' | 'error';
  data?: T;
  error?: { code?: string; message?: string } | null;
}

export class VaultApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const { accessToken } = getAuth();
  if (!accessToken) throw new VaultApiError(401, 'TOKEN_INVALID', 'Not signed in');
  const doFetch = (token: string) =>
    fetch(`${API}${path}`, {
      ...init,
      headers: {
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        Authorization: `Bearer ${token}`,
        ...init?.headers,
      },
    });
  let res = await doFetch(accessToken);
  if (res.status === 401) {
    try {
      const refreshed = await refresh();
      res = await doFetch(refreshed.access_token);
    } catch {
      throw new VaultApiError(401, 'TOKEN_INVALID', 'Session expired — sign in again');
    }
  }
  const body = (await res.json().catch(() => ({}))) as Envelope<T>;
  if (!res.ok || body.status !== 'success' || body.data === undefined || body.data === null) {
    throw new VaultApiError(
      res.status,
      body.error?.code ?? 'INTERNAL_ERROR',
      body.error?.message ?? `Request failed: ${res.status}`,
    );
  }
  return body.data;
}

export interface VaultRow {
  data_id: string;
  x: number[];
}

export interface VaultRowsResponse {
  rows: VaultRow[];
  count: number;
  generated_at: string;
}

/** POST /fl/vault-consent: records consent (audit + KV, TTL 2 h). */
export function giveVaultConsent(profile: string): Promise<{ consent: boolean; profile: string }> {
  return call('/vault-consent', { method: 'POST', body: JSON.stringify({ profile }) });
}

export function getVaultConsent(): Promise<{ consent: boolean; profile: string | null }> {
  return call('/vault-consent');
}

export function withdrawVaultConsent(): Promise<{ consent: boolean }> {
  return call('/vault-consent', { method: 'DELETE' });
}

export type AutoJoinResponse =
  | { status: 'ready'; session_id: string; profile: string; code: string; n_train: number }
  | { status: 'waiting'; reason: string }
  | { status: 'active_elsewhere' };

export function requestVaultParticipation(): Promise<AutoJoinResponse> {
  return call('/vault-join', { method: 'POST' });
}

/** GET /fl/vault-rows: caller's own feature rows only. Never logged. */
export function fetchVaultRows(): Promise<VaultRowsResponse> {
  return call('/vault-rows');
}

/** Keep auth module state consistent after a refresh (same helper the
 *  auth client uses); exported so the provider and tests share one path. */
export function syncRefreshedToken(accessToken: string, userId: string): void {
  setAuth({ userId, accessToken });
}
