import { useState } from 'react';

import { consumeSecrets, peekSecrets, type OneTimeSecrets } from './oneTimeCodes';

/** Rounded overlay dialog shown over the just-loaded dashboard, exactly
 *  once after account creation: Recovery Key + backup codes together.
 *
 *  One-time-display invariant: the secrets live in memory only, and the
 *  dialog can only be dismissed after the "I have saved" checkbox — that
 *  dismissal consumes them (consumeSecrets). A page reload re-shows nothing
 *  once consumed; before consumption the user simply hasn't finished the
 *  step yet. Scrim blurs the dashboard, which stays loaded underneath.
 */
export function OnboardingSecretsOverlay() {
  // Peek (not pop): StrictMode double-mount safe. Consumed on dismiss only.
  const [secrets] = useState<OneTimeSecrets | null>(peekSecrets);
  const [saved, setSaved] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!secrets || done) return null;

  function dismiss() {
    if (!saved) {
      setError('Tick the box once your codes are saved — these cannot be shown again');
      return;
    }
    consumeSecrets();
    setDone(true);
  }

  return (
    <div className="overlay-scrim" role="dialog" aria-modal="true" aria-label="Save your recovery key and backup codes">
      <div className="overlay-card">
        <div className="overlay-badge" aria-hidden>✓</div>
        <h2 className="overlay-title">Your vault is ready</h2>
        <p className="overlay-sub">
          Save these now — <strong>they are shown only this once</strong> and never stored on the
          platform. The Recovery Key is the only way back if you forget your passphrase.
        </p>

        <div className="overlay-section-label">Recovery Key</div>
        <div className="overlay-keybox tnum" data-testid="overlay-recovery-key">
          {secrets.recoveryKey}
        </div>

        <div className="overlay-section-label">Backup codes — each works once</div>
        <div className="auth-codes-grid">
          {secrets.backupCodes.map((c) => (
            <span key={c} className="auth-code-chip tnum">{c}</span>
          ))}
        </div>

        <label className="auth-check">
          <input type="checkbox" checked={saved} onChange={(e) => { setSaved(e.target.checked); setError(null); }} />
          <span>I have saved my Recovery Key and backup codes somewhere safe</span>
        </label>
        {error && <div className="files-error" role="alert">{error}</div>}

        <button className="btn btn-primary overlay-cta" onClick={dismiss}>
          Save &amp; continue to my vault
        </button>
      </div>
    </div>
  );
}

export default OnboardingSecretsOverlay;
