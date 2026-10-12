import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import QrCodePanel from '../features/auth/QrCodePanel';

// Stable otpauth URI (Google keychain shape, as produced by auth.py mfa_enroll).
const URI =
  'otpauth://totp/PrivacyVault:qr%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=PrivacyVault';
const SECRET = 'JBSWY3DPEHPK3PXP';

// qrcode.react encodes the value into SVG path data — the payload is not
// recoverable from the DOM. Mock it instead and assert the wiring: the URI
// handed to the QR encoder is exactly what the authenticator app must parse.
vi.mock('qrcode.react', () => ({
  QRCodeSVG: ({ value, ...rest }: { value: string } & Record<string, unknown>) => (
    <svg role="img" aria-label={String(rest['aria-label'])} data-value={value} />
  ),
}));

afterEach(() => {
  vi.restoreAllMocks();
});

describe('QrCodePanel (MFA enrollment)', () => {
  it('feeds the otpauth URI to the QR encoder', () => {
    render(<QrCodePanel uri={URI} secret={SECRET} />);
    const qr = screen.getByRole('img', { name: /two-factor setup qr code/i });
    expect(qr).toHaveAttribute('data-value', URI);
  });

  it('encodes the account label so the app shows "PrivacyVault: <email>"', () => {
    render(<QrCodePanel uri={URI} secret={SECRET} />);
    const encoded = screen
      .getByRole('img', { name: /two-factor setup qr code/i })
      .getAttribute('data-value');
    expect(encoded).toContain('PrivacyVault:qr%40example.com');
    expect(encoded).toContain(`secret=${SECRET}`);
  });

  it('copies the setup key and confirms, then resets the confirmation', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });

    render(<QrCodePanel uri={URI} secret={SECRET} />);
    await user.click(screen.getByRole('button', { name: /copy setup key/i }));

    await waitFor(() => expect(writeText).toHaveBeenCalledWith(SECRET));
    expect(screen.getByRole('button', { name: /copied!/i })).toBeInTheDocument();

    // Confirmation is temporary — back to the normal label after 2 s.
    await waitFor(
      () => expect(screen.getByRole('button', { name: /copy setup key/i })).toBeInTheDocument(),
      { timeout: 2500 },
    );
  });

  it('keeps the UI usable when the clipboard is unavailable', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('navigator', { ...navigator, clipboard: undefined });

    render(<QrCodePanel uri={URI} secret={SECRET} />);
    // Must not throw — manual entry via the keybox is the fallback.
    await user.click(screen.getByRole('button', { name: /copy setup key/i }));
    expect(screen.getByRole('button', { name: /copy setup key/i })).toBeInTheDocument();
  });
});
