#!/usr/bin/env python3
"""OZONE — makes assets/sound: every sound of the game, cut from recordings in the public domain (CC0).

    python3 tools/pack-sounds.py <folder of recordings> [name …]      (numpy, scipy, soundfile; ffmpeg with libmp3lame)

The recordings are clips of FSD50K (https://zenodo.org/records/4060432), a dataset of Freesound recordings, by their
Freesound numbers; one that is not in the folder is fetched. Only those released as CC0 are used. RECIPE says which goes
into what, and what is done to it (soundkit.py). Written: <folder>/<name>.mp3, or <name>1.mp3 … where there are several
takes, manifest.json (see bank.mjs) and sources.json (whose recordings they are). With names: only those are made again."""
import json, os, subprocess, sys, tempfile
import concurrent.futures as cf
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from soundkit import *

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'sound')
CLIPS = 'https://huggingface.co/datasets/Fhrozen/FSD50k/resolve/main/clips/'
PAD = .12  # as in bank.mjs
SRC, USED = '', set()


def rec(i):
    USED.add(str(i))
    p = os.path.join(SRC, f'{i}.wav')
    if not os.path.exists(p):
        for part in ('dev', 'eval'):
            if subprocess.run(['curl', '-sfL', '-m', '90', '-o', p, f'{CLIPS}{part}/{i}.wav']).returncode == 0:
                break
    return read(p)


def S_(i, a=None, b=None, **k):
    return lambda: shot(rec(i), a, b, **k)


def shots(*L):
    return dict(takes=list(L))


def Loop(f):
    return dict(loop=f)


def Bed(i, L=18, **k):
    return Loop(lambda: (bed(rec(i), L, **k), None))


def Steps(*L, **k):
    """Several takes of a footstep out of one or two recordings, all as loud as one another."""
    def go():
        P = [p for i, n in L for p in steps(rec(i), n, **k)]
        return [rms_shot(p) for p in P]
    return dict(many=go)


def rms_shot(p, to=-15):
    """A short sound to a loudness (of its loudest 60 ms), its peak kept under −1 dB."""
    y = p * db(to) / (level(p, .06).max() + 1e-9)
    return y if np.abs(y).max() < db(-1) else squash(y, db(-1))


def Events(i, n, most=.8, gap=.2, over=10, high=100, to=-3, quiet=0, a=None, b=None, least=.08):
    """The n loudest events of a recording, each a take."""
    def go():
        x = rec(i)
        if a is not None:
            x = cut(x, a, b)
        y = hp(x, high)
        if quiet:
            y = denoise(y, quiet)
        E = events(x, gap, over, least, most, high)
        E = sorted(sorted(E, key=lambda q: -np.abs(y[q[0]:q[1]]).max())[:n])
        return [peak(fade(y[p:q], .003, .06), to) for p, q in E]
    return go


def together(*F):
    def go():
        out = []
        for f in F:
            r = f()
            out += r if isinstance(r, list) else [r]
        return out
    return dict(many=go)


def lay(*L):
    """Sounds over one another: (sound, dB, delay)."""
    def go():
        P = [(f() * db(g), int(t * SR)) for f, g, t in L]
        out = np.zeros(max(len(p) + t for p, t in P))
        for p, t in P:
            out[t:t + len(p)] += p
        return peak(squash(out, 1.2), -2)
    return go


def Engine(i, a, b, lo, hi, per, clatter=None, k=1, **o):
    """An engine at one speed. clatter: (recording, a, b, dB), the valves and belts of another over an exhaust recorded alone."""
    def go():
        y, rpm = engine(rec(i), a, b, lo, hi, per, **o)
        if clatter:
            j, c, d, g = clatter
            n = len(y)
            t = hp(cut(rec(j), c, d), 700)
            m = min(int(.25 * SR), len(t) - 1)
            if len(t) < n + m:
                t = np.concatenate([t, t[::-1], t])
            y = y + rms(loop(t, n / SR + 1e-6, m / SR)[:n], -18) * db(g)
            y = rms(y, -18)
        return y, rpm * k
    return Loop(go)


