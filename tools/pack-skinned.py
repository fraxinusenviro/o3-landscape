#!/usr/bin/env python3
"""Pack a rigged, ANIMATED model (its own clips kept) for figure.js's skinning: the walking figures and the walking vehicle.

    python3 tools/pack-skinned.py AT-ST.glb vehicles/at_st.glb --face -z --colours 7 --cell 0.02 [--height 8.6]

figure.js reads a single skinned mesh tree with translation/rotation/scale nodes and draws one flat colour per material,
skinning on the processor every frame. A file as published usually has none of that: wrapper nodes given as matrices
(Sketchfab, FBX), textures instead of colours, and more vertices than a processor skins at 60 frames a second. This:

THE NODES   keeps the skeleton (the skin's joints and what holds them) and folds everything above it into one Root node,
            turned so that the model faces +z with +y up (`--face`: the axis it faces in the file, after its own wrapper
            transforms, which are Y-up for a Sketchfab export). The mesh nodes come along with their skin.
THE CLIPS   are kept, every channel that animates a kept node; a clip that moves the model as a whole (root motion) keeps it.
            The ground one cycle of each clip covers is reported from the feet's path (FIGURES' / VEHICLES' `pace`).
THE COLOURS each triangle takes its texture's colour (corners and middle), and the triangles are sorted into `--colours`
            shades by k-means: each shade is one material and one draw. Textures and UVs are left out.
THE DETAIL  `--cell` (in the model's own units, before any scaling) merges the vertices of a part that fall in one cell of a
            grid (a part: the vertices whose strongest joint is the same, so moving pieces never merge into each other), and
            drops the triangles that collapse.

Needs numpy and Pillow. The input must be a single-file .glb with exactly one skin.
"""
import argparse, io, json, math, re, struct, sys
import numpy as np
from PIL import Image

