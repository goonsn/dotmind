# The thyroid and the inner ear aren't in the set, so they are modelled here and then turned into dots the same way.
# x to the right, y up, z to the front. `python shaped.py thyroid ear`, from the folder that holds bp3d.
from skimage.measure import marching_cubes
exec(open("pack90.py").read().split("if __name__")[0])
V3=lambda *a: np.array(a,float)
unit=lambda v: v/(np.linalg.norm(v,axis=-1,keepdims=True)+1e-12)
smin=lambda a,b,k: np.minimum(a,b)-np.maximum(k-abs(a-b),0)**2/k*.25
smax=lambda a,b,k: -smin(-a,-b,k)
def curve(pts,n):
    from scipy.interpolate import CubicSpline
    pts=np.array(pts,float); s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(pts,axis=0),axis=1))]; return CubicSpline(s/s[-1],pts,axis=0)(np.linspace(0,1,n))
def frame(p):
    """A steady sideways direction all along a line, so nothing on the pipe around it twists."""
    d=unit(np.gradient(p,axis=0)); u=np.zeros_like(p); a=V3(0,1,0) if abs(d[0][1])<.8 else V3(0,0,1)
    for i in range(len(p)): a=unit(a-d[i]*(a@d[i])); u[i]=a
    return d,u,np.cross(d,u)
def pipe(p,r,around=24,relief=None,ends=True):
    """A pipe along a line. `r` is its width at every point, `relief(how far along, angle)` is added to it."""
    m=len(p); _,u,v=frame(p); a=np.arange(around)*2*np.pi/around; r=np.broadcast_to(r,m).astype(float).copy()
    if ends: s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]; e=np.minimum(s,s[-1]-s); r*=np.sqrt(np.clip(1-(1-np.clip(e/r,0,1))**2,.0025,1))
    R=r[:,None]+(relief(np.linspace(0,1,m)[:,None],a[None]) if relief else 0)
    q=p[:,None]+(u[:,None]*np.cos(a)[None,:,None]+v[:,None]*np.sin(a)[None,:,None])*R[...,None]
    i,j=np.meshgrid(np.arange(m-1),np.arange(around),indexing="ij"); A=i*around+j; B=i*around+(j+1)%around
    return q.reshape(-1,3),np.concatenate([np.stack([A,B,A+around],-1).reshape(-1,3),np.stack([B,B+around,A+around],-1).reshape(-1,3)])
def outward(m):
    v,t=m; return (v,t) if (np.einsum("ij,ij->i",v[t[:,0]],np.cross(v[t[:,1]],v[t[:,2]])).sum()>0) else (v,t[:,::-1])
def surface(f,lo,hi,step):
    g=[np.arange(a,b,step) for a,b in zip(lo,hi)]; P=np.stack(np.meshgrid(*g,indexing="ij"),-1); d=f(P.reshape(-1,3)).reshape(P.shape[:3])
    v,t,_,_=marching_cubes(d,0,spacing=(step,)*3); return outward((v+np.array([x[0] for x in g]),t))
def rods(p,pts,k):
    """The distance to a row of balls joined up. The last number of each is how wide it is there."""
    d=None
    for a,b in zip(pts[:-1],pts[1:]):
        a,b=np.array(a,float),np.array(b,float); e=b[:3]-a[:3]; t=np.clip((p-a[:3])@e/(e@e),0,1); q=np.linalg.norm(p-a[:3]-t[:,None]*e,axis=1)-(a[3]+(b[3]-a[3])*t); d=q if d is None else smin(d,q,k)
    return d
def ease(a,b,v): t=np.clip((v-a)/(b-a),0,1); return t*t*(3-2*t)
def pebbles(size,seed,lo=(-1,-1.2,-.6),hi=(1,1.2,.6)):
    """Round bumps side by side: 0 in the middle of each, 1 in the gaps."""
    r=np.random.default_rng(seed); g=np.stack(np.meshgrid(*[np.arange(a,b,size) for a,b in zip(lo,hi)],indexing="ij"),-1).reshape(-1,3); t=cKDTree(g+r.random(g.shape)*size*.8)
    def f(p): d,_=t.query(p,k=2); return 1-np.clip((d[:,1]-d[:,0])/(size*.55),0,1)
    return f
wobble=lambda p,s,k: sum(np.sin(p@np.array(w)*k+i*2.1+s) for i,w in enumerate([(1,.4,.2),(-.3,1,.5),(.5,-.6,1),(.9,.8,-.7)]))/4

