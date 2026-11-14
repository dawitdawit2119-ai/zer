// Checks that the TypeScript tree evaluator (lib/si-eval.ts) reproduces
// scikit-learn's predictions on the sample rows train.py saved, and that the
// per-feature contributions add up to the prediction.
// Run:  node scripts/si/check-parity.ts [C:/Users/dawit/zer-data]
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SI } from "../../lib/si-model.ts";
import { evalEnsemble, explainEnsemble, sigmoid } from "../../lib/si-eval.ts";

const DATA = process.argv[2] ?? "C:/Users/dawit/zer-data";
const fx: { X: (number | null)[][]; z: number[]; p: number[] } = JSON.parse(readFileSync(join(DATA, "parity.json"), "utf8"));
let dz = 0, dp = 0, ds = 0;
const nF = SI.features.length;
const t0 = performance.now();
fx.X.forEach((row, i) => {
  const x = row.map((v) => (v === null ? NaN : v));
  const z = evalEnsemble(SI.regressor, x);
  const p = sigmoid(evalEnsemble(SI.classifier, x));
  const e = explainEnsemble(SI.regressor, x, nF);
  dz = Math.max(dz, Math.abs(z - fx.z[i]));
  dp = Math.max(dp, Math.abs(p - fx.p[i]));
  ds = Math.max(ds, Math.abs(e.bias + e.contrib.reduce((a, b) => a + b, 0) - z));
});
const ms = performance.now() - t0;
console.log(`TS vs Python on ${fx.X.length} rows: max |Δz| ${dz.toExponential(2)}, max |Δp| ${dp.toExponential(2)}; contributions sum check ${ds.toExponential(2)}; ${(ms / fx.X.length).toFixed(3)} ms/row (z + p + contributions)`);
if (dz > 1e-4 || dp > 1e-4 || ds > 1e-6) { console.error("PARITY FAILED"); process.exitCode = 1; }
