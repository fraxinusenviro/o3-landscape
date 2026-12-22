/* OZONE — driving (classic script after layers.js; shares the explorer's globals).
 *
 * A fourth way to move: a vehicle you drive over the terrain (key 4, or DRIVE in the Move tab and the button bar).
 *
 *  THE VEHICLES  Raptor 4×4 (the default), ATV (with its rider, who is modelled here) and a classic pickup, read from model
 *                files (vehicles/, see loadModel); Trail 4×4 · Monster truck, and the field pickup the Raptor replaced (kept out
 *                of the list, it stands in while the Raptor's file is read or if it cannot be). Each of those is modelled here from smooth-shaded
 *                parts — bodies extruded from their side profiles with rounded corners and bevelled edges, tubes for frames,
 *                cages and suspension, lathed tyres with tread lugs and spoked rims — and drawn with real materials:
 *                clear-coated paint, glass and chrome that reflect the sky and ground and catch the sun, matt plastics and
 *                rubber, lit lamps. Each has its own wheelbase, track, wheel size, suspension travel, power and grip.
 *  THE PHYSICS   Deliberately simple, but it reads the ground: engine force falling off to a top speed, brakes, reverse,
 *                gravity along the slope under the wheels, rolling resistance by surface (paved and gravel roads fast; wet
 *                ground and peat slow; standing water slow and deep water slower), sideways grip that the handbrake lets go,
 *                and a steering lock that tightens with speed. The body sits on the four wheel contacts through a sprung,
 *                damped pose, so it pitches and rolls over the LiDAR's own relief, squats under power and leans out of turns.
 *  WACKY PHYSICS (switch in the Move tab, or G): low gravity, a much stronger engine, bouncy everything. The vehicle leaves
 *                the ground over crests and off its own jump (SPACE), turns in the air (W S pitch, A D roll), bounces when it
 *                lands hard, ricochets off trees, and can land on its roof — R puts it back on its wheels.
 *  OBSTACLES     Tree stems (anything over 3.5 m), snags and large boulders are solid; saplings, shrubs and ferns are driven
 *                over. Building footprints are walls. Switchable.
 *  THE BAR       While driving, a bar above the read-out has a button for each vehicle; N steps to the next (SHIFT+N back).
 *  THE CAMERA    Chase (behind and above, swinging round after the vehicle) or cab (the driver's eye). V switches.
 *
 * Leaving Drive parks the vehicle and puts you on your feet beside it; Drive from nearby gets back in. Nothing here invents
 * terrain: every height the wheels read is the surface the renderer draws. */
const DRIVE = { on: false, spawned: false, x: 0, z: 0, y: 0, heading: 0, vx: 0, vz: 0, vf: 0, steer: 0, spin: 0,
  pitch: 0, roll: 0, vy: 0, vp: 0, vr: 0, wheelY: [0, 0, 0, 0], cab: false, lookYaw: 0, lookPitch: -0.2, lookT: 0, camYaw: 0, eye: [0, 0, 0],
  top: 50, collide: true, colour: 'white', vehicle: 'pickup', wacky: false, air: false, flipped: false, vyw: 0, wp: 0, wr: 0, wy: 0, airT: 0, best: 0, gy: null,
  hit: 0, surface: 'off-road', slope: 0, obst: null, obstSig: '', obstT: 0 };
