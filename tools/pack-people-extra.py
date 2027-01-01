#!/usr/bin/env python3
"""Adds the walking figures that were given a skeleton here (tools/rig-rigid.py, then tools/pack-walker.py) to the city's people
(library/people.bin and its pictures: tools/pack-people.py, citizens.js), after the seventy who came in packs.

  python3 -I tools/pack-people-extra.py library <rigged.glb> <figures/x.glb> <height m> <lod 0 triangles>[v] [<rigged.glb> …]

  python3 -I tools/pack-people-extra.py library /tmp/denim_rigged.glb figures/denim_woman.glb 1.68 7000v:tools/rigs/denim_woman_picture.jpg \\
      /tmp/male_rigged.glb figures/adult_male.glb 1.8 7000v:tools/rigs/adult_male_picture.jpg  /tmp/skeleton_rigged.glb figures/skeleton.glb 1.75 16000

<rigged.glb> is what rig-rigid.py left (the skin, still with its pictures), thinned with --cell or not; figures/x.glb is what
pack-walker.py made of it, from which only the standing pose is taken (the first key of its Idle), so a figure that came in
mid-stride stands here as it does there. Each is turned to x forward, y up, z right, in metres on the ground; its twenty-one joints
are folded into the people's twelve bones (see pack-people.py), a vertex keeping its two strongest; its pictures are set side by
side in one 512 × 512 cell (a figure with none is given its plain colour); it is thinned to three levels of detail; and its face
is drawn for the conversation card. A `v` after the triangles is for a figure whose picture is cut into more pieces than a
thinned mesh can keep (a generated one, a patch to a triangle): it is painted afresh as it is seen from the front, the back and each
side, the four set side by side in the cell, and every triangle is given the view that faces it and sees it. `v:<picture>` takes
the cell from a picture instead (the four views as this tool lays them out, drawn over by hand or otherwise: tools/rigs/denim_woman_picture.jpg). BASE people are kept as they are, and whatever followed them is replaced, so it can be run again.

  python3 -I tools/pack-people-extra.py library --repaint 17:tools/rigs/people_17_mechanic_picture.jpg 26:… 44:… 47:… 60:… 63:…

--repaint gives one of the seventy a picture of those four views in place of the pieces it came with (4.13: the six who are played in
Pigeon City): its triangles, at every level, are given the views as above, a vertex that two views share becoming two, and its face is
drawn again. The views are laid out from its own mesh, so a picture drawn over what this made of it (the cell as it was, painted so)
fits. Run it after the figures are added, and on people not yet repainted.
Needs numpy and Pillow."""
import importlib.util, io, json, struct, sys
from pathlib import Path
import numpy as np
from PIL import Image

