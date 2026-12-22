#!/usr/bin/env python3
"""Rigs and packs the city's people: "Citizen NPC Pack 1 Character Lowpoly Mobile" by 00amza, "Characters_Extras_01" and
"Characters_ Extras" by Elbolillo (Sketchfab, all CC BY 4.0), for citizens.js and the City Explorer (islandflight.js).

  python3 -I tools/pack-people.py <citizen_npc_pack_1.glb> <characters_extras_01.glb> <characters__extras.glb> library

The files hold figures standing with their arms out and no skeleton. Each is turned to x forward, y up, z right, metres, on the ground,
and given one: its joints are found from its own shape, each vertex is tied to one or two of twelve bones (an arm is what is near the
hand going along the skin, so that a stout body beside it is not taken for part of it), and the arms are let down to the sides.
Leaves:  people.bin   a JSON header (its length first, uint32): for each its name, joints and three levels of detail; and their
                      16-byte vertices — position int16 mm × 3, normal int8 × 3, bones uint8 (first × 16 + second), u v uint16 / 65535
                      × 2, the second bone's share uint8 / 255, a spare byte — and uint16 indices.
         people_0.jpg, people_1.jpg   their pictures, 512 × 512, six across, 36 in a file
         people_f.jpg   their faces for the conversation card, 192 × 192, ten across.
Bones: 0 body, 1 head, 2 3 right upper arm and forearm, 4 5 left, 6 7 8 right thigh, shin and foot, 9 10 11 left."""
import heapq, io, json, struct, sys
from multiprocessing import Pool
from pathlib import Path
import numpy as np
from PIL import Image

CELL, ACROSS, SHEET, FACE = 512, 6, 36, 192
# Left out: figures in next to nothing, which are not for a street anyone may be shown.
SKIP = {'Character_56_Female_Exotic_dancer', 'Character_56_Female_Exotic_dancer_01', 'Character_57_Female'}
SKIRT = {'Citizen 00amza_002': .30, 'Citizen 00amza_005': .30, 'Citizen 00amza_007': .30, 'Citizen 00amza_009': .30, 'Citizen 00amza_013': .30, 'Character_51_Female': .235}


class File:
    def __init__(self, src):
        b = Path(src).read_bytes(); n, = struct.unpack('<I', b[12:16]); self.j = json.loads(b[20:20 + n]); self.B = b[28 + n:]

    def acc(self, i):
        a = self.j['accessors'][i]; v = self.j['bufferViews'][a['bufferView']]
        t = {5126: '<f4', 5125: '<u4', 5123: '<u2'}[a['componentType']]; w = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[a['type']]; z = np.dtype(t).itemsize
        o = v.get('byteOffset', 0) + a.get('byteOffset', 0); st = v.get('byteStride', 0) or w * z
        raw = np.frombuffer(self.B, 'u1', (a['count'] - 1) * st + w * z, o); return raw[np.arange(a['count'])[:, None] * st + np.arange(w * z)].copy().view(t).reshape(a['count'], w)

    def pic(self, m):
        v = self.j['bufferViews'][self.j['images'][self.j['textures'][self.j['materials'][m]['pbrMetallicRoughness']['baseColorTexture']['index']]['source']]['bufferView']]
        o = v.get('byteOffset', 0); return Image.open(io.BytesIO(self.B[o:o + v['byteLength']])).convert('RGB')

    def people(self):
        """Each figure's pieces: [(name, [(positions, normals, uv, triangles, material)])], y up."""
        out, N = [], self.j['nodes']; mat = lambda n: np.array(n.get('matrix', np.eye(4).ravel()), float).reshape(4, 4).T

        def walk(i, M, into):
            M = M @ mat(N[i])
            for p in self.j['meshes'][N[i]['mesh']]['primitives'] if 'mesh' in N[i] else []:
                A = p['attributes']; into.append((self.acc(A['POSITION']) @ M[:3, :3].T + M[:3, 3], self.acc(A['NORMAL']) @ M[:3, :3].T, self.acc(A['TEXCOORD_0']).astype(float), self.acc(p['indices']).reshape(-1, 3).astype(int), p['material']))
            for c in N[i].get('children', []): walk(c, M, into)

        def find(i, M):
            M = M @ mat(N[i])
            for c in N[i].get('children', []):
                if N[i].get('name') == 'RootNode': out.append((N[c]['name'], [])); walk(c, M, out[-1][1])
                else: find(c, M)
        for r in self.j['scenes'][0]['nodes']: find(r, np.eye(4))
        return out


smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))


def weld(P, size=1.5e-3):
    return np.unique(np.round(P / size).astype(int), axis=0, return_inverse=True)[1].ravel()


def along(P, F, start):
    """How far each vertex is from one of them, going along the skin; separate pieces are joined where they nearly touch."""
    w = weld(P); n = w.max() + 1; Q = np.zeros((n, 3)); Q[w] = P; near = [dict() for _ in range(n)]
    for t in w[F]:
        for a, b in ((0, 1), (1, 2), (2, 0)):
            a, b = int(t[a]), int(t[b])
            if a != b: d = float(np.linalg.norm(Q[a] - Q[b])); near[a][b] = near[b][a] = d
    comp = np.arange(n)
    while True:
        new = comp.copy()
        for a in range(n):
            for b in near[a]: new[a] = min(new[a], comp[b])
        if (new == comp).all(): break
        comp = new
    if len(set(comp)) > 1:
        D = np.linalg.norm(Q[:, None] - Q[None], axis=2); D[comp[:, None] == comp[None]] = 9
        for a in range(n):
            b = int(D[a].argmin())
            if D[a, b] < .03: near[a][b] = near[b][a] = float(D[a, b])
    dist = np.full(n, 99.); s = int(w[start]); dist[s] = 0; heap = [(0., s)]
    while heap:
        d, a = heapq.heappop(heap)
        if d > dist[a]: continue
        for b, l in near[a].items():
            if d + l < dist[b]: dist[b] = d + l; heapq.heappush(heap, (d + l, b))
    return dist[w]


def rig(name, P, N, F):
    """The skeleton of a figure: its vertices with the arms let down, their bones, and its joints."""
    H = P[:, 1].max(); n = len(P); y = P[:, 1]; arm = np.zeros(n); fore = np.zeros(n); side = np.zeros(n, int); J = {}
    P, N = P.copy(), N.copy(); R0 = P.copy(); S_ = {}
    for s in (1, -1):
        z = R0[:, 2] * s; tip = int(np.argmax(z)); T = R0[tip].copy(); far = z > z.max() * .52  # the outer half of the arm, to find its line
        out = R0[far & (y > .3 * H)]; c = out.mean(0); d = np.linalg.svd(out - c)[2][0]; d = d * np.sign(d[2] * s)
        zs = .102 * H; k = (zs * s - c[2]) / d[2]; S = c + d * k; S[1] = np.clip(S[1], .74 * H, .835 * H); L = np.linalg.norm(T - S); u = (R0 - S) @ (T - S) / L
        g = along(R0, F, tip) / L; a = 1 - smooth(.84, 1.06, g); a = np.where(z < zs * .5, 0, a)
        # The side under the armpit is as near the hand, along the skin, as the shoulder is, but not near the arm's line: it stays with the trunk.
        w = np.clip(u, 0, L); off = np.linalg.norm(R0 - S - w[:, None] * (T - S) / L, axis=1); thick = np.percentile(off[(a > .98) & (u > .28 * L) & (u < .5 * L)], 85)
        low = (R0[:, 1] < S[1] + (T[1] - S[1]) * w / L) & (u < .5 * L); a = np.where(low, a * (1 - smooth(thick * 1.05, thick * 1.05 + .035 * H, off)), a)
        arm = np.where(a > 0, np.maximum(arm, a), arm); fore = np.where(a > 0, smooth(.40 * L, .54 * L, u), fore); side = np.where(a > 0, s, side); S_[s] = (S, T, L)
    trunk = arm < .3; wide = np.percentile(np.abs(R0[trunk & (y > .44 * H) & (y < .6 * H), 2]), 97)
    for s in (1, -1):  # let down: turned about the shoulder until the hand hangs clear of the hip
        S, T, L = S_[s]; now = np.arctan2((T[2] - S[2]) * s, S[1] - T[1]); hang = np.arcsin(np.clip((wide + .036 * H - abs(S[2])) / (.9 * L), .06, .3)); q = side == s; a = np.where(q, arm, 0) * (now - min(now, hang)) * s
        for V, o in ((P, S), (N, np.zeros(3))):
            yy, zz = V[:, 1] - o[1], V[:, 2] - o[2]; V[:, 1], V[:, 2] = o[1] + yy * np.cos(a) - zz * np.sin(-a) * -1, o[2] + zz * np.cos(a) + yy * np.sin(a) * 1
        S_[s] = (S, L)
    A, B, W = np.zeros(n, int), np.zeros(n, int), np.zeros(n)
    hip, knee, ankle, neck = .525 * H, .285 * H, .05 * H, .862 * H; hem = SKIRT.get(name, 0) * H
    for i in range(n):
        if arm[i] > 0:
            u = 2 if side[i] > 0 else 4
            if arm[i] < 1 and fore[i] == 0: A[i], B[i], W[i] = 0, u, arm[i]
            else: A[i], B[i], W[i] = u, u + 1, fore[i]
            continue
        h, z = R0[i, 1], R0[i, 2]
        if h > neck - .025 * H and abs(z) < .12 * H: B[i], W[i] = 1, smooth(neck - .025 * H, neck + .015 * H, h); continue
        if h > hip + .03 * H: continue
        r = 6 if z >= 0 else 9; l = 9 if r == 6 else 6
        if h > hip - .055 * H: B[i], W[i] = r, 1 - smooth(hip - .055 * H, hip + .03 * H, h) if abs(z) > .02 * H or hem else .5 * (1 - smooth(hip - .055 * H, hip + .03 * H, h)); continue
        if hem and h > hem: w = float(smooth(-.075 * H, .075 * H, abs(z))); A[i], B[i], W[i] = r, l, 1 - w; continue
        if h > knee - .035 * H: A[i], B[i], W[i] = r, r + 1, 1 - smooth(knee - .035 * H, knee + .035 * H, h); continue
        A[i], B[i], W[i] = r + 1, r + 2, 1 - smooth(ankle - .012 * H, ankle + .02 * H, h)
    mid = lambda lo, hi, m: float((P[m & (y > lo * H) & (y < hi * H), 0].min() + P[m & (y > lo * H) & (y < hi * H), 0].max()) / 2)
    sx = np.mean([S_[s][0][0] for s in S_]); sy = np.mean([S_[s][0][1] for s in S_]); m2 = arm > .9; el = m2 & (fore > .3) & (fore < .7); el = el if el.sum() > 3 else m2 & (fore > .05) & (fore < .95)
    legs = (arm == 0) & (y < (hem or hip))
    J = {'height': H, 'hip': [mid(.5, .56, trunk), hip], 'knee': [mid(.24, .34, legs) if not hem else mid(.12, .27, legs), knee], 'ankle': [mid(.055, .1, legs) - .008 * H, ankle], 'neck': [mid(.86, .885, (arm == 0) & (np.abs(P[:, 2]) < .06 * H)), neck], 'shoulder': [sx, sy], 'elbow': [float(P[el, 0].mean()), float(P[el, 1].mean())], 'wide': float(wide)}
    return P, N, A, B, W, J


