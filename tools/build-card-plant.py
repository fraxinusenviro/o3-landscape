#!/usr/bin/env python3
"""Builds a card plant for ../library from a scanned blade atlas (ambientCG, CC0): every leaf is a photographed blade on its own
gently curved strip, set round the plant's base at its own angle and lean. For plants with no CC0 3D scan (rushes, cattails).

  python3 tools/build-card-plant.py rush    <ambientCG Foliage001 dir> <out.glb>
  python3 tools/build-card-plant.py cattail <ambientCG Foliage008 dir> <out.glb>

The blades are found in the atlas by its opacity (columns of blades in Foliage001, rows in Foliage008, turned upright) and copied
into one RGBA texture; the cattail's brown flower spikes and green stalks are painted into a strip at its edge. Three plants are
written, one per root node, unit height (the explorer scales each to the height it wants). Normals lean up, so a clump is lit as
a clump rather than blade by blade.
"""
import sys, os, io, json, struct, glob, math, random
from PIL import Image, ImageDraw
import numpy as np

kind, src, out = sys.argv[1], sys.argv[2], sys.argv[3]
col = Image.open(glob.glob(os.path.join(src, '*Color*'))[0]).convert('RGB')
opa = Image.open(glob.glob(os.path.join(src, '*Opacity*'))[0]).convert('L')
if kind == 'cattail': col, opa = col.rotate(90, expand=True), opa.rotate(90, expand=True)   # blades laid horizontally: stand them up
a = np.asarray(opa) > 100; W, H = opa.size
cols = a.any(axis=0); spans, x = [], 0
while x < W:
    if cols[x]: x0 = x
    while x < W and cols[x]: x += 1
    if cols[x - 1] if x > 0 else False:
        if x - x0 > 6: spans.append((x0, x))
    x += 1
blades = []
for x0, x1 in spans:
    rows = np.where(a[:, x0:x1].any(axis=1))[0]
    if len(rows) < 40: continue
    blades.append((x0, rows[0], x1, rows[-1] + 1))
if kind == 'cattail': blades = [b for b in blades if b[2] - b[0] > 12]   # leaves only, skipping the thin bent one
# The texture: the atlas itself (the blades keep their places), with a strip on the right for spikes and stalks.
T = 1024; tex = Image.new('RGBA', (T, T), (0, 0, 0, 0)); sx, sy = (T - 96) / W, T / H
im = col.copy(); im.putalpha(opa); tex.paste(im.resize((T - 96, T), Image.LANCZOS), (0, 0))
uvb = [((b[0] * sx) / T, (b[1] * sy) / T, (b[2] * sx) / T, (b[3] * sy) / T) for b in blades]
d = ImageDraw.Draw(tex); rng = random.Random(5)
for y in range(0, 512):                       # cattail spike: dense velvety brown, darker at the edges of the strip
    for x in range(T - 96, T):
        t = (x - (T - 96)) / 96; v = 0.55 + 0.45 * math.sin(t * math.pi); n = rng.random() * 0.25
        d.point((x, y), fill=(int((92 + 40 * n) * v), int((58 + 22 * n) * v), int((30 + 10 * n) * v), 255))
gsrc = np.asarray(col)[np.asarray(opa) > 200]; gm = gsrc.mean(axis=0) if len(gsrc) else np.array([90, 120, 60])
for y in range(512, T):                       # stalk: the blades' own green
    for x in range(T - 96, T):
        k = 0.8 + 0.2 * math.sin((x - (T - 96)) / 96 * math.pi); d.point((x, y), fill=tuple(int(c * k) for c in gm) + (255,))
SPIKE, STALK = ((T - 96) / T, 0.0, 1.0, 0.5), ((T - 96) / T, 0.5, 1.0, 1.0)

