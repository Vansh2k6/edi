/** Sign-in (T2.6) on the light AuthFrame: password → TOTP or backup code →
 *  passphrase unlock prompt. The passphrase prompt appears only when the
 *  vault is still locked — GCM auth failure is the wrong-passphrase oracle;
 *  nothing is sent to the server for it (ADR-003).
 */
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import AuthFrame from './AuthFrame';
import { login, loginMfa } from './api';
import { isUnlocked } from '../../crypto/vault-keys';
import { unlockVault } from './unlock';
import { refreshSession } from './session';

export default function Login() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [step, setStep] = useState<'credentials' | 'totp' | 'unlock' | 'done'>('credentials');
  const [useBackup, setUseBackup] = useState(false);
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
      await loginMfa(sessionToken, useBackup ? { backupCode: totp } : { totpCode: totp });
      if (isUnlocked()) {
        await refreshSession();
        navigate('/vault', { replace: true });
      } else {
        setStep('unlock');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid code — a failed attempt no longer ends your session, so you can retry');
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
      await refreshSession();
      navigate('/vault', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Incorrect passphrase');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (step !== 'done') return;
    navigate('/vault', { replace: true });
  }, [step, navigate]);

  const TITLE = { credentials: 'Welcome Back', totp: 'Two-Factor Code', unlock: 'Unlock Your Vault', done: 'Welcome Back' }[step];
  const SUB: Partial<Record<typeof step, string>> = {
    credentials: 'Sign in to your vault.',
    totp: useBackup ? 'Enter one of your backup codes.' : 'Enter the 6-digit code from your authenticator app.',
    unlock: 'Your keys are derived locally — the server never sees this passphrase.',
  };

  return (
    <AuthFrame
      title={TITLE}
      subtitle={SUB[step]}
      backTo={step === 'credentials' ? undefined : '/login'}
      link={step === 'credentials' ? { to: '/signup', label: 'Sign up' } : undefined}
    >
      {step === 'credentials' && (
        <form onSubmit={submitCredentials}>
          <label className="auth-field">
            <span className="auth-label">Email address</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" autoFocus required />
          </label>
          <label className="auth-field">
            <span className="auth-label">Password</span>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
          </label>
          {error && <div className="files-error" role="alert">{error}</div>}
          <button className="btn btn-primary auth-cta" disabled={busy}>
            {busy ? 'Signing in…' : 'Continue'}
          </button>
        </form>
      )}

      {step === 'totp' && (
        <form onSubmit={submitTotp}>
          <label className="auth-field">
            <span className="auth-label">{useBackup ? 'Backup code' : '6-digit code'}</span>
            <input
              className="auth-code"
              inputMode={useBackup ? 'text' : 'numeric'}
              maxLength={useBackup ? 16 : 6}
              value={totp}
              onChange={(e) => setTotp(useBackup ? e.target.value.trim() : e.target.value.replace(/\D/g, ''))}
              autoFocus
              required
            />
          </label>
          <button type="button" className="auth-linklike" onClick={() => { setUseBackup((v) => !v); setTotp(''); setError(null); }}>
            {useBackup ? 'Use an authenticator code instead' : 'Use a backup code instead'}
          </button>
          {error && <div className="files-error" role="alert">{error}</div>}
          <button className="btn btn-primary auth-cta" disabled={busy || !totp}>
            {busy ? 'Verifying…' : 'Verify'}
          </button>
        </form>
      )}

      {step === 'unlock' && (
        <form onSubmit={submitPassphrase}>
          <label className="auth-field">
            <span className="auth-label">Vault passphrase</span>
            <input type="password" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} autoFocus required />
          </label>
          {error && <div className="files-error" role="alert">{error}</div>}
          <button className="btn btn-primary auth-cta" disabled={busy || !passphrase}>
            {busy ? 'Deriving key…' : 'Unlock'}
          </button>
        </form>
      )}

      {step === 'credentials' && (
        <p className="auth-switch">
          No account? <Link to="/signup">Create one</Link>
        </p>
      )}
    </AuthFrame>
  );
}
