// Street life: minibuses that stop wherever a hand goes up, people climbing on and off, vendors, shouting, horns, bike spills.
import * as THREE from 'three';
import { clamp, damp, angDiff } from './util.js';
import { Person } from './people.js'; import { ar } from './lang.js';
const R = Math.random, pick = a => a[R() * a.length | 0];
const SAY = ar ? {
  bus: ['كريتر! كريتر! كريتر!', 'الشيخ عثمان! الشيخ!', 'المعلا، التواهي!', 'خور مكسر! واحد باقي!', 'اطلع اطلع!'],
  sell: ['طازج يا موز!', 'مانجو! مانجو حالي!', 'تعال شوف!', 'الكيلو بألف!', 'عمبا عدني!'],
  hail: ['وقف يا أسطى!', 'على جنب!', 'كريتر؟', 'معاك مكان؟'],
  ride: ['هيا هيا!', 'انتبه يا عم!', 'شوي شوي!'],
  drive: ['يا أخي امشي!', 'حرك!', 'الطريق يا ناس!'],
  tea: ['شاي عدني!', 'واحد شاهي ملبن!', 'والله صدق!', 'هههه لا لا!']
} : {
  bus: ['Crater! Crater! Crater!', 'Sheikh Othman! Sheikh!', 'Ma’alla, Tawahi!', 'Khormaksar! One seat left!', 'Get on, get on!'],
  sell: ['Fresh bananas!', 'Mango! Sweet mango!', 'Come, look!', 'A thousand a kilo!'],
  hail: ['Stop, driver!', 'Pull over!', 'Crater?', 'Got room?'],
  ride: ['Go, go!', 'Watch out, uncle!', 'Slowly, slowly!'],
  drive: ['Brother, move!', 'Yalla, move it!', 'Clear the road!'],
  tea: ['Adeni tea!', 'One milk tea!', 'I swear it’s true!', 'Hahaha no, no!']
};
export class Life {
  constructor(g) { this.g = g; this.ht = 2; this.vt = 1; }
  // ---------------- minibuses. Every seat is filled when the bus is made; the empty ones are just hidden until someone gets on
  isBus(c) { return !!c.T.rows; }
  room(c) { const K = c.crew.slice(1, c.o.open ? -1 : undefined); for (let i = R() * 4 | 0; i > 0 && K.length; i--) K.splice(R() * K.length | 0, 1)[0].off = 1; }
  seats(c, on) { const q = c.crew?.find(q => !!q.off === on && q !== this.seat); if (on && q) q.off = 0; else if (!on && c.crew) { const K = c.crew.slice(1, c.o.open ? -1 : undefined).filter(q => !q.off); if (!K.length) return null; const k = pick(K); k.off = 1; return k; } return q; }
  door(c, o, out = .45) { const T = c.T, s = Math.sin(c.yaw), k = Math.cos(c.yaw), x = -(T.W / 2 + out), z = (T.doors[0] + T.doors[1]) / 2 - .12; o.x = c.x + x * k + z * s; o.z = c.z - x * s + z * k; return o; }
  // is anyone standing at the kerb ahead of this bus?
  plan(c) { const A = c.ai; for (const q of this.g.peds) if (q.st === 'wait' && q.e === A.e && !q.bus) { const k = (q.s - A.s) * A.dir; if (k > 6 && k < 42 && q.sd === A.dir) return q.s; }
    // nobody waiting: stop anyway for whoever is walking on this side, in the middle of the road if need be
    if (A.e.c < 6 && R() < .7) { this.g.folk.call(a => a.e === A.e && a.sd === A.dir && (a.s - A.s) * A.dir > 9 && (a.s - A.s) * A.dir < 36); for (const q of this.g.peds) if ((q.st === 'walk' || q.st === 'talk') && !q.child && q.e === A.e && q.sd === A.dir) { const k = (q.s - A.s) * A.dir; if (k > 7 && k < 40) { const o = this.g.world.along(A.e, q.s, {}); q.st = 'wait'; q.talk = 0; q.ct = 22; q.lead = 1; q.face = Math.atan2(o.dz * q.sd, -o.dx * q.sd) - .6 * q.sd; return q.s; } } } return null; }
  serve(c) { const g = this.g, o = {}; c.hold = 7 + R() * 5; c.stopAt = null; c.sv = 9 + R() * 12; this.door(c, o); for (let i = 0; i < 2; i++) g.folk.call(a => Math.hypot(a.x - o.x, a.z - o.z) < 14); let n = 0; for (const q of g.peds) if ((q.st === 'wait' || (q.st === 'walk' || q.st === 'talk') && !q.child && n < 3 && R() < .7) && n < 5 && !q.down && Math.hypot(q.x - o.x, q.z - o.z) < 16) { q.talk = 0; q.st = 'board'; q.bus = c; q.del = .6 + n++ * .75; }
    const out = R() < .6 ? 1 + (R() * 2 | 0) : 0; for (let i = 0; i < out && g.peds.length < g.Q.peds + 8; i++) { const m = this.seats(c, false); if (!m) break; const q = new Person(g.scene, m.kind); this.door(c, o, .5 + i * .6); Object.assign(q, { x: o.x, z: o.z, y: g.world.height(o.x, o.z), e: c.ai.e, s: c.ai.s, dir: R() < .5 ? 1 : -1, sd: c.ai.e.one ? 1 : c.ai.dir, sp: 1.3, st: 'walk', yaw: c.yaw - 1.57 }); g.peds.push(q); } if (c.o.open) this.shout(c, 'bus', 1); }
  // ---------------- you as a passenger: two hundred riyals, get off wherever you like
  bus() { const g = this.g, p = g.me, o = this._q ||= {}; for (const c of g.cars) if (this.isBus(c) && c.crew && c.driver && c.hp > 0 && (c.hold > 0 || c.speed < 1)) { this.door(c, o); if (Math.hypot(o.x - p.x, o.z - p.z) < 1.9) return c; } return null; }
  hop(c) { const g = this.g; if (g.money < 200) return g.ui.toast('Not enough money'); this.seat = c.crew.find(q => q.off) || this.seats(c, false); if (!this.seat) return; g.money -= 200; g.ride = c; c.hold = 1.2; g.audio.coin(); g.audio.door(); this.stop = 0; const p = g.me; p.pose = 'seat'; p.pw = 1; p.v = 0; p.fall = 0; g.cy = c.yaw; g.cs = null; g.ui.toast('Press E to get off'); }
  off() { const c = this.g.ride; if (c.speed < 1.5) return this.down(); this.stop = 1; c.stopAt = null; this.g.ui.say(this.g.me, ar ? 'على جنب يا أسطى!' : 'Pull over, driver!'); }
  down() { const g = this.g, c = g.ride, p = g.me, o = {}; if (!c) return; g.ride = this.seat = null; this.stop = 0; p.pose = null; p.pw = 0; p.quat = null; p.v = p.vy = 0; this.door(c, o, .6); p.x = o.x; p.z = o.z; g.world.collide(p, .33, p.y); p.y = g.world.height(p.x, p.z); p.yaw = g.cy = c.yaw - 1.57; c.hold = Math.max(c.hold || 0, 1.5); g.cs = null; g.audio.door(); }
  riding(dt) { const g = this.g, c = g.ride, p = g.me; if (c.hp <= 0 || !c.crew || !c.driver || !g.cars.includes(c)) return this.down(); if (this.stop) { c.hold = Math.max(c.hold || 0, .5); if (c.speed < .6) return this.down(); } const v = this._v ||= new THREE.Vector3(); v.copy(this.seat.position).applyEuler(c.bodyG.rotation).applyAxisAngle(this._u ||= new THREE.Vector3(0, 1, 0), c.yaw).add(c.group.position); p.x = v.x; p.y = v.y; p.z = v.z; p.yaw = c.yaw; p.quat = (p._q ||= new THREE.Quaternion()).setFromEuler(new THREE.Euler(c.bodyG.rotation.x, c.yaw, c.bodyG.rotation.z, 'YXZ')); p.pose = 'seat'; p.pw = 1; p.v = 0; p.anim(dt); p.draw(); }
  // a fruit cart with its owner behind it
  stall() { const g = this.g, p = g.me; for (const d of g.world.det.values()) for (const s of d.stalls || []) if (s.q && !s.q.down && s.q.st === 'sell' && Math.hypot(s[0] - p.x, s[1] - p.z) < 2.2) return s; return null; }
  fruit(s) { const g = this.g; if (g.money < 300) return g.ui.toast('Not enough money'); g.money -= 300; g.hp = Math.min(100, g.hp + 30); g.stam = 1; g.audio.coin(); g.ui.toast(pick(['Two bananas, sweet as sugar', 'A ripe mango', 'Cold slices of melon'])); this.shout(s.q, 'sell', 1); }
  // ---------------- people who are not just walking; returns [speed, heading]
  ped(q, dt) { if (q.pose === 'hail' && q.st !== 'wait') q.pose = null;
    if (q.st === 'sell' || q.st === 'buy') { q.talk = q.st === 'sell' || (this.g.t + q.ph) % 7 < 3 ? 1 : 0; if (q.st === 'buy' && (q.ct -= dt) < 0) { q.st = 'walk'; q.talk = 0; } return [0, q.face]; }
    if (q.st === 'wait') { if ((q.ct -= dt) < 0) { q.st = 'walk'; q.pose = null; return [0, q.yaw]; } const up = this.g.cars.some(c => c.stopAt != null && Math.hypot(c.x - q.x, c.z - q.z) < 34); q.pose = up && q.lead ? 'hail' : null; return [0, q.face]; }
    if (q.st === 'board') { const c = q.bus; if (!c || !(c.hold > 0) || !this.g.cars.includes(c)) { q.bus = null; q.st = 'wait'; q.ct = 20; q.face ??= q.yaw; return [0, q.yaw]; } if ((q.del -= dt) > 0) return [0, q.yaw]; const o = this.door(c, this._d ||= {}, .36), dx = o.x - q.x, dz = o.z - q.z, d = Math.hypot(dx, dz); c.hold = Math.max(c.hold, 1.2); q.bt = (q.bt || 0) + dt; if (q.bt > 14) q.gone = 1; if (q.up > 0 || d < .55) { q.up = (q.up || 0) + dt; const i = this.door(c, this._i ||= {}, -.6); q.x = damp(q.x, i.x, 4, dt); q.z = damp(q.z, i.z, 4, dt); if (q.up > .55) { q.gone = 1; this.seats(c, true); } return [0, c.yaw + 1.57]; } 
      // came up on the wrong side: walk round the nearer end instead of pushing at the metal
      const sy = Math.sin(c.yaw), cy = Math.cos(c.yaw), ax = q.x - c.x, az = q.z - c.z, lx = ax * cy - az * sy, lz = ax * sy + az * cy, W = c.T.W / 2, E = c.T.L / 2; if (lx > -W - .1) { const e = (lz < 0 ? -1 : 1) * (E + .9), past = Math.abs(lz) > E + .5, tx = past ? -W - .8 : Math.max(lx, W + .6), gx = tx - lx, gz = e - lz; return [1.9, Math.atan2(gx * cy + gz * sy, -gx * sy + gz * cy)]; }
      return [d > 3 ? 2.3 : 1.5, Math.atan2(dx, dz)]; }
    return null; }
  // a knot of people waiting at the kerb
  waiters(e, at, s) { if (e.one) s = 1; const g = this.g, w = g.world, o = w.along(e, at, {}), n = 2 + (R() * 3 | 0), f = w.isMain(e) ? e.w / 2 - .5 : e.w / 2 + .2; for (let i = 0; i < n; i++) { const a = (i - n / 2) * .85 + R() * .3, b = f + R() * .7, x = o.x - o.dz * b * s + o.dx * a, z = o.z + o.dx * b * s + o.dz * a; if (w.blocked(x, z, 0)) continue; const q = new Person(g.scene, R() < .6 ? 'man' : 'woman'); Object.assign(q, { x, z, y: w.height(x, z), e, s: at, sd: s, dir: s, sp: 1.2 + R() * .3, st: 'wait', ct: 40 + R() * 50, lead: !i }); q.yaw = q.face = Math.atan2(o.dz * s, -o.dx * s) - .5 * s + R() * .8; g.peds.push(q); } }
  // whoever owns the barrow stands behind it, with a customer or two
  vendors() { const g = this.g, p = g.pos3(), w = g.world; for (const d of w.det.values()) for (const s of d.stalls || []) { const D = Math.hypot(s[0] - p.x, s[1] - p.z); if (D > 85 || s.q && !s.q.out && g.peds.includes(s.q) || g.peds.length > g.Q.peds + 6) continue; if (D < 30 && g.t > (g.t0 || 0) + 5 && Math.abs(angDiff(g.cy, Math.atan2(s[0] - p.x, s[1] - p.z))) < .9) continue; const n = 1 + (R() * 2.6 | 0); for (let i = 0; i < n; i++) { const sd = (i ? 1 : -1) * s[3], u = i ? -.6 + (i - 1) * 1.1 : R() * .6 - .3, x = s[0] + u * Math.cos(s[2]) + sd * 1.0 * Math.sin(s[2]), z = s[1] - u * Math.sin(s[2]) + sd * 1.0 * Math.cos(s[2]); if (w.blocked(x, z, 0)) continue; const r = w.road(x, z, 40), q = new Person(g.scene, i && R() < .4 ? 'woman' : 'man'); Object.assign(q, { x, z, y: w.height(x, z), e: r?.e, s: r?.at || 0, sd: 1, dir: 1, sp: 1.2, st: i ? 'buy' : 'sell', ct: 15 + R() * 30 }); q.yaw = q.face = Math.atan2(s[0] - x, s[1] - z); if (!i) s.q = q; g.peds.push(q); } } }
  // q is a person, or a whole bus when the conductor is the one calling
  shout(q, k, force) { const g = this.g, p = g.pos3(), d = Math.hypot(q.x - p.x, q.z - p.z); if (d > 42) return; g.audio.voice(q.x, q.z, q.kind === 'woman' ? 1.6 : .85 + (q.ph || 3) * .05, k === 'bus' || k === 'sell' ? 3 + (R() * 3 | 0) : 2); if (d < 24 && (force || R() < .8) && g.ui.bub.length < 3) g.ui.say(q, pick(SAY[k])); }
  // thrown off your own motorbike
  eject(c) { const g = this.g, p = g.me; g.car = null; p.pose = null; p.pw = 0; p.quat = null; p.y = c.y; p.vy = 1.5; p.fall = .02; p.kt = 1.2; p.kx = c.vx * .6; p.kz = c.vz * .6; p.v = 0; g.hp -= 12; g.sh = .7; g.audio.hitS(); g.jobs.left(c); }
  // ---------------- every frame
  update(dt) { const g = this.g; if (g.ride) this.riding(dt); const p = g.pos3();
    if (g.shooting() && !this.sh) for (const q of g.peds) if (q.kind !== 'police' && !q.down && q.st !== 'idle') { q.st = 'flee'; q.ft = 14; q.e = null; } this.sh = g.shooting();
    for (const c of g.cars) { const d = Math.hypot(c.x - p.x, c.z - p.z); if (c.T.moto && !c.fallen && (c.spillNow || c.hp <= 0 && c.driver)) { c.spillNow = 0; c.fallen = 1; if (c.driver) g.spill(c, 1); if (c === g.car) this.eject(c); c.vx *= .3; c.vz *= .3; } if (!c.ai) continue;
      if (c.ovt > 0) c.ovt -= dt; c.lo = damp(c.lo || 0, c.ovt > 0 ? -2.7 : c.lb || 0, 1.6, dt); if (c.hold > 0) c.hold -= dt;
      if (this.isBus(c) && c.crew) { c.sv ??= R() * 3; if (!(c.hold > 0) && d < 130 && (c.sv -= dt) < 0) { if (c.stopAt == null) { c.sv = .3; c.stopAt = this.plan(c); c.se = c.ai.e; } else if (c.se !== c.ai.e) c.stopAt = null; else if ((c.stopAt - c.ai.s) * c.ai.dir < 2.4 && c.speed < 1.5) this.serve(c); } } }
    if ((this.vn = (this.vn || 0) - dt) < 0) { this.vn = 1.5; this.vendors(); }
    // horns: always somebody, more when the street is jammed
    if ((this.ht -= dt) < 0) { const near = g.cars.filter(c => c !== g.car && c.driver && Math.hypot(c.x - p.x, c.z - p.z) < 95), jam = near.filter(c => c.speed < 1 && !(c.hold > 0)); this.ht = near.length ? clamp(7 / (near.length + jam.length * 2), .5, 5) * (.4 + R() * 1.4) : 3; const c = jam.length && R() < .75 ? pick(jam) : near.length && pick(near); if (c) { g.audio.horn(c.T.moto ? 5 : c.T.mass, c.x, c.z); if (c.speed < 2 && R() < .3) this.shout(c.driver, 'drive'); } }
    if ((this.vt -= dt) < 0) { this.vt = 1.1 + R() * 2.4; const L = []; for (const q of g.peds) if (Math.hypot(q.x - p.x, q.z - p.z) < 40 && !q.down) { if (q.st === 'sell') L.push([q, 'sell'], [q, 'sell']); else if (q.st === 'sit') L.push([q, 'tea']); else if (q.st === 'wait' && q.pose === 'hail') L.push([q, 'hail'], [q, 'hail']); } for (const c of g.cars) if (c.o.open && c.driver && c.speed < 9) L.push([c, 'bus'], [c, 'bus']); else if (c.T.moto && c.driver && c.crew?.length > 1) L.push([c.driver, 'ride']); if (L.length) this.shout(...pick(L)); } }
}
