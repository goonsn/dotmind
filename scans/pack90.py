import sys,os,time; exec(open("bake.py").read()); exec(open("teeth.py").read());
# name: (surface parts, inside parts, how many dots on each)
VEINS=["right hepatic vein","left hepatic vein","right portal vein","left portal vein","hepatic artery proper","anterior inferior segmental tributary of middle hepatic vein","right hepatic duct","left hepatic duct","common hepatic duct"]
def liver_split():
    a=ids(["liver"]); inner=set(ids(VEINS)); return [x for x in a if x not in inner],[x for x in a if x in inner]
def recipe(k):
    if k=="skull": return [x for x in ids(["skull"]) if x>="FJ3199" and x!="FJ3201" and x!="FJ2772"]+teeth(),[],110000,0
    if k=="liver": s,i=liver_split(); return s+ids(["gallbladder"]),i,40000,34000
    if k=="hand": return ids(["right hand"])+ids(["right radius","right ulna"]),[],52000,0
    if k=="gut": return ids(["duodenum","jejunum","ileum","ascending colon","transverse colon","descending colon","rectum","appendix"]),[],70000,0

OUT="C:/Claude projects/dotmind/web/public/scans"
def solid(fs,cell,sink,k,seen):
    """A rough copy, a little inside the real thing. It only hides what lies behind it."""
    V=[];T=[];n0=0; made=[]
    for f in fs:
        v,t=obj(f); c=np.cross(v[t[:,1]]-v[t[:,0]],v[t[:,2]]-v[t[:,0]]); vn=np.zeros_like(v)
        for j in range(3): np.add.at(vn,t[:,j],c)
        vn/=np.linalg.norm(vn,axis=1,keepdims=True)+1e-12; made.append((v,vn,t))
    # Only what can be seen from outside counts: the inside of the skull would push through. All parts are looked at in one go.
    open_=openness(np.concatenate([m[0] for m in made]),np.concatenate([m[1] for m in made]),over=seen,dirs=60,res=150)>.04; at=0
    for v,vn,t in made:
        ok=open_[at:at+len(v)]; at+=len(v); t=t[ok[t].all(1)]
        if not len(t): continue
        v=v-vn*sink
        q=np.floor(v/cell).astype(int); _,inv=np.unique(q,axis=0,return_inverse=True); inv=inv.ravel(); m=inv.max()+1; w=np.bincount(inv,minlength=m); c=np.stack([np.bincount(inv,v[:,j],m)/w for j in range(3)],1)
        t=inv[t]; t=t[(t[:,0]!=t[:,1])&(t[:,1]!=t[:,2])&(t[:,0]!=t[:,2])]; s=np.sort(t,1); _,u=np.unique(s,axis=0,return_index=True); V.append(c); T.append(t[u]+n0); n0+=m
    return np.concatenate(V),np.concatenate(T)
def save(k,P,N,O,G,A,core=None,ways=()):
    big={"skull":2.05,"liver":2.15,"eye":2.7,"foot":2.5,"neuron":2.55,"net":2.55,"dna":2.45,"cell":2.25,"skeleton":2.45,"heart":2.2,"blood":2.3}.get(k,2.1); lo,hi=P.min(0),P.max(0); c=(lo+hi)/2; 
    sc=big/((hi-lo)[2] if k=="skull" else (hi-lo).max())
    turn=lambda p: np.stack([(p[:,0]-c[0]),(p[:,2]-c[2]),-(p[:,1]-c[1])],1)*sc     # y up, z to the front
    i16=lambda a,m: np.clip(np.round(np.asarray(a)*m),-32767,32767).astype("<i2")
    face=np.stack([N[:,0],N[:,2],-N[:,1]],1); n=len(P); cv,ct=core if core else (np.zeros((0,3)),np.zeros((0,3),int)); w=len(ways)
    way=np.array([[*turn(np.array([a]))[0],*turn(np.array([b]))[0]] for a,b,*_ in ways]).reshape(-1,6); wm=np.array([[x*sc for x in r[2:]] for r in ways]).reshape(-1,4)
    assert len(cv)<65536
    os.makedirs(OUT,exist_ok=True)
    with open(f"{OUT}/{k}.bin","wb") as f:
        f.write(np.array([n,int((G==2).sum()),len(cv),len(ct),w,0],"<u4").tobytes())
        f.write(i16(turn(P),16000).tobytes()); f.write(i16(A*sc,8000).tobytes()); f.write(i16(turn(cv) if len(cv) else cv,16000).tobytes()); f.write(ct.astype("<u2").tobytes()); f.write(i16(way,16000).tobytes()); f.write(i16(wm[:,:2],8000).tobytes()); f.write(i16(wm[:,2:],500000).tobytes())
        f.write(np.round(face*127).astype("i1").tobytes()); f.write(np.clip(np.round(O*150),0,255).astype("u1").tobytes()); f.write(G.astype("u1").tobytes())
    print(k,"n",n,"core",len(cv),len(ct),"kB",os.path.getsize(f"{OUT}/{k}.bin")//1000,"tone",np.percentile(O,[5,50,95]).round(2),"scale",round(sc,5))
def pack(k):
    rng=np.random.default_rng(5); s,i,ns,ni=recipe(k); D=[]; core=None; ways=[]
    for part,(fs,n) in enumerate(((s,ns),(i,ni))):
        if not n: continue
        P,N=sample(fs,n*3,rng);
        whole=P; size=np.ptp(P,axis=0).max(); ao=openness(P,N); keep=ao>(.05 if k!='liver' else .015); P,N,ao=P[keep],N[keep],ao[keep]; e=edges(P,N,size*.006)
        rate=np.clip(1+30*np.maximum(e,0),1,3)*(1 if k=='liver' else np.clip(.35+1.5*ao,.4,1.5)); q=thin(P,None,min(n,len(P)//2),rng,rate); tone=(.10+.90*np.clip(ao*1.6,0,1)**1.5)*np.clip(1+4.9*e,.3,1.7)
        D.append([P[q],N[q],tone[q],np.full(len(q),part),np.zeros(len(q))]); print(k,part,len(q),flush=True)
    if k=="skull": core=solid(s,4,3.2,k,whole)
    P,N,O,G,A=[np.concatenate(x) for x in zip(*D)]
    save(k,P,N,O,G,A,core,ways)
if __name__=="__main__":
    for k in sys.argv[1:]: pack(k)
