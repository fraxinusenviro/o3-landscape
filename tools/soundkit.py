"""OZONE — cutting recordings into game sounds (used by tools/pack-sounds.py). Mono throughout, at SR.

  cut()      a stretch of a recording, faded at both ends
  shot()     one event: found by its onset, trimmed, faded, set to a peak level
  events()   every event in a recording that has several (footsteps, a bell, a few honks)
  bed()      a stretch made to repeat without a seam, its level evened out so that nothing in it is heard to come round
  engine()   an engine at one speed: its pitch followed and flattened, then looped on whole cycles → (loop, rpm)
  denoise()  the steady noise under a call, taken from its quietest moments, turned down
"""
import numpy as np
import soundfile as sf
from math import gcd
from scipy.signal import resample_poly, butter, sosfiltfilt, stft, istft
from scipy.ndimage import uniform_filter1d, gaussian_filter1d

SR = 44100


def db(x):
    return 10 ** (x / 20)


def read(path):
    x, sr = sf.read(path, dtype='float32')
    if x.ndim > 1:
        x = x.mean(1)
    if sr != SR:
        g = gcd(sr, SR)
        x = resample_poly(x, SR // g, sr // g)
    return x.astype(np.float64)


def hp(x, f, order=3):
    return sosfiltfilt(butter(order, f, 'high', fs=SR, output='sos'), x) if f else x


def lp(x, f, order=3):
    return sosfiltfilt(butter(order, f, 'low', fs=SR, output='sos'), x) if f else x


def fade(x, a=.004, b=.03):
    x = x.copy()
    i, j = min(len(x) // 2, int(a * SR)), min(len(x) // 2, int(b * SR))
    if i:
        x[:i] *= np.sin(np.linspace(0, np.pi / 2, i)) ** 2
    if j:
        x[-j:] *= np.cos(np.linspace(0, np.pi / 2, j)) ** 2
    return x


def cut(x, a, b):
    return x[int(a * SR):int(b * SR)]


def level(x, win=.02):
    """How loud it is from moment to moment (rms), a value for every sample."""
    return np.sqrt(np.maximum(uniform_filter1d(x * x, max(1, int(win * SR))), 1e-14))


def peak(x, to=-3):
    return x * db(to) / (np.abs(x).max() + 1e-9)


def rms(x, to=-24):
    """To an average level, but never past a peak of −1 dB."""
    y = x * db(to) / (np.sqrt(np.mean(x * x)) + 1e-9)
    top = np.abs(y).max()
    return y if top < db(-1) else squash(y, db(-1))


def squash(x, top):
    """A soft ceiling: what is under two thirds of it is left as it is."""
    k = top * .66
    a = np.abs(x)
    return np.where(a <= k, x, np.sign(x) * (k + (top - k) * np.tanh((a - k) / (top - k))))


def trim(x, under=-38, lead=.006):
    e = level(x, .008)
    on = np.where(e > e.max() * db(under))[0]
    return x[max(0, on[0] - int(lead * SR)):on[-1] + 1]


def shot(x, a=None, b=None, to=-3, high=60, under=-34, tail=.08, quiet=0):
    if a is not None:
        x = cut(x, a, b)
    if high:
        x = hp(x, high)
    if quiet:
        x = denoise(x, quiet)
    return peak(fade(trim(x, under), .002, tail), to)


def events(x, gap=.18, over=9, least=.05, most=.6, high=60):
    """Where something happens: [(start, end)] in samples, by a level that rises `over` dB above what is round it."""
    y = hp(x, high)
    e = 20 * np.log10(level(y, .012))
    floor = np.percentile(e, 25)
    top = np.percentile(e, 99)
    th = max(floor + over, top - 22)
    on = e > th
    out, i = [], 0
    n = len(x)
    while i < n:
        if not on[i]:
            i += 1
            continue
        j = i
        last = i
        while j < n and j - last < gap * SR:
            if on[j]:
                last = j
            j += 1
        a = max(0, i - int(.008 * SR))
        z = min(n, last + int(.06 * SR), a + int(most * SR))
        if z - a > least * SR:
            out.append((a, z))
        i = max(j, z)
    return out


def steps(x, n=6, most=.42, high=70, gap=.13, over=8):
    """The n most alike of the footsteps in a recording: a stray scuff or a stumble is left out."""
    E = events(x, gap, over, .05, most, high)
    y = hp(x, high)
    P = [y[a:b] for a, b in E]
    if not P:
        return []
    L = np.array([20 * np.log10(np.sqrt(np.mean(p * p)) + 1e-9) for p in P])
    D = np.array([len(p) / SR for p in P])
    far = np.abs(L - np.median(L)) / 3 + np.abs(D - np.median(D)) / .1
    keep = sorted(np.argsort(far)[:n])
    return [fade(P[k], .002, .05) for k in keep]


def denoise(x, amount=12, n=2048):
    f, t, Z = stft(x, SR, nperseg=n, noverlap=n * 3 // 4)
    M = np.abs(Z)
    e = M.sum(0)
    still = M[:, e <= np.percentile(e, 15)]
    N = still.mean(1, keepdims=True) * 1.6
    G = np.clip((M - N) / (M + 1e-12), 0, 1) ** .7
    G = gaussian_filter1d(gaussian_filter1d(G, 1.2, axis=0), 1.5, axis=1)
    G = np.maximum(G, db(-amount))
    _, y = istft(Z * G, SR, nperseg=n, noverlap=n * 3 // 4)
    return y[:len(x)] if len(y) >= len(x) else np.pad(y, (0, len(x) - len(y)))


def loop(x, L, xf, power=True):
    """x (at least L + xf long) → L samples that go round: the end is faded over into what came before the start."""
    m = int(xf * SR)
    n = int(L * SR)
    y = x[m:m + n].copy()
    t = np.linspace(0, 1, m)
    a, b = (np.cos(t * np.pi / 2), np.sin(t * np.pi / 2)) if power else (1 - t, t)
    y[-m:] = y[-m:] * a + x[:m] * b
    return y


def even(x, slow=1.5, most=6, strength=.7):
    """Evens out slow swells and passing events (at most `most` dB either way): a loud moment is what gives a loop away."""
    e = level(x, slow)
    g = (np.exp(np.mean(np.log(e))) / e) ** strength
    return x * np.clip(g, db(-most * 1.6), db(most))


def quietest(x, L, by=.5):
    """Where the most even stretch of L seconds begins (s)."""
    e = 20 * np.log10(level(x, .25)[::int(by * SR)])
    n = int(L / by)
    if len(e) <= n:
        return 0
    s = [e[i:i + n].std() + .25 * (e[i:i + n].max() - np.median(e[i:i + n])) for i in range(len(e) - n)]
    return int(np.argmin(s)) * by


def bed(x, L=20, a=None, xf=2., high=50, low=None, flat=.7, to=-24, quiet=0, slow=1.5):
    have = len(x) / SR
    xf = min(xf, have * .2)
    L = min(L, have - xf - .02)
    if a is None:
        a = quietest(x, L + xf)
    x = cut(x, a, a + L + xf + .02)
    if high:
        x = hp(x, high)
    if low:
        x = lp(x, low)
    if quiet:
        x = denoise(x, quiet)
    if flat:
        x = even(x, slow, 8, flat)
    y = loop(x, L, xf)
    return rms(y, to)


# ------------------------------------------------------------------------------------------------------------- engines
def track(x, lo, hi, hop=.02, win=.12):
    """The pitch of a steady hum, from moment to moment, by autocorrelation: (times, Hz)."""
    q = 4  # a quarter of the samples will do, with the top of the curve found between them
    y, sr = resample_poly(lp(x, 900), 1, q), SR / q
    n, h = int(win * sr), int(hop * sr)
    a, b = int(sr / hi), int(sr / lo) + 2
    T, F = [], []
    was = None
    for i in range(0, len(y) - n - b, h):
        w = y[i:i + n]
        w = w - w.mean()
        V = np.lib.stride_tricks.sliding_window_view(y[i + a:i + b + n - 1], n)
        c = V @ w / (np.sqrt(np.dot(w, w) * (V * V).sum(1)) + 1e-9)
        d = c - .35 * np.abs(np.log2(np.arange(a, a + len(c)) / was)) if was is not None else c
        k = int(np.clip(np.argmax(d), 1, len(c) - 2))
        l, m, r = c[k - 1:k + 2]
        k = k + a + np.clip(.5 * (l - r) / (l - 2 * m + r - 1e-12), -.5, .5)
        was = k
        T.append((i + n / 2) / sr)
        F.append(sr / k)
    return np.array(T), np.array(F)


def engine(x, a, b, lo, hi, per, L=2.4, high=35, low=None, to=-18, xf=.35):
    """An engine held at one speed between a and b (s). lo, hi: where its loudest regular beat is looked for (Hz); per: how
    many of those beats a turn of the crank makes. → (a loop of about L seconds, rpm). The small wander of its pitch is
    taken out by running the recording a little faster or slower where it wanders, so that the join is not heard."""
    x = cut(x, a, b)
    x = hp(x, high)
    if low:
        x = lp(x, low)
    T, F = track(x, lo, hi)
    F = gaussian_filter1d(F, 3)
    f0 = float(np.median(F))
    F = np.clip(F, f0 * .7, f0 * 1.4)
    f = np.interp(np.arange(len(x)) / SR, T, F)
    phase = np.cumsum(f) / SR  # in beats
    at = np.interp(np.arange(0, phase[-1], f0 / SR), phase, np.arange(len(x)))
    y = np.interp(at, np.arange(len(x)), x)
    beat = SR / f0
    cyc = beat * per * 2  # a four-stroke comes round every two turns
    if len(y) < (L + xf) * SR + 10:
        y = weave(even(y, .25, 4, .8), cyc, int((L + xf + .1) * SR))
    m = round(xf * SR / cyc) * cyc
    n = round(min(L * SR, len(y) - m - 10) / cyc) * cyc
    if n < cyc * 4:
        raise ValueError(f'too short: {len(y) / SR:.2f} s')
    # the best join: a few cycles' shift at most
    M, N = int(m), int(n)
    y = even(y[:M + N + 8], .25, 4, .8)
    z = loop(y, N / SR, M / SR, power=False)[:N]
    return rms(z, to), f0 / per * 60


def weave(y, cyc, want, seed=5):
    """A longer run of an engine out of a short one: a few turns at a time from here and there in it, each faded over into
    the next on the same point of the turn, so that what is heard does not come round and round like a note."""
    r = np.random.RandomState(seed)
    have = int(len(y) / cyc) - 1
    over = max(1, round(.03 * SR / cyc))
    f = int(over * cyc)
    out, end, was = np.zeros(want + int(have * cyc) + f + 10), 0, -9
    while end < want:
        n = min(have - over, max(over + 1, r.randint(2, 6) + over))
        at = [k for k in range(0, have - n - over + 1) if abs(k - was) > 1] or [0]
        k = at[r.randint(len(at))]
        was = k + n
        i, m = int(round(k * cyc)), int(round(n * cyc))
        g = y[i:i + m + f].copy()
        t = np.linspace(0, 1, f)
        if end:
            g[:f] *= t
        g[-f:] *= 1 - np.linspace(0, 1, f)
        j = int(round(round(end / cyc) * cyc))
        out[j:j + len(g)] += g
        end = j + m
    return out[:want]


def seam(y):
    """How far the join of a loop stands out, against the rest of it: about 1 where it cannot be told."""
    z = np.concatenate([y[-2205:], y[:2205]])
    d = np.abs(np.diff(z))
    r = np.abs(np.diff(y))
    return float(d[2195:2215].max() / (np.percentile(r, 99.5) + 1e-9))
