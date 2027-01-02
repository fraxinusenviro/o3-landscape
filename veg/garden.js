/* Grow the city's own kitchen and ornamental plants in the Vegetation Lab.
 * Use the tree prototype/placement pipeline without adding crops to wild forests. */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./core.js') : root.VegCore, node ? require('../gardens.js') : root.OzoneGardens);
  if (node) module.exports = api; else root.VegGarden = api;
})(typeof self !== 'undefined' ? self : this, function (C, gardens) {
  'use strict';
  const { V, clamp } = C, specimens = {}, presets = {};
  gardens.props({ K: { paint: 1, wood: 2 }, specimens });
  const growth = { sapling: .42, juvenile: .73, mature: 1, senescent: .94 };
  for (const [garden, name, latin, metres] of [
    ['lettuce', 'Lettuce', 'Lactuca sativa', .19],
    ['cabbage', 'Cabbage', 'Brassica oleracea', .28],
    ['carrot', 'Carrot', 'Daucus carota', .34],
    ['leek', 'Leek', 'Allium porrum', .54],
    ['tomato', 'Tomato', 'Solanum lycopersicum', 1.35],
    ['beans', 'Runner beans', 'Phaseolus coccineus', 1.85],
    ['pumpkin', 'Pumpkin', 'Cucurbita pepo', .38],
    ['corn', 'Sweetcorn', 'Zea mays', 1.75],
    ['strawberry', 'Strawberry', 'Fragaria × ananassa', .2],
    ['herbs', 'Kitchen herbs', '', .34],
    ['chard', 'Rainbow chard', 'Beta vulgaris', .38],
    ['beet', 'Beetroot', 'Beta vulgaris', .31],
    ['pepper', 'Sweet pepper', 'Capsicum annuum', .78],
    ['aubergine', 'Aubergine', 'Solanum melongena', .8],
    ['sunflower', 'Sunflower', 'Helianthus annuus', 1.75],
    ['tulip', 'Tulips', 'Tulipa', .55],
    ['poppy', 'Field poppies', 'Papaver rhoeas', .47],
    ['grass', 'Ornamental grass', '', .55],
    ['foxglove', 'Foxglove', 'Digitalis purpurea', 1.1],
    ['lavender', 'Lavender', 'Lavandula', .52],
    ['daisy', 'Daisy', 'Leucanthemum', .39],
    ['rose', 'Bush rose', 'Rosa', .56],
    ['standard', 'Standard rose', 'Rosa', 1.35],
    ['flowering', 'Flowering shrub', '', .69],
    ['bedding', 'Parterre flowers', '', .18],
    ['reeds', 'Pond bulrushes', 'Typha', 1.06],
    ['alpine', 'Alpine rockery flowers', '', .21],
    ['lily', 'Water lily', 'Nymphaea', .09],
    ['fruit', 'Orchard fruit tree', '', 2.5],
    ['topiary', 'Box topiary', 'Buxus', 1.35],
    ['hedge', 'Clipped box hedge', 'Buxus', .7],
  ]) {
    const height = {};
    for (const [stage, factor] of Object.entries(growth)) height[stage] = [.93, 1.07].map(k => k * metres * factor);
    presets['garden_' + garden] = {
      garden, name, latin, height, type: 'garden', group: gardens.CROPS.includes(garden) ? 'crop' : 'ornamental',
      colors: { summer: [[.12,.26,.1], [.27,.38,.16]] }, bark: { color: [.44,.3,.18], layer: -1, tint: [1,1,1] },
      render: { atlas: 'round', wind: [.006,.04,4], trans: .32 },
    };
  }
  const schema = [
    { key: 'heightM', label: 'Height', unit: 'm', min: .03, max: 4, step: .01, group: 'Size' },
    { key: 'spread', label: 'Spread', unit: '×', min: .5, max: 2, step: .05, group: 'Size' },
  ];
  function resolve(id, stage, seed, params = {}) {
    const p = presets[id], [lo, hi] = p.height[stage], h = gardens.hash(seed, 17);
    const P = { ...p, id, stage, seed, h, form: 'forest', heightM: lo + (hi - lo) * h, spread: 1 };
    for (const f of schema) if (Number.isFinite(params?.[f.key])) P[f.key] = clamp(params[f.key], f.min, f.max);
    return P;
  }

  // The garden recipes speak cityworks' face, bar and turned primitives. Here
  // they write the same packed vertex colours as library plants in app.js.
  function meshFor(P, detail) {
    const mesh = new C.MeshBuilder();
    const scaled = ([x,y,z]) => [x * P.spread, y, z * P.spread];
    function face(points, colour, skin, info, out) {
      const pts = points.map(scaled), a = pts[0];
      let [r,g,b] = colour;
      if (P.stage === 'senescent' && g > r && g > b) { r += .45 * g; g *= .84; }
      const part = C.PART.RGB + .05 + .9 * clamp(b, 0, 1);
      for (let i = 1; i < pts.length - 1; i++) {
        const u = pts[i], v = pts[i+1], cross = V.cross(V.sub(u,a), V.sub(v,a));
        if (V.len(cross) < 1e-10) continue;
        const flip = out && V.dot(cross, out) < 0, n = V.norm(flip ? V.mul(cross,-1) : cross);
        for (const p of flip ? [a,v,u] : [a,u,v]) mesh.vert(p,n,clamp(r,0,1),clamp(g,0,1),part,.92);
      }
    }
    function bar(a,b,width,c) {
      const axis = V.norm(V.sub(b,a)), u = V.perp(axis), v = V.cross(axis,u);
      if (detail === -2) {
        for (const axis of [u,v]) {
          const d = V.mul(axis,width*.6);
          face([V.sub(a,d),V.add(a,d),V.add(b,d),V.sub(b,d)],c);
        }
        return;
      }
      const offsets = [u,v,V.mul(u,-1),V.mul(v,-1)].map(d => V.mul(d,width * .7));
      offsets.forEach((p,i) => {
        const q = offsets[(i+1)%4];
        face([V.add(a,p), V.add(a,q), V.add(b,q), V.add(b,p)], c);
      });
      face(offsets.map(d => V.add(b,d)), c);
    }
    function turned(x,z,rings,sides,c,skin,info,cap = true) {
      const count = Math.max(3, sides + detail * 2);
      let prev;
      rings.forEach(([r,y],j) => {
        const ring = Array.from({length:count}, (_,i) => {
          const a = 2 * Math.PI * i / count;
          return [x+r*Math.cos(a), y, z+r*Math.sin(a)];
        });
        if (prev) for (let i = 0; i < count; i++) {
          const k = (i+1)%count;
          face([prev[i],ring[i],ring[k],prev[k]], Array.isArray(c[0]) ? c[j-1] : c);
        }
        prev = ring;
      });
      if (cap) face(prev.reverse(), Array.isArray(c[0]) ? c[c.length-1] : c);
    }
    specimens[P.garden]({ detail, drop: () => 0, face, bar, turned }, 0,0,0,P.h);
    return mesh.array();
  }
  function generate(P, opts) {
    const lods = [0,-1,-2].map(d => meshFor(P,d)), hero = opts.detail === 'hero' && meshFor(P,1);
    const { min, max } = C.measure(lods[0]), base = Math.max(0,min[1]), height = max[1]-base;
    for (const arr of hero ? [...lods,hero] : lods) for (let o = 0; o < arr.length; o += C.FLOATS) {
      arr[o] /= height;
      arr[o+1] = (arr[o+1]-base) / height;
      arr[o+2] /= height;
    }
    const spreadM = Math.max(max[0]-min[0],max[2]-min[2]) * P.heightM / height;
    return {
      kind: 'tree', species: P.id, params: P, lods, triangles: lods.map(a => a.length / 30),
      ...(hero ? { hero, heroTriangles: hero.length / 30 } : {}),
      stats: { heightM: P.heightM, spreadM, crownWidthM: spreadM, stage: P.stage, form: P.form },
    };
  }
  return { presets, schema, resolve, generate };
});
