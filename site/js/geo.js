// Tiny mesh builder: everything static in the city is written into one vertex format and one material.
import * as THREE from 'three';
import { LAYERS, PHOTO_GLSL, STOCK } from './textures.js';
const ROCK = [];
export const LITE = { on: 0 }; // phones: rounder things are built with fewer sides
export class Geo {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.l = []; this.i = []; this.v = 0; this.seed = 0; }
  vert(x, y, z, nx, ny, nz, u, v, c, lay, k = 1) { this.p.push(x, y, z); this.n.push(nx * 127, ny * 127, nz * 127, 0); this.u.push(u, v); this.c.push(c[0] * k * 255, c[1] * k * 255, c[2] * k * 255, this.seed * 255); this.l.push(lay); return this.v++; }
  // foliage: soft normals pointing out of the crown so leaves shade as one mass, not as shards
  leaves(from, x, y, z, lay = 30) { for (let i = from; i < this.v; i++) { let a = this.p[i * 3] - x, b = this.p[i * 3 + 1] - y, c = this.p[i * 3 + 2] - z; const l = Math.hypot(a, b, c) || 1; a /= l; b = b / l + .75; c /= l; const m = Math.hypot(a, b, c) || 1; this.n[i * 4] = a / m * 127; this.n[i * 4 + 1] = b / m * 127; this.n[i * 4 + 2] = c / m * 127; this.l[i] = lay; } }
  tri(a, b, c) { this.i.push(a, b, c); }
  // a,b,c,d counter-clockwise seen from outside
  quad(a, b, c, d, col, lay = LAYERS.plain, uv = [0, 0, 1, 1], k0 = 1, k1 = 1) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const i = this.v; this.vert(...a, nx, ny, nz, uv[0], uv[1], col, lay, k0); this.vert(...b, nx, ny, nz, uv[2], uv[1], col, lay, k0); this.vert(...c, nx, ny, nz, uv[2], uv[3], col, lay, k1); this.vert(...d, nx, ny, nz, uv[0], uv[3], col, lay, k1);
    this.i.push(i, i + 1, i + 2, i, i + 2, i + 3); }
  // box standing at (x,y,z) base centre, rotated by a
  box(x, y, z, w, h, d, col, a = 0, lay = LAYERS.plain, bottom = false) {
    const c = Math.cos(a), s = Math.sin(a), P = (i, j, k) => [x + i * w / 2 * c + k * d / 2 * s, y + j * h, z - i * w / 2 * s + k * d / 2 * c], g = this;
    g.quad(P(-1, 0, 1), P(1, 0, 1), P(1, 1, 1), P(-1, 1, 1), col, lay); g.quad(P(1, 0, -1), P(-1, 0, -1), P(-1, 1, -1), P(1, 1, -1), col, lay);
    g.quad(P(1, 0, 1), P(1, 0, -1), P(1, 1, -1), P(1, 1, 1), col, lay); g.quad(P(-1, 0, -1), P(-1, 0, 1), P(-1, 1, 1), P(-1, 1, -1), col, lay); g.quad(P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1), col, lay);
    if (bottom) g.quad(P(-1, 0, -1), P(1, 0, -1), P(1, 0, 1), P(-1, 0, 1), col, lay); }
  cyl(x, y, z, r0, r1, h, seg, col, cap = true, lay = LAYERS.plain, dx = 0, dz = 0) { // tapered, can lean by dx,dz
    const b = this.v, sl = (r0 - r1) / h; for (let i = 0; i <= seg; i++) { const a = i / seg * 6.2832, c = Math.cos(a), s = Math.sin(a), q = 1 / Math.hypot(1, sl); this.vert(x + c * r0, y, z + s * r0, c * q, sl * q, s * q, i / seg * 4, 0, col, lay, .86); this.vert(x + dx + c * r1, y + h, z + dz + s * r1, c * q, sl * q, s * q, i / seg * 4, h / 6.4, col, lay); }
    for (let i = 0; i < seg; i++) { const a = b + i * 2; this.i.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    if (cap) { const o = this.vert(x + dx, y + h, z + dz, 0, 1, 0, 0, 0, col, lay), e = this.v; for (let i = 0; i <= seg; i++) { const a = i / seg * 6.2832; this.vert(x + dx + Math.cos(a) * r1, y + h, z + dz + Math.sin(a) * r1, 0, 1, 0, 0, 0, col, lay); } for (let i = 0; i < seg; i++) this.i.push(o, e + i + 1, e + i); } }
  ball(x, y, z, r, col) { this.lathe(x, y, z, LITE.on > 1 ? [[r * .9, -r * .45], [r * .86, r * .5], [0, r]] : [[r * .9, -r * .45], [r, r * .1], [r * .7, r * .72], [0, r]], LITE.on > 1 ? 5 : 7, col); }
  lathe(x, y, z, prof, seg, col, lay = LAYERS.plain) { // prof: [radius,height][]
    if (LITE.on && seg > 7) { seg = 7; if (prof.length > 6) prof = prof.filter((p, i) => !i || i === prof.length - 1 || i % 2); }
    for (let k = 0; k + 1 < prof.length; k++) { const [r0, h0] = prof[k], [r1, h1] = prof[k + 1], b = this.v, nq = (i) => { const p = prof[Math.max(0, i - 1)], q = prof[Math.min(prof.length - 1, i + 1)], dr = q[0] - p[0], dh = q[1] - p[1], l = Math.hypot(dr, dh) || 1; return [dh / l, -dr / l]; }, n0 = nq(k), n1 = nq(k + 1);
      for (let i = 0; i <= seg; i++) { const a = i / seg * 6.2832, c = Math.cos(a), s = Math.sin(a); this.vert(x + c * r0, y + h0, z + s * r0, c * n0[0], n0[1], s * n0[0], 0, 0, col, lay); this.vert(x + c * r1, y + h1, z + s * r1, c * n1[0], n1[1], s * n1[0], 0, 0, col, lay); }
      for (let i = 0; i < seg; i++) { const a = b + i * 2; if (r1 > 0) this.i.push(a + 2, a + 1, a + 3); if (r0 > 0) this.i.push(a, a + 1, a + 2); } } }
  rock(x, y, z, r, col, rnd) { const g = ROCK[r > .35 ? 1 : 0] ||= new THREE.IcosahedronGeometry(1, r > .35 ? LITE.on ? 1 : 3 : LITE.on ? 0 : 1), p = g.attributes.position, sx = .7 + rnd() * .6, sy = .5 + rnd() * .45, sz = .7 + rnd() * .6, ph = rnd() * 50, k = this.v, f = (a, b, c) => { const n = Math.sin(a * 2.3 + ph) * Math.cos(c * 2.1 - ph) * .5 + Math.sin(b * 3.1 + ph * 2) * .3, q = Math.abs(Math.sin(a * 3.7 + b * 2.9 + ph) + Math.sin(c * 4.3 - b * 3.1 + ph * 1.7)) * .5; return .84 + n * .26 - q * .17; }, P = []; for (let i = 0; i < p.count; i++) { const a = p.getX(i), b = p.getY(i), c = p.getZ(i), q = f(a, b, c) * r; P.push([a * q * sx, b * q * sy, c * q * sz, a, b, c]); } for (const [a, b, c, na, nb, nc] of P) { const e = .22, q0 = f(na, nb, nc), ux = na - (f(na + e, nb, nc) - q0) / e * .9, uy = nb - (f(na, nb + e, nc) - q0) / e * .9, uz = nc - (f(na, nb, nc + e) - q0) / e * .9, nx = ux / sx, ny = uy / sy, nz = uz / sz, l = Math.hypot(nx, ny, nz) || 1; this.vert(x + a, y + b, z + c, nx / l, ny / l, nz / l, 0, 0, col, 32, .72 + .28 * Math.max(0, ny / l)); } for (let i = 0; i < p.count; i += 3) this.i.push(k + i, k + i + 1, k + i + 2); }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(this.n), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.u), 2)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8ClampedArray(this.c), 4, true)); g.setAttribute('aLayer', new THREE.BufferAttribute(new Uint8Array(this.l), 1)); g.setIndex(this.v > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.i), 1) : new THREE.BufferAttribute(new Uint16Array(this.i), 1)); g.computeBoundingSphere(); return g; }
}
export function cityMaterial(tex, U, low) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .9, metalness: 0 });
  m.onBeforeCompile = s => { Object.assign(s.uniforms, { tC: { value: tex.color }, tN: { value: tex.nr }, tPh: { value: tex.photo.c }, tPn: { value: tex.photo.h }, tSg: { value: tex.signs }, uIn: U.inside, uNight: U.night, uDay: U.day });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aLayer;varying float vL;varying vec2 vU;varying float vS;varying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvL=aLayer;vU=uv;vS=color.a;vW=(modelMatrix*vec4(position,1.)).xyz;').replace('#include <color_vertex>', 'vColor=vec4(1.);vColor.rgb=pow(color.rgb,vec3(2.2));');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
${PHOTO_GLSL}
uniform sampler2DArray tC,tN;uniform sampler2D tSg;uniform float uNight,uDay;uniform vec3 uIn;varying float vL;varying vec2 vU;varying float vS;varying vec3 vW;float gM;vec4 gN;vec3 gE;float gRo;vec2 gP;vec3 gT;vec3 gGn,gDx,gDy;
float sh(int b,int s,int l,int k){uint x=(uint(b+64)*73856093u)^(uint(s)*19349663u)^(uint(l)*83492791u)^(uint(k+1)*2654445111u);x^=x>>16;x*=73244475u;x^=x>>16;x*=73244475u;x^=x>>16;return float(x>>8)/16777216.;}
const int ST8[8]=int[8](3,7,9,11,13,17,19,21);
const float STK[9]=float[9](30.,31.,32.,43.,44.,45.,46.,47.,49.);float sg(int b,int s){int p=int(sh(0,s,1,5)*40.),q=ST8[int(sh(0,s,1,6)*8.)];return(float((p+(b+64)*q)%40)+.5)/40.;}
const int SG[40]=int[40](${STOCK.join()});
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
const vec3 SHC[8]=vec3[8](vec3(.42,.43,.42),vec3(.50,.47,.40),vec3(.14,.25,.33),vec3(.33,.35,.36),vec3(.20,.29,.24),vec3(.58,.55,.48),vec3(.30,.17,.12),vec3(.24,.33,.40));
// a shop front: painted board, pillars, and either a rolled-down shutter or a real room behind the opening
vec3 shop(vec3 wall,vec2 dx,vec2 dy){float u2=vU.x*2.,bay=floor(u2),f=u2-bay,v=vU.y;int bi=int(bay+.25),sd=int(vS*255.+.5),li=int(vL+.5);float h=sg(bi,sd),h2=sh(bi,sd,li,1),h3=sh(bi,sd,li,2);int kind=SG[int(h*40.)];gRo=.9;
 if(v>.735&&v<.965&&f>.02&&f<.98){vec3 fw=dot(gGn,vW-cameraPosition)>0.?gGn:-gGn;float su=sign(dFdx(vU.x)*dot(gDx,gT)+dFdy(vU.x)*dot(gDy,gT));float ff=dot(gT*su,cross(fw,vec3(0.,1.,0.)))>0.?f:1.-f;vec2 c=vec2((ff-.02)/.96,(v-.735)/.23);float k=floor(h*40.);vec2 cell=vec2(mod(k,4.),floor(k/4.));vec2 q=vec2((cell.x+.01+c.x*.98)*.25,1.-(cell.y+1.-(.02+c.y*.96))*.1);gRo=.55;vec3 b=textureGrad(tSg,q,dx*vec2(.52,0.)+dx.yy*vec2(0.,.42),dy*vec2(.52,0.)+dy.yy*vec2(0.,.42)).rgb;gE=b*uNight*step(.35,h2)*.9;return b*(.86+.14*smoothstep(0.,.08,c.y));}
 if(v>=.72||f<.045||f>.955){float e=smoothstep(.0,.03,abs(v-.727));return wall*mix(.55,1.,e);}
 float low=h3<.30?0.:h3<.44?.46:.68; // closed, half down, open
 if(h3>.95)low=.72;
 if(v>low){vec3 c=SHC[int(h*7.99)];vec3 r=ph(7,vec2(vW.y*.9,f*2.));float rib=fract(v*3.8/.085);c*=mix(1.,r.g*1.0,.8)*(.72+.38*smoothstep(0.,.5,rib)*smoothstep(1.,.75,rib));float ru=smoothstep(.62,.9,ph(6,vec2(f*1.7+h,v*1.4)).g*.55+(1.-v)*.35);c=mix(c,vec3(.23,.12,.06),ru*.55);gP.y+=(rib-.5)*.9;gRo=.55;if(v<low+.018)c*=.3;return c*mix(.6,1.,smoothstep(.72,.60,v));}
 vec3 V=normalize((vec4(-vViewPosition,0.)*viewMatrix).xyz);vec3 N=dot(gGn,V)>0.?-gGn:gGn;float sg=sign(dFdx(vU.x)*dot(gDx,gT)+dFdy(vU.x)*dot(gDy,gT));vec3 o=vec3(f*3.3,v*3.8,0.),d=vec3(dot(V,gT)*sg,V.y,max(dot(V,-N),.02));const vec3 R=vec3(3.3,3.15,4.2);vec3 t3=vec3(((d.x>0.?R.x:0.)-o.x)/d.x,((d.y>0.?R.y:.02)-o.y)/d.y,R.z/d.z);float t=min(t3.x,min(t3.y,t3.z));vec3 p=o+d*t;float L=STK[kind];vec3 c;float lit=mix(1.,.55,p.z/R.z);
 float tc=1.25/d.z;vec3 pc=o+d*tc;if(h2>.35&&tc<t&&pc.y<.98&&pc.x>.35&&pc.x<2.3){c=mix(vec3(.30,.20,.12),vec3(.55,.56,.55),step(.6,h2))*(.5+.5*pc.y);if(pc.y>.9)c=vec3(.62);else if(h2>.6)c*=.6+.6*textureLod(tC,vec3(pc.xy*vec2(.4,.9),L),2.).rgb;lit=.95;}
 else if(t==t3.y){if(d.y>0.){float tb=step(abs(p.x-1.65),.06)*step(abs(p.z-1.8),.7);c=vec3(.50,.48,.44);gE+=vec3(1.,.98,.9)*tb*1.3;}else{vec2 q=abs(fract(p.xz/.45)-.5);c=vec3(.46,.42,.36)*(1.-.35*smoothstep(.46,.5,max(q.x,q.y)));}}
 else{vec2 q=t==t3.z?vec2(p.x/R.x,p.y/2.9):vec2(p.z/R.z*1.2+.37,p.y/2.9);if(L>46.5&&L<47.5){vec3 fw=dot(gGn,vW-cameraPosition)>0.?gGn:-gGn;if(dot(gT*sg,cross(fw,vec3(0.,1.,0.)))<0.)q.x=1.-q.x;if(t!=t3.z)q=vec2(.02,q.y);}c=textureLod(tC,vec3(q,L),clamp(log2(length(vW-cameraPosition)*.30),.6,5.)).rgb;c*=.55+.45*smoothstep(0.,.25,p.y);}
 float warm=sh(bi,sd,li,3);vec3 lamp=mix(vec3(1.,.86,.66),vec3(.90,.97,1.),step(.4,warm));gE+=c*(lamp*lit*mix(.17,.62,uNight)+vec3(.95,.93,.88)*uDay*.62*exp(-p.z*.85));gRo=.35;
 if(h2>.55&&h2<.85){vec2 w=abs(fract(vec2(f*3.,v*1.45))-.5);if(max(w.x,w.y)>.478){gE*=0.;gRo=.4;return vec3(.55,.56,.56);}gRo=.06;gE*=.85;gM=1.;} // aluminium and glass front
 return vec3(.01);}`)
      .replace('#include <map_fragment>', `float L=floor(vL+.5),RM=0.,SK=0.;if(L>59.5){RM=L;if(L<65.5)SK=STK[int(L)-60];else if(L>68.5)SK=L-23.;L=16.;}gE=vec3(0.);gP=vec2(0.);gRo=-1.;gDx=(vec4(dFdx(-vViewPosition),0.)*viewMatrix).xyz;gDy=(vec4(dFdy(-vViewPosition),0.)*viewMatrix).xyz;gGn=normalize(cross(gDx,gDy));gT=abs(gGn.y)>.9?vec3(1.,0.,0.):normalize(cross(vec3(0.,1.,0.),gGn));vec2 wu=abs(gGn.y)>.6?vW.xz:vec2(dot(vW,gT)+vW.y*.0,vW.y);float wd=length(vW-cameraPosition),wn=smoothstep(420.,40.,wd);
bool isShop=(L>8.5&&L<12.5)||(L>24.5&&L<27.5);if(uIn.x>.5&&isShop&&(gl_FrontFacing||vU.y<.735&&distance(vW.xz,uIn.yz)<uIn.x))discard;vec2 ux=dFdx(vU),uy=dFdy(vU);vec4 tx=vec4(1.);gN=vec4(.5,.5,.9,1.);gM=0.;if(!isShop&&(L<29.5||L>32.5)&&L!=16.){tx=texture(tC,vec3(vU,L));gN=texture(tN,vec3(vU,L));gM=tx.a;}`)
      .replace('#include <color_fragment>', `float w1=dot(tx.rgb,vec3(.33)),hb=h21(vec2(floor(vS*255.+.5)*1.37,3.1));vec3 wall=vColor.rgb;bool fol=L>29.5&&L<31.5,stone=L>31.5&&L<32.5;if(fol){if(L>30.5){float e=abs(fract(vU.x*9.+vU.y*1.6)-.5);if(wd<90.&&vU.y>.10&&e>.5-vU.y*.33)discard;}else if(wd<120.){vec2 q=vU*2.6;vec2 c=floor(q);q=fract(q)-.5;float a=h21(c+floor(vColor.g*977.))*6.28;q=mat2(cos(a),sin(a),-sin(a),cos(a))*q;if(q.x*q.x*4.6+q.y*q.y*17.>.98)discard;}}
if(stone)diffuseColor.rgb=wall*ph(2,wu*.55+vW.z*.11);else if(!fol){int pl=hb<.55?6:7;vec3 pr=ph(pl,wu*.30+hb*7.);if(pl==6)pr=mix(pr,ph(6,wu.yx*.11+.3),.45);pr=mix(vec3(1.),pr,(L==16.?.85:L>32.5?.62:.9)*wn);if(L==18.||L==19.)pr=mix(vec3(1.),ph(5,wu*.4),.6*wn);if(L==18.&&vU.y<.45&&vColor.r<.6)pr=ph(8,wu*.34)*1.25;
 float st=smoothstep(.45,.9,ph(6,vec2(wu.x*.09,wu.y*.021)).g*.62);wall*=pr*mix(vec3(1.),vec3(.80,.72,.62),(1.-st)*.35*wn);${low ? '' : 'vec3 q=pn(pl,wu*.30+hb*7.);gP+=(q.xy-.5)*(L==16.?.5:1.1)*wn;'}}
if(stone){}else if(isShop)diffuseColor.rgb=shop(wall,ux,uy);
else if(L==16.||fol){gM=0.;diffuseColor.rgb*=wall*.93;}else{float sat=max(tx.r,max(tx.g,tx.b))-min(tx.r,min(tx.g,tx.b));float paint=smoothstep(.12,.02,sat)*smoothstep(.10,.55,w1)*(1.-gM);diffuseColor.rgb*=mix(tx.rgb,tx.rgb*wall*1.05,L>17.&&L<20.?1.:L==28.||L>39.5?0.:paint);if(gM>.5&&L<32.5){vec2 b=floor(vU*2.);float c=h21(b+floor(vS*255.+.5)*3.1);if(c<.45){float cv=.5+.5*sin(vU.x*190.);diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.42,.36,.27),vec3(.30,.16,.13),step(.25,c))*(.5+.5*cv)*.55,.75);}}}
if(!fol&&(L>8.5&&L<16.5||L>24.5&&L<27.5)&&L!=16.)diffuseColor.rgb*=mix(vec3(.62,.54,.44),vec3(1.),smoothstep(-.02,.20,vU.y+(h21(floor(wu*9.))-.5)*.02));
float gr=smoothstep(0.,1.,h21(floor(vW.xz*.05)));if(!isShop)diffuseColor.rgb*=mix(vec3(1.),vec3(.93,.88,.80),gr*.5);
if(RM>.5){if(SK>.5)diffuseColor.rgb=texture(tC,vec3(vU,SK)).rgb;else if(RM>66.5&&RM<67.5){vec2 q=abs(fract(vW.xz/.5)-.5);diffuseColor.rgb*=1.-.35*smoothstep(.475,.5,max(q.x,q.y))*wn;gRo=.38;}gE+=diffuseColor.rgb*(RM>67.5&&RM<68.5?1.6:.20);}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gRo>=0.?gRo:fol?1.:L==16.||stone?.9:gN.b*.98+.02;')
      .replace('#include <normal_fragment_maps>', `if(fol)normal=normalize(vNormal);else{vec3 up=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz);vec3 T=cross(up,normal);T=dot(T,T)<1e-5?normalize((viewMatrix*vec4(1.,0.,0.,0.)).xyz):normalize(T);vec2 q=(L==16.?vec2(0.):gN.xy*2.-1.)*(1.-gM*.0)+gP*(1.-gM);if(gM>.5)q*=.15;normal=normalize(normal*max(.2,1.-dot(q,q)*.5)+T*q.x*.9+up*q.y*.9);}`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nif(fol){material.specularColor=vec3(0.);material.specularF90=0.;}')
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance+=gE;if(L==28.||L>39.5)totalEmissiveRadiance+=diffuseColor.rgb*uNight*(L>41.5?.35:.9);if(!isShop&&gM>.4&&uNight>.02){vec2 b=floor(vU*2.);float r=h21(b+floor(vS*255.+.5)*7.13+floor(vW.xz*.02));float on=step(.60,r);vec3 warm=mix(vec3(1.,.66,.32),vec3(.72,.86,1.),step(.92,r));if(r>.97)warm=vec3(.70,.95,.85);vec2 wf=fract(vU*2.);float cu=.62+.38*sin(wf.x*(70.+60.*fract(r*31.))+sin(wf.y*9.)*.6);cu=mix(cu,1.,step(.72,fract(r*53.)))*mix(.55,1.1,smoothstep(.15,.85,wf.y));totalEmissiveRadiance+=warm*on*uNight*cu*(.25+.75*fract(r*17.))*.62*(.6+.4*smoothstep(.0,.25,dot(diffuseColor.rgb,vec3(.34))));}if(L==16.&&vColor.r>.98&&vColor.g>.7&&vColor.b<.4)totalEmissiveRadiance+=vec3(1.,.72,.34)*(.15+uNight*3.);`); };
  return m;
}
