"""Trains Zer's SI model and exports it for the browser.

Input   <data>/training.csv  (scripts/si/build-training.ts)
Output  lib/si-model.json    (trees, skill, baselines, importance, curves, sites, ranges)
        lib/si-model.ts      (typed wrapper, GENERATED)
        <data>/train-report.txt

Question: given one season's weather at a crop place, how green do the crops
get at the season's peak, compared with what is normal for that place?

Target cleaning (stated in the exported method text):
  * place QA: at least 60% of months with a valid NDVI, mean NDVI >= 0.15
    (not desert/bare) and a typical within-year NDVI swing >= 0.08 (a crop
    cycle shows up; evergreen forest, water or bare ground do not);
  * per place x season: at least 8 seasons with a valid peak;
  * each place x season's peak NDVI series is detrended (linear in year):
    slow greening from new varieties, fertilizer or irrigation is not weather;
  * target z = detrended peak / its standard deviation (within place x season);
  * poor season = z in the bottom fifth of that place x season.

Validation: the headline is leave-one-REGION-out (every region is predicted by
a model that never saw any place in it). Hyper-parameters are chosen inside
each outer fold by an inner region-grouped CV on the training regions only.
Also reported: leave-one-place-out and a time split (train <= 2018, test >= 2019).

Run:  python scripts/si/train.py [C:/Users/dawit/zer-data]
"""
import json
import sys
import time
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier, HistGradientBoostingRegressor
from sklearn.impute import SimpleImputer
from sklearn.inspection import partial_dependence
from sklearn.linear_model import LinearRegression, LogisticRegression, RidgeCV
from sklearn.metrics import brier_score_loss, mean_squared_error, r2_score, roc_auc_score
from sklearn.model_selection import GroupKFold
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

DATA = Path(sys.argv[1] if len(sys.argv) > 1 else "C:/Users/dawit/zer-data")
ROOT = Path(__file__).resolve().parents[2]
SEED = 7
QUICK = "--quick" in sys.argv

FEATURES = ["rain", "rainEarly", "rainLate", "rainBefore", "onsetDelay", "dryLongest", "dry10", "heavy", "tmax", "hot32",
            "hot35", "frost", "soil", "soilMin", "soilStart", "water", "aridity", "tSeason", "absLat"]
OLD5 = ["rain", "onsetDelay", "tmax", "dryLongest", "frost"]  # the retired linear model's predictors
STATIC = ["aridity", "tSeason", "absLat"]

QA = {"minValidFrac": 0.6, "minNdviMean": 0.15, "minNdviAmp": 0.08, "minSeasons": 8}
log_lines = []


def log(*a):
    s = " ".join(str(x) for x in a)
    print(s, flush=True)
    log_lines.append(s)


# ----------------------------------------------------------------- data
raw = pd.read_csv(DATA / "training.csv")
log(f"raw: {raw.id.nunique()} places, {raw.region.nunique()} regions, {len(raw)} season rows")
place_ok = (raw.placeValidFrac >= QA["minValidFrac"]) & (raw.placeNdviMean >= QA["minNdviMean"]) & (raw.placeNdviAmp >= QA["minNdviAmp"])
dropped_places = sorted(set(raw.id) - set(raw[place_ok].id))
log(f"place QA drops {len(dropped_places)} places: {', '.join(dropped_places[:40])}{' …' if len(dropped_places) > 40 else ''}")
d = raw[place_ok & raw.peakNdvi.notna()].copy()
d["group"] = d.id + "|" + d.season.astype(str)
cnt = d.groupby("group").peakNdvi.transform("count")
d = d[cnt >= QA["minSeasons"]].copy()


def detrend_z(g):
    y, t = g.peakNdvi.values, g.year.values.astype(float)
    b = np.polyfit(t, y, 1) if len(np.unique(t)) > 2 else np.array([0.0, y.mean()])
    r = y - np.polyval(b, t)
    sd = r.std(ddof=1)
    return pd.Series(r / sd if sd > 1e-9 else np.zeros_like(r), index=g.index)


