"""Keeps the surface that hides the far side of a shape under its dots.
Where that surface is coarse, its flat pieces stick out through a bone and cut black holes in it. Here it is made finer, laid just below the dots,
and left out where there is nothing under it.   python scans/tuck.py web/public/scans [--look] [names]
"""
import sys,os
import numpy as np
from scipy.spatial import cKDTree
DEEP={"backbone":.007,"skeleton":.0055,"skull":.008,"hand":.008,"foot":.008}
def load(name):
    b=open(name,"rb").read(); n,nerves,cv,ct,w,sp=np.frombuffer(b,"<u4",6); at=24; got=[]
    for kind,many,by in [("<i2",n*3,3),("<i2",n,1),("<i2",cv*3,3),("<u2",ct*3,3),("<i2",w*6,6),("<i2",w*2,2),("<i2",w*2,2),("i1",n*3,3),("u1",n,1),("u1",n,1)]:
        a=np.frombuffer(b,kind,int(many),at); at+=a.nbytes; got.append(a.reshape(-1,by))
    assert at==len(b),(at,len(b)); return [n,nerves,cv,ct,w,sp],got
unit=lambda v: v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-9)
def grains(v,t,gap):
    """Points spread over the pieces, with the way each piece faces."""
    a,b,c=v[t[:,0]],v[t[:,1]],v[t[:,2]]; x=np.cross(b-a,c-a); area=np.linalg.norm(x,axis=1)/2; rng=np.random.default_rng(1)
    i=np.repeat(np.arange(len(t)),np.ceil(area/gap**2).astype(int)+1); r,s=rng.random((2,len(i))); f=r+s>1; r[f],s[f]=1-r[f],1-s[f]
    return a[i]+(b-a)[i]*r[:,None]+(c-a)[i]*s[:,None],unit(x)[i],i
def buried(p,face,v,t,reach=.04):
    """Which dots have a piece of the surface right in front of them, and which pieces do that."""
    if not len(t): return np.zeros(len(p),bool),np.zeros(0,int)
    q,qn,i=grains(v,t,.005); tree=cKDTree(q); hid=np.zeros(len(p),bool); bad=[]
    for up in np.arange(.003,reach,.005):
        d,j=tree.query(p+face*up,distance_upper_bound=.0045,workers=-1); ok=np.isfinite(d); jj=np.where(ok,j,0); ok&=(qn[jj]*face).sum(1)>.25; hid|=ok; bad.append(i[jj[ok]])
    return hid,np.concatenate(bad)
def finer(v,t,most):
    for _ in range(5):
        e=np.sort(np.concatenate([t[:,[0,1]],t[:,[1,2]],t[:,[2,0]]]),1); long=np.linalg.norm(v[e[:,0]]-v[e[:,1]],axis=1)>most
        if not long.any(): break
        u,back=np.unique(e,axis=0,return_inverse=True); back=back.reshape(-1); cut=np.zeros(len(u),bool); cut[back[long]]=True
        num=np.full(len(u),-1); num[cut]=len(v)+np.arange(cut.sum()); v=np.concatenate([v,(v[u[cut,0]]+v[u[cut,1]])/2]); m=num[back].reshape(3,-1).T; out=[]
        for (a,b,c),(x,y,z) in zip(t,m):
            k=(x>=0)+(y>=0)+(z>=0)
            if k==0: out.append((a,b,c)); continue
            if k==3: out+=[(a,x,z),(x,b,y),(z,y,c),(x,y,z)]; continue
            while x<0 or (k==2 and z>=0 and y<0): a,b,c,x,y,z=b,c,a,y,z,x
            if k==1: out+=[(a,x,c),(x,b,c)]
            elif y>=0: out+=[(x,b,y),(a,x,y),(a,y,c)]
            else: out+=[(a,x,z),(x,b,z),(b,c,z)]
        t=np.array(out)
    return v,t
def tuck(k,p,face,v,t):
    deep=DEEP[k]; v,t=finer(v,t,.03); x=np.cross(v[t[:,1]]-v[t[:,0]],v[t[:,2]]-v[t[:,0]]); n=np.zeros_like(v)
    for c in range(3): np.add.at(n,t[:,c],x)
    n=unit(n); tree=cKDTree(p); d,j=tree.query(v,24,workers=-1); fit=((face[j]*n[:,None]).sum(2)>.35)*np.exp(-(d/.014)**2); far=np.where(fit>0,d,9).min(1); w=fit/np.maximum(fit.sum(1,keepdims=True),1e-12)
    mid=(p[j]*w[...,None]).sum(1); up=unit((face[j]*w[...,None]).sum(1)); good=(far<.022)&(fit.sum(1)>1e-3)
    v=np.where(good[:,None],v-((v-mid)*up).sum(1,keepdims=True)*up-up*deep,v); t=t[good[t].all(1)]
    for _ in range(4):
        hid,bad=buried(p,face,v,t)
        if not len(bad): break
        t=np.delete(t,np.unique(bad),0)
    used,t=np.unique(t,return_inverse=True); return v[used],t.reshape(-1,3)
if __name__=="__main__":
    folder,names=sys.argv[1],[a for a in sys.argv[2:] if a[0]!="-"] or list(DEEP)
    for k in names:
        name=f"{folder}/{k}.bin"; head,got=load(name); p,face,v,t=got[0]/16000,unit(got[7]/127),got[2]/16000,got[3].astype(int)
        print(k,"pieces",len(t),"buried dots",f"{buried(p,face,v,t)[0].mean()*100:.1f}%",flush=True)
        if "--look" in sys.argv: continue
        v,t=tuck(k,p,face,v,t); print("  now",len(t),"corners",len(v),"buried",f"{buried(p,face,v,t)[0].mean()*100:.1f}%",flush=True); assert len(v)<65536
        head[2],head[3]=len(v),len(t); got[2],got[3]=np.round(v*16000).astype("<i2"),t.astype("<u2"); open(name,"wb").write(np.array(head,"<u4").tobytes()+b"".join(a.tobytes() for a in got))