def simplify(P, F, uvw, goal):
    """Fewer triangles by moving one end of an edge to the other, the least change first (its planes' distance), keeping the seams of
    the picture whole. The vertices stay as they are: returns the triangles left."""
    w = weld(P); m = w.max() + 1; X = np.zeros((m, 3)); X[w] = P; T = [tuple(map(int, t)) for t in F]; alive = [True] * len(T); of = [set() for _ in range(m)]; Q = np.zeros((m, 4, 4))
    for i, t in enumerate(T):
        q = X[w[list(t)]]; c = np.cross(q[1] - q[0], q[2] - q[0]); l = np.linalg.norm(c)
        if l < 1e-12 or len(set(w[list(t)])) < 3: alive[i] = False; continue
        c /= l; pl = np.append(c, -c @ q[0]); K = np.outer(pl, pl) * l
        for v in w[list(t)]: of[v].add(i); Q[v] += K
    count = sum(alive); ver = [0] * m; heap = []

    def push(a):
        for i in of[a]:
            for v in T[i]:
                b = int(w[v])
                if b != a: h = np.append(X[b], 1); d = np.linalg.norm(X[a] - X[b]); heapq.heappush(heap, (float(h @ (Q[a] + Q[b]) @ h) + 1e-7 * d + 4e-4 * d ** 4, a, b, ver[a], ver[b]))
    for a in range(m): push(a)
    while count > goal and heap:
        _, a, b, va, vb = heapq.heappop(heap)
        if ver[a] != va or ver[b] != vb or not of[a]: continue
        to = {}
        for i in of[a]:
            A = [v for v in T[i] if w[v] == a]; B = [v for v in T[i] if w[v] == b]
            if B: to[A[0]] = B[0]
        if any(v not in to for i in of[a] for v in T[i] if w[v] == a): continue
        bad = False
        for i in of[a]:
            t = T[i]
            if any(w[v] == b for v in t): continue
            q = X[w[list(t)]]; r = np.array([X[b] if w[v] == a else X[w[v]] for v in t]); c, e = np.cross(q[1] - q[0], q[2] - q[0]), np.cross(r[1] - r[0], r[2] - r[0])
            if c @ e < .25 * np.linalg.norm(c) * np.linalg.norm(e) or np.linalg.norm(e) < 1e-9: bad = True; break
        if bad: continue
        touched = set()
        for i in list(of[a]):
            t = tuple(to.get(v, v) for v in T[i]); T[i] = t
            if len({int(w[v]) for v in t}) < 3:
                alive[i] = False; count -= 1
                for v in t: of[w[v]].discard(i)
            else: of[b].add(i); touched.update(int(w[v]) for v in t)
        of[a] = set(); ver[a] += 1; Q[b] += Q[a]; ver[b] += 1; push(b)
        for v in touched - {b}: ver[v] += 1; push(v)
    return np.array([t for t, k in zip(T, alive) if k])


