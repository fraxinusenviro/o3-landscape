"""Pack Pigeon City's models (games/pigeoncity/art/*.glb, by Codex, CC0) into the one small file the game loads.

    python3 tools/pack-pigeon.py        (needs numpy and Pillow; writes games/pigeoncity/art/models.bin)

Every picture in those files is the same palette of five by five mottled squares, and no triangle reaches from one square into another. So
the pictures are left behind: a vertex keeps the colour the picture has there, and the number of its square, which models.js turns into one
of the game's own materials (brass shines, stone and wood have their grain, amber is a lamp).

The file: 'PGM1', the length of a JSON text, that text (padded to four), then for each model in it, each part starting on a multiple of
four: positions (int16 × 3, times the model's k), normals (int8 × 3), colours (uint8 × 3), squares (uint8), triangles (uint16 × 3).
"""
import io, json, struct
from pathlib import Path
import numpy as np
from PIL import Image

ART = Path(__file__).resolve().parent.parent / 'games' / 'pigeoncity' / 'art'
FILES = ['order', 'pigeon'] + ['site-' + s for s in ('eye', 'feather', 'spiral', 'vessel', 'crown', 'mirror', 'wing', 'nest', 'statue', 'totem')]


def read(path):
    b = path.read_bytes(); n, = struct.unpack('<I', b[12:16]); g = json.loads(b[20:20 + n]); data = b[28 + n:]

    def view(i): v = g['bufferViews'][i]; o = v.get('byteOffset', 0); return data[o:o + v['byteLength']]

    def acc(i):
        a = g['accessors'][i]; t = {5126: '<f4', 5125: '<u4', 5123: '<u2'}[a['componentType']]; k = {'VEC3': 3, 'VEC2': 2, 'SCALAR': 1}[a['type']]
        return np.frombuffer(view(a['bufferView']), t, a['count'] * k, a.get('byteOffset', 0)).reshape(-1, k)
    for nd in g['nodes']:
        if 'mesh' not in nd: continue
        assert not {'translation', 'rotation', 'scale', 'matrix'} & set(nd), nd['name']
        q, = g['meshes'][nd['mesh']]['primitives']; at = q['attributes']
        im = g['images'][g['textures'][g['materials'][q['material']]['pbrMetallicRoughness']['baseColorTexture']['index']]['source']]
        yield nd['name'], acc(at['POSITION']), acc(at['NORMAL']), acc(at['TEXCOORD_0']), acc(q['indices']).reshape(-1, 3), Image.open(io.BytesIO(view(im['bufferView']))).convert('RGB')


def main():
    heads, body = [], b''

    def put(a):
        nonlocal body
        body += a.tobytes(); body += b'\0' * (-len(body) % 4)
    for f in FILES:
        for name, P, N, T, I, im in read(ART / (f + '.glb')):
            assert len(P) < 65536, name
            sq = np.clip((T * 5).astype(int), 0, 4); t = sq[:, 0] + 5 * sq[:, 1]; assert (t[I] == t[I][:, :1]).all(), name + ': a triangle across two squares'
            small = np.asarray(im.resize((80, 80), Image.BOX)); uv = np.clip((T * 80).astype(int), sq * 16, sq * 16 + 15); col = small[uv[:, 1], uv[:, 0]]
            k = float(np.abs(P).max()) / 32767
            put(np.round(P / k).astype('<i2')); put(np.round(N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9) * 127).astype('i1')); put(col.astype('u1')); put(t.astype('u1')); put(I.astype('<u2'))
            heads.append({'name': name, 'n': len(P), 't': len(I), 'k': k})
    head = json.dumps(heads, separators=(',', ':')).encode(); head += b' ' * (-len(head) % 4)
    out = ART / 'models.bin'; out.write_bytes(b'PGM1' + struct.pack('<I', len(head)) + head + body)
    print(out, out.stat().st_size, 'bytes,', len(heads), 'models,', sum(h['t'] for h in heads), 'triangles')


if __name__ == '__main__': main()
