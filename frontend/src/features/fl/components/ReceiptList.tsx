import { receiptText, type ReceiptRow } from '../node/nodeState';
import { shortHash } from './format';

/**
 * Node receipts (10.4). Accepts ONLY {round, direction, bytes, hash, verified}.
 * No numbers, no raw message, no other measures. Used by the Phase 4 browser
 * node page; built and tested now.
 */
export function ReceiptList({ receipts }: { receipts: ReceiptRow[] }) {
  if (receipts.length === 0) {
    return (
      <section aria-label="Receipts">
        <p className="fl-muted">No receipts yet. PARAMETERS move in and out; this list only records that they moved.</p>
      </section>
    );
  }
  return (
    <section aria-label="Receipts">
      <div className="fl-table-wrap">
        <table className="fl-table">
          <thead>
            <tr>
              <th>Round</th>
              <th>Direction</th>
              <th>Bytes</th>
              <th>Hash</th>
              <th>Verified</th>
            </tr>
          </thead>
          <tbody>
            {receipts.map((r, i) => (
              <tr key={`${r.round}-${r.direction}-${i}`}>
                <td className="tnum">{r.round}</td>
                <td>{r.direction === 'in' ? '⬇ received' : '⬆ delivered'}</td>
                <td className="tnum">{r.bytes} B</td>
                <td className="mono">{shortHash(r.hash)}</td>
                <td>{r.verified ? <span className="fl-ok">✓ verified</span> : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="fl-receipts-text">
        {receipts.slice(-4).map((r, i) => (
          <li key={i} className="mono">
            {receiptText(r)}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ReceiptPopups({ receipts }: { receipts: ReceiptRow[] }) {
  const last = receipts[receipts.length - 1];
  if (!last) return null;
  return (
    <div className="fl-receipt-popup" role="status" aria-live="polite">
      <p className="mono">{receiptText(last)}</p>
    </div>
  );
}
