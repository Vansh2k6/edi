/** Login screen (T2.6 slice): password → TOTP → passphrase unlock prompt.
 *  The passphrase prompt appears only when the vault is still locked —
 *  GCM auth failure is the wrong-passphrase oracle; nothing is sent to the
 *  server for it (ADR-003).
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { login, loginMfa } from './api';
import { isUnlocked } from '../../crypto/vault-keys';
import { unlockVault } from './unlock';
import { refreshSession } from './session';
import CeremonyScreen from '../ceremony/CeremonyScreen';

export default function Login() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [step, setStep] = useState<'credentials' | 'totp' | 'unlock' | 'done'>('credentials');
  const [sessionToken, setSessionToken] = useState('');
  const [totp, setTotp] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submitCredentials(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const r = await login(email, password);
      setSessionToken(r.session_token);
      setStep('totp');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setBusy(false);
    }
  }

  async function submitTotp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await loginMfa(sessionToken, { totpCode: totp });
      setStep(isUnlocked() ? 'done' : 'unlock');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid MFA code');
    } finally {
      setBusy(false);
    }
  }

  async function submitPassphrase(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await unlockVault(passphrase); // wrong passphrase → WrongPassphrase, no server call
      setStep('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Incorrect passphrase');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (step !== 'done') return;
    refreshSession(); // shell re-reads identity + lock state
    void navigate('/vault', { replace: true });
  }, [step, navigate]);

  return (
    <CeremonyScreen
      eyebrow="Privacy Vault"
      title={step === 'credentials' ? 'Sign in' : step === 'totp' ? 'Two-factor code' : 'Unlock your vault'}
      note={
        step === 'unlock'
          ? 'Your keys are derived locally — the server never sees this passphrase.'
          : undefined
      }
    >
      {step === 'credentials' && (
        <form onSubmit={submitCredentials}>
          <label className="field">
            <span className="field-label">Email</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label className="field">
            <span className="field-label">Password</span>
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
          <div className="modal-actions">
            <button className="btn btn-primary" disabled={busy}>
              {busy ? 'Signing in…' : 'Continue'}
            </button>
          </div>
          <p className="page-sub">
            No account? <a href="/signup">Create one</a>
          </p>
        </form>
      )}

      {step === 'totp' && (
        <form onSubmit={submitTotp}>
          <label className="field">
            <span className="field-label">Authenticator code</span>
            <input
              inputMode="numeric"
              pattern="\d{6}"
              maxLength={6}
              value={totp}
              onChange={(e) => setTotp(e.target.value.replace(/\D/g, ''))}
              required
            />
          </label>
          {error && (
            <div className="files-error" role="alert">
              {error}
            </div>
          )}
          <div className="modal-actions">
            <button className="btn btn-primary" disabled={busy || totp.length !== 6}>
              {busy ? 'Verifying…' : 'Verify'}
            </button>
          </div>
        </form>
      )}

      {step === 'unlock' && (
        <form onSubmit={submitPassphrase}>
          <label className="field">
            <span className="field-label">Vault passphrase</span>
            <input
              type="password"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              required
            />
          </label>
          {error && (
            <div className="files-error" role="alert">
              {error}
            </div>
          )}
          <div className="modal-actions">
            <button className="btn btn-primary" disabled={busy || !passphrase}>
              {busy ? 'Deriving key…' : 'Unlock'}
            </button>
          </div>
        </form>
      )}
    </CeremonyScreen>
  );
}