DT = {5120: 'i1', 5121: 'u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
NORM = {5120: 127, 5121: 255, 5122: 32767, 5123: 65535}
AXES = {'+x': (1, 0, 0), '-x': (-1, 0, 0), '+z': (0, 0, 1), '-z': (0, 0, -1)}


def qmat(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def matq(m):
    tr = m[0, 0] + m[1, 1] + m[2, 2]
    if tr > 0: s = 0.5 / math.sqrt(tr + 1); q = [(m[2, 1] - m[1, 2]) * s, (m[0, 2] - m[2, 0]) * s, (m[1, 0] - m[0, 1]) * s, 0.25 / s]
    elif m[0, 0] > m[1, 1] and m[0, 0] > m[2, 2]: s = 2 * math.sqrt(1 + m[0, 0] - m[1, 1] - m[2, 2]); q = [0.25 * s, (m[0, 1] + m[1, 0]) / s, (m[0, 2] + m[2, 0]) / s, (m[2, 1] - m[1, 2]) / s]
    elif m[1, 1] > m[2, 2]: s = 2 * math.sqrt(1 + m[1, 1] - m[0, 0] - m[2, 2]); q = [(m[0, 1] + m[1, 0]) / s, 0.25 * s, (m[1, 2] + m[2, 1]) / s, (m[0, 2] - m[2, 0]) / s]
    else: s = 2 * math.sqrt(1 + m[2, 2] - m[0, 0] - m[1, 1]); q = [(m[0, 2] + m[2, 0]) / s, (m[1, 2] + m[2, 1]) / s, 0.25 * s, (m[1, 0] - m[0, 1]) / s]
    q = np.array(q); return q / np.linalg.norm(q)


def local(n):
    if 'matrix' in n: return np.array(n['matrix'], float).reshape(4, 4).T
    m = np.eye(4); m[:3, :3] = qmat(n.get('rotation', [0, 0, 0, 1])) * np.array(n.get('scale', [1, 1, 1]), float); m[:3, 3] = n.get('translation', [0, 0, 0]); return m


def kmeans(X, w, k, iters=40, seed=7):
    """Weighted k-means (k-means++ start). Returns the label of each row and the centres."""
    rng = np.random.default_rng(seed); k = min(k, len(X)); c = [X[rng.choice(len(X), p=w / w.sum())]]
    for _ in range(1, k):
        d = np.min([((X - q) ** 2).sum(1) for q in c], 0) * w; c.append(X[rng.choice(len(X), p=d / d.sum())] if d.sum() > 0 else X[0])
    c = np.array(c)
    for _ in range(iters):
        lab = np.argmin(((X[:, None, :] - c[None]) ** 2).sum(2), 1)
        for q in range(k):
            m = lab == q
            if m.any(): c[q] = (X[m] * w[m, None]).sum(0) / w[m].sum()
    return lab, c


def read_glb(path):
    data = open(path, 'rb').read()
    if data[:4] != b'glTF': sys.exit('not a .glb file')
    off, doc, blob = 12, None, b''
    while off < len(data):
        n, kind = struct.unpack_from('<I4s', data, off)
        if kind == b'JSON': doc = json.loads(data[off + 8:off + 8 + n])
        elif kind == b'BIN\0': blob = data[off + 8:off + 8 + n]
        off += 8 + n
    if doc is None or not blob: sys.exit('the file has no embedded geometry')

    def acc(i):
        c = doc['accessors'][i]; bv = doc['bufferViews'][c['bufferView']]; nc = NC[c['type']]; dt = np.dtype(DT[c['componentType']]); st = bv.get('byteStride') or dt.itemsize * nc
        raw = np.frombuffer(blob, np.uint8, (c['count'] - 1) * st + dt.itemsize * nc, bv.get('byteOffset', 0) + c.get('byteOffset', 0))
        out = np.lib.stride_tricks.as_strided(raw, (c['count'], dt.itemsize * nc), (st, 1)).copy().view(dt).reshape(c['count'], nc)
        return out / NORM[c['componentType']] if c.get('normalized') else out
    return doc, blob, acc


def triangle_colours(doc, blob, acc, pr, ix, images):
    """The colour (sRGB 0–1) of each triangle: its texture at the corners and the middle, times the base colour."""
    lin2s = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(np.maximum(c, 1e-9), 1 / 2.4) - 0.055)
    at = pr['attributes']; mat = (doc.get('materials') or [{}])[pr.get('material', 0)]; pbr = mat.get('pbrMetallicRoughness', {})
    base = lin2s(np.array(pbr.get('baseColorFactor', [1, 1, 1, 1])[:3], float)); tx = pbr.get('baseColorTexture')
    if tx and 'TEXCOORD_%d' % tx.get('texCoord', 0) in at:
        im = images[doc['textures'][tx['index']]['source']]; uv = acc(at['TEXCOORD_%d' % tx.get('texCoord', 0)]).astype(float); h, w = im.shape[:2]
        uvt = uv[ix].reshape(-1, 3, 2); uvt = np.concatenate([uvt, uvt.mean(1, keepdims=True)], 1)
        return im[(np.mod(uvt[..., 1], 1) * (h - 1)).astype(int), (np.mod(uvt[..., 0], 1) * (w - 1)).astype(int)].mean(1) * base
    return np.tile(base, (len(ix) // 3, 1))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('src'); ap.add_argument('dst')
    ap.add_argument('--face', default='+z', choices=list(AXES), help='the axis the model faces in the file (after its wrapper transforms)')
    ap.add_argument('--colours', type=int, default=6, help='how many flat shades')
    ap.add_argument('--cell', type=float, default=0.0, help='vertex merge grid (model units; 0: none)')
    ap.add_argument('--height', type=float, default=0.0, help='the height it will be drawn at (m): only for the pace printed')
    ap.add_argument('--feet', default='Foot', help='a pattern naming the foot joints, for the pace (default: Foot, not ..._end)')
    a = ap.parse_args()
    doc, blob, acc = read_glb(a.src)
    if len(doc.get('skins', [])) != 1: sys.exit('the file must have exactly one skin')
    nodes, skin = doc['nodes'], doc['skins'][0]; N = len(nodes)
    parent = [-1] * N
    for i, n in enumerate(nodes):
        for c in n.get('children', []): parent[c] = i
    keep = set()
    for j in skin['joints']:
        while j >= 0 and j not in keep: keep.add(j); j = parent[j]
    top = next(i for i in keep if parent[i] < 0); joints = set(skin['joints'])
    while top not in joints and len([c for c in nodes[top].get('children', []) if c in keep]) == 1: top = next(c for c in nodes[top]['children'] if c in keep)
    above, q = np.eye(4), parent[top]
    while q >= 0: above = local(nodes[q]) @ above; q = parent[q]
    sub = []
    def walk(i):
        sub.append(i)
        for c in nodes[i].get('children', []):
            if c in keep: walk(c)
    walk(top)
    for i in sub:
        if 'matrix' in nodes[i]: sys.exit('joint ' + nodes[i].get('name', '?') + ' is given as a matrix')
    # Turn it to face +z (+y up), the feet (lowest joint) at y = 0 under x = z = 0 of the joints' middle.
    f = np.array(AXES[a.face], float); left = np.cross([0, 1, 0], f); turn = np.eye(4); turn[:3, :3] = np.array([left, [0, 1, 0], f])
    def rest_world(root):
        W = {}
        for i in sub: W[i] = (W[parent[i]] if i != top else root) @ local(nodes[i])
        return W
    W = rest_world(turn @ above); P = np.array([W[i][:3, 3] for i in sub])
    turn[0, 3], turn[2, 3] = -(P[:, 0].min() + P[:, 0].max()) / 2, -(P[:, 2].min() + P[:, 2].max()) / 2
    root = turn @ above; lin = root[:3, :3]; sc = np.cbrt(np.linalg.det(lin)); rot = lin / sc
    if sc <= 0 or np.abs(rot @ rot.T - np.eye(3)).max() > 1e-4: sys.exit('the nodes above the skeleton shear or mirror it')
    W = rest_world(root)
    ibm = acc(skin['inverseBindMatrices']).astype(float).reshape(-1, 4, 4).transpose(0, 2, 1) if 'inverseBindMatrices' in skin else np.tile(np.eye(4), (len(skin['joints']), 1, 1))
    bone = np.array([W[j] @ ibm[k] for k, j in enumerate(skin['joints'])])

    # ---- the geometry: every skinned triangle with its colour
    images = []
    for im in doc.get('images', []):
        bv = doc['bufferViews'][im['bufferView']]; images.append(np.asarray(Image.open(io.BytesIO(blob[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']])).convert('RGB'), float) / 255)
    Ps, Ns, Js, Ws, Is, Cs, A2 = [], [], [], [], [], [], []; nv = 0; lo_y, hi_y = 1e30, -1e30
    for n in nodes:
        if 'mesh' not in n or 'skin' not in n: continue
        for pr in doc['meshes'][n['mesh']]['primitives']:
            at = pr['attributes']
            if pr.get('mode', 4) != 4 or 'JOINTS_0' not in at: continue
            p, jn, wt = acc(at['POSITION']).astype(float), acc(at['JOINTS_0']).astype(np.int64), acc(at['WEIGHTS_0']).astype(float)
            nn = acc(at['NORMAL']).astype(float) if 'NORMAL' in at else np.zeros_like(p); ix = acc(pr['indices']).ravel().astype(np.int64) if 'indices' in pr else np.arange(len(p))
            ys = sum(wt[:, k] * (np.einsum('nj,nj->n', bone[jn[:, k]][:, 1, :3], p) + bone[jn[:, k]][:, 1, 3]) for k in range(4)); lo_y, hi_y = min(lo_y, ys.min()), max(hi_y, ys.max())
            col = triangle_colours(doc, blob, acc, pr, ix, images); t3 = p[ix].reshape(-1, 3, 3); area = np.linalg.norm(np.cross(t3[:, 1] - t3[:, 0], t3[:, 2] - t3[:, 0]), axis=1) / 2
            Ps.append(p); Ns.append(nn); Js.append(jn); Ws.append(wt); Is.append(ix + nv); Cs.append(col); A2.append(area); nv += len(p)
    if not nv: sys.exit('no skinned triangles')
    P, Nn, Jn, Wt, I, C, area = (np.concatenate(x) for x in (Ps, Ns, Js, Ws, Is, Cs, A2)); tris0 = len(I) // 3
    Wt = Wt / np.maximum(Wt.sum(1, keepdims=True), 1e-9)
    # ---- the detail: merge a part's vertices within one cell (in bind space, so a pose never tears what was joined)
    if a.cell > 0:
        strong = Jn[np.arange(len(Jn)), Wt.argmax(1)]; cell = np.floor(P / a.cell).astype(np.int64)
        key = np.concatenate([strong[:, None], cell], 1); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
        P, Nn, Jn, Wt = P[first], Nn[first], Jn[first], Wt[first]; I = inv[I]
        t = I.reshape(-1, 3); ok = (t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2]); t, C, area = t[ok], C[ok], area[ok]
        srt = np.sort(t, 1); _, u = np.unique(srt, axis=0, return_index=True); u.sort(); t, C, area = t[u], C[u], area[u]; I = t.ravel()
    # ---- the colours: k-means over the triangles' colours, weighted by area
    lab, centres = kmeans(C, np.maximum(area, 1e-12), a.colours)
    s2lin = lambda c: np.where(c <= 0.04045, c / 12.92, np.power((c + 0.055) / 1.055, 2.4))
    out = bytearray(); views, accs, prims, mats = [], [], [], []
    def put(arr, comp, typ, target=None, minmax=False, norm=False):
        raw = np.ascontiguousarray(arr, DT[comp]).tobytes()
        while len(out) % 4: out.append(0)
        views.append({'buffer': 0, 'byteOffset': len(out), 'byteLength': len(raw), **({'target': target} if target else {})}); out.extend(raw)
        accs.append({'bufferView': len(views) - 1, 'componentType': comp, 'count': len(arr), 'type': typ, **({'normalized': True} if norm else {}),
                     **({'min': np.asarray(arr).min(0).tolist(), 'max': np.asarray(arr).max(0).tolist()} if minmax else {})}); return len(accs) - 1
    W8 = np.floor(Wt * 255).astype(np.int64); W8[np.arange(len(W8)), Wt.argmax(1)] += 255 - W8.sum(1)
    small = len(skin['joints']) <= 256; tris = I.reshape(-1, 3); nvo = nto = 0
    order_shades = np.argsort(centres @ [0.2126, 0.7152, 0.0722])
    for rank, s in enumerate(order_shades):
        t = tris[lab == s]
        if not len(t): continue
        used, loc = np.unique(t.ravel(), return_inverse=True)
        mats.append({'name': 'shade %d' % rank, 'doubleSided': True, 'pbrMetallicRoughness': {'baseColorFactor': [*np.round(s2lin(centres[s]), 4).tolist(), 1], 'metallicFactor': 0, 'roughnessFactor': 0.6}})
        prims.append({'attributes': {'POSITION': put(P[used].astype(np.float32), 5126, 'VEC3', 34962, True), 'NORMAL': put(Nn[used].astype(np.float32), 5126, 'VEC3', 34962),
                                     'JOINTS_0': put(Jn[used], 5121 if small else 5123, 'VEC4', 34962), 'WEIGHTS_0': put(W8[used], 5121, 'VEC4', 34962, norm=True)},
                      'indices': put(loc.astype(np.uint32), 5125, 'SCALAR', 34963), 'material': len(mats) - 1, 'mode': 4})
        nvo += len(used); nto += len(t)
    # ---- the nodes and the clips
    order = {old: new + 1 for new, old in enumerate(sub)}
    def trs(m):
        s = np.cbrt(np.linalg.det(m[:3, :3])); return {'translation': m[:3, 3].tolist(), 'rotation': matq(m[:3, :3] / s).tolist(), 'scale': [float(s)] * 3}
    new_nodes = [{'name': 'Root', 'children': [1], **trs(root)}]
    for i in sub:
        n = nodes[i]; m = {'name': n.get('name') or 'joint'}
        for k in ('translation', 'rotation', 'scale'):
            if k in n: m[k] = n[k]
        ch = [order[c] for c in n.get('children', []) if c in order]
        if ch: m['children'] = ch
        new_nodes.append(m)
    new_nodes.append({'name': 'Body', 'mesh': 0, 'skin': 0})
    new_skin = {'joints': [order[j] for j in skin['joints']], 'inverseBindMatrices': put(ibm.transpose(0, 2, 1).reshape(-1, 16).astype(np.float32), 5126, 'MAT4'), 'skeleton': 1}
    anims, report = [], []
    feet = [i for i in sub if re.search(a.feet, nodes[i].get('name', '')) and not re.search(r'end', nodes[i].get('name', ''), re.I)]
    for an in doc.get('animations', []):
        sm, ch, tracks = [], [], {}
        for c in an['channels']:
            node = c['target'].get('node')
            if node not in order or c['target']['path'] not in ('translation', 'rotation', 'scale'): continue
            s = an['samplers'][c['sampler']]
            if s.get('interpolation', 'LINEAR') == 'CUBICSPLINE': sys.exit('cubic-spline animation is not kept')
            t, v = acc(s['input']).astype(np.float32), acc(s['output']).astype(np.float32); tracks[(node, c['target']['path'])] = (t.ravel(), v)
            sm.append({'input': put(t, 5126, 'SCALAR', None, True), 'output': put(v, 5126, 'VEC4' if v.shape[1] == 4 else 'VEC3'), 'interpolation': s.get('interpolation', 'LINEAR')})
            ch.append({'sampler': len(sm) - 1, 'target': {'node': order[node], 'path': c['target']['path']}})
        if not ch: continue
        anims.append({'name': an.get('name', 'clip'), 'samplers': sm, 'channels': ch})
        # The ground one cycle covers: how far a foot travels back, relative to the body, while it is the lowest.
        dur = max(float(v[0][-1]) for v in tracks.values())
        if dur > 0 and feet:
            def pose_at(tt):
                Wp = {}
                for i in sub:
                    n = nodes[i]; tr = dict(translation=n.get('translation', [0, 0, 0]), rotation=n.get('rotation', [0, 0, 0, 1]), scale=n.get('scale', [1, 1, 1]))
                    for path in ('translation', 'rotation', 'scale'):
                        if (i, path) in tracks:
                            kt, kv = tracks[(i, path)]; k = np.clip(np.searchsorted(kt, tt) - 1, 0, len(kt) - 2); w = 0 if kt[k + 1] == kt[k] else np.clip((tt - kt[k]) / (kt[k + 1] - kt[k]), 0, 1)
                            val = kv[k] * (1 - w) + kv[k + 1] * w; tr[path] = (val / np.linalg.norm(val)).tolist() if path == 'rotation' else val.tolist()
                    m = local(tr); Wp[i] = (Wp[parent[i]] if i != top else root) @ m
                return Wp
            ts = np.linspace(0, dur, 97); path = np.array([[pose_at(tt)[i][:3, 3] for i in feet] for tt in ts])  # time × foot × xyz
            if __import__('os').environ.get('PACK_DEBUG'): print(np.round(path[::6], 2))
            low = path[..., 1].argmin(1); zlow = path[np.arange(len(ts)), low, 2]; dz = np.diff(zlow); same = low[1:] == low[:-1]
            back, fwd = -dz[same & (dz < 0)].sum(), dz[same & (dz > 0)].sum()  # a foot on the ground goes back if the model faces +z
            if fwd > back: report.append('  NOTE: the planted foot moves forward: the model faces -z of what was asked (see --face)')
            report.append('%s (%.2f s): about %.2f model units of ground a cycle%s' % (an.get('name'), dur, back, '' if not a.height else ', %.2f m at %.2f m tall' % (back * a.height / (hi_y - lo_y), a.height)))
    while len(out) % 4: out.append(0)
    src_asset = doc.get('asset', {})
    new = {'asset': {'version': '2.0', 'generator': 'tools/pack-skinned.py', **({'extras': src_asset['extras']} if 'extras' in src_asset else {}), **({'copyright': src_asset['copyright']} if 'copyright' in src_asset else {})},
           'scene': 0, 'scenes': [{'nodes': [0, len(new_nodes) - 1]}], 'nodes': new_nodes, 'meshes': [{'name': 'Body', 'primitives': prims}], 'materials': mats, 'skins': [new_skin],
           'animations': anims, 'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': len(out)}]}
    js = json.dumps(new, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
    with open(a.dst, 'wb') as fh:
        fh.write(struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(js) + 8 + len(out))); fh.write(struct.pack('<I4s', len(js), b'JSON')); fh.write(js); fh.write(struct.pack('<I4s', len(out), b'BIN\0')); fh.write(out)
    print('%s: %d joints, %d → %d vertices, %d → %d triangles in %d shades, %.1f MB; %.3f model units tall' % (a.dst, len(skin['joints']), nv, nvo, tris0, nto, len(prims), (len(js) + len(out)) / 1e6, hi_y - lo_y))
    lin2s = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(np.maximum(c, 1e-9), 1 / 2.4) - 0.055)
    for m in mats: print('  %-10s %s' % (m['name'], np.round(lin2s(np.array(m['pbrMetallicRoughness']['baseColorFactor'][:3])), 2).tolist()))
    for r in report: print('  ' + r)


if __name__ == '__main__': main()
