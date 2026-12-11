/** Synthetic org profiles (FL_ARCHITECTURE 5.4). Mirrors `fl/privacyfl/profiles.py`. */
import type { Multipliers } from './policy';

export interface Profile {
  name: string;
  nTrain: number;
  nVal: number;
  /** Category mix: [Identity, Financial, Medical, Location, Communication]. */
  mix: readonly [number, number, number, number, number];
  /** Share-count probabilities for counts 0..5. */
  shareProbs: readonly [number, number, number, number, number, number];
  k: number;
  pMis: number;
  pLong: number;
  sigma: number;
  multipliers: Multipliers;
}

export const PROFILES: Record<string, Profile> = {
  bank: {
    name: 'bank',
    nTrain: 480,
    nVal: 120,
    mix: [0.2, 0.6, 0.02, 0.08, 0.1],
    shareProbs: [0.35, 0.3, 0.2, 0.08, 0.04, 0.03],
    k: 1.5,
    pMis: 0.05,
    pLong: 0.15,
    sigma: 4,
    multipliers: { mCat: 1.0, mShares: 0.915, mAge: 1.085, mMis: 1.17, mExp: 1.0, gamma: 4 },
  },
  hospital: {
    name: 'hospital',
    nTrain: 320,
    nVal: 80,
    mix: [0.1, 0.05, 0.75, 0.05, 0.05],
    shareProbs: [0.55, 0.25, 0.12, 0.05, 0.02, 0.01],
    k: 0.8,
    pMis: 0.08,
    pLong: 0.1,
    sigma: 5,
    multipliers: { mCat: 1.17, mShares: 1.0, mAge: 0.915, mMis: 1.0, mExp: 1.255, gamma: 2 },
  },
  gov: {
    name: 'gov',
    nTrain: 240,
    nVal: 60,
    mix: [0.7, 0.1, 0.05, 0.1, 0.05],
    shareProbs: [0.2, 0.25, 0.25, 0.15, 0.08, 0.07],
    k: 1.0,
    pMis: 0.12,
    pLong: 0.3,
    sigma: 6,
    multipliers: { mCat: 0.915, mShares: 1.255, mAge: 1.0, mMis: 0.83, mExp: 1.085, gamma: 8 },
  },
  mobile: {
    name: 'mobile',
    nTrain: 640,
    nVal: 160,
    mix: [0.05, 0.1, 0.02, 0.43, 0.4],
    shareProbs: [0.1, 0.15, 0.2, 0.2, 0.15, 0.2],
    k: 2.0,
    pMis: 0.2,
    pLong: 0.4,
    sigma: 8,
    multipliers: { mCat: 0.83, mShares: 1.17, mAge: 0.915, mMis: 1.255, mExp: 0.745, gamma: 6 },
  },
};

export const PROFILE_NAMES: readonly string[] = Object.keys(PROFILES);
