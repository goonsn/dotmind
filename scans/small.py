# Our own models of small things: cells, nerve cells, a virus and DNA, and of the eye and the lungs. They become dots the same way as the organs.
# `python small.py blood dna`, from the folder that holds bp3d. `python small.py ?blood` is a fast look.
exec(open("organs.py").read().split("\nif __name__")[0])
def ball(c,r,relief=None,n=24):
    """A round thing. `relief(places on a ball of size 1)` is how far the skin lies out or in, as a share."""
    a=np.linspace(0,np.pi,n); b=np.arange(2*n)*np.pi/n; A,B=np.meshgrid(a,b,indexing="ij"); u=np.stack([np.sin(A)*np.cos(B),np.cos(A),np.sin(A)*np.sin(B)],-1).reshape(-1,3); i,j=np.meshgrid(np.arange(n-1),np.arange(2*n),indexing="ij"); x=i*2*n+j; y=i*2*n+(j+1)%(2*n)
    v=u*(1+(relief(u) if relief else 0))[:,None] if relief else u; t=np.concatenate([np.stack([x,y,x+2*n],-1).reshape(-1,3),np.stack([y,y+2*n,x+2*n],-1).reshape(-1,3)]); return outward((v*r,t))[0]+np.array(c,float),outward((v,t))[1]
def turned(way,roll=0.):
    """Turns y towards `way`, then rolls round it."""
    y=unit(np.array(way,float)); x=unit(np.cross(y,V3(.3,.2,.93) if abs(y@V3(.3,.2,.93))<.9 else V3(1,0,0))); z=np.cross(x,y); c,s=np.cos(roll),np.sin(roll); return np.stack([x*c+z*s,y,z*c-x*s],1)
def put(m,R,c,s=1.): return m[0]@R.T*s+np.array(c,float),m[1]
def spread(n): k=np.arange(n)+.5; ph=np.arccos(1-2*k/n); th=np.pi*(1+5**.5)*k; return np.stack([np.cos(th)*np.sin(ph),np.cos(ph),np.sin(th)*np.sin(ph)],1)
def capsule(p,a,b,r): a,b=np.array(a,float),np.array(b,float); e=b-a; t=np.clip((p-a)@e/(e@e),0,1); return np.linalg.norm(p-a-t[:,None]*e,axis=1)-r

def blood():
    rng=np.random.default_rng(12); m=46; q=np.linspace(0,1,m); disc=[]
    # The true outline of a red cell: thin in the middle, thick near the edge.
    a=np.r_[np.sin(q*np.pi/2)]; h=np.sqrt(np.clip(1-a**2,0,1))*(.207+2.003*a**2-1.123*a**4)*.62; prof=np.concatenate([np.stack([a,h],1),np.stack([a[::-1][1:],-h[::-1][1:]],1)])
    def red(seed):
        r=np.random.default_rng(seed); k=96; b=np.arange(k)*2*np.pi/k; w=len(prof); A=prof[:,0][:,None]*(1+.035*np.sin(2*b+r.uniform(0,6))+.02*np.sin(3*b+r.uniform(0,6)))[None]; x=A*np.cos(b); z=A*np.sin(b); y=prof[:,1][:,None]*(1+.10*np.sin(b+r.uniform(0,6)))[None]+.09*r.uniform(-1,1)*(x**2-z**2)+.05*r.uniform(-1,1)*x*z
        v=np.stack([x,y,z],-1).reshape(-1,3); i,j=np.meshgrid(np.arange(w-1),np.arange(k),indexing="ij"); p=i*k+j; s=i*k+(j+1)%k; return outward((v,np.concatenate([np.stack([p,s,p+k],-1).reshape(-1,3),np.stack([s,s+k,p+k],-1).reshape(-1,3)])))
    # Each finds a free place near the middle, as they do when they drift close together.
    spots=[]; tries=0
    while len(spots)<17 and tries<200000:
        tries+=1; kind="white" if len(spots) in (0,8) else "red"; r=.335 if kind=="white" else .36*rng.uniform(.92,1.06); reach=.45+.55*min(1,tries/9000); p=rng.normal(size=3); p=p/np.linalg.norm(p)*rng.random()**(1/3)*reach*V3(1.12,.95,.62)
        d=unit(rng.normal(size=3)*V3(1,1,1.5)); near=False
        for c,dd,rr,kk in spots:
            e=p-c; l=np.linalg.norm(e); u=e/(l+1e-9); need=sum(R*(1. if K=="white" else np.sqrt(max(0,1-(u@D)**2))+.27*abs(u@D)) for R,D,K in ((r,d,kind),(rr,dd,kk)))
            if l<need*.97: near=True; break
        if not near: spots.append((p,d,r,kind))
    reds=[put(red(i),turned(d,rng.uniform(0,6)),c,r) for i,(c,d,r,k) in enumerate(spots) if k=="red"]
    curl=lambda s: (lambda u: .11*np.abs(waves(u+.18*np.stack([waves(u,.6,s+q) for q in (1,2,3)],1),.42,s)).clip(0,1.1)-.05+.03*waves(u,.16,s+5))
    whites=[ball(c,r,curl(40+i),110) for i,(c,d,r,k) in enumerate(spots) if k=="white"]; bits=[]
    for i in range(60):
        p=rng.normal(size=3)*V3(.62,.52,.34)
        if len(bits)<11 and all(np.linalg.norm(p-c)>r*.95 for c,_,r,_ in spots) and np.linalg.norm(p/V3(1.2,1.05,.8))<1: bits.append(ball(p,rng.uniform(.045,.07),lambda u,s=i: .28*waves(u,.9,s),26))
    return fit([("reds",reds,64000,1.35,0,None),("whites",whites,20000,1.5,0,None),("bits",bits,4000,1.5,1,None)],2.05)

