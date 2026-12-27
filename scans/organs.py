# Organs and bones from BodyParts3D, put together from many real parts and turned into dots the same way as the thyroid.
# `python organs.py heart kidneys`, from the folder that holds bp3d.
exec(open("shaped.py").read().split("\nif __name__")[0])
def grab(names,skip=()):
    """The real parts, turned so that y is up and z is the front, in millimetres."""
    out=[]; no=set(ids(list(skip)))
    for f in ids(names):
        if f in no or f not in FILES: continue
        v,t=obj(f); out.append(face((np.stack([v[:,0],v[:,2],-v[:,1]],1),t)))
    assert out,names; return out
def cut(ms,y,keep):
    """Cuts straight through everything at a height. keep 1 leaves what is above, -1 what is below."""
    out=[]
    for v,t in ms:
        for _ in range(7):
            h=(v[t][:,:,1]-y)*keep; over=(h.min(1)<0)&(h.max(1)>0)&(np.ptp(v[t],axis=1).max(1)>1.2)
            if not over.any(): break
            a,b,c=t[over].T; m=[(v[p]+v[q])/2 for p,q in ((a,b),(b,c),(c,a))]; k=len(v); n=over.sum(); x,y1,z=k+np.arange(n),k+n+np.arange(n),k+2*n+np.arange(n); v=np.concatenate([v,*m])
            t=np.concatenate([t[~over],np.stack([a,x,z],1),np.stack([x,b,y1],1),np.stack([z,y1,c],1),np.stack([x,y1,z],1)])
        ok=((v[t].mean(1)[:,1]-y)*keep)>0
        if ok.any(): out.append((v,t[ok]))
    return out
def fit(parts,size=2.):
    """Moves and scales all parts together, so the tallest or widest side is `size`."""
    P=np.concatenate([v[np.unique(t)] for _,ms,*_ in parts for v,t in ms]); lo,hi=P.min(0),P.max(0); c=(lo+hi)/2; s=size/(hi-lo).max()
    return [(name,[((v-c)*s,t) for v,t in ms],n,gain,layer,fade) for name,ms,n,gain,layer,fade in parts]
def spin(parts,a,axis):
    c,s=np.cos(a),np.sin(a); i,j=[k for k in range(3) if k!=axis]; R=np.eye(3); R[i,i]=c; R[i,j]=-s; R[j,i]=s; R[j,j]=c
    return [(name,[(v@R.T,t) for v,t in ms],*r) for name,ms,*r in parts]
def face(m):
    """Every loose piece of a model faces outwards."""
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    v,t=m; e=np.concatenate([t[:,:2],t[:,1:]]); _,c=connected_components(coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),shape=(len(v),)*2),False); c=c[t[:,0]]
    mid=np.stack([np.bincount(c,v[t].mean(1)[:,k],c.max()+1)/np.maximum(np.bincount(c,minlength=c.max()+1),1) for k in range(3)],1)[c]
    vol=np.einsum("ij,ij->i",v[t[:,0]]-mid,np.cross(v[t[:,1]]-mid,v[t[:,2]]-mid)); bad=np.bincount(c,vol)[c]<0; t=t.copy(); t[bad]=t[bad][:,::-1]; return v,t
fadey=lambda a,b: (lambda p: ease(a,b,p[:,1]))
top=lambda ms: max(v[np.unique(t)][:,1].max() for v,t in ms)
low=lambda ms: min(v[np.unique(t)][:,1].min() for v,t in ms)
below=lambda ms,y: cut(ms,y,-1)
above=lambda ms,y: cut(ms,y,1)
def closed(solids,thin,round_=11,step=1.):
    """One smooth skin around some hollow rooms, each with its own thickness, that also takes in thin things lying on it."""
    from scipy.ndimage import distance_transform_edt as far, gaussian_filter, binary_fill_holes
    every=np.concatenate([v for ms,_ in solids for v,_ in ms]+[v for v,_ in thin]); lo=every.min(0)-26; n=np.ceil((every.max(0)+26-lo)/step).astype(int); full=np.zeros(n,bool); rng=np.random.default_rng(3)
    def fill(ms):
        g=np.zeros(n,bool)
        for i,m in enumerate(ms): EXTRA[f"c{i}"]=m
        P,_=sample([f"c{i}" for i in range(len(ms))],400000,rng); g[tuple(((P-lo)/step).astype(int).T)]=True; return g
    for ms,thick in solids: full|=far(~binary_fill_holes(fill(ms)))*step<thick
    full|=far(~fill(thin))*step<1.2
    grown=far(~full)*step<round_; inside=far(grown)*step; d=gaussian_filter(round_-inside,1.6)
    v,t,_,_=marching_cubes(d,0,spacing=(step,)*3); return face((v+lo,t))
