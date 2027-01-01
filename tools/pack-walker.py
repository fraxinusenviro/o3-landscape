#!/usr/bin/env python3
"""Give a rigged character that has no animation its Idle, Walk and Run clips, and pack it for the walking figure (figure.js).

Many rigged characters are published standing in their bind pose with no clips at all (a Mixamo skeleton, arms held out).
figure.js plays clips; it has no gait of its own. This writes the clips into the file, made in code for the skeleton it finds:

    python3 tools/pack-walker.py Stormtrooper.glb figures/stormtrooper.glb [--height 1.83]

THE SKELETON  Joints are found by their Mixamo names (Hips, Spine, LeftUpLeg, LeftLeg, LeftFoot, LeftArm, LeftForeArm …, with
              any "mixamorig" prefix and numbered suffix removed; the packed file carries the plain names, which is how
              figure.js finds the feet). Everything above the skeleton (the exporter's wrapper nodes, given as matrices,
              which figure.js does not animate) is folded into one root node, turned so the figure faces +z with +x its
              left and +y up, as figure.js draws it.
THE CLIPS     A gait written as angles in the figure's own axes (thigh swing, knee bend, the foot kept level and rolled
              heel to toe, the pelvis turning with the stride and the chest against it, arms swinging against the legs and
              brought down from the bind pose to hang at the sides). The hips ride at the height the standing leg allows,
              so the foot on the ground stays on it. Each joint's rotation in its parent's frame follows from its rest
              pose: local = (parent's rest, world)⁻¹ · turn · (its own rest, world). The clips step in place; the views
              move the figure. The ground one turn of the walk covers at the stated height is printed: FIGURES' `pace`.
THE COLOURS   figure.js draws a flat colour per material, so the base-colour textures are read here instead: each
              triangle takes its texture's colour, triangles are sorted into a few shades (so dark trim on pale armour
              stays dark), and each shade is one material and one draw. The textures and UVs are then left out.
STANDING      `--stand`, for a figure whose file holds it in mid-stride or some other pose (a scanned or generated person
              given its skeleton by tools/rig-rigid.py): before the gait is laid on, each thigh and shin is turned to hang
              straight down, each forearm too, each foot is set down as the flatter of the two is in the file, and the
              toes are laid level. The points its feet touch the ground at are then taken from the soles as they stand.

Needs numpy and Pillow. The input must be a single-file .glb with one skin and its geometry embedded.
"""
import argparse, io, json, math, re, struct, sys
import numpy as np
from PIL import Image

DT = {5120: 'i1', 5121: 'u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
NORM = {5120: 127, 5121: 255, 5122: 32767, 5123: 65535}


# ---------------------------------------------------------------- quaternions [x, y, z, w] and matrices
def qmul(a, b):
    return np.array([a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
                     a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]])


def qconj(q): return np.array([-q[0], -q[1], -q[2], q[3]])


def qaxis(axis, deg):
    a = np.asarray(axis, float); a = a / np.linalg.norm(a); h = math.radians(deg) / 2
    return np.array([*(a * math.sin(h)), math.cos(h)])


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


def qbetween(u, v):
    a, b = np.asarray(u, float) / np.linalg.norm(u), np.asarray(v, float) / np.linalg.norm(v); q = np.array([*np.cross(a, b), 1 + a @ b])
    return q / np.linalg.norm(q)


def kmeans(X, w, k, iters=40, seed=7):
    """Weighted k-means (k-means++ start): the label of each row and the centres."""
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


def local(n):
    if 'matrix' in n: return np.array(n['matrix'], float).reshape(4, 4).T
    m = np.eye(4); m[:3, :3] = qmat(n.get('rotation', [0, 0, 0, 1])) * np.array(n.get('scale', [1, 1, 1]), float); m[:3, 3] = n.get('translation', [0, 0, 0]); return m