def thyroid():
    """Two plump lobes on the windpipe, joined by a bridge, with the voice box on top."""
    parts=[]
    n=700; line=curve([(0,.40,-.09),(0,0,-.10),(0,-.5,-.13),(0,-1.1,-.18)],n); many=14.5
    def rings(t,a):
        # Rings of gristle in front and at the sides, soft and flat at the back.
        f=np.cos(2*np.pi*(t*many+.05*np.sin(a*2+t*31)+.05*np.sin(t*57))); back=ease(.45,.95,np.cos(a-BACK)); return (1-back)*.02*np.sign(f)*abs(f)**.5-back*.075
    d,u,v=frame(line); BACK=np.arctan2(v[0]@V3(0,0,-1),u[0]@V3(0,0,-1))
    trachea=lambda p: np.hypot(p[:,0],p[:,2]-np.interp(p[:,1],line[::-1,1],line[::-1,2]))-.2
    parts.append(("pipe",[pipe(line,.198,72,rings,False)],9000,.40,1,lambda p: ease(-1.1,-.72,p[:,1])))
    a=np.linspace(0,2*np.pi,90); b=np.linspace(0,2*np.pi,26,endpoint=False); hi=.05+.085*(1-np.cos(a))/2; A,B=np.meshgrid(a,b,indexing="ij"); R=.212+.034*np.cos(B)
    q=np.stack([np.sin(A)*R,.435+hi[:,None]*np.sin(B)*1.1+.03*(1-np.cos(A)),-.085+np.cos(A)*R],-1).reshape(-1,3); i,j=np.meshgrid(np.arange(89),np.arange(26),indexing="ij"); x=i*26+j; y=i*26+(j+1)%26
    ring=outward((q-V3(0,.45,-.085),np.concatenate([np.stack([x,x+26,y],-1).reshape(-1,3),np.stack([y,x+26,y+26],-1).reshape(-1,3)]))); parts.append(("ring",[(ring[0]+V3(0,.45,-.085),ring[1])],1500,.5,1,None))
    def shield(p):
        # Two plates that meet in front like the bow of a ship, with a notch on top and a horn on every corner.
        x=abs(p[:,0]); Z=.215+.05*np.sin(np.clip((p[:,1]-.5)*3.2,0,3))*np.exp(-(x/.12)**2)-.95*x**1.28; steep=np.sqrt(1+(1.22*x**.28)**2); d=abs(p[:,2]-Z)/steep-.017
        top=1.06-.24*np.exp(-(x/.085)**2)+.05*np.sin(np.clip(x/.33,0,1)*np.pi); low=.56+.035*np.cos(x*14)
        d=smax(smax(d,(p[:,1]-top)*.9,.03),(low-p[:,1])*.9,.03); d=smax(d,x-.335,.03); q=np.stack([x,p[:,1],p[:,2]],1)
        return smin(smin(d,rods(q,[(.318,1.0,-.03,.03),(.335,1.07,-.05,.027),(.33,1.15,-.06,.019)],.03),.05),rods(q,[(.315,.62,-.03,.03),(.29,.5,-.06,.026),(.245,.42,-.08,.02)],.03),.05)
    parts.append(("shield",[surface(shield,(-.45,.36,-.3),(.45,1.36,.36),.011)],5200,.5,1,None))
    def lobes(p):
        # Like a butterfly: the wings lean outwards at the top and only touch at the bridge, low down.
        L=rods(p,[(.345,-.56,.02,.12),(.395,-.36,.03,.20),(.455,-.08,.01,.185),(.53,.20,-.04,.13),(.60,.46,-.09,.045)],.12); M=p*V3(-1,1,1)
        R=rods(M,[(.35,-.62,.03,.125),(.40,-.40,.04,.215),(.465,-.10,.02,.195),(.54,.21,-.03,.135),(.615,.52,-.09,.045)],.12)
        d=smin(smin(L,R,.02),rods(p,[(-.27,-.41,.14,.10),(0,-.40,.185,.07),(.27,-.38,.13,.1)],.05),.07)
        return smax(d+.022*wobble(p,1,7),-(trachea(p)+.004),.03)
    big,small=pebbles(.125,1),pebbles(.055,2)
    gland=lambda p: lobes(p)+.032*big(p)**2.5+.009*small(p)**2-.012
    parts.append(("gland",[surface(gland,(-.75,-.85,-.36),(.75,.72,.42),.0085)],44000,1.75,0,None))
    return parts

