#!/usr/bin/env python3
"""Packs a vertex-coloured plant model into one plain .glb for ../library, drawn with its own vertex colours (library.js).

  python3 tools/pack-vertex-colour-plant.py <model.glb> <out.glb> [--name "Sheep laurel"]

Made for the Groundcover Lab's wetland plants (sheep laurel, tussock cottongrass, tussock sedge, black crowberry, Sphagnum
hummock), which are coloured per vertex, in several materials, with a texture or two on some parts. The explorer draws a library
plant in one draw, so every primitive is merged into one: its colour is baked into COLOR_0 — the vertex colour, times the
material's base-colour factor, times its base-colour texture sampled at the vertex (sRGB to linear) — and the rest (UVs,
tangents, the textures themselves, roughness) is dropped. Node transforms are applied. Positions, normals and triangles are
otherwise kept exactly. Compress the result afterwards (gltfpack -c -i out.glb -o out.glb; meshopt is read by the explorer)
and add the model to ../library/index.json.
"""
import sys, json, struct, io, argparse
import numpy as np
from PIL import Image

ap = argparse.ArgumentParser(); ap.add_argument('src'); ap.add_argument('out'); ap.add_argument('--name', default='')
A = ap.parse_args()
raw = open(A.src, 'rb').read()
assert raw[:4] == b'glTF', 'not a .glb'
off, J, BIN = 12, None, None
while off < len(raw):
    ln, ty = struct.unpack('<II', raw[off:off + 8])
    if ty == 0x4E4F534A: J = json.loads(raw[off + 8:off + 8 + ln])
    elif ty == 0x004E4942: BIN = raw[off + 8:off + 8 + ln]
    off += 8 + ln
assert J and BIN is not None
assert not [e for e in J.get('extensionsRequired', [])], 'compressed input is not supported: give the original file'
CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
NORM = {5121: 255.0, 5123: 65535.0, 5120: 127.0, 5122: 32767.0}

def read(i):
    a = J['accessors'][i]; bv = J['bufferViews'][a['bufferView']]; dt = np.dtype(CT[a['componentType']]); n = NC[a['type']]
    stride = bv.get('byteStride') or dt.itemsize * n; base = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    arr = np.lib.stride_tricks.as_strided(np.frombuffer(BIN, dtype=np.uint8, count=len(BIN) - base, offset=base).view(np.uint8),
                                          shape=(a['count'], dt.itemsize * n), strides=(stride, 1)).copy().view(dt).reshape(a['count'], n)
    out = arr.astype(np.float64)
    if a.get('normalized') or (a['componentType'] in NORM and a['componentType'] != 5126 and n > 1 and i in COLOR_ACC): out /= NORM[a['componentType']]
    return out

COLOR_ACC = {p['attributes']['COLOR_0'] for m in J['meshes'] for p in m['primitives'] if 'COLOR_0' in p['attributes']}
srgb2lin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
IMG = {}
def image(ti):
    if ti in IMG: return IMG[ti]
    im = J['images'][J['textures'][ti]['source']]; bv = J['bufferViews'][im['bufferView']]; o = bv.get('byteOffset', 0)
    pic = Image.open(io.BytesIO(BIN[o:o + bv['byteLength']])).convert('RGBA'); a = np.asarray(pic, dtype=np.float64) / 255.0
    IMG[ti] = np.concatenate([srgb2lin(a[..., :3]), a[..., 3:]], axis=-1); return IMG[ti]

def sample(img, uv):  # bilinear, repeating
    h, w = img.shape[:2]; x = (uv[:, 0] % 1.0) * w - 0.5; y = (uv[:, 1] % 1.0) * h - 0.5
    x0 = np.floor(x).astype(int); y0 = np.floor(y).astype(int); fx = (x - x0)[:, None]; fy = (y - y0)[:, None]
    g = lambda xx, yy: img[yy % h, xx % w]
    return (g(x0, y0) * (1 - fx) + g(x0 + 1, y0) * fx) * (1 - fy) + (g(x0, y0 + 1) * (1 - fx) + g(x0 + 1, y0 + 1) * fx) * fy

def mat4(n):
    if 'matrix' in n: return np.array(n['matrix'], dtype=np.float64).reshape(4, 4).T
    t = n.get('translation', [0, 0, 0]); x, y, z, w = n.get('rotation', [0, 0, 0, 1]); s = n.get('scale', [1, 1, 1])
    R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    M = np.eye(4); M[:3, :3] = R * np.array(s)[None, :]; M[:3, 3] = t; return M

