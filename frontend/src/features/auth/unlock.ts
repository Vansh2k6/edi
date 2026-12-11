/** Unlock bridge: connects the auth session to the vault key hierarchy.
 *
 *  unlockVault():  GET /vault/keys → unwrap KEK with passphrase (memory only)
 *  lockVault():    clears session keys AND access token
 *
 *  Nothing here persists keys or tokens (invariant I4). The bridge syncs the
 *  upload/download pipeline's bearer token with the auth client's token so
 *  both talk to the API with the same memory-only credential.
 */
import {
  getAuth,
  clearAuth,
} from './api';
import { refreshSession } from './session';
import { clearInMemoryShareUrls } from '../sharing/api';
import { setAccessToken } from '../vault/upload-pipeline';
import {
  isUnlocked,
  lockVault as lockKeys,
  unlockWithPassphrase,
  type StoredBlobs,
} from '../../crypto/vault-keys';

/** Sync the pipeline's bearer token from the auth client's memory token. */
export function syncPipelineToken(): void {
  setAccessToken(getAuth().accessToken);
}

export async function unlockVault(passphrase: string): Promise<void> {
  syncPipelineToken();
  const { accessToken } = getAuth();
  if (!accessToken) throw new Error('Not signed in');

  const res = await fetch('/api/v1/vault/keys', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  // Real backend envelope (H5 contract): {status, data, error} — ARCH §6.
  const body = (await res.json()) as {
    status?: 'success' | 'error';
    data?: { wrapped_kek_b64: string; salt_b64: string; kdf_params: StoredBlobs['kdf_params'] };
    error?: { message: string };
  };
  if (!res.ok || body.status !== 'success' || !body.data) {
    throw new Error(body.error?.message ?? 'Could not load vault keys');
  }

  await unlockWithPassphrase(passphrase, {
    wrapped_kek_b64: body.data.wrapped_kek_b64,
    salt_b64: body.data.salt_b64,
    kdf_params: body.data.kdf_params,
  });
  refreshSession(); // shell re-reads lock state (key holder is the only source, I4)
}

export function lockVault(): void {
  lockKeys();
  clearAuth();
  clearInMemoryShareUrls();
  setAccessToken(null);
  refreshSession();
}

export { isUnlocked };
