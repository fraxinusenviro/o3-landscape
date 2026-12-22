/* Procedural Vegetation Engine — the foliage atlas (VegAtlas).
 *
 * One 2048 × 8192 texture, painted once at start-up on a 2D canvas, that every textured foliage card in the
 * explorer samples: conifer shoots (spruce, fir, hemlock and tamarack branchlets, pine tufts),
 * broadleaf leaf clusters (sugar maple, red maple, birch), fern fronds, forest-floor forbs
 * and the understorey shrub. The LAYOUT (which rectangle holds what, as UV regions) is pure data and
 * loads anywhere — the tree generator writes card UVs from it in a worker or under node:test; the
 * PAINTING needs a canvas and runs in the page.
 *
 * Painting is deterministic (seeded); the texture is the same on every load and every machine. The conifers' pictures
 * can instead come from image files (CONIFER_PICTURES, textures/conifers/): the page draws the atlas first, then
 * repaints it with whatever pictures it could read, a painted one standing in for any it could not. The world species'
 * broadleaf sprays can carry baked leaves in the same way (LEAF_ART, textures/leaves/), a drawn leaf standing in.
 *
 * It also holds the list of BARK LAYERS (BARK_TILES, textures/bark/): which layers of the renderers' bark texture array are
 * baked tiles, the files they come from, and the layer that stands in for one whose file cannot be read.
 */
