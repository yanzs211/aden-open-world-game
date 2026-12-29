# plan.py x0 z0 x1 z1 scale out.png: draws a map plan of the baked world
import os,json,base64,zlib,struct,sys,numpy as np
from PIL import Image,ImageDraw
W=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../site/world/');M=json.load(open(W+'meta.json'));R=json.load(open(W+'roads.json'))
b=zlib.decompress(base64.b64decode(json.load(open(W+'buildings.json'))['deflate']),-15)
x0,z0,x1,z1,s=map(float,sys.argv[1:6]);I=Image.new('RGB',(int((x1-x0)*s),int((z1-z0)*s)),'#e8dcc4');d=ImageDraw.Draw(I)
C=['#c33','#e60','#e90','#cc0','#8a8','#8a8','#9ab','#9ab','#b98','#bbb','#bbb','#bbb','#bbb','#999','#c33']
for e in R['edges']:
    P=[((e[7][i]/10-x0)*s,(e[7][i+1]/10-z0)*s) for i in range(0,len(e[7]),2)];d.line(P,fill=C[e[0]],width=max(1,int(e[2]/10*s)))
n=struct.unpack_from('<I',b,4)[0];o=8;big=[]
for _ in range(n):
    i,j,k=struct.unpack_from('<HHH',b,o);o+=6
    for q in range(k):
        m,f,st,kd=struct.unpack_from('<BBBB',b,o);o+=4;co=np.frombuffer(b,'<i2',m*2,o).reshape(-1,2)/20+[M['x0']+i*200,M['z0']+j*200];o+=m*4
        c=co.mean(0)
        if x0<c[0]<x1 and z0<c[1]<z1:
            d.polygon([((x-x0)*s,(z-z0)*s) for x,z in co],fill='#567' if kd!=1 else '#2a6',outline='#123')
            L=np.hypot(*(co-np.roll(co,1,0)).T).max()
            if L>28:d.text(((c[0]-x0)*s,(c[1]-z0)*s),f'{f}',fill='#fff')
for g in range(int(x0//100+1)*100,int(x1),100):d.line([((g-x0)*s,0),((g-x0)*s,8)],fill='red');d.text(((g-x0)*s,8),str(g),fill='red')
for g in range(int(z0//100+1)*100,int(z1),100):d.line([(0,(g-z0)*s),(8,(g-z0)*s)],fill='red');d.text((9,(g-z0)*s-5),str(g),fill='red')
I.save(sys.argv[6])
