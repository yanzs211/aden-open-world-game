"""Real Aden -> game world. usage: bake_world.py <data dir> <out dir>
Sources: Overture Maps 2026-12 (OpenStreetMap, Microsoft ML Buildings, places), Copernicus GLO-30 DEM, Sentinel-2 (28 Oct 2026)."""
import sys,json,re,os,collections,numpy as np,pyarrow.parquet as pq,shapely,struct
import shapely.ops
from shapely.strtree import STRtree
from scipy import ndimage as nd
from PIL import Image,ImageDraw
import rasterio
from rasterio.transform import Affine
S,OUT=sys.argv[1:3]
import zlib,base64
def pack(name,raw):
    c=zlib.compressobj(9,zlib.DEFLATED,-15);d=c.compress(raw)+c.flush()
    open(f'{OUT}/{name}.json','w').write(json.dumps({'deflate':base64.b64encode(d).decode()}))
LON0,LAT0=45.0,12.82
KX=111320*np.cos(np.radians(LAT0))*1.00015;KZ=110620.
X0,X1,Z0,Z1=-4800,7200,-8800,8800
def prj(c):c=np.asarray(c,float);return np.stack([(c[...,0]-LON0)*KX,-(c[...,1]-LAT0)*KZ],-1)
geo=lambda b:shapely.transform(shapely.from_wkb(b),lambda a:prj(a))
load=lambda n:pq.read_table(f'{S}/{n}.parquet').to_pylist()
inside=lambda p:X0<p.x<X1 and Z0<p.y<Z1
R=np.random.RandomState(7)
# ------------ buildings
B=[]
for b in load('building'):
    g=geo(b['geometry'])
    if g.geom_type=='MultiPolygon':g=max(g.geoms,key=lambda q:q.area)
    if g.geom_type!='Polygon' or not inside(g.centroid) or g.area<14:continue
    B.append(dict(g=g,n=(b['names'] or {}).get('primary'),c=b['class'],f=b['num_floors'],h=b['height']))
print('buildings',len(B))
# ------------ land / sea mask (4 m)
C=12.5;NX,NZ=int((X1-X0)/C)+1,int((Z1-Z0)/C)+1
sea=Image.new('L',(NX*2,NZ*2),0);dr=ImageDraw.Draw(sea)
def poly(d,g,v,s):
    for p in (g.geoms if hasattr(g,'geoms') else [g]):
        if p.geom_type!='Polygon':continue
        q=lambda r:[((x-X0)/s,(z-Z0)/s) for x,z in r.coords]
        d.polygon(q(p.exterior),fill=v)
        for i in p.interiors:d.polygon(q(i),fill=0 if v else 255)
W=load('water')
print([ (w['class'],w['subtype']) for w in W if w['class'] in('ocean',)][:3])
box=shapely.box(X0-3000,Z0-3000,X1+3000,Z1+3000);ponds=[]
for w in W:
    if w['class'] in('ocean','salt_pond','water','lake','pond'):
        g=geo(w['geometry']).intersection(box)
        if g.is_empty or 'Polygon' not in g.geom_type and g.geom_type!='GeometryCollection':continue
        if w['class']=='ocean':poly(dr,g,255,C/2)
        else:ponds.append(g)
for l in load('land'):
    if l['class'] in('islet','island'):
        g=geo(l['geometry'])
        if 'Polygon' in g.geom_type:poly(dr,g,0,C/2)
po=Image.new('L',sea.size,0);dp=ImageDraw.Draw(po)
for g in ponds:poly(dp,g,255,C/2)
sm=np.asarray(sea)>127;print('sea frac',sm.mean())
sdf=(nd.distance_transform_edt(~sm)-nd.distance_transform_edt(sm))*C/2  # + on land
sdf=nd.gaussian_filter(sdf,1)[::2,::2]
pond=nd.gaussian_filter((np.asarray(po)>127).astype(float),.8)[::2,::2]
# ------------ elevation
def dem(f):
    with rasterio.open(f) as r:return r.read(1).astype(float),r.transform
