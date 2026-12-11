import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { generate, splitProfile } from '../features/fl/engine/generator';
import { orgScore } from '../features/fl/engine/policy';
import { PROFILES } from '../features/fl/engine/profiles';
import { fnv1a32, mulberry32, streamSeed } from '../features/fl/engine/prng';
import { sha256HexPure, sha256OfString } from '../features/fl/engine/sha256';
import { trainLocal } from '../features/fl/engine/trainer';
import { NodeView } from '../features/fl/node/NodePage';
import { initialNodeState } from '../features/fl/node/nodeState';

const here = dirname(fileURLToPath(import.meta.url));
const GOLDEN = JSON.parse(
  readFileSync(resolve(here, '../../../fl/spec/golden.json'), 'utf-8'),
) as {
  fnv1a32: Record<string, number>;
  prng: Record<string, number[]>;
  rows: Record<string, Array<Record<string, unknown>>>;
  org_score: Array<{ inputs: Record<string, number>; expected: number }>;
  local_round: {
    bank_r1: { w: number[]; b: number; n: number; train_loss: number; global_mae_on_local_val: number };
  };
  sha256_vectors: Record<string, string>;
};

function closeList(actual: readonly number[], expected: readonly number[], tol: number) {
  expect(actual.length).toBe(expected.length);
  actual.forEach((v, i) => expect(Math.abs(v - (expected[i] as number))).toBeLessThanOrEqual(tol));
}

describe('browser engine parity with Python golden vectors (G4)', () => {
  it('fnv1a32 matches', () => {
    for (const [text, expected] of Object.entries(GOLDEN.fnv1a32)) {
      expect(fnv1a32(text), text).toBe(expected);
    }
  });

  it('mulberry32 seeds 0/1/42 match within 1e-9', () => {
    for (const [seedText, expected] of Object.entries(GOLDEN.prng)) {
      const next = mulberry32(Number(seedText));
      const got = Array.from({ length: 5 }, () => next());
      closeList(got, expected, 1e-9);
    }
  });

  it('streamSeed is fnv1a32 of seed|profile|purpose', () => {
    expect(streamSeed(42, 'bank', 'data')).toBe(fnv1a32('42|bank|data'));
  });

  it('first 5 generated rows per profile match within 1e-9', () => {
    for (const [name, rows] of Object.entries(GOLDEN.rows)) {
      const profile = PROFILES[name] as (typeof PROFILES)[string];
      const ds = generate(profile, 5, 'data', 42);
      rows.forEach((row, i) => {
        closeList(ds.x[i] as number[], row.x as number[], 1e-9);
        expect(Math.abs((ds.y[i] as number) - (row.y as number))).toBeLessThanOrEqual(1e-9);
        expect(Math.abs((ds.ageRaw[i] as number) - (row.age_raw as number))).toBeLessThanOrEqual(1e-9);
        expect(ds.category[i]).toBe(row.category);
        expect(ds.shareCount[i]).toBe(row.share_count);
        expect(ds.mismatch[i]).toBe(row.mismatch);
        expect(ds.longExpiry[i]).toBe(row.long_expiry);
      });
    }
  });

  it('org_score 10 cases match (bank multipliers)', () => {
    const mult = (PROFILES.bank as (typeof PROFILES)['bank']).multipliers;
    for (const c of GOLDEN.org_score) {
      const got = orgScore({
        wCat: c.inputs.w_cat as number,
        shareCount: c.inputs.share_count as number,
        ageRaw: c.inputs.age_raw as number,
        mismatch: c.inputs.mismatch as number,
        longExpiry: c.inputs.long_expiry as number,
        noise: c.inputs.noise as number,
        mult,
      });
      expect(Math.abs(got - c.expected)).toBeLessThanOrEqual(1e-9);
    }
  });

  it('one bank training round matches within 1e-8', async () => {
    const profile = PROFILES.bank as (typeof PROFILES)['bank'];
    const { train, val } = splitProfile(profile, 42);
    const result = await trainLocal(train, val, {
      epochs: 2,
      lr: 0.1,
      batch: 32,
      nextUnit: mulberry32(streamSeed(42, 'bank', 'train_r1')),
    });
    const exp = GOLDEN.local_round.bank_r1;
    closeList(result.model.w, exp.w, 1e-8);
    expect(Math.abs(result.model.b - exp.b)).toBeLessThanOrEqual(1e-8);
    expect(result.n).toBe(exp.n);
    expect(Math.abs(result.trainLoss - exp.train_loss)).toBeLessThanOrEqual(1e-8);
    expect(Math.abs(result.globalMaeOnLocalVal - exp.global_mae_on_local_val)).toBeLessThanOrEqual(1e-8);
  });

  it('pure-JS sha256 vectors match', () => {
    expect(sha256OfString('')).toBe(GOLDEN.sha256_vectors['']);
    expect(sha256OfString('abc')).toBe(GOLDEN.sha256_vectors['abc']);
    expect(sha256HexPure(new Uint8Array(1000).fill(0x61))).toBe(GOLDEN.sha256_vectors['1000']);
  });

  it('node page DOM contains no weight values from a training round', () => {
    const w = GOLDEN.local_round.bank_r1.w;
    const state = {
      ...initialNodeState,
      profile: 'bank',
      ownRows: 480,
      receipts: [
        { round: 1, direction: 'in' as const, bytes: 150, hash: 'a'.repeat(64), verified: true },
        { round: 1, direction: 'out' as const, bytes: 158, hash: 'b'.repeat(64), verified: true },
      ],
    };
    const { container } = render(<NodeView state={state} connected hasCode={false} />);
    const text = container.textContent ?? '';
    for (const v of [...w, GOLDEN.local_round.bank_r1.b]) {
      expect(text).not.toContain(String(v));
      expect(text).not.toContain(v.toFixed(6));
    }
    expect(text).not.toMatch(/w\d\s*[:=]\s*-?\d/);
  });
});
