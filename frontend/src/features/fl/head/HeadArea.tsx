import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import AuthFrame from '../../auth/AuthFrame';
import HeadConsole from './HeadConsole';

let headToken: string | null = null;
const token = () => headToken;
let restoring: ReturnType<typeof headCall> | null = null;

function restoreHead() {
  if (!restoring) restoring = headCall('refresh').finally(() => { restoring = null; });
  return restoring;
}

async function headCall(path: string, body?: unknown) {
  const response = await fetch(`/api/v1/head/${path}`, {
    method: 'POST', credentials: 'same-origin',
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(headToken ? { Authorization: `Bearer ${headToken}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const envelope = await response.json();
  if (!response.ok || envelope.status !== 'success') throw new Error(envelope.error?.message ?? 'Sign-in failed');
  return envelope.data as { access_token: string; principal: string };
}

export default function HeadArea({ initialTab = 'Network' }: { initialTab?: 'Network' | 'Ledger' }) {
  const [signedIn, setSignedIn] = useState(Boolean(headToken));
  const [loading, setLoading] = useState(!headToken);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (headToken) return;
    let active = true;
    void restoreHead().then(value => {
      if (active) { headToken = value.access_token; setSignedIn(true); }
    }).catch(() => {}).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  async function signIn(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError(null);
    try {
      const value = await headCall('login', { username, password });
      headToken = value.access_token; setPassword(''); setSignedIn(true);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Sign-in failed'); }
    finally { setBusy(false); }
  }
  async function signOut() {
    setError(null);
    try { await headCall('logout'); headToken = null; setSignedIn(false); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not sign out'); }
  }
  if (loading) return <p role="status">Loading Head sign-in…</p>;
  if (!signedIn) return <AuthFrame title="Head simulation sign-in" subtitle="Simulation console only. No authenticator or vault setup required." link={{ to: '/login', label: 'User vault sign-in' }}>
    <form onSubmit={event => void signIn(event)}>
      <label className="auth-field"><span className="auth-label">Head username</span><input autoComplete="username" value={username} onChange={e => setUsername(e.target.value)} required /></label>
      <label className="auth-field"><span className="auth-label">Head password</span><input type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required /></label>
      {error && <p role="alert" className="files-error">{error}</p>}
      <button className="btn btn-primary auth-cta" disabled={busy}>{busy ? 'Signing in…' : 'Open simulation'}</button>
    </form>
  </AuthFrame>;
  return <div className="head-area">
    <header style={{ padding: '16px 24px', display: 'flex', gap: 24, alignItems: 'center' }}>
      <strong>Privacy Vault · Head simulation</strong>
      <Link to="/fl/head">Simulation</Link><Link to="/fl/logs">Transfer logs</Link>
      <button className="btn btn-secondary" onClick={() => void signOut()}>Sign out of Head</button>
    </header>
    {error && <p role="alert">{error}</p>}
    <HeadConsole initialTab={initialTab} headToken={token} />
  </div>;
}
