/* OZONE — the walking figure from a model file (classic script after app.js; shares the explorer's globals).
 *
 * The explorer's own walking figure (the field surveyor, drawAvatar in app.js) is modelled and posed in code. This draws a
 * RIGGED CHARACTER in its place: a glTF binary with a skeleton, a skin and animation clips (figures/, packed by
 * tools/pack-figure.py), chosen under "Figure" in the Move tab.
 *
 *  THE SKELETON  The file's nodes are a tree of joints. Each frame the clips are sampled into a pose (a translation, rotation
 *                and scale per node), the tree is multiplied out, and every vertex is moved by the joints it is weighted to
 *                (up to four). The skinning is done here on the processor, into the one vertex buffer the model shader draws,
 *                so the figure is lit, fogged and shaded like everything else, with no second shader.
 *  THE CLIPS     Idle, walk and run, blended by what the walker is doing: idle when standing; walk and run by the travel
 *                speed. Walk and run are driven by the distance covered (the same stride the surveyor uses), not by the clock,
 *                so the feet keep pace with the ground at any speed and stop when you stop; the two are lined up to step
 *                on the same foot, so a blend of them is still a gait.
 *  THE COLOURS   One flat colour per material: its colour, or for a textured material the mean of its texture (the Trail
 *                rider's are fine fabric and scuff grain, not painted detail).
 *  RIDING        The walking figure rides the ATV (drive.js, and the globe's): the Trail rider in its ATV_Ride clip, posed in
 *                the ATV's own coordinates; any other figure seated from its idle pose (seatPose). Each arm is bent by
 *                two-bone IK so that the hands stay on the grips as the handlebars turn, and a seated figure's feet are
 *                reached down to the footboards the same way.
 *
 * The figure stands on the terrain under the walker and faces the way it walks. The Trail rider is the figure; the surveyor,
 * modelled in code, is drawn while its file is read, or if it cannot be. */