def virus():
    rng=np.random.default_rng(4); big,fine=pebbles(.105,3),pebbles(.048,4)
    body=surface(lambda p: np.linalg.norm(p,axis=1)-.60-.03*waves(p,1.1,2)+.026*big(p)**2+.013*fine(p)**2,(-.72,)*3,(.72,)*3,.0105); kinds=[]
    for k in range(5):
        r=np.random.default_rng(20+k); bend=r.normal(size=2)*.018
        def f(p,r=r,bend=bend,k=k):
            # A stalk of three strands wound together, and a head of three lobes, each made of a few lumps.
            d=None
            for i in range(3):
                a=i*2.094+k; w=lambda h,q,rad: (np.cos(a+q)*rad+bend[0]*h*8,h,np.sin(a+q)*rad+bend[1]*h*8)
                e=rods(p,[(*w(-.03,0,.012),.014),(*w(.04,1.1,.013),.012),(*w(.10,2.1,.016),.015),(*w(.145,2.6,.030),.03)],.012); e=smin(e,np.linalg.norm(p-V3(*w(.165,2.7,.045)),axis=1)-.040,.02); e=smin(e,np.linalg.norm(p-V3(*w(.205,3.3,.052)),axis=1)-.034,.015); e=smin(e,np.linalg.norm(p-V3(*w(.225,2.6,.022)),axis=1)-.026,.015); d=e if d is None else smin(d,e,.012)
            return d+.004*waves(p,.05,30+k)
        kinds.append(surface(f,(-.14,-.06,-.14),(.14,.29,.14),.0062))
    dirs=unit(spread(44)+rng.normal(size=(44,3))*.085); spikes=[put(kinds[i%5],turned(d+rng.normal(size=3)*.16,rng.uniform(0,6)),d*.585,rng.uniform(.92,1.12)) for i,d in enumerate(dirs)]
    return fit([("coat",[body],34000,.95,1,None),("spikes",spikes,66000,1.45,0,None)],2.1)

def dna():
    # Two ropes round each other, 10.5 steps to a turn, one wide and one narrow groove. Between them lie the flat rings of the letters, held together by two or three small bonds.
    steps=19; rise=3.7; turn=2*np.pi/10.5; at=lambda r,a,z: np.stack(np.broadcast_arrays(r*np.cos(a),z,-r*np.sin(a)),-1); mid=(steps-1)/2
    ropes=[]; rungs=[]; bonds=[]; u=np.linspace(-.75,steps-.25,900)
    for s in (1,-1):
        # Every step swells a little, and a groove winds round the rope.
        line=at(9.4,u*turn+s*1.16,(u-mid)*rise); k=steps+.5; ropes.append(pipe(line,1.42,44,lambda q,b,k=k,s=s: .30*np.cos(2*np.pi*(q*k-.75))+.20*np.cos(2*b+s*q*k*2.6)))
    ring=lambda c,e,o,r,n,at0: [c+r*(e*np.cos(x)+o*np.sin(x)) for x in at0+np.arange(n)*2*np.pi/n]
    def loop(pts,w): pts=np.array(pts); q=np.concatenate([pts,pts[:1]]); P=np.concatenate([q[i]+(q[i+1]-q[i])*np.linspace(0,1,9)[:-1,None] for i in range(len(pts))]+[pts[:1]]); return pipe(P,w,16,None,False)
    for i in range(steps):
        z=(i-mid)*rise; f=i*turn; p,q=at(9.4,f+1.16,z),at(9.4,f-1.16,z); e=q-p; L=np.linalg.norm(e); e/=L; c=V3(0,z,0); o=unit(c-(p+q)/2)*1.; n=np.cross(e,o); big=[0,1,1,0,1,0,0,1,0,1,1,0][i%12]
        lean=.22*np.sin(i*1.7); o=unit(o+n*lean)
        for A,E,wide in ((p,e,big),(q,-e,1-big)):
            # The wide letters are two rings, the narrow ones a single ring.
            d=3.0; r6=1.95; r5=1.62
            if wide: c5=A+E*(d+r5*.85); c6=c5+E*(r5*.81+r6*.866)+o*.35; rungs+=[loop(ring(c5,E,o,r5,5,np.pi/5),.62),loop(ring(c6,E,o,r6,6,np.pi/6),.62)]; far=c6+E*r6*.95
            else: c6=A+E*(d+r6*.85); rungs.append(loop(ring(c6,E,o,r6,6,np.pi/6),.62)); far=c6+E*r6*.95
            rungs.append(pipe(np.stack([A+E*(1.0+t*(d-.9)) for t in np.linspace(0,1,8)]),.66,18,None,False))
            if wide: near=far
            else: back=far
        many=2+(i%3>0)
        for j in range(many): h=(j-(many-1)/2)*1.35; bonds+= [ball(near+(back-near)*t+o*h,.36,None,9) for t in (.3,.7)]
    # Tipped towards you, so the rings show their faces.
    tip=lambda v: np.stack([v[:,0],v[:,1]*np.cos(.42)-v[:,2]*np.sin(.42),v[:,2]*np.cos(.42)+v[:,1]*np.sin(.42)],1)
    bend=lambda v: tip(np.stack([v[:,0]+1.7*np.sin(v[:,1]*.055+.4),v[:,1],v[:,2]+1.4*np.sin(v[:,1]*.047+2)],1)); make=lambda L: [(bend(v),t) for v,t in L]
    return spin(fit([("ropes",make(ropes),52000,1.45,0,None),("letters",make(rungs),50000,1.35,1,None),("bonds",make(bonds),3500,1.8,1,None)],2.5),-.2,2)