a,ta=dem(S+'/Copernicus_DSM_COG_10_N12_00_E044_00_DEM.tif');b,tb=dem(S+'/Copernicus_DSM_COG_10_N12_00_E045_00_DEM.tif')
D=np.hstack([a,b]);xs=X0+np.arange(NX)*C;zs=Z0+np.arange(NZ)*C
lon=xs/KX+LON0;lat=-zs/KZ+LAT0
cc,rr=np.meshgrid((lon-ta.c)/ta.a-.5,(lat-ta.f)/ta.e-.5)
dsm=nd.map_coordinates(D,[rr,cc],order=3,mode='nearest')
occ=Image.new('L',(NX,NZ),0);do=ImageDraw.Draw(occ)
for q in B:poly(do,q['g'],255,C)
dens=nd.gaussian_filter((np.asarray(occ)>127).astype(float),4)
opened=nd.gaussian_filter(nd.grey_opening(dsm,size=(11,11)),4)
u=np.clip((dens-.03)/.10,0,1);u=nd.gaussian_filter(u,3)
slope=np.hypot(*np.gradient(nd.gaussian_filter(dsm,3),C));u*=np.clip((.35-slope)/.2,0,1)
gnd=dsm*(1-u)+opened*u
gnd=nd.gaussian_filter(gnd,.6)
gnd=np.maximum(gnd,0)
sh=np.clip(sdf/70,0,1);sh=sh*sh*(3-2*sh)
H=np.where(sdf>0,np.maximum(gnd,1.7)*sh+(1-sh)*np.minimum(np.maximum(gnd,0),np.maximum(sdf,0)*.09+.0*sdf),np.maximum(sdf*.10,-14))
H=np.where(sdf>0,np.maximum(H,np.minimum(sdf*.05,1.9)),H)
H-=pond*1.2*(sdf>0)
# Causeways and bridges: the sea outline cuts straight through them, so bank the ground up under every drivable road
bank=np.full(H.shape,1e9)
for major in(0,1):
    rm=Image.new('L',(NX*4,NZ*4),0);d4=ImageDraw.Draw(rm)
    for s in load('segment'):
        if s['subtype']!='road' or s['class'] in('footway','path','steps','pedestrian') or (s['class'] in('trunk','motorway','primary','secondary'))!=bool(major):continue
        g=geo(s['geometry'])
        if g.geom_type=='LineString':d4.line([((x-X0)/C*4,(z-Z0)/C*4) for x,z in g.coords],fill=255,width=1)
    bank=np.minimum(bank,nd.distance_transform_edt(np.asarray(rm)<128)[::4,::4]*C/4-(24 if major else 17))
low=H<1.9-np.maximum(bank,0)*.22;H=np.maximum(H,np.where(bank<60,1.9-np.maximum(bank,0)*.22,-99));print('banked cells',low.sum())
print('peak',H.max(),'at',np.unravel_index(H.argmax(),H.shape))
ht=lambda x,z:nd.map_coordinates(H,[[(z-Z0)/C],[(x-X0)/C]],order=1,mode='nearest')[0]
v=np.clip(np.round((H+20)*50),0,65535).astype(np.uint16)
dv=np.diff(v.astype(np.int32),axis=1,prepend=0).astype(np.int16)  # delta rows compress better
pack('height',dv.astype('<i2').tobytes()+np.clip(pond*255,0,255).astype(np.uint8).tobytes())
# ------------ satellite ground colour
from rasterio.merge import merge
if not os.path.exists(S+'/sat.npy'):
    U='https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/38/P/'
    rs=[rasterio.open(U+p) for p in('MV/2026/10/S2B_38PMV_20261028_1_L2A/TCI.tif','NV/2026/10/S2B_38PNV_20261028_0_L2A/TCI.tif')]
    im,tf=merge(rs,bounds=(494000,1407000,509000,1427600));np.save(S+'/sat.npy',im);json.dump(list(tf)[:6],open(S+'/sat.json','w'))
