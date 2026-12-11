import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import AuthFrame from './AuthFrame';
import { useLiveSession } from './session';
import { unlockVault } from './unlock';

export default function UnlockPage() {
  const { me, unlocked, loading } = useLiveSession();
  const navigate = useNavigate();
  const [passphrase, setPassphrase] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (loading) return <p role="status">Loading session…</p>;
  if (!me) return <Navigate to="/login" replace />;
  if (unlocked) return <Navigate to="/vault" replace />;
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError(null);
    try { await unlockVault(passphrase); setPassphrase(''); navigate('/vault', { replace: true }); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not unlock vault'); }
    finally { setBusy(false); }
  }
  return <AuthFrame title="Unlock your vault" subtitle="Your account is signed in. Enter your vault passphrase to open your files." backTo="/vault">
    <form onSubmit={event => void submit(event)}>
      <label className="auth-field"><span className="auth-label">Vault passphrase</span><input type="password" value={passphrase} onChange={e => setPassphrase(e.target.value)} required autoFocus /></label>
      {error && <p role="alert" className="files-error">{error}</p>}
      <button className="btn btn-primary auth-cta" disabled={busy}>{busy ? 'Unlocking…' : 'Unlock'}</button>
    </form>
  </AuthFrame>;
}
