/**
 * Linear model + local SGD (FL_ARCHITECTURE 6.1-6.2). Mirrors
 * `fl/privacyfl/model.py`. `globalMaeOnLocalVal` is the received global
 * model measured on local validation rows BEFORE training.
 */
import type { Dataset } from './generator';
import { shuffle } from './prng';

export const FEATURE_COUNT = 5;

export interface LinearModel {
  w: number[];
  b: number;
}

export function zerosModel(): LinearModel {
  return { w: [0, 0, 0, 0, 0], b: 0 };
}

export function predict(model: LinearModel, row: readonly number[]): number {
  let s = model.b;
  for (let i = 0; i < FEATURE_COUNT; i++) s += (model.w[i] as number) * (row[i] as number);
  return s;
}

export function maePoints(pred: readonly number[], target: readonly number[]): number {
  if (pred.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < pred.length; i++) sum += Math.abs((pred[i] as number) - (target[i] as number));
  return (sum / pred.length) * 100;
}

export function mse(model: LinearModel, data: Dataset): number {
  const n = data.x.length;
  if (n === 0) return 0;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const e = predict(model, data.x[i] as number[]) - (data.y[i] as number);
    sum += e * e;
  }
  return sum / n;
}

export interface TrainOptions {
  epochs?: number;
  lr?: number;
  batch?: number;
  /** Per-sample weights (FL v1.2). All-1 (or omitted) must reproduce the
   *  golden training round exactly; the parity test guards this. */
  sampleWeight?: readonly number[];
  nextUnit: () => number;
  init?: LinearModel;
  /** Called after each epoch so the caller can yield to the UI thread. */
  onEpoch?: (epoch: number) => void | Promise<void>;
}

export interface TrainResult {
  model: LinearModel;
  n: number;
  trainLoss: number;
  globalMaeOnLocalVal: number;
}

export async function trainLocal(
  train: Dataset,
  val: Dataset,
  options: TrainOptions,
): Promise<TrainResult> {
  const epochs = options.epochs ?? 2;
  const lr = options.lr ?? 0.3;
  const batch = options.batch ?? 32;
  const nextUnit = options.nextUnit;
  const sampleWeight = options.sampleWeight;
  const w = options.init ? [...options.init.w] : [0, 0, 0, 0, 0];
  let b = options.init ? options.init.b : 0;

  const valPred = val.x.map((row) => predict({ w, b }, row));
  const globalMaeOnVal = maePoints(valPred, val.y);

  const n = train.x.length;
  const indices = Array.from({ length: n }, (_, i) => i);
  for (let epoch = 0; epoch < epochs; epoch++) {
    const order = shuffle(nextUnit, indices);
    for (let start = 0; start < n; start += batch) {
      const idx = order.slice(start, start + batch);
      const m = idx.length;
      if (m === 0) continue;
      const gradW = [0, 0, 0, 0, 0];
      let gradB = 0;
      for (const i of idx) {
        const row = train.x[i] as number[];
        const sw = sampleWeight ? (sampleWeight[i] as number) : 1;
        if (sw === 0) continue; // keep denominator m unchanged vs reference
        let pred = b;
        for (let f = 0; f < FEATURE_COUNT; f++) pred += (w[f] as number) * (row[f] as number);
        const err = (pred - (train.y[i] as number)) * sw; // scale below applies lr * 2/m
        for (let f = 0; f < FEATURE_COUNT; f++) {
          gradW[f] = (gradW[f] as number) + (row[f] as number) * err;
        }
        gradB += err;
      }
      const scale = lr * (2 / m);
      for (let f = 0; f < FEATURE_COUNT; f++) {
        w[f] = (w[f] as number) - scale * (gradW[f] as number);
      }
      b -= scale * gradB;
    }
    if (options.onEpoch) await options.onEpoch(epoch);
  }

  const model = { w, b };
  return { model, n, trainLoss: mse(model, train), globalMaeOnLocalVal: globalMaeOnVal };
}