im=np.load(S+'/sat.npy');tf=Affine(*json.load(open(S+'/sat.json')))
from pyproj import Transformer
T=Transformer.from_crs(4326,32638,always_xy=True)
sx,sz=np.meshgrid(np.arange(X0,X1,8.)+4,np.arange(Z0,Z1,8.)+4)
e,n=T.transform(sx/KX+LON0,-sz/KZ+LAT0)
sat=np.stack([nd.map_coordinates(im[i].astype(float),[(n-tf.f)/tf.e-.5,(e-tf.c)/tf.a-.5],order=1) for i in range(3)],-1)
print('sat',sat.shape,np.percentile(sat,[2,50,98],axis=(0,1)))
Image.fromarray(np.clip(sat,0,255).astype(np.uint8)).save(OUT+'/ground.jpg',quality=84)
# ------------ roads, split at junctions
CW={'motorway':14,'trunk':10,'primary':9.5,'secondary':8.5,'tertiary':7.5,'residential':5.6,'unclassified':5.6,'living_street':4.6,'service':4,'track':3.6,'unknown':4,'pedestrian':4,'footway':1.8,'path':1.4,'steps':1.8}
CN=['trunk','primary','secondary','tertiary','residential','unclassified','living_street','service','track','pedestrian','footway','path','steps','unknown','motorway']
tree=STRtree([q['g'] for q in B]);drop=set()
nid={};nodes=[];E=[];names={'':0}
# neighbourhood surface: real tag if mapped, otherwise estimated from class + satellite brightness (sand reads bright)
bright=nd.gaussian_filter(sat.mean(-1),2)
def br(x,z):return bright[int(np.clip((z-Z0)/8,0,bright.shape[0]-1)),int(np.clip((x-X0)/8,0,bright.shape[1]-1))]
patch=nd.gaussian_filter(R.rand(90,60),1.6);patch=(patch-patch.min())/np.ptp(patch)
stat=collections.Counter()
for s in load('segment'):
    if s['subtype']!='road':continue
    g=geo(s['geometry']);
    if not inside(g.centroid):continue
    c=s['class'];L=g.length;c=c if c in CW else 'unknown'
    if L<1:continue
    one=any((r.get('access_type')=='denied' and ((r.get('when') or {}).get('heading')=='backward')) for r in (s['access_restrictions'] or []))
    surf=[x['value'] for x in (s['road_surface'] or [])]
    m=g.interpolate(.5,True);pt=patch[int((m.y-Z0)/(Z1-Z0)*89.9),int((m.x-X0)/(X1-X0)*59.9)]
    old=m.x>2600 and m.y>3000   # Crater, Ma'alla, Tawahi: long-paved but worn
    old=old or m.y>2600
    if 'unpaved' in surf or c in('track','path'):k=3
    elif 'paved' in surf or 'paving_stones' in surf:k=1
    elif c in('trunk','motorway','primary'):k=0
    elif c=='secondary':k=0 if pt>.45 else 1
    elif c=='tertiary':k=1
    elif c in('footway','steps','pedestrian'):k=1
    else:
        t=pt*.6+R.rand()*.25+(.22 if old else 0)-(br(m.x,m.y)-120)/500
        k=1 if t>.66 else 2 if t>.42 else 3
    stat[k]+=L/1000
    nm=(s['names'] or {}).get('primary') or '';ni=names.setdefault(nm,len(names))
    cons=sorted([(x['at'],x['connector_id']) for x in s['connectors']])
    w=CW[c]*(.8 if one and c in('tertiary','residential') else 1)
    if c in('trunk','motorway','primary','secondary'):
        for i in tree.query(g.buffer(w/2+.5),predicate='intersects'):
            drop.add(int(i))
    elif c not in('footway','path','steps'):
        for i in tree.query(g,predicate='intersects'):
            if B[i]['g'].area<260:drop.add(int(i))
        near=[g.distance(B[i]['g']) for i in tree.query(g.buffer(w/2+1)) if int(i) not in drop]
        near=[d for d in near if d>0]
        if near:w=max(3,min(w,2*np.percentile(near,12)+.4))
    for (a0,i0),(a1,i1) in zip(cons,cons[1:]):
        q=shapely.ops.substring(g,a0,a1,normalized=True) if hasattr(shapely,'ops') else None
        if q is None or q.geom_type!='LineString':continue
        q=q.simplify(.35)
        P=[[int(round(x*10)),int(round(z*10))] for x,z in q.coords]
        for i,p in((i0,P[0]),(i1,P[-1])):
            if i not in nid:nid[i]=len(nodes);nodes.append(p)
        E.append([CN.index(c),k,int(round(w*10)),int(one),ni,nid[i0],nid[i1],[v for p in P for v in p]])
