"""Lights for the landing scene: southeast Texas, one light per 120 electric customers.
County totals and hourly outages are real. Inside a county, lights go to ZIP codes in proportion to Medicare
enrolment (a stand-in for population) and are laid along a notional street grid, so exact positions are illustrative.
usage: python 04_gulf_lights.py <data_raw> <app/public/data>"""
import sys, csv, io, json, zipfile, math
import numpy as np, openpyxl
RAW, OUT = sys.argv[1:3]; rng = np.random.default_rng(3); PER = 120
LAT0, LON0 = 29.79, -95.62                      # west Houston
km = lambda la, lo: ((lo - LON0) * 111.32 * math.cos(math.radians(LAT0)), (la - LAT0) * 110.9)
z = zipfile.ZipFile(f"{RAW}/zcta_gaz.zip"); gz = {}
for r in csv.DictReader(io.TextIOWrapper(z.open(z.namelist()[0])), delimiter="\t"):
    r = {k.strip(): v for k, v in r.items()}; gz[r["GEOID"].strip()] = (float(r["INTPTLAT"]), float(r["INTPTLONG"]), float(r["ALAND"]) / 1e6)
c = json.load(open(f"{OUT}/counties.json")); C = {x[0]: dict(zip(c["cols"], x)) for x in c["rows"]}
ws = openpyxl.load_workbook(f"{RAW}/empower2026.xlsx", read_only=True)["Zip Code"]; it = ws.iter_rows(values_only=True); next(it); zips = {}
for r in it:
    f = int(r[1] or 0)
    if f // 1000 in (48, 22) and r[0] in gz and isinstance(r[6], (int, float)): zips.setdefault(f, []).append((r[0], r[6]))
near = [f for f in zips if f in C and math.hypot(*km(C[f]["lat"], C[f]["lon"])) < 235]
T0 = np.datetime64("2024-07-08T00"); NH = 264; ev = json.load(open(f"{OUT}/history/48.json")) + json.load(open(f"{OUT}/history/22.json"))
ser = {}
for e in ev:
    s = np.datetime64(e["s"]); off = int((s - T0).astype(int))
    if e["f"] in near and -30 <= off <= 60: 
        a = np.zeros(NH); 
        for i, v in enumerate(e["v"]):
            if 0 <= off + i < NH: a[off + i] = v / C[e["f"]]["customers"]
        if a.max() > ser.get(e["f"], np.zeros(1)).max(): ser[e["f"]] = a
L, ids = [], []
for f in near:
    n = round(C[f]["customers"] / PER); w = np.array([q[1] for q in zips[f]], float); i = len(ids); ids.append(f)
    for (zc, _), k in zip(zips[f], rng.multinomial(n, w / w.sum())):
        la, lo, area = gz[zc]; x0, y0 = km(la, lo); r = math.sqrt(area / math.pi); r = min(r, 9)
        th = rng.uniform(-.35, .35); d = r * np.sqrt(rng.random(k)) * np.where(rng.random(k) < .8, .85, 1.15); a = rng.random(k) * 2 * np.pi
        u, v = d * np.cos(a), d * np.sin(a); st = max(.35, r / 9); m = rng.random(k) < .5
        u = np.where(m, np.round(u / st) * st, u); v = np.where(m, v, np.round(v / st) * st)
        for p, q in zip(u * math.cos(th) - v * math.sin(th), u * math.sin(th) + v * math.cos(th)): L.append((round(x0 + p, 2), round(y0 + q, 2), i))
rng.shuffle(L); L = [(float(a), float(b), int(i)) for a, b, i in L]
json.dump(dict(t0="2024-07-08T00:00Z", per=PER, fips=ids, out=[[int(round(q * 1000)) for q in ser[f]] if f in ser else [] for f in ids],
  x=[p[0] for p in L], y=[p[1] for p in L], c=[p[2] for p in L]), open(f"{OUT}/gulf.json", "w"), separators=(",", ":"))
h = ser[48201]; print(len(L), "lights", len(ids), "counties", len(ser), "hit; Harris peak hour", h.argmax(), h.max().round(3))
