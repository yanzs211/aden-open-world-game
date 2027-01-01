// Every surface texture is painted here at load time: facades, sand, rock, asphalt, signs.
import * as THREE from 'three';
import { rng, lerp, clamp } from './util.js';
export const AR = '"Noto Kufi Arabic","Segoe UI",Tahoma,Arial,sans-serif';
export function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; }

// tileable fractal noise, 0..1
export function tileNoise(n, cells, oct, seed, ridge) {
  const out = new Float32Array(n * n); let amp = 1, tot = 0;
  for (let o = 0; o < oct; o++) {
    const c = cells << o, r = rng(seed + o * 77), g = new Float32Array(c * c); for (let i = 0; i < g.length; i++) g[i] = r();
    for (let y = 0; y < n; y++) { const fy = y / n * c, j = fy | 0; let v = fy - j; v = v * v * (3 - 2 * v);
      for (let x = 0; x < n; x++) { const fx = x / n * c, i = fx | 0; let u = fx - i; u = u * u * (3 - 2 * u);
        const i1 = (i + 1) % c, j1 = (j + 1) % c; let q = lerp(lerp(g[j * c + i], g[j * c + i1], u), lerp(g[j1 * c + i], g[j1 * c + i1], u), v);
        if (ridge) q = 1 - Math.abs(q * 2 - 1); out[y * n + x] += q * amp; } }
    tot += amp; amp *= .5; }
  for (let i = 0; i < out.length; i++) out[i] /= tot; return out;
}
// packs height-derived normal (rg), luminance (b), height (a): one fetch gives a whole surface
export function packed(n, height, lum, strength) {
  const d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x;
    const dx = (height[y * n + (x + 1) % n] - height[y * n + (x + n - 1) % n]) * strength, dy = (height[((y + 1) % n) * n + x] - height[((y + n - 1) % n) * n + x]) * strength, l = 1 / Math.hypot(dx, dy, 1);
    d[i * 4] = (-dx * l * .5 + .5) * 255; d[i * 4 + 1] = (-dy * l * .5 + .5) * 255; d[i * 4 + 2] = clamp(lum[i], 0, 1) * 255; d[i * 4 + 3] = clamp(height[i], 0, 1) * 255; }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
// photo-scanned ground (see tools/bake_ground.py): normal + brightness in one picture, height in another
async function scan(name) { const get = async f => { const i = new Image(); i.src = `tex/${f}.jpg`; await i.decode(); const [c, g] = canvas(i.width, i.height); g.drawImage(i, 0, 0); return g.getImageData(0, 0, c.width, c.height); }, [a, h] = await Promise.all([get(name), get(name + '_h')]); for (let i = 3; i < a.data.length; i += 4) a.data[i] = h.data[i - 3]; const t = new THREE.DataTexture(new Uint8Array(a.data.buffer), a.width, a.height); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t; }
export async function groundTextures() {
  const n = 512, A = tileNoise(n, 6, 6, 3), B = tileNoise(n, 40, 3, 9), R = tileNoise(n, 5, 6, 21, true), S = tileNoise(n, 90, 2, 5);
  const sandH = A.map((a, i) => a * .55 + B[i] * .45), sandL = A.map((a, i) => .5 + (a - .5) * .5 + (B[i] - .5) * .45);
  const r = rng(4); // pebbles
  for (let k = 0; k < 900; k++) { const x = r() * n | 0, y = r() * n | 0, s = 1 + r() * r() * 5, l = (r() - .5) * .5; for (let j = -s | 0; j <= s; j++) for (let i = -s | 0; i <= s; i++) { const d = Math.hypot(i, j) / s; if (d < 1) { const q = ((y + j + n) % n) * n + (x + i + n) % n; sandH[q] += (1 - d * d) * .35; sandL[q] += l * (1 - d * d); } } }
  const rockH = R.map((a, i) => a * .8 + A[i] * .2), rockL = R.map((a, i) => .28 + a * .42 + (S[i] - .5) * .25);
  const asH = S.map((a, i) => a * .6 + B[i] * .4), asL = S.map((a, i) => .5 + (a - .5) * .55 + (A[i] - .5) * .5);
  for (let k = 0; k < 16; k++) { let x = r() * n, y = r() * n, a = r() * 6.28; for (let s = 0; s < 160; s++) { a += (r() - .5) * .7; x += Math.cos(a); y += Math.sin(a); const q = ((y | 0) + n * 4) % n * n + ((x | 0) + n * 4) % n; asH[q] = 0; asL[q] = .12; } } // cracks
  const crack = packed(n, asH, asL, 1.3); try { const [sand, rock, asphalt] = await Promise.all(['sand', 'rock', 'asphalt'].map(scan)); return { sand, rock, asphalt, crack, grain: sand }; }
  catch { return { sand: packed(n, sandH, sandL, 2.6), rock: packed(n, rockH, rockL, 7), asphalt: crack, crack, grain: crack }; }
}

