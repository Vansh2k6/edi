import { afterEach, describe, expect, it } from 'vitest';
import { ChecksumMismatch, TamperedCiphertext, WrongPassphrase } from '../crypto/errors';
import {
  decryptFile,
  decryptFilename,
  encryptFile,
  encryptFilename,
  generateFileDek,
  isUnlocked,
  lockVault,
  recoverWithRecoveryKey,
  setupVault,
  unwrapDek,
  wrapDek,
} from '../crypto/vault-keys';
import { fromBase64, decryptWithRaw } from '../crypto/aes';
import { LABELS } from '../crypto/labels';

afterEach(() => lockVault());

describe('vault key hierarchy', () => {
  it('setup → unlock round trip keeps keys in memory only', async () => {
    const { blobs, recoveryKey } = await setupVault('my secret passphrase');
    expect(isUnlocked()).toBe(false); // setup does not unlock by itself
    const { unlockWithPassphrase } = await import('../crypto/vault-keys');
    await unlockWithPassphrase('my secret passphrase', {
      wrapped_kek_b64: blobs.wrapped_kek_b64,
      salt_b64: blobs.salt_b64,
      kdf_params: blobs.kdf_params,
    });
    expect(isUnlocked()).toBe(true);
    lockVault();
    expect(isUnlocked()).toBe(false);
    expect(recoveryKey.length).toBeGreaterThan(20);
  });

  it('wrong passphrase throws typed WrongPassphrase', async () => {
    const { blobs } = await setupVault('right passphrase');
    const { unlockWithPassphrase } = await import('../crypto/vault-keys');
    await expect(
      unlockWithPassphrase('wrong passphrase', {
        wrapped_kek_b64: blobs.wrapped_kek_b64,
        salt_b64: blobs.salt_b64,
        kdf_params: blobs.kdf_params,
      }),
    ).rejects.toThrow(WrongPassphrase);
  });

  it('recovery key regains the same vault (SEC-04 core)', async () => {
    const { blobs, recoveryKey } = await setupVault('forgotten passphrase');
    // The recovery blob decrypts to the SAME KEK that the passphrase wraps.
    const kekViaPass = (
      await import('../crypto/vault-keys')
    ).unwrapKekWithPassphrase;
    const kekA = await kekViaPass('forgotten passphrase', {
      wrapped_kek_b64: blobs.wrapped_kek_b64,
      salt_b64: blobs.salt_b64,
      kdf_params: blobs.kdf_params,
    });
    await recoverWithRecoveryKey(recoveryKey, blobs.recovery_wrapped_kek_b64, '');
    const { getRecoveryKekForTest } = await import('./test-bridge');
    const kekB = getRecoveryKekForTest();
    expect(Array.from(kekB)).toEqual(Array.from(kekA));
    lockVault();
  });

  it('corrupt recovery key is rejected by checksum before any unwrap', async () => {
    const { recoveryKey } = await setupVault('some passphrase');
    const bad = (recoveryKey[0] === '1' ? '2' : '1') + recoveryKey.slice(1);
    await expect(recoverWithRecoveryKey(bad, 'AAAA', '')).rejects.toThrow(ChecksumMismatch);
  });
});

describe('per-file DEK operations', () => {
  it('wrap/unwrap DEK binds to data_id (AAD mismatch → tamper error)', async () => {
    const { blobs } = await setupVault('passphrase xyz');
    const { unlockWithPassphrase } = await import('../crypto/vault-keys');
    await unlockWithPassphrase('passphrase xyz', {
      wrapped_kek_b64: blobs.wrapped_kek_b64,
      salt_b64: blobs.salt_b64,
      kdf_params: blobs.kdf_params,
    });
    const dek = await generateFileDek();
    const wrapped = await wrapDek(dek, 'dat_01');
    const back = await unwrapDek(wrapped, 'dat_01');
    expect(Array.from(back)).toEqual(Array.from(dek));
    await expect(unwrapDek(wrapped, 'dat_02')).rejects.toThrow(TamperedCiphertext);
    lockVault();
  });

  it('file encrypt/decrypt round trips and detects tampering', async () => {
    const dek = await generateFileDek();
    const payload = crypto.getRandomValues(new Uint8Array(1024));
    const { iv, ct } = await encryptFile(dek, payload, 'dat_01');
    const back = await decryptFile(dek, iv, ct, 'dat_01');
    expect(Array.from(back)).toEqual(Array.from(payload));
    ct[5] ^= 1;
    expect(() => decryptFile(dek, iv, ct, 'dat_01')).rejects.toThrow(TamperedCiphertext);
  });

  it('filename encrypt/decrypt round trips (ADR-006)', async () => {
    const dek = await generateFileDek();
    const { filename_iv_b64, filename_ct_b64 } = await encryptFilename(
      dek,
      'hiv_report_rahul.pdf',
      'dat_01',
    );
    const name = await decryptFilename(dek, filename_iv_b64, filename_ct_b64, 'dat_01');
    expect(name).toBe('hiv_report_rahul.pdf');
    await expect(
      decryptFilename(dek, filename_iv_b64, filename_ct_b64, 'dat_02'),
    ).rejects.toThrow(TamperedCiphertext);
  });
});
