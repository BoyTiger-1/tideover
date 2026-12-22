"""Night-lights base layer for every page, and hospitals with an emergency department.
Each county's electric customers are spread over its ZIP codes in proportion to Medicare enrolment (a stand-in for
population). The app draws the individual lights around those points itself, so their exact positions are illustrative.
usage: python -I 06_lights_hospitals.py <data_raw> <app/public/data>"""
import sys, csv, io, json, zipfile, math
import numpy as np, openpyxl
RAW, OUT = sys.argv[1:3]
z = zipfile.ZipFile(f"{RAW}/zcta_gaz.zip"); gz = {}
for r in csv.DictReader(io.TextIOWrapper(z.open(z.namelist()[0])), delimiter="\t"):
    r = {k.strip(): v for k, v in r.items()}; gz[r["GEOID"].strip()] = (float(r["INTPTLAT"]), float(r["INTPTLONG"]), float(r["ALAND"]) / 1e6)
c = json.load(open(f"{OUT}/counties.json")); rows = [dict(zip(c["cols"], x)) for x in c["rows"]]; idx = {r["fips"]: i for i, r in enumerate(rows)}
ws = openpyxl.load_workbook(f"{RAW}/empower2026.xlsx", read_only=True)["Zip Code"]; it = ws.iter_rows(values_only=True); next(it); zips = {}
for r in it:
    f = int(r[1] or 0)
    if f in idx and r[0] in gz and isinstance(r[6], (int, float)): zips.setdefault(f, []).append((gz[r[0]], float(r[6])))
P = []; bare = 0
for r in rows:
    if not (17 < r["lat"] < 72 and -180 < r["lon"] < -65): continue
    q = zips.get(r["fips"])
    if not q: q = [((r["lat"], r["lon"], 400.), 1.)]; bare += 1
    s = sum(w for _, w in q)
    for (la, lo, area), w in q: P.append((lo, la, r["customers"] * w / s, idx[r["fips"]], min(25, math.sqrt(area / math.pi))))
P = np.array(P); P = P[(P[:, 1] > 17) & (P[:, 0] < -65)]
u = lambda a: np.clip(np.round(a), 0, 65535).astype("<u2")
np.concatenate([u((P[:, 0] + 180) / 115 * 65535), u((P[:, 1] - 17) / 55 * 65535), u(P[:, 2]), u(P[:, 3]), u(P[:, 4] * 100)]).tofile(f"{OUT}/lights.bin")
print(len(P), "places,", bare, "counties without a ZIP record, customers", int(P[:, 2].sum()))
H = []
for r in csv.DictReader(open(f"{RAW}/hospitals.csv", encoding="utf-8-sig")):
    g = {k.lower().replace(" ", "_").replace("/", "_"): v for k, v in r.items()}
    if g.get("emergency_services") != "Yes" or g["hospital_type"] in ("Psychiatric",): continue
    p = gz.get(g["zip_code"].zfill(5))
    if p: H.append([g["facility_name"].title().replace("'S", "'s"), g["city_town"].title(), g["state"], g["telephone_number"], round(p[0], 3), round(p[1], 3), 1 if g["hospital_type"] == "Childrens" else 0])
json.dump(H, open(f"{OUT}/hospitals.json", "w"), separators=(",", ":")); print(len(H), "hospitals with an emergency department")
