import { useState } from 'react';
import { ReceiptList, ReceiptPopups } from '../components/ReceiptList';
import { NODE_INFO_LINE } from '../node/nodeState';
import { useVaultNodeContext } from './VaultNodeProvider';
import '../fl.css';

export const VAULT_BANNER = 'Simulated learning — features come from your own file metadata; only 6 weights leave this device.';
export const VAULT_CONSENT_TEXT = 'Your file metadata is used for simulated learning on this device. The server already holds this metadata. Your browser automatically joins the active Head session and sends model updates and scalar training metrics. File contents, names and keys are not training inputs. You can withdraw consent at any time.';

export default function LearnPage() {
  const node = useVaultNodeContext();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function consentAction(withdraw: boolean) {
    setBusy(true);
    setError(null);
    try {
      if (withdraw) await node.withdrawConsent();
      else await node.acceptConsent();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not update consent. Please retry.');
    } finally { setBusy(false); }
  }
  return <main className="fl-node-page">
    <p className="fl-banner" role="note">{VAULT_BANNER}</p>
    <h1 className="fl-title">Learn from your vault</h1>
    <p className="fl-muted">Accept once to participate automatically. Head must have a live session open. Your first update starts automatically; successful file actions trigger further rounds.</p>
    <p className="fl-info">A reload locks the vault and disconnects this node. After sign-in and unlock, your unexpired consent reconnects automatically.</p>
    <section className="fl-panel" aria-label="FL participation consent">
      <h2 className="fl-h2">Your choice</h2>
      <p>{VAULT_CONSENT_TEXT}</p>
      <p className="fl-muted">Consent expires after two hours. Keep this tab open and your vault unlocked to participate.</p>
      {node.consented === null ? <p role="status">Checking consent…</p> : node.consented ?
        <button className="fl-btn" disabled={busy} onClick={() => void consentAction(true)}>
          {busy ? 'Stopping…' : 'Stop learning and withdraw consent'}
        </button> :
        <button className="fl-btn fl-btn-primary" disabled={busy} onClick={() => void consentAction(false)}>
          {busy ? 'Recording consent…' : 'I agree — start learning automatically'}
        </button>}
    </section>
    <p role="status" className="fl-info">{node.connected ?
      node.trainingRound != null ? `Training round ${node.trainingRound} — sending the update to Head…` : 'Connected to Head — updates and receipts appear automatically.'
      : node.participationMessage}</p>
    {error && <p className="fl-bad" role="alert">{error}</p>}
    {node.joinError && <p className="fl-bad" role="alert">{node.joinError}</p>}
    <section className="fl-panel" aria-label="Learning counters">
      <h2 className="fl-h2">Counters</h2>
      <dl className="fl-kv">
        <div className="fl-kv-row"><dt>Files seen</dt><dd>{node.counters.filesSeen ?? '—'}</dd></div>
        <div className="fl-kv-row"><dt>New since last round</dt><dd>{node.counters.newSinceLastRound ?? '—'}</dd></div>
        <div className="fl-kv-row"><dt>Last trigger</dt><dd>{node.counters.lastTrigger ?? '—'}</dd></div>
        <div className="fl-kv-row"><dt>Last round</dt><dd>{node.counters.lastRound ?? '—'}</dd></div>
      </dl>
    </section>
    <p className="fl-info">{NODE_INFO_LINE}</p>
    {node.state.profile && <p className="mono">Profile: {node.state.profile} · own rows: {node.state.ownRows ?? '—'}</p>}
    {node.state.hashMismatch && <p className="fl-bad" role="alert">The receipt hash did not match. Do not trust this round.</p>}
    <ReceiptPopups receipts={node.state.receipts} />
    <h2 className="fl-h2">Your receipts</h2>
    <ReceiptList receipts={node.state.receipts} />
  </main>;
}
