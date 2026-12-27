# Teeth aren't in the set, so they are shaped here along the real edges of both jaws.
def tooth(c,along,out,w,d,h,up,kind):
    n=22; m=14; v=[]; t=[]
    for j in range(m+1):
        a=j/m                                   # 0 at the gum, 1 at the biting edge
        wide=.74+.26*np.sin(min(1,a*1.5)*np.pi/2); deep=1-(.62*a if kind=="i" else .35*a if kind=="c" else .04*a)
        if a>.86: k=(a-.86)/.14; q=np.sqrt(max(0,1-k*k*.93)); wide*=q; deep*=q
        for i in range(n):
            b=2*np.pi*i/n; cx,sy=np.cos(b),np.sin(b); e=.62
            x=np.sign(cx)*abs(cx)**e*w/2*wide; y=np.sign(sy)*abs(sy)**e*d/2*deep
            z=a*h
            if kind=="m" and a>.8: z-=1.3*(1-min(1,(x/(w/2))**2*1.6))*(a-.8)/.2
            v.append(c+along*x+out*y+np.array([0,0,1.])*z*up)
    v.append(np.mean(v[-n:],axis=0)); top=len(v)-1
    for j in range(m):
        for i in range(n):
            a,b=j*n+i,j*n+(i+1)%n; t+= [(a,b,a+n),(b,b+n,a+n)]
    for i in range(n): t.append((m*n+i,m*n+(i+1)%n,top))
    v=np.array(v); t=np.array(t); c0=v.mean(0); f=np.cross(v[t[:,1]]-v[t[:,0]],v[t[:,2]]-v[t[:,0]])
    bad=((v[t].mean(1)-c0)*f).sum(1)<0; t[bad]=t[bad][:,::-1]; return v,t
def row(line,sizes,up,name):
    line=np.array(line,float); s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(line,axis=0),axis=1))]; k=s[-1]/sum(w for w,*_ in sizes); u=0; made=[]
    for i,(w,d,h,kind) in enumerate(sizes):
        w*=k; at=lambda q: np.array([np.interp(q,s,line[:,j]) for j in range(3)])
        c=at(u+w/2); al=at(min(s[-1],u+w*.9))-at(u+w*.1); al[2]=0; al/=np.linalg.norm(al); out=np.array([al[1],-al[0],0]); u+=w
        for side in (1,-1):
            f=np.array([side,1,1.]); EXTRA[f"{name}{i}{side}"]=tooth(c*f,al*f,out*f,w*.95,d,h,up,kind); made.append(f"{name}{i}{side}")
    return made
def teeth():
    up=row([(0,-180,1467),(6,-179,1467),(14,-175.5,1467),(20.5,-169,1467),(23.6,-161,1467.5),(24.6,-152,1468.5),(25,-136,1470)],[(8.6,6.5,11,"i"),(6.6,6,10,"i"),(7.8,7.5,11,"c"),(7,8.5,9,"p"),(6.8,8.5,8.5,"p"),(10,10.5,8.5,"m"),(9.6,10.5,8,"m")],-1,"tu")
    lo=row([(0,-175,1446),(5,-174.3,1446),(11.5,-171.3,1447),(17,-165,1448),(20.5,-157,1449.5),(23.5,-148,1451.5),(27.5,-138,1456)],[(5.4,6,9.5,"i"),(5.9,6,9.5,"i"),(6.8,7.5,10.5,"c"),(7,7.5,9.5,"p"),(7.1,8,9,"p"),(11,10,8,"m"),(10.5,9.5,6.5,"m")],1,"tl")
    return up+lo
