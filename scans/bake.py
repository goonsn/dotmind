# bake.py: real organs -> dots. Each dot: place, way it faces, how open it lies (0 deep in a fold .. 1 free), how sharp the edge is there, which part.
import zipfile, collections, numpy as np
from scipy.spatial import cKDTree
Z=zipfile.ZipFile("bp3d/partof_BP3D_4.0_obj_99.zip"); FILES={i.filename.rsplit("/",1)[-1][:-4]:i.filename for i in Z.infolist() if i.filename.endswith(".obj")}
M=collections.defaultdict(list)
for l in open("bp3d/partof_element_parts.txt",encoding="utf8").read().splitlines()[1:]:
    a,b,c=l.split("\t"); M[b].append(c)
EXTRA={}
def obj(f):
    if f in EXTRA: return EXTRA[f]
    v=[];t=[]
    for l in Z.read(FILES[f]).decode("ascii","ignore").splitlines():
        if l.startswith("v "): v.append([float(x) for x in l.split()[1:4]])
        elif l.startswith("f "):
            q=[int(x.split("/")[0])-1 for x in l.split()[1:]]
            for k in range(1,len(q)-1): t.append((q[0],q[k],q[k+1]))
    v=np.array(v); t=np.array(t); 
    # Same places become one vertex, so the light runs smoothly over the skin.
    _,first,inv=np.unique(np.round(v,3),axis=0,return_index=True,return_inverse=True); inv=inv.ravel(); return v[first],inv[t]
def ids(names): 
    out=[]
    for n in names: out+= M[n] if n in M else [n]
    return list(dict.fromkeys(out))
def sample(fs,many,rng):
    P=[];N=[];A=[]
    ms=[obj(f) for f in fs]
    for v,t in ms:
        c=np.cross(v[t[:,1]]-v[t[:,0]],v[t[:,2]]-v[t[:,0]]); A.append(np.linalg.norm(c,axis=1)/2)
    tot=sum(a.sum() for a in A)
    for (v,t),a in zip(ms,A):
        c=np.cross(v[t[:,1]]-v[t[:,0]],v[t[:,2]]-v[t[:,0]]); vn=np.zeros_like(v)
        for k in range(3): np.add.at(vn,t[:,k],c)
        vn/=np.linalg.norm(vn,axis=1,keepdims=True)+1e-12
        n=max(8,int(many*a.sum()/tot)); i=rng.choice(len(t),n,p=a/a.sum()); r=rng.random((n,2)); s=np.sqrt(r[:,0]); w=np.stack([1-s,s*(1-r[:,1]),s*r[:,1]],1)
        P.append((v[t[i]]*w[:,:,None]).sum(1)); q=(vn[t[i]]*w[:,:,None]).sum(1); N.append(q/(np.linalg.norm(q,axis=1,keepdims=True)+1e-12))
    return np.concatenate(P),np.concatenate(N)
def openness(P,N,over=None,dirs=90,res=230):
    """The share of the sky a dot sees. Looks at everything from many sides and notes who is in front."""
    B=P if over is None else over; k=np.arange(dirs)+.5; ph=np.arccos(1-2*k/dirs); th=np.pi*(1+5**.5)*k
    D=np.stack([np.cos(th)*np.sin(ph),np.sin(th)*np.sin(ph),np.cos(ph)],1); size=max(np.ptp(B,axis=0)); see=np.zeros(len(P)); wsum=np.zeros(len(P))
    for d in D:
        u=np.cross(d,[0,0,1] if abs(d[2])<.9 else [0,1,0]); u/=np.linalg.norm(u); w=np.cross(d,u); c=size/res; lo=np.array([(B@u).min(),(B@w).min()])-c
        g=np.full((res*2+8)**2,-1e9); W=res*2+8; ij=((np.stack([B@u,B@w],1)-lo)/c).astype(int); np.maximum.at(g,ij[:,0]*W+ij[:,1],B@d)
        p=((np.stack([P@u,P@w],1)-lo)/c).astype(int); ok=((p>=0)&(p<W)).all(1); p=np.clip(p,0,W-1); vis=((P@d)>=g[p[:,0]*W+p[:,1]]-c*2.2)|~ok
        f=np.maximum(0,N@d); see+=f*vis; wsum+=f
    return see/(wsum+1e-9)
def edges(P,N,r):
    """Above 0 on ridges, below 0 in grooves."""
    t=cKDTree(P); d,i=t.query(P,k=24); w=np.exp(-(d/r)**2); m=(P[i]*w[:,:,None]).sum(1)/w.sum(1,keepdims=True); return ((P-m)*N).sum(1)/r
def thin(P,want,many,rng,rate):
    """Picks `many` evenly spread dots, closer together where `rate` is high."""
    o=np.argsort(rng.random(len(P))/rate); t=cKDTree(P); best=None; r=t.query(P[o[:4000]],k=2)[0][:,1].mean()*np.sqrt(len(P)/many)*1.5
    for _ in range(7):
        free=np.ones(len(P),bool); keep=[]; rr=r/np.sqrt(rate)
        for i in o:
            if free[i]:
                keep.append(i)
                free[t.query_ball_point(P[i],rr[i])]=False
                if len(keep)>many*1.6: break
        best=keep
        if abs(len(keep)/many-1)<.03: break
        r*=np.sqrt(len(keep)/many)
    return np.array(best[:int(many*1.03)])
