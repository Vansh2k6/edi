import { useEffect, useState } from 'react';

import { clearAuth, getAuth, getMe, type MeResponse } from '../../auth/api';
import { FedAvgVerifier } from '../components/FedAvgVerifier';
import { PrivacyLedgerPanel } from '../components/PrivacyLedger';
import { TransferLedger, type LedgerEntry } from '../components/TransferLedger';
import { fmtNum, shortHash } from '../components/format';
import { selectNodeCards } from './adminState';
import { useAdminStream } from './useAdminStream';
import { JoinQrPanel } from './JoinQrPanel';
import '../fl.css';

export const FL_BANNER = 'Simulated — separate devices on synthetic data.';
const PROFILES = ['bank', 'hospital', 'gov', 'mobile'] as const;

/**
 * Checkpoint console (/admin/fl/lab) — the Phase 2 surface kept alongside
 * the Phase 3 console. Admin only; shows join codes, simulated nodes,
 * raw frames, the weights table, verifier, ledger and artifact.
 */
export default function LabPage() {
  const [me, setMe] = useState<MeResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!getAuth().accessToken) {
        if (!cancelled) setLoading(false);
        return;
      }
      try {
        const data = await getMe();
        if (!cancelled) setMe(data);
      } catch {
        clearAuth();
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading)
    return (
      <main className="fl-shell">
        <p className="fl-banner">{FL_BANNER}</p>
        <p>Loading…</p>
      </main>
    );
  if (me?.role !== 'admin')
    return (
      <main className="fl-shell">
        <p className="fl-banner">{FL_BANNER}</p>
        <h1 className="fl-title">FL Lab</h1>
        <p role="alert">Admin access only.</p>
      </main>
    );
  return <LabInner />;
}

