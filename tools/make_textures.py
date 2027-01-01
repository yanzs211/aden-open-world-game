"""Bakes the photo surfaces used by the ground and the walls.
usage: python3 -I tools/make_textures.py <kit textures dir> <env ambientcg dir> <out dir>
Source photos: ambientCG.com (CC0). Writes one tall colour jpg and one tall normal+height jpg, and prints mean colours."""
import sys, glob, os, json
import numpy as np
from PIL import Image
kit, env, out = sys.argv[1:4]; N = 1024
L = [('sand', kit, 'Ground054'), ('dirt', kit, 'Ground103'), ('rock', kit, 'Rock058'), ('asphalt', kit, 'Asphalt031'), ('cracked', env, 'Asphalt021'), ('concrete', kit, 'Concrete047A'), ('weathered', kit, 'Plaster007'), ('plaster', kit, 'Concrete034'), ('stone', kit, 'Bricks102')]
def find(root, name, kind):
    f = [p for p in glob.glob(f'{root}/{name}*/*_{kind}.jpg')]
    return f[0] if f else None
def load(root, name, kind, mode):
    f = find(root, name, kind); return np.asarray(Image.open(f).convert(mode).resize((N, N), Image.LANCZOS), dtype=np.float32) / 255 if f else None
C, H, means = [], [], []
for key, root, name in L:
    c = load(root, name, 'Color', 'RGB'); n = load(root, name, 'NormalGL', 'RGB'); h = load(root, name, 'Displacement', 'L')
    lum = c @ np.array([.3, .59, .11], dtype=np.float32)
    if key == 'dirt': c = lum[..., None] * np.array([1.12, 1, .84]) * .6 + c * .4; c[..., 1] = np.minimum(c[..., 1], c[..., 0] * .93)  # no moss in Aden
    if key == 'rock': c = (lum[..., None] ** .8) * np.array([1.10, 1.0, .88]) * 1.5                                                         # volcanic brown-grey
    if key == 'stone': c = lum[..., None] * np.array([1.06, 1, .93]) * .75 + c * .25
    if key == 'weathered': c[..., 1] = np.minimum(c[..., 1], c[..., 0] * .985); c[..., 2] = np.minimum(c[..., 2], c[..., 0] * .95)          # stains run brown, not green
    if key in ('asphalt', 'sand', 'plaster'): # flatten slow brightness drift so the repeat does not show
        f = np.fft.fft2(lum); k = np.fft.fftfreq(N) * N; r = np.hypot(*np.meshgrid(k, k)); low = np.real(np.fft.ifft2(f * (r < 4))); c = c * (lum.mean() / np.maximum(low, .05))[..., None]
    c = np.clip(c, 0, 1); lin = c ** 2.2; means.append([round(float(v), 4) for v in lin.reshape(-1, 3).mean(0)])
    if h is None: h = lum
    lo, hi = np.percentile(h, 1), np.percentile(h, 99); h = np.clip((h - lo) / max(hi - lo, .01), 0, 1)
    C.append(c); H.append(np.dstack([n[..., 0], n[..., 1], h]))
def save(a, f, q): Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).save(f, quality=q, subsampling=0 if 'nh' in f else 2, optimize=True)
os.makedirs(out, exist_ok=True)
for (key, *_), c, h in zip(L, C, H): save(c, f'{out}/{key}.jpg', 76); save(h, f'{out}/{key}_nh.jpg', 74)
print(json.dumps(dict(zip([l[0] for l in L], means))))
