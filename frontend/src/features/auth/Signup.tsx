/** Sign-up ceremony (T2.5) on the light AuthFrame:
 *  account → OTP → passphrase → Recovery Key → MFA → backup codes.
 *
 *  On completion the backend issues a full-scope token (this user just
 *  proved OTP + TOTP — same strength as a login), so we go straight to the
 *  dashboard; Recovery Key + backup codes wait there in a one-time overlay.
 *
 *  Crypto never leaves the browser: setupVault derives PWK → wraps KEK;
 *  only opaque blobs are POSTed (ADR-002 Option A / ADR-003 / I1–I3).
 */
import { lazy, Suspense, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

const AuthenticatorQr = lazy(() => import('../../components/QrCode'));

import AuthFrame from './AuthFrame';
import { pushSecrets } from './oneTimeCodes';
import { refreshSession } from './session';
import {
  confirmRecovery,
  mfaEnroll,
  mfaVerifyEnroll,
  register,
  registerKek,
  registerRecovery,
  verifyOtp,
} from './api';
import { setupVault, unlockWithPassphrase } from '../../crypto/vault-keys';

type Step = 'account' | 'otp' | 'passphrase' | 'recovery' | 'mfa' | 'backup';

const MIN_PASSWORD = 12;

function passwordStrength(pw: string): { label: string; score: number } {
  if (!pw) return { label: '', score: 0 };
  let score = 0;
  if (pw.length >= MIN_PASSWORD) score += 1;
  if (pw.length >= 16) score += 1;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score += 1;
  if (/\d/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw)) score += 1;
  if (score <= 2) return { label: 'Weak password', score };
  if (score <= 3) return { label: 'Good password', score };
  return { label: 'Strong password', score };
}

const STRENGTH_COLOR = ['var(--color-risk-critical)', 'var(--color-risk-medium)', 'var(--color-accent)'];