def plant(seed):
    r = random.Random(seed); P, N, UV, I = [], [], [], []
    def strip(base, az, lean, h, w, uv, segs=4, bend=0.25):
        ux, uz = math.cos(az), math.sin(az); tx, tz = -uz, ux; i0 = len(P) // 3
        for s in range(segs + 1):
            t = s / segs; out = lean * t + bend * t * t; y = h * (1 - 0.5 * (bend * t) ** 2)  * t
            cx, cz = base[0] + ux * out * h, base[1] + uz * out * h; ww = w * (1 - 0.35 * t)
            for side in (-1, 1):
                P.extend([cx + tx * ww * side * 0.5, y, cz + tz * ww * side * 0.5]); n = [ux * 0.35, 0.92, uz * 0.35]; l = math.sqrt(sum(c * c for c in n)); N.extend([c / l for c in n])
                UV.extend([uv[0] if side < 0 else uv[2], uv[3] + (uv[1] - uv[3]) * t])
        for s in range(segs): b = i0 + s * 2; I.extend([b, b + 1, b + 2, b + 1, b + 3, b + 2])
    def stalk(base, h, rad, uv, y0=0.0, segs=8):
        i0 = len(P) // 3
        for s in range(segs + 1):
            ang = s / segs * 2 * math.pi
            for yy, v in ((y0, uv[3]), (h, uv[1])):
                P.extend([base[0] + math.cos(ang) * rad, yy, base[1] + math.sin(ang) * rad]); N.extend([math.cos(ang), 0, math.sin(ang)]); UV.extend([uv[0] + (uv[2] - uv[0]) * s / segs, v])
        for s in range(segs): b = i0 + s * 2; I.extend([b, b + 2, b + 1, b + 1, b + 2, b + 3])
    if kind == 'rush':
        for k in range(26):
            u = uvb[r.randrange(len(uvb))]; rr = 0.05 * math.sqrt(r.random()); az0 = r.random() * 2 * math.pi
            strip((math.cos(az0) * rr, math.sin(az0) * rr), r.random() * 2 * math.pi, 0.05 + 0.18 * r.random(), 0.6 + 0.4 * r.random(), 0.06 + 0.03 * r.random(), u, bend=0.1 + 0.25 * r.random())
    else:
        for k in range(14):
            u = uvb[r.randrange(len(uvb))]; rr = 0.06 * math.sqrt(r.random()); az0 = r.random() * 2 * math.pi
            strip((math.cos(az0) * rr, math.sin(az0) * rr), r.random() * 2 * math.pi, 0.04 + 0.12 * r.random(), 0.75 + 0.25 * r.random(), 0.07 + 0.03 * r.random(), u, bend=0.15 + 0.3 * r.random())
        for k in range(r.choice([2, 3, 3, 4])):
            bx, bz = (r.random() - 0.5) * 0.1, (r.random() - 0.5) * 0.1; top = 0.88 + 0.12 * r.random()
            stalk((bx, bz), top, 0.008, STALK); stalk((bx, bz), top - 0.03, 0.028, SPIKE, y0=top - 0.2)
            stalk((bx, bz), top + 0.09, 0.005, STALK, y0=top - 0.03)
    return P, N, UV, I

plants = [plant(s) for s in (11, 23, 37)]
buf = io.BytesIO(); tex.save(buf, 'WEBP', quality=88, method=6); img = buf.getvalue()
blob = bytearray(); views, acc, meshes, nodes = [], [], [], []
def add(data, target=None):
    while len(blob) % 4: blob.append(0)
    views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data), **({'target': target} if target else {})}); blob.extend(data); return len(views) - 1
for i, (P, N, UV, I) in enumerate(plants):
    p = np.array(P, np.float32).reshape(-1, 3); vp = add(p.tobytes(), 34962); vn = add(np.array(N, np.float32).tobytes(), 34962); vt = add(np.array(UV, np.float32).tobytes(), 34962); vi = add(np.array(I, np.uint32).tobytes(), 34963)
    b = len(acc); acc += [{'bufferView': vp, 'componentType': 5126, 'count': len(p), 'type': 'VEC3', 'min': p.min(0).tolist(), 'max': p.max(0).tolist()}, {'bufferView': vn, 'componentType': 5126, 'count': len(p), 'type': 'VEC3'},
                          {'bufferView': vt, 'componentType': 5126, 'count': len(p), 'type': 'VEC2'}, {'bufferView': vi, 'componentType': 5125, 'count': len(I), 'type': 'SCALAR'}]
    meshes.append({'primitives': [{'attributes': {'POSITION': b, 'NORMAL': b + 1, 'TEXCOORD_0': b + 2}, 'indices': b + 3, 'material': 0}]}); nodes.append({'mesh': i, 'name': f'{kind}_{i}', 'translation': [i * 1.0, 0, 0]})
iv = add(img)
j = {'asset': {'version': '2.0', 'generator': 'OZONE build-card-plant.py'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': meshes, 'accessors': acc, 'bufferViews': views,
     'buffers': [{'byteLength': 0}], 'images': [{'mimeType': 'image/webp', 'bufferView': iv}], 'textures': [{'source': 0, 'extensions': {'EXT_texture_webp': {'source': 0}}}], 'extensionsUsed': ['EXT_texture_webp'],
     'materials': [{'name': kind, 'alphaMode': 'MASK', 'alphaCutoff': 0.5, 'doubleSided': True, 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0, 'roughnessFactor': 0.8}}]}
while len(blob) % 4: blob.append(0)
j['buffers'][0]['byteLength'] = len(blob); js = json.dumps(j, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
with open(out, 'wb') as f:
    f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(blob))); f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js); f.write(struct.pack('<II', len(blob), 0x004E4942)); f.write(blob)
print(out, len(blades), 'blades,', sum(len(p[3]) // 3 for p in plants), 'triangles,', os.path.getsize(out) // 1024, 'kB')
