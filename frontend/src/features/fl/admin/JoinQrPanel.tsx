import { lazy, Suspense, useEffect, useState } from 'react';

/** QR rendering is lazy and admin-chunk only (12.1). */
const QrCanvas = lazy(async () => {
  const mod = await import('qrcode-generator');
  const qrcode = mod.default;
  return {
    default: function QrCanvasImpl({ text, label }: { text: string; label: string }) {
      const [svg, setSvg] = useState('');
      useEffect(() => {
        try {
          const qr = qrcode(0, 'M');
          qr.addData(text);
          qr.make();
          setSvg(qr.createSvgTag({ cellSize: 4, margin: 8, scalable: true }));
        } catch {
          setSvg('');
        }
      }, [text]);
      return (
        <figure className="fl-qr">
          {svg ? (
            <span dangerouslySetInnerHTML={{ __html: svg }} />
          ) : (
            <p className="fl-muted">QR unavailable</p>
          )}
          <figcaption className="fl-muted">{label}</figcaption>
        </figure>
      );
    },
  };
});

function fragmentLink(base: string, secret: string, key: string): string {
  return `${base}#${key}=${encodeURIComponent(secret)}`;
}

export function JoinQrPanel({
  joinCode,
  audienceToken,
  onRevoke,
  revoking,
}: {
  joinCode: string | null;
  audienceToken: string | null;
  onRevoke: () => void;
  revoking?: boolean;
}) {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const nodeLink = joinCode ? fragmentLink(`${origin}/fl/node`, joinCode, 'c') : null;
  const liveLink = audienceToken ? fragmentLink(`${origin}/fl/live`, audienceToken, 't') : null;

  return (
    <section aria-label="Join and audience links">
      <p className="fl-muted">
        Secrets live only in the URL fragment (after #). They are scrubbed from the address bar on load and sent in
        the first WebSocket message. QR codes are shown only here, on the admin console.
      </p>
      <div className="fl-grid-2">
        <div>
          <h4>Node join</h4>
          {nodeLink ? (
            <>
              <p className="mono fl-break">{nodeLink}</p>
              <Suspense fallback={<p className="fl-muted">Loading QR…</p>}>
                <QrCanvas text={nodeLink} label="Scan to join as a browser node" />
              </Suspense>
            </>
          ) : (
            <p className="fl-muted">Create a session to get a join code.</p>
          )}
        </div>
        <div>
          <h4>Audience</h4>
          {liveLink ? (
            <>
              <p className="mono fl-break">{liveLink}</p>
              <Suspense fallback={<p className="fl-muted">Loading QR…</p>}>
                <QrCanvas text={liveLink} label="Scan to open the audience view" />
              </Suspense>
            </>
          ) : (
            <p className="fl-muted">Create a session to get an audience link.</p>
          )}
        </div>
      </div>
      <button type="button" className="fl-touch fl-danger-btn" onClick={onRevoke} disabled={revoking || !joinCode}>
        {revoking ? 'Revoking…' : 'Revoke codes'}
      </button>
    </section>
  );
}
