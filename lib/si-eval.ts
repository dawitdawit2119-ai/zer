// Evaluates the SI model's exported trees (lib/si-model.json) in the browser,
// with per-prediction contributions (Saabas path attribution: walking a tree
// from the root to its leaf, each split's feature is credited with the change
// in node value; per tree the credits add up to leaf − root, so over the whole
// model they add up to prediction − the model's average).
import type { SIEnsemble } from "./si-model.ts";

/** Raw ensemble output (z for the regressor, log-odds for the classifier). NaN features follow the missing branch. */
export function evalEnsemble(e: SIEnsemble, x: number[]): number {
  let s = e.base;
  for (const t of e.trees) {
    let k = 0;
    while (t.f[k] >= 0) {
      const v = x[t.f[k]];
      k = (v !== v ? t.m[k] === 1 : v <= t.t[k]) ? t.l[k] : t.r[k];
    }
    s += t.v[k];
  }
  return s;
}

/** Raw output plus each feature's contribution; `bias` = base + every tree's root value. */
export function explainEnsemble(e: SIEnsemble, x: number[], nFeatures: number): { value: number; bias: number; contrib: number[] } {
  const contrib = new Array<number>(nFeatures).fill(0);
  let bias = e.base, value = e.base;
  for (const t of e.trees) {
    let k = 0;
    bias += t.v[0];
    while (t.f[k] >= 0) {
      const j = t.f[k], v = x[j];
      const next = (v !== v ? t.m[k] === 1 : v <= t.t[k]) ? t.l[k] : t.r[k];
      contrib[j] += t.v[next] - t.v[k];
      k = next;
    }
    value += t.v[k];
  }
  return { value, bias, contrib };
}

export const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));
