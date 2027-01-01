'use strict';
// The walking figures' reader (figure.js) run outside the page, on the Stormtrooper's file: a skeleton that came with no
// animation, given its clips by tools/pack-walker.py.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const win = {}, ctx = vm.createContext({ window: win, document: { getElementById: () => null }, TextDecoder, console, Float32Array, Uint32Array, Uint16Array, Int32Array, DataView, Math });
vm.runInContext(fs.readFileSync(path.join(__dirname, '../figure.js'), 'utf8'), ctx);
const F = win.OzoneFigure, spec = F.FIGURES.trooper, b = fs.readFileSync(path.join(__dirname, '..', spec.glb)), buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
const lowest = (M) => { let lo = 1e9; for (let k = 0; k < M.nv; k++) lo = Math.min(lo, M.out[k * 8 + 1]); return lo; };
const joint = (M, name) => { const i = M.names.indexOf(name); assert.ok(i >= 0, name); return [M.world[i * 16 + 12], M.world[i * 16 + 13], M.world[i * 16 + 14]]; };

test('the Stormtrooper is on the Figure menu of both views, with a file that is shipped', () => {
  assert.strictEqual(spec.name, 'Stormtrooper'); assert.ok(!spec.hidden && fs.existsSync(path.join(__dirname, '..', spec.glb)));
  assert.ok(fs.readFileSync(path.join(__dirname, '../planetview.js'), 'utf8').includes('F.FIGURES[k].glb && !F.FIGURES[k].hidden'), 'the globe lists every figure the explorer does');
  const json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()); assert.match(json.asset.extras.license, /CC-BY-4\.0/); assert.match(json.asset.extras.author, /Martin Faur/);
});
test('it reads as one skinned body in flat shades, standing 1.83 m on its feet, facing +z with +x its left', async () => {
  const M = await F.parse(spec, buf);
  assert.strictEqual(M.boneNode.length, 152); assert.ok(M.nv > 60000 && M.nv < 80000, 'vertices ' + M.nv); assert.strictEqual(M.triangles, 72859);
  assert.strictEqual(M.ranges.map((r) => r.material).join(), 'visor,black undersuit,grey trim,white armour');
  const lum = M.ranges.map((r) => r.color[0]); assert.ok(lum[0] < 0.12 && lum[1] < 0.12 && lum[2] > 0.15 && lum[2] < 0.4 && lum[3] > 0.5, 'shades ' + lum);
  assert.ok(M.ranges[3].mat[1] > M.ranges[2].mat[1], 'the armour is glossier than the trim');
  assert.ok(Math.abs(M.tall * M.scale - 1.83) < 1e-6);
  F.skin(M, [[M.clips.idle, 0, 1]]); assert.ok(Math.abs(lowest(M) - M.foot) < 1e-6);
  assert.ok(joint(M, 'LeftUpLeg')[0] > joint(M, 'RightUpLeg')[0] && joint(M, 'Head')[1] > joint(M, 'Hips')[1] && joint(M, 'LeftToeBase')[2] > joint(M, 'LeftFoot')[2]);
  const r = M.ranges[0]; let vz = 0; for (let k = r.start; k < r.start + r.count; k++) vz += M.out[M.index[k] * 8 + 2] / r.count; assert.ok(vz > joint(M, 'Head')[2], 'the visor is in front of the head');
  const hl = joint(M, 'LeftHand'), hr = joint(M, 'RightHand'), sh = joint(M, 'LeftArm'); assert.ok(hl[1] < sh[1] - 0.5 * (sh[1] - joint(M, 'Hips')[1]) && Math.abs(hl[0] - hr[0]) < 0.45 * M.tall, 'the arms hang at its sides, not held out as in the file');
});
test('its walk and run step left foot first from their lead, loop, and keep a foot on the ground (the run leaves it)', async () => {
  const M = await F.parse(spec, buf), k = M.scale;
  for (const name of ['walk', 'run']) { const C = M.clips[name]; assert.ok(Math.abs(C.lead - 0.25) < 0.04, name + ' lead ' + C.lead);
    F.skin(M, [[C, C.lead * C.dur, 1]], true); const ahead = (joint(M, 'LeftFoot')[2] - joint(M, 'RightFoot')[2]) * k; assert.ok(ahead > 0.45 && ahead < 1.4, name + ' stride ' + ahead);
    const hand = (joint(M, 'LeftHand')[2] - joint(M, 'RightHand')[2]) * k; assert.ok(hand < -0.15, name + ': the arms swing against the legs ' + hand);
    F.skin(M, [[C, 0, 1]], true); const a = M.world.slice(); F.skin(M, [[C, C.dur, 1]], true); for (let i = 0; i < a.length; i++) assert.ok(Math.abs(a[i] - M.world[i]) < 1e-3 * M.tall, name + ' loops'); }
  let lo = 1e9, hi = -1e9; for (let q = 0; q < 16; q++) { F.skin(M, [[M.clips.walk, q / 16 * M.clips.walk.dur, 1]]); const y = (lowest(M) - M.foot) * k; lo = Math.min(lo, y); hi = Math.max(hi, y); }
  assert.ok(lo > -0.03 && hi < 0.03, 'walking, the lower foot is on the ground: ' + lo + ' to ' + hi);
  F.skin(M, [[M.clips.run, 0.25 * M.clips.run.dur, 1]]); const air = (lowest(M) - M.foot) * k; assert.ok(air > 0.03 && air < 0.2, 'running, both feet are off the ground mid-stride: ' + air);
  // The pace in FIGURES is the ground one turn of this walk covers: twice the reach of a stride.
  F.skin(M, [[M.clips.walk, 0.25 * M.clips.walk.dur, 1]], true); const reach = (joint(M, 'LeftFoot')[2] - joint(M, 'RightFoot')[2]) * k; assert.ok(Math.abs(2 * reach - spec.pace) < 0.15, 'pace ' + spec.pace + ' against ' + 2 * reach);
});

