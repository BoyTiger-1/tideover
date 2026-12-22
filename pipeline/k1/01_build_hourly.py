"""Kaggle CPU kernel, step 1: EAGLE-I 15-minute county outage counts -> hourly matrices,
plus NWS warnings (IEM VTEC archive) -> hourly county bitmasks."""
import os, io, time, json, urllib.request, gc
import numpy as np, pandas as pd
try:
    import polars as pl
except ImportError:
    os.system("pip install -q polars"); import polars as pl

FILES = {2018:42547879,2019:42547885,2020:42547894,2021:42547891,2022:42547897,2023:44574907,2024:53581661,2025:62164877}
def get(url, path, tries=6):
    for k in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent":"outage-research/1.0"})
            with urllib.request.urlopen(req, timeout=300) as r, open(path,"wb") as f:
                while (b := r.read(1<<22)): f.write(b)
            return
        except Exception as e:
            print("retry", url[:90], e, flush=True); time.sleep(15*(k+1))
    raise RuntimeError(url)

get("https://ndownloader.figshare.com/files/42547708","/tmp/mcc.csv")
mcc = pd.read_csv("/tmp/mcc.csv", encoding="utf-8-sig", dtype=str)
mcc = mcc.assign(County_FIPS=pd.to_numeric(mcc.County_FIPS,errors="coerce").fillna(0).astype(int), Customers=pd.to_numeric(mcc.Customers.str.replace(",",""),errors="coerce").fillna(0))
mcc = mcc[mcc.County_FIPS>0].drop_duplicates("County_FIPS").sort_values("County_FIPS")
fips = mcc.County_FIPS.to_numpy(); idx = {f:i for i,f in enumerate(fips)}
np.savez("counties.npz", fips=fips, customers=mcc.Customers.to_numpy())
report = {}
for y, fid in FILES.items():
    t0=time.time(); p=f"/tmp/{y}.csv"
    get(f"https://ndownloader.figshare.com/files/{fid}", p)
    df = pl.read_csv(p, infer_schema_length=0, ignore_errors=True)
    if y==2018 or y>=2023: print(y, df.columns, df.head(3), flush=True)
    outc = "customers_out" if "customers_out" in df.columns else "sum"
    df = df.select(
        pl.col("fips_code").cast(pl.Float64, strict=False).cast(pl.Int32).alias("f"),
        pl.col(outc).cast(pl.Float64, strict=False).cast(pl.Float32).alias("v"),
        pl.col("run_start_time").str.slice(0,19).str.to_datetime("%Y-%m-%d %H:%M:%S", strict=False).alias("t"))
    n_raw=df.height; df=df.drop_nulls()
    os.remove(p)
    t00 = pl.datetime(y,1,1)
    df = df.with_columns(((pl.col("t")-t00).dt.total_minutes()).cast(pl.Int32).alias("m")).filter(pl.col("m")>=0)
    ts = df.group_by("m").len()
    tsn = np.zeros(366*96, np.int32); mm=ts["m"].to_numpy()//15; ok=mm<366*96; np.add.at(tsn, mm[ok], ts["len"].to_numpy()[ok])
    g = df.with_columns((pl.col("m")//60).alias("h")).sort("m").group_by(["f","h"]).agg(
        pl.col("v").first().alias("v0"), pl.col("v").min().alias("vmin"), pl.col("v").max().alias("vmax"), pl.len().alias("n"))
    H = 8784 if y%4==0 else 8760
    ii = np.array([idx.get(int(f),-1) for f in g["f"].to_numpy()]); hh=g["h"].to_numpy(); ok=(ii>=0)&(hh<H)
    out={}
    for c,dt in (("v0",np.float32),("vmin",np.float32),("vmax",np.float32),("n",np.uint8)):
        a=np.zeros((len(fips),H),dt); 
        if c!="n": a[:]=np.nan
        a[ii[ok],hh[ok]] = np.minimum(g[c].to_numpy()[ok], 255) if c=="n" else g[c].to_numpy()[ok]
        out[c]=a
    np.savez_compressed(f"hourly_{y}.npz", tsn=tsn, **out)
    zeros=int((df["v"]==0).sum())
    report[y]=dict(rows=n_raw, kept=df.height, zero_rows=zeros, unmatched_fips=sorted(set(int(x) for x in g["f"].to_numpy()[ii<0]))[:40], ts_present=int((tsn>0).sum()), sec=round(time.time()-t0))
    print(y, report[y], flush=True)
    del df,g,out,a; gc.collect()

# --- NWS warnings
GROUPS = {"tropical":[("HU","W"),("TR","W"),("SS","W")],"high_wind":[("HW","W"),("EW","W")],"wind_adv":[("WI","Y")],
 "tstorm":[("SV","W")],"tornado":[("TO","W")],"winter":[("WS","W"),("BZ","W"),("LE","W")],"ice":[("IS","W")],
 "flood":[("FF","W")],"heat":[("EH","W"),("XH","W"),("HT","Y")],"fire":[("FW","W")],"winter_adv":[("WW","Y")]}
names=list(GROUPS); bit={p:names.index(k) for k,v in GROUPS.items() for p in v}
phen=",".join(p for p,_ in bit); sig=",".join(s for _,s in bit)
get("https://www.weather.gov/source/gis/Shapefiles/County/bp16ap26.dbx","/tmp/z.dbx")
z={}
for line in open("/tmp/z.dbx", encoding="latin-1"):
    a=line.strip().split("|")
    if len(a)>6: z.setdefault(f"{a[0]}Z{int(a[1]):03d}",set()).add(int(a[6]))
from_state={}  # county ugc: SSCnnn -> fips
for line in open("/tmp/z.dbx", encoding="latin-1"):
    a=line.strip().split("|")
    if len(a)>6: from_state[a[0]]=int(a[6])//1000
miss=0; tot=0
for y in FILES:
    H = 8784 if y%4==0 else 8760
    base=pd.Timestamp(y,1,1); W=np.zeros((len(fips),H),np.uint16)
    for m in range(1,13):
        a=pd.Timestamp(y,m,1); b=a+pd.offsets.MonthBegin(1)
        url=("https://mesonet.agron.iastate.edu/cgi-bin/request/gis/watchwarn.py?accept=csv&limitps=yes"
             f"&sts={a:%Y-%m-%dT%H:%MZ}&ets={b:%Y-%m-%dT%H:%MZ}&phenomena={phen}&significance={sig}")
        try:
            get(url,"/tmp/w.csv"); d=pd.read_csv("/tmp/w.csv",low_memory=False)
        except Exception as e: print("WW FAIL",y,m,e,flush=True); continue
        d=d[d.ugc.notna()&(d.gtype=="C")]
        s=(pd.to_datetime(d.utc_prodissue)-base)/pd.Timedelta("1h"); s2=(pd.to_datetime(d.utc_issue)-base)/pd.Timedelta("1h")
        e=(pd.to_datetime(d.utc_expire)-base)/pd.Timedelta("1h")
        for u,p,g_,a0,a1,e0 in zip(d.ugc,d.phenomena,d.significance,s,s2,e):
            k=bit.get((p,g_)); 
            if k is None or not np.isfinite(e0): continue
            a0=a0 if np.isfinite(a0) else a1
            cs = z.get(u) if u[2]=="Z" else ({from_state[u[:2]]*1000+int(u[3:])} if u[:2] in from_state else None)
            tot+=1
            if not cs: miss+=1; continue
            lo=max(0,int(np.ceil(a0))); hi=min(H,max(int(np.ceil(e0)),lo+1))
            for c in cs:
                i=idx.get(c)
                if i is not None: W[i,lo:hi]|=np.uint16(1<<k)
        time.sleep(1)
    np.savez_compressed(f"warn_{y}.npz", w=W); print("warn",y,(W>0).mean(),miss,tot,flush=True)
report["warn_groups"]=names; report["warn_missed"]=[miss,tot]
json.dump(report,open("report.json","w"),indent=1)
