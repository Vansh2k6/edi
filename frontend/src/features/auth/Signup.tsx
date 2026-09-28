/** Sign-up ceremony (T2.5 minimal slice):
 *  register → OTP → passphrase setup → Recovery Key (one-time display,
 *  forced confirm) → MFA (secret + otpauth URI) → backup codes → done.
 *
 *  Crypto never leaves the browser: setupVault derives PWK → wraps KEK;
 *  only opaque blobs are POSTed (ADR-002 Option A / ADR-003 / I1–I3).
 *  dev_otp is shown because SMTP/MailHog is not wired yet (Phase 1 note).
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import CeremonyScreen from '../ceremony/CeremonyScreen';
import {
  confirmRecovery,
  mfaEnroll,
  mfaVerifyEnroll,
  register,
  registerKek,
  registerRecovery,
  verifyOtp,
} from './api';
import { setupVault } from '../../crypto/vault-keys';

type Step =
  | 'credentials'
  | 'otp'
  | 'passphrase'
  | 'recovery'
  | 'mfa'
  | 'backup'
  | 'done';

const MIN_PASSWORD = 12;

export default function Signup() {
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>('credentials');

  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [devOtp, setDevOtp] = useState('');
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

  useEffect(() => {
    if (step !== 'done') return;
    const t = setTimeout(() => navigate('/login', { replace: true }), 1200);
    return () => clearTimeout(t);
  }, [step, navigate]);

  async function submitCredentials(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < MIN_PASSWORD) {
      setError(`Password must be at least ${MIN_PASSWORD} characters`);
      return;
    }
    setBusy(true);
    try {
      const r = await register({ email, password, name });
      setDevOtp(r.dev_otp); // dev convenience until SMTP lands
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

  function finish() {
    if (codesSaved) setStep('done');
    else setError('Tick the box once your codes are saved');
  }

  const title: Record<Step, string> = {
    credentials: 'Create your account',
    otp: 'Verify your email',
    passphrase: 'Choose your vault passphrase',
    recovery: 'Save your Recovery Key',
    mfa: 'Add two-factor auth',
    backup: 'Save your backup codes',
    done: 'Account ready',
  };

  return (
    <CeremonyScreen
      eyebrow="Privacy Vault"
      title={title[step]}
      note={
        step === 'passphrase'
          ? 'This passphrase encrypts your keys locally — the server never sees it. It cannot be reset without your Recovery Key.'
          : step === 'recovery'
            ? 'Shown exactly once. Without it, a forgotten passphrase means permanent vault loss.'
            : undefined
      }
    >
      {step === 'credentials' && (
        <form onSubmit={submitCredentials}>
          <label className="field">
            <span className="field-label">Name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} required />
          </label>
          <label className="field">
            <span className="field-label">Email</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label className="field">
            <span className="field-label">Password (min {MIN_PASSWORD} chars)</span>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
          {error && <div className="files-error" role="alert">{error}</div>}
          <div className="modal-actions">
            <button className="btn btn-primary" disabled={busy}>
              {busy ? 'Creating…' : 'Continue'}
            </button>
          </div>
          <p className="page-sub">
            Already registered? <a href="/login">Sign in</a>
          </p>
        </form>
      )}

      {step === 'otp' && (
        <form onSubmit={submitOtp}>
          <p className="page-sub">
            Dev mode: your OTP is <strong className="tnum">{devOtp}</strong> (email delivery
            lands with SMTP/MailHog).
          </p>
          <label className="field">
            <span className="field-label">6-digit code</span>
            <input
              inputMode="numeric"
              pattern="\d{6}"
              maxLength={6}
              value={otpInput}
              onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ''))}
              required
            />
          </label>
          {error && <div className="files-error" role="alert">{error}</div>}
          <div className="modal-actions">
            <button className="btn btn-primary" disabled={busy || otpInput.length !== 6}>
              {busy ? 'Verifying…' : 'Verify'}
            </button>
          </div>
        </form>
      )}

      {step === 'passphrase' && (
        <form onSubmit={submitPassphrase}>
          <label className="field">
            <span className="field-label">Vault passphrase (min {MIN_PASSWORD} chars)</span>
            <input
              type="password"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              required
            />
          </label>
          {error && <div className="files-error" role="alert">{error}</div>}
          <div className="modal-actions">
            <button className="btn btn-primary" disabled={busy}>
              {busy ? 'Deriving keys…' : 'Create vault keys'}
            </button>
          </div>
        </form>
      )}

      {step === 'recovery' && (
        <form onSubmit={submitRecovery}>
          <p className="page-sub">Your Recovery Key (base58, checksummed):</p>
          <p
            className="tnum"
            style={{ wordBreak: 'break-all', userSelect: 'all' }}
            data-testid="recovery-key"
          >
            {recoveryKey}
          </p>
          <label className="field" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input
              type="checkbox"
              checked={recoveryConfirmed}
              onChange={(e) => setRecoveryConfirmed(e.target.checked)}
            />
            <span className="field-label">I have saved it somewhere safe</span>
          </label>
          {error && <div className="files-error" role="alert">{error}</div>}
          <div className="modal-actions">
            <button className="btn btn-primary" disabled={busy}>
              {busy ? 'Confirming…' : 'I saved it — continue'}
            </button>
          </div>
        </form>
      )}

      {step === 'mfa' && (
        <form onSubmit={submitMfa}>
          <p className="page-sub">
            Add this secret to your authenticator app (Google Authenticator, Aegis, 1Password…):
          </p>
          <p className="tnum" style={{ wordBreak: 'break-all', userSelect: 'all' }}>
            {mfaSecret}
          </p>
          <p className="page-sub" style={{ wordBreak: 'break-all' }}>
            otpauth URI: <span className="tnum">{mfaUri}</span>
          </p>
          <label className="field">
            <span className="field-label">6-digit code from the app</span>
            <input
              inputMode="numeric"
              pattern="\d{6}"
              maxLength={6}
              value={totpInput}
              onChange={(e) => setTotpInput(e.target.value.replace(/\D/g, ''))}
              required
            />
          </label>
          {error && <div className="files-error" role="alert">{error}</div>}
          <div className="modal-actions">
            <button className="btn btn-primary" disabled={busy || totpInput.length !== 6}>
              {busy ? 'Verifying…' : 'Verify & finish'}
            </button>
          </div>
        </form>
      )}

      {step === 'backup' && (
        <div>
          <p className="page-sub">Each code works once, in place of a TOTP code:</p>
          <div className="tnum" style={{ columns: 2, margin: '12px 0' }}>
            {backupCodes.map((c) => (
              <div key={c}>{c}</div>
            ))}
          </div>
          <label className="field" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input
              type="checkbox"
              checked={codesSaved}
              onChange={(e) => setCodesSaved(e.target.checked)}
            />
            <span className="field-label">I have saved my backup codes</span>
          </label>
          {error && <div className="files-error" role="alert">{error}</div>}
          <div className="modal-actions">
            <button className="btn btn-primary" onClick={finish}>
              Finish — go to sign in
            </button>
          </div>
        </div>
      )}

      {step === 'done' && (
        <p className="page-sub">Account created. Redirecting to sign in…</p>
      )}
    </CeremonyScreen>
  );
}
