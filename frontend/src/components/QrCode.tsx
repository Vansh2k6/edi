import { useMemo } from 'react';
import qrcode from 'qrcode-generator';

/** Encode locally; the authenticator URI is never sent to a QR service. */
export default function QrCode({ value, label }: { value: string; label: string }) {
  const qr = useMemo(() => {
    const code = qrcode(0, 'M');
    code.addData(value);
    code.make();
    const count = code.getModuleCount();
    const path: string[] = [];
    for (let row = 0; row < count; row++) {
      for (let col = 0; col < count; col++) {
        if (code.isDark(row, col)) path.push(`M${col + 4},${row + 4}h1v1h-1z`);
      }
    }
    return { size: count + 8, path: path.join('') };
  }, [value]);
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${qr.size} ${qr.size}`}
      width="240" height="240" style={{ display: 'block', maxWidth: '100%', margin: '16px auto', background: '#fff' }}
      shapeRendering="crispEdges">
      <rect width={qr.size} height={qr.size} fill="#fff" />
      <path d={qr.path} fill="#000" />
    </svg>
  );
}
