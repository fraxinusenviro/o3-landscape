#!/usr/bin/env python3
"""Packs the relief scanned with the ground's photographs (CC0: Poly Haven) as textures/ground_<name>_n.jpg.

  python3 tools/build-ground-relief.py <folder of downloads> textures

The photographs themselves are already in textures/ and are not touched: this adds what was measured with each, laid exactly over
it. A download is <name>_nor_gl.jpg (OpenGL: green up) and <name>_disp.jpg, 1k. Out comes one 512 x 512 JPEG: red and green the
normal's x and y, blue the height (0..255 over the material's own range, its broad swell taken out so that no repeat shows).
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

ASSETS = {  # ours: Poly Haven's
    'grass': 'forrest_ground_01', 'heath': 'withered_grass', 'litter': 'forest_leaves_04', 'needles': 'forrest_ground_03',
    'rock': 'mossy_rock', 'sand': 'sand_03', 'mud': 'mud_forest', 'rockface': 'rock_face_03', 'cobble': 'dry_river_pebbles',
    'moss': 'forest_leaves_02', 'burnt': 'burned_ground_01',
}
SIZE = 512


def small(a):
    return np.asarray(Image.fromarray(a.astype('float32')).resize((SIZE, SIZE), Image.LANCZOS), dtype=float)


def broad(a, r):
    """A wide blur that wraps round, as the picture does."""
    p = np.pad(a, SIZE // 2, mode='wrap').astype('float32')
    for _ in range(3):
        k = np.ones(2 * r + 1) / (2 * r + 1)
        p = np.apply_along_axis(lambda v: np.convolve(v, k, 'same'), 0, p)
        p = np.apply_along_axis(lambda v: np.convolve(v, k, 'same'), 1, p)
    return p[SIZE // 2:-SIZE // 2, SIZE // 2:-SIZE // 2]


def main(src, out):
    src, out = Path(src), Path(out)
    for name in ASSETS:
        n = np.asarray(Image.open(src / f'{name}_nor_gl.jpg').convert('RGB'), dtype=float)
        h = np.asarray(Image.open(src / f'{name}_disp.jpg').convert('F'), dtype=float)
        N = [small(n[..., q]) for q in (0, 1)]
        N = [a - a.mean() + 127.5 for a in N]  # a tile that leaned as a whole would lean every hillside with it
        H = small(h)
        H = H - .8 * broad(H, 40)
        lo, hi = np.percentile(H, [1, 99])
        H = np.clip((H - lo) / max(hi - lo, 1e-6), 0, 1) * 255
        Image.fromarray(np.clip(np.dstack([*N, H]), 0, 255).astype('uint8')).save(out / f'ground_{name}_n.jpg', quality=84)
        print(name, 'normal sd %.3f' % (np.std(N) / 127.5), 'height mean %.2f' % (H.mean() / 255))


if __name__ == '__main__':
    main(*sys.argv[1:3])