BASE = 70
spec = importlib.util.spec_from_file_location('pack_people', Path(__file__).with_name('pack-people.py')); PP = importlib.util.module_from_spec(spec); spec.loader.exec_module(PP)
CELL, ACROSS, SHEET, FACE = PP.CELL, PP.ACROSS, PP.SHEET, PP.FACE
DT = {5120: 'i1', 5121: 'u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}; NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
# The people's bones: 0 body, 1 head, 2 3 right upper arm and forearm, 4 5 left, 6 7 8 right thigh, shin and foot, 9 10 11 left.
BONE = {'Hips': 0, 'Spine': 0, 'Spine1': 0, 'Neck': 0, 'Head': 1, 'RightArm': 2, 'RightForeArm': 3, 'RightHand': 3, 'LeftArm': 4, 'LeftForeArm': 5, 'LeftHand': 5,
        'RightUpLeg': 6, 'RightLeg': 7, 'RightFoot': 8, 'RightToeBase': 8, 'RightToe_End': 8, 'LeftUpLeg': 9, 'LeftLeg': 10, 'LeftFoot': 11, 'LeftToeBase': 11, 'LeftToe_End': 11}


class Glb:
    def __init__(self, src):
        b = Path(src).read_bytes(); n, = struct.unpack('<I', b[12:16]); self.j = json.loads(b[20:20 + n]); self.B = b[28 + n:]

    def acc(self, i):
        c = self.j['accessors'][i]; v = self.j['bufferViews'][c['bufferView']]; nc = NC[c['type']]; dt = np.dtype(DT[c['componentType']]); st = v.get('byteStride') or dt.itemsize * nc
        raw = np.frombuffer(self.B, 'u1', (c['count'] - 1) * st + dt.itemsize * nc, v.get('byteOffset', 0) + c.get('byteOffset', 0))
        return raw[np.arange(c['count'])[:, None] * st + np.arange(dt.itemsize * nc)].copy().view(dt).reshape(c['count'], nc)

    def image(self, i):
        v = self.j['bufferViews'][self.j['images'][i]['bufferView']]; o = v.get('byteOffset', 0); return Image.open(io.BytesIO(self.B[o:o + v['byteLength']])).convert('RGB')


def qmat(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def standing(fig):
    """Each joint's place in the world (4 × 4, by name) in the first key of the figure's Idle."""
    N = fig.j['nodes']; T = [dict(t=n.get('translation', [0, 0, 0]), r=n.get('rotation', [0, 0, 0, 1]), s=n.get('scale', [1, 1, 1])) for n in N]
    idle = next(a for a in fig.j['animations'] if a['name'] == 'Idle')
    for ch in idle['channels']: T[ch['target']['node']][ch['target']['path'][0]] = fig.acc(idle['samplers'][ch['sampler']]['output'])[0].astype(float)
    W = {}
    def walk(i, M):
        L = np.eye(4); L[:3, :3] = qmat(T[i]['r']) * np.array(T[i]['s'], float); L[:3, 3] = T[i]['t']; M = M @ L; W[N[i].get('name')] = M
        for c in N[i].get('children', []): walk(c, M)
    for r in fig.j['scenes'][0]['nodes']: walk(r, np.eye(4))
    return W


def cells(mats):
    """Where each material's picture goes in the cell: [x, y, w, h], the ones that cover most of the figure given most of it."""
    order = sorted(mats, key=lambda m: -mats[m]); n = len(order)
    if n == 1: return {order[0]: (0, 0, CELL, CELL)}
    big = [(0, 0, 256, 256), (256, 0, 256, 256), (0, 256, 256, 256), (256, 256, 256, 128), (256, 384, 128, 128)] + [(384 + 64 * (i % 2), 384 + 64 * (i // 2), 64, 64) for i in range(4)]
    if n > len(big): sys.exit('more pictures than the cell has places for')
    return {m: big[i] for i, m in enumerate(order)}


def thin(P, key, F, cell):
    """Vertices that fall in one cell of a grid (and are alike in `key`) made one; which they are, the triangles left, and where each
    now is: the middle of all that fell in its cell, whatever their key, so that the two sides of a seam in the picture stay together."""
    g = np.floor(P / cell).astype(np.int64); k = np.concatenate([g, key], 1); _, first, inv = np.unique(k, axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
    _, ci = np.unique(g, axis=0, return_inverse=True); ci = ci.ravel(); mean = np.stack([np.bincount(ci, P[:, c]) for c in range(3)], 1) / np.bincount(ci)[:, None]
    t = inv[F]; c = ci[first][t]; t = t[(c[:, 0] != c[:, 1]) & (c[:, 1] != c[:, 2]) & (c[:, 0] != c[:, 2])]; _, u = np.unique(np.sort(ci[first][t], 1), axis=0, return_index=True); return first, t[np.sort(u)], mean[ci[first]]


def thin_to(P, key, F, goal):
    """thin() with the cell that leaves about `goal` triangles (no fewer)."""
    lo, hi = 1e-4, .2
    for _ in range(26):
        mid = (lo * hi) ** .5; n = len(thin(P, key, F, mid)[1]); lo, hi = (mid, hi) if n > goal else (lo, mid)
    return thin(P, key, F, lo)


VIEWS = [(0, 1, 2, 1), (0, -1, 2, -1), (2, 1, 0, -1), (2, -1, 0, 1)]  # the axis looked along and from which side; the axis across the picture and its sense
def views(P, Nn, UV, F, pics, H):
    """The figure painted from the front, the back, the right and the left, side by side in one cell. → the cell, and for each view
    where it is (x0, the middle across it, pixels a metre) and how far off the nearest surface is at each pixel."""
    bar = [(a / 6, b / 6, 1 - a / 6 - b / 6) for a in range(7) for b in range(7 - a)]
    S = np.concatenate([P[F[:, 0]] * a + P[F[:, 1]] * b + P[F[:, 2]] * c for a, b, c in bar]); T = np.concatenate([UV[F[:, 0]] * a + UV[F[:, 1]] * b + UV[F[:, 2]] * c for a, b, c in bar])
    C = np.zeros((len(S), 3)); n = 0
    for count, im in pics:  # the triangles come material by material: (how many, its picture or its plain colour)
        m = np.tile(np.arange(len(F)), len(bar)); m = (m >= n) & (m < n + count); n += count
        if isinstance(im, tuple): C[m] = im; continue
        px = np.asarray(im, float); t = T[m] % 1; C[m] = px[(t[:, 1] * px.shape[0]).astype(int).clip(0, px.shape[0] - 1), (t[:, 0] * px.shape[1]).astype(int).clip(0, px.shape[1] - 1)]
    fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); fn = np.tile(fn / (np.linalg.norm(fn, axis=1, keepdims=True) + 1e-12), (len(bar), 1))
    wide = [np.abs(P[:, 2]).max() * 2.04, np.abs(P[:, 0]).max() * 2.04]; k = min(CELL / (H * 1.01), CELL / (2 * wide[0] + 2 * wide[1])); w = [int(wide[0] * k), int(wide[1] * k)]
    cell = np.zeros((CELL, CELL, 3)); mean = C.mean(0); out = []; x0 = 0
    for ax, sg, ac, su in VIEWS:
        ww = w[0] if ax == 0 else w[1]; m = fn[:, ax] * sg > .05; q = S[m]; u = np.clip((ww / 2 + q[:, ac] * su * k).astype(int), 0, ww - 1); v = np.clip((CELL - 1 - q[:, 1] * k).astype(int), 0, CELL - 1)
        o = np.argsort(q[:, ax] * sg); Z = np.full((CELL, ww), -9.); Z[v[o], u[o]] = q[o, ax] * sg; img = np.zeros((CELL, ww, 3)); got = np.zeros((CELL, ww), bool); img[v[o], u[o]] = C[m][o]; got[v[o], u[o]] = True
        for _ in range(24):  # what no surface covers takes its neighbours' colour, so nothing beside an edge is the ground's
            if got.all(): break
            acc = np.zeros_like(img); n = np.zeros(got.shape)
            for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)): acc += np.roll(img * got[..., None], (dy, dx), (0, 1)); n += np.roll(got, (dy, dx), (0, 1))
            new = ~got & (n > 0); img[new] = acc[new] / n[new, None]; got |= new
        img[~got] = mean; cell[:, x0:x0 + ww] = img; out.append((x0, ww, k, Z)); x0 += ww
    cell[:, x0:] = mean; return Image.fromarray(cell.clip(0, 255).astype('uint8')), out


def seen(P, Nn, T, V, head=None):
    """For each triangle, the view to take its colours from (the one it faces most that sees it; the head's from the front or
    the back wherever they see it at all, a face being drawn to be seen from the front), and its corners' places in the cell."""
    fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); fn /= np.linalg.norm(fn, axis=1, keepdims=True) + 1e-12; fn = np.where((fn * Nn[T].sum(1)).sum(1, keepdims=True) < 0, -fn, fn); c = P[T].mean(1); score = np.zeros((len(T), 4))
    for i, ((ax, sg, ac, su), (x0, ww, k, Z)) in enumerate(zip(VIEWS, V)):
        u = np.clip((ww / 2 + c[:, ac] * su * k).astype(int), 0, ww - 1); v = np.clip((CELL - 1 - c[:, 1] * k).astype(int), 0, CELL - 1)
        score[:, i] = fn[:, ax] * sg * (np.where(head[T[:, 0]], 2.6, 1.15) if ax == 0 else 1) - 2 * (Z[v, u] - c[:, ax] * sg > .025)
    pick = score.argmax(1); uv = np.zeros((len(T), 3, 2))
    for i, ((ax, sg, ac, su), (x0, ww, k, Z)) in enumerate(zip(VIEWS, V)):
        m = pick == i; q = P[T[m]]; uv[m, :, 0] = (x0 + np.clip(ww / 2 + q[:, :, ac] * su * k, .5, ww - .5)) / CELL; uv[m, :, 1] = np.clip(CELL - .5 - q[:, :, 1] * k, .5, CELL - .5) / CELL
    return pick, uv


def one(rigged, figure, height, goal):
    goal, _, given = goal.partition(':'); paint = goal.endswith('v'); goal = int(goal.rstrip('v'))
    R, G = Glb(rigged), Glb(figure); N = R.j['nodes']; skin = R.j['skins'][0]; names = [N[i]['name'] for i in skin['joints']]
    ibm = R.acc(skin['inverseBindMatrices']).astype(float).reshape(-1, 4, 4).transpose(0, 2, 1); W = standing(G); bone = np.array([W[n] @ ibm[k] for k, n in enumerate(names)])
    mesh = next(n for n in N if 'mesh' in n); prims = R.j['meshes'][mesh['mesh']]['primitives']; area = {}; parts = []
    for p in prims:
        A = p['attributes']; P0 = R.acc(A['POSITION']).astype(float); N0 = R.acc(A['NORMAL']).astype(float); J = R.acc(A['JOINTS_0']).astype(int); Wt = R.acc(A['WEIGHTS_0']).astype(float); Wt /= Wt.sum(1, keepdims=True)
        P = sum(Wt[:, k, None] * (np.einsum('nij,nj->ni', bone[J[:, k]][:, :3, :3], P0) + bone[J[:, k]][:, :3, 3]) for k in range(4)); Nn = sum(Wt[:, k, None] * np.einsum('nij,nj->ni', bone[J[:, k]][:, :3, :3], N0) for k in range(4))
        w12 = np.zeros((len(P), 12))
        for k in range(4): np.add.at(w12, (np.arange(len(P)), np.array([BONE[names[j]] for j in J[:, k]])), Wt[:, k])
        F = R.acc(p['indices']).reshape(-1, 3).astype(int); m = p['material']; t = P[F]; area[m] = area.get(m, 0) + np.linalg.norm(np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]), axis=1).sum()
        parts.append((P, Nn, R.acc(A['TEXCOORD_0']).astype(float), w12, F, m))
    # the picture: every material's, side by side; a material with none is its plain colour
    where = cells(area); im = Image.new('RGB', (CELL, CELL)); s2 = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - .055)
    for m, (x, y, w, h) in where.items():
        pbr = R.j['materials'][m].get('pbrMetallicRoughness', {}); base = np.array(pbr.get('baseColorFactor', [1, 1, 1, 1])[:3])
        if 'baseColorTexture' in pbr: im.paste(R.image(R.j['textures'][pbr['baseColorTexture']['index']]['source']).resize((w, h), Image.LANCZOS), (x, y))
        else: im.paste(tuple(int(v) for v in np.round(s2(base) * 255)), (x, y, x + w, y + h))
    P = np.vstack([p[0] for p in parts]); Nn = np.vstack([p[1] for p in parts]); w12 = np.vstack([p[3] for p in parts]); base = np.cumsum([0] + [len(p[0]) for p in parts]); F = np.vstack([p[4] + b for p, b in zip(parts, base)])
    UV = np.vstack([(np.clip(p[2] % 1 if (p[2].min() < 0 or p[2].max() > 1) else p[2], .004, .996) * where[p[5]][2:] + where[p[5]][:2]) / CELL if 'baseColorTexture' in R.j['materials'][p[5]].get('pbrMetallicRoughness', {})
                    else np.tile((np.array(where[p[5]][:2]) + np.array(where[p[5]][2:]) / 2) / CELL, (len(p[0]), 1)) for p in parts])
    # the figure's axes (+z forward, +x its left) to the people's (x forward, z right), metres, on the ground, the hips over the middle
    k = height / (P[:, 1].max() - P[:, 1].min()); ground = P[:, 1].min(); mid = (W['LeftUpLeg'][:3, 3] + W['RightUpLeg'][:3, 3]) / 2
    to = lambda V, at=True: np.column_stack([V[:, 2] - (mid[2] if at else 0), V[:, 1] - (ground if at else 0), -(V[:, 0] - (mid[0] if at else 0))]) * (k if at else 1)
    P = to(P); Nn = to(Nn, False); Nn /= np.linalg.norm(Nn, axis=1, keepdims=True) + 1e-9
    at = lambda *ns: to(np.array([W[n][:3, 3] for n in ns])).mean(0); both = lambda n: at('Left' + n, 'Right' + n)
    J = {'height': float(P[:, 1].max()), 'hip': both('UpLeg')[:2], 'knee': both('Leg')[:2], 'ankle': both('Foot')[:2], 'neck': at('Neck')[:2] if 'Neck' in W else at('Head')[:2], 'shoulder': both('Arm')[:2], 'elbow': both('ForeArm')[:2],
         'wide': float(abs(to(np.array([W['RightArm'][:3, 3]]))[0, 2] - to(np.array([W['LeftArm'][:3, 3]]))[0, 2]) / 2)}
    J = {n: [float(x) + 0. for x in v] if not isinstance(v, float) else v for n, v in J.items()}
    # a leg stood perfectly straight leaves citizens.js's leg() nothing to bend (the knee flies up): the knee a little before the line from hip to ankle
    line = (J['hip'][0] + J['ankle'][0]) / 2
    if abs(J['knee'][0] - line) < .004: J['knee'][0] = line + .005; J['ankle'][0] -= .005
    # two bones a vertex: its strongest, and the next with its share
    o = np.argsort(-w12, 1); A = o[:, 0]; B = o[:, 1]; wa = w12[np.arange(len(P)), A]; wb = w12[np.arange(len(P)), B]; W2 = np.where(wb > .004, wb / (wa + wb), 0); B = np.where(W2 > 0, B, A)
    c = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); turn = (c * Nn[F].sum(1)).sum(1) < 0; F[turn] = F[turn][:, [0, 2, 1]]
    if paint:  # painted afresh from four sides: the mesh is then thinned as one skin, and each level's triangles take their views
        pbr = lambda m: R.j['materials'][m].get('pbrMetallicRoughness', {}); raw = np.vstack([p[2] for p in parts])
        pics = [(len(p[4]), R.image(R.j['textures'][pbr(p[5])['baseColorTexture']['index']]['source']) if 'baseColorTexture' in pbr(p[5]) else tuple(s2(np.array(pbr(p[5]).get('baseColorFactor', [1, 1, 1, 1])[:3])) * 255)) for p in parts]
        im, V = views(P, Nn, raw, F, pics, J['height'])
        if given: im = Image.open(given).convert('RGB').resize((CELL, CELL), Image.LANCZOS)
        first, T, p0 = thin_to(P, np.column_stack([A]).astype(np.int64), F, goal * 3); n0, a0, b0, w0 = Nn[first], A[first], B[first], W2[first]; levels = []; T0 = T
        for g in (goal, 460, 150):
            T0 = PP.simplify(p0, T0, None, g); pick, uv = seen(p0, n0, T0, V, a0 == 1); key = np.column_stack([T0.ravel(), np.repeat(pick, 3)]); _, f1, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); src = T0.ravel()[f1]
            v = np.zeros(len(f1), dtype=[('p', '<i2', 3), ('n', 'i1', 3), ('b', 'u1'), ('uv', '<u2', 2), ('w', 'u1'), ('x', 'u1')]); assert len(f1) < 65536
            v['p'] = np.round(p0[src] * 1000); v['n'] = np.round(n0[src] * 127); v['b'] = a0[src] * 16 + b0[src]; v['uv'] = np.round(uv.reshape(-1, 2)[f1] * 65535); v['w'] = np.round(w0[src] * 255); levels.append((v, inv.reshape(-1, 3)))
            if g == goal: fp, fn_, fuv, ft = p0[src], n0[src], uv.reshape(-1, 2)[f1], inv.reshape(-1, 3)
        return Path(figure).stem, J, levels, im, PP.face(fp, fn_, fuv, ft, im, J['height'], min(J['height'], 2.1))
    # the levels: thinned on a grid (vertices of different bones, or of different places in the picture, are kept apart), then edge by edge
    key = np.column_stack([A, np.floor(UV * 96)]).astype(np.int64); levels = []
    first, T, p0 = thin_to(P, key, F, goal * (1 if goal > 9000 else 3)); sub = lambda a: a[first]
    _, n0, uv0, a0, b0, w0 = sub(P), sub(Nn), sub(UV), sub(A), sub(B), sub(W2)
    def level(Tg, p0=p0):
        used = np.unique(Tg); v = np.zeros(len(used), dtype=[('p', '<i2', 3), ('n', 'i1', 3), ('b', 'u1'), ('uv', '<u2', 2), ('w', 'u1'), ('x', 'u1')]); assert len(used) < 65536 and v.dtype.itemsize == 16
        v['p'] = np.round(p0[used] * 1000); v['n'] = np.round(n0[used] * 127); v['b'] = a0[used] * 16 + b0[used]; v['uv'] = np.round(np.clip(uv0[used], 0, 1) * 65535); v['w'] = np.round(w0[used] * 255); return v, np.searchsorted(used, Tg)
    if goal > 9000:  # made of many small pieces (bones): the grid alone, coarser each time
        levels.append(level(T))
        for g in (1800, 600): f2, T2, p2 = thin_to(p0, np.column_stack([a0]).astype(np.int64), T, g); q = p0.copy(); q[f2] = p2; levels.append(level(f2[T2], q))
    else:
        T0 = PP.simplify(p0, T, uv0, goal); levels.append(level(T0))
        for g in (460, 150): levels.append(level(PP.simplify(p0, T0, uv0, g)))
    face = PP.face(p0, n0, uv0, T if goal > 9000 else T0, im, J['height'], min(J['height'], 2.1))
    return Path(figure).stem, J, levels, im, face


