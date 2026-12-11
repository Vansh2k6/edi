/** Admin API client (ARCHITECTURE §6.8, metadata-only). */
import { getAuth } from '../auth/api';
import type { AuditEntry, SecurityAlert } from '../audit/api';

const API = '/api/v1/admin';

export interface AdminStats {
  total_users: number;
  total_files: number;
  total_size_bytes: number;
  active_shares: number;
  open_alerts: number;
  audit_chain_valid: boolean;
  audit_records: number;
}

export interface AdminUserRow {
  user_id: string;
  email: string;
  name: string | null;
  role: string;
  identity_status: string;
  mfa_status: string;
  file_count: number;
  created_at: string | null;
}

export interface AuditIntegrity {
  chain_valid: boolean;
  checked: number;
  broken_at: number | null;
  last_verified: string;
}

interface Envelope<T> {
  status?: 'success' | 'error';
  data?: T;
  error?: { code: string; message: string } | null;
}

async function adminCall<T>(path: string, init?: RequestInit): Promise<T> {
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

export function getAdminStats() {
  return adminCall<AdminStats>('/stats');
}

export function getAdminUsers(search?: string) {
  const qs = search ? `?search=${encodeURIComponent(search)}` : '';
  return adminCall<{ users: AdminUserRow[]; total: number }>(`/users${qs}`);
}

export function updateAdminUser(userId: string, body: { identity_status?: string; role?: string }) {
  return adminCall<{ user_id: string; identity_status: string; role: string }>(
    `/users/${encodeURIComponent(userId)}`,
    { method: 'PATCH', body: JSON.stringify(body) },
  );
}

export function getAdminAuditTrail(action?: string) {
  const qs = action ? `?action=${encodeURIComponent(action)}` : '';
  return adminCall<{ entries: AuditEntry[]; total: number }>(`/audit/trail${qs}`);
}

export function verifyAdminAuditIntegrity() {
  return adminCall<AuditIntegrity>('/audit/integrity');
}

export async function exportAdminAuditCsv(): Promise<string> {
  const { accessToken } = getAuth();
  if (!accessToken) throw new Error('Not signed in');
  const res = await fetch(`${API}/audit/export`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error('Export failed');
  return res.text();
}

export function getAdminAlerts() {
  return adminCall<{ alerts: SecurityAlert[]; total: number }>('/alerts');
}

export function resolveAdminAlert(alertId: string, status: string, resolution_note?: string) {
  return adminCall<SecurityAlert>(`/alerts/${encodeURIComponent(alertId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ status, resolution_note }),
  });
}
