"""Kaggle kernel, step 2: hourly matrices -> labelled outage moments -> hazard network + baselines -> exports.

Target. For a county with v(t) customers out at time t, the people still out at t+h are a subset of the people
out at every moment in between, so   still_out(t+h) <= min_{t<=s<=t+h} v(s).
y(t,h) = running_min / v(t) is therefore an upper bound on the share of today's outage that is still dark h hours on.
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
Xtr,Ytr,Mtr=tt(X[tr]),tt(Y[tr]),tt(MK[tr]); Xva,Yva,Mva,Wva=tt(X[va]),tt(Y[va]),tt(MK[va]),tt(vv[va]/vv[va].mean())
def predict(net,x,bs=65536):
    net.eval(); 
    with torch.no_grad(): return torch.cat([net(x[i:i+bs]) for i in range(0,len(x),bs)])
def train(seed,epochs=14,bs=4096,lr=2e-3):
    torch.manual_seed(seed); net=Net(X.shape[1]).to(dev); ema=Net(X.shape[1]).to(dev); ema.load_state_dict(net.state_dict())
    opt=torch.optim.AdamW(net.parameters(),lr=lr,weight_decay=1e-2); n=len(Xtr); steps=epochs*(n//bs); sch=torch.optim.lr_scheduler.OneCycleLR(opt,lr,total_steps=steps+1,pct_start=.1); best=(9,None)
    for ep in range(epochs):
        net.train(); p=torch.randperm(n,device=dev)
        for i in range(n//bs):
            j=p[i*bs:(i+1)*bs]; l=loss_fn(net(drop_groups(Xtr[j])),Ytr[j],Mtr[j],Wtr[j]); opt.zero_grad(); l.backward(); nn.utils.clip_grad_norm_(net.parameters(),1.); opt.step(); sch.step()
            with torch.no_grad():
                for a,b in zip(ema.parameters(),net.parameters()): a.lerp_(b,.002)
        vl=loss_fn(predict(ema,Xva),Yva,Mva,Wva).item(); log("ep",ep,"train",round(l.item(),4),"val",round(vl,4))
        if vl<best[0]: best=(vl,{k:v.detach().clone() for k,v in ema.state_dict().items()})
    ema.load_state_dict(best[1]); return ema,best[0]
# how strongly to favour moments with many people out: chosen on 2023, weighting every customer equally
cand={}
for pw in (.5,.75):
    wt=vv**pw; wt/=wt[tr].mean(); Wtr=tt(wt[tr]); cand[pw]=train(1); log("weight power",pw,"val customer loss",round(cand[pw][1],4))
best_pw=min(cand,key=lambda q:cand[q][1]); net,vl=cand[best_pw]; wt=vv**best_pw; wt/=wt[tr].mean()
log("params",sum(p.numel() for p in net.parameters()))

# ---------- baselines (fit on train only)
def wmean(y,m,w): return (y*m*w[:,None]).sum(0)/(m*w[:,None]).sum(0)
B={}
clim=wmean(Y[tr],MK[tr],wt[tr]); B["Average curve (climatology)"]=np.repeat(clim[None],te.sum(),0)
# lookup table: hours since onset x size of outage x worst active warning
def key(x):
    h=np.digitize(np.expm1(x[:,0]),[1,3,6,12,24,48]); f=np.digitize(x[:,12]-2,[-2.5,-2,-1.5,-1,-.5]); w=np.where(x[:,24]>0,3,np.where((x[:,25]+x[:,29]+x[:,30])>0,2,np.where(x[:,26]+x[:,27]+x[:,28]>0,1,0)))
    return (h*6+f)*4+w
kt=key(X[tr]); den=np.stack([np.bincount(kt,MK[tr][:,k]*wt[tr],7*6*4) for k in range(K)],1); num=np.stack([np.bincount(kt,Y[tr][:,k]*MK[tr][:,k]*wt[tr],7*6*4) for k in range(K)],1)
tab=(num+200*clim)/(den+200); B["Lookup table (age x size x warning)"]=tab[key(X[te])]
import lightgbm as lgb
gb=np.zeros((te.sum(),K),np.float32); sub=np.where(tr)[0]; 
if len(sub)>700000: sub=rng.choice(sub,700000,replace=False)
for k in range(K):
    a=sub[MK[sub,k]>0]; b=np.where(va&(MK[:,k]>0))[0]
    m=lgb.train(dict(objective="cross_entropy",learning_rate=.08,num_leaves=63,min_data_in_leaf=200,feature_fraction=.7,verbose=-1,num_threads=4),lgb.Dataset(X[a],Y[a,k],weight=wt[a]),400,valid_sets=[lgb.Dataset(X[b],Y[b,k],weight=wt[b])],callbacks=[lgb.early_stopping(30,verbose=False)])
    gb[:,k]=m.predict(X[te])
B["LightGBM, one model per horizon"]=np.minimum.accumulate(gb,1); log("lgb done")
Xte=X[te]; Pte=predict(net,tt(Xte)).cpu().numpy(); B["Tideover network"]=Pte[:,0]
for nm,off in {"no warnings":["warn"],"no regional feed":["region"],"no history, no region":["hist","region"],"count only (no history, region, warnings)":["hist","region","warn"],"nothing but place, clock and warnings":["count","hist","region"],"nothing but place and clock":["count","hist","region","warn"]}.items():
    B["Tideover network, "+nm]=predict(net,tt(mask_np(Xte,off))).cpu().numpy()[:,0]
Yt,Mt,vt,onet=Y[te],MK[te],vv[te],isone[te]
def score(P,w):
    P=np.clip(P,1e-4,1-1e-4); W_=Mt*w[:,None]
    ll=-(Yt*np.log(P)+(1-Yt)*np.log(1-P)); br=(P-Yt)**2; ae=np.abs(P-Yt); br_irr=Yt*(1-Yt)  # household Brier = (P-y)^2 + y(1-y)
    hh=lambda a:(a*W_).sum(0)/W_.sum(0)
    return dict(logloss=float(hh(ll).mean()),mse=float(hh(br).mean()),mae=float(hh(ae).mean()),brier_household=float(hh(br+br_irr).mean()),mae_by_h=[round(float(x),4) for x in hh(ae)],bias_by_h=[round(float(x),4) for x in hh(P-Yt)])
RES={"horizons":HZ.tolist(),"n":{"train":int(tr.sum()),"val":int(va.sum()),"test":int(te.sum()),"test_events":int(len(np.unique(evk[te]))),"train_events":int(len(np.unique(evk[tr]))),"test_counties":int(len(np.unique(ci1[te])))},"stats":stats,
 "models":{k:{"customer_weighted":score(p,vt),"per_event":score(p[:],onet.astype(np.float32))} for k,p in B.items()}}
for k,v in RES["models"].items(): log(k,{a:round(b,4) for a,b in v["customer_weighted"].items() if not a.endswith("_h")},{a:round(b,4) for a,b in v["per_event"].items() if not a.endswith("_h")})
# calibration
cal=[]
for h in (4,8,24,72):
    k=list(HZ).index(h); p=Pte[:,0,k]; q=np.clip((p*10).astype(int),0,9)
    for wn,w in (("customer",vt),("event",onet*1.)):
        w=w*Mt[:,k]; cal.append(dict(h=h,weight=wn,bins=[dict(p=float((p*w)[q==b].sum()/w[q==b].sum()),y=float((Yt[:,k]*w)[q==b].sum()/w[q==b].sum()),n=int((w[q==b]>0).sum())) for b in range(10) if w[q==b].sum()>0]))
RES["calibration"]=cal
RES["band"]={wn:[round(float((((Yt<=Pte[:,2]+1e-3)&(Yt>=Pte[:,1]-1e-3))*Mt*w[:,None]).sum(0)[k]/(Mt*w[:,None]).sum(0)[k]),3) for k in range(K)] for wn,w in (("customer",vt),("event",onet*1.))}
RES["above_q90"]={wn:[round(float(((Yt>Pte[:,2]+1e-3)*Mt*w[:,None]).sum(0)[k]/(Mt*w[:,None]).sum(0)[k]),3) for k in range(K)] for wn,w in (("customer",vt),("event",onet*1.))}
# decision test: battery lasts R hours, tell household to stay if P(still out at R) <= 20%
dec=[]
for Rr in (4,8,12,24,48):
    k=list(HZ).index(Rr)
    for nm in ("Average curve (climatology)","Lookup table (age x size x warning)","LightGBM, one model per horizon","Tideover network"):
        for tau in (.1,.2,.3):
            stay=B[nm][:,k]<=tau; w=vt*Mt[:,k]; y=Yt[:,k]
            dec.append(dict(runway=Rr,model=nm,tau=tau,stay_share=float((w*stay).sum()/w.sum()),dark_if_stay=float((w*stay*y).sum()/max((w*stay).sum(),1e-9)),left_needlessly=float((w*~stay*(1-y)).sum()/w.sum())))
RES["decision"]=dec; RES["weight_power"]={str(k):v[1] for k,v in cand.items()}
# does it hold up when it matters most? moments with at least a fifth / half of the county out
fr=vt/cust[ci1[te]]; tw=Xte[:,35]>0; RES["severe"]={}
for nm,q in {"5 to 20%":(fr>=.05)&(fr<.2),"20 to 50%":(fr>=.2)&(fr<.5),"over 50%":fr>=.5,"hurricane or tropical storm warning in past day, 5%+":tw&(fr>=.05)}.items():
    RES["severe"][nm]=dict(n=int(q.sum()),events=int(len(np.unique(evk[te][q]))),**{mn:{str(h):dict(p=float((B[mn][q][:,k]*vt[q]*Mt[q][:,k]).sum()/(vt[q]*Mt[q][:,k]).sum()),y=float((Yt[q][:,k]*vt[q]*Mt[q][:,k]).sum()/(vt[q]*Mt[q][:,k]).sum()),mae=float((np.abs(B[mn][q][:,k]-Yt[q][:,k])*vt[q]*Mt[q][:,k]).sum()/(vt[q]*Mt[q][:,k]).sum())) for k,h in ((5,8),(8,24),(11,72))} for mn in ("LightGBM, one model per horizon","Tideover network")})
    log(nm,RES["severe"][nm])
ys={}
for y in TEST:
    m=Yr[te]==y; ys[y]={k:round(float((np.abs(p-Yt)*Mt*vt[:,None])[m].sum()/(Mt*vt[:,None])[m].sum()),4) for k,p in B.items() if "," not in k or "LightGBM" in k}
RES["mae_by_test_year"]=ys
json.dump(RES,open("metrics.json","w"),indent=1,default=float)

# ---------- exports for the app
torch.save(net.state_dict(),"net.pt")
sd={k:v.cpu().numpy().astype(np.float32) for k,v in net.state_dict().items()}
np.savez("weights.npz",**sd); torch.onnx.export(net.cpu().eval(),torch.zeros(1,X.shape[1]),"tideover.onnx",input_names=["x"],output_names=["S"],dynamic_axes={"x":{0:"n"},"S":{0:"n"}},dynamo=False) if True else None
pi=rng.choice(np.where(te)[0],40,replace=False); json.dump(dict(feat=FEAT,x=X[pi].tolist(),s=predict(net,torch.tensor(X[pi])).numpy().tolist()),open("parity.json","w"))
json.dump(dict(features=FEAT,horizons=HZ.tolist(),hidden=160,warn=WNAMES),open("model_meta.json","w"))
bgl=np.median(V[:,-2160:],1)
pd.DataFrame(dict(fips=fips,customers=cust.astype(int),lat=lat.round(3),lon=lon.round(3),prior8=Pfull[:,0].round(4),prior24=Pfull[:,1].round(4),bg=bgl.round(0))).to_csv("county_static.csv",index=False)
# event catalogue: worst outages per county, whole period
EV=[]; allk=ci.astype(np.int64)*10**6+onset[ci,ti]
df=pd.DataFrame(dict(c=ci,t=ti,k=allk,v=V[ci,ti])); g=df.sort_values("v",ascending=False).drop_duplicates("k"); g=g.assign(ch=g.v)
def series(c,a,b): return [int(x) for x in np.round(V[c,a:b])]
stat=[]
for c,d in g.groupby("c"):
    yrs=8
    y,m=labels(d.c.to_numpy(),d.t.to_numpy())
    d=d.reset_index(drop=True); med=np.array([np.interp(.5,yy[::-1],HZ[::-1]) if yy[-1]<.5 else 168 for yy in np.c_[np.ones(len(y)),y][:,1:]])
    big=d.v>=0.02*cust[c]
    stat.append((int(fips[c]),len(d),int(big.sum()),round(float(np.average(y[:,K8],weights=d.v)),3),round(float(np.average(y[:,K24],weights=d.v)),3),int(d.v.max())))
    # score = customer-hours over the week after peak; keep 10 worst
    ch=np.array([V[c,t:t+168].sum() for t in d.t]); top=np.argsort(-ch); used=[]
    for i in top:
        t=int(d.t[i])
        if any(abs(t-u)<168 for u in used): continue
        if unknown[c,t:t+72].mean()>.2: continue
        used.append(t); a=max(int(onset[c,t])-2,t-24,0); s=V[c,t:t+169]; lowt=np.where(s<=max(.03*s[0],20))[0]; e=int(min(t+(lowt[0] if len(lowt) else 168)+3,T))
        ww=int(np.bitwise_or.reduce(W[c,max(a-6,0):t+6]))
        EV.append(dict(f=int(fips[c]),s=str((t0+pd.Timedelta(hours=a)).strftime("%Y-%m-%dT%H")),p=t-a,w=ww,v=series(c,a,e)))
        if len(used)>=10: break
json.dump(EV,open("events.json","w"),separators=(",",":")); log("events",len(EV))
pd.DataFrame(stat,columns=["fips","n_events","n_big","still8","still24","max_out"]).to_csv("county_stats.csv",index=False)
# replays: hour-by-hour features and forecasts for held-out storms
RP=[("beryl",48201,"2024-07-08T06","2024-07-18T12"),("derecho",48201,"2024-05-16T20","2024-05-23T12"),("helene",45045,"2024-09-27T02","2024-10-08T12"),("helene_ga",13245,"2024-09-27T04","2024-10-08T12"),
 ("milton",12057,"2024-10-09T18","2024-10-18T12"),("bomb",53033,"2024-11-20T00","2024-11-27T12"),("michigan_ice",26137,"2025-03-29T18","2025-04-10T12"),("stlouis",29510,"2025-05-16T18","2025-05-24T12"),("milton_pin",12103,"2024-10-09T18","2024-10-18T12")]
out=[]; pos={int(f):i for i,f in enumerate(fips)}
for name,f,a,b in RP:
    c=pos[f]; a=int((pd.Timestamp(a)-t0)//pd.Timedelta("1h")); b=int((pd.Timestamp(b)-t0)//pd.Timedelta("1h")); hrs=np.arange(a,min(b,T-HMAX-2)); cc=np.full(len(hrs),c); x=feats(cc,hrs); y,m=labels(cc,hrs)
    s=predict(net,torch.tensor(x)).numpy()
    out.append(dict(id=name,fips=f,start=str((t0+pd.Timedelta(hours=a)).strftime("%Y-%m-%dT%H")),v=series(c,a,int(hrs[-1])+HMAX),x=np.round(x,4).tolist(),y=np.round(y,3).tolist(),s=np.round(s[:,0],4).tolist(),w=[int(q) for q in W[c,hrs]],elev=[bool(q) for q in elev[c,hrs]],unknown=int(unknown[c,a:b].sum())))
    log(name,"peak",V[c,a:b].max(),"unknown",unknown[c,a:b].sum(),"mae",np.abs(s[:,0]-y)[elev[c,hrs]].mean().round(3))
json.dump(out,open("replays.json","w"),separators=(",",":"))
log("done")