// The figures added from Sketchfab (CC BY 4.0): Obi-Wan (a Biped skeleton given its clips) and K-2SO (no skeleton at all:
// rigged rigidly by tools/rig-rigid.py), and the looser gait figure.js lays over every figure's clips while it moves.
const load = (id) => { const sp = F.FIGURES[id], bb = fs.readFileSync(path.join(__dirname, '..', sp.glb)); return F.parse(sp, bb.buffer.slice(bb.byteOffset, bb.byteOffset + bb.byteLength)); };
for (const [id, name, tall, author] of [['obiwan', 'Obi-Wan', 1.82, /luigielgamerprotasoepiclol/], ['k2so', 'K-2SO', 2.16, /mikmlonek/], ['sahur', 'Tung Tung Tung Sahur', 2.2, /Eks\.Art/], ['hooded', 'Hooded character', 1.8, /Ethan C/],
  ['denim', 'Woman in denim', 1.68, /Grauwolf/], ['man', 'Man in a T-shirt', 1.8, /iDuntthinkso/], ['skeleton', 'Skeleton', 1.75, /Diego Luj/]]) {
  test(name + ' stands at its height on its feet, faces +z, credits its author, and walks and runs left foot first', async () => {
    const sp = F.FIGURES[id], bb = fs.readFileSync(path.join(__dirname, '..', sp.glb)), json = JSON.parse(bb.subarray(20, 20 + bb.readUInt32LE(12)).toString());
    assert.strictEqual(sp.name, name); assert.match(json.asset.extras.license, /CC-BY-4\.0/); assert.match(json.asset.extras.author, author);
    const M = await load(id); assert.ok(Math.abs(M.tall * M.scale - tall) < 1e-6); assert.ok(M.nv < 50000, 'vertices ' + M.nv);
    F.skin(M, [[M.clips.idle, 0, 1]]); assert.ok(Math.abs(lowest(M) - M.foot) < 1e-6);
    assert.ok(joint(M, 'LeftUpLeg')[0] > joint(M, 'RightUpLeg')[0] && joint(M, 'Head')[1] > joint(M, 'Hips')[1] && joint(M, 'LeftToeBase')[2] > joint(M, 'LeftFoot')[2]);
    const hl = joint(M, 'LeftHand'), sh = joint(M, 'LeftArm'); assert.ok(hl[1] < sh[1] - 0.3 * (sh[1] - joint(M, 'Hips')[1]), 'the arms hang');
    assert.ok(Math.abs(M.clips.walk.lead - M.clips.run.lead) < 0.1, 'walk and run step together: ' + M.clips.walk.lead + ', ' + M.clips.run.lead);
  });
}
test('the looser gait swings the arms further and holds them out from the body while walking; standing, it changes nothing', async () => {
  for (const id of ['trooper', 'obiwan', 'k2so', 'sahur', 'hooded', 'denim', 'man', 'skeleton', 'rider']) {
    const M = await load(id), C = M.clips, J = (re) => joint(M, M.names.find((n) => re.test(n)));
    const pose = (amp, ph, loose) => { F.skin(M, [[C.idle, 0, 1 - amp], [C.walk, (ph + C.walk.lead) % 1 * C.walk.dur, amp]], false, null, loose ? { amp, run: 0, idle: C.idle, t: 0 } : null); return { l: J(/^(LeftHand|Hand_L)$/), r: J(/^(RightHand|Hand_R)$/) }; };
    F.skin(M, [[C.idle, 0, 1]]); const H = J(/^Head$/)[1] - J(/^(LeftFoot|Foot_L)$/)[1]; // the skeleton's own units (a skeleton may be drawn at 1/100)
    assert.ok(Math.abs(pose(0, 0, false).l[0] - pose(0, 0, true).l[0]) < 1e-6 * H, id + ': standing is untouched');
    const spreadOf = (loose) => [0, 0.25, 0.5, 0.75].reduce((s, ph) => { const p = pose(1, ph, loose); return s + Math.abs(p.l[0] - p.r[0]) / 4; }, 0) / H;
    const swingOf = (loose) => { const z = [0, 0.25, 0.5, 0.75].map((ph) => pose(1, ph, loose).l[2]); return (Math.max(...z) - Math.min(...z)) / H; };
    assert.ok(spreadOf(true) > spreadOf(false) + 0.04, id + ': hands held further out ' + spreadOf(false).toFixed(3) + ' → ' + spreadOf(true).toFixed(3));
    assert.ok(swingOf(true) > swingOf(false) * 1.1, id + ': the arm swings further ' + swingOf(false).toFixed(3) + ' → ' + swingOf(true).toFixed(3));
  }
});

