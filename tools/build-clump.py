#!/usr/bin/env python3
"""Builds a clump for ../library from a scan of small separate pieces (Poly Haven moss_01: a dozen moss sprigs): many copies of the
pieces packed into a low cushion, so one instance covers a patch of ground. For carpets — moss, lichen — whose single pieces are
far too small to place one by one.

  python3 tools/build-clump.py <model.gltf> <diffuse> <alpha> <normal or -> <out.glb> [pieces per clump] [clump radius, m] [dome height, m]

Each of three clumps (root nodes) takes the pieces at random — turned, scaled 0.8–1.3, sunk a little — over a disc, rising to a
gentle dome in the middle. Real size (metres) is kept; the explorer rescales each clump to the height it wants. One material:
the diffuse with the alpha folded in, and the normal map, as WebP.
"""
import sys, os, io, json, struct, math, random
import numpy as np
from PIL import Image

src, diff, alpha, nrm, out = sys.argv[1:6]
count = int(sys.argv[6]) if len(sys.argv) > 6 else 140; radius = float(sys.argv[7]) if len(sys.argv) > 7 else 0.2; dome = float(sys.argv[8]) if len(sys.argv) > 8 else 0.03
base = os.path.dirname(os.path.abspath(src)); j = json.load(open(src)); bin_ = open(os.path.join(base, j['buffers'][0]['uri']), 'rb').read()
CT = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}; NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}
def read(i):
    a = j['accessors'][i]; bv = j['bufferViews'][a['bufferView']]; dt = CT[a['componentType']]; n = NC[a['type']]
    off = bv.get('byteOffset', 0) + a.get('byteOffset', 0); stride = bv.get('byteStride', 0) or np.dtype(dt).itemsize * n
    raw = np.frombuffer(bin_, np.uint8, count=stride * (a['count'] - 1) + np.dtype(dt).itemsize * n, offset=off)
    return np.lib.stride_tricks.as_strided(raw.view(dt) if stride == np.dtype(dt).itemsize * n else np.frombuffer(bin_, dt, offset=off), shape=(a['count'], n), strides=(stride, np.dtype(dt).itemsize)).astype(np.float64 if dt == np.float32 else np.uint32).copy()
pieces = []
for m in j['meshes']:
    for p in m['primitives']:
        P = read(p['attributes']['POSITION']); Nn = read(p['attributes']['NORMAL']); T = read(p['attributes']['TEXCOORD_0']); I = read(p['indices']).reshape(-1)
        P[:, 0] -= (P[:, 0].min() + P[:, 0].max()) / 2; P[:, 2] -= (P[:, 2].min() + P[:, 2].max()) / 2; P[:, 1] -= P[:, 1].min()
        pieces.append((P, Nn, T, I))
def clump(seed):
    r = random.Random(seed); Ps, Ns, Ts, Is, n0 = [], [], [], [], 0
    for k in range(count):
        P, Nn, T, I = pieces[r.randrange(len(pieces))]; a = r.random() * 2 * math.pi; s = 0.8 + 0.5 * r.random(); d = radius * math.sqrt(r.random()); b = r.random() * 2 * math.pi
        x, z = math.cos(b) * d, math.sin(b) * d; y = dome * max(0, 1 - (d / radius) ** 2) - 0.004 * r.random()
        c, sn = math.cos(a), math.sin(a); R = np.array([[c, 0, -sn], [0, 1, 0], [sn, 0, c]])
        Ps.append(P @ R.T * s + [x, y, z]); Ns.append(Nn @ R.T); Ts.append(T); Is.append(I + n0); n0 += len(P)
    return np.vstack(Ps).astype(np.float32), np.vstack(Ns).astype(np.float32), np.vstack(Ts).astype(np.float32), np.concatenate(Is).astype(np.uint32)
clumps = [clump(s) for s in (3, 17, 29)]
def webp(im): b = io.BytesIO(); im.save(b, 'WEBP', quality=86, method=6); return b.getvalue()
col = Image.open(diff).convert('RGB').resize((1024, 1024), Image.LANCZOS); col.putalpha(Image.open(alpha).convert('L').resize((1024, 1024), Image.LANCZOS))
imgs = [webp(col)] + ([webp(Image.open(nrm).convert('RGB').resize((1024, 1024), Image.LANCZOS))] if nrm != '-' else [])
blob = bytearray(); views, acc, meshes, nodes = [], [], [], []
def add(data, target=None):
    while len(blob) % 4: blob.append(0)
    views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data), **({'target': target} if target else {})}); blob.extend(data); return len(views) - 1
for i, (P, Nn, T, I) in enumerate(clumps):
    b = len(acc); acc += [{'bufferView': add(P.tobytes(), 34962), 'componentType': 5126, 'count': len(P), 'type': 'VEC3', 'min': P.min(0).tolist(), 'max': P.max(0).tolist()},
                          {'bufferView': add(Nn.tobytes(), 34962), 'componentType': 5126, 'count': len(P), 'type': 'VEC3'}, {'bufferView': add(T.tobytes(), 34962), 'componentType': 5126, 'count': len(P), 'type': 'VEC2'},
                          {'bufferView': add(I.tobytes(), 34963), 'componentType': 5125, 'count': len(I), 'type': 'SCALAR'}]
    meshes.append({'primitives': [{'attributes': {'POSITION': b, 'NORMAL': b + 1, 'TEXCOORD_0': b + 2}, 'indices': b + 3, 'material': 0}]}); nodes.append({'mesh': i, 'name': f'clump_{i}', 'translation': [i * radius * 3, 0, 0]})
ivs = [add(x) for x in imgs]
mat = {'name': 'clump', 'alphaMode': 'MASK', 'alphaCutoff': 0.5, 'doubleSided': True, 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0}}
if len(imgs) > 1: mat['normalTexture'] = {'index': 1}
jj = {'asset': {'version': '2.0', 'generator': 'OZONE build-clump.py'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': meshes, 'accessors': acc, 'bufferViews': views, 'buffers': [{'byteLength': 0}],
      'images': [{'mimeType': 'image/webp', 'bufferView': v} for v in ivs], 'textures': [{'source': k, 'extensions': {'EXT_texture_webp': {'source': k}}} for k in range(len(ivs))], 'extensionsUsed': ['EXT_texture_webp'], 'materials': [mat]}
while len(blob) % 4: blob.append(0)
jj['buffers'][0]['byteLength'] = len(blob); js = json.dumps(jj, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
with open(out, 'wb') as f:
    f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(blob))); f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js); f.write(struct.pack('<II', len(blob), 0x004E4942)); f.write(blob)
print(out, len(pieces), 'pieces;', [len(c[3]) // 3 for c in clumps], 'triangles per clump;', [round(float(c[0][:, 1].max()), 3) for c in clumps], 'm tall;', os.path.getsize(out) // 1024, 'kB')