d["z"] = d.groupby("group", group_keys=False).apply(detrend_z)
d["poor"] = (d.z <= d.groupby("group").z.transform(lambda s: s.quantile(0.2))).astype(int)
d = d.reset_index(drop=True)
X = d[FEATURES].to_numpy(float)
y = d.z.to_numpy(float)
yc = d.poor.to_numpy(int)
regions = d.region.to_numpy()
places = d.id.to_numpy()
log(f"after QA: {d.id.nunique()} places, {d.region.nunique()} regions, {len(d)} seasons ({d.group.nunique()} place-seasons); poor share {yc.mean():.3f}")
log("seasons per region: " + ", ".join(f"{k} {v}" for k, v in d.groupby("region").size().items()))

# ----------------------------------------------------------------- models
GRID = [dict(learning_rate=lr, max_leaf_nodes=ml, min_samples_leaf=ms, l2_regularization=l2, max_iter=it)
        for lr, it in [(0.05, 150), (0.05, 300), (0.03, 500)]
        for ml in [7, 15]
        for ms in [40, 120]
        for l2 in [1.0]]
if QUICK:
    GRID = GRID[:2]
CGRID = GRID


def hgb_reg(p):
    return HistGradientBoostingRegressor(early_stopping=False, random_state=SEED, max_bins=255, **p)


def hgb_clf(p):
    return HistGradientBoostingClassifier(early_stopping=False, random_state=SEED, max_bins=255, **p)


def ridge():
    return make_pipeline(SimpleImputer(strategy="median"), StandardScaler(), RidgeCV(alphas=np.logspace(-2, 4, 25)))


def old_lin():
    return make_pipeline(SimpleImputer(strategy="median"), StandardScaler(), LinearRegression())


def logit(cols_n):
    return make_pipeline(SimpleImputer(strategy="median"), StandardScaler(), LogisticRegression(C=1.0, max_iter=2000))


def inner_pick(Xtr, ytr, gtr, kind):
    """Choose hyper-parameters by region-grouped CV on the training part only."""
    k = min(5, len(np.unique(gtr)))
    if k < 2:
        return GRID[0]
    best, best_s = None, -np.inf
    for p in (GRID if kind == "reg" else CGRID):
        s = 0.0
        for a, b in GroupKFold(n_splits=k).split(Xtr, ytr, gtr):
            if kind == "reg":
                m = hgb_reg(p).fit(Xtr[a], ytr[a])
                s += -mean_squared_error(ytr[b], m.predict(Xtr[b])) * len(b)
            else:
                if len(np.unique(ytr[a])) < 2 or len(np.unique(ytr[b])) < 2:
                    continue
                m = hgb_clf(p).fit(Xtr[a], ytr[a])
                s += -brier_score_loss(ytr[b], m.predict_proba(Xtr[b])[:, 1]) * len(b)
        if s > best_s:
            best, best_s = p, s
    return best


def cross_validate(groups, name, tune=True, fixed=None, perm=False):
    """Out-of-fold predictions for every model on folds = unique groups (one group held out per fold)."""
    ug = np.unique(groups)
    oof = {k: np.full(len(y), np.nan) for k in ["hgb", "ridge", "old", "p_hgb", "p_logit", "p_old"]}
    imps = np.zeros(len(FEATURES))
    wsum = 0
    picks = []
    rng = np.random.default_rng(SEED)
    for gi, g in enumerate(ug):
        te = groups == g
        tr = ~te
        if te.sum() < 5:
            continue
        p_r = inner_pick(X[tr], y[tr], groups[tr] if tune else None, "reg") if tune else fixed[0]
        p_c = inner_pick(X[tr], yc[tr], groups[tr], "clf") if tune else fixed[1]
        picks.append((g, p_r, p_c))
        m = hgb_reg(p_r).fit(X[tr], y[tr])
        oof["hgb"][te] = m.predict(X[te])
        oof["ridge"][te] = ridge().fit(X[tr], y[tr]).predict(X[te])
        cols = [FEATURES.index(c) for c in OLD5]
        oof["old"][te] = old_lin().fit(X[tr][:, cols], y[tr]).predict(X[te][:, cols])
        c = hgb_clf(p_c).fit(X[tr], yc[tr])
        oof["p_hgb"][te] = c.predict_proba(X[te])[:, 1]
        oof["p_logit"][te] = logit(len(FEATURES)).fit(X[tr], yc[tr]).predict_proba(X[te])[:, 1]
        oof["p_old"][te] = logit(5).fit(X[tr][:, cols], yc[tr]).predict_proba(X[te][:, cols])[:, 1]
        if perm:
            base = mean_squared_error(y[te], oof["hgb"][te])
            for j in range(len(FEATURES)):
                inc = 0.0
                for _ in range(5):
                    Xp = X[te].copy()
                    Xp[:, j] = rng.permutation(Xp[:, j])
                    inc += mean_squared_error(y[te], m.predict(Xp)) - base
                imps[j] += inc / 5 * te.sum()
            wsum += te.sum()
        print(f"  {name} fold {gi + 1}/{len(ug)} {g}: r2 {r2_score(y[te], oof['hgb'][te]):.3f}", flush=True)
    return oof, (imps / wsum if wsum else None), picks