// Any figure rides the ATV: the Trail rider in its own clip, every other figure seated from its idle pose (figure.js ride).
test('every figure sits on the ATV: pelvis on the saddle, feet on the footboards, hands on the grips', async () => {
  const seat = { hip: [0, 1.145, -0.3], feet: [[0.43, 0.615, -0.045], [-0.43, 0.615, -0.045]], grips: [[0.385, 1.248, 0.205], [-0.385, 1.248, 0.205]], lean: 0.3, turn: [0, 0, 0, 1] };
  const drive = fs.readFileSync(path.join(__dirname, '../drive.js'), 'utf8'), globe = fs.readFileSync(path.join(__dirname, '../planetdrive.js'), 'utf8');
  for (const v of [seat.hip, seat.feet[0], seat.grips[0]]) { assert.ok(drive.includes(JSON.stringify(v).replace(/,/g, ', ')), 'drive.js seats on the same ATV: ' + v); assert.ok(globe.includes(JSON.stringify(v).replace(/,/g, ', ')), 'the globe seats on the same ATV: ' + v); }
  for (const id of ['rider', 'trooper', 'obiwan', 'k2so', 'sahur', 'hooded', 'denim', 'man', 'skeleton']) {
    const M = await load(id), r = F.ride(M, 0, seat); assert.ok(r, id + ' can be seated');
    const at = (re) => { const i = M.names.findIndex((n) => re.test(n)); assert.ok(i >= 0, id + ' ' + re); return [0, 1, 2].map((c) => r.off[c] + r.k * M.world[i * 16 + 12 + c]); }, near = (a, b, tol, what) => assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < tol, id + ': ' + what + ' ' + a.map((x) => x.toFixed(3)) + ' vs ' + b);
    near(at(/^(LeftHand|Hand_L)$/), seat.grips[0], 0.01, 'left hand on its grip'); near(at(/^(RightHand|Hand_R)$/), seat.grips[1], 0.01, 'right hand on its grip');
    // Tung Tung Tung Sahur's legs are short for its 2.2 m (a log on two sticks): seated, its feet reach to within 3 cm of the boards.
    const foot = id === 'sahur' ? 0.03 : 0.01;
    if (id !== 'rider') { near(at(/^Hips$/), seat.hip, 0.01, 'pelvis on the saddle'); near(at(/^LeftFoot$/), seat.feet[0], foot, 'left foot on its board'); near(at(/^RightFoot$/), seat.feet[1], foot, 'right foot on its board');
      assert.ok(at(/^Head$/)[1] > seat.hip[1] + 0.3, id + ': sitting up, head over the saddle'); assert.ok(at(/^(LeftUpLeg)$/)[0] > 0 && at(/^LeftLeg$/)[2] > at(/^LeftUpLeg$/)[2], id + ': the knee is forward of the hip'); }
  }
});

