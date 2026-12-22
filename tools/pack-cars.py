#!/usr/bin/env python3
"""Packs the "Generic passenger car pack" and the "Generic civil service vehicles pack" (both Comrade1280, CC BY 4.0) for the City Explorer's streets (cityactivity.js, islandflight.js).

  python3 tools/pack-cars.py <generic_passenger_car_pack.glb> <generic_civil_service_vehicles_pack.glb> library

Leaves:  cars.bin   a JSON header (its length first, uint32) and each car's two levels of detail: 20-byte vertices — position int16 mm × 3,
                    normal int8 × 3, part uint8, u v int16 / 4096 × 2, hub x int16 mm, hub height int16 mm, picture int16 —
                    and uint16 indices. x forward, y up, z right; the wheels stand on y = 0.
         cars.jpg   the pictures, 512 × 512 cells, ACROSS a row: ten bodies, ten wheels, the lamps, then the ten
                    service vehicles in their own liveries, their lamps and their lettering. Paint is kept as its shading alone,
         cars_m.jpg with this mask of where it is, so that a car can be any colour (for the lettering, where the letters are).
Parts: 1 glass, 20 body, 21 wheel, 22 lamp at the front, 23 lamp at the back, 24 lettering, 25 a light on the roof."""
import io, json, struct, sys
from pathlib import Path
import numpy as np
from PIL import Image

NAMES = ['sedan', 'wagon', 'hatchback', 'compact', 'coupe', 'minivan', 'sport', 'pickup', 'suv', 'offroad']
SERVICE = ['taxi', 'police_sedan', 'postvan', 'ambulance', 'rdservtruck', 'towtruck', 'garbage_truck', 'fire_truck', 'citybus', 'school_bus']
CELL, ACROSS = 512, 7


