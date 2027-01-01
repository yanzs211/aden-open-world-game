"""Turns Microsoft Rocketbox avatars (MIT licence) into the people of Aden.
usage: make_crowd.py <dir with dumped .json meshes> <Rocketbox Assets/Avatars dir> <clips.glb> <out dir> [names]
The dump is made with three's FBXLoader: bind-pose positions, normals, uvs, skin weights and joint positions."""
import sys,json,io,os,glob,struct,base64,numpy as np
from PIL import Image,ImageFilter
D,A,CLIP,OUT=sys.argv[1:5];only=sys.argv[5:]
BIP={'Pelvis':'Hips','Spine':'Spine','Spine1':'Spine1','Spine2':'Spine2','Neck':'Neck','Head':'Head'}
for s,S in(('L','Left'),('R','Right')):
    BIP.update({f'{s}_Clavicle':S+'Shoulder',f'{s}_UpperArm':S+'Arm',f'{s}_Forearm':S+'ForeArm',f'{s}_Hand':S+'Hand',f'{s}_Thigh':S+'UpLeg',f'{s}_Calf':S+'Leg',f'{s}_Foot':S+'Foot',f'{s}_Toe0':S+'ToeBase'})
PAR={'Hips':None,'Spine':'Hips','Spine1':'Spine','Spine2':'Spine1','Neck':'Spine2','Head':'Neck'}
for S in('Left','Right'):PAR.update({S+'Shoulder':'Spine2',S+'Arm':S+'Shoulder',S+'ForeArm':S+'Arm',S+'Hand':S+'ForeArm',S+'UpLeg':'Hips',S+'Leg':S+'UpLeg',S+'Foot':S+'Leg',S+'ToeBase':S+'Foot'})
ORDER=list(PAR);BI={n:i for i,n in enumerate(ORDER)}
unit=lambda a:a/np.linalg.norm(a)
def align(a,b):
    a,b=unit(a),unit(b);v=np.cross(a,b);c=a@b;K=np.array([[0,-v[2],v[1]],[v[2],0,-v[0]],[-v[1],v[0],0]]);return np.eye(3)+K+K@K/(1+c)
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def load(n):
    d=json.load(open(f'{D}/{n}.json'))['meshes'][0];P=np.array(d['P']).reshape(-1,3)/100;N=np.array(d['N']).reshape(-1,3);U=np.array(d['UV']).reshape(-1,2);J=np.array(d['J']).reshape(-1,4);W=np.array(d['W']).reshape(-1,4)
    b=d['bones']
    for q in b:q['n']=q['n'].replace('Bip02','Bip01');q['p']=(q['p'] or '').replace('Bip02','Bip01')
    par={q['n']:q['p'] for q in b};col=[];T={}
    for q in b:
        k=q['n'].replace('Bip01_','')
        if k in BIP:T[BIP[k]]=np.array(q['t'])/100
        if k=='L_Finger2' or k=='R_Finger2':T[('Left' if k[0]=='L' else 'Right')+'Finger']=np.array(q['t'])/100
        while k not in BIP:k=(par.get('Bip01_'+k) or 'Bip01_Head').replace('Bip01_','') if k!='Bip01' else 'Pelvis'
        col.append(BI[BIP[k]])
    WW=np.zeros((len(P),len(ORDER)));col=np.array(col)
    for k in range(4):np.add.at(WW,(np.arange(len(P)),col[J[:,k]]),W[:,k])
    WW/=np.maximum(WW.sum(1,keepdims=True),1e-9);m=np.zeros(len(P),int)
    for g in d['groups']:m[g['start']:g['start']+g['count']]=g['materialIndex']
    return dict(P=P,N=N,U=U,W=WW,m=m,mats=d['mats'],T=T)
def tex(src,mat,kind,size):
    f=glob.glob(f'{A}/*/{src}/Textures/{mat}_{kind}.tga')
    if not f:
        f=[q for q in glob.glob(f'{A}/*/{src}/Textures/*{kind}.tga') if mat.split("_")[-1] in q]
    return Image.open(f[0]).convert('RGB').resize((size,size),Image.LANCZOS) if f else None