def there_and_back(i, a, b, lo, hi, to=-20):
    """A squeal: its pitch flattened, then forwards and backwards, which has no seam."""
    def go():
        x = hp(cut(rec(i), a, b), 500)
        n, h = 2048, 256
        W = np.hanning(n)
        F = np.fft.rfftfreq(n * 4, 1 / SR)
        in_ = (F > lo) & (F < hi)
        f = np.array([F[in_][np.argmax(np.abs(np.fft.rfft(x[q:q + n] * W, n * 4))[in_])] for q in range(0, len(x) - n, h)])
        f = gaussian_filter1d(f, 6)
        r = np.interp(np.arange(len(x)), np.arange(len(f)) * h + n / 2, f) / np.median(f)
        at = np.cumsum(r)
        y = np.interp(np.arange(0, at[-1]), at, np.arange(len(x)))
        y = np.interp(y, np.arange(len(x)), x)
        y = even(y, .1, 9, .9)
        return rms(np.concatenate([y, y[::-1]]), to), None
    return Loop(go)


def tuned(i, **k):
    """A single note, with what it sounds (Hz)."""
    def go():
        y = shot(rec(i), **k)
        w = y[int(.03 * SR):int(.33 * SR)]
        A = np.abs(np.fft.rfft(w * np.hanning(len(w)), 2 ** 18))
        f = np.fft.rfftfreq(2 ** 18, 1 / SR)
        return y, float(f[np.argmax(np.where(f > 150, A, 0))])
    return dict(note=go)


