import { useEffect, useState } from 'react';

import { ReceiptList, ReceiptPopups } from '../components/ReceiptList';
import { readAndScrubFragment } from '../public/usePublicStream';
import { NODE_INFO_LINE, initialNodeState, type NodeState } from './nodeState';
import { useNodeStream } from './useNodeStream';
import '../fl.css';

export const FL_BANNER = 'Simulated — separate devices on synthetic data.';

/**
 * Browser node page (Phase 4 wires the engine). Phase 3 builds the receipt
 * UI now: this page renders the shared receipt components and, until Phase 4
 * lands, stays a join placeholder. It NEVER displays weight numbers.
 */
export default function NodePage() {
  const [code] = useState<string | null>(() => readAndScrubFragment('c'));
  const { state, connected } = useNodeStream();

  return <NodeView state={state} connected={connected} hasCode={!!code} codeHint={code} />;
}

export function NodeView({
  state,
  connected,
  hasCode,
  codeHint,
}: {
  state: NodeState;
  connected: boolean;
  hasCode: boolean;
  codeHint?: string | null;
}) {
  useEffect(() => {
    // Phase 4 will auto-connect with hello{code}. For now the page is a
    // receipt-only shell; the stream hook is exercised by tests.
    void connected;
    void codeHint;
  }, [connected, codeHint]);

  return (
    <main className="fl-node-page">
      <p className="fl-banner" role="note">
        {FL_BANNER}
      </p>
      <h1 className="fl-title">Browser node</h1>
      <p className="fl-muted">{hasCode ? 'Join code received from the link. ' : 'Open this page from the admin QR/link, or paste a join code in Phase 4. '}</p>
      <p className="fl-muted">
        {connected ? 'Connected — receipts only.' : 'Not connected yet. The browser training engine arrives in Phase 4.'}
      </p>
      <p className="fl-info">{NODE_INFO_LINE}</p>
      <ReceiptPopups receipts={state.receipts} />
      <h2 className="fl-h2">Your receipts</h2>
      {state.profile && (
        <p className="mono">
          profile {state.profile} · own rows {state.ownRows ?? '—'} (never leaves this device)
        </p>
      )}
      {state.hashMismatch && (
        <p className="fl-bad" role="alert">
          Hash check failed — receipts do not match. Do not trust this round.
        </p>
      )}
      <ReceiptList receipts={state.receipts} />
    </main>
  );
}

export { initialNodeState };