def raster(U,V,size):
    """per-texel interpolation of vertex values over the uv layout"""
    O=np.zeros((size,size,V.shape[1]),np.float32);C=np.zeros((size,size),bool);X=U[:,0]*size;Y=(1-U[:,1])*size
    for t in range(0,len(U),3):
        x,y=X[t:t+3],Y[t:t+3];x0,x1=int(max(0,x.min()-1)),int(min(size-1,x.max()+1));y0,y1=int(max(0,y.min()-1)),int(min(size-1,y.max()+1))
        if x1<x0 or y1<y0:continue
        gx,gy=np.meshgrid(np.arange(x0,x1+1)+.5,np.arange(y0,y1+1)+.5);d=(y[1]-y[2])*(x[0]-x[2])+(x[2]-x[1])*(y[0]-y[2])
        if abs(d)<1e-9:continue
        a=((y[1]-y[2])*(gx-x[2])+(x[2]-x[1])*(gy-y[2]))/d;b=((y[2]-y[0])*(gx-x[2])+(x[0]-x[2])*(gy-y[2]))/d;c=1-a-b;k=(a>-.08)&(b>-.08)&(c>-.08)
        O[y0:y1+1,x0:x1+1][k]=(a[...,None]*V[t]+b[...,None]*V[t+1]+c[...,None]*V[t+2])[k];C[y0:y1+1,x0:x1+1]|=k
    return O,C
def hairmask(a,V,T):
    # hair: on the scalp, above and behind the brow line; grown down the sides to the ears
    y=V[...,1]-T['Head'][1];z=V[...,2]-T['Head'][2];return ((y>.165)|((y>.09)&(z<.035))|((y>.13)&(z<.075)&(np.abs(V[...,0])>.055))).astype(float)
