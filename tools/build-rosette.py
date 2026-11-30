#!/usr/bin/env python3
"""Builds fern rosettes for ../library from a model of ONE frond (a self-contained .glb, one textured material): copies of the frond
set round the crown, each turned, arched outward and scaled a little differently, as the fronds of a wood fern stand. Three plants
are written (one per root node), in the frond's own units (metres).

  python3 tools/build-rosette.py <frond.glb> <out.glb> [fronds min max] [tilt° min max] [texture size] [--seed N]
  e.g.  python3 tools/build-rosette.py fern_02_LOD2.glb library/fern_rosette.glb 6 9 22 58 1024

Build one per level of detail from the frond's own LOD files with the SAME arguments and seed: the plants then match, LOD for LOD.
"""
import sys, io, json, struct, math, random
import numpy as np
from PIL import Image

args = [a for a in sys.argv[1:] if not a.startswith('--')]; seed = int(next((a.split('=')[1] for a in sys.argv if a.startswith('--seed=')), 7))
src, out = args[0], args[1]; nmin, nmax = (int(args[2]), int(args[3])) if len(args) > 3 else (6, 9); tmin, tmax = (float(args[4]), float(args[5])) if len(args) > 5 else (22, 58); T = int(args[6]) if len(args) > 6 else 1024
b = open(src, 'rb').read(); L = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + L]); off = 20 + L; BL = struct.unpack('<I', b[off:off + 4])[0]; bin_ = b[off + 8:off + 8 + BL]
CT = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}; NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
def read(i):
    a = j['accessors'][i]; bv = j['bufferViews'][a['bufferView']]; dt = np.dtype(CT[a['componentType']]); n = NC[a['type']]
    o = bv.get('byteOffset', 0) + a.get('byteOffset', 0); st = bv.get('byteStride', 0) or dt.itemsize * n
    return np.ndarray((a['count'], n), dt, buffer=bin_, offset=o, strides=(st, dt.itemsize)).copy()
def image(i): bv = j['bufferViews'][j['images'][i]['bufferView']]; return Image.open(io.BytesIO(bin_[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]))
Ps, Ns, Ts, Is, n0 = [], [], [], [], 0
for m in j['meshes']:
    for p in m['primitives']:
        P = read(p['attributes']['POSITION']).astype(np.float64); Ps.append(P); Ts.append(read(p['attributes']['TEXCOORD_0']).astype(np.float32)); Is.append(read(p['indices']).reshape(-1).astype(np.uint32) + n0); n0 += len(P)
        Ns.append(read(p['attributes']['NORMAL']).astype(np.float64) if 'NORMAL' in p['attributes'] else None)
FP, FT, FI = np.vstack(Ps), np.vstack(Ts), np.concatenate(Is)
if all(n is not None for n in Ns): FN = np.vstack(Ns)
else:  # no normals in the file: area-weighted face normals, summed per vertex
    t = FI.reshape(-1, 3); fn = np.cross(FP[t[:, 1]] - FP[t[:, 0]], FP[t[:, 2]] - FP[t[:, 0]]); FN = np.zeros_like(FP)
    for k in range(3): np.add.at(FN, t[:, k], fn)
    FN /= np.maximum(np.linalg.norm(FN, axis=1, keepdims=True), 1e-12)
mat = j['materials'][0]; pbr = mat['pbrMetallicRoughness']
col = image(j['textures'][pbr['baseColorTexture']['index']]['source']).convert('RGBA').resize((T, T), Image.LANCZOS)
nt = mat.get('normalTexture'); nrm = image(j['textures'][nt['index']]['source']).convert('RGB').resize((T, T), Image.LANCZOS) if nt else None
def rot(yaw, tilt, roll):
    cy, sy, ct, st, cr, sr = math.cos(yaw), math.sin(yaw), math.cos(tilt), math.sin(tilt), math.cos(roll), math.sin(roll)
    Rz = np.array([[cr, -sr, 0], [sr, cr, 0], [0, 0, 1]]); Rx = np.array([[1, 0, 0], [0, ct, -st], [0, st, ct]]); Ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    return Ry @ Rx @ Rz
