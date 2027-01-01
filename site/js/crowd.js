// The crowd. Hundreds of light walkers fill the busy streets: each body type is baked once into a small table of poses and drawn
// in a single call. Anyone who comes close turns into a full Person wearing the same clothes, and back again when left behind.
import * as THREE from 'three';
import { clamp, dampAng, rng } from './util.js';
import { bake, lookOf, Person, MEN, KIDS } from './people.js'; import { isSea } from './places.js';
const R = Math.random, pick = a => a[R() * a.length | 0], CH = 40;
// how full the streets are, hour by hour: quiet dawn, busy morning, the midday rest, then everybody out until late
const HOUR = [[0, .30], [2, .10], [5, .15], [7, .6], [9, 1], [12, .95], [13.5, .6], [15.5, .8], [17, 1.15], [21, 1.1], [23, .55], [24, .30]];
const busyAt = h => { for (let i = 1; i < HOUR.length; i++) if (h <= HOUR[i][0]) { const [a, p] = HOUR[i - 1], [b, q] = HOUR[i]; return p + (q - p) * (h - a) / (b - a); } return .3; };
export class Crowd {
  constructor(g) { this.g = g; const Q = g.Q; this.max = Q.low ? 90 : Q.crowd || 210; this.rad = Q.low ? 78 : 115; this.A = []; this.on = new Set(); this.K = new Map(); this.t = 0; this.cap = 64; }
  // one draw call per body type
  body(k) { let b = this.K.get(k); if (b) return b; const B = bake(k, this.g.Q.low ? 8 : 12), n = this.cap, m = new THREE.InstancedMesh(B.geo, B.mat, n); m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; m.count = 0; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); const at = (k, s) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * s), s); a.setUsage(THREE.DynamicDrawUsage); B.geo.setAttribute(k, a); return a; }; b = { m, n: 0, F: B.F, f: at('aF', 2), c: [at('iA', 3), at('iB', 3), at('iC', 3)] }; m.customDepthMaterial = B.dep; this.g.scene.add(m); this.K.set(k, b); return b; }
  // people per 40 m of street
  dens(e, x, z) { const w = this.g.world; if (w.isSouk(e)) return 15; if (e.c > 6 && !e.car) return .6; if (isSea(w.names[e.n])) return 2.4; let b = 0; for (const s of w.M.spots) { const d = Math.hypot(s.at[0] - x, s.at[1] - z), f = Math.hypot(s.to[0] - x, s.to[1] - z); if (Math.min(d, f) < 130) b = 8; } if (b) return b; if (w.market(x, z)) return 8; if (!w.dens(x, z)) return e.c <= 2 ? .8 : .5; return e.c <= 2 ? 6 : e.c <= 4 ? 4 : 1.8; }
  fill(now) { const g = this.g, w = g.world, M = w.M, p = g.pos3(), C = [], h = busyAt(g.sky.hour) * (g.shooting() ? .2 : 1) * (g.Q.low ? .5 : 1), o = {}, i0 = (p.x - this.rad - M.x0) / 200 | 0, i1 = (p.x + this.rad - M.x0) / 200 | 0, j0 = (p.z - this.rad - M.z0) / 200 | 0, j1 = (p.z + this.rad - M.z0) / 200 | 0, seen = new Set();
    for (const k of this.on) { const [x, z] = this.pos[k]; if (Math.hypot(x - p.x, z - p.z) > this.rad + 30) { this.on.delete(k); delete this.pos[k]; } }
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const e of w.rt.get(i * 1000 + j) || []) { if (seen.has(e.id) || e.len < 8) continue; seen.add(e.id); const n = Math.ceil(e.len / CH); for (let c = 0; c < n; c++) { const k = e.id * 128 + c; if (this.on.has(k)) continue; const a = Math.min(e.len, (c + .5) * CH); w.along(e, a, o); const d = Math.hypot(o.x - p.x, o.z - p.z); if (d < this.rad) C.push([d, k, e, c, o.x, o.z]); } }
    C.sort((a, b) => a[0] - b[0]); let bud = now ? 1e9 : 3; for (const [d, k, e, c, x, z] of C) { if (this.A.length >= this.max || bud-- <= 0) break; this.on.add(k); (this.pos ||= {})[k] = [x, z]; const L = Math.min(CH, e.len - c * CH), q = this.dens(e, x, z) * h * L / CH; let m = q | 0; if (R() < q - m) m++; while (m > 0) m -= this.put(e, c * CH + R() * L, m, now ? 0 : d); } }
  pos = {};
  side(e) { const w = this.g.world; return w.isSouk(e) ? (R() * 2 - 1) * (e.w / 2 - .2) : this.g.walkOff(e) + (e.car && e.c > 2 ? .45 : 0) + R() * (e.c <= 2 ? 1.2 : .5); }
  // a one-way carriageway has its pavement on the right only: the other side is the island, or traffic
  hand(e) { return e.one && e.c <= 4 && !this.g.world.isSouk(e) ? 1 : R() < .5 ? 1 : -1; }
  // standing on some other road's tarmac?
  lane(x, z, e) { const r = this.g.world.road(x, z, 0, true); return !!r && r.e !== e && r.d < -.8 && !this.g.world.isSouk(r.e); }
  kind(e) { const k = R(), s = this.g.world.isSouk(e); return k < (s ? .5 : .62) ? pick(MEN) : k < (s ? .88 : .80) ? 'woman' : pick(KIDS); }
  // one walker, or a knot of people standing and talking
  put(e, s, left) { const w = this.g.world, o = w.along(e, s, {}), sd = this.hand(e); let l = this.side(e) * sd, X = o.x - o.dz * l, Z = o.z + o.dx * l; if (w.blocked(X, Z, 0)) { l = this.g.walkOff(e) * sd; X = o.x - o.dz * l; Z = o.z + o.dx * l; } if (w.height(X, Z) < .8 || w.blocked(X, Z, 0) || this.lane(X, Z, e)) return 1; const add = (x, z, st, yaw, k, lat = l) => { const sp = .95 + R() * .6; this.A.push({ e, s, sd, lat, dir: R() < .5 ? 1 : -1, x, z, y: w.height(x, z), yaw, sp: st ? 0 : sp, v: sp, st, k, seed: R() * 1e9 | 0, cyc: R(), ct: 15 + R() * 60, born: this.g.t }); };
    if (left > 1 && R() < .5) { const n = Math.min(left, 2 + (R() * 2.6 | 0)), a0 = R() * 6.3, wom = R() < .35; for (let i = 0; i < n; i++) { const a = a0 + i / n * 6.283, x = X + Math.cos(a) * .55, z = Z + Math.sin(a) * .55; if (w.blocked(x, z, 0)) continue; add(x, z, 1, Math.atan2(X - x, Z - z), wom ? i && R() < .3 ? pick(KIDS) : 'woman' : pick(MEN)); } return n; }
    const k = this.kind(e), y = Math.atan2(o.dx, o.dz); add(X, Z, 0, y, k); const a = this.A[this.A.length - 1]; if (a.dir < 0) a.yaw += Math.PI; if (left > 1 && R() < .45) { const x = X - o.dz * .75, z = Z + o.dx * .75; if (!w.blocked(x, z, 0)) { add(x, z, 0, a.yaw, k === 'woman' && R() < .5 ? pick(KIDS) : k, l + .75); const b = this.A[this.A.length - 1]; b.dir = a.dir; b.sp = b.v = a.sp; return 2; } } return 1; }
  lk(a) { return a.lk ||= lookOf(a.k, a.seed); }
  // close enough to see a face: hand over to a full figure
  rise(a) { const g = this.g, q = new Person(g.scene, a.k, rng(a.seed)); Object.assign(q, { x: a.x, y: a.y, z: a.z, yaw: a.yaw, e: a.e, s: a.s, dir: a.dir, sd: a.sd, lat: Math.abs(a.lat), sp: a.v, st: a.st ? 'talk' : 'walk', ct: a.ct, talk: a.st ? 1 : 0, cyc: a.cyc, v: a.st ? 0 : a.sp, cr: a.seed, face: a.yaw }); if (!a.st) { q.w.idle = 0; q.w.walk = 1; } if (w0(g, a.e)) q.lat = a.lat * a.sd; q.anim(.001); q.draw(); g.peds.push(q); return q; }
  // someone from the crowd with something to do: the first grown-up that fits becomes a full figure
  call(fn) { if (this.g.peds.length > this.g.Q.peds + 8) return null; const i = this.A.findIndex(a => !/^(boy|girl|kid)/.test(a.k) && fn(a)); return i < 0 ? null : this.rise(this.A.splice(i, 1)[0]); }
  sink(q) { const st = q.st === 'talk'; this.A.push({ e: q.e, s: q.s, sd: q.sd, lat: (q.lat ?? this.g.walkOff(q.e)) * q.sd, dir: q.dir, x: q.x, z: q.z, y: q.y, yaw: q.yaw, sp: st ? 0 : q.sp, v: q.sp, st: st ? 1 : 0, k: q.kind, seed: q.cr, cyc: q.cyc || 0, ct: 20, born: 0 }); q.gone = 2; }
  update(dt) { const g = this.g, w = g.world, p = g.pos3(), C = g.cam.matrixWorld.elements, cx = C[12], cz = C[14], fx = -C[8], fz = -C[10], v = (g.car || g.ride)?.speed || 0, near = (g.Q.low ? 13 : 19) + Math.min(v * .7, 16), o = this._o ||= {}, full = g.Q.peds + 4, car = g.car && v > 4 ? g.car : null;
    if ((this.t -= dt) < 0) { const now = this.g.t < (g.t0 || 0) + 1.2; this.t = now ? .1 : .25; if (this.lx == null || Math.hypot(this.lx - p.x, this.lz - p.z) > 150) { this.A.length = 0; this.on.clear(); this.pos = {}; this.fill(1); } else this.fill(now); this.lx = p.x; this.lz = p.z; }
    for (const q of g.peds) if (q.cr && !q.down && q.e && (q.st === 'walk' || q.st === 'talk') && !q.bus && q.pw < .05 && Math.hypot(q.x - p.x, q.z - p.z) > near + 7) this.sink(q);
    const run = g.shooting(); for (const b of this.K.values()) b.n = 0; this.fr = (this.fr || 0) + 1; let walk = 0; const out = [];
    for (let i = 0; i < this.A.length; i++) { const a = this.A[i], dx = a.x - p.x, dz = a.z - p.z, d = Math.hypot(dx, dz);
      // jump clear of the player's car, each to the nearer side
      if (car && d < 3 + v * 2) { const S = Math.sin(car.yaw), K = Math.cos(car.yaw), lz = (dx * S + dz * K) * Math.sign(car.fwd), lx = dx * K - dz * S; if (lz > 0 && Math.abs(lx) < car.T.W / 2 + .9) { const m = Math.sign(lx || 1) * 3.6 * dt, X = a.x + K * m, Z = a.z - S * m; if (!w.blocked(X, Z, 0)) { w.along(a.e, a.s, o); a.lat += (X - a.x) * -o.dz + (Z - a.z) * o.dx; a.x = X; a.z = Z; if (a.st) { a.st = 0; a.sp = a.v; } } } }
      if (d > this.rad + 38) continue; if (d < near && g.peds.length < full || d < 5) { this.rise(a); continue; } out.push(a);
      const skip = d > 60 && (i + this.fr) % 3, T = (a.dt || 0) + dt; if (skip) a.dt = T; else { a.dt = 0;
        if (run && a.st) { a.st = 0; a.sp = a.v; } const sp = run ? 3.3 : a.sp; if (a.st) { if ((a.ct -= T) < 0) { if (R() < .5) a.ct = 30; else { a.st = 0; a.sp = a.v; } } }
        else { a.s += a.dir * sp * T; let s = a.s + a.dir * 2.2; if (s < 0 || s > a.e.len) { const n = a.dir > 0 ? a.e.b : a.e.a, c = w.adj[n].filter(f => f !== a.e && f.len > 5); if (c.length) { const f = pick(c); a.e = f; a.dir = f.a === n ? 1 : -1; a.s = a.dir > 0 ? 0 : f.len; a.lat = this.side(f) * (f.one && this.hand(f) > 0 ? 1 : a.lat < 0 ? -1 : 1); a.sd = a.lat < 0 ? -1 : 1; } else { a.dir *= -1; } s = clamp(a.s + a.dir * 2.2, 0, a.e.len); }
          w.along(a.e, s, o); const X = o.x - o.dz * a.lat, Z = o.z + o.dx * a.lat; a.yaw = dampAng(a.yaw, Math.atan2(X - a.x, Z - a.z), 4, T); a.x += Math.sin(a.yaw) * sp * T; a.z += Math.cos(a.yaw) * sp * T;
          if ((a.bt = (a.bt ?? R()) - T) < 0) { a.bt = .8 + R() * .5; if (w.blocked(a.x + Math.sin(a.yaw) * 1.1, a.z + Math.cos(a.yaw) * 1.1, 0)) { if (w.blocked(a.x, a.z, 0)) a.bad = (a.bad || 0) + 1; else { a.dir *= -1; if (R() < .5) { a.lat = this.g.walkOff(a.e) * a.sd; } } } else a.bad = 0; if (a.bad > 2) { out.pop(); continue; } if (a.e.car && !a.e.one && !w.isSouk(a.e) && R() < .02 && !g.cars.some(c => c.speed > 3 && Math.hypot(c.x - a.x, c.z - a.z) < 32)) { a.lat *= -1; a.sd *= -1; } }
          a.cyc = (a.cyc + sp * T / (this.stride(a) * 1.0)) % 1; }
        a.y = w.height(a.x, a.z); }
      if ((a.x - cx) * fx + (a.z - cz) * fz < -3) continue; const b = this.body(a.k), n = b.n; if (n >= this.cap) continue; b.n++; const L = this.lk(a), M = b.m.instanceMatrix.array, j = n * 16, s = L.s, c = Math.cos(a.yaw) * s, q = Math.sin(a.yaw) * s; M[j] = c; M[j + 1] = 0; M[j + 2] = -q; M[j + 3] = 0; M[j + 4] = 0; M[j + 5] = s; M[j + 6] = 0; M[j + 7] = 0; M[j + 8] = q; M[j + 9] = 0; M[j + 10] = c; M[j + 11] = 0; M[j + 12] = a.x; M[j + 13] = a.y; M[j + 14] = a.z; M[j + 15] = 1;
      const F = b.F, f = a.st ? F + ((g.t * .8 + a.cyc * 9) % 4) : a.cyc * F, k = f | 0; b.f.array[n * 2] = Math.min(f, k + .999); b.f.array[n * 2 + 1] = a.st ? F + (k - F + 1) % 4 : (k + 1) % F; for (let t = 0; t < 3; t++) b.c[t].array.set(L.c[t], n * 3); walk++; }
    this.A = out; for (const b of this.K.values()) { b.m.count = b.n; if (b.n) { b.m.instanceMatrix.needsUpdate = b.f.needsUpdate = true; for (const c of b.c) c.needsUpdate = true; } } this.shown = walk; }
  stride(a) { return bake(a.k, this.g.Q.low ? 8 : 12).stride * this.lk(a).s; }
  // light walkers standing in the way of a car
  ahead(c, fn) { for (const a of this.A) if (this.g.world.isSouk(a.e) && Math.abs(a.x - c.x) < 22 && Math.abs(a.z - c.z) < 22) fn(a); }
}
const w0 = (g, e) => g.world.isSouk(e);
