/** Auth API client (Phase 1 endpoints). Access token lives in module memory
 *  ONLY (invariant I4) — never in browser web storage or cookies. */

const API = '/api/v1/auth';

export interface AuthSession {
  userId: string;
  accessToken: string;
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
  const body = (await res.json()) as { ok: boolean; data?: T; error?: { code: string; message: string } };
  if (!res.ok || !body.ok) {
    throw new Error(body.error?.message ?? `Request failed: ${res.status}`);
  }
  return body.data as T;
}

export function register(input: { email: string; password: string; name: string; mobile?: string }) {
  return call<{ user_id: string; dev_otp: string }>('/register', {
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

export function registerKek(wrappedKekB64: string, kdfParams: unknown) {
  return call<{ kek_id: string }>('/register-kek', {
    method: 'POST',
    body: JSON.stringify({ wrapped_kek_b64: wrappedKekB64, kdf_params: kdfParams }),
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
  return call<{ backup_codes: string[] }>('/mfa/verify', {
    method: 'POST',
    body: JSON.stringify({ totp_code: totpCode }),
  });
}

export function login(email: string, password: string) {
  return call<{ mfa_required: boolean; session_token: string }>('/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

export function loginMfa(sessionToken: string, totpCode: string) {
  return call<{ access_token: string; user_id: string }>('/login/mfa', {
    method: 'POST',
    body: JSON.stringify({ session_token: sessionToken, totp_code: totpCode }),
  }).then((d) => {
    setAuth({ userId: d.user_id, accessToken: d.access_token });
    return d;
  });
}
