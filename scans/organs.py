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
def bare():
    """The skull as bone only: no eyeballs and no glands in the sockets."""
    return grab([x for x in ids(["skull"]) if x>="FJ3199" and x not in ("FJ3201","FJ2772")]+teeth())
def wrist(side):
    """The line the forearm turns around: from the head of the radius to the lower end of the ulna."""
    end=lambda name,at: (lambda p: p[p[:,1]>p[:,1].max()-12].mean(0) if at else p[p[:,1]<p[:,1].min()+9].mean(0))(np.concatenate([v[np.unique(t)] for v,t in grab([name])]))
    return end(f"{side} radius",True),end(f"{side} ulna",False)
def around(ms,a,b,turn):
    """Turns parts about the line from a to b."""
    k=(b-a)/np.linalg.norm(b-a); K=np.array([[0,-k[2],k[1]],[k[2],0,-k[0]],[-k[1],k[0],0]]); R=np.eye(3)+np.sin(turn)*K+(1-np.cos(turn))*K@K; return [((v-a)@R.T+a,t) for v,t in ms]
# The model stands with its palms to the front. At rest a palm faces the thigh, so the radius and the hand turn inwards by this much.
REST=np.radians(82)
def skeleton(turn=REST):
    limb=lambda *names: grab([f"{s} {b}" for s in ("left","right") for b in names]); parts=[("trunk",grab(["rib cage","vertebral column","sacrum"]),48000,1.3,0,None),("head",bare(),22000,1.3,1,None),
        ("arms",limb("humerus","ulna","scapula","clavicle"),17000,1.3,3,None),("legs",limb("femur","tibia","fibula","patella","hip bone"),25000,1.3,4,None)]
    for i,s in enumerate(("left","right")):
        a,b=wrist(s); k=turn*(-1 if s=="right" else 1)
        parts+=[(f"{s} hand",around(grab([f"{s} hand"]+carpals(s)),a,b,k),7000,1.35,5+i,None),(f"{s} radius",around(grab([f"{s} radius"]),a,b,k),2600,1.3,7+i,None),(f"{s} foot",grab([f"{s} foot"]),6000,1.3,9+i,None)]
    return fit(parts,2.)
# The middle of the canal in the spine: height and depth in millimetres, measured like the table in anatomy.ts.
CANAL=[(1481,66),(1471,66),(1452,62),(1421,67),(1392,69),(1362,59),(1346,54),(1325,47),(1300,54),(1275,53),(1247,52),(1218,46),(1190,34),(1164,34),(1133,40),(1108,47),(964,60),(934,50),(905,42),(882,26),(858,12)]
def backbone():
    """The spine from the first vertebra to the tailbone, with its discs and the cord inside. The set only has the top of the cord, so that is drawn along the canal."""
    every=ids(["vertebral column","sacrum"]); solid_=set(ids(["sacrum"]+[f"{n} {k} vertebra" for k in ("cervical","thoracic","lumbar") for n in "first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth".split()]+["atlas","axis"])); discs=[x for x in every if x not in solid_]; bones=grab([x for x in every if x in solid_])
    way=curve([(-.7,y,z) for y,z in CANAL],420); end=1128; cord=way[way[:,1]>end]; tail=way[way[:,1]<=end+6]; r=6*(1-.55*ease(end+70,end,cord[:,1])); ms=[pipe(cord,r,20)]
    for i in range(7):
        a=i*2.4; s=np.linspace(0,1,len(tail))[:,None]; ms.append(pipe(tail+np.stack([np.cos(a+s[:,0]*1.5),0*s[:,0],np.sin(a+s[:,0]*1.5)],1)*(1.2+2.6*s),1.1,8))
    return fit([("bones",bones,60000,1.4,0,None),("discs",grab(discs),9000,1.2,1,None),("cord",[outward(m) for m in ms],8000,1.5,1,None)],2.)
def foot():
    side="right"; bones=grab(["right foot"]); leg=grab(["right tibia","right fibula"]); y=top(bones); return spin(fit([("bones",bones,46000,1.4,0,None),("leg",below(leg,y+75),9000,1.1,1,None)]),-.95,1)
def airways():
    return fit([("tree",grab(["tracheobronchial tree"]),46000,1.6,0,None)])
def smooth(ms,step=.4,soft=1.7,many=500000):
    """One fine, even skin around some parts that run into each other."""
    from scipy.ndimage import distance_transform_edt as far, gaussian_filter, binary_fill_holes
    every=np.concatenate([v for v,_ in ms]); lo=every.min(0)-4; n=np.ceil((every.max(0)+4-lo)/step).astype(int); full=np.zeros(n,bool); rng=np.random.default_rng(3)
    for i,m in enumerate(ms):
        EXTRA[f"s{i}"]=m; P,_=sample([f"s{i}"],many,rng); g=np.zeros(n,bool); g[tuple(((P-lo)/step).astype(int).T)]=True; full|=binary_fill_holes(g)
    v,t,_,_=marching_cubes(gaussian_filter(far(~full)-far(full),soft),0,spacing=(step,)*3); return outward((v+lo,t))
def gallbladder():
    """The pear under the liver, the duct with its spiral folds, and the bile ducts it hangs on."""
    neck=curve([(-31.5,1089.6,139.5),(-28.6,1091.6,136.4),(-25.4,1090.2,133.6),(-23.4,1085.6,131.6),(-22.6,1080.8,130.8),(-23.6,1076.5,129.2)],260)
    pear=smooth([grab(["gallbladder"])[0],outward(pipe(neck[:150],np.linspace(2.3,1.5,150),24))])
    spiral=lambda t,a: .42*np.cos(2*np.pi*t*9-a)*ease(0,.12,t)*ease(1,.9,t)
    pipes=[smooth(grab(["common hepatic duct","right hepatic duct","left hepatic duct"]),.45,1.5)]; main=set(ids(["common hepatic duct","right hepatic duct","left hepatic duct"]))
    twigs=[m for f in ids(["intrahepatic biliary tree"]) if f not in main for m in grab([f])]
    global MM; c=V3(-36,1078,146); s=1/42; MM=(c,s); at=lambda p: p/s+c; hub=V3(-24,1104,142)
    rise=lambda p: ease(1034,1052,at(p)[:,1])*ease(40,20,np.linalg.norm(np.maximum(at(p)-hub,[-1e9,0,-1e9])*[1,1,1]*(at(p)[:,1:2]>1100),axis=1))
    put=lambda ms: [((v-c)*s,t) for v,t in ms]
    return [("pear",put([pear]),52000,1.5,0,None),("neck",put([outward(pipe(neck[40:],1.75,30,spiral))]),5000,1.6,0,None),("ducts",put(pipes),15000,1.35,1,rise),("twigs",put(twigs),8000,1.2,1,lambda p: ease(37,19,np.linalg.norm(at(p)-hub,axis=1)))]
SHAPES=dict(gallbladder=gallbladder,foot=foot,heart=heart,kidneys=kidneys,stomach=stomach,gut=gut,hand=hand,skeleton=skeleton,backbone=backbone,airways=airways)
GRAIN["pear"]=folds(.26,.42); LIT["gallbladder"]=.6
_save=save
def save(k,P,*r):
    if k=="gallbladder":
        lo,hi=P.min(0),P.max(0); m=(lo+hi)/2; c,s=MM; print("PLACE scale",round((hi-lo).max()/2.1/K_/s,4),"at",(c+np.array([m[0],m[2],-m[1]])/K_/s).round(4).tolist())
    _save(k,P,*r)
K_=100.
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
