/** Vault Recovery page (/recover — T2.7, DESIGN §17, SEC-04).
 *
 *  Allows an authenticated user (or a user signing in right here with email,
 *  password, and TOTP/backup code) to unwrap their KEK locally using their
 *  base58check Recovery Key, set a new vault passphrase, re-wrap the KEK,
 *  and receive a fresh one-time Recovery Key (voiding the old one).
 */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { groupBase58 } from '../../crypto/base58';
import { recoverWithRecoveryKey, rewrapForNewPassphrase } from '../../crypto/vault-keys';
import AuthFrame from './AuthFrame';
import { getAuth, getRecoveryBackup, login, loginMfa, recoverVault } from './api';
import { refreshSession } from './session';
import { syncPipelineToken } from './unlock';

export default function RecoverPage() {
  const navigate = useNavigate();
  const hasToken = Boolean(getAuth().accessToken);

  // If user arrives signed out, complete login+MFA first so backend can serve recovery-backup.
  const [authStep, setAuthStep] = useState<'creds' | 'mfa' | 'recover' | 'done'>(
    hasToken ? 'recover' : 'creds',
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [sessionToken, setSessionToken] = useState('');
  const [totp, setTotp] = useState('');
  const [useBackup, setUseBackup] = useState(false);

  const [recoveryKeyInput, setRecoveryKeyInput] = useState('');
  const [newPassphrase, setNewPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [newRecoveryKey, setNewRecoveryKey] = useState<string | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submitCreds(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const r = await login(email, password);
      setSessionToken(r.session_token);
      setAuthStep('mfa');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setBusy(false);
    }
  }

  async function submitMfa(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await loginMfa(sessionToken, useBackup ? { backupCode: totp } : { totpCode: totp });
      syncPipelineToken();
      setAuthStep('recover');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid MFA code');
    } finally {
      setBusy(false);
    }
  }

  async function submitRecover(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (newPassphrase.length < 12) {
      setError('New vault passphrase must be at least 12 characters.');
      return;
    }
    if (newPassphrase !== confirmPassphrase) {
      setError('Vault passphrases do not match.');
      return;
    }
    setBusy(true);
    try {
      const backup = await getRecoveryBackup();
      await recoverWithRecoveryKey(
        recoveryKeyInput.trim(),
        backup.wrapped_kek_b64,
        backup.iv_b64,
      );
      const blobs = await rewrapForNewPassphrase(newPassphrase);
      await recoverVault({
        new_wrapped_kek_b64: blobs.wrapped_kek_b64,
        new_kdf_params: blobs.kdf_params,
        new_salt_b64: blobs.salt_b64,
        new_recovery_wrapped_b64: blobs.recovery_wrapped_kek_b64,
        new_recovery_iv_b64: blobs.recovery_iv_b64,
      });
      syncPipelineToken();
      await refreshSession();
      setNewRecoveryKey(blobs.recoveryKeyB58 ?? null);
      setAuthStep('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Recovery failed — check your Recovery Key');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame
      title={authStep === 'done' ? 'Vault Recovered' : 'Recover Vault'}
      subtitle={
        authStep === 'done'
          ? 'Your old Recovery Key is now void. Save this new Recovery Key before continuing.'
          : 'Unwrap your vault locally with your Recovery Key and set a new vault passphrase.'
      }
      backTo="/login"
      wide={authStep === 'done'}
    >
      {authStep === 'creds' && (
        <form onSubmit={(e) => void submitCreds(e)}>
          <label className="auth-field">
            <span className="auth-label">Account email</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoFocus
            />
          </label>
          <label className="auth-field">
            <span className="auth-label">Login password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>
          {error && (
            <div className="files-error" role="alert">
              {error}
            </div>
          )}
          <button className="btn btn-primary auth-cta" disabled={busy}>
            {busy ? 'Verifying…' : 'Continue'}
          </button>
        </form>
      )}

      {authStep === 'mfa' && (
        <form onSubmit={(e) => void submitMfa(e)}>
          <label className="auth-field">
            <span className="auth-label">{useBackup ? 'Backup code' : '6-digit TOTP code'}</span>
            <input
              className="auth-code"
              maxLength={useBackup ? 64 : 6}
              value={totp}
              onChange={(e) =>
                setTotp(useBackup ? e.target.value.trim() : e.target.value.replace(/\D/g, ''))
              }
              required
              autoFocus
            />
          </label>
          <button
            type="button"
            className="auth-linklike"
            onClick={() => {
              setUseBackup((v) => !v);
              setTotp('');
              setError(null);
            }}
          >
            {useBackup ? 'Use authenticator code instead' : 'Use backup code instead'}
          </button>
          {error && (
            <div className="files-error" role="alert">
              {error}
            </div>
          )}
          <button className="btn btn-primary auth-cta" disabled={busy || !totp}>
            {busy ? 'Verifying…' : 'Verify MFA'}
          </button>
        </form>
      )}

      {authStep === 'recover' && (
        <form onSubmit={(e) => void submitRecover(e)}>
          <label className="auth-field">
            <span className="auth-label">Recovery Key (base58)</span>
            <input
              className="mono"
              value={recoveryKeyInput}
              onChange={(e) => setRecoveryKeyInput(e.target.value)}
              placeholder="Paste your Recovery Key (spaces optional)"
              required
              autoFocus
            />
          </label>
          <label className="auth-field">
            <span className="auth-label">New vault passphrase (min 12 chars)</span>
            <input
              type="password"
              minLength={12}
              value={newPassphrase}
              onChange={(e) => setNewPassphrase(e.target.value)}
              required
            />
          </label>
          <label className="auth-field">
            <span className="auth-label">Confirm new vault passphrase</span>
            <input
              type="password"
              minLength={12}
              value={confirmPassphrase}
              onChange={(e) => setConfirmPassphrase(e.target.value)}
              required
            />
          </label>
          {error && (
            <div className="files-error" role="alert">
              {error}
            </div>
          )}
          <button className="btn btn-primary auth-cta" disabled={busy}>
            {busy ? 'Unwrapping & re-wrapping locally…' : 'Recover & Reset Vault'}
          </button>
        </form>
      )}

      {authStep === 'done' && newRecoveryKey && (
        <div>
          <div className="auth-recovery-block mono">{groupBase58(newRecoveryKey)}</div>
          <label className="auth-check" style={{ marginTop: 'var(--space-4)' }}>
            <input
              type="checkbox"
              checked={acknowledged}
              onChange={(e) => setAcknowledged(e.target.checked)}
            />
            <span>I have saved my new Recovery Key (my old Recovery Key is void).</span>
          </label>
          <button
            type="button"
            className="btn btn-primary auth-cta"
            disabled={!acknowledged}
            onClick={() => navigate('/vault', { replace: true })}
          >
            Open Vault
          </button>
        </div>
      )}
    </AuthFrame>
  );
}
