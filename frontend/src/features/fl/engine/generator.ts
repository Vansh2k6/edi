/**
 * Deterministic synthetic data (FL_ARCHITECTURE 5.3, 5.6). Mirrors
 * `fl/privacyfl/generator.py`: seven draws per row, always all seven.
 */
import { AGE_CAP, CATEGORIES, W_CAT, orgScore } from './policy';
import { gaussianUv, mulberry32, streamSeed } from './prng';
import type { Profile } from './profiles';

export interface Dataset {
  /** (n, 5) feature rows. */
  x: number[][];
  /** (n,) targets in 0..1. */
  y: number[];
  ageRaw: number[];
  category: number[];
  shareCount: number[];
  mismatch: number[];
  longExpiry: number[];
  profile: string;
}

function pick(probs: readonly number[], u: number): number {
  let acc = 0;
  let last = 0;
  for (let i = 0; i < probs.length; i++) {
    acc += probs[i] as number;
    last = i;
    if (u < acc) return i;
  }
  return last;
}

export function generate(profile: Profile, n: number, purpose: string, sessionSeed = 42): Dataset {
  const rng = mulberry32(streamSeed(sessionSeed, profile.name, purpose));
  const x: number[][] = [];
  const y: number[] = [];
  const ageRaw: number[] = [];
  const category: number[] = [];
  const shareCount: number[] = [];
  const mismatch: number[] = [];
  const longExpiry: number[] = [];

  for (let row = 0; row < n; row++) {
    const uCat = rng();
    const uShare = rng();
    const uAge = rng();
    const uMis = rng();
    const uExp = rng();
    const uN1 = rng();
    const uN2 = rng();

    const catIdx = pick(profile.mix, uCat);
    const catName = CATEGORIES[catIdx] as string;
    const wCat = W_CAT[catName] as number;

    const shares = pick(profile.shareProbs, uShare);
    const age = AGE_CAP * Math.pow(uAge, profile.k);
    const mis = uMis < profile.pMis ? 1 : 0;
    const lng = shares > 0 && uExp < profile.pLong ? 1 : 0;

    const noise = gaussianUv(uN1, uN2) * profile.sigma;
    const score = orgScore({
      wCat,
      shareCount: shares,
      ageRaw: age,
      mismatch: mis,
      longExpiry: lng,
      noise,
      mult: profile.multipliers,
    });

    x.push([wCat, Math.min(shares, 5) / 5, Math.min(age, AGE_CAP), mis, lng]);
    y.push(score / 100);
    ageRaw.push(age);
    category.push(catIdx);
    shareCount.push(shares);
    mismatch.push(mis);
    longExpiry.push(lng);
  }

  return { x, y, ageRaw, category, shareCount, mismatch, longExpiry, profile: profile.name };
}

function slice(ds: Dataset, start: number, stop: number): Dataset {
  return {
    x: ds.x.slice(start, stop),
    y: ds.y.slice(start, stop),
    ageRaw: ds.ageRaw.slice(start, stop),
    category: ds.category.slice(start, stop),
    shareCount: ds.shareCount.slice(start, stop),
    mismatch: ds.mismatch.slice(start, stop),
    longExpiry: ds.longExpiry.slice(start, stop),
    profile: ds.profile,
  };
}

export function splitProfile(profile: Profile, sessionSeed = 42): { train: Dataset; val: Dataset } {
  const data = generate(profile, profile.nTrain + profile.nVal, 'data', sessionSeed);
  return {
    train: slice(data, 0, profile.nTrain),
    val: slice(data, profile.nTrain, profile.nTrain + profile.nVal),
  };
}
