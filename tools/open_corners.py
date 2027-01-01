"""Footprints traced from satellite pictures often lean over a lane or cut off a crossing.
Trims them so that a pickup fits down every drivable street and round every corner. Keeps every building's place in the list.
usage: python3 tools/open_corners.py   (edits site/world/buildings.json)"""
import json,base64,zlib,struct,numpy as np,shapely
from shapely import STRtree
W='site/world/'
raw=zlib.decompress(base64.b64decode(json.load(open(W+'buildings.json'))['deflate']),-15);M=json.load(open(W+'meta.json'));R=json.load(open(W+'roads.json'))
CN=R['classes'];WALK={'footway','path','steps','pedestrian'};L=[];ends={}
for e in R['edges']:
    if CN[e[0]] in WALK or len(e[7])<4:continue
    w=e[2]/10
    p=np.array(e[7]).reshape(-1,2)/10;h=min(max(w/2,2.1),2.75);g=shapely.LineString(p).buffer(h,cap_style='flat');L.append(g)
    for q in(0,-1):ends.setdefault(tuple(np.round(p[q],1)),[]).append(shapely.LineString(p).buffer(h))
# the inside of every corner is rounded, as tyres have made it
for q,a in ends.items():
    if len(a)<2:continue
    u=shapely.union_all(a).intersection(shapely.Point(q).buffer(11));L.append(u.buffer(3.2).buffer(-3.2).simplify(.2))
t=STRtree(L);o=8;nT=struct.unpack_from('<I',raw,4)[0];out=bytearray(raw[:8]);cut=n=skip=0;lost=0.
for _ in range(nT):
    i,j,c=struct.unpack_from('<HHH',raw,o);o+=6;out+=struct.pack('<HHH',i,j,c);x0=M['x0']+i*200;z0=M['z0']+j*200
    for _ in range(c):
        m,f,s,k=struct.unpack_from('<BBBB',raw,o);o+=4;co=np.frombuffer(raw,'<i2',m*2,o).reshape(-1,2);o+=m*4;n+=1;A=co/20+[x0,z0];g=shapely.Polygon(A);g=g if g.is_valid else g.buffer(0);h=[L[int(a)] for a in t.query(g,predicate='intersects')]
        if h and g.area>0:
            d=g.difference(shapely.union_all(h));p=[q for q in getattr(d,'geoms',[d]) if q.geom_type=='Polygon' and q.area>10]
            b=max(p,key=lambda q:q.area).simplify(.15) if p else None
            if b is None or b.area<.45*g.area or len(b.exterior.coords)>60:skip+=1
            else:
                lost+=g.area-b.area;q=np.array(b.exterior.coords)[:-1]
                if (shapely.Polygon(A).exterior.is_ccw)!=(b.exterior.is_ccw):q=q[::-1]
                co=np.round((q-[x0,z0])*20).astype('<i2');cut+=1
        out+=struct.pack('<BBBB',len(co),f,s,k)+co.astype('<i2').tobytes()
c=zlib.compressobj(9,zlib.DEFLATED,-15);d=c.compress(bytes(out))+c.flush();json.dump({'deflate':base64.b64encode(d).decode()},open(W+'buildings.json','w'))
print(n,'buildings, trimmed',cut,'left alone',skip,'m2 taken',int(lost))
