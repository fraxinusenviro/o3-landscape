'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const R = require('../games/zombieridge/rig.js');
const b = fs.readFileSync(path.join(__dirname, '../games/zombieridge/zombie.glb')), rig = R.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
test('the shipped zombie reads as one skinned mesh: joints, weights, materials, clips', () => {
  assert.strictEqual(rig.joints.length, 23); assert.strictEqual(rig.count, 4846); assert.strictEqual(rig.indices.length, 8222 * 3);
  assert.ok(rig.height > 1.7 && rig.height < 1.9, 'height ' + rig.height); assert.strictEqual(rig.joints[0].parent, -1);
  for (const i of rig.order) assert.ok(rig.joints[i].parent < 0 || rig.order.indexOf(rig.joints[i].parent) < rig.order.indexOf(i), 'parents first');
  for (let v = 0; v < rig.count; v++) { let s = 0; for (let c = 0; c < 4; c++) { s += rig.weights[v * 4 + c]; assert.ok(rig.jointIndex[v * 4 + c] < 23); } assert.ok(Math.abs(s - 1) < 1e-4); }
  assert.ok(Math.max(...rig.indices) < rig.count); assert.strictEqual(rig.materials.length, 10); assert.ok(rig.materials.includes('eye') && rig.materials.includes('skin')); assert.strictEqual(rig.images.length, 10);
  for (const n of ['Idle', 'Shamble', 'Walk', 'Run', 'Attack', 'HitReaction', 'Death']) assert.ok(rig.clips[n] && rig.clips[n].duration > 0.5, n);
});
test('the rest pose leaves the mesh where it was made; a clip moves it, loops, and holds at its end', () => {
  const out = new Float32Array(23 * 16), rest = R.pose(rig, 'nothing', 0, true, out).slice();
  for (let v = 0; v < rig.count; v += 97) { const p = R.skinned(rig, rest, v); for (let c = 0; c < 3; c++) assert.ok(Math.abs(p[c] - rig.positions[v * 3 + c]) < 1e-4, 'vertex ' + v); }
  const a = R.pose(rig, 'Walk', 0.3, true, new Float32Array(23 * 16)), d = rig.clips.Walk.duration; let moved = 0; for (let v = 0; v < rig.count; v += 53) { const p = R.skinned(rig, a, v); moved = Math.max(moved, Math.hypot(p[0] - rig.positions[v * 3], p[1] - rig.positions[v * 3 + 1], p[2] - rig.positions[v * 3 + 2])); assert.ok(p.every(Number.isFinite)); }
  assert.ok(moved > 0.05 && moved < 1.5, 'walk moves the limbs: ' + moved);
  const l0 = R.pose(rig, 'Walk', 0.3, true, new Float32Array(23 * 16)), l1 = R.pose(rig, 'Walk', 0.3 + d * 3, true, new Float32Array(23 * 16)); for (let i = 0; i < l0.length; i++) assert.ok(Math.abs(l0[i] - l1[i]) < 1e-3, 'loops');
  const e0 = R.pose(rig, 'Death', 99, false, new Float32Array(23 * 16)), e1 = R.pose(rig, 'Death', rig.clips.Death.duration, false, new Float32Array(23 * 16)); for (let i = 0; i < e0.length; i++) assert.ok(Math.abs(e0[i] - e1[i]) < 1e-6, 'holds');
  // dead: the head ends near the ground
  const head = rig.joints.findIndex((j) => j.name === 'Head'); let top = -Infinity; for (let v = 0; v < rig.count; v++) if (rig.jointIndex[v * 4] === head && rig.weights[v * 4] > 0.9) top = Math.max(top, R.skinned(rig, e0, v)[1]); assert.ok(top < 0.9, 'fallen: head at ' + top);
});
