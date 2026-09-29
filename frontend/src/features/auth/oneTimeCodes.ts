/** One-time-display secrets handed from the signup ceremony to the dashboard.
 *
 *  Lives in module memory only (invariant I4): nothing here survives a page
 *  reload, and `consumeSecrets()` pops the value on dismissal, so the
 *  Recovery Key / backup codes can never be re-shown after the user confirms
 *  they saved them — they are unrecoverable by design.
 *
 *  peek/consume split: React StrictMode (dev) mounts every component twice,
 *  so a pop-on-mount initializer would destroy the secrets before the real
 *  mount ever saw them. Peek is non-destructive; consume happens ONLY on
 *  explicit dismissal.
 */

export interface OneTimeSecrets {
  recoveryKey: string;
  backupCodes: string[];
}

let pending: OneTimeSecrets | null = null;

export function pushSecrets(s: OneTimeSecrets): void {
  pending = s;
}

/** Non-destructive read (StrictMode-safe). */
export function peekSecrets(): OneTimeSecrets | null {
  return pending;
}

/** Pop the pending secrets — call only on confirmed dismissal. */
export function consumeSecrets(): OneTimeSecrets | null {
  const v = pending;
  pending = null;
  return v;
}
