'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Planet = require('../planet');

test('globe shoreline follows the lake outline between vertices despite a steep depth change', () => {
  const world = Planet.make({seed: 580042, radius: 10000, sea: -0.6});
  world.enableWater();
  const face = 3, level = 7, ix = 100, iy = 104, n = 48, width = n + 3;
  const size = 2 / (1 << level), res = Planet.tileEdge(world.R, level) / n;
  const {data} = Planet.buildTile(world, face, level, ix, iy, n);
  const depth = new Float32Array(data), bytes = new Uint8Array(data), stride = Planet.VERT_BYTES / 4;
  const direction = [0, 0, 0], water = [0, 0, 0, 0];
  let edges = 0, contourError = 0, depthError = 0;

  for (let y = 1; y <= n; y++) for (let x = 1; x <= n; x++) {
    for (const [dx, dy] of [[1, 0], [0, 1]]) {
      const a = y * width + x, b = a + dx + dy * width;
      const wetA = (bytes[a * Planet.VERT_BYTES + 19] & 7);
      const wetB = (bytes[b * Planet.VERT_BYTES + 19] & 7);
      if (!((wetA === 2 && wetB === 0) || (wetA === 0 && wetB === 2))) continue;
      let low = 0, high = 1;
      for (let i = 0; i < 14; i++) {
        const t = (low + high) / 2;
        const u = -1 + (ix + (x - 1 + dx * t) / n) * size;
        const v = -1 + (iy + (y - 1 + dy * t) / n) * size;
        Planet.faceDir(face, u, v, direction);
        if ((world.water(...direction, res, water) === 2) === (wetA === 2)) low = t;
        else high = t;
      }
      const actual = (low + high) / 2;
      const zero = field => depth[a * stride + field] / (depth[a * stride + field] - depth[b * stride + field]);
      assert.equal(depth[a * stride + 12] > 0, wetA === 2);
      assert.equal(depth[b * stride + 12] > 0, wetB === 2);
      contourError += Math.abs(zero(12) - actual);
      depthError += Math.abs(zero(3) - actual);
      edges++;
    }
  }

  assert.ok(edges >= 50);
  // An edge crossing should agree within a small fraction of one mesh cell.
  assert.ok(contourError / edges < 0.025);
  assert.ok(contourError < depthError / 10);
});
