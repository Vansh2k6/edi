import type { NodeInfo } from '../admin/adminState';
import { seriesFor } from './TopologyView';
import { fmtNum } from './format';

export function NodeCards({ nodes }: { nodes: NodeInfo[] }) {
  if (nodes.length === 0) {
    return (
      <section aria-label="Node cards">
        <p className="fl-muted">No nodes have joined yet.</p>
      </section>
    );
  }
  return (
    <section aria-label="Node cards" className="fl-cards">
      {nodes.map((n, i) => {
        const series = seriesFor(i);
        return (
          <article key={n.nodeId} className="fl-node-card">
            <h4>
              <span aria-hidden="true" style={{ color: series.colorVar }}>
                {series.marker}
              </span>{' '}
              {n.profile} <span className="mono">({n.nodeId.slice(0, 12)})</span>
            </h4>
            <p className="fl-muted">
              {n.clientKind} · {n.status}
            </p>
            <dl className="fl-kv">
              <div className="fl-kv-row">
                <dt>Private rows</dt>
                <dd className="tnum">{n.nTrain !== null ? n.nTrain : '—'}</dd>
              </div>
              <p className="fl-muted">
                N private rows stay on that device. Only 6 model numbers leave it.
              </p>
              <div className="fl-kv-row">
                <dt>Messages in</dt>
                <dd className="tnum">
                  {n.messagesIn} · {n.bytesIn} B
                </dd>
              </div>
              <div className="fl-kv-row">
                <dt>Messages out</dt>
                <dd className="tnum">
                  {n.messagesOut} · {n.bytesOut} B
                </dd>
              </div>
              <div className="fl-kv-row">
                <dt>Last delta norm</dt>
                <dd className="mono tnum">{fmtNum(n.lastDeltaNorm, 4)}</dd>
              </div>
              <div className="fl-kv-row">
                <dt>Last round</dt>
                <dd className="tnum">{n.lastSeenRound ?? '—'}</dd>
              </div>
            </dl>
          </article>
        );
      })}
    </section>
  );
}
