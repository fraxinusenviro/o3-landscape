#!/usr/bin/env python3
"""Give an UNRIGGED model of a jointed machine (a droid, a robot) a skeleton and a rigid skin, for tools/pack-walker.py.

    python3 tools/rig-rigid.py K-2SO.glb tools/rigs/k2so.json /tmp/k2so_rigged.glb [--cell 0.012]
    python3 tools/pack-walker.py /tmp/k2so_rigged.glb figures/k2so.glb --height 2.16 --kmeans 7
    python3 tools/rig-rigid.py tung_tung_tung_sahur.glb tools/rigs/tung_sahur.json /tmp/sahur_rigged.glb
    python3 tools/pack-walker.py /tmp/sahur_rigged.glb figures/tung_sahur.glb --height 2.2 --kmeans 8
    python3 tools/rig-rigid.py casual_denim_and_blac.glb tools/rigs/denim_woman.json /tmp/denim_rigged.glb --cell 0.0085
    python3 tools/pack-walker.py /tmp/denim_rigged.glb figures/denim_woman.glb --height 1.68 --kmeans 12 --stand --corners
    python3 tools/rig-rigid.py mixed_adult_male.glb tools/rigs/adult_male.json /tmp/male_rigged.glb --cell 0.025
    python3 tools/pack-walker.py /tmp/male_rigged.glb figures/adult_male.glb --height 1.8 --kmeans 12 --corners
    python3 tools/rig-rigid.py skeleton.glb tools/rigs/skeleton.json /tmp/skeleton_rigged.glb --cell 0.03
    python3 tools/pack-walker.py /tmp/skeleton_rigged.glb figures/skeleton.glb --height 1.75 --kmeans 1

A rigid machine needs no smooth skin: each piece belongs to one joint. The skeleton is given by a small file (tools/rigs/):
each joint's name (the Mixamo names pack-walker writes its gait for: Hips, Spine, LeftUpLeg, LeftLeg, LeftFoot, LeftArm …),
its parent, its position in the file's scene coordinates (after the file's own node transforms) and a radius — how far its
limb reaches, the yardstick a vertex's distance is measured in.

THE WEIGHTS  Each vertex goes to the joint whose bone (the segment from the joint to its child along the chain, or to its
             `tail`) is nearest, the distance divided by the joint's radius. A piece smaller than `component` (a bolt, a
             plate, a finger: the triangles joined through shared corners) goes whole to the joint most of it chose, so no
             piece is torn between two joints.
OPTIONS      (in the rig file; none of them changes a rig that does not use them)
             `metric: "surface"` measures each vertex by how far it is outside a bone's radius rather than in radii, so a
               fat body beside thin limbs keeps its own sides. `blend: w` shares a vertex between its bone and that bone's
               parent or child where the two are within w of each other (half and half on the border), so one fused skin
               bends at a knee instead of tearing. A joint's `rigid` keeps it out of any sharing; `empty` gives it no
               vertices; `ymin` / `ymax` give it none below / above a height. `force: [{joint, from, to, radius}]` gives
               every vertex within a capsule to one joint, whatever is nearer (a held tool fused to the hand).
               `component: 0` turns off the small-piece rule. `facing: d` counts a bone as d further from a vertex
               whose surface faces it (the side of a hand held against the hip is the hand's, and the cloth under it the
               hip's, though each is as near the other's bone). `islands: e` (needs scipy) then looks at each patch
               of one joint's vertices, joined through the mesh: a patch smaller than e across that is not its joint's
               largest goes to the joint most of its neighbours have. `skip_materials: [names]` leaves those materials out
               (eyelash and tear cards, drawn see-through in the file, which a flat shade would make solid).
THE DETAIL   `--cell` merges the vertices of one joint that fall in one cell of a grid (model units) and drops the triangles
             that collapse — a figure is skinned on the processor every frame.
THE OUTPUT   one skinned mesh under the skeleton, every primitive keeping its base-colour texture and coordinates (which
             pack-walker reads for its shades); the other textures are left out. `skip: "alpha0"` leaves out primitives
             whose material is fully transparent (a backdrop card).

Needs numpy.
"""
import argparse, json, struct, sys
import numpy as np