def build(name,o):
    M=load(o['src']);P,N,U,W,m,T=M['P'],M['N'],M['U'],M['W'],M['m'],M['T'];keep=np.ones(len(P),bool)
    for bad in o.get('drop',[]):
        for i,q in enumerate(M['mats']):
            if bad in q:keep&=m!=i
    P,N,U,W,m=P[keep],N[keep],U[keep],W[keep],m[keep];U=U-np.floor(U.reshape(-1,3,2).mean(1)).repeat(3,0);eye=T['Head'][1]+.098
    role=['body','head']+['third']*9;head=m==1;hand=W[:,BI['LeftHand']]+W[:,BI['RightHand']];foot=sum(W[:,BI[s+k]] for s in('Left','Right') for k in('Foot','ToeBase'));cloth=(m==0)&(hand<.5)&(foot<.55);waist=T['Hips'][1]+.10
    # ---- atlas: body 1024, head 512, third 512
    B,Hs=1024,512;im=Image.new('RGB',(1536,1024));nm=Image.new('RGB',(1536,1024),(128,128,255));slot={0:(0,0,B),1:(B,0,Hs),2:(B,Hs,Hs)};third=0
    for i,mt in enumerate(M['mats'][:3]):
        if not (m==i).any():continue
        x,y,s=slot[i];c=tex(o['src'],mt,'color',s)
        if c is None:print('no texture',mt);continue
        a=np.asarray(c).astype(np.float32);n_=tex(o['src'],mt,'normal',s);sel=m==i
        skin=np.array(o.get('skin',(1,1,1)));hue=a/np.maximum(a.sum(-1,keepdims=True),1);isk=ss(.375,.42,hue[...,0])*ss(.30,.255,hue[...,2])*ss(60,95,a.max(-1))
        if i==1:a=a*(1+(skin-1)*ss(40,90,a.max(-1))[...,None]) if 'hair' not in o else (lambda y:np.where((y>.5)[...,None],a.mean(-1,keepdims=True)*np.array(o['hair']),a*skin))(hairmask(a,raster(U[sel],P[sel],s)[0],T))
        if i==0:
            arm=hand+W[:,BI['LeftForeArm']]+W[:,BI['RightForeArm']]+ss(o.get('sleeve',9),o.get('sleeve',9)+.01,np.abs(P[:,0]));V,_=raster(U[sel],np.c_[P[sel],np.minimum(1,(arm if 'sleeve' in o else hand)[sel]),cloth[sel],foot[sel]],s);py=V[...,1];hd=ss(.4,.6,V[...,3]);a=a*(1+(skin-1)*np.maximum(hd,isk*o.get('bare',0))[...,None])
            L=a.mean(-1,keepdims=True);cl=(V[...,4]>.5)
            if o.get('grey'):g=L/np.percentile(L[cl],85)*o['grey'];a=np.where(cl[...,None],np.minimum(g,255)*np.array([1,.99,.965]),a)
            if o.get('futa'):  # wrap-around plaid below the waist, drawn in body space so the checks stay level
                th=np.arctan2(V[...,0],V[...,2]);u=th*.17;v=py;low=ss(waist+.008,waist-.008,py)*cl;f=lambda t,p,w:(np.abs(((t/p)%1)-.5)<w/2).astype(np.float32);c1,c2,c3=[np.array(q,np.float32) for q in o['futa']]
                k=np.ones((s,s,3),np.float32)*c1;k+=(c2-k)*(.55*f(u,.075,.34)+.0)[...,None];k+=(c2-k)*(.55*f(v,.075,.34))[...,None];k+=(c3-k)*(.8*np.maximum(f(u+.03,.075,.07),f(v+.03,.075,.07)))[...,None];k*=(.55+.45*np.clip(L/np.percentile(L[cl],80),0,1.1));roll=ss(.03,.0,np.abs(py-waist+.012));k*=(1-.25*roll[...,None]);hem=ss(.018,.0,np.abs(py-T['LeftFoot'][1]-.07));k*=(1-.3*hem[...,None]);a=a*(1-low[...,None])+k*low[...,None]
            if o.get('black'):q=(L/np.percentile(L[cl],75));a=np.where(True,np.clip(q**1.6*np.array([23,22,25]),5,60),a)
            for (x0,y0,x1,y1) in o.get('patch',[]):  # paint out badges and logos with the cloth around them
                r=a[int(y0*s):int(y1*s),int(x0*s):int(x1*s)];h_,w_=r.shape[:2];g=np.linspace(0,1,w_)[None,:,None];r[:]=r[:,:1]*(1-g)+r[:,-1:]*g
            if o.get('glove'):a=np.where((V[...,3]>.4)[...,None],np.clip(L*.14,8,40),a)
            if o.get('shoe'):a=np.where((V[...,5]>.5)[...,None],L/np.percentile(L,70)*np.array(o['shoe']),a)
        if i==2 and 'scarf' in o:
            L=a.mean(-1,keepdims=True)/255;q=o['scarf']
            if q=='black':a=np.clip((L**1.4)*np.array([26,25,28]),5,60)
            else:
                red=np.clip((a[...,:1]-a[...,1:2])/90,0,1);a=np.array([232,228,218])*np.clip(.35+.72*L+red*.25,0,1.05)
                V,_=raster(U[sel],P[sel],s);uu,vv=np.arctan2(V[...,0],V[...,2])*.12,V[...,1]+V[...,2]*.5;g=((np.abs((uu/.022)%1-.5)+np.abs((vv/.022)%1-.5))<.30)|(np.abs((vv/.11)%1-.5)<.06);a=a*(1-.8*g[...,None])+np.array(q,np.float32)*np.clip(.3+.8*L,0,1)*.8*g[...,None]
        im.paste(Image.fromarray(np.clip(a,0,255).astype(np.uint8)),(x,y))
        if n_:nm.paste(n_,(x,y))
    for i in range(3):
        x,y,s=slot[i];k=m==i;U[k]=np.c_[(x+np.clip(U[k,0],.001,.999)*s)/1536,(y+(1-np.clip(U[k,1],.001,.999))*s)/1024]
    oth=m>2
    if oth.any():print(name,'extra mats dropped',oth.sum()//3);k=~oth;P,N,U,W,m,cloth=P[k],N[k],U[k],W[k],m[k],cloth[k]
    col=np.zeros((len(P),3));up=ss(waist-.01,waist+.01,P[:,1]) if o.get('futa') else np.ones(len(P));col[:,0]=cloth*up;col[:,1]=cloth*(1-up);col[:,2]=(m==2)
    # ---- body shape
    sx,sy,sz=o.get('scale',(1,1,1))
    if o.get('flare'):
        k=cloth&(P[:,1]<waist);f=1+o['flare']*ss(waist,.05,P[:,1]);P[k,0]*=f[k];P[k,2]*=f[k]
    hz=T['Head'].copy();S3=np.array([sx,sy,sz]);P=P*S3;T={k:v*S3 for k,v in T.items()};N=N/S3;N/=np.linalg.norm(N,axis=1,keepdims=True)
    if o.get('bighead'):pass
    idx=None
    if o.get('veil'):  # niqab: a sheet from just under the eyes to the chest, standing clear of the face
        ey=eye*sy-.020;cz,hw=T['Head'][2],o['veil'];R,C=9,15;pp=[];uu=[];ww=[]
        for r in range(R):
            t=r/(R-1);y=ey-.25*t
            for c in range(C):
                a=(c/(C-1)*2-1)*1.5;rx=hw*(1+.55*t*t);rz=(T['Head'][2]+o.get('veilz',.137))*1.0+.012*np.sin(t*3.1)+.030*t+.006*np.sin(a*7)*t
                pp.append([np.sin(a)*rx,y-.012*(1-abs(c/(C-1)*2-1))*(1-t),cz*.3+(rz-cz*.3)*np.cos(a)**.8]);uu.append([(B+Hs*.5)/1536,(Hs+Hs*.5)/1024]);w=np.zeros(len(ORDER));w[BI['Head']]=1-ss(.45,1,t)*.75;w[BI['Spine2']]=1-w[BI['Head']];ww.append(w)
        pp=np.array(pp);tri=[]
        for r in range(R-1):
            for c in range(C-1):q=r*C+c;tri+=[q,q+C,q+1,q+1,q+C,q+C+1]
        tri=np.array(tri);pt=pp[tri];fn=np.cross(pt[1::3]-pt[0::3],pt[2::3]-pt[0::3]);vn=np.zeros_like(pp)
        for k in range(3):np.add.at(vn,tri[k::3],fn)
        vn/=np.linalg.norm(vn,axis=1,keepdims=True);P=np.r_[P,pt];N=np.r_[N,vn[tri]];U=np.r_[U,np.array(uu)[tri]];W=np.r_[W,np.array(ww)[tri]];col=np.r_[col,np.tile([0,0,1.],(len(tri),1))]
    # ---- rest pose: T pose with unrotated joints, which is what every clip and pose in the game expects.
    Rw={n:np.eye(3) for n in ORDER}
    for S,sg in(('Left',1),('Right',-1)):
        x=np.array([sg,0,0.]);Rw[S+'Arm']=align(T[S+'ForeArm']-T[S+'Arm'],x);Rw[S+'ForeArm']=align(T[S+'Hand']-T[S+'ForeArm'],x);Rw[S+'Hand']=align(T[S+'Finger']-T[S+'Hand'],x);dn=np.array([0,-1.,0]);Rw[S+'UpLeg']=align(T[S+'Leg']-T[S+'UpLeg'],dn);Rw[S+'Leg']=align(T[S+'Foot']-T[S+'Leg'],dn)
    NP=np.zeros((len(ORDER),3));ib=np.tile(np.eye(4),(len(ORDER),1,1))
    for i,n in enumerate(ORDER):
        p=PAR[n];NP[i]=T[n] if p is None else NP[BI[p]]+Rw[p]@(T[n]-T[p])
        ib[i,:3,:3]=Rw[n];ib[i,:3,3]=Rw[n]@(-T[n])   # joint space <- original pose
    lift=-min(NP[BI['LeftFoot']][1]-T['LeftFoot'][1],0);NP[:,1]+=lift*0
    write(name,NP,ib,P,N,U,W,col,im,nm)
def glb(p):
    b=open(p,'rb').read();n=struct.unpack('<I',b[12:16])[0];return json.loads(b[20:20+n]),b[28+n:]
def write(name,NP,ib,P,N,U,W,col,im,nm):
    top=np.argsort(-W,1)[:,:4];tw=np.take_along_axis(W,top,1);tw/=np.maximum(tw.sum(1,keepdims=True),1e-9);top[tw<.004]=0;w8=np.round(tw*255).astype(int);w8[:,0]+=255-w8.sum(1)
    key=np.c_[np.round(P*5000),np.round(N*30),np.round(U*8192),top,w8//8].astype(np.int64);_,first,inv=np.unique(key,axis=0,return_index=True,return_inverse=True);inv=inv.ravel();order=np.argsort(first);rank=np.empty_like(order);rank[order]=np.arange(len(order));ix=rank[inv];f=first[order];P,N,U,top,w8,col=P[f],N[f],U[f],top[f],w8[f],col[f]
    buf=bytearray();V=[];AC=[]
    def add(a,ty,ct,tgt=None,mm=False,norm=False):
        while len(buf)%4:buf.append(0)
        V.append({'buffer':0,'byteOffset':len(buf),'byteLength':a.nbytes,**({'target':tgt} if tgt else{})});buf.extend(a.tobytes());AC.append({'bufferView':len(V)-1,'componentType':ct,'count':len(a),'type':ty,**({'normalized':True} if norm else{}),**({'min':np.atleast_1d(a.min(0)).tolist(),'max':np.atleast_1d(a.max(0)).tolist()} if mm else{})});return len(AC)-1
    n=len(ORDER);nodes=[]
    for i,b in enumerate(ORDER):
        p=PAR[b];t=NP[i]-(NP[BI[p]] if p else 0);q={'name':b,'translation':[round(float(x),5) for x in t]};c=[j for j,k in enumerate(ORDER) if PAR[k]==b]
        if c:q['children']=c
        nodes.append(q)
    n8=np.zeros((len(N),4),np.int8);n8[:,:3]=np.round(N*127);c8=np.zeros((len(N),4),np.uint8);c8[:,:3]=np.round(col*255);c8[:,3]=255;u16=np.round(np.clip(U,0,1)*65535).astype(np.uint16)
    at={'POSITION':add(P.astype(np.float32),'VEC3',5126,34962,True),'NORMAL':add(n8,'VEC3',5120,34962,norm=True),'TEXCOORD_0':add(u16,'VEC2',5123,34962,norm=True),'COLOR_0':add(c8,'VEC4',5121,34962,norm=True),'JOINTS_0':add(top.astype(np.uint8),'VEC4',5121,34962),'WEIGHTS_0':add(w8.astype(np.uint8),'VEC4',5121,34962,norm=True)}
    V[AC[at['NORMAL']]['bufferView']]['byteStride']=4
    G={'asset':{'version':'2.0','generator':'aden make_crowd; source: Microsoft Rocketbox (MIT)'},'scene':0,'meshes':[{'primitives':[{'attributes':at,'indices':add(ix.astype(np.uint16),'SCALAR',5123,34963),'material':0}]}],'materials':[{'name':'person','doubleSided':True,'normalTexture':{'index':1},'pbrMetallicRoughness':{'metallicFactor':0,'roughnessFactor':.85,'baseColorTexture':{'index':0}}}]}
    G['skins']=[{'joints':list(range(n)),'inverseBindMatrices':add(ib.transpose(0,2,1).astype(np.float32).reshape(-1,16),'MAT4',5126),'skeleton':0}];nodes.append({'name':'body','mesh':0,'skin':0});G['nodes']=nodes;G['scenes']=[{'nodes':[0,n]}]
    if name=='player':
        cj,cb=glb(CLIP);A_=[];npb={5126:np.float32,5122:np.int16};W_={'SCALAR':1,'VEC3':3,'VEC4':4};hipsrc=next(q for q in cj['nodes'] if q['name']=='Hips')['translation'][1]
        def rd(i):
            a=cj['accessors'][i];v=cj['bufferViews'][a['bufferView']];return np.frombuffer(cb,npb[a['componentType']],a['count']*W_[a['type']],v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,W_[a['type']])
        for an in cj['animations']:
            if an['name'] not in('idle','walk','run','agree','headShake'):continue
            ch=[];sa=[];tc={}
            for c in an['channels']:
                nn=cj['nodes'][c['target']['node']]['name']
                if nn not in BI:continue
                s=an['samplers'][c['sampler']]
                if s['input'] not in tc:tc[s['input']]=add(rd(s['input'])[:,0].copy(),'SCALAR',5126,mm=True)
                v=rd(s['output']).copy()
                if c['target']['path']=='translation':v=(v*(NP[0][1]/hipsrc)).astype(np.float32);v[:,2]=NP[0][2]
                sa.append({'input':tc[s['input']],'output':add(v,'VEC4' if v.shape[1]==4 else 'VEC3',5122 if v.shape[1]==4 else 5126,norm=v.shape[1]==4)});ch.append({'sampler':len(sa)-1,'target':{'node':BI[nn],'path':c['target']['path']}})
            A_.append({'name':an['name'],'samplers':sa,'channels':ch})
        G['animations']=A_
    G['images']=[];
    for I,q in((im,84),(nm.resize((768,512),Image.LANCZOS),80)):
        b=io.BytesIO();I.save(b,'JPEG',quality=q);j=b.getvalue()
        while len(buf)%4:buf.append(0)
        V.append({'buffer':0,'byteOffset':len(buf),'byteLength':len(j)});buf.extend(j);G['images'].append({'bufferView':len(V)-1,'mimeType':'image/jpeg'})
    G['textures']=[{'source':0},{'source':1}];G['bufferViews']=V;G['accessors']=AC
    while len(buf)%4:buf.append(0)
    G['buffers']=[{'byteLength':len(buf)}];js=json.dumps(G,separators=(',',':')).encode();js+=b' '*(-len(js)%4);o=struct.pack('<III',0x46546C67,2,28+len(js)+len(buf))+struct.pack('<II',len(js),0x4E4F534A)+js+struct.pack('<II',len(buf),0x004E4942)+bytes(buf)
    json.dump({'glb':base64.b64encode(o).decode()},open(f'{OUT}/{name}.json','w'));print(name,'tris',len(ix)//3,'verts',len(P),'KB',len(o)//1024,'hip',NP[0][1].round(2))
TAN=(.86,.76,.66);DK=(.74,.62,.52)
PEOPLE={
 'player':dict(src='Male_Adult_17',skin=(.93,.86,.80),patch=[(.515,.49,.566,.524)]),
 'man_thobe':dict(src='Male_Adult_19',skin=TAN,grey=236,scarf=(176,38,34)),
 'man_thobe2':dict(src='Male_Adult_21',skin=DK,grey=232),
 'man_futa':dict(src='Male_Adult_19',skin=DK,grey=226,futa=((58,78,120),(222,214,196),(150,48,40)),scarf=(40,40,44),scale=(.97,.95,.97)),
 'man_futa2':dict(src='Male_Adult_21',skin=DK,grey=226,futa=((122,52,46),(226,214,190),(30,36,52)),scarf=(170,120,40),scale=(.96,.96,.96)),
 'man_old':dict(src='Male_Adult_15',skin=DK,grey=222),
 'man_shirt':dict(src='Male_Adult_08',skin=(.66,.56,.50),bare=1),
 'man_tee':dict(src='Male_Adult_11',skin=(.60,.50,.44),sleeve=.33,bare=1,hair=(.30,.26,.24)),
 'man_dark':dict(src='Male_Adult_12',skin=(1,1,1)),
 'man_work':dict(src='Wood_Male_01',skin=TAN,bare=1),
 'police':dict(src='Police_Male_01',skin=TAN,drop=['pistol'],patch=[(.110,.498,.180,.548),(.815,.492,.885,.562)]),
 'woman':dict(src='Male_Adult_21',skin=(1,.94,.9),black=1,glove=1,scarf='black',scale=(.86,.915,.90),flare=.22,veil=.084,shoe=(28,26,26)),
 'boy':dict(src='Male_Child_01',skin=(.68,.56,.48),bare=1),
 'boy2':dict(src='Male_Child_02',skin=(1,1,1)),
 'girl':dict(src='Female_Child_02',skin=TAN,bare=1),
}
for n,o in PEOPLE.items():
    if not only or n in only:build(n,o)
