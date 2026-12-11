import { useEffect, useMemo, useRef, useState } from 'react';

import { clearAuth, getAuth, getMe, type MeResponse } from '../../auth/api';
import { MaskedView } from '../components/MaskedView';
import { FedAvgVerifier } from '../components/FedAvgVerifier';
import { NodeCards } from '../components/NodeCards';
import { PrivacyLedgerPanel } from '../components/PrivacyLedger';
import { ThreeCurves } from '../components/ThreeCurves';
import { TopologyView } from '../components/TopologyView';
import {
  ToastDetailDrawer,
  TransferToastStack,
  toastFromAggregate,
  toastFromIn,
  toastFromOut,
  useToasts,
} from '../components/TransferToast';
import { TransferLedger, type LedgerEntry } from '../components/TransferLedger';
import { Trajectories } from '../components/Trajectories';
import { WeightBars } from '../components/WeightBars';
import { WireInspector } from '../components/WireInspector';
import {
  selectFedSeries,
  selectGlobal,
  selectLatestInPerNode,
  selectLocalMeanSeries,
  selectNodeCards,
  selectViolations,
  type WeightsIn,
} from './headState';
import { useHeadStream } from './useHeadStream';
import { JoinQrPanel } from './JoinQrPanel';
import '../fl.css';

export const FL_BANNER = 'Simulated — separate devices on synthetic data.';

const TABS = ['Network', 'Ledger', 'Accuracy', 'Wire'] as const;
type Tab = (typeof TABS)[number];

const PROFILES = ['bank', 'hospital', 'gov', 'mobile'] as const;
const FEATURES = [
  'category_sensitivity',
  'active_shares_count',
  'age_retention_ratio',
  'classification_mismatch',
  'has_long_expiry_share',
] as const;