def scores(oof, mask=None, groups=None):
    m = ~np.isnan(oof["hgb"]) if mask is None else mask & ~np.isnan(oof["hgb"])
    out = {}
    for k in ["hgb", "ridge", "old"]:
        out[k] = dict(r2=r2_score(y[m], oof[k][m]), rmse=float(np.sqrt(mean_squared_error(y[m], oof[k][m]))))
    out["normal"] = dict(r2=r2_score(y[m], np.zeros(m.sum())), rmse=float(np.sqrt(np.mean(y[m] ** 2))))
    for k, lab in [("p_hgb", "hgb"), ("p_logit", "ridge"), ("p_old", "old")]:
        out[lab]["auc"] = roc_auc_score(yc[m], oof[k][m])
        out[lab]["brier"] = brier_score_loss(yc[m], oof[k][m])
    base_rate = yc[m].mean()
    out["normal"]["auc"] = 0.5
    out["normal"]["brier"] = brier_score_loss(yc[m], np.full(m.sum(), base_rate))
    if groups is not None:
        per = {}
        for g in np.unique(groups[m]):
            gm = m & (groups == g)
            per[g] = dict(n=int(gm.sum()), r2=r2_score(y[gm], oof["hgb"][gm]), r2_ridge=r2_score(y[gm], oof["ridge"][gm]),
                          auc=roc_auc_score(yc[gm], oof["p_hgb"][gm]) if len(np.unique(yc[gm])) > 1 else float("nan"))
        out["per"] = per
    out["n"] = int(m.sum())
    return out


def table(name, s):
    log(f"\n{name}  (n = {s['n']} held-out seasons)")
    log(f"  {'model':<34}{'r2':>8}{'RMSE(z)':>9}{'AUC':>7}{'Brier':>8}")
    for k, lab in [("hgb", "gradient-boosted trees (new)"), ("ridge", "ridge / logistic, same features"),
                   ("old", "old 5-feature linear model"), ("normal", "always normal")]:
        v = s[k]
        log(f"  {lab:<34}{v['r2']:>8.3f}{v['rmse']:>9.3f}{v['auc']:>7.3f}{v['brier']:>8.4f}")


def reliability(p, t, bins=10):
    edges = np.quantile(p, np.linspace(0, 1, bins + 1))
    rows = []
    for i in range(bins):
        m = (p >= edges[i]) & (p <= edges[i + 1]) if i == bins - 1 else (p >= edges[i]) & (p < edges[i + 1])
        if m.sum():
            rows.append(dict(pMean=round(float(p[m].mean()), 3), observed=round(float(t[m].mean()), 3), n=int(m.sum())))
    return rows


t0 = time.time()
log("\n== leave-one-region-out (nested tuning) ==")
oof_reg, imp, picks = cross_validate(regions, "region", tune=True, perm=True)
s_reg = scores(oof_reg, groups=regions)
table("LEAVE-ONE-REGION-OUT", s_reg)
for g, v in s_reg["per"].items():
    log(f"    {g:<28} n {v['n']:>5}  r2 {v['r2']:>6.3f} (ridge {v['r2_ridge']:>6.3f})  AUC {v['auc']:.3f}")
