"""Kaggle kernel, step 5: is the caution rule any good, what happens before a storm, and which neighbours keep their lights.

Cleaning, labels and features are the same code as 02_train.py (a Kaggle script can't import another one).
Part A. Leave-one-year-out networks for 2018 to 2023, so every storm is scored by a network that never saw its year. None of
        these years was looked at when the severe-storm rule was written (that came from 2024-25).
Part B. The same networks with information withheld or stale, to set what the app does when a count is old or missing.
Part C. What followed each kind of weather warning, 2018-23, checked on 2024-25.
Part D. For each county's worst outages: how hard each neighbouring county was hit at the time.
"""
import os, glob, json, gc, time, urllib.request, zipfile, io, math
import numpy as np, pandas as pd, torch, torch.nn as nn, torch.nn.functional as F
torch.manual_seed(7); rng=np.random.default_rng(7); T0=time.time()
def log(*a): print(f"[{time.time()-T0:7.0f}s]",*a,flush=True)
IN=os.path.dirname(glob.glob("/kaggle/input/**/counties.npz",recursive=True)[0])
YEARS=list(range(2018,2026)); TRAIN=[2018,2019,2020,2021,2022]; VAL=[2023]; TEST=[2024,2025]
HZ=np.array([1,2,3,4,6,8,12,18,24,36,48,72,96,120,168]); K=len(HZ); HMAX=168
co=np.load(f"{IN}/counties.npz"); fips=co["fips"]; cust=np.maximum(co["customers"].astype(np.float32),100); C=len(fips)
WNAMES=["tropical","high_wind","wind_adv","tstorm","tornado","winter","ice","flood","heat","fire","winter_adv"]

# ---------- geography
req=urllib.request.Request("https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2020_Gazetteer/2020_Gaz_counties_national.zip",headers={"User-Agent":"outage-research/1.0"})
z=zipfile.ZipFile(io.BytesIO(urllib.request.urlopen(req,timeout=120).read()))
gz=pd.read_csv(z.open(z.namelist()[0]),sep="\t"); gz.columns=[c.strip() for c in gz.columns]
ll={int(a):(b,c) for a,b,c in zip(gz.GEOID,gz.INTPTLAT,gz.INTPTLONG)}
lat=np.array([ll.get(int(f),(np.nan,np.nan))[0] for f in fips],np.float32); lon=np.array([ll.get(int(f),(np.nan,np.nan))[1] for f in fips],np.float32)
st=fips//1000; 
for s in np.unique(st):
    m=st==s; 
    lat[m]=np.where(np.isnan(lat[m]),np.nanmean(lat[m]) if (~np.isnan(lat[m])).any() else 38,lat[m]); lon[m]=np.where(np.isnan(lon[m]),np.nanmean(lon[m]) if (~np.isnan(lon[m])).any() else -90,lon[m])

# ---------- load
V=[];M=[];N=[];W=[];yr=[];TS=[]
for y in YEARS:
    d=np.load(f"{IN}/hourly_{y}.npz"); H=d["v0"].shape[1]
    V.append(d["v0"]);M.append(d["vmin"]);N.append(d["n"]);W.append(np.load(f"{IN}/warn_{y}.npz")["w"]);yr+= [y]*H
    TS.append((d["tsn"].reshape(-1,4)>0).any(1)[:H])
V=np.concatenate(V,1);M=np.concatenate(M,1);W=np.concatenate(W,1);TS=np.concatenate(TS);yr=np.array(yr);T=V.shape[1]; del N; gc.collect()
t0=pd.Timestamp("2018-01-01"); 
log("loaded",V.shape,"global hours missing",(~TS).sum(),"nan share",np.isnan(V[:,::97]).mean(),"zero share",(V[:,::97]==0).mean())

# ---------- absences: zero, gap or unknown
# A county missing from the feed is either fully restored (feeds list non-zero counties) or a scraper dropout.
stats=dict(gap_filled=0,zeroed=0,unknown=0,glitch=0)
repaired=np.zeros((C,T),bool)
states=np.unique(st)
present=~np.isnan(V)
# per state: share of counties present at t-1 that vanished at t
drop=np.zeros((len(states),T),np.float32)
for i,s in enumerate(states):
    p=present[st==s]; prev=p[:,:-1].sum(0); gone=(p[:,:-1]&~p[:,1:]).sum(0)
    drop[i,1:]=np.where(prev>=3,gone/np.maximum(prev,1),np.where(gone>0,.5,0))
