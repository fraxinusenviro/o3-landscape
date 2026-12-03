#!/usr/bin/env python3
"""Packs a glTF plant model (as Poly Haven publishes them: .gltf + .bin + textures) into one small .glb for ../library.

  python3 tools/pack-library-model.py <model.gltf> <out.glb> [--alpha <material-substring>=<alpha image>] [--only <material-substring>] [--size 1024] [--bare]

The explorer draws library plants with base colour, an alpha cut-out and a normal map, so each kept material keeps its
base-colour texture — with a separate alpha map (--alpha) folded into its alpha channel — and its normal texture, both as WebP;
roughness and the rest are dropped. --only keeps just the primitives of the materials whose name contains the substring (a
heavily simplified sapling's stem is a few stray triangles: the foliage is the plant). Geometry, nodes and UVs are otherwise
kept exactly. A very dense model should be simplified first (gltfpack -si 0.05 -sa -noq -kn -km). --bare drops every
texture: a model's far level (index.json `far`) is drawn with its near file's textures, so it carries geometry and UVs only.
Opaque models (the scanned stones) need no --alpha. Add the model to ../library/index.json afterwards.
"""
import sys, os, json, struct, io, argparse
from PIL import Image

ap = argparse.ArgumentParser(); ap.add_argument('src'); ap.add_argument('out'); ap.add_argument('--alpha'); ap.add_argument('--only'); ap.add_argument('--size', type=int, default=1024); ap.add_argument('--bare', action='store_true')
A = ap.parse_args()
base = os.path.dirname(os.path.abspath(A.src)); j = json.load(open(A.src))
assert len(j['buffers']) == 1
blob = bytearray(open(os.path.join(base, j['buffers'][0]['uri']), 'rb').read())
find = lambda uri: next(p for p in (os.path.join(base, uri), os.path.join(base, 'textures', uri)) if os.path.exists(p))
amat, apath = (A.alpha.split('=', 1) if A.alpha else (None, None))
old_images, old_textures = j.get('images', []), j.get('textures', [])
images, textures, made = [], [], {}

def embed(im, key):
    if key in made: return made[key]
    buf = io.BytesIO(); im.save(buf, 'WEBP', quality=86, method=6); data = buf.getvalue()
    while len(blob) % 4: blob.append(0)
    j['bufferViews'].append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data)}); blob.extend(data)
    images.append({'mimeType': 'image/webp', 'bufferView': len(j['bufferViews']) - 1})
    textures.append({'source': len(images) - 1, 'extensions': {'EXT_texture_webp': {'source': len(images) - 1}}})
    made[key] = len(textures) - 1; return made[key]

keep = [not A.only or A.only in m.get('name', '') for m in j.get('materials', [])]
for mi, m in enumerate(j.get('materials', [])):
    pbr = m.setdefault('pbrMetallicRoughness', {})
    for k in ('occlusionTexture', 'emissiveTexture', 'extensions'): m.pop(k, None)
    pbr.pop('metallicRoughnessTexture', None)
    if not keep[mi] or A.bare: m.pop('normalTexture', None); pbr.pop('baseColorTexture', None); continue
    t = pbr.get('baseColorTexture')
    if t:
        uri = old_images[old_textures[t['index']]['source']]['uri']; cut = bool(amat is not None and amat in m.get('name', ''))
        im = Image.open(find(uri)).convert('RGB').resize((A.size, A.size), Image.LANCZOS)
        if cut: im.putalpha(Image.open(apath).convert('L').resize((A.size, A.size), Image.LANCZOS)); m['alphaMode'] = 'MASK'; m['alphaCutoff'] = 0.5
        t['index'] = embed(im, ('c', uri, cut))
    n = m.get('normalTexture')
    if n:
        uri = old_images[old_textures[n['index']]['source']]['uri']
        try: n['index'] = embed(Image.open(find(uri)).convert('RGB').resize((A.size, A.size), Image.LANCZOS), ('n', uri))
        except StopIteration: m.pop('normalTexture'); print('  no normal map at', uri, '- packed without one')
for mesh in j.get('meshes', []): mesh['primitives'] = [p for p in mesh['primitives'] if keep[p.get('material', 0)]]
j['images'], j['textures'] = images, textures
j['extensionsUsed'] = ['EXT_texture_webp']; j.pop('extensionsRequired', None); j.pop('samplers', None)
while len(blob) % 4: blob.append(0)
j['buffers'] = [{'byteLength': len(blob)}]
js = json.dumps(j, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
with open(A.out, 'wb') as f:
    f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(blob)))
    f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js)
    f.write(struct.pack('<II', len(blob), 0x004E4942)); f.write(blob)
print(A.out, os.path.getsize(A.out) // 1024, 'kB')
