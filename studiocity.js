/* OZONE — THE CITY'S STREETS IN STUDIO (2.3): asphalt, kerbs, sidewalks and road paint as the City Explorer lays them
 * (islandtravel.js streetChunk), and the street furniture and works of cityworks.js, about the camera in Studio's square. They
 * stand on Studio's own ground, are in the buildings' vertex layout and are drawn by the buildings' program (layers.js
 * drawBuildings), so they take the same photographs, light and shadows. Built a piece a frame, nearest first.
 *   OzoneStudioCity.meshes(camera, whole) → [{ vao, count, road }] to draw now; whole: for the shadow map, builds nothing.
 *   OzoneStudioCity.reset()                → a new terrain, or its ground changed */
/* global S, gl, heightAt */
(function (root) {
  'use strict';
  const SIZE = 64, ST = 13; let state = null;
  const ground = (x, z) => heightAt(Math.max(-S.width / 2, Math.min(S.width / 2, x)), Math.max(-S.depth / 2, Math.min(S.depth / 2, z)));
  function setup() {
    const P = S.proc, g = P && P.town, WK = root.OzoneCityWorks, T = root.IslandTravel, K = root.OzoneBuildings.SKIN; if (!g || !WK || !T) return null;
    const [ox, oz] = P.seaOrigin, half = S.width / 2, plan = WK.plan(g), pieces = new Map(), jobs = [];
    let surface = null; const surf = () => (surface = surface || T.surface(g, P.p));
    const inside = (x, z) => Math.abs(x - ox) < half - 1 && Math.abs(z - oz) < half - 1;
    // Studio's ground under a point of the city, and that of the street (a kerb's height over the ground kept).
    const at = { in: inside, y: (x, z) => ground(x - ox, z - oz), foot: (x, z) => ground(x - ox, z - oz) + (surf().sample(x, z).kerbed ? .15 : .02) };
    const move = (m) => { if (!m || !m.indices.length) return null; for (let i = 0; i < m.verts.length; i += ST) { m.verts[i] -= ox; m.verts[i + 2] -= oz; } return m; };
    function street(ci, cj) {
      const q = surf().streetChunk(ci, cj, SIZE), M = WK.maker(), V = M.V, I = M.I, X0 = ci * SIZE, Z0 = cj * SIZE, A = [.3, .305, .305], y = (x, z, up) => ground(x - ox, z - oz) + up;
      const vert = (x, h, z, n, c, k, i0, i1, i2) => { V.push(x, h, z, n[0], n[1], n[2], c[0], c[1], c[2], 10 + k, i0, i1, i2); return V.length / ST - 1; };
      // The asphalt: a strip along each street, following the ground, wider at its ends to close the junctions.
      for (const r of g.roads) {
        if (r.bridge || !r.paved) continue;
        for (let s = 1; s < r.line.length; s++) {
          const [ax, az] = r.line[s - 1], [bx, bz] = r.line[s], L = Math.hypot(bx - ax, bz - az), h = r.half; if (L < .1 || Math.max(ax, bx) < X0 - h || Math.min(ax, bx) > X0 + SIZE + h || Math.max(az, bz) < Z0 - h || Math.min(az, bz) > Z0 + SIZE + h) continue;
          const dx = (bx - ax) / L, dz = (bz - az) / L, n = Math.max(1, Math.ceil(L / 2.5)), across = 4; let last = null;
          for (let k = 0; k <= n; k++) {
            const x = ax + dx * L * k / n, z = az + dz * L * k / n, mid = last && [x - dx * L / n / 2, z - dz * L / n / 2], row = [];
            for (let e = 0; e <= across; e++) { const o = (e / across * 2 - 1) * h, px = x - dz * o, pz = z + dx * o; row.push([px, y(px, pz, .045), pz, h - Math.abs(o), o]); }
            if (last && mid[0] >= X0 && mid[0] < X0 + SIZE && mid[1] >= Z0 && mid[1] < Z0 + SIZE && inside(...mid)) { const f = (p) => vert(p[0], p[1], p[2], [0, 1, 0], A, K.asphalt, p[3], p[4], h), a = last.map(f), b = row.map(f); for (let e = 0; e < across; e++) I.push(a[e], b[e], b[e + 1], a[e], b[e + 1], a[e + 1]); }
            last = row;
          }
        }
      }
      const tris = (v, st, f) => { for (let i = 0; i + 3 * st <= v.length; i += 3 * st) f(v, i, st); }, P0 = new Map(), dem = (x, z) => surf().sample(x, z).ground;
      const lift = (x, h, z) => { const k = x.toFixed(2) + '/' + z.toFixed(2); if (!P0.has(k)) P0.set(k, y(x, z, 0) - dem(x, z)); return h + P0.get(k); };
      tris(q.slab, T.STRIDE, (v, i, st) => { const p = [0, 1, 2].map((k) => [v[i + k * st], v[i + k * st + 1], v[i + k * st + 2]]); if (!inside(p[0][0], p[0][2])) return; for (const a of p) a[1] = lift(...a) + .02;
        const u = p[1].map((c, k) => c - p[0][k]), w = p[2].map((c, k) => c - p[0][k]); let m = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const l = Math.hypot(...m) || 1; m = m.map((c) => c / l); if (m[1] < 0) m = m.map((c) => -c); const e = Math.max(v[i + 7], v[i + st + 7], v[i + 2 * st + 7]), f = -v[i + 20] - 10, lawn = e > 2.4 && f - Math.floor(f) < .25, col = lawn ? [v[i + 3] * .8, v[i + 4] * .8, v[i + 5] * .8] : [[.6, .59, .555], [.6, .57, .53], [.52, .3, .23], [.55, .55, .54], [.34, .34, .33]][e > .01 && e <= 2.4 ? Math.floor(f + .01) : 0]; // (4.10) its own finish, and the bank of grass behind it
        I.push(...p.map((a) => vert(...a, m, col, lawn ? K.paint : K.concrete, 0, 0, 2))); });
      tris(q.paint, T.PROP_STRIDE, (v, i, st) => { const p = [0, 1, 2].map((k) => { const o = i + k * st; return [v[o], lift(v[o], v[o + 1], v[o + 2]) + .05, v[o + 2]]; }); if (!inside(p[0][0], p[0][2])) return; I.push(...p.map((a) => vert(...a, [0, 1, 0], [v[i + 3], v[i + 4], v[i + 5]], K.paint, 0, 0, 1))); });
      return M.mesh();
    }
    const near = (map, size, reach, key, make) => { for (const id of map) { const [i, j] = id.split('/').map(Number), x = (i + .5) * size - ox, z = (j + .5) * size - oz; if (Math.abs(x) < half + size / 2 && Math.abs(z) < half + size / 2) jobs.push({ id: key + id, x, z, r: size * .71, reach, make: () => make(i, j) }); } };
    const cells = new Set(); for (let i = Math.floor((ox - half) / SIZE); i <= Math.floor((ox + half) / SIZE); i++) for (let j = Math.floor((oz - half) / SIZE); j <= Math.floor((oz + half) / SIZE); j++) cells.add(i + '/' + j);
    near(cells, SIZE, 330, 'r', street); near(plan.byChunk.keys(), WK.CHUNK, 170, 'p', (i, j) => WK.chunk(g, i, j, at)); near(plan.byLine.keys(), WK.LINES, 500, 'l', (i, j) => WK.lines(g, i, j, at));
    plan.sites.forEach((s, k) => { if (inside(s.x, s.z)) { const drop = ground(s.x - ox, s.z - oz); if (Number.isFinite(drop)) jobs.push({ id: 's' + k, x: s.x - ox, z: s.z - oz, r: s.w, reach: 4000, make: () => WK.site(g, k, at) }); } });
    if (plan.towers.some((t) => t.row.some((q) => inside(q.x, q.z)))) jobs.push({ id: 'grid', x: 0, z: 0, r: half * 2, reach: 9e9, make: () => WK.grid(g, { y: (x, z) => (inside(x, z) ? at.y(x, z) : surf().sample(x, z).ground) }) });
    return { proc: P, heights: S.heights, ve: S.ve, jobs, pieces, move };
  }
  function drop() { if (state) for (const m of state.pieces.values()) if (m.vao) { gl.deleteVertexArray(m.vao); gl.deleteBuffer(m.vb); gl.deleteBuffer(m.ib); } state = null; }
  function meshes(cam, whole) {
    if (!S.proc || !S.proc.town) { drop(); return []; }
    if (!state || state.proc !== S.proc || state.heights !== S.heights || state.ve !== S.ve) { drop(); state = setup(); if (!state) return []; }
    const want = []; for (const q of state.jobs) { const d = Math.hypot(q.x - cam.x, q.z - cam.z) - q.r; if (d < q.reach) want.push([d, q]); }
    want.sort((a, b) => a[0] - b[0]); const out = [], t0 = performance.now(); let made = 0;
    for (const [, q] of want) {
      let m = state.pieces.get(q.id);
      if (!m) { if (whole || (made && performance.now() - t0 > 7)) continue; made++; const v = state.move(q.make()); m = { count: 0, road: q.id[0] === 'r', x: q.x, z: q.z, r: q.r }; if (v) { m.count = v.indices.length; m.verts = v.verts; m.indices = v.indices; } state.pieces.set(q.id, m); if (typeof SHADOW !== 'undefined' && !m.road && m.count) SHADOW.soft = true; } // eslint-disable-line no-undef
      if (m.count) out.push(m);
    }
    return out;
  }
  root.OzoneStudioCity = { meshes, reset: drop, get pending() { return state ? state.jobs.length - state.pieces.size : 0; } };
})(window);
