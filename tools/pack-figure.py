#!/usr/bin/env python3
"""Pack an animated character for the explorer's walking figure (figure.js).

A rigged character file usually carries many animation clips, and they are most of its size. This keeps the clips the
explorer plays (idle, walk and run by default) and drops the rest, with the buffer data only they used:

    python3 tools/pack-figure.py Adventurer.glb figures/adventurer.glb [--keep Idle Walk Run]

A clip is kept when its name, or the part after the last "|", is one of --keep. Meshes, materials, the skeleton and its
skin are copied unchanged. The input must be a single-file .glb with its geometry embedded.
"""
import argparse, json, struct, sys


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('src'); ap.add_argument('dst'); ap.add_argument('--keep', nargs='+', default=['Idle', 'Walk', 'Run'])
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

    clips = [c for c in doc.get('animations', []) if c.get('name', '').split('|')[-1] in a.keep or c.get('name') in a.keep]
    missing = [k for k in a.keep if not any(c.get('name', '').split('|')[-1] == k or c.get('name') == k for c in clips)]
    if missing: sys.exit('no clip named ' + ', '.join(missing) + ' (the file has: ' + ', '.join(c.get('name', '?') for c in doc.get('animations', [])) + ')')
    doc['animations'] = clips

    # The accessors still referenced, then the buffer views they (and the images) use.
    used = set()
    for m in doc.get('meshes', []):
        for p in m['primitives']:
            used.update(p['attributes'].values())
            if 'indices' in p: used.add(p['indices'])
            for t in p.get('targets', []): used.update(t.values())
    for s in doc.get('skins', []):
        if 'inverseBindMatrices' in s: used.add(s['inverseBindMatrices'])
    for c in clips:
        for s in c['samplers']: used.update((s['input'], s['output']))
    amap = {old: new for new, old in enumerate(sorted(used))}
    doc['accessors'] = [doc['accessors'][i] for i in sorted(used)]
    for m in doc.get('meshes', []):
        for p in m['primitives']:
            p['attributes'] = {k: amap[v] for k, v in p['attributes'].items()}
            if 'indices' in p: p['indices'] = amap[p['indices']]
            if 'targets' in p: p['targets'] = [{k: amap[v] for k, v in t.items()} for t in p['targets']]
    for s in doc.get('skins', []):
        if 'inverseBindMatrices' in s: s['inverseBindMatrices'] = amap[s['inverseBindMatrices']]
    for c in clips:
        for s in c['samplers']: s['input'], s['output'] = amap[s['input']], amap[s['output']]

    views = sorted({x['bufferView'] for x in doc['accessors'] if 'bufferView' in x} | {im['bufferView'] for im in doc.get('images', []) if 'bufferView' in im})
    vmap, out = {}, bytearray()
    for new, old in enumerate(views):
        v = doc['bufferViews'][old]; start = v.get('byteOffset', 0)
        while len(out) % 4: out.append(0)
        vmap[old] = new; chunk = blob[start:start + v['byteLength']]; v['byteOffset'] = len(out); v['buffer'] = 0; out += chunk
    doc['bufferViews'] = [doc['bufferViews'][i] for i in views]
    for x in doc['accessors']:
        if 'bufferView' in x: x['bufferView'] = vmap[x['bufferView']]
    for im in doc.get('images', []):
        if 'bufferView' in im: im['bufferView'] = vmap[im['bufferView']]
    while len(out) % 4: out.append(0)
    doc['buffers'] = [{'byteLength': len(out)}]

    js = json.dumps(doc, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    total = 12 + 8 + len(js) + 8 + len(out)
    with open(a.dst, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, total)); f.write(struct.pack('<I4s', len(js), b'JSON')); f.write(js)
        f.write(struct.pack('<I4s', len(out), b'BIN\0')); f.write(out)
    print(f'{a.dst}: {len(clips)} clips ({", ".join(c["name"].split("|")[-1] for c in clips)}), {total / 1024:.0f} KB (from {len(data) / 1024:.0f} KB)')


if __name__ == '__main__':
    main()
