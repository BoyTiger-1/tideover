"""Step 7, local: does the severe-storm caution rule help on storms the model never saw? Also writes the small place files.
usage: python -I 07_safety_rule.py <k3_out dir> <app/public/data dir>

Rule: in a severe storm (more than half the county out, or a hurricane or tropical storm warning) say "you can wait" only if
the forecast's worst-tenth curve, and not just its middle, puts the risk under the household's limit.
The rule was thought of after looking at 2024-25. So it is scored here on 2018-23, each year forecast by a network trained without that year."""
import sys, os, json
import numpy as np
K, OUT = sys.argv[1:3]; H = [1, 2, 3, 4, 6, 8, 12, 18, 24, 36, 48, 72, 96, 120, 168]; HZ = json.load(open(f"{OUT}/model.json")).get("horizons", H)
RUN = [4, 8, 12, 24, 48]; TAU = .1; rng = np.random.default_rng(0)
dump = lambda o, p: json.dump(o, open(f"{OUT}/{p}", "w"), separators=(",", ":"))

def storms(D):
    """A storm is a run of severe county-hours in one state with no gap of 72 hours or more."""
    o = np.lexsort((D["t"], D["st"])); t, s = D["t"][o], D["st"][o]; new = np.r_[True, (s[1:] != s[:-1]) | (t[1:] - t[:-1] >= 72)]
    g = np.empty(len(t), int); g[o] = np.cumsum(new) - 1; return g
def shift(p, a): p = np.clip(p, 1e-6, 1 - 1e-6); return 1 / (1 + np.exp(-(np.log(p / (1 - p)) + a)))
def fit_shift(p, y, w):
    lo, hi = -4., 6.
    for _ in range(40):
        m = (lo + hi) / 2
        if (w * shift(p, m)).sum() < (w * y).sum(): lo = m
        else: hi = m
    return (lo + hi) / 2
def score(hold, y, w, g, n):
    """w-weighted: share told to wait, share of those still dark, share sent away though the power came back."""
    c = lambda q: np.bincount(g, q, n); W, A, B, C = c(w), c(w * hold), c(w * hold * y), c(w * ~hold * (1 - y))
    f = lambda i: (A[i].sum() / W[i].sum(), B[i].sum() / max(A[i].sum(), 1e-9), C[i].sum() / W[i].sum()); a = f(slice(None))
    bs = np.array([f(rng.integers(0, n, n)) for _ in range(1000)]); told = A > .01 * W
    return dict(wait=a[0], dark=a[1], sent=a[2], dark_ci=np.percentile(bs[:, 1], [2.5, 97.5]).tolist(), wait_ci=np.percentile(bs[:, 0], [2.5, 97.5]).tolist(),
                storms_told=int(told.sum()), storms_bad=int(((B / np.maximum(A, 1e-9) > TAU) & told).sum())), bs
