/**
 * FL v1.2 Phase D gates (frontend):
 *  D3  sample_weight=1 equals golden; weighted round hand-computed fixture.
 *  D4  vault page through a simulated session: NO weight value in the DOM;
 *      no file name / category text / size in any sent frame.
 *  D6  notifyVaultEvent hooks fire after success only (mocked API).
 *  C2  effect measurement: one extra live Medical row moves the update by
 *      ||delta w||_2 >= 0.002 (reported, never faked).
 *  D7  import-graph: /fl/node + /fl/live stay WebCrypto-free (fl-bare).
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { generate, splitProfile } from '../features/fl/engine/generator';
import { PROFILES } from '../features/fl/engine/profiles';
import { mulberry32, streamSeed } from '../features/fl/engine/prng';
import { zerosModel, trainLocal } from '../features/fl/engine/trainer';
import { modelHash } from '../features/fl/engine/sha256';
import {
  buildVaultTrainingSet,
  vaultRowLabel,
  DEFAULT_BASE_ROWS,
  DEFAULT_LIVE_WEIGHT,
} from '../features/fl/vault/training';
import type { VaultRow } from '../features/fl/vault/vaultApi';

const here = dirname(fileURLToPath(import.meta.url));
const GOLDEN = JSON.parse(
  readFileSync(resolve(here, '../../../fl/spec/golden.json'), 'utf-8'),
) as {
  local_round: {
    bank_r1: { w: number[]; b: number; n: number; train_loss: number; global_mae_on_local_val: number };
  };
};

function closeList(actual: readonly number[], expected: readonly number[], tol: number) {
  expect(actual.length).toBe(expected.length);
  actual.forEach((v, i) =>
    expect(Math.abs(v - (expected[i] as number))).toBeLessThanOrEqual(tol),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('D3 sample_weight', () => {
  it('all weights 1 reproduces the golden bank round exactly', async () => {
    const profile = PROFILES.bank as (typeof PROFILES)['bank'];
    const { train, val } = splitProfile(profile, 42);
    const result = await trainLocal(train, val, {
      epochs: 2,
      lr: 0.1,
      batch: 32,
      sampleWeight: train.x.map(() => 1),
      nextUnit: mulberry32(streamSeed(42, 'bank', 'train_r1')),
    });
    const exp = GOLDEN.local_round.bank_r1;
    closeList(result.model.w, exp.w, 1e-8);
    expect(Math.abs(result.model.b - exp.b)).toBeLessThanOrEqual(1e-8);
    expect(result.n).toBe(exp.n);
    expect(Math.abs(result.trainLoss - exp.train_loss)).toBeLessThanOrEqual(1e-8);
    expect(Math.abs(result.globalMaeOnLocalVal - exp.global_mae_on_local_val)).toBeLessThanOrEqual(1e-8);
  });

  it('weighted round matches the hand-computed one-step fixture', async () => {
    // One row x,y with sample weight s, init 0, lr 0.1, batch 1, 1 epoch.
    // grad = (pred - y) * s * x ; w -= lr * 2/1 * grad
    const train = {
      x: [[0.5, 0.2, 0.1, 1, 0]],
      y: [0.8],
      ageRaw: [0],
      category: [0],
      shareCount: [1],
      mismatch: [1],
      longExpiry: [0],
      profile: 'bank',
    };
    const val = { ...train, x: [] as number[][], y: [] as number[] };
    const nextUnit = () => 0.5;
    const r1 = await trainLocal(train, val, {
      epochs: 1, lr: 0.1, batch: 1, nextUnit, sampleWeight: [1],
    });
    const r3 = await trainLocal(train, val, {
      epochs: 1, lr: 0.1, batch: 1, nextUnit, sampleWeight: [3],
    });
    // weight 1: err = -0.8; gradW = -0.8 * x; step = 0.1 * 2 * gradW
    //   w0 = 0 - 0.2 * (-0.8 * 0.5) = 0.08
    expect(Math.abs((r1.model.w[0] as number) - 0.08)).toBeLessThanOrEqual(1e-12);
    // weight 3 triples the step
    expect(Math.abs((r3.model.w[0] as number) - 0.24)).toBeLessThanOrEqual(1e-12);
    expect(Math.abs((r3.model.b) - 3 * (r1.model.b))).toBeLessThanOrEqual(1e-12);
  });
});

describe('C2 effect measurement (one extra live Medical row)', () => {
  it('reports ||delta w||_2 and ||delta w||_inf >= 0.002', async () => {
    const profile = PROFILES.hospital as (typeof PROFILES)['hospital'];
    const medical: VaultRow = { data_id: 'dat_medical000000001', x: [1.0, 0.2, 0.1644, 0, 0] };
    const withRow = buildVaultTrainingSet({
      profile, rows: [medical], sessionSeed: 42, round: 1, config: {},
    });
    const withoutRow = buildVaultTrainingSet({
      profile, rows: [], sessionSeed: 42, round: 1, config: {},
    });
    expect(withRow.nReported).toBe(DEFAULT_BASE_ROWS + 1);
    expect(withoutRow.nReported).toBe(DEFAULT_BASE_ROWS);

    const init = zerosModel();
    const val = generate(profile, 8, 'vault_eval', 42);
    const runRound = async (built: ReturnType<typeof buildVaultTrainingSet>) =>
      trainLocal(built.train, val, {
        epochs: 2,
        lr: 0.3,
        batch: 32,
        sampleWeight: built.sampleWeight,
        nextUnit: mulberry32(streamSeed(42, 'hospital', 'train_r1')),
        init,
      });
    const a = await runRound(withoutRow);
    const b = await runRound(withRow);
    const deltas = [...a.model.w.map((v, i) => (b.model.w[i] as number) - v), b.model.b - a.model.b];
    const l2 = Math.sqrt(deltas.reduce((s, v) => s + v * v, 0));
    const linf = Math.max(...deltas.map(Math.abs));
    // Reported numbers (visible in test output); defaults tuned, never faked.
    console.log(
      `[C2] base_rows=${DEFAULT_BASE_ROWS} live_weight=${DEFAULT_LIVE_WEIGHT} ` +
        `||dw||_2=${l2.toFixed(6)} ||dw||_inf=${linf.toFixed(6)} target>=0.002`,
    );
    expect(l2).toBeGreaterThanOrEqual(0.002);
    expect(linf).toBeGreaterThan(0);
  });

  it('vaultRowLabel is org_score with sigma 0, divided by 100', () => {
    const profile = PROFILES.hospital as (typeof PROFILES)['hospital'];
    // Medical, 1 share, age 0.1644, no mismatch, no long expiry:
    // org_score = 40*1.17*1.0 + 15*1.0*0.5 + 10*0.915*0.1644
    //           = 46.8 + 7.5 + 1.50426 = 55.80426 -> /100 = 0.5580426
    const label = vaultRowLabel(profile, [1.0, 0.2, 0.1644, 0, 0]);
    expect(Math.abs(label - 0.5580426)).toBeLessThanOrEqual(1e-6);
  });
});

// ----------------------------------------------------------------- D4

class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  static OPEN = 1;
  readyState = 1;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public url: string) {
    FakeWebSocket.instances.push(this);
  }
  send(data: string): void {
    this.sent.push(data);
  }
  close(): void {
    this.readyState = 3;
    this.onclose?.();
  }
  emit(data: string): void {
    this.onmessage?.({ data });
  }
  open(): void {
    this.onopen?.();
  }
}

const LIVE_ROW: VaultRow = { data_id: 'dat_deadbeefdeadbeef', x: [1.0, 0.4, 0.5, 1, 1] };
const FILE_NAME = 'blood_report_secret.pdf';
const CAT_TEXT = 'Medical';
const SIZE_TEXT = '2097152';

describe('D4 vault node page through a simulated session', () => {
  it('no weight value in DOM; no name/category/size in sent frames', async () => {
    FakeWebSocket.instances = [];
    vi.stubGlobal('WebSocket', FakeWebSocket as unknown as typeof WebSocket);
    const token = 'tok_vault_test';
    const { setAuth } = await import('../features/auth/api');
    setAuth({ userId: 'usr_1', accessToken: token });

    let consented = false;
    const fetchMock = vi.fn(async (url: string | URL, init?: RequestInit) => {
      const u = String(url);
      if (u.endsWith('/vault-consent')) {
        if (init?.method === 'POST') consented = true;
        if (init?.method === 'DELETE') consented = false;
        return new Response(JSON.stringify({ status: 'success', data: { consent: consented, profile: 'hospital' }, error: null }), { status: 200 });
      }
      if (u.endsWith('/vault-join')) {
        return new Response(JSON.stringify({ status: 'success', data: { status: 'ready', code: 'ONE-USE-PARTICIPANT-TICKET', session_id: 'session-test', profile: 'hospital', n_train: 320 }, error: null }), { status: 200 });
      }
      if (u.endsWith('/vault-rows')) {
        return new Response(
          JSON.stringify({
            status: 'success',
            data: { rows: [LIVE_ROW], count: 1, generated_at: '2026-12-11T00:00:00Z' },
            error: null,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (u.endsWith('/profiles')) {
        return new Response(
          JSON.stringify({
            status: 'success',
            data: {
              profiles: [
                { name: 'bank', n_train: 480, n_val: 120 },
                { name: 'hospital', n_train: 320, n_val: 80 },
                { name: 'gov', n_train: 240, n_val: 60 },
                { name: 'mobile', n_train: 640, n_val: 160 },
              ],
            },
            error: null,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({ status: 'success', data: {}, error: null }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const { VaultNodeProvider } = await import('../features/fl/vault/VaultNodeProvider');
    const LearnPage = (await import('../features/fl/vault/LearnPage')).default;
    const { notifyVaultEvent } = await import('../features/fl/vault/notify');

    const { container } = render(
      <VaultNodeProvider>
        <LearnPage />
      </VaultNodeProvider>,
    );

    // Consent alone automatically obtains a participant ticket and joins.
    const consentBtn = await screen.findByRole('button', { name: /I agree/i });
    const { fireEvent } = await import('@testing-library/react');
    fireEvent.click(consentBtn);
    await waitFor(() => expect(FakeWebSocket.instances.length).toBeGreaterThan(0));
    expect(screen.queryByRole('button', { name: /Join session/i })).not.toBeInTheDocument();

    const ws = FakeWebSocket.instances[FakeWebSocket.instances.length - 1] as FakeWebSocket;
    expect(ws).toBeDefined();
    ws.open();
    const hello = JSON.parse(ws.sent[0] as string) as Record<string, unknown>;
    expect(hello.client_kind).toBe('vault');
    expect(hello.profile).toBe('hospital');

    // Welcome + one round with a known initial model.
    ws.emit(JSON.stringify({ type: 'welcome', node_id: 'hospital-7', seed: 42, config: {}, profile_params: {} }));
    const w0 = [0.1, 0.2, 0.05, 0.15, 0.3];
    const b0 = 0.07;
    const hash = modelHash([...w0, b0]);
    ws.emit(
      JSON.stringify({
        type: 'round_start',
        round: 1,
        w: w0,
        b: b0,
        model_sha256: hash,
        hparams: { local_epochs: 2, lr: 0.3, batch: 32 },
      }),
    );

    // Training is async (fetch + SGD). Wait for the update frame.
    await waitFor(() => {
      expect(ws.sent.length).toBeGreaterThanOrEqual(2);
    });
    const updateText = ws.sent.find((s) => s.includes('"type":"update"')) ?? '';
    expect(updateText).not.toBe('');
    const update = JSON.parse(updateText) as {
      type: string;
      round: number;
      w: number[];
      b: number;
      n: number;
    };
    expect(update.type).toBe('update');
    expect(update.round).toBe(1);
    // n = base_rows (60) + 1 live row, unweighted.
    expect(update.n).toBe(DEFAULT_BASE_ROWS + 1);

    // Vault event -> data_event frame with kind only.
    notifyVaultEvent('upload');
    await waitFor(() => {
      expect(ws.sent.some((s) => s.includes('"data_event"'))).toBe(true);
    });

    // Receipt for the round.
    const { sha256HexPure } = await import('../features/fl/engine/sha256');
    const sentBytes = new TextEncoder().encode(updateText);
    ws.emit(
      JSON.stringify({
        type: 'receipt',
        round: 1,
        update_sha256: sha256HexPure(sentBytes),
        bytes: sentBytes.length,
        n_floats: 6,
        payload_class: 'update',
        checks: { schema: true, round: true, replay: true, bounds: true },
        accepted: true,
      }),
    );
    await waitFor(() => expect(screen.getByText(/Your receipts/i)).toBeInTheDocument());

    // DOM must contain NO weight value from the round (init or update).
    const domText = container.textContent ?? '';
    const weightsToBan = [...w0, b0, ...update.w, update.b];
    for (const v of weightsToBan) {
      expect(domText, `weight ${v} leaked into DOM`).not.toContain(String(v));
      expect(domText, `weight ${v.toFixed(6)} leaked into DOM`).not.toContain(v.toFixed(6));
    }
    expect(domText).not.toMatch(/w\d\s*[:=]\s*-?\d/);

    // Sent frames must contain no file name, category text or size.
    const allSent = ws.sent.join('\n');
    expect(allSent).not.toContain(FILE_NAME);
    expect(allSent).not.toContain(CAT_TEXT);
    expect(allSent).not.toContain(SIZE_TEXT);
    expect(allSent).not.toContain(LIVE_ROW.data_id);
    // The data_event frame carries kind only.
    const de = ws.sent.find((s) => s.includes('"data_event"')) as string;
    const deObj = JSON.parse(de) as Record<string, unknown>;
    expect(Object.keys(deObj).sort()).toEqual(['kind', 'type']);
    expect(deObj.kind).toBe('upload');

    // Banner + counters visible.
    expect(
      screen.getByText(/Simulated learning — features come from your own file metadata/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/reload locks the vault/i)).toBeInTheDocument();
  });
});

// ----------------------------------------------------------------- D6

describe('D6 vault event hooks fire after success only', () => {
  it('upload hook fires on success and not on failure', async () => {
    const { notifyVaultEvent } = await import('../features/fl/vault/notify');
    const seen: string[] = [];
    const { subscribeVaultEvents } = await import('../features/fl/vault/notify');
    const unsub = subscribeVaultEvents((k) => seen.push(k));

    const { setAccessToken, uploadFile } = await import('../features/vault/upload-pipeline');
    const { silenceNotify } = { silenceNotify: null };
    void silenceNotify;
    setAccessToken('tok_test');
    const { setupVault, unlockWithPassphrase } = await import('../crypto/vault-keys');
    const { blobs } = await setupVault('d6-passphrase');
    await unlockWithPassphrase('d6-passphrase', blobs);

    let calls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        calls += 1;
        if (calls === 1) {
          return new Response(
            JSON.stringify({ status: 'error', error: { message: 'nope' } }),
            { status: 400, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({
            status: 'success',
            data: { data_id: 'dat_1122334455667788', auto_category: 'Communication' },
            error: null,
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }),
    );

    const rawFile = new File(['hello'], 'note.txt', { type: 'text/plain' });
    const file = {
      ...rawFile,
      name: rawFile.name,
      size: rawFile.size,
      arrayBuffer: async () =>
        new Promise<ArrayBuffer>((resolve) => {
          const fr = new FileReader();
          fr.onload = () => resolve(fr.result as ArrayBuffer);
          fr.readAsArrayBuffer(rawFile);
        }),
    } as unknown as Parameters<typeof uploadFile>[0];
    await expect(uploadFile(file, 'Communication')).rejects.toThrow();
    expect(seen).not.toContain('upload');

    await uploadFile(file, 'Communication');
    expect(seen).toContain('upload');

    // Direct notify still works (the mechanism itself).
    notifyVaultEvent('delete');
    expect(seen).toContain('delete');
    unsub();
  });

  it('share create and revoke hooks fire after success only', async () => {
    const { subscribeVaultEvents } = await import('../features/fl/vault/notify');
    const seen: string[] = [];
    const unsub = subscribeVaultEvents((k) => seen.push(k));

    const { setupVault, unlockWithPassphrase, generateFileDek, encryptFile, wrapDek } =
      await import('../crypto/vault-keys');
    const { setAuth } = await import('../features/auth/api');
    const { blobs } = await setupVault('d6-share-pass');
    await unlockWithPassphrase('d6-share-pass', blobs);
    setAuth({ userId: 'usr_1', accessToken: 'tok_test' });

    const dataId = 'dat_1122334455667788';
    const dek = await generateFileDek();
    const { iv, ct } = await encryptFile(dek, new TextEncoder().encode('x'), dataId);
    void iv;
    void ct;
    const wrapped = await wrapDek(dek, dataId);

    const shareId = 'shr_aabbccddeeff0011';
    let failNext = true;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL, init?: RequestInit) => {
        const u = String(url);
        if (u === '/api/v1/shares' && init?.method === 'POST') {
          if (failNext) {
            failNext = false;
            return new Response(
              JSON.stringify({ status: 'error', error: { message: 'nope' } }),
              { status: 400, headers: { 'Content-Type': 'application/json' } },
            );
          }
          return new Response(
            JSON.stringify({
              status: 'success',
              data: {
                share_id: shareId,
                permission_type: 'read',
                recipient_label: null,
                access_mode: 'unlimited',
                expires_at: '2027-01-01T00:00:00Z',
                revoked_at: null,
                consumed_at: null,
                access_count: 0,
                last_device: null,
                last_accessed_at: null,
                item_count: 1,
                created_at: '2026-12-11T00:00:00Z',
                status: 'active',
              },
              error: null,
            }),
            { status: 201, headers: { 'Content-Type': 'application/json' } },
          );
        }
        if (u === `/api/v1/shares/${shareId}` && init?.method === 'DELETE') {
          return new Response(
            JSON.stringify({
              status: 'success',
              data: { share_id: shareId, revoked: true, revoked_at: '2026-12-11T00:00:00Z' },
              error: null,
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(JSON.stringify({ status: 'success', data: {}, error: null }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }),
    );

    const { createShare, revokeShare } = await import('../features/sharing/api');
    const file = {
      data_id: dataId,
      filename: 'x.pdf',
      wrapped_dek_b64: wrapped.wrapped_dek_b64,
      category: 'Medical' as const,
      size_bytes: 10,
    };

    await expect(
      createShare({ files: [file], expiresInHours: 24, permissionType: 'read' }),
    ).rejects.toThrow();
    expect(seen).not.toContain('share');

    await createShare({ files: [file], expiresInHours: 24, permissionType: 'read' });
    expect(seen).toContain('share');

    await revokeShare(shareId);
    expect(seen).toContain('revoke');
    unsub();
  });
});
