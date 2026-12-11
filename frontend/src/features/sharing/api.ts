/** Phase 4 Sharing API client + client-side DEK re-wrapping & public decrypt.
 *
 *  Security invariants:
 *  - I1/I2/I5: The Share Key never leaves the browser. Only its SHA-256 hash
 *    (`share_key_hash` / `X-Share-Proof`) and DEKs re-wrapped under it cross
 *    the wire.
 *  - I4: Created share URLs (containing `#key=...`) live strictly in module
 *    RAM (`createdUrls`), never in browser web storage. Reload clears
 *    them, and the UI explains honestly that the link cannot be reconstructed.
 */
import { fromBase64 } from '../../crypto/aes';
import { ChecksumMismatch } from '../../crypto/errors';
import { sha256Hex } from '../../crypto/sha2';
import {
  buildShareUrl,
  encodeShareKey,
  generateShareKey,
  hashShareKey,
  mintShareId,
  rewrapDekForShare,
  unwrapDekFromShare,
} from '../../crypto/share';
import { decryptFile, decryptFilename, unwrapDek } from '../../crypto/vault-keys';
import { getAuth } from '../auth/api';
import { notifyVaultEvent } from '../fl/vault/notify';

const API = '/api/v1/shares';

export type PermissionType = 'read' | 'download';
export type AccessMode = 'one_time' | 'unlimited';
export type ShareStatus = 'active' | 'expired' | 'revoked' | 'consumed';

export interface ShareSummary {
  share_id: string;
  data_ids: string[];
  permission_type: PermissionType;
  recipient_label: string | null;
  access_mode: AccessMode;
  expires_at: string;
  revoked_at: string | null;
  consumed_at: string | null;
  access_count: number;
  last_device: string | null;
  last_accessed_at: string | null;
  item_count: number;
  created_at: string;
  status: ShareStatus;
}

export interface ShareDetail extends ShareSummary {
  items: Array<{ data_id: string; rewrapped_dek_b64: string }>;
}

export interface ShareableFile {
  data_id: string;
  filename: string;
  wrapped_dek_b64: string;
  category?: string;
  size_bytes?: number;
}

export interface PublicShareItem {
  data_id: string;
  filename: string;
  size_bytes: number;
}

export interface PublicShareAccess {
  share_id: string;
  permission_type: PermissionType;
  access_mode: AccessMode;
  recipient_label: string | null;
  expires_at: string;
  items: PublicShareItem[];
}

export function detectDeviceName(): string {
  if (typeof navigator === 'undefined') return 'Browser client';
  const ua = navigator.userAgent || '';
  const low = ua.toLowerCase();
  const os = low.includes('windows')
    ? 'Windows PC'
    : low.includes('macintosh') || low.includes('mac os')
      ? 'macOS'
      : low.includes('linux')
        ? 'Linux PC'
        : low.includes('iphone') || low.includes('ipad')
          ? 'iPhone/iPad'
          : low.includes('android')
            ? 'Android'
            : '';
  const browser = low.includes('edg/')
    ? 'Edge'
    : low.includes('chrome/')
      ? 'Chrome'
      : low.includes('firefox/')
        ? 'Firefox'
        : low.includes('safari/')
          ? 'Safari'
          : '';
  if (os && browser) return `${os} · ${browser}`;
  return os || browser || 'Browser client';
}

interface Envelope<T> {
  status?: 'success' | 'error';
  data?: T;
  error?: { code: string; message: string } | null;
}

// Module-memory map of links created in this session (cleared on reload/signout).
const createdUrls = new Map<string, string>();

export function getInMemoryShareUrl(shareId: string): string | null {
  return createdUrls.get(shareId) ?? null;
}

