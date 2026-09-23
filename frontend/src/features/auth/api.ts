/** Auth API client (Phase 1 endpoints). Access token lives in module memory
 *  ONLY (invariant I4) — never localStorage/sessionStorage/cookies. */

const API = '/api/v1/auth';

export interface AuthSession {
  userId: string;
  accessToken: string;
}

let accessToken: string | null = null;
let userId: string | null = null;

export function getAuth(): { accessToken: string | null; userId: string | null } {
  return { accessToken, userId };
}

export function setAuth(session: AuthSession | null): void {
  accessToken = session?.accessToken ?? null;
  userId = session?.userId ?? null;
}

export function clearAuth(): void {
  accessToken = null;
  userId = null;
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
    // Onboarding-scope token (ADR-005): stored as the active bearer until the
    // full token replaces it at login/mfa.
    setAuth({ userId: null, accessToken: d.access_token });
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
  return call<{ otpauth_url: string; secret: string }>('/mfa/enroll', { method: 'POST' });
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
