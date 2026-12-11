/** Privacy ledger panel: what crossed the network vs what stayed (7.3 + 1.5). */

export const SECAGG_LINE =
  'In masked-update mode, per-node weights are unavailable to this console: the coordinator never receives them. You see masked vectors and the summed result only.';

export const SECAGG_LIMITS =
  'Teaching simulation limits: keys are relayed through the coordinator unauthenticated, so a malicious coordinator could man-in-the-middle the key exchange. Any missing masked update drops that round. This is not production cryptography.';

export const PRIVACY_PROVES =
  'This proves record-shaped payloads cannot pass the checks, and wrong-round, duplicate and wildly out-of-range updates cannot enter the aggregate.';

export const PRIVACY_NOT_PROVES =
  'This does not prove that poisoning is prevented: a node that stays inside the bound can still nudge the model. Bounds limit the damage; they do not stop it. Median or trimmed-mean aggregation needs at least five nodes and is out of scope here. It also does not prove that a node cannot encode information in 6 floats — that is a tiny channel, not zero — and a node\u2019s average risk level is visible in its intercept to the coordinator. Secure aggregation (Phase 5) would hide that.';

export function PrivacyLedgerPanel() {
  return (
    <section aria-label="Privacy ledger" className="fl-privacy">
      <div className="fl-grid-2">
        <div className="fl-panel fl-panel-crossed">
          <h4>Crossed the network</h4>
          <ul>
            <li>6 model numbers per message (5 weights + intercept)</li>
            <li>A sample count (n) and two scalar metrics, admin-only</li>
            <li>Hashes, byte counts and timestamps</li>
          </ul>
          <p className="fl-muted">Raw records are never sent; messages carry only 6 weights, a sample count and scalar metrics.</p>
        </div>
        <div className="fl-panel fl-panel-stayed">
          <h4>Stayed on each device</h4>
          <ul>
            <li>Every private row (synthetic data generated locally)</li>
            <li>Feature values and labels</li>
            <li>The training code path and random draws</li>
          </ul>
          <p className="fl-muted">Nothing else leaves the device. A node never receives another node\u2019s weights.</p>
        </div>
      </div>
      <h4>What this proves</h4>
      <p>{PRIVACY_PROVES}</p>
      <h4>What this does not prove</h4>
      <p>{PRIVACY_NOT_PROVES}</p>
      <h4>Masked-update mode (Phase 5)</h4>
      <p>{SECAGG_LINE}</p>
      <p>{SECAGG_LIMITS}</p>
      <h4>What "hidden from nodes" means</h4>
      <p>
        A node needs the global model to train, so its device necessarily holds those numbers. The node screen does
        not display them, and the server never sends a node anyone else\u2019s weights. A person with developer tools
        on that device can still read what that device received. This page says that plainly because it is true.
      </p>
    </section>
  );
}