def plant(s):
    r = random.Random(s); n = r.randint(nmin, nmax); P, N, Tt, I, k0 = [], [], [], [], 0; a0 = r.random() * 2 * math.pi
    for i in range(n):
        yaw = a0 + i / n * 2 * math.pi + (r.random() - 0.5) * 0.5; tilt = math.radians(tmin + (tmax - tmin) * r.random()); roll = (r.random() - 0.5) * 0.35; sc = 0.72 + 0.38 * r.random()
        R = rot(yaw, tilt, roll); P.append(FP @ R.T * sc); N.append(FN @ R.T); Tt.append(FT); I.append(FI + k0); k0 += len(FP)
    return np.vstack(P).astype(np.float32), np.vstack(N).astype(np.float32), np.vstack(Tt).astype(np.float32), np.concatenate(I).astype(np.uint32)
plants = [plant(seed + 13 * k) for k in range(3)]
blob = bytearray(); views, acc, meshes, nodes = [], [], [], []
def add(data, target=None):
    while len(blob) % 4: blob.append(0)
    views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data), **({'target': target} if target else {})}); blob.extend(data); return len(views) - 1
for i, (P, N, Tt, I) in enumerate(plants):
    bA = len(acc); acc += [{'bufferView': add(P.tobytes(), 34962), 'componentType': 5126, 'count': len(P), 'type': 'VEC3', 'min': P.min(0).tolist(), 'max': P.max(0).tolist()}, {'bufferView': add(N.tobytes(), 34962), 'componentType': 5126, 'count': len(P), 'type': 'VEC3'},
                           {'bufferView': add(Tt.tobytes(), 34962), 'componentType': 5126, 'count': len(P), 'type': 'VEC2'}, {'bufferView': add(I.tobytes(), 34963), 'componentType': 5125, 'count': len(I), 'type': 'SCALAR'}]
    meshes.append({'primitives': [{'attributes': {'POSITION': bA, 'NORMAL': bA + 1, 'TEXCOORD_0': bA + 2}, 'indices': bA + 3, 'material': 0}]}); nodes.append({'mesh': i, 'name': f'rosette_{i}', 'translation': [i * 1.0, 0, 0]})
def webp(im): o = io.BytesIO(); im.save(o, 'WEBP', quality=88, method=6); return o.getvalue()
imgs = [add(webp(col))] + ([add(webp(nrm))] if nrm else [])
m2 = {'name': 'fern rosette', 'alphaMode': 'MASK', 'alphaCutoff': mat.get('alphaCutoff', 0.5), 'doubleSided': True, 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0}}
if nrm: m2['normalTexture'] = {'index': 1}
jj = {'asset': {'version': '2.0', 'generator': 'OZONE build-rosette.py'}, 'scene': 0, 'scenes': [{'nodes': list(range(3))}], 'nodes': nodes, 'meshes': meshes, 'accessors': acc, 'bufferViews': views, 'buffers': [{'byteLength': 0}],
      'images': [{'mimeType': 'image/webp', 'bufferView': v} for v in imgs], 'textures': [{'source': k, 'extensions': {'EXT_texture_webp': {'source': k}}} for k in range(len(imgs))], 'extensionsUsed': ['EXT_texture_webp'], 'materials': [m2]}
while len(blob) % 4: blob.append(0)
jj['buffers'][0]['byteLength'] = len(blob); js = json.dumps(jj, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
with open(out, 'wb') as f:
    f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(blob))); f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js); f.write(struct.pack('<II', len(blob), 0x004E4942)); f.write(blob)
import os; print(out, [len(p[3]) // 3 for p in plants], 'triangles per plant,', [round(float(p[0][:, 1].max()), 2) for p in plants], 'm tall,', os.path.getsize(out) // 1024, 'kB')