rel = reliability(oof_reg["p_hgb"][~np.isnan(oof_reg["p_hgb"])], yc[~np.isnan(oof_reg["p_hgb"])])
log("  reliability (poor-season probability, region-held-out): " + "; ".join(f"p {r['pMean']} → seen {r['observed']} (n {r['n']})" for r in rel))

# final hyper-parameters: region-grouped CV on all data
final_r = inner_pick(X, y, regions, "reg")
final_c = inner_pick(X, yc, regions, "clf")
log(f"\nfinal hyper-parameters: regressor {final_r}; classifier {final_c}  ({time.time() - t0:.0f} s)")

log("\n== leave-one-place-out (final hyper-parameters) ==")
oof_pl, _, _ = cross_validate(places, "place", tune=False, fixed=(final_r, final_c))
s_pl = scores(oof_pl)
table("LEAVE-ONE-PLACE-OUT", s_pl)

log("\n== time split: train <= 2018, test >= 2019 ==")
tr = d.year.to_numpy() <= 2018
te = ~tr
oof_t = {k: np.full(len(y), np.nan) for k in ["hgb", "ridge", "old", "p_hgb", "p_logit", "p_old"]}
cols = [FEATURES.index(c) for c in OLD5]
oof_t["hgb"][te] = hgb_reg(final_r).fit(X[tr], y[tr]).predict(X[te])
oof_t["ridge"][te] = ridge().fit(X[tr], y[tr]).predict(X[te])
oof_t["old"][te] = old_lin().fit(X[tr][:, cols], y[tr]).predict(X[te][:, cols])
oof_t["p_hgb"][te] = hgb_clf(final_c).fit(X[tr], yc[tr]).predict_proba(X[te])[:, 1]
oof_t["p_logit"][te] = logit(19).fit(X[tr], yc[tr]).predict_proba(X[te])[:, 1]
oof_t["p_old"][te] = logit(5).fit(X[tr][:, cols], yc[tr]).predict_proba(X[te][:, cols])[:, 1]
s_t = scores(oof_t)
table("TIME SPLIT (2019-2025 held out)", s_t)
log("  note: place normals, detrending and z-scores use all years, so the time split is slightly optimistic.")

# ----------------------------------------------------------------- final models
reg = hgb_reg(final_r).fit(X, y)
clf = hgb_clf(final_c).fit(X, yc)
imp = np.maximum(imp, 0)
imp_n = imp / imp.sum() if imp.sum() > 0 else np.full(len(FEATURES), 1 / len(FEATURES))
order = np.argsort(-imp_n)
log("\npermutation importance (region-held-out, share): " + ", ".join(f"{FEATURES[j]} {imp_n[j]:.3f}" for j in order))

curves, direction = [], {}
for j in range(len(FEATURES)):
    col = X[:, j]
    ok = col[~np.isnan(col)]
    if len(ok) < 50 or np.ptp(ok) == 0:
        direction[FEATURES[j]] = 0
        continue
    lo, hi = np.quantile(ok, [0.05, 0.95])
    grid = np.unique(np.linspace(lo, hi, 21))
    pd_ = partial_dependence(reg, X, [j], grid_resolution=21, custom_values={j: grid}, kind="average")
    yy = pd_["average"][0]
    slope = np.polyfit(grid, yy, 1)[0] if len(grid) > 1 else 0.0
    span = yy.max() - yy.min()
    direction[FEATURES[j]] = 0 if span < 0.02 else int(np.sign(slope))
    if j in order[:5]:
        curves.append(dict(key=FEATURES[j], x=[float(round(v, 4)) for v in grid], y=[float(round(v, 4)) for v in yy]))
curves.sort(key=lambda c: -imp_n[FEATURES.index(c["key"])])