print('road edges',len(E),'nodes',len(nodes),'km by surface',dict(stat),'dropped bldg',len(drop))
json.dump(dict(names=list(names),classes=CN,nodes=[v for p in nodes for v in p],edges=E),open(OUT+'/roads.json','w'),ensure_ascii=False,separators=(',',':'))
# ------------ heights for buildings, tile binary
diff=nd.gaussian_filter(np.maximum(dsm-nd.grey_opening(dsm,size=(15,15)),0),.7)
def dist(a,b,x,z):return np.hypot((a-LON0)*KX-x,-(b-LAT0)*KZ-z)
main_ni=names['الشارع الرئيسي'];mala=shapely.MultiLineString([np.array(e[7]).reshape(-1,2)/10 for e in E if e[4]==main_ni])
# Ma'alla main street: the 1950s-60s flats are continuous slabs, but the footprints are chopped up. Join neighbours back together.
zone=shapely.box(455,2900,2030,3500);mm=[i for i,q in enumerate(B) if i not in drop and zone.contains(q['g'].centroid) and q['g'].distance(mala)<27 and q['g'].area>60 and q['c'] not in('mosque',) and not(q['n'] and('مسجد' in q['n'] or 'جامع' in q['n']))]
u=shapely.union_all([B[i]['g'].buffer(3.2,join_style='mitre') for i in mm]).buffer(-3.2,join_style='mitre')
parts=[g for g in getattr(u,'geoms',[u]) if g.geom_type=='Polygon' and g.area>80]
for g in parts:
    g=shapely.Polygon(g.exterior).simplify(1.6);nm_=[B[i]['n'] for i in mm if B[i]['n'] and B[i]['g'].intersects(g)]
    B.append(dict(g=g,n=(nm_ or [None])[0],c='maalla',f=None,h=None,mm=1))
for i in mm:drop.add(i);B[i]['n']=None
print('maalla slabs',len(mm),'->',len(parts),sorted(int(g.length/2) for g in parts)[-12:])
# Footprints traced from above often cover part of a lane: keep every drivable street open for a car
lanes=[shapely.LineString(np.array(e[7]).reshape(-1,2)/10).buffer(1.75) for e in E if CN[e[0]] not in('footway','path','steps','pedestrian') and len(e[7])>3];lt=STRtree(lanes);cut=0
def clear_lanes(g):
    global cut
    h=[lanes[int(i)] for i in lt.query(g,predicate='intersects')]
    if not h:return g
    d=g.difference(shapely.union_all(h));p=[q for q in getattr(d,'geoms',[d]) if q.geom_type=='Polygon' and q.area>12];cut+=1
    return shapely.Polygon(max(p,key=lambda q:q.area).exterior) if p else shapely.Polygon()
