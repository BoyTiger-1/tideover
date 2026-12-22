"""Step 3, local: turn kernel outputs plus public tables into the static files the app ships.
usage: python -I 03_export.py <k_out dir> <data_raw dir> <app/public/data dir>"""
import sys, os, json, csv, re
import numpy as np, openpyxl
K, RAW, OUT = sys.argv[1:4]; os.makedirs(f"{OUT}/history", exist_ok=True)
dump = lambda o, p: json.dump(o, open(f"{OUT}/{p}", "w"), separators=(",", ":"))

wb = openpyxl.load_workbook(f"{RAW}/empower2026.xlsx", read_only=True); ws = wb["County"]
it = ws.iter_rows(values_only=True); hd = next(it)
cols = [i for i, h in enumerate(hd) if h and h.endswith("Power_Dependent_Devices_DME")]
print("emPOWER month used:", hd[cols[-1]])
emp = {}
for r in it:
    if r[0]: emp[int(r[0])] = (r[2], r[4], next((int(r[i]) for i in reversed(cols) if isinstance(r[i], (int, float))), 0))
rd = lambda n: list(csv.DictReader(open(f"{K}/{n}")))
stats = {int(r["fips"]): r for r in rd("county_stats.csv")}
rows, missing = [], []
for r in rd("county_static.csv"):
    f = int(r["fips"]); e = emp.get(f); s = stats.get(f)
    if not e: missing.append(f); continue
    name = re.sub(r"\s+(County|Parish)$", "", e[0].strip())
    rows.append([f, name, e[1], int(r["customers"]), float(r["lat"]), float(r["lon"]), float(r["prior8"]), float(r["prior24"]), int(float(r["bg"])), e[2]]
                + ([int(s["n_events"]), int(s["n_big"]), float(s["still8"]), float(s["still24"]), int(s["max_out"])] if s else [0, 0, 0, 0, 0]))
dump(dict(cols=["fips", "name", "state", "customers", "lat", "lon", "prior8", "prior24", "bg", "dme", "events", "big", "still8", "still24", "worst"], rows=rows), "counties.json")
print("counties", len(rows), "without emPOWER row:", missing)

have = {r[0] for r in rows}; best = {}
with open(f"{RAW}/zcta.txt", encoding="utf-8-sig") as fh:
    for r in csv.DictReader(fh, delimiter="|"):
        z = r["GEOID_ZCTA5_20"]; f = int(r["GEOID_COUNTY_20"] or 0)
        if z and f in have and int(r["AREALAND_PART"]) >= best.get(z, (0, -1))[1]: best[z] = (f, int(r["AREALAND_PART"]))
dump({z: f for z, (f, _) in best.items()}, "zips.json"); print("zips", len(best))

ev = json.load(open(f"{K}/events.json")); by = {}
for e in ev:
    if e["f"] in have: by.setdefault(e["f"] // 1000, []).append(e)
for s, l in by.items(): dump(l, f"history/{s:02d}.json")
for s in {r[0] // 1000 for r in rows} - set(by): dump([], f"history/{s:02d}.json")
print("history", sum(map(len, by.values())), "events,", sum(os.path.getsize(f"{OUT}/history/{q}") for q in os.listdir(f"{OUT}/history")) // 1024, "KB")

META = {
 "beryl": ("Hurricane Beryl, Houston", "Landfall before dawn on July 8, 2024, then a week of heat with no air conditioning.", "America/Chicago"),
 "derecho": ("The Houston derecho", "Straight-line winds tore through downtown on the evening of May 16, 2024.", "America/Chicago"),
 "helene": ("Hurricane Helene, Greenville, SC", "Trees came down across the Upstate overnight on September 27, 2024.", "America/New_York"),
 "helene_ga": ("Hurricane Helene, Augusta, GA", "The storm was still at hurricane strength this far inland, before dawn on September 27, 2024.", "America/New_York"),
 "milton": ("Hurricane Milton, Tampa", "Landfall on the night of October 9, 2024.", "America/New_York"),
 "milton_pin": ("Hurricane Milton, St. Petersburg", "Across the bay from Tampa, on the same night.", "America/New_York"),
 "bomb": ("The bomb cyclone, Seattle", "An east wind on the night of November 19, 2024 brought trees down across King County.", "America/Los_Angeles"),
 "michigan_ice": ("Northern Michigan ice storm", "Ice coated Otsego County at the end of March 2025 and snapped poles by the thousand.", "America/Detroit"),
 "stlouis": ("The St. Louis tornado", "A tornado crossed the north side of the city on May 16, 2025.", "America/Chicago")}
rp = json.load(open(f"{K}/replays.json")); out = []
for r in rp:
    # practice ends when the county drops back to its everyday level; hours with nobody out had log(0) in one feature
    pk = r["v"].index(max(r["v"])); n = next((i for i in range(pk, len(r["elev"])) if not r["elev"][i]), len(r["elev"]))
    a = next(i for i, e in enumerate(r["elev"]) if e)
    r["start"] = str(np.datetime64(r["start"]) + np.timedelta64(a, "h")); r["v"] = r["v"][a:]
    for k in ("x", "y", "s", "w", "elev"): r[k] = r[k][a:n]
    r["x"] = [[q if np.isfinite(q) else (0 - 3) / 2 for q in x] for x in r["x"]]
    print(r["id"], "from", r["start"], len(r["x"]), "h")
    t, b, tz = META[r["id"]]; out.append(dict(id=r["id"], fips=r["fips"], title=t, blurb=b, tz=tz, **{k: r[k] for k in ("start", "v", "x", "y", "s", "w", "elev")}))
dump(out, "replays.json")

w = np.load(f"{K}/weights.npz"); man = [dict(name=k, shape=list(w[k].shape)) for k in w.files]
np.concatenate([w[k].ravel() for k in w.files]).astype("<f4").tofile(f"{OUT}/model.bin")
dump(dict(manifest=man, **json.load(open(f"{K}/model_meta.json"))), "model.json"); print("model bytes", os.path.getsize(f"{OUT}/model.bin"))
dump(json.load(open(f"{K}/metrics.json")), "metrics.json")