def face(P, N, UV, F, im, H, tall):
    """The head and shoulders, a little from one side, lit softly, for the conversation card."""
    S = FACE * 3; a = .38; c, s = np.cos(a), np.sin(a); V = np.column_stack([P[:, 0] * s - P[:, 2] * c, P[:, 1], P[:, 0] * c + P[:, 2] * s]); span = .36 * tall; y0 = P[:, 1].max() + .035 * tall - span
    xy = np.column_stack([(V[:, 0] / span + .5) * S, (1 - (V[:, 1] - y0) / span) * S]); Z = np.full((S, S), -9.); y, x = np.mgrid[0:S, 0:S]; r = np.hypot(x / S - .5, y / S - .42)
    out = np.array([30, 58, 52]) * (1.25 - .9 * r)[..., None]; px = np.asarray(im, float); L = np.array([-.35, .55, .76]); M = np.column_stack([N[:, 0] * s - N[:, 2] * c, N[:, 1], N[:, 0] * c + N[:, 2] * s])
    for t in F:
        q = xy[t]; lo, hi = np.floor(q.min(0)).astype(int).clip(0, S), np.ceil(q.max(0)).astype(int).clip(0, S)
        if (hi <= lo).any(): continue
        d = (q[1, 0] - q[0, 0]) * (q[2, 1] - q[0, 1]) - (q[2, 0] - q[0, 0]) * (q[1, 1] - q[0, 1])
        if abs(d) < 1e-9: continue
        gy, gx = np.mgrid[lo[1]:hi[1], lo[0]:hi[0]] + .5; u = ((gx - q[0, 0]) * (q[2, 1] - q[0, 1]) - (q[2, 0] - q[0, 0]) * (gy - q[0, 1])) / d; v = ((q[1, 0] - q[0, 0]) * (gy - q[0, 1]) - (gx - q[0, 0]) * (q[1, 1] - q[0, 1])) / d
        z = V[t[0], 2] * (1 - u - v) + V[t[1], 2] * u + V[t[2], 2] * v; box = Z[lo[1]:hi[1], lo[0]:hi[0]]; ok = (u >= 0) & (v >= 0) & (u + v <= 1) & (z > box)
        if not ok.any(): continue
        box[ok] = z[ok]; mix = lambda A: A[t[0]] * (1 - u - v)[ok, None] + A[t[1]] * u[ok, None] + A[t[2]] * v[ok, None]
        tx = mix(UV); nn = mix(M); nn /= np.linalg.norm(nn, axis=1, keepdims=True) + 1e-9; k = .62 + .5 * np.clip(nn @ L, 0, 1)
        out[lo[1]:hi[1], lo[0]:hi[0]][ok] = px[(tx[:, 1] * px.shape[0]).astype(int).clip(0, px.shape[0] - 1), (tx[:, 0] * px.shape[1]).astype(int).clip(0, px.shape[1] - 1)] * k[:, None]
    return Image.fromarray(out.clip(0, 255).astype('uint8')).resize((FACE, FACE), Image.LANCZOS)


