/** Auth API client (Phase 1 endpoints). Access token lives in module memory
 *  ONLY (invariant I4) — never in browser web storage or cookies.
 *
 *  Wire contract (H5 fix): the backend speaks {status, data, error} envelopes
 *  (ARCH §6 / app/core/envelope.py). The client now parses that shape — the
 *  previous `body.ok` check matched nothing real, so every live call threw.
 */

const API = '/api/v1/auth';

export interface AuthSession {
  userId: string;
  accessToken: string;
}

export interface MeResponse {
  user_id: string;
  email: string;
  name: string | null;
  mobile: string | null;
  role: string;
  mfa_status: string | null;
  onboarding_complete: boolean;
}

let accessToken: string | null = null;
let userId: string | null = null;
// Onboarding-scope bearer kept separately (ADR-005): the full token issued
// at login/mfa must NOT overwrite it, or mid-onboarding re-auth (e.g. a
// 401 recovery inside the key ceremony) loses the only credential that
// satisfies require_onboarding. Memory-only like everything else (I4).
let onboardingToken: string | null = null;

export function getAuth(): { accessToken: string | null; userId: string | null } {
  return { accessToken, userId };
}

export function setAuth(session: AuthSession | null): void {
  accessToken = session?.accessToken ?? null;
  userId = session?.userId ?? null;
}

export function getOnboardingToken(): string | null {
  return onboardingToken;
}

/** Make the onboarding bearer active again (ceremony resume paths). */
export function restoreOnboardingToken(): void {
  if (onboardingToken) accessToken = onboardingToken;
}

export function clearAuth(): void {
  accessToken = null;
  userId = null;
  onboardingToken = null;
}

interface Envelope<T> {
  status?: 'success' | 'error';
  data?: T;
  error?: { code: string; message: string };
  // Legacy/foreign shapes must be rejected, never half-parsed:
  ok?: boolean;
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      ...(init?.body && !(init.body instanceof FormData)
        ? { 'Content-Type': 'application/json' }
        : {}),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...init?.headers,
    },
  });
  const body = (await res.json().catch(() => ({}))) as Envelope<T>;
  if (!res.ok || body.status !== 'success' || body.data === undefined) {
    throw new Error(body.error?.message ?? `Request failed: ${res.status}`);
  }
  return body.data;
}

export function register(input: { email: string; password: string; name: string; mobile?: string }) {
  return call<{ user_id: string; message: string }>('/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function verifyOtp(email: string, otpCode: string) {
  return call<{ access_token: string }>('/verify-otp', {
    method: 'POST',
    body: JSON.stringify({ email, otp_code: otpCode }),
  }).then((d) => {
    // Onboarding-scope token (ADR-005): active bearer now, but kept in its
    // OWN slot so the full token from login/mfa cannot destroy it.
    onboardingToken = d.access_token;
    setAuth({ userId: '', accessToken: d.access_token });
    return d;
  });
}

export function registerKek(input: {
  wrapped_kek_b64: string;
  kdf_params: unknown;
  salt_b64: string;
}) {
  return call<{ kek_id: string }>('/register-kek', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function registerRecovery(wrappedKekB64: string, ivB64: string) {
  return call<{ backup_id: string }>('/register-recovery', {
    method: 'POST',
    body: JSON.stringify({ wrapped_kek_b64: wrappedKekB64, iv_b64: ivB64 }),
  });
}

export function confirmRecovery(confirmedAt: string) {
  return call<{ confirmed: boolean }>('/recovery/confirm', {
    method: 'POST',
    body: JSON.stringify({ confirmed_at: confirmedAt }),
  });
}

export function mfaEnroll() {
  // Backend returns { qr_uri, secret, issuer } (auth.py mfa_enroll).
  return call<{ qr_uri: string; secret: string; issuer: string }>('/mfa/enroll', {
    method: 'POST',
  });
}

export function mfaVerifyEnroll(totpCode: string) {
  // Onboarding completion (backend): the response also carries the full-scope
  // token + user_id — this user just proved OTP + TOTP, same strength as a
  // login. Promoting it here lets signup land directly on the dashboard.
  return call<{ backup_codes: string[]; access_token?: string; user_id?: string }>('/mfa/verify', {
    method: 'POST',
    body: JSON.stringify({ totp_code: totpCode }),
  }).then((d) => {
    if (d.access_token) {
      setAuth({ userId: d.user_id ?? '', accessToken: d.access_token });
    }
    return d;
  });
}

export function login(email: string, password: string) {
  return call<{ mfa_required: boolean; session_token: string }>('/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

export function loginMfa(sessionToken: string, code: { totpCode?: string; backupCode?: string }) {
  return call<{ access_token: string; user_id: string }>('/login/mfa', {
    method: 'POST',
    body: JSON.stringify({
      session_token: sessionToken,
      ...(code.totpCode ? { totp_code: code.totpCode } : {}),
      ...(code.backupCode ? { backup_code: code.backupCode } : {}),
    }),
  }).then((d) => {
    setAuth({ userId: d.user_id, accessToken: d.access_token });
    return d;
  });
}

/** Rotates the refresh cookie into a fresh short-lived access token. */
let refreshInFlight: Promise<{ access_token: string; expires_in: number }> | null = null;
export function refresh() {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = call<{ access_token: string; expires_in: number }>('/refresh', {
    method: 'POST',
  }).then((d) => {
    setAuth({ userId: userId ?? '', accessToken: d.access_token });
    return d;
  }).finally(() => { refreshInFlight = null; });
  return refreshInFlight;
}

export function getMe() {
  return call<MeResponse>('/me');
}

export function changePassword(oldPassword: string, newPassword: string) {
  return call<{ changed: boolean }>('/password/change', {
    method: 'POST',
    body: JSON.stringify({ old_password: oldPassword, new_password: newPassword }),
  });
}

export function forgotPassword(email: string) {
  return call<{ message: string }>('/password/forgot', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export function resetPassword(email: string, otpCode: string, newPassword: string, backupCode?: string) {
  return call<{ reset: boolean }>('/password/reset', {
    method: 'POST',
    body: JSON.stringify({ email, otp_code: otpCode, new_password: newPassword, ...(backupCode ? { backup_code: backupCode } : {}) }),
  });
}

export function getRecoveryBackup() {
  return call<{ wrapped_kek_b64: string; iv_b64: string }>('/recovery-backup');
}

export function recoverVault(input: {
  new_wrapped_kek_b64: string;
  new_kdf_params: unknown;
  new_salt_b64: string;
  new_recovery_wrapped_b64: string;
  new_recovery_iv_b64: string;
}) {
  return call<{ recovered: boolean }>('/recover-vault', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateProfile(input: { name?: string; mobile?: string }) {
  return call<MeResponse>('/me', {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function changeVaultPassphrase(input: {
  new_wrapped_kek_b64: string;
  new_kdf_params: unknown;
  new_salt_b64: string;
  new_recovery_wrapped_b64: string;
  new_recovery_iv_b64: string;
}) {
  return call<{ changed: boolean }>('/passphrase/change', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function regenerateBackupCodes(password: string) {
  return call<{ backup_codes: string[] }>('/mfa/backup-codes/regenerate', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
}

export function eraseAccount(password: string) {
  return call<{ erased: boolean }>('/account/erase', {
    method: 'POST',
    body: JSON.stringify({ password, confirm: 'DELETE' }),
  });
}

/** Best-effort logout: blacklist the access token's jti + clear the cookie. */
export function logout(): Promise<void> {
  return call<{ logged_out: boolean }>('/logout', { method: 'POST' })
    .then(() => undefined)
    .catch(() => undefined);
}