STEP = dict(high=80)
RECIPE = {
    # ------------------------------------------------------------------------------------------------ on foot
    'step/hard': Steps((273113, 7), **STEP),
    'step/grass': Steps((381194, 6), **STEP),
    'step/litter': Steps((421791, 5), (379175, 3), high=120),
    'step/gravel': Steps((364702, 6), high=120),
    'step/sand': Steps((245686, 6), high=100, over=4),
    'step/mud': Steps((30934, 6), high=80),
    'step/snow': Steps((231852, 6), high=80),
    'step/water': Steps((249911, 4), (249930, 3), high=100, most=.5),
    # ------------------------------------------------------------------------------------------------ at the wheel
    'engine/truck-1': Engine(433866, 0, 2, 40, 60, 1, k=.6667 * .5, clatter=(162507, 0, 1.85, -9)),
    'engine/truck-2': Engine(433866, 4.2, 6.2, 70, 120, 1, k=.6667 * .5, clatter=(162510, .1, 4.7, -15)),
    'engine/truck-3': Engine(127981, .62, 1.42, 130, 185, 1, k=.6667 * .5, clatter=(162510, .1, 4.7, -7)),
    'engine/car-1': Engine(162507, 0, 1.85, 38, 52, 1, k=.5),
    'engine/car-2': Engine(162510, .1, 4.7, 75, 100, 2),
    'engine/car-3': Engine(162499, 1.85, 2.75, 95, 180, 2),
    'engine/car-4': Engine(162513, .05, 1.55, 190, 230, 2),
    'engine/atv-1': Engine(340669, .1, 5.8, 9, 30, .5),
    'engine/atv-2': Engine(340668, .1, 5.6, 14, 40, .5),
    'engine/atv-3': Engine(340671, .45, 1.0, 25, 70, .5),
    'drive/start-truck': shots(S_(405322, .2, 3.4, high=30, tail=1.4)),
    'drive/start-car': shots(S_(162526, .1, 3.0, high=30, tail=1.2)),
    'drive/start-atv': shots(S_(340660, high=30, tail=.2)),
    'drive/asphalt': Bed(84909, 12, high=90, low=5000, flat=.9),
    'drive/gravel': Bed(97605, 14, high=60, flat=.9),
    'drive/dirt': Bed(97605, 12, a=2, high=40, low=900, flat=.9),
    'drive/wet': Bed(396489, 10, high=120, flat=.9),
    'drive/skid': there_and_back(104026, .3, 1.2, 1300, 2000),
    # ------------------------------------------------------------------------------------------------ the streets
    'traffic/roll': Bed(84909, 10, a=9, high=120, flat=.9),
    'traffic/idle': Bed(385929, 6, high=45, flat=.6),
    'traffic/bus': Bed(379383, 7, high=45, flat=.6),
    'traffic/tram': Bed(340457, 9, a=8, high=60, flat=.9),
    'city/hum': Bed(212146, 20, high=45),
    'city/street': Bed(212186, 20, high=60, flat=.6),
    'city/walla': Bed(335585, 11, high=150, flat=.7),
    'city/freeway': Bed(184609, 16, high=45, flat=.8),
    'city/birds': Bed(254082, 18, high=1500, flat=.5),
    'city/horn': shots(S_(433578), S_(371833, tail=.15), S_(164626), S_(254678, 0, 1.4), S_(170243)),
    'city/siren': shots(S_(315758, 2, 11, high=300, tail=2.5), S_(238228, 5.5, 14, high=300, tail=2.5), S_(421017, 4, 13, high=300, tail=2.5)),
    'city/airbrake': shots(S_(379368, high=300), S_(107273, 3.25, 4, high=300, tail=.4)),
    'city/bell': shots(S_(76405, tail=1.5), S_(219047, tail=1.2), S_(57197, 0, 9, tail=3)),
    # ------------------------------------------------------------------------------------------------ wind, water, weather
    'wind/breeze': Bed(353954, 14, high=80, flat=.4),
    'wind/gale': Bed(407010, 12, high=70, flat=.6),
    'wind/leaves': Bed(368453, 4.2, a=3.8, high=500, flat=.8),
    'wind/gust': shots(S_(407013, 3, 10, high=60, tail=3)),
    'nature/forest': Bed(245702, 18, high=900, flat=.4, quiet=8),
    'nature/crickets': Bed(129678, 13, high=1200),
    'nature/frogs': Bed(348266, 12, high=250, flat=.4),
    'nature/stream': Bed(215709, 13, high=120),
    'nature/lake': Bed(317658, 22, high=120, flat=.4),
    'nature/surf': Bed(418356, 21, high=50, flat=.3),
    'nature/rain': Bed(405460, 10, high=120),
    'sky/thunder': shots(S_(242013, high=30, tail=3), S_(427417, 0, 12, high=30, tail=4), S_(240793, high=30, tail=3)),
    # ------------------------------------------------------------------------------------------------ creatures
    'call/wings': shots(S_(231270, 4.85, 7.4, high=250, tail=.9), S_(207387, .52, 2.1, high=250, tail=.3), S_(415019, 6.1, 8.8, high=250, tail=1), S_(129355, high=200, tail=.2)),
    'call/coo': shots(S_(319512, .55, 1.75, high=200), S_(319512, 3.0, 4.75, high=200), S_(319512, 5.0, 6.9, high=200), S_(319512, 9.0, 10.8, high=200)),
    'call/crow': together(Events(389609, 4, .5, high=400), S_(54973, high=400), lambda: shot(rec(389609), .8, 2.7, high=400)),
    'call/gull': shots(S_(166703, .1, 3.4, high=700, quiet=12, tail=.4), S_(73497, 0, 1.6, high=700, tail=.2), S_(73497, 1.65, 2.9, high=700, tail=.2)),
    'call/goat': shots(S_(273911, .4, 1.7, high=250), S_(273911, 3.2, 4.2, high=250), S_(273911, 5.7, 6.8, high=250), S_(188182, high=250)),
    'call/goose': shots(S_(405500, high=250), S_(204335, 2.9, 3.8, high=300), S_(204335, 4.4, 5.6, high=300), S_(204335, 10, 11.2, high=300)),
    'call/dog': shots(S_(118072, high=150), S_(344955, .9, 2.7, high=150), S_(344955, 4.2, 5.3, high=150), S_(344955, 6.6, 8.3, high=150)),
    'call/cat': shots(S_(97892, .5, 1.8, high=250), S_(97892, 3.2, 4.4, high=250), S_(97892, 8.7, 10, high=250), S_(110010, high=250)),
    'call/moose': shots(lambda: lp(resample_poly(shot(rec(233130), high=100), 3, 2), 2500), lambda: lp(resample_poly(shot(rec(233128), high=100), 3, 2), 2500)),
    'call/song': shots(*[S_(i, high=1200, quiet=12, tail=.2) for i in (189540, 189551, 189536, 189541, 189521)]),
    'call/woodpecker': shots(S_(434196, 3.35, 5.4, high=350, quiet=10)),
    'call/owl': shots(S_(398734, high=200, quiet=10, tail=.4), S_(157870, high=250, quiet=14, tail=.4)),
    # ------------------------------------------------------------------------------------------------ what is struck
    'hit/body': shots(S_(346692, high=40, tail=.15), S_(346694, high=40, tail=.15), S_(187136, high=60, tail=.15), S_(346695, high=40, tail=.15)),
    'hit/dent': shots(S_(48980, high=40, tail=.3), S_(209772, high=60, tail=.4), S_(414848, high=60, tail=.3)),
    'hit/car': dict(takes=[lay((S_(367624, high=60, tail=.3), 0, 0), (S_(48980, high=40, tail=.3), -2, 0)), lay((S_(420356, high=60, tail=.5), 0, 0), (S_(332668, high=30), -1, 0)), lay((S_(367624, high=60, tail=.3), -3, .03), (S_(209772, high=50, tail=.5), 0, 0))]),
    'hit/glass': shots(S_(389804, high=300), S_(203372, high=300), S_(203374, high=300)),
    'hit/metal': together(S_(340494, high=70, tail=.4), S_(414848, high=90, tail=.3), Events(340583, 2, 1, high=80)),
    'hit/wood': shots(S_(389665, high=60, tail=.2), S_(369081, high=60), S_(54850, 0, 1.1, high=60)),
    'hit/plastic': shots(S_(427390, high=50, tail=.2), S_(431439, high=80), S_(405646, high=150)),
    'fight/swing': shots(S_(60013, high=120), S_(60003, high=120), S_(59992, high=120), S_(402196, high=120)),
    'fight/punch': shots(S_(348243, high=45, tail=.12), S_(395361, high=45, tail=.12), S_(395356, high=60, tail=.12)),
    # ------------------------------------------------------------------------------------------------ powers, signs
    'fx/boom': shots(S_(388329, high=25, tail=1.2), S_(435414, high=25, tail=.6)),
    'fx/portal': dict(takes=[lay((lambda: resample_poly(shot(rec(402238), high=60, tail=.8), 2, 1), 0, 0), (S_(413219, high=40, tail=.6), -4, .5), (S_(157432, high=50, tail=1.5), -9, .5))]),
    'fx/ominous': shots(S_(157432, high=50, tail=1.5)),
    'fx/hooves': shots(S_(353929, 5, 9.5, high=60, tail=1.8)),
    'fx/spit': shots(S_(411034, high=150)),
    'fx/hiss': shots(S_(424971, 0, 1.8, high=400, tail=.6)),
    'ui/mallet': tuned(130525, high=150),
    # ------------------------------------------------------------------------------------------------ people
    'voice/hey': together(S_(235019, high=120), Events(328842, 1, 1.2, a=0, b=3), Events(331907, 3, 1.3)),
    'voice/ow': together(S_(50924, high=120), Events(218894, 3, .9), S_(377738, 0, 1.4, high=120), S_(343930, high=150)),
    'voice/gasp': together(Events(232472, 3, 1), S_(318078, high=150), S_(344407, high=120)),
    'voice/scream': together(S_(391358, high=200, tail=.4), Events(384213, 2, 2, gap=.3), S_(104029, high=200, tail=.4)),
    # ------------------------------------------------------------------------------------------------ bells, and what hums
    'city/bikebell': shots(S_(404100, high=700, tail=.5), S_(383624, high=700, tail=.8), S_(383631, high=700, tail=.8)),
    'city/trambell': shots(lambda: resample_poly(shot(rec(383594), high=700, tail=1), 2, 1)),
    'place/strange': Bed(220058, 9, high=60, flat=.5),
    'place/hum': Bed(367175, 14, high=45),
}


