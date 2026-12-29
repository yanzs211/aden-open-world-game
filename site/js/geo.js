// Tiny mesh builder: everything static in the city is written into one vertex format and one material.
import * as THREE from 'three';
import { LAYERS } from './textures.js';
export class Geo {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.l = []; this.i = []; this.v = 0; this.seed = 0; }
  vert(x, y, z, nx, ny, nz, u, v, c, lay, k = 1) { this.p.push(x, y, z); this.n.push(nx * 127, ny * 127, nz * 127, 0); this.u.push(u, v); this.c.push(c[0] * k * 255, c[1] * k * 255, c[2] * k * 255, this.seed); this.l.push(lay); return this.v++; }
  // foliage: soft normals pointing out of the crown so leaves shade as one mass, not as shards
  leaves(from, x, y, z) { for (let i = from; i < this.v; i++) { let a = this.p[i * 3] - x, b = this.p[i * 3 + 1] - y, c = this.p[i * 3 + 2] - z; const l = Math.hypot(a, b, c) || 1; a /= l; b = b / l + .75; c /= l; const m = Math.hypot(a, b, c) || 1; this.n[i * 4] = a / m * 127; this.n[i * 4 + 1] = b / m * 127; this.n[i * 4 + 2] = c / m * 127; this.l[i] = 30; } }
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
  lathe(x, y, z, prof, seg, col, lay = LAYERS.plain) { // prof: [radius,height][]
    for (let k = 0; k + 1 < prof.length; k++) { const [r0, h0] = prof[k], [r1, h1] = prof[k + 1], b = this.v, nq = (i) => { const p = prof[Math.max(0, i - 1)], q = prof[Math.min(prof.length - 1, i + 1)], dr = q[0] - p[0], dh = q[1] - p[1], l = Math.hypot(dr, dh) || 1; return [dh / l, -dr / l]; }, n0 = nq(k), n1 = nq(k + 1);
      for (let i = 0; i <= seg; i++) { const a = i / seg * 6.2832, c = Math.cos(a), s = Math.sin(a); this.vert(x + c * r0, y + h0, z + s * r0, c * n0[0], n0[1], s * n0[0], 0, 0, col, lay); this.vert(x + c * r1, y + h1, z + s * r1, c * n1[0], n1[1], s * n1[0], 0, 0, col, lay); }
      for (let i = 0; i < seg; i++) { const a = b + i * 2; this.i.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } } }
  rock(x, y, z, r, col, rnd) { const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, m = new Map(), sx = .7 + rnd() * .6, sy = .5 + rnd() * .5, sz = .7 + rnd() * .6; for (let i = 0; i < p.count; i += 3) { const q = []; for (let j = 0; j < 3; j++) { const a = p.getX(i + j), b = p.getY(i + j), c = p.getZ(i + j), k = `${a.toFixed(2)},${b.toFixed(2)},${c.toFixed(2)}`; if (!m.has(k)) m.set(k, .7 + rnd() * .5); const f = m.get(k) * r; q.push([x + a * f * sx, y + b * f * sy, z + c * f * sz]); }
      const [A, B, C] = q, ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; const k = this.v; for (const v of q) this.vert(v[0], v[1], v[2], nx / l, ny / l, nz / l, 0, 0, col, LAYERS.plain, .8 + .2 * ny / l); this.i.push(k, k + 1, k + 2); } }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(this.n), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.u), 2)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8ClampedArray(this.c), 4, true)); g.setAttribute('aLayer', new THREE.BufferAttribute(new Uint8Array(this.l), 1)); g.setIndex(this.v > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.i), 1) : new THREE.BufferAttribute(new Uint16Array(this.i), 1)); g.computeBoundingSphere(); return g; }
}
export function cityMaterial(tex, U) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .9, metalness: 0 });
  m.onBeforeCompile = s => { Object.assign(s.uniforms, { tC: { value: tex.color }, tN: { value: tex.nr }, uNight: U.night });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aLayer;varying float vL;varying vec2 vU;varying float vS;varying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvL=aLayer;vU=uv;vS=color.a;vW=(modelMatrix*vec4(position,1.)).xyz;').replace('#include <color_vertex>', 'vColor=vec4(1.);vColor.rgb=pow(color.rgb,vec3(2.2));');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
precision highp sampler2DArray;uniform sampler2DArray tC,tN;uniform float uNight;varying float vL;varying vec2 vU;varying float vS;varying vec3 vW;float gM;vec4 gN;
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}`)
      .replace('#include <map_fragment>', `float L=floor(vL+.5);vec4 tx=texture(tC,vec3(vU,L));gN=texture(tN,vec3(vU,L));gM=tx.a;diffuseColor.rgb*=1.;`)
      .replace('#include <color_fragment>', `float w1=dot(tx.rgb,vec3(.33));if(L==16.||L>29.5){gM=0.;diffuseColor.rgb*=vColor.rgb*.93;}else{float sat=max(tx.r,max(tx.g,tx.b))-min(tx.r,min(tx.g,tx.b));float paint=smoothstep(.12,.02,sat)*smoothstep(.10,.55,w1)*(1.-gM);diffuseColor.rgb*=mix(tx.rgb,tx.rgb*vColor.rgb*1.05,L>17.&&L<20.?1.:L==28.?0.:paint);}
float gr=smoothstep(0.,1.,h21(floor(vW.xz*.05)));diffuseColor.rgb*=mix(vec3(1.),vec3(.93,.88,.80),gr*.5);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=L>29.5?1.:L==16.?.88:gN.b*.98+.02;')
      .replace('#include <normal_fragment_maps>', `if(L>29.5)normal=normalize(vNormal);else if(L!=16.){vec3 up=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz);vec3 T=cross(up,normal);T=dot(T,T)<1e-5?normalize((viewMatrix*vec4(1.,0.,0.,0.)).xyz):normalize(T);vec2 q=gN.xy*2.-1.;normal=normalize(normal*max(.2,1.-dot(q,q)*.5)+T*q.x*.9+up*q.y*.9);}`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nif(L>29.5){material.specularColor=vec3(0.);material.specularF90=0.;}')
      .replace('#include <emissivemap_fragment>', `if(gM>.4&&uNight>.02){vec2 b=floor(vU*2.);float r=h21(b+floor(vS*255.)*7.13+floor(vW.xz*.02));float on=step(.60,r);vec3 warm=mix(vec3(1.,.66,.32),vec3(.72,.86,1.),step(.86,r));totalEmissiveRadiance+=warm*on*uNight*(.35+.65*fract(r*17.))*1.5;}if(L==16.&&vColor.r>.98&&vColor.g>.7&&vColor.b<.4)totalEmissiveRadiance+=vec3(1.,.72,.34)*(.15+uNight*3.);`); };
  return m;
}
