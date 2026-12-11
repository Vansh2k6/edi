import { readFileSync } from 'node:fs';
import { useState } from 'react';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  headReducer,
  initialHeadState,
  parseHeadEvent,
  recomputeFedAvg,
  fedAvgMatches,
  selectFedSeries,
  selectGlobal,
  selectLatestInPerNode,
  selectNodeCards,
} from '../features/fl/head/headState';
import { NodeCards } from '../features/fl/components/NodeCards';
import { ReceiptList } from '../features/fl/components/ReceiptList';
import { TransferLedger, verifyChain, type LedgerEntry } from '../features/fl/components/TransferLedger';
import { toastFromAggregate, toastFromIn, toastFromOut } from '../features/fl/components/TransferToast';
import { sha256HexPure, sha256OfString, canonicalJsonBytes } from '../features/fl/engine/sha256';
import { initialNodeState, nodeReducer, receiptFromEvent, receiptText } from '../features/fl/node/nodeState';
import { initialPublicState, parsePublicFrame, publicReducer } from '../features/fl/public/publicState';
import { readAndScrubFragment } from '../features/fl/public/usePublicStream';
import { HeadTabs } from '../features/fl/head/HeadConsole';
import { LiveView } from '../features/fl/public/LivePage';
import { NodeView } from '../features/fl/node/NodePage';

const here = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(here, '..');

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const CHECKS = { schema: true, round: true, replay: true, bounds: true };

function applyAll(frames: unknown[]) {
  let state = initialHeadState;
  for (const f of frames) {
    const ev = parseHeadEvent(f);
    if (ev) state = headReducer(state, ev);
  }
  return state;
}

const SESSION = [
  { type: 'session_created', t: '2026-12-09T10:00:00Z', data: { config: { rounds: 15 }, status: 'lobby' } },
  { type: 'node_joined', t: '2026-12-09T10:00:01Z', data: { node_id: 'n-bank-1', profile: 'bank', client_kind: 'python', n_train: 480 } },
  { type: 'node_joined', t: '2026-12-09T10:00:02Z', data: { node_id: 'n-hosp-1', profile: 'hospital', client_kind: 'python', n_train: 320 } },
  {
    type: 'weights_out',
    t: '2026-12-09T10:00:03Z',
    data: { round: 1, node_id: 'n-bank-1', w: [0, 0, 0, 0, 0], b: 0, model_sha256: 'a'.repeat(64), bytes: 150, ledger_i: 1 },
  },
  {
    type: 'weights_in',
    t: '2026-12-09T10:00:04Z',
    data: {
      round: 1, node_id: 'n-bank-1', w: [0.1, 0.2, 0.3, 0.4, 0.5], b: 0.6, n: 480,
      metrics: { train_loss: 0.5, global_mae_on_local_val: 7.1 }, bytes: 158,
      frame_sha256: 'b'.repeat(64), delta_norm: 0.9, checks: CHECKS, ledger_i: 2,
    },
  },
  {
    type: 'weights_in',
    t: '2026-12-09T10:00:05Z',
    data: {
      round: 1, node_id: 'n-hosp-1', w: [0.2, 0.2, 0.2, 0.2, 0.2], b: 0.2, n: 320,
      metrics: { train_loss: 0.6, global_mae_on_local_val: 7.3 }, bytes: 158,
      frame_sha256: 'c'.repeat(64), delta_norm: 0.4, checks: CHECKS, ledger_i: 3,
    },
  },
  {
    type: 'aggregated',
    t: '2026-12-09T10:00:06Z',
    data: {
      round: 1, w: [0.14, 0.2, 0.26, 0.32, 0.38], b: 0.44,
      contributors: ['n-bank-1', 'n-hosp-1'], model_sha256: 'd'.repeat(64),
      fedavg_check: { recomputed: [0.14, 0.2, 0.26, 0.32, 0.38, 0.44], match: true },
    },
  },
  {
    type: 'metrics',
    t: '2026-12-09T10:00:07Z',
    data: {
      round: 1,
      global: { mae: 6.1, r2: 0.7, acc: 0.8 },
      baselines: { local_mean: 7.5, per_node: { bank: 7.4, hospital: 7.6 }, centralised: 5.4, ceiling: 5.2 },
      per_node: { 'n-bank-1': { mae: 6.0, r2: 0.71, acc: 0.81 } },
      ceiling_weights: [0.15, 0.21, 0.27, 0.33, 0.39, 0.45],
    },
  },
];

