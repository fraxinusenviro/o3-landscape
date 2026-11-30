#!/usr/bin/env python3
"""Sky light for the vegetation, from a photographed sky: 9 spherical-harmonic coefficients of an HDRI's irradiance.

  python3 tools/build-sky-sh.py <equirectangular .hdr>      (Radiance RGBE; e.g. a Poly Haven HDRI, CC0)

Prints a GLSL array for app.js (SKY_SH). The sun's disc is clamped out — the renderer lights with its own sun — and the
panorama is turned so its sun stands at azimuth +X, so the shader can turn the sky to wherever the scene's sun is. The
result is scaled so a surface facing straight up receives 1 (luminance); the shader sets the level. Y is up.
"""
import sys, numpy as np

def read_hdr(path):
    f = open(path, 'rb'); assert f.readline().startswith(b'#?')
    while f.readline().strip(): pass
    dims = f.readline().split(); H, W = int(dims[1]), int(dims[3])
    data = np.frombuffer(f.read(), np.uint8); out = np.zeros((H, W, 4), np.uint8); p = 0
    for y in range(H):
        assert data[p] == 2 and data[p + 1] == 2; p += 4
        for c in range(4):
            x = 0
            while x < W:
                n = int(data[p]); p += 1
                if n > 128: n -= 128; out[y, x:x + n, c] = data[p]; p += 1
                else: out[y, x:x + n, c] = data[p:p + n]; p += n
                x += n
    e = out[..., 3].astype(np.float64)
    return out[..., :3] * np.where(e > 0, np.ldexp(1.0, (e - 136).astype(int)), 0)[..., None]

img = read_hdr(sys.argv[1]); H, W, _ = img.shape
lum = img @ [0.2126, 0.7152, 0.0722]
sx = np.unravel_index(np.argmax(lum), lum.shape)[1]                      # the sun's column
cap = 6 * np.median(lum[: H // 2]); img = img * np.minimum(1, cap / np.maximum(lum, 1e-9))[..., None]   # no sun disc
th = (np.arange(H) + .5) / H * np.pi; ph = ((np.arange(W) + .5 - sx) / W) * 2 * np.pi                    # sun at azimuth 0
st, ct = np.sin(th)[:, None], np.cos(th)[:, None]
x, y, z = st * np.cos(ph)[None, :], ct * np.ones((1, W)), st * np.sin(ph)[None, :]
dw = (np.pi / H) * (2 * np.pi / W) * st * np.ones((1, W))
Y = [0.282095 + 0 * x, 0.488603 * y, 0.488603 * z, 0.488603 * x, 1.092548 * x * y, 1.092548 * y * z, 0.315392 * (3 * z * z - 1) * 0 + 0.315392 * (3 * y * y - 1), 1.092548 * x * z, 0.546274 * (x * x - z * z)]
A = [np.pi, 2.094395, 2.094395, 2.094395, 0.785398, 0.785398, 0.785398, 0.785398, 0.785398]       # cosine-lobe convolution
# irradiance/pi as a polynomial in the normal: E(n) = sum_k c_k * basis_k(n), basis as in Y above without its constant
K = [0.282095, 0.488603, 0.488603, 0.488603, 1.092548, 1.092548, 0.315392, 1.092548, 0.546274]
co = np.array([[(img[..., c] * Yk * dw).sum() * Ak * Kk / np.pi for c in range(3)] for Yk, Ak, Kk in zip(Y, A, K)])
up = co[0] + co[1] + co[6] * 2          # n = (0,1,0): 1, y, (3y²−1)
co /= up @ [0.2126, 0.7152, 0.0722]
print('// basis: 1, y, z, x, xy, yz, 3y²−1, xz, x²−z²   (sun at +x)')
print('const vec3 SKY_SH[9]=vec3[9](' + ','.join('vec3(%.3f,%.3f,%.3f)' % tuple(c) for c in co) + ');')
n = lambda v: co[0] + co[1] * v[1] + co[2] * v[2] + co[3] * v[0] + co[4] * v[0] * v[1] + co[5] * v[1] * v[2] + co[6] * (3 * v[1] ** 2 - 1) + co[7] * v[0] * v[2] + co[8] * (v[0] ** 2 - v[2] ** 2)
for name, v in [('up', (0, 1, 0)), ('down', (0, -1, 0)), ('to sun', (1, 0, 0)), ('from sun', (-1, 0, 0)), ('side', (0, 0, 1))]: print('//', name, np.round(n(v), 3))