sidx=np.searchsorted(states,st)
unknown=np.zeros((C,T),bool)
for c in range(C):
    v=V[c]; na=np.isnan(v)
    if na.all(): unknown[c]=True; V[c]=0; continue
    d=np.diff(np.concatenate([[0],na.view(np.int8),[0]])); a=np.where(d==1)[0]; b=np.where(d==-1)[0]
    for i,j in zip(a,b):
        L=v[i-1] if i>0 else 0; R=v[j] if j<T else 0; G=j-i
        if G<=24 and L>20 and 0.6*L<=R<=1.6*L: v[i:j]=min(L,R); repaired[c,i:j]=True; stats["gap_filled"]+=G
        elif L<=max(20,0.001*cust[c]) or drop[sidx[c],i]<0.34: v[i:j]=0; stats["zeroed"]+=G
        else: v[i:j]=0; unknown[c,i:j]=True; stats["unknown"]+=G
    # dips that bounce straight back are feed glitches, not restorations
    q=np.where((v[1:-1]>=1000)&(v[1:-1]>1.6*np.maximum(v[:-2],v[2:]))&(np.abs(v[:-2]-v[2:])<=.1*np.maximum(v[:-2],v[2:])))[0]+1  # one-hour double counts
    v[q]=np.maximum(v[q-1],v[q+1]); repaired[c,q]=True; stats["spike"]=stats.get("spike",0)+len(q)
    for k in range(1,13):
        A=v[:-k-1]; Bv=v[k+1:]; lo=np.minimum(A,Bv); 
        mid=v[1:len(v)-k]
        bad=(lo>=50)&(mid<0.4*lo)&(np.maximum(A,Bv)<=1.3*lo)
        for q in np.where(bad)[0]:
            if v[q+1]<0.4*min(v[q],v[q+k+1]): v[q+1:q+k+1]=min(v[q],v[q+k+1]); repaired[c,q+1:q+k+1]=True; stats["glitch"]+=k
log("cleaned",stats)
del M,present; gc.collect()

# ---------- background, events
BL=720; nb=T//BL+1; bg=np.zeros((C,nb),np.float32)
for b in range(nb):
    if b==0: bg[:,0]=np.median(V[:,:BL],1)
    else: bg[:,b]=np.median(V[:,(b-1)*BL:b*BL],1)