TS=200;tiles=collections.defaultdict(list);fl=[]
idx={}
for i,q in enumerate(B):
    if i in drop and not q['n']:continue
    g=shapely.set_precision(q['g'].simplify(.6),.1)
    if g.geom_type!='Polygon' or g.is_empty:continue
    if len(g.exterior.coords)>25:g=g.simplify(2)
    if len(g.exterior.coords)>40 or g.geom_type!='Polygon':g=q['g'].convex_hull.simplify(1)
    g=clear_lanes(g).simplify(.15)
    if g.is_empty or g.geom_type!='Polygon' or len(g.exterior.coords)>200:continue
    q['g']=g
    c=g.centroid;ar=g.area
    f=q['f'] or (q['h']/3.2 if q['h'] else 0)
    if not f:
        d=diff[int((c.y-Z0)/C),int((c.x-X0)/C)]
        prior=1.2+min(ar/95,2.6)
        f=.55*prior+.30*d/2.2+R.gamma(2,.42)
        if ar>900:f=min(f,3)
        if ar<45:f=min(f,1.4)
        if q.get('mm'):f=6+R.randint(0,2) if ar>350 else 5
        if q['c'] in('industrial','warehouse'):f=min(f,2)
    if ht(c.x,c.y)>25 and not q['f']:f=min(f,3 if ar<220 else 4)
    if ar<110 and not q['f']:f=min(f,4)
    f=int(np.clip(round(f),1,14));fl.append(f)
    hill=ht(c.x,c.y)>40
    st=int(R.randint(0,256));co=np.array(g.exterior.coords)[:-1]
    if g.exterior.is_ccw:co=co[::-1]
    t=(int((c.x-X0)//TS),int((c.y-Z0)//TS));q['id']=len(tiles[t]);q['t']=t;q['fl']=f
    kind={'mosque':1,'maalla':2}.get(q['c'],0)
    if q['n'] and('مسجد' in q['n'] or 'جامع' in q['n']):kind=1
    tiles[t].append((f,st,kind,co-[X0+t[0]*TS,Z0+t[1]*TS]))
print('trimmed for streets',cut)
print('floors',collections.Counter(fl).most_common(9),'tiles',len(tiles))
buf=bytearray(b'ADN1');keys=sorted(tiles);buf+=struct.pack('<I',len(keys))
for t in keys:
    buf+=struct.pack('<HHH',t[0],t[1],len(tiles[t]))
    for f,st,k,co in tiles[t]:
        buf+=struct.pack('<BBBB',len(co),f,st,k)+np.round(co*20).astype('<i2').tobytes()
pack('buildings',bytes(buf));print('bld bytes',len(buf))
# ------------ places
KEEP=dict(restaurant='food',casual_eatery='food',fast_food_restaurant='food',bakery='food',cafe='cafe',coffee_shop='cafe',shopping_mall='mall',department_store='mall',shopping='shop',food_and_beverage_store='shop',grocery_store='shop',electronics_store='shop',fashion_and_apparel_store='shop',hardware_home_and_garden_store='shop',books_music_and_video_store='shop',arts_crafts_and_hobby_store='shop',sporting_goods_store='shop',toys_and_games_store='shop',flowers_and_gifts_store='shop',warehouse_club_store='shop',discount_store='shop',personal_care_and_beauty_store='shop',pharmacy_and_drug_store='pharmacy',hospital='hospital',hotel='hotel',resort='hotel',bank_or_credit_union='bank',college_university='school',gas_station='fuel',auto_dealer='shop',museum='land')
P=load('place');cnt=collections.Counter()
g_=[geo(p['geometry']) for p in P]
for g in g_:cnt[(round(g.x),round(g.y))]+=1
bt=[q for q in B if 't' in q];tr=STRtree([q['g'] for q in bt]);rl=[shapely.LineString(np.array(e[7]).reshape(-1,2)/10) for e in E if CN[e[0]] not in('footway','path','steps') and len(e[7])>3];rt=STRtree(rl)
bad=re.compile(r'User mm|كارتل|Storage Co|TPA|starbucks|WFP|جيش|عسكر|قوات',re.I)
def split(s):
    s=re.sub(r'\s+',' ',re.sub(r'ـ+','',s)).strip()
    ar=' '.join(re.findall(r'[\u0600-\u06FF0-9.]+',s));en=' '.join(re.findall(r"[A-Za-z0-9&'.°é]+",s))
    if not re.search('[\u0600-\u06FF]',ar):ar=''
    if not re.search('[A-Za-z]',en):en=''
    return ' '.join(ar.split()[:5]).strip(' .'),' '.join(en.split()[:4]).strip(' .')
out=[];used=set()
def put(ar,en,kind,x,z,src='o',maxd=60):
    pt=shapely.Point(x,z);j=int(tr.nearest(pt))
    if kind=='mall':
        c=[int(i) for i in tr.query(pt.buffer(60)) if bt[int(i)]['g'].distance(pt)<60]
        if c:j=max(c,key=lambda i:bt[i]['g'].area/(8+bt[i]['g'].distance(pt)))
    if bt[j]['g'].distance(pt)>maxd:return False
    b=bt[j];g=b['g'];c=g.centroid;r=rl[int(rt.nearest(c))]
    co=np.array(g.exterior.coords);best=None
    for a_,b_ in zip(co,co[1:]):
        l=np.hypot(*(b_-a_));
        if l<3:continue
        m=(a_+b_)/2;s=r.distance(shapely.Point(m))-min(l,12)*.35
        if best is None or s<best[0]:best=(s,a_,b_,l)
    if best is None:return False
    s,a_,b_,l=best;d=(b_-a_)/l;n=np.array([d[1],-d[0]]);m=(a_+b_)/2
    if g.contains(shapely.Point(*(m+n*.5))):n=-n
    k=sum(1 for o in out if o['b']==[*b['t'],b['id']])
    out.append(dict(ar=ar,en=en,k=kind,x=round(float(m[0]),1),z=round(float(m[1]),1),nx=round(float(n[0]),3),nz=round(float(n[1]),3),w=round(float(l),1),f=b['fl'],s=k,b=[*b['t'],b['id']],src=src));return True
for p,g in sorted(zip(P,g_),key=lambda t:-(t[0]['confidence'] or 0)):
    k=KEEP.get(p['basic_category'])
    if not k or not inside(g) or (p['confidence'] or 0)<.5 or cnt[(round(g.x),round(g.y))]>3:continue
    if p['operating_status'] not in(None,'open'):continue
    nm=p['names']['primary']
    if bad.search(nm):continue
    ar,en=split(nm);key=(ar or en,round(g.x/200),round(g.y/200))
    if key in used or not(ar or en):continue
    used.add(key);put(ar,en,k,g.x,g.y)
MAN=[('مطعم البلدة','Al Balda','food',45.0098,12.7912),('جيان هايبر ماركت','Geant','shop',45.0428,12.7835),('سيتي مول','City Mall','mall',44.9891,12.8543),('الحجاز مول','Al Hijaz Mall','mall',44.9892,12.8551),('مجمع العرب للتسوق','Arab Shopping Complex','mall',45.0391,12.7953),('الذيباني بلازا','Al Dhaibani Plaza','mall',45.0294,12.8077),('مطعم الجزيرة','Al Jazeera Restaurant','food',45.0273,12.8042),('البنك الأهلي اليمني','National Bank of Yemen','bank',45.0382,12.7798),('مكتب بريد كريتر','Crater Post Office','land',45.0396,12.7785)]
have=[o['ar'] for o in out]
for a_,e_,k,x,z in MAN:
    q=prj([x,z]);
    if a_ not in have:put(a_,e_,k,*q,src='m')
print('places',len(out),collections.Counter(o['k'] for o in out));print([o['en'] or o['ar'] for o in out if o['k'] in('mall','food')])
LM={k:[round(float(v),1) for v in prj(c)] for k,c in dict(sira=[45.0497,12.779],mall=[45.0428,12.7835],minaret=[45.0399,12.7782],aidarus=[45.0365,12.7721],tanks=[45.0291,12.7746],bigben=[44.9886,12.7808],church=[44.9797,12.7886],elephant=[44.9875,12.7702],goldmohur=[44.9872,12.7737],shamsan=[45.0121,12.7695],stadium=[45.0125,12.8654],airport=[45.0369,12.8255],corniche=[45.0448,12.8207],port=[45.0106,12.795],tawahi=[44.9816,12.7912],khusaf=[45.033,12.7811],caltex=[44.988,12.8509],mansoura=[44.9799,12.8653],lovers=[44.9945,12.7662],flamingo=[45.0196,12.8205],museum=[45.0429,12.779],coral=[45.0277,12.8072]).items()}
flat=[]
for l in load('land_use'):
    if l['class'] in('park','pitch','garden','grass','stadium','cemetery','track') and l['geometry']:
        g=geo(l['geometry'])
        if g.geom_type=='Polygon' and inside(g.centroid):flat.append([l['class'],[int(round(v)) for p in g.simplify(2).exterior.coords for v in p]])
rw=[]
for i in load('infrastructure'):
    if i['class'] in('runway','taxiway','apron','pier','minaret','communication_tower','storage_tank','gasometer','bridge'):
        g=geo(i['geometry'])
        if not inside(g.centroid):continue
        q=g if g.geom_type in('LineString','Polygon') else None
        c=g.centroid;rw.append([i['class'],[int(round(v)) for p in (q.simplify(1).exterior.coords if g.geom_type=='Polygon' else q.simplify(1).coords) for v in p] if q is not None else [int(c.x),int(c.y)]])
AREAS=[[n,*[int(v) for v in prj(c)]] for n,c in {'Crater · كريتر':[45.0360,12.7785],'Al Khusaf · الخساف':[45.0320,12.7825],'Holkat Bay · حقات':[45.0455,12.7730],'Sira · صيرة':[45.0485,12.7788],"Ma'alla · المعلا":[45.0090,12.7905],'Al Qaloua · القلوعة':[44.9995,12.7855],'Tawahi · التواهي':[44.9830,12.7865],'Gold Mohur · جولد مور':[44.9880,12.7725],'Jabal Shamsan · جبل شمسان':[45.0150,12.7720],'Khormaksar · خور مكسر':[45.0350,12.8130],'Sahel Abyan · ساحل أبين':[45.0455,12.8290],'Aden Airport · مطار عدن':[45.0290,12.8290],'Al Mansoura · المنصورة':[44.9870,12.8600],'Sheikh Othman · الشيخ عثمان':[44.9900,12.8790],'Caltex · كالتكس':[44.9860,12.8500],'Dar Saad · دار سعد':[44.9820,12.8940],'Al Memdara · الممدارة':[45.0120,12.8800],'Jabal Hadid · جبل حديد':[45.0258,12.8028],'Remi · ريمي':[45.0040,12.8590]}.items()]
json.dump(dict(x0=X0,x1=X1,z0=Z0,z1=Z1,cell=C,nx=NX,nz=NZ,tile=TS,lon0=LON0,lat0=LAT0,places=out,landmarks=LM,flat=flat,infra=rw,areas=AREAS),open(OUT+'/meta.json','w'),ensure_ascii=False,separators=(',',':'))
for f in os.listdir(OUT):print(f,os.path.getsize(OUT+'/'+f)//1024,'KB')
