/**
 * Vault-node training set (FL v1.2 plan 4.2). Base rows are synthetic rows
 * from the chosen profile's generator (default 60, config 0..200); each
 * live vault row gets the label org_score(profile, x) with sigma 0 (no
 * noise, so labels do not flicker between rounds), divided by 100. Live
 * rows carry sample weight live_weight (default 10) in local SGD; the
 * reported n is the UNWEIGHTED count (base + live) so one upload cannot
 * dominate FedAvg.
 *
 * Defaults are tuned by the C2 effect measurement (see
 * fl-vault.test.tsx): one extra live Medical row must move the update by
 * at least 0.002 in ||delta w||_2. These defaults are the measured set;
 * do not weaken them silently.
 */
import { generate, type Dataset } from '../engine/generator';
import { orgScore, shareScore } from '../engine/policy';
import type { Profile } from '../engine/profiles';
import { mulberry32, streamSeed } from '../engine/prng';
import type { VaultRow } from './vaultApi';

export const DEFAULT_BASE_ROWS = 60;
export const DEFAULT_LIVE_WEIGHT = 10;

export interface VaultTrainingSet {
  train: Dataset;
  val: Dataset;
  /** Per-sample weights aligned with train rows (length = n). */
  sampleWeight: number[];
  /** Unweighted row count: base_rows + live_count. This is the reported n. */
  nReported: number;
  liveCount: number;
}

function readConfigNumber(
  config: Record<string, unknown>,
  key: string,
  fallback: number,
  lo: number,
  hi: number,
): number {
  const v = config[key];
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.min(hi, Math.max(lo, v));
}

/** Label for one live vault row: org_score(profile, x), sigma 0, /100. */
export function vaultRowLabel(profile: Profile, x: readonly number[]): number {
  const score = orgScore({
    wCat: x[0] as number,
    shareCount: Math.round((x[1] as number) * 5),
    ageRaw: x[2] as number,
    mismatch: x[3] as number,
    longExpiry: x[4] as number,
    noise: 0,
    mult: profile.multipliers,
  });
  return score / 100;
}

/** Recompute the share factor from a vault feature row (for display-free
 *  label checks in tests only; the label itself uses orgScore above). */
export function shareFactorFromVaultX(x: readonly number[]): number {
  return shareScore(Math.round((x[1] as number) * 5));
}

export function buildVaultTrainingSet(args: {
  profile: Profile;
  rows: readonly VaultRow[];
  sessionSeed: number;
  round: number;
  config: Record<string, unknown>;
}): VaultTrainingSet {
  const { profile, rows, sessionSeed, round, config } = args;
  const baseRows = Math.trunc(
    readConfigNumber(config, 'base_rows', DEFAULT_BASE_ROWS, 0, 200),
  );
  const liveWeight = readConfigNumber(config, 'live_weight', DEFAULT_LIVE_WEIGHT, 0, 100);

  const base = generate(profile, baseRows, `vaultbase_r${round}`, sessionSeed);
  const val = generate(profile, 0, 'vaultbase_r0', sessionSeed);

  const x: number[][] = [...base.x];
  const y: number[] = [...base.y];
  const sampleWeight: number[] = base.x.map(() => 1);
  for (const row of rows) {
    if (!Array.isArray(row.x) || row.x.length !== 5) continue;
    if (!row.x.every((v) => typeof v === 'number' && Number.isFinite(v))) continue;
    x.push([...row.x]);
    y.push(vaultRowLabel(profile, row.x));
    sampleWeight.push(liveWeight);
  }

  const train: Dataset = {
    x,
    y,
    ageRaw: [...base.ageRaw, ...rows.map((r) => (r.x[2] as number) ?? 0)],
    category: [...base.category, ...rows.map(() => 0)],
    shareCount: [
      ...base.shareCount,
      ...rows.map((r) => Math.round((r.x[1] as number) * 5)),
    ],
    mismatch: [...base.mismatch, ...rows.map((r) => (r.x[3] as number) ?? 0)],
    longExpiry: [...base.longExpiry, ...rows.map((r) => (r.x[4] as number) ?? 0)],
    profile: profile.name,
  };

  return {
    train,
    val,
    sampleWeight,
    nReported: x.length,
    liveCount: x.length - baseRows,
  };
}

/** Deterministic shuffle seed for one vault training round. */
export function vaultRoundSeed(sessionSeed: number, profileName: string, round: number): () => number {
  return mulberry32(streamSeed(sessionSeed, profileName, `train_r${round}`));
}
