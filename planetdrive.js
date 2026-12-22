/* OZONE — driving on the planet (the globe view's DRIVE mode). Two parts:
 *   car(world, id, dir, fwd)  a vehicle on the sphere, as numbers only (no drawing; the tests drive it): four wheels that
 *                             each find the ground under them (the road's deck on a bridge), a body pitched and rolled to
 *                             them, an engine, brakes and steering, the slope's pull, flight off a crest and landing.
 *                             The ground decides the going: a road is fast and grips; grass and soil less; scree and
 *                             rock slower; water drags, and too deep stops the engine (back out, or put it on a road).
 *   model(id)                 the vehicle's own model file (vehicles/, read by app.js's parseGLB, coloured by drive.js's
 *                             materials): its body, and its four wheels about their own middles, to be turned and steered.
 * Car space is drive.js's: x to the driver's right, y up from the ground the wheels stand on, z forward. */
/* global parseGLB, OzoneControls */
(function (root, factory) {
  const api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.OzonePlanetDrive = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(a[0], a[1], a[2]);
  const unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const tangent = (v, u) => { const d = dot(v, u); return unit([v[0] - u[0] * d, v[1] - u[1] * d, v[2] - u[2] * d]); };
  /* The vehicles (their sizes are drive.js's, read from the same model files): WB wheelbase, TR track, WR wheel radius, half
   * the body's [width, length], eye the driver's eye in car space, cam the chase view [height, distance], and how it goes:
   * power, top (speed), grip, climb, rough (0…1: how little it is slowed off the road; an ATV hardly is). WW the tyre's width. paint: the body's colour, where the file leaves it to the paint. */
  const SPECS = {
    raptor: { name: 'Raptor 4×4', glb: 'vehicles/raptor_4x4_mobile.glb', WB: 3.57, TR: 1.98, WR: 0.512, half: [1.18, 2.95], eye: [-0.47, 1.78, 0.29], cam: [1.9, 8.6], power: 1.15, top: 1.08, grip: 1.1, climb: 1.3, WW: 0.45, paint: [0.22, 0.23, 0.24] },
    atv: { name: 'ATV', glb: 'vehicles/atv_4x4_mobile.glb', WB: 1.46, TR: 1.01, WR: 0.337, half: [0.72, 1.27], eye: [0, 1.74, -0.14], cam: [1.25, 5.4], power: 1.25, top: 0.85, grip: 1.25, climb: 1.35, rough: 0.6, WW: 0.28, paint: [0.3, 0.34, 0.17],
      // Its rider (drawn by planetview.js; posed by figure.js): the saddle, the footboards (the ankles) and the grips, the file's own coordinates (+x the left).
      rider: { hip: [0, 1.145, -0.3], feet: [[0.43, 0.615, -0.045], [-0.43, 0.615, -0.045]], grips: [[0.385, 1.248, 0.205], [-0.385, 1.248, 0.205]], lean: 0.3 } },
    // The Subaru (CC BY 4.0, 007: see About ▸ Model credits), and the BMW, whose file is the driver's own (ownvehicle.js).
    wrx: { name: 'Subaru WRX STI', glb: 'vehicles/wrx_sti.glb', WB: 2.647, TR: 1.49, WR: 0.326, WW: 0.264, half: [0.99, 2.3], eye: [-0.37, 1.14, -0.12], cam: [1.35, 6.4], power: 1.45, top: 1.42, grip: 1.2, climb: 0.95, paint: [0.03, 0.13, 0.46] },
    bmw1m: { name: 'BMW 1M (your file)', own: { title: 'AC - Bmw 1m [FREE]', source: 'https://sketchfab.com/3d-models/ac-bmw-1m-free-f0ac8fa9bf1e4d79a03a4a3ea6d24afa', has: ['WHEEL_LF', 'WHEEL_RR'] }, scale: 0.85, WB: 2.632, TR: 1.49, WR: 0.33, WW: 0.266, half: [0.98, 2.17], eye: [-0.36, 1.13, -0.2], cam: [1.35, 6.2], power: 1.5, top: 1.46, grip: 1.12, climb: 0.85, paint: [0.86, 0.3, 0.05] },
    // The AT-ST walker (CC BY 4.0, smithson17: see About ▸ Model credits): legs, not wheels — a skinned model (figure.js) played in
    // its own walk, paced by the ground covered (`walker.pace`, m a turn of the clip). Its "wheels" are where its feet stand; it
    // wades water to `wade` m before it stops.
    atst: { name: 'AT-ST walker', glb: 'vehicles/at_st.glb', walker: { height: 8.6, pace: 33.3, clips: { idle: 'Stationary pose', walk: 'Walking action' } }, WB: 3.0, TR: 2.6, WR: 0.35, half: [2.0, 3.0], eye: [0, 7.3, 2.2], cam: [8.5, 21], power: 1.2, top: 0.3, grip: 1.4, climb: 1.5, wade: 4, paint: [0.5, 0.5, 0.5] },

  };
  const G = 9.8, WHEELS = [[-1, 1], [1, 1], [-1, -1], [1, -1]]; // [side, end]: front-left, front-right, rear-left, rear-right

  /** What lies under a point (unit direction d): the height to stand on, how deep the water over it is, and the going. */
  function under(world, d, out) {
    const w = world.water(d[0], d[1], d[2], 0.6, out.wq); let h = out.wq[1], deep = w ? Math.max(0, out.wq[0] - out.wq[1]) : 0, road = false, bridge = false;
    const RD = world.roads; if (RD) { const q = RD.ask(d[0], d[1], d[2]); if (q.d < q.w / 2 + 0.4) { road = true; if (q.bridge) { bridge = true; h = Math.max(h, q.h); deep = 0; } } }
    out.h = h; out.deep = deep; out.road = road; out.bridge = bridge; return out;
  }
  /** The going on bare ground off the road, by the biome and the slope: [grip, rolling resistance, top speed (m/s)]. */
  function going(world, d, h, slope, rough) {
    const b = world.biome(d[0], d[1], d[2], h, 0), rocky = /rock|alpine|volcanic|badlands|glass|ice|tundra|^reg$/.test(b), sand = /desert|cactus|beach|erg|plowed/.test(b), wet = /mangrove|jungle|cloudforest/.test(b);
    let g = [0.8, 0.045, 22]; if (rocky) g = [0.7, 0.06, 15]; if (sand) g = [0.6, 0.09, 14]; if (wet) g = [0.62, 0.08, 13]; if (b === 'ice') g = [0.25, 0.02, 18];
    if (rough) g = [g[0] + (1 - g[0]) * rough * 0.7, g[1] * (1 - rough * 0.75), g[2] + (34 - g[2]) * rough];
    if (slope > 0.6) { g[0] *= 0.7; g[2] *= 0.6; } return g;
  }

  const nav = () => (typeof OzoneControls !== 'undefined' ? OzoneControls : require('./controls.js'));

  /** A vehicle standing at `dir` (a unit direction), facing `fwd` (a direction along the ground). */
  function car(world, id, dir, fwd) {
    const S = SPECS[id] || SPECS.raptor, R = world.R, W = [0, 1, 2, 3].map(() => ({ wq: [0, 0, 0, 0], h: 0, deep: 0, road: false, bridge: false }));
    const C = { id, spec: S, pos: null, fwd: null, up: null, right: null, v: 0, vz: 0, alt: 0, steer: 0, corner: 0, pitch: 0, roll: 0, spin: 0, air: false, road: false, deep: 0, stalled: false, odo: 0, ground: 0, wheelH: [0, 0, 0, 0], land: 0 };
    const at = (u, f, r, sx, sz) => unit([u[0] * R + r[0] * sx * S.TR / 2 + f[0] * sz * S.WB / 2, u[1] * R + r[1] * sx * S.TR / 2 + f[1] * sz * S.WB / 2, u[2] * R + r[2] * sx * S.TR / 2 + f[2] * sz * S.WB / 2]);
    function feel() { // the ground under each wheel, and the body set on them
      const u = C.up, f = C.fwd, r = C.right; let road = 0, deep = 0;
      for (let i = 0; i < 4; i++) { under(world, at(u, f, r, WHEELS[i][0], WHEELS[i][1]), W[i]); C.wheelH[i] = W[i].h; if (W[i].road) road++; deep = Math.max(deep, W[i].deep); }
      const front = (W[0].h + W[1].h) / 2, rear = (W[2].h + W[3].h) / 2, left = (W[0].h + W[2].h) / 2, rightH = (W[1].h + W[3].h) / 2;
      C.road = road >= 2; C.deep = deep; return { mean: (front + rear) / 2, pitch: Math.atan2(front - rear, S.WB), roll: Math.atan2(rightH - left, S.TR) };
    }
    function place(d, f) {
      C.up = unit(d); C.fwd = tangent(f, C.up); C.right = cross(C.fwd, C.up); const g = feel(); C.alt = g.mean; C.ground = g.mean; C.pitch = g.pitch; C.roll = g.roll; C.vz = 0; C.v = 0; C.air = false; C.stalled = false; C.pos = C.up.map((x) => x * (R + C.alt));
    }
    place(dir, fwd || [0, 1, 0]);
    /** One step of dt seconds. ctl: { throttle: -1..1 (back is a brake while it rolls forward, then reverse), brake: 0..1, steer: -1..1 (right +) }. */
    function step(dt, ctl) {
      const n = Math.max(1, Math.ceil(dt / 0.02)), h = dt / n;
      for (let k = 0; k < n; k++) {
        const g = feel(), slope = Math.hypot(Math.tan(g.pitch), Math.tan(g.roll)), go = C.road ? [1.05, 0.015, 38] : going(world, C.up, g.mean, slope, S.rough);
        const wade = S.wade || S.WR * 2.6, grip = go[0] * S.grip, top = go[2] * S.top * (C.deep > 0.05 ? clamp(1 - C.deep / wade, 0.08, 1) : 1);
        C.stalled = C.deep > wade; const thr = C.stalled ? 0 : clamp(ctl.throttle || 0, -1, 1), brake = clamp(ctl.brake || 0, 0, 1);
        // Along the way: the engine (weaker as the speed nears the top, none up a slope too steep to climb), the brakes, the slope's pull, rolling and air.
        let a = 0; if (!C.air) {
          if (thr > 0 && C.v >= -0.3) a += thr * 6.5 * S.power * Math.min(1, grip) * clamp(1 - C.v / top, 0, 1) * (Math.tan(g.pitch) > 0.62 * S.climb ? 0.15 : 1);
          else if (thr < 0 && C.v <= 0.3) a += thr * 3.5 * S.power * clamp(1 + C.v / 8, 0, 1);
          a -= G * Math.sin(g.pitch) * (Math.abs(Math.sin(g.pitch)) < 0.08 * grip && !thr && Math.abs(C.v) < 0.5 ? 0 : 1); // a car held on a gentle slope by its brakes stays (one rolling feels the slope)
          C.v += a * h; a = 0; // the engine and the slope first, then the brakes take off what they can (so they hold a car on a hill)
          const stop = (thr < 0 && C.v > 0.3 ? -thr : thr > 0 && C.v < -0.3 ? thr : 0) + brake; if (stop > 0) { const d = 9 * grip * stop * h; C.v = Math.abs(C.v) <= d ? 0 : C.v - Math.sign(C.v) * d; }
          // Off the throttle the engine brakes (about 1 m/s², as drive.js and an island's vehicles slow when let go): without it a car
          // rolled on and on at nearly the speed it had, as if a cruise control held it.
          const rr = go[1] + (C.deep > 0.05 ? (0.4 + C.deep) * S.WR * 2.6 / wade : 0); if (C.v !== 0) { const d = (rr * G + 0.0012 * C.v * C.v + (thr ? 0 : 0.75 + 0.012 * Math.abs(C.v))) * h; C.v = Math.abs(C.v) <= d && !thr ? 0 : C.v - Math.sign(C.v) * Math.min(Math.abs(C.v), d); }
        }
        C.v += a * h; C.v = clamp(C.v, -9, 60);
        // Steering (controls.js): the wheels turn as far as the grip holds at the speed; hard over, it slows for the corner.
        const NAV = nav(), hold = G * grip * 0.95, st = clamp(ctl.steer || 0, -1, 1); C.corner += (Math.abs(st) - C.corner) * (1 - Math.exp(-7 * h));
        if (!C.air) { const vc = NAV.cornerSpeed(C.corner, hold, C.road ? 0 : 13); if (Math.abs(C.v) > vc) C.v -= Math.sign(C.v) * Math.min(Math.abs(C.v) - vc, 8 * Math.min(1, grip) * h); }
        const want = st * NAV.steerLock(C.v, S.WB, hold); C.steer += clamp(want - C.steer, -3 * h, 3 * h);
        let yr = C.air ? 0 : C.v * Math.tan(C.steer) / S.WB; const lim = hold / Math.max(Math.abs(C.v), 0.5); yr = clamp(yr, -lim, lim);
        const ya = yr * h, cy = Math.cos(ya), sy = Math.sin(ya); C.fwd = unit([C.fwd[0] * cy + C.right[0] * sy, C.fwd[1] * cy + C.right[1] * sy, C.fwd[2] * cy + C.right[2] * sy]);
        // Over the ground, on the sphere: the way ahead is carried with it.
        const s = C.v * h * Math.cos(g.pitch), P = [C.up[0] * R + C.fwd[0] * s, C.up[1] * R + C.fwd[1] * s, C.up[2] * R + C.fwd[2] * s]; C.up = unit(P); C.fwd = tangent(C.fwd, C.up); C.right = cross(C.fwd, C.up); C.odo += Math.abs(s); C.spin += s / S.WR;
        // Up and down: on the ground it rides it; off a crest faster than it falls, it flies, and lands.
        const g2 = feel(); C.vz -= G * h; C.alt += C.vz * h;
        if (C.alt <= g2.mean) { const gv = (g2.mean - C.ground) / h; if (C.air) { C.land = Math.max(C.land, clamp(-C.vz / 8, 0, 1)); C.v *= C.vz < -6 ? 0.9 : 1; } C.alt = g2.mean; C.vz = clamp(gv, -Math.abs(C.v) * 0.8 - 1, Math.abs(C.v) * 0.8 + 1); C.air = false; }
        else C.air = C.alt - g2.mean > 0.08; C.ground = g2.mean;
        const kp = Math.min(1, h * (C.air ? 1.5 : 12)); C.pitch += (g2.pitch - C.pitch) * kp; C.roll += (g2.roll - C.roll) * kp; C.land = Math.max(0, C.land - h * 2);
      }
      C.pos = C.up.map((x) => x * (R + C.alt));
    }
    /** The body's axes in the planet's frame: [right, up, forward], pitched and rolled to the ground. */
    function axes() {
      const f0 = C.fwd, u0 = C.up, r0 = C.right, cp = Math.cos(C.pitch), sp = Math.sin(C.pitch), f = unit([f0[0] * cp + u0[0] * sp, f0[1] * cp + u0[1] * sp, f0[2] * cp + u0[2] * sp]), u1 = unit([u0[0] * cp - f0[0] * sp, u0[1] * cp - f0[1] * sp, u0[2] * cp - f0[2] * sp]);
      const cr = Math.cos(C.roll), sr = Math.sin(C.roll), r = unit([r0[0] * cr + u1[0] * sr, r0[1] * cr + u1[1] * sr, r0[2] * cr + u1[2] * sr]), u = cross(r, f); return [r, u, f];
    }
    return Object.assign(C, { step, place, axes, get speed() { return C.v; } });
  }

  /* ---------------------------------------------------------------------------------------------------- the model */
  const CACHE = {};
  /** The model of vehicle id: { body: [{ v, color, mat }], wheels: [{ c, parts: [{ v, color, mat }] }] × 4 }, v being
   *  triangles of 6 floats a vertex (where, which way it faces), car space; a wheel's about its own middle c. */
  function model(id) {
    if (!Object.hasOwn(SPECS,id)) id='raptor';
    if (CACHE[id]) return CACHE[id]; const S = SPECS[id] || SPECS.raptor, DV = (typeof DRIVE !== 'undefined' && DRIVE.VEHICLES) ? DRIVE.VEHICLES[id] : null, MAT = (typeof DRIVE !== 'undefined' && DRIVE.MAT) || {};
    return (CACHE[id] = (S.own ? globalThis.OzoneOwnVehicle.bytes(id, S.own, 'BMW 1M') : fetch(S.glb).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); })).then((buf) => parseGLB(buf, S.name, { split: true, noTextures: true })).then(async (file) => {
      const sc = S.scale || 1, srgb = (l) => (l <= 0.0031308 ? l * 12.92 : 1.055 * Math.pow(l, 1 / 2.4) - 0.055), hex = (c) => c.map((q) => Math.round(q * 255).toString(16).padStart(2, '0')).join('');
      const wheelRe = (DV && DV.wheels) || /wheel/i, groups = new Map(), wheelTris = [], lamps = (DV && DV.lamps) || {}, lampLooks = Object.values(lamps);
      /* The colours as the engine's own driving gives them (drive.js loadModel): a part whose colour is in a picture takes the
       * picture's mean colour (a model sorted by material: the Raptor, the ATV) or the picture's colour under each triangle (a
       * model sorted by colour: the pickup), times the material's own colour; the lamps and the glass take their finish's
       * colour, the paint the vehicle's, and glass below the belt line is dark. The file's bare material colour is white
       * where a picture colours it, which drew the tyres, the trim and the bumpers white. */
      const pix = {}; if (typeof createImageBitmap === 'function' && typeof document !== 'undefined' && file.image)
        for (const p of file.parts) if (p.image != null && !pix[p.image]) { try { const bmp = await createImageBitmap(file.image(p.image), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bmp, 0, 0); pix[p.image] = x.getImageData(0, 0, bmp.width, bmp.height); } catch (e) { pix[p.image] = null; } }
      const mean = (im) => { const d = im.data, m = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) { m[0] += d[i]; m[1] += d[i + 1]; m[2] += d[i + 2]; } return m.map((c) => c / (d.length / 4) / 255); };
      for (const p of file.parts) {
        if (DV && DV.mats && DV.mats[p.material] === null) continue; const base = p.color.slice(0, 3).map(srgb), im = pix[p.image], wheel = wheelRe.test(p.node || '');
        const mcol = DV && DV.mats ? (im ? mean(im).map((c, i) => c * p.color[i]) : base) : null;
        for (let t = 0; t < p.idx.length; t += 3) { const tri = []; for (let k = 0; k < 3; k++) { const o = p.idx[t + k] * 8; tri.push(-p.v[o] * sc, p.v[o + 1] * sc, p.v[o + 2] * sc, -p.v[o + 3], p.v[o + 4], p.v[o + 5]); }
          let col = base, look = lamps[p.material];
          if (mcol) { col = mcol; look = look || DV.mats[p.material]; }
          else if (im) { const o = p.idx[t] * 8, u = p.v[o + 6] - Math.floor(p.v[o + 6]), w = p.v[o + 7] - Math.floor(p.v[o + 7]), i = (Math.min(im.height - 1, Math.floor(w * im.height)) * im.width + Math.min(im.width - 1, Math.floor(u * im.width))) * 4;
            col = [0, 1, 2].map((c) => im.data[i + c] / 255 * p.color[c]); const h = hex(col); look = look || (DV && DV.paint === h ? 'paint' : DV && DV.looks ? DV.looks[h] : null); }
          else if (DV && !look) { const h = hex(base); look = (DV.looks && DV.looks[h]) || (DV.paint === h ? 'paint' : null); }
          look = look || 'trim'; if (look === 'glass' && DV && DV.belt && Math.min(tri[1], tri[7], tri[13]) < DV.belt) look = 'dark';
          const color = look === 'paint' ? S.paint : (look === 'glass' || lampLooks.includes(look)) && MAT[look] ? MAT[look][0] : col;
          const mat = (MAT[look] && MAT[look][1]) || [0.25, 18, 0, 0], key = color.map((c) => c.toFixed(3)).join(',') + '|' + mat.join(',');
          if (wheel) wheelTris.push({ tri, color, mat, key }); else { let g = groups.get(key); if (!g) groups.set(key, g = { v: [], color: [...color, 1], mat }); for (const x of tri) g.v.push(x); } } }
      // The wheels: sorted to the corners by which side and which end of the vehicle they are on; each about its own middle.
      const corners = [[], [], [], []]; for (const w of wheelTris) { const cx = (w.tri[0] + w.tri[6] + w.tri[12]) / 3, cz = (w.tri[2] + w.tri[8] + w.tri[14]) / 3; corners[(cx > 0 ? 1 : 0) + (cz < 0 ? 2 : 0)].push(w); }
      const wheels = corners.map((list, i) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const w of list) for (let k = 0; k < 18; k += 6) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], w.tri[k + c]); hi[c] = Math.max(hi[c], w.tri[k + c]); }
        const c = list.length ? lo.map((l, q) => (l + hi[q]) / 2) : [WHEELS[i][0] * S.TR / 2, S.WR, WHEELS[i][1] * S.WB / 2], parts = new Map();
        for (const w of list) { let g = parts.get(w.key); if (!g) parts.set(w.key, g = { v: [], color: [...w.color, 1], mat: w.mat }); for (let k = 0; k < 18; k += 6) g.v.push(w.tri[k] - c[0], w.tri[k + 1] - c[1], w.tri[k + 2] - c[2], w.tri[k + 3], w.tri[k + 4], w.tri[k + 5]); }
        return { c, parts: [...parts.values()] }; });
      return { body: [...groups.values()], wheels };
    }).catch((e) => { if (S.own) delete CACHE[id]; throw e; }));
  }
  /* ---------------------------------------------------------------------------------------------------- the rig
   * The moving parts as the globe draws them (planetview.js driveDraw / driveRider), as pure pieces, so the island's
   * separate drawing (islandflight.js) moves them the same way: the wheels steered and turning, a walker in its own walk
   * paced by the ground covered, and a rider seated on the ATV. Car space as above (x right, y up, z forward); a 3×3
   * matrix is 9 numbers, column-major (its columns the images of x, y and z). */
  const mul3 = (a, b) => { const r = new Array(9); for (let c = 0; c < 3; c++) for (let q = 0; q < 3; q++) r[c * 3 + q] = a[q] * b[c * 3] + a[3 + q] * b[c * 3 + 1] + a[6 + q] * b[c * 3 + 2]; return r; };
  const apply3 = (m, p) => [m[0] * p[0] + m[3] * p[1] + m[6] * p[2], m[1] * p[0] + m[4] * p[1] + m[7] * p[2], m[2] * p[0] + m[5] * p[1] + m[8] * p[2]];
  /** A wheel's axes: steered by `steer` (rad, right +) about the body's up, then turned by `spin` (rad, rolling forward +) about its own axle. */
  function wheelAxes(steer, spin) {
    const cs = Math.cos(steer), ss = Math.sin(steer), sa = Math.cos(spin), sb = Math.sin(spin);
    return [cs, 0, -ss, ss * sb, sa, cs * sb, ss * sa, -sb, cs * sa];
  }
  /** A walker's gait: `amp` (0 standing … 1 walking) eased toward the speed v (m/s), dt s on (the globe's 0.15 a frame at 60
   *  fps), and the point (0–1) in its walk clip, by the ground covered (the "wheels'" turn `spin` × their radius). */
  function walkerGait(spec, spin, amp, v, dt) {
    const k = 1 - Math.pow(0.85, clamp((dt == null ? 1 / 60 : dt) * 60, 0, 6)), cyc = spin * spec.WR / spec.walker.pace;
    return { amp: amp + (clamp(Math.abs(v) / 0.8, 0, 1) - amp) * k, phase: cyc - Math.floor(cyc) };
  }
  /** Where a skinned model (figure.js; its file's +x is its left) stands in car space: car point = axes × model point + at.
   *  A walker (parsed with figure.js): centred over the vehicle's origin, its soles on the ground. */
  function walkerPlace(W) {
    if (!W.centre) { const lo = [1e9, 1e9], hi = [-1e9, -1e9]; F_IDLE(W); for (let i = 0; i < W.nv; i++) for (const [c, q] of [[0, 0], [2, 1]]) { const x = W.out[i * 8 + c]; lo[q] = Math.min(lo[q], x); hi[q] = Math.max(hi[q], x); } W.centre = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2]; }
    const k = W.scale; return { axes: [-k, 0, 0, 0, k, 0, 0, 0, k], at: [W.centre[0] * k, -W.foot * k, -W.centre[1] * k] };
  }
  const F_IDLE = (W) => { const F = globalThis.OzoneFigure; if (F && W.clips && W.clips.idle && W.clips.idle.tracks) F.skin(W, [[W.clips.idle, 0, 1]]); };
  /** A rider posed by figure.js ride() (→ { k, off }: file point = off + k × model point) in car space. */
  function riderPlace(P) { const k = P.k; return { axes: [-k, 0, 0, 0, k, 0, 0, 0, k], at: [-P.off[0], P.off[1], P.off[2]] }; }
  /** The seat figure.js ride() is given for vehicle spec S (null for a vehicle nobody is seen on). */
  function riderSeat(S) { const r = S && S.rider; return r ? { hip: r.hip, feet: r.feet, grips: r.grips, lean: r.lean, turn: [0, 0, 0, 1] } : null; }
  /** The figure that rides: `want` if it is a model figure, else the Trail rider (as on the globe and in Studio). */
  function riderId(FIGURES, want) { return want && FIGURES && FIGURES[want] && FIGURES[want].glb ? want : 'rider'; }
  /** A body's axes on an island (islandflight.js: y up, heading `yaw` with forward (sin yaw, 0, −cos yaw)), pitched nose-up
   *  by `pitch` and rolled right side up by `roll` (rad). */
  function islandAxes(yaw, pitch, roll) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll || 0), sr = Math.sin(roll || 0);
    return mul3([cy, 0, sy, 0, 1, 0, sy, 0, -cy], mul3([1, 0, 0, 0, cp, -sp, 0, sp, cp], [cr, sr, 0, -sr, cr, 0, 0, 0, 1]));
  }
  const rig = { mul3, apply3, wheelAxes, walkerGait, walkerPlace, riderPlace, riderSeat, riderId, islandAxes };

  /* The vehicle's parts for the island's separate rendering context (islandflight.js), on the processor: the body and
   * each wheel (about its own middle, c) as triangles of 13 floats a vertex (where, colour, which way it faces, specular,
   * gloss, reflectivity, emission: islandtravel.js PROP_STRIDE), or a walker as figure.js parsed it, skinned and drawn each frame. */
  const travelCache={};
  function travelParts(id){
    if(!Object.hasOwn(SPECS,id))id='raptor';
    if(travelCache[id])return travelCache[id];
    const spec=SPECS[id];
    async function load(){
      if(spec.walker){
        const response=await fetch(spec.glb);
        if(!response.ok)throw Error('HTTP '+response.status);
        const W=await globalThis.OzoneFigure.parse({name:spec.name,height:spec.walker.height,clips:spec.walker.clips},await response.arrayBuffer());
        walkerPlace(W);
        return {walker:W};
      }
      const M=await model(id);
      function mesh(parts){
        const vertices=[];
        for(const {v,color,mat} of parts)for(let i=0;i<v.length;i+=6)
          vertices.push(v[i],v[i+1],v[i+2],color[0],color[1],color[2],v[i+3],v[i+4],v[i+5],mat[0],mat[1],mat[2],mat[3]);
        return new Float32Array(vertices);
      }
      return {body:mesh(M.body),wheels:M.wheels.map(w=>({c:w.c,data:mesh(w.parts)}))};
    }
    return travelCache[id]=load().catch(error=>{delete travelCache[id];delete CACHE[id];throw error;});
  }
  // Generated planet roads join at town endpoints. Split only the two
  // roads used for entry and exit so routing stays small on large planets.
  function roadRoute(data,R,from,to){
    const {P,L}=data;
    const point=i=>[P[3*i],P[3*i+1],P[3*i+2]];
    const dist=(a,b)=>R*Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
    let start=-1,finish=-1,bestStart=Infinity,bestFinish=Infinity,startLine=-1;
    for(let l=0;l<L.length-1;l++)for(let i=L[l];i<L[l+1];i++){
      const p=point(i),a=dist(from,p),b=to?dist(to,p):Infinity;
      if(a<bestStart){start=i;bestStart=a;startLine=l;}
      if(b<bestFinish){finish=i;bestFinish=b;}
    }
    if(start<0||bestStart>3000||to&&bestFinish>3000)return null;
    if(!to){
      const left=L[startLine],right=L[startLine+1]-1;
      finish=start-left>right-start?left:right;
    }
    const graph=new Map(),key=i=>point(i).map(v=>Math.round(v*1e7)).join('/');
    const link=(a,b,length)=>{
      const id=key(a);
      if(!graph.has(id))graph.set(id,[]);
      graph.get(id).push({b,a,length});
    };
    for(let l=0;l<L.length-1;l++){
      const a=L[l],b=L[l+1]-1;
      const stops=[...new Set([a,b,...[start,finish].filter(i=>i>a&&i<b)])].sort((a,b)=>a-b);
      for(let i=1;i<stops.length;i++){
        const first=stops[i-1],last=stops[i];
        let length=0;
        for(let j=first+1;j<=last;j++)length+=dist(point(j-1),point(j));
        link(first,last,length);link(last,first,length);
      }
    }
    const origin=key(start),end=key(finish),open=new Set([origin]),cost=new Map([[origin,0]]),prev=new Map();
    while(open.size){
      let node,near=Infinity;
      for(const id of open)if(cost.get(id)<near){node=id;near=cost.get(id);}
      open.delete(node);
      if(node===end)break;
      for(const edge of graph.get(node)||[]){
        const next=key(edge.b),distance=near+edge.length;
        if(distance>=(cost.get(next)??Infinity))continue;
        cost.set(next,distance);prev.set(next,edge);open.add(next);
      }
    }
    if(!prev.has(end))return null;
    const edges=[];
    for(let id=end;id!==origin;){
      const edge=prev.get(id);edges.push(edge);id=key(edge.a);
    }
    const points=[point(start)],lengths=[0];
    for(const {a,b} of edges.reverse()){
      const dir=Math.sign(b-a);
      for(let i=a+dir;dir*(b-i)>=0;i+=dir){
        const p=point(i);lengths.push(lengths.at(-1)+dist(points.at(-1),p));points.push(p);
      }
    }
    function at(distance){
      const d=clamp(distance,0,lengths.at(-1));
      let a=0,b=lengths.length-1;
      while(b-a>1){const m=(a+b)>>1;if(lengths[m]<d)a=m;else b=m;}
      const t=(d-lengths[a])/(lengths[b]-lengths[a]||1);
      return unit(points[a].map((v,j)=>v+(points[b][j]-v)*t));
    }
    return {points,at,length:lengths.at(-1),startGap:bestStart,endGap:to?bestFinish:0};
  }
  return { SPECS, car, model, under, rig, travelParts, roadRoute };
});