# ----------------------------------------------------------------- export trees
def export(est):
    """Leaves keep sklearn's value (learning rate already folded in). Internal nodes get the
    training-count-weighted mean of the leaves below them, so a path's value changes add up
    exactly to leaf - root (Saabas attribution in lib/si-eval.ts)."""
    trees = []
    for it in est._predictors:
        nodes = it[0].nodes
        n = len(nodes)
        val = np.zeros(n)
        cnt = np.zeros(n)

        def fill(k):
            nd = nodes[k]
            if nd["is_leaf"]:
                val[k], cnt[k] = float(nd["value"]), max(1.0, float(nd["count"]))
            else:
                a, b = int(nd["left"]), int(nd["right"])
                fill(a)
                fill(b)
                cnt[k] = cnt[a] + cnt[b]
                val[k] = (val[a] * cnt[a] + val[b] * cnt[b]) / cnt[k]

        fill(0)
        f, t, m, l, r, v = [], [], [], [], [], []
        for k, nd in enumerate(nodes):
            leaf = bool(nd["is_leaf"])
            f.append(-1 if leaf else int(nd["feature_idx"]))
            t.append(0 if leaf else float(nd["num_threshold"]))
            m.append(0 if leaf else int(nd["missing_go_to_left"]))
            l.append(0 if leaf else int(nd["left"]))
            r.append(0 if leaf else int(nd["right"]))
            v.append(float(f"{val[k]:.7g}"))
        trees.append(dict(f=f, t=t, m=m, l=l, r=r, v=v))
    base = float(np.ravel(est._baseline_prediction)[0])
    return dict(base=base, trees=trees)


def py_eval(ex, Xs):
    out = np.full(len(Xs), ex["base"])
    for tr_ in ex["trees"]:
        for i, x in enumerate(Xs):
            k = 0
            while tr_["f"][k] >= 0:
                xv = x[tr_["f"][k]]
                go_left = tr_["m"][k] == 1 if np.isnan(xv) else xv <= tr_["t"][k]
                k = tr_["l"][k] if go_left else tr_["r"][k]
            out[i] += tr_["v"][k]
    return out