# A 3ds Max Biped skeleton ("Bip001 L Thigh" …) read under the Mixamo names the gait is written for.
BIPED = {'Pelvis': 'Hips', 'Spine': 'Spine', 'Spine1': 'Spine1', 'Spine2': 'Spine2', 'Neck': 'Neck', 'Head': 'Head', 'Thigh': 'UpLeg', 'Calf': 'Leg', 'Foot': 'Foot', 'Toe0': 'ToeBase',
         'Clavicle': 'Shoulder', 'UpperArm': 'Arm', 'Forearm': 'ForeArm', 'Hand': 'Hand'}
def biped(name):
    m = re.match(r'^Bip\d+ (?:([LR]) )?(\w+)$', name)
    if not m or m.group(2) not in BIPED: return name
    return ({'L': 'Left', 'R': 'Right'}[m.group(1)] if m.group(1) else '') + BIPED[m.group(2)]


X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)
ID = np.array([0, 0, 0, 1.0])


# ---------------------------------------------------------------- the gait
def gait(kind, p, leg):
    """The turns (in the figure's axes, standing with its arms at its sides) at phase p (0–1) of a clip, and how far the
    lower foot is off the ground (in leg lengths). The left foot is furthest forward at p = 0.25."""
    R, f = {}, 2 * math.pi * p
    if kind == 'idle':  # breathing, and a slow shift of weight
        b, s = math.sin(f), math.sin(f + 1.1)
        R['Spine'] = qaxis(X, 0.6 + 0.8 * b); R['Spine1'] = qaxis(X, 0.5 * b); R['Head'] = qaxis(X, -1.0 * b)
        R['Hips'] = qaxis(Z, 0.6 * s)
        for sd, sg in (('Left', 1), ('Right', -1)):
            R[sd + 'Arm'] = qmul(qaxis(Z, sg * (5 + 0.7 * b)), qaxis(X, 3)); R[sd + 'ForeArm'] = qaxis(X, -(12 + 1.5 * b)); R[sd + 'UpLeg'] = qaxis(Z, sg * 2.5 - 0.6 * s)
            R[sd + 'Foot'] = qaxis(Z, -sg * 2.5)
        return R, 0.0
    run = kind == 'run'
    A, K, K0, S, E0, E1, lean, yaw, toe = (38, 92, 14, 38, 72, 12, 9, 7, 16) if run else (25, 56, 4, 21, 14, 12, 2.5, 5, 12)
    sl = math.sin(f)
    R['Hips'] = qmul(qaxis(Y, -yaw * sl), qaxis(X, lean * 0.4)); R['Spine'] = qmul(qaxis(Y, yaw * 0.9 * sl), qaxis(X, lean * 0.3)); R['Spine1'] = qmul(qaxis(Y, yaw * 0.7 * sl), qaxis(X, lean * 0.3))
    R['Neck'] = qaxis(X, -lean * 0.5); R['Head'] = qaxis(Y, -yaw * 0.6 * sl)
    for sd, sg, ph in (('Left', 1, f), ('Right', -1, f + math.pi)):
        th = A * math.sin(ph) + (6 if run else 0)                                  # thigh: forward of the hip
        kn = K0 + K * (0.5 + 0.5 * math.cos(ph + 0.2)) ** 3                        # knee: bent through the swing forward
        st = math.cos(ph) < 0                                                      # standing on it (the foot going back)
        ft = th - kn - lean * 0.4 - toe * math.sin(ph) * (1.0 if st or run else 0.5)  # foot: level, heel down first, toe off last
        R[sd + 'UpLeg'] = qaxis(X, -th); R[sd + 'Leg'] = qaxis(X, kn); R[sd + 'Foot'] = qaxis(X, ft); R[sd + 'ToeBase'] = qaxis(X, -max(0.0, -math.sin(ph)) * toe * 1.2 if st else 0)
        sw = -S * math.sin(ph)                                                      # arm: against its leg
        R[sd + 'Arm'] = qmul(qaxis(X, -sw + (4 if run else 2)), qaxis(Z, sg * (9 if run else 5))); R[sd + 'ForeArm'] = qaxis(X, -(E0 + E1 * max(0.0, -math.sin(ph))))
    # Walking, the hips are where the foot on the ground puts them (see main); running, the body is thrown clear between steps.
    return R, 0.09 * sl * sl if run else 0.0


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('src'); ap.add_argument('dst'); ap.add_argument('--height', type=float, default=1.8, help='the height it will be drawn at (m): only for the pace printed')
    ap.add_argument('--shades', type=float, nargs='*', default=[0.17, 0.38], help='the brightnesses (0–1) at which triangles are sorted into shades')
    ap.add_argument('--keys', type=int, default=32, help='keys in each clip')
    ap.add_argument('--kmeans', type=int, default=0, help='sort the triangles into this many shades by colour (k-means) instead of by brightness')
    ap.add_argument('--corners', action='store_true', help="a triangle's colour is the middle one of its three corners' (not the mean with its centre): for a mesh thinned after it was unwrapped, whose triangles may span two patches of the texture")
    ap.add_argument('--stand', action='store_true', help='the file holds the figure in a stride or a pose: stand it up first (legs and forearms straight down, feet flat)')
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
    if len(doc.get('skins', [])) != 1: sys.exit('the file must have exactly one skin')

    def acc(i):
        c = doc['accessors'][i]; bv = doc['bufferViews'][c['bufferView']]; nc = NC[c['type']]; dt = np.dtype(DT[c['componentType']]); st = bv.get('byteStride') or dt.itemsize * nc
        raw = np.frombuffer(blob, np.uint8, (c['count'] - 1) * st + dt.itemsize * nc, bv.get('byteOffset', 0) + c.get('byteOffset', 0))
        out = np.lib.stride_tricks.as_strided(raw, (c['count'], dt.itemsize * nc), (st, 1)).copy().view(dt).reshape(c['count'], nc)
        return out / NORM[c['componentType']] if c.get('normalized') else out

    # ---- the skeleton: the joints and what holds them, with everything above folded into one root
    nodes, skin = doc['nodes'], doc['skins'][0]; N = len(nodes)
    parent = [-1] * N
    for i, n in enumerate(nodes):
        for c in n.get('children', []): parent[c] = i
    keep = set()
    for j in skin['joints']:
        while j >= 0 and j not in keep: keep.add(j); j = parent[j]
    # From the scene's root down, nodes that only wrap the skeleton (not joints, one kept child) are folded into the root.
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
    plain = lambda s: biped(re.sub(r'^mixamorig[:_]?', '', re.sub(r'_\d+$', '', s or '')))
    names = {i: plain(nodes[i].get('name')) for i in sub}
    byname = {}
    for i in sub: byname.setdefault(names[i], i)
    need = ['Hips', 'Spine', 'Head', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot', 'LeftArm', 'LeftForeArm', 'RightArm', 'RightForeArm']
    if [k for k in need if k not in byname]: sys.exit('no joint named ' + ', '.join(k for k in need if k not in byname))

    def rest_world(root):
        W = {}
        for i in sub: W[i] = (W[parent[i]] if i != top else root) @ local(nodes[i])
        return W
    W = rest_world(above); pos = lambda k: W[byname[k]][:3, 3]
    # Turn it to face +z, +x its left, +y up; stand it on y = 0 at x = z = 0 (by its feet's joints).
    left = pos('LeftUpLeg') - pos('RightUpLeg'); up = pos('Head') - pos('Hips'); left /= np.linalg.norm(left); up -= left * (up @ left); up /= np.linalg.norm(up); fwd = np.cross(left, up)
    turn = np.eye(4); turn[:3, :3] = np.array([left, up, fwd]); mid = turn[:3, :3] @ ((pos('LeftUpLeg') + pos('RightUpLeg')) if a.stand else (pos('LeftFoot') + pos('RightFoot'))) / 2; turn[0, 3], turn[2, 3] = -mid[0], -mid[2]
    root = turn @ above
    lin = root[:3, :3]; sc = np.cbrt(np.linalg.det(lin)); rot = lin / sc
    if sc <= 0 or np.abs(rot @ rot.T - np.eye(3)).max() > 1e-4: sys.exit('the nodes above the skeleton shear or mirror it')
    W = rest_world(root); wq = {i: matq(W[i][:3, :3] / np.cbrt(np.linalg.det(W[i][:3, :3]))) for i in sub}; rootq = matq(rot)
    leg = np.linalg.norm(pos('LeftUpLeg') - pos('LeftLeg')) + np.linalg.norm(pos('LeftLeg') - pos('LeftFoot'))

    # Arms from the bind pose to the sides: the turn taking shoulder→elbow to straight down (a little out from the body).
    # `--stand`: the legs and forearms too, and the feet set down (see the head of the file). A joint's fix is the turn, seen
    # through the fixes above it, that takes its bone (already turned by them) to where it should point.
    fix, G, aim = {}, {}, {}
    for sd, sg in (('Left', 1), ('Right', -1)):
        aim[byname[sd + 'Arm']] = (pos(sd + 'ForeArm') - pos(sd + 'Arm'), [0, -1, 0])
    if a.stand:
        has = lambda *ks: all(k in byname for k in ks); pitch = lambda d: math.atan2(-d[1], math.hypot(d[0], d[2]))
        flat = min([pitch(pos(sd + 'ToeBase') - pos(sd + 'Foot')) for sd in ('Left', 'Right') if has(sd + 'ToeBase')], default=0.0)  # the foot that is down shows how a foot stands
        for sd in ('Left', 'Right'):
            aim[byname[sd + 'UpLeg']] = (pos(sd + 'Leg') - pos(sd + 'UpLeg'), [0, -1, 0]); aim[byname[sd + 'Leg']] = (pos(sd + 'Foot') - pos(sd + 'Leg'), [0, -1, 0])
            if has(sd + 'Hand'): aim[byname[sd + 'ForeArm']] = (pos(sd + 'Hand') - pos(sd + 'ForeArm'), [0, -1, 0])
            if has(sd + 'ToeBase'): aim[byname[sd + 'Foot']] = (pos(sd + 'ToeBase') - pos(sd + 'Foot'), [0, -math.sin(flat), math.cos(flat)])
            if has(sd + 'ToeBase', sd + 'Toe_End'): aim[byname[sd + 'ToeBase']] = (pos(sd + 'Toe_End') - pos(sd + 'ToeBase'), [0, 0, 1])
    for i in sub:
        gp = G[parent[i]] if i != top else ID
        if i in aim: fix[i] = qmul(qmul(qconj(gp), qbetween(qmat(gp) @ aim[i][0], aim[i][1])), gp)
        G[i] = qmul(gp, fix.get(i, ID))
    pq = lambda i: wq[parent[i]] if i != top else rootq
    def local_rot(i, R):  # the joint's rotation in its parent's frame, for a turn R in the figure's axes (see the head of the file)
        gp = G[parent[i]] if i != top else ID; e = qmul(qmul(qconj(gp), R), qmul(gp, fix.get(i, ID)))
        q = qmul(qmul(qconj(pq(i)), e), wq[i]); return q / np.linalg.norm(q)
    # Fingers a little closed (the bind pose holds them flat): towards the palm, which faces the body once the arm hangs.
    curl = {byname[k]: qaxis(Z, (-1 if k.startswith('Left') else 1) * (12 if k[-1] == '1' else 20)) for k in byname if re.search(r'Hand(Index|Middle|Ring|Pinky)[123]$', k)}

    # ---- the geometry: every triangle with its texture's colour, sorted into shades
    images = []
    for im in doc.get('images', []):
        bv = doc['bufferViews'][im['bufferView']]; images.append(np.asarray(Image.open(io.BytesIO(blob[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']])).convert('RGB'), float) / 255)
    lin2s = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(np.maximum(c, 1e-9), 1 / 2.4) - 0.055)
    s2lin = lambda c: np.where(c <= 0.04045, c / 12.92, np.power((c + 0.055) / 1.055, 2.4))
    ibm = acc(skin['inverseBindMatrices']).astype(float).reshape(-1, 4, 4).transpose(0, 2, 1) if 'inverseBindMatrices' in skin else np.tile(np.eye(4), (len(skin['joints']), 1, 1))
    bone = np.array([W[j] @ ibm[k] for k, j in enumerate(skin['joints'])]); ground, top_y = 1e30, -1e30
    parts = {}  # shade → lists of (positions, normals, joints, weights, triangle colours) per triangle corner
    kparts = []; geo = []
    for n in nodes:
        if 'mesh' not in n or 'skin' not in n: continue
        mesh = doc['meshes'][n['mesh']]
        for pr in mesh['primitives']:
            at = pr['attributes']
            if pr.get('mode', 4) != 4 or 'JOINTS_0' not in at: continue
            P, Jn, Wt = acc(at['POSITION']).astype(float), acc(at['JOINTS_0']).astype(np.int64), acc(at['WEIGHTS_0']).astype(float)
            geo.append((P, Jn, Wt)); ys = sum(Wt[:, k] * (np.einsum('nj,nj->n', bone[Jn[:, k]][:, 1, :3], P) + bone[Jn[:, k]][:, 1, 3]) for k in range(Jn.shape[1])); ground, top_y = min(ground, ys.min()), max(top_y, ys.max())
            Nn = acc(at['NORMAL']).astype(float) if 'NORMAL' in at else np.zeros_like(P); ix = acc(pr['indices']).ravel().astype(np.int64) if 'indices' in pr else np.arange(len(P))
            mat = (doc.get('materials') or [{}])[pr.get('material', 0)]; pbr = mat.get('pbrMetallicRoughness', {}); base = lin2s(np.array(pbr.get('baseColorFactor', [1, 1, 1, 1])[:3], float))
            tx = pbr.get('baseColorTexture')
            if tx and 'TEXCOORD_0' in at:
                im = images[doc['textures'][tx['index']]['source']]; uv = acc(at['TEXCOORD_0']).astype(float); h, w = im.shape[:2]
                uvt = np.concatenate([uv[ix].reshape(-1, 3, 2), uv[ix].reshape(-1, 3, 2).mean(1, keepdims=True)], 1)  # the corners and the middle
                smp = im[(np.mod(uvt[..., 1], 1) * (h - 1)).astype(int), (np.mod(uvt[..., 0], 1) * (w - 1)).astype(int)]
                col = (np.median(smp[:, :3], 1) if a.corners else smp.mean(1)) * base
            else: col = np.tile(base, (len(ix) // 3, 1))
            label = mesh.get('name', '') + ' ' + mat.get('name', '')
            if a.kmeans: kparts.append((P, Nn, Jn, Wt, ix, col)); continue
            shade = np.full(len(col), -1) if re.search(r'visor|lens', label, re.I) else np.digitize(col @ [0.2126, 0.7152, 0.0722], a.shades)
            for s in np.unique(shade):
                sel = np.repeat(shade == s, 3); k = ix[sel]; parts.setdefault(int(s), []).append((P[k], Nn[k], Jn[k], Wt[k], np.repeat(col[shade == s], 3, 0)))
    if a.kmeans:  # by colour: k-means over every triangle's colour, weighted by its area; shades numbered dark to light
        allc = np.concatenate([c for *_, c in kparts]); area = np.concatenate([np.linalg.norm(np.cross(*(lambda t: (t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]))(p[ix].reshape(-1, 3, 3))), axis=1) for p, _, _, _, ix, _ in kparts])
        lab, cen = kmeans(allc, np.maximum(area, 1e-12), a.kmeans); rank = np.argsort(np.argsort(cen @ [0.2126, 0.7152, 0.0722])); off = 0
        for P, Nn, Jn, Wt, ix, col in kparts:
            ln = rank[lab[off:off + len(col)]]; off += len(col)
            for s in np.unique(ln):
                sel = np.repeat(ln == s, 3); k = ix[sel]; parts.setdefault(int(s), []).append((P[k], Nn[k], Jn[k], Wt[k], np.repeat(col[ln == s], 3, 0)))

    # ---- the clips. The hips are set, key by key, at the height that puts the lower foot on the ground: each foot touches
    # at its heel, its ball and its toe (points on the ground in the rest pose, carried by the foot and toe joints).
    hips = byname['Hips']; hp_inv = np.linalg.inv((W[parent[hips]] if hips != top else root)[:3, :3]); hips_t = np.array(nodes[hips].get('translation', [0, 0, 0]), float)
    touch = []
    if a.stand:  # the figure as it stands (the fixes alone), and each sole's height there: the lowest of the vertices its foot carries
        Ws = {}
        for i in sub:
            m = local(nodes[i])
            if i in fix: m[:3, :3] = qmat(local_rot(i, ID)) * np.cbrt(np.linalg.det(m[:3, :3]))
            Ws[i] = (Ws[parent[i]] if i != top else root) @ m
        sbone = np.array([Ws[j] @ ibm[k] for k, j in enumerate(skin['joints'])]); at = {j: k for k, j in enumerate(skin['joints'])}; sole = {}
        for sd in ('Left', 'Right'):
            mine = [at[byname[k]] for k in (sd + 'Foot', sd + 'ToeBase', sd + 'Toe_End') if k in byname and byname[k] in at]; lo = 1e30
            for P, Jn, Wt in geo:
                sel = np.isin(Jn[np.arange(len(P)), Wt.argmax(1)], mine)
                if sel.any(): lo = min(lo, sum(Wt[sel, k] * (np.einsum('nj,nj->n', sbone[Jn[sel, k]][:, 1, :3], P[sel]) + sbone[Jn[sel, k]][:, 1, 3]) for k in range(Jn.shape[1])).min())
            sole[sd] = lo
        print('  standing: soles at %.4f (left) and %.4f (right); the rest pose stands on %.4f' % (sole['Left'], sole['Right'], ground))
        stood, Wt_ = (lambda k: Ws[byname[k]][:3, 3]), Ws; ground = min(sole.values())
    else: stood, Wt_, sole = pos, W, {'Left': ground, 'Right': ground}
    for sd in ('Left', 'Right'):
        pos, pos_, g = stood, pos, sole[sd]
        an, ball = pos(sd + 'Foot'), pos(sd + 'ToeBase') if sd + 'ToeBase' in byname else pos(sd + 'Foot') + [0, 0, 0.12 * leg]; tip = pos(sd + 'Toe_End') if sd + 'Toe_End' in byname else ball + (ball - an) * [0, 0, 0.5]
        for joint, pt in ((sd + 'Foot', [an[0], g, an[2] - 0.3 * (ball[2] - an[2])]), (sd + 'Foot', [ball[0], g, ball[2]]), (sd + 'ToeBase' if sd + 'ToeBase' in byname else sd + 'Foot', [tip[0], g, tip[2]])):
            touch.append((byname[joint], np.linalg.inv(Wt_[byname[joint]]) @ np.array([*pt, 1.0])))
        pos = pos_
    feet = sorted({i for i, _ in touch}); chain = []
    for i in feet:
        while i != top and i not in chain: chain.append(i); i = parent[i]
    chain = [i for i in sub if i in chain or i == top]
    def lowest(q):  # how far above the ground the lowest touching point is, with these local rotations (hips where they rest)
        Wp = {}
        for i in chain:
            m = local(nodes[i]); sc_ = np.cbrt(np.linalg.det(m[:3, :3]))
            if i in q: m[:3, :3] = qmat(q[i]) * sc_
            Wp[i] = (Wp[parent[i]] if i != top else root) @ m
        return min((Wp[i] @ pt)[1] for i, pt in touch) - ground
    clips = []
    for cname, kind, dur in (('Idle', 'idle', 4.0), ('Walk', 'walk', 1.0), ('Run', 'run', 0.66)):
        times = np.linspace(0, dur, a.keys + 1); rots = {}; tr = []
        for t in times:
            R, lift = gait(kind, (t / dur) % 1.0, leg); q = {}
            for k, i in byname.items():
                if k in R or i in fix or i in curl: q[i] = local_rot(i, qmul(R.get(k, ID), curl.get(i, ID)) if i in curl else R.get(k, ID))
            for i, v in q.items(): rots.setdefault(i, []).append(v)
            tr.append(hips_t + hp_inv @ np.array([0, lift * leg - lowest(q), 0]))
        for i, v in rots.items():  # the same rotation, key to key, on the same side of the sphere
            for k in range(1, len(v)):
                if v[k] @ v[k - 1] < 0: v[k] = -v[k]
        clips.append((cname, times, rots, np.array(tr)))
    stride = 4 * leg * math.sin(math.radians(25))

    out = bytearray(); views, accs, prims, mats = [], [], [], []
    small = len(skin['joints']) <= 256
    def put(arr, comp, typ, target=None, minmax=False, norm=False):
        raw = np.ascontiguousarray(arr, DT[comp]).tobytes()
        while len(out) % 4: out.append(0)
        views.append({'buffer': 0, 'byteOffset': len(out), 'byteLength': len(raw), **({'target': target} if target else {})}); out.extend(raw)
        accs.append({'bufferView': len(views) - 1, 'componentType': comp, 'count': len(arr), 'type': typ, **({'normalized': True} if norm else {}), **({'min': np.asarray(arr).min(0).tolist(), 'max': np.asarray(arr).max(0).tolist()} if minmax else {})}); return len(accs) - 1
    joint_at = {j: k for k, j in enumerate(skin['joints'])}
    nv = nt = 0
    for s in sorted(parts):
        P, Nn, Jn, Wt, C = (np.concatenate([p[k] for p in parts[s]]) for k in range(5))
        Wt = Wt / np.maximum(Wt.sum(1, keepdims=True), 1e-9); W8 = np.floor(Wt * 255).astype(np.int64); short = 255 - W8.sum(1); W8[np.arange(len(W8)), Wt.argmax(1)] += short  # weights as bytes that still add to one
        key = np.concatenate([P, Nn, Jn, W8], 1).astype(np.float32); _, first, inv = np.unique(key.view([('', key.dtype)] * key.shape[1]), return_index=True, return_inverse=True)  # corners that are the same vertex, once
        mean = C.reshape(-1, 3, 3)[:, 0].mean(0); name = 'visor' if s < 0 else 'shade %d' % s if a.kmeans or len(a.shades) >= 4 else ('black undersuit', 'grey trim', 'white armour', 'white armour light')[min(s, 3)]
        mats.append({'name': name, 'doubleSided': True, 'pbrMetallicRoughness': {'baseColorFactor': [*np.round(s2lin(mean), 4).tolist(), 1], 'metallicFactor': 0, 'roughnessFactor': 0.6}})
        prims.append({'attributes': {'POSITION': put(P[first].astype(np.float32), 5126, 'VEC3', 34962, True), 'NORMAL': put(Nn[first].astype(np.float32), 5126, 'VEC3', 34962),
                                     'JOINTS_0': put(Jn[first], 5121 if small else 5123, 'VEC4', 34962), 'WEIGHTS_0': put(W8[first], 5121, 'VEC4', 34962, norm=True)},
                      'indices': put(inv.ravel().astype(np.uint32), 5125, 'SCALAR', 34963), 'material': len(mats) - 1, 'mode': 4})
        nv += len(first); nt += len(inv) // 3

    # ---- the nodes: the root, the skeleton under it, and one mesh
    order = {old: new + 1 for new, old in enumerate(sub)}
    def trs(m):
        s = np.cbrt(np.linalg.det(m[:3, :3])); return {'translation': m[:3, 3].tolist(), 'rotation': matq(m[:3, :3] / s).tolist(), 'scale': [float(s)] * 3}
    new_nodes = [{'name': 'Root', 'children': [1], **trs(root)}]
    for i in sub:
        n = nodes[i]; m = {'name': names[i] or 'joint'}
        for k in ('translation', 'rotation', 'scale'):
            if k in n: m[k] = n[k]
        ch = [order[c] for c in n.get('children', []) if c in order]
        if ch: m['children'] = ch
        new_nodes.append(m)
    new_nodes.append({'name': 'Body', 'mesh': 0, 'skin': 0})
    new_skin = {'joints': [order[j] for j in skin['joints']], 'inverseBindMatrices': put(ibm.transpose(0, 2, 1).reshape(-1, 16).astype(np.float32), 5126, 'MAT4'), 'skeleton': 1}
    anims = []
    for cname, times, rots, tr in clips:
        ti = put(times.astype(np.float32).reshape(-1, 1), 5126, 'SCALAR', None, True); sm, ch = [], []
        for i, v in rots.items():
            sm.append({'input': ti, 'output': put(np.array(v, np.float32), 5126, 'VEC4'), 'interpolation': 'LINEAR'}); ch.append({'sampler': len(sm) - 1, 'target': {'node': order[i], 'path': 'rotation'}})
        sm.append({'input': ti, 'output': put(tr.astype(np.float32), 5126, 'VEC3'), 'interpolation': 'LINEAR'}); ch.append({'sampler': len(sm) - 1, 'target': {'node': order[hips], 'path': 'translation'}})
        anims.append({'name': cname, 'samplers': sm, 'channels': ch})
    while len(out) % 4: out.append(0)
    src_asset = doc.get('asset', {})
    new = {'asset': {'version': '2.0', 'generator': 'tools/pack-walker.py', **({'extras': src_asset['extras']} if 'extras' in src_asset else {}), **({'copyright': src_asset['copyright']} if 'copyright' in src_asset else {})},
           'scene': 0, 'scenes': [{'nodes': [0, len(new_nodes) - 1]}], 'nodes': new_nodes, 'meshes': [{'name': 'Body', 'primitives': prims}], 'materials': mats, 'skins': [new_skin],
           'animations': anims, 'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': len(out)}]}
    js = json.dumps(new, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
    with open(a.dst, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(js) + 8 + len(out))); f.write(struct.pack('<I4s', len(js), b'JSON')); f.write(js); f.write(struct.pack('<I4s', len(out), b'BIN\0')); f.write(out)
    k = a.height / (top_y - ground)
    print('%s: %d joints, %d vertices, %d triangles in %d shades, %.1f MB' % (a.dst, len(skin['joints']), nv, nt, len(prims), (len(js) + len(out)) / 1e6))
    for m in mats: print('  %-20s %s' % (m['name'], np.round(lin2s(np.array(m['pbrMetallicRoughness']['baseColorFactor'][:3])), 2).tolist()))
    print('  clips: ' + ', '.join('%s (%.2f s)' % (c[0], c[1][-1]) for c in clips))
    print('  drawn %.2f m tall, one turn of its walk covers about %.2f m (pace)' % (a.height, stride * k))


if __name__ == '__main__': main()
