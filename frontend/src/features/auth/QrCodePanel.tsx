/** QR panel for the MFA enrollment step (T2.5): renders the backend's
 *  otpauth:// provisioning URI (auth.py mfa_enroll, Google "keychain"
 *  format) as a scannable code — Google Authenticator, Aegis, 1Password…
 *  The manual setup key stays selectable in the form below as the
 *  no-camera fallback; nothing here leaves the browser.
 */
import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';

export default function QrCodePanel({ uri, secret }: { uri: string; secret: string }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  async function copySecret() {
    try {
      await navigator.clipboard?.writeText(secret);
      // Only confirm on an actual write — `await undefined` (no clipboard
      // API) resolves too, and a false "Copied!" would mislead the user.
      if (navigator.clipboard) setCopied(true);
    } catch {
      // Clipboard unavailable (permissions/jsdom): the keybox below stays
      // user-selectable, so manual entry still works.
    }
  }

  return (
    <div className="auth-qr" data-testid="mfa-qr">
      <div className="auth-qr-frame">
        {/* Default black-on-white tiles: maximum scanner contrast, immune
            to any theme/token resolution issues on a security artifact. */}
        <QRCodeSVG
          value={uri}
          size={168}
          marginSize={3}
          level="L"
          role="img"
          aria-label="Two-factor setup QR code — scan it with your authenticator app"
        />
      </div>
      <p className="auth-qr-note">
        Scan with your authenticator app, or tap to copy the key and add it manually below.
      </p>
      <button type="button" className="auth-linklike" onClick={() => void copySecret()}>
        {copied ? 'Copied!' : 'Copy setup key'}
      </button>
    </div>
  );
}
