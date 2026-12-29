"""Builds the game's people from MakeHuman CC0 data + retargets locomotion clips.
usage: make_people.py <scratch dir with dl/ and Xbot.glb> <out dir>"""
import sys,json,gzip,struct,io,os,numpy as np
from PIL import Image,ImageFilter
S,OUT=sys.argv[1:3]
D=S+'/dl/mpfb2/src/mpfb/data/'
MH=S+'/dl/makehuman/makehuman/data/'
P='mixamorig:'
# ---------- base mesh
V=[];VT=[];F={};g=None
for l in open(D+'3dobjs/base.obj'):
    t=l.split()
    if not t: continue
    if t[0]=='v':V.append([float(x) for x in t[1:4]])
    elif t[0]=='vt':VT.append([float(x) for x in t[1:3]])
    elif t[0]=='g':g=t[1]
    elif t[0]=='f':
        F.setdefault(g,[]).append([[int(x) for x in c.split('/')[:2]] for c in t[1:5]])
V=np.array(V);VT=np.array(VT)
F={k:np.array(v)-1 for k,v in F.items() if not k.startswith('joint')}   # (n,4,2)
def target(name):
    o=np.zeros_like(V)
    for l in gzip.open(D+'targets/'+name+'.target.gz','rt'):
        if l.startswith('#') or not l.strip():continue
        a=l.split();o[int(a[0])]=[float(x) for x in a[1:4]]
    return o
rig=json.load(open(D+'rigs/standard/rig.mixamo.json'))['bones']
wts=json.load(open(D+'rigs/standard/weights.mixamo.json'))['weights']
order=[]
def visit(n):
    order.append(n)
    for k,b in rig.items():
        if b['parent']==n:visit(k)
visit(P+'Hips'); bi={n:i for i,n in enumerate(order)}
par=[bi.get(rig[n]['parent'],-1) for n in order]
W=np.zeros((len(V),len(order)))
for n,l in wts.items():
    if n in bi:
        for i,w in l:W[i,bi[n]]=w
vg=json.load(open(D+'mesh_metadata/basemesh_vertex_groups.json'))
def pos(v,spec):
    s=spec['strategy']
    if s=='MEAN':return v[spec['vertex_indices']].mean(0)
    if s=='VERTEX':return v[spec['vertex_index']]
    if s=='CUBE':
        r=vg[spec['cube_name']][0];return v[r[0]:r[1]+1].mean(0)
    raise Exception(spec)
# ---------- glb reader (source clips)
def glb(p):
    b=open(p,'rb').read();n=struct.unpack('<I',b[12:16])[0]
    return json.loads(b[20:20+n]),b[28+n:]
def acc(j,b,i):
    a=j['accessors'][i];bv=j['bufferViews'][a['bufferView']]
    n={'SCALAR':1,'VEC3':3,'VEC4':4,'MAT4':16}[a['type']]
    return np.frombuffer(b,np.float32,a['count']*n,bv.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,n)
def q2m(q):
    x,y,z,w=q
    return np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])
def m2q(m):
    t=np.trace(m)
    if t>0:
        s=np.sqrt(t+1)*2;q=[(m[2,1]-m[1,2])/s,(m[0,2]-m[2,0])/s,(m[1,0]-m[0,1])/s,s/4]
    else:
        i=int(np.argmax(np.diag(m)));j,k=(i+1)%3,(i+2)%3
        s=np.sqrt(max(1e-12,1+m[i,i]-m[j,j]-m[k,k]))*2;q=[0,0,0,0]
        q[i]=s/4;q[3]=(m[k,j]-m[j,k])/s;q[j]=(m[j,i]+m[i,j])/s;q[k]=(m[k,i]+m[i,k])/s
    q=np.array(q);return q/np.linalg.norm(q)
def polar(m):
    u,_,v=np.linalg.svd(m);r=u@v
    return r if np.linalg.det(r)>0 else -r
sj,sb=glb(S+'/Xbot.glb')
sn=sj['nodes'];sname={n.get('name'):i for i,n in enumerate(sn)}
spar={c:i for i,n in enumerate(sn) for c in n.get('children',[])}
def world(over):
    M={}
    def w(i):
        if i in M:return M[i]
        n=sn[i];t,r,s=n.get('translation',[0,0,0]),n.get('rotation',[0,0,0,1]),n.get('scale',[1,1,1])
        if i in over:t=over[i].get('translation',t);r=over[i].get('rotation',r)
        m=np.eye(4);m[:3,:3]=q2m(r)*np.array(s);m[:3,3]=t
        M[i]=(w(spar[i])@m) if i in spar else m
        return M[i]
    return {n:w(sname[n]) for n in order if n in sname}