def one(job):
    """One figure, made ready."""
    k, src, i = job; f = File(src); name, parts = f.people()[i]
    P = np.vstack([p[0] for p in parts]).astype(float); N = np.vstack([p[1] for p in parts]).astype(float); base = np.cumsum([0] + [len(p[0]) for p in parts]); F = np.vstack([p[3] + b for p, b in zip(parts, base)])
    if k == 0: P, N = P[:, [2, 1, 0]] * [1, 1, -1], N[:, [2, 1, 0]] * [1, 1, -1]  # these face along z, the others along x
    if k == 0: P *= .95  # they stand a little tall beside the others
    N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9; P[:, 1] -= P[:, 1].min(); H = P[:, 1].max(); q = (P[:, 1] > .45 * H) & (P[:, 1] < .6 * H); hand = np.abs(P[:, 2] - np.median(P[:, 2])) < .14 * H
    P[:, 2] -= (P[:, 2].max() + P[:, 2].min()) / 2; P[:, 0] -= (P[q & hand, 0].max() + P[q & hand, 0].min()) / 2
    c = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); turn = (c * N[F].sum(1)).sum(1) < 0; F[turn] = F[turn][:, [0, 2, 1]]
    if len(parts) == 1: im = f.pic(parts[0][4]).resize((CELL, CELL), Image.LANCZOS); UV = parts[0][2]
    else:  # a body's picture and a head's: one above the other
        im = Image.new('RGB', (CELL, CELL)); cut = 312; UV = np.vstack([p[2] for p in parts])
        for i, p in enumerate(parts):
            body = 'BODY' in f.j['materials'][p[4]]['name']; h = cut if body else CELL - cut; im.paste(f.pic(p[4]).resize((CELL, h), Image.LANCZOS), (0, 0 if body else cut)); q = slice(base[i], base[i + 1])
            UV[q, 1] = (np.clip(UV[q, 1], .004, .996) * h + (0 if body else cut)) / CELL
    P, N, A, B, W, J = rig(name, P, N, F); levels = []
    for goal in (None, 460, 150):
        G = F if goal is None else simplify(P, F, UV, goal); used = np.unique(G)
        v = np.zeros(len(used), dtype=[('p', '<i2', 3), ('n', 'i1', 3), ('b', 'u1'), ('uv', '<u2', 2), ('w', 'u1'), ('x', 'u1')]); assert v.dtype.itemsize == 16
        v['p'] = np.round(P[used] * 1000); v['n'] = np.round(N[used] * 127); v['b'] = A[used] * 16 + B[used]; v['uv'] = np.round(np.clip(UV[used], 0, 1) * 65535); v['w'] = np.round(W[used] * 255); levels.append((v, np.searchsorted(used, G)))
    return name, J, levels, im, face(P, N, UV, F, im, H, min(H, 2.1))


def main(*a):
    *src, out = a; head, blob, pics, faces = [], io.BytesIO(), [], []
    jobs = [(k, s, i) for k, s in enumerate(src) for i, (name, _) in enumerate(File(s).people()) if name not in SKIP]
    with Pool() as pool:
        for name, J, levels, im, portrait in pool.imap(one, jobs):
            lods = []
            for v, G in levels:
                lods.append({'at': blob.tell(), 'verts': len(v), 'tris': len(G)}); blob.write(v.tobytes()); blob.write(G.astype('<u2').tobytes()); blob.write(b'\0' * (-blob.tell() % 4))
            head.append({'name': name, **{k: [round(float(x), 4) for x in v] if isinstance(v, list) else round(float(v), 4) for k, v in J.items()}, 'lods': lods}); pics.append(im); faces.append(portrait)
            print(len(head) - 1, name, [l['tris'] for l in lods], 'height %.2f' % J['height'], flush=True)
    h = json.dumps({'cell': CELL, 'across': ACROSS, 'sheet': SHEET, 'face': FACE, 'faces': 10, 'people': head}, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4); out = Path(out)
    (out / 'people.bin').write_bytes(struct.pack('<I', len(h)) + h + blob.getvalue())
    for n in range(0, len(pics), SHEET):
        L = pics[n:n + SHEET]; im = Image.new('RGB', (ACROSS * CELL, -(-len(L) // ACROSS) * CELL))
        for i, p in enumerate(L): im.paste(p, (i % ACROSS * CELL, i // ACROSS * CELL))
        im.save(out / f'people_{n // SHEET}.jpg', quality=80, optimize=True)
    im = Image.new('RGB', (10 * FACE, -(-len(faces) // 10) * FACE))
    for i, p in enumerate(faces): im.paste(p, (i % 10 * FACE, i // 10 * FACE))
    im.save(out / 'people_f.jpg', quality=84, optimize=True)


if __name__ == '__main__':
    main(*sys.argv[1:5])