def mp3(y, path, q=4):
    with tempfile.NamedTemporaryFile(suffix='.wav') as t:
        sf.write(t.name, np.clip(y, -1, 1), SR, subtype='PCM_16')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', t.name, '-map_metadata', '-1', '-ac', '1', '-c:a', 'libmp3lame', '-q:a', str(q), path], check=True)


def make(name):
    USED.clear()
    R, m = RECIPE[name], {}
    path = os.path.join(OUT, name)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if 'loop' in R:
        y, rpm = R['loop']()
        p = int(PAD * SR)
        z = np.concatenate([y[-p:], y, y[:p], y[p:p * 2]])
        mp3(z, path + '.mp3')
        m = dict(s=round(len(y) / SR, 5), loop=1)
        if rpm:
            m['rpm'] = round(rpm)
        note = f'seam {seam(y):.2f}'
        P = [y]
    elif 'note' in R:
        y, hz = R['note']()
        mp3(y, path + '.mp3')
        m, P, note = dict(s=round(len(y) / SR, 3), hz=round(hz, 1)), [y], ''
    else:
        P = R['many']() if 'many' in R else [f() for f in R['takes']]
        for k, y in enumerate(P):
            mp3(y, f'{path}{k + 1}.mp3')
        m, note = dict(s=round(max(len(y) for y in P) / SR, 3), n=len(P)), ''
    loud = [f'{20 * np.log10(level(y, .06).max()):.0f}/{20 * np.log10(np.abs(y).max()):.0f}' for y in P]
    return name, m, sorted(USED), f'{name:20} {m} {note} {" ".join(loud)}'


