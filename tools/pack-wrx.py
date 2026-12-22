#!/usr/bin/env python3
"""The Subaru WRX STI as a drivable vehicle: vehicles/wrx_sti.glb, from "2018 Subaru WRX STI" by 007 (tangwang920) on
Sketchfab, CC BY 4.0 (https://sketchfab.com/3d-models/2018-subaru-wrx-sti-bca6328e0b584981bb9e0c0036fc1ac0).
The engine under the bonnet, the badges and the plate are left out, the cabin and rims thinned, the pictures turned into
named finishes (drive.js VEHICLES.wrx.mats), and each wheel's parts named Wheel_* (what turns) or Steer_* (what only steers).
   python3 -I tools/pack-wrx.py 2018_subaru_wrx_sti.glb vehicles/wrx_sti.glb        (needs numpy and Pillow)"""
import io, json, struct, sys
import numpy as np
from PIL import Image

# material number in the file → finish (None: left out; '*': by the colour its picture has under each triangle), cell (m)
LOOK = {0: ('Brake disc', .012), 1: ('*', .017), 2: ('Rubber', .014), 3: ('Caliper', .012), 4: ('Caliper', .012), 5: None, 6: None, 7: ('Grille', .01), 8: ('Grille', .01), 9: ('Interior', .045), 10: ('Interior', .045),
        11: None, 12: ('Underbody', .02), 13: ('Trim', .024), 14: ('*', .02), 15: ('Grille', .01), 16: ('Grille', .01), 17: ('Grille', .01), 18: ('Grille', .01), 19: ('*', .02), 20: None, 21: ('Paint', .014), 22: ('Amber', .014),
        23: ('Window', .01), 24: ('Red lens', .014), 25: None, 26: ('Glass edge', .012)}