def branch(rng,p,d,r,length,depth,out,tips,spread_=.55,least=.0045,pull=None):
    """One arm of a nerve cell. It wanders, gets thinner and splits."""
    pts=[p]; n=7
    for i in range(n): d=unit(d+rng.normal(size=3)*.17+(pull*.10 if pull is not None else 0)); p=p+d*length/n; pts.append(p)
    end=max(least,r*(.62 if depth else .35)); line=curve(pts,46); out.append((line,np.linspace(r,end,46)*(1+.10*waves(line,.07,int(rng.integers(1e6))))))
    if depth==0: tips.append((p,d)); return
    side=unit(np.cross(d,rng.normal(size=3)))
    for s,k in ((1,rng.uniform(.8,1.)),(-1,rng.uniform(.62,.95))): branch(rng,p,unit(d+side*s*spread_*rng.uniform(.6,1.3)),end*rng.uniform(.8,.98),length*k*.86,depth-1,out,tips,spread_,least,pull)
def buds(rng,lines,every,size):
    """The small knobs along the arms where other cells touch."""
    out=[]
    for l,r in lines:
        s=np.linalg.norm(np.diff(l,axis=0),axis=1).sum()
        for _ in range(int(s/every)):
            i=int(rng.integers(4,44)); d=unit(np.cross(l[i+1]-l[i-1],rng.normal(size=3))); h=size*rng.uniform(.7,1.3); out.append(ball(l[i]+d*(r[i]+h*1.5),h,None,7)); out.append(pipe(np.stack([l[i]+d*(r[i]*.6),l[i]+d*(r[i]+h*.7),l[i]+d*(r[i]+h*1.5)]),h*.36,5,None,False))
    return out
def soma(c,r,roots,seed,step):
    """The body of a nerve cell, drawn out towards every arm."""
    f=lambda p: (lambda d: d+.03*r*waves(p,r*.5,seed))(__import__("functools").reduce(lambda d,q: smin(d,rods(p,[(*c,r*.55),(*(c+q[0]*r*1.05),q[1]*1.7),(*(c+q[0]*r*2.),q[1])],r*.2),r*.45),roots,np.linalg.norm((p-c)/V3(1,1.06,.92),axis=1)-r))
    return surface(f,c-r*2.15,c+r*2.15,step)
