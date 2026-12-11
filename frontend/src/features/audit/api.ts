/** Audit trail & security alerts API client (Phase 5, ARCHITECTURE §6.7). */
import { getAuth } from '../auth/api';

const API = '/api/v1/audit';

export interface AuditEntry {
  seq: number;
  audit_id: string;
  subject_ref: string;
  action: string;
  resource: string;
  at: string;
  ip_hash: string | null;
  payload: string;
  prev_hmac: string;
  hmac: string;
  hash_chain_valid: boolean;
}

export interface SecurityAlert {
  alert_id: string;
  user_id: string | null;
  severity: 'low' | 'medium' | 'high' | 'critical';
  alert_type: string;
  description: string;
  status: 'open' | 'acknowledged' | 'resolved';
  resolution_note: string | null;
  created_at: string;
}

interface Envelope<T> {
  status?: 'success' | 'error';
  data?: T;
  error?: { code: string; message: string } | null;
}

async function authCall<T>(path: string, init?: RequestInit): Promise<T> {
  const { accessToken } = getAuth();
  if (!accessToken) throw new Error('Not signed in');
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      Authorization: `Bearer ${accessToken}`,
      ...init?.headers,
    },
  });
  const body = (await res.json().catch(() => ({}))) as Envelope<T>;
  if (!res.ok || body.status !== 'success' || body.data === undefined || body.data === null) {
    throw new Error(body.error?.message ?? `Request failed: ${res.status}`);
  }
  return body.data;
}

export function getAuditTrail(opts: { action?: string; resource?: string; page?: number } = {}) {
  const qs = new URLSearchParams();
  if (opts.action) qs.set('action', opts.action);
  if (opts.resource) qs.set('resource', opts.resource);
  if (opts.page) qs.set('page', String(opts.page));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return authCall<{
    entries: AuditEntry[];
    total: number;
    page: number;
    chain_valid: boolean;
  }>(`/trail${suffix}`);
}

export function getUserAlerts(opts: { severity?: string; status?: string } = {}) {
  const qs = new URLSearchParams();
  if (opts.severity) qs.set('severity', opts.severity);
  if (opts.status) qs.set('status', opts.status);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return authCall<{ alerts: SecurityAlert[]; total: number }>(`/alerts${suffix}`);
}

export function acknowledgeAlert(alertId: string) {
  return authCall<SecurityAlert>(`/alerts/${encodeURIComponent(alertId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'acknowledged' }),
  });
}
