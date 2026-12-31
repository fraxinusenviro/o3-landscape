/* OZONE — THE STREETS' CARS (2.3): ten passenger cars and ten service vehicles (a taxi, a police car, a post van, an
 * ambulance, road and tow trucks, a garbage truck, a fire engine, a city bus and a school bus), from the "Generic passenger car
 * pack" and the "Generic civil service vehicles pack" by Comrade1280 (Sketchfab, CC BY 4.0),
 * made ready by tools/pack-cars.py: library/cars.bin holds each at two levels of detail, library/cars.jpg their pictures and
 * cars_m.jpg where the paint is, so each can be any colour. islandflight.js draws them in the City Explorer; until they are
 * read, or where they cannot be, the drawn car of cityactivity.js stands in, as it does far off.
 *   OzoneCars.decode(buffer)     → { cell, across, layers, cars: [{ name, length, lods: [{ verts, index }] }] }, the vertices in
 *                                  cityactivity.js's layout: position 3, (u, v, layer) 3, normal 3, part, hub x, hub height or glow, gloss
 *   OzoneCars.load(gl, make)     → { on, cars, tex }: make(verts, index) builds a level's buffers */
(function (root) {
  'use strict';
  const VERTEX = 13, GLASS = [0.05, 0.07, 0.085], GLOSS = { 1: 0.95, 20: 0.6, 21: 0.25, 22: 0.85, 23: 0.7, 24: 0.4, 25: 0.8 };
  function decode(buf) {
    const d = new DataView(buf), n = d.getUint32(0, true), H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), at = 4 + n;
    const cars = H.cars.map((c) => ({ name: c.name, length: c.length, lods: c.lods.map((l) => {
      const v = new Float32Array(l.verts * VERTEX), o0 = at + l.at;
      for (let i = 0; i < l.verts; i++) {
        const o = o0 + i * 20, p = i * VERTEX, part = d.getUint8(o + 9), layer = d.getInt16(o + 18, true);
        for (let q = 0; q < 3; q++) { v[p + q] = d.getInt16(o + q * 2, true) / 1000; v[p + 6 + q] = d.getInt8(o + 6 + q) / 127; }
        if (part === 1) v.set(GLASS, p + 3); else { v[p + 3] = d.getInt16(o + 10, true) / 4096; v[p + 4] = d.getInt16(o + 12, true) / 4096; v[p + 5] = layer; }
        v[p + 9] = part; v[p + 10] = part === 1 ? 9 : d.getInt16(o + 14, true) / 1000; /* 9: glass that is not the drawn car's, left as it is by the vertex shader */ v[p + 11] = part === 22 ? 1 : part === 23 ? 2 : part === 25 ? 3 : d.getInt16(o + 16, true) / 1000; v[p + 12] = GLOSS[part] || 0;
      }
      return { verts: v, index: new Uint16Array(buf.slice(o0 + l.verts * 20, o0 + l.verts * 20 + l.tris * 6)) };
    }) }));
    return { cell: H.cell, across: H.across, layers: H.layers, cars };
  }
  let bytes = null; // read once a page
  const image = (src) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('no picture ' + src)); im.src = src; });
  function load(gl, make) {
    const P = { on: false, cars: [], tex: null }; if (typeof fetch === 'undefined' || typeof Image === 'undefined') return P;
    bytes = bytes || fetch('library/cars.bin').then((r) => { if (!r.ok) throw new Error('cars.bin ' + r.status); return r.arrayBuffer(); }).then(decode);
    bytes.catch(() => { bytes = null; });
    Promise.all([bytes, image('library/cars.jpg'), image('library/cars_m.jpg')]).then(async ([H, pic, mask]) => {
      const small = root.matchMedia && root.matchMedia('(pointer:coarse)').matches, S = small ? 256 : 512, T = gl.TEXTURE_2D_ARRAY, cv = document.createElement('canvas'); cv.width = cv.height = S;
      const g = cv.getContext('2d', { willReadFrequently: true }), kept = (f) => { const was = gl.getParameter(gl.TEXTURE_BINDING_2D_ARRAY); f(); gl.bindTexture(T, was); };
      if (gl.isContextLost()) return; const tex = gl.createTexture();
      kept(() => { gl.bindTexture(T, tex); gl.texStorage3D(T, Math.log2(S) + 1, gl.RGBA8, S, S, H.layers); gl.texParameteri(T, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(T, gl.TEXTURE_WRAP_T, gl.REPEAT); gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, gl.LINEAR); const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(T, an.TEXTURE_MAX_ANISOTROPY_EXT, 4); });
      for (let l = 0; l < H.layers; l++) {
        const x = l % H.across, y = Math.floor(l / H.across), cut = (im) => { const c = im.width / H.across; g.drawImage(im, x * c, y * c, c, c, 0, 0, S, S); return g.getImageData(0, 0, S, S).data; };
        const a = cut(pic), m = cut(mask); for (let i = 0; i < a.length; i += 4) a[i + 3] = m[i];
        kept(() => { gl.bindTexture(T, tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texSubImage3D(T, 0, 0, 0, l, S, S, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(a.buffer)); });
        if (l % 4 === 3) { await new Promise((r) => setTimeout(r, 0)); if (gl.isContextLost() || !gl.isTexture(tex)) return; }
      }
      kept(() => { gl.bindTexture(T, tex); gl.generateMipmap(T); });
      P.cars = H.cars.map((c) => ({ name: c.name, length: c.length, lods: c.lods.map((l) => make(l.verts, l.index)) })); if (root.OzoneCarDamage) P.shapes = H.cars.map((c) => root.OzoneCarDamage.field(c.lods[0].verts, c.lods[0].index)); /* (4.7) what each is to stand on, and to dent */ P.tex = tex; P.on = true;
    }).catch((e) => console.warn('[cars] the streets keep their drawn cars: ' + (e.message || e)));
    return P;
  }
  root.OzoneCars = { decode, load, VERTEX };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.OzoneCars;
})(typeof window !== 'undefined' ? window : globalThis);
