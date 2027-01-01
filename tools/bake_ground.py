"""Pack photo-scanned ground (Poly Haven, CC0) into what the ground shader reads.
usage: bake_ground.py <ground-and-terrain folder> <stone folder>
writes site/tex/<name>.jpg (normal x, normal y, brightness) and site/tex/<name>_h.jpg (height)"""
import os
import sys

import numpy as np
from PIL import Image

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'site', 'tex')
SETS = {'sand': (1, 'gravel_ground_01', .15), 'asphalt': (1, 'gravel_floor_03', .15), 'rock': (2, 'marble_cliff_02', .19)}


def read(root, name, kind):
    im = Image.open(os.path.join(root, name, '1k', f'{name}_{kind}_1k.jpg'))
    return np.asarray(im.convert('L' if kind in ('disp', 'ao') else 'RGB'), np.float32) / 255


def level(a, spread):  # same average and contrast for every scan, so tints in the shader keep their meaning
    return np.clip(.5 + (a - a.mean()) / (a.std() + 1e-6) * spread, 0, 1)


os.makedirs(OUT, exist_ok=True)
for out, (arg, name, spread) in SETS.items():
    diff, nor, disp = (read(sys.argv[arg], name, k) for k in ('diff', 'nor_dx', 'disp'))
    lum = level(diff @ np.array([.3, .59, .11], np.float32), spread)
    rgb = np.dstack([nor[..., 0], nor[..., 1], lum])
    Image.fromarray((rgb * 255).astype(np.uint8)).save(f'{OUT}/{out}.jpg', quality=86, subsampling=0)
    Image.fromarray((level(disp, .2) * 255).astype(np.uint8)).save(f'{OUT}/{out}_h.jpg', quality=80)