// Tung Tung Tung Sahur came as one fused mesh, beater and all: rigged by tools/rig-rigid.py with the log on one bone, the limbs
// blended at their joints and the beater whole in the right hand.
test('Tung Tung Tung Sahur: its log moves as one piece, its beater stays in its right fist, and its pace is its stride', async () => {
  const M = await load('sahur'), C = M.clips, k = M.scale, sp = F.FIGURES.sahur;
  F.skin(M, [[C.walk, 0.25 * C.walk.dur, 1]], true); const reach = (joint(M, 'LeftFoot')[2] - joint(M, 'RightFoot')[2]) * k; assert.ok(Math.abs(2 * reach - sp.pace) < 0.15, 'pace ' + sp.pace + ' against ' + 2 * reach);
  const b = fs.readFileSync(path.join(__dirname, '..', sp.glb)), json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
  assert.deepStrictEqual(json.animations.map((a) => a.name), ['Idle', 'Walk', 'Run']); assert.ok(json.nodes.some((n) => n.name === 'RightHand'));
  // Rest and mid-stride: every vertex of the log (above the hips, within its radius of the head's upright: the arms hang just
  // outside it) keeps its distance to the head, so the log moves as one piece.
  F.skin(M, [[C.idle, 0, 1]]); const rest = M.out.slice(), h0 = joint(M, 'Head'), hip = joint(M, 'Hips')[1], top = joint(M, 'Head')[1];
  F.skin(M, [[C.walk, 0.4 * C.walk.dur, 1]]); const h1 = joint(M, 'Head');
  let n = 0, worst = 0; for (let v = 0; v < M.nv; v++) { const y = rest[v * 8 + 1], x = rest[v * 8]; if (y < hip + 0.25 * (top - hip) || Math.hypot(x - h0[0], rest[v * 8 + 2] - h0[2]) > 0.11 * M.tall) continue; n++;
    const d0 = Math.hypot(rest[v * 8] - h0[0], y - h0[1], rest[v * 8 + 2] - h0[2]), d1 = Math.hypot(M.out[v * 8] - h1[0], M.out[v * 8 + 1] - h1[1], M.out[v * 8 + 2] - h1[2]); worst = Math.max(worst, Math.abs(d1 - d0)); }
  assert.ok(n > 3000 && worst < 1e-3 * M.tall, 'the log is rigid: ' + n + ' vertices, worst ' + worst);
  // The beater's club, the lowest point ahead of the feet at rest, keeps its distance to the right hand as the arm swings.
  F.skin(M, [[C.idle, 0, 1]]); const r0 = joint(M, 'RightHand'); let club = -1; for (let v = 0; v < M.nv; v++) if (M.out[v * 8 + 2] > joint(M, 'RightToeBase')[2] + 0.1 * M.tall && (club < 0 || M.out[v * 8 + 2] > M.out[club * 8 + 2])) club = v;
  assert.ok(club >= 0 && M.out[club * 8] < 0, 'the club is ahead, on the right');
  const dist = (h) => Math.hypot(M.out[club * 8] - h[0], M.out[club * 8 + 1] - h[1], M.out[club * 8 + 2] - h[2]), d0 = dist(r0);
  for (const ph of [0.1, 0.35, 0.6, 0.85]) { F.skin(M, [[C.walk, ph * C.walk.dur, 1]]); assert.ok(Math.abs(dist(joint(M, 'RightHand')) - d0) < 1e-3 * M.tall, 'the beater stays in the fist at ' + ph); }
});