(function () {
  /* ---------------------------------------------------------------- the vehicles */
  // tag (its button in the vehicle bar) · WB wheelbase · TR track · WR wheel radius · WW tyre width · half [half width, half length] · eye (cab view, car space) ·
  // cam [height, distance] (chase) · power, top, grip, climb (multipliers) · rough (0…1: how little it is slowed off the road) · travel [droop, bump] (m).
  const VEHICLES = {
    // The default truck, from its own model file (see loadModel). Its parts are named by material, so `mats` gives each
    // material's finish (a MAT key; null leaves it out: the clear lens covers, which would hide the lamps behind them) and
    // `lamps` the lit ones; the paint takes the truck colour. `hubs` are the nodes that steer and ride with a wheel without
    // turning (the knuckles and brake calipers). `lite` is the reduced-detail file, read under the Battery saver preset.
    raptor: { name: 'Raptor 4×4', tag: 'RAPTOR', glb: 'vehicles/raptor_4x4.glb', lite: 'vehicles/raptor_4x4_mobile.glb', wheels: /^Wheel_/, hubs: /^Steer_/,
      mats: { 'Graphite satin paint': 'paint', 'Paint highlight': 'enamel', 'Fender polymer': 'trim', 'Black grille': 'trim', 'Window tint': 'glass', 'Glass edge': 'dark', 'Lens clear': null,
        Gunmetal: 'rim', Alloy: 'rim', 'Dark alloy': 'rim', Steel: 'rim', 'Skid plate': 'rim', 'Shock blue': 'enamel', 'Tow red': 'enamel',
        Interior: 'inside', Leather: 'seat', 'Seat fabric': 'seat', 'Orange stitch': 'cloth', Display: 'gauge', 'Screen glyph': 'gauge', Rubber: 'tyre', Tread: 'tyre' },
      lamps: { 'LED white': 'light', Amber: 'amber', 'Red lens': 'red' },
      WB: 3.57, TR: 1.98, WR: 0.512, WW: 0.45, half: [1.18, 2.95], eye: [-0.47, 1.78, 0.29], cam: [1.9, 8.6], power: 1.15, top: 1.08, grip: 1.1, climb: 1.3, travel: [0.22, 0.14] },
    pickup: { name: 'Field pickup', tag: 'PICKUP', hidden: true, WB: 3.3, TR: 1.66, WR: 0.41, WW: 0.28, half: [0.98, 2.7], eye: [-0.38, 1.56, -0.02], cam: [1.55, 7.6], power: 1, top: 1, grip: 1, climb: 1, travel: [0.2, 0.13], lugs: 0, spokes: 5 },
    jeep: { name: 'Trail 4×4', tag: '4×4', WB: 2.42, TR: 1.56, WR: 0.43, WW: 0.32, half: [0.95, 2.05], eye: [-0.36, 1.62, -0.25], cam: [1.6, 7], power: 1.12, top: 0.95, grip: 1.15, climb: 1.3, travel: [0.26, 0.16], lugs: 22, spokes: 6 },
    // The ATV, from its own model file, read like the Raptor. Its handlebars (`bars`, turning about `barsAt`, a point in the
    // file's own coordinates) steer with the front wheels. It is ridden by the walking figure chosen in the Move tab (`riderFigure`,
    // figure.js): the Trail rider in its riding clip, any other figure sat on its saddle (`hip`), feet on the footboards (`feet`,
    // the ankles) and hands on the grips; `rider` models one in code, drawn until that file has been read (see atvRider).
    atv: { name: 'ATV', tag: 'ATV', glb: 'vehicles/atv_4x4.glb', lite: 'vehicles/atv_4x4_mobile.glb', wheels: /^Wheel_/, hubs: /^Steer_/, bars: /^Handlebar__/, barsAt: [0, 1.015, 0.35], riderFigure: { grips: [[0.385, 1.248, 0.205], [-0.385, 1.248, 0.205]], hip: [0, 1.145, -0.3], feet: [[0.43, 0.615, -0.045], [-0.43, 0.615, -0.045]], lean: 0.3 }, rider: (g, h) => atvRider(g, h),
      mats: { 'Olive metallic paint': 'paint', 'Olive accent': 'enamel', 'Fender polymer': 'trim', 'Black grille': 'trim', 'Rack coating': 'trim', Decal: 'enamel', 'Lens clear': null,
        Gunmetal: 'rim', Alloy: 'rim', 'Dark alloy': 'rim', Steel: 'rim', 'Skid plate': 'rim', 'Engine alloy': 'rim', 'Exhaust steel': 'rim', 'Spring red': 'enamel', 'Tow red': 'enamel',
        Leather: 'seat', 'Orange stitch': 'cloth', Display: 'gauge', 'Screen glyph': 'gauge', Rubber: 'tyre', Tread: 'tyre', 'Grip rubber': 'tyre' },
      lamps: { 'LED white': 'light', Amber: 'amber', 'Red lens': 'red' },
      WB: 1.46, TR: 1.01, WR: 0.337, WW: 0.284, half: [0.72, 1.27], eye: [0, 1.74, -0.14], cam: [1.25, 5.4], power: 1.25, top: 0.85, grip: 1.25, climb: 1.35, rough: 0.6, travel: [0.12, 0.08] },
    monster: { name: 'Monster truck', tag: 'MONSTER', WB: 3.25, TR: 2.45, WR: 0.84, WW: 0.62, half: [1.5, 2.65], eye: [-0.4, 2.62, 0.05], cam: [2.6, 10.5], power: 1.45, top: 1.08, grip: 0.95, climb: 1.4, travel: [0.48, 0.32], lugs: 26, spokes: 8 },
    // A vehicle from a model file (glb): its body and wheels are read from the file (see loadModel). `scale` brings it to
    // metres; `wheels` names the nodes that are wheels; `paint` is the palette colour that takes the truck colour; `looks` gives
    // the finish (a MAT key) of each other palette colour, `lamps` that of the untextured materials, by name. Its glass colour is
    // window glass only above `belt` (m; below, the same colour is the grille). The model is a hollow shell, so `inside` adds what
    // the cab view needs: a dashboard, a bulkhead under it and the steering wheel. The dimensions here are the model's own at
    // that scale (loadModel measures them and warns if they disagree).
    classic: { name: 'Classic pickup', tag: 'CLASSIC', glb: 'vehicles/classic_pickup.glb', scale: 0.85, wheels: /wheel/i, paint: '4e8aac',
      looks: { adadad: 'enamel', 585858: 'trim', 444444: 'glass', '2a2929': 'dark', '1f1f1f': 'tyre', '7a7a7a': 'rim' }, lamps: { Headlights: 'light', BrakeLight: 'red' }, belt: 1.1,
      inside: (g) => { g('inside').rbox([0, 1.12, 0.5], [1.74, 0.15, 0.5], 0.04).rbox([-0.38, 1.2, 0.36], [0.42, 0.06, 0.18], 0.025).box([0, 0.8, 0.72], [1.8, 0.72, 0.04]); steeringWheel(g('inside'), [-0.38, 1.09, 0.24], 1.05, 0.44); },
      WB: 2.65, TR: 1.6, WR: 0.37, WW: 0.34, half: [0.99, 2.2], eye: [-0.38, 1.37, -0.22], cam: [1.5, 7.2], power: 1, top: 1.04, grip: 0.95, climb: 1, travel: [0.17, 0.11] },
    // The Subaru (CC BY 4.0, 007), packed by tools/pack-wrx.py: its parts named by finish like the Raptor's.
    wrx: { name: 'Subaru WRX STI', tag: 'WRX', glb: 'vehicles/wrx_sti.glb', wheels: /^Wheel_/, hubs: /^Steer_/,
      mats: { Paint: 'paint', Window: 'glass', 'Glass edge': 'dark', Trim: 'trim', Grille: 'dark', Underbody: 'dark', Interior: 'inside', Alloy: 'rim', 'Dark alloy': 'rim', 'Brake disc': 'rim', Caliper: 'enamel', Rubber: 'tyre' },
      lamps: { 'LED white': 'light', Amber: 'amber', 'Red lens': 'red' },
      WB: 2.647, TR: 1.49, WR: 0.326, WW: 0.264, half: [0.99, 2.3], eye: [-0.37, 1.14, -0.12], cam: [1.35, 6.4], power: 1.45, top: 1.42, grip: 1.2, climb: 0.95, travel: [0.12, 0.08] },
    // The BMW: its licence lets a driver use it but not the app pass it on, so its file is the driver's own (ownvehicle.js).
    bmw1m: { name: 'BMW 1M (your file)', tag: '1M', own: { title: 'AC - Bmw 1m [FREE]', source: 'https://sketchfab.com/3d-models/ac-bmw-1m-free-f0ac8fa9bf1e4d79a03a4a3ea6d24afa', has: ['WHEEL_LF', 'WHEEL_RR'] }, scale: 0.85, wheels: /^WHEEL_/, hubs: /_CAR_PinzaFreni_/,
      mats: { LIVREA: 'paint', VETRI_Nero: 'glass', VETRI_Fanali: null, VETRI_defrost_interno: null, GRIGLIA_NM: null, GAS_CAP_NM: null, LOGHI_normal_MAP: 'enamel', LOGHI_RIM: 'enamel', RT_rim: 'rim', RT_Battistrada: 'tyre', Dischi_Freni: 'rim', CAR_PinzaFreni: 'enamel', MIRROR: 'chrome', PLASTICA_Nera_lucida: 'trim', Dettaglio_Faro: 'chrome',
        Chassis: 'dark', Chassis_METAL: 'rim', INT_Cromato: 'rim', INT_Plaastica_NERA: 'inside', INT_Skin: 'seat', INT_Velluto: 'inside', INT_Display: 'inside', INT_Metallo_Nero_Rosso: 'enamel' },
      lamps: { FANALI_Anteriori: 'light', Fanali_POSTERIORI_TS: 'red', Fanali_POSTERIORI_OS: 'red', FARI_Poseriori_EXTRA2: 'red' },
      WB: 2.632, TR: 1.49, WR: 0.33, WW: 0.266, half: [0.98, 2.17], eye: [-0.36, 1.13, -0.2], cam: [1.35, 6.2], power: 1.5, top: 1.46, grip: 1.12, climb: 0.85, travel: [0.11, 0.08] },
    // A walker (CC BY 4.0, smithson17: see README and About ▸ Model credits): legs, not wheels. `walker` is a skinned model with its
    // own clips (vehicles/at_st.glb, packed by tools/pack-skinned.py), read and skinned by figure.js and drawn at `height` (m). Its
    // walk is driven by the ground covered — `pace` is the ground one turn of the clip covers at that height (m; the clip holds
    // five strides) — so the planted foot keeps to the ground at any speed, steps backwards in reverse and stands when it stops.
    // The four "wheels" are where its feet reach the ground (WB, TR), and WR how high a sole stands: the pose reads the ground there.
    atst: { name: 'AT-ST walker', tag: 'AT-ST', glb: 'vehicles/at_st.glb', walker: { height: 8.6, pace: 33.3, clips: { idle: 'Stationary pose', walk: 'Walking action' } },
      WB: 3.0, TR: 2.6, WR: 0.35, WW: 1.0, half: [2.0, 3.0], eye: [0, 7.3, 2.2], cam: [8.5, 21], power: 1.2, top: 0.45, grip: 1.4, climb: 1.5, travel: [0.3, 0.25] },
  };
  let V = VEHICLES.pickup, WB = V.WB, TR = V.TR, WR = V.WR, HALF_W = V.half[0], HALF_L = V.half[1];
  const WHEELS = [[-1, 1], [1, 1], [-1, -1], [1, -1]]; // [side, end]: front-left, front-right, rear-left, rear-right
  const PAINTS = { white: [0.86, 0.87, 0.84], green: [0.13, 0.30, 0.19], red: [0.62, 0.08, 0.06], yellow: [0.92, 0.66, 0.06], blue: [0.10, 0.23, 0.46], grey: [0.34, 0.36, 0.37], orange: [0.95, 0.38, 0.05], black: [0.04, 0.045, 0.05] };
  // Materials: colour (null = the paint), and uMat = specular, gloss, reflectivity, self-lit.
  const MAT = {
    paint: [null, [0.9, 90, 0.26, 0]], cabPaint: [null, [0.9, 90, 0.26, 0]], glass: [[0.05, 0.08, 0.1], [1.4, 160, 0.85, 0]], chrome: [[0.75, 0.77, 0.8], [1.2, 70, 0.8, 0]],
    trim: [[0.11, 0.115, 0.12], [0.25, 18, 0.08, 0]], cabTrim: [[0.11, 0.115, 0.12], [0.25, 18, 0.08, 0]], gauge: [[0.86, 0.88, 0.84], [0.5, 30, 0.1, 0.35]], dark: [[0.05, 0.052, 0.055], [0.15, 12, 0.04, 0]], tyre: [[0.045, 0.045, 0.048], [0.12, 8, 0.03, 0]],
    rim: [[0.62, 0.64, 0.66], [1, 55, 0.55, 0]], rimDark: [[0.1, 0.1, 0.11], [0.7, 40, 0.3, 0]], light: [[1, 0.98, 0.88], [1.2, 120, 0.5, 0.75]], red: [[0.75, 0.05, 0.04], [1, 90, 0.4, 0.45]],
    amber: [[1, 0.58, 0.06], [1, 90, 0.4, 0.5]], lime: [[0.79, 0.93, 0.62], [0.6, 60, 0.2, 0]], inside: [[0.13, 0.135, 0.14], [0.2, 14, 0.05, 0]], seat: [[0.09, 0.085, 0.08], [0.35, 25, 0.06, 0]],
    orange: [[0.93, 0.42, 0.08], [0.3, 20, 0.05, 0]], cooler: [[0.9, 0.92, 0.94], [0.5, 40, 0.15, 0]], vest: [[0.95, 0.42, 0.07], [0.2, 14, 0.03, 0]], cloth: [[0.17, 0.19, 0.2], [0.1, 10, 0.02, 0]], enamel: [[0.68, 0.68, 0.68], [0.7, 60, 0.18, 0]],
    skin: [[0.82, 0.63, 0.51], [0.2, 16, 0.02, 0]], helmet: [[0.92, 0.93, 0.92], [1, 80, 0.4, 0]], band: [[0.86, 0.88, 0.74], [0.6, 40, 0.1, 0.15]],
  };

  DRIVE.VEHICLES = VEHICLES; DRIVE.MAT = MAT; // read by the planet's own driving (planetdrive.js)
  /* ---------------------------------------------------------------- geometry: triangle soups in car space
   * Car space: x to the driver's right, y up from the ground the wheels stand on, z forward. */
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  class Geo {
    constructor() { this.v = []; }
    vtx(p, n) { this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], 0, 0); }
    tri(a, b, c, n) { this.vtx(a, n); this.vtx(b, n); this.vtx(c, n); }
    quad(a, b, c, d, na, nb, nc, nd) { this.vtx(a, na); this.vtx(b, nb); this.vtx(c, nc); this.vtx(a, na); this.vtx(c, nc); this.vtx(d, nd); }
    // A planar polygon (fan), its normal turned away from `ref` (a point inside the solid it belongs to).
    poly(pts, ref) {
      let n = [0, 0, 0]; for (let i = 1; i + 1 < pts.length && Math.hypot(...n) < 1e-9; i++) n = cross(sub(pts[i], pts[0]), sub(pts[i + 1], pts[0])); n = norm(n);
      const c = pts.reduce((s, p) => add(s, p), [0, 0, 0]).map((v) => v / pts.length);
      if (ref && dot(n, sub(c, ref)) < 0) n = n.map((v) => -v);
      for (let i = 1; i + 1 < pts.length; i++) this.tri(pts[0], pts[i], pts[i + 1], n);
      return this;
    }
    // Any six-sided solid from its 8 corners: 0–3 round the bottom, 4–7 above them (flat-shaded).
    hexa(p) {
      const ref = p.reduce((s, q) => add(s, q), [0, 0, 0]).map((v) => v / 8);
      for (const f of [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]) this.poly(f.map((i) => p[i]), ref);
      return this;
    }
    box(c, s) { return this.hexa([-1, 1].flatMap((y) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => [c[0] + x * s[0] / 2, c[1] + y * s[1] / 2, c[2] + z * s[2] / 2]))); }
    /* A SMOOTH BODY PANEL: a convex side profile [[z, y] …] with its corners rounded (radius r), extruded across the car to
     * half width hw (a number, or a function of y so a cab can lean in), with bevelled side edges (b). Normals are smooth
     * round every rounded corner and across the bevels, so highlights run along the body as they do on pressed steel. */
    rext(prof, hw, r = 0.05, b = 0.04, seg = 4) {
      const H = typeof hw === 'function' ? hw : () => hw, n = prof.length;
      let area = 0; for (let i = 0; i < n; i++) { const [z0, y0] = prof[i], [z1, y1] = prof[(i + 1) % n]; area += z0 * y1 - z1 * y0; }
      const sgn = area > 0 ? 1 : -1, ring = [];
      for (let i = 0; i < n; i++) {
        const P = prof[i], A = prof[(i - 1 + n) % n], Bp = prof[(i + 1) % n];
        let a = [P[0] - A[0], P[1] - A[1]], bb = [Bp[0] - P[0], Bp[1] - P[1]]; const la = Math.hypot(...a), lb = Math.hypot(...bb); a = [a[0] / la, a[1] / la]; bb = [bb[0] / lb, bb[1] / lb];
        const na = [a[1] * sgn, -a[0] * sgn], nb = [bb[1] * sgn, -bb[0] * sgn], phi = Math.acos(clamp(a[0] * bb[0] + a[1] * bb[1], -1, 1));
        if (phi < 1e-3 || r <= 0) { const nn = [na[0] + nb[0], na[1] + nb[1]], l = Math.hypot(...nn) || 1; ring.push({ p: P, n: [nn[0] / l, nn[1] / l] }); continue; }
        const t = Math.min(r * Math.tan(phi / 2), la * 0.45, lb * 0.45), re = t / Math.tan(phi / 2), A0 = [P[0] - a[0] * t, P[1] - a[1] * t], C = [A0[0] - na[0] * re, A0[1] - na[1] * re];
        const a0 = Math.atan2(na[1], na[0]); let a1 = Math.atan2(nb[1], nb[0]); let da = a1 - a0; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
        for (let s = 0; s <= seg; s++) { const ang = a0 + da * s / seg, nn = [Math.cos(ang), Math.sin(ang)]; ring.push({ p: [C[0] + nn[0] * re, C[1] + nn[1] * re], n: nn }); }
      }
      const m = ring.length, P3 = (q, x, inset) => [x, q.p[1] - q.n[1] * inset, q.p[0] - q.n[0] * inset];
      for (let i = 0; i < m; i++) {
        const q0 = ring[i], q1 = ring[(i + 1) % m], h0 = H(q0.p[1]), h1 = H(q1.p[1]), N0 = [0, q0.n[1], q0.n[0]], N1 = [0, q1.n[1], q1.n[0]];
        this.quad(P3(q0, -(h0 - b), 0), P3(q1, -(h1 - b), 0), P3(q1, h1 - b, 0), P3(q0, h0 - b, 0), N0, N1, N1, N0);
        for (const sd of [-1, 1]) { const E0 = norm([sd * 0.8, q0.n[1] * 0.6, q0.n[0] * 0.6]), E1 = norm([sd * 0.8, q1.n[1] * 0.6, q1.n[0] * 0.6]);
          this.quad(P3(q0, sd * (h0 - b), 0), P3(q1, sd * (h1 - b), 0), P3(q1, sd * h1, b * 0.9), P3(q0, sd * h0, b * 0.9), N0, N1, E1, E0); }
      }
      for (const sd of [-1, 1]) { const N = [sd, 0, 0], c = ring.reduce((s, q) => [s[0] + q.p[0], s[1] + q.p[1]], [0, 0]).map((v) => v / m), C3 = [sd * H(c[1]), c[1], c[0]];
        for (let i = 0; i < m; i++) { const q0 = ring[i], q1 = ring[(i + 1) % m]; this.tri(C3, P3(q0, sd * H(q0.p[1]), b * 0.9), P3(q1, sd * H(q1.p[1]), b * 0.9), N); } }
      return this;
    }
    // A rounded box: centre, size [x, y, z], corner radius.
    rbox(c, s, r = 0.03) { const [hx, hy, hz] = [s[0] / 2, s[1] / 2, s[2] / 2]; r = Math.min(r, hy * 0.9, hz * 0.9);
      const before = this.v.length; this.rext([[-hz, -hy], [hz, -hy], [hz, hy], [-hz, hy]], hx, r, Math.min(r, hx * 0.6), 3);
      for (let i = before; i < this.v.length; i += 8) { this.v[i] += c[0]; this.v[i + 1] += c[1]; this.v[i + 2] += c[2]; } return this; }
    // A smooth tube between two points (frames, cages, links, limbs), closed at both ends.
    tube(a, b, r, seg = 10, r1 = r) {
      const d = norm(sub(b, a)), t0 = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], u = norm(cross(d, t0)), w = cross(d, u);
      for (let k = 0; k < seg; k++) { const a0 = k / seg * Math.PI * 2, a1 = (k + 1) / seg * Math.PI * 2, n0 = add(mul(u, Math.cos(a0)), mul(w, Math.sin(a0))), n1 = add(mul(u, Math.cos(a1)), mul(w, Math.sin(a1)));
        this.quad(add(a, mul(n0, r)), add(a, mul(n1, r)), add(b, mul(n1, r1)), add(b, mul(n0, r1)), n0, n1, n1, n0);
        this.tri(a, add(a, mul(n1, r)), add(a, mul(n0, r)), mul(d, -1)); this.tri(b, add(b, mul(n0, r1)), add(b, mul(n1, r1)), d); }
      return this;
    }
    // A solid of revolution about the x axis: profile [[x, r] …]; smooth round the axis.
    lathe(prof, seg = 24, at = [0, 0, 0]) {
      for (let k = 0; k < seg; k++) { const a0 = k / seg * Math.PI * 2, a1 = (k + 1) / seg * Math.PI * 2;
        for (let i = 0; i + 1 < prof.length; i++) { const [x0, r0] = prof[i], [x1, r1] = prof[i + 1], dx = x1 - x0, dr = r1 - r0, l = Math.hypot(dx, dr) || 1;
          let nx = -dr / l, nr = dx / l; if (x1 < x0) { nx = -nx; nr = -nr; }
          const P = (x, r, a) => [at[0] + x, at[1] + r * Math.cos(a), at[2] + r * Math.sin(a)], Nn = (a) => [nx, nr * Math.cos(a), nr * Math.sin(a)];
          this.quad(P(x0, r0, a0), P(x1, r1, a0), P(x1, r1, a1), P(x0, r0, a1), Nn(a0), Nn(a0), Nn(a1), Nn(a1)); } }
      return this;
    }
    // A ball (helmets, lamps): a lathe of a half circle about the axis `ax` ('x' or 'z').
    ball(c, r, ax = 'x', seg = 16) { const before = this.v.length, pr = []; for (let i = 0; i <= 10; i++) { const a = Math.PI * i / 10; pr.push([-Math.cos(a) * r, Math.sin(a) * r]); } this.lathe(pr, seg);
      for (let i = before; i < this.v.length; i += 8) { if (ax === 'z') for (const o of [0, 3]) { const t = this.v[i + o]; this.v[i + o] = this.v[i + o + 2]; this.v[i + o + 2] = t; } this.v[i] += c[0]; this.v[i + 1] += c[1]; this.v[i + 2] += c[2]; } return this; }
    // Half an annulus over a wheel (a fender flare): from the body side outward.
    arch(cz, x0, x1, r0, r1, wr, seg = 10) {
      for (let k = 0; k < seg; k++) { const a0 = k / seg * Math.PI, a1 = (k + 1) / seg * Math.PI, P = (x, r, a) => [x, wr + r * Math.sin(a), cz + r * Math.cos(a)], N = (a) => [0, Math.sin(a), Math.cos(a)];
        this.quad(P(x0, r1, a0), P(x1, r1, a0), P(x1, r1, a1), P(x0, r1, a1), N(a0), N(a0), N(a1), N(a1));
        this.poly([P(x1, r0, a0), P(x1, r1, a0), P(x1, r1, a1), P(x1, r0, a1)], [x0, wr, cz]); }
      return this;
    }
  }
  function upload(geo) {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(geo.v), gl.STATIC_DRAW);
    for (const [nm, cnt, o] of [['aPos', 3, 0], ['aNorm', 3, 12], ['aUV', 2, 24]]) { const loc = gl.getAttribLocation(modelProgram, nm); if (loc < 0) continue; gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, cnt, gl.FLOAT, false, 32, o); }
    gl.bindVertexArray(null); return { vao, count: geo.v.length / 8 };
  }

  /* ---------------------------------------------------------------- bodies */
  // The pickup, lifted by `lift` (the monster truck stands the same body on its own chassis).
  function pickupBody(g, lift = 0) {
    const L = (y) => y + lift, cabHw = (y) => 0.93 - 0.13 * clamp((y - L(1.13)) / 0.7, 0, 1), wsZ = (y) => 1.2 - (y - L(1.13)) / 0.7 * 0.66;
    g('paint').rext([[-1.02, L(0.5)], [2.62, L(0.5)], [2.64, L(0.84)], [2.5, L(1.045)], [1.22, L(1.13)], [-1.02, L(1.13)]], 0.94, 0.07, 0.05);
    g('paint').rbox([0, L(1.13), 1.75], [0.9, 0.05, 0.9], 0.02);
    for (const sd of [-1, 1]) { g('paint').rbox([sd * 0.905, L(0.82), -1.84], [0.07, 0.64, 1.64], 0.03); g('trim').rbox([sd * 0.905, L(1.152), -1.84], [0.1, 0.03, 1.66], 0.012); }
    g('paint').rbox([0, L(0.82), -2.63], [1.88, 0.64, 0.07], 0.03); g('trim').rbox([0, L(1.152), -2.63], [1.9, 0.03, 0.09], 0.012); g('trim').box([0, L(0.69), -1.84], [1.76, 0.06, 1.62]);
    g('cabPaint').rext([[-1.02, L(1.13)], [1.2, L(1.13)], [0.54, L(1.83)], [-0.94, L(1.83)]], cabHw, 0.09, 0.06);
    const e = 0.012;
    { const y0 = L(1.19), y1 = L(1.76), n = norm([0, 0.66, 0.7]), off = (p) => add(p, mul(n, e));
      g('glass').poly([[-cabHw(y0) + 0.07, y0, wsZ(y0)], [cabHw(y0) - 0.07, y0, wsZ(y0)], [cabHw(y1) - 0.07, y1, wsZ(y1)], [-cabHw(y1) + 0.07, y1, wsZ(y1)]].map(off), [0, L(1.4), 0]); }
    { const rz = (y) => -1.02 + (y - L(1.13)) / 0.7 * 0.08 - e; g('glass').poly([[-0.6, L(1.3), rz(L(1.3))], [0.6, L(1.3), rz(L(1.3))], [0.56, L(1.72), rz(L(1.72))], [-0.56, L(1.72), rz(L(1.72))]], [0, L(1.4), 0]); }
    for (const sd of [-1, 1]) { const X = (y) => sd * (cabHw(y) + e), y0 = L(1.2), y1 = L(1.745);
      g('glass').poly([[X(y0), y0, 0.0], [X(y0), y0, wsZ(y0) - 0.13], [X(y1), y1, wsZ(y1) - 0.1], [X(y1), y1, 0.0]], [0, L(1.4), 0]);
      g('glass').poly([[X(y0), y0, -0.9], [X(y0), y0, -0.1], [X(y1), y1, -0.1], [X(y1), y1, -0.84]], [0, L(1.4), 0]);
      for (const z of [-0.95, -0.05, 1.16]) g('dark').box([sd * 0.944, L(0.84), z], [0.008, 0.6, 0.014]);
      for (const z of [-0.2, -0.75]) g('chrome').rbox([sd * 0.95, L(1.04), z], [0.02, 0.035, 0.14], 0.012);
      g('trim').rbox([sd * 1.0, L(1.24), 1.02], [0.14, 0.03, 0.04], 0.01); g('paint').rbox([sd * 1.07, L(1.31), 1.0], [0.06, 0.2, 0.15], 0.03); g('glass').box([sd * 1.07, L(1.31), 0.924], [0.045, 0.16, 0.006]);
      if (!lift) { g('trim').rbox([sd * 0.96, 0.42, -0.02], [0.16, 0.045, 1.7], 0.015); g('dark').box([sd * 0.8, 0.33, -2.16], [0.3, 0.3, 0.02]); }
      g('lime').box([sd * 0.944, L(0.72), 0.1], [0.006, 0.07, 2.16]);
      g('light').rbox([sd * 0.7, L(0.93), 2.585], [0.36, 0.13, 0.08], 0.03); g('amber').rbox([sd * 0.86, L(0.76), 2.645], [0.12, 0.05, 0.03], 0.01);
      g('red').rbox([sd * 0.86, L(0.98), -2.67], [0.1, 0.28, 0.035], 0.012);
      g('inside').hexa([[sd * 0.9, L(1.13), 1.13], [sd * 0.84, L(1.13), 1.13], [sd * 0.84, L(1.13), 1.2], [sd * 0.9, L(1.13), 1.2], [sd * 0.79, L(1.83), 0.47], [sd * 0.73, L(1.83), 0.47], [sd * 0.73, L(1.83), 0.54], [sd * 0.79, L(1.83), 0.54]]); }
    g('chrome').rbox([0, L(0.57), 2.69], [1.94, 0.2, 0.16], 0.05); g('trim').rbox([0, L(0.55), -2.73], [1.92, 0.17, 0.14], 0.04);
    g('dark').rbox([0, L(0.9), 2.6], [1.0, 0.22, 0.08], 0.03); for (const y of [0.84, 0.9, 0.96]) g('chrome').rbox([0, L(y), 2.645], [0.96, 0.02, 0.014], 0.006);
    g('light').box([0, L(0.6), -2.805], [0.32, 0.14, 0.01]);
    for (const z of [-0.62, 0.22]) g('trim').rbox([0, L(1.875), z], [1.52, 0.03, 0.045], 0.012); for (const sd of [-1, 1]) g('trim').rbox([sd * 0.72, L(1.85), -0.2], [0.03, 0.03, 1.0], 0.012);
    g('amber').rbox([0, L(1.925), -0.2], [0.5, 0.07, 0.15], 0.03); g('trim').rbox([0, L(1.895), -0.2], [0.56, 0.02, 0.2], 0.008); g('dark').tube([0.74, L(1.1), 1.14], [0.74, L(1.9), 1.14], 0.006, 5);
    g('chrome').rbox([0, L(0.9), -1.24], [1.66, 0.36, 0.36], 0.03); g('cooler').rbox([0.5, L(0.86), -2.1], [0.52, 0.28, 0.36], 0.04); g('lime').rbox([0.5, L(1.01), -2.1], [0.54, 0.03, 0.38], 0.01);
    for (const [dx, dy] of [[0, 0], [0.07, 0.01], [0.03, 0.07]]) g('orange').box([-0.62 + dx, L(0.76 + dy), -1.95], [0.05, 0.05, 1.2]);
    // Cab-view pieces: dashboard, steering wheel and column, header rail and mirror.
    g('inside').rbox([0, L(1.1), 0.98], [1.7, 0.1, 0.5], 0.04).rbox([-0.38, L(1.2), 0.88], [0.44, 0.1, 0.16], 0.04).rbox([0, L(1.815), 0.5], [1.5, 0.04, 0.12], 0.015).rbox([0, L(1.7), 0.6], [0.24, 0.07, 0.025], 0.01);
    g('inside').box([0, L(1.82), -0.3], [1.5, 0.02, 1.5]).rbox([0.3, L(1.13), 0.78], [0.5, 0.1, 0.06], 0.02);   // the lining overhead; the centre stack
    gauges(g, -0.38, L(1.215), 0.8);
    steeringWheel(g('inside'), [-0.38, L(1.2), 0.6], L(1.08), 0.9);
  }
  // Two dials in a hooded binnacle behind the wheel, and the cab's lining overhead: what the driver's eye rests on.
  function gauges(g, x, y, z) { for (const dx of [-0.085, 0.085]) { g('chrome').tube([x + dx, y, z], [x + dx, y - 0.004, z - 0.012], 0.058, 14); g('gauge').tube([x + dx, y - 0.003, z - 0.011], [x + dx, y - 0.005, z - 0.016], 0.05, 14); g('red').tube([x + dx, y - 0.005, z - 0.017], [x + dx + 0.03, y + 0.028, z - 0.008], 0.004, 4); } }
  function steeringWheel(G, c, colY, colZ) {
    const ax = norm([0, -0.38, 0.92]), u = norm(cross([1, 0, 0], ax));
    for (let k = 0; k < 20; k++) { const a0 = k / 20 * Math.PI * 2, a1 = (k + 1) / 20 * Math.PI * 2, P = (a) => [c[0] + Math.cos(a) * 0.17, c[1] + u[1] * Math.sin(a) * 0.17, c[2] + u[2] * Math.sin(a) * 0.17]; G.tube(P(a0), P(a1), 0.016, 6); }
    for (const a of [0, 2.1, 4.2]) G.tube(c, [c[0] + Math.cos(a) * 0.16, c[1] + u[1] * Math.sin(a) * 0.16, c[2] + u[2] * Math.sin(a) * 0.16], 0.014, 6);
    G.tube(c, [c[0], colY, colZ], 0.03, 8);
  }
  function jeepBody(g) {
    // A boxy two-door 4×4: tub, upright windscreen, black hardtop, round lamps, slotted grille, flares, bumpers and a winch.
    g('paint').rext([[-1.92, 0.58], [1.98, 0.58], [2.02, 0.86], [1.92, 1.12], [1.12, 1.2], [-1.96, 1.2]], 0.86, 0.09, 0.06);
    g('paint').rext([[0.95, 1.18], [1.92, 1.1], [1.92, 1.16], [0.98, 1.24]], 0.62, 0.03, 0.03);   // a raised bonnet
    g('cabTrim').rext([[-1.94, 1.2], [1.08, 1.2], [0.95, 1.98], [-1.9, 1.98]], (y) => 0.85 - 0.05 * clamp((y - 1.2) / 0.78, 0, 1), 0.08, 0.05);   // hardtop
    g('cabPaint').rext([[1.05, 1.2], [1.16, 1.2], [1.0, 1.98], [0.9, 1.98]], 0.86, 0.02, 0.02);   // windscreen frame (a solid slab: left out from the driver's seat, where the pillars below stand for it)
    const gl2 = g('glass'); { const zs = (y) => 1.1 - (y - 1.24) / 0.7 * 0.13; gl2.poly([[-0.76, 1.26, zs(1.26) + 0.012], [0.76, 1.26, zs(1.26) + 0.012], [0.74, 1.92, zs(1.92) + 0.012], [-0.74, 1.92, zs(1.92) + 0.012]], [0, 1.5, 0]); }
    for (const sd of [-1, 1]) { const X = (y) => sd * (0.856 - 0.05 * clamp((y - 1.2) / 0.78, 0, 1) + 0.012);
      gl2.poly([[X(1.28), 1.28, 0.02], [X(1.28), 1.28, 0.9], [X(1.9), 1.9, 0.82], [X(1.9), 1.9, 0.02]], [0, 1.5, -0.5]); gl2.poly([[X(1.3), 1.3, -1.7], [X(1.3), 1.3, -0.15], [X(1.88), 1.88, -0.15], [X(1.88), 1.88, -1.66]], [0, 1.5, -0.5]);
      g('dark').arch(sd > 0 ? 1.21 : 1.21, sd * 0.8, sd * 1.0, 0.47, 0.62, 0.43).arch(-1.21, sd * 0.8, sd * 1.0, 0.47, 0.62, 0.43);
      g('light').ball([sd * 0.62, 0.98, 2.0], 0.1, 'z');
      g('amber').rbox([sd * 0.82, 0.8, 2.02], [0.1, 0.06, 0.03], 0.01); g('red').rbox([sd * 0.8, 0.95, -1.97], [0.1, 0.22, 0.04], 0.015);
      g('dark').rbox([sd * 0.93, 0.48, 0.0], [0.12, 0.1, 2.0], 0.03);   // rock slider
      g('chrome').rbox([sd * 0.875, 1.0, -0.35], [0.02, 0.03, 0.12], 0.01); g('trim').rbox([sd * 0.98, 1.35, 0.9], [0.05, 0.14, 0.12], 0.02);
      g('dark').tube([sd * 0.82, 1.15, 1.75], [sd * 0.85, 2.0, 1.0], 0.04, 8); }
    g('dark').rbox([0, 0.96, 2.0], [0.9, 0.34, 0.06], 0.03); for (let i = -3; i <= 3; i++) g('chrome').rbox([i * 0.11, 0.97, 2.03], [0.035, 0.28, 0.02], 0.01);
    g('trim').rbox([0, 0.6, 2.08], [1.9, 0.22, 0.2], 0.05); g('dark').rbox([0, 0.62, 2.2], [0.5, 0.2, 0.16], 0.04); g('chrome').tube([0, 0.62, 2.28], [0, 0.62, 2.36], 0.05, 10);
    g('trim').rbox([0, 0.6, -2.05], [1.85, 0.2, 0.18], 0.05);
    for (const x of [-0.6, 0.6]) g('trim').rbox([x, 2.03, -0.45], [0.06, 0.06, 2.3], 0.02); for (const z of [-1.4, -0.4, 0.6]) g('trim').rbox([0, 2.06, z], [1.3, 0.04, 0.05], 0.015);
    g('dark').tube([0.86, 1.05, 1.5], [0.98, 1.95, 1.45], 0.045, 10); g('dark').tube([0.98, 1.95, 1.45], [0.98, 2.05, 1.55], 0.05, 10);   // snorkel
    // From the driver's seat: the dash and its dials, the wheel, the windscreen's pillars and header, the door posts, the lining and the mirror.
    g('inside').rbox([0, 1.2, 0.85], [1.6, 0.12, 0.35], 0.04).rbox([-0.36, 1.29, 0.8], [0.44, 0.1, 0.14], 0.04).rbox([0.36, 1.27, 0.7], [0.4, 0.03, 0.03], 0.012).box([0, 1.95, -0.45], [1.6, 0.02, 2.9]).rbox([0, 1.84, 0.92], [0.22, 0.06, 0.02], 0.01);
    for (const sd of [-1, 1]) g('inside').tube([sd * 0.8, 1.24, 1.08], [sd * 0.77, 1.95, 0.95], 0.035, 8).tube([sd * 0.82, 1.24, 0.0], [sd * 0.79, 1.95, 0.0], 0.03, 8);
    g('inside').tube([-0.77, 1.94, 0.95], [0.77, 1.94, 0.95], 0.035, 8);
    gauges(g, -0.36, 1.305, 0.72); steeringWheel(g('inside'), [-0.36, 1.3, 0.52], 1.2, 0.78);
  }
  /* The ATV's stand-in rider, drawn until the Trail rider (figure.js) has been read: sitting on its saddle, feet on the footboards, hi-vis vest and
   * helmet with visor. Built about the ATV's own origin (on the ground midway between the axles); `g` takes what rides with the
   * body, `h` the forearms and hands, which steer with the handlebars. Left out in the cab view, where you are the rider. */
  function atvRider(g, h) {
    const R = g('rider'), v = g('vest'), s = g('skin'), hm = g('helmet'), vs = g('glass');
    for (const sd of [-1, 1]) { R.tube([sd * 0.13, 1.14, -0.34], [sd * 0.27, 1.17, 0.06], 0.08, 10, 0.07); R.tube([sd * 0.27, 1.17, 0.06], [sd * 0.36, 0.64, 0.0], 0.065, 10, 0.055); g('dark').rbox([sd * 0.37, 0.59, 0.04], [0.12, 0.1, 0.27], 0.04);
      v.tube([sd * 0.2, 1.54, -0.22], [sd * 0.32, 1.32, 0.0], 0.055, 8, 0.05); h('rider').tube([sd * 0.32, 1.32, 0.0], [sd * 0.4, 1.23, 0.23], 0.05, 8, 0.045); h('skin').ball([sd * 0.41, 1.22, 0.26], 0.045); }
    v.rext([[-0.44, 1.1], [-0.2, 1.1], [-0.1, 1.59], [-0.34, 1.62]], (y) => 0.2 - 0.03 * clamp((y - 1.32) / 0.3, 0, 1), 0.1, 0.06);
    g('band').rext([[-0.4, 1.24], [-0.15, 1.24], [-0.14, 1.28], [-0.39, 1.28]], 0.205, 0.0, 0.01); g('band').rext([[-0.37, 1.42], [-0.12, 1.42], [-0.11, 1.46], [-0.36, 1.46]], 0.195, 0.0, 0.01);
    s.tube([0, 1.59, -0.24], [0, 1.68, -0.22], 0.05, 8); hm.ball([0, 1.82, -0.2], 0.15, 'z'); vs.rext([[-0.12, 1.74], [0.01, 1.78], [-0.01, 1.9], [-0.1, 1.88]], 0.11, 0.03, 0.02);
  }
  function monsterBody(g) {
    pickupBody(g, 0.98);
    // the chassis it stands on: rails, cross-members, axles, trailing links and long shocks at each corner; a cage in the bed
    const C = g('dark'), K = g('chrome'), y0 = 1.2;
    for (const sd of [-1, 1]) { C.tube([sd * 0.55, y0, -2.4], [sd * 0.55, y0, 2.5], 0.07, 10); for (const end of [1, -1]) { const z = end * 3.25 / 2, wx = sd * 2.45 / 2;
      C.tube([sd * 0.55, y0 - 0.05, z - end * 0.9], [wx * 0.55, 0.84, z], 0.05, 8); K.tube([sd * 0.82, y0 + 0.25, z - end * 0.15], [wx * 0.72, 0.9, z], 0.055, 10); C.tube([sd * 0.82, y0 + 0.25, z - end * 0.15], [sd * 0.75, y0 + 0.5, z - end * 0.12], 0.06, 8); } }
    for (const z of [-2.1, -0.8, 0.6, 2.1]) C.tube([-0.55, y0, z], [0.55, y0, z], 0.06, 8);
    for (const end of [1, -1]) { const z = end * 3.25 / 2; C.tube([-1.0, 0.84, z], [1.0, 0.84, z], 0.11, 12); C.rbox([0, 0.84, z], [0.5, 0.42, 0.42], 0.12); }
    for (const sd of [-1, 1]) { K.tube([sd * 0.8, 2.12, -1.1], [sd * 0.8, 3.05, -1.4], 0.045, 10); K.tube([sd * 0.8, 3.05, -1.4], [sd * 0.8, 3.05, -2.4], 0.045, 10); K.tube([sd * 0.8, 3.05, -2.4], [sd * 0.8, 2.12, -2.55], 0.045, 10); }
    K.tube([-0.8, 3.05, -1.4], [0.8, 3.05, -1.4], 0.045, 10); K.tube([-0.8, 3.05, -2.4], [0.8, 3.05, -2.4], 0.045, 10);
    for (const x of [-0.45, -0.15, 0.15, 0.45]) g('light').ball([x, 3.12, -1.4], 0.07, 'z');
  }
  const BODIES = { pickup: pickupBody, jeep: jeepBody, monster: monsterBody };
  // A wheel about its own axle (x): tyre with rounded shoulders (and tread lugs on the off-road tyres), a spoked rim and hub.
  function buildWheel(v, toMesh=upload) {
    const R = v.WR, W = v.WW, tyre = new Geo(), rim = new Geo(), hub = new Geo(), rr = v.lugs ? 0.62 : 0.6;
    tyre.lathe([[-W / 2, R * rr], [-W / 2, R * 0.86], [-W * 0.42, R * (v.lugs ? 0.95 : 0.985)], [-W * 0.3, R * (v.lugs ? 0.96 : 1)], [W * 0.3, R * (v.lugs ? 0.96 : 1)], [W * 0.42, R * (v.lugs ? 0.95 : 0.985)], [W / 2, R * 0.86], [W / 2, R * rr]], 32);
    if (v.lugs) for (let k = 0; k < v.lugs; k++) { const a = k / v.lugs * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), off = (k % 2 ? 1 : -1) * W * 0.16, tw = R * 0.05;
      for (const sd of [-1, 1]) { const x0 = sd > 0 ? off : -W * 0.48, x1 = sd > 0 ? W * 0.48 : off, r0 = R * 0.95, r1 = R * 1.035;
        const P = (x, r, da) => [x, r * Math.cos(a + da), r * Math.sin(a + da)], d = tw / R;
        tyre.hexa([P(x0, r0, -d), P(x1, r0, -d), P(x1, r0, d), P(x0, r0, d), P(x0, r1, -d * 0.8), P(x1, r1, -d * 0.8), P(x1, r1, d * 0.8), P(x0, r1, d * 0.8)]); } }
    rim.lathe([[-W / 2 + 0.01, R * 0.58], [-W / 2 + 0.03, R * rr + 0.01], [-W * 0.2, R * rr + 0.01], [W / 2 - 0.03, R * rr + 0.01], [W / 2 - 0.01, R * 0.58], [W / 2 - 0.02, R * 0.54]], 32);
    for (const sd of [-1, 1]) { const x = sd * (W / 2 - 0.03); hub.lathe([[x, 0.001], [x, R * 0.16], [x - sd * 0.02, R * 0.2]], 18);
      for (let k = 0; k < v.spokes; k++) { const a = k / v.spokes * Math.PI * 2; rim.tube([x - sd * 0.01, Math.cos(a) * R * 0.17, Math.sin(a) * R * 0.17], [x - sd * 0.04, Math.cos(a) * R * 0.55, Math.sin(a) * R * 0.55], R * 0.045, 6, R * 0.035); } }
    return { tyre: toMesh(tyre), rim: toMesh(rim), hub: toMesh(hub) };
  }
  const MESHES = {}, LOADING = {};
  function meshesFor(id) {
    if (MESHES[id]) return MESHES[id];
    const G = {}, g = (k) => (G[k] = G[k] || new Geo()); BODIES[id](g);
    const m = { body: {}, wheel: buildWheel(VEHICLES[id]) }; for (const k in G) m.body[k] = upload(G[k]);
    return (MESHES[id] = m);
  }
  /* A model vehicle. The file is a glTF binary of the usual low-poly kind: every triangle takes one flat colour from a small
   * palette texture (or from an untextured material), and the wheels are nodes of their own. So nothing is textured here: the
   * triangles are sorted by colour into the same lit, flat-coloured groups the modelled vehicles use, the colour named as
   * `paint` takes the truck colour, and each wheel is cut out and centred on its own axle so that it can spin, steer and ride
   * the ground like any other. glTF is right-handed with +z forward, so its +x is the vehicle's LEFT: x is mirrored into car space.
   * A model whose parts are named by material (`mats`, the Raptor) is sorted by material instead: each takes its material's
   * colour (a textured one, the mean of its texture: these are fine surface grain, not painted detail) and the finish `mats` gives. */
  const BYTES = {}, modelUrl = (v) => (v.lite && typeof PERF !== 'undefined' && (PERF.cfg.preset === 'battery' || PERF.cfg.preset === 'tablet') ? v.lite : v.glb);
  // The file's bytes (fetched once; the default vehicle's are fetched ahead, while the page is idle, so that it is quick to ready).
  function fetchModel(id) {
    const own = VEHICLES[id].own; if (own) return BYTES[id] = BYTES[id] || window.OzoneOwnVehicle.bytes(id, own, 'BMW 1M').catch((e) => { delete BYTES[id]; throw e; });
    return (BYTES[id] = BYTES[id] || fetch(modelUrl(VEHICLES[id])).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }).catch((e) => { delete BYTES[id]; throw e; }));
  }
  async function loadModel(id) {
    const v = VEHICLES[id], buf = await fetchModel(id); delete BYTES[id];
    if (v.walker) { // a skinned walker: figure.js reads, skins and uploads it; it is posed and drawn in drawVehicle
      if (!window.OzoneFigure || !OzoneFigure.upload) throw new Error('the figure reader (figure.js) is not loaded');
      const M = OzoneFigure.upload(await OzoneFigure.parse({ name: v.name, height: v.walker.height, clips: v.walker.clips }, buf));
      // Its middle (the box round it standing, which the parse left in M.out) over the vehicle's origin.
      const lo = [1e9, 1e9], hi = [-1e9, -1e9]; for (let i = 0; i < M.nv; i++) for (const [c, q] of [[0, 0], [2, 1]]) { const x = M.out[i * 8 + c]; lo[q] = Math.min(lo[q], x); hi[q] = Math.max(hi[q], x); }
      M.centre = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
      return (MESHES[id] = { walker: M, amp: 0, extent: [[-v.half[0], 0, -v.half[1]], [v.half[0], v.walker.height, v.half[1]]], triangles: M.triangles });
    }
    const file = await parseGLB(buf, v.name, { split: true, noTextures: true }), s = v.scale || 1, pix = {}, lamps = v.lamps || {};
    for (const p of file.parts) if (p.image != null && !pix[p.image]) { const bmp = await createImageBitmap(file.image(p.image), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      const cv = document.createElement('canvas'); cv.width = bmp.width; cv.height = bmp.height; const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(bmp, 0, 0); pix[p.image] = cx.getImageData(0, 0, bmp.width, bmp.height); }
    const hex = (c) => c.map((q) => Math.round(q).toString(16).padStart(2, '0')).join(''), srgb = (l) => 255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * Math.pow(l, 1 / 2.4) - 0.055);
    // A texture's mean colour (for a model sorted by material).
    const mean = (im) => { const d = im.data, m = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) { m[0] += d[i]; m[1] += d[i + 1]; m[2] += d[i + 2]; } return m.map((c) => c / (d.length / 4)); };
    // Every triangle, in car space, with its colour: [is a wheel, is a hub, colour key, look, 3 × (position, normal)].
    const tris = [];
    for (const p of file.parts) { const im = pix[p.image], wheel = v.wheels.test(p.node), hub = !wheel && !!v.hubs && v.hubs.test(p.node), bar = !!v.bars && v.bars.test(p.node), base = p.color.slice(0, 3).map(srgb);
      if (v.mats && v.mats[p.material] === null) continue;
      const mcol = v.mats && (im ? mean(im).map((c, i) => c * p.color[i]) : base), mlook = v.mats && (lamps[p.material] || v.mats[p.material]);
      for (let t = 0; t < p.idx.length; t += 3) { const q = [];
        for (let k = 0; k < 3; k++) { const o = p.idx[t + k] * 8, n = norm([-p.v[o + 3], p.v[o + 4], p.v[o + 5]]); q.push([-p.v[o] * s, p.v[o + 1] * s, p.v[o + 2] * s], n); }
        let col = base, key = hex(base), look = lamps[p.material];
        if (v.mats) { col = mcol; key = p.material; look = mlook; }
        else if (im) { const o = p.idx[t] * 8, u = p.v[o + 6] - Math.floor(p.v[o + 6]), w = p.v[o + 7] - Math.floor(p.v[o + 7]), i = (Math.min(im.height - 1, Math.floor(w * im.height)) * im.width + Math.min(im.width - 1, Math.floor(u * im.width))) * 4;
          col = [0, 1, 2].map((c) => im.data[i + c] * p.color[c]); key = hex(col); look = key === v.paint ? 'paint' : v.looks[key]; }
        if (look === 'glass' && v.belt && Math.min(q[0][1], q[2][1], q[4][1]) < v.belt) { look = 'dark'; key += ':low'; }
        tris.push({ wheel, hub, bar, key, look: look || 'trim', col: col.map((c) => c / 255), q }); } }
    // The wheels: one at each corner (in the order of WHEELS), found by which side of the vehicle and of the axles' midpoint it is on.
    const box = (list) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const t of list) for (let k = 0; k < 6; k += 2) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], t.q[k][c]); hi[c] = Math.max(hi[c], t.q[k][c]); } return { lo, hi, c: lo.map((l, c) => (l + hi[c]) / 2) }; };
    const wt = tris.filter((t) => t.wheel), all = box(wt); if (!wt.length) throw new Error('no wheels found in the model');
    const at = (list) => { const out = [[], [], [], []]; for (const t of list) { const c = [0, 2, 4].reduce((a, k) => add(a, t.q[k]), [0, 0, 0]); out[(c[0] > all.c[0] * 3 ? 1 : 0) + (c[2] < all.c[2] * 3 ? 2 : 0)].push(t); } return out; };
    const corner = at(wt), hubs = at(tris.filter((t) => t.hub));
    if (corner.some((c) => !c.length)) throw new Error('the model does not have a wheel at each corner');
    const W = corner.map(box), O = [(W[0].c[0] + W[1].c[0] + W[2].c[0] + W[3].c[0]) / 4, Math.min(...W.map((w) => w.lo[1])), (W[0].c[2] + W[1].c[2] + W[2].c[2] + W[3].c[2]) / 4];
    const measured = { WB: (W[0].c[2] + W[1].c[2] - W[2].c[2] - W[3].c[2]) / 2, TR: (W[1].c[0] + W[3].c[0] - W[0].c[0] - W[2].c[0]) / 2, WR: (W[0].hi[1] - W[0].lo[1]) / 2, WW: W[0].hi[0] - W[0].lo[0] };
    for (const k in measured) if (Math.abs(measured[k] - v[k]) > 0.02) console.warn('[drive] ' + v.name + ': ' + k + ' is ' + measured[k].toFixed(3) + ' m in the model, ' + v[k] + ' in its description');
    // Sorted by colour into flat-coloured groups: the body about the point on the ground midway between the axles, a wheel about its own centre.
    const groups = (list, origin) => { const G = new Map();
      for (const t of list) { let g = G.get(t.key); if (!g) G.set(t.key, g = { geo: new Geo(), look: t.look, col: t.look === 'paint' ? null : t.look === 'glass' || Object.values(lamps).includes(t.look) ? MAT[t.look][0] : t.col });
        for (let k = 0; k < 6; k += 2) g.geo.vtx(sub(t.q[k], origin), t.q[k + 1]); }
      return [...G.values()].map((g) => ({ ...upload(g.geo), look: g.look, col: g.col, mt: (MAT[g.look] || MAT.trim)[1] })); };
    const inside = {}; if (v.inside) v.inside((k) => (inside[k] = inside[k] || new Geo()));
    const bodyTris = tris.filter((t) => !t.wheel && !t.hub && !t.bar), bb = box(bodyTris);
    // Handlebars: about their pivot (`barsAt`, mirrored into car space); and a modelled rider, whose hands go with them.
    const pivot = v.barsAt && [-v.barsAt[0] * s, v.barsAt[1] * s, v.barsAt[2] * s], barsAt = pivot && sub(pivot, O);
    let rider = null, riderBars = null;
    if (v.rider) { const G = {}, H = {}; v.rider((k) => (G[k] = G[k] || new Geo()), (k) => (H[k] = H[k] || new Geo()));
      const up = (geo, k, o) => { if (o) for (let i = 0; i < geo.v.length; i += 8) { geo.v[i] -= o[0]; geo.v[i + 1] -= o[1]; geo.v[i + 2] -= o[2]; } const look = k === 'rider' ? 'cloth' : k; return { ...upload(geo), look, col: MAT[look][0], mt: MAT[look][1] }; };
      rider = Object.keys(G).map((k) => up(G[k], k)); riderBars = Object.keys(H).map((k) => up(H[k], k, barsAt)); }
    // A model vehicle has a left wheel and a right one (the fronts' shapes serve the rears), and the same for the hubs.
    return (MESHES[id] = { parts: groups(bodyTris, O), inside: Object.keys(inside).map((k) => ({ ...upload(inside[k]), look: k, col: MAT[k][0], mt: MAT[k][1] })), wheels: [groups(corner[0], W[0].c), groups(corner[1], W[1].c)],
      hubs: hubs[0].length ? [groups(hubs[0], W[0].c), groups(hubs[1], W[1].c)] : null,
      bars: pivot ? groups(tris.filter((t) => t.bar), pivot) : null, barsAt, rider, riderBars, origin: O,
      measured, extent: [sub(bb.lo, O), sub(bb.hi, O)], triangles: tris.length });
  }
  // The vehicle asked for. The Raptor is the default; until its file has been read (the first time Drive is entered) the field
  // pickup stands in for it, and goes on doing so if the file cannot be read.
  const DEFAULT = 'raptor', selectable = ['raptor', 'atv', 'wrx', 'bmw1m', 'atst']; let WANT = DEFAULT;
  // Choose the vehicle. A model vehicle is read first (once): the current one stays until it is ready. Returns a promise then.
  function setVehicle(id) {
    if (!selectable.includes(id)) id = DEFAULT; WANT = id;
    if ((VEHICLES[id].glb || VEHICLES[id].own) && !MESHES[id]) { const el = document.getElementById('driveVehicle'); if (el) el.value = VEHICLES[DRIVE.vehicle].hidden ? id : DRIVE.vehicle; syncBar(id);
      return (LOADING[id] = LOADING[id] || loadModel(id)).then(() => { if (WANT === id) setVehicle(id); else syncBar(); return WANT === id; }, (e) => { delete LOADING[id]; console.warn('[drive] ' + VEHICLES[id].name + ' not loaded: ' + e.message); showToast(e.declined ? 'The BMW needs its model file: choose it again to add it' : VEHICLES[id].name + ' could not be loaded'); if (WANT === id) WANT = DRIVE.vehicle; syncBar(); return false; }); }
    DRIVE.vehicle = id; V = VEHICLES[id]; WB = V.WB; TR = V.TR; WR = V.WR; HALF_W = V.half[0]; HALF_L = V.half[1];
    meshesFor(id); if (DRIVE.spawned) { const p = pose(); DRIVE.y = p.y; DRIVE.pitch = p.pitch; DRIVE.roll = p.roll; DRIVE.air = DRIVE.flipped = false; DRIVE.vyw = 0; }
    const el = document.getElementById('driveVehicle'); if (el) el.value = id; syncBar();
  }
  // The vehicle bar's buttons: the current vehicle lit, one being read dimmed.
  function syncBar(loading) { for (const b of document.querySelectorAll('#driveBar .db-btn')) { b.classList.toggle('active', b.dataset.v === DRIVE.vehicle); b.classList.toggle('loading', b.dataset.v === loading); b.setAttribute('aria-pressed', b.dataset.v === DRIVE.vehicle); } }
  // Switch vehicle from a control (the bar, the Move tab, N): the toast names it once it is the one being driven.
  function pickVehicle(id) { return Promise.resolve(setVehicle(id)).then((ok) => { if (ok !== false) showToast(V.name); return ok; }); }
  function nextVehicle(step = 1) { const ids = selectable.filter((id) => !VEHICLES[id].own || MESHES[id] || id === WANT); return pickVehicle(ids[(ids.indexOf(WANT) + step + ids.length) % ids.length]); }

  /* ---------------------------------------------------------------- the ground under the vehicle */
  const F2 = (h) => [Math.sin(h), -Math.cos(h)], R2 = (h) => [Math.cos(h), Math.sin(h)];
  const ground = (x, z) => heightAt(clamp(x, -S.width / 2, S.width / 2), clamp(z, -S.depth / 2, S.depth / 2));
  const waterDepth = (x, z) => (typeof waterDepthAt === 'function' ? waterDepthAt(x, z) : -1);
  function waterAt(x, z) {
    if (waterDepth(x, z) > 0.12) return true;
    if (typeof CHAN !== 'undefined' && CHAN.field) return chanZone(x, z) === 1;
    return S.source === 'demo' && S.showWater && Math.abs(z - riverZ(x)) < 3.4;
  }
  // What the wheels are on: [label, rolling resistance m/s², top-speed factor, sideways grip 1/s].
  function surfaceAt(x, z) {
    const L = LAYERS.land ? LAYERS.land.at(x, z) : null;
    if (L && L.hard > 0.3) return ['paved road', 0.22, 1.25, 10];
    if (L && L.road > 0.3) return ['gravel road', 0.38, 1.12, 8];
    if (waterDepth(x, z) > 0.8) return ['deep water', 9, 0.12, 4];
    if (waterAt(x, z)) return ['water', 5.5, 0.22, 5];
    const wet = Math.max(S.hydro ? fieldAt(S.hydro.wet, x, z) : 0, L ? (L.stand && L.stand.wet ? 0.75 : L.wet > 0.5 ? 0.75 : 0) : 0);
    if (wet > Math.max(0.6, S.hyd.thr + 0.1)) return ['wet ground', 1.7, 0.5, 5];
    if (S.source === 'demo' && Math.abs(z - trailZ(x)) < 2.2) return ['trail', 0.4, 1.1, 8];
    return ['off-road', 0.75, 1, 9];
  }
  // Solid things, in a spatial hash of 4 m cells: tree stems and snags over 3.5 m, large boulders.
  function buildObstacles() {
    const map = new Map(), addO = (x, z, r) => { const k = Math.floor(x / 4 + 2048) * 4096 + Math.floor(z / 4 + 2048); (map.get(k) || map.set(k, []).get(k)).push(x, z, r); };
    let n = 0;
    for (const g of forestGroups) {
      const tree = g.pv ? g.kind === 'tree' : g.veg ? !!(VegTrees.allTrees ? VegTrees.allTrees() : VegTrees.TREE_PRESETS)[g.veg.species] : g.name === 'snag', rock = g.name === 'rock' || !!g.sp.stone; // generated rocks and scanned stones (library.js)
      if (!tree && !rock) continue;
      for (let i = 0, d = g.data; i < g.n; i++) { const o = i * 8, h = d[o + 3];
        if (tree ? h < 3.5 : h < 0.9) continue; addO(d[o], d[o + 2], tree ? 0.07 + 0.0115 * h : 0.42 * h); n++; } }
    // Wacky objects (wacky.js) of any height are solid too: a circle inside the narrower of their two sides.
    if (window.WackyLibrary) for (const it of S.placed) { if (it.hidden || it.item.charCodeAt(0) !== 119) continue; const m = WackyLibrary.model(it.item); if (!m || m.height * it.scale < 0.7) continue; addO(it.x, it.z, Math.min(3.5, Math.min(m.size[0], m.size[2]) * 0.45 * it.scale)); n++; }
    // Structures (structures.js): a turbine's tower.
    if (window.OzoneStructures && OzoneStructures.footOf) for (const it of S.placed) { if (it.hidden || !OzoneStructures.isStructure(it.item)) continue; const r = OzoneStructures.footOf(it); if (r > 0) { addO(it.x, it.z, Math.min(3.5, r)); n++; } }
    // Rock from the Geological Studio (geology.js): circles round the cells where it stands more than 0.9 m proud of the ground.
    if (window.Geology && Geology.obstacles) for (const [x, z, r] of Geology.obstacles()) { addO(x, z, Math.min(3.5, r)); n++; }
    DRIVE.obst = map; DRIVE.obstN = n;
  }
  function obstacleSig() { let n = 0; for (const g of forestGroups) n += g.n; return (S.forestRev || 0) + ':' + n + ':' + S.placed.length + ':' + (window.Geology ? Geology.state.rev + (Geology.state.visible ? 'v' : 'h') : ''); }
  function collide() {
    if (!DRIVE.collide || !DRIVE.obst) return;
    const D = DRIVE, rc = HALF_W * 0.94, reach = Math.max(0, HALF_L - rc), bounce = D.wacky ? 1.9 : 1.15;
    for (const end of [1, -1]) {
      const f = F2(D.heading), cx = D.x + f[0] * end * reach, cz = D.z + f[1] * end * reach, i0 = Math.floor((cx - 4) / 4 + 2048), i1 = Math.floor((cx + 4) / 4 + 2048), j0 = Math.floor((cz - 4) / 4 + 2048), j1 = Math.floor((cz + 4) / 4 + 2048);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const l = D.obst.get(i * 4096 + j); if (!l) continue;
        for (let q = 0; q < l.length; q += 3) { const dx = cx - l[q], dz = cz - l[q + 1], rr = rc + l[q + 2], d2 = dx * dx + dz * dz; if (d2 >= rr * rr || d2 < 1e-6) continue;
          const d = Math.sqrt(d2), nx = dx / d, nz = dz / d, pen = rr - d, vn = D.vx * nx + D.vz * nz;
          D.x += nx * pen; D.z += nz * pen;
          if (vn < 0) { D.vx -= bounce * vn * nx; D.vz -= bounce * vn * nz; D.vx *= 0.97; D.vz *= 0.97; D.hit = Math.max(D.hit, Math.min(1, -vn / 7)); D.vp += -vn * 0.02 * end;
            // Wacky: a hard knock throws it up and spins it.
            if (D.wacky && -vn > 4) { D.air = true; D.vyw = Math.max(D.vyw, -vn * 0.35); D.wy += (Math.random() - 0.5) * -vn * 0.4; D.wr += (Math.random() - 0.5) * -vn * 0.25; } }
          D.heading += (f[0] * nz - f[1] * nx) * pen * 0.22 * end; } }
    }
    const L = LAYERS.land;
    if (L && LAYERS.show !== false) for (const end of [1, -1]) { const f = F2(D.heading), a = L.at(D.x + f[0] * end * HALF_L * 0.93, D.z + f[1] * end * HALF_L * 0.93); if (a && a.built > 0.3) { D.x -= f[0] * end * 0.25; D.z -= f[1] * end * 0.25; const vf = D.vx * f[0] + D.vz * f[1]; if (vf * end > 0) { D.vx -= f[0] * vf * (bounce + 0.05); D.vz -= f[1] * vf * (bounce + 0.05); D.hit = Math.max(D.hit, Math.min(1, Math.abs(vf) / 7)); } } }
  }

  /* ---------------------------------------------------------------- entering, leaving, moving the vehicle */
  function seat(x, z, heading) {
    const D = DRIVE; D.x = clamp(x, -S.width * 0.47, S.width * 0.47); D.z = clamp(z, -S.depth * 0.47, S.depth * 0.47); if (heading != null) { D.heading = heading; D.camYaw = heading; }
    D.vx = D.vz = D.vf = D.steer = D.vy = D.vp = D.vr = D.vyw = D.wp = D.wr = D.wy = 0; D.air = D.flipped = false; D.gy = null;
    const p = pose(); D.y = p.y; D.pitch = p.pitch; D.roll = p.roll; D.terrain = S.heights; D.spawned = true;
  }
  window.driveEnter = function (prev) {
    const D = DRIVE, c = S.camera, from = prev === 'orbit' ? [S.orbit.x, S.orbit.z] : [c.x, c.z];
    setVehicle(WANT);
    if (!(D.spawned && D.terrain === S.heights && Math.hypot(D.x - from[0], D.z - from[1]) < 18)) seat(from[0], from[1], c.yaw);
    D.on = true; D.lookYaw = 0; D.lookPitch = D.cab ? 0 : -0.2; D.camYaw = D.heading; D.obstSig = ''; driveHud();
  };
  window.driveExit = function () {
    const D = DRIVE, r = R2(D.heading), c = S.camera; D.on = false; D.vx = D.vz = D.vf = 0;
    c.x = clamp(D.x - r[0] * (HALF_W + 1.1), -S.width * 0.485, S.width * 0.485); c.z = clamp(D.z - r[1] * (HALF_W + 1.1), -S.depth * 0.485, S.depth * 0.485); c.yaw = D.heading; c.pitch = -0.05; c.y = ground(c.x, c.z) + 2.05; driveHud();
  };
  window.driveReseat = function () { if (DRIVE.spawned) seat(DRIVE.x, DRIVE.z, null); };
  window.driveTo = function (x, z) { seat(x, z, null); lodAnchor = null; };
  window.driveToggleView = function () { const D = DRIVE; D.cab = !D.cab; D.lookYaw = 0; D.lookPitch = D.cab ? 0 : -0.2; const el = $('driveCab'); if (el) el.checked = D.cab; showToast(D.cab ? 'Cab view' : 'Chase view'); };
  window.driveLook = function (dx, dy) { const D = DRIVE; D.lookYaw -= dx * 0.0025; D.lookPitch = clamp(D.lookPitch - dy * 0.0022, D.cab ? -0.7 : -1.2, D.cab ? 0.6 : 0.25); if (D.cab) D.lookYaw = clamp(D.lookYaw, -2.5, 2.5); D.lookT = performance.now(); };
  function rightVehicle() { const D = DRIVE; if (!D.spawned) return; const p = pose(); D.flipped = false; D.air = true; D.pitch = p.pitch; D.roll = p.roll; D.y = Math.max(D.y, p.y) + 0.8; D.vyw = 1.5; D.wp = D.wr = D.wy = 0; D.vx *= 0.3; D.vz *= 0.3; showToast('Back on its wheels'); }
  function setWacky(on) { const D = DRIVE; D.wacky = !!on; if (!on) { D.air = false; D.flipped = false; D.wp = D.wr = D.wy = 0; const p = pose(); D.pitch = p.pitch; D.roll = p.roll; } const el = document.getElementById('driveWacky'); if (el) el.checked = D.wacky;
    showToast(on ? 'Wacky physics: low gravity, big engine, bouncy everything · SPACE jumps · W S A D turn it in the air · R rights it' : 'Normal physics'); driveHud(); }

  // Where the four wheels meet the ground, and the body pose that rests on them.
  function pose() {
    const D = DRIVE, f = F2(D.heading), r = R2(D.heading), h = WHEELS.map(([sd, end]) => ground(D.x + r[0] * sd * TR / 2 + f[0] * end * WB / 2, D.z + r[1] * sd * TR / 2 + f[1] * end * WB / 2));
    return { h, y: (h[0] + h[1] + h[2] + h[3]) / 4, pitch: Math.atan2((h[0] + h[1] - h[2] - h[3]) / 2, WB), roll: Math.atan2((h[0] + h[2] - h[1] - h[3]) / 2, TR) };
  }
  const wrap = (a) => ((a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  window.driveUpdate = function (dt) {
    const D = DRIVE, k = S.keys; if (!D.spawned || D.terrain !== S.heights) seat(S.camera.x, S.camera.z, S.camera.yaw);
    if (!(dt > 0)) return; // two frames at one time: nothing has moved (and the body's springs divide by the time)
    const PADG = S.pad || {}; // a gamepad's axes for this frame (app.js studioPad; nothing without one)
    const thr = clamp((k.has('w') || k.has('arrowup') ? 1 : 0) - (k.has('s') || k.has('arrowdown') ? 1 : 0) - S.nav.jy + (PADG.forward || 0), -1, 1), st = clamp((k.has('d') || k.has('arrowright') ? 1 : 0) - (k.has('a') || k.has('arrowleft') ? 1 : 0) + S.nav.jx + (PADG.side || 0), -1, 1);
    const space = k.has(' ') || k.has('space') || !!PADG.brake, boost = k.has('shift') || !!PADG.fast, W = D.wacky, G = 9.81 * (W ? 0.42 : 1);
    const hand = space && !W, brake = k.has('b') || !!D.pedal; // SPACE is the handbrake (it lets the back end slide), B and the pedal the brakes
    const now = performance.now(); if (now - D.obstT > 600) { D.obstT = now; const sig = obstacleSig(); if (sig !== D.obstSig) { D.obstSig = sig; buildObstacles(); } }
    const steps = 3, h = dt / steps; let accF = 0, accL = 0;
    for (let q = 0; q < steps; q++) {
      let f = F2(D.heading), r = R2(D.heading), vf = D.vx * f[0] + D.vz * f[1], vl = D.vx * r[0] + D.vz * r[1];
      const on = surfaceAt(D.x, D.z), label = on[0], open = /^(off-road|wet ground|trail)$/.test(label) ? V.rough || 0 : 0; // an ATV hardly minds the rough
      const res = on[1] * (1 - 0.7 * open), vm = on[2] + (1.3 - on[2]) * open, grip = on[3]; const v0 = vf;
      D.surface = D.air ? 'airborne' : D.flipped ? 'on its roof' : label;
      if (D.air || D.flipped) {
        // No traction: in the air it keeps its momentum (a little drag) and its spin; on its roof it slides to a stop.
        const drag = D.flipped ? Math.exp(-2.2 * h) : Math.exp(-0.05 * h); D.vx *= drag; D.vz *= drag; D.heading += D.wy * h; D.wy *= Math.exp(-0.6 * h);
      } else {
        const vmax = D.top / 3.6 * vm * V.top * (boost ? 1.35 : 1) * (W ? 1.7 : 1);
        const gf = (ground(D.x + f[0] * 1.3, D.z + f[1] * 1.3) - ground(D.x - f[0] * 1.3, D.z - f[1] * 1.3)) / 2.6, gs = (ground(D.x + r[0] * 0.8, D.z + r[1] * 0.8) - ground(D.x - r[0] * 0.8, D.z - r[1] * 0.8)) / 1.6;
        const sinF = gf / Math.hypot(1, gf), sinS = gs / Math.hypot(1, gs); D.slope = gf;
        let a = 0; const A = 4.6 * V.power * (boost ? 1.3 : 1) * (W ? 2.2 : 1), BR = 9.5;
        if (thr > 0) a += vf >= -0.4 ? A * thr * Math.max(0, 1 - vf / vmax) : BR;
        else if (thr < 0) a -= vf > 0.5 ? BR : A * 0.7 * -thr * Math.max(0, 1 + vf / (vmax * 0.38));
        a -= G * sinF * 0.85 / V.climb;
        vf += a * h;
        const fr = (res + 0.035 * Math.abs(vf) + (thr === 0 ? 1.1 : 0) + (hand ? 8 : 0) + (brake ? 9.5 : 0)) * h;
        if (Math.abs(vf) <= fr || (thr === 0 && Math.abs(vf) < 0.35 && Math.abs(sinF) < 0.5)) vf = thr === 0 || hand || brake ? 0 : vf; else vf -= Math.sign(vf) * fr;
        if (Math.abs(vf) > vmax * 1.6) vf = Math.sign(vf) * vmax * 1.6;
        vl -= G * sinS * 0.45 * h * (Math.abs(vf) > 0.3 || Math.abs(sinS) > 0.45 ? 1 : 0); vl *= Math.exp(-(hand ? 1.6 : grip * V.grip * (W ? 0.75 : 1)) * h);
        // As tight as an ordinary corner asks (controls.js steerLock), and never less than it was at speed.
        const lock = Math.max(lerp(0.6, 0.13, clamp(Math.abs(vf) / 21, 0, 1)) * (WB < 2 ? 1.25 : 1), OzoneControls.steerLock(vf, WB, 9)), want = st * lock, rate = (st ? 2.8 : 3.6) * h; D.steer += clamp(want - D.steer, -rate, rate);
        const yawRate = vf / WB * Math.tan(D.steer); D.heading += yawRate * h; D.wy = yawRate;
        f = F2(D.heading); r = R2(D.heading); D.vx = f[0] * vf + r[0] * vl; D.vz = f[1] * vf + r[1] * vl;
        accL += yawRate * vf / steps;
      }
      const nx = D.x + D.vx * h, nz = D.z + D.vz * h, lx = S.width * 0.485, lz = S.depth * 0.485;
      if (Math.abs(nx) > lx) D.vx = W ? -D.vx * 0.6 : 0; if (Math.abs(nz) > lz) D.vz = W ? -D.vz * 0.6 : 0; D.x = clamp(nx, -lx, lx); D.z = clamp(nz, -lz, lz);
      collide();
      D.vf = D.vx * F2(D.heading)[0] + D.vz * F2(D.heading)[1]; if (!D.air) D.spin += D.vf / WR * h; else D.spin += (D.spinRate || 0) * h; accF += (D.vf - v0) / h / steps;
    }
    const p = pose();
    if (W) wackyVertical(dt, p, thr, st, space);
    else {
      // The body rides its four wheels on a spring and damper; it squats under power, dives under brakes and leans out of turns.
      const K = 95, C = 12.5, sb = 2, hs = dt / sb, tp = p.pitch + clamp(accF * 0.0075, -0.06, 0.06), tr = p.roll - clamp(accL * 0.008, -0.07, 0.07);
      for (let q = 0; q < sb; q++) { D.vy += (K * (p.y - D.y) - C * D.vy) * hs; D.y += D.vy * hs; D.vp += (K * (tp - D.pitch) - C * D.vp) * hs; D.pitch += D.vp * hs; D.vr += (K * (tr - D.roll) - C * D.vr) * hs; D.roll += D.vr * hs; }
      if (D.y < p.y - 0.16) { D.y = p.y - 0.16; D.vy = Math.max(0, D.vy); }
    }
    rut(); D.gy = p.y; D.hit *= Math.exp(-dt * 5);
    let dy = wrap(D.heading - D.camYaw); D.camYaw += dy * Math.min(1, dt * (2.2 + Math.abs(D.vf) * 0.25));
    if (!D.cab && now - D.lookT > 2200 && Math.abs(D.vf) > 1.5) D.lookYaw *= Math.exp(-dt * 2.2);
    if (S.frame % 6 === 0) driveHud();
  };
  /* TYRE TRACKS (tiretracks.js): what the wheels leave where they run off the pavement, drawn over the ground (app.js) and
   * pressed into the painted grass (grass.js). New ground starts clean. */
  const TRK = window.OzoneTracks || null, RUT = { T: TRK ? TRK.trail() : null, paint: null, terrain: null, id: '' };
  window.driveTrail = () => (RUT.T && RUT.terrain === S.heights && RUT.T.count ? RUT.T : null);
  function printAt(x, z) {
    const label = surfaceAt(x, z)[0]; if (/water|paved/.test(label)) return [0, 0]; if (label === 'gravel road') return TRK.kindOf(label); if (label === 'trail') return [TRK.KIND.soil, 0.6]; if (label === 'wet ground') return [TRK.KIND.mud, 1];
    const L = LAYERS.land ? LAYERS.land.at(x, z) : null, st = L && L.stand; return st ? TRK.kindOf(st.biome || st.cls) : [TRK.KIND.grass, 0.9];
  }
  function rut() {
    const D = DRIVE, T = RUT.T; if (!T) return; if (RUT.terrain !== S.heights) { TRK.clear(T); RUT.terrain = S.heights; } if (RUT.id !== D.vehicle) { TRK.lift(T); RUT.id = D.vehicle; } if (V.walker) return;
    const f = F2(D.heading), r = R2(D.heading), drop = (p) => [p[0], ground(p[0], p[2]), p[2]];
    TRK.lay(T, { WB, TR, WW: V.WW, steer: D.steer, slip: D.vx * r[0] + D.vz * r[1], grounded: !D.air && !D.flipped, drop,
      at(right, ahead) { const x = D.x + r[0] * right + f[0] * ahead, z = D.z + r[1] * right + f[1] * ahead, q = printAt(x, z); return { p: [x, ground(x, z), z], kind: q[0], k: q[1] }; } });
  }
  window.drawTracks = function (proj, view) {
    const T = window.driveTrail(); if (!T || SHADOW.pass) return; if (!RUT.paint) { try { RUT.paint = TRK.painter(gl); } catch (e) { console.warn('Tyre tracks are not drawn', e); RUT.T = null; return; } }
    const c = S.camera, sun = getSunDir(), k = clamp(sun[1] * 4, 0, 1); TRK.focus(T, [c.x, 0, c.z]);
    // Positions are taken from the camera's foot, so the numbers stay small.
    RUT.paint.draw(T, mul4(proj, view), [0, 0, 0], sun.map((v) => v * k), [c.x, c.y, c.z]);
  };
  /* WACKY: the body has its own vertical speed. On the ground it follows the ground — unless the ground falls away faster
   * than (low) gravity can pull it down, and then it flies; it also jumps on SPACE. In the air it keeps its spin, W S pitch it
   * and A D roll it; it bounces when it lands hard, and lands on its roof if it comes down upside down. */
  function wackyVertical(dt, p, thr, st, space) {
    const D = DRIVE, G = 9.81 * 0.42, rate = D.gy == null ? 0 : (p.y - D.gy) / Math.max(dt, 1e-3);
    if (!D.air && !D.flipped) {
      const fall = D.vyw - G * dt;
      if (rate < fall - 0.6 && Math.abs(D.vf) > 4) { D.air = true; D.vyw = fall; D.y = Math.max(D.y, p.y); D.wp = clamp(-(p.pitch - D.pitch) / Math.max(dt, 1e-3) * 0.15, -2, 2) + D.vp * 0.3; D.wr = D.vr * 0.3; D.airT = 0; D.spinRate = D.vf / WR; }
      else if (space && !D.jumpHeld) { D.air = true; D.y = Math.max(D.y, p.y) + 0.02; D.vyw = 6.2 + Math.abs(D.vf) * 0.08; D.wp = 0.25 * thr; D.wr = 0; D.airT = 0; D.spinRate = D.vf / WR; }
      else {
        D.vyw = clamp(rate, -20, 20);
        const K = 60, C = 6.5, sb = 2, hs = dt / sb; // softer and bouncier than the normal ride
        for (let q = 0; q < sb; q++) { D.vy += (K * (p.y - D.y) - C * D.vy) * hs; D.y += D.vy * hs; D.vp += (K * (p.pitch - D.pitch) - C * D.vp) * hs; D.pitch += D.vp * hs; D.vr += (K * (p.roll - D.roll) - C * D.vr) * hs; D.roll += D.vr * hs; }
        if (D.y < p.y - 0.22) { D.y = p.y - 0.22; D.vy = Math.max(0, D.vy); }
      }
    }
    D.jumpHeld = space;
    if (D.air) {
      D.airT += dt; D.vyw -= G * dt; D.y += D.vyw * dt;
      D.wp += -thr * 2.6 * dt; D.wr += st * 3.0 * dt; D.wp *= Math.exp(-0.25 * dt); D.wr *= Math.exp(-0.25 * dt);
      D.pitch += D.wp * dt; D.roll += D.wr * dt;
      if (D.y <= p.y && D.vyw < 0) {
        const impact = -D.vyw, up = Math.cos(wrap(D.pitch - p.pitch)) * Math.cos(wrap(D.roll - p.roll));
        D.best = Math.max(D.best || 0, D.airT); D.hit = Math.min(1, impact / 10); D.y = p.y;
        if (up < 0.1) { D.air = false; D.flipped = true; D.vyw = 0; D.wp = D.wr = 0; D.roll = p.roll + Math.PI * Math.sign(wrap(D.roll - p.roll) || 1); D.pitch = p.pitch; showToast('On its roof · R puts it back on its wheels'); }
        else if (impact > 3.2) { D.vyw = impact * 0.42; D.wp = -D.wp * 0.35 + (p.pitch - D.pitch) * 2; D.wr = -D.wr * 0.35 + (p.roll - D.roll) * 2; D.airT = 0; }
        else { D.air = false; D.vyw = 0; D.vy = -impact * 0.6; D.vp = D.wp * 0.2; D.vr = D.wr * 0.2; D.pitch = lerp(D.pitch, p.pitch, 0.5); D.roll = lerp(D.roll, p.roll, 0.5); D.wp = D.wr = 0; }
      }
    } else if (D.flipped) { D.y = p.y + 0.1; D.pitch = lerp(D.pitch, p.pitch, 0.2); const target = p.roll + Math.PI * Math.sign(wrap(D.roll - p.roll) || 1); D.roll = lerp(D.roll, target, 0.2); }
  }

  /* ---------------------------------------------------------------- pose → matrices, the camera, drawing */
  function basis() {
    const D = DRIVE, f = F2(D.heading), r = R2(D.heading), cp = Math.cos(D.pitch), sp = Math.sin(D.pitch), cr = Math.cos(D.roll), sr = Math.sin(D.roll);
    // heading, then pitch about the right axis, then roll about the forward axis
    const F0 = [f[0] * cp, sp, f[1] * cp], U0 = [-f[0] * sp, cp, -f[1] * sp], R0 = [r[0], 0, r[1]];
    const U = norm(add(mul(U0, cr), mul(R0, sr))), R = norm(cross(F0, U));
    return { R, U, F: F0, O: [D.x, D.y, D.z] };
  }
  const toWorld = (B, p) => [B.O[0] + B.R[0] * p[0] + B.U[0] * p[1] + B.F[0] * p[2], B.O[1] + B.R[1] * p[0] + B.U[1] * p[1] + B.F[1] * p[2], B.O[2] + B.R[2] * p[0] + B.U[2] * p[1] + B.F[2] * p[2]];
  function viewMatrix(eye, fwd, up) {
    const z = norm(fwd.map((v) => -v)), x = norm(cross(up, z)), y = cross(z, x);
    return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]);
  }
  window.driveView = function () {
    const D = DRIVE, c = S.camera, B = basis();
    if (D.cab) {
      const eye = toWorld(B, [V.eye[0], V.eye[1] + D.hit * 0.02, V.eye[2]]), cy = Math.cos(D.lookPitch), sy = Math.sin(D.lookPitch), a = D.lookYaw;
      const dir = norm([0, 1, 2].map((i) => B.F[i] * cy * Math.cos(a) + B.R[i] * cy * Math.sin(a) + B.U[i] * sy)), up = norm([B.U[0] * 0.7, B.U[1] * 0.7 + 0.3, B.U[2] * 0.7]);
      c.x = eye[0]; c.y = eye[1]; c.z = eye[2]; c.yaw = Math.atan2(dir[0], -dir[2]); c.pitch = Math.asin(clamp(dir[1], -1, 1)); D.eye = eye;
      return viewMatrix(eye, dir, up[1] > 0.05 ? up : [0, 1, 0]);
    }
    const yaw = D.camYaw + D.lookYaw, pitch = D.lookPitch, dist = V.cam[1] + Math.min(2.4, Math.abs(D.vf) * 0.12) + (D.air ? 2 : 0), T = [D.x, D.y + V.cam[0], D.z];
    const dir = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
    const ex = clamp(T[0] - dir[0] * dist, -S.width / 2, S.width / 2), ez = clamp(T[2] - dir[2] * dist, -S.depth / 2, S.depth / 2), ey = Math.max(ground(ex, ez) + 0.7, T[1] - dir[1] * dist + 0.5);
    c.x = ex; c.y = ey; c.z = ez; c.yaw = yaw; c.pitch = pitch; D.eye = [ex, ey, ez];
    return lookAt([ex, ey, ez], T);
  };
  window.driveUniforms = function (program) {
    const D = DRIVE, on = D.spawned && D.terrain === S.heights && !S.bare, f = F2(D.heading);
    gl.uniform4f(gl.getUniformLocation(program, 'uCar'), D.x, D.y, D.z, on ? 1 : 0); gl.uniform4f(gl.getUniformLocation(program, 'uCarAxes'), f[0], f[1], HALF_W, HALF_L);
  };
  /* The walking figure on a model vehicle (`riderFigure`: its grips, [left, right] in the file's own coordinates, where the Trail
   * rider's riding clip puts the wrists at rest; the saddle and footboards a figure without that clip is seated on). Its pose is
   * in the vehicle file's coordinates (moved by `off` and drawn at its scale k), so it is drawn mirrored into car space like the
   * vehicle. The grips turn with the bars about `barsAt`: the steer is a turn about the vertical, the other way in the file
   * (its +x is the vehicle's left). Returns the figure drawn, or null while its file is read. */
  function riderFigure(B, mat, U) {
    const v = V, rf = v.riderFigure, a = -DRIVE.steer, c = Math.cos(a), s = Math.sin(a), P = v.barsAt || [0, 0, 0], M = meshesFor(DRIVE.vehicle), O = M.origin || [0, 0, 0];
    const grips = rf.grips.map((g) => { const dx = g[0] - P[0], dz = g[2] - P[2]; return [P[0] + c * dx + s * dz, g[1], P[2] - s * dx + c * dz]; });
    const R = OzoneRider.pose(performance.now() / 1000, { grips, turn: [0, Math.sin(a / 2), 0, Math.cos(a / 2)], hip: rf.hip, feet: rf.feet, lean: rf.lean }); if (!R) return null;
    const F = R.M, k = R.k, o = R.off, X = mul(B.R, -1);
    gl.uniformMatrix4fv(U('uModel'), false, mat(mul(X, k), mul(B.U, k), mul(B.F, k), toWorld(B, [-O[0] - o[0], -O[1] + o[1], -O[2] + o[2]]))); gl.bindVertexArray(F.vao);
    for (const g of F.ranges) { gl.uniform4fv(U('uColor'), g.color); gl.uniform4fv(U('uMat'), g.mat); gl.drawElements(gl.TRIANGLES, g.count, gl.UNSIGNED_INT, g.start * 4); }
    gl.uniformMatrix4fv(U('uModel'), false, mat(B.R, B.U, B.F, B.O)); return F;
  }
  window.drawVehicle = function (proj, view) {
    const D = DRIVE; if (!D.spawned || D.terrain !== S.heights || !selectable.includes(D.vehicle)) return; const M = meshesFor(D.vehicle);
    const B = basis(), U = (n) => gl.getUniformLocation(modelProgram, n), inCab = D.on && D.cab && S.mode === 'drive' && !S.tour.playing;
    commonUniforms(modelProgram, proj, view, 0); gl.uniform1f(U('uHasTex'), 0); gl.disable(gl.CULL_FACE);
    const mat = (X, Y, Z, O) => new Float32Array([X[0], X[1], X[2], 0, Y[0], Y[1], Y[2], 0, Z[0], Z[1], Z[2], 0, O[0], O[1], O[2], 1]);
    const paint = PAINTS[D.colour] || PAINTS.white;
    const draw = (m, key) => { const [col, mt] = MAT[key] || MAT.trim, c = col || paint; gl.uniform4f(U('uColor'), c[0], c[1], c[2], 1); gl.uniform4f(U('uMat'), mt[0], mt[1], mt[2], mt[3]); gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, m.count); };
    gl.uniformMatrix4fv(U('uModel'), false, mat(B.R, B.U, B.F, B.O));
    const part = (p) => { const c = p.col || paint; gl.uniform4f(U('uColor'), c[0], c[1], c[2], 1); gl.uniform4f(U('uMat'), p.mt[0], p.mt[1], p.mt[2], p.mt[3]); gl.bindVertexArray(p.vao); gl.drawArrays(gl.TRIANGLES, 0, p.count); };
    // A walker: skinned in its walk by the ground covered (the wheels' turn × their radius), blended from its standing pose by the
    // speed; drawn mirrored into car space (its file's +x is its left), its soles on the ground. From the cab you look out of it.
    if (M.walker) { const W = M.walker, C = W.clips, sp = V.walker, k = W.scale, dist = D.spin * WR, cyc = dist / sp.pace;
      M.amp = lerp(M.amp, clamp(Math.abs(D.vf) / 0.8, 0, 1), 0.15);
      if (!inCab) { OzoneFigure.skin(W, [[C.idle, 0, 1 - M.amp], [C.walk, (cyc - Math.floor(cyc)) * C.walk.dur, M.amp]]); gl.bindBuffer(gl.ARRAY_BUFFER, W.vb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, W.out);
        gl.uniformMatrix4fv(U('uModel'), false, mat(mul(B.R, -k), mul(B.U, k), mul(B.F, k), toWorld(B, [W.centre[0] * k, -W.foot * k, -W.centre[1] * k]))); gl.bindVertexArray(W.vao);
        for (const g of W.ranges) { gl.uniform4fv(U('uColor'), g.color); gl.uniform4fv(U('uMat'), g.mat); gl.drawElements(gl.TRIANGLES, g.count, gl.UNSIGNED_INT, g.start * 4); } }
      gl.uniform4f(U('uMat'), 0, 0, 0, 0); gl.bindVertexArray(null); gl.enable(gl.CULL_FACE); return; }
    // A model vehicle: its colour groups; from the cab its glass is left out (the windows are openings) and the cab's own pieces are drawn.
    if (M.parts) { for (const p of M.parts) if (!(inCab && p.look === 'glass')) part(p); if (inCab) M.inside.forEach(part);
      // The rider, while it is being ridden (not parked, and not in the cab view, where you are the rider): the Trail rider in its
      // riding clip (figure.js), its hands kept on the grips as the bars turn; the rider modelled here until that file is read.
      const riding = !!(V.riderFigure && D.on && !inCab), F = riding && window.OzoneRider ? riderFigure(B, mat, U) : null;
      if (riding && !F && M.rider) M.rider.forEach(part);
      // The handlebars (and the modelled rider's hands on them) turn with the front wheels about their pivot.
      if (M.bars) { const a = DRIVE.steer, ca = Math.cos(a), sa = Math.sin(a), X = [0, 1, 2].map((q) => B.R[q] * ca - B.F[q] * sa), Z = [0, 1, 2].map((q) => B.F[q] * ca + B.R[q] * sa);
        gl.uniformMatrix4fv(U('uModel'), false, mat(X, B.U, Z, toWorld(B, M.barsAt))); M.bars.forEach(part); if (riding && !F && M.riderBars) M.riderBars.forEach(part); } }
    else for (const k in M.body) {
      if (inCab ? k === 'cabPaint' || k === 'cabTrim' || k === 'glass' || k === 'rider' || k === 'vest' || k === 'helmet' || k === 'skin' || k === 'band' : k === 'inside') continue;
      draw(M.body[k], k === 'rider' ? 'cloth' : k);
    }
    // Wheels: each follows the ground under it within its suspension travel (hanging at full droop in the air or upside down),
    // turns with the distance covered, and the fronts steer.
    const f = F2(D.heading), r = R2(D.heading), free = D.air || D.flipped;
    WHEELS.forEach(([sd, end], i) => {
      const rest = toWorld(B, [sd * TR / 2, WR, end * WB / 2]); let pos;
      if (free) pos = toWorld(B, [sd * TR / 2, WR - V.travel[0] * 0.8, end * WB / 2]);
      else { const g = ground(D.x + r[0] * sd * TR / 2 + f[0] * end * WB / 2, D.z + r[1] * sd * TR / 2 + f[1] * end * WB / 2) + WR * 0.97;
        const y = clamp(g, rest[1] - V.travel[0], rest[1] + V.travel[1]); D.wheelY[i] = lerp(D.wheelY[i] || y, y, 0.6); if (Math.abs(D.wheelY[i] - y) > 0.4) D.wheelY[i] = y; pos = [rest[0], D.wheelY[i], rest[2]]; }
      const a = end > 0 ? D.steer : 0, ca = Math.cos(a), sa = Math.sin(a), X = [0, 1, 2].map((q) => B.R[q] * ca - B.F[q] * sa), Zs = [0, 1, 2].map((q) => B.F[q] * ca + B.R[q] * sa);
      const cs = Math.cos(D.spin), ss = Math.sin(D.spin), Y = [0, 1, 2].map((q) => B.U[q] * cs + Zs[q] * ss), Z = [0, 1, 2].map((q) => -B.U[q] * ss + Zs[q] * cs);
      gl.uniformMatrix4fv(U('uModel'), false, mat(X, Y, Z, pos));
      if (M.wheels) M.wheels[sd < 0 ? 0 : 1].forEach(part); // a model vehicle has a left wheel and a right one
      if (M.hubs) { gl.uniformMatrix4fv(U('uModel'), false, mat(X, B.U, Zs, pos)); M.hubs[sd < 0 ? 0 : 1].forEach(part); } // they steer and ride, but do not turn
      else { draw(M.wheel.tyre, 'tyre'); draw(M.wheel.rim, D.vehicle === 'monster' ? 'rimDark' : 'rim'); draw(M.wheel.hub, 'chrome'); }
    });
    // The pickup's spare lies flat in its bed; the 4×4 carries one on its tailgate.
    if (D.vehicle === 'pickup') { const O = toWorld(B, [-0.45, 0.86, -2.12]); gl.uniformMatrix4fv(U('uModel'), false, mat(B.U, B.R, B.F, O)); draw(M.wheel.tyre, 'tyre'); draw(M.wheel.rim, 'rim'); }
    if (D.vehicle === 'jeep') { const O = toWorld(B, [0, 1.02, -2.22]); gl.uniformMatrix4fv(U('uModel'), false, mat(B.F, B.U, mul(B.R, -1), O)); draw(M.wheel.tyre, 'tyre'); draw(M.wheel.rim, 'rim'); draw(M.wheel.hub, 'chrome'); }
    gl.uniform4f(U('uMat'), 0, 0, 0, 0); gl.bindVertexArray(null); gl.enable(gl.CULL_FACE);
  };

  /* ---------------------------------------------------------------- the dashboard read-out and the panel's controls */
  const hud = document.createElement('div'); hud.id = 'driveHud'; hud.className = 'drive-hud panel'; hud.hidden = true;
  // The speedometer: a 240° dial (the needle and the lit arc follow the speed; the scale runs a little past the set top speed), the
  // speed in figures and the gear in its centre.
  const DIAL = { max: 0, a0: -120, sweep: 240, pt: (a, r) => { const t = a * Math.PI / 180; return [50 + r * Math.sin(t), 50 - r * Math.cos(t)]; } };
  { const [x0, y0] = DIAL.pt(-120, 42), [x1, y1] = DIAL.pt(120, 42), arc = `M${x0.toFixed(2)} ${y0.toFixed(2)}A42 42 0 1 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
    DIAL.html = `<div class="dh-dial"><svg viewBox="0 0 100 100" aria-hidden="true"><path class="dh-arc" d="${arc}"/><path class="dh-fill" id="dhFill" d="${arc}" pathLength="100" stroke-dasharray="0 100"/><g id="dhTicks"></g><line class="dh-needle" id="dhNeedle" x1="50" y1="50" x2="50" y2="13"/><circle class="dh-hub" cx="50" cy="50" r="3.2"/></svg><b id="dhSpeed">0</b><small>km/h</small><span class="dh-gear" id="dhGear">P</span></div>`; }
  function dialScale(max) {
    if (max === DIAL.max) return; DIAL.max = max; const step = max <= 60 ? 5 : max <= 120 ? 10 : 20; let h = '';
    for (let v = 0; v <= max + 1e-6; v += step) { const a = DIAL.a0 + DIAL.sweep * v / max, big = Math.round(v / step) % 2 === 0, [ax, ay] = DIAL.pt(a, 42), [bx, by] = DIAL.pt(a, big ? 35.5 : 38.5), [tx, ty] = DIAL.pt(a, 28.5);
      h += `<line class="dh-tick${big ? ' big' : ''}" x1="${ax.toFixed(2)}" y1="${ay.toFixed(2)}" x2="${bx.toFixed(2)}" y2="${by.toFixed(2)}"/>` + (big ? `<text class="dh-num" x="${tx.toFixed(2)}" y="${(ty + 2.4).toFixed(2)}">${v}</text>` : ''); }
    $('dhTicks').innerHTML = h;
  }
  hud.innerHTML = DIAL.html + '<div class="dh-col dh-slope"><small>SLOPE</small><strong id="dhSlope">0%</strong></div><div class="dh-col dh-surf"><small>SURFACE</small><strong id="dhSurf">—</strong></div><div class="dh-col dh-wacky" id="dhWacky" hidden><small>WACKY · BEST AIR</small><strong id="dhAir">0.0 s</strong></div><div class="dh-col dh-keys"><small id="dhKeys">W S · A D · B BRAKE · SPACE · V VIEW</small><strong id="dhView">CHASE</strong></div>';
  document.getElementById('app').append(hud);
  // On a phone the slope and the surface join the instrument strip while driving, so the dial alone stays on the view (studio.css).
  const tl = document.getElementById('telemetry'), tlDrive = document.createElement('div'); tlDrive.className = 'two-columns tl-drive'; tlDrive.hidden = true;
  tlDrive.innerHTML = '<div><small>Slope</small><strong id="tlSlope">0%</strong></div><div><small>Surface</small><strong id="tlSurf">—</strong></div>'; if (tl) tl.append(tlDrive);
  // The vehicle bar: one button per vehicle, above the read-out while driving (N steps to the next, for when the mouse is looking around).
  const bar = document.createElement('div'); bar.id = 'driveBar'; bar.className = 'drive-bar panel'; bar.hidden = true; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Vehicle');
  { const s = document.createElement('small'); s.textContent = 'VEHICLE · N'; bar.append(s);
    for (const id of selectable) { const b = document.createElement('button'); b.type = 'button'; b.className = 'db-btn'; b.dataset.v = id; b.textContent = VEHICLES[id].tag || VEHICLES[id].name; b.title = VEHICLES[id].name;
      b.addEventListener('click', () => { b.blur(); pickVehicle(id); }); bar.append(b); } }
  document.getElementById('app').append(bar); syncBar();
  window.driveHud = function () {
    const D = DRIVE, on = S.mode === 'drive'; hud.hidden = !on; pedal.hidden = !on; if (!on) DRIVE.pedal = false; bar.hidden = !on || S.tour.playing; tlDrive.hidden = !on; if (tl) tl.classList.toggle('driving', on); if (!on) return;
    const kmh = Math.abs(D.vf) * 3.6; $('dhSpeed').textContent = Math.round(kmh);
    { const max = Math.max(40, Math.ceil((D.top || 50) * 1.2 / 20) * 20), f = Math.min(1, kmh / max); dialScale(max); $('dhNeedle').setAttribute('transform', `rotate(${(DIAL.a0 + DIAL.sweep * f).toFixed(1)} 50 50)`); $('dhFill').setAttribute('stroke-dasharray', (f * 100).toFixed(1) + ' 100'); }
    hud.classList.toggle('cab', !!D.cab); bar.classList.toggle('cab', !!D.cab);
    $('dhGear').textContent = D.air ? '✈' : kmh < 0.5 ? 'P' : D.vf < 0 ? 'R' : 'D'; $('dhGear').classList.toggle('rev', D.vf < -0.14);
    $('dhSlope').textContent = (D.slope >= 0 ? '+' : '−') + Math.round(Math.abs(D.slope) * 100) + '%'; $('dhSurf').textContent = D.surface.toUpperCase(); $('tlSlope').textContent = $('dhSlope').textContent; $('tlSurf').textContent = $('dhSurf').textContent; $('dhView').textContent = (D.cab ? 'CAB' : 'CHASE') + ' · ' + V.name.toUpperCase();
    $('dhWacky').hidden = !D.wacky; if (D.wacky) $('dhAir').textContent = (D.air ? D.airT : D.best || 0).toFixed(1) + ' s' + (D.flipped ? ' · R!' : '');
    $('dhKeys').textContent = D.wacky ? 'W S · A D · SPACE JUMP · R RIGHT IT' : 'W S · A D · B BRAKE · SPACE HANDBRAKE · V VIEW';
    hud.classList.toggle('hit', D.hit > 0.25);
  };
  document.addEventListener('keydown', (e) => {
    if (S.mode !== 'drive') return; const tag = (document.activeElement?.tagName || '').toLowerCase(); if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    const k = e.key.toLowerCase(); if (k === 'r') rightVehicle(); else if (k === 'g') setWacky(!DRIVE.wacky); else if (k === 'n' && !e.ctrlKey && !e.metaKey && !e.altKey) nextVehicle(e.shiftKey ? -1 : 1);
  });
  // The brake pedal, for a thumb: held.
  const pedal = document.createElement('button'); pedal.type = 'button'; pedal.id = 'drivePedal'; pedal.className = 'drive-pedal'; pedal.textContent = 'Brake'; pedal.title = 'Hold to brake (B)'; pedal.hidden = true;
  { const press = (on) => { DRIVE.pedal = on; pedal.classList.toggle('held', on); }; pedal.addEventListener('pointerdown', (e) => { e.preventDefault(); pedal.setPointerCapture(e.pointerId); press(true); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) pedal.addEventListener(ev, () => press(false)); pedal.addEventListener('contextmenu', (e) => e.preventDefault()); }
  document.getElementById('app').append(pedal);
  const bind = (id, ev, fn) => { const el = document.getElementById(id); if (el) el.addEventListener(ev, fn); return el; };
  bind('driveCab', 'change', (e) => { if (DRIVE.cab !== e.target.checked) driveToggleView(); });
  bind('driveCollide', 'change', (e) => { DRIVE.collide = e.target.checked; });
  bind('driveColour', 'change', (e) => { DRIVE.colour = e.target.value; });
  bind('driveVehicle', 'change', (e) => { pickVehicle(e.target.value); });
  bind('driveWacky', 'change', (e) => setWacky(e.target.checked));
  if (document.getElementById('driveTop')) bindRange('driveTop', 'driveTopValue', ' km/h', (v) => { DRIVE.top = v; });
  // Fetch the default vehicle's file ahead, once the page has settled (it is read into meshes only when Drive is entered).
  setTimeout(() => (window.requestIdleCallback || setTimeout)(() => { if (!MESHES[DEFAULT]) fetchModel(DEFAULT).catch(() => {}); }), 5000);
  if (window.TerrainExplorer) window.TerrainExplorer.drive = { state: DRIVE, enter: () => setMode('drive'), to: (x, z, heading) => { seat(x, z, heading ?? DRIVE.heading); }, surfaceAt, setVehicle, setWacky, right: rightVehicle, vehicles: Object.fromEntries(selectable.map(id=>[id,VEHICLES[id]])), meshes: MESHES, pickVehicle, nextVehicle };
})();