if __name__ == '__main__':
    SRC = sys.argv[1]
    want = sys.argv[2:] or list(RECIPE)
    want = [n for n in RECIPE if any(n == w or n.startswith(w + '/') for w in want)] if sys.argv[2:] else want
    old = lambda f: json.load(open(os.path.join(OUT, f))) if os.path.exists(os.path.join(OUT, f)) else {}
    man, kept = old('manifest.json') if sys.argv[2:] else {}, old('sources.json')
    src, clips = kept.get('sounds', {}) if sys.argv[2:] else {}, kept.get('clips', {})
    with cf.ProcessPoolExecutor(4) as ex:
        for f in cf.as_completed({ex.submit(make, n): n for n in want}):
            try:
                n, m, u, line = f.result()
                man[n], src[n] = m, u
                print(line)
            except Exception as e:
                print('FAILED', type(e).__name__, e)
    json.dump({k: man[k] for k in sorted(man) if k in RECIPE}, open(os.path.join(OUT, 'manifest.json'), 'w'), separators=(',', ':'))
    src = {k: src[k] for k in sorted(src) if k in RECIPE}
    used = sorted({i for v in src.values() for i in v}, key=int)
    for i in used:
        if i not in clips:
            print('Say in sources.json what', i, 'is called and who recorded it, and see that it is CC0: https://freesound.org/s/' + i + '/')
    with open(os.path.join(OUT, 'sources.json'), 'w') as f:
        f.write('{"about":"The recordings the sounds are cut from: all CC0 1.0, from https://freesound.org/s/<number>/ by way of FSD50K",\n"clips":{\n' + ',\n'.join(json.dumps(i) + ':' + json.dumps(clips.get(i, ['', '']), ensure_ascii=False) for i in used)
                + '},\n"sounds":{\n' + ',\n'.join(json.dumps(k) + ':' + json.dumps(v) for k, v in src.items()) + '}}\n')