def ear():
    """The snail that hears, the three arches that feel which way is up, and the nerve that leaves them."""
    rng=np.random.default_rng(8); parts=[]
    # The snail looks at you, so its turns can be counted.
    axis=unit(V3(.30,-.10,.95)); x=unit(np.cross(V3(0,1,0),axis)); y=np.cross(axis,x); C=V3(.40,-.36,0); TURNS=2.7; m=2200
    f=np.linspace(0,1,m); a=np.pi*.80-f*TURNS*2*np.pi; r=.53*(1-f)**.86+.018; coil=C+x*(r*np.cos(a))[:,None]+y*(r*np.sin(a))[:,None]+axis*(.5*f**1.1-.08)[:,None]
    way=np.concatenate([curve([V3(-.13,-.02,-.03),V3(-.10,-.14,-.04),coil[0]*.6+V3(-.11,-.12,-.04)*.4],60)[:-1],coil]); way=np.stack([np.convolve(np.pad(way[:,k],20,mode="edge"),np.ones(41)/41,"valid") for k in range(3)],1)
    t=np.linspace(0,1,len(way)); wide=(.138*(1-t)**.62+.03); s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(way,axis=0),axis=1))]; 
    def ribs(tt,a):
        # Fine ribs across, closer together towards the tip, and a seam that follows the turns.
        q=np.interp(tt,t,s); w=np.interp(tt,t,wide); k=np.cos(2*np.pi*(np.interp(tt,t,np.cumsum(1/(.028+.16*wide))*s[-1]/len(s))+.03*np.sin(a*3))); return w*(.07*k-.16*np.exp(-((np.angle(np.exp(1j*(a-SEAM))))/.16)**2)+.03*np.sin(q*23+a))
    d,u,v=frame(way); k=len(way)//3; SEAM=np.arctan2(v[k]@axis,u[k]@axis)
    parts.append(("snail",[pipe(way,wide,64,ribs)],25000,1.35,0,None))
    # Seen from here all three arches stand open: each lies in its own plane, square to the other two.
    e3=V3(0,.816,.577); e1=V3(.707,-.408,.577); e2=V3(-.707,-.408,.577); hub=V3(-.17,.03,0)
    def arch(d,up,c,r,a0,a1,first,last,swell,squash=1.):
        q=np.linspace(a0,a1,16); p=curve([first,*[c+d*(r*np.cos(b))+up*(r*squash*np.sin(b)) for b in q],last],420); t=np.linspace(0,1,420); return p,.047+.05*np.exp(-((t-swell)/.05)**2)+.012*(ease(.1,0,t)+ease(.9,1,t))
    leg=hub+e3*.10; out1,out2=-e1,-e2; side=unit(e2-e1)
    A=arch(out1,e3,hub+out1*.37+e3*.44,.37,np.pi,-.60*np.pi,leg,hub+out1*.16-e3*.03,.90); B=arch(out2,e3,hub+out2*.36+e3*.40,.36,np.pi,-.60*np.pi,leg,hub+out2*.15-e3*.02,.90)
    fw=np.cross(e3,side); F=arch(side,fw,hub+side*.43-e3*.02,.33,.84*np.pi,-.84*np.pi,hub+fw*.07,hub-fw*.07,.09)
    grain=lambda t,a: .0022*np.sin(t*170+3*np.sin(a))+.0016*np.sin(a*5+t*40)
    room=lambda p: rods(p,[(-.27,.07,-.01,.115),(-.16,.0,.0,.145),(-.06,-.09,-.01,.135)],.06)+.006*wobble(p,2,16)+.03*np.exp(-(np.linalg.norm(p-V3(-.10,-.05,.14),axis=1)/.055)**2)
    parts.append(("arches",[pipe(p,r,32,grain) for p,r in (A,B,F)],15000,1.,1,None)); parts.append(("room",[surface(room,(-.5,-.35,-.3),(.2,.3,.3),.011)],3400,1.,1,None))
    # Fibres gather from the snail and the swollen ends of the arches, and leave as one twisted cord.
    knot=V3(.52,-.42,-.30); end=[V3(.84,-.42,-.30),V3(1.12,-.26,-.24),V3(1.42,.02,-.22)]; fib=[]; trunk=unit(end[1]-knot); tx=unit(np.cross(trunk,V3(0,1,0))); ty=np.cross(trunk,tx)
    def cord(from_,i,many,extra):
        q=.105*np.sqrt((i+.5)/many); a=i*2.39996; pts=[*from_]
        for k,c in enumerate([knot,*end]): b=a+k*.75; w=q*(1.0,1.,1.2,2.5)[k]; pts.append(c+tx*w*np.cos(b)+ty*w*np.sin(b)+rng.normal(size=3)*.006)
        p=curve(pts,130); r=rng.uniform(.0075,.0115); fib.append((p,np.full(130,r)))
    many=150; src=[]
    for i in range(96): g=way[int(len(way)*(.10+.80*i/96))]; h=C+(g-C)*.80-axis*((g-C)@axis+.13); src.append([h,h*.45+knot*.55-axis*.02])
    for (p,_),w in ((A,.90),(B,.90),(F,.09)):
        for _ in range(18): g=p[int(420*w)]+rng.normal(size=3)*.03; src.append([g,g*.6+V3(.06,-.20,-.24)*.4+rng.normal(size=3)*.02,V3(.22,-.34,-.29)+rng.normal(size=3)*.03])
    order=rng.permutation(len(src))
    for i,j in enumerate(order): cord(src[j],i,len(src),0)
    parts.append(("nerve",[pipe(p,r,7) for p,r in fib],16000,2.1,2,lambda p: 1-ease(1.0,1.46,p[:,0])))
    return parts