PALETTE = {'Trim': (.08, .08, .085), 'Alloy': (.62, .63, .65), 'Dark alloy': (.3, .3, .32), 'LED white': (.95, .95, .93), 'Red lens': (.7, .06, .05), 'Amber': (.95, .5, .08)}
COLOUR = {'Brake disc': (.45, .45, .46), 'Rubber': (.045, .045, .048), 'Caliper': (.62, .72, .1), 'Grille': (.05, .05, .055), 'Interior': (.09, .09, .095), 'Underbody': (.03, .03, .032), 'Paint': (.02, .1, .4), 'Window': (.05, .08, .1), 'Glass edge': (.02, .02, .022), **PALETTE}
UNIT = 100  # the scene is in hundreds of metres
SIZE = {5120: 'i1', 5121: 'u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}; DIM = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


def main(src, dst):
    b = open(src, 'rb').read(); n, = struct.unpack('<I', b[12:16]); j = json.loads(b[20:20 + n]); B = b[28 + n:]
    def acc(i):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; t = np.dtype(SIZE[a['componentType']]); d = DIM[a['type']]; o = v.get('byteOffset', 0) + a.get('byteOffset', 0); s = v.get('byteStride', t.itemsize * d)
        return np.lib.stride_tricks.as_strided(np.frombuffer(B, t, offset=o, count=((a['count'] - 1) * s + t.itemsize * d) // t.itemsize), (a['count'], d), (s, t.itemsize)).astype(float)
    def local(q):
        if 'matrix' in q: return np.array(q['matrix'], float).reshape(4, 4).T
        x, y, z, w = q.get('rotation', [0, 0, 0, 1]); R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
        M = np.eye(4); M[:3, :3] = R * np.array(q.get('scale', [1, 1, 1])); M[:3, 3] = q.get('translation', [0, 0, 0]); return M
    def picture(m):
        t = j['materials'][m]['pbrMetallicRoughness']['baseColorTexture']['index']; v = j['bufferViews'][j['images'][j['textures'][t]['source']]['bufferView']]
        return np.asarray(Image.open(io.BytesIO(B[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']])).convert('RGB'), float) / 255
    parts = {}  # (node name, finish) → triangles, each 3 × (position, normal)
    def add(node, look, P, N, F, cell):
        # Vertices of a cell that face the same way become the one nearest their middle.
        o = np.round(N * 1.4); key = np.column_stack([np.round(P / cell), o]).astype(int); _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel(); m = inv.max() + 1; c = np.bincount(inv, minlength=m)
        mid = np.stack([np.bincount(inv, P[:, k], m) / c for k in range(3)], 1); d = np.linalg.norm(P - mid[inv], axis=1); first = np.lexsort((d, inv)); first = first[np.unique(inv[first], return_index=True)[1]]
        nn = np.stack([np.bincount(inv, N[:, k], m) for k in range(3)], 1); nn /= np.linalg.norm(nn, axis=1, keepdims=True) + 1e-9
        G = inv[F]; p = P[first]; e = np.linalg.norm(np.cross(p[G[:, 1]] - p[G[:, 0]], p[G[:, 2]] - p[G[:, 0]]), axis=1); G = G[e > 1e-9]
        if len(G):
            _, keep = np.unique(np.sort(G, 1), axis=0, return_index=True); parts.setdefault((node, look), []).append((p, nn, G[keep]))
    def walk(i, M):
        q = j['nodes'][i]; M = M @ local(q)
        if 'mesh' in q:
            for pr in j['meshes'][q['mesh']]['primitives']:
                m = pr['material'];
                if not LOOK[m]: continue
                look, cell = LOOK[m]; at = pr['attributes']; P = acc(at['POSITION']) @ M[:3, :3].T + M[:3, 3]; N = acc(at['NORMAL']) @ np.linalg.inv(M[:3, :3]); N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9; F = acc(pr['indices']).astype(int).reshape(-1, 3)
                node = 'Body'
                if m <= 4: c = P.mean(0); corner = ('F' if c[2] > 0 else 'R') + ('L' if c[0] > 0 else 'R'); node = ('Wheel_' if m <= 2 else 'Steer_') + corner
                if look != '*': add(node, look, P, N, F, cell); continue
                T = picture(m); uv = acc(at['TEXCOORD_0'])[F].mean(1); uv -= np.floor(uv); h, w = T.shape[:2]; col = T[np.minimum(h - 1, (uv[:, 1] * h).astype(int)), np.minimum(w - 1, (uv[:, 0] * w).astype(int))]
                names = list(PALETTE); pick = np.argmin(((col[:, None] - np.array([PALETTE[k] for k in names])[None]) ** 2).sum(2), 1)
                if m == 1: pick = np.where(np.isin(pick, [names.index('LED white'), names.index('Alloy')]), names.index('Alloy'), names.index('Dark alloy'))  # the rims: machined faces on dark alloy
                for k, nm in enumerate(names):
                    if (pick == k).any(): add(node, nm, P, N, F[pick == k], cell)
        for c in q.get('children', []): walk(c, M)
    for r in j['scenes'][j.get('scene', 0)]['nodes']: walk(r, np.diag([UNIT, UNIT, UNIT, 1.]))
    wheels = {k: np.concatenate([p for p, _, _ in v]) for k, v in parts.items() if k[1] == 'Rubber'}; low = min(p[:, 1].min() for p in wheels.values()); box = {k[0]: (p.min(0), p.max(0)) for k, p in wheels.items()}
    ctr = {k: (a + c) / 2 for k, (a, c) in box.items()}; zmid = np.mean([c[2] for c in ctr.values()]); shift = np.array([0, -low, -zmid])
    print('WB %.3f TR %.3f WR %.3f WW %.3f' % (np.mean([ctr['Wheel_FL'][2] - ctr['Wheel_RL'][2], ctr['Wheel_FR'][2] - ctr['Wheel_RR'][2]]), np.mean([ctr['Wheel_FL'][0] - ctr['Wheel_FR'][0], ctr['Wheel_RL'][0] - ctr['Wheel_RR'][0]]), np.mean([(c[1] - a[1]) / 2 for a, c in box.values()]), np.mean([c[0] - a[0] for a, c in box.values()])))
    allp = np.concatenate([p for v in parts.values() for p, _, _ in v]) + shift; print('box', allp.min(0).round(2), allp.max(0).round(2))
    K = 1 / 4096; out = io.BytesIO(); g = {'asset': {'version': '2.0', 'generator': 'tools/pack-wrx.py', 'extras': {**j['asset'].get('extras', {}), 'changes': 'engine, badges and plate left out; thinned; pictures made named finishes; wheels named'}}, 'extensionsUsed': ['KHR_mesh_quantization'], 'extensionsRequired': ['KHR_mesh_quantization'], 'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [{'name': 'WRX STI', 'children': []}], 'meshes': [], 'materials': [], 'accessors': [], 'bufferViews': []}
    lin = lambda c: ((c + .055) / 1.055) ** 2.4 if c > .04045 else c / 12.92; mats = sorted({k[1] for k in parts})
    g['materials'] = [{'name': m, 'pbrMetallicRoughness': {'baseColorFactor': [*[round(lin(c), 4) for c in COLOUR[m]], 1]}} for m in mats]
    def view(a, target): out.write(b'\0' * (-out.tell() % 4)); g['bufferViews'].append({'buffer': 0, 'byteOffset': out.tell(), 'byteLength': len(a.tobytes()), 'target': target}); out.write(a.tobytes()); return len(g['bufferViews']) - 1
    nodes, total = {}, 0
    for (node, look), L in sorted(parts.items()):
        P = np.concatenate([p for p, _, _ in L]) + shift; N = np.concatenate([q for _, q, _ in L]); o = np.cumsum([0] + [len(p) for p, _, _ in L]); F = np.concatenate([f + o[i] for i, (_, _, f) in enumerate(L)]); used = np.unique(F); F = np.searchsorted(used, F); P, N = P[used], N[used]; total += len(F)
        a = np.zeros(len(P), dtype=[('p', '<i2', 4), ('n', 'i1', 4)]); a['p'][:, :3] = np.round(P / K); a['n'][:, :3] = np.round(N * 127); v = view(a, 34962); g['bufferViews'][v]['byteStride'] = 12; q = a['p'][:, :3]
        g['accessors'] += [{'bufferView': v, 'componentType': 5122, 'count': len(P), 'type': 'VEC3', 'min': q.min(0).tolist(), 'max': q.max(0).tolist()}, {'bufferView': v, 'byteOffset': 8, 'componentType': 5120, 'normalized': True, 'count': len(P), 'type': 'VEC3'}]
        small = len(P) < 65536; v = view(F.astype('<u2' if small else '<u4').ravel(), 34963); g['accessors'].append({'bufferView': v, 'componentType': 5123 if small else 5125, 'count': F.size, 'type': 'SCALAR'}); k = len(g['accessors'])
        nodes.setdefault(node, []).append({'attributes': {'POSITION': k - 3, 'NORMAL': k - 2}, 'indices': k - 1, 'material': mats.index(look)}); print(node, look, len(F))
    for name, prims in nodes.items(): g['meshes'].append({'primitives': prims}); g['nodes'].append({'name': name, 'mesh': len(g['meshes']) - 1, 'scale': [K, K, K]}); g['nodes'][0]['children'].append(len(g['nodes']) - 1)
    out.write(b'\0' * (-out.tell() % 4)); g['buffers'] = [{'byteLength': out.tell()}]; h = json.dumps(g, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4); d = out.getvalue()
    open(dst, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(h) + len(d)) + struct.pack('<I4s', len(h), b'JSON') + h + struct.pack('<I4s', len(d), b'BIN\0') + d); print('triangles', total, 'bytes', 28 + len(h) + len(d))


if __name__ == '__main__':
    main(*sys.argv[1:3])