export default function HeadConsole({ initialTab = 'Network', headToken }: { initialTab?: Tab; headToken?: () => string | null }) {
  const [me, setMe] = useState<MeResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { accessToken } = getAuth();
      if (!accessToken) {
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
  const isAdmin = me?.role === 'admin';

  if (headToken) return <HeadConsoleInner ownerId="simulation-head" initialTab={initialTab} getToken={headToken} />;
  if (loading) {
    return (
      <main className="fl-shell">
        <p className="fl-banner">{FL_BANNER}</p>
        <p>Loading session…</p>
      </main>
    );
  }
  if (!isAdmin) {
    return (
      <main className="fl-shell">
        <p className="fl-banner">{FL_BANNER}</p>
        <h1 className="fl-title">Head console</h1>
        <p role="alert">Admin access only. Sign in with an admin account to open this screen.</p>
      </main>
    );
  }
  return <HeadConsoleInner ownerId={me?.user_id ?? ''} initialTab={initialTab} />;
}

export function HeadTabs({ tab, onTab }: { tab: Tab; onTab: (t: Tab) => void }) {
  return (
    <nav className="fl-tabs" aria-label="Head console sections">
      {TABS.map((t) => (
        <button
          key={t}
          type="button"
          className={`fl-touch fl-tab${tab === t ? ' is-active' : ''}`}
          aria-pressed={tab === t}
          onClick={() => onTab(t)}
        >
          {t}
        </button>
      ))}
    </nav>
  );
}

function HeadConsoleInner({ ownerId, initialTab, getToken }: { ownerId: string; initialTab: Tab; getToken?: () => string | null }) {
  const stream = useHeadStream(getToken ?? (() => getAuth().accessToken));
  const { state, connected, error, sessionId, joinCode, audienceToken, fetchLedger } = stream;
  const toasts = useToasts();
  const [tab, setTab] = useState<Tab>(initialTab);
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);
  const [revoking, setRevoking] = useState(false);
  const [artifactStatus, setArtifactStatus] = useState<string | null>(null);
  const [ledgerEntries, setLedgerEntries] = useState<LedgerEntry[]>([]);
  const [ledgerBodies, setLedgerBodies] = useState<string[] | undefined>();
  const [fetchedLedgerHead, setFetchedLedgerHead] = useState<string | null>(null);
  const [rogued, setRogued] = useState<Record<string, boolean>>({});
  const seenIn = useRef(0);
  const seenOut = useRef(0);
  const seenAgg = useRef(0);

  // Push transfer pop-ups for every weights_in / weights_out / aggregated.
  useEffect(() => {
    if (state.weightsIn.length > seenIn.current) {
      for (const e of state.weightsIn.slice(seenIn.current)) {
        const included = state.aggregated.some(
          (a) => a.round === e.round && a.contributors.includes(e.nodeId),
        );
        toasts.push(toastFromIn(e, included ? true : e.checks.bounds && e.checks.schema ? null : false));
      }
      seenIn.current = state.weightsIn.length;
    }
    if (state.weightsOut.length > seenOut.current) {
      for (const e of state.weightsOut.slice(seenOut.current)) toasts.push(toastFromOut(e));
      seenOut.current = state.weightsOut.length;
    }
    if (state.aggregated.length > seenAgg.current) {
      for (const e of state.aggregated.slice(seenAgg.current)) toasts.push(toastFromAggregate(e));
      seenAgg.current = state.aggregated.length;
    }
  }, [state.weightsIn, state.weightsOut, state.aggregated, toasts]);

  useEffect(() => {
    if (!sessionId) return;
    let cancelled = false;
    (async () => {
      const art = await stream.fetchArtifact(sessionId);
      if (!cancelled && art) {
        const metrics = (art.metrics && typeof art.metrics === 'object' ? art.metrics : {}) as Record<
          string,
          unknown
        >;
        setArtifactStatus(
          art.hmac ? 'HMAC present — server-generated signature' : 'HMAC missing',
        );
        setStateArtifact(art, metrics);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, state.status]);

  useEffect(() => {
    if (!sessionId) return;
    let cancelled = false;
    void fetchLedger(sessionId).then(log => {
      if (!cancelled && log) {
        setLedgerEntries(log.entries as LedgerEntry[]);
        setLedgerBodies(log.canonical_bodies);
        setFetchedLedgerHead(log.head);
      }
    });
    return () => { cancelled = true; };
  }, [sessionId, state.status, state.weightsIn.length, state.weightsOut.length, fetchLedger]);

  const [artifactJson, setArtifactJson] = useState<Record<string, unknown> | null>(null);
  const [artifactMetrics, setArtifactMetrics] = useState<{ mae: number; r2: number; acc: number } | null>(null);
  function setStateArtifact(art: Record<string, unknown>, metrics: Record<string, unknown>) {
    setArtifactJson(art);
    if (typeof metrics.mae_points === 'number') {
      setArtifactMetrics({
        mae: metrics.mae_points,
        r2: typeof metrics.r2 === 'number' ? metrics.r2 : 0,
        acc: typeof metrics.high_risk_acc === 'number' ? metrics.high_risk_acc : 0,
      });
    }
  }

  const global = selectGlobal(state);
  const latestPerNode = useMemo(() => selectLatestInPerNode(state), [state]);
  const nodeCards = useMemo(() => selectNodeCards(state), [state]);
  const violations = useMemo(() => selectViolations(state), [state]);
  const fedPoints = useMemo(
    () => selectFedSeries(state).map((s) => ({ round: s.round, mae: s.mae })),
    [state],
  );
  const localMeanPoints = useMemo(() => selectLocalMeanSeries(state), [state]);
  const perNodeLocal = useMemo(() => {
    const out: Record<string, { round: number; mae: number }[]> = {};
    for (const [nodeId, byRound] of Object.entries(state.perNodeMetrics)) {
      out[nodeId] = Object.entries(byRound)
        .map(([r, m]) => ({ round: Number(r), mae: m.mae }))
        .sort((a, b) => a.round - b.round);
    }
    return out;
  }, [state]);

  const centralisedPoints = useMemo(() => {
    if (!state.baselines || !state.baselines.centralised) return [];
    const maxR = state.fedSeries.length ? state.fedSeries[state.fedSeries.length - 1]!.round : 1;
    return [
      { round: 1, mae: state.baselines.centralised },
      { round: Math.max(1, maxR), mae: state.baselines.centralised },
    ];
  }, [state]);

  const ceilingMae = state.baselines?.ceiling ?? null;
  const nodesForTopology = nodeCards.map((n) => ({ nodeId: n.nodeId, profile: n.profile }));
  const lastAggRound = state.aggregated.length ? state.aggregated[state.aggregated.length - 1]!.round : null;

  const [mode, setMode] = useState<'rounds' | 'live'>('live');
  const onCreate = async () => {
    await stream.startSession({ mode, rounds: 15, min_nodes: mode === 'live' ? 1 : 2, quorum: 'strict', seed: 42 });
  };
  const onStart = () => sessionId && void stream.control('start', sessionId);
  const onAbort = () => sessionId && void stream.control('abort', sessionId);
  const onRunRound = async () => {
    if (!sessionId) return;
    if (await stream.control('start', sessionId)) await stream.control('run-round', sessionId);
  };
  const onStop = () => sessionId && void stream.control('stop', sessionId);
  const connectedCount = nodeCards.filter(node => node.status === 'connected').length;
  const onRevoke = async () => {
    if (!sessionId) return;
    setRevoking(true);
    await stream.control('revoke-codes', sessionId);
    setRevoking(false);
  };
  const onAddNode = (profile: string, rogue?: 'rows' | 'poison') => {
    if (!sessionId) return;
    void stream.addLocalNodes(sessionId, [profile], rogue).then((ok) => {
      if (ok && rogue) setRogued((r) => ({ ...r, [`${profile}:${rogue}`]: true }));
    });
  };

  const banner = (
    <p className="fl-banner" role="note">
      {FL_BANNER}
    </p>
  );

  const networkPanel = (
    <>
      <section aria-label="Controls" className="fl-panel">
        <details className="fl-session-strip" open={state.status === 'idle' || state.status === 'lobby'}>
          <summary>Session</summary>
          <p className="fl-muted mono">
          session: {sessionId ?? '—'} · owner {ownerId.slice(0, 12)} · status {state.status} ·{' '}
          {connected ? 'stream connected' : 'stream disconnected'}
        </p>
        {error && (
          <p className="fl-bad" role="alert">
            {error}
          </p>
        )}
        <div className="fl-field" style={{ maxWidth: 260 }}>
          <span className="field-label">Session mode</span>
          <select
            className="fl-input"
            value={mode}
            onChange={(e) => setMode(e.target.value as 'rounds' | 'live')}
            aria-label="Session mode"
          >
            <option value="rounds">Rounds</option>
            <option value="live">
              Live — automatic consent-based learning
            </option>
          </select>
        </div>
        <div className="fl-actions">
          <button type="button" className="fl-touch" onClick={() => void onCreate()}>
            Create session
          </button>
          <button type="button" className="fl-touch" onClick={onStart} disabled={!sessionId || connectedCount === 0 || state.status === 'running'}>
            Start
          </button>
          {(state.config?.mode ?? mode) === 'live' && <>
            <button type="button" className="fl-touch" onClick={() => void onRunRound()} disabled={!sessionId || connectedCount === 0 || state.status === 'done'}>Run round now</button>
            <button type="button" className="fl-touch" onClick={onStop} disabled={!sessionId || state.status !== 'running'}>Stop and save model</button>
          </>}
          <button type="button" className="fl-touch" onClick={onAbort} disabled={!sessionId}>
            Abort
          </button>
        </div>
        <p className="fl-muted">Live sessions accept consenting users automatically. The first participant starts a round; file actions trigger subsequent rounds. One participant demonstrates the protocol; add more devices to demonstrate multi-party averaging.</p>
        <h4>Add a simulated node</h4>
        <div className="fl-actions">
          {PROFILES.map((p) => (
            <button key={p} type="button" className="fl-touch" disabled={!sessionId} onClick={() => onAddNode(p)}>
              + {p}
            </button>
          ))}
        </div>
        <h4>Rogue demos</h4>
        <p className="fl-muted">Simulated misbehaving node — for demonstration only.</p>
        <div className="fl-actions">
          <button type="button" className="fl-touch" disabled={!sessionId} onClick={() => onAddNode('bank', 'rows')}>
            Rogue rows (hospital)
          </button>
          <button type="button" className="fl-touch" disabled={!sessionId} onClick={() => onAddNode('hospital', 'poison')}>
            Rogue poison (hospital)
          </button>
        </div>
        {Object.keys(rogued).length > 0 && (
          <p className="fl-bad" role="status">
            ● simulated misbehaving node armed: {Object.keys(rogued).join(', ')}
          </p>
        )}
        </details>
      </section>

      <section aria-label="Topology" className="fl-panel">
        <h3>Topology</h3>
        <TopologyView
          nodes={nodesForTopology}
          weightsIn={state.weightsIn}
          weightsOut={state.weightsOut}
          aggregatedRound={lastAggRound}
        />
      </section>

      <section aria-label="Weight bars" className="fl-panel">
        <h3>Weights</h3>
        <WeightBars
          globalValues={global ? [...global.w, global.b] : null}
          latestPerNode={latestPerNode}
        />
      </section>

      <section aria-label="Node cards" className="fl-panel">
        <h3>Nodes</h3>
        <NodeCards nodes={nodeCards} />
      </section>

      <section aria-label="Join and QR" className="fl-panel">
        <h3>Join / audience links</h3>
        <JoinQrPanel joinCode={joinCode} audienceToken={audienceToken} onRevoke={() => void onRevoke()} revoking={revoking} />
      </section>
    </>
  );

  const ledgerPanel = (
    <>
      <section aria-label="Transfer ledger" className="fl-panel">
        <h3>Transfer ledger</h3>
        <TransferLedger entries={ledgerEntries} head={fetchedLedgerHead} canonicalBodies={ledgerBodies} />
      </section>
      <section aria-label="Masked view" className="fl-panel">
        <h3>Masked view (Phase 5)</h3>
        <MaskedView
          maskedIn={state.maskedIn}
          aggregated={state.aggregated}
          secaggOn={state.config?.secagg === true || state.maskedIn.length > 0}
        />
      </section>
      <section aria-label="FedAvg verifier" className="fl-panel">
        <h3>FedAvg verifier</h3>
        <FedAvgVerifier weightsIn={state.weightsIn} aggregated={state.aggregated} />
      </section>
    </>
  );

  const accuracyPanel = (
    <>
      <section aria-label="Three curves" className="fl-panel">
        <h3>Accuracy — three curves</h3>
        <p className="fl-muted">Live-session evaluation uses synthetic data and refreshes when participant profiles change. Baselines exclude live vault rows.</p>
        <ThreeCurves
          federated={fedPoints}
          localMean={localMeanPoints}
          perNodeLocal={perNodeLocal}
          centralised={centralisedPoints}
          ceiling={ceilingMae}
        />
      </section>
      <section aria-label="Trajectories" className="fl-panel">
        <h3>Weight trajectories</h3>
        <Trajectories aggregated={state.aggregated} ceiling={state.ceilingWeights} />
      </section>
    </>
  );

  const wirePanel = (
    <>
      <section aria-label="Wire inspector" className="fl-panel">
        <h3>Wire inspector</h3>
        <WireInspector frames={state.wireFrames} />
      </section>
      {violations.length > 0 && (
        <section aria-label="Violations" className="fl-panel">
          <h3>Violations</h3>
          <ul className="fl-list">
            {violations.map((v, i) => (
              <li key={i} className="fl-bad">
                round {v.round} · {v.nodeId} · {v.code}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );

  const finalPanel = (
    <section aria-label="Final panel" className="fl-panel">
      <h3>Final panel</h3>
      {artifactJson ? (
        <>
          <p className="fl-muted mono">features: {FEATURES.join(', ')}</p>
          <pre className="fl-json mono">{JSON.stringify(artifactJson, null, 2)}</pre>
          <dl className="fl-kv">
            <div className="fl-kv-row">
              <dt>content hash</dt>
              <dd className="mono">{String(artifactJson.content_sha256 ?? '—')}</dd>
            </div>
            <div className="fl-kv-row">
              <dt>HMAC status</dt>
              <dd>{artifactStatus ?? '—'}</dd>
            </div>
            {artifactMetrics && (
              <>
                <div className="fl-kv-row">
                  <dt>MAE (points)</dt>
                  <dd className="tnum">{artifactMetrics.mae.toFixed(2)}</dd>
                </div>
                <div className="fl-kv-row">
                  <dt>R²</dt>
                  <dd className="tnum">{artifactMetrics.r2.toFixed(3)}</dd>
                </div>
                <div className="fl-kv-row">
                  <dt>High-risk accuracy</dt>
                  <dd className="tnum">{(artifactMetrics.acc * 100).toFixed(1)}%</dd>
                </div>
              </>
            )}
            <div className="fl-kv-row">
              <dt>ledger head</dt>
              <dd className="mono">{state.ledgerHead ?? '—'}</dd>
            </div>
          </dl>
        </>
      ) : (
        <p className="fl-muted">The artifact appears here when the session finishes.</p>
      )}
    </section>
  );

  const privacyPanel = (
    <section aria-label="Privacy ledger" className="fl-panel">
      <h3>Privacy ledger</h3>
      <PrivacyLedgerPanel />
    </section>
  );

  const activePanel =
    tab === 'Network' ? networkPanel : tab === 'Ledger' ? ledgerPanel : tab === 'Accuracy' ? accuracyPanel : wirePanel;

  return (
    <main className="fl-shell">
      {banner}
      <h1 className="fl-title">Head console</h1>
      <p className="fl-muted">
        Head PC only. This screen shows weights in and out, with pop-ups and a ledger. Child nodes see receipts only;
        the audience sees round summaries only.
      </p>

      <TransferToastStack
        toasts={toasts.toasts}
        onDismiss={toasts.dismiss}
        onOpen={toasts.setOpen}
        muted={toasts.muted}
        onToggleMute={toasts.toggleMute}
      />
      <ToastDetailDrawer item={toasts.open} onClose={() => toasts.setOpen(null)} />

      <HeadTabs tab={tab} onTab={setTab} />

      <div className="fl-layout">
        <div className="fl-col" data-col="left">
          {activePanel}
        </div>
        <div className="fl-col" data-col="right">
          {tab === 'Network' && (
            <>
              {finalPanel}
              {privacyPanel}
            </>
          )}
          {tab === 'Ledger' && (
            <>
              {accuracyPanel}
              {privacyPanel}
            </>
          )}
          {tab === 'Accuracy' && (
            <>
              {ledgerPanel}
              {finalPanel}
            </>
          )}
          {tab === 'Wire' && (
            <>
              {finalPanel}
              {privacyPanel}
            </>
          )}
        </div>
      </div>

      {/* Below 900 px the tabs above pick one panel at a time; the second
          column stacks under the first via CSS so nothing is hidden. */}
      <div className="fl-mobile-extra">
        {tab !== 'Network' && (
          <>
            {finalPanel}
            {privacyPanel}
          </>
        )}
      </div>
    </main>
  );
}

export type { WeightsIn };