SHAPES=dict(thyroid=thyroid,ear=ear)
def waves(p,size,seed):
    """Soft noise between about -1 and 1, with lumps of the given size."""
    r=np.random.default_rng(seed); d=r.normal(size=(9,3)); d/=np.linalg.norm(d,axis=1,keepdims=True); return np.sin(p@d.T*6.283/size*r.uniform(.7,1.4,9)+r.uniform(0,6.283,9)).sum(1)/3
def fibres(axis,many,twist):
    """Strands of muscle that wind down round an axis."""
    a=np.array(axis,float); a/=np.linalg.norm(a); u=np.cross(a,[0,0,1.]); u/=np.linalg.norm(u); w=np.cross(a,u)
    def f(p):
        q=p-(p.min(0)+p.max(0))/2; h=q@a; return 1+.3*np.sin(many*np.arctan2(q@w,q@u)+twist*h+1.6*waves(q,.55,3))*np.clip(.75+.5*waves(q,.3,4),.2,1)+.12*waves(q,.2,5)
    return f
def folds(size,much):
    """Fine creases that wander over the skin."""
    return lambda p: 1+much*(.55-1.5*np.abs(waves(p+.05*np.stack([waves(p,.25,s) for s in (6,7,8)],1),size,9)).clip(0,.75))
GRAIN=dict(muscle=fibres((.42,-.82,.38),40,26),rooms=folds(.17,.3),stomach=folds(.24,.32),kidneys=folds(.3,.26),bladder=folds(.2,.3),large=folds(.12,.22))
# Where the beat of a shape starts, and the parts too thin to hide anything behind them.
START=dict(neuron=(-1.2,.9,0),net=(-1.3,.6,0)); THIN={("neuron",),("net",),("lungs",),("eye","vessels"),*[("cell",x) for x in ("bits","threads","wires","dots","barrels","sheets","plates","powers")]}
# Smooth round things show no shape from their creases alone, so a soft light from the upper left goes into their dots. How strong it is.
LIT=dict(blood=.85,virus=.55,backbone=.6)
def bake(k):
    rng=np.random.default_rng(5); K=100.; body=lambda p: np.stack([p[:,0],-p[:,2],p[:,1]],1)*K; names=[]
    parts=SHAPES[k](); got=[]
    for name,ms,n,gain,layer,fade in parts:
        ns=[]
        for i,(v,t) in enumerate(ms): key=f"{name}{i}"; EXTRA[key]=(body(v),t); ns.append(key)
        P,N=sample(ns,n*5,rng); got.append((P,N,ns))
    whole=np.concatenate([g[0] for g in got]); size=np.ptp(whole,axis=0).max(); D=[]
    for (P,N,ns),(name,ms,n,gain,layer,fade) in zip(got,parts):
        ao=openness(P,N,whole,90,300); e=edges(P,N,size*.0055); s=ao>.05; P,N,ao,e=P[s],N[s],ao[s],e[s]
        f=fade(np.stack([P[:,0],P[:,2],-P[:,1]],1)/K) if fade else np.ones(len(P)); s=f>.02; P,N,ao,e,f=P[s],N[s],ao[s],e[s],f[s]
        g=GRAIN[name](np.stack([P[:,0],P[:,2],-P[:,1]],1)/K) if name in GRAIN else np.ones(len(P))
        w=LIT.get(k,0); l=np.clip(np.stack([N[:,0],N[:,2],-N[:,1]],1)@unit(V3(-.55,.62,.56)),0,1)**1.4; l=1-w+w*(.12+1.75*l)
        q=thin(P,None,min(n,len(P)//2),rng,np.clip(l,.4,1.6)*g*np.clip(1+26*np.maximum(e,0),1,3.2)*np.clip(.3+1.5*ao,.35,1.5)*np.clip(.25+f,.25,1)); tone=gain*(.06+.94*np.clip(ao*1.55,0,1)**1.7)*np.clip(1+5.5*e,.22,1.9)*f*g**1.7*l
        D.append([P[q],N[q],tone[q],np.full(len(q),layer),np.linalg.norm(P[q]-body(V3(*START.get(k,(0,1,0)))[None]),axis=1)]); print(k,name,len(q),"tone",np.percentile(tone[q],[5,50,95]).round(2),flush=True)
    thick=[x for g,p in zip(got,parts) if p[4]!=2 and (k,p[0]) not in THIN and (k,) not in THIN for x in g[2]]; core=solid(thick,2.6,1.5,k,whole) if thick else None
    save(k,*[np.concatenate(x) for x in zip(*D)],core)
if __name__=="__main__":
    for k in sys.argv[1:]: bake(k)
