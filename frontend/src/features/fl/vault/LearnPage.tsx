import { useEffect, useRef, useState } from 'react';

import { ReceiptList, ReceiptPopups } from '../components/ReceiptList';
import { readAndScrubFragment } from '../public/usePublicStream';
import { PROFILES } from '../engine/profiles';
import { NODE_INFO_LINE } from '../node/nodeState';
import { useVaultNodeContext } from './VaultNodeProvider';
import { giveVaultConsent, VaultApiError } from './vaultApi';
import '../fl.css';

/** Exact vault-node banner (FL v1.2 plan section 2, item 3). */
export const VAULT_BANNER =
  'Simulated learning — features come from your own file metadata; only 6 weights leave this device.';

/** Exact consent wording shown before joining (plan section 2, item 3). */
export const VAULT_CONSENT_TEXT =
  'Your vault metadata (category, shares, age, mismatch, expiry) will be turned into 5 numbers on this device and used for training. Only 6 weights leave this device. File names, contents and keys never leave. The server already holds this metadata.';

const PROFILE_CHOICES = [
  { name: 'bank', label: 'Bank (480 rows)' },
  { name: 'hospital', label: 'Hospital (320 rows)' },
  { name: 'gov', label: 'Government (240 rows)' },
  { name: 'mobile', label: 'Mobile app (640 rows)' },
];

function agoText(at: number | null): string {
  if (at === null) return '—';
  const s = Math.max(0, Math.floor((Date.now() - at) / 1000));
  if (s < 2) return 'just now';
  if (s < 60) return `${s} s ago`;
  const m = Math.floor(s / 60);
  return `${m} min ago`;
}

/**
 * Vault learn page (/vault/learn, FL-D37). The signed-in browser is the FL
 * node. Join code comes from the URL fragment (#c=..., scrubbed) or is
 * typed. Consent is recorded server-side (audit + KV) before rows can be
 * fetched. This screen shows receipts and counters only -- never weight
 * numbers, file names, categories or sizes.
 */
