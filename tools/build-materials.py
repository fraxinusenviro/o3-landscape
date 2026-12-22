#!/usr/bin/env python3
"""Packs photographed materials (CC0: Poly Haven, ambientCG) for the buildings and the ground.

  python3 tools/build-materials.py <folder of downloads> textures

Each material comes as a colour picture, a normal map (OpenGL: green up) and a height map. It leaves as two 512 x 512 JPEGs:
  <name>.jpg    the colour, its broad light and dark evened out so that no repeat is seen
  <name>_n.jpg  red and green the normal's x and y, blue the height (0..255 over the material's own range)
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

MATS = {  # name: (download, how far the broad shading is taken out)
    'build_siding': ('WoodSiding009', .5), 'build_shakes': ('roof_slates_02', .6), 'build_brick': ('large_red_bricks', .6),
    'build_plaster': ('plastered_wall', .5), 'build_concrete': ('concrete_wall_008', .5), 'build_stone': ('white_sandstone_bricks_03', .5),
    'build_metal': ('corrugated_iron_02', .6), 'build_shingle': ('grey_roof_01', .8), 'build_clay': ('clay_roof_tiles_02', .5),
    'build_slate': ('grey_roof_tiles_02', .5), 'build_flatroof': ('tarred_gravel', .6), 'build_paving': ('concrete_pavement', .5),
    'ground_gravel': ('Gravel035', .7),
}
SIZE = 512
GRADE = {'ground_gravel': (.565, .545, .505)}  # the mean colour a picture is brought to, where the photograph's own does not suit


def pics(src, key):
    if key[0].isupper():  # an ambientCG zip, unpacked
        d = src / 'ambientcg'
        return [d / f'{key}_1K-JPG_{m}.jpg' for m in ('Color', 'NormalGL', 'Displacement')]
    return [src / f'{key}.{m}.jpg' for m in ('diff', 'nor_gl', 'disp')]


def broad(a, r):
    """A wide blur that wraps round, as the picture does."""
    p = np.pad(a, ((SIZE // 2, SIZE // 2), (SIZE // 2, SIZE // 2)), mode='wrap')
    b = np.asarray(Image.fromarray(np.clip(p, 0, 255).astype('uint8')).filter(ImageFilter.GaussianBlur(r)), dtype=float)
    return b[SIZE // 2:-SIZE // 2, SIZE // 2:-SIZE // 2]


def main(src, out):
    src, out = Path(src), Path(out)
    for name, (key, even) in MATS.items():
        c, n, h = pics(src, key)
        C = np.asarray(Image.open(c).convert('RGB').resize((SIZE, SIZE), Image.LANCZOS), dtype=float)
        L = C @ np.array([.3, .59, .11])
        C = np.clip(C * (np.maximum(L.mean(), 1) / np.maximum(broad(L, 70), 1))[..., None] ** even, 0, 255)
        if name in GRADE:
            C = np.clip(C * (np.array(GRADE[name]) * 255 / C.reshape(-1, 3).mean(0)), 0, 255)
        N = np.asarray(Image.open(n).convert('RGB').resize((SIZE, SIZE), Image.LANCZOS), dtype=float)
        H = Image.open(h)
        H = np.asarray(H.convert('F') if H.mode != 'L' else H, dtype=float)
        H = np.asarray(Image.fromarray(H.astype('float32')).resize((SIZE, SIZE), Image.LANCZOS), dtype=float)
        lo, hi = np.percentile(H, [1, 99])
        H = np.clip((H - lo) / max(hi - lo, 1e-6), 0, 1) * 255
        Image.fromarray(C.astype('uint8')).save(out / f'{name}.jpg', quality=84)
        Image.fromarray(np.dstack([N[..., 0], N[..., 1], H]).astype('uint8')).save(out / f'{name}_n.jpg', quality=86)
        m = C.reshape(-1, 3).mean(0) / 255
        print(name, '[%s]' % ', '.join('%.3f' % v for v in m), 'normal sd %.3f' % (N[..., :2].std() / 128))


if __name__ == '__main__':
    main(*sys.argv[1:3])
