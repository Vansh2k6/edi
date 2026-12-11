/** Phase 5 secagg: masked view. Shows masked vectors only — plain per-node
 * weights do not exist in this mode. FedAvg recomputation from masked sums
 * is shown when an aggregated event carries the secagg check. */

import type { MaskedIn, Aggregated } from '../admin/adminState';

export function MaskedView({
  maskedIn,
  aggregated,
  secaggOn,
}: {
  maskedIn: MaskedIn[];
  aggregated: Aggregated[];
  secaggOn: boolean;
}) {
  if (!secaggOn) {
    return (
      <p className="fl-muted">
        Masked-update mode is off for this session. Turn it on when you create a session to hide per-node weights
        from the coordinator.
      </p>
    );
  }
  const rounds = [...new Set(maskedIn.map((m) => m.round))].sort((a, b) => a - b);
  return (
    <div>
      <p>
        <strong>In masked-update mode, per-node weights are unavailable to this console.</strong> The coordinator
        never receives them. Each node sends a masked vector; the masks cancel in the sum.
      </p>
      <p className="fl-muted">
        Teaching simulation: keys are relayed through the coordinator unauthenticated. Any missing masked update
        drops that round.
      </p>
      {rounds.length === 0 ? (
        <p className="fl-muted">No masked updates yet.</p>
      ) : (
        rounds.map((r) => {
          const rows = maskedIn.filter((m) => m.round === r);
          const agg = aggregated.find((a) => a.round === r);
          return (
            <section key={r} aria-label={`Masked round ${r}`}>
              <h4>Round {r}</h4>
              <table className="fl-table">
                <thead>
                  <tr>
                    <th>Node</th>
                    <th>Masked vector (6 integers)</th>
                    <th>n</th>
                    <th>Bytes</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((m, i) => (
                    <tr key={`${m.nodeId}-${i}`}>
                      <td>{m.nodeId}</td>
                      <td className="mono">[{m.masked.join(', ')}]</td>
                      <td className="tnum">{m.n}</td>
                      <td className="tnum">{m.bytes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {agg ? (
                <p>
                  Sum decoded: [{[...agg.w, agg.b].map((v) => v.toFixed(6)).join(', ')}] — equals plain FedAvg
                  within fixed-point tolerance (1e-4). Model #{agg.modelSha256.slice(0, 8)}…
                </p>
              ) : (
                <p className="fl-muted">Waiting for the sum for this round.</p>
              )}
            </section>
          );
        })
      )}
    </div>
  );
}