// ---------- facades: a texture array. rgb = colour, a = glass mask; second array = normal + roughness
const N = 512;
export const LAYERS = { upper: 9, ground: 9, nGround: 7, plain: 16, glass: 17, block: 18, blockWin: 19, mu: 20, mg: 25, ads: 28, stucco: 29, count: 30 };
export function facades() {
  const L = LAYERS.count, C = new Uint8Array(N * N * 4 * L), Nn = new Uint8Array(N * N * 4 * L), base = tileNoise(N, 5, 6, 91), fine = tileNoise(N, 64, 2, 17), streak = tileNoise(N, 12, 4, 55);
  for (let l = 0; l < L; l++) {
    const [c, g] = canvas(N, N), [hc, h] = canvas(N, N), [mc, m] = canvas(N, N), r = rng(l * 71 + 5);
    g.fillStyle = '#fff'; g.fillRect(0, 0, N, N); h.fillStyle = '#808080'; h.fillRect(0, 0, N, N); m.fillStyle = '#000'; m.fillRect(0, 0, N, N);
    const rect = (x, y, w, H, col, z, gl) => { g.fillStyle = col; g.fillRect(x, y, w, H); if (z != null) { h.fillStyle = `rgb(${z},${z},${z})`; h.fillRect(x, y, w, H); } if (gl != null) { m.fillStyle = gl ? '#fff' : '#000'; m.fillRect(x, y, w, H); } };
    const grime = (x, y, w, len, a) => { for (let i = 0; i < w; i += 3) { const q = len * (.3 + r() * .7), G = g.createLinearGradient(0, y, 0, y + q); G.addColorStop(0, `rgba(70,52,36,${a * (.4 + r() * .6)})`); G.addColorStop(1, 'rgba(70,52,36,0)'); g.fillStyle = G; g.fillRect(x + i, y, 3, q); } };
    const WC = ['#6b4a30', '#3f6b62', '#2f5a86', '#7d7468', '#d8d2c4', '#8a5a34'];
    const win = (x, y, w, H, st) => { // recessed window with frame, sill, shutters or grille
      const f = WC[(st + l) % WC.length]; rect(x - 5, y - 5, w + 10, H + 10, 'rgba(0,0,0,.16)', 118); rect(x, y, w, H, f, 60, 0);
      const k = w > 90 ? 3 : 2, pw = (w - 6 * (k + 1)) / k; for (let i = 0; i < k; i++) { rect(x + 6 + i * (pw + 6), y + 7, pw, H - 14, r() < .5 ? '#1d2a30' : '#26343a', 40, 1); }
      const sh = g.createLinearGradient(0, y, 0, y + H * .4); sh.addColorStop(0, 'rgba(0,0,0,.6)'); sh.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = sh; g.fillRect(x, y, w, H * .4);
      if (st % 3 === 1) { for (const s of [-1, 1]) { const sx = s < 0 ? x - w * .42 : x + w; rect(sx, y, w * .4, H, f, 165, 0); for (let i = 6; i < H - 6; i += 9) { g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(sx + 4, y + i, w * .4 - 8, 3); h.fillStyle = '#707070'; h.fillRect(sx + 4, y + i, w * .4 - 8, 3); } } }
      if (st % 3 === 2) { g.strokeStyle = 'rgba(230,226,214,.9)'; g.lineWidth = 3; h.strokeStyle = '#c0c0c0'; h.lineWidth = 3; for (let i = 0; i <= 6; i++) for (const q of [g, h]) { q.beginPath(); q.moveTo(x + i * w / 6, y); q.lineTo(x + i * w / 6, y + H); q.stroke(); } for (let i = 1; i < 4; i++) for (const q of [g, h]) { q.beginPath(); q.moveTo(x, y + i * H / 4); q.lineTo(x + w, y + i * H / 4); q.stroke(); } }
      rect(x - 8, y + H + 2, w + 16, 9, 'rgba(255,255,255,.35)', 200); grime(x - 4, y + H + 11, w + 8, 90, .42); };
    const ac = (x, y) => { rect(x, y, 62, 44, '#d9d6cc', 225, 0); g.fillStyle = '#8f8d86'; g.beginPath(); g.arc(x + 38, y + 22, 17, 0, 7); g.fill(); g.fillStyle = '#3b3b39'; g.beginPath(); g.arc(x + 38, y + 22, 13, 0, 7); g.fill(); grime(x, y + 44, 62, 110, .55); g.strokeStyle = '#a9a69c'; g.lineWidth = 3; g.beginPath(); g.moveTo(x + 6, y + 44); g.lineTo(x + 6, y + 120); g.stroke(); };
    if (l >= LAYERS.mu) { // Ma'alla main street, drawn from street footage of Madram St
      const pane = (x, y, w, H, n, col = '#e9e6dc') => { rect(x - 4, y - 4, w + 8, H + 8, 'rgba(0,0,0,.22)', 110); rect(x, y, w, H, col, 70, 0); const pw = (w - 5 * (n + 1)) / n; for (let i = 0; i < n; i++) { const X = x + 5 + i * (pw + 5), op = r(); if (op < .16) rect(X, y + 5, pw, H - 10, '#0b0d0e', 40, 0); else { rect(X, y + 5, pw, H - 10, ['#27343a', '#33434a', '#1d272c'][r() * 3 | 0], 45, 1); if (r() < .3) { g.fillStyle = ['rgba(200,180,140,.55)', 'rgba(150,60,50,.45)', 'rgba(220,220,210,.5)'][r() * 3 | 0]; g.fillRect(X, y + 5, pw, (H - 10) * (.3 + r() * .7)); } g.strokeStyle = 'rgba(225,222,210,.8)'; g.lineWidth = 2; for (let k = 1; k < 3; k++) { g.beginPath(); g.moveTo(X, y + 5 + k * (H - 10) / 3); g.lineTo(X + pw, y + 5 + k * (H - 10) / 3); g.stroke(); } } } const G = g.createLinearGradient(0, y, 0, y + 22); G.addColorStop(0, 'rgba(0,0,0,.7)'); G.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = G; g.fillRect(x, y, w, 22); rect(x - 7, y + H + 3, w + 14, 7, 'rgba(255,255,255,.4)', 190); grime(x - 5, y + H + 10, w + 10, 80, .5); };
      const k = l - LAYERS.mu;
      if (k === 0) for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const x = i * 256, y = j * 256; pane(x + 56, y + 70, 144, 106, 3); if (r() < .55) ac(x + 96, y + 186 > 440 ? y + 184 : y + 192); else if (r() < .5) { g.fillStyle = 'rgba(120,96,66,.25)'; g.fillRect(x + 30 + r() * 120, y + 190, 60, 50); } }
      if (k === 1) for (let j = 0; j < 2; j++) for (let i = 0; i < 4; i++) { const x = i * 128, y = j * 256, a = (i + j) % 2; pane(x + 36, y + 66, 66, 118, 2, '#dcd6c6'); if (a) { g.fillStyle = '#20282b'; g.beginPath(); g.arc(x + 69, y + 64, 33, Math.PI, 0); g.fill(); h.fillStyle = '#484848'; h.beginPath(); h.arc(x + 69, y + 64, 33, Math.PI, 0); h.fill(); } rect(x, y, 20, 256, 'rgba(255,255,255,.35)', 235); rect(x + 20, y, 7, 256, 'rgba(0,0,0,.28)', 128); if (r() < .3) ac(x + 40, y + 200); }
      if (k === 2) for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const x = i * 256, y = j * 256; rect(x + 30, y + 40, 196, 176, 'rgba(110,86,50,.16)', 104); pane(x + 44, y + 58, 74, 118, 2, '#cfc6ae'); pane(x + 138, y + 58, 74, 118, 2, '#8d7a58'); for (let q = 0; q < 3; q++) rect(x + 48 + q * 58, y + 194, 40, 14, 'rgba(60,44,28,.5)', 90); rect(x, y, 26, 256, 'rgba(255,250,230,.4)', 215); rect(x, y + 238, 256, 14, 'rgba(255,250,230,.4)', 205); if (r() < .5) ac(x + 150, y + 180); if (r() < .3) { g.fillStyle = '#c9c6bb'; g.beginPath(); g.ellipse(x + 80, y + 200, 26, 30, .3, 0, 7); g.fill(); g.strokeStyle = '#6d6a60'; g.lineWidth = 3; g.stroke(); } }
      if (k === 3) for (let j = 0; j < 2; j++) { const y = j * 256; rect(0, y + 34, N, 138, '#2b2621', 24, 0); const G = g.createLinearGradient(0, y + 34, 0, y + 172); G.addColorStop(0, 'rgba(0,0,0,.75)'); G.addColorStop(1, 'rgba(120,104,84,.35)'); g.fillStyle = G; g.fillRect(0, y + 34, N, 138); for (let i = 0; i < 2; i++) { const x = i * 256; pane(x + 70, y + 62, 60, 110, 1, '#6d5238'); if (r() < .4) { const c = ['#7d5a3a', '#8f9a98', '#b8b09a', '#4b6d78'][r() * 4 | 0]; rect(x + 20, y + 36, 216, 136, c, 170, 0); for (let q = 0; q < 14; q++) rect(x + 22 + q * 15.4, y + 36, 3, 136, 'rgba(0,0,0,.3)', 120); pane(x + 60, y + 60, 130, 70, 3, '#c8c2b2'); } else for (let q = 0; q < 6; q++) if (r() < .6) { g.fillStyle = `hsl(${r() * 360},${20 + r() * 40}%,${35 + r() * 45}%)`; g.fillRect(x + 40 + q * 30, y + 96, 24, 40 + r() * 30); } rect(x, y, 20, 256, '#fff', 210, 0); } rect(0, y + 172, N, 60, '#fff', 205, 0); rect(0, y + 168, N, 7, 'rgba(0,0,0,.4)', 90); rect(0, y + 232, N, 24, 'rgba(90,70,50,.25)', 150); grime(0, y + 176, N, 60, .45); }
      if (k === 4) for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const x = i * 256, y = j * 256; rect(x + 18, y + 18, 220, 220, '#6e4148', 100, 0); for (let a = 0; a < 15; a++) for (let b = 0; b < 15; b++) { g.fillStyle = (a + b) & 1 ? '#8f5f63' : '#3b2226'; g.fillRect(x + 20 + a * 14.6, y + 20 + b * 14.6, 11, 11); h.fillStyle = (a + b) & 1 ? '#a0a0a0' : '#404040'; h.fillRect(x + 20 + a * 14.6, y + 20 + b * 14.6, 11, 11); } pane(x + 86, y + 78, 84, 84, 2); }
      if (k >= 5 && k < 8) { rect(0, 0, N, N, '#d8d0be', 128, 0); const sh = [['مكتبة المعلا', 'صرافة'], ['بوفية', 'ملابس'], ['صيدلية', 'جوالات']][k - 5], sg = [['#c8201c', '#0c7f86'], ['#e8b41c', '#1f7a35'], ['#1b4fa0', '#c93a1c']][k - 5]; for (let i = 0; i < 2; i++) { const x = i * 256; for (let q = 0; q < 2; q++) { const X = x + 12 + q * 120, op = (k + i * 2 + q) % 5 === 1, c = ['#1f6fb0', '#2a7fc0', '#1d5f9c', '#7f8b90', '#2f86b8', '#1f6fb0'][(k * 3 + i * 2 + q) % 6]; if (op) { rect(X, 150, 112, 362, '#17130f', 30, 1); for (let a = 0; a < 4; a++) for (let b = 0; b < 6; b++) { g.fillStyle = `hsl(${r() * 360},${35 + r() * 40}%,${38 + r() * 30}%)`; g.fillRect(X + 5 + b * 18, 190 + a * 66, 14, 34 + r() * 14); } g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(X, 150, 112, 362); } else { rect(X, 150, 112, 362, c, 80, 0); for (let y = 156; y < 512; y += 12) { g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(X, y, 112, 3); h.fillStyle = '#404040'; h.fillRect(X, y, 112, 4); } for (let q2 = 0; q2 < 14; q2++) { g.fillStyle = `rgba(92,58,32,${r() * .35})`; g.fillRect(X + r() * 100, 400 + r() * 100, 4 + r() * 18, 3 + r() * 30); } if (r() < .6) { g.fillStyle = 'rgba(240,240,230,.6)'; g.fillRect(X + 20 + r() * 40, 250 + r() * 80, 26, 34); } } } const two = (k + i) % 2; rect(x + 4, 28, 248, 100, sg[i], 225, 0); g.fillStyle = sg[i] === '#e8b41c' ? '#9d1512' : '#fff'; g.font = `800 ${two ? 44 : 54}px ${AR}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(sh[i], x + 128, two ? 66 : 80); if (two) { g.fillRect(x + 50, 100, 156, 5); g.fillRect(x + 80, 111, 96, 4); } grime(x + 4, 128, 248, 30, .4); } }
      if (l === LAYERS.stucco) { for (const y of [246, 502]) { rect(0, y, N, 5, 'rgba(0,0,0,.10)', 116); grime(0, y + 5, N, 70, .22); } for (let q = 0; q < 7; q++) { const v = 170 + r() * 50 | 0; g.fillStyle = `rgba(${v},${v - 6},${v - 16},.55)`; g.beginPath(); const x = r() * N, y = r() * N; for (let a = 0; a < 9; a++) g.lineTo(x + Math.cos(a * .7) * (20 + r() * 50), y + Math.sin(a * .7) * (14 + r() * 40)); g.fill(); } g.strokeStyle = 'rgba(60,50,40,.35)'; g.lineWidth = 1.5; for (let q = 0; q < 6; q++) { let x = r() * N, y = r() * N; g.beginPath(); g.moveTo(x, y); for (let a = 0; a < 14; a++) { x += (r() - .5) * 22; y += r() * 14; g.lineTo(x, y); } g.stroke(); } rect(300, 0, 7, N, '#c9c3b5', 200); grime(296, 0, 16, N, .3); }
      if (l === LAYERS.ads) [['#b5201d', '#ffe9c8', 'شاي', 'عدني'], ['#0d6b78', '#ffffff', 'عدن', 'ترحب بكم'], ['#1d7a3c', '#ffffff', 'مدينتنا', 'نظيفة'], ['#123a7a', '#ffd447', 'قهوة', 'يمنية']].forEach(([c, f, a, b], i) => { const x = i * 128, G = g.createLinearGradient(0, 0, 0, N); G.addColorStop(0, c); G.addColorStop(1, '#101418'); rect(x, 0, 128, N, c, 128, 0); g.globalAlpha = .55; g.fillStyle = G; g.fillRect(x, 0, 128, N); g.globalAlpha = 1; g.fillStyle = f; g.beginPath(); g.arc(x + 64, 330, 44, 0, 7); g.fill(); g.fillStyle = c; g.beginPath(); g.arc(x + 64, 330, 30, 0, 7); g.fill(); g.fillStyle = f; g.textAlign = 'center'; g.font = `800 38px ${AR}`; g.fillText(a, x + 64, 120); g.font = `800 26px ${AR}`; g.fillText(b, x + 64, 180); });
    } else if (l < 9) { // upper floors: 2 bays x 2 floors
      const W = [96, 84, 120, 74, 100, 150, 88, 110, 92][l], H = [128, 140, 110, 150, 120, 104, 132, 120, 146][l];
      if (l === 5) { for (const y of [0, 256]) { rect(0, y + 196, N, 60, '#efe9dc', 210); rect(0, y + 190, N, 6, 'rgba(0,0,0,.35)', 90); } } // ribbon balconies, Ma'alla blocks
      if (l === 2 || l === 7) for (const y of [0, 256]) rect(0, y + 244, N, 12, 'rgba(255,255,255,.4)', 190);
      if (l === 4) for (const x of [0, 256]) rect(x, 0, 18, N, 'rgba(255,255,255,.3)', 200);
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const x = i * 256 + 128 - W / 2, y = j * 256 + 52;
        if (l === 3 && i) { rect(x, y, W, H, '#4d5f57', 70, 0); for (let a = 0; a < 5; a++) for (let b = 0; b < 8; b++) { g.fillStyle = '#e6decb'; g.beginPath(); g.arc(x + 9 + a * 14, y + 10 + b * 18, 4.5, 0, 7); g.fill(); } }
        else win(x, y, W, H, l + i + j);
        if (l === 1 || l === 8) { g.fillStyle = 'rgba(255,255,255,.5)'; g.beginPath(); g.arc(x + W / 2, y - 2, W / 2 + 6, Math.PI, 0); g.fill(); g.fillStyle = ['#5e8f9c', '#9c5e4a'][l & 1]; g.beginPath(); g.arc(x + W / 2, y - 2, W / 2 - 4, Math.PI, 0); g.fill(); m.fillStyle = '#fff'; m.beginPath(); m.arc(x + W / 2, y - 2, W / 2 - 6, Math.PI, 0); m.fill(); }
        if (r() < .42) ac(x + W + 14 > N - 66 ? x - 74 : x + W + 12, y + H - 20); }
      if (r() < .7) { g.strokeStyle = 'rgba(40,36,32,.75)'; g.lineWidth = 2; for (let k = 0; k < 3; k++) { const y = 30 + r() * 440; g.beginPath(); g.moveTo(0, y); g.quadraticCurveTo(256, y + 26 + r() * 30, N, y); g.stroke(); } }
      if (r() < .6) { const x = 250 + r() * 10; rect(x, 0, 8, N, '#c9c3b5', 200); grime(x - 4, 0, 16, N, .3); }
    } else if (l < 16) { // ground floors: 2 bays x 1 floor
      const k = l - 9, sh = ['بقالة', 'صيدلية', 'خياط', 'حلاق', 'مخبز', 'اتصالات', 'عصائر', 'كهرباء', 'بهارات', 'أقمشة', 'قطع غيار', 'مغسلة', 'خضار وفواكه', 'مكتبة'];
      rect(0, 440, N, 72, 'rgba(90,70,52,.30)');
      if (k < 4) for (let i = 0; i < 2; i++) { const x = i * 256 + 18, col = ['#8c9aa0', '#4d7f8c', '#a8553f', '#5f7a56', '#b5a17a', '#3f5f8c', '#93897a', '#7a4b3a'][(k * 2 + i) % 8];
        if ((k + i) % 3 === 2) { rect(x, 118, 220, 394, '#1b1714', 30, 1); for (let a = 0; a < 3; a++) for (let b = 0; b < 11; b++) { g.fillStyle = `hsl(${r() * 360},${30 + r() * 40}%,${35 + r() * 30}%)`; g.fillRect(x + 10 + b * 19, 150 + a * 74 + r() * 8, 14, 40); } g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x, 118, 220, 394); }
        else { rect(x, 118, 220, 394, col, 80, 0); for (let y = 124; y < 512; y += 11) { g.fillStyle = 'rgba(0,0,0,.24)'; g.fillRect(x, y, 220, 3); g.fillStyle = 'rgba(255,255,255,.13)'; g.fillRect(x, y + 3, 220, 2); h.fillStyle = y % 22 ? '#404040' : '#686868'; h.fillRect(x, y, 220, 5); } for (let q = 0; q < 26; q++) { g.fillStyle = `rgba(96,58,30,${r() * .3})`; g.fillRect(x + r() * 210, 400 + r() * 100, 4 + r() * 22, 3 + r() * 30); } }
        const sc = ['#b3261e', '#0f5c4a', '#174a8c', '#d99a1b', '#f1ece0', '#7a1f4d'][(k * 3 + i * 2) % 6]; rect(x - 8, 30, 236, 78, sc, 225, 0); g.fillStyle = sc === '#f1ece0' ? '#a3211b' : '#fff'; g.font = `700 46px ${AR}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(sh[(k * 2 + i + (k > 1 ? 5 : 0)) % sh.length], x + 110, 70); grime(x - 8, 108, 236, 40, .3); }
      else if (k === 4) { win(70, 150, 96, 130, 2); rect(300, 130, 130, 382, '#3e6f78', 70, 0); g.strokeStyle = '#cfae58'; g.lineWidth = 5; g.strokeRect(312, 146, 48, 170); g.strokeRect(370, 146, 48, 170); g.strokeRect(312, 332, 48, 160); g.strokeRect(370, 332, 48, 160); }
      else if (k === 5) { win(330, 150, 110, 120, 5); rect(60, 190, 200, 322, '#6d4a35', 70, 0); for (let i = 0; i < 9; i++) rect(66 + i * 22, 196, 3, 316, 'rgba(0,0,0,.4)', 40); }
      else { win(70, 150, 90, 120, 2); win(340, 150, 90, 120, 5); }
      for (let q = 0; q < 5; q++) { g.fillStyle = `rgba(${r() * 160 | 0},${r() * 90 | 0},${r() * 90 | 0},.28)`; g.fillRect(r() * 480, 300 + r() * 160, 20 + r() * 40, 3); }
    } else if (l === LAYERS.glass) { for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { rect(i * 128, j * 128, 128, 128, '#7d878b', 150, 0); rect(i * 128 + 5, j * 128 + 5, 118, 118, `hsl(200,24%,${17 + r() * 9}%)`, 128, 1); } }
    else if (l >= LAYERS.block) { g.fillStyle = '#b3aca0'; g.fillRect(0, 0, N, N); for (let j = 0; j < 32; j++) for (let i = -1; i < 16; i++) { const v = 150 + r() * 40 | 0; g.fillStyle = `rgb(${v},${v - 6},${v - 16})`; const x = i * 32 + (j & 1) * 16; g.fillRect(x + 1, j * 16 + 1, 30, 14); h.fillStyle = '#a0a0a0'; h.fillRect(x + 1, j * 16 + 1, 30, 14); }
      for (const x of [0, 256]) rect(x, 0, 26, N, '#a49d92', 175); for (const y of [0, 256]) rect(0, y, N, 24, '#a49d92', 175);
      if (l === LAYERS.blockWin) for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) win(i * 256 + 90, j * 256 + 74, 92, 112, 3 * j + i); }
    const a = g.getImageData(0, 0, N, N).data, H = h.getImageData(0, 0, N, N).data, M = m.getImageData(0, 0, N, N).data, o = l * N * N * 4;
    const hv = (x, y) => H[(((y + N) % N) * N + (x + N) % N) * 4] / 255 * 5 + base[((y + N) % N) * N + (x + N) % N] * 1.1 + fine[((y + N) % N) * N + (x + N) % N] * .35;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const s = y * N + x, i = s * 4, d = ((N - 1 - y) * N + x) * 4 + o, gl = M[i] > 127;
      const n = base[s], wall = gl ? 1 : lerp(1, .80 + n * .34, 1) * (.95 + fine[s] * .1), peel = !gl && l < 16 && n > .66 ? .84 : 1, st = gl ? 1 : 1 - Math.max(0, streak[s] - .55) * .5;
      C[d] = clamp(a[i] * wall * peel * st, 0, 255); C[d + 1] = clamp(a[i + 1] * wall * peel * lerp(1, st, 1.08), 0, 255); C[d + 2] = clamp(a[i + 2] * wall * peel * lerp(1, st, 1.2), 0, 255); C[d + 3] = gl ? 255 : 0;
      const dx = hv(x + 1, y) - hv(x - 1, y), dy = hv(x, y + 1) - hv(x, y - 1), q = 1 / Math.hypot(dx, dy, 1.4); Nn[d] = (-dx * q * .5 + .5) * 255; Nn[d + 1] = (dy * q * .5 + .5) * 255; Nn[d + 2] = gl ? 22 : 225; Nn[d + 3] = 255; }
  }
  const mk = (d, srgb) => { const t = new THREE.DataArrayTexture(d, N, N, L); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
  return { color: mk(C, true), nr: mk(Nn) };
}
export function signTexture(p) {
  const S = { food: ['#a51c16', '#fff4d8'], cafe: ['#2b1a12', '#f3d9a8'], mall: ['#0f1f33', '#ffffff'], shop: ['#14508a', '#ffffff'], pharmacy: ['#0b7a4b', '#ffffff'], hospital: ['#ffffff', '#0a5fa8'], hotel: ['#3a1230', '#f6dc9a'], bank: ['#0c4a3e', '#ffffff'], school: ['#22366b', '#ffffff'], fuel: ['#c9481c', '#fff'], land: ['#e9e0cc', '#3a2a1a'] }[p.k] || ['#222', '#fff'];
  const alt = { food: ['#e3a114', '#5a130d'], shop: ['#f4efe4', '#1c1c1c'], cafe: ['#e9e0d0', '#3b2417'] }[p.k], k = alt && (p.ar + p.en).length % 2 ? alt : S;
  const [c, g] = canvas(1024, 256); g.fillStyle = k[0]; g.fillRect(0, 0, 1024, 256); const G = g.createLinearGradient(0, 0, 0, 256); G.addColorStop(0, 'rgba(255,255,255,.14)'); G.addColorStop(1, 'rgba(0,0,0,.2)'); g.fillStyle = G; g.fillRect(0, 0, 1024, 256);
  g.strokeStyle = k[1]; g.globalAlpha = .5; g.lineWidth = 6; g.strokeRect(12, 12, 1000, 232); g.globalAlpha = 1; g.fillStyle = k[1]; g.textAlign = 'center'; g.textBaseline = 'middle';
  const fit = (t, y, s) => { do { g.font = `800 ${s}px ${AR}`; s -= 4; } while (g.measureText(t).width > 940 && s > 20); g.fillText(t, 512, y); };
  if (p.ar && p.en) { fit(p.ar, 100, 112); fit(p.en, 200, 56); } else fit(p.ar || p.en, 132, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