describe('headState selectors', () => {
  it('tracks nodes, latest-per-node, fed series and global model', () => {
    const state = applyAll(SESSION);
    expect(state.status).toBe('lobby');
    expect(selectNodeCards(state)).toHaveLength(2);
    expect(selectLatestInPerNode(state)['n-hosp-1']?.n).toBe(320);
    expect(selectFedSeries(state)).toEqual([{ round: 1, mae: 6.1 }]);
    expect(selectGlobal(state)?.b).toBeCloseTo(0.44);
    expect(state.ceilingWeights?.[0]).toBeCloseTo(0.15);
  });

  it('recomputes FedAvg and compares to the coordinator value', () => {
    const state = applyAll(SESSION);
    const rec = recomputeFedAvg(state.weightsIn, 1);
    expect(rec?.contributors).toEqual(['n-bank-1', 'n-hosp-1']);
    const agg = state.aggregated[0] as (typeof state.aggregated)[number];
    expect(fedAvgMatches(rec, agg)).toBe(true);
  });

  it('rejects unknown event types', () => {
    expect(parseHeadEvent({ type: 'mystery', data: {} })).toBeNull();
    expect(parseHeadEvent(null)).toBeNull();
    expect(parseHeadEvent('x')).toBeNull();
  });
});

describe('transfer toast text (10.3.1)', () => {
  const state = applyAll(SESSION);
  const out = state.weightsOut[0] as (typeof state.weightsOut)[number];
  const inn = state.weightsIn[0] as (typeof state.weightsIn)[number];
  const agg = state.aggregated[0] as (typeof state.aggregated)[number];

  it('in toast says Weights received with node, round, bytes and hash', () => {
    const t = toastFromIn(inn, true);
    expect(t.text).toContain('⬇ Weights received');
    expect(t.text).toContain('n-bank-1');
    expect(t.text).toContain('round 1');
    expect(t.text).toContain('158 B');
    expect(t.detail.numbers).toHaveLength(6);
    expect(t.detail.included).toBe(true);
    expect(t.detail.checks?.schema).toBe(true);
  });

  it('out toast says Global model sent', () => {
    const t = toastFromOut(out);
    expect(t.text).toContain('⬆ Global model sent');
    expect(t.text).toContain('round 1');
  });

  it('aggregate toast says Aggregated with contributors', () => {
    const t = toastFromAggregate(agg);
    expect(t.text).toContain('Σ Aggregated 2/2');
    expect(t.detail.contributors).toEqual(['n-bank-1', 'n-hosp-1']);
  });
});

function buildChain(): LedgerEntry[] {
  const entries: LedgerEntry[] = [];
  let prev = '0'.repeat(64);
  const bodies: Record<string, unknown>[] = [
    { i: 0, dir: 'config', config_sha256: 'e'.repeat(64) },
    {
      i: 1, dir: 'out', round: 1, node_id: 'n-bank-1', profile: 'bank',
      w: [0, 0, 0, 0, 0], b: 0, bytes: 150, frame_sha256: 'a'.repeat(64),
    },
    {
      i: 2, dir: 'in', round: 1, node_id: 'n-bank-1', profile: 'bank',
      w: [0.1, 0.2, 0.3, 0.4, 0.5], b: 0.6, n: 480, bytes: 158,
      frame_sha256: 'b'.repeat(64), delta_norm: 0.9, checks: CHECKS,
    },
  ];
  for (const body of bodies) {
    const entry = { ...body, prev } as unknown as LedgerEntry;
    const withoutHash: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(entry)) if (k !== 'hash') withoutHash[k] = v;
    const prevBytes = new TextEncoder().encode(prev);
    const bodyBytes = canonicalJsonBytes(withoutHash);
    const all = new Uint8Array(prevBytes.length + bodyBytes.length);
    all.set(prevBytes, 0);
    all.set(bodyBytes, prevBytes.length);
    entry.hash = sha256HexPure(all);
    prev = entry.hash;
    entries.push(entry);
  }
  return entries;
}