export default function Signup() {
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>('account');

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [otpInput, setOtpInput] = useState('');

  const [passphrase, setPassphrase] = useState('');
  const [recoveryKey, setRecoveryKey] = useState('');
  const [recoveryConfirmed, setRecoveryConfirmed] = useState(false);

  const [mfaSecret, setMfaSecret] = useState('');
  const [mfaUri, setMfaUri] = useState('');
  const [totpInput, setTotpInput] = useState('');
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [codesSaved, setCodesSaved] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const strength = passwordStrength(password);

  async function submitAccount(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < MIN_PASSWORD) {
      setError(`Password must be at least ${MIN_PASSWORD} characters`);
      return;
    }
    setBusy(true);
    try {
      const name = [firstName, lastName].filter(Boolean).join(' ').trim();
      await register({ email, password, name });
      setStep('otp');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setBusy(false);
    }
  }

  async function submitOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await verifyOtp(email, otpInput);
      setStep('passphrase');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OTP verification failed');
    } finally {
      setBusy(false);
    }
  }

  async function submitPassphrase(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (passphrase.length < MIN_PASSWORD) {
      setError(`Passphrase must be at least ${MIN_PASSWORD} characters`);
      return;
    }
    setBusy(true);
    try {
      // All client-side: PWK = Argon2id(passphrase, salt); KEK wrapped twice.
      const { blobs, recoveryKey } = await setupVault(passphrase);
      await registerKek({
        wrapped_kek_b64: blobs.wrapped_kek_b64,
        kdf_params: blobs.kdf_params,
        salt_b64: blobs.salt_b64,
      });
      await registerRecovery(blobs.recovery_wrapped_kek_b64, blobs.recovery_iv_b64);
      // Both blobs registered: put the KEK in the in-memory holder now so
      // the rest of the ceremony (and the dashboard behind the overlay)
      // runs unlocked — without this, finish() would bounce to /login.
      await unlockWithPassphrase(passphrase, {
        wrapped_kek_b64: blobs.wrapped_kek_b64,
        salt_b64: blobs.salt_b64,
        kdf_params: blobs.kdf_params,
      });
      setRecoveryKey(recoveryKey);
      setStep('recovery');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Key setup failed');
    } finally {
      setBusy(false);
    }
  }

  async function submitRecovery(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!recoveryConfirmed) {
      setError('Confirm you have saved the Recovery Key first');
      return;
    }
    setBusy(true);
    try {
      await confirmRecovery(new Date().toISOString());
      const enr = await mfaEnroll();
      setMfaSecret(enr.secret);
      setMfaUri(enr.qr_uri);
      setStep('mfa');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Recovery confirm failed');
    } finally {
      setBusy(false);
    }
  }

  async function submitMfa(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const r = await mfaVerifyEnroll(totpInput);
      setBackupCodes(r.backup_codes);
      setStep('backup');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid TOTP code');
    } finally {
      setBusy(false);
    }
  }

  async function finish() {
    if (!codesSaved) {
      setError('Tick the box once your codes are saved');
      return;
    }
    // Both secrets are shown exactly once, together, on the dashboard.
    pushSecrets({ recoveryKey, backupCodes });
    // The mfa/verify response carried the full-scope token (active bearer)
    // and the KEK holder was seeded at the passphrase step — go straight in.
    await refreshSession();
    navigate('/vault', { replace: true });
  }

  const stepIndex = { account: 0, otp: 1, passphrase: 2, recovery: 3, mfa: 4, backup: 5 }[step];

  return (
    <AuthFrame
      title={TITLE[step]}
      subtitle={SUBTITLE[step]}
      backTo={step === 'account' ? '/login' : undefined}
      link={{ to: '/login', label: 'Log in' }}
      progress={stepIndex / 5}
      progressLabel={`Step ${stepIndex + 1} of 6`}
      wide={step === 'recovery' || step === 'backup'}
    >
      {step === 'account' && (
        <form onSubmit={submitAccount}>
          <div className="auth-row">
            <label className="auth-field">
              <span className="auth-label">First name</span>
              <input value={firstName} onChange={(e) => setFirstName(e.target.value)} autoComplete="given-name" required />
            </label>
            <label className="auth-field">
              <span className="auth-label">Last name</span>
              <input value={lastName} onChange={(e) => setLastName(e.target.value)} autoComplete="family-name" required />
            </label>
          </div>
          <label className="auth-field">
            <span className="auth-label">Email address</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
          </label>
          <label className="auth-field">
            <span className="auth-label">Password</span>
            <span className="auth-input-wrap">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                minLength={MIN_PASSWORD}
                required
              />
              <button
                type="button"
                className="auth-eye"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((v) => !v)}
              >
                {showPassword ? <EyeOff /> : <Eye />}
              </button>
            </span>
            {strength.label && (
              <span className="auth-strength" style={{ color: STRENGTH_COLOR[strength.score <= 2 ? 0 : strength.score <= 3 ? 1 : 2] }}>
                {strength.label}
                <span className="auth-strength-bars" aria-hidden>
                  {[0, 1, 2, 3, 4].map((i) => (
                    <i key={i} style={{ background: i < strength.score ? STRENGTH_COLOR[strength.score <= 2 ? 0 : strength.score <= 3 ? 1 : 2] : 'var(--color-border)' }} />
                  ))}
                </span>
              </span>
            )}
          </label>
          {error && <div className="files-error" role="alert">{error}</div>}
          <p className="auth-terms">
            By creating an account, you agree to our <a href="/terms">Terms of Service</a> and have
            read and understood the <a href="/privacy">Privacy Policy</a>.
          </p>
          <button className="btn btn-primary auth-cta" disabled={busy}>
            {busy ? 'Creating…' : 'Continue'}
          </button>
        </form>
      )}

      {step === 'otp' && (
        <form onSubmit={submitOtp}>
          <p className="auth-note">
            Check your email for the six-digit verification code. In this local demo,
            the Head PC captures email in MailHog at http://localhost:8025.
          </p>
          <label className="auth-field">
            <span className="auth-label">6-digit code</span>
            <input
              className="auth-code"
              inputMode="numeric"
              pattern="\d{6}"
              maxLength={6}
              value={otpInput}
              onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ''))}
              autoFocus
              required
            />
          </label>
          {error && <div className="files-error" role="alert">{error}</div>}
          <button className="btn btn-primary auth-cta" disabled={busy || otpInput.length !== 6}>
            {busy ? 'Verifying…' : 'Verify email'}
          </button>
        </form>
      )}

      {step === 'passphrase' && (
        <form onSubmit={submitPassphrase}>
          <p className="auth-note">
            This passphrase encrypts your keys locally — the server never sees it. It cannot be
            reset without your Recovery Key.
          </p>
          <label className="auth-field">
            <span className="auth-label">Vault passphrase (min {MIN_PASSWORD} characters)</span>
            <input
              type="password"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              autoComplete="new-password"
              minLength={MIN_PASSWORD}
              required
            />
          </label>
          {error && <div className="files-error" role="alert">{error}</div>}
          <button className="btn btn-primary auth-cta" disabled={busy}>
            {busy ? 'Deriving keys…' : 'Create vault keys'}
          </button>
        </form>
      )}

      {step === 'recovery' && (
        <form onSubmit={submitRecovery}>
          <p className="auth-note">
            Shown exactly once. Without it, a forgotten passphrase means permanent vault loss.
          </p>
          <div className="auth-keybox tnum" data-testid="recovery-key">
            {recoveryKey}
          </div>
          <label className="auth-check">
            <input type="checkbox" checked={recoveryConfirmed} onChange={(e) => setRecoveryConfirmed(e.target.checked)} />
            <span>I have saved it somewhere safe</span>
          </label>
          {error && <div className="files-error" role="alert">{error}</div>}
          <button className="btn btn-primary auth-cta" disabled={busy}>
            {busy ? 'Confirming…' : 'I saved it — continue'}
          </button>
        </form>
      )}

      {step === 'mfa' && (
        <form onSubmit={submitMfa}>
          <p className="auth-note">
            Add this secret to your authenticator app (Google Authenticator, Aegis, 1Password…):
          </p>
          <div className="auth-keybox tnum">{mfaSecret}</div>
          <Suspense fallback={<p className="auth-note">Preparing authenticator QR…</p>}>
            <AuthenticatorQr value={mfaUri} label="Scan to add Privacy Vault to your authenticator" />
          </Suspense>
          <label className="auth-field">
            <span className="auth-label">6-digit code from the app</span>
            <input
              className="auth-code"
              inputMode="numeric"
              pattern="\d{6}"
              maxLength={6}
              value={totpInput}
              onChange={(e) => setTotpInput(e.target.value.replace(/\D/g, ''))}
              autoFocus
              required
            />
          </label>
          {error && <div className="files-error" role="alert">{error}</div>}
          <button className="btn btn-primary auth-cta" disabled={busy || totpInput.length !== 6}>
            {busy ? 'Verifying…' : 'Verify & continue'}
          </button>
        </form>
      )}

      {step === 'backup' && (
        <div>
          <p className="auth-note">Save these backup/recovery codes. Each works once for MFA sign-in or password recovery with an emailed code:</p>
          <div className="auth-codes-grid">
            {backupCodes.map((c) => (
              <span key={c} className="auth-code-chip tnum">{c}</span>
            ))}
          </div>
          <label className="auth-check">
            <input type="checkbox" checked={codesSaved} onChange={(e) => setCodesSaved(e.target.checked)} />
            <span>I have saved my backup codes</span>
          </label>
          {error && <div className="files-error" role="alert">{error}</div>}
          <button className="btn btn-primary auth-cta" onClick={() => void finish()}>
            Finish — go to my vault
          </button>
        </div>
      )}

      {step === 'account' && (
        <p className="auth-switch">
          Already registered? <Link to="/login">Log in</Link>
        </p>
      )}
    </AuthFrame>
  );
}

const TITLE: Record<Step, string> = {
  account: 'Create Your Account',
  otp: 'Verify Your Email',
  passphrase: 'Choose Your Vault Passphrase',
  recovery: 'Save Your Recovery Key',
  mfa: 'Add Two-Factor Auth',
  backup: 'Save Your Backup Codes',
};

const SUBTITLE: Record<Step, string> = {
  account: 'One vault for your most sensitive documents.',
  otp: 'We sent a 6-digit code to your email.',
  passphrase: 'This is separate from your login password.',
  recovery: 'The only way back if you ever lose your passphrase.',
  mfa: 'A second factor on every sign-in.',
  backup: 'Shown exactly once — store them offline.',
};

function Eye() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function EyeOff() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M17.94 17.94A10.4 10.4 0 0 1 12 19c-7 0-11-7-11-7a19.8 19.8 0 0 1 5.06-5.94M9.9 4.24A9.7 9.7 0 0 1 12 4c7 0 11 7 11 7a19.8 19.8 0 0 1-3.22 3.95" />
      <path d="m1 1 22 22" />
    </svg>
  );
}