DT = {5120: 'i1', 5121: 'u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
NORM = {5120: 127, 5121: 255, 5122: 32767, 5123: 65535}


def qmat(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def local(n):
    if 'matrix' in n: return np.array(n['matrix'], float).reshape(4, 4).T
    m = np.eye(4); m[:3, :3] = qmat(n.get('rotation', [0, 0, 0, 1])) * np.array(n.get('scale', [1, 1, 1]), float); m[:3, 3] = n.get('translation', [0, 0, 0]); return m


def seg_dist(P, a, b):
    ab = b - a; L = ab @ ab
    t = np.zeros(len(P)) if L < 1e-12 else np.clip((P - a) @ ab / L, 0, 1)
    return np.linalg.norm(P - (a + t[:, None] * ab), axis=1)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('src'); ap.add_argument('rig'); ap.add_argument('dst'); ap.add_argument('--cell', type=float, default=0.0, help='vertex merge grid (model units; 0: none)')
    a = ap.parse_args()
    data = open(a.src, 'rb').read()
    if data[:4] != b'glTF': sys.exit('not a .glb file')
    off, doc, blob = 12, None, b''
    while off < len(data):
        n, kind = struct.unpack_from('<I4s', data, off)
        if kind == b'JSON': doc = json.loads(data[off + 8:off + 8 + n])
        elif kind == b'BIN\0': blob = data[off + 8:off + 8 + n]
        off += 8 + n
    if doc is None or not blob: sys.exit('the file has no embedded geometry')
    if doc.get('skins'): sys.exit('the file is already rigged: use tools/pack-walker.py on it directly')

    def acc(i):
        c = doc['accessors'][i]; bv = doc['bufferViews'][c['bufferView']]; nc = NC[c['type']]; dt = np.dtype(DT[c['componentType']]); st = bv.get('byteStride') or dt.itemsize * nc
        raw = np.frombuffer(blob, np.uint8, (c['count'] - 1) * st + dt.itemsize * nc, bv.get('byteOffset', 0) + c.get('byteOffset', 0))
        out = np.lib.stride_tricks.as_strided(raw, (c['count'], dt.itemsize * nc), (st, 1)).copy().view(dt).reshape(c['count'], nc)
        return out / NORM[c['componentType']] if c.get('normalized') else out

    rig = json.load(open(a.rig)); J = rig['joints']; names = [j['name'] for j in J]; idx = {k: i for i, k in enumerate(names)}
    pos = np.array([j['pos'] for j in J], float); rad = np.array([j.get('radius', 0.2) for j in J], float)
    par = [idx[j['parent']] if j.get('parent') else -1 for j in J]
    if sum(p < 0 for p in par) != 1: sys.exit('the rig must have exactly one root joint')
    # Each joint's bone: to its tail, else to the child that carries on its line (the one least to the side), else a point.
    tail = []
    for i, j in enumerate(J):
        kids = [k for k in range(len(J)) if par[k] == i]
        if 'tail' in j: tail.append(np.array(j['tail'], float))
        elif kids: tail.append(pos[min(kids, key=lambda k: abs(pos[k][0] - pos[i][0]))])
        else: tail.append(pos[i])

    # ---- every visible triangle primitive, in scene coordinates
    nodes = doc['nodes']; parent = [-1] * len(nodes)
    for i, n in enumerate(nodes):
        for c in n.get('children', []): parent[c] = i
    def world(i):
        m = np.eye(4)
        while i >= 0: m = local(nodes[i]) @ m; i = parent[i]
        return m
    prims = []
    for ni, n in enumerate(nodes):
        if 'mesh' not in n: continue
        M = world(ni); Nm = np.linalg.inv(M[:3, :3]).T
        for pr in doc['meshes'][n['mesh']]['primitives']:
            if pr.get('mode', 4) != 4: continue
            mat = (doc.get('materials') or [{}])[pr['material']] if 'material' in pr else {}
            if mat.get('name') in rig.get('skip_materials', []): continue
            if rig.get('skip') == 'alpha0' and mat.get('pbrMetallicRoughness', {}).get('baseColorFactor', [1, 1, 1, 1])[3] == 0: continue
            at = pr['attributes']; P = acc(at['POSITION']).astype(float); P = P @ M[:3, :3].T + M[:3, 3]
            Nn = acc(at['NORMAL']).astype(float) @ Nm.T if 'NORMAL' in at else np.zeros_like(P); Nn /= np.maximum(np.linalg.norm(Nn, axis=1, keepdims=True), 1e-12)
            UV = acc(at['TEXCOORD_0']).astype(float) if 'TEXCOORD_0' in at else np.zeros((len(P), 2))
            ix = acc(pr['indices']).ravel().astype(np.int64) if 'indices' in pr else np.arange(len(P))
            prims.append({'P': P, 'N': Nn, 'UV': UV, 'ix': ix, 'material': pr.get('material')})

    # ---- the weights: nearest bone in radii (or past its surface); small pieces whole; forced capsules; blended bands
    surface, blend, facing = rig.get('metric') == 'surface', float(rig.get('blend', 0)), float(rig.get('facing', 0))
    def seg_near(P, a, b):
        ab = b - a; L = ab @ ab
        return a + (np.zeros(len(P)) if L < 1e-12 else np.clip((P - a) @ ab / L, 0, 1))[:, None] * ab
    rigid = [bool(j.get('rigid')) for j in J]
    kin = [{par[i]} - {-1} | {k for k in range(len(J)) if par[k] == i} for i in range(len(J))]  # a joint blends with its parent and children
    stats = {k: 0 for k in names}
    for pr in prims:
        P = pr['P']; D = np.stack([seg_dist(P, pos[i], tail[i]) - rad[i] if surface else seg_dist(P, pos[i], tail[i]) / rad[i] for i in range(len(J))], 1)
        if facing > 0:  # a bone the surface faces is not the one inside it
            for i in range(len(J)):
                out_ = P - seg_near(P, pos[i], tail[i]); D[np.einsum('nj,nj->n', pr['N'], out_) < -0.2 * np.linalg.norm(out_, axis=1), i] += facing
        for i, j in enumerate(J):  # a joint that takes nothing, or nothing below / above a height
            if j.get('empty'): D[:, i] = np.inf
            if 'ymin' in j: D[P[:, 1] < j['ymin'], i] = np.inf
            if 'ymax' in j: D[P[:, 1] > j['ymax'], i] = np.inf
        bone = D.argmin(1)
        key = np.round(P / 1e-5).astype(np.int64); _, weld = np.unique(key, axis=0, return_inverse=True); weld = weld.ravel()  # corners at one place are one
        root = np.arange(weld.max() + 1)
        def find(x):
            while root[x] != x: root[x] = root[root[x]]; x = root[x]
            return x
        t = weld[pr['ix']].reshape(-1, 3)
        for u, v in np.concatenate([t[:, [0, 1]], t[:, [1, 2]]]):
            ru, rv = find(u), find(v)
            if ru != rv: root[ru] = rv
        comp = np.array([find(x) for x in range(len(root))])[weld]
        for c in np.unique(comp):
            m = comp == c; ext = np.linalg.norm(P[m].max(0) - P[m].min(0))
            if ext < rig.get('component', 0.3): bone[m] = np.bincount(bone[m]).argmax()
        forced = np.zeros(len(P), bool)
        for f in rig.get('force', []):  # a capsule whose vertices all go to one joint (a held tool fused to the hand)
            m = seg_dist(P, np.array(f['from'], float), np.array(f['to'], float)) < f['radius']; bone[m] = idx[f['joint']]; forced |= m
        pr['bone'], pr['D'], pr['forced'] = bone, D, forced
    if rig.get('islands'):  # stray patches, over the whole model (a file may cut one skin into several primitives)
        from scipy.sparse import coo_matrix
        from scipy.sparse.csgraph import connected_components
        allP = np.concatenate([pr['P'] for pr in prims]); lab = np.concatenate([pr['bone'] for pr in prims]); base = np.cumsum([0] + [len(pr['P']) for pr in prims])
        _, first, weld = np.unique(np.round(allP / 1e-5).astype(np.int64), axis=0, return_index=True, return_inverse=True); weld = weld.ravel(); wl = lab[first]; nw = len(first)
        t = np.concatenate([weld[pr['ix'] + base[k]].reshape(-1, 3) for k, pr in enumerate(prims)]); e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
        for _ in range(3):
            same = wl[e[:, 0]] == wl[e[:, 1]]; _, comp = connected_components(coo_matrix((np.ones(same.sum()), (e[same, 0], e[same, 1])), (nw, nw)), directed=False)
            size = np.bincount(comp); big = {b: np.bincount(comp[wl == b]).argmax() for b in np.unique(wl)}; lo = np.full((comp.max() + 1, 3), np.inf); hi = -lo
            np.minimum.at(lo, comp, allP[first]); np.maximum.at(hi, comp, allP[first]); small = np.linalg.norm(hi - lo, axis=1) < rig['islands']
            cross = e[~same]; moved = 0
            for c in np.where(small)[0]:
                if c == big[wl[np.argmax(comp == c)]]: continue
                m = comp == c; nb = np.concatenate([wl[cross[m[cross[:, 0]], 1]], wl[cross[m[cross[:, 1]], 0]]])
                if len(nb): wl[m] = np.bincount(nb).argmax(); moved += m.sum()
            if not moved: break
        lab = wl[weld]
        for k, pr in enumerate(prims): keep = pr['forced']; pr['bone'] = np.where(keep, pr['bone'], lab[base[k]:base[k + 1]])
    for pr in prims:
        P, bone, D, forced = pr['P'], pr['bone'], pr['D'], pr['forced']
        jw = np.zeros((len(P), 4), np.int64); ww = np.zeros((len(P), 4)); jw[:, 0] = bone; ww[:, 0] = 1
        if blend > 0:  # near the border with its parent or a child, a vertex is shared: half and half on the border, none `blend` inside
            d0 = D[np.arange(len(P)), bone]
            for b in range(len(J)):
                vs = np.where((bone == b) & ~forced)[0]
                if rigid[b] or not len(vs): continue
                ks = [k for k in sorted(kin[b]) if not rigid[k]][:3]
                for s, k in enumerate(ks): jw[vs, s + 1] = k; ww[vs, s + 1] = np.clip(1 - (D[vs, k] - d0[vs]) / blend, 0, 1)
            ww /= ww.sum(1, keepdims=True)
        pr['bone'], pr['jw'], pr['ww'] = bone, jw, ww
        for b in bone: stats[names[b]] += 1
    # ---- the detail
    if a.cell > 0:
        for pr in prims:
            key = np.concatenate([pr['bone'][:, None], np.floor(pr['P'] / a.cell).astype(np.int64)], 1); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
            t = inv[pr['ix']].reshape(-1, 3); ok = (t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2]); t = t[ok]
            _, u = np.unique(np.sort(t, 1), axis=0, return_index=True); u.sort(); t = t[u]
            for k in ('P', 'N', 'UV', 'bone', 'jw', 'ww'): pr[k] = pr[k][first]
            pr['ix'] = t.ravel()

    # ---- the file
    out = bytearray(); views, accs = [], []
    def put(arr, comp, typ, target=None, minmax=False, norm=False):
        raw = np.ascontiguousarray(arr, DT[comp]).tobytes()
        while len(out) % 4: out.append(0)
        views.append({'buffer': 0, 'byteOffset': len(out), 'byteLength': len(raw), **({'target': target} if target else {})}); out.extend(raw)
        accs.append({'bufferView': len(views) - 1, 'componentType': comp, 'count': len(arr), 'type': typ, **({'normalized': True} if norm else {}),
                     **({'min': np.asarray(arr).min(0).tolist(), 'max': np.asarray(arr).max(0).tolist()} if minmax else {})}); return len(accs) - 1
    # base-colour textures only, their images copied
    images, textures, materials, tmap, imap = [], [], [], {}, {}
    def tex(ti):
        if ti in tmap: return tmap[ti]
        src = doc['textures'][ti]['source']
        if src not in imap:
            im = doc['images'][src]; bv = doc['bufferViews'][im['bufferView']]; raw = blob[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]
            while len(out) % 4: out.append(0)
            views.append({'buffer': 0, 'byteOffset': len(out), 'byteLength': len(raw)}); out.extend(raw); images.append({'bufferView': len(views) - 1, 'mimeType': im['mimeType']}); imap[src] = len(images) - 1
        textures.append({'source': imap[src]}); tmap[ti] = len(textures) - 1; return tmap[ti]
    mmap = {}
    def material(mi):
        if mi in mmap: return mmap[mi]
        m = (doc.get('materials') or [{}])[mi] if mi is not None else {}; pbr = m.get('pbrMetallicRoughness', {}); new = {'name': m.get('name', 'material'), 'doubleSided': True, 'pbrMetallicRoughness': {'baseColorFactor': pbr.get('baseColorFactor', [1, 1, 1, 1]), 'metallicFactor': 0}}
        if 'baseColorTexture' in pbr: new['pbrMetallicRoughness']['baseColorTexture'] = {'index': tex(pbr['baseColorTexture']['index'])}
        materials.append(new); mmap[mi] = len(materials) - 1; return mmap[mi]
    gp = []; nv = nt = 0
    for pr in prims:
        nvv = len(pr['P']); jn, wt = pr['jw'], pr['ww']  # joint k of the skin is node k+1 (node 0 is the root)
        gp.append({'attributes': {'POSITION': put(pr['P'].astype(np.float32), 5126, 'VEC3', 34962, True), 'NORMAL': put(pr['N'].astype(np.float32), 5126, 'VEC3', 34962),
                                  'TEXCOORD_0': put(pr['UV'].astype(np.float32), 5126, 'VEC2', 34962), 'JOINTS_0': put(jn, 5121, 'VEC4', 34962), 'WEIGHTS_0': put(wt.astype(np.float32), 5126, 'VEC4', 34962)},
                   'indices': put(pr['ix'].astype(np.uint32), 5125, 'SCALAR', 34963), 'material': material(pr['material']), 'mode': 4})
        nv += nvv; nt += len(pr['ix']) // 3
    new_nodes = [{'name': 'Root', 'children': [1 + par.index(-1)]}]
    for i, j in enumerate(J):
        t = pos[i] - (pos[par[i]] if par[i] >= 0 else 0); m = {'name': j['name'], 'translation': t.tolist()}
        kids = [k + 1 for k in range(len(J)) if par[k] == i]
        if kids: m['children'] = kids
        new_nodes.append(m)
    ibm = np.array([np.eye(4) for _ in J]); ibm[:, :3, 3] = -pos  # the bind pose: every joint unturned, where it stands
    new_nodes.append({'name': 'Body', 'mesh': 0, 'skin': 0})
    skin = {'joints': list(range(1, len(J) + 1)), 'inverseBindMatrices': put(ibm.transpose(0, 2, 1).reshape(-1, 16).astype(np.float32), 5126, 'MAT4'), 'skeleton': 1}
    while len(out) % 4: out.append(0)
    src_asset = doc.get('asset', {})
    new = {'asset': {'version': '2.0', 'generator': 'tools/rig-rigid.py', **({'extras': src_asset['extras']} if 'extras' in src_asset else {})},
           'scene': 0, 'scenes': [{'nodes': [0, len(new_nodes) - 1]}], 'nodes': new_nodes, 'meshes': [{'name': 'Body', 'primitives': gp}], 'materials': materials,
           'textures': textures, 'images': images, 'skins': [skin], 'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': len(out)}]}
    if not textures: del new['textures'], new['images']
    js = json.dumps(new, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
    with open(a.dst, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(js) + 8 + len(out))); f.write(struct.pack('<I4s', len(js), b'JSON')); f.write(js); f.write(struct.pack('<I4s', len(out), b'BIN\0')); f.write(out)
    print('%s: %d joints, %d vertices, %d triangles, %.1f MB' % (a.dst, len(J), nv, nt, (len(js) + len(out)) / 1e6))
    print('  vertices by joint: ' + ', '.join('%s %d' % (k, v) for k, v in stats.items()))


if __name__ == '__main__': main()