describe('ledger verify in the browser (pure-JS sha256)', () => {
  it('verifies Python float spellings and rejects mismatched fields, bytes and head', () => {
    const canonical = '{"b":0.0,"dir":"out","i":0,"prev":"' + '0'.repeat(64) + '","w":[0.0,1e-07,-0.0]}';
    const hash = sha256HexPure(new TextEncoder().encode('0'.repeat(64) + canonical));
    const entry = { ...JSON.parse(canonical), hash } as LedgerEntry;
    expect(verifyChain([entry], [canonical], hash).ok).toBe(true);
    expect(verifyChain([{ ...entry, b: 1 }], [canonical], hash).ok).toBe(false);
    expect(verifyChain([entry], [canonical.replace('0.0', '0')], hash).ok).toBe(false);
    expect(verifyChain([entry], [canonical], 'f'.repeat(64)).ok).toBe(false);
  });
  it('accepts a valid chain and rejects a tampered one at the right index', () => {
    const chain = buildChain();
    expect(verifyChain(chain)).toEqual({ ok: true, brokenAt: null });

    const tampered = chain.map((e, i) =>
      i === 2 ? { ...e, w: [9, 9, 9, 9, 9] } : e,
    );
    expect(verifyChain(tampered)).toEqual({ ok: false, brokenAt: 2 });
  });

  it('renders Verify chain result and Download ledger', async () => {
    // jsdom has no URL.createObjectURL — stub it.
    URL.createObjectURL = vi.fn(() => 'blob:fake');
    URL.revokeObjectURL = vi.fn();
    const chain = buildChain();
    render(<TransferLedger entries={chain} head={chain[chain.length - 1]!.hash} />);
    fireEvent.click(screen.getByRole('button', { name: 'Verify chain' }));
    await waitFor(() => expect(screen.getByText(/Chain OK/)).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Download ledger' })).toBeInTheDocument();
  });
});

describe('fragment scrub (8.3)', () => {
  it('reads the token once and scrubs it from the URL', () => {
    const replace = vi.fn();
    window.history.replaceState = replace;
    Object.defineProperty(window, 'location', {
      value: new URL('http://localhost/fl/live#t=secret-token-123'),
      writable: true,
    });
    const token = readAndScrubFragment('t');
    expect(token).toBe('secret-token-123');
    expect(replace).toHaveBeenCalled();
    const scrubbedTo = String((replace.mock.calls[0] as unknown[])[2]);
    expect(scrubbedTo).not.toContain('secret-token');
    expect(scrubbedTo).not.toContain('#t=');
  });

  it('returns null when no fragment is present', () => {
    Object.defineProperty(window, 'location', {
      value: new URL('http://localhost/fl/live'),
      writable: true,
    });
    expect(readAndScrubFragment('t')).toBeNull();
  });
});

describe('nodeState / publicState cannot hold weight values', () => {
  it('node receipts carry only round/direction/bytes/hash/verified', () => {
    const row = receiptFromEvent({
      type: 'receipt',
      round: 5,
      update_sha256: 'a'.repeat(64),
      bytes: 158,
      accepted: true,
      checks: CHECKS,
      // Even if a hostile frame smuggles weights in, they are dropped.
      w: [1, 2, 3, 4, 5],
      b: 9,
      n: 480,
    } as never);
    expect(row).toEqual({
      round: 5,
      direction: 'out',
      bytes: 158,
      hash: 'a'.repeat(64),
      verified: true,
    });
    expect(Object.keys(row as object).sort()).toEqual(['bytes', 'direction', 'hash', 'round', 'verified']);

    let state = nodeReducer(initialNodeState, { kind: 'receipt', row: row as never });
    expect(JSON.stringify(state)).not.toContain('"w"');
    state = nodeReducer(state, { kind: 'welcome', profile: 'bank', ownRows: 480 });
    expect(state.profile).toBe('bank');
    expect(receiptText(row as never)).toContain('Parameters only, no records.');
    expect(receiptText(row as never)).not.toContain('0.1');
  });

  it('ReceiptList renders no numbers', () => {
    render(
      <ReceiptList
        receipts={[{ round: 5, direction: 'in', bytes: 158, hash: 'c'.repeat(64), verified: true }]}
      />,
    );
    expect(screen.getByText(/Model weights received/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\bw\s*[:=]/);
  });

  it('public state holds no w/b/n/node_id/profile', () => {
    const frame = parsePublicFrame({
      type: 'round_done',
      data: {
        round: 3,
        rounds_total: 15,
        model_sha256: 'd'.repeat(64),
        node_count: 3,
        global: { mae: 5.9, r2: 0.75, acc: 0.83 },
        // Hostile extras must be ignored by the parser:
        w: [1, 2, 3, 4, 5],
        b: 1,
        n: 999,
        node_id: 'n-bank-1',
        profile: 'bank',
      },
    });
    expect(frame?.type).toBe('round_done');
    const state = publicReducer(initialPublicState, frame as never);
    const json = JSON.stringify(state);
    expect(json).not.toContain('n-bank-1');
    expect(json).not.toContain('"bank"');
    expect(state.current?.global.mae).toBe(5.9);
    expect(Object.keys(state.current as object).sort()).toEqual([
      'global',
      'modelSha256',
      'nodeCount',
      'round',
      'roundsTotal',
    ]);
  });

  it('audience view shows round summary only — no names, codes or numbers', () => {
    render(
      <LiveView
        state={{
          status: 'live',
          roundsTotal: 15,
          nodeCount: 3,
          current: {
            round: 7,
            roundsTotal: 15,
            modelSha256: 'd'.repeat(64),
            nodeCount: 3,
            global: { mae: 5.9, r2: 0.75, acc: 0.83 },
          },
          curve: [
            { round: 6, mae: 6.2 },
            { round: 7, mae: 5.9 },
          ],
        }}
        connected
        hasToken
      />,
    );
    expect(screen.getByText(/Round/)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('n-bank-1');
    expect(document.body.textContent).not.toMatch(/join code/i);
    expect(document.body.textContent).toContain('Simulated — separate devices on synthetic data.');
  });

  it('node view shows receipts panel with the honest info line and no weights', () => {
    render(<NodeView state={initialNodeState} connected={false} hasCode={false} />);
    expect(screen.getByText(/does not display model weights/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/w\d\s*[:=]\s*-?\d/);
  });
});

describe('admin tab switching at 390 and 1280 px', () => {
  function TabHarness() {
    const [tab, setTab] = useState<'Network' | 'Ledger' | 'Accuracy' | 'Wire'>('Network');
    return (
      <div>
        <HeadTabs tab={tab} onTab={setTab} />
        <div data-testid="active-panel">{tab}</div>
      </div>
    );
  }

  it.each([390, 1280])('shows the four tabs at %ipx and switches panels', (width) => {
    Object.defineProperty(window, 'innerWidth', { value: width, writable: true });
    render(<TabHarness />);
    for (const t of ['Network', 'Ledger', 'Accuracy', 'Wire']) {
      expect(screen.getByRole('button', { name: t })).toBeInTheDocument();
    }
    fireEvent.click(screen.getByRole('button', { name: 'Ledger' }));
    expect(screen.getByTestId('active-panel').textContent).toBe('Ledger');
    fireEvent.click(screen.getByRole('button', { name: 'Accuracy' }));
    expect(screen.getByTestId('active-panel').textContent).toBe('Accuracy');
    fireEvent.click(screen.getByRole('button', { name: 'Wire' }));
    expect(screen.getByTestId('active-panel').textContent).toBe('Wire');
    fireEvent.click(screen.getByRole('button', { name: 'Network' }));
    expect(screen.getByTestId('active-panel').textContent).toBe('Network');
  });
});

describe('reduced motion + no browser storage', () => {
  it('TopologyView renders statically under prefers-reduced-motion', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn((q: string) => ({
        matches: q.includes('reduced-motion'),
        media: q,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      })),
    );
    const { TopologyView } = await import('../features/fl/components/TopologyView');
    render(
      <TopologyView
        nodes={[{ nodeId: 'n-bank-1', profile: 'bank' }]}
        weightsIn={[]}
        weightsOut={[]}
        aggregatedRound={null}
      />,
    );
    expect(screen.getByText(/Coordinator/)).toBeInTheDocument();
    expect(screen.getAllByText(/bank/).length).toBeGreaterThan(0);
  });

  it('FL source uses no browser storage (I4)', () => {
    const files = [
      'features/fl/head/headState.ts',
      'features/fl/head/useHeadStream.ts',
      'features/fl/head/HeadConsole.tsx',
      'features/fl/head/JoinQrPanel.tsx',
      'features/fl/node/nodeState.ts',
      'features/fl/node/useNodeStream.ts',
      'features/fl/node/NodePage.tsx',
      'features/fl/public/publicState.ts',
      'features/fl/public/usePublicStream.ts',
      'features/fl/public/LivePage.tsx',
      'features/fl/components/TransferToast.tsx',
      'features/fl/components/TransferLedger.tsx',
      'features/fl/components/TopologyView.tsx',
      'features/fl/components/WeightBars.tsx',
      'features/fl/components/Trajectories.tsx',
      'features/fl/components/ThreeCurves.tsx',
      'features/fl/components/NodeCards.tsx',
      'features/fl/components/FedAvgVerifier.tsx',
      'features/fl/components/WireInspector.tsx',
      'features/fl/components/PrivacyLedger.tsx',
      'features/fl/components/ReceiptList.tsx',
    ];
    for (const rel of files) {
      const code = readFileSync(resolve(SRC, rel), 'utf-8');
      expect(code, rel).not.toMatch(/\b(localStorage|sessionStorage)\b/);
    }
  });
});

describe('pure-JS sha256 vectors', () => {
  it('matches the standard vectors', () => {
    expect(sha256OfString('')).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
    expect(sha256OfString('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    // 1,000 × 'a'
    const big = new Uint8Array(1000).fill(0x61);
    expect(sha256HexPure(big)).toBe(
      '41edece42d63e8d9bf515a9ba6932e1c20cbc9f5a5d134645adb5db1b9737ea3',
    );
  });
});

describe('copy audit (banned phrases, 1.4)', () => {
  const BANNED = [
    /zero-knowledge/i,
    /secure FL/i,
    /private AI/i,
    /the platform cannot read your data/i,
    /\bgradients\b/i,
    /weight deltas/i,
    /container-isolated/i,
    /consented sample data/i,
  ];

  it('no FL user-facing source contains a banned phrase', () => {
    const files = [
      'features/fl/head/HeadConsole.tsx',
      'features/fl/head/JoinQrPanel.tsx',
      'features/fl/node/NodePage.tsx',
      'features/fl/node/nodeState.ts',
      'features/fl/public/LivePage.tsx',
      'features/fl/public/publicState.ts',
      'features/fl/components/TransferToast.tsx',
      'features/fl/components/TransferLedger.tsx',
      'features/fl/components/TopologyView.tsx',
      'features/fl/components/WeightBars.tsx',
      'features/fl/components/Trajectories.tsx',
      'features/fl/components/ThreeCurves.tsx',
      'features/fl/components/NodeCards.tsx',
      'features/fl/components/FedAvgVerifier.tsx',
      'features/fl/components/WireInspector.tsx',
      'features/fl/components/PrivacyLedger.tsx',
      'features/fl/components/ReceiptList.tsx',
      'features/fl/components/format.ts',
    ];
    for (const rel of files) {
      const code = readFileSync(resolve(SRC, rel), 'utf-8');
      for (const pattern of BANNED) {
        expect(code, `${rel} matches ${pattern}`).not.toMatch(pattern);
      }
    }
  });

  it('every FL page carries the permanent banner text in source', () => {
    for (const rel of [
      'features/fl/head/HeadConsole.tsx',
      'features/fl/node/NodePage.tsx',
      'features/fl/public/LivePage.tsx',
    ]) {
      const code = readFileSync(resolve(SRC, rel), 'utf-8');
      expect(code, rel).toContain('Simulated — separate devices on synthetic data.');
    }
  });
});

describe('node cards privacy line', () => {
  it('says N private rows stay on that device', () => {
    render(
      <NodeCards
        nodes={[
          {
            nodeId: 'n-bank-1',
            profile: 'bank',
            clientKind: 'python',
            nTrain: 480,
            status: 'connected',
            lastDeltaNorm: 0.9,
            messagesIn: 1,
            messagesOut: 1,
            bytesIn: 158,
            bytesOut: 150,
            lastSeenRound: 1,
          },
        ]}
      />,
    );
    expect(screen.getByText(/stay on that device/)).toBeInTheDocument();
    expect(screen.getByText(/480/)).toBeInTheDocument();
  });
});