(function () {
  // name · file · height (m, the model is scaled to it; `native`, it is drawn at its own size) · clips (the file's clip names;
  // the part after any "|"). `hidden` keeps one out of the Figure menu: the surveyor, drawn until the Trail rider is ready.
  // The Trail rider is the reduced-detail version of its file (42,000 vertices): it is skinned here, every frame, on the processor.
  const FIGURES = {
    rider: { name: 'Trail rider', glb: 'figures/trail_rider.glb', native: true, clips: { idle: 'Idle', walk: 'Walk', run: 'Run', ride: 'ATV_Ride' } },
    // A carved wooden log with a beater (CC BY 4.0, Eks.Art: see README). Its file was one fused mesh with no skeleton:
    // tools/rig-rigid.py gave it one from tools/rigs/tung_sahur.json (the log one rigid bone, the limbs blended at their joints,
    // the beater held whole in the right hand), then pack-walker.py its Idle, Walk and Run. `pace`: the ground one turn of its
    // walk covers at the size it is drawn (m); planetview.js keeps its feet to that.
    sahur: { name: 'Tung Tung Tung Sahur', glb: 'figures/tung_sahur.glb', height: 2.2, pace: 1.08, clips: { idle: 'Idle', walk: 'Walk', run: 'Run' } },
    // A trooper in white armour (CC BY 4.0, Martin Fauré: see README). Its file came with a skeleton and no clips: tools/pack-walker.py
    // made its Idle, Walk and Run in code and sorted its triangles into four flat shades. 70,000 vertices, 152 joints.
    trooper: { name: 'Stormtrooper', glb: 'figures/stormtrooper.glb', height: 1.83, pace: 1.31, clips: { idle: 'Idle', walk: 'Walk', run: 'Run' } },
    // A Jedi in robes (CC BY 4.0, luigielgamerprotasoepiclol: see README and About ▸ Model credits). A 3ds Max Biped skeleton
    // with no clips: tools/pack-walker.py read its joints under Mixamo names, made its Idle, Walk and Run, and sorted it into
    // eight shades by colour. 7,400 vertices, 91 joints.
    obiwan: { name: 'Obi-Wan', glb: 'figures/obi_wan.glb', height: 1.82, pace: 1.43, clips: { idle: 'Idle', walk: 'Walk', run: 'Run' } },
    // A security droid (CC BY 4.0, mikmlonek). Its file had no skeleton at all: tools/rig-rigid.py gave it one from
    // tools/rigs/k2so.json, each piece of it moving with one joint, as a machine's parts do; then pack-walker.py as above.
    k2so: { name: 'K-2SO', glb: 'figures/k2so.glb', height: 2.16, pace: 1.92, clips: { idle: 'Idle', walk: 'Walk', run: 'Run' } },
    // A hooded traveller in a cloak (CC BY 4.0, Ethan Cox: see README). Its file came with a Mixamo skeleton and one baked idle:
    // tools/pack-walker.py wrote its own Idle, Walk and Run in place of it and sorted it into six shades by colour. 10,000 triangles, 42 joints.
    hooded: { name: 'Hooded character', glb: 'figures/hooded.glb', height: 1.8, pace: 1.4, clips: { idle: 'Idle', walk: 'Walk', run: 'Run' } },
    // Three that came with no skeleton (all CC BY 4.0: see README and About ▸ Model credits), given one by tools/rig-rigid.py from
    // a joint list in tools/rigs/, then their Idle, Walk and Run by pack-walker.py. A woman in a vest and jeans (Grauwolf), one
    // fused mesh caught in mid-stride: `--stand` straightens her legs and sets her feet down before the gait is laid on.
    denim: { name: 'Woman in denim', glb: 'figures/denim_woman.glb', height: 1.68, pace: 1.32, clips: { idle: 'Idle', walk: 'Walk', run: 'Run' } },
    // A man in a T-shirt, jeans and trainers (iDuntthinkso), in separate pieces with his arms held out.
    man: { name: 'Man in a T-shirt', glb: 'figures/adult_male.glb', height: 1.8, pace: 1.32, clips: { idle: 'Idle', walk: 'Walk', run: 'Run' } },
    // A human skeleton (Diego Luján García): every bone goes whole to one joint, so nothing of it bends but at a joint.
    skeleton: { name: 'Skeleton', glb: 'figures/skeleton.glb', height: 1.75, pace: 1.38, clips: { idle: 'Idle', walk: 'Walk', run: 'Run' } },
    surveyor: { name: 'Field surveyor', hidden: true },
  };
  const FIG = { id: 'surveyor', want: 'rider', models: {}, loading: {} };

  /* ---------------------------------------------------------------- reading the file */
  const TYPES = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, COMPS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
  const GET = { 5120: 'getInt8', 5121: 'getUint8', 5122: 'getInt16', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' }, NORM = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
  function readFile(buf) {
    const dv = new DataView(buf); if (dv.getUint32(0, true) !== 0x46546C67) throw new Error('not a .glb file');
    let off = 12, json = null, bin = null;
    while (off < buf.byteLength) { const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true); if (type === 0x4E4F534A) json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, off + 8, len))); else if (type === 0x004E4942) bin = new DataView(buf, off + 8, len); off += 8 + len; }
    if (!json || !bin) throw new Error('the file has no embedded geometry');
    if ((json.extensionsRequired || []).length) throw new Error('uses ' + json.extensionsRequired.join(', ') + ', which this reader does not decode');
    // An accessor as a Float32Array (normalised integers divided out), or as integers when `ints`.
    const read = (i, ints) => { const a = json.accessors[i], bv = json.bufferViews[a.bufferView], nc = COMPS[a.type], size = TYPES[a.componentType].BYTES_PER_ELEMENT, stride = bv.byteStride || size * nc, base = (bv.byteOffset || 0) + (a.byteOffset || 0);
      const out = new (ints ? Uint32Array : Float32Array)(a.count * nc), get = GET[a.componentType], div = !ints && a.normalized ? NORM[a.componentType] || 1 : 1;
      for (let k = 0; k < a.count; k++) for (let c = 0; c < nc; c++) out[k * nc + c] = bin[get](base + k * stride + c * size, true) / div; return out; };
    return { json, read, bin };
  }
  const srgb = (l) => (l <= 0.0031308 ? l * 12.92 : 1.055 * Math.pow(l, 1 / 2.4) - 0.055);
  // How each material is lit (uMat: specular, gloss, reflectivity, self-lit), by what its name says it is.
  const finish = (name) => (/visor|lens/i.test(name) ? [1.4, 160, 0.85, 0] : /helmet|armou?r/i.test(name) ? [0.9, 70, 0.22, 0] : /skin|face|hand/i.test(name) ? [0.2, 16, 0.02, 0] : /hair|brow|beard/i.test(name) ? [0.25, 22, 0.02, 0] : /metal|gold|steel|buckle/i.test(name) ? [0.8, 50, 0.3, 0] : /boot|shoe|black|leather/i.test(name) ? [0.3, 24, 0.04, 0] : [0.1, 10, 0.02, 0]);

  /** A figure's file read into what is posed and skinned: nothing of it is drawn here, so another view with its own
   *  drawing (planetview.js's globe) reads figures with this too. `index`: its triangles; `out`: 8 floats a vertex
   *  (position, normal, two spare), filled by skin(). */
  async function parseFigure(spec, buf) {
    const { json, read, bin } = readFile(buf), nodes = json.nodes, N = nodes.length;
    // Textured materials: the mean colour of each base-colour image (sRGB, 0–1).
    const means = {};
    for (const m of json.materials || []) { const t = m.pbrMetallicRoughness && m.pbrMetallicRoughness.baseColorTexture; if (!t) continue; const src = json.textures[t.index].source; if (src in means) continue;
      try { const im = json.images[src], bv = json.bufferViews[im.bufferView], bmp = await createImageBitmap(new Blob([new Uint8Array(bin.buffer, bin.byteOffset + (bv.byteOffset || 0), bv.byteLength)], { type: im.mimeType }), { colorSpaceConversion: 'none' });
        const cv = document.createElement('canvas'); cv.width = Math.min(64, bmp.width); cv.height = Math.min(64, bmp.height); const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(bmp, 0, 0, cv.width, cv.height);
        const d = cx.getImageData(0, 0, cv.width, cv.height).data, sum = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) sum[c] += d[i + c]; means[src] = sum.map((v) => v / (d.length / 4) / 255); } catch (e) { means[src] = null; } }
    // The tree: each node's parent, an order with parents first, and its rest pose.
    const parent = new Int32Array(N).fill(-1); nodes.forEach((n, i) => { for (const c of n.children || []) parent[c] = i; });
    const order = [], visit = (i) => { order.push(i); for (const c of nodes[i].children || []) visit(c); }; for (let i = 0; i < N; i++) if (parent[i] < 0) visit(i);
    const rest = { t: new Float32Array(N * 3), r: new Float32Array(N * 4), s: new Float32Array(N * 3) };
    nodes.forEach((n, i) => { if (n.matrix) throw new Error('a node is given as a matrix, which this reader does not animate'); rest.t.set(n.translation || [0, 0, 0], i * 3); rest.r.set(n.rotation || [0, 0, 0, 1], i * 4); rest.s.set(n.scale || [1, 1, 1], i * 3); });
    // The skins: every skinned mesh's joints go into one list of bones (node, inverse bind matrix); meshes that share a skeleton share them.
    const boneNode = [], boneInv = [], seen = {}, skinBase = (json.skins || []).map((sk) => { const same = sk.joints.join() + '|' + sk.inverseBindMatrices; if (same in seen) return seen[same]; const base = seen[same] = boneNode.length, inv = sk.inverseBindMatrices != null ? read(sk.inverseBindMatrices) : null;
      sk.joints.forEach((j, k) => { boneNode.push(j); boneInv.push(inv ? inv.subarray(k * 16, k * 16 + 16) : new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])); }); return base; });
    // The geometry: every skinned triangle mesh, one after another, with a draw range per material.
    const P = [], Nn = [], J = [], Wt = [], idx = [], ranges = []; let nv = 0;
    nodes.forEach((n) => { if (n.mesh == null || n.skin == null) return;
      for (const pr of json.meshes[n.mesh].primitives) { if ((pr.mode != null && pr.mode !== 4) || pr.attributes.JOINTS_0 == null) continue;
        const p = read(pr.attributes.POSITION), cnt = p.length / 3, nn = pr.attributes.NORMAL != null ? read(pr.attributes.NORMAL) : new Float32Array(cnt * 3), j = read(pr.attributes.JOINTS_0, true), w = read(pr.attributes.WEIGHTS_0);
        const ix = pr.indices != null ? read(pr.indices, true) : Uint32Array.from({ length: cnt }, (_, k) => k), m = (json.materials || [])[pr.material] || {}, c = (m.pbrMetallicRoughness || {}).baseColorFactor || [1, 1, 1, 1];
        const tx = m.pbrMetallicRoughness && m.pbrMetallicRoughness.baseColorTexture, mean = tx ? means[json.textures[tx.index].source] : null, col = [0, 1, 2].map((q) => srgb(c[q]) * (mean ? mean[q] : 1));
        ranges.push({ start: idx.length, count: ix.length, color: [col[0], col[1], col[2], 1], mat: finish(m.name || ''), material: m.name || '' });
        for (let k = 0; k < cnt; k++) { P.push(p[k * 3], p[k * 3 + 1], p[k * 3 + 2]); Nn.push(nn[k * 3], nn[k * 3 + 1], nn[k * 3 + 2]); let sum = 0; for (let q = 0; q < 4; q++) sum += w[k * 4 + q];
          for (let q = 0; q < 4; q++) { J.push(j[k * 4 + q] + skinBase[n.skin]); Wt.push(sum > 0 ? w[k * 4 + q] / sum : q ? 0 : 1); } }
        for (let k = 0; k < ix.length; k++) idx.push(ix[k] + nv); nv += cnt; } });
    if (!nv) throw new Error('no skinned mesh found in the file');
    // The clips: per animated node, its key times and values for translation, rotation and scale.
    const clips = {};
    for (const a of json.animations || []) { const tracks = []; let dur = 0;
      for (const ch of a.channels) { const sm = a.samplers[ch.sampler], path = ch.target.path, key = path[0]; if (ch.target.node == null || !'trs'.includes(key) || path === 'weights') continue;
        if (sm.interpolation === 'CUBICSPLINE') throw new Error('cubic-spline animation is not read');
        const t = read(sm.input); dur = Math.max(dur, t[t.length - 1]); tracks.push({ node: ch.target.node, key: path === 'translation' ? 't' : path === 'rotation' ? 'r' : 's', t, v: read(sm.output), step: sm.interpolation === 'STEP' }); }
      clips[(a.name || '').split('|').pop()] = { tracks, dur }; }
    const use = {}; for (const k in spec.clips) { use[k] = clips[spec.clips[k]]; if (!use[k]) throw new Error('the file has no "' + spec.clips[k] + '" clip'); } if (!use.run) use.run = use.walk; // no run of its own: it walks, faster
    const M = { spec, N, index: Uint32Array.from(idx), names: nodes.map((n) => n.name || ''), parent, order, rest, boneNode, boneInv, clips: use, nv, ranges, triangles: idx.length / 3,
      pos: Float32Array.from(P), nrm: Float32Array.from(Nn), joint: Uint16Array.from(J), weight: Float32Array.from(Wt), out: new Float32Array(nv * 8),
      pose: [0, 1, 2].map(() => ({ t: new Float32Array(N * 3), r: new Float32Array(N * 4), s: new Float32Array(N * 3) })), world: new Float32Array(N * 16), bones: new Float32Array(boneNode.length * 16) };
    // Its size standing idle: the scale that makes it the stated height, and where its feet are.
    skin(M, [[M.clips.idle, 0, 1]]); let lo = 1e9, hi = -1e9; for (let k = 0; k < nv; k++) { const y = M.out[k * 8 + 1]; if (y < lo) lo = y; if (y > hi) hi = y; }
    M.scale = spec.native ? 1 : (spec.height || 1.78) / Math.max(1e-6, hi - lo); M.foot = lo; M.tall = hi - lo;
    // Walk and run are blended, so they must step together: each clip's `lead` is the point in its cycle where the left foot
    // is furthest ahead of the right (found from the foot joints, by name), and both are played from there.
    const fl = M.names.findIndex((n) => /foot[._ ]?l(eft)?$|l(eft)?[._ ]?foot$/i.test(n)), fr = M.names.findIndex((n) => /foot[._ ]?r(ight)?$|r(ight)?[._ ]?foot$/i.test(n));
    for (const k of ['walk', 'run']) { const C = M.clips[k]; C.lead = 0; if (fl < 0 || fr < 0) continue; let best = -1e9;
      for (let q = 0; q < 32; q++) { skin(M, [[C, q / 32 * C.dur, 1]], true); const d = M.world[fl * 16 + 14] - M.world[fr * 16 + 14]; if (d > best) { best = d; C.lead = q / 32; } } }
    return M;
  }
  async function loadFigure(id) {
    const spec = FIGURES[id], r = await fetch(spec.glb); if (!r.ok) throw new Error('HTTP ' + r.status); const M = upload(await parseFigure(spec, await r.arrayBuffer()));
    return (FIG.models[id] = M);
  }
  // A parsed figure's buffers: one vertex buffer skin() fills (re-sent each frame), the triangles once. Shared with drive.js's walker.
  function upload(M) {
    M.vao = gl.createVertexArray(); gl.bindVertexArray(M.vao); M.vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, M.vb); gl.bufferData(gl.ARRAY_BUFFER, M.out.byteLength, gl.DYNAMIC_DRAW);
    for (const [nm, cnt, o] of [['aPos', 3, 0], ['aNorm', 3, 12], ['aUV', 2, 24]]) { const loc = gl.getAttribLocation(modelProgram, nm); if (loc < 0) continue; gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, cnt, gl.FLOAT, false, 32, o); }
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, M.index, gl.STATIC_DRAW); gl.bindVertexArray(null);
    return M;
  }

  /* ---------------------------------------------------------------- posing and skinning */
  // One clip at a time (s) into a pose: nodes it does not animate keep their rest value.
  function sample(M, clip, time, pose) {
    pose.t.set(M.rest.t); pose.r.set(M.rest.r); pose.s.set(M.rest.s);
    for (const tr of clip.tracks) { const t = tr.t, n = t.length, nc = tr.key === 'r' ? 4 : 3, out = pose[tr.key], o = tr.node * nc; let i = 0;
      if (time <= t[0] || n === 1) i = -1; else if (time >= t[n - 1]) i = -2; else { let a = 0, b = n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (t[m] <= time) a = m; else b = m; } i = a; }
      if (i < 0) { const k = (i === -1 ? 0 : n - 1) * nc; for (let c = 0; c < nc; c++) out[o + c] = tr.v[k + c]; continue; }
      const f = tr.step ? 0 : (time - t[i]) / (t[i + 1] - t[i]), a = i * nc, b = a + nc;
      if (nc === 4) { let d = 0; for (let c = 0; c < 4; c++) d += tr.v[a + c] * tr.v[b + c]; const sg = d < 0 ? -1 : 1; let l = 0;
        for (let c = 0; c < 4; c++) { out[o + c] = tr.v[a + c] * (1 - f) + tr.v[b + c] * f * sg; l += out[o + c] * out[o + c]; } l = Math.sqrt(l) || 1; for (let c = 0; c < 4; c++) out[o + c] /= l; }
      else for (let c = 0; c < 3; c++) out[o + c] = tr.v[a + c] * (1 - f) + tr.v[b + c] * f; }
  }
  // The pose from a blend of clips ([clip, time, weight]…), then the joints' matrices, then every vertex into M.out. `ik`, if
  // given, bends limbs to reach targets after the clips have posed them (see reach).
  // `over`: clips laid on top of the blend ([{ clip, time, weight, mask }]): each turns the joints its mask names (all, with none)
  // towards its own pose by its weight, so the arms can aim while the legs go on walking.
  function layer(M, { clip, time, weight, mask }) {
    if (!clip || !(weight > 1e-3)) return; const N = M.N, A = M.pose[0], P = M.pose[3] || (M.pose[3] = { t: new Float32Array(N * 3), r: new Float32Array(N * 4), s: new Float32Array(N * 3) }), w = Math.min(1, weight);
    sample(M, clip, Math.min(time, clip.dur), P);
    for (let i = 0; i < N; i++) { if (mask && !mask[i]) continue; const o = i * 4, p = i * 3; let d = 0, l = 0;
      for (let c = 0; c < 3; c++) { A.t[p + c] += (P.t[p + c] - A.t[p + c]) * w; A.s[p + c] += (P.s[p + c] - A.s[p + c]) * w; }
      for (let c = 0; c < 4; c++) d += A.r[o + c] * P.r[o + c]; const sg = d < 0 ? -w : w;
      for (let c = 0; c < 4; c++) { A.r[o + c] = A.r[o + c] * (1 - w) + P.r[o + c] * sg; l += A.r[o + c] * A.r[o + c]; } l = Math.sqrt(l) || 1; for (let c = 0; c < 4; c++) A.r[o + c] /= l; }
  }
  /** The joints at and under the ones a pattern names: 1 for each, for a layer's mask. */
  function maskFrom(M, re) { const m = new Uint8Array(M.N); for (const i of M.order) if (re.test(M.names[i]) || (M.parent[i] >= 0 && m[M.parent[i]])) m[i] = 1; return m; }
  function skin(M, blend, jointsOnly, ik, loose, over) {
    const N = M.N, live = blend.filter((b) => b[2] > 1e-3), total = live.reduce((s, b) => s + b[2], 0) || 1, A = M.pose[0];
    live.forEach((b, k) => sample(M, b[0], b[1], M.pose[k]));
    if (live.length > 1) { const w0 = live[0][2] / total;
      for (let i = 0; i < N * 3; i++) { let t = A.t[i] * w0, s = A.s[i] * w0; for (let k = 1; k < live.length; k++) { const w = live[k][2] / total; t += M.pose[k].t[i] * w; s += M.pose[k].s[i] * w; } A.t[i] = t; A.s[i] = s; }
      for (let i = 0; i < N; i++) { const o = i * 4, q0 = [A.r[o], A.r[o + 1], A.r[o + 2], A.r[o + 3]], q = [q0[0] * w0, q0[1] * w0, q0[2] * w0, q0[3] * w0];
        for (let k = 1; k < live.length; k++) { const B = M.pose[k].r, w = live[k][2] / total, sg = q0[0] * B[o] + q0[1] * B[o + 1] + q0[2] * B[o + 2] + q0[3] * B[o + 3] < 0 ? -w : w; for (let c = 0; c < 4; c++) q[c] += B[o + c] * sg; }
        const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; for (let c = 0; c < 4; c++) A.r[o + c] = q[c] / l; } }
    if (loose && loose.amp > 1e-3) swingMore(M, loose); if (over) for (const o of over) layer(M, o); world(M); if (loose && loose.amp > 1e-3) spread(M, loose); if (ik) for (const limb of ik) reach(M, limb);
    finishSkin(M, jointsOnly);
  }
  /* ---------------------------------------------------------------- a looser gait, for every figure
   * The clips as published (and the ones tools/pack-walker.py writes) hold the limbs close and swing them little, which reads
   * as stiff at a walking figure's size. While the figure moves, two things are laid over the clip blend, the same for all:
   *  SWING  each limb joint's turn away from its idle pose is enlarged (upper arm, forearm, thigh, shin: GAIN), so the arms
   *         swing further, the elbows bend more and the knees lift more; the turn is scaled about its own axis, in the joint's
   *         own frame, so it works whatever the skeleton's conventions.
   *  SPREAD the upper arms are turned out from the body (and the thighs a little), about the figure's forward axis, more at a
   *         run: hands clear of the hips, a slightly wider stance.
   * `loose`: { amp (0 standing … 1 moving), run (0 walk … 1 run), idle (the idle clip), t (its time) }. */
  const mix = (a, b, t) => a + (b - a) * t;
  const GAIN = { upperArm: [1.4, 1.3], foreArm: [1.25, 1.15], thigh: [1.18, 1.12], shin: [1.15, 1.1] }; // [walk, run]
  const SPREAD = { upperArm: [9, 13], thigh: [2.2, 3] };                                                 // degrees out, [walk, run]
  const ROLES = [['upperArm', /^(left|right)arm$|upperarm|arm[._ ]?[lr]$|[lr][._ ]?upperarm/i], ['foreArm', /forearm|lowerarm/i],
    ['thigh', /thigh|upleg|upperleg/i], ['shin', /^(left|right)leg$|calf|shin|lowerleg/i]];
  function limbsOf(M) { // { role: [node, …] } — joints only (nodes that bones follow), the first of each name
    if (M.limbs) return M.limbs; const bones = new Set(M.boneNode), out = {};
    for (const [role, re] of ROLES) out[role] = M.names.map((n, i) => (bones.has(i) && re.test(n.replace(/_\d+$/, '')) && !/sub|twist|end$/i.test(n) && !(role === 'upperArm' && /fore|lower/i.test(n)) ? i : -1)).filter((i) => i >= 0);
    return (M.limbs = out);
  }
  function swingMore(M, { amp, run, idle, t }) {
    if (!idle) return; const ref = M.ref || (M.ref = { t: new Float32Array(M.N * 3), r: new Float32Array(M.N * 4), s: new Float32Array(M.N * 3) }), A = M.pose[0], L = limbsOf(M);
    sample(M, idle, t, ref);
    for (const role in GAIN) { const g = 1 + (mix(GAIN[role][0], GAIN[role][1], run) - 1) * amp;
      for (const i of L[role]) { const o = i * 4, q0 = [ref.r[o], ref.r[o + 1], ref.r[o + 2], ref.r[o + 3]], q = [A.r[o], A.r[o + 1], A.r[o + 2], A.r[o + 3]];
        let d = qmul(qconj(q0), q); if (d[3] < 0) d = d.map((v) => -v); const ang = 2 * Math.acos(Math.min(1, d[3])), sn = Math.sqrt(Math.max(0, 1 - d[3] * d[3])); if (sn < 1e-6) continue;
        const h = ang * g / 2, k = Math.sin(h) / sn, r = qmul(q0, [d[0] * k, d[1] * k, d[2] * k, Math.cos(h)]), n = Math.hypot(...r) || 1; for (let c = 0; c < 4; c++) A.r[o + c] = r[c] / n; } }
  }
  function spread(M, { amp, run }) {
    const L = limbsOf(M);
    for (const role in SPREAD) { const deg = mix(SPREAD[role][0], SPREAD[role][1], run) * amp;
      for (const i of L[role]) { const x = M.world[i * 16 + 12], a = Math.sign(x || 1) * deg * Math.PI / 360; turn(M, i, [0, 0, Math.sin(a), Math.cos(a)]); } } // +x is the figure's left: out is +z-turn on the left
  }
  // World matrices (column-major), parents first, from the pose in M.pose[0].
  function world(M) {
    const A = M.pose[0], Wm = M.world, L = new Float32Array(16);
    for (const i of M.order) { const x = A.r[i * 4], y = A.r[i * 4 + 1], z = A.r[i * 4 + 2], w = A.r[i * 4 + 3], sx = A.s[i * 3], sy = A.s[i * 3 + 1], sz = A.s[i * 3 + 2];
      L[0] = (1 - 2 * (y * y + z * z)) * sx; L[1] = 2 * (x * y + z * w) * sx; L[2] = 2 * (x * z - y * w) * sx; L[4] = 2 * (x * y - z * w) * sy; L[5] = (1 - 2 * (x * x + z * z)) * sy; L[6] = 2 * (y * z + x * w) * sy;
      L[8] = 2 * (x * z + y * w) * sz; L[9] = 2 * (y * z - x * w) * sz; L[10] = (1 - 2 * (x * x + y * y)) * sz; L[12] = A.t[i * 3]; L[13] = A.t[i * 3 + 1]; L[14] = A.t[i * 3 + 2]; L[15] = 1;
      const p = M.parent[i], o = i * 16; if (p < 0) { Wm.set(L, o); continue; } const q = p * 16;
      for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) Wm[o + c * 4 + r] = Wm[q + r] * L[c * 4] + Wm[q + 4 + r] * L[c * 4 + 1] + Wm[q + 8 + r] * L[c * 4 + 2] + (c === 3 ? Wm[q + 12 + r] : 0);
      Wm[o + 3] = Wm[o + 7] = Wm[o + 11] = 0; Wm[o + 15] = 1; }
  }
  /* ---------------------------------------------------------------- two-bone IK (the rider's hands on the handlebars)
   * Quaternions [x, y, z, w]. A joint's rotation is changed by turning it in world space (Δ applied on the left) and writing
   * back its local rotation; the tree is then multiplied out again (45 nodes: cheap). Joints are assumed unscaled. */
  const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  const qconj = (q) => [-q[0], -q[1], -q[2], q[3]];
  function qmat(m, o) { // the rotation of a column-major matrix (its uniform scale divided out: a skeleton may be drawn at 1/100)
    const sc = 1 / (Math.hypot(m[o], m[o + 1], m[o + 2]) || 1), a = m[o] * sc, b = m[o + 4] * sc, c = m[o + 8] * sc, d = m[o + 1] * sc, e = m[o + 5] * sc, f = m[o + 9] * sc, g = m[o + 2] * sc, h = m[o + 6] * sc, k = m[o + 10] * sc, tr = a + e + k; let q;
    if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1); q = [(h - f) * s, (c - g) * s, (d - b) * s, 0.25 / s]; }
    else if (a > e && a > k) { const s = 2 * Math.sqrt(1 + a - e - k); q = [0.25 * s, (b + d) / s, (c + g) / s, (h - f) / s]; }
    else if (e > k) { const s = 2 * Math.sqrt(1 + e - a - k); q = [(b + d) / s, 0.25 * s, (f + h) / s, (c - g) / s]; }
    else { const s = 2 * Math.sqrt(1 + k - a - e); q = [(c + g) / s, (f + h) / s, 0.25 * s, (d - b) / s]; }
    const l = Math.hypot(...q) || 1; return q.map((v) => v / l);
  }
  function qbetween(u, v) { // the shortest turn taking direction u to direction v
    const nu = Math.hypot(...u) || 1, nv = Math.hypot(...v) || 1, a = u.map((x) => x / nu), b = v.map((x) => x / nv), d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    if (d < -0.999999) { let ax = [0, -a[2], a[1]]; if (Math.hypot(...ax) < 1e-6) ax = [a[2], 0, -a[0]]; const l = Math.hypot(...ax); return [ax[0] / l, ax[1] / l, ax[2] / l, 0]; }
    const q = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0], 1 + d], l = Math.hypot(...q); return q.map((x) => x / l);
  }
  const wpos = (M, i) => [M.world[i * 16 + 12], M.world[i * 16 + 13], M.world[i * 16 + 14]];
  // 3×3 linear parts (column-major), so a turn is right for a joint under a mirrored parent (a Biped's right side): the local
  // turn is the world turn seen through the parent, P⁻¹·D·P, which is a pure turn even where P mirrors.
  const m3 = (m, o) => [m[o], m[o + 1], m[o + 2], m[o + 4], m[o + 5], m[o + 6], m[o + 8], m[o + 9], m[o + 10]];
  const mul3 = (a, b) => { const r = new Array(9); for (let c = 0; c < 3; c++) for (let q = 0; q < 3; q++) r[c * 3 + q] = a[q] * b[c * 3] + a[3 + q] * b[c * 3 + 1] + a[6 + q] * b[c * 3 + 2]; return r; };
  const inv3 = (m) => { const [a, b, c, d, e, f, g, h, k] = m, A = e * k - f * h, B = -(b * k - c * h), C = b * f - c * e, det = a * A + d * B + g * C || 1e-12;
    return [A / det, B / det, C / det, -(d * k - f * g) / det, (a * k - c * g) / det, -(a * f - c * d) / det, (d * h - e * g) / det, -(a * h - b * g) / det, (a * e - b * d) / det]; };
  const q2m = ([x, y, z, w]) => [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)];
  const m2q = (m) => qmat([m[0], m[1], m[2], 0, m[3], m[4], m[5], 0, m[6], m[7], m[8], 0, 0, 0, 0, 1], 0);
  function turn(M, i, dq) { // turn joint i by dq in world space (about the joint)
    const A = M.pose[0], p = M.parent[i], P = p < 0 ? null : m3(M.world, p * 16), C = P ? m2q(mul3(inv3(P), mul3(q2m(dq), P))) : dq, l = qmul(C, [A.r[i * 4], A.r[i * 4 + 1], A.r[i * 4 + 2], A.r[i * 4 + 3]]), n = Math.hypot(...l) || 1;
    for (let c = 0; c < 4; c++) A.r[i * 4 + c] = l[c] / n; world(M);
  }
  function setWorldLin(M, i, W) { const cur = m3(M.world, i * 16); turn(M, i, m2q(mul3(W, inv3(cur)))); } // joint i's world axes to W (a turn of its own)
  // One limb { a, b, c (node indices: shoulder, elbow, wrist), target [x, y, z] for c, turn (a world-space quaternion: c is
  // turned by it from its clip pose, as the hand turns with the bars) } in the model's own coordinates; the elbow keeps its side.
  function reach(M, { a, b, c, target, turn: hq }) {
    const hand0 = hq && m3(M.world, c * 16), A = wpos(M, a), B = wpos(M, b), C = wpos(M, c), sub = (u, v) => [u[0] - v[0], u[1] - v[1], u[2] - v[2]];
    const l1 = Math.hypot(...sub(B, A)), l2 = Math.hypot(...sub(C, B)), dv = sub(target, A), dist = Math.hypot(...dv), eps = (l1 + l2) * 1e-3; if (dist < eps * 1e-2) return; // margins in the limb's own units (a skeleton may be drawn at 1/100)
    const d = dv.map((x) => x / dist), r = Math.min(Math.max(dist, Math.abs(l1 - l2) + eps), l1 + l2 - eps), end = A.map((x, k) => x + d[k] * r);
    let pole = sub(B, A); const pd = pole[0] * d[0] + pole[1] * d[1] + pole[2] * d[2]; pole = pole.map((x, k) => x - d[k] * pd); const pl = Math.hypot(...pole) || 1; pole = pole.map((x) => x / pl);
    const h = (l1 * l1 - l2 * l2 + r * r) / (2 * r), e = Math.sqrt(Math.max(0, l1 * l1 - h * h)), joint = A.map((x, k) => x + d[k] * h + pole[k] * e);
    turn(M, a, qbetween(sub(B, A), sub(joint, A)));
    const B2 = wpos(M, b), C2 = wpos(M, c); turn(M, b, qbetween(sub(C2, B2), sub(end, B2)));
    if (hq) setWorldLin(M, c, mul3(q2m(hq), hand0));
  }
  function finishSkin(M, jointsOnly) {
    const Wm = M.world, Bm = M.bones; for (let b = 0; b < M.boneNode.length; b++) { const q = M.boneNode[b] * 16, I = M.boneInv[b], o = b * 16;
      for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) Bm[o + c * 4 + r] = Wm[q + r] * I[c * 4] + Wm[q + 4 + r] * I[c * 4 + 1] + Wm[q + 8 + r] * I[c * 4 + 2] + (c === 3 ? Wm[q + 12 + r] : 0); }
    if (jointsOnly) return;
    const out = M.out, pos = M.pos, nrm = M.nrm, jt = M.joint, wt = M.weight;
    for (let k = 0; k < M.nv; k++) { const px = pos[k * 3], py = pos[k * 3 + 1], pz = pos[k * 3 + 2], nx = nrm[k * 3], ny = nrm[k * 3 + 1], nz = nrm[k * 3 + 2]; let x = 0, y = 0, z = 0, a = 0, b = 0, c = 0;
      for (let q = 0; q < 4; q++) { const w = wt[k * 4 + q]; if (w === 0) continue; const o = jt[k * 4 + q] * 16;
        x += w * (Bm[o] * px + Bm[o + 4] * py + Bm[o + 8] * pz + Bm[o + 12]); y += w * (Bm[o + 1] * px + Bm[o + 5] * py + Bm[o + 9] * pz + Bm[o + 13]); z += w * (Bm[o + 2] * px + Bm[o + 6] * py + Bm[o + 10] * pz + Bm[o + 14]);
        a += w * (Bm[o] * nx + Bm[o + 4] * ny + Bm[o + 8] * nz); b += w * (Bm[o + 1] * nx + Bm[o + 5] * ny + Bm[o + 9] * nz); c += w * (Bm[o + 2] * nx + Bm[o + 6] * ny + Bm[o + 10] * nz); }
      const l = Math.hypot(a, b, c) || 1, o = k * 8; out[o] = x; out[o + 1] = y; out[o + 2] = z; out[o + 3] = a / l; out[o + 4] = b / l; out[o + 5] = c / l; }
  }

  /* ---------------------------------------------------------------- drawing */
  // Match the lead foot of both clips, including models with only a walk.
  function poseGait(M, gait, over) {
    const { idle, run: run0 = M.clips.walk } = M.clips, walk = gait.back && M.clips.back || M.clips.walk, run = gait.back && M.clips.back ? walk : run0; // walking backwards, where it has the clip
    const { phase, amp, idleT } = gait, blend = run === walk ? 0 : gait.run, held = over ? Math.min(1, over.reduce((a, o) => Math.max(a, o.weight || 0), 0)) : 0;
    const time = clip => ((phase + (clip.lead || 0)) % 1) * clip.dur;
    const t = idleT % idle.dur;
    skin(M, [[idle, t, 1 - amp], [walk, time(walk), amp * (1 - blend)], [run, time(run), amp * blend]],
      false, null, { amp: amp * (1 - held), run: blend, idle, t }, over);
    // Clip blending can leave both soles a few centimetres above the floor.
    // Plant the lower one while walking and preserve flight in a running step.
    let sole = Infinity;
    for (let i = 1; i < M.out.length; i += 8) sole = Math.min(sole, M.out[i]);
    const flight = Math.max(0, sole - M.foot - .012 / M.scale);
    return sole - flight * blend * amp;
  }
  // Return false to draw the procedural surveyor while the figure loads.
  window.drawModelFigure = function (proj, view, dt) {
    if (FIG.id !== FIG.want && !FIG.loading[FIG.want] && !FIG.failed) setFigure(FIG.want); // the Trail rider is read the first time the figure is shown
    const M = FIG.models[FIG.id]; if (!M) return false;
    const c = S.camera, h = S.facing;
    const sole = poseGait(M, S.gait);
    gl.bindBuffer(gl.ARRAY_BUFFER, M.vb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, M.out);
    // The model's +z is forward and (glTF being right-handed) its +x is its left.
    const k = M.scale, F = [Math.sin(h), 0, -Math.cos(h)], R = [Math.cos(h), 0, Math.sin(h)], y = Math.max(heightAt(c.x, c.z), (window.wetlandDeckAt && window.wetlandDeckAt(c.x, c.z)) ?? -1e9) + S.air - sole * k, U = (n) => gl.getUniformLocation(modelProgram, n);
    commonUniforms(modelProgram, proj, view, 0); gl.uniform1f(U('uHasTex'), 0); gl.disable(gl.CULL_FACE);
    gl.uniformMatrix4fv(U('uModel'), false, new Float32Array([-R[0] * k, 0, -R[2] * k, 0, 0, k, 0, 0, F[0] * k, 0, F[2] * k, 0, c.x, y, c.z, 1]));
    gl.bindVertexArray(M.vao);
    for (const g of M.ranges) { gl.uniform4fv(U('uColor'), g.color); gl.uniform4fv(U('uMat'), g.mat); gl.drawElements(gl.TRIANGLES, g.count, gl.UNSIGNED_INT, g.start * 4); }
    gl.uniform4f(U('uMat'), 0, 0, 0, 0); gl.bindVertexArray(null); gl.enable(gl.CULL_FACE);
    return true;
  };

  /* ---------------------------------------------------------------- choosing the figure */
  // A model figure is read first (once): the current figure stays until it is ready. Returns a promise then.
  function setFigure(id) {
    if (!FIGURES[id]) id = 'rider'; FIG.want = id; const el = document.getElementById('avatarFigure');
    if (FIGURES[id].glb && !FIG.models[id]) { if (el) el.value = FIGURES[FIG.id].hidden ? id : FIG.id;
      return (FIG.loading[id] = FIG.loading[id] || loadFigure(id)).then(() => { if (FIG.want === id) setFigure(id); return FIG.want === id; }, (e) => { delete FIG.loading[id]; FIG.failed = true; console.warn('[figure] ' + FIGURES[id].name + ' not loaded: ' + e.message); showToast(FIGURES[id].name + ' could not be loaded'); return false; }); }
    FIG.id = id; if (el) el.value = id; return true;
  }
  /* ---------------------------------------------------------------- a seat for any figure
   * Only the Trail rider has a riding clip. Any other figure is sat on a vehicle by posing it here, from its idle pose: its
   * pelvis on the saddle, each thigh turned forward and out, each foot reached down to its footboard and each hand to its
   * grip by two-bone IK, and its back leaned a little forward. `seat`: { hip, feet: [left, right], grips: [left, right]
   * ([x, y, z], m, the vehicle file's coordinates: +x the vehicle's left, +z forward), turn (the hands' turn with the bars,
   * a quaternion), lean (rad) }. The figure is drawn at its own scale k, moved by `off` (m): file point = off + k × model
   * point. Returns { k, off } (M.out skinned), or null for a skeleton with no pelvis to sit on. */
  function chains(M) { // { hips, spine, legs: [[thigh, knee, ankle] left, right], arms: [[shoulder, elbow, wrist] left, right] } in the idle pose's sides
    if (M.chains) return M.chains; const L = limbsOf(M), bones = new Set(M.boneNode);
    // The middle joint is the limb's next role whose parent is the first (a forearm of its upper arm, a shin of its thigh); the end
    // is its child named as one (a hand, a foot), else its first: a twist or "Sub" bone beside it is not the wrist.
    const kid = (i, re) => { let best = -1; for (let j = 0; j < M.N; j++) if (M.parent[j] === i && bones.has(j)) { if (re.test(M.names[j])) return j; if (best < 0 && !/sub|twist|cloth/i.test(M.names[j])) best = j; } return best; };
    const chain = (tops, mids, end) => { const out = [null, null]; for (const a of tops) { const b = mids.find((m) => M.parent[m] === a), c = b != null && b >= 0 ? kid(b, end) : -1; if (b == null || c < 0) continue; const side = M.world[a * 16 + 12] >= 0 ? 0 : 1; if (!out[side]) out[side] = [a, b, c]; } return out; };
    const legs = chain(L.thigh, L.shin, /foot|ankle/i), arms = chain(L.upperArm, L.foreArm, /hand|wrist/i);
    // The pelvis: a joint named so, else the joint both thighs hang from (a carved figure's "Body").
    let hips = M.names.findIndex((n, i) => bones.has(i) && /^(mixamorig[:_])?hips$|pelvis$|^hip$/i.test(n.replace(/_\d+$/, '')));
    if (hips < 0 && legs[0] && legs[1] && M.parent[legs[0][0]] === M.parent[legs[1][0]]) hips = M.parent[legs[0][0]];
    const spine = hips >= 0 ? M.names.findIndex((n, i) => M.parent[i] === hips && /spine|chest|torso|waist/i.test(n)) : -1;
    return (M.chains = { hips, spine, legs, arms });
  }
  const wp = (M, i) => [M.world[i * 16 + 12], M.world[i * 16 + 13], M.world[i * 16 + 14]], vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  function seatPose(M, seat, t) {
    const C = M.clips.idle; sample(M, C, (t || 0) % C.dur, M.pose[0]); world(M); const K = chains(M); if (K.hips < 0) { finishSkin(M, false); return null; }
    const k = M.scale, H = wp(M, K.hips), off = [seat.hip[0] - H[0] * k, seat.hip[1] - H[1] * k, seat.hip[2] - H[2] * k], toModel = (p) => [(p[0] - off[0]) / k, (p[1] - off[1]) / k, (p[2] - off[2]) / k];
    if (K.spine >= 0 && seat.lean) { const a = seat.lean / 2; turn(M, K.spine, [Math.sin(a), 0, 0, Math.cos(a)]); } // about +x, the figure's left: the head goes forward
    // The legs: bent first (thigh forward and out, shin down), so the IK keeps the knee forward and up; then each foot to its board.
    K.legs.forEach((leg, s) => { if (!leg) return; const sd = s ? -1 : 1, [a, b, c] = leg;
      turn(M, a, qbetween(vsub(wp(M, b), wp(M, a)), [sd * 0.3, -0.2, 1])); turn(M, b, qbetween(vsub(wp(M, c), wp(M, b)), [sd * 0.08, -1, 0.1]));
      if (seat.feet) reach(M, { a, b, c, target: toModel(seat.feet[s]) }); });
    // A rider whose arms are too short for the grips from there leans further forward, as a person does (to 0.6 rad more).
    if (K.spine >= 0 && seat.grips) for (let q = 0; q < 12; q++) { let short = 0; K.arms.forEach((arm, s) => { if (!arm) return; const [a, b, c] = arm, A = wp(M, a), g = toModel(seat.grips[s]), len = Math.hypot(...vsub(wp(M, b), A)) + Math.hypot(...vsub(wp(M, c), wp(M, b)));
      short = Math.max(short, Math.hypot(...vsub(g, A)) - 0.97 * len); }); if (short <= 0) break; turn(M, K.spine, [Math.sin(0.025), 0, 0, Math.cos(0.025)]); }
    // The arms: forward and down first (the elbow out and back), then each hand to its grip, turned with the bars.
    K.arms.forEach((arm, s) => { if (!arm) return; const sd = s ? -1 : 1, [a, b, c] = arm;
      turn(M, a, qbetween(vsub(wp(M, b), wp(M, a)), [sd * 0.45, -0.75, 0.5])); turn(M, b, qbetween(vsub(wp(M, c), wp(M, b)), [-sd * 0.05, -0.15, 1]));
      if (seat.grips) reach(M, { a, b, c, target: toModel(seat.grips[s]), turn: seat.turn }); });
    finishSkin(M, false); return { k, off };
  }
  /** Pose figure M on a vehicle: in its own riding clip if it has one (the Trail rider, drawn at its own size where the clip
   *  puts it), else seated by seatPose. Returns { k, off } as seatPose does, M.out skinned; null if it cannot be sat. */
  function ride(M, t, seat) {
    if (M.clips.ride) { const n = (q) => M.names.indexOf(q), grips = seat && seat.grips, ik = grips ? ['L', 'R'].map((s, i) => ({ a: n('UpperArm_' + s), b: n('Forearm_' + s), c: n('Hand_' + s), target: grips[i], turn: seat.turn })).filter((l) => l.a >= 0 && l.b >= 0 && l.c >= 0) : null;
      skin(M, [[M.clips.ride, t % M.clips.ride.dur, 1]], false, ik); return { k: 1, off: [0, 0, 0] }; }
    return seatPose(M, seat, t);
  }
  /* ---------------------------------------------------------------- the rider on the ATV (drive.js)
   * The Trail rider, read once (shared with the walking figure). poseRider skins it in its riding clip at time t (s), its hands
   * reaching for `grips` ([[x, y, z] left, right], the model's own coordinates, as the ATV's) turned by the quaternion `turn`;
   * the caller draws it with M.vao and M.ranges. Returns null until the file has been read. */
  // Whoever is the walking figure rides: the figure chosen in the Move tab (the Trail rider while that is the surveyor).
  const RIDE = { failed: {} };
  const riderId = () => (FIGURES[FIG.want] && FIGURES[FIG.want].glb ? FIG.want : 'rider');
  function riderModel(id) { id = id || riderId(); if (FIG.models[id]) return FIG.models[id]; if (!FIG.loading[id] && !RIDE.failed[id]) (FIG.loading[id] = loadFigure(id)).catch((e) => { delete FIG.loading[id]; RIDE.failed[id] = true; console.warn('[figure] ' + FIGURES[id].name + ' not loaded: ' + e.message); }); return null; }
  /** The rider posed at time t on a seat (see seatPose; `seat.grips` already turned with the bars): { M, k, off }, its buffer
   *  sent, or null while its file is read. A figure other than the Trail rider is seated in place of a riding clip. */
  function poseRider(t, seat) {
    const M = riderModel(); if (!M) return null; const r = ride(M, t, seat); if (!r) return null;
    gl.bindBuffer(gl.ARRAY_BUFFER, M.vb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, M.out); return { M, k: r.k, off: r.off };
  }
  window.OzoneRider = { model: riderModel, pose: poseRider, id: riderId };
  const el = document.getElementById('avatarFigure');
  if (el) { el.textContent = ''; for (const id in FIGURES) { if (FIGURES[id].hidden) continue; const o = document.createElement('option'); o.value = id; o.textContent = FIGURES[id].name; el.append(o); }
    el.addEventListener('change', (e) => { Promise.resolve(setFigure(e.target.value)).then((ok) => { if (ok === false) return; const t = document.getElementById('avatarToggle'); if (t && !t.checked && S.mode === 'walk') t.click(); showToast(FIGURES[FIG.id].name); }); }); }
  window.OzoneFigure = { poseGait, get current() { return FIG.models[FIG.id]; }, FIGURES, parse: parseFigure, skin, upload, limbsOf, ride, seatPose, maskFrom };
  if (window.TerrainExplorer) window.TerrainExplorer.figure = { state: FIG, figures: FIGURES, setFigure, skin };
})();