P, N, C, I = [], [], [], []
count = 0
def walk(ni, parent):
    global count
    n = J['nodes'][ni]; M = parent @ mat4(n)
    if 'mesh' in n:
        for pr in J['meshes'][n['mesh']]['primitives']:
            if pr.get('mode', 4) != 4: continue
            at = pr['attributes']; pos = read(at['POSITION'])[:, :3]; k = len(pos)
            nrm = read(at['NORMAL'])[:, :3] if 'NORMAL' in at else None
            col = read(at['COLOR_0'])[:, :3] if 'COLOR_0' in at else np.ones((k, 3))
            m = J['materials'][pr['material']] if 'material' in pr else {}; pbr = m.get('pbrMetallicRoughness', {})
            col = col * np.array(pbr.get('baseColorFactor', [1, 1, 1, 1])[:3])[None, :]
            if 'baseColorTexture' in pbr and 'TEXCOORD_0' in at: col = col * sample(image(pbr['baseColorTexture']['index']), read(at['TEXCOORD_0'])[:, :2])[:, :3]
            idx = read(pr['indices'])[:, 0].astype(np.int64) if 'indices' in pr else np.arange(k)
            hp = np.c_[pos, np.ones(k)] @ M.T; P.append(hp[:, :3])
            if nrm is None:
                nrm = np.zeros((k, 3)); tri = idx.reshape(-1, 3); fn = np.cross(pos[tri[:, 1]] - pos[tri[:, 0]], pos[tri[:, 2]] - pos[tri[:, 0]])
                for c in range(3): np.add.at(nrm, tri[:, c], fn)
            nn = nrm @ np.linalg.inv(M[:3, :3]).T; nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-12)
            N.append(nn); C.append(np.clip(col, 0, 1)); I.append(idx + count); count += k
    for c in n.get('children', []): walk(c, M)
for r in J['scenes'][J.get('scene', 0)]['nodes']: walk(r, np.eye(4))
P = np.concatenate(P).astype(np.float32); N = np.concatenate(N).astype(np.float32); C = np.concatenate(C).astype(np.float32); I = np.concatenate(I).astype(np.uint32)

# write: positions, normals, colours, indices — one mesh, one material
chunks, views, accs = [], [], []
def add(arr, target, typ, ctype, mm=False):
    b = arr.tobytes(); o = sum(len(c) for c in chunks); chunks.append(b + b'\0' * ((4 - len(b) % 4) % 4))
    views.append({'buffer': 0, 'byteOffset': o, 'byteLength': len(b), 'target': target})
    a = {'bufferView': len(views) - 1, 'componentType': ctype, 'count': len(arr) if arr.ndim > 1 else arr.size, 'type': typ}
    if mm: a['min'] = arr.min(axis=0).tolist(); a['max'] = arr.max(axis=0).tolist()
    accs.append(a); return len(accs) - 1
ip = add(P, 34962, 'VEC3', 5126, True); inn = add(N, 34962, 'VEC3', 5126); ic = add(C, 34962, 'VEC3', 5126); ii = add(I, 34963, 'SCALAR', 5125)
src = J.get('asset', {})
out = {'asset': {'version': '2.0', 'generator': 'OZONE tools/pack-vertex-colour-plant.py', 'extras': {'from': src.get('generator', ''), 'name': A.name}},
       'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [{'name': A.name or 'plant', 'mesh': 0}],
       'meshes': [{'name': A.name or 'plant', 'primitives': [{'attributes': {'POSITION': ip, 'NORMAL': inn, 'COLOR_0': ic}, 'indices': ii, 'material': 0}]}],
       'materials': [{'name': 'Vertex colour', 'doubleSided': True, 'pbrMetallicRoughness': {'baseColorFactor': [1, 1, 1, 1], 'metallicFactor': 0, 'roughnessFactor': 0.8}}],
       'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': sum(len(c) for c in chunks)}]}
js = json.dumps(out, separators=(',', ':')).encode(); js += b' ' * ((4 - len(js) % 4) % 4); bn = b''.join(chunks)
glb = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bn)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(bn), 0x004E4942) + bn
open(A.out, 'wb').write(glb)
lo, hi = P.min(axis=0), P.max(axis=0)
print(f'{A.out}: {len(I) // 3} triangles, {len(P)} vertices, size {hi[0] - lo[0]:.2f} × {hi[1] - lo[1]:.2f} × {hi[2] - lo[2]:.2f} m (x y z), base y {lo[1]:.3f}, mean colour {C.mean(axis=0).round(3).tolist()}')