class File:
    def __init__(self, src):
        b = Path(src).read_bytes(); n, = struct.unpack('<I', b[12:16]); self.j = json.loads(b[20:20 + n]); self.B = b[28 + n:]

    def acc(self, i):
        j, B = self.j, self.B
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]
        t = {5126: '<f4', 5125: '<u4', 5123: '<u2'}[a['componentType']]; w = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[a['type']]
        o = v.get('byteOffset', 0) + a.get('byteOffset', 0); st = v.get('byteStride', 0) or w * np.dtype(t).itemsize
        raw = np.frombuffer(B, 'u1', (a['count'] - 1) * st + w * np.dtype(t).itemsize, o)
        ix = np.arange(a['count'])[:, None] * st + np.arange(w * np.dtype(t).itemsize)
        return raw[ix].copy().view(t).reshape(a['count'], w)

    def pic(self, t, mode='RGB'):
        v = self.j['bufferViews'][self.j['images'][self.j['textures'][t]['source']]['bufferView']]
        return Image.open(io.BytesIO(self.B[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']])).convert(mode)


def outward(Q, N, t):
    """One winding: outward, as the normals say."""
    c = np.cross(Q[t[:, 1]] - Q[t[:, 0]], Q[t[:, 2]] - Q[t[:, 0]]); flip = (c * N[t].sum(1)).sum(1) < 0; t = t.copy(); t[flip] = t[flip][:, [0, 2, 1]]; return t


def service(src):
    """The service vehicles: [(name, vertices, triangles, picture, lettering (RGBA) or None)], and their lamps' picture.
    Pictures in the vertices: 0 the vehicle's own, 1 its lettering, 2 the lamps."""
    f = File(src); j = f.j; out = []; lamp = None
    for name in SERVICE:
        root = next(q for q in j['nodes'] if q.get('name') == name); prim = []
        def walk(q):
            if 'mesh' in q:
                for p in j['meshes'][q['mesh']]['primitives']: prim.append((j['materials'][p['material']], *[f.acc(p['attributes'][k]).astype(float) for k in ('POSITION', 'NORMAL', 'TEXCOORD_0')], f.acc(p['indices']).reshape(-1, 3).astype(int)))
            for c in q.get('children', []): walk(j['nodes'][c])
        walk(root); big = max(prim, key=lambda p: len(p[1])); opt = next(p for p in prim if 'optics' in p[0]['name'].lower()); glass = [p for p in prim if 'glass' in p[0]['name']]
        lamp = lamp or f.pic(opt[0]['pbrMetallicRoughness']['baseColorTexture']['index'])
        lo, hi = big[1].min(0), big[1].max(0); mid = (lo + hi) / 2; high = lo[2] + .62 * (hi[2] - lo[2])
        s = -1  # every one of them drives toward -y (its cab's windows are there)
        A = np.array([[0, s, 0], [0, 0, 1], [s, 0, 0]], float) / 1000; off = -(A @ np.array([mid[0], mid[1], lo[2]]))
        Q = big[1] @ A.T + off; N = big[2] @ (A * 1000).T; t = big[4]
        # The wheels are pieces of the body's mesh: round seen from the side, standing on the ground, near a side.
        _, w = np.unique(np.round(Q * 2000), axis=0, return_inverse=True); w = w.ravel(); lab = np.arange(w.max() + 1); E = w[t]
        while True:
            m = lab[E].min(1); new = lab.copy(); np.minimum.at(new, E.ravel(), np.repeat(m, 3)); new = new[new]
            if (new == lab).all(): break
            lab = new
        piece = lab[w]; part = np.full(len(Q), 20.); hub = np.zeros((len(Q), 2)); hubs = []
        for k in np.unique(piece):
            r = Q[piece == k]; a, b_ = r.min(0), r.max(0); e = b_ - a
            if .55 < e[0] < 1.25 and abs(e[0] - e[1]) < .05 and a[1] < .06 and e[2] < .9: hubs.append(((a[0] + b_[0]) / 2, (a[1] + b_[1]) / 2, e[0] / 2, (a[2] + b_[2]) / 2))
        for k in np.unique(piece):  # all that lies within a wheel's round turns with it
            r = Q[piece == k]
            for hx, hy, R, hz in hubs:
                if (np.hypot(r[:, 0] - hx, r[:, 1] - hy) < R * 1.02).all() and np.sign(r[:, 2].mean()) == np.sign(hz) and abs(r[:, 2].mean() - hz) < .5: part[piece == k] = 21; hub[piece == k] = hx, hy
        V, F, base = [], [], 0
        def add(Q, N, T, t, part, layer, hub=0.):
            nonlocal base
            N = N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-6); n = len(Q)
            V.append(np.column_stack([Q, N, np.broadcast_to(np.asarray(part, float).reshape(-1, 1), (n, 1)), T, np.broadcast_to(np.zeros(2) if np.isscalar(hub) else hub, (n, 2)), np.full(n, layer)])); F.append(outward(Q, N, t) + base); base += n
        add(Q, N, big[3], t, part, 0, hub); letters = None
        for p in prim:
            if p is big: continue
            q, n, nm = p[1] @ A.T + off, p[2] @ (A * 1000).T, p[0]['name']; tex = p[0]['pbrMetallicRoughness'].get('baseColorTexture')
            if p is opt: add(q, n, p[3], p[4], np.where(q[:, 1] > high / 1000 * 1.0, 25, np.where(q[:, 0] > 0, 22, 23)), 2)
            elif 'decal' in nm.lower(): add(q + n / np.linalg.norm(n, axis=1, keepdims=True) * .006, n, p[3], p[4], 24, 1); letters = f.pic(tex['index'], 'RGBA')
            elif 'glass' in nm and nm.rsplit('_', 1)[-1] in '01' and np.ptp(q[:, 0]) < .4 and tex: add(q, n, p[3], p[4], 25, 0)  # the light on the roof
            else: add(q, n, p[3] * 0, p[4], 1, 0)
        out.append((name, np.vstack(V), np.vstack(F), f.pic(big[0]['pbrMetallicRoughness']['baseColorTexture']['index']), letters))
        print(name, 'length %.2f width %.2f height %.2f' % tuple(np.ptp(Q[:, [0, 2, 1]], axis=0)), 'triangles', len(out[-1][2]), 'hubs', sorted({(round(float(h[0]), 2), round(float(h[1]), 2)) for h in hubs}))
    return out, lamp


def main(src, civil, out):
    f = File(src); j, acc, pic = f.j, f.acc, f.pic

    def mat(x):
        return np.array(x.get('matrix', np.eye(4).T.ravel()), float).reshape(4, 4).T

    root = next(x for x in j['nodes'] if x.get('name') == 'RootNode')
    kids = [j['nodes'][i] for i in root['children']]
    bodies = {k['name'].split()[0].lower(): k for k in kids if 'body' in k['name'].lower()}
    wheels = [k for k in kids if k['name'].startswith('Wheel')]

    def prims(node, M):
        for c in node['children']:
            for p in j['meshes'][j['nodes'][c]['mesh']]['primitives']:
                P = acc(p['attributes']['POSITION']).astype(float); N = acc(p['attributes']['NORMAL']).astype(float)
                T = acc(p['attributes']['TEXCOORD_0']).astype(float) if 'TEXCOORD_0' in p['attributes'] else np.zeros((len(P), 2))
                I = acc(p['indices']).ravel()
                R = M[:3, :3]
                yield j['materials'][p['material']], P @ R.T + M[:3, 3], N @ np.linalg.inv(R), T, I, j['nodes'][c]['name']

    lamps = np.asarray(pic(6).resize((256, 256)), float) / 255
    layers, masks, header, blob = [], [], [], io.BytesIO()
    models = []
    for name in NAMES:
        k = bodies[name]; inv = np.linalg.inv(mat(k)); at = mat(k)[:3, 3]
        near = sorted(wheels, key=lambda w: np.linalg.norm(mat(w)[:3, 3] - at))[:4]
        parts = list(prims(k, np.eye(4)))
        body = next(p for p in parts if 'Body_0' in p[5])
        lat = (inv @ mat(near[0]))[:3, 0]; ahead = np.array([-lat[1], lat[0], 0]); ahead /= np.linalg.norm(ahead)  # square to its axles: one body lies askew in its own frame
        lie = body[1] @ ahead
        opt = next(p for p in parts if 'Optics' in p[5])
        q = np.clip((opt[3] % 1) * 256, 0, 255).astype(int); col = lamps[q[:, 1], q[:, 0]]
        red = (col[:, 0] > .3) & (col[:, 1] < .22) & (col[:, 2] < .22)
        tail = np.median(opt[1][red] @ ahead) - (lie.max() + lie.min()) / 2
        s = -1 if tail > 0 else 1
        fwd = ahead * s; up = np.array([0, 0, 1.]); right = np.cross(fwd, up)
        A = np.stack([fwd, up, right]) / 1000  # to metres: x forward, y up, z right
        X = body[1] @ A.T; off = -np.array([(X[:, 0].max() + X[:, 0].min()) / 2, 0, (X[:, 2].max() + X[:, 2].min()) / 2])
        V, F = [], []
        paint = None

        def add(P, N, T, I, part, layer, hub=(0, 0)):
            base = sum(len(v) for v in V)
            Q = P @ A.T + off; M_ = N @ (A * 1000).T; M_ /= np.maximum(np.linalg.norm(M_, axis=1, keepdims=True), 1e-6)
            V.append(np.column_stack([Q, M_, np.broadcast_to(np.asarray(part, float).reshape(-1, 1), (len(P), 1)), T, np.full(len(P), hub[0]), np.full(len(P), hub[1]), np.full(len(P), layer)]))
            t = I.reshape(-1, 3)
            F.append(outward(Q, M_, t) + base)
        L = len(models)
        for m, P, N, T, I, nm in parts:
            if 'Glass' in nm: add(P, N, T * 0, I, 1, 0)
            elif 'Optics' in nm: add(P, N, T, I, np.where((P @ A.T + off)[:, 0] > 0, 22, 23), 20)
            else: add(P, N, T, I, 20, L); btex = m['pbrMetallicRoughness']['baseColorTexture']['index']
        low = 1e9
        for w in near:
            M = inv @ mat(w); c = A @ M[:3, 3] + off
            for m, P, N, T, I, nm in prims(w, M):
                isbody = '_Body_' in nm
                add(P, N, T, I, 20 if isbody else 21, L if isbody else 10 + L, (c[0], c[1]))
                if not isbody: wtex = m['pbrMetallicRoughness']['baseColorTexture']['index']; low = min(low, (P @ A.T + off)[:, 1].min())
        V = np.vstack(V); F = np.vstack(F); V[:, 1] -= low; V[V[:, 10] != 0, 10] -= low
        im = pic(btex).resize((CELL, CELL), Image.LANCZOS); a = np.asarray(im, float) / 255
        mx, mn = a.max(2), a.min(2); sat = (mx - mn) / np.maximum(mx, .02)
        import colorsys
        strong = (sat > .25) & (mx > .12)
        if strong.mean() > .08:
            hues = np.array([colorsys.rgb_to_hsv(*c)[0] for c in a[strong][::37]]); hist = np.histogram(hues, 36, (0, 1))[0]; h0 = (hist.argmax() + .5) / 36
            H = np.asarray(im.convert('HSV'), float)[..., 0] / 255; dh = np.abs((H - h0 + .5) % 1 - .5)
            s0 = np.percentile(sat[strong], 30) * .5
            mask = np.clip((sat - s0) / (s0 * .5), 0, 1) * np.clip((.1 - dh) / .04, 0, 1) * np.clip((mx - .03) / .05, 0, 1)
        else:  # a car painted black: its paint is the dark grey between its trim and its chrome
            mask = np.clip((mx - .055) / .02, 0, 1) * np.clip((.24 - mx) / .04, 0, 1) * np.clip((.25 - sat) / .1, 0, 1)
        top = np.percentile(mx[mask > .9], 85); shade = np.clip(mx / top, 0, 1.1) ** .55 / 1.1  # its own baked shading, held back: the street's light does that
        layers.append(np.clip(a * (1 - mask[..., None]) + shade[..., None] * mask[..., None], 0, 1)); masks.append(mask)
        wl = np.asarray(pic(wtex).resize((CELL, CELL), Image.LANCZOS), float) / 255
        models.append((name, V, F, wl))
        print(name, 'length %.2f width %.2f height %.2f' % tuple(np.ptp(V[:, [0, 2, 1]], axis=0)), 'triangles', len(F), 'hubs', sorted({(round(float(x), 2), round(float(y), 2)) for x, y in V[V[:, 6] == 21][:, 9:11]}), 'paint %.0f%%' % (mask.mean() * 100))
    for *_, wl in models: layers.append(wl); masks.append(np.zeros((CELL, CELL)))
    layers.append(np.asarray(pic(6).resize((CELL, CELL), Image.LANCZOS), float) / 255); masks.append(np.zeros((CELL, CELL)))
    fleet, lamp = service(civil); none = np.zeros((CELL, CELL)); at = lambda im: np.asarray(im.resize((CELL, CELL), Image.LANCZOS), float) / 255
    layers.append(at(lamp)); masks.append(none); lampAt = len(layers) - 1
    for name, V, F, im, letters in fleet:
        k = len(layers); V[:, 11] = np.array([k, k + 1, lampAt])[V[:, 11].astype(int)]; layers.append(at(im)); masks.append(none); models.append((name, V, F, None))
        if letters is not None:  # the letters' colour carried out past their edges, so none of the ground they lie on shows round them
            a = at(letters); h = a[..., 3:]; c = a[..., :3] * h; w = h.copy()
            for r in (1, 2, 4, 8): c = c + sum(np.roll(c, q, x) for q in (r, -r) for x in (0, 1)) * .25; w = w + sum(np.roll(w, q, x) for q in (r, -r) for x in (0, 1)) * .25
            layers.append(np.clip(np.where(h > .5, a[..., :3], c / np.maximum(w, 1e-4)), 0, 1)); masks.append(np.clip(h[..., 0] * 1.5, 0, 1))

    def cluster(V, F, size):
        """A coarser car: the vertices of one part within a cell become the one nearest their middle."""
        key = np.column_stack([np.round(V[:, :3] / size), V[:, 6], V[:, 11]]).astype(int)
        _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel(); m = inv.max() + 1; cnt = np.bincount(inv, minlength=m)
        mid = np.stack([np.bincount(inv, V[:, k], m) / cnt for k in range(3)], 1); d = np.linalg.norm(V[:, :3] - mid[inv], axis=1)
        order = np.lexsort((d, inv)); first = order[np.unique(inv[order], return_index=True)[1]]
        W = V[first].copy(); G = inv[F]; G = G[(G[:, 0] != G[:, 1]) & (G[:, 1] != G[:, 2]) & (G[:, 0] != G[:, 2])]
        return W, np.unique(np.sort(G, 1), axis=0, return_index=True)[1], G

    for L, (name, V, F, _) in enumerate(models):
        rec = {'name': name, 'length': round(float(np.ptp(V[:, 0])), 2), 'lods': []}
        W, keep, G = cluster(V, F, .15)
        for v, f in ((V, F), (W, G[keep])):
            used = np.unique(f); f = np.searchsorted(used, f); v = v[used]
            a = np.zeros(len(v), dtype=[('p', '<i2', 3), ('n', 'i1', 3), ('k', 'u1'), ('uv', '<i2', 2), ('hub', '<i2', 2), ('layer', '<i2')])
            a['p'] = np.round(v[:, :3] * 1000); a['n'] = np.round(v[:, 3:6] * 127); a['k'] = v[:, 6]; a['uv'] = np.round((np.clip(v[:, 7:9], -7.9, 7.9)) * 4096); a['hub'] = np.round(v[:, 9:11] * 1000); a['layer'] = v[:, 11]
            assert a.dtype.itemsize == 20, a.dtype.itemsize
            lod = {'at': blob.tell(), 'verts': len(v), 'tris': len(f)}; blob.write(a.tobytes()); blob.write(f.astype('<u2').tobytes()); blob.write(b'\0' * (-blob.tell() % 4)); rec['lods'].append(lod)
        header.append(rec); print(name, [x['tris'] for x in rec['lods']])
    h = json.dumps({'cell': CELL, 'across': ACROSS, 'layers': len(layers), 'cars': header}, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4)
    (Path(out) / 'cars.bin').write_bytes(struct.pack('<I', len(h)) + h + blob.getvalue())
    rows = -(-len(layers) // ACROSS); A = np.zeros((rows * CELL, ACROSS * CELL, 3)); K = np.zeros((rows * CELL, ACROSS * CELL))
    for i, (a, m) in enumerate(zip(layers, masks)):
        y, x = i // ACROSS * CELL, i % ACROSS * CELL; A[y:y + CELL, x:x + CELL] = a; K[y:y + CELL, x:x + CELL] = m
    Image.fromarray((A * 255).round().astype('uint8')).save(Path(out) / 'cars.jpg', quality=82)
    Image.fromarray((K * 255).round().astype('uint8')).resize((ACROSS * CELL // 2, rows * CELL // 2), Image.BOX).save(Path(out) / 'cars_m.jpg', quality=80)


if __name__ == '__main__':
    main(*sys.argv[1:4])