def heart():
    walls=grab(["wall of left atrium","wall of right atrium"])
    tubes=grab(["ascending aorta","arch of aorta","pulmonary trunk","superior vena cava"]); veins=grab(["coronary sinus tree","great cardiac vein","middle cardiac vein","small cardiac vein"]); arteries=grab(["left coronary artery","right coronary artery"])
    muscle=[closed([(grab(["cavity of left ventricle"]),10),(grab(["cavity of right ventricle"]),4.5)],arteries)]
    return spin(fit([("muscle",muscle,56000,1.3,0,None),("rooms",walls,22000,1.15,0,None),("tubes",tubes,15000,1.05,1,None),("arteries",arteries,12000,2.3,0,None),("veins",veins,5000,1.2,1,None)]),0,1)
def kidneys():
    return fit([("kidneys",grab(["left kidney","right kidney"]),44000,1.5,0,None),("caps",grab(["left adrenal gland","right adrenal gland"]),7000,1.6,0,None),("bladder",grab(["urinary bladder"]),13000,1.4,0,None),
        ("tubes",grab(["left ureter","right ureter"]),5000,1.4,1,None),("vessels",below(grab(["compartment of abdomen","inferior vena cava","left renal artery","right renal artery"]),top(grab(["left adrenal gland"]))+12),14000,.9,1,None)])
def stomach():
    return fit([("stomach",grab(["stomach"]),50000,1.5,0,None),("gullet",below(grab(["esophagus"]),top(grab(["stomach"]))+55),8000,1.1,1,None),("duodenum",grab(["duodenum"]),15000,1.45,0,None),("pancreas",grab(["pancreas"]),13000,1.35,1,None)])
def gut():
    return fit([("large",grab(["cecum","ascending colon","transverse colon","descending colon","rectum","appendix"]),44000,1.5,0,None),("small",grab(["duodenum","jejunum","ileum"]),56000,1.3,0,None)])
BONES="scaphoid,lunate,triquetral bone,pisiform bone,trapezium,trapezoid,capitate,hamate"
def carpals(side):
    out=[]
    for w in BONES.split(","):
        c=[b for b in M if side in b and w.split()[0] in b and len(M[b])==1 and "ligament" not in b and "lunate surface" not in b]
        if c: out.append(min(c,key=len))
        else: print("no",side,w)
    return out
def hand():
    bones=grab(["right hand"]+carpals("right")); arm=grab(["right radius","right ulna"]); arm=above(arm,top(arm)-1e9); arm=below(arm,low(arm)+95)
    parts=fit([("bones",bones,42000,1.4,0,None),("arm",arm,14000,1.1,1,None)]); return spin(parts,np.pi,2)
def skeleton():
    side=lambda s: [f"{s} {b}" for b in ("humerus","radius","ulna","hand","femur","tibia","fibula","patella","foot","scapula","clavicle","hip bone")]
    return fit([("trunk",grab(["rib cage","vertebral column","sacrum"]),52000,1.3,0,None),("head",grab(["skull"]),17000,1.3,0,None),("limbs",grab([x for s in ("left","right") for x in side(s)+carpals(s)]),52000,1.3,0,None)],2.)
def foot():
    side="right"; bones=grab(["right foot"]); leg=grab(["right tibia","right fibula"]); y=top(bones); return spin(fit([("bones",bones,46000,1.4,0,None),("leg",below(leg,y+75),9000,1.1,1,None)]),-.95,1)
def airways():
    return fit([("tree",grab(["tracheobronchial tree"]),46000,1.6,0,None)])
SHAPES=dict(foot=foot,heart=heart,kidneys=kidneys,stomach=stomach,gut=gut,hand=hand,skeleton=skeleton,airways=airways)
def quick(k):
    """A fast look at the parts, before the slow part."""
    from PIL import Image
    parts=SHAPES[k](); im=np.zeros((620,1240)); rng=np.random.default_rng(1)
    for name,ms,*_ in parts:
        print(k,name,len(ms),"size",np.ptp(np.concatenate([v[np.unique(t)] for v,t in ms]),axis=0).round(2),"mid",np.concatenate([v[np.unique(t)] for v,t in ms]).mean(0).round(2))
        for i,(v,t) in enumerate(ms): EXTRA[f"q{i}"]=(v,t)
        P,N=sample([f"q{i}" for i in range(len(ms))],90000,rng)
        for h,(a,b,d,s) in enumerate(((0,1,2,1),(2,1,0,-1))):
            f=np.clip((N[:,d]*s)*.8+.2*N[:,1]+.1,0,1); x=(P[:,a]*(1 if h==0 else 1)*285+310+620*h).astype(int).clip(0,1239); y=(310-P[:,1]*285).astype(int).clip(0,619); o=np.argsort(P[:,d]*s); im[y[o],x[o]]=60+190*f[o]
    Image.fromarray(im.astype("uint8")).save(f"quick-{k}.png")
if __name__=="__main__":
    for k in sys.argv[1:]: quick(k[1:]) if k[0]=="?" else bake(k)