(function (root, factory) {
  const m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m; else root.VegAtlas = m;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const TAU = Math.PI * 2, DEG = Math.PI / 180;
  const ATLAS_W = 2048, ATLAS_H = 8192; // (6912 of sprays and shoots, then four rows of single leaves: LEAF1, then from 7680 the needle brushes)
  // Atlas regions in pixels [x0, y0, x1, y1]
  const PX = {
    spruce: [0, 0, 1000, 512],
    maple: [[0, 512, 512, 1024], [512, 512, 1024, 1024]],
    fern: [[1024, 0, 2048, 256], [1024, 256, 2048, 512]],
    forb: [[1024, 512, 1280, 768], [1280, 512, 1536, 768], [1024, 768, 1280, 1024], [1280, 768, 1536, 1024]],
    shrub: [1536, 512, 2048, 1024],
    redmaple: [[0, 1024, 512, 1536], [512, 1024, 1024, 1536]],
    birch: [[1024, 1024, 1536, 1536], [1536, 1024, 2048, 1536]],
    flat: [1024, 1536, 2024, 2048],
    // Pine shoot tips (bottle-brush tufts), two of each species, one above the other: shoot along u, from its bare base at u0.
    rpine: [[0, 2048, 682, 2560], [0, 2560, 682, 3072]],
    wpine: [[683, 2048, 1365, 2560], [683, 2560, 1365, 3072]],
    jpine: [[1366, 2048, 2048, 2560], [1366, 2560, 2048, 3072]],
    // Spruce and fir: one shoot (512 × 256, in the block below the maples) and a whole branchlet (1024 × 512) each.
    rspruce: [[0, 1536, 512, 1792], [0, 3072, 1024, 3584]],
    wspruce: [[512, 1536, 1024, 1792], [1024, 3072, 2048, 3584]],
    bspruce: [[0, 1792, 512, 2048], [0, 3584, 1024, 4096]],
    bfir: [[512, 1792, 1024, 2048], [1024, 3584, 2048, 4096]],
    // Hemlock and tamarack, the same two pictures, in the strip below (branchlets, then the single shoots under them).
    hemlock: [[0, 4608, 512, 4864], [0, 4096, 1024, 4608]],
    tamarack: [[512, 4608, 1024, 4864], [1024, 4096, 2048, 4608]],
    // THE WORLD SPECIES' LEAVES (veg/species-world.js), in three rows added below the original 4864: nothing above moved, so
    // every earlier region keeps its pixels. Leaf sprays like the maples' (twigs carrying life-size leaves): lobed oak (round
    // lobes, two pictures; pointed, bristle-tipped red oak, one), pinnate ash (also walnut, hickory, locust, rowan), lance
    // willow (also gum and olive), round poplar and aspen (also linden, redbud), palmate horse chestnut; and a scale-leaved
    // cedar spray (arborvitae, cypress, juniper), which runs along its card like the conifers' sprays.
    oak: [[0, 4864, 512, 5376], [512, 4864, 1024, 5376]],
    ash: [[1024, 4864, 1536, 5376], [1536, 4864, 2048, 5376]],
    willow: [[0, 5376, 512, 5888], [512, 5376, 1024, 5888]],
    round: [[1024, 5376, 1536, 5888], [1536, 5376, 2048, 5888]],
    cedar: [0, 5888, 1024, 6400],
    redoak: [[1024, 5888, 1536, 6400]],
    palmate: [[1536, 5888, 2048, 6400]],
    // A fourth row, added below 6400 in the same way (nothing above moved): leaf forms the sprays above did not have. An elm's
    // lopsided, doubly toothed oval (also hornbeam, hackberry, zelkova); a magnolia's large entire ellipse (also laurel-leaved
    // trees: bay, tupelo, persimmon); the tulip tree's four-lobed, cut-off leaf; the ginkgo's fan.
    elm: [[0, 6400, 512, 6912]],
    magnolia: [[512, 6400, 1024, 6912]],
    tulip: [[1024, 6400, 1536, 6912]],
    ginkgo: [[1536, 6400, 2048, 6912]],
    // 1.84: two rows added below the single leaves (7680 … 8192; the sheet grew from 7680 to 8192 and nothing above moved). The PINE
    // NEEDLE BRUSHES (NEEDLE_BRUSHES), each kind a side view (512 × 256, the shoot along u from its bare base) and an end view
    // (256 × 256, down the shoot): long, stiff needles (red, ponderosa, pitch pine), short ones on a forked tip (jack, lodgepole,
    // Scots), soft five-needle plumes (white pines). Then a GLAUCOUS spruce's shoot and branchlet (blue spruce, Engelmann
    // spruce: the white spruce's pictures with the waxy bloom's silver-blue, at half the branchlet's size).
    pinelong: [[0, 7680, 512, 7936], [512, 7680, 768, 7936]],
    pineshort: [[768, 7680, 1280, 7936], [1280, 7680, 1536, 7936]],
    pinesoft: [[1536, 7680, 2048, 7936], [0, 7936, 256, 8192]],
    gspruce: [[256, 7936, 768, 8192], [768, 7936, 1280, 8192]],
    // 1.85: the bloom on other conifers. A glaucous fir's shoot and branchlet (white, noble, subalpine fir: the balsam fir's
    // pictures, at half size) and a glaucous scale spray (Rocky Mountain juniper, blue cedars: the cedar spray at 3/8 size).
    gfir: [[1792, 7936, 2048, 8064], [1280, 7936, 1792, 8192]],
    gcedar: [512, 7488, 896, 7680],
  };
  const region = (p, inset = 4) => ({ u0: (p[0] + inset) / ATLAS_W, v0: (p[1] + inset) / ATLAS_H, u1: (p[2] - inset) / ATLAS_W, v1: (p[3] - inset) / ATLAS_H });
  const REG = {
    spruce: region(PX.spruce), maple: PX.maple.map((p) => region(p)), fern: PX.fern.map((p) => region(p)),
    forb: PX.forb.map((p) => region(p)), shrub: region(PX.shrub),
    redmaple: PX.redmaple.map((p) => region(p)), birch: PX.birch.map((p) => region(p)),
    flat: region(PX.flat),
    rpine: PX.rpine.map((p) => region(p)), wpine: PX.wpine.map((p) => region(p)), jpine: PX.jpine.map((p) => region(p)),
    rspruce: PX.rspruce.map((p) => region(p, 2)), wspruce: PX.wspruce.map((p) => region(p, 2)), bspruce: PX.bspruce.map((p) => region(p, 2)), bfir: PX.bfir.map((p) => region(p, 2)),
    hemlock: PX.hemlock.map((p) => region(p, 2)), tamarack: PX.tamarack.map((p) => region(p, 2)),
    oak: PX.oak.map((p) => region(p)), ash: PX.ash.map((p) => region(p)), willow: PX.willow.map((p) => region(p)), round: PX.round.map((p) => region(p)),
    redoak: PX.redoak.map((p) => region(p)), palmate: PX.palmate.map((p) => region(p)), cedar: region(PX.cedar),
    elm: PX.elm.map((p) => region(p)), magnolia: PX.magnolia.map((p) => region(p)), tulip: PX.tulip.map((p) => region(p)), ginkgo: PX.ginkgo.map((p) => region(p)),
    pinelong: PX.pinelong.map((p) => region(p, 2)), pineshort: PX.pineshort.map((p) => region(p, 2)), pinesoft: PX.pinesoft.map((p) => region(p, 2)), gspruce: PX.gspruce.map((p) => region(p, 2)),
    gfir: PX.gfir.map((p) => region(p, 2)), gcedar: region(PX.gcedar, 2),
  };
  // Shoot sprays start at the region's left edge (the twig base), so the card's base sits on its branch.
  REG.spruce.u0 = 0; REG.flat.u0 = PX.flat[0] / ATLAS_W; REG.cedar.u0 = PX.cedar[0] / ATLAS_W; REG.gcedar.u0 = PX.gcedar[0] / ATLAS_W;
  for (const k of ['rpine', 'wpine', 'jpine', 'rspruce', 'wspruce', 'bspruce', 'bfir', 'hemlock', 'tamarack', 'gspruce', 'gfir']) REG[k].forEach((g, i) => { g.u0 = PX[k][i][0] / ATLAS_W; });
  for (const k of ['pinelong', 'pineshort', 'pinesoft']) REG[k][0].u0 = PX[k][0][0] / ATLAS_W; // (the side view's shoot base on its branch; the end view is centred)
  // Which texture a tree's foliage cards use: shoot sprays run ALONG the card (alongU), leaf clusters face it.
  // TUFTS are pine shoot tips, round in section: drawn as three crossed cards about the shoot.
  // SHOOTS are spruce and fir branchlets (SHOOT_SPRAYS): set along the tree's own shoots, in a shallow V of two cards.
  // (1.84: the pines draw the needle brushes — pinelong, pineshort, pinesoft — with an end-on card; rpine, wpine and jpine keep their
  // pictures and regions for whatever still names them.)
  const SPRAYS = { spruce: true, flat: true, cedar: true, rpine: true, wpine: true, jpine: true, rspruce: true, wspruce: true, bspruce: true, bfir: true, hemlock: true, tamarack: true, pinelong: true, pineshort: true, pinesoft: true, gspruce: true, gfir: true, gcedar: true };
  const TUFTS = { rpine: true, wpine: true, jpine: true, pinelong: true, pineshort: true, pinesoft: true };
  const SHOOTS = { rspruce: true, wspruce: true, bspruce: true, bfir: true, hemlock: true, tamarack: true, gspruce: true, gfir: true };
  function regionsFor(name) { const r = REG[name] || REG.spruce; return Array.isArray(r) ? r : [r]; }

  /* SINGLE LEAVES (the hero level of veg/trees.js: one small bent card per leaf, set along the twigs by the species' leaf
   * arrangement). Four rows of 128 × 192 cells added below the sprays (6912 … 7680; nothing above moved): four leaves of each
   * broadleaf kind side by side, each standing stalk-end down at the bottom centre of its cell with its tip `LEAF1_TOP` below
   * the top, the BLADE taking `blade` of the cell's height (so a card of height leaf ÷ blade shows a life-size leaf; a
   * compound leaf's cell — ash, palmate — holds the whole leaf). Kept apart from PX: these are not spray regions. They are
   * painted from the same scanned or baked sprites as the sprays' leaves where those were read, and drawn otherwise. */
  const LEAF1_CELL = [128, 192], LEAF1_Y = 6912, LEAF1_TOP = 0.03;
  const LEAF1 = { maple: { blade: 0.6 }, redmaple: { blade: 0.62 }, birch: { blade: 0.8 }, oak: { blade: 0.82 }, redoak: { blade: 0.8 }, ash: { blade: 0.7, compound: true }, willow: { blade: 0.88 }, round: { blade: 0.56 },
    palmate: { blade: 0.6, compound: true }, elm: { blade: 0.82 }, magnolia: { blade: 0.84 }, tulip: { blade: 0.52 }, ginkgo: { blade: 0.5 } };
  const PX1 = {}, REG1 = {};
  Object.keys(LEAF1).forEach((k, i) => {
    const x = (i % 4) * 512, y = LEAF1_Y + Math.floor(i / 4) * LEAF1_CELL[1];
    PX1[k] = [0, 1, 2, 3].map((c) => [x + c * LEAF1_CELL[0], y, x + (c + 1) * LEAF1_CELL[0], y + LEAF1_CELL[1]]); REG1[k] = PX1[k].map((q) => region(q, 1));
  });
  /** The single-leaf regions of a spray kind (four cells), with the share of a cell's height its blade takes; null for a kind without them (conifers, palms). */
  function leafRegionsFor(name) { return REG1[name] ? { regions: REG1[name], blade: LEAF1[name].blade, compound: !!LEAF1[name].compound, aspect: LEAF1_CELL[0] / LEAF1_CELL[1] } : null; }

  function rng(seed) {
    let s = seed | 0;
    return () => {
      s += 0x6D2B79F5; let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  function paintSpruceSpray(ctx, r) {
    const W = 1024, H = 512, cy = H / 2;
    const half = (s) => 238 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(clamp(s, 0, 1), 0.8))), 0.85);
    const buckets = new Map();
    const stroke = (col, w, x0, y0, x1, y1) => {
      const k = col + '|' + w; if (!buckets.has(k)) buckets.set(k, []);
      buckets.get(k).push(x0, y0, x1, y1);
    };
    const flush = () => {
      for (const [k, segs] of buckets) {
        const [col, w] = k.split('|'); ctx.strokeStyle = col; ctx.lineWidth = +w; ctx.lineCap = 'round';
        ctx.beginPath(); for (let i = 0; i < segs.length; i += 4) { ctx.moveTo(segs[i], segs[i + 1]); ctx.lineTo(segs[i + 2], segs[i + 3]); }
        ctx.stroke();
      }
      buckets.clear();
    };
    const dark = ['#112414', '#142a17', '#183019', '#132816'];
    const mid = ['#203c1d', '#244220', '#294823', '#22401f', '#2d4c24'];
    const tip = ['#4b6a2d', '#557433', '#46652e'];
    // twig polyline: main axis plus alternating side shoots
    const twigs = [];
    const main = []; for (let x = 0; x <= 1000; x += 8) main.push([x, cy + Math.sin(x * 0.013) * 4]);
    twigs.push({ pts: main, start: 0.12 });
    let sideSign = 1;
    for (let x = 60 + r() * 20; x < 960; x += 34 + r() * 18) {
      const s = x / 1000, hw = half(s);
      if (hw < 18) continue;
      const ang = (0.62 + r() * 0.3) * sideSign; sideSign = -sideSign;
      const L = Math.min(hw * 0.98 / Math.sin(Math.abs(ang)), (1000 - x) * 1.2);
      const pts = []; const y0 = cy + Math.sin(x * 0.013) * 4;
      for (let t = 0; t <= 1.0001; t += 0.06) pts.push([x + Math.cos(ang * (1 - 0.35 * t)) * L * t, y0 + Math.sin(ang * (1 - 0.35 * t)) * L * t]);
      twigs.push({ pts, start: 0.0 });
      // tertiary shoots on the longer side twigs
      if (L > 110) for (const tt of [0.35, 0.65]) {
        const b = pts[Math.round(tt * (pts.length - 1))], dir = Math.sign(ang);
        const a2 = ang * 0.2 - dir * (0.7 + r() * 0.2) * (r() < 0.5 ? 1 : -1), L2 = L * 0.33;
        const p2 = []; for (let t = 0; t <= 1.0001; t += 0.12) p2.push([b[0] + Math.cos(a2) * L2 * t, b[1] + Math.sin(a2) * L2 * t]);
        twigs.push({ pts: p2, start: 0 });
      }
    }
    // twig wood
    ctx.strokeStyle = '#4a3324'; ctx.lineCap = 'round';
    for (const tw of twigs) {
      ctx.lineWidth = tw === twigs[0] ? 7 : 2.5; ctx.beginPath();
      tw.pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke();
    }
    // needles, two passes: a darker back layer then a lighter front layer
    for (const pass of [0, 1]) {
      for (const tw of twigs) {
        const pts = tw.pts, n = pts.length;
        let total = 0; for (let i = 1; i < n; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        let acc = 0;
        for (let i = 1; i < n; i++) {
          const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
          const sl = Math.hypot(x1 - x0, y1 - y0), dx = (x1 - x0) / sl, dy = (y1 - y0) / sl;
          for (let s = 0; s < sl; s += pass ? 2.6 : 3.2) {
            acc += pass ? 2.6 : 3.2; const f = acc / total;
            if (f < tw.start) continue;
            const px = x0 + dx * s, py = y0 + dy * s;
            if (Math.abs(py - cy) > half(px / 1000) + 6) continue;
            const isTip = f > 0.84;
            for (const side of [-1, 1]) {
              const a = side * (0.75 + r() * 0.55) + (r() - 0.5) * 0.3;
              const ca = Math.cos(a), sa = Math.sin(a);
              const nx = dx * ca - dy * sa, ny = dx * sa + dy * ca;
              const l = (pass ? 10 : 13) + r() * 6 - (isTip ? 2 : 0);
              const col = pass ? (isTip ? tip[(r() * tip.length) | 0] : mid[(r() * mid.length) | 0]) : dark[(r() * dark.length) | 0];
              stroke(col, pass ? 2.2 : 2.8, px, py, px + nx * l, py + ny * l);
            }
            if (pass && r() < 0.45) { // needles pointing at the viewer read as short stubs
              const a = (r() - 0.5) * 3.0, l = 4 + r() * 4;
              stroke(isTip ? tip[0] : mid[(r() * mid.length) | 0], 2.6, px, py, px + Math.cos(a) * l, py + Math.sin(a) * l);
            }
          }
        }
      }
      flush();
    }
  }
  function paintMapleCluster(ctx, ox, oy, r, kind, nctx, scans) {
    const S = 512, cx = ox + S / 2, cy = oy + S / 2, ctx0 = ctx;
    // Sugar maple leaf: five lobes, rounded U-shaped sinuses, few coarse teeth.
    // kind 'red': red maple, three main lobes, V-shaped sinuses, sharply toothed. kind 'birch': ovate, pointed, doubly serrate.
    const lobes = kind === 'red' ? [[0, 1.0, 0.36], [0.845, 0.95, 0.33], [-0.845, 0.95, 0.33], [1.47, 0.61, 0.3], [-1.47, 0.61, 0.3]]
      : kind === 'birch' ? [[0, 1.0, 0.5]] : [[0, 1.0, 0.42], [0.91, 1.0, 0.40], [-0.91, 1.0, 0.40], [1.6, 0.64, 0.36], [-1.6, 0.64, 0.36]]; // sugar maple: the five main veins, to its lobe tips
    const leafPath = (L, c) => {
      const ctx = c || ctx0;
      ctx.beginPath();
      if (kind === 'birch') {
        /* Birch (white and yellow share it): ovate, broadest a third of the way up from a rounded base, drawn out to a long
         * point; the margin DOUBLY SERRATE — a large forward-pointing tooth where each of the nine or so side veins ends,
         * two or three small ones between. t runs from the tip (0) to the base (1). */
        const w = (t) => 0.34 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.62)), 0.9) * (0.4 + 0.6 * smoothstep(0, 0.32, t));
        const tooth = (t) => { const k = smoothstep(0.03, 0.12, t) * smoothstep(0.98, 0.86, t), a = t * 9, c = t * 27; return k * (0.034 * (1 - (a - Math.floor(a))) + 0.014 * (1 - (c - Math.floor(c)))); };
        const N = 150; ctx.moveTo(0, -L);
        for (let i = 1; i <= N; i++) { const t = i / N; ctx.lineTo((w(t) + tooth(t)) * L, -(1 - t) * L); }
        for (let i = N - 1; i >= 0; i--) { const t = i / N; ctx.lineTo(-(w(t) + tooth(t)) * L, -(1 - t) * L); }
        ctx.closePath(); return;
      }
      if (kind === 'red') {
        /* Red maple: three lobes (and usually two small basal ones), the middle one a broad triangle; the sinuses between
         * them shallow and SHARP (V-shaped, where sugar maple's are round); the whole margin coarsely and unevenly toothed,
         * teeth pointing forward; the base rounded to slightly heart-shaped. Half the outline (x right, y up), mirrored:
         * the lobes' straight edges are given, and the teeth are cut into them. */
        const half = [[0, 1], [0.25, 0.63], [0.15, 0.41], [0.71, 0.63], [0.5, 0.2], [0.61, 0.06], [0.36, -0.11], [0.1, -0.085], [0, -0.03]], pts = [[0, 1]];
        for (let i = 0; i + 1 < half.length; i++) {
          const [x0, y0] = half[i], [x1, y1] = half[i + 1], dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy), n = i >= 6 ? 1 : Math.max(2, Math.round(len / 0.085));
          let nx = dy / len, ny = -dx / len; if (nx * ((x0 + x1) / 2) + ny * ((y0 + y1) / 2 - 0.3) < 0) { nx = -nx; ny = -ny; }   // outward
          const fwd = y0 > y1 ? -1 : 1;                                                 // which way along this edge is toward the lobe's tip
          for (let k = 1; k <= n; k++) { const u = k / n, big = (i * 7 + k) % 3 === 0 ? 1.5 : 1;
            if (n > 1 && k < n) { const ut = u - 0.5 / n + fwd * 0.22 / n, d = 0.03 * big; pts.push([x0 + dx * ut + nx * d, y0 + dy * ut + ny * d]); }  // tooth point, leaning forward
            else if (n > 1) { const ut = u - 0.5 / n + fwd * 0.22 / n; pts.push([x0 + dx * ut + nx * 0.022, y0 + dy * ut + ny * 0.022]); }
            pts.push([x0 + dx * u, y0 + dy * u]); }
        }
        ctx.moveTo(0, -L); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0] * L, -pts[i][1] * L); for (let i = pts.length - 2; i >= 0; i--) ctx.lineTo(-pts[i][0] * L, -pts[i][1] * L);
        ctx.closePath(); return;
      }
      if (!kind) {
        /* Sugar maple, drawn as the leaf is: three large lobes and two small basal ones, every lobe ending in a drawn-out
         * point and carrying a few large pointed teeth, the sinuses between lobes deep and ROUNDED (U-shaped), the base
         * shallowly heart-shaped where the petiole joins. Half the outline (x right, y up, tip of the middle lobe at 1),
         * mirrored; 'u' marks the bottom of a rounded sinus or notch, the rest are points and straight margins. */
        const half = [[0, 1], [0.045, 0.86], [0.2, 0.75], [0.135, 0.66, 'u'], [0.105, 0.5], [0.165, 0.33, 'u'], [0.33, 0.52], [0.43, 0.74], [0.47, 0.6, 'u'], [0.8, 0.63], [0.64, 0.47],
          [0.6, 0.4, 'u'], [0.76, 0.33], [0.52, 0.25], [0.37, 0.13, 'u'], [0.47, 0.09], [0.64, -0.03], [0.44, -0.06], [0.4, -0.1, 'u'], [0.3, -0.16], [0.13, -0.07], [0.05, -0.085, 'u'], [0, -0.03]];
        const run = (sx, pts) => { for (let i = 1; i < pts.length; i++) { const q = pts[i]; if (q[2] && i + 1 < pts.length) { const n = pts[i + 1]; ctx.quadraticCurveTo(sx * q[0] * L, -q[1] * L, sx * n[0] * L, -n[1] * L); i++; } else ctx.lineTo(sx * q[0] * L, -q[1] * L); } };
        ctx.moveTo(0, -L); run(1, half); run(-1, half.slice().reverse()); ctx.closePath(); return;
      }
      for (let i = 0; i <= 96; i++) {
        const phi = -Math.PI + i / 96 * TAU;
        let rr = 0.14;
        for (const [c, h, w] of lobes) { const d = (phi - c) / w; rr = Math.max(rr, h * Math.exp(-Math.pow(Math.abs(d), 2.2))); }
        rr = Math.max(rr, 0.5 * smoothstep(2.5, 1.6, Math.abs(phi)));
        rr *= kind === 'red' ? 1 + 0.1 * Math.abs(Math.sin(phi * 22)) : 1 + 0.07 * Math.pow(Math.max(0, Math.sin(phi * 15)), 3); // teeth
        const x = Math.sin(phi) * rr * L, y = -Math.cos(phi) * rr * L;
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.closePath();
    };
    /* A SPRAY OF TWIGS, not a rosette: several twigs leave the middle of the card, curve and fork, and carry their leaves the
     * way the species does — maples in opposite pairs, birch alternately, a terminal leaf at each tip. Leaves are life size
     * for a card about 1.4 m across (a sugar maple leaf ~12 cm, a birch leaf ~7 cm), so there are a few hundred of them.
     * They are painted from the deepest up: deep leaves dark and blue-green, top leaves light and yellow-green, each laying a
     * contact shadow on what is under it. Each blade is shaded across its width, folded at the midrib and tilted its own
     * way — which is also what the normal map derived from this painting (buildAtlas) reads as each leaf's own tilt. */
    const L0 = kind === 'birch' ? 25 : kind === 'red' ? 21 : 23, step = kind === 'birch' ? 15 : 23, twigs = [], leaves = [];
    const twig = (x, y, a, len, bend, w) => { const pts = [[x, y]]; let ang = a; for (let d = 0; d < len; d += 6) { ang += bend * 6 / 100 + (r() - 0.5) * 0.09; x += Math.cos(ang) * 6; y += Math.sin(ang) * 6; pts.push([x, y, ang]); } twigs.push({ pts, w }); return pts; };
    const leafOn = (pts, w) => {
      let side = r() < 0.5 ? 1 : -1;
      for (let i = Math.max(2, Math.round(pts.length * 0.16)), k = 0; i < pts.length; i += Math.max(1, Math.round(step / 6 * (0.8 + r() * 0.4))), k++) {
        const [x, y, ang] = pts[i], tipward = i / pts.length;
        for (const sd of kind === 'birch' ? [side] : [-1, 1]) {
          const la = ang + sd * (0.75 + r() * 0.55) * (1 - 0.35 * tipward), pet = 5 + r() * 7;
          leaves.push({ bx: x, by: y, x: x + Math.cos(la) * pet, y: y + Math.sin(la) * pet, rot: la + Math.PI / 2 + (r() - 0.5) * 0.5, L: L0 * (0.72 + r() * 0.5) * (0.85 + 0.25 * tipward), depth: clamp(0.15 + 0.55 * r() + 0.3 * tipward, 0, 1) });
        }
        side = -side;
      }
      const [x, y, ang] = pts[pts.length - 1]; leaves.push({ bx: x, by: y, x: x + Math.cos(ang) * 4, y: y + Math.sin(ang) * 4, rot: ang + Math.PI / 2 + (r() - 0.5) * 0.3, L: L0 * (0.95 + r() * 0.3), depth: 0.6 + 0.4 * r() });
    };
    const nMain = 6 + ((r() * 3) | 0), a0 = r() * TAU;
    for (let i = 0; i < nMain; i++) {
      const a = a0 + (i + (r() - 0.5) * 0.7) / nMain * TAU, len = 135 + r() * 80, main = twig(cx + Math.cos(a) * 8, cy + Math.sin(a) * 8, a, len, (r() - 0.5) * 1.1, 2.6);
      leafOn(main, 2.6);
      let sd = r() < 0.5 ? 1 : -1;
      for (let d = 34 + r() * 22; d < len - 30; d += 36 + r() * 30, sd = -sd) { const q = main[Math.min(main.length - 1, Math.round(d / 6))], sub = twig(q[0], q[1], q[2] + sd * (0.55 + r() * 0.4), Math.min(len - d, 45 + r() * 55), sd * (r() - 0.3) * 0.9, 1.5); leafOn(sub, 1.5); }
    }
    for (const t of twigs) { ctx.strokeStyle = t.w > 2 ? '#4b3a26' : '#55452b'; ctx.lineWidth = t.w; ctx.lineCap = 'round'; ctx.beginPath(); t.pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.stroke(); }
    leaves.sort((a, b) => a.depth - b.depth);
    const cA = kind === 'birch' ? [50, 92, 28] : kind === 'red' ? [36, 76, 34] : [40, 80, 30], cB = kind === 'birch' ? [104, 140, 46] : kind === 'red' ? [70, 110, 48] : [78, 118, 42];
    const mixc = (t, m) => `rgb(${clamp((cA[0] + (cB[0] - cA[0]) * t) * m, 0, 255) | 0},${clamp((cA[1] + (cB[1] - cA[1]) * t) * m, 0, 255) | 0},${clamp((cA[2] + (cB[2] - cA[2]) * t * (t > 0.7 ? 0.8 : 1)) * m, 0, 255) | 0})`;
    if (scans) {
      /* SCANNED LEAVES (textures/leaves_*.png, cut from ambientCG's CC0 leaf scans): the same twigs carry photographs of real
       * leaves in place of drawn ones. Each sprite stands petiole-end down; it is hung from its node on the twig. Deep leaves
       * use a darker, bluer copy of the scan; each lays a contact shadow from its own silhouette; and the tilt canvas takes
       * the silhouette in one of a few lean directions. */
      for (const f of leaves) {
        const q = scans.leaves[(r() * scans.leaves.length) | 0], Hs = f.L / scans.blade * (1.22 + 0.26 * r()), Ws = Hs * q.w / q.h, lvl = clamp(Math.round(f.depth * (q.shades.length - 1) + (r() - 0.5)), 0, q.shades.length - 1);
        ctx.save(); ctx.globalCompositeOperation = 'source-atop'; ctx.globalAlpha = 0.24 + 0.2 * f.depth; ctx.translate(f.bx + 2.2, f.by + 3.2); ctx.rotate(f.rot); ctx.drawImage(q.sil, -Ws * 0.565, -Hs * 1.1, Ws * 1.13, Hs * 1.13); ctx.restore();
        ctx.save(); ctx.translate(f.bx, f.by); ctx.rotate(f.rot); if (r() < 0.5) ctx.scale(-1, 1); ctx.drawImage(q.shades[lvl], -Ws / 2, -Hs, Ws, Hs); ctx.restore();
        if (nctx) { nctx.save(); nctx.translate(f.bx, f.by); nctx.rotate(f.rot); nctx.drawImage(q.tilts[(r() * q.tilts.length) | 0], -Ws / 2, -Hs, Ws, Hs); nctx.restore(); }
      }
      return;
    }
    for (const f of leaves) {
      // petiole
      ctx.strokeStyle = kind === 'red' ? 'rgba(120,60,44,0.9)' : 'rgba(96,110,50,0.9)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(f.bx, f.by); ctx.lineTo(f.x, f.y); ctx.stroke();
      // contact shadow on whatever lies beneath (and only there: the card's cut-out is not darkened)
      ctx.save(); ctx.globalCompositeOperation = 'source-atop'; ctx.translate(f.x + 2.2, f.y + 3.2); ctx.rotate(f.rot); leafPath(f.L * 1.13); ctx.fillStyle = `rgba(4,16,8,${0.22 + 0.2 * f.depth})`; ctx.fill(); ctx.restore();
      ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.rot);
      // the blade: light falls across it, and its two halves fold at the midrib
      const t = clamp(f.depth + (r() - 0.5) * 0.3, 0, 1), m = 0.6 + 0.5 * f.depth, tilt = (r() - 0.5) * 0.5, fold = 0.06 + r() * 0.1, W = f.L * (kind === 'birch' ? 0.38 : 0.85);
      const g = ctx.createLinearGradient(-W, 0, W, 0);
      g.addColorStop(0, mixc(t, m * (1 - tilt - fold))); g.addColorStop(0.495, mixc(t, m * (1 - fold * 0.4))); g.addColorStop(0.505, mixc(t, m * (1 + fold * 0.4))); g.addColorStop(1, mixc(t, m * (1 + tilt + fold)));
      leafPath(f.L); ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = 'rgba(12,28,10,0.3)'; ctx.lineWidth = 0.7; ctx.stroke();
      ctx.strokeStyle = `rgba(176,204,124,${0.2 + f.depth * 0.22})`; ctx.lineWidth = 0.8; ctx.beginPath();
      if (kind === 'birch') { ctx.moveTo(0, 0); ctx.lineTo(0, -f.L * 0.94); for (let j = 1; j <= 8; j++) for (const sd of [-1, 1]) { const y = 0.06 + j * 0.1; ctx.moveTo(0, -f.L * y); ctx.lineTo(sd * f.L * 0.3 * Math.sin(Math.PI * Math.min(1, y + 0.12)), -f.L * (y + 0.11)); } }
      else for (const [c, h] of lobes) { ctx.moveTo(0, 0); ctx.lineTo(Math.sin(c) * h * f.L * 0.85, -Math.cos(c) * h * f.L * 0.85); }
      ctx.stroke(); ctx.restore();
      // The same blade on the tilt canvas: which way this leaf faces off the card (R, G), a little differently on each side of
      // its midrib, and how deep it lies (B).
      if (nctx) { const ta = r() * TAU, tm = 0.5 * Math.sqrt(r()), tx = Math.cos(ta) * tm, ty = Math.sin(ta) * tm, ax = Math.cos(f.rot), ay = Math.sin(f.rot), fd = 0.16 + r() * 0.14;
        const col = (sg) => `rgb(${clamp(128 + (tx + sg * fd * ax) * 127, 0, 255) | 0},${clamp(128 + (ty + sg * fd * ay) * 127, 0, 255) | 0},${(60 + 195 * f.depth) | 0})`;
        nctx.save(); nctx.translate(f.x, f.y); nctx.rotate(f.rot); const g2 = nctx.createLinearGradient(-W, 0, W, 0); g2.addColorStop(0, col(-1)); g2.addColorStop(0.5, col(-1)); g2.addColorStop(0.5, col(1)); g2.addColorStop(1, col(1));
        leafPath(f.L, nctx); nctx.fillStyle = g2; nctx.fill(); nctx.restore(); }
    }
  }
  /* Fern frond: rachis along x, alternate lanceolate pinnae with lobed (pinnatifid)
   * margins, lanceolate overall outline (short pinnae at the base, tapering tip). */
  function paintFern(ctx, ox, oy, r, lacy) {
    const cy = oy + 128, x0 = ox + 10, x1 = ox + 1012, Lr = x1 - x0;
    const outline = (s) => 114 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(clamp(s, 0, 1), 0.72))), 0.85) * (0.55 + 0.45 * smoothstep(0, 0.18, s));
    const greens = lacy ? ['#4f7a33', '#58833a', '#47712f', '#5f8a40'] : ['#3f6a2a', '#487432', '#3a6227', '#527d37'];
    const pinna = (bx, by, ang, L, col) => {
      const maxw = L * 0.14, lobes = Math.max(3, Math.round(L / (lacy ? 8 : 11)));
      const ca = Math.cos(ang), sa = Math.sin(ang), edge = [];
      for (let i = 0; i <= 24; i++) {
        const t = i / 24;
        let w = maxw * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.75)), 0.8);
        w *= 1 + (lacy ? 0.45 : 0.28) * Math.abs(Math.sin(t * Math.PI * lobes)) - (lacy ? 0.2 : 0.1);
        edge.push([t * L, w]);
      }
      ctx.beginPath();
      edge.forEach(([x, w], i) => { const px = bx + x * ca - w * sa, py = by + x * sa + w * ca; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); });
      for (let i = edge.length - 1; i >= 0; i--) { const [x, w] = edge[i]; ctx.lineTo(bx + x * ca + w * sa, by + x * sa - w * ca); }
      ctx.closePath(); ctx.fillStyle = col; ctx.fill();
      if (L > 26) {
        ctx.lineWidth = 0.8; ctx.strokeStyle = 'rgba(178,203,104,.4)'; ctx.beginPath();
        for (let i = 3; i < 23; i += 3) for (const sd of [-1, 1]) {
          const [x, w] = edge[i], a = x - 0.09 * L;
          ctx.moveTo(bx + a * ca, by + a * sa);
          ctx.lineTo(bx + x * ca - sd * w * sa * 0.8, by + x * sa + sd * w * ca * 0.8);
        }
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(40,70,25,0.6)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + L * 0.9 * ca, by + L * 0.9 * sa); ctx.stroke();
    };
    let side = 1;
    for (let s = 0.03; s < 0.975; s += 0.03 + r() * 0.006) {
      const bx = x0 + s * Lr, L = outline(s) * (0.92 + r() * 0.16), fwd = (12 + 22 * s) * DEG;
      for (const sd of [side, -side]) {
        const off = sd === side ? 0 : 7;
        pinna(bx + off, cy, -sd * (Math.PI / 2 - fwd) + 0, L, greens[Math.floor(r() * greens.length)]);
      }
      side = -side;
    }
    ctx.strokeStyle = '#5b6b2c'; ctx.lineCap = 'round';
    for (let i = 0; i < 20; i++) { const a = x0 + Lr * i / 20, b = x0 + Lr * (i + 1) / 20; ctx.lineWidth = 4.5 - 3 * i / 20; ctx.beginPath(); ctx.moveTo(a, cy); ctx.lineTo(b, cy); ctx.stroke(); }
  }
  /* Bunchberry whorls: four to six glossy elliptic leaves with arcing veins; some with
   * the four white bracts of the flower, one with a few berries. */
  function paintForb(ctx, ox, oy, r, kind) {
    const cx = ox + 128, cy = oy + 128, n = r() < 0.5 ? 4 : 6, a0 = r() * TAU;
    for (let i = 0; i < n; i++) {
      const a = a0 + i / n * TAU + (r() - 0.5) * 0.25, L = (i % 3 === 0 ? 112 : 96) * (0.9 + r() * 0.15), W = L * 0.42;
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(a);
      ctx.beginPath(); ctx.moveTo(4, 0);
      ctx.bezierCurveTo(L * 0.3, -W * 0.62, L * 0.78, -W * 0.5, L, 0);
      ctx.bezierCurveTo(L * 0.78, W * 0.5, L * 0.3, W * 0.62, 4, 0);
      const k = 0.85 + r() * 0.25;
      const green = ctx.createLinearGradient(0, -W * .4, 0, W * .4);
      for (const [at, light] of [[0,.77],[.43,1.18],[.5,.93],[.56,1.03],[1,.69]]) {
        const f = k * light;
        green.addColorStop(at, `rgb(${44*f|0},${86*f|0},${40*f|0})`);
      }
      ctx.fillStyle = green; ctx.fill();
      ctx.strokeStyle = 'rgba(20,45,18,0.6)'; ctx.lineWidth = 1.3; ctx.stroke();
      ctx.strokeStyle = 'rgba(140,175,110,0.45)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(L * 0.95, 0);
      for (const sgn of [-1, 1]) { ctx.moveTo(10, 0); ctx.quadraticCurveTo(L * 0.45, sgn * W * 0.42, L * 0.92, sgn * 2); }
      ctx.stroke(); ctx.beginPath(); ctx.lineWidth = .8; ctx.strokeStyle = 'rgba(166,190,98,.3)';
      for (const sd of [-1, 1]) for (const d of [.18, .28]) {
        ctx.moveTo(L*d, 0); ctx.quadraticCurveTo(.55*L, sd*(.83-2*d)*W, L*.87, sd*1.2);
      }
      ctx.stroke(); ctx.restore();
    }
    if (kind === 'flower') {
      const b0 = r() * TAU;
      for (let i = 0; i < 4; i++) {
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(b0 + i * TAU / 4);
        ctx.beginPath(); ctx.ellipse(20, 0, 20, 13, 0, 0, TAU); ctx.fillStyle = '#eef0e2'; ctx.fill();
        ctx.strokeStyle = 'rgba(160,170,140,0.7)'; ctx.lineWidth = 1; ctx.stroke(); ctx.restore();
      }
      ctx.fillStyle = '#7c8a3c'; ctx.beginPath(); ctx.arc(cx, cy, 6, 0, TAU); ctx.fill();
    } else if (kind === 'berry') {
      for (let i = 0; i < 7; i++) { const a = r() * TAU, d = r() * 10; ctx.beginPath(); ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 6, 0, TAU); ctx.fillStyle = i % 2 ? '#b8231c' : '#d0362a'; ctx.fill(); }
    }
  }
  /* Hobblebush: large, broad, heart-shaped, finely toothed leaves in opposite pairs. */
  function paintShrubCluster(ctx, ox, oy, r) {
    const cx = ox + 256, cy = oy + 256;
    const leaves = [];
    for (let i = 0; i < 10; i++) {
      const a = (i >> 1) / 5 * TAU + (i & 1 ? Math.PI : 0) + (r() - 0.5) * 0.5, d = 40 + r() * 70;
      leaves.push({ x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d, rot: a + Math.PI / 2 + (r() - 0.5) * 0.5, L: 120 + r() * 50, k: 0.75 + r() * 0.35 });
    }
    leaves.sort((a, b) => a.k - b.k);
    for (const f of leaves) {
      ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.rot);
      const L = f.L, W = L * 0.85;
      ctx.beginPath();
      for (let i = 0; i <= 80; i++) {
        const phi = -Math.PI + i / 80 * TAU;
        let rr = 0.55 + 0.45 * Math.cos(phi * 0.5) ** 2; // broad, cordate base, pointed tip
        rr *= 1 + 0.03 * Math.sin(phi * 40);
        const x = Math.sin(phi) * rr * W * 0.5, y = -Math.cos(phi) * rr * L * 0.6 - L * 0.1;
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = `rgb(${(66 * f.k) | 0},${(104 * f.k) | 0},${(46 * f.k) | 0})`; ctx.fill();
      ctx.strokeStyle = 'rgba(25,45,18,0.55)'; ctx.lineWidth = 1.3; ctx.stroke();
      ctx.strokeStyle = 'rgba(150,180,110,0.35)'; ctx.lineWidth = 1.4; ctx.beginPath();
      ctx.moveTo(0, L * 0.12); ctx.lineTo(0, -L * 0.62);
      for (let j = 1; j <= 5; j++) { const y = L * 0.1 - j * L * 0.12; for (const s of [-1, 1]) { ctx.moveTo(0, y); ctx.quadraticCurveTo(s * W * 0.22, y - L * 0.04, s * W * 0.36 * (1 - j * 0.12), y - L * 0.12); } }
      ctx.stroke(); ctx.restore();
    }
  }

  /* A twig as a polyline [x, y] in pixels, starting at x0 and running right; returns its points. */
  function twigLine(x0, y0, x1, wave, r) { const pts = []; const ph = r() * TAU; for (let x = x0; x <= x1; x += 8) pts.push([x, y0 + Math.sin(x * 0.011 + ph) * wave]); return pts; }
  function strokeLine(ctx, pts, col, w) { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke(); }

  /* PINE SHOOT TIPS. A pine carries its needles in tufts at the ends of its shoots: a bottle-brush of fascicles round the
   * last few years of growth, the oldest needles at the base standing out widest (and some yellowing before they fall),
   * the youngest at the tip swept forward round the terminal bud, and the bare, scaly shoot behind. Each tuft is painted
   * as a projection of a real 3D brush: every needle has a direction round the shoot, is drawn back to front, and is
   * shaded by how far it stands toward the viewer (the far side of the brush is in its own shade) and lighter toward its
   * tip, with a highlight along the near needles. The relief texture read off this painting then gives every needle its
   * own slope. Lengths are in units of the region's length (the shoot runs along u, base at the left edge).
   *   n: needles per fascicle; fasc: fascicles per unit of shoot; len: needle length range; theta: angle off the shoot
   *   at the base and at the tip (degrees); curve: forward sweep of the needles; twist: sideways wander (jack pine);
   *   lengthM: the card's length on a vigorous shoot, in metres (the tree generator sizes cards from it). */
  const PINE_TUFTS = {
    rpine: {
      lengthM: 0.62, n: 2, fasc: 560, len: [0.22, 0.3], theta: [82, 20], curve: 0.12, twist: 0.06, w: [3.2, 2.5],
      shoots: [{ x0: 0.0, y0: 0, a: 0, L: 0.66, start: 0.2 }],
      // The branch end: the leading shoot, last year's whorl of side shoots, and the older whorl behind it.
      cluster: { lengthM: 1.2, scale: 0.46, shoots: [{ x0: 0.0, y0: 0, a: 0, L: 0.82, start: 0.55 }, { at: 0.6, a: -0.6, L: 0.3, start: 0.2 }, { at: 0.61, a: 0.56, L: 0.28, start: 0.2 }, { at: 0.36, a: 0.68, L: 0.32, start: 0.35 }, { at: 0.38, a: -0.72, L: 0.3, start: 0.35 }] },
      cols: [[48, 70, 30], [56, 80, 34], [42, 62, 27], [64, 88, 38]], hi: [150, 170, 96], old: 0.1,
      oldCols: [[188, 150, 58], [204, 128, 42], [160, 110, 52], [150, 140, 60]], twig: [[112, 70, 44], [74, 46, 32]], twigW: [17, 8], bud: [[150, 82, 44], [196, 146, 96]],
    },
    wpine: {
      lengthM: 0.48, n: 5, fasc: 300, len: [0.19, 0.27], theta: [66, 16], curve: 0.34, twist: 0.1, w: [2.2, 1.7],
      shoots: [{ x0: 0.0, y0: 0, a: 0, L: 0.6, start: 0.24 }],
      cluster: { lengthM: 1.05, scale: 0.5, shoots: [{ x0: 0.0, y0: 0, a: 0, L: 0.8, start: 0.52 }, { at: 0.6, a: -0.58, L: 0.3, start: 0.2 }, { at: 0.61, a: 0.54, L: 0.3, start: 0.2 }, { at: 0.36, a: 0.66, L: 0.32, start: 0.35 }, { at: 0.38, a: -0.7, L: 0.3, start: 0.35 }] },
      cols: [[50, 80, 66], [60, 92, 76], [42, 70, 60], [72, 102, 84], [58, 86, 62]], hi: [176, 198, 186], old: 0.035,
      oldCols: [[170, 150, 80], [150, 130, 70]], twig: [[104, 88, 64], [66, 56, 44]], twigW: [11, 5], bud: [[130, 96, 64], [170, 140, 100]],
    },
    jpine: {
      lengthM: 0.36, n: 2, fasc: 380, len: [0.085, 0.12], theta: [56, 26], curve: 0.04, twist: 0.6, w: [4.0, 3.2],
      // A jack pine shoot is short and its tip much branched: the leading shoot and two side shoots of the last years.
      shoots: [{ x0: 0.0, y0: 0, a: 0, L: 0.86, start: 0.22 }, { at: 0.44, a: -0.62, L: 0.42, start: 0.08 }, { at: 0.52, a: 0.55, L: 0.38, start: 0.08 }, { at: 0.7, a: -0.4, L: 0.2, start: 0.05 }],
      cluster: { lengthM: 0.85, scale: 0.6, shoots: [{ x0: 0.0, y0: 0, a: 0, L: 0.9, start: 0.3 }, { at: 0.62, a: -0.6, L: 0.34, start: 0.1 }, { at: 0.66, a: 0.52, L: 0.3, start: 0.1 }, { at: 0.42, a: 0.8, L: 0.42, start: 0.15 }, { at: 0.38, a: -0.75, L: 0.44, start: 0.15 }, { at: 0.2, a: 0.95, L: 0.36, start: 0.2 }, { at: 0.18, a: -0.9, L: 0.3, start: 0.25 }] },
      cols: [[82, 98, 40], [92, 108, 44], [70, 86, 36], [104, 118, 50]], hi: [178, 186, 110], old: 0.08,
      oldCols: [[180, 150, 64], [168, 124, 50]], twig: [[96, 78, 60], [62, 50, 40]], twigW: [14, 6], bud: [[120, 92, 60], [170, 140, 96]],
    },
  };
  function paintPineTuft(ctx, ox, oy, W, H, r, spec0, variant) {
    // Variant 0 is one shoot tip; variant 1 the branch end (spec.cluster), its needles at the cluster's smaller scale.
    const spec = variant && spec0.cluster ? Object.assign({}, spec0, spec0.cluster, { len: spec0.len.map((v) => v * spec0.cluster.scale), w: spec0.w.map((v) => v * Math.sqrt(spec0.cluster.scale) * 1.05), twigW: spec0.twigW.map((v) => v * Math.sqrt(spec0.cluster.scale)), fasc: spec0.fasc / spec0.cluster.scale * 0.9 }) : spec0;
    const cy = oy + H / 2, rgb = (c, k) => `rgb(${clamp(c[0] * k, 0, 255) | 0},${clamp(c[1] * k, 0, 255) | 0},${clamp(c[2] * k, 0, 255) | 0})`;
    const items = []; // {z, draw}
    // Shoots: the leading shoot along the centre line, side shoots leaving it at `at`.
    const shoots = [];
    const bend = (variant ? -1 : 1) * 0.06;
    for (const s of spec.shoots) {
      let x, y, a = (s.a || 0) + (r() - 0.5) * 0.12;
      if (s.at == null) { x = ox + s.x0 * W; y = cy + s.y0 * H; } else { const p = shoots[0].pt(s.at); x = p[0]; y = p[1]; a += shoots[0].ang(s.at); }
      const L = s.L * W * (0.92 + r() * 0.12), b = s.at == null ? bend : (r() - 0.5) * 0.3;
      const ang = (u) => a + b * u * 2;
      const pts = [[x, y]];
      for (let i = 1; i <= 24; i++) { const u = i / 24, aa = ang(u - 0.5 / 24); const q = pts[i - 1]; pts.push([q[0] + Math.cos(aa) * L / 24, q[1] + Math.sin(aa) * L / 24]); }
      const pt = (u) => { const f = clamp(u, 0, 1) * 24, i = Math.min(23, Math.floor(f)), k = f - i; return [lerp2(pts[i][0], pts[i + 1][0], k), lerp2(pts[i][1], pts[i + 1][1], k)]; };
      shoots.push({ pts, pt, ang, L, start: s.start, main: s.at == null, w0: (s.at == null ? spec.twigW[0] : spec.twigW[0] * 0.6), w1: spec.twigW[1] * (s.at == null ? 1 : 0.8) });
    }
    // The bare shoots (depth 0): a dark edge, the bark, and the scaly bumps the fallen needles left.
    items.push({ z: 0, draw() {
      for (const sh of shoots) {
        for (const [col, extra] of [[spec.twig[1], 3], [spec.twig[0], 0]]) {
          ctx.strokeStyle = rgb(col, 1); ctx.lineCap = 'round';
          for (let i = 1; i < sh.pts.length; i++) { const u = i / 24; ctx.lineWidth = lerp2(sh.w0, sh.w1, u) + extra; ctx.beginPath(); ctx.moveTo(sh.pts[i - 1][0], sh.pts[i - 1][1]); ctx.lineTo(sh.pts[i][0], sh.pts[i][1]); ctx.stroke(); }
        }
        for (let u = 0.02; u < 0.98; u += 0.018) {
          const p = sh.pt(u), w = lerp2(sh.w0, sh.w1, u) * 0.42, a = sh.ang(u), o = (r() - 0.5) * 2 * w;
          ctx.fillStyle = rgb(r() < 0.5 ? spec.twig[1] : spec.twig[0], r() < 0.5 ? 0.8 : 1.25);
          ctx.beginPath(); ctx.ellipse(p[0] - Math.sin(a) * o, p[1] + Math.cos(a) * o, 2.4, 1.5, a, 0, TAU); ctx.fill();
        }
      }
    } });
    // Needles, fascicle by fascicle, along the foliated part of every shoot.
    for (const sh of shoots) {
      const nF = Math.round(spec.fasc * (sh.L / W) * (1 - sh.start) * (sh.main ? 1 : 0.85));
      for (let f = 0; f < nF; f++) {
        const s = sh.start + (1 - sh.start) * Math.pow((f + r()) / nF, 0.92), p = sh.pt(s), ta = sh.ang(s);
        const age = 1 - (s - sh.start) / (1 - sh.start); // 1 at the oldest, base end of the foliage, 0 at the bud
        const th0 = lerp2(spec.theta[1], spec.theta[0], Math.pow(age, 0.8)) * DEG, phi0 = r() * TAU;
        const len0 = lerp2(spec.len[0], spec.len[1], r()) * W * (sh.main ? 1 : 0.85) * (0.72 + 0.28 * Math.min(1, age * 3 + 0.2));
        const old = age > 0.62 && r() < spec.old * 3 * (age - 0.5);
        for (let k = 0; k < spec.n; k++) {
          const th = th0 + (r() - 0.5) * 0.22, phi = phi0 + (k - (spec.n - 1) / 2) * (spec.n > 2 ? 0.32 : 0.42) + (r() - 0.5) * 0.2;
          const sx = Math.cos(th), sy = Math.sin(th) * Math.cos(phi), z = Math.sin(th) * Math.sin(phi);
          const L = len0 * (0.9 + 0.2 * r()), ca = Math.cos(ta), sa = Math.sin(ta);
          // needle direction on the canvas (along the shoot = (ca, sa), across = (-sa, ca))
          const dx = ca * sx - sa * sy, dy = sa * sx + ca * sy, fx = ca, fy = sa;
          const cv = spec.curve * (0.6 + 0.8 * r()), tw = spec.twist * (r() - 0.5) * 2;
          const mx = p[0] + dx * L * 0.5 + (fx * cv - dy * tw) * L * 0.25, my = p[1] + dy * L * 0.5 + (fy * cv + dx * tw) * L * 0.25;
          const ex = p[0] + (dx * (1 - cv * 0.35) + fx * cv * 0.6) * L, ey = p[1] + (dy * (1 - cv * 0.35) + fy * cv * 0.6) * L;
          const col = old ? spec.oldCols[(r() * spec.oldCols.length) | 0] : spec.cols[(r() * spec.cols.length) | 0];
          const shade = (0.5 + 0.5 * (z * 0.5 + 0.5)) * (0.9 + 0.2 * r()) * (old ? 0.95 : 1), wd = lerp2(spec.w[1], spec.w[0], z * 0.5 + 0.5);
          items.push({ z: z + (r() - 0.5) * 0.02, draw() {
            // three pieces, lighter toward the tip; a highlight along the near needles
            const q = (t) => [(1 - t) * (1 - t) * p[0] + 2 * (1 - t) * t * mx + t * t * ex, (1 - t) * (1 - t) * p[1] + 2 * (1 - t) * t * my + t * t * ey];
            ctx.lineCap = 'round';
            for (let j = 0; j < 3; j++) {
              const a = q(j / 3), b = q((j + 1) / 3);
              ctx.strokeStyle = rgb(col, shade * [0.72, 0.9, 1.06][j]); ctx.lineWidth = wd * [1.1, 1, 0.85][j];
              ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
            }
            if (z > 0.15 && !old) {
              const a = q(0.3), b = q(0.85);
              ctx.strokeStyle = rgb(spec.hi, 0.75 + 0.35 * z); ctx.lineWidth = Math.max(0.8, wd * 0.36);
              ctx.beginPath(); ctx.moveTo(a[0] - dy * wd * 0.2, a[1] + dx * wd * 0.2 - wd * 0.15); ctx.lineTo(b[0] - dy * wd * 0.2, b[1] + dx * wd * 0.2 - wd * 0.15); ctx.stroke();
            }
          } });
        }
      }
      // The terminal bud, swept-forward young needles round it drawn above.
      const tip = sh.pt(1), ta = sh.ang(1);
      items.push({ z: 0.05, draw() {
        const bl = sh.w1 * 2.6;
        ctx.fillStyle = rgb(spec.bud[0], 1); ctx.beginPath(); ctx.ellipse(tip[0] + Math.cos(ta) * bl * 0.4, tip[1] + Math.sin(ta) * bl * 0.4, bl * 0.75, sh.w1 * 0.75, ta, 0, TAU); ctx.fill();
        ctx.fillStyle = rgb(spec.bud[1], 1); ctx.beginPath(); ctx.ellipse(tip[0] + Math.cos(ta) * bl * 0.5, tip[1] + Math.sin(ta) * bl * 0.5 - sh.w1 * 0.2, bl * 0.4, sh.w1 * 0.3, ta, 0, TAU); ctx.fill();
      } });
    }
    items.sort((a, b) => a.z - b.z);
    for (const it of items) it.draw();
  }
  const lerp2 = (a, b, t) => a + (b - a) * t;

  /* PINE NEEDLE BRUSHES (1.84). The tufts above read, at a tree's distance, as pale leafy sprigs: a flat feather of needles in
   * two rows, three of them fanned into a branch end, is a leaf's outline. A pine's tuft is a BRUSH: fascicles spiralling round
   * the last years' wood, each a sheath of two, three or five needles splaying at the tip, the old needles at the base standing
   * out widest, the young ones swept forward round the bud, long needles bending out and down under their own weight. Seen
   * from the side it is a dark bottle brush, dense at its core and fine at its edge; seen down the shoot it is a star. Each
   * kind is painted both ways from ONE 3D model (the needles drawn back to front, darker at their base inside the brush and on
   * its far side, lighter toward their tips and on the young growth), so a tuft can be drawn as crossed side cards with an
   * end-on card across them (veg/trees.js collectTufts, drawCard) and read as round from every side. The model follows
   * TreeGen Studio's pine shoots (MIT, © 2026 SamG-Coder and contributors): fascicles from one socket spiralling by the
   * golden angle, the sheath holding the bases together while the tips splay, long needles first along the shoot and then
   * bent out and down, light rising with the needle's youth.
   *   needle: needle length in units of the side picture's length (the generator sizes a card from the species'
   *   `foliage.needle` ÷ this); n: needles per fascicle; fasc: fascicles per picture length of foliated shoot; bare: the bare
   *   base; theta: angle off the shoot at the old base and at the tip (deg); splay: spread of a fascicle's needles (rad);
   *   droop: how far long needles bend down; curve: forward bow; w: needle width at base and tip (px); sides: side shoots
   *   { at (along the leader), az (round it, rad: 0 up, π/2 toward the viewer), off (deg off the leader), L (× length) };
   *   dark, light, tip, old: needle colours (deep, lit, young tip, yellowing); oldShare; twig; bud.
   *   aspect: the side picture's height ÷ length; endAt: where along the side card the end-on card is set (× length); scale: how
   *   much over life size the generator draws the kind's brushes (a crown's worth of them in a near level's budget: short-needled
   *   brushes, being slimmer, are drawn larger). */
  const NEEDLE_BRUSHES = {
    // red, ponderosa, Austrian, loblolly, pitch pine: long, stiff two- and three-needle fascicles in heavy dark brushes
    pinelong: { needle: 0.24, n: 2, fasc: 210, bare: 0.18, theta: [74, 26], splay: 0.2, droop: 0.2, curve: 0.2, twist: 0.04, w: [3.4, 0.45],
      sides: [], dark: [10, 22, 16], light: [46, 72, 48], tip: [74, 98, 60], old: [132, 108, 46], oldShare: 0.05,
      twig: [[112, 66, 40], [60, 38, 26]], twigW: [7, 4], bud: [[170, 140, 104], [216, 196, 160]], aspect: 0.5, endAt: 0.6, scale: 1.65 },
    // jack, lodgepole, Scots, Virginia, mountain pine: short, stout, twisted needles, a side shoot at the tip
    pineshort: { needle: 0.1, n: 2, fasc: 240, bare: 0.1, theta: [64, 30], splay: 0.32, droop: 0.04, curve: 0.08, twist: 0.5, w: [3.2, 0.6],
      sides: [{ at: 0.5, az: 1.9, off: 30, L: 0.3 }],
      dark: [14, 26, 16], light: [52, 74, 42], tip: [80, 100, 54], old: [140, 118, 50], oldShare: 0.06,
      twig: [[104, 76, 54], [58, 44, 34]], twigW: [6, 3], bud: [[150, 120, 86], [196, 172, 132]], aspect: 0.5, endAt: 0.55, scale: 2.6 },
    // eastern white, sugar, western white, limber pine: soft, slender five-needle fascicles in feathery, drooping, blue-green plumes
    pinesoft: { needle: 0.24, n: 5, fasc: 105, bare: 0.2, theta: [60, 16], splay: 0.12, droop: 0.36, curve: 0.3, twist: 0.06, w: [2.2, 0.4],
      sides: [], dark: [14, 30, 26], light: [54, 84, 72], tip: [90, 116, 100], old: [130, 120, 70], oldShare: 0.02,
      twig: [[100, 84, 62], [62, 52, 42]], twigW: [5, 2.5], bud: [[140, 112, 82], [190, 166, 132]], aspect: 0.5, endAt: 0.58, scale: 2.4 },
  };
  // The brushes as tuft kinds for the tree generator: lengthM is the side picture's length at the kind's typical needle
  // (red pine 14 cm, jack pine 3.5 cm, white pine 9 cm); a species scales it by its own `foliage.needle`.
  for (const [k, nM] of [['pinelong', 0.14], ['pineshort', 0.035], ['pinesoft', 0.09]]) PINE_TUFTS[k] = Object.assign({ brush: true, lengthM: nM / NEEDLE_BRUSHES[k].needle, needleM: nM }, NEEDLE_BRUSHES[k]);
  function paintNeedleBrush(ctx, ox, oy, W, H, r, spec, view) {
    const end = view === 'end', S = end ? H : W, cx = end ? ox + W / 2 : 0, cy = oy + H / 2, Wm = end ? 2 * H : W; // (the end-on picture is the side's height square, at the side's scale)
    const rgb = (c, k) => `rgb(${clamp(c[0] * k, 0, 255) | 0},${clamp(c[1] * k, 0, 255) | 0},${clamp(c[2] * k, 0, 255) | 0})`;
    const mix3 = (a, b, t) => [lerp2(a[0], b[0], t), lerp2(a[1], b[1], t), lerp2(a[2], b[2], t)];
    const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    // 3D, in pixels of the side picture: x along the leader from its base, y up, z toward the viewer of the side picture.
    const proj = (p) => (end ? [cx + p[2], cy - p[1], p[0]] : [ox + p[0], cy - p[1], p[2]]); // canvas x, y, depth (larger nearer)
    const xTip = Wm * (1 - spec.needle * Math.cos(spec.theta[1] * DEG) * 0.95 - 0.05);
    const shoots = [{ a: [0, 0, 0], d: [1, 0.035, 0], L: xTip, bare: spec.bare, main: true }];
    for (const s of spec.sides) {
      const a = [xTip * s.at, 0, 0], off = s.off * DEG, d = norm([Math.cos(off), Math.sin(off) * Math.cos(s.az), Math.sin(off) * Math.sin(s.az)]);
      shoots.push({ a, d: norm([d[0], d[1] + 0.12, d[2]]), L: xTip * s.L, bare: 0.08, main: false });
    }
    const items = [];
    for (const sh of shoots) {
      const t0 = sh.d, e1 = norm(cross(t0, Math.abs(t0[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), e2 = cross(t0, e1);
      const at = (u) => [sh.a[0] + t0[0] * sh.L * u, sh.a[1] + t0[1] * sh.L * u, sh.a[2] + t0[2] * sh.L * u];
      // the shoot: bark in two widths, drawn at its own depth among the needles
      const w0 = spec.twigW[0] * (sh.main ? 1 : 0.6), w1 = spec.twigW[1] * (sh.main ? 1 : 0.7);
      for (let i = 0; i < 12; i++) {
        const A = proj(at(i / 12)), B = proj(at((i + 1) / 12)), w = lerp2(w0, w1, i / 12);
        items.push({ z: (A[2] + B[2]) / 2 - 0.5, draw() { ctx.lineCap = 'round'; ctx.strokeStyle = rgb(spec.twig[1], 1); ctx.lineWidth = w + 1.5; ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke(); ctx.strokeStyle = rgb(spec.twig[0], 1); ctx.lineWidth = w; ctx.stroke(); } });
      }
      // the fascicles round the foliated part, by the golden angle
      const nF = Math.round(spec.fasc * (sh.L / Wm) * (1 - sh.bare) * (sh.main ? 1 : 0.9)), nl0 = spec.needle * Wm * (sh.main ? 1 : 0.86);
      let phi = r() * TAU;
      for (let f = 0; f < nF; f++, phi += 2.39996 + (r() - 0.5) * 0.3) {
        const u = sh.bare + (1 - sh.bare) * Math.pow((f + r()) / nF, 0.9), base = at(u), age = 1 - (u - sh.bare) / (1 - sh.bare);
        const th = lerp2(spec.theta[1], spec.theta[0], Math.pow(age, 0.8)) * DEG * (0.9 + 0.2 * r()), len = nl0 * (0.62 + 0.38 * Math.min(1, age * 2.5 + 0.15)) * (0.86 + 0.24 * r());
        const old = age > 0.7 && r() < spec.oldShare * 4 * (age - 0.6);
        for (let k = 0; k < spec.n; k++) {
          const ang = (k + 0.3 * (r() - 0.5)) * TAU / spec.n, ph = phi + Math.cos(ang) * spec.splay, thk = th + Math.sin(ang) * spec.splay * 0.7;
          const rad = [e1[0] * Math.cos(ph) + e2[0] * Math.sin(ph), e1[1] * Math.cos(ph) + e2[1] * Math.sin(ph), e1[2] * Math.cos(ph) + e2[2] * Math.sin(ph)];
          let d = norm([t0[0] * Math.cos(thk) + rad[0] * Math.sin(thk), t0[1] * Math.cos(thk) + rad[1] * Math.sin(thk), t0[2] * Math.cos(thk) + rad[2] * Math.sin(thk)]);
          d = norm([d[0], d[1] - spec.droop * Math.sin(thk) * (0.4 + 0.6 * age), d[2]]);
          const L = len * (0.62 + 0.5 * r()), tw = spec.twist * (r() - 0.5) * 2; // (lengths that differ, so the brush's edge breaks into points)
          const mid = [base[0] + (d[0] * 0.5 + t0[0] * spec.curve * 0.3) * L + rad[0] * tw * L * 0.12, base[1] + (d[1] * 0.5 + t0[1] * spec.curve * 0.3) * L + spec.droop * L * 0.06, base[2] + (d[2] * 0.5 + t0[2] * spec.curve * 0.3) * L + rad[2] * tw * L * 0.12];
          const tip = [base[0] + d[0] * L, base[1] + d[1] * L - spec.droop * L * 0.1, base[2] + d[2] * L];
          const P0 = proj(base), P1 = proj(mid), P2 = proj(tip);
          // how much light the needle has: up and toward the viewer, young, on the near side of the brush; dark at its base deep in the brush
          const facing = end ? -0.6 * d[0] : d[2], // (down the shoot one looks into the brush: its heart is dark, the splayed tips round it lit)
             v = clamp(0.34 + 0.26 * d[1] + 0.16 * facing + 0.26 * (1 - age) + 0.18 * clamp(P2[2] / (nl0 * 0.8), -1, 1) + (r() - 0.5) * 0.22, 0, 1);
          const col = old ? spec.old : mix3(spec.dark, spec.light, v), tcol = old ? spec.old : mix3(col, spec.tip, 0.25 + 0.4 * (1 - age));
          items.push({ z: (P0[2] + P1[2] + P2[2]) / 3 + (r() - 0.5) * 0.4, draw() {
            ctx.lineCap = 'round';
            const q = (t) => [(1 - t) * (1 - t) * P0[0] + 2 * (1 - t) * t * P1[0] + t * t * P2[0], (1 - t) * (1 - t) * P0[1] + 2 * (1 - t) * t * P1[1] + t * t * P2[1]];
            for (let j = 0; j < 4; j++) {
              const a = q(j / 4), b = q((j + 1) / 4), c = mix3(mix3(spec.dark, col, 0.55), tcol, j / 3);
              ctx.strokeStyle = rgb(c, j ? 1 : 0.8); ctx.lineWidth = lerp2(spec.w[0], spec.w[1], (j + 0.5) / 4);
              ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
            }
          } });
        }
      }
      // the bud at the tip (a pale candle on the leader)
      const T = proj(at(1)), Tb = proj(at(1.06)), bl = (sh.main ? 1 : 0.7) * spec.twigW[0];
      items.push({ z: T[2] + 0.2, draw() {
        const a = Math.atan2(Tb[1] - T[1], Tb[0] - T[0]), long = end ? bl * 0.8 : bl * 2.2;
        ctx.fillStyle = rgb(spec.bud[0], 1); ctx.beginPath(); ctx.ellipse((T[0] + Tb[0]) / 2, (T[1] + Tb[1]) / 2, long, bl * 0.8, a, 0, TAU); ctx.fill();
        ctx.fillStyle = rgb(spec.bud[1], 1); ctx.beginPath(); ctx.ellipse((T[0] + Tb[0]) / 2, (T[1] + Tb[1]) / 2 - bl * 0.2, long * 0.55, bl * 0.35, a, 0, TAU); ctx.fill();
      } });
    }
    items.sort((a, b) => a.z - b.z);
    for (const it of items) it.draw();
  }

  /* Balsam fir and eastern hemlock: a FLAT, two-ranked spray — side shoots in one plane, the needles in two
   * opposite rows along every shoot, short and blunt, dark glossy green above with paler rows. */
  function paintFlatSpray(ctx, ox, oy, r) {
    const W = 1000, H = 512, cy = oy + H / 2;
    const half = (s) => 228 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(clamp(s, 0, 1), 0.75))), 0.7);
    const twigs = [{ pts: twigLine(ox, cy, ox + W - 10, 3, r), main: true }];
    let side = 1;
    for (let x = ox + 50 + r() * 20; x < ox + W - 60; x += 44 + r() * 16) {
      const s = (x - ox) / W, hw = half(s); if (hw < 24) continue;
      const ang = (0.78 + r() * 0.22) * side; side = -side;
      const L = Math.min(hw * 0.95 / Math.sin(Math.abs(ang)), (W - (x - ox)) * 1.1), pts = [];
      for (let t = 0; t <= 1.0001; t += 0.08) pts.push([x + Math.cos(ang * (1 - 0.3 * t)) * L * t, cy + Math.sin(ang * (1 - 0.3 * t)) * L * t]);
      twigs.push({ pts });
      if (L > 120) for (const tt of [0.4, 0.7]) { // tertiary shoots, also in the plane
        const b = pts[Math.round(tt * (pts.length - 1))], a2 = ang * 0.15 + Math.sign(ang) * (0.8 + r() * 0.2), L2 = L * 0.3, p2 = [];
        for (let t = 0; t <= 1.0001; t += 0.15) p2.push([b[0] + Math.cos(a2) * L2 * t, b[1] + Math.sin(a2) * L2 * t]);
        twigs.push({ pts: p2 });
      }
    }
    for (const tw of twigs) strokeLine(ctx, tw.pts, '#4a3828', tw.main ? 6 : 2.4);
    const dark = ['#0f2615', '#132c18', '#11291a'], mid = ['#1d3d22', '#224526', '#1a3a20', '#26492a'], pale = ['#55755a', '#5f8062'];
    for (const pass of [0, 1, 2]) for (const tw of twigs) {
      const pts = tw.pts;
      for (let i = 1; i < pts.length; i++) {
        const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], sl = Math.hypot(x1 - x0, y1 - y0) || 1, dx = (x1 - x0) / sl, dy = (y1 - y0) / sl;
        for (let s = 0; s < sl; s += 4.2) {
          const px = x0 + dx * s, py = y0 + dy * s;
          for (const sd of [-1, 1]) {
            // two ranks: needles at right angles to the shoot, slightly forward, all in the plane
            const a = sd * (1.35 + (r() - 0.5) * 0.25), ca = Math.cos(a), sa = Math.sin(a), nx = dx * ca - dy * sa, ny = dx * sa + dy * ca;
            const l = (tw.main ? 22 : 17) + r() * 6;
            if (pass === 2 && r() < 0.6) continue;
            ctx.strokeStyle = pass === 0 ? dark[(r() * dark.length) | 0] : pass === 1 ? mid[(r() * mid.length) | 0] : pale[(r() * pale.length) | 0];
            ctx.lineWidth = pass === 0 ? 4.2 : pass === 1 ? 3.2 : 1.1; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + nx * l, py + ny * l); ctx.stroke();
          }
        }
      }
    }
  }

  /* SPRUCE AND FIR SHOOTS. A spruce or fir keeps its needles for many years, so its foliage clothes whole branchlets: a
   * leading shoot with side shoots off it and shorter ones off those, the outline long and pointed. Two pictures per
   * species: variant 0 is one shoot with its last laterals (for short shoots, limb ends seen close and the leader); variant 1 is
   * the whole branchlet (a secondary branch with its side shoots). Both are painted as projections of a real 3D shoot system
   * seen from above: every shoot has its own tilt out of the picture plane, and every needle a direction round its shoot,
   * so the needles are foreshortened, drawn back to front and shaded by how far they face the viewer. Spruce needles stand
   * all round the shoot (white spruce crowds them onto its upper side); a fir's lie in two flat ranks either side of the
   * shoot, with short ones lying forward along its top. The newest growth at every shoot tip is paler.
   *   lengthM: [shoot, branchlet] picture length in metres (sets the needle scale, and the tree generator's card sizes);
   *   needle: needle length range (m); dens: needles per metre of shoot; theta: angle off the shoot at the old base and at
   *   the tip (deg); curve: forward sweep; upper: share of needles turned to the upper side; ranks: two-ranked (fir);
   *   tilt: how far side shoots leave the picture plane (rad); spread: side-shoot angle range (rad); w: needle width (px). */
  const SHOOT_SPRAYS = {
    rspruce: {
      lengthM: [0.3, 0.72], needle: [0.012, 0.017], dens: 1500, theta: [64, 34], curve: 0.32, upper: 0.12, tilt: 0.5, spread: [0.62, 0.95], w: 2.6, wNew: 2.2,
      cols: [[46, 74, 30], [54, 84, 34], [40, 64, 28], [60, 90, 38]], newCols: [[96, 128, 48], [108, 140, 56]], hi: [168, 190, 110], old: 0.05,
      oldCols: [[150, 128, 60], [128, 100, 52]], twig: [[120, 72, 46], [70, 42, 30]], twigW: [5, 2.2], bud: [[150, 92, 52], [200, 150, 100]],
    },
    wspruce: {
      lengthM: [0.32, 0.8], needle: [0.015, 0.021], dens: 1300, theta: [58, 30], curve: 0.12, upper: 0.42, tilt: 0.45, spread: [0.6, 0.9], w: 2.8, wNew: 2.3,
      cols: [[46, 70, 60], [54, 80, 68], [40, 62, 54], [62, 88, 74]], newCols: [[100, 132, 104], [112, 142, 112]], hi: [170, 192, 182], old: 0.04,
      oldCols: [[150, 136, 80], [130, 116, 70]], twig: [[166, 128, 90], [96, 74, 54]], twigW: [5, 2.2], bud: [[160, 120, 80], [210, 180, 140]],
    },
    bspruce: {
      lengthM: [0.2, 0.46], needle: [0.008, 0.012], dens: 2100, theta: [62, 36], curve: 0.18, upper: 0.2, tilt: 0.55, spread: [0.6, 1.0], w: 2.4, wNew: 2.0,
      cols: [[44, 64, 56], [52, 74, 64], [38, 56, 50], [58, 80, 68]], newCols: [[92, 118, 92], [102, 126, 100]], hi: [160, 180, 170], old: 0.06,
      oldCols: [[130, 116, 70], [110, 92, 60]], twig: [[150, 92, 52], [86, 54, 34]], twigW: [5, 2.4], bud: [[130, 84, 50], [180, 130, 90]],
    },
    bfir: {
      lengthM: [0.3, 0.7], needle: [0.016, 0.024], dens: 1050, theta: [84, 58], curve: 0.1, upper: 0, ranks: 0.24, topShare: 0.22, tilt: 0.1, spread: [0.9, 1.2], w: 3.6, wNew: 3.0, opposite: true,
      cols: [[30, 60, 34], [36, 70, 40], [26, 52, 30], [42, 76, 44]], newCols: [[84, 124, 62], [96, 136, 70]], hi: [140, 176, 140], old: 0.03,
      oldCols: [[130, 120, 70], [110, 100, 60]], twig: [[118, 108, 84], [66, 60, 48]], twigW: [5.5, 2.4], bud: [[110, 70, 60], [170, 130, 110]], round: true,
    },
    // Painted only where textures/conifers/ is not read: hemlock as a small, fine, two-ranked spray; tamarack as soft,
    // spreading needles (its spur-shoot tufts come with the pictures).
    hemlock: {
      lengthM: [0.25, 0.6], needle: [0.009, 0.014], dens: 1500, theta: [86, 64], curve: 0.08, upper: 0, ranks: 0.2, topShare: 0.18, tilt: 0.08, spread: [0.9, 1.25], w: 2.8, wNew: 2.4,
      cols: [[30, 64, 36], [36, 74, 42], [26, 56, 32], [44, 82, 48]], newCols: [[86, 128, 64], [98, 140, 72]], hi: [150, 184, 150], old: 0.03,
      oldCols: [[130, 120, 70], [110, 100, 60]], twig: [[120, 86, 60], [70, 50, 38]], twigW: [4, 1.8], bud: [[120, 80, 56], [170, 130, 100]],
    },
    tamarack: {
      lengthM: [0.3, 0.7], needle: [0.02, 0.03], dens: 900, theta: [70, 44], curve: 0.06, upper: 0.2, tilt: 0.5, spread: [0.6, 0.95], w: 2.2, wNew: 2.0,
      cols: [[70, 108, 40], [82, 122, 46], [60, 94, 36], [96, 134, 52]], newCols: [[118, 156, 64], [130, 166, 72]], hi: [180, 210, 130], old: 0.02,
      oldCols: [[150, 136, 70], [130, 116, 60]], twig: [[130, 84, 54], [80, 52, 36]], twigW: [4.5, 2], bud: [[140, 90, 56], [190, 140, 100]],
    },
  };
  /* CONIFER PICTURES from image files (textures/conifers/<name>.png, each with <name>_depth.png): rendered at twice the
   * atlas size by the project's consultant and reduced to the region size. Per species, the two pictures in the order of
   * its PX regions. `tone` scales their brightness to the painted pictures' (the renderer keeps a picture's values while
   * it recolours, and these pictures are lit brighter). */
  /* GLAUCOUS SPRUCE (blue spruce, Engelmann, the blue firs of the pack): the white spruce's shoot and branchlet under a waxy bloom
   * that greys and lightens every needle, the shaded ones too (GLAUCOUS). Painted from this spec where the pictures are not read. */
  SHOOT_SPRAYS.gspruce = Object.assign({}, SHOOT_SPRAYS.wspruce, { upper: 0.3, cols: [[104, 140, 140], [118, 152, 150], [92, 126, 128], [130, 162, 158]], newCols: [[150, 184, 176], [162, 192, 184]], hi: [206, 222, 218], oldCols: [[150, 150, 120], [130, 130, 106]] });
  const CEDAR_TONE = { tone: 0.68, sat: 0.66 };
  SHOOT_SPRAYS.gfir = SHOOT_SPRAYS.bfir; // (its painted stand-in takes the bloom in buildAtlas, as its pictures do)
  const GLAUCOUS = { lift: 0.1, gain: 1.5, tint: [0.84, 1.0, 1.03], keep: 0.22 }; // l' = lift + gain × l, toward the bloom's silver-blue, keeping a little of the picture's hue
  const CONIFER_PICTURES = {
    rspruce: { files: ['rspruce_shoot', 'rspruce_branchlet'], tone: 0.62 },
    wspruce: { files: ['wspruce_shoot', 'wspruce_branchlet'], tone: 0.58 },
    bspruce: { files: ['bspruce_shoot', 'bspruce_branchlet'], tone: 0.66 },
    bfir: { files: ['bfir_shoot', 'bfir_branchlet'], tone: 0.65 },
    hemlock: { files: ['hemlock_shoot', 'hemlock_branchlet'], tone: 0.62 },
    tamarack: { files: ['tamarack_shoot', 'tamarack_branchlet'], tone: 0.76 }, // (1.84: lighter: a larch's soft new needles are a pale, light green)
    rpine: { files: ['rpine_tip', 'rpine_end'], tone: 0.68 },
    wpine: { files: ['wpine_tip', 'wpine_end'], tone: 0.76 },
    jpine: { files: ['jpine_tip', 'jpine_end'], tone: 0.79 },
    gspruce: { files: ['wspruce_shoot', 'wspruce_branchlet'], tone: 0.58, glaucous: true },
    gfir: { files: ['bfir_shoot', 'bfir_branchlet'], tone: 0.65, glaucous: true },
  };
  function paintShootSystem(ctx, ox, oy, W, H, r, spec, variant) {
    const cy = oy + H / 2, rgb = (c, k) => `rgb(${clamp(c[0] * k, 0, 255) | 0},${clamp(c[1] * k, 0, 255) | 0},${clamp(c[2] * k, 0, 255) | 0})`;
    const pxM = W / spec.lengthM[variant ? 1 : 0], nL = spec.needle.map((v) => v * pxM), margin = nL[1] * 0.85 + 4;
    const fir = !!spec.ranks, rr = (a, b) => a + (b - a) * r();
    const inside = (p) => p[0] > ox + 2 && p[0] < ox + W - margin * 0.6 && Math.abs(p[1] - cy) < H / 2 - margin;
    // A shoot: a 3D polyline (x along the picture, y across it, z out of it toward the viewer), its needles from `start` on.
    const shoots = [];
    const addShoot = (p0, dir, L, start, parent, gen) => {
      const pts = [p0.slice()], n = 16, bendY = (r() - 0.5) * 0.12, droop = gen ? -0.08 : 0; let d = dir.slice();
      for (let i = 1; i <= n; i++) {
        d = [d[0], d[1] + bendY / n, d[2] + droop / n]; const l = Math.hypot(d[0], d[1], d[2]); d = d.map((v) => v / l);
        const q = pts[i - 1]; pts.push([q[0] + d[0] * L / n, q[1] + d[1] * L / n, q[2] + d[2] * L / n]);
      }
      const at = (u) => { const f = clamp(u, 0, 1) * n, i = Math.min(n - 1, Math.floor(f)), k = f - i; return [0, 1, 2].map((c) => lerp2(pts[i][c], pts[i + 1][c], k)); };
      const tan = (u) => { const i = Math.min(n - 1, Math.floor(clamp(u, 0, 1) * n)), a = pts[i], b = pts[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l]; };
      const s = { pts, at, tan, L, start, gen, w0: spec.twigW[0] * (gen ? (gen > 1 ? 0.45 : 0.65) : 1), w1: spec.twigW[1] * (gen ? 0.8 : 1) };
      shoots.push(s); return s;
    };
    // Fit a side shoot inside the picture: shorten it until its end (and its needles) lie within the region.
    const fitL = (p0, dir, L) => { for (let k = 0; k < 12; k++) { const e = [p0[0] + dir[0] * L, p0[1] + dir[1] * L]; if (inside(e)) return L; L *= 0.86; } return 0; };
    const dirOf = (a, tz) => [Math.cos(a) * Math.cos(tz), Math.sin(a) * Math.cos(tz), Math.sin(tz)];
    const main = addShoot([ox + 2, cy + (r() - 0.5) * 6, 0], dirOf((r() - 0.5) * 0.05, 0), (variant ? 0.95 : 0.88) * W - margin * 0.4, variant ? 0.05 : 0.1, null, 0);
    // The outline of a branchlet: narrow at its stalk, widest a third of the way out, pointed at the tip.
    const half = (s) => (H / 2 - margin) * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(clamp(s, 0, 1), 0.72))), 0.8);
    const laterals = [];
    if (variant) {
      let side = r() < 0.5 ? 1 : -1;
      for (let s = 0.07 + r() * 0.02; s < 0.86; s += (fir ? 0.105 : 0.05) + r() * 0.02) {
        const sides = fir && spec.opposite ? [side, -side] : [side]; side = -side;
        for (const sd of sides) laterals.push({ s: s + (r() - 0.5) * 0.01, sd, reach: half(s) * rr(0.82, 1) });
      }
    } else {
      // last year's laterals near the tip, and an older pair behind them
      for (const [s, sc] of [[0.62, 1], [0.66, 0.95], [0.34, 0.8], [0.38, 0.75]]) laterals.push({ s: s + (r() - 0.5) * 0.04, sd: laterals.length % 2 ? 1 : -1, reach: (H / 2 - margin) * sc * rr(0.85, 1) });
    }
    for (const lt of laterals) {
      const p0 = main.at(lt.s), a = lt.sd * rr(spec.spread[0], spec.spread[1]), tz = (r() - 0.5) * 2 * spec.tilt;
      const dir = dirOf(a, tz); let L = Math.min(lt.reach / Math.max(0.3, Math.abs(Math.sin(a) * Math.cos(tz))), (ox + W - margin - p0[0]) / Math.max(0.25, Math.cos(a)));
      L = fitL(p0, dir, L); if (L < nL[1] * 1.5) continue;
      const sh = addShoot(p0, dir, L, rr(0.02, 0.1), main, 1);
      // tertiary shoots on the longer laterals, also leaving the plane a little
      const k = variant ? Math.min(3, Math.floor(L / (W * 0.085))) : 0;
      for (let j = 0; j < k; j++) {
        const u = 0.28 + 0.48 * (j + r() * 0.6) / Math.max(1, k), q0 = sh.at(u), a2 = a + (j % 2 ? 1 : -1) * rr(0.6, 0.9) * (fir ? 1.15 : 1), tz2 = tz * 0.5 + (r() - 0.5) * spec.tilt;
        const d2 = dirOf(a2, tz2); const L2 = fitL(q0, d2, L * rr(0.3, 0.42) * (1 - u * 0.4));
        if (L2 > nL[1] * 1.3) addShoot(q0, d2, L2, rr(0, 0.08), sh, 2);
      }
    }
    // Draw list: twig segments and needles sorted by depth, so the near side of every shoot covers its far side.
    const items = [];
    for (const sh of shoots) for (let i = 1; i < sh.pts.length; i++) {
      const a = sh.pts[i - 1], b = sh.pts[i], u = i / (sh.pts.length - 1), w = lerp2(sh.w0, sh.w1, u);
      items.push({ z: (a[2] + b[2]) / 2 - 0.5, draw() {
        ctx.lineCap = 'round';
        ctx.strokeStyle = rgb(spec.twig[1], 1); ctx.lineWidth = w + 1.6; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
        ctx.strokeStyle = rgb(spec.twig[0], 1); ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      } });
    }
    for (const sh of shoots) {
      const lenM = sh.L / pxM, n = Math.round(spec.dens * lenM * (1 - sh.start) * (sh.gen === 2 ? 0.9 : 1));
      for (let f = 0; f < n; f++) {
        const s = sh.start + (1 - sh.start) * (f + r()) / n, p = sh.at(s), t = sh.tan(s);
        const age = 1 - (s - sh.start) / (1 - sh.start), fresh = s > 0.86; // the year's new growth at the tip
        // a frame round the shoot: b1 across it in the picture plane, b2 toward the viewer
        let b1 = [-t[1], t[0], 0]; const l1 = Math.hypot(b1[0], b1[1]) || 1; b1 = b1.map((v) => v / l1);
        const b2 = [t[1] * b1[2] - t[2] * b1[1], t[2] * b1[0] - t[0] * b1[2], t[0] * b1[1] - t[1] * b1[0]];
        let th = lerp2(spec.theta[1], spec.theta[0], Math.pow(age, 0.7)) * DEG + (r() - 0.5) * 0.25, phi, top = false, len = lerp2(nL[0], nL[1], r());
        if (fir) {
          top = r() < spec.topShare;
          if (top) { phi = Math.PI / 2 + (r() - 0.5) * 1.1; th = rr(22, 42) * DEG; len *= 0.6; }
          else phi = (r() < 0.5 ? spec.ranks : Math.PI - spec.ranks) + (r() - 0.5) * 0.3; // two ranks, raised in a shallow V
        } else {
          phi = r() * TAU;
          if (r() < spec.upper && Math.sin(phi) < 0) phi = -phi; // crowded onto the upper side
        }
        len *= (fresh ? 0.82 : 1) * (sh.gen === 2 ? 0.9 : 1) * (0.85 + 0.15 * Math.min(1, age * 4));
        const st = Math.sin(th), d = [0, 1, 2].map((c) => t[c] * Math.cos(th) + (b1[c] * Math.cos(phi) + b2[c] * Math.sin(phi)) * st);
        const old = !fresh && age > 0.7 && r() < spec.old * 4 * (age - 0.6);
        const col = old ? spec.oldCols[(r() * spec.oldCols.length) | 0] : fresh ? spec.newCols[(r() * spec.newCols.length) | 0] : spec.cols[(r() * spec.cols.length) | 0];
        const facing = d[2], depth = p[2] / (W * 0.25), wd = (fresh ? spec.wNew : spec.w) * (fir && !top ? 1 : 0.9);
        const shade = clamp((0.56 + 0.32 * (facing * 0.5 + 0.5) + 0.22 * clamp(depth, -1, 1)) * (0.9 + 0.2 * r()), 0.3, 1.25);
        const cv = spec.curve * (0.5 + r()), ex = p[0] + d[0] * len, ey = p[1] + d[1] * len;
        const mx = p[0] + d[0] * len * 0.5 + t[0] * cv * len * 0.25, my = p[1] + d[1] * len * 0.5 + t[1] * cv * len * 0.25;
        items.push({ z: p[2] + facing * len * 0.5 + (r() - 0.5) * 0.5, draw() {
          const q = (k) => [(1 - k) * (1 - k) * p[0] + 2 * (1 - k) * k * mx + k * k * ex, (1 - k) * (1 - k) * p[1] + 2 * (1 - k) * k * my + k * k * ey];
          ctx.lineCap = 'round';
          const a = q(0), b = q(0.5), c = q(1);
          ctx.strokeStyle = rgb(col, shade * 0.78); ctx.lineWidth = wd * 1.05; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
          ctx.strokeStyle = rgb(col, shade * 1.02); ctx.lineWidth = wd * 0.9; ctx.beginPath(); ctx.moveTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); ctx.stroke();
          if (facing > 0.2 && !old) { // a glint along the near needles
            const g0 = q(0.25), g1 = q(0.8);
            ctx.strokeStyle = rgb(spec.hi, 0.7 + 0.3 * facing); ctx.lineWidth = Math.max(0.8, wd * 0.32);
            ctx.beginPath(); ctx.moveTo(g0[0], g0[1] - wd * 0.15); ctx.lineTo(g1[0], g1[1] - wd * 0.15); ctx.stroke();
          }
        } });
      }
      // The buds at the shoot's tip: a fir's round and in a cluster of three, a spruce's a small pointed cone.
      const tip = sh.at(1), ta = Math.atan2(sh.tan(1)[1], sh.tan(1)[0]), bs = sh.w1 * (sh.gen ? 1.1 : 1.5);
      items.push({ z: tip[2] + 0.4, draw() {
        const buds = spec.round ? [[0, 0], [-0.9, 1.1], [-0.9, -1.1]] : [[0, 0]];
        for (const [fa, fs] of buds) {
          const bx = tip[0] + Math.cos(ta) * bs * (1.2 + fa) - Math.sin(ta) * bs * fs, by = tip[1] + Math.sin(ta) * bs * (1.2 + fa) + Math.cos(ta) * bs * fs, k = fa ? 0.75 : 1;
          ctx.fillStyle = rgb(spec.bud[0], 1); ctx.beginPath(); ctx.ellipse(bx, by, bs * (spec.round ? 1.1 : 1.6) * k, bs * 1.0 * k, ta, 0, TAU); ctx.fill();
          ctx.fillStyle = rgb(spec.bud[1], 1); ctx.beginPath(); ctx.ellipse(bx - bs * 0.2, by - bs * 0.3, bs * 0.5 * k, bs * 0.35 * k, ta, 0, TAU); ctx.fill();
        }
      } });
    }
    items.sort((a, b) => a.z - b.z);
    for (const it of items) it.draw();
  }

  /* Scanned leaves, made ready for painting. `sheet` is a sprite sheet (an image or canvas) of `n` equal cells, each a leaf
   * standing petiole-end down at the bottom centre; `blade` is the share of a cell's height the blade takes (the rest is
   * petiole). For each leaf: copies at several depths (deep = darker and bluer), its silhouette, and the silhouette in a few
   * lean colours for the tilt canvas. */
  function prepareScans(sheet, n, blade, tone, canvasFactory) {
    tone = tone || [1, 1, 1]; // a scan is lit flat and bright on a light table: `tone` brings it to the value of a leaf on a tree
    const mk = canvasFactory || ((w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; });
    const w = Math.floor(sheet.width / n), h = sheet.height, leaves = [];
    const tinted = (i, fn) => { const c = mk(w, h), x = c.getContext('2d'); x.drawImage(sheet, i * w, 0, w, h, 0, 0, w, h); fn(x); return c; };
    for (let i = 0; i < n; i++) {
      const over = (col, op) => (x) => { x.globalCompositeOperation = op; x.fillStyle = col; x.fillRect(0, 0, w, h); x.globalCompositeOperation = 'destination-in'; x.drawImage(sheet, i * w, 0, w, h, 0, 0, w, h); };
      const shades = [0.5, 0.64, 0.78, 0.9, 1.0].map((m, k) => tinted(i, over(`rgb(${(255 * tone[0] * m * (0.9 + 0.025 * k)) | 0},${(255 * tone[1] * m) | 0},${(255 * tone[2] * Math.min(1, m * (1.12 - 0.04 * k))) | 0})`, 'multiply')));
      const sil = tinted(i, over('rgb(4,16,8)', 'source-atop')), tilts = [];
      for (const [a, mag] of [[0, 0], [0, 0.42], [1.05, 0.42], [2.1, 0.42], [3.14, 0.42], [4.19, 0.42], [5.24, 0.42], [0.5, 0.2], [2.6, 0.2], [4.7, 0.2]])
        tilts.push(tinted(i, over(`rgb(${(128 + Math.cos(a) * mag * 127) | 0},${(128 + Math.sin(a) * mag * 127) | 0},200)`, 'source-atop')));
      leaves.push({ w, h, shades, sil, tilts });
    }
    return { leaves, blade };
  }

  /* Read the conifer pictures: `loadImage(src)` resolves to an image. Resolves to buildAtlas's `pictures` — whatever could be
   * read; a picture whose file is missing is left out (and painted), a missing depth map read from the picture's brightness. */
  async function loadConiferPictures(loadImage, dir = 'textures/conifers/') {
    const out = {}, quiet = (src) => loadImage(src).catch(() => null);
    await Promise.all(Object.entries(CONIFER_PICTURES).map(async ([k, c]) => {
      out[k] = await Promise.all(c.files.map(async (f) => { const [img, depth] = await Promise.all([quiet(dir + f + '.png'), quiet(dir + f + '_depth.png')]); return img ? { img, depth } : null; }));
    }));
    return out;
  }
  /* The leaf scans (textures/leaves_*.png: ambientCG, CC0) with the baked leaves and the conifer pictures, as buildAtlas(null, scans, pics)
   * takes them: { scans, pics, picked }. What cannot be read is left out, and stays painted. */
  const LEAF_SCANS = { maple: ['textures/leaves_maple.png', 4, .56, [.56, .70, .52]], redmaple: ['textures/leaves_redmaple.png', 7, .6, [.80, .84, .74]], birch: ['textures/leaves_birch.png', 6, .93, [.58, .72, .46]] };
  async function loadScans(loadImage) {
    const scans = {};
    await Promise.all(Object.entries(LEAF_SCANS).map(async ([k, [src, n, blade, tone]]) => { try { scans[k] = prepareScans(await loadImage(src), n, blade, tone); } catch (e) { console.warn('[trees] leaf scan not read, drawn leaves kept: ' + src); } }));
    Object.assign(scans, await loadLeafArt(loadImage).catch(() => ({})));
    const pics = await loadConiferPictures(loadImage).catch(() => ({})); return { scans, pics, picked: Object.keys(pics).filter((k) => pics[k].some(Boolean)) };
  }

  /* BROADLEAF SPRAYS OF THE WORLD SPECIES. The same picture as the maples' (paintMapleCluster): twigs leave the middle of the
   * card, curve and fork, and carry their leaves as the species does; leaves are painted from the deepest up, each laying a
   * contact shadow, shaded across its width and folded at the midrib, and painted again on the tilt canvas for the relief.
   * What differs is the LEAF: its outline (half-width at t from the tip, 0, to the base, 1, in units of its length), whether
   * it is compound (a rachis of leaflets: ash; leaflets from one point: horse chestnut), how the leaves sit on the twig
   * (opposite pairs or alternate) and how long their stalks are (a poplar's leaf hangs on a long one).
   *   L0: leaf (or whole compound leaf) length in pixels; step: spacing along the twig; pair: opposite;
   *   pet: petiole range; fwd: how far the leaves lean toward the twig's tip; cA, cB: deep and top colour. */
  const tri = (x) => 1 - Math.abs(2 * (x - Math.floor(x)) - 1);
  const LEAF_SPRAYS = {
    oak: { L0: 31, step: 19, pair: false, pet: [3, 6], fwd: 0.3, wide: 0.36, cA: [40, 78, 30], cB: [82, 120, 44], vein: 4,
      hw: (t) => 0.37 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.68)), 0.8) * (0.48 + 0.52 * Math.pow(0.5 - 0.5 * Math.cos(TAU * 4 * t), 0.75)) + 0.02 * smoothstep(1, 0.9, t) * smoothstep(0, 0.04, t) },
    redoak: { L0: 34, step: 21, pair: false, pet: [6, 11], fwd: 0.3, wide: 0.44, cA: [36, 74, 30], cB: [76, 114, 44], vein: 4,
      hw: (t) => 0.46 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.72)), 0.7) * (0.3 + 0.7 * Math.pow(tri(3.5 * t + 0.5), 1.7)) + 0.025 * smoothstep(1, 0.9, t) * smoothstep(0, 0.03, t) },
    willow: { L0: 40, step: 10, pair: false, pet: [2, 4], fwd: 0.55, wide: 0.1, cA: [52, 88, 40], cB: [110, 142, 70], vein: 0,
      hw: (t) => 0.085 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.8)), 0.9) },
    round: { L0: 20, step: 15, pair: false, pet: [10, 18], fwd: 0.1, wide: 0.47, cA: [46, 88, 30], cB: [100, 138, 46], vein: 3,
      hw: (t) => 0.47 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(t, 0.86))), 0.5) * smoothstep(0, 0.1, t) * (1 + 0.035 * tri(16 * t)) * (1 - 0.3 * smoothstep(0.86, 1, t)) },
    ash: { L0: 66, step: 40, pair: true, pet: [4, 8], fwd: 0.25, wide: 0.42, cA: [40, 82, 32], cB: [84, 124, 48], vein: 0, leaflets: 4,
      hw: (t) => 0.2 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.75)), 0.85) },
    palmate: { L0: 50, step: 42, pair: true, pet: [14, 24], fwd: 0.1, wide: 0.7, cA: [38, 78, 30], cB: [80, 120, 44], vein: 0, fingers: 6,
      hw: (t) => 0.2 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.55)), 0.85) * (1 + 0.04 * tri(14 * t)) },
    // The fourth row's leaves, drawn (what stands in when textures/leaves/<kind>.png cannot be read):
    elm: { L0: 30, step: 15, pair: false, pet: [2, 4], fwd: 0.35, wide: 0.33, cA: [40, 80, 30], cB: [84, 124, 46], vein: 7,
      hw: (t) => 0.31 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.78)), 0.78) * (1 + 0.06 * tri(22 * t)) },
    magnolia: { L0: 46, step: 24, pair: false, pet: [5, 9], fwd: 0.4, wide: 0.29, cA: [26, 62, 30], cB: [62, 104, 44], vein: 6,
      hw: (t) => 0.275 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.9)), 0.8) },
    tulip: { L0: 30, step: 24, pair: false, pet: [12, 20], fwd: 0.15, wide: 0.55, cA: [42, 84, 30], cB: [90, 130, 46], vein: 3,
      hw: (t) => (0.34 * smoothstep(0, 0.035, t) * (1 - 0.42 * smoothstep(0.3, 0.46, t)) + 0.33 * smoothstep(0.44, 0.6, t)) * Math.pow(Math.max(0, 1 - smoothstep(0.82, 1, t)), 0.6) },
    ginkgo: { L0: 22, step: 13, pair: false, pet: [9, 15], fwd: 0.2, wide: 0.62, cA: [48, 90, 30], cB: [104, 140, 50], vein: 0,
      hw: (t) => 0.62 * smoothstep(0, 0.07, t) * Math.pow(Math.max(0, 1 - t), 0.85) * (1 + 0.03 * tri(9 * t)) },
  };
  /* BAKED LEAVES for those sprays (textures/leaves/<kind>.png): sprite sheets of `cells` leaves, each standing stalk-end down at
   * the bottom centre of a 128 × 184 cell, like the scanned leaves' sheets (prepareScans reads both). They were painted offline
   * by TreeGen Studio's leaf painter (tools/bake-treegen-textures.mjs; MIT, see textures/README.md) — one green; the renderer
   * gives each species and season its colour. `blade`: the share of a cell's height that is blade (the rest stalk or empty);
   * `tone` (at most 1: it can only darken) brings the sprite to the value of the drawn leaf it replaces. A compound leaf's sprite (ash, palmate) is the WHOLE
   * leaf. A kind whose file cannot be read keeps its drawn leaves (LEAF_SPRAYS). test/barktiles.test.js holds this list to
   * the files and to the bake's own record (textures/leaves/bake.json). */
  const LEAF_ART = {
    oak: { cells: 4, blade: 0.91, tone: [0.92, 0.97, 0.86] }, redoak: { cells: 4, blade: 0.79, tone: [0.82, 0.89, 0.83] }, ash: { cells: 4, blade: 0.73, tone: [0.88, 0.96, 0.84] },
    willow: { cells: 4, blade: 0.92, tone: [1, 1, 1] }, round: { cells: 4, blade: 0.54, tone: [1, 1, 0.89] }, palmate: { cells: 4, blade: 0.61, tone: [0.86, 0.97, 0.78] },
    elm: { cells: 4, blade: 0.91, tone: [0.96, 1, 0.93] }, magnolia: { cells: 2, blade: 0.88, tone: [0.91, 0.97, 1.0] }, tulip: { cells: 4, blade: 0.48, tone: [0.95, 1, 0.85] }, ginkgo: { cells: 4, blade: 0.47, tone: [0.95, 0.97, 0.79] },
  };
  for (const k in LEAF_ART) LEAF_ART[k].file = 'textures/leaves/' + k + '.png';
  /* Read the baked leaves: `loadImage(src)` resolves to an image. Resolves to { kind: prepared scans } for buildAtlas's `scans`,
   * with whatever could be read; a kind whose file is missing is left out (and drawn). */
  async function loadLeafArt(loadImage, canvasFactory) {
    const out = {};
    await Promise.all(Object.entries(LEAF_ART).map(async ([k, a]) => { try { out[k] = prepareScans(await loadImage(a.file), a.cells, a.blade, a.tone, canvasFactory); } catch (e) { /* drawn instead */ } }));
    return out;
  }
  function paintLeafSpray(ctx, ox, oy, r, kind, nctx, scans) {
    const K = LEAF_SPRAYS[kind], S = 512, cx = ox + S / 2, cy = oy + S / 2;
    // one blade (or leaflet) of length L standing up from the origin, as a path on context c
    const blade = (c, L) => { const N = 44; c.moveTo(0, -L); for (let i = 1; i <= N; i++) { const t = i / N; c.lineTo(K.hw(t) * L, -(1 - t) * L); } for (let i = N - 1; i >= 0; i--) { const t = i / N; c.lineTo(-K.hw(t) * L, -(1 - t) * L); } c.closePath(); };
    // the parts of a leaf: [x, y, rotation, length] of each blade, in the leaf's own frame (stalk end at the origin, tip up)
    const parts = (L) => {
      if (K.leaflets) { const out = [[0, -L * 0.66, 0, L * 0.36]]; for (let k = 0; k < K.leaflets; k++) { const y = -L * (0.12 + 0.56 * k / (K.leaflets - 0.4)), l = L * (0.27 + 0.07 * Math.sin(Math.PI * (k + 0.6) / K.leaflets)); out.push([0, y, 1.0, l], [0, y, -1.0, l]); } return out; }
      if (K.fingers) { const out = []; for (let k = 0; k < K.fingers; k++) { const a = (k / (K.fingers - 1) - 0.5) * 3.7; out.push([0, 0, a, L * (0.62 + 0.38 * Math.cos(a * 0.55))]); } return out; }
      return [[0, 0, 0, L]];
    };
    const leafPath = (c, L) => { c.beginPath(); for (const [x, y, a, l] of parts(L)) { const ca = Math.cos(a), sa = Math.sin(a); c.save(); c.transform(ca, sa, -sa, ca, x, y); blade(c, l); c.restore(); } };
    const twigs = [], leaves = [];
    const twig = (x, y, a, len, bend, w) => { const pts = [[x, y]]; let ang = a; for (let d = 0; d < len; d += 6) { ang += bend * 6 / 100 + (r() - 0.5) * 0.09; x += Math.cos(ang) * 6; y += Math.sin(ang) * 6; pts.push([x, y, ang]); } twigs.push({ pts, w }); return pts; };
    const leafOn = (pts) => {
      let side = r() < 0.5 ? 1 : -1;
      for (let i = Math.max(2, Math.round(pts.length * 0.16)); i < pts.length; i += Math.max(1, Math.round(K.step / 6 * (0.8 + r() * 0.4)))) {
        const [x, y, ang] = pts[i], tipward = i / pts.length;
        for (const sd of K.pair ? [-1, 1] : [side]) {
          const la = ang + sd * (0.8 + r() * 0.5) * (1 - K.fwd) * (1 - 0.3 * tipward), pet = K.pet[0] + r() * (K.pet[1] - K.pet[0]);
          leaves.push({ bx: x, by: y, x: x + Math.cos(la) * pet, y: y + Math.sin(la) * pet, rot: la + Math.PI / 2 + (r() - 0.5) * 0.5, L: K.L0 * (0.74 + r() * 0.46) * (0.88 + 0.2 * tipward), depth: clamp(0.15 + 0.55 * r() + 0.3 * tipward, 0, 1) });
        }
        side = -side;
      }
      const [x, y, ang] = pts[pts.length - 1]; leaves.push({ bx: x, by: y, x: x + Math.cos(ang) * 4, y: y + Math.sin(ang) * 4, rot: ang + Math.PI / 2 + (r() - 0.5) * 0.3, L: K.L0 * (0.95 + r() * 0.25), depth: 0.6 + 0.4 * r() });
    };
    const nMain = 6 + ((r() * 3) | 0), a0 = r() * TAU;
    for (let i = 0; i < nMain; i++) {
      const a = a0 + (i + (r() - 0.5) * 0.7) / nMain * TAU, len = 130 + r() * 78, main = twig(cx + Math.cos(a) * 8, cy + Math.sin(a) * 8, a, len, (r() - 0.5) * 1.1, 2.6);
      leafOn(main);
      let sd = r() < 0.5 ? 1 : -1;
      for (let d = 34 + r() * 22; d < len - 30; d += 36 + r() * 30, sd = -sd) { const q = main[Math.min(main.length - 1, Math.round(d / 6))], sub = twig(q[0], q[1], q[2] + sd * (0.55 + r() * 0.4), Math.min(len - d, 45 + r() * 55), sd * (r() - 0.3) * 0.9, 1.5); leafOn(sub); }
    }
    for (const t of twigs) { ctx.strokeStyle = t.w > 2 ? '#4b3a26' : '#55452b'; ctx.lineWidth = t.w; ctx.lineCap = 'round'; ctx.beginPath(); t.pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.stroke(); }
    leaves.sort((a, b) => a.depth - b.depth);
    const cA = K.cA, cB = K.cB, mixc = (t, m) => `rgb(${clamp((cA[0] + (cB[0] - cA[0]) * t) * m, 0, 255) | 0},${clamp((cA[1] + (cB[1] - cA[1]) * t) * m, 0, 255) | 0},${clamp((cA[2] + (cB[2] - cA[2]) * t * (t > 0.7 ? 0.8 : 1)) * m, 0, 255) | 0})`;
    if (scans) {
      /* BAKED LEAVES (LEAF_ART): the same twigs carry a picture of each leaf in place of the drawn one, hung from its node by
       * the stalk in the picture, as the maples' scanned leaves are (paintMapleCluster). A compound leaf's picture is the whole
       * leaf. Deep leaves use a darker copy; each lays a contact shadow from its own outline; the tilt canvas takes the outline
       * in one of a few lean directions. */
      for (const f of leaves) {
        const q = scans.leaves[(r() * scans.leaves.length) | 0], Hs = f.L / scans.blade * (1.02 + 0.12 * r()), Ws = Hs * q.w / q.h, lvl = clamp(Math.round(f.depth * (q.shades.length - 1) + (r() - 0.5)), 0, q.shades.length - 1);
        ctx.save(); ctx.globalCompositeOperation = 'source-atop'; ctx.globalAlpha = 0.24 + 0.2 * f.depth; ctx.translate(f.bx + 2.2, f.by + 3.2); ctx.rotate(f.rot); ctx.drawImage(q.sil, -Ws * 0.55, -Hs * 1.08, Ws * 1.1, Hs * 1.1); ctx.restore();
        ctx.save(); ctx.translate(f.bx, f.by); ctx.rotate(f.rot); if (r() < 0.5) ctx.scale(-1, 1); ctx.drawImage(q.shades[lvl], -Ws / 2, -Hs, Ws, Hs); ctx.restore();
        if (nctx) { nctx.save(); nctx.translate(f.bx, f.by); nctx.rotate(f.rot); nctx.drawImage(q.tilts[(r() * q.tilts.length) | 0], -Ws / 2, -Hs, Ws, Hs); nctx.restore(); }
      }
      return;
    }
    for (const f of leaves) {
      ctx.strokeStyle = 'rgba(96,110,50,0.9)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(f.bx, f.by); ctx.lineTo(f.x, f.y); ctx.stroke();
      ctx.save(); ctx.globalCompositeOperation = 'source-atop'; ctx.translate(f.x + 2.2, f.y + 3.2); ctx.rotate(f.rot); leafPath(ctx, f.L * 1.1); ctx.fillStyle = `rgba(4,16,8,${0.22 + 0.2 * f.depth})`; ctx.fill(); ctx.restore();
      ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.rot);
      const t = clamp(f.depth + (r() - 0.5) * 0.3, 0, 1), m = 0.6 + 0.5 * f.depth, tilt = (r() - 0.5) * 0.5, fold = 0.06 + r() * 0.1, W = f.L * K.wide;
      const g = ctx.createLinearGradient(-W, 0, W, 0);
      g.addColorStop(0, mixc(t, m * (1 - tilt - fold))); g.addColorStop(0.495, mixc(t, m * (1 - fold * 0.4))); g.addColorStop(0.505, mixc(t, m * (1 + fold * 0.4))); g.addColorStop(1, mixc(t, m * (1 + tilt + fold)));
      leafPath(ctx, f.L); ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = 'rgba(12,28,10,0.3)'; ctx.lineWidth = 0.7; ctx.stroke();
      // midribs (every blade), the side veins of a simple leaf, and a compound leaf's rachis
      ctx.strokeStyle = `rgba(176,204,124,${0.2 + f.depth * 0.22})`; ctx.lineWidth = 0.8; ctx.beginPath();
      for (const [x, y, a, l] of parts(f.L)) { ctx.moveTo(x, y); ctx.lineTo(x + Math.sin(a) * l * 0.93, y - Math.cos(a) * l * 0.93); }
      if (K.leaflets) { ctx.moveTo(0, 0); ctx.lineTo(0, -f.L * 0.68); }
      for (let j = 1; j <= K.vein; j++) for (const sd of [-1, 1]) { const y = j / (K.vein + 1); ctx.moveTo(0, -f.L * y); ctx.lineTo(sd * f.L * K.hw(1 - y - 0.1) * 0.85, -f.L * (y + 0.1)); }
      ctx.stroke(); ctx.restore();
      if (nctx) { const ta = r() * TAU, tm = 0.5 * Math.sqrt(r()), tx = Math.cos(ta) * tm, ty = Math.sin(ta) * tm, ax = Math.cos(f.rot), ay = Math.sin(f.rot), fd = 0.16 + r() * 0.14;
        const col = (sg) => `rgb(${clamp(128 + (tx + sg * fd * ax) * 127, 0, 255) | 0},${clamp(128 + (ty + sg * fd * ay) * 127, 0, 255) | 0},${(60 + 195 * f.depth) | 0})`;
        nctx.save(); nctx.translate(f.x, f.y); nctx.rotate(f.rot); const g2 = nctx.createLinearGradient(-W, 0, W, 0); g2.addColorStop(0, col(-1)); g2.addColorStop(0.5, col(-1)); g2.addColorStop(0.5, col(1)); g2.addColorStop(1, col(1));
        leafPath(nctx, f.L); nctx.fillStyle = g2; nctx.fill(); nctx.restore(); }
    }
  }
  /* A SCALE-LEAVED SPRAY (arborvitae, cypress, juniper): a flat fan of branchlets, each clothed in overlapping scales, dividing
   * again and again in one plane and widest beyond its middle. Painted like the flat needle spray: the shoot runs along the
   * card from its base at the left edge; a dark layer, a mid layer and the pale new growth at the branchlet tips. */
  /* SCALE-LEAVED SPRAY (arborvitae, false cypress, cypress, juniper). The foliage of a Thuja is not needles but flattened FANS: a
   * green axis branching alternately, in one plane, into shorter and shorter branchlets — four orders, each a chain of tiny
   * overlapping scale leaves two or three millimetres wide — so densely that a spray reads as a lacy, fern-like plate, narrow at
   * its stalk, widest two-thirds of the way out and rounded at its end. Painted as such: every segment a dark core, a mid-green
   * body and alternate pale scale tips along it, the youngest ends paler and a little yellow; the plate is two-thirds filled,
   * so at a distance the card still reads as a flat green spray and not as a mesh. (Replaces 1.81's sparse lattice; same region.) */
  function paintCedarSpray(ctx, ox, oy, r) {
    const W = 1000, H = 512, cy = oy + H / 2;
    const half = (s) => 238 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(clamp(s, 0, 1), 0.72))), 0.5) * clamp(s * 5, 0.12, 1);
    const inside = (x, y) => x < ox + W - 6 && Math.abs(y - cy) < half((x - ox) / W) + 2;
    const segs = [], GAP = [30, 17, 10, 0], ANG = [0.78, 0.82, 0.86], LEN = [0.52, 0.5, 0.46];
    const add = (x, y, a, L, order) => {
      const pts = [[x, y]], step = 6, n = Math.max(2, Math.round(L / step)); let ang = a;
      for (let i = 1; i <= n; i++) { ang += (r() - 0.5) * 0.06 + (a - ang) * 0.08; const nx = x + Math.cos(ang) * step, ny = y + Math.sin(ang) * step; if (!inside(nx, ny)) break; x = nx; y = ny; pts.push([x, y]); }
      if (pts.length < 2) return; segs.push({ pts, order });
      if (order >= 3) return;
      const len = (pts.length - 1) * step; let side = r() < 0.5 ? 1 : -1;
      for (let d = GAP[order] * (0.4 + 0.6 * r()); d < len - 4; d += GAP[order] * (0.85 + 0.3 * r()), side = -side) {
        const q = pts[Math.min(pts.length - 1, Math.round(d / step))], k = pts[Math.min(pts.length - 1, Math.round(d / step) + 1)], base = Math.atan2(k[1] - q[1], k[0] - q[0]);
        add(q[0], q[1], base + side * ANG[order] * (0.85 + 0.3 * r()), Math.max(10, (len - d) * LEN[order] * (0.8 + 0.4 * r()) + 10), order + 1);
      }
    };
    add(ox + 4, cy, 0, W - 16, 0);
    const Wd = [11, 9, 7.5, 6], dark = ['#0b1c10', '#0e2013', '#0a1a0f'], mid = ['#16321a', '#19381c', '#142f18', '#1d3f20'], pale = ['#34582b', '#3b5f2f', '#426633']; // (1.84: darker: an arborvitae is a dark, dense column)
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    strokeLine(ctx, segs[0].pts.slice(0, 22), '#5a4630', 4.5); // the woody stalk at the base
    for (const pass of [0, 1]) for (const sg of segs) strokeLine(ctx, sg.pts, pass ? mid[(r() * mid.length) | 0] : dark[(r() * dark.length) | 0], pass ? Wd[sg.order] * 0.6 : Wd[sg.order]);
    // the scales: small pale lozenges alternating across every segment, more of them and paler toward the young tips
    for (const sg of segs) {
      const pts = sg.pts, w = Wd[sg.order];
      for (let i = 1; i < pts.length; i++) {
        const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, sd = i % 2 ? 1 : -1, young = i / pts.length;
        ctx.fillStyle = young > 0.75 && sg.order >= 2 ? pale[(r() * pale.length) | 0] : mid[3]; ctx.beginPath();
        ctx.ellipse((x0 + x1) / 2 + nx * sd * w * 0.22, (y0 + y1) / 2 + ny * sd * w * 0.22, w * 0.32, w * 0.16, Math.atan2(dy, dx) + sd * 0.5, 0, TAU); ctx.fill();
      }
      if (sg.order >= 2) { const a = pts[Math.max(0, pts.length - 3)], b = pts[pts.length - 1]; strokeLine(ctx, [a, b], pale[(r() * pale.length) | 0], w * 0.55); }
    }
  }

  /* One single leaf into its cell (LEAF1): the sprite of a scanned or baked leaf where there is one, scaled so that its blade
   * takes the kind's share of the cell; else drawn — the sprays' own outline (LEAF_SPRAYS) for the world kinds, a lobed
   * outline for the maples and an ovate, toothed one for birch. */
  function paintSingleLeaf(ctx, kind, cell, i, r, scan) {
    const [x0, y0, x1, y1] = cell, W = x1 - x0, H = y1 - y0, s = LEAF1[kind].blade, cx = x0 + W / 2, top = y0 + H * LEAF1_TOP, Lb = H * s;
    ctx.save(); ctx.beginPath(); ctx.rect(x0 + 1, y0 + 1, W - 2, H - 2); ctx.clip();
    if (scan && scan.leaves.length) {
      const q = scan.leaves[i % scan.leaves.length], Hs = Lb / scan.blade, Ws = Hs * q.w / q.h, sh = q.shades[q.shades.length - 1 - (i % 2)];
      ctx.drawImage(sh, cx - Ws / 2, top, Ws, Hs); ctx.restore(); return;
    }
    const K = LEAF_SPRAYS[kind], cA = K ? K.cA : [44, 84, 30], cB = K ? K.cB : [92, 132, 46], m = 0.86 + 0.14 * r();
    const col = (t) => `rgb(${(cA[0] + (cB[0] - cA[0]) * t) * m | 0},${(cA[1] + (cB[1] - cA[1]) * t) * m | 0},${(cA[2] + (cB[2] - cA[2]) * t) * m | 0})`;
    ctx.translate(cx, top + Lb); // the blade's base; its tip is Lb above
    ctx.strokeStyle = 'rgb(96,110,50)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, H - H * LEAF1_TOP - Lb); ctx.stroke();
    const blade = (L, hw) => { const N = 44; ctx.moveTo(0, -L); for (let k = 1; k <= N; k++) { const t = k / N; ctx.lineTo(hw(t) * L, -(1 - t) * L); } for (let k = N - 1; k >= 0; k--) { const t = k / N; ctx.lineTo(-hw(t) * L, -(1 - t) * L); } ctx.closePath(); };
    const parts = [];
    if (K && K.leaflets) { parts.push([0, -Lb * 0.66, 0, Lb * 0.36]); for (let k = 0; k < K.leaflets; k++) { const y = -Lb * (0.12 + 0.56 * k / (K.leaflets - 0.4)), l = Lb * (0.27 + 0.07 * Math.sin(Math.PI * (k + 0.6) / K.leaflets)); parts.push([0, y, 1.0, l], [0, y, -1.0, l]); } }
    else if (K && K.fingers) for (let k = 0; k < K.fingers; k++) { const a = (k / (K.fingers - 1) - 0.5) * 3.7; parts.push([0, 0, a, Lb * (0.62 + 0.38 * Math.cos(a * 0.55))]); }
    const g = ctx.createLinearGradient(-W / 2, 0, W / 2, 0); g.addColorStop(0, col(0.35)); g.addColorStop(0.49, col(0.7)); g.addColorStop(0.51, col(0.95)); g.addColorStop(1, col(0.6));
    ctx.fillStyle = g; ctx.beginPath();
    if (parts.length) for (const [x, y, a, l] of parts) { const ca = Math.cos(a), sa = Math.sin(a); ctx.save(); ctx.transform(ca, sa, -sa, ca, x, y); blade(l, K.hw); ctx.restore(); }
    else if (K) blade(Lb, K.hw);
    else if (kind === 'birch') blade(Lb, (t) => 0.34 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.62)), 0.9) * (0.4 + 0.6 * smoothstep(0, 0.32, t)) * (1 + 0.07 * tri(18 * t)));
    else { // a maple: lobes set round the stalk's end (five on a sugar maple, three and two small on a red)
      const lobes = kind === 'redmaple' ? [[0, 1.0, 0.36], [0.845, 0.95, 0.33], [-0.845, 0.95, 0.33], [1.47, 0.61, 0.3], [-1.47, 0.61, 0.3]] : [[0, 1.0, 0.42], [0.91, 1.0, 0.40], [-0.91, 1.0, 0.40], [1.6, 0.64, 0.36], [-1.6, 0.64, 0.36]], L = Lb * 0.92;
      ctx.translate(0, -Lb * 0.08);
      for (let k = 0; k <= 96; k++) { const phi = -Math.PI + k / 96 * TAU; let rr = 0.14; for (const [c, h, w] of lobes) rr = Math.max(rr, h * Math.exp(-Math.pow(Math.abs((phi - c) / w), 2.2))); rr = Math.max(rr, 0.5 * smoothstep(2.5, 1.6, Math.abs(phi))) * (1 + 0.06 * Math.abs(Math.sin(phi * 18))); const x = Math.sin(phi) * rr * L, y = -Math.cos(phi) * rr * L; k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.closePath();
    }
    ctx.fill(); ctx.strokeStyle = 'rgba(190,214,136,0.45)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -Lb * 0.92); ctx.stroke();
    ctx.restore();
  }

  /* Paint the whole atlas. `canvasFactory(w, h)` returns a canvas (document or OffscreenCanvas). `scans` (optional) holds
   * prepared leaf pictures by spray — { maple, redmaple, birch } scanned (prepareScans) and the world sprays' baked leaves
   * (loadLeafArt: oak, ash, elm …); a spray without them is drawn.
   * `pictures` (optional) holds conifer pictures read from CONIFER_PICTURES' files: { rspruce: [{ img, depth }, …], … }, in
   * the order of the species' regions; a picture that is missing is painted. */
  function buildAtlas(canvasFactory, scans, pictures) {
    scans = scans || {}; pictures = pictures || {};
    const cv = canvasFactory ? canvasFactory(ATLAS_W, ATLAS_H) : (() => { const c = document.createElement('canvas'); c.width = ATLAS_W; c.height = ATLAS_H; return c; })();
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    // A second canvas for what the colour cannot say: the tilt of each painted leaf (see RELIEF below).
    const ncv = canvasFactory ? canvasFactory(ATLAS_W, ATLAS_H) : (() => { const c = document.createElement('canvas'); c.width = ATLAS_W; c.height = ATLAS_H; return c; })(), nctx = ncv.getContext('2d', { willReadFrequently: true });
    const r = rng(9157);
    const clip = (p, inset, fn) => { for (const c of [ctx, nctx]) { c.save(); c.beginPath(); c.rect(p[0] + inset, p[1] + inset, p[2] - p[0] - 2 * inset, p[3] - p[1] - 2 * inset); c.clip(); } fn(); ctx.restore(); nctx.restore(); };
    clip([0, 0, 1024, 512], 6, () => paintSpruceSpray(ctx, r));
    PX.maple.forEach((p) => clip(p, 6, () => paintMapleCluster(ctx, p[0], p[1], r, undefined, nctx, scans.maple)));
    PX.redmaple.forEach((p) => clip(p, 6, () => paintMapleCluster(ctx, p[0], p[1], r, 'red', nctx, scans.redmaple)));
    PX.birch.forEach((p) => clip(p, 6, () => paintMapleCluster(ctx, p[0], p[1], r, 'birch', nctx, scans.birch)));
    PX.fern.forEach((p, i) => clip(p, 4, () => paintFern(ctx, p[0], p[1], r, i === 1)));
    PX.forb.forEach((p, i) => clip(p, 4, () => paintForb(ctx, p[0], p[1], r, ['flower', 'leaf', 'flower', 'berry'][i])));
    clip(PX.shrub, 6, () => paintShrubCluster(ctx, PX.shrub[0], PX.shrub[1], r));
    const rf = rng(5531); clip(PX.flat, 6, () => paintFlatSpray(ctx, PX.flat[0], PX.flat[1], rf));
    // The world species' sprays, each from its own seed: the draws above are not disturbed, so the earlier pictures are unchanged.
    for (const [k, seed] of [['oak', 8111], ['redoak', 8219], ['ash', 8311], ['willow', 8419], ['round', 8521], ['palmate', 8623], ['elm', 8807], ['magnolia', 8923], ['tulip', 9029], ['ginkgo', 9133]]) PX[k].forEach((p, i) => { const rt = rng(seed + i * 101); clip(p, 6, () => paintLeafSpray(ctx, p[0], p[1], rt, k, nctx, scans[k])); });
    { const rt = rng(8731); clip(PX.cedar, 6, () => paintCedarSpray(ctx, PX.cedar[0], PX.cedar[1], rt)); }
    // 1.85: the same spray again, smaller, for the glaucous scale-leaved (bloomed below with the others)
    { const rt = rng(8731), g = PX.gcedar, k = (g[2] - g[0]) / (PX.cedar[2] - PX.cedar[0]); clip(g, 3, () => { ctx.translate(g[0], g[1]); ctx.scale(k, k); paintCedarSpray(ctx, 0, 0, rt); }); }
    // The single leaves (LEAF1), from their own seed: the draws above are not disturbed.
    { const rt = rng(9311); for (const k in PX1) PX1[k].forEach((cell, i) => paintSingleLeaf(ctx, k, cell, i, rt, scans[k])); }
    // Conifer pictures: from a file where one was read (its depth map drawn alongside), else painted.
    let dctx = null; const toned = [];
    const picture = (k, i, p) => {
      const q = pictures[k] && pictures[k][i]; if (!q || !q.img) return false;
      ctx.drawImage(q.img, p[0], p[1], p[2] - p[0], p[3] - p[1]); toned.push([p, CONIFER_PICTURES[k].tone]);
      if (q.depth) {
        if (!dctx) { const dc = canvasFactory ? canvasFactory(ATLAS_W, ATLAS_H) : (() => { const c = document.createElement('canvas'); c.width = ATLAS_W; c.height = ATLAS_H; return c; })(); dctx = dc.getContext('2d', { willReadFrequently: true }); }
        dctx.drawImage(q.depth, p[0], p[1], p[2] - p[0], p[3] - p[1]);
      }
      return true;
    };
    for (const [k, seed] of [['rpine', 6211], ['wpine', 6323], ['jpine', 6437]]) PX[k].forEach((p, i) => { const rt = rng(seed + i * 101); if (!picture(k, i, p)) clip(p, 2, () => paintPineTuft(ctx, p[0], p[1], p[2] - p[0], p[3] - p[1], rt, PINE_TUFTS[k], i)); });
    for (const [k, seed] of [['rspruce', 7121], ['wspruce', 7243], ['bspruce', 7369], ['bfir', 7489], ['hemlock', 7537], ['tamarack', 7621], ['gspruce', 7717], ['gfir', 7489]]) PX[k].forEach((p, i) => { const rt = rng(seed + i * 101); if (!picture(k, i, p)) clip(p, 1, () => paintShootSystem(ctx, p[0], p[1], p[2] - p[0], p[3] - p[1], rt, SHOOT_SPRAYS[k], i)); });
    // The needle brushes (1.84), each from its own seed: the side view and the end view of one model.
    for (const [k, seed] of [['pinelong', 6911], ['pineshort', 6923], ['pinesoft', 6937]]) PX[k].forEach((p, i) => { const rt = rng(seed); clip(p, 1, () => paintNeedleBrush(ctx, p[0], p[1], p[2] - p[0], p[3] - p[1], rt, NEEDLE_BRUSHES[k], i ? 'end' : 'side')); });
    const img = ctx.getImageData(0, 0, ATLAS_W, ATLAS_H), d = img.data;
    for (const [p, t] of toned) for (let y = p[1]; y < p[3]; y++) for (let x = p[0], i = (y * ATLAS_W + x) * 4; x < p[2]; x++, i += 4) { d[i] *= t; d[i + 1] *= t; d[i + 2] *= t; }
    // 1.85: the scale-leaved spray darker and duller (eastern redcedar, the arborvitae: a deep, dull green, nearly black inside).
    { const p = PX.cedar, t = CEDAR_TONE; for (let y = p[1]; y < p[3]; y++) for (let x = p[0], i = (y * ATLAS_W + x) * 4; x < p[2]; x++, i += 4) { const l = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11; for (let c = 0; c < 3; c++) d[i + c] = t.tone * (l + (d[i + c] - l) * t.sat); } }
    // A glaucous picture taken from another species' file: its needles greyed and lightened toward the bloom's silver-blue.
    // (gspruce's painted stand-in is painted pale already; a fir's and the cedar spray take the bloom either way)
    for (const p of PX.gspruce.filter(() => pictures.gspruce && pictures.gspruce.some((q) => q && q.img)).concat(PX.gfir, [PX.gcedar])) {
      const G = GLAUCOUS, tl = G.tint[0] * 0.3 + G.tint[1] * 0.59 + G.tint[2] * 0.11;
      for (let y = p[1]; y < p[3]; y++) for (let x = p[0], i = (y * ATLAS_W + x) * 4; x < p[2]; x++, i += 4) {
        const l = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255, l2 = Math.min(0.92, G.lift + G.gain * l);
        for (let c = 0; c < 3; c++) d[i + c] = clamp(255 * (l2 * G.tint[c] / tl * (1 - G.keep) + (d[i + c] / 255) * (l2 / Math.max(l, 0.02)) * G.keep), 0, 255);
      }
    }
    // The pictures' depth (white = nearest the viewer): it stands for the painted brightness as the relief's height (below).
    const dep = dctx ? dctx.getImageData(0, 0, ATLAS_W, ATLAS_H).data : null;
    // Average opaque colour per region (solid crown mass, distant models), then bleed it
    // into transparent texels so mipmaps don't darken the cut-out edges.
    const rects = { redmaple: PX.redmaple, birch: PX.birch, spruce: [[0, 0, 1024, 512]], maple: PX.maple, fern: PX.fern, forb: PX.forb, shrub: [PX.shrub], flat: [PX.flat], rpine: PX.rpine, wpine: PX.wpine, jpine: PX.jpine, rspruce: PX.rspruce, wspruce: PX.wspruce, bspruce: PX.bspruce, bfir: PX.bfir, hemlock: PX.hemlock, tamarack: PX.tamarack,
      oak: PX.oak, redoak: PX.redoak, ash: PX.ash, willow: PX.willow, round: PX.round, palmate: PX.palmate, cedar: [PX.cedar], elm: PX.elm, magnolia: PX.magnolia, tulip: PX.tulip, ginkgo: PX.ginkgo,
      pinelong: PX.pinelong, pineshort: PX.pineshort, pinesoft: PX.pinesoft, gspruce: PX.gspruce, gfir: PX.gfir, gcedar: [PX.gcedar] };
    for (const k in PX1) rects['leaf1_' + k] = PX1[k];
    const avg = {};
    for (const [name, list] of Object.entries(rects)) {
      const s = [0, 0, 0]; let n = 0;
      for (const p of list) for (let y = p[1]; y < p[3]; y++) for (let x = p[0]; x < p[2]; x++) { const i = (y * ATLAS_W + x) * 4; if (d[i + 3] > 200) { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; n++; } }
      const c = s.map((v) => v / Math.max(1, n));
      for (const p of list) for (let y = p[1]; y < p[3]; y++) for (let x = p[0]; x < p[2]; x++) { const i = (y * ATLAS_W + x) * 4; if (d[i + 3] < 8) { d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 0; } }
      avg[name] = c.map((v) => v / 255);
    }
    /* RELIEF: a second texture read off the painting. The painting is lit from above its own surface — deep leaves and the
     * insides of sprays dark, top leaves and needle tips light — so its (slightly smoothed) brightness serves as a height
     * field, whose slope gives every leaf edge, vein and needle its relief. Broadleaf sprays add each leaf's own painted
     * tilt. RG = the surface's lean off the card, B = how high in the spray a texel lies (deep leaves low). The renderer bends the card's normal by RG, so a
     * flat card catches light leaf by leaf. */
    const nd = nctx.getImageData(0, 0, ATLAS_W, ATLAS_H).data;
    const W = ATLAS_W, H = ATLAS_H, lum = new Float32Array(W * H), hgt = new Float32Array(W * H), relief = new Uint8Array(W * H * 4);
    for (let i = 0, k = 0; k < W * H; i += 4, k++) lum[k] = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const xm = x ? x - 1 : x, xp = x < W - 1 ? x + 1 : x, k = y * W; hgt[k + x] = (lum[k + xm] + 2 * lum[k + x] + lum[k + xp]) * 0.25; }
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) { const ym = y ? y - 1 : y, yp = y < H - 1 ? y + 1 : y; lum[y * W + x] = (hgt[ym * W + x] + 2 * hgt[y * W + x] + hgt[yp * W + x]) * 0.25; }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const k = y * W + x, o = k * 4, opaque = d[o + 3] > 40;
      const gx = opaque ? lum[y * W + Math.min(W - 1, x + 1)] - lum[y * W + Math.max(0, x - 1)] : 0, gy = opaque ? lum[Math.min(H - 1, y + 1) * W + x] - lum[Math.max(0, y - 1) * W + x] : 0;
      const tilt = nd[o + 3] > 128 && opaque;
      relief[o] = clamp((tilt ? nd[o] : 128) - gx * 520, 0, 255); relief[o + 1] = clamp((tilt ? nd[o + 1] : 128) - gy * 520, 0, 255); relief[o + 2] = tilt && nd[o + 2] !== 200 ? nd[o + 2] : dep && dep[o + 3] > 128 && dep[o] > 0 ? 60 + dep[o] * 0.76 : clamp(lum[k] * 2.4, 0, 1) * 255; relief[o + 3] = 255;
    }
    return { width: ATLAS_W, height: ATLAS_H, pixels: new Uint8Array(d.buffer), relief, avg };
  }

  /* THE BARK LAYERS. The renderers draw stems from one texture array, a layer per kind of bark (colour in rgb, relief in alpha;
   * a species names its layer and a tint: `bark.layer`, `bark.tint` in veg/trees.js). Layers 0–6 are the explorer's own
   * (app.js): 0 spruce, 1 maple, 2 dead wood, 3 white birch, 4 smooth (fir), 5 rock, 6 yellow birch — photographs, and the two
   * birches painted. Layers 7 onward are BAKED TILES: textures/bark/<id>.webp with its relief <id>_h.webp, 512 × 512, painted
   * offline by TreeGen Studio's bark painter in a neutral grey (tools/bake-treegen-textures.mjs; MIT, see textures/README.md),
   * so a tile takes a species' colour from its tint: tint = the bark's colour ÷ the tile's `avg`.
   * `fallback`: the layer whose picture stands in when a tile's file cannot be read (brought to the tile's average colour, so
   * the tint still gives the species' colour) — a stem is never drawn from an empty layer. THE ORDER IS THE LAYER NUMBER: add
   * new tiles at the end. test/barktiles.test.js holds this list to the files, the bake's record and every species' layer. */
  const BARK_BASE = ['spruce', 'maple', 'dead', 'birch', 'smooth', 'rock', 'ybirch'];
  const BARK_TILES = [
    { id: 'furrowed', layer: 7, fallback: 1, avg: [0.465, 0.48, 0.493], from: 'English Oak', about: 'deep interlacing furrows: oaks, poplars, basswood, Douglas fir' },
    { id: 'plate', layer: 8, fallback: 0, avg: [0.466, 0.476, 0.486], from: 'Scots Pine', about: 'broad flat plates between cracks: pines, larches, old cherries' },
    { id: 'scaly', layer: 9, fallback: 0, avg: [0.524, 0.547, 0.569], from: 'Norway Spruce', about: 'small round scales: spruces, true cedars' },
    { id: 'smoothbark', layer: 10, fallback: 4, avg: [0.59, 0.615, 0.64], from: 'American Beech', about: 'a thin smooth skin with healed scars: beech, hornbeam, holly' },
    { id: 'lenticel', layer: 11, fallback: 4, avg: [0.542, 0.556, 0.571], from: 'Southern Magnolia', about: 'a smooth skin crossed by lenticels: cherries, aspens, rowans, young maples' },
    { id: 'shaggy', layer: 12, fallback: 1, avg: [0.514, 0.529, 0.542], from: 'Shagbark Hickory', about: 'long plates curling free: hickories, silver maple, white oak' },
    { id: 'fibrous', layer: 13, fallback: 1, avg: [0.524, 0.535, 0.545], from: 'Western Redcedar', about: 'soft stringy strips: redwoods, cypresses, junipers, arborvitae' },
    { id: 'ringed', layer: 14, fallback: 4, avg: [0.546, 0.568, 0.59], from: 'Coconut Palm', about: 'leaf-scar rings: palms' },
    { id: 'mottled', layer: 15, fallback: 4, avg: [0.659, 0.642, 0.641], from: 'American Sycamore', about: 'flaking patches of several ages: planes, sycamore, lacebark pine' },
    { id: 'cork', layer: 16, fallback: 1, avg: [0.425, 0.447, 0.468], from: 'Cork Oak', about: 'thick spongy ridges: cork oak, hackberry, bur oak' },
    { id: 'reticulate', layer: 17, fallback: 1, avg: [0.424, 0.437, 0.449], from: 'White Ash', about: 'a net of ridges crossing in diamonds: ashes, walnuts, elms, red oaks, willows' },
    { id: 'block', layer: 18, fallback: 0, avg: [0.453, 0.468, 0.482], from: 'Black Tupelo', about: 'square blocks: tupelo, persimmon, dogwood, old pines' },
  ];
  for (const t of BARK_TILES) { t.file = 'textures/bark/' + t.id + '.webp'; t.height = 'textures/bark/' + t.id + '_h.webp'; }
  const BARK_LAYERS = BARK_BASE.length + BARK_TILES.length;
  const barkLayerOf = (id) => { const i = BARK_BASE.indexOf(id); if (i >= 0) return i; const t = BARK_TILES.find((q) => q.id === id); return t ? t.layer : -1; };
  /* A baked tile's pixels for a layer of `size`: RGBA, colour from `img`, relief (alpha) from `himg` or else the colour's
   * brightness. `ctx` is a 2D context of a size × size canvas. */
  function barkTilePixels(ctx, size, img, himg) {
    ctx.clearRect(0, 0, size, size); ctx.drawImage(img, 0, 0, size, size); const d = ctx.getImageData(0, 0, size, size).data, out = new Uint8Array(size * size * 4); let h = null;
    if (himg) { ctx.clearRect(0, 0, size, size); ctx.drawImage(himg, 0, 0, size, size); h = ctx.getImageData(0, 0, size, size).data; }
    for (let i = 0; i < d.length; i += 4) { out[i] = d[i]; out[i + 1] = d[i + 1]; out[i + 2] = d[i + 2]; out[i + 3] = h ? h[i] : 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]; }
    return out;
  }
  /* The stand-in for a tile that could not be read: `src` (RGBA, the fallback layer's pixels) copied into `dst`, its colour
   * scaled so its average is the tile's — the species' tints were worked out against that. Relief is kept. Pure. */
  function barkFallbackPixels(src, tile, dst) {
    const n = src.length >> 2, s = [0, 0, 0]; for (let i = 0; i < src.length; i += 4) { s[0] += src[i]; s[1] += src[i + 1]; s[2] += src[i + 2]; }
    const k = s.map((v, c) => tile.avg[c] * 255 / Math.max(1, v / n)); dst = dst || new Uint8Array(src.length);
    for (let i = 0; i < src.length; i += 4) { dst[i] = Math.min(255, src[i] * k[0]); dst[i + 1] = Math.min(255, src[i + 1] * k[1]); dst[i + 2] = Math.min(255, src[i + 2] * k[2]); dst[i + 3] = src[i + 3]; }
    return dst;
  }
  /* Fill layers 7… of a bark array's pixels (`px`: size × size × 4 bytes a layer, layers 0–6 already in place). `imgs` is
   * loadBarkTiles's result, or null to fill every tile from its fallback layer (the painted start-up array). Returns, per
   * tile, whether its own picture was used. */
  function fillBarkTiles(px, size, ctx, imgs) {
    const L = size * size * 4;
    return BARK_TILES.map((t, i) => { const q = imgs && imgs[i]; if (q && q.img) { px.set(barkTilePixels(ctx, size, q.img, q.height), t.layer * L); return true; }
      barkFallbackPixels(px.subarray(t.fallback * L, (t.fallback + 1) * L), t, px.subarray(t.layer * L, (t.layer + 1) * L)); return false; });
  }
  /* Read the tiles: `loadImage(src)` resolves to an image. Resolves to [{ img, height } | null, …] in BARK_TILES' order. */
  function loadBarkTiles(loadImage) {
    const quiet = (src) => loadImage(src).catch(() => null);
    return Promise.all(BARK_TILES.map(async (t) => { const [img, height] = await Promise.all([quiet(t.file), quiet(t.height)]); return img ? { img, height } : null; }));
  }

  return { ATLAS_W, ATLAS_H, PX, REG, LEAF1, PX1, REG1, LEAF1_CELL, leafRegionsFor, SPRAYS, TUFTS, SHOOTS, LEAF_SPRAYS, LEAF_ART, PINE_TUFTS, NEEDLE_BRUSHES, GLAUCOUS, SHOOT_SPRAYS, CONIFER_PICTURES, regionsFor, buildAtlas, loadConiferPictures, loadScans, loadLeafArt, prepareScans,
    BARK_BASE, BARK_TILES, BARK_LAYERS, barkLayerOf, barkTilePixels, barkFallbackPixels, fillBarkTiles, loadBarkTiles };
});