VTX = [('p', '<i2', 3), ('n', 'i1', 3), ('b', 'u1'), ('uv', '<u2', 2), ('w', 'u1'), ('x', 'u1')]
def repaint(lib, pairs):
    lib = Path(lib); b = (lib / 'people.bin').read_bytes(); n, = struct.unpack('<I', b[:4]); H = json.loads(b[4:4 + n]); at = 4 + n; cells = {}; faces = {}
    L = [[(np.frombuffer(b, VTX, l['verts'], at + l['at']).copy(), np.frombuffer(b, '<u2', l['tris'] * 3, at + l['at'] + l['verts'] * 16).reshape(-1, 3).astype(int)) for l in p['lods']] for p in H['people']]
    for pair in pairs:
        k, pic = pair.split(':'); k = int(k); p = H['people'][k]; v, G = L[k][0]; P = v['p'] / 1000.; T = np.concatenate([P[G], (v['uv'] / 65535.)[G]], 2); top = float(P[:, 1].max())
        for _ in range(3):  # split three times, so that every pixel of a view is covered by what is nearest
            a_, b_, c_ = T[:, 0], T[:, 1], T[:, 2]; ab, bc, ca = (a_ + b_) / 2, (b_ + c_) / 2, (c_ + a_) / 2; T = np.concatenate([np.stack(t, 1) for t in ((a_, ab, ca), (ab, b_, bc), (ca, bc, c_), (ab, bc, ca))])
        V2 = T.reshape(-1, 5); F2 = np.arange(len(V2)).reshape(-1, 3); q = k % SHEET; old = Image.open(lib / f'people_{k // SHEET}.jpg').crop((q % ACROSS * CELL, q // ACROSS * CELL, q % ACROSS * CELL + CELL, q // ACROSS * CELL + CELL))
        _, V = views(V2[:, :3], None, V2[:, 3:], F2, [(len(F2), old)], top); im = Image.open(pic).convert('RGB').resize((CELL, CELL), Image.LANCZOS); cells[k] = im
        for i, (v, G) in enumerate(L[k]):
            P = v['p'] / 1000.; N = v['n'] / 127.; bone = np.where(v['w'] > 127, v['b'] % 16, v['b'] // 16); pick, uv = seen(P, N, G, V, bone == 1)
            _, f1, inv = np.unique(np.column_stack([G.ravel(), np.repeat(pick, 3)]), axis=0, return_index=True, return_inverse=True); w = v[G.ravel()[f1]].copy(); w['uv'] = np.round(uv.reshape(-1, 2)[f1] * 65535); assert len(w) < 65536
            L[k][i] = (w, inv.reshape(-1, 3))
            if not i: faces[k] = PP.face(w['p'] / 1000., w['n'] / 127., w['uv'] / 65535., inv.reshape(-1, 3), im, p['height'], min(p['height'], 2.1))
        print(k, p['name'], [(len(v), len(G)) for v, G in L[k]], flush=True)
    blob = bytearray()
    for p, lods in zip(H['people'], L):
        for l, (v, G) in zip(p['lods'], lods): l.update(at=len(blob), verts=len(v), tris=len(G)); blob += v.tobytes() + G.astype('<u2').tobytes(); blob += b'\0' * (-len(blob) % 4)
    h = json.dumps(H, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4); (lib / 'people.bin').write_bytes(struct.pack('<I', len(h)) + h + bytes(blob))
    for s in {k // SHEET for k in cells}:
        f = lib / f'people_{s}.jpg'; im = Image.open(f).convert('RGB')
        for k, c in cells.items():
            if k // SHEET == s: im.paste(c, (k % SHEET % ACROSS * CELL, k % SHEET // ACROSS * CELL))
        im.save(f, quality=82, optimize=True)
    im = Image.open(lib / 'people_f.jpg').convert('RGB')
    for k, c in faces.items(): im.paste(c, (k % 10 * FACE, k // 10 * FACE))
    im.save(lib / 'people_f.jpg', quality=86, optimize=True)


def main(lib, *a):
    if a and a[0] == '--repaint': return repaint(lib, a[1:])
    lib = Path(lib); b = (lib / 'people.bin').read_bytes(); n, = struct.unpack('<I', b[:4]); H = json.loads(b[4:4 + n]); blob = bytearray(b[4 + n:])
    if len(H['people']) > BASE: del blob[H['people'][BASE]['lods'][0]['at']:]; H['people'] = H['people'][:BASE]
    pics, faces = [], []
    for i in range(0, len(a), 4):
        name, J, levels, im, face = one(a[i], a[i + 1], float(a[i + 2]), a[i + 3]); lods = []
        for v, G in levels:
            lods.append({'at': len(blob), 'verts': len(v), 'tris': len(G)}); blob += v.tobytes() + G.astype('<u2').tobytes(); blob += b'\0' * (-len(blob) % 4)
        H['people'].append({'name': name, **{k: [round(x, 4) + 0. for x in v] if isinstance(v, list) else round(v, 4) for k, v in J.items()}, 'lods': lods}); pics.append(im); faces.append(face)
        print(len(H['people']) - 1, name, [(l['verts'], l['tris']) for l in lods], 'height %.2f' % J['height'], {k: v for k, v in H['people'][-1].items() if k not in ('lods', 'name')}, flush=True)
    h = json.dumps(H, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4); (lib / 'people.bin').write_bytes(struct.pack('<I', len(h)) + h + bytes(blob))
    total = BASE + len(pics)
    for s in range(BASE // SHEET, -(-total // SHEET)):  # the sheets the new ones fall in: the last of the old ones, and any after it
        f = lib / f'people_{s}.jpg'; rows = -(-(min(total, (s + 1) * SHEET) - s * SHEET) // ACROSS); im = Image.new('RGB', (ACROSS * CELL, rows * CELL))
        if s * SHEET < BASE: old = Image.open(f); im.paste(old.crop((0, 0, old.width, min(old.height, -(-(BASE - s * SHEET) // ACROSS) * CELL))), (0, 0))
        for i, p in enumerate(pics):
            q = BASE + i - s * SHEET
            if 0 <= q < SHEET: im.paste(p, (q % ACROSS * CELL, q // ACROSS * CELL))
        im.save(f, quality=82, optimize=True)
    old = Image.open(lib / 'people_f.jpg'); im = Image.new('RGB', (10 * FACE, -(-total // 10) * FACE)); im.paste(old.crop((0, 0, old.width, -(-BASE // 10) * FACE)), (0, 0))
    for i, p in enumerate(faces): im.paste(p, ((BASE + i) % 10 * FACE, (BASE + i) // 10 * FACE))
    im.save(lib / "people_f.jpg", quality=86, optimize=True)


if __name__ == '__main__':
    main(*sys.argv[1:])
