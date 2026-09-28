import { afterEach, describe, expect, it, vi } from 'vitest';
import { lockVault, unlockVault } from './unlock';
import { getAuth, setAuth } from './api';
import { isUnlocked, lockVault as lockKeys } from '../../crypto/vault-keys';

afterEach(() => {
  lockVault();
  vi.unstubAllGlobals();
});

describe('unlock bridge', () => {
  it('unlockVault fetches blobs then unlocks keys in memory (wrong passphrase fails closed)', async () => {
    // Prepare a real wrapped-KEK blob via the crypto layer.
    const { setupVault } = await import('../../crypto/vault-keys');
    const { blobs } = await setupVault('bridge-pass-1');
    lockKeys();

    const fetchMock = vi.fn(async (url: string | URL) => {
      expect(String(url)).toBe('/api/v1/vault/keys');
      return new Response(
        JSON.stringify({
          status: 'success',
          data: {
            wrapped_kek_b64: blobs.wrapped_kek_b64,
            salt_b64: blobs.salt_b64,
            kdf_params: blobs.kdf_params,
          },
          error: null,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', fetchMock);
    setAuth({ userId: 'u1', accessToken: 'tok' });

    await expect(unlockVault('wrong-passphrase')).rejects.toThrow();
    expect(isUnlocked()).toBe(false); // failed unlock leaves vault locked

    await unlockVault('bridge-pass-1');
    expect(isUnlocked()).toBe(true);
  });

  it('lockVault clears both keys and auth token', async () => {
    const { setupVault, unlockWithPassphrase } = await import('../../crypto/vault-keys');
    const { blobs } = await setupVault('bridge-pass-2');
    await unlockWithPassphrase('bridge-pass-2', {
      wrapped_kek_b64: blobs.wrapped_kek_b64,
      salt_b64: blobs.salt_b64,
      kdf_params: blobs.kdf_params,
    });
    setAuth({ userId: 'u1', accessToken: 'tok' });
    expect(isUnlocked()).toBe(true);
    expect(getAuth().accessToken).toBe('tok');

    lockVault();
    expect(isUnlocked()).toBe(false);
    expect(getAuth().accessToken).toBeNull();
  });
});
