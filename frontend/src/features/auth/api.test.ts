import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearAuth,
  confirmRecovery,
  getAuth,
  getOnboardingToken,
  login,
  loginMfa,
  mfaEnroll,
  mfaVerifyEnroll,
  register,
  registerKek,
  registerRecovery,
  restoreOnboardingToken,
  setAuth,
  verifyOtp,
} from './api';

/** Envelope-mocking fetch that records paths + payloads for wire assertions. */
function mockApi(handler: (path: string, init: RequestInit) => { status: number; data?: unknown; error?: { code: string; message: string } }) {
  const calls: { path: string; init: RequestInit }[] = [];
  const fn = vi.fn(async (url: string | URL, init?: RequestInit) => {
    const path = String(url).replace(/^.*\/api\/v1\/auth/, '');
    calls.push({ path, init: init ?? {} });
    const r = handler(path, init ?? {});
    // Real backend envelope (H5 contract): {status, data, error} — ARCH §6.
    return new Response(
      JSON.stringify(
        r.error ? { status: 'error', data: null, error: r.error } : { status: 'success', data: r.data, error: null },
      ),
      { status: r.status, headers: { 'Content-Type': 'application/json' } },
    );
  });
  vi.stubGlobal('fetch', fn);
  return { calls, fn };
}

afterEach(() => {
  clearAuth();
  vi.unstubAllGlobals();
});

describe('auth api client', () => {
  it('register confirms email delivery and never stores credentials', async () => {
    const { calls } = mockApi(() => ({
      status: 201,
      data: { user_id: 'u1', message: 'Verification email sent' },
    }));
    const d = await register({ email: 'a@b.co', password: 'longpassword123', name: 'A' });
    expect(d.message).toBe('Verification email sent');
    expect(calls[0]?.path).toBe('/register');
    expect(getAuth().accessToken).toBeNull();
  });

  it('full onboarding sequence posts the right payloads in order', async () => {
    const { calls } = mockApi((path) => {
      if (path === '/verify-otp')
        return { status: 200, data: { verified: true, access_token: 'onb-token' } };
      if (path === '/register-kek') return { status: 200, data: { kek_id: 'kek_u1' } };
      if (path === '/register-recovery') return { status: 200, data: { backup_id: 'rec_u1' } };
      if (path === '/recovery/confirm') return { status: 200, data: { confirmed: true } };
      if (path === '/mfa/enroll')
        return { status: 200, data: { qr_uri: 'otpauth://x', secret: 'S3CRET', issuer: 'PrivacyVault' } };
      if (path === '/mfa/verify') return { status: 200, data: { backup_codes: ['1111-2222'] } };
      return { status: 404, error: { code: 'NOT_FOUND', message: 'unexpected' } };
    });

    await verifyOtp('a@b.co', '123456');
    expect(getAuth().accessToken).toBe('onb-token'); // onboarding token auto-set

    await registerKek({
      wrapped_kek_b64: 'wrap.b64',
      kdf_params: { m: 65536, t: 3, p: 1, version: 1 },
      salt_b64: 'c2FsdF9iNjRfc3RyaW5n',
    });
    const kekCall = calls.find((c) => c.path === '/register-kek');
    const kekBody = JSON.parse(String(kekCall?.init.body));
    expect(kekBody.wrapped_kek_b64).toBe('wrap.b64');
    expect(kekBody.salt_b64).toBe('c2FsdF9iNjRfc3RyaW5n');
    expect(JSON.stringify(kekBody)).not.toContain('passphrase'); // never leaves

    await registerRecovery('rec.b64', 'iv.b64');
    await confirmRecovery(new Date().toISOString());
    const enroll = await mfaEnroll();
    expect(enroll.secret).toBe('S3CRET');
    await mfaVerifyEnroll('123456');
  });

  it('mfa/verify promotes the full-scope token on onboarding completion', async () => {
    mockApi((path) => {
      if (path === '/verify-otp')
        return { status: 200, data: { verified: true, access_token: 'onb-token' } };
      if (path === '/mfa/verify')
        return { status: 200, data: { backup_codes: ['1111-2222'], access_token: 'full-token', user_id: 'usr_1' } };
      return { status: 404, error: { code: 'NOT_FOUND', message: 'unexpected' } };
    });

    await verifyOtp('a@b.co', '123456');
    expect(getAuth().accessToken).toBe('onb-token');

    await mfaVerifyEnroll('123456');
    // Active bearer is now the full-scope token (straight to the dashboard);
    // the onboarding slot keeps its separate credential (ADR-005).
    expect(getAuth().accessToken).toBe('full-token');
    expect(getAuth().userId).toBe('usr_1');
    expect(getOnboardingToken()).toBe('onb-token');

    // A response WITHOUT a token (e.g. an older backend) changes nothing.
    await mfaVerifyEnroll('654321');
    expect(getAuth().accessToken).toBe('full-token');
  });

  it('login → loginMfa stores the full access token in memory only', async () => {
    mockApi((path) => {
      if (path === '/login')
        return { status: 200, data: { mfa_required: true, session_token: 'st' } };
      if (path === '/login/mfa')
        return { status: 200, data: { access_token: 'full-token', user_id: 'u1' } };
      return { status: 404, error: { code: 'NOT_FOUND', message: 'unexpected' } };
    });
    const l = await login('a@b.co', 'longpassword123');
    expect(l.mfa_required).toBe(true);
    const m = await loginMfa('st', { totpCode: '654321' });
    expect(getAuth().accessToken).toBe('full-token');
    expect(getAuth().userId).toBe('u1');
    setAuth(null);
    expect(getAuth().accessToken).toBeNull();
    void m;
  });

  it('M2: onboarding and full tokens live in separate slots', async () => {
    mockApi((path) => {
      if (path === '/verify-otp')
        return { status: 200, data: { verified: true, access_token: 'onb-token' } };
      if (path === '/login/mfa')
        return { status: 200, data: { access_token: 'full-token', user_id: 'u1' } };
      return { status: 404, error: { code: 'NOT_FOUND', message: 'unexpected' } };
    });

    await verifyOtp('a@b.co', '123456');
    expect(getAuth().accessToken).toBe('onb-token');

    // login/mfa issues the full token WITHOUT destroying the onboarding
    // slot (before the fix both shared one variable, so mid-onboarding
    // re-auth erased the only credential allowed past require_onboarding).
    await loginMfa('st', { totpCode: '654321' });
    expect(getAuth().accessToken).toBe('full-token');
    expect(getOnboardingToken()).toBe('onb-token');

    // Ceremony resume: restore the onboarding bearer when needed.
    restoreOnboardingToken();
    expect(getAuth().accessToken).toBe('onb-token');
  });

  it('surfaces typed errors from the envelope', async () => {
    mockApi(() => ({ status: 401, error: { code: 'TOKEN_INVALID', message: 'Invalid credentials' } }));
    await expect(login('a@b.co', 'wrong-password-1')).rejects.toThrow('Invalid credentials');
  });
});
