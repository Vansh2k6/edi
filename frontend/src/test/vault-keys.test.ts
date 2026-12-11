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

  it('H2: recovery accepts BOTH blob shapes — separate IV and iv‖ct', async () => {
    const { blobs, recoveryKey } = await setupVault('h2 passphrase');
    const { getRecoveryKekForTest } = await import('./test-bridge');

    // Shape 1 (what /recovery-backup serves today): iv_b64 separate field.
    await recoverWithRecoveryKey(recoveryKey, blobs.recovery_wrapped_kek_b64, blobs.recovery_iv_b64);
    const kekViaIvField = getRecoveryKekForTest();
    lockVault();

    // Shape 2 (legacy/defensive): blob is iv‖ct, IV field empty.
    await recoverWithRecoveryKey(recoveryKey, blobs.recovery_wrapped_kek_b64, '');
    const kekViaConcat = getRecoveryKekForTest();
    lockVault();

    expect(Array.from(kekViaIvField)).toEqual(Array.from(kekViaConcat));
  });

  it('H3: rewrap issues a NEW Recovery Key the client can display and use', async () => {
    const { setupVault, unlockWithPassphrase } = await import('../crypto/vault-keys');
    const first = await setupVault('h3 original passphrase');
    await unlockWithPassphrase('h3 original passphrase', {
      wrapped_kek_b64: first.blobs.wrapped_kek_b64,
      salt_b64: first.blobs.salt_b64,
      kdf_params: first.blobs.kdf_params,
    });

    const { rewrapForNewPassphrase } = await import('../crypto/vault-keys');
    const rewrapped = await rewrapForNewPassphrase('h3 brand-new passphrase');

    // Without the fix, rewrapForNewPassphrase generated a recovery key and
    // wrapped the KEK with it but never surfaced it — an unusable backup.
    expect(rewrapped.recoveryKeyB58).toBeTruthy();
    expect(rewrapped.recoveryKeyB58).not.toBe(first.recoveryKey);

    // The returned key must actually unlock the rewrapped backup.
    lockVault();
    await recoverWithRecoveryKey(
      rewrapped.recoveryKeyB58!,
      rewrapped.recovery_wrapped_kek_b64,
      rewrapped.recovery_iv_b64,
    );
    const { getRecoveryKekForTest } = await import('./test-bridge');
    expect(getRecoveryKekForTest().length).toBe(32);
    lockVault();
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
    ct[5] = (ct[5] ?? 0) ^ 1;
    await expect(decryptFile(dek, iv, ct, 'dat_01')).rejects.toThrow(TamperedCiphertext);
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
