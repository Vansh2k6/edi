import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import Signup from '../features/auth/Signup';
import OnboardingSecretsOverlay from '../features/auth/OnboardingSecretsOverlay';
import { consumeSecrets, peekSecrets } from '../features/auth/oneTimeCodes';

// --- Mocked boundaries (envelope shape per ARCH §6, real backend contract) ---
vi.mock('../features/auth/api', () => ({
  register: vi.fn().mockResolvedValue({ user_id: 'usr_1', dev_otp: '123456' }),
  verifyOtp: vi.fn().mockResolvedValue({ access_token: 'onb-token' }),
  registerKek: vi.fn().mockResolvedValue({ kek_id: 'kek_1' }),
  registerRecovery: vi.fn().mockResolvedValue({ backup_id: 'rec_1' }),
  confirmRecovery: vi.fn().mockResolvedValue({ confirmed: true }),
  mfaEnroll: vi.fn().mockResolvedValue({
    qr_uri: 'otpauth://totp/PrivacyVault:user%40example.com?secret=ABC234&issuer=PrivacyVault',
    secret: 'ABC234',
    issuer: 'PrivacyVault',
  }),
  mfaVerifyEnroll: vi.fn().mockResolvedValue({
    backup_codes: ['aaaa1111', 'bbbb2222'],
    access_token: 'full-token',
    user_id: 'usr_1',
  }),
}));

// NOTE: mock paths resolve relative to THIS file (src/test), so the crypto
// module is one level up — Signup imports it as ../../crypto/vault-keys from
// features/auth, which lands on the same src/crypto/vault-keys.
// Argon2id in hash-wasm is too slow for jsdom CI — stub the crypto boundary.
vi.mock('../crypto/vault-keys', () => ({
  setupVault: vi.fn().mockResolvedValue({
    blobs: {
      wrapped_kek_b64: 'wk',
      kdf_params: { m: 65536, t: 3, p: 1 },
      salt_b64: 's',
      recovery_wrapped_kek_b64: 'rw',
      recovery_iv_b64: 'iv',
    },
    recoveryKey: 'TEST-RECOVERY-KEY',
  }),
  unlockWithPassphrase: vi.fn().mockResolvedValue(undefined),
}));

import {
  confirmRecovery,
  mfaEnroll,
  mfaVerifyEnroll,
  registerKek,
  registerRecovery,
} from '../features/auth/api';

function renderSignup() {
  return render(
    // The /vault route mirrors the real app: the one-time overlay lives there.
    <MemoryRouter initialEntries={['/signup']}>
      <Routes>
        <Route path="/signup" element={<Signup />} />
        <Route path="/vault" element={<OnboardingSecretsOverlay />} />
      </Routes>
    </MemoryRouter>,
  );
}

/** Walk account → otp → passphrase → mfa (QR visible). */
async function walkToMfa(user: ReturnType<typeof userEvent.setup>) {
  renderSignup();

  // Step 1: account
  await user.type(screen.getByLabelText(/first name/i), 'Ava');
  await user.type(screen.getByLabelText(/last name/i), 'Chen');
  await user.type(screen.getByLabelText(/email address/i), 'user@example.com');
  await user.type(screen.getByLabelText(/^password/i), 'long-enough-password-1');
  await user.click(screen.getByRole('button', { name: /continue/i }));

  // Step 2: OTP (dev_otp displayed until SMTP lands)
  expect(await screen.findByText('123456')).toBeInTheDocument();
  await user.type(screen.getByLabelText(/6-digit code/i), '123456');
  await user.click(screen.getByRole('button', { name: /verify email/i }));

  // Step 3: passphrase
  expect(await screen.findByLabelText(/vault passphrase/i)).toBeInTheDocument();
  await user.type(screen.getByLabelText(/vault passphrase/i), 'a-long-vault-passphrase');
  await user.click(screen.getByRole('button', { name: /create vault keys/i }));

  // Step 4: MFA — QR visible, no recovery/backup step in between
  expect(await screen.findByTestId('mfa-qr')).toBeInTheDocument();
}

/** MFA code entry + submit → secrets pushed, navigation to /vault attempted. */
async function submitTotp(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/6-digit code from the app/i), '654321');
  await user.click(screen.getByRole('button', { name: /verify & continue/i }));
  await waitFor(() => expect(peekSecrets()).not.toBeNull());
}

beforeEach(() => {
  consumeSecrets();
  vi.clearAllMocks();
});

describe('signup ceremony (4 steps, secrets only in the overlay)', () => {
  it('walks account → otp → passphrase → mfa and pushes secrets right after TOTP', async () => {
    const user = userEvent.setup();
    await walkToMfa(user);
    expect(screen.getByText('ABC234')).toBeInTheDocument();
    expect(registerKek).toHaveBeenCalledOnce();

    await submitTotp(user);
    expect(mfaVerifyEnroll).toHaveBeenCalledWith('654321');
  });

  it('renders no Recovery Key or backup-code UI during any signup step', async () => {
    const user = userEvent.setup();
    await walkToMfa(user);

    // No step of the signup ceremony carries the one-time secrets UI:
    // the old recovery-key keybox and backup-codes grid are gone.
    expect(screen.queryByTestId('recovery-key')).toBeNull();
    expect(document.querySelector('.auth-codes-grid')).toBeNull();
    expect(within(document.querySelector('.auth-card') ?? document.body).queryByText(/recovery key/i)).toBeNull();
    expect(within(document.querySelector('.auth-card') ?? document.body).queryByText(/backup codes/i)).toBeNull();

    // After TOTP the secrets exist in memory for the overlay — but the
    // signup card itself still never shows them.
    await submitTotp(user);
    expect(peekSecrets()).toEqual({ recoveryKey: 'TEST-RECOVERY-KEY', backupCodes: ['aaaa1111', 'bbbb2222'] });
  });

  it('registers recovery + confirms it server-side without any display step', async () => {
    const user = userEvent.setup();
    await walkToMfa(user);

    // Backend contract unchanged: blobs registered + confirmed invisibly
    // during the passphrase step (the user is never asked to display them).
    expect(registerKek).toHaveBeenCalledOnce();
    expect(registerRecovery).toHaveBeenCalledOnce();
    expect(confirmRecovery).toHaveBeenCalledOnce();
    expect(mfaEnroll).toHaveBeenCalledOnce();
  });

  it('overlay on /vault is the only place the secrets render, exactly once', async () => {
    const user = userEvent.setup();
    await walkToMfa(user);
    await submitTotp(user);

    // Navigation landed on /vault → the overlay mounts with BOTH secrets.
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByTestId('overlay-recovery-key').textContent).toBe('TEST-RECOVERY-KEY');
    expect(within(dialog).getByText('aaaa1111')).toBeInTheDocument();
    expect(within(dialog).getByText('bbbb2222')).toBeInTheDocument();

    // Dismissal consumes them — a remount never re-shows (one-time display).
    await user.click(within(dialog).getByRole('checkbox'));
    await user.click(within(dialog).getByRole('button', { name: /save & continue/i }));
    expect(peekSecrets()).toBeNull();

    // Unmount + remount: no secrets anywhere.
    const { unmount } = render(
      <MemoryRouter>
        <OnboardingSecretsOverlay />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    unmount();
  });
});