def neuron():
    rng=np.random.default_rng(31); c=V3(-.52,.30,0); r=.115; lines=[]; tips=[]; roots=[]
    way=[(-.75,.75,.1),(.1,1,.25),(.72,.75,-.2),(-1,.12,-.3),(-.85,-.55,.35),(-.25,-1,-.25),(.25,.2,1),(-.2,-.35,-1),(-.35,.55,.85)]
    for i,d in enumerate(way): d=unit(V3(*d)); w=rng.uniform(.026,.036); roots.append((d,w)); branch(rng,c+d*r*1.9,d,w,rng.uniform(.20,.25),4,lines,tips,.52,.0042,d)
    # The long arm out, wrapped in a string of sleeves with bare gaps, and its ends with a bud on each.
    go=unit(V3(.85,-.55,.1)); roots.append((go,.034)); ax=curve([c+go*r*1.8,c+V3(.42,-.26,.05),c+V3(.80,-.30,.09),c+V3(1.12,-.52,.03),c+V3(1.40,-.86,-.03)],900); s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(ax,axis=0),axis=1))]; core=[(ax[::6],np.full(150,.0145))]; sleeves=[]
    many=9; a0=.13; w=(s[-1]-a0-.04)/many
    for i in range(many):
        g=(s>a0+i*w+.012)&(s<a0+(i+1)*w-.012); p=ax[g][::2]; t=np.linspace(0,1,len(p)); wide=.036*(1-(2*t-1)**8*.35)*(1+.06*np.sin(t*9+i)); sleeves.append(pipe(p,wide,40,lambda q,b,i=i: .0032*np.sin(b*2+q*30+i)+.0045*np.exp(-((q-.5)/.09)**2)*(1+np.cos(b+i))))
    end=[]; tt=[]; d=unit(ax[-1]-ax[-30])
    for i in range(6): branch(rng,ax[-1],unit(d+rng.normal(size=3)*.55),.011,.13,2,end,tt,.6,.0045)
    ends=[ball(p+q*.014,rng.uniform(.019,.027),lambda u,i=i: .12*waves(u,1.2,i),14) for i,(p,q) in enumerate(tt)]
    pipes=lambda L,n: [pipe(l,w,n) for l,w in L]
    return fit([("body",[soma(c,r,roots,5,.0085)],11000,1.5,0,None),("arms",pipes(lines,12),46000,1.55,0,None),("buds",buds(rng,lines,.034,.0062),15000,1.5,1,None),("axon",pipes(core+end,14),7000,1.6,0,None),("sleeves",sleeves,17000,1.35,0,None),("ends",ends,7000,1.7,0,None)],2.5)
def net():
    rng=np.random.default_rng(9); P=[]; body=[]; lines=[]; far=[]; knobs=[]
    spots=[(-.78,.42,.10),(-.12,.62,-.30),(.62,.46,.18),(-.50,-.36,-.20),(.16,-.08,.26),(.82,-.40,-.14),(.10,-.72,-.10)]
    for i,q in enumerate(spots):
        c=V3(*q); r=rng.uniform(.060,.078); roots=[]; ds=unit(spread(7)@turned(rng.normal(size=3)).T+rng.normal(size=(7,3))*.25)
        for d in ds: w=rng.uniform(.015,.021); roots.append((d,w)); branch(rng,c+d*r*1.9,d,w,rng.uniform(.125,.16),3,lines,[],.55,.0036)
        P.append((c,r,roots)); body.append(soma(c,r,roots,i,.0062))
    # Every cell reaches out to its neighbours and ends in a small bunch of buds on them.
    for i,j in ((0,1),(1,2),(0,3),(3,4),(4,2),(4,5),(1,4),(3,6),(6,5),(6,4),(2,5),(5,1)):
        a,b=P[i][0],P[j][0]; d=unit(b-a); mid=(a+b)/2+rng.normal(size=3)*.09; l=curve([a+d*P[i][1]*.8,a*.7+b*.3+rng.normal(size=3)*.04,mid,a*.25+b*.75+rng.normal(size=3)*.03,b-d*P[j][1]*1.9],90); far.append((l,np.linspace(.0105,.0065,90)*(1+.12*np.sin(np.linspace(0,1,90)*40))))
        for _ in range(5): e=b-d*P[j][1]*1.12+unit(np.cross(d,rng.normal(size=3)))*rng.uniform(.01,.05); far.append((curve([l[-1],(l[-1]+e)/2+rng.normal(size=3)*.008,e],46),np.linspace(.005,.004,46))); knobs.append(ball(e,.0125,None,10))
    return fit([("body",body,19000,1.55,0,None),("arms",[pipe(l,w,10) for l,w in lines],50000,1.5,0,None),("buds",buds(rng,lines,.05,.0052)+knobs,13000,1.5,1,None),("far",[pipe(l,w,10) for l,w in far],18000,1.7,0,None)],2.5)

