#!/usr/bin/env python3
"""Pack a KayKit Adventurers character (CC0, Kay Lousberg) for Deadfall: the skinned figure, its palette picture and only the
clips the game plays. The props that ride in its hands (crossbows, knives, the cape) are left out: the game puts its own
weapons in the hand slot. Its one picture is a sheet of flat colours, and the engine draws a figure in one colour a material
(figure.js): so the triangles are sorted by the colour each takes from the sheet, into one mesh with a plain material a colour.

    python3 tools/pack-kaykit.py <KayKit …/Characters/gltf/Rogue_Hooded.glb> figures/survivor.glb
"""
import io, json, struct, sys
import numpy as np
from PIL import Image

CT = {5120: 'i1', 5121: 'u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}

KEEP = ['Idle', 'Walking_A', 'Running_A', 'Walking_Backwards', 'Running_Strafe_Left', 'Running_Strafe_Right',
        '1H_Ranged_Aiming', '1H_Ranged_Shoot', '1H_Ranged_Reload', '2H_Ranged_Aiming', '2H_Ranged_Shoot', '2H_Ranged_Reload',
        '2H_Melee_Idle', '2H_Melee_Attack_Chop', '1H_Melee_Attack_Chop', 'Unarmed_Melee_Attack_Kick', 'Hit_A', 'Throw', 'Interact', 'Use_Item']

def main(src, dst):
    f = open(src, 'rb'); f.read(12); n, _ = struct.unpack('<II', f.read(8)); j = json.loads(f.read(n)); m, _ = struct.unpack('<II', f.read(8)); data = f.read(m)
    for nd in j['nodes']:
        if 'mesh' in nd and 'skin' not in nd: del nd['mesh']
    used = sorted({nd['mesh'] for nd in j['nodes'] if 'mesh' in nd}); remap = {old: i for i, old in enumerate(used)}
    j['meshes'] = [j['meshes'][i] for i in used]
    for nd in j['nodes']:
        if 'mesh' in nd: nd['mesh'] = remap[nd['mesh']]
    j['animations'] = [a for a in j['animations'] if a['name'] in KEEP]
    missing = set(KEEP) - {a['name'] for a in j['animations']}
    if missing: sys.exit('no such clip: ' + ', '.join(sorted(missing)))
    out, views, accs, vmap, amap = bytearray(), [], [], {}, {}
    j0a, j0v, old_meshes = j['accessors'], j['bufferViews'], j['meshes']
    def view(i):
        if i in vmap: return vmap[i]
        v = dict(j['bufferViews'][i]); o = v.get('byteOffset', 0); chunk = data[o:o + v['byteLength']]
        while len(out) % 4: out.append(0)
        v['byteOffset'] = len(out); v['buffer'] = 0; out.extend(chunk); views.append(v); vmap[i] = len(views) - 1; return vmap[i]
    def acc(i):
        if i in amap: return amap[i]
        a = dict(j['accessors'][i]); a['bufferView'] = view(a['bufferView']); accs.append(a); amap[i] = len(accs) - 1; return amap[i]
    # The skinned meshes as one, a primitive a colour.
    def read(i):
        a = j0a[i]; v = j0v[a['bufferView']]; dt = np.dtype(CT[a['componentType']]); nc = NC[a['type']]; o = v.get('byteOffset', 0) + a.get('byteOffset', 0); st = v.get('byteStride') or dt.itemsize * nc
        return np.stack([np.frombuffer(data, dt, nc, o + k * st) for k in range(a['count'])])
    def put(arr, typ, target=None, minmax=False):
        while len(out) % 4: out.append(0)
        raw = np.ascontiguousarray(arr).tobytes(); v = {'buffer': 0, 'byteOffset': len(out), 'byteLength': len(raw)}
        if target: v['target'] = target
        out.extend(raw); views.append(v); code = {v2: k for k, v2 in CT.items()}[arr.dtype.str.replace('|', '')]
        a = {'bufferView': len(views) - 1, 'componentType': code, 'count': len(arr), 'type': typ}
        if minmax: a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
        accs.append(a); return len(accs) - 1
    im = j['images'][0]; bv = j0v[im['bufferView']]; sheet = np.asarray(Image.open(io.BytesIO(data[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']])).convert('RGB')); H, W = sheet.shape[:2]
    groups = {}
    for nd in j['nodes']:
        if 'mesh' not in nd: continue
        for p in old_meshes[nd['mesh']]['primitives']:
            A = p['attributes']; P, N, UV, J, Wt, ix = read(A['POSITION']), read(A['NORMAL']), read(A['TEXCOORD_0']), read(A['JOINTS_0']), read(A['WEIGHTS_0']), read(p['indices']).reshape(-1, 3)
            for tri in ix:
                u, v = UV[tri].mean(0); c = tuple(int(x) for x in sheet[min(H - 1, max(0, int(v % 1 * H))), min(W - 1, max(0, int(u % 1 * W)))] // 24 * 24 + 12)
                g = groups.setdefault(c, {'v': {}, 'P': [], 'N': [], 'J': [], 'W': [], 'i': []})
                for k in tri:
                    key = (id(P), int(k))
                    if key not in g['v']: g['v'][key] = len(g['P']); g['P'].append(P[k]); g['N'].append(N[k]); g['J'].append(J[k]); g['W'].append(Wt[k])
                    g['i'].append(g['v'][key])
    lin = lambda c: ((c / 255 + .055) / 1.055) ** 2.4 if c > 10 else c / 255 / 12.92
    prims, mats = [], []
    for c, g in sorted(groups.items(), key=lambda q: -len(q[1]['i'])):
        prims.append({'attributes': {'POSITION': put(np.array(g['P'], '<f4'), 'VEC3', 34962, True), 'NORMAL': put(np.array(g['N'], '<f4'), 'VEC3', 34962), 'JOINTS_0': put(np.array(g['J'], 'u1'), 'VEC4', 34962), 'WEIGHTS_0': put(np.array(g['W'], '<f4'), 'VEC4', 34962)},
                      'indices': put(np.array(g['i'], '<u2'), 'SCALAR', 34963), 'material': len(mats)})
        mats.append({'name': 'shade%d' % len(mats), 'pbrMetallicRoughness': {'baseColorFactor': [round(lin(x), 4) for x in c] + [1], 'metallicFactor': 0, 'roughnessFactor': 1}})
    first = True
    for nd in j['nodes']:
        if 'mesh' not in nd: continue
        if first: nd['mesh'] = 0; first = False
        else: del nd['mesh']; del nd['skin']
    j['meshes'] = [{'name': 'figure', 'primitives': prims}]; j['materials'] = mats
    for k in ('images', 'textures', 'samplers'): j.pop(k, None)
    print(len(mats), 'colours,', sum(len(g['P']) for g in groups.values()), 'vertices,', sum(len(g['i']) for g in groups.values()) // 3, 'triangles')
    for sk in j.get('skins', []):
        if 'inverseBindMatrices' in sk: sk['inverseBindMatrices'] = acc(sk['inverseBindMatrices'])
    for a in j['animations']:
        for s in a['samplers']: s['input'] = acc(s['input']); s['output'] = acc(s['output'])
    while len(out) % 4: out.append(0)
    j['bufferViews'] = views; j['accessors'] = accs; j['buffers'] = [{'byteLength': len(out)}]
    j['asset']['copyright'] = 'KayKit Adventurers by Kay Lousberg (kaylousberg.com), CC0 1.0'
    js = json.dumps(j, separators=(',', ':')).encode();  js += b' ' * (-len(js) % 4)
    with open(dst, 'wb') as g:
        g.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(out))); g.write(struct.pack('<II', len(js), 0x4E4F534A)); g.write(js); g.write(struct.pack('<II', len(out), 0x004E4942)); g.write(out)
    print(dst, len(js) + len(out) + 28, 'bytes,', len(j['animations']), 'clips')

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