# rest pose = bind matrices, moved into the scene's frame
sk=sj['skins'][0];ibm=acc(sj,sb,sk['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1)
rest={}
for k,jn in enumerate(sk['joints']):
    nm=sn[jn].get('name')
    if nm in bi:rest[nm]=np.linalg.inv(ibm[k])
hr=rest[P+'Hips'][:3,3];hd=rest[P+'Head'][:3,3]
print('src rest hips',hr,'head',hd,'Larm',rest[P+'LeftArm'][:3,3],'Lhand',rest[P+'LeftHand'][:3,3],'toe',rest[P+'LeftToeBase'][:3,3]-rest[P+'LeftFoot'][:3,3])
idle0=world({})
# if bind space is not y-up, rotate it
up=(hd-hr)/np.linalg.norm(hd-hr)
B=np.eye(3)
if abs(up[2])>.8: B=np.array([[1,0,0],[0,0,1],[0,-1,0]])*np.array([1,1,1]); B=B if (B@up)[1]>0 else np.array([[1,0,0],[0,0,-1],[0,1,0]])
RR={n:B@polar(m[:3,:3]) for n,m in rest.items()};RP={n:B@m[:3,3] for n,m in rest.items()}
srcHip=RP[P+'Hips'][1]-min(RP[P+'LeftToeBase'][1],RP[P+'RightToeBase'][1])
child={P+'LeftArm':'LeftForeArm',P+'LeftForeArm':'LeftHand',P+'LeftHand':'LeftHandMiddle1',P+'LeftUpLeg':'LeftLeg',P+'LeftLeg':'LeftFoot',P+'LeftFoot':'LeftToeBase'}
for f in['Thumb','Index','Middle','Ring','Pinky']:
    for k in(1,2):child[P+f'LeftHand{f}{k}']=f'LeftHand{f}{k+1}'
child.update({k.replace('Left','Right'):v.replace('Left','Right') for k,v in list(child.items())})
unit=lambda a:a/np.linalg.norm(a)
def align(a,b):
    a,b=unit(a),unit(b);v=np.cross(a,b);c=a@b
    K=np.array([[0,-v[2],v[1]],[v[2],0,-v[0]],[-v[1],v[0],0]]);return np.eye(3)+K+K@K/(1+c)
# ---------- clips as world-axis deltas
def clips():
    out=[]
    for a in sj['animations']:
        if a['name'] not in('idle','walk','run','agree','headShake','sad_pose','sneak_pose'):continue
        tr={}
        for c in a['channels']:
            s=a['samplers'][c['sampler']];tr.setdefault(c['target']['node'],{})[c['target']['path']]=(acc(sj,sb,s['input'])[:,0],acc(sj,sb,s['output']))
        T=max(t[-1] for d in tr.values() for t,_ in d.values());n=max(2,int(round(T*(24 if a['name']!='idle' else 12)))+1)
        ts=np.linspace(0,T,n);Q=np.zeros((n,len(order),4));H=np.zeros((n,3))
        for f,t in enumerate(ts):
            ov={}
            for node,d in tr.items():
                ov[node]={}
                for p,(ti,va) in d.items():
                    if p=='scale':continue
                    k=min(max(np.searchsorted(ti,t)-1,0),len(ti)-1);k2=min(k+1,len(ti)-1)
                    u=0 if k2==k else np.clip((t-ti[k])/(ti[k2]-ti[k]),0,1);x,y=va[k],va[k2]
                    if p=='rotation' and x@y<0:y=-y
                    v=x*(1-u)+y*u
                    ov[node][p]=v/np.linalg.norm(v) if p=='rotation' else v
            M=world(ov);D_={}
            for n_ in order:D_[n_]=polar(M[n_][:3,:3])@RR[n_].T if n_ in M else None
            for i,n_ in enumerate(order):
                q=m2q((D_[order[par[i]]].T if par[i]>=0 else np.eye(3))@D_[n_])
                if f and q@Q[f-1,i]<0:q=-q
                Q[f,i]=q
            H[f]=M[P+'Hips'][:3,3]
        scale=1/ srcHip if srcHip<10 else 1/(srcHip)
        out.append((a['name'],ts,Q,H))
    return out
CL=clips()
# hips height unit: scene units vs bind units
for n,t,Q,H in CL: print(n,len(t),round(t[-1],3),'hip y',H[:,1].min(),H[:,1].max(),'drift z',H[-1]-H[0])
sceneHip=np.mean([H[:,1].mean() for n,t,Q,H in CL if n=='idle'])
# ---------- people
def macro(sex,race,old,musc,weight,h):
    v=V.copy()
    ages=[('young',1-old),('old',old)]
    for r,rw in race.items():
        for a,aw in ages:
            if aw>0:v=v+target(f'macrodetails/{r}-{sex}-{a}')*rw*aw
    m='averagemuscle' if musc==0 else('maxmuscle' if musc>0 else 'minmuscle');w='averageweight' if weight==0 else('maxweight' if weight>0 else 'minweight')
    for a,aw in ages:
        if aw<=0:continue
        for mm,mw in(('averagemuscle',1-abs(musc)),(m,abs(musc))):
            for ww,wq in(('averageweight',1-abs(weight)),(w,abs(weight))):
                if mw*wq>0:
                    try:v=v+target(f'macrodetails/universal-{sex}-{a}-{mm}-{ww}')*mw*wq*aw
                    except FileNotFoundError:pass
    return v
def smooth(v,faces,it,l=.5,pin=None):
    n=len(v);A=[set() for _ in range(n)]
    for f in faces:
        for i in range(4):A[f[i]].add(f[(i+1)%4]);A[f[(i+1)%4]].add(f[i])
    I=[(i,list(a)) for i,a in enumerate(A) if a and not(pin is not None and pin[i])]
    for _ in range(it):
        o=v.copy()
        for i,a in I:o[i]=v[i]*(1-l)+v[a].mean(0)*l
        v=o
    return v
def normals(v,quads):
    n=np.zeros_like(v);a,b,c,d=[v[quads[:,i]] for i in range(4)];fn=np.cross(c-a,d-b)
    for i in range(4):np.add.at(n,quads[:,i],fn)
    return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-9)
def compact(quads,*arr):
    u,inv=np.unique(quads,return_inverse=True);return inv.reshape(quads.shape),[a[u] for a in arr],u
def subdiv(v,q,*attrs):
    E={};A=[v]+list(attrs);new=[list() for _ in A];n=len(v)
    def mid(i,j):
        k=(min(i,j),max(i,j))
        if k not in E:
            E[k]=n+len(new[0])
            for a,l in zip(A,new):l.append((a[i]+a[j])/2)
        return E[k]
    out=[]
    for f in q:
        m=[mid(f[i],f[(i+1)%4]) for i in range(4)];c=n+len(new[0])
        for a,l in zip(A,new):l.append(a[f].mean(0))
        for i in range(4):out.append([f[i],m[i],c,m[i-1]])
    return [np.vstack([a,np.array(l)]) for a,l in zip(A,new)]+[np.array(out)]
def fnoise(p,seed=0):
    r=np.random.RandomState(seed);o=0
    for k in range(10):
        d=r.normal(size=3);d/=np.linalg.norm(d);o=o+np.sin(p@d*(r.uniform(.6,1.5))+r.uniform(0,6.28))
    return o/3.2
bodyQ=F['body'][:,:,0]
TS=1024
mask=lambda n:np.asarray(Image.open(D+f'textures/mpfb_{n}.jpg').convert('L').resize((TS*2,TS*2)),float)/255
LIPS,LIDS=mask('lips'),mask('eyelids')
UW=(.72,.28,.30,.44)   # uv window that holds the head (x,y,w,h)
def build(name,o):
    v=macro(o['sex'],o['race'],o.get('old',0),o.get('musc',0),o.get('weight',0),0)
    for t,w in o.get('t',{}).items():v=v+target(t)*w
    # joints
    J=np.array([pos(v,rig[n]['head']) for n in order])
    # pose to the clip's T pose
    G=[None]*len(order);NP=np.zeros_like(J)
    for i,n in enumerate(order):
        pR=G[par[i]] if par[i]>=0 else np.eye(3)
        NP[i]=J[i] if par[i]<0 else NP[par[i]]+pR@(J[i]-J[par[i]])
        if n in child and P+child[n] in RP:
            c=P+child[n];want=RP[c]-RP[n]
            G[i]=align(J[bi[c]]-J[i],want)
        else:G[i]=pR
    w=W/np.maximum(W.sum(1,keepdims=True),1e-9)
    G=np.array(G);T=NP-np.einsum('nij,nj->ni',G,J)
    allp=np.einsum('vn,nij,vj->vi',w,G,v)+w@T
    un=W.sum(1)<1e-6;allp[un]=v[un]
    foot=allp[:13380,1].min();allp[:,1]-=foot;NP[:,1]-=foot
    sc=o['h']/allp[:13380,1].max();allp*=sc;NP*=sc;v0=allp
    eyeL=v0[14598:14670].mean(0);eyeR=v0[14670:14742].mean(0);eye=(eyeL+eyeR)/2;cuv=VT[F['body'][:,:,1]].mean(1);on=LIPS[((1-cuv[:,1])*(TS*2-1)).astype(int).clip(0,TS*2-1),(cuv[:,0]*(TS*2-1)).astype(int).clip(0,TS*2-1)]>.5;mouth=v0[F['body'][on][:,:,0]].reshape(-1,3).mean(0)
    H=lambda n:NP[bi[P+n]]
    parts=[]
    # which body faces are hidden by clothes
    bp=v0[bodyQ].mean(1);bw=w[bodyQ].mean(1)
    B=lambda *ns:sum(bw[:,[i for i,k in enumerate(order) if k[len(P):].startswith(x)]].sum(1) for x in ns)
    head=B('Head')+0;neckY=H('Neck')[1]
    armx=np.abs(bp[:,0]);sh=abs(H('LeftArm')[0]);el=abs(H('LeftForeArm')[0]);wr=abs(H('LeftHand')[0])
    sleeve={'short':sh+(el-sh)*.72,'long':wr-.012}[o['sleeve']]
    ank=H('LeftFoot')[1];waist=H('Hips')[1]+.045
    hem={'trousers':ank+.0,'futa':ank+.07,'abaya':.02}[o['bottom']]
    vis=((bp[:,1]>neckY-.085)&(armx<sh*.55))|(armx>sleeve-.03)|((bp[:,1]<hem+.05)&(o['bottom']!='abaya'))
    if o.get('head')=='hijab': vis&=~((armx<sh)&(bp[:,1]<mouth[1]-.045)&(bp[:,1]>.5))
    # drop mouth cavity
    bq=bodyQ[vis];buv=F['body'][vis][:,:,1]
    # --- skin texture baked in uv space
    HT=TS;posmap=np.zeros((HT,HT,3));cov=np.zeros((HT,HT),bool)
    fmask=(VT[F['body'][:,:,1]].min((1,2))>.0)
    N=normals(v0,bodyQ);nm=np.zeros((HT,HT,3))
    for q,t in zip(bodyQ,F['body'][:,:,1]):
        uv=VT[t];
        x=(uv[:,0]-UW[0])/UW[2]*HT;y=(1-(uv[:,1]-UW[1])/UW[3])*HT
        if x.max()<0 or x.min()>HT or y.max()<0 or y.min()>HT:continue
        for tri in((0,1,2),(0,2,3)):
            X=x[list(tri)];Y=y[list(tri)];x0,x1=int(max(0,X.min()-1)),int(min(HT-1,X.max()+2));y0,y1=int(max(0,Y.min()-1)),int(min(HT-1,Y.max()+2))
            if x1<=x0 or y1<=y0:continue
            gx,gy=np.meshgrid(np.arange(x0,x1)+.5,np.arange(y0,y1)+.5);d=(Y[1]-Y[2])*(X[0]-X[2])+(X[2]-X[1])*(Y[0]-Y[2])
            if abs(d)<1e-9:continue
            a=((Y[1]-Y[2])*(gx-X[2])+(X[2]-X[1])*(gy-Y[2]))/d;b=((Y[2]-Y[0])*(gx-X[2])+(X[0]-X[2])*(gy-Y[2]))/d;c=1-a-b
            m=(a>-.08)&(b>-.08)&(c>-.08);idx=q[list(tri)]
            pp=a[...,None]*v0[idx[0]]+b[...,None]*v0[idx[1]]+c[...,None]*v0[idx[2]]
            nn=a[...,None]*N[idx[0]]+b[...,None]*N[idx[1]]+c[...,None]*N[idx[2]]
            posmap[y0:y1,x0:x1][m]=pp[m];cov[y0:y1,x0:x1][m]=True;nm[y0:y1,x0:x1][m]=nn[m]
    p=posmap;rng=np.random.RandomState(o.get('seed',1))
    skin=np.array(o['skin'],float)
    def blurn(s,amp):
        n=Image.fromarray((rng.rand(HT,HT)*255).astype('uint8')).filter(ImageFilter.GaussianBlur(s));a=np.asarray(n,float);return (a-a.mean())/(a.std()+1e-6)*amp
    ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
    C=skin*np.ones((HT,HT,3));C*=(1+blurn(1.2,.022)+blurn(14,.03)+blurn(3,.015))[...,None]
    X,Y,Z=p[...,0],p[...,1]-eye[1],p[...,2]-eye[2]
    k=(eye[1]-mouth[1])/.068   # face scale
    ax=np.abs(X)
    # warm cheeks/nose, darker sockets
    ch=np.exp(-(((ax-.036*k)/.02)**2+((Y+.035*k)/.018)**2));C*=(1+ch[...,None]*np.array([.05,-.05,-.05]))
    so=np.exp(-(((ax-.032*k)/.019)**2+((Y+.004*k)/.013)**2))*(Z>-.05);C*=(1-.24*so)[...,None]
    def pick(M):
        ix=((UW[0]+(np.arange(HT)+.5)/HT*UW[2])*TS*2).astype(int).clip(0,TS*2-1);iy=((1-(UW[1]+(1-(np.arange(HT)+.5)/HT)*UW[3]))*TS*2).astype(int).clip(0,TS*2-1)
        return M[np.ix_(iy,ix)]
    L=pick(LIPS)[...,None];C=C*(1-L*.75)+np.array(o.get('lip',skin*np.array([.86,.62,.58])))*L*.75
    print(name,'k',round(k,3))
    front=ss(-.075,-.03,Z)
    hair=np.array(o['hair'],float);strand=np.clip(1+blurn(.8,.25)+blurn(2,.12),.5,1.6)[...,None]
    # brows
    br=np.exp(-(((Y-(.0225+.004*np.sin(np.clip((ax-.012)/.045,0,1)*3.1))*k)/.0038)**2))*ss(.010,.016,ax)*(1-ss(.046*k,.056*k,ax))*front
    if o['sex']=='female':br*=.8
    C=C*(1-br[...,None]*.88)+hair*.9*strand*br[...,None]*.88
    lash=np.exp(-(((ax-.032*k)/.017)**2))*pick(LIDS);C*=(1-.35*lash)[...,None]
    my=mouth[1]-eye[1]
    # beard
    if o.get('beard',0):
        jaw=ss(.010,-.012,Y-(my+.012*k+np.clip((ax-.028)*1.1,0,.05)*k))         # below the cheek line
        side=ss(.05,.062,ax)*ss(.012,-.01,Y)*ss(-.115,-.085,Z)
        mst=np.exp(-(((Y-(my+.0145*k))/.0062)**2))*ss(.034*k,.026*k,ax)*front
        neck=ss(my-.085*k,my-.05*k,Y)
        be=np.clip(np.maximum(np.maximum(jaw*ss(-.12,-.09,Z),side),mst)*neck,0,1)*(1-pick(LIPS))*o['beard']
        bc=np.array(o.get('beardcol',o['hair']),float)
        be=np.clip(be*(1+blurn(1.1,.16)),0,1);C=C*(1-be[...,None])+bc*strand*be[...,None]
    # scalp
    line=.064*k-np.clip(ax-.045,0,1)*.55*k
    sc_=np.maximum(ss(line-.004,line+.006,Y+blurn(2,.0012)),ss(-.085,-.098,Z)*ss(-.075*k,-.05*k,Y))
    hairline=sc_*(nm[...,1]>-.5)*(o.get('head')!='hijab')
    C=C*(1-hairline[...,None]*.93)+hair*strand*hairline[...,None]*.93
    C=np.clip(C,0,255);C[~cov]=skin
    # swatches, bottom-left corner of the atlas (outside the head island)
    sw={}
    def swatch(i,col,n=0):
        c=np.array(col,float)*(1+rng.normal(size=(56,56,1))*n);C[HT-60:HT-4,4+i*60:60+i*60]=np.clip(c,0,255);sw[i]=((32+i*60)/HT,(HT-32)/HT)
    swatch(0,skin*.98,.01);swatch(1,o['hair'],.12);swatch(2,o.get('shoe',(35,32,30)),.03);swatch(3,(224,216,206));swatch(4,o.get('sole',(205,200,190)))
    # iris
    yy,xx=np.mgrid[0:120,0:120];r=np.hypot(xx-60,yy-60)/60
    e=np.array([232,226,220.])*np.ones((120,120,3));e[r>.8]*=.93;ir=r<.46;e[ir]=np.array([72,44,24])*(1+.5*np.sin(np.arctan2(yy-60,xx-60)*23)[ir][:,None]*.3)*(1.25-r[ir][:,None]);e[(r<.46)&(r>.40)]*=.5;e[r<.2]=8;e[np.hypot(xx-50,yy-48)<5]=250
    C[HT-124:HT-4,HT-124:HT-4]=e
    img=Image.fromarray(C.astype('uint8'))
    b0=io.BytesIO();img.save(b0,'JPEG',quality=88)
    # --- skin mesh
    uv=np.stack([(VT[buv][...,0]-UW[0])/UW[2],1-(VT[buv][...,1]-UW[1])/UW[3]],-1)
    fc=v0[bq].mean(1)
    isfoot=fc[:,1]<ank+.09;ishand=np.abs(fc[:,0])>sleeve-.06
    out=(uv.min((1,2))<0)|(uv.max((1,2))>1)|isfoot|ishand
    uv[out]=sw[0]
    v1=v0.copy()
    if o.get('shoe') and o['bottom']!='abaya':
        ids=np.unique(bq[isfoot]);
        # shoe: smooth the toes away and inflate
        sm=smooth(v0,bq[isfoot],10,.6);lift=(v0[ids,1]<ank+.055)
        nn=normals(sm,bodyQ)
        if o.get('sandal'):pass
        else:
            v1[ids]=sm[ids]+nn[ids]*.008*np.clip((ank+.05-v0[ids,1])/.02,0,1)[:,None]
            low=v1[:,1]<.012;m=np.zeros(len(v1),bool);m[ids]=True;v1[m&low,1]=-.004
            uv[isfoot&(fc[:,1]<ank+.03)]=sw[2]
    parts.append(['skin',v1,bq,uv])
    # eyes: spheres facing forward
    for ec in(eyeL,eyeR):
        r_=.0122*k;q=[];ev=[];eu=[];n1,n2=12,8
        for a in range(n2+1):
            for b in range(n1):
                th=a/n2*np.pi*.62;ph=b/n1*2*np.pi;d=np.array([np.sin(th)*np.cos(ph),np.sin(th)*np.sin(ph),np.cos(th)]);ev.append(ec+d*r_);rr=min(th/(np.pi*.62)*1.5,.98)
                eu.append([(HT-64+60*rr*np.cos(ph))/HT,(HT-64-60*rr*np.sin(ph))/HT])
        for a in range(n2):
            for b in range(n1):q.append([a*n1+b,(a+1)*n1+b,(a+1)*n1+(b+1)%n1,a*n1+(b+1)%n1])
        q=np.array(q);parts.append(['skin',np.array(ev),q,np.array(eu)[q],np.tile(np.eye(len(order))[bi[P+'Head']],(len(ev),1))])
    # hair shell
    hp=v0[bodyQ].mean(1);hx,hy,hz=np.abs(hp[:,0]),hp[:,1]-eye[1],hp[:,2]-eye[2]
    earm=(hx>.066*k)&(hy<.022*k)&(hz>-.105)
    hs=(head>.4)&~earm&((hy>.066*k-np.clip(hx-.045,0,1)*.55*k)|((hz<-.085)&(hy>-.055*k)))
    def shell(fsel,off,tag,amp=0,itr=3,col=1,sub=False,freq=90):
        q,(sv,sw_),u=compact(bodyQ[fsel],v0,w)
        n=normals(v0,bodyQ)[u];sv2=smooth(sv,q,itr,.5);
        edge=np.zeros(len(sv));cnt={}
        for f in q:
            for i in range(4):
                e_=(min(f[i],f[(i+1)%4]),max(f[i],f[(i+1)%4]));cnt[e_]=cnt.get(e_,0)+1
        for (a,b),c in cnt.items():
            if c==1:edge[a]=edge[b]=1
        dist=1-edge
        for _ in range(2):
            d2=dist.copy()
            for f in q:
                m_=dist[f].mean()
                for i in f:d2[i]=min(d2[i],(dist[i]+m_)/2)
            dist=d2
        ofs=off*dist+(-.002*edge if tag=='hair' else .3*off*edge)
        sv2=sv2*dist[:,None]+sv*(1-dist[:,None]);nn=n
        sv2=sv2+nn*(ofs+amp*fnoise(sv*freq,3)*dist)[:,None]
        return sv2,q,sw_
    if o.get('head') is None:
        a,q,ww=shell(hs,o.get('hairlen',.012),'hair',.0028,3);parts.append(['skin',a,q,np.tile(np.array(sw[1]),(len(q),4,1))+0,ww])
    # --- clothes from the smooth tights layer
    tq=F['helper-tights'][:,:,0];tv=v0
    tc=v0[tq].mean(1);tx=np.abs(tc[:,0])
    def garment(sel,inflate,iters,wr_amp,seed,uvf,sub=1,tag='top',extra=None):
        q,(gv,gw),u=compact(tq[sel],v0,w);n=normals(v0,tq)[u]
        cn={}
        for f in q:
            for i in range(4):
                e_=(min(f[i],f[(i+1)%4]),max(f[i],f[(i+1)%4]));cn[e_]=cn.get(e_,0)+1
        pin=np.zeros(len(gv),bool)
        for (a,b),c in cn.items():
            if c==1 and gv[a,1]>neckY-.12 and abs(gv[a,0])<sh:pin[a]=pin[b]=True
        cut=np.where(np.abs(gv[:,0])<sh,np.clip((neckY+.02-gv[:,1])/.10,.35,1),1);gv=smooth(gv+n*(inflate(gv)*cut)[:,None],q,iters,.5,pin)
        for _ in range(sub):gv,gw,q=subdiv(gv,q,gw);gv=smooth(gv,q,3,.45)
        n=normals(gv,q);
        if extra is not None:gv=extra(gv,n)
        sl=gv*np.array([38,16,38]);gv=gv+n*(wr_amp*fnoise(gv*np.array([16,11,16]),seed)+wr_amp*.35*fnoise(gv*np.array([24,30,24]),seed+1))[:,None]
        # skin faces' uv, wrapped per face
        parts.append([tag,gv,q,uvf(gv[q]),gw])
    def uvbody(q):
        a=np.arctan2(q[...,0],q[...,2]+.0)/(2*np.pi);a0=a[:,:1];a=a0+((a-a0+.5)%1-.5)
        u_=np.stack([a*1.0,q[...,1]],-1);arm=np.abs(q[...,0]).mean(1)>sh
        u_[arm]=np.stack([q[arm][...,2]*1.2,np.abs(q[arm][...,0])],-1);return u_
    armI=lambda g:.010+.012*np.clip((np.abs(g[:,0])-sh)/.1,0,1)*(1 if o['sleeve']=='short' else .7)+.012*np.clip((waist+.2-g[:,1])/.2,0,1)
    topbot=waist-(.10 if o['bottom']=='trousers' and not o.get('tuck') else -.0)
    if o['bottom']!='abaya':
        garment((tc[:,1]>topbot)&(tx<sleeve)&(tc[:,1]<neckY-.012-np.clip((tc[:,2]-H('Neck')[2])*.35,-.03,.03)),armI,4,.0032,5,uvbody)
    if o['bottom']=='trousers':
        def flare(g):return .012+.016*np.clip((H('LeftUpLeg')[1]-.1-g[:,1])/.4,0,1)
        garment((tc[:,1]<waist+.05)&(tc[:,1]>ank-.02)&(tx<sh),flare,3,.0042,9,uvbody,tag='bottom')
    else:
        sq=F['helper-skirt'][:,:,0];q,(gv,gw),u=compact(sq,v0,w)
        n=normals(v0,sq)[u];gv=gv+n*(.012 if o['bottom']=='futa' else .02)
        y0,y1=gv[:,1].min(),gv[:,1].max();hmy=hem
        gv[:,1]=y1-(y1-gv[:,1])*(y1-hmy)/(y1-y0)
        tt=np.clip((y1-gv[:,1])/(y1-hmy),0,1);c0=gv.mean(0)
        fl=(1-.20*tt) if o['bottom']=='futa' else (1-.02*tt);gv[:,0]*=fl;gv[:,2]=c0[2]+(gv[:,2]-c0[2])*fl
        # skirts follow both thighs softly
        L_,R_=[bi[P+x] for x in('LeftUpLeg','RightUpLeg')];Ls,Rs=[bi[P+x] for x in('LeftLeg','RightLeg')]
        s_=ss(-.13,.13,gv[:,0]);gw=np.zeros_like(gw);kn=H('LeftLeg')[1]
        low=ss(kn+.12,kn-.22,gv[:,1])*.72;hipw=ss(H('Hips')[1]-.20,H('Hips')[1]+.02,gv[:,1])
        gw[:,bi[P+'Hips']]=hipw;gw[:,L_]=(1-hipw)*s_*(1-low);gw[:,R_]=(1-hipw)*(1-s_)*(1-low);gw[:,Ls]=(1-hipw)*s_*low;gw[:,Rs]=(1-hipw)*(1-s_)*low
        gv,gw,q=subdiv(gv,q,gw);gv=smooth(gv,q,1,.4);n=normals(gv,q)
        th=np.arctan2(gv[:,0],gv[:,2]-c0[2]);tt=np.clip((y1-gv[:,1])/(y1-hmy),0,1)
        gv=gv+n*((.010 if o['bottom']=='abaya' else .006)*tt*np.sin(th*9+np.sin(th*2)*2+tt)+.003*fnoise(gv*25,4))[:,None]
        parts.append(['top' if o['bottom']=='abaya' else 'bottom',gv,q,uvbody(gv[q]),gw])
        if o['bottom']=='abaya':
            garment((tc[:,1]>waist-.06)&(tx<sleeve)&(tc[:,1]<neckY+.03),lambda g:.018+.022*np.clip((np.abs(g[:,0])-sh)/.2,0,1)+.01*np.clip((waist+.2-g[:,1])/.2,0,1),6,.004,5,uvbody)
    # head wear
    if o.get('head')=='hijab':
        r_=np.hypot(hx/(.060*k),(hy+.030*k)/(.080*k))   # face opening
        sel=(hp[:,1]>neckY-.05)&(hx<sh*.85)&~((r_<1)&(hz>-.075))
        a,q,ww=shell(sel,.016,'scarf',.0015,10,freq=30)
        ex,ey=a[:,0]/(.060*k),(a[:,1]-eye[1]+.030*k)/(.080*k);rr=np.hypot(ex,ey);nr=(a[:,2]>eye[2]-.075)&(rr<1.32)
        pull=np.clip((1.32-rr)/.3,0,1)*nr;tgt=np.maximum(rr,1.0);a[:,0]+=a[:,0]*(tgt/np.maximum(rr,.1)-1)*pull;a[:,1]+=(a[:,1]-eye[1]+.030*k)*(tgt/np.maximum(rr,.1)-1)*pull;a[:,2]+=.004*pull;parts.append(['top',a,q,uvbody(a[q])*3,ww])
    if o.get('head') in('wrap','cap'):
        ln=.040*k if o['head']=='wrap' else .044*k
        sel=(head>.4)&~earm&((hy>ln)|((hz<-.08)&(hy>-.0*k)))
        a,q,ww=shell(sel,.017 if o['head']=='wrap' else .012,'wrap',.0045 if o['head']=='wrap' else 0,10,freq=60)
        if o['head']=='cap':
            up_=a[:,1]-(eye[1]+.075*k);a[:,1]+=np.clip(up_,0,1)*.25
        parts.append(['bottom',a,q,uvbody(a[q])*(2 if o['head']=='wrap' else 1),ww])
        if o['head']=='cap':
            # peak
            pv=[];n1=14
            for i in range(n1+1):
                an=(i/n1-.5)*2.3
                for r2,dy in((.074,.0),(.128,-.012)):pv.append([np.sin(an)*r2*k,eye[1]+.050*k+dy*np.cos(an),eye[2]-.066*k+np.cos(an)*r2*1.05*k+.01])
                pv.append([pv[-1][0],pv[-1][1]-.004,pv[-1][2]])
                pv.append([pv[-3][0],pv[-3][1]-.004,pv[-3][2]])
            pq=[]
            for i in range(n1):
                a_=i*4;b_=a_+4
                for s1,s2 in((0,1),(1,2),(2,3)):pq.append([a_+s1,a_+s2,b_+s2,b_+s1])
            pq=np.array(pq);pv=np.array(pv);parts.append(['skin',pv,pq,np.tile(np.array(sw[2]),(len(pq),4,1)),np.tile(np.eye(len(order))[bi[P+'Head']],(len(pv),1))])
    # ---------- merge + write
    mats={}
    for pt in parts:
        tag,pv,q,u_=pt[:4];ww=pt[4] if len(pt)>4 else w
        N_=normals(pv,q if tag!='skin' or len(pt)>4 else bodyQ)
        key={};idx=[];P_=[];U_=[];Nn=[];We=[]
        for f,fu in zip(q,u_):
            r=[]
            for a,b in zip(f,fu):
                kk=(int(a),round(float(b[0]),4),round(float(b[1]),4))
                if kk not in key:key[kk]=len(P_);P_.append(pv[a]);U_.append(b);Nn.append(N_[a]);We.append(ww[a])
                r.append(key[kk])
            idx+=[r[0],r[1],r[2],r[0],r[2],r[3]]
        m=mats.setdefault(tag,[[],[],[],[],[]]);base=sum(len(x) for x in m[0])
        m[0].append(np.array(P_));m[1].append(np.array(Nn));m[2].append(np.array(U_));m[3].append(np.array(We));m[4].append(np.array(idx)+base)
    write(name,NP,mats,b0.getvalue(),o)
def write(name,NP,mats,jpg,o,anim=None):
    buf=bytearray();views=[];accs=[]
    def add(a,ty,ct,tgt=None,mm=False,norm=False):
        while len(buf)%4:buf.append(0)
        views.append({'buffer':0,'byteOffset':len(buf),'byteLength':a.nbytes,**({'target':tgt} if tgt else{})});buf.extend(a.tobytes())
        accs.append({'bufferView':len(views)-1,'componentType':ct,'count':len(a),'type':ty,**({'normalized':True} if norm else{}),**({'min':np.atleast_1d(a.min(0)).tolist(),'max':np.atleast_1d(a.max(0)).tolist()} if mm else{})});return len(accs)-1
    n=len(order);nodes=[]
    for i,b in enumerate(order):
        t=NP[i]-(NP[par[i]] if par[i]>=0 else 0);nodes.append({'name':b[len(P):],'translation':[round(float(x),5) for x in t],'children':[j for j in range(n) if par[j]==i]})
        if not nodes[-1]['children']:del nodes[-1]['children']
    ib=np.tile(np.eye(4,dtype=np.float32),(n,1,1));ib[:,3,:3]=-NP;G={'asset':{'version':'2.0','generator':'aden make_people'},'scene':0}
    prims=[];M=[];tot=0
    for tag,(p_,nn,u_,we,ix) in mats.items():
        p_,nn,u_,we,ix=[np.concatenate(x) for x in(p_,nn,u_,we,ix)]
        top=np.argsort(-we,1)[:,:4];tw=np.take_along_axis(we,top,1);tw/=np.maximum(tw.sum(1,keepdims=True),1e-9);top[tw==0]=0
        w8=np.round(tw*255).astype(np.int32);w8[:,0]+=255-w8.sum(1);tot+=len(ix)//3
        n8=np.zeros((len(nn),4),np.int8);n8[:,:3]=np.round(nn*127)
        a={'POSITION':add(p_.astype(np.float32),'VEC3',5126,34962,True),'NORMAL':add(n8,'VEC3',5120,34962,norm=True),'TEXCOORD_0':add(u_.astype(np.float32),'VEC2',5126,34962),
           'JOINTS_0':add(top.astype(np.uint8),'VEC4',5121,34962),'WEIGHTS_0':add(w8.astype(np.uint8),'VEC4',5121,34962,norm=True)}
        views[accs[a['NORMAL']]['bufferView']]['byteStride']=4
        prims.append({'attributes':a,'indices':add(ix.astype(np.uint16) if len(p_)<65536 else ix.astype(np.uint32),'SCALAR',5123 if len(p_)<65536 else 5125,34963),'material':len(M)})
        M.append({'name':tag,'doubleSided':tag!='skin','pbrMetallicRoughness':{'metallicFactor':0,'roughnessFactor':.62 if tag=='skin' else .9,**({'baseColorTexture':{'index':0}} if tag=='skin' else{})}})
    G['skins']=[{'joints':list(range(n)),'inverseBindMatrices':add(ib,'MAT4',5126),'skeleton':0}]
    nodes.append({'name':'body','mesh':0,'skin':0});G['nodes']=nodes;G['scenes']=[{'nodes':[0,n]}];G['meshes']=[{'primitives':prims}];G['materials']=M
    while len(buf)%4:buf.append(0)
    views.append({'buffer':0,'byteOffset':len(buf),'byteLength':len(jpg)});buf.extend(jpg);G['images']=[{'bufferView':len(views)-1,'mimeType':'image/jpeg'}];G['textures']=[{'source':0}]
    if o.get('anims'):
        A=[]
        for nm,ts,Q,H in CL:
            t=add(ts.astype(np.float32),'SCALAR',5126,mm=True);ch=[];sa=[]
            for i in range(n):
                q=Q[:,i]
                if len(q)>2 and np.abs(q-q[0]).max()<1e-3:tt_=add(ts[[0,-1]].astype(np.float32),'SCALAR',5126,mm=True);q=q[[0,-1]]
                else:tt_=t
                qs=np.round(q*32767).astype(np.int16);sa.append({'input':tt_,'output':add(qs,'VEC4',5122,norm=True)});ch.append({'sampler':len(sa)-1,'target':{'node':i,'path':'rotation'}})
            # vertical bob only, relative to this body's hip height
            hh=np.zeros((len(ts),3),np.float32);r_=NP[0][1]/sceneHip;hh[:]=NP[0];hh[:,1]=H[:,1]*r_;hh[:,0]+=(H[:,0]-H[:,0].mean())*r_
            sa.append({'input':t,'output':add(hh,'VEC3',5126)});ch.append({'sampler':len(sa)-1,'target':{'node':0,'path':'translation'}});A.append({'name':nm,'samplers':sa,'channels':ch})
        G['animations']=A
    G['bufferViews']=views;G['accessors']=accs;G['buffers']=[{'byteLength':len(buf)}]
    while len(buf)%4:buf.append(0)
    G['buffers'][0]['byteLength']=len(buf)
    js=json.dumps(G,separators=(',',':')).encode();js+=b' '*(-len(js)%4)
    open(f'{OUT}/{name}.glb','wb').write(struct.pack('<III',0x46546C67,2,28+len(js)+len(buf))+struct.pack('<II',len(js),0x4E4F534A)+js+struct.pack('<II',len(buf),0x004E4942)+bytes(buf))
    print(name,'tris',tot,'KB',(28+len(js)+len(buf))//1024)
ye={'caucasian':.62,'african':.30,'asian':.08}
PEOPLE={
 'player':dict(sex='male',race=ye,h=1.79,musc=.35,skin=(158,112,80),hair=(24,19,16),beard=.72,sleeve='short',bottom='trousers',shoe=(232,230,226),anims=1,seed=2,t={'nose/nose-hump-incr':.25}),
 'man_futa':dict(sex='male',race=ye,h=1.72,musc=-.2,skin=(140,96,66),hair=(26,21,18),beard=.55,sleeve='long',bottom='futa',shoe=(60,40,26),sandal=1,seed=3,t={'nose/nose-hump-incr':.5}),
 'man_old':dict(sex='male',race=ye,h=1.69,old=.75,weight=.3,skin=(134,92,64),hair=(150,146,140),beard=.95,beardcol=(196,192,186),sleeve='long',bottom='futa',head='wrap',sandal=1,shoe=(60,40,26),seed=4),
 'man_shirt':dict(sex='male',race={'caucasian':.4,'african':.55,'asian':.05},h=1.76,weight=.1,skin=(112,76,53),hair=(18,15,13),beard=.3,sleeve='long',bottom='trousers',shoe=(38,30,26),seed=5),
 'woman':dict(sex='female',race=ye,h=1.63,skin=(172,126,96),hair=(22,18,16),sleeve='long',bottom='abaya',head='hijab',seed=6,lip=(150,84,74)),
 'police':dict(sex='male',race=ye,h=1.80,musc=.3,weight=.1,skin=(146,102,72),hair=(24,19,16),beard=.35,sleeve='short',bottom='trousers',tuck=1,head='cap',shoe=(18,18,20),seed=7),
}
only=sys.argv[3:] 
for n,o in PEOPLE.items():
    if not only or n in only:build(n,o)