def eye():
    rng=np.random.default_rng(14); R=.70; IRIS=.40; PUPIL=.155; front=np.sqrt(R*R-IRIS*IRIS); vessels=[]
    def white(p): return smax(np.linalg.norm(p,axis=1)-R-.004*waves(p,.3,1),smin(np.linalg.norm(p-V3(0,0,front+.09),axis=1)-.398,9.,.01)*-1,.02)
    # Vessels hug the ball. They come from the corners and thin out before they reach the iris.
    hug=lambda p,h=.0035: unit(p)*(R+h)
    def vessel(p,d,r,length,depth):
        pts=[p]
        for _ in range(9): d=unit(d+rng.normal(size=3)*.34); p=hug(p+d*length/9); d=unit(d-unit(p)*(d@unit(p))); pts.append(p)
        l=curve(pts,60)
        if (np.hypot(l[:,0],l[:,1])<IRIS+.035)[l[:,2]>0].any(): l=l[:max(8,int(np.argmax((np.hypot(l[:,0],l[:,1])<IRIS+.035)&(l[:,2]>0))))]
        vessels.append((l,np.linspace(r,r*.6,len(l))))
        if depth and len(l)==60:
            for s in (1,-1): vessel(p,unit(d+np.cross(d,unit(p))*s*rng.uniform(.3,.7)),r*.62,length*.72,depth-1)
    for i in range(20): a=i*2*np.pi/20+rng.normal()*.13; q=hug(V3(np.cos(a)*.93,np.sin(a)*.93,rng.uniform(-.55,.15))); to=V3(np.cos(a)*.6,np.sin(a)*.6,.8)-q; vessel(q,unit(to-unit(q)*(to@unit(q))),rng.uniform(.006,.0095),.30,3)
    # The iris: threads from the rim to the pupil, a wavy ridge part of the way in, and small hollows between.
    m,k=90,720; q=np.linspace(0,1,m)[:,None]; a=(np.arange(k)*2*np.pi/k)[None]; th=a+.05*np.sin(a*9+q*5)*q; ridge=.36+.05*np.sin(a*11)+.03*np.sin(a*23+1); f=.5+.5*np.sin(th*78+2.2*np.sin(a*13+q*7)); g=.5+.5*np.sin(th*41+1.7*np.sin(a*7-q*4))
    lift=.020*np.exp(-((q-ridge)/.07)**2)+.012*f*ease(.02,.2,q)*(1-ease(.9,1,q))+.012*g*ease(ridge,ridge+.15,q)-.018*(np.sin(a*17+1)*np.sin(q*9+a*3)>.72)*ease(ridge+.05,ridge+.2,q)
    rad=PUPIL+(IRIS-.012-PUPIL)*q; v=np.stack(np.broadcast_arrays(rad*np.cos(a),rad*np.sin(a),front-.075+.055*q**2+lift),-1).reshape(-1,3); i,j=np.meshgrid(np.arange(m-1),np.arange(k),indexing="ij"); x=i*k+j; y=i*k+(j+1)%k; iris=(v,np.concatenate([np.stack([x,x+k,y],-1).reshape(-1,3),np.stack([y,x+k,y+k],-1).reshape(-1,3)]))
    b=np.arange(361)*2*np.pi/360; edge=lambda r,z,w: pipe(np.stack([r*np.cos(b),r*np.sin(b),np.full(361,z)],1),w,16,None,False); rims=[edge(IRIS+.004,front-.006,.0135),edge(PUPIL,front-.07,.0085)]
    # Six muscles turn it. Four run straight back to where the nerve leaves, two pull from the side.
    straps=[]; root=V3(-.16,-.02,-1.52)
    def strap(pts,wide,flat,seed):
        l=curve(pts,240); d,u,v=frame(l); t=np.linspace(0,1,240); out=unit(l-V3(0,0,-.2)*0-np.stack([np.interp(t,[0,1],[0,root[0]]),np.zeros(240),l[:,2]],1)); s=np.arctan2((v*out).sum(1),(u*out).sum(1))
        fat=wide*(.62+.38*np.sin(np.pi*np.clip(t*1.05,0,1))**.8)*(1-.55*ease(.72,1,t))
        def rel(tt,a): n=(np.broadcast_to(tt,np.broadcast(tt,a).shape)*239).astype(int); b=a-s[n]; w=fat[n]; e=1/np.sqrt((np.cos(b)/(flat*(1+.9*ease(.1,.55,tt)*(1-ease(.75,1,tt)))))**2+np.sin(b)**2); return w*(e*(1+.07*np.sin(b*17+tt*9+seed)+.05*np.sin(b*29-tt*13)))-.001
        straps.append(pipe(l,.001,72,rel))
    for i in range(4):
        a=i*np.pi/2; o=V3(np.cos(a),np.sin(a),0); strap([o*.525+V3(0,0,.475),o*.665+V3(0,0,.27),o*.735+V3(0,0,-.05),o*.62+V3(-.04,0,-.55),o*.36+V3(-.10,0,-1.05),root+o*.085],.155,.13,i)
    strap([V3(.30,.60,-.25),V3(.02,.735,-.06),V3(-.42,.73,.16),V3(-.66,.60,.20)],.10,.13,7); strap([V3(.42,-.50,-.32),V3(.10,-.735,-.05),V3(-.34,-.74,.14),V3(-.62,-.62,.18)],.10,.13,8)
    cord=[]; line=curve([V3(-.05,0,-.64),V3(-.09,-.01,-.95),V3(-.14,-.02,-1.30),V3(-.24,-.04,-1.72)],130); d,u,v=frame(line)
    for i in range(90): q=.088*np.sqrt((i+.5)/90); b=i*2.39996+np.linspace(0,1.3,130); w=q*(1+.5*np.linspace(0,1,130)**3); cord.append(pipe(line+u*(w*np.cos(b))[:,None]+v*(w*np.sin(b))[:,None],.0085,7))
    parts=[("white",[surface(white,(-.75,)*3,(.75,)*3,.0115)],30000,.80,0,None),("vessels",[pipe(l,w,8) for l,w in vessels if len(l)>7],12000,1.8,1,None),("iris",[iris],30000,1.75,0,None),("rims",rims,3500,1.7,1,None),("straps",straps,26000,1.15,1,lambda p: ease(-1.02,-.62,p[:,2])),("cord",cord,9000,1.7,2,lambda p: ease(-1.12,-.75,p[:,2]))]
    P=.80; return [(n,[(v*P+V3(0,0,.18),t) for v,t in ms],*r) for n,ms,*r in parts]

