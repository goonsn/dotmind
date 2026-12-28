# Where a shape was cut out of the body it would end at a hard edge. This lets the dots thin out and go dark towards such a cut.
# `python soften.py <folder of the .bin files> heart foot`, after baking. A file that was done before is left alone.
import sys, numpy as np
from scipy.spatial import cKDTree
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
# Per cut: which dots lie on its rim (by place and layer) and how far along the surface the fade reaches.
CUTS=dict(
    foot=[(lambda p,l: (l==1)&(p[:,1]>p[:,1].max()-.02),.62)],
    hand=[(lambda p,l: (l==1)&(p[:,1]<p[:,1].min()+.02),.56)],
    heart=[(lambda p,l: (l==1)&(p[:,0]<-.3)&(p[:,1]>.92),.5),(lambda p,l: (l==1)&(p[:,2]<-.55)&(p[:,1]<.56)&(p[:,1]>.5),.85),(lambda p,l: (l==0)&(p[:,0]<-.33)&(p[:,1]<-.885),.42),(lambda p,l: (l==1)&(abs(p[:,2]-.05)<.02)&(p[:,1]>.36)&(p[:,0]>-.13)&(p[:,0]<.33),.3)],
    kidneys=[(lambda p,l: (l==1)&(p[:,1]>1.03),.42),(lambda p,l: (l==1)&(p[:,1]<0)&(abs(p[:,0])<.15),.4)],
    stomach=[(lambda p,l: (l==1)&(p[:,1]>1.03),.72),(lambda p,l: (l==0)&(p[:,0]>-.04)&(p[:,0]<.13)&(p[:,1]<-.66)&(p[:,1]>-.76),.34)],
    gut=[(lambda p,l: p[:,1]<-1.0,.42),(lambda p,l: (p[:,1]>.9)&(p[:,0]>-.09)&(p[:,0]<0),.3)],
    airways=[(lambda p,l: p[:,1]>p[:,1].max()-.02,.6)],
    lungs=[(lambda p,l: p[:,1]>p[:,1].max()-.02,.42)],
)
def ease(t): t=np.clip(t,0,1); return t*t*(3-2*t)
def left(k,p,lay):
    """How much of every dot is left: 0 at a cut, 1 away from it. Distances follow the surface, so what merely lies close by stays whole."""
    f=np.ones(len(p)); d,i=cKDTree(p).query(p,k=9); a=np.repeat(np.arange(len(p)),8); b=i[:,1:].ravel(); w=d[:,1:].ravel(); ok=(lay[a]==lay[b])&(w<.05)
    g=coo_matrix((w[ok]+1e-6,(a[ok],b[ok])),shape=(len(p),)*2).tocsr()
    for rim,reach in CUTS[k]:
        s=np.flatnonzero(rim(p,lay)); assert len(s)>5,(k,len(s)); f=np.minimum(f,ease(dijkstra(g,False,s,min_only=True,limit=reach*1.05)/reach))
    return f
def soften(folder,k):
    name=f"{folder}/{k}.bin"; b=open(name,"rb").read(); n,_,cv,ct,w,done=np.frombuffer(b,"<u4",6)
    if done: print(k,"was done before"); return
    at=24; got=[]
    for kind,many,each in (("<i2",n,3),("<i2",n,1),("<i2",cv,3),("<u2",ct,3),("<i2",w,10),("i1",n,3),("u1",n,1),("u1",n,1)):
        x=np.frombuffer(b,kind,int(many)*each,at).reshape(-1,each); at+=x.nbytes; got.append(x)
    assert at==len(b),(at,len(b)); pos,along,corner,tri,way,face,tone,layer=got; p=pos/16000; lay=layer[:,0]; f=left(k,p,lay)
    keep=np.random.default_rng(7).random(n)<.06+.94*f**.8; keep&=f>.012; tone=np.round(tone*f[:,None]).astype("u1")
    # What hides the far side stops where the dots are nearly gone.
    if ct: mid=corner[tri].mean(1)/16000; _,near=cKDTree(p).query(mid); tri=tri[f[near]>.3]
    out=[np.array([keep.sum(),(lay[keep]==2).sum(),cv,len(tri),w,1],"<u4"),pos[keep],along[keep],corner,tri,way,face[keep],tone[keep],layer[keep]]
    open(name,"wb").write(b"".join(x.tobytes() for x in out)); print(k,"dots",n,"to",keep.sum(),"fading",(f<1).sum(),"solid",ct,"to",len(tri))
if __name__=="__main__":
    for k in sys.argv[2:] or CUTS: soften(sys.argv[1],k)