def BG(c,t): return bg[c,t//BL]
thr=np.maximum(np.maximum(50,0.002*cust)[:,None],3*bg).astype(np.float32)
elev=np.zeros((C,T),bool); onset=np.full((C,T),-1,np.int32); peak=np.zeros((C,T),np.float32)
last=np.full(C,-10**6); on=np.full(C,-1); pk=np.zeros(C,np.float32)
for t in range(T):
    v=V[:,t]; e=v>=thr[:,t//BL]; new=e&((t-last)>3)
    on=np.where(new,t,on); pk=np.where(new,v,np.where(e|((t-last)<=3),np.maximum(pk,v),pk)); last=np.where(e,t,last)
    elev[:,t]=e; onset[:,t]=on; peak[:,t]=pk
log("elevated share",elev.mean(),"n",elev.sum())
Lg=np.log1p(V)
# state totals
S_out=np.stack([V[st==s].sum(0) for s in states]); S_c=np.array([cust[st==s].sum() for s in states]); S_el=np.stack([elev[st==s].mean(0) for s in states]).astype(np.float32)
wind24=np.zeros((C,T),np.uint16)
acc=[W]; 
w=W.copy(); shift=1
R=W.copy()
for k in range(1,25): R[:,k:]|=W[:,:-k]
wind24=R; del R,acc,w; gc.collect()

# ---------- sample moments
ci,ti=np.where(elev&~unknown&~repaired); ok=(ti>=24)&(ti<T-HMAX-1); ci,ti=ci[ok],ti[ok]
evk=ci.astype(np.int64)*10**6+onset[ci,ti]
log("candidate moments",len(ci),"events",len(np.unique(evk)))
# cap moments per event so week-long disasters don't crowd out everything else
r=rng.random(len(ci)); o=np.lexsort((r,evk)); e=evk[o]; start=np.r_[True,e[1:]!=e[:-1]]; pos=np.arange(len(e))-np.maximum.accumulate(np.where(start,np.arange(len(e)),0))
keep=o[pos<16]; first=o[start]; ci1,ti1=ci[keep],ti[keep]; isone=np.isin(keep,first); evk=evk[keep]
log("kept",len(ci1),"by year",dict(zip(*np.unique(yr[ti1],return_counts=True))))

def labels(c,t):
    n=len(c); run=np.full(n,np.inf,np.float32); y=np.zeros((n,K),np.float32); m=np.zeros((n,K),np.float32); v=V[c,t]; k=0; seen=np.zeros(n,bool)
    for h in range(1,HMAX+1):
        x=V[c,t+h]; u=unknown[c,t+h]; run=np.where(u,run,np.minimum(run,x))
        if h==HZ[k]: 
            y[:,k]=np.minimum(run,v)/v; m[:,k]=~u; k+=1
    return y,m
Y,MK=labels(ci1,ti1)
log("labels mean",Y.mean(0).round(3),"known",MK.mean(0).round(3))

# county restoration prior: shrunken mean share still out at 8h/24h, leave-one-year-out within train
def prior(k,yrs):
    sel=np.isin(yr[ti1],yrs)&(MK[:,k]>0); g=Y[sel,k].mean(); s=np.bincount(ci1[sel],Y[sel,k],C); n=np.bincount(ci1[sel],minlength=C)
    ss=np.bincount(sidx[ci1[sel]],Y[sel,k],len(states)); sn=np.bincount(sidx[ci1[sel]],minlength=len(states)); sm=(ss+50*g)/(sn+50)
    return ((s+40*sm[sidx])/(n+40)).astype(np.float32)
K8,K24=list(HZ).index(8),list(HZ).index(24)
PR={y:np.stack([prior(K8,[a for a in TRAIN if a!=y]),prior(K24,[a for a in TRAIN if a!=y])],1) for y in TRAIN}
Pfull=np.stack([prior(K8,TRAIN),prior(K24,TRAIN)],1)
for y in VAL+TEST: PR[y]=Pfull
PRA=np.stack([PR[y] for y in YEARS])

FEAT=["log_hours_on","hr_sin","hr_cos","doy_sin","doy_cos","weekend","lat","lon","log_cust","prior8","prior24",
 "log_out","logit_frac","log_v_over_peak","log_v_over_bg",
 "d1","d2","d3","d6","d12","d24",
 "st_logfrac","st_d6","st_elev"]+["w_"+w for w in WNAMES]+["w24_"+w for w in WNAMES]+["has_count","has_hist","has_region","has_warn"]
GROUP={"count":slice(11,15),"hist":slice(15,21),"region":slice(21,24),"warn":slice(24,46)}
def feats(c,t):
    v=V[c,t]; lo=Lg[c,t]; hr=((t%24)+lon[c]/15)%24
    doy=((t/24)%365.25)/365.25*2*np.pi; dow=(t//24)%7  # 2018-01-01 is a Monday (UTC date)
    s=sidx[c]; sf=np.log10(S_out[s,t]/S_c[s]+1e-5)
    X=[np.log1p(np.maximum(t-onset[c,t],0)),np.sin(hr/12*np.pi),np.cos(hr/12*np.pi),np.sin(doy),np.cos(doy),(dow>=5)*1.,(lat[c]-38)/8,(lon[c]+92)/15,(np.log(cust[c])-10)/1.5,
       PRA[yr[t]-YEARS[0],c,0],PRA[yr[t]-YEARS[0],c,1],
       (lo-6)/2, np.log10(np.clip(v/cust[c],1e-5,1))+2, np.log(np.clip(v/np.maximum(peak[c,t],1),1e-3,1)), (np.log(np.maximum(v,1)/np.maximum(bg[c,t//BL],1))-3)/2]
    for k in (1,2,3,6,12,24): X.append(np.clip(lo-Lg[c,t-k],-4,4)/2)
    X+= [sf+2, np.clip(sf-np.log10(S_out[s,t-6]/S_c[s]+1e-5),-2,2), S_el[s,t]*3]
    for b in range(11): X.append(((W[c,t]>>b)&1)*1.)
    for b in range(11): X.append(((wind24[c,t]>>b)&1)*1.)
    X+=[np.ones(len(c))]*4
    return np.stack([np.asarray(x,np.float32) for x in X],1)
X=feats(ci1,ti1); assert np.isfinite(X).all(), [FEAT[i] for i in np.where(~np.isfinite(X).all(0))[0]]
vv=V[ci1,ti1]; Yr=yr[ti1]
tr,va,te=np.isin(Yr,TRAIN),np.isin(Yr,VAL),np.isin(Yr,TEST)
# guard: no 168h label window from train reaches into val, nor val into test
edge=lambda y:(pd.Timestamp(y,1,1)-t0)//pd.Timedelta("1h")
tr&=ti1+HMAX<edge(2023); va&=ti1+HMAX<edge(2024)
log("X",X.shape,"train/val/test",tr.sum(),va.sum(),te.sum(),"test events",len(np.unique(evk[te])))

# ---------- network: hazards -> monotone survival; heads: mean, q10, q90
class Net(nn.Module):
    def __init__(s,d,h=160,p=.1):
        super().__init__(); s.a=nn.Linear(d,h); s.b=nn.Linear(h,h); s.c=nn.Linear(h,h); s.o=nn.Linear(h,3*K); s.p=p
        nn.init.zeros_(s.o.weight); nn.init.constant_(s.o.bias,-2.)
    def forward(s,x):
        x=F.silu(s.a(x)); x=F.dropout(x,s.p,s.training); x=x+F.silu(s.b(x)); x=F.dropout(x,s.p,s.training); x=x+F.silu(s.c(x))
        z=F.softplus(s.o(x)).view(-1,3,K); m=z[:,0]; hi=m*torch.sigmoid(z[:,2]-1); lo=m+z[:,1]          # hazards ordered: lo >= mean >= hi
        return torch.exp(-torch.cumsum(torch.stack([m,lo,hi],1),2))
dev="cuda" if torch.cuda.is_available() else "cpu"; torch.set_num_threads(4)
def drop_groups(x,g=None):
    n=len(x); x=x.clone(); names=["count","hist","region","warn"]
    r=torch.rand(n,4,device=x.device); full=torch.rand(n,device=x.device)<.45
    pr=torch.tensor([.35,.6,.5,.35],device=x.device); off=(r<pr)&~full[:,None]; off[:,1]|=off[:,0]
    for j,nm in enumerate(names):
        x[:,GROUP[nm]]*=(~off[:,j])[:,None]; x[:,46+j]=(~off[:,j]).float()
    return x
def mask_np(x,off):
    x=x.copy()
    for j,nm in enumerate(["count","hist","region","warn"]):
        if nm in off: x[:,GROUP[nm]]=0; x[:,46+j]=0
    return x
def loss_fn(S,y,m,w):
    p=S[:,0].clamp(1e-5,1-1e-5); bce=-(y*p.log()+(1-y)*(1-p).log())
    pin=lambda q,s:torch.maximum(q*(y-s),(q-1)*(y-s))
    return (((bce+1.*(pin(.1,S[:,1])+pin(.9,S[:,2])))*m).sum(1)*w).sum()/(m.sum(1)*w).sum()
def tt(a): return torch.tensor(a,dtype=torch.float32,device=dev)
def predict(net,x,bs=65536):
    net.eval(); 
    with torch.no_grad(): return torch.cat([net(x[i:i+bs]).cpu() for i in range(0,len(x),bs)])

OUT={}
# ---------- Part D and C first: they need no training
R0=6371.; la,lo_=np.radians(lat),np.radians(lon)
def dist(c): return 2*R0*np.arcsin(np.sqrt(np.sin((la-la[c])/2)**2+np.cos(la[c])*np.cos(la)*np.sin((lo_-lo_[c])/2)**2))
ev=json.load(open(glob.glob("/kaggle/input/**/events.json",recursive=True)[0])); pos={int(f):i for i,f in enumerate(fips)}
FR=lambda c,a,b:V[c,a:b]/cust[c][:,None]
nb_=[]; NEAR={}
for e in ev:
    c=pos[e["f"]]; p=int((pd.Timestamp(e["s"])-t0)//pd.Timedelta("1h"))+e["p"]
    if c not in NEAR:
        d=dist(c); q=np.argsort(d); q=q[(d[q]<=260)&(q!=c)][:60]; NEAR[c]=q
    q=NEAR[c]; b=min(p+13,T); f=FR(q,p,b).max(1); u=unknown[q,p:b].any(1)
    nb_.append([int(x) if not z else 255 for x,z in zip(np.minimum(np.ceil(f*100),100),u)])
json.dump(dict(near={int(fips[c]):[int(fips[j]) for j in q] for c,q in NEAR.items()},hit=nb_,key=[[e["f"],e["s"]] for e in ev]),open("neighbours.json","w"),separators=(",",":")); log("neighbours",len(nb_))
# surroundings of the practice storms, hour by hour
rp=json.load(open(glob.glob("/kaggle/input/**/replays.json",recursive=True)[0])); rn=[]
for r in rp:
    c=pos[r["fips"]]; a=int((pd.Timestamp(r["start"])-t0)//pd.Timedelta("1h")); n=min(len(r["v"]),240); d=dist(c); q=np.where(d<=200)[0]
    AR=np.minimum(np.ceil(FR(q,a,a+n)*100),100).astype(int); AR[unknown[q,a:a+n]]=-1; rn.append(dict(id=r["id"],start=r["start"],fips=[int(fips[j]) for j in q],out=AR.tolist()))
json.dump(rn,open("surroundings.json","w"),separators=(",",":")); log("surroundings")
# warnings: first hour of a warning after a day without one of that kind
STAY=[0,4,8,12,24,48,72]; rows=[]
for b,wn in enumerate(WNAMES):
    on=((W>>b)&1).astype(bool); prev=np.zeros((C,T),bool); prev[:,1:]=((wind24[:,:-1]>>b)&1).astype(bool)
    c,t=np.where(on&~prev); ok=(t>24)&(t<T-48-HMAX-2); c,t=c[ok],t[ok]
    if len(c)>400000: s_=rng.choice(len(c),400000,replace=False); c,t=c[s_],t[s_]
    pk=np.zeros(len(c),np.float32); at=t.copy(); bad=np.zeros(len(c),bool)
    for h in range(0,49):
        x=V[c,t+h]; m=x>pk; pk[m]=x[m]; at[m]=(t+h)[m]; bad|=unknown[c,t+h]
    before=V[c,t-3]; pkf=np.maximum(pk-before,0)/cust[c]   # already-out customers are not the warning's doing
    run=V[c,at].copy(); Yw=np.ones((len(c),len(STAY)),np.float32); 
    for h in range(1,73):
        run=np.minimum(run,V[c,at+h]); 
        if h in STAY: Yw[:,STAY.index(h)]=run/np.maximum(V[c,at],1)
    rows.append(pd.DataFrame(dict(w=b,c=c,t=t,yr=yr[t],st=st[c],cu=cust[c],pk=np.minimum(pkf,1),bad=bad,lag=at-t,**{f"y{h}":Yw[:,i] for i,h in enumerate(STAY)})))
WD=pd.concat(rows); WD=WD[~WD.bad]; log("warning onsets",len(WD))
def wstat(d):
    w=d.cu.to_numpy(); s=w.sum(); f=d.pk.to_numpy()
    return dict(n=len(d),lost=float((w*f).sum()/s),p1=float((w*(f>=.01)).sum()/s),p5=float((w*(f>=.05)).sum()/s),p20=float((w*(f>=.2)).sum()/s),
      dark={h:float((w*f*d[f"y{h}"].to_numpy()).sum()/s) for h in STAY}, **({"lag":float(np.average(d.lag[f>=.05],weights=w[f>=.05]))} if (f>=.05).any() else {}))
def spells(d): # separate weather systems, roughly: warnings of a kind in a state with a two-day gap between them
    n=0
    for _,g in d.groupby("st"): h=np.sort(g.t.unique()); n+=1+int((np.diff(h)>48).sum())
    return n
PRE={}
for b,wn in enumerate(WNAMES):
    d=WD[WD.w==b]; a,z=d[d.yr<=2023],d[d.yr>=2024]
    if len(a)<50: continue
    g=wstat(a); g["systems"]=spells(a); byst={}
    for s_,q in a.groupby("st"):
        n=spells(q); r=wstat(q); k=n/(n+10); byst[int(s_)]=dict(n=n,lost=k*r["lost"]+(1-k)*g["lost"],p5=k*r["p5"]+(1-k)*g["p5"],dark={h:k*r["dark"][h]+(1-k)*g["dark"][h] for h in STAY})
    chk=wstat(z) if len(z) else None
    if chk:  # did the state numbers beat the national one on 2024-25?
        zz=z.assign(ps=z.st.map(lambda s_:byst.get(int(s_),g)["lost"])); w=zz.cu*1.; chk["mae_state"]=float((w*(zz.pk-zz.ps).abs()).sum()/w.sum()); chk["mae_nat"]=float((w*(zz.pk-g["lost"]).abs()).sum()/w.sum()); chk["mse_state"]=float((w*(zz.pk-zz.ps)**2).sum()/w.sum()); chk["mse_nat"]=float((w*(zz.pk-g["lost"])**2).sum()/w.sum()); chk["systems"]=spells(z)
    PRE[wn]=dict(us=g,check=chk,states=byst); log(wn,{k:(round(v,4) if isinstance(v,float) else v) for k,v in g.items() if k!="dark"},"2024-25",None if not chk else (chk["n"],round(chk["lost"],4),round(chk["p5"],4),round(chk["mse_state"],5),round(chk["mse_nat"],5)))
json.dump(PRE,open("before.json","w"),default=float)
del WD,rows; gc.collect()

# ---------- Part A, B
FOLD=[2018,2019,2020,2021,2022,2023]; use=np.isin(Yr,FOLD)&(ti1+HMAX<edge(2024)); wt=vv**.5; wt/=wt[use].mean()
def fit(X_,Y_,M_,W_,seed=1,epochs=10,bs=4096,lr=2e-3):
    torch.manual_seed(seed); net=Net(X.shape[1]).to(dev); ema=Net(X.shape[1]).to(dev); ema.load_state_dict(net.state_dict())
    opt=torch.optim.AdamW(net.parameters(),lr=lr,weight_decay=1e-2); n=len(X_); steps=epochs*(n//bs); sch=torch.optim.lr_scheduler.OneCycleLR(opt,lr,total_steps=steps+1,pct_start=.1)
    for ep in range(epochs):
        net.train(); p=torch.randperm(n,device=X_.device)
        for i in range(n//bs):
            j=p[i*bs:(i+1)*bs]; l=loss_fn(net(drop_groups(X_[j])),Y_[j],M_[j],W_[j]); opt.zero_grad(); l.backward(); nn.utils.clip_grad_norm_(net.parameters(),1.); opt.step(); sch.step()
            with torch.no_grad():
                for a,b in zip(ema.parameters(),net.parameters()): a.lerp_(b,.002)
    return ema
frac=vv/cust[ci1]; RUN=[4,6,8,12,18,24,48,72]; RK=[list(HZ).index(r) for r in RUN]
COND=["full","no_count","no_warn","nothing","stale3","stale6","stale12","stale24"]
keepS=[]; agg={}
for y0 in FOLD:
    PR0=np.stack([Pfull*0]*len(FOLD))
    for a,yy in enumerate(FOLD): PR0[a]=np.stack([prior(K8,[q for q in FOLD if q not in (yy,y0)]),prior(K24,[q for q in FOLD if q not in (yy,y0)])],1)
    P_=PR0[np.clip(Yr,2018,2023)-2018,ci1]
    a,z=use&(Yr!=y0),use&(Yr==y0)
    # a week either side of the held-out year is dropped so no label window crosses into it
    a&=~((ti1>edge(y0)-HMAX-1)&(ti1<edge(y0+1)+24))
    XA=X[a].copy(); XA[:,9:11]=P_[a]; net=fit(tt(XA),tt(Y[a]),tt(MK[a]),tt(wt[a])); del XA
    XZ=X[z].copy(); XZ[:,9:11]=P_[z]; c,t=ci1[z],ti1[z]; yz,mz,vz,fz=Y[z],MK[z],vv[z],frac[z]; sev=(XZ[:,24]>0)|(fz>.5); trop=XZ[:,24]>0
    for cn in COND:
        ok=np.ones(len(c),bool)
        # the app never has the regional feed, and only has a trend when a count was typed twice
        if cn=="full": x=XZ
        elif cn=="no_count": x=mask_np(XZ,["count","hist","region"])
        elif cn=="no_warn": x=mask_np(XZ,["hist","region","warn"])
        elif cn=="nothing": x=mask_np(XZ,["count","hist","region","warn"])
        else:
            k=int(cn[5:]); ok=elev[c,np.maximum(t-k,0)]&(onset[c,t]<=t-k)&(t-k>24)&(onset[c,np.maximum(t-k,0)]==onset[c,t]); x=feats(c,np.maximum(t-k,24)); x[:,:11]=XZ[:,:11]; x[:,24:46]=XZ[:,24:46]; x=mask_np(x,["hist","region"])
            x0=mask_np(XZ,["hist","region"])
        def tally(name,Q,ok):
            for sl,sm in (("all",ok),("severe",ok&sev),("5%+",ok&(fz>=.05))):
                for ri,rk in zip(RUN,RK):
                    w=(vz*mz[:,rk])[sm]
                    for ru,col in (("mean",0),("high",2)):
                        for tau in (.05,.1,.2):
                            hold=Q[sm][:,col,rk]<=tau; key="|".join(map(str,(name,sl,ri,ru,tau))); g=agg.setdefault(key,np.zeros(5)); yy=yz[sm][:,rk]
                            g+=[w.sum(),(w*hold).sum(),(w*hold*yy).sum(),(w*~hold*(1-yy)).sum(),(w*(1-yy)).sum()]
        Q=predict(net,tt(x)).numpy(); tally(cn,Q,ok)
        if cn.startswith("stale"): tally("fresh_vs_"+cn,predict(net,tt(x0)).numpy(),ok)
        if cn=="full": S0=Q[sev].astype(np.float32)
        if cn=="no_count": S1=Q[sev].astype(np.float32)
    keepS.append(dict(c=c[sev],t=t[sev],yr=np.full(sev.sum(),y0),f=fz[sev],trop=trop[sev],v=vz[sev],y=yz[sev],m=mz[sev],s=S0,sn=S1))
    log("fold",y0,"train",a.sum(),"held out",z.sum(),"severe",sev.sum())
    json.dump({k:v.tolist() for k,v in agg.items()},open("conditions.json","w"))
D={k:np.concatenate([d[k] for d in keepS]) for k in keepS[0]}; D["fips"]=fips[D["c"]]; D["st"]=st[D["c"]]
np.savez_compressed("severe.npz",**D)
# and the shipped network on 2024-25 severe moments, for comparison only: the rule came from looking at these
sh=np.load(glob.glob("/kaggle/input/**/weights.npz",recursive=True)[0]); net=Net(X.shape[1]).to(dev); net.load_state_dict({k:torch.tensor(sh[k]) for k in sh.files})
q=te&((X[:,24]>0)|(frac>.5)); 
np.savez_compressed("severe_test.npz",c=ci1[q],t=ti1[q],yr=Yr[q],f=frac[q],trop=X[q][:,24]>0,v=vv[q],y=Y[q],m=MK[q],s=predict(net,tt(X[q])).numpy(),sn=predict(net,tt(mask_np(X[q],["count","hist","region"]))).numpy(),fips=fips[ci1[q]],st=st[ci1[q]])
log("done")
