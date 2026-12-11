import { useEffect, useRef, useState } from 'react';

import { ReceiptList, ReceiptPopups } from '../components/ReceiptList';
import { readAndScrubFragment } from '../public/usePublicStream';
import { NODE_INFO_LINE, initialNodeState, type NodeState } from './nodeState';
import { useNodeStream } from './useNodeStream';
import '../fl.css';

export const FL_BANNER = 'Simulated — separate devices on synthetic data.';

const PROFILE_CHOICES = [
  { name: 'bank', label: 'Bank (480 rows)' },
  { name: 'hospital', label: 'Hospital (320 rows)' },
  { name: 'gov', label: 'Government (240 rows)' },
  { name: 'mobile', label: 'Mobile app (640 rows)' },
];

/**
 * Browser node page. Trains for real on synthetic profile data generated
 * on this device. The screen shows receipts only — never weight numbers.
 * The join secret arrives in the URL fragment (#c=...), is scrubbed with
 * history.replaceState, and is sent in the first WebSocket message only.
 */
export default function NodePage() {
  const [code] = useState<string | null>(() => readAndScrubFragment('c'));
  const [codeInput, setCodeInput] = useState('');
  const [profile, setProfile] = useState('bank');
  const [freeProfiles, setFreeProfiles] = useState<string[] | null>(null);
  const autoJoined = useRef(false);
  const { state, connected, connect, joinError, trainingRound } = useNodeStream();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/v1/fl/profiles');
        if (!res.ok) return;
        const body = (await res.json()) as { data?: { profiles?: { name: string }[] } };
        const names = (body.data?.profiles ?? []).map((p) => p.name);
        if (!cancelled && names.length > 0) setFreeProfiles(names);
      } catch {
        /* profile list is advisory; join still works with the picker */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (code && !autoJoined.current) {
      autoJoined.current = true;
      connect(code, profile, 480);
    }
    // profile is captured once for the auto-join; later changes need Join.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  const effectiveCode = code ?? codeInput.trim().toUpperCase();
  const canJoin = effectiveCode.length >= 4;

  return (
    <NodeView
      state={state}
      connected={connected}
      hasCode={!!code}
      codeHint={code}
      trainingRound={trainingRound}
      joinError={joinError}
      control={
        !connected ? (
          <form
            className="fl-node-join"
            onSubmit={(e) => {
              e.preventDefault();
              if (canJoin) connect(effectiveCode, profile, 480);
            }}
          >
            <label className="fl-field">
              <span>Join code</span>
              <input
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                placeholder={code ? 'Code from the link' : '8-character code'}
                autoComplete="off"
                disabled={!!code}
                className="fl-input"
              />
            </label>
            <label className="fl-field">
              <span>Profile</span>
              <select
                value={profile}
                onChange={(e) => setProfile(e.target.value)}
                className="fl-input"
                aria-label="Profile"
              >
                {PROFILE_CHOICES.map((p) => (
                  <option key={p.name} value={p.name} disabled={freeProfiles !== null && !freeProfiles.includes(p.name)}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            {freeProfiles !== null && (
              <p className="fl-muted">Free profiles right now: {freeProfiles.join(', ') || 'none — all connected'}.</p>
            )}
            <button type="submit" className="fl-btn fl-btn-primary" disabled={!canJoin}>
              Join session
            </button>
          </form>
        ) : undefined
      }
    />
  );
}

export function NodeView({
  state,
  connected,
  hasCode,
  codeHint,
  trainingRound,
  joinError,
  control,
}: {
  state: NodeState;
  connected: boolean;
  hasCode: boolean;
  codeHint?: string | null;
  trainingRound?: number | null;
  joinError?: string | null;
  control?: React.ReactNode;
}) {
  void codeHint;
  return (
    <main className="fl-node-page">
      <p className="fl-banner" role="note">
        {FL_BANNER}
      </p>
      <h1 className="fl-title">Browser node</h1>
      <p className="fl-muted">
        {hasCode
          ? 'Join code received from the link. '
          : 'Open this page from the admin QR/link, or paste a join code below. '}
        This device trains for real on its own synthetic rows.
      </p>
      <p className="fl-muted">
        {connected
          ? trainingRound != null
            ? `Connected — training round ${trainingRound} on this device…`
            : 'Connected — receipts only.'
          : 'Not connected yet.'}
      </p>
      {joinError && (
        <p className="fl-bad" role="alert">
          {joinError}
        </p>
      )}
      {control}
      <p className="fl-info">{NODE_INFO_LINE}</p>
      <ReceiptPopups receipts={state.receipts} />
      <h2 className="fl-h2">Your receipts</h2>
      {state.profile && (
        <p className="mono">
          profile {state.profile} · own rows {state.ownRows ?? '—'} (never leaves this device)
        </p>
      )}
      {state.hashMismatch && (
        <p className="fl-bad" role="alert">
          Hash check failed — receipts do not match. Do not trust this round.
        </p>
      )}
      <ReceiptList receipts={state.receipts} />
    </main>
  );
}

export { initialNodeState };