def cell():
    rng=np.random.default_rng(6); E=V3(1.02,.90,.84); shell=lambda p: (np.linalg.norm(p/E,axis=1)-1)*.86; skin=pebbles(.075,5); parts=[]; CUT=.10
    edge=lambda p: p[:,2]-CUT-.018*waves(p,.7,3)
    # A thick skin of two layers, cut open in front, with small receivers on the outside.
    bowl=surface(lambda p: smax(np.minimum(abs(shell(p)+.004)-.0125,abs(shell(p)+.042)-.0125)+.004*skin(p)**2,edge(p),.006),(-1.1,-1,-.95),(1.1,1,.2),.0125); parts.append(("skin",[bowl],42000,1.25,1,None)); bits=[]
    for d in unit(spread(190)+rng.normal(size=(190,3))*.07):
        q=d*E/np.linalg.norm(d); q=d/np.linalg.norm(d/E)
        if q[2]>CUT-.03: continue
        n=unit(q/E**2); h=rng.uniform(.035,.06); side=unit(np.cross(n,rng.normal(size=3))); bits+=[pipe(np.stack([q,q+n*h*.5,q+n*h]),.0065,8),pipe(np.stack([q+n*h,q+n*h*1.35+side*h*.35]),.0065,8),pipe(np.stack([q+n*h,q+n*h*1.35-side*h*.35]),.0065,8)]
    parts.append(("bits",bits,6000,1.4,1,None))
    # The core, opened up, with its own small core and threads of DNA inside.
    c=V3(-.20,.06,-.12); pores=pebbles(.05,7); N=.325; open_=lambda p: (p-c)@unit(V3(.34,.16,1))-.10
    parts.append(("core",[surface(lambda p: smax(abs(np.linalg.norm(p-c,axis=1)-N)-.017+.008*pores(p)**2,open_(p),.008),c-.38,c+.38,.0085)],17000,1.35,0,None))
    knob=pebbles(.035,8); parts.append(("heart",[surface(lambda p: np.linalg.norm(p-c-V3(.05,.02,.0),axis=1)-.112+.014*knob(p)**2-.01*waves(p,.12,2),c-.2,c+.2,.0065)],8000,1.6,0,None)); threads=[]
    for i in range(17):
        p=c+unit(rng.normal(size=3)*V3(1,1,.7)-V3(0,0,.3))*.21; d=unit(rng.normal(size=3)); pts=[p]
        for _ in range(9):
            d=unit(d+rng.normal(size=3)*.7-(p-c)*1.6); q=p+d*.055
            if np.linalg.norm(q-c)>.275 or open_(q[None])[0]>-.01: d=unit(c-V3(0,0,.1)-p); q=p+d*.05
            p=q; pts.append(p)
        l=curve(pts,110); t=np.linspace(0,1,110); threads.append(pipe(l,.0125*(1+.25*np.sin(t*70)),10))
    parts.append(("threads",threads,8000,1.35,0,None))
    # Folded sheets lie round the core, open at the cut, so their edges show as wavy lines.
    def sheets(p):
        q=p-c; r=np.linalg.norm(q*V3(1,1,.95),axis=1); a=np.arctan2(q[:,1],q[:,0]); w=.018*np.sin(a*7+r*9)+.012*np.sin(a*13+p[:,2]*9)+.016*waves(p,.35,4); d=9.
        for k in range(5): d=np.minimum(d,abs(r-w-.385-.052*k)-.0105)
        away=np.cos(a-3.75); gone=(.05+.35*ease(.36,.62,r)-away)*.25; holes=(.62-abs(waves(p,.16,9)))*-.05-.0; return smax(smax(smax(d,gone,.01),edge(p)+.03,.008),shell(p)+.085,.01)
    parts.append(("sheets",[surface(sheets,(-1,-.9,-.8),(.5,.75,.15),.0105)],38000,1.45,0,None))
    # A stack of curved plates that packs and sends things off.
    g0=V3(.47,.38,-.05); G=turned(V3(.62,.78,0)); 
    def plates(p):
        q=(p-g0)@G; d=9.
        for k in range(6): h=(k-2.5)*.036; w=.205-.022*abs(k-2.2); rr=np.hypot(q[:,0],q[:,2]*1.05); d=np.minimum(d,smax(abs(q[:,1]-h+1.25*q[:,0]**2+.9*q[:,2]**2-.008*np.sin(q[:,0]*31+k))-.0105-.008*ease(w-.05,w,rr),rr-w,.012))
        return smax(d,edge(p)+.01,.006)
    parts.append(("plates",[surface(plates,g0-.29,g0+.29,.0075)],13000,1.5,0,None))
    # Power stations, cut lengthwise so the folds inside them show.
    def power(p,L,seed):
        t=capsule(p,(-L,0,0),(L,0,0),.085)+.006*waves(p,.16,seed); s=(p[:,0]+.012*np.sin(p[:,1]*42+seed)); f=np.mod(s,.040)/.040; row=np.floor(s/.040)%2; folds=smax(smax(abs(f-.5)*.040-.0072,t+.014,.004),np.where(row>0,p[:,1]-.040,-p[:,1]-.040),.004); return smax(np.minimum(abs(t)-.0095,folds),p[:,2]-.018,.005)
    powers=[]; where=[(.62,-.02,.02,.5),(.40,-.32,.0,-.55),(.10,-.62,.02,.15),(-.42,-.60,.0,-.4),(.66,-.38,-.06,1.2),(-.05,.62,.0,.12),(-.58,.50,-.02,.75),(.18,.36,-.02,1.9),(.36,.02,-.12,2.6)]
    for i,(x,y,z,a) in enumerate(where):
        L=(.085,.105,.07)[i%3]; m=surface(lambda p: power(p,L,i),(-L-.11,-.11,-.11),(L+.11,.11,.05),.0062); ca,sa=np.cos(a),np.sin(a); Rm=np.array([[ca,-sa,0],[sa,ca,0],[0,0,1.]])@np.array([[1,0,0],[0,np.cos(.12*(i%3-1)),-np.sin(.12*(i%3-1))],[0,np.sin(.12*(i%3-1)),np.cos(.12*(i%3-1))]]); powers.append(put(m,Rm,(x,y,z)))
    parts.append(("powers",powers,34000,1.55,0,None)); balls=[]; dots=[]; held=[V3(*w[:3]) for w in where]
    for i in range(900):
        p=rng.uniform(-1,1,3)*E*V3(1,1,.45)-V3(0,0,.12); small=i>260; r=rng.uniform(.010,.015) if small else rng.uniform(.026,.062)
        if shell(p[None])[0]>-.10-r or p[2]>.04 or np.linalg.norm(p-c)<.36+r or sheets(p[None])[0]<r+.004 or np.linalg.norm(p-g0)<.20+r or min(np.linalg.norm(p-h) for h in held)<(.135+r): continue
        if small: dots.append(ball(p,r,None,8)); held.append(p) if False else None
        elif len(balls)<26: balls.append(ball(p,r,lambda u,s=i: .09*waves(u,.7,s),26)); held.append(p)
    rods9=[]
    for o,ax in ((V3(.20,.17,.02),V3(1,.2,.1)),(V3(.27,.10,.03),V3(.1,.3,1))):
        T=turned(ax)
        for k in range(9): b=k*2*np.pi/9; e=V3(np.cos(b)*.032,0,np.sin(b)*.032); rods9.append(pipe(np.stack([o+T@(e+V3(0,h,0)) for h in (-.055,0,.055)]),.0088,8))
    wires=[]
    for d in unit(spread(46)): 
        a=V3(.23,.13,-.06); far=d/np.linalg.norm(d/E)*.93
        if far[2]>-.05: continue
        l=curve([a,a*.5+far*.5+rng.normal(size=3)*.06,far],70); keep=np.linalg.norm(l-c,axis=1)>N+.03
        if keep.all(): wires.append(pipe(l,.0052,6))
    parts+=[("balls",balls,11000,1.5,0,None),("dots",dots,6000,1.4,1,None),("barrels",rods9,3500,1.6,1,None),("wires",wires,3500,.9,1,None)]
    return parts

