"""Writes into the skeleton and the eye which bone, or the ball, every dot and every corner of the hiding surface belongs to, so each can turn on its own.
One number each, at the end of the file: first the dots, then the corners. 255 is what always stays still. The numbers are the ones in web/src/brain/limbs.ts.
Run it last, from the folder that holds bp3d and shaped.py:   python bones.py organs.py ../web/public/scans
"""
import sys
import numpy as np
from scipy.spatial import cKDTree
TOOLS,OUT=sys.argv[1:3]
exec(open(TOOLS).read().split("\nSHAPES=")[0])
def load(name):
    b=open(f"{OUT}/{name}.bin","rb").read(); n,_,cv,ct,w,_=np.frombuffer(b,"<u4",6); n,cv,ct,w=int(n),int(cv),int(ct),int(w); P=np.frombuffer(b,"<i2",n*3,24).reshape(-1,3)/16000; at=24+n*8
    C=np.frombuffer(b,"<i2",cv*3,at).reshape(-1,3)/16000; at+=cv*6; T=np.frombuffer(b,"<u2",ct*3,at).reshape(-1,3); at+=ct*6+w*20
    return b[:at+n*5],P,C,T,np.frombuffer(b,"u1",n,at+n*4)
def save(name,b,dots,corners): open(f"{OUT}/{name}.bin","wb").write(b+dots.astype("u1").tobytes()+corners.astype("u1").tobytes()); print(name,np.unique(dots,return_counts=True),np.unique(corners,return_counts=True))
def points(names): return np.concatenate([np.concatenate([v[np.unique(t)],v[t].mean(1)]) for v,t in grab(names)])

b,P,C,T,L=load("eye"); dots=np.full(len(P),255); dots[:76832]=0; at=np.array([.00224,0,.62525]); away=np.linalg.norm(C[T].mean(1)-at,axis=1); corners=np.full(len(C),255); ball=np.unique(T[:49815//3]); rest=np.unique(T[49815//3:]); assert not len(np.intersect1d(ball,rest)),"the ball and the muscles share corners"
corners[ball]=0; save("eye",b,dots,corners)

b,P,C,T,L=load("skeleton"); MMS=lambda p: p*696.632612+[.252327,782.89505,109.0215]; Q,K=MMS(P),MMS(C)
BONE=[("humerus",),("ulna",),("scapula","clavicle"),("femur",),("patella",),("tibia","fibula"),("hip bone",)]; NUMBER=[0,1,255,3,4,5,255]
dots=np.full(len(P),255); dots[L==1]=14
for l,i,base in ((5,2,0),(6,2,7),(7,1,0),(8,1,7),(9,6,0),(10,6,7)): dots[L==l]=base+i
trees={}
for side,base in (("left",0),("right",7)):
    sign=1 if base==0 else -1
    for layer,pick in ((3,(0,1,2)),(4,(3,4,5,6))):
        far=[]
        for k in pick:
            trees[side,k]=cKDTree(points([f"{side} {x}" for x in BONE[k]])); far.append(trees[side,k])
        I=np.flatnonzero((L==layer)&(Q[:,0]*sign>0)); near=np.argmin([t.query(Q[I])[0] for t in far],0); num=np.array([NUMBER[k]+(base if NUMBER[k]<255 else 0) for k in pick]); dots[I]=num[near]
# A loose piece of the hiding surface belongs to the bone most of its corners are nearest to.
from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
_,piece=connected_components(coo_matrix((np.ones(len(T)*2),(np.r_[T[:,0],T[:,1]],np.r_[T[:,1],T[:,2]])),(len(C),)*2),False); near=dots[cKDTree(Q).query(K)[1]]; corners=np.zeros(len(C),int); mixed=0
for j in range(piece.max()+1):
    m=piece==j; c=np.bincount(near[m],minlength=256); corners[m]=c.argmax(); mixed+=len(near[m])-c.max()
print("corners that went with the rest of their piece:",mixed); save("skeleton",b,dots,corners)
def ball(p):
    """The middle of the ball that fits some points."""
    s=np.linalg.lstsq(np.c_[2*p,np.ones(len(p))],(p**2).sum(1),rcond=None)[0]; return s[:3],np.sqrt(s[3]+(s[:3]**2).sum())
v=points(["left humerus"]); top_=v[v[:,1]>v[:,1].max()-34]; print("humerus head",ball(top_[top_[:,0]<np.median(top_[:,0])]),"low end",v[v[:,1]<v[:,1].min()+16].mean(0),v.min(0),v.max(0))
v=points(["left femur"]); h=v[(v[:,1]>v[:,1].max()-45)]; h=h[h[:,0]<h[:,0].min()+30]; print("femur head",ball(h),"low end",v[v[:,1]<v[:,1].min()+30].mean(0),v.min(0),v.max(0))
for n in ("left patella","left tibia","left ulna","left radius","atlas","left foot","left hand"):
    v=points([n]); print(n,v.min(0).round(),v.max(0).round(),v.mean(0).round())
