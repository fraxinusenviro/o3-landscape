#!/usr/bin/env python3
"""Builds the scanned-leaf sprite sheets in ../textures from ambientCG leaf atlases (CC0).

  python3 tools/build-leaf-sprites.py <dir holding the unzipped ambientCG sets>

Each set is expected at <dir>/<AssetId>/<AssetId>_2K-JPG_Color.jpg and ..._Opacity.jpg (the 2K-JPG download of the asset).
Every leaf is cut from its grid cell, cropped to its opaque outline, and laid into a cell of the sheet with its PETIOLE END
at the bottom centre and its tip up — the frame the foliage atlas (veg/atlas.js) places leaves in. The sheets are RGBA PNGs.
"""
import sys, os
from PIL import Image

CELL = (128, 184)
# sheet name: (ambientCG asset, grid columns, rows, cells to take, recolour to summer green?)
SETS = {
    'maple':    ('LeafSet010', 2, 2, [0, 1, 2, 3], False),
    'redmaple': ('LeafSet027', 3, 3, [0, 1, 2, 4, 5, 6, 7], True),   # scanned in autumn colour: only its form and veining are kept
    'birch':    ('LeafSet014', 3, 2, [0, 1, 2, 3, 4, 5], False),
}

def green(im):
    """Autumn leaf -> summer leaf: its brightness (veins, blotches, shading) on a green of matching value."""
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = px[x, y]
            if not a: continue
            l = (0.3 * r + 0.59 * g + 0.11 * b) / 255.0
            l = 0.18 + 0.62 * l                      # autumn yellows are far brighter than a green blade
            px[x, y] = (int(255 * min(1, l * 0.62)), int(255 * min(1, l * 1.0)), int(255 * min(1, l * 0.38)), a)
    return im

def main(src):
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'textures')
    for name, (asset, cols, rows, take, recolour) in SETS.items():
        col = Image.open(os.path.join(src, asset, f'{asset}_2K-JPG_Color.jpg')).convert('RGB')
        opa = Image.open(os.path.join(src, asset, f'{asset}_2K-JPG_Opacity.jpg')).convert('L')
        W, H = col.size
        sheet = Image.new('RGBA', (CELL[0] * len(take), CELL[1]), (0, 0, 0, 0))
        for k, cell in enumerate(take):
            cx, cy = cell % cols, cell // cols
            box = (cx * W // cols, cy * H // rows, (cx + 1) * W // cols, (cy + 1) * H // rows)
            c, o = col.crop(box), opa.crop(box).point(lambda v: 255 if v > 110 else 0)
            bb = o.getbbox()
            c, o = c.crop(bb), o.crop(bb)
            leaf = c.convert('RGBA'); leaf.putalpha(o)
            # the petiole end: the lowest opaque row's middle
            row = o.crop((0, o.height - 3, o.width, o.height)).getbbox()
            px = (row[0] + row[2]) / 2 if row else o.width / 2
            # fit: tip at the top of the cell, petiole end at bottom centre
            half = max(px, o.width - px)
            s = min(CELL[1] / o.height, (CELL[0] / 2 - 1) / half)
            leaf = leaf.resize((max(1, round(o.width * s)), max(1, round(o.height * s))), Image.LANCZOS)
            if recolour: leaf = green(leaf)
            sheet.alpha_composite(leaf, (k * CELL[0] + round(CELL[0] / 2 - px * s), CELL[1] - leaf.height))
        # colour under the transparent texels: the leaf's own edge colour, so scaling does not fringe dark
        path = os.path.join(out, f'leaves_{name}.png'); sheet.save(path, optimize=True)
        print(name, asset, sheet.size, os.path.getsize(path) // 1024, 'kB')

if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else '.')