LUNG=np.array([[.873,.3,.23,.02],[.802,.43,.165,.12],[.649,.58,.12,.21],[.425,.73,.1,.3],[.142,.85,.115,.36],[-.177,.93,.15,.39],[-.496,.97,.15,.41],[-.779,.965,.15,.4],[-1.18,.88,.15,.37]])
def lungs():
    rng=np.random.default_rng(12)
    def at(y,k):
        i=np.zeros(len(y),int)
        for j in range(1,len(LUNG)-1): i[y<LUNG[j,0]]=j
        t=np.minimum(1,(LUNG[i,0]-y)/(LUNG[i,0]-LUNG[i+1,0])); g=lambda j: LUNG[np.clip(j,0,len(LUNG)-1),k]; a,b,c,d=g(i-1),g(i),g(i+1),g(i+2); return b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)))
    orb=lambda p,c,r: (lambda q: (lambda k0,k1: k0*(k0-1)/(k1+1e-9))(np.linalg.norm(q/np.array(r),axis=1),np.linalg.norm(q/np.array(r)**2,axis=1)))(p-np.array(c))
    # Both have the same shallow hollow for the heart and sit on a dome. This outline is settled, so leave it as it is.
    def one(p):
        q=np.stack([abs(p[:,0])/1.01,p[:,1],p[:,2]],1); y=np.minimum(q[:,1],.873); out,inn=at(y,1),at(y,2); cx=inn+.36*(out-inn); w=out-cx; k=np.hypot((q[:,0]-cx)/w,(q[:,2]+.04)/at(y,3)); d=np.maximum((k-1)*w,q[:,1]-.873)*.85
        d=smax(d,inn-q[:,0],.05); d=smax(d,-orb(q,(-.06,-.31,.2),(.31,.4,.8)),.09); return smax(d,-orb(q,(.38,-1.28,.1),(.74,.64,.78)),.13)
    def crease(p): w=.05*np.sin(p[:,0]*5+p[:,2]*4); s=abs(p[:,1]+.14-p[:,2]*.95+w)*.75; return np.where((p[:,0]<0)&(p[:,2]>-.05),np.minimum(s,abs(p[:,1]-.1+p[:,2]*.1+w*.8)),s)
    tiles=pebbles(.115,3,(-1.2,-1.4,-.7),(1.2,1.1,.7)); hull=surface(lambda p: one(p)+.012*waves(p,.6,2)+.034*np.exp(-(crease(p)/.016)**2)+.007*tiles(p)**3,(-1.08,-1.2,-.52),(1.08,.96,.52),.0125)
    tree=[]; n=620
    for s in (1,-1):
        main=V3(s*.30,.125,-.02); q=rng.uniform((.08,-1.15,-.44),(1.,.9,.44),(60000,3))*V3(s,1,1); q=q[one(q)<-.032]; keep=[q[0]]
        for p in q:
            if len(keep)>=n: break
            if min(np.linalg.norm(np.array(keep)-p,axis=1))>.062: keep.append(p)
        pts=[main]; up=[-1]; far=[0.]; way=[unit(V3(s*.8,-.45,-.1))]
        for p in sorted(keep,key=lambda p: np.linalg.norm(p-main)): e=np.linalg.norm(np.array(pts)-p,axis=1); j=int(np.argmin(e+.30*np.array(far))); up.append(j); far.append(far[j]+e[j]); pts.append(p)
        load=np.ones(len(pts))
        for i in range(len(pts)-1,0,-1): load[up[i]]+=load[i]
        fat=lambda l: max(.0042,.040*(l/load[0])**.42); way=[way[0]]+[None]*(len(pts)-1)
        for i in range(1,len(pts)):
            a=pts[up[i]]; b=pts[i]; L=np.linalg.norm(b-a); l=curve([a,(a+b)/2+way[up[i]]*L*.16+rng.normal(size=3)*L*.05,b],16); way[i]=unit(l[-1]-l[-3]); tree.append(pipe(l,np.linspace(fat(load[i]*1.3),fat(load[i]),16),9,None,False))
    rings=lambda many: (lambda t,a: .0085*np.sign(np.cos(2*np.pi*(t*many+.04*np.sin(a*2+t*31))))*abs(np.cos(2*np.pi*(t*many+.04*np.sin(a*2+t*31))))**.5)
    windpipe=[pipe(curve([(.004,.96,.03),(-.004,.65,.01),(0,.36,0)],300),.070,48,rings(9.5),False)]+[pipe(curve([(0,.40,0),(s*.09,.29,-.008),(s*.19,.20,-.012),(s*.30,.125,-.02)],200),np.linspace(.056,.041,200),40,rings(7),False) for s in (1,-1)]
    return fit([("hull",[hull],42000,.62,0,None),("tree",tree,50000,1.9,1,None),("windpipe",windpipe,7000,1.0,1,None)],2.1)

SHAPES=dict(blood=blood,virus=virus,dna=dna,neuron=neuron,net=net,eye=eye,cell=cell,lungs=lungs)
if __name__=="__main__":
    for k in sys.argv[1:]: quick(k[1:]) if k[0]=="?" else bake(k)