function LabInner() {
  const stream = useAdminStream(() => getAuth().accessToken);
  const { state, sessionId, joinCode, audienceToken, error, connected } = stream;
  const [revoking, setRevoking] = useState(false);
  const [ledgerEntries, setLedgerEntries] = useState<LedgerEntry[]>([]);
  const [artifact, setArtifact] = useState<Record<string, unknown> | null>(null);

  useEffect(() => {
    if (!sessionId) return;
    let cancelled = false;
    (async () => {
      const log = await stream.fetchLedger(sessionId);
      if (!cancelled && log) setLedgerEntries(log.entries as LedgerEntry[]);
      const art = await stream.fetchArtifact(sessionId);
      if (!cancelled && art) setArtifact(art);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, state.status]);

  const nodes = selectNodeCards(state);

  return (
    <main className="fl-shell">
      <p className="fl-banner" role="note">
        {FL_BANNER}
      </p>
      <h1 className="fl-title">FL Lab — checkpoint console</h1>
      <p className="fl-muted">
        Head PC only. Join code and audience link appear only here. {connected ? 'Stream connected.' : 'Stream disconnected.'}
      </p>
      {error && (
        <p className="fl-bad" role="alert">
          {error}
        </p>
      )}
      <div className="fl-actions">
        <button
          type="button"
          className="fl-touch"
          onClick={() => void stream.startSession({ rounds: 15, min_nodes: 2, quorum: 'strict', seed: 42 })}
        >
          Create session
        </button>
        <button type="button" className="fl-touch" disabled={!sessionId} onClick={() => sessionId && void stream.control('start', sessionId)}>
          Start
        </button>
        <button type="button" className="fl-touch" disabled={!sessionId} onClick={() => sessionId && void stream.control('abort', sessionId)}>
          Abort
        </button>
        <button
          type="button"
          className="fl-touch fl-danger-btn"
          disabled={!sessionId || revoking}
          onClick={async () => {
            if (!sessionId) return;
            setRevoking(true);
            await stream.control('revoke-codes', sessionId);
            setRevoking(false);
          }}
        >
          Revoke codes
        </button>
      </div>

      <section aria-label="Join and QR" className="fl-panel">
        <h3>Session codes</h3>
        <JoinQrPanel
          joinCode={joinCode}
          audienceToken={audienceToken}
          onRevoke={async () => {
            if (!sessionId) return;
            setRevoking(true);
            await stream.control('revoke-codes', sessionId);
            setRevoking(false);
          }}
          revoking={revoking}
        />
      </section>

      <section aria-label="Simulated nodes" className="fl-panel">
        <h3>Add simulated node</h3>
        <div className="fl-actions">
          {PROFILES.map((p) => (
            <button key={p} type="button" className="fl-touch" disabled={!sessionId} onClick={() => sessionId && void stream.addLocalNodes(sessionId, [p])}>
              + {p}
            </button>
          ))}
          <button type="button" className="fl-touch" disabled={!sessionId} onClick={() => sessionId && void stream.addLocalNodes(sessionId, ['hospital'], 'rows')}>
            simulated misbehaving node: rows
          </button>
          <button type="button" className="fl-touch" disabled={!sessionId} onClick={() => sessionId && void stream.addLocalNodes(sessionId, ['hospital'], 'poison')}>
            simulated misbehaving node: poison
          </button>
        </div>
        {nodes.length > 0 && (
          <ul className="fl-list">
            {nodes.map((n) => (
              <li key={n.nodeId} className="mono">
                {n.profile} · {n.clientKind} · {n.status} · n={n.nTrain ?? '—'}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Weights table" className="fl-panel">
        <h3>Weights table</h3>
        {state.weightsIn.length === 0 && state.weightsOut.length === 0 ? (
          <p className="fl-muted">No transfers yet.</p>
        ) : (
          <div className="fl-table-wrap">
            <table className="fl-table">
              <thead>
                <tr>
                  <th>Dir</th>
                  <th>Round</th>
                  <th>Node</th>
                  <th>6 numbers</th>
                  <th>n</th>
                  <th>Hash</th>
                </tr>
              </thead>
              <tbody>
                {state.weightsOut.map((e, i) => (
                  <tr key={`out-${i}`}>
                    <td>⬆ out</td>
                    <td className="tnum">{e.round}</td>
                    <td className="mono">{e.nodeId}</td>
                    <td className="mono tnum">{[...e.w, e.b].map((v) => fmtNum(v, 3)).join(', ')}</td>
                    <td>—</td>
                    <td className="mono">{shortHash(e.modelSha256)}</td>
                  </tr>
                ))}
                {state.weightsIn.map((e, i) => (
                  <tr key={`in-${i}`}>
                    <td>⬇ in</td>
                    <td className="tnum">{e.round}</td>
                    <td className="mono">{e.nodeId}</td>
                    <td className="mono tnum">{[...e.w, e.b].map((v) => fmtNum(v, 3)).join(', ')}</td>
                    <td className="tnum">{e.n}</td>
                    <td className="mono">{shortHash(e.frameSha256)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-label="Raw message log" className="fl-panel">
        <h3>Raw message log</h3>
        <ol className="fl-wire">
          {[...state.wireFrames].reverse().map((f, i) => (
            <li key={i} className={f.violation ? 'fl-wire-bad' : undefined}>
              <span className="mono">{f.type}</span> <span className="fl-muted mono">{f.raw.slice(0, 240)}</span>
            </li>
          ))}
        </ol>
        {state.wireFrames.length === 0 && <p className="fl-muted">No frames yet.</p>}
      </section>

      <section aria-label="FedAvg verifier" className="fl-panel">
        <h3>FedAvg verifier</h3>
        <FedAvgVerifier weightsIn={state.weightsIn} aggregated={state.aggregated} />
      </section>

      <section aria-label="Transfer ledger" className="fl-panel">
        <h3>Transfer ledger</h3>
        <TransferLedger entries={ledgerEntries} head={state.ledgerHead} />
      </section>

      <section aria-label="Metrics" className="fl-panel">
        <h3>Metrics</h3>
        {state.fedSeries.length === 0 ? (
          <p className="fl-muted">No metrics yet.</p>
        ) : (
          <table className="fl-table">
            <thead>
              <tr>
                <th>Round</th>
                <th>MAE</th>
                <th>R²</th>
                <th>Accuracy</th>
              </tr>
            </thead>
            <tbody>
              {state.fedSeries.map((s) => (
                <tr key={s.round}>
                  <td className="tnum">{s.round}</td>
                  <td className="tnum">{fmtNum(s.metrics.mae, 2)}</td>
                  <td className="tnum">{fmtNum(s.metrics.r2, 3)}</td>
                  <td className="tnum">{(s.metrics.acc * 100).toFixed(1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section aria-label="Artifact" className="fl-panel">
        <h3>Artifact</h3>
        {artifact ? (
          <>
            <p className="mono">content #{String(artifact.content_sha256 ?? '').slice(0, 16)}…</p>
            <p className="mono">hmac {artifact.hmac ? 'present — verified by the server on read' : 'missing'}</p>
            <pre className="fl-json mono">{JSON.stringify(artifact, null, 2)}</pre>
          </>
        ) : (
          <p className="fl-muted">Appears when the session finishes.</p>
        )}
      </section>

      <section aria-label="Privacy" className="fl-panel">
        <h3>Privacy ledger</h3>
        <PrivacyLedgerPanel />
      </section>
    </main>
  );
}