ex_r, ex_c = export(reg), export(clf)
# include rows with missing soil to check the missing branches too
sample = np.r_[np.arange(0, len(X), max(1, len(X) // 400))]
Xs = X[sample].copy()
Xs[::7, 12:15] = np.nan
Xs[::11, 3] = np.nan
d_r = np.max(np.abs(py_eval(ex_r, Xs) - reg.predict(Xs)))
d_c = np.max(np.abs(1 / (1 + np.exp(-py_eval(ex_c, Xs))) - clf.predict_proba(Xs)[:, 1]))
log(f"\nexport check (Python re-evaluation of the JSON trees vs sklearn, {len(Xs)} rows): max |Δz| {d_r:.2e}, max |Δp| {d_c:.2e}")
assert d_r < 1e-4 and d_c < 1e-4, "exported trees do not reproduce sklearn"

# parity fixture for the TypeScript evaluator
fixture = dict(X=[[None if np.isnan(v) else float(v) for v in row] for row in Xs],
               z=[float(v) for v in reg.predict(Xs)], p=[float(v) for v in clf.predict_proba(Xs)[:, 1]])
(DATA / "parity.json").write_text(json.dumps(fixture))

# ----------------------------------------------------------------- feature ranges + showcase actuals + sites
ranges = {}
for j, k in enumerate(FEATURES):
    ok = X[:, j][~np.isnan(X[:, j])]
    ranges[k] = [float(round(np.quantile(ok, 0.005), 4)), float(round(np.quantile(ok, 0.995), 4))] if len(ok) else [0, 0]
SHOWCASE = ["south-wollo", "north-shewa", "bale", "east-gojjam", "south-tigray", "nebraska", "punjab", "western-kenya",
            "mato-grosso", "sahel-niger", "castilla-leon"]
actuals = {}
for pid in SHOWCASE:
    g = d[d.id == pid]
    if len(g):
        actuals[pid] = [[int(r.year), str(r.season), round(float(r.z), 3)] for r in g.itertuples()]
sites = d.groupby("id").agg(lat=("lat", "first"), lon=("lon", "first"), region=("region", "first")).reset_index()

WRAPPER = """// GENERATED by scripts/si/train.py — do not edit by hand. The model itself is lib/si-model.json.
// Gradient-boosted trees (scikit-learn HistGradientBoosting) exported as flat arrays per tree:
// f = feature index (-1 = leaf), t = threshold (go left when x <= t), m = 1 when a missing value goes left,
// l / r = child node index, v = leaf value (learning rate folded in) or, on internal nodes, the
// training-count-weighted mean of the leaves below (used for per-prediction contributions).
import raw from "./si-model.json" with { type: "json" };

export type SITree = { f: number[]; t: number[]; m: number[]; l: number[]; r: number[]; v: number[] };
export type SIEnsemble = { base: number; trees: SITree[] }; // raw prediction = base + sum of one leaf per tree
export type SIScore = { r2: number; rmse: number; auc: number; brier: number };
export type SISkillSet = { hgb: SIScore; ridge: SIScore; old: SIScore; normal: SIScore; n: number };

export type SIExport = {
  generated: string;
  features: string[]; // column order of the trees (keys of SI_FEATURES in lib/si-features.ts)
  regressor: SIEnsemble; // predicted greenness anomaly (z) of a season
  classifier: SIEnsemble; // log-odds that the season is poor (bottom fifth for its place)
  data: { places: number; regions: number; seasons: number; placeSeasons: number; rawPlaces: number; droppedPlaces: number; qa: Record<string, number> };
  skill: { region: SISkillSet; place: SISkillSet; time: SISkillSet; perRegion: Record<string, { n: number; r2: number; auc: number | null }> };
  reliability: { pMean: number; observed: number; n: number }[];
  importance: Record<string, number>; // permutation importance on held-out regions, sums to 1
  direction: Record<string, number>; // sign of the partial-dependence slope: 1 greener, -1 browner, 0 flat
  curves: { key: string; x: number[]; y: number[] }[]; // partial dependence of the predicted anomaly, top drivers
  ranges: Record<string, [number, number]>; // 0.5th-99.5th percentile of each feature in training
  hyper: Record<string, Record<string, number>>;
  sites: [number, number, string][]; // lat, lon, region of every training place
  actuals: Record<string, [number, string, number][]>; // showcase place -> [year, season key, observed z]
};

export const SI: SIExport = raw as unknown as SIExport;
"""

R3 = lambda v: float(round(float(v), 3))  # noqa: E731


def skill_block(s):
    return {k: {m: R3(v) for m, v in s[k].items()} for k in ["hgb", "ridge", "old", "normal"]} | {"n": s["n"]}


export_obj = dict(
    generated=date.today().isoformat(),
    features=FEATURES,
    regressor=ex_r, classifier=ex_c,
    data=dict(places=int(d.id.nunique()), regions=int(d.region.nunique()), seasons=int(len(d)), placeSeasons=int(d.group.nunique()),
              rawPlaces=int(raw.id.nunique()), droppedPlaces=len(dropped_places), qa=QA),
    skill=dict(region=skill_block(s_reg), place=skill_block(s_pl), time=skill_block(s_t),
               perRegion={g: dict(n=v["n"], r2=R3(v["r2"]), auc=R3(v["auc"]) if not np.isnan(v["auc"]) else None) for g, v in s_reg["per"].items()}),
    reliability=rel,
    importance={FEATURES[j]: float(round(imp_n[j], 4)) for j in range(len(FEATURES))},
    direction=direction,
    curves=curves,
    ranges=ranges,
    hyper=dict(regressor=final_r, classifier=final_c),
    sites=[[float(round(r.lat, 2)), float(round(r.lon, 2)), str(r.region)] for r in sites.itertuples()],
    actuals=actuals,
)
js = json.dumps(export_obj, separators=(",", ":"))
(ROOT / "lib" / "si-model.json").write_text(js + "\n", encoding="utf-8", newline="\n")
log(f"\nwrote lib/si-model.json ({len(js) / 1024:.0f} KB; {len(ex_r['trees'])} + {len(ex_c['trees'])} trees)")
(ROOT / "lib" / "si-model.ts").write_text(WRAPPER, encoding="utf-8", newline="\n")
(DATA / "train-report.txt").write_text("\n".join(log_lines) + "\n", encoding="utf-8")