test('shared walking pose plants the lower shoe and running retains an airborne interval', async () => {
  const rider = F.FIGURES.rider, bytes = fs.readFileSync(path.join(__dirname,'..',rider.glb));
  const M = await F.parse(rider,bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
  for (const run of [0,1]) {
    const heights = [];
    for (let i=0;i<12;i++) {
      const sole = F.poseGait(M,{phase:i/12,amp:1,run,idleT:0});
      heights.push((lowest(M)-sole)*M.scale);
    }
    assert.ok(Math.min(...heights) >= 0 && Math.min(...heights) < .005);
    if (run) assert.ok(Math.max(...heights) > .02);
    else assert.equal(Math.max(...heights),0);
  }
});

// Three that came unrigged (4.11.0). The woman's file holds her in mid-stride, one foot ahead and a heel raised: pack-walker.py
// --stand stands her up first. The skeleton's bones each go whole to one joint.
test('the woman in denim stands with her feet side by side and both on the ground, and her pace is her stride', async () => {
  const M = await load('denim'), C = M.clips, k = M.scale, sp = F.FIGURES.denim;
  F.skin(M, [[C.idle, 0, 1]]); const l = joint(M, 'LeftFoot'), r = joint(M, 'RightFoot'), lt = joint(M, 'LeftToeBase'), rt = joint(M, 'RightToeBase');
  assert.ok(Math.abs(l[2] - r[2]) * k < 0.03 && (l[0] - r[0]) * k > 0.1, 'feet side by side: ' + [l, r]); assert.ok(Math.abs(l[1] - r[1]) * k < 0.02 && Math.abs(lt[1] - rt[1]) * k < 0.02, 'both feet flat');
  assert.ok(Math.abs(joint(M, 'LeftLeg')[2] - joint(M, 'RightLeg')[2]) * k < 0.03, 'knees side by side');
  F.skin(M, [[C.walk, 0.25 * C.walk.dur, 1]], true); const reach = (joint(M, 'LeftFoot')[2] - joint(M, 'RightFoot')[2]) * k; assert.ok(Math.abs(2 * reach - sp.pace) < 0.15, 'pace ' + sp.pace + ' against ' + 2 * reach);
});
test('the three walk with the lower foot on the ground, and the skeleton bends only at its joints', async () => {
  for (const id of ['denim', 'man', 'skeleton']) { const M = await load(id), k = M.scale; let lo = 1e9, hi = -1e9;
    for (let q = 0; q < 16; q++) { F.skin(M, [[M.clips.walk, q / 16 * M.clips.walk.dur, 1]]); const y = (lowest(M) - M.foot) * k; lo = Math.min(lo, y); hi = Math.max(hi, y); }
    assert.ok(lo > -0.04 && hi < 0.04, id + ': walking, the lower foot is on the ground: ' + lo + ' to ' + hi); }
  const M = await load('skeleton'); let whole = 0; for (let v = 0; v < M.nv; v++) if (M.weight[v * 4] > 0.999) whole++;
  assert.strictEqual(whole, M.nv, 'every vertex of the skeleton follows one joint'); assert.strictEqual(M.ranges.length, 1);
});