export default function LearnPage() {
  const node = useVaultNodeContext();
  const [code] = useState<string | null>(() => readAndScrubFragment('c'));
  const [codeInput, setCodeInput] = useState('');
  const [profile, setProfile] = useState('bank');
  const [freeProfiles, setFreeProfiles] = useState<string[] | null>(null);
  const [consented, setConsented] = useState(false);
  const [consentBusy, setConsentBusy] = useState(false);
  const [consentError, setConsentError] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(0);
  const autoJoined = useRef(false);

  // Tick once a second so "last trigger: upload 3 s ago" stays honest.
  useEffect(() => {
    const id = window.setInterval(() => setNowTick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, []);
  void nowTick;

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
        /* advisory only; the picker still works */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const effectiveCode = code ?? codeInput.trim().toUpperCase();
  const canJoin = effectiveCode.length >= 4 && consented;

  async function handleConsent() {
    setConsentBusy(true);
    setConsentError(null);
    try {
      await giveVaultConsent(profile);
      setConsented(true);
    } catch (e) {
      setConsentError(
        e instanceof VaultApiError && e.status === 401
          ? 'Session expired — sign in again.'
          : e instanceof Error
            ? e.message
            : 'Could not record consent',
      );
    } finally {
      setConsentBusy(false);
    }
  }

  function doJoin() {
    if (!canJoin) return;
    const prof = PROFILES[profile];
    node.join({ code: effectiveCode, profile, nTrain: prof ? prof.nTrain : 480 });
  }

  // Fragment code: consent still required first (one tap), then auto-join.
  useEffect(() => {
    if (code && consented && !autoJoined.current) {
      autoJoined.current = true;
      doJoin();
    }
    // doJoin captured once for the auto-join path.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, consented]);

  const { counters } = node;

  return (
    <main className="fl-node-page">
      <p className="fl-banner" role="note">
        {VAULT_BANNER}
      </p>
      <h1 className="fl-title">Learn from your vault</h1>
      <p className="fl-muted">
        This signed-in browser is the learning node. Uploads, shares, revokes, reclassifications
        and deletes on this device trigger federated rounds on the head PC.
      </p>
      <p className="fl-info" role="note">
        A reload locks the vault and ends learning. Reloading this page disconnects this node; your
        files are not affected.
      </p>
      <p className="fl-muted">
        This demonstrates the mechanism. The vault server already holds this metadata.
      </p>

      {node.status === 'sign-in-again' && (
        <p className="fl-bad" role="alert">
          Session expired — sign in again to keep learning.
        </p>
      )}
      {node.joinError && (
        <p className="fl-bad" role="alert">
          {node.joinError}
        </p>
      )}

      {!node.connected && (
        <form
          className="fl-node-join"
          onSubmit={(e) => {
            e.preventDefault();
            doJoin();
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
                <option
                  key={p.name}
                  value={p.name}
                  disabled={freeProfiles !== null && !freeProfiles.includes(p.name)}
                >
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          {freeProfiles !== null && (
            <p className="fl-muted">
              Free profiles right now: {freeProfiles.join(', ') || 'none — all connected'}.
            </p>
          )}
          <div className="fl-panel">
            <p>{VAULT_CONSENT_TEXT}</p>
            {!consented ? (
              <>
                <button
                  type="button"
                  className="fl-btn"
                  onClick={() => void handleConsent()}
                  disabled={consentBusy}
                >
                  {consentBusy ? 'Recording…' : 'I agree — record consent'}
                </button>
                {consentError && (
                  <p className="fl-bad" role="alert">
                    {consentError}
                  </p>
                )}
              </>
            ) : (
              <p className="fl-ok" role="status">
                Consent recorded. You can join now.
              </p>
            )}
          </div>
          <button type="submit" className="fl-btn fl-btn-primary" disabled={!canJoin}>
            Join session
          </button>
          {!consented && (
            <p className="fl-muted">Record consent first — the server requires it before rows.</p>
          )}
        </form>
      )}

      {node.connected && (
        <div className="fl-actions">
          <p className="fl-muted" role="status">
            {node.trainingRound != null
              ? `Connected — training round ${node.trainingRound} on this device…`
              : 'Connected — receipts only.'}
          </p>
          <button type="button" className="fl-btn" onClick={() => node.leave()}>
            Leave session
          </button>
        </div>
      )}

      <section aria-label="Learning counters" className="fl-panel">
        <h2 className="fl-h2">Counters</h2>
        <dl className="fl-kv">
          <div className="fl-kv-row">
            <dt>Files seen</dt>
            <dd className="tnum">{counters.filesSeen ?? '—'}</dd>
          </div>
          <div className="fl-kv-row">
            <dt>New since last round</dt>
            <dd className="tnum">{counters.newSinceLastRound ?? '—'}</dd>
          </div>
          <div className="fl-kv-row">
            <dt>Last trigger</dt>
            <dd>
              {counters.lastTrigger
                ? `${counters.lastTrigger} ${agoText(counters.lastTriggerAt)}`
                : '—'}
            </dd>
          </div>
          <div className="fl-kv-row">
            <dt>Last round</dt>
            <dd className="tnum">{counters.lastRound ?? '—'}</dd>
          </div>
        </dl>
      </section>

      <p className="fl-info">{NODE_INFO_LINE}</p>
      <ReceiptPopups receipts={node.state.receipts} />
      <h2 className="fl-h2">Your receipts</h2>
      {node.state.profile && (
        <p className="mono">
          profile {node.state.profile} · own rows {node.state.ownRows ?? '—'} (never leaves this
          device)
        </p>
      )}
      {node.state.hashMismatch && (
        <p className="fl-bad" role="alert">
          Hash check failed — receipts do not match. Do not trust this round.
        </p>
      )}
      <ReceiptList receipts={node.state.receipts} />
    </main>
  );
}