def evaluate(D, name, loso=True):
    G = storms(D); out = {"storms": int(G.max() + 1), "moments": int(len(G)), "county_storms": int(len(np.unique(np.stack([G, D["c"]]), axis=1).T)), "rows": []}
    for sl, q in (("all", np.ones(len(G), bool)), ("half", D["f"] > .5), ("tropical", D["trop"])):
        for r in RUN:
            k = HZ.index(r); m = q & (D["m"][:, k] > 0); y, w = D["y"][m, k], D["v"][m] * D["m"][m, k]; g = np.unique(G[m], return_inverse=True)[1]; n = g.max() + 1
            mid, high = D["s"][m, 0, k], D["s"][m, 2, k]; row = dict(slice=sl, h=r, storms=int(n), dark_all=float((w * y).sum() / w.sum()), forecast=float((w * mid).sum() / w.sum()))
            A, ba = score(mid <= TAU, y, w, g, n); B, bb = score((mid <= TAU) & (high <= TAU), y, w, g, n); row.update(plain=A, rule=B)
            d = ba[:, 1] - bb[:, 1]; row["better_in"] = float((d > 0).mean())
            # the same number of homes told to wait, by simply asking for a lower risk
            o = np.argsort(mid, kind="stable"); cw = np.cumsum(w[o]); i = min(np.searchsorted(cw, B["wait"] * w.sum()), len(o) - 1); t2 = mid[o[i]]; row["strict"] = dict(tau=float(t2), **score(mid <= t2, y, w, g, n)[0])
            if loso:
                p = np.empty_like(mid)
                sw, swy = np.bincount(g, w, n), np.bincount(g, w * y, n)
                for j in range(n):
                    z = g == j
                    if z.any(): p[z] = shift(mid[z], fit_shift(mid[~z][::7], y[~z][::7], w[~z][::7]))
                row["shift"] = score(p <= TAU, y, w, g, n)[0]
            out["rows"].append(row)
    print(f"\n{name}: {out['storms']} storms, {out['county_storms']} county-storms, {out['moments']} county-hours")
    print("slice     h  storms | still dark/forecast | plain: wait dark [95%]     bad/told | rule: wait dark [95%]      bad/told | stricter tau: tau dark | loso shift: wait dark | sent plain rule")
    for r in out["rows"]:
        f = lambda s: f"{s['wait']:.3f} {s['dark']:.3f} [{s['dark_ci'][0]:.2f},{s['dark_ci'][1]:.2f}] {s['storms_bad']:3d}/{s['storms_told']:3d}"
        print(f"{r['slice']:9s}{r['h']:3d} {r['storms']:4d} | {r['dark_all']:.2f}/{r['forecast']:.2f} | {f(r['plain'])} | {f(r['rule'])} | {r['strict']['tau']:.3f} {r['strict']['dark']:.3f} | " + (f"{r['shift']['wait']:.3f} {r['shift']['dark']:.3f}" if loso else "-") + f" | {r['plain']['sent']:.2f} {r['rule']['sent']:.2f} | better in {r['better_in']:.2f}")
    return out
L = lambda p: {k: v for k, v in np.load(p).items()}
res = dict(tau=TAU, loyo=evaluate(L(f"{K}/severe.npz"), "2018-23, each year held out"), later=evaluate(L(f"{K}/severe_test.npz"), "2024-25, the years that suggested the rule", False))

C = json.load(open(f"{K}/conditions.json")); res["conditions"] = []
print("\ninputs missing or stale, all outages, limit 1 in 10 (share told to wait / share of those dark), 2018-23 held out")
for cn in ["full", "no_count", "no_warn", "nothing", "stale3", "fresh_vs_stale3", "stale6", "fresh_vs_stale6", "stale12", "fresh_vs_stale12", "stale24", "fresh_vs_stale24"]:
    for h in (8, 24):
        r = dict(cond=cn, h=h)
        for ru in ("mean", "high"): w = C[f"{cn}|all|{h}|{ru}|0.1"]; r[ru] = [w[1] / w[0], w[2] / max(w[1], 1e-9), w[3] / w[0]]
        res["conditions"].append(r); print(f"{cn:18s}{h:3d} h  plain {r['mean'][0]:.3f} {r['mean'][1]:.3f}   high curve {r['high'][0]:.3f} {r['high'][1]:.3f}")
rd = lambda o: round(o, 4) if isinstance(o, float) else {k: rd(v) for k, v in o.items()} if isinstance(o, dict) else [rd(v) for v in o] if isinstance(o, list) else o
dump(rd(res), "rule.json")

N = json.load(open(f"{K}/neighbours.json")); near = {int(k): v for k, v in N["near"].items()}; by = {}
if "key" in N:
    for (f, s), h in zip(N["key"], N["hit"]): by.setdefault(int(f), []).append(dict(s=s, h=h))
os.makedirs(f"{OUT}/near", exist_ok=True); fips = [r[0] for r in json.load(open(f"{OUT}/counties.json"))["rows"]]; st = {}
for f in fips: st.setdefault(f // 1000, {})
for f, h in by.items():
    if f in near and f // 1000 in st: st[f // 1000][f] = dict(near=near[f], hit=h)
for s, o in st.items(): dump(o, f"near/{s:02d}.json")
print("near", sum(map(len, st.values())), "counties", sum(os.path.getsize(f"{OUT}/near/{q}") for q in os.listdir(f"{OUT}/near")) // 1024, "KB")
for n in ("surroundings.json", "before.json"): dump(json.load(open(f"{K}/{n}")), n); print(n, os.path.getsize(f"{OUT}/{n}") // 1024, "KB")