export function clearInMemoryShareUrls(): void {
  createdUrls.clear();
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

async function publicCall<T>(
  path: string,
  proofHex: string,
  deviceName?: string,
): Promise<T> {
  const device = (deviceName ?? '').trim() || detectDeviceName();
  const res = await fetch(`${API}${path}`, {
    headers: {
      'X-Share-Proof': proofHex,
      'X-Device-Name': device,
    },
  });
  const body = (await res.json().catch(() => ({}))) as Envelope<T>;
  if (!res.ok || body.status !== 'success' || body.data === undefined || body.data === null) {
    throw new Error(body.error?.message ?? 'Link unavailable');
  }
  return body.data;
}

export async function createShare(input: {
  files: ShareableFile[];
  expiresInHours: number;
  permissionType: PermissionType;
  recipientLabel?: string;
  accessMode?: AccessMode;
  origin?: string;
}): Promise<{ share: ShareSummary; shareUrl: string }> {
  if (input.files.length === 0) {
    throw new Error('Select at least one file to share');
  }
  const shareId = mintShareId();
  const shareKey = generateShareKey();
  const [shareKeyB58, shareKeyHash] = await Promise.all([
    encodeShareKey(shareKey),
    hashShareKey(shareKey),
  ]);

  const items: Array<{ data_id: string; rewrapped_dek_b64: string }> = [];
  for (const f of input.files) {
    const dek = await unwrapDek({ wrapped_dek_b64: f.wrapped_dek_b64 }, f.data_id);
    const rewrapped = await rewrapDekForShare(shareKey, dek, shareId, f.data_id);
    items.push({ data_id: f.data_id, rewrapped_dek_b64: rewrapped });
  }

  const label = input.recipientLabel?.trim();
  const share = await authCall<ShareSummary>('', {
    method: 'POST',
    body: JSON.stringify({
      share_id: shareId,
      data_ids: input.files.map((f) => f.data_id),
      expires_in_hours: input.expiresInHours,
      permission_type: input.permissionType,
      recipient_label: label ? label : null,
      access_mode: input.accessMode ?? 'unlimited',
      share_key_hash: shareKeyHash,
      items,
    }),
  });

  const origin =
    input.origin ?? (typeof window !== 'undefined' ? window.location.origin : 'http://localhost');
  notifyVaultEvent('share');
  const shareUrl = buildShareUrl(origin, share.share_id, shareKeyB58);
  createdUrls.set(share.share_id, shareUrl);
  return { share, shareUrl };
}

export async function listShares(): Promise<ShareSummary[]> {
  const data = await authCall<{ shares: ShareSummary[]; total: number }>('');
  return data.shares;
}

export async function getShareDetail(shareId: string): Promise<ShareDetail> {
  return authCall<ShareDetail>(`/${encodeURIComponent(shareId)}`);
}

export async function updateShare(
  shareId: string,
  patch: {
    accessMode?: AccessMode;
    recipientLabel?: string | null;
    expiresInHours?: number;
  },
): Promise<ShareSummary> {
  const payload: Record<string, unknown> = {};
  if (patch.accessMode !== undefined) payload.access_mode = patch.accessMode;
  if (patch.recipientLabel !== undefined) payload.recipient_label = patch.recipientLabel;
  if (patch.expiresInHours !== undefined) payload.expires_in_hours = patch.expiresInHours;
  return authCall<ShareSummary>(`/${encodeURIComponent(shareId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function revokeShare(
  shareId: string,
): Promise<{ share_id: string; revoked: boolean; revoked_at: string }> {
  const res = await authCall<{ share_id: string; revoked: boolean; revoked_at: string }>(
    `/${encodeURIComponent(shareId)}`,
    { method: 'DELETE' },
  );
  createdUrls.delete(shareId);
  notifyVaultEvent('revoke');
  return res;
}

interface WirePublicAccess {
  share_id: string;
  permission_type: PermissionType;
  access_mode?: AccessMode;
  recipient_label?: string | null;
  expires_at: string;
  items: Array<{
    data_id: string;
    filename_ct_b64: string;
    filename_iv_b64: string;
    rewrapped_dek_b64: string;
    iv_b64: string;
    size_bytes: number;
  }>;
}

export async function accessPublicShare(
  shareId: string,
  shareKey: Uint8Array,
  deviceName?: string,
): Promise<PublicShareAccess> {
  const proofHex = await hashShareKey(shareKey);
  const data = await publicCall<WirePublicAccess>(
    `/${encodeURIComponent(shareId)}/access`,
    proofHex,
    deviceName,
  );
  const items = await Promise.all(
    data.items.map(async (item) => {
      const dek = await unwrapDekFromShare(shareKey, item.rewrapped_dek_b64, shareId, item.data_id);
      const filename = await decryptFilename(
        dek,
        item.filename_iv_b64,
        item.filename_ct_b64,
        item.data_id,
      );
      return {
        data_id: item.data_id,
        filename,
        size_bytes: item.size_bytes,
      };
    }),
  );
  return {
    share_id: data.share_id,
    permission_type: data.permission_type,
    access_mode: data.access_mode ?? 'unlimited',
    recipient_label: data.recipient_label ?? null,
    expires_at: data.expires_at,
    items,
  };
}

interface WirePublicDownload {
  data_id: string;
  ciphertext_b64: string;
  rewrapped_dek_b64: string;
  iv_b64: string;
  checksum_sha256: string;
  filename_ct_b64: string;
  filename_iv_b64: string;
  expires_at: string;
}

export async function downloadSharedFile(
  shareId: string,
  dataId: string,
  shareKey: Uint8Array,
  deviceName?: string,
): Promise<{ filename: string; bytes: Uint8Array }> {
  const proofHex = await hashShareKey(shareKey);
  const d = await publicCall<WirePublicDownload>(
    `/${encodeURIComponent(shareId)}/download/${encodeURIComponent(dataId)}`,
    proofHex,
    deviceName,
  );
  const ct = fromBase64(d.ciphertext_b64);
  const actual = await sha256Hex(ct);
  if (actual !== d.checksum_sha256) {
    throw new ChecksumMismatch('Ciphertext checksum mismatch — blob tampered or corrupted');
  }
  const dek = await unwrapDekFromShare(shareKey, d.rewrapped_dek_b64, shareId, dataId);
  const bytes = await decryptFile(dek, fromBase64(d.iv_b64), ct, dataId);
  const filename = await decryptFilename(dek, d.filename_iv_b64, d.filename_ct_b64, dataId);
  return { filename, bytes };
}
