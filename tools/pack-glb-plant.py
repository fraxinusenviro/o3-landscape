#!/usr/bin/env python3
"""Packs a self-contained .glb plant (embedded textures, possibly several materials) into ../library's one-texture form.

  python3 tools/pack-glb-plant.py <in.glb> <out.glb> [texture size, default 1024]

The library draws a plant with ONE base-colour texture (alpha = cut-out) and one normal map. So: the textured material's maps
are resized (WebP) into the top of the new texture, leaving a strip at the bottom; every untextured material (a stem, say) is
painted into that strip in its base colour (flat normal), and its UVs point there. Geometry and node transforms are kept.
"""
import sys, io, json, struct
import numpy as np
from PIL import Image

src, out = sys.argv[1], sys.argv[2]; T = int(sys.argv[3]) if len(sys.argv) > 3 else 1024
b = open(src, 'rb').read(); L = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + L]); off = 20 + L; BL = struct.unpack('<I', b[off:off + 4])[0]; bin_ = b[off + 8:off + 8 + BL]
CT = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}; NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
def read(i):
    a = j['accessors'][i]; bv = j['bufferViews'][a['bufferView']]; dt = np.dtype(CT[a['componentType']]); n = NC[a['type']]
    o = bv.get('byteOffset', 0) + a.get('byteOffset', 0); st = bv.get('byteStride', 0) or dt.itemsize * n
    arr = np.ndarray((a['count'], n), dt, buffer=bin_, offset=o, strides=(st, dt.itemsize)).astype(np.float32 if dt == np.float32 else np.uint32)
    return arr
def image(i): bv = j['bufferViews'][j['images'][i]['bufferView']]; return Image.open(io.BytesIO(bin_[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]))
mats = j['materials']; texmat = next(k for k, m in enumerate(mats) if m.get('pbrMetallicRoughness', {}).get('baseColorTexture'))
STRIP = 32; H = T - STRIP; scale_v = H / T
pbr = mats[texmat]['pbrMetallicRoughness']; col = image(j['textures'][pbr['baseColorTexture']['index']]['source']).convert('RGBA').resize((T, H), Image.LANCZOS)
nt = mats[texmat].get('normalTexture'); nrm = image(j['textures'][nt['index']]['source']).convert('RGB').resize((T, H), Image.LANCZOS) if nt else None
others = [k for k in range(len(mats)) if k != texmat]; tex = Image.new('RGBA', (T, T), (0, 0, 0, 0)); tex.paste(col, (0, 0)); ntex = Image.new('RGB', (T, T), (128, 128, 255)); ntex.paste(nrm, (0, 0)) if nrm else None
slot = {}
for q, k in enumerate(others):
    c = mats[k].get('pbrMetallicRoughness', {}).get('baseColorFactor', [0.4, 0.35, 0.25, 1]); w = T // max(1, len(others)); x0 = q * w
    tex.paste(tuple(int(min(1, v ** (1 / 2.2)) * 255) for v in c[:3]) + (255,), (x0, H, x0 + w, T)); slot[k] = ((x0 + w / 2) / T, (H + STRIP / 2) / T)
# Rebuild: every primitive keeps its geometry; UVs are rescaled into the top (textured) or pointed at its strip (untextured).
blob = bytearray(); views, acc = [], []
def add(data, target=None):
    while len(blob) % 4: blob.append(0)
    views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data), **({'target': target} if target else {})}); blob.extend(data); return len(views) - 1
meshes = []
for m in j['meshes']:
    prims = []
    for p in m['primitives']:
        P = read(p['attributes']['POSITION']).astype(np.float32); N = read(p['attributes']['NORMAL']).astype(np.float32) if 'NORMAL' in p['attributes'] else None
        UV = read(p['attributes']['TEXCOORD_0']).astype(np.float32) if 'TEXCOORD_0' in p['attributes'] else np.zeros((len(P), 2), np.float32)
        if p.get('material', 0) == texmat: UV = UV.copy(); UV[:, 1] *= scale_v
        else: UV = np.tile(np.array(slot[p['material']], np.float32), (len(P), 1))
        I = read(p['indices']).reshape(-1).astype(np.uint32)
        bA = len(acc); attrs = {'POSITION': bA}; acc.append({'bufferView': add(P.tobytes(), 34962), 'componentType': 5126, 'count': len(P), 'type': 'VEC3', 'min': P.min(0).tolist(), 'max': P.max(0).tolist()})
        if N is not None: attrs['NORMAL'] = len(acc); acc.append({'bufferView': add(N.tobytes(), 34962), 'componentType': 5126, 'count': len(P), 'type': 'VEC3'})
        attrs['TEXCOORD_0'] = len(acc); acc.append({'bufferView': add(UV.tobytes(), 34962), 'componentType': 5126, 'count': len(P), 'type': 'VEC2'})
        ii = len(acc); acc.append({'bufferView': add(I.tobytes(), 34963), 'componentType': 5125, 'count': len(I), 'type': 'SCALAR'})
        prims.append({'attributes': attrs, 'indices': ii, 'material': 0})
    meshes.append({'name': m.get('name', ''), 'primitives': prims})
def webp(im): o = io.BytesIO(); im.save(o, 'WEBP', quality=88, method=6); return o.getvalue()
imgs = [add(webp(tex))] + ([add(webp(ntex))] if nt else [])
mat = {'name': mats[texmat].get('name', 'plant'), 'alphaMode': 'MASK', 'alphaCutoff': mats[texmat].get('alphaCutoff', 0.5), 'doubleSided': True, 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0}}
if nt: mat['normalTexture'] = {'index': 1}
jj = {'asset': {'version': '2.0', 'generator': 'OZONE pack-glb-plant.py'}, 'scene': 0, 'scenes': j['scenes'], 'nodes': j['nodes'], 'meshes': meshes, 'accessors': acc, 'bufferViews': views, 'buffers': [{'byteLength': 0}],
      'images': [{'mimeType': 'image/webp', 'bufferView': v} for v in imgs], 'textures': [{'source': k, 'extensions': {'EXT_texture_webp': {'source': k}}} for k in range(len(imgs))], 'extensionsUsed': ['EXT_texture_webp'], 'materials': [mat]}
while len(blob) % 4: blob.append(0)
jj['buffers'][0]['byteLength'] = len(blob); js = json.dumps(jj, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
with open(out, 'wb') as f:
    f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(blob))); f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js); f.write(struct.pack('<II', len(blob), 0x004E4942)); f.write(blob)
import os; print(out, sum(a['count'] for a in acc if a['type'] == 'SCALAR') // 3, 'triangles,', os.path.getsize(out) // 1024, 'kB')
