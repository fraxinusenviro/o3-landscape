/* DEADFALL — what is in one's hands: the arms, the four weapons, and how they move, seen from one's own eyes.
 *
 * Everything is modelled here, in code, and is rigid: a weapon is a body and the parts of it that move (slide, pump, bolt,
 * magazine), an arm is a gloved hand and a sleeve that runs from its wrist to an elbow out of sight. Each frame a pose is made of
 * the hold (at the hip, at the eye, running, lowered at a wall), of what is being done (a reload, a blow, a throw) and of springs
 * that give the whole its weight; hands.js draws it. Pure but for nothing: no DOM, no GL; tested in test/deadfall.test.js.
 *
 *   EYE SPACE   +x right, +y up, +z ahead, in metres. A weapon's own frame is the same way round, its origin where the hand
 *               that fires closes on it, its barrel along +z.
 *   create()    → { update(dt, now) → { list, muzzle, port, busy }, fire(id), swing(), jab(), toss(id), use(), flinch(x), land() }
 *     now       { hold, aim 0|1, run, crouch, speed, side, dx, dy (how far the view turned this frame), wall 0..1, reload { k 0..1, shells, empty } | null, flash }
 *     muzzle, port   where a shot leaves, and where its case does, in eye space
 *   WEAPON      each weapon's sight (the point that comes to the eye), muzzle, port, and holds */
(function (root, factory) { const api = factory(root); if (typeof module === 'object' && module.exports) module.exports = api; else root.DeadfallView = api; })(typeof self === 'object' ? self : this, function (root) {
  'use strict';
  const HN = root && root.OzoneHands || require('../../hands.js'), { STRIDE, MAT } = HN, TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, k) => a + (b - a) * k, ease = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, mix3 = (a, b, k) => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
  const COL = { sleeve: [.245, .29, .224], cuff: [.135, .16, .126], glove: [.31, .265, .202], pad: [.075, .075, .08], blued: [.177, .195, .212], dark: [.07, .072, .078], steel: [.52, .51, .49], wood: [.355, .174, .086], poly: [.10, .10, .105], red: [.50, .10, .06], tape: [.30, .29, .26], shell: [.55, .09, .06], brass: [.78, .58, .26], bone: [.80, .78, .70] };

  /* ---------------------------------------------------------------- shapes */
  function maker() {
    const V = [], I = []; let flip = 1;
    const vert = (p, n, c, m) => { V.push(p[0] * flip, p[1], p[2], n[0] * flip, n[1], n[2], c[0], c[1], c[2], m); return V.length / STRIDE - 1; };
    const M = {
      V, I, mirror(on) { flip = on ? -1 : 1; return M; }, mesh: () => ({ verts: new Float32Array(V), indices: new Uint32Array(I), triangles: I.length / 3 }),
      quad(P, N, c, m) { const o = P.map((p, i) => vert(p, Array.isArray(N[0]) ? N[i] : N, c, m)); I.push(o[0], o[1], o[2], o[0], o[2], o[3]); },
      /** A smooth hose through points: radius r (or [across, along up]) at each; its ends rounded (cap), or left open. up: which way the second radius lies. */
      tube(P, R, c, m, o = {}) {
        const n = o.n || 12, up = o.up || [0, 1, 0], L = P.length, r2 = (i) => (Array.isArray(R[i]) ? R[i] : [R[i], R[i]]), rows = [];
        const ring = (p, t, ra, rb, slope) => { let a = cross(up, t); if (dot(a, a) < 1e-6) a = cross([1, 0, .01], t); a = unit(a); const b = unit(cross(t, a)), row = []; for (let k = 0; k <= n; k++) { const w = k / n * TAU, cs = Math.cos(w), sn = Math.sin(w), nn = unit(add(add(mul(a, cs * rb), mul(b, sn * ra)), mul(t, slope * Math.min(ra, rb)))); row.push(vert([p[0] + a[0] * cs * ra + b[0] * sn * rb, p[1] + a[1] * cs * ra + b[1] * sn * rb, p[2] + a[2] * cs * ra + b[2] * sn * rb], nn, typeof c === 'function' ? c(p) : c, m)); } rows.push(row); };
        const tan = (i) => unit(sub(P[Math.min(L - 1, i + 1)], P[Math.max(0, i - 1)])), caps = o.cap === undefined ? 3 : o.cap;
        const end = (i, s) => { const p = P[i], t = tan(i), [ra, rb] = r2(i), d = Math.min(ra, rb); for (let q = 0; q < caps; q++) { const w = (s < 0 ? q : caps - 1 - q) / caps * Math.PI / 2, f = Math.sin(w), g = Math.cos(w); ring(add(p, mul(t, s * g * d)), t, Math.max(ra * f, 1e-5), Math.max(rb * f, 1e-5), s * g / Math.max(f, .05)); } };
        if (caps) end(0, -1); for (let i = 0; i < L; i++) { const [ra, rb] = r2(i), a = r2(Math.max(0, i - 1)), b = r2(Math.min(L - 1, i + 1)), l = Math.hypot(...sub(P[Math.min(L - 1, i + 1)], P[Math.max(0, i - 1)])) || 1; ring(P[i], tan(i), ra, rb, (a[0] - b[0]) / l); } if (caps) end(L - 1, 1);
        for (let i = 1; i < rows.length; i++) for (let k = 0; k < n; k++) I.push(rows[i - 1][k], rows[i][k], rows[i][k + 1], rows[i - 1][k], rows[i][k + 1], rows[i - 1][k + 1]);
      },
      /** Turned about a line along z at (x, y): [z, r] pairs, creased where it steps. */
      lathe(x, y, prof, c, m, n = 20) {
        for (let i = 1; i < prof.length; i++) { const [z0, r0] = prof[i - 1], [z1, r1] = prof[i], q = Math.hypot(z1 - z0, r1 - r0); if (q < 1e-7) continue; const nr = (z1 - z0) / q, nz = (r0 - r1) / q, o = V.length / STRIDE;
          for (let k = 0; k <= n; k++) { const w = k / n * TAU, cs = Math.cos(w), sn = Math.sin(w), N = [cs * nr, sn * nr, nz]; vert([x + cs * r0, y + sn * r0, z0], N, c, m); vert([x + cs * r1, y + sn * r1, z1], N, c, m); }
          for (let k = 0; k < n; k++) { const a = o + k * 2; I.push(a, a + 1, a + 3, a, a + 3, a + 2); } }
      },
      /** A side view [[z, y], …] given a thickness from x0 to x1, its edges rounded by b in `steps`; corners flatter than a crease are smoothed. */
      plate(side, x0, x1, b, c, m, steps = 1) {
        let P = side.filter((p, i) => Math.hypot(p[0] - side[(i + 1) % side.length][0], p[1] - side[(i + 1) % side.length][1]) > 1e-6), area = 0; const L = P.length; P.forEach((p, i) => { const q = P[(i + 1) % L]; area += p[0] * q[1] - q[0] * p[1]; }); if (area < 0) P = P.reverse();
        const eN = P.map((p, i) => { const q = P[(i + 1) % L], l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l]; });
        const inset = (d) => P.map((p, i) => { const a = eN[(i + L - 1) % L], e = eN[i], k = 1 + a[0] * e[0] + a[1] * e[1], s = d / Math.max(k, .35); return [p[0] - (a[0] + e[0]) * s, p[1] - (a[1] + e[1]) * s]; });
        const vN = P.map((p, i) => { const a = eN[(i + L - 1) % L], e = eN[i], soft = a[0] * e[0] + a[1] * e[1] > .72, s = Math.hypot(a[0] + e[0], a[1] + e[1]) || 1, v = [(a[0] + e[0]) / s, (a[1] + e[1]) / s]; return soft ? [v, v] : [a, e]; }); // the normal at each corner: as the edge before it ends, and as the next begins
        const rows = []; for (let k = 0; k <= steps; k++) { const w = k / steps * Math.PI / 2; rows.push([x0 + b * (1 - Math.sin(w)), b * (1 - Math.cos(w)), -Math.cos(w), Math.sin(w)]); } const n0 = rows.length; for (let k = n0 - 1; k >= 0; k--) rows.push([x0 + x1 - rows[k][0], rows[k][1], -rows[k][2], rows[k][3]]);
        for (let r = 1; r < rows.length; r++) { const A = inset(rows[r - 1][1]), B = inset(rows[r][1]), flat = steps === 1 && r !== n0; for (let i = 0; i < L; i++) { const j = (i + 1) % L, na = vN[i][1], nb = vN[j][0], N = (q, e) => { const [, , nx, nr] = flat ? [0, 0, (rows[r - 1][2] + rows[r][2]), 1] : rows[q]; return unit([nx, e[1] * nr, e[0] * nr]); };
          M.quad([[rows[r - 1][0], A[i][1], A[i][0]], [rows[r][0], B[i][1], B[i][0]], [rows[r][0], B[j][1], B[j][0]], [rows[r - 1][0], A[j][1], A[j][0]]], [N(r - 1, na), N(r, na), N(r, nb), N(r - 1, nb)], c, m); } }
        const cap = inset(b), T = ears(cap); for (const [x, s] of [[x0, -1], [x1, 1]]) { const o = cap.map((p) => vert([x, p[1], p[0]], [s, 0, 0], c, m)); for (const t of T) I.push(o[t[0]], o[t[1]], o[t[2]]); }
      },
      box(x0, x1, y0, y1, z0, z1, b, c, m) { M.plate([[z0, y0], [z1, y0], [z1, y1], [z0, y1]], x0, x1, b, c, m); },
    };
    return M;
  }
  /** A simple polygon (counter-clockwise) as triangles. */
  function ears(P) {
    const id = P.map((_, i) => i), T = [], X = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); let guard = 400;
    while (id.length > 3 && guard--) { let cut = false; for (let i = 0; i < id.length; i++) { const a = id[(i + id.length - 1) % id.length], b = id[i], c = id[(i + 1) % id.length]; if (X(P[a], P[b], P[c]) <= 1e-12) continue; if (id.some((k) => k !== a && k !== b && k !== c && X(P[a], P[b], P[k]) >= 0 && X(P[b], P[c], P[k]) >= 0 && X(P[c], P[a], P[k]) >= 0)) continue; T.push([a, b, c]); id.splice(i, 1); cut = true; break; } if (!cut) break; }
    if (id.length === 3) T.push(id.slice()); return T;
  }

  /* ---------------------------------------------------------------- the arms */
  /* A hand closed on something: its own y runs along what it holds, up from the little finger to the first; a right hand's palm lies
   * toward (+x, −z), its fingers go round the front and its thumb round the back. A left hand is the same, seen in a glass.
   * rx, rz: half the thickness of what is held. trigger: the first finger lies along it, ahead, and curls at the end. */
  const WRIST = [.014, -.012, -.088];
  function hand(left, { rx = .017, rz = .026, trigger = false, open = 0, stock = false } = {}) {
    const M = maker().mirror(left), G = COL.glove, D = COL.pad, mt = MAT.glove;
    const mm = p => mul(p, .001);
    // Round the edges of the glove without turning each digit into a cylinder.
    // Each section carries its own width and depth. Parallel transport keeps
    // the flattened pad on the inside of the bend through the distal joint.
    function loft(sections, up, color = G) {
      const N = 16, rows = [];
      let axis = up;
      const power = v => Math.sign(v) * Math.pow(Math.abs(v), .81);
      sections.forEach(([p,w,d], i) => {
        const prev = sections[Math.max(i-1,0)][0], next = sections[Math.min(i+1,sections.length-1)][0];
        const t = unit(add(unit(sub(p,prev)),unit(sub(next,p))));
        const out = unit(cross(axis,t));
        axis = cross(t,out);
        const row = [];
        for(let j=0;j<N;j++){
          const a = j*TAU/N;
          row.push(add(p,add(mul(out,d*power(Math.cos(a))),mul(axis,w*power(Math.sin(a))))));
        }
        rows.push(row);
      });
      const start = M.V.length / STRIDE;
      rows.forEach((row,i) => row.forEach((p,j) => {
        const across = sub(row[(j+1)%N],row[(j+N-1)%N]);
        const along = sub(rows[Math.min(rows.length-1,i+1)][j],rows[Math.max(0,i-1)][j]);
        const n = unit(cross(across,along)), c = mul(color,sections[i][3] || 1);
        M.V.push(p[0]*(left?-1:1),p[1],p[2],n[0]*(left?-1:1),n[1],n[2],...c,mt);
        if(i){
          const a=start+i*N+j, b=start+i*N+(j+1)%N;
          M.I.push(a-N,b-N,b,a-N,b,a);
        }
      }));
    }
    // Palm heel broadens into the metacarpals. The finger roots overlap this
    // last section so that the interdigital web ends behind the first bend.
    loft([
      [[.014,-.012,-.099],.026,.020],
      [[.020,-.008,-.072],.032,.022],
      [[rx+.008,-.004,-.047],.037,.021],
      [[rx+.007,-.002,-.036],.039,.021],
      [[rx+.013,0,-.026],.039,.015],
      [[rx+.011,.002,-.010],.037,.011],
      [[rx+.011,.002,.005],.035,.010],
      [[rx+.010,.004,.012],.0001,.0001]
    ],[0,1,0]);

    // MCP, PIP, DIP and pad centre. Blend a short distance either side
    // of each hinge, leaving the shafts straight and the tips blunt.
    function digit([a,b,c,d], r, up) {
      const tip = unit(sub(d,c));
      const sections = [];
      const ring = (p,w,h,shade=1) => sections.push([p,r*w,r*h,shade]);
      ring(add(a,mul(unit(sub(a,b)),r*.74)),.08,.08);
      ring(a,1.04,1.09);
      ring(mix3(a,b,.40),.96,.91);
      ring(mix3(a,b,.78),.91,.84,.82);
      ring(mix3(a,b,.94),.99,.99);
      ring(mix3(b,c,.14),.96,.96);
      ring(mix3(b,c,.34),.89,.81,.83);
      ring(mix3(b,c,.73),.84,.78,.95);
      ring(mix3(b,c,.94),.89,.86);
      ring(mix3(c,d,.20),.86,.83);
      ring(mix3(c,d,.40),.79,.72,.80);
      ring(d,.78,.72);
      ring(add(d,mul(tip,r*.38)),.69,.63);
      ring(add(d,mul(tip,r*.60)),.47,.40);
      ring(add(d,mul(tip,r*.70)),.01,.01);
      loft(sections,up);
    }
    // Joint spacing in metres. Walk a chord of the grip ellipse for each
    // phalanx instead of stretching short fingers around the entire handle.
    const fingers = [
      [.030, .0100, -.25, .035,.023,.015],
      [.0095,.0104, -.26, .039,.025,.016],
      [-.011,.0097, -.34, .036,.023,.015],
      [-.030,.0085, -.53, .030,.018,.012]
    ];
    fingers.forEach(([y,r,start,l1,l2,l3],f) => {
      if(f===0 && trigger){
        const path = stock ? [[32,29,-14],[58,44,4],[69,58,18],[68,67,32]]
                           : [[29,29,-7],[29,34,26],[19,36,48],[5,36,55]];
        digit(path.map(mm),r,[0,1,0]);
        return;
      }
      // A narrow handle seats deep against the palm. Stagger the knuckles
      // and fold the distal pads back under the opposing thumb.
      if(rx <= .014){
        const h = y * 960, offset = (rx-.012)*1000;
        const path = [
          [23+offset,h,[-10,-11,-13,-16][f]],
          [14+offset,h*.97,[18,19,18,14][f]+offset],
          [[-10,-12,-10,-6][f],h*.93,[19,18,18,17][f]+offset],
          [[-20,-21,-20,-18][f]-offset,h*.91,[6,2,3,8][f]]
        ];
        digit(path.map(mm),r,[0,1,0]);
        return;
      }
      let angle = start;
      const joints = [];
      for(const [k,len] of [0,l1,l2,l3].entries()){
        const a = rx+r*.91, b = rz+r*.89;
        const point = t => [a*Math.cos(t),y+(f-1.35)*.00062*k,b*Math.sin(t)];
        if(k){
          const origin = point(angle);
          let low=angle, high=angle+2.12;
          for(let j=0;j<12;j++){
            const mid=(low+high)*.5;
            if(Math.hypot(...sub(point(mid),origin))<len) low=mid;
            else high=mid;
          }
          angle = Math.min(low,[0,1.43,2.65,3.49][k]-f*.058) - open*Math.PI/540;
        }
        const p = point(angle);
        if(!k) p[0]+= .005;
        joints.push(p);
      }
      digit(joints,r,[0,1,0]);
    });
    // Thenar eminence blends into the heel. The thumb opposes the fingers
    // at the side of the grip, with a shorter, broader terminal pad.
    const base = [.010,.014,-.062];
    // The pistol support thumb lies forward alongside the frame.
    const thumb = left && open ? [[.023,.013,-.055],[.035,.034,-.031],[.034,.044,-.004],[.029,.046,.021]]
      : rx <= .014 ? [base,[.001,.025,-.023],[-.024,.027,-.004],[-.028,.010,.015]]
      : stock === 'rifle' ? [[.004,-.008,-.072],[0,.007,-.049],[.006,.024,-.031],[.017,.036,-.022]]
      : stock ? [[.002,-.006,-.072],[-.017,.008,-.046],[-.037,.016,-.012],[-.020,.022,.024]]
      : [base,[.001,.027,-rz-.011],[-rx-.009,.031,-.006],
         [-rx-.009,trigger ? .039 : .023,Math.min(.019,rz*.68)]];
    const [a,b,c,d] = thumb;
    const end = unit(sub(d,c));
    loft([
      [[.018,-.006,-.084],.015,.014],
      [a,.021,.019],[mix3(a,b,.55),.018,.016],
      [mix3(a,b,.91),.014,.014],[mix3(b,c,.14),.013,.013],
      [stock === 'shotgun' ? [-.029,.013,-.029] : mix3(b,c,.52),.011,.010,.96],[mix3(b,c,.78),.0105,.009,.84],
      [mix3(b,c,.96),.0115,.011],[mix3(c,d,.17),.011,.010],
      [stock === 'shotgun' ? [-.034,.020,.005] : mix3(c,d,.38),.010,.0085,.9],[d,.0095,.0085],
      [add(d,mul(end,.005)),.008,.007],[add(d,mul(end,.008)),.005,.004],
      [add(d,mul(end,.009)),.0001,.0001]
    ],[0,1,0]);
    M.tube([[.0185, -.011, -.076], [.0165, -.012, -.086], [.0145, -.013, -.096]], [[.0245, .0345], [.0252, .0345], [.0248, .034]], D, MAT.cloth, { n: 18, cap: 1 }); // the strap at the wrist
    return M.mesh();
  }
  /** A sleeve from the wrist (its origin) along +z to the elbow, its folds where the arm bends. */
  function sleeve() {
    const M = maker(), rows = [], N = 32;
    // Skew the fold crests around the arm and derive normals from the cloth.
    function point(u,a) {
      const wave = Math.sin(48*u + 2*Math.sin(a+10*u) + Math.sin(3*a-8*u));
      const fold = (.002+.003*u)*wave + .0016*Math.sin(5*a+12*u);
      return [(.033+.025*u+fold)*Math.cos(a),(.038+.022*u+fold)*Math.sin(a),.042+.298*u];
    }
    for(let i=0;i<=48;i++){
      const row=[], u=i/48;
      for(let j=0;j<N;j++){
        const a=j*TAU/N, p=point(u,a);
        const n=unit(cross(sub(point(u,a+.01),point(u,a-.01)),sub(point(u+.001,a),point(u-.001,a))));
        row.push(vertSleeve(p,n,j));
      }
      rows.push(row);
      if(i) for(let j=0;j<N;j++){
        const k=(j+1)%N, prev=rows[i-1];
        M.I.push(prev[j],prev[k],row[k],prev[j],row[k],row[j]);
      }
    }
    function vertSleeve(p,n,j){
      M.V.push(...p,...n,...(j%16===0 ? COL.cuff : COL.sleeve),MAT.cloth);
      return M.V.length/STRIDE-1;
    }
    const cuff = (z0,z1,r,c) => M.tube([[0,0,z0],[0,0,z1]],[[r,r+.005],[r,r+.005]],c,MAT.cloth,{n:32,cap:1});
    M.tube([[0,0,-.009],[0,0,.002],[0,0,.034],[0,0,.05]],
      [[.030,.035],[.039,.044],[.039,.044],[.041,.046]],COL.cuff,MAT.cloth,{n:32,cap:1});
    cuff(.004,.032,.040,COL.pad);
    for(const z of [.006,.028]) cuff(z,z+.0009,.0404,COL.tape);
    M.box(.028, .0395, -.008, .010, .008, .024, .002, COL.pad, MAT.polymer); return M.mesh();
  }

  /* ---------------------------------------------------------------- the weapons */
  const screw = (M, x, y, z, r, s = 1) => { M.tube([[x, y, z], [x + s * .0012, y, z]], [r, r * .9], COL.dark, MAT.steel, { n: 10, cap: 1, up: [0, 1, 0] }); };
  const BUILD = {
    pistol() {
      const b = maker(), s = maker(), g = maker(), B = COL.blued, m = MAT.blued;
      // the frame: dust cover, guard, grip
      b.plate([[-.047, .014], [-.052, .002], [-.036, -.006], [-.030, -.030], [-.052, -.100], [-.014, -.108], [.010, -.036], [.016, -.010], [.030, .000], [.112, .002], [.112, .018], [-.047, .020]], -.0115, .0115, .0025, B, m);
      for (const x of [-1, 1]) b.plate([[-.030, -.012], [-.034, -.036], [-.050, -.092], [-.016, -.098], [.004, -.040], [.006, -.014]], x > 0 ? .0105 : -.0155, x > 0 ? .0155 : -.0105, .0024, COL.wood, MAT.wood);
      b.tube([[0, -.002, .016], [0, -.022, .022], [0, -.033, .034], [0, -.034, .050], [0, -.022, .058], [0, .000, .060]], [[.0052, .0018], [.0052, .0018], [.0052, .0018], [.0052, .0018], [.0052, .0018], [.0052, .0018]], B, m, { n: 10, up: [1, 0, 0], cap: 0 });
      b.tube([[0, .000, .036], [0, -.010, .0385], [0, -.022, .043]], [[.003, .0034], [.003, .003], [.0028, .0024]], COL.dark, MAT.steel, { n: 8, up: [1, 0, 0] });
      b.lathe(0, .036, [[.02, .0066], [.118, .0066], [.118, .0048], [.10, .0046]], COL.steel, MAT.steel, 16); b.box(-.0135, -.0105, .004, .010, -.010, .026, .001, COL.dark, MAT.steel); b.box(-.0145, -.0110, -.004, .003, -.030, -.012, .001, COL.dark, MAT.steel);
      b.plate([[-.050, .026], [-.062, .046], [-.056, .050], [-.044, .034]], -.004, .004, .001, COL.dark, MAT.steel); screw(b, .0152, -.024, -.016, .0034); screw(b, .0152, -.082, -.034, .0034); screw(b, -.0152, -.024, -.016, .0034, -1); screw(b, -.0152, -.082, -.034, .0034, -1);
      // the slide: serrated behind, cut for the port, with its sights
      s.plate([[-.054, .021], [.116, .021], [.119, .026], [.119, .043], [.113, .051], [-.050, .051], [-.054, .047]], -.0128, .0128, .0036, B, m, 2); for (let i = 0; i < 6; i++) for (const x of [-1, 1]) s.box(x > 0 ? .0124 : -.0136, x > 0 ? .0136 : -.0124, .024, .046, -.047 + i * .0052, -.0445 + i * .0052, .0005, COL.dark, m);
      s.box(.0045, .0133, .0365, .0516, .012, .044, .0008, COL.steel, MAT.steel); s.lathe(0, .036, [[.119, .0082], [.1196, .0082], [.1196, .0066]], COL.dark, MAT.steel, 16);
      s.plate([[.098, .0505], [.110, .0505], [.110, .0590], [.107, .0590]], -.0017, .0017, .0003, COL.dark, m); s.box(-.0011, .0011, .0560, .0584, .0975, .0990, .0002, COL.bone, MAT.lamp); for (const x of [-1, 1]) { s.box(x > 0 ? .0030 : -.0085, x > 0 ? .0085 : -.0030, .0505, .0590, -.050, -.040, .0005, COL.dark, m); s.box(x * .0055 - .0010, x * .0055 + .0010, .0560, .0582, -.0507, -.0498, .0002, COL.bone, MAT.lamp); } s.box(-.0085, .0085, .0505, .0538, -.050, -.040, .0004, COL.dark, m);
      g.plate([[-.030, .002], [-.053, -.102], [-.017, -.110], [.006, .000]], -.0085, .0085, .0015, COL.steel, MAT.steel); g.plate([[-.055, -.100], [-.057, -.110], [-.014, -.119], [-.011, -.108]], -.0125, .0125, .002, COL.dark, MAT.polymer);
      // Back plate, extractor pin and fine anti-glare cuts.
      s.box(-.009,.009,.025,.046,-.055,-.053,.0008,COL.dark,m);
      s.lathe(0,.036,[[-.056,0],[-.056,.003],[-.055,.004]],COL.steel,MAT.steel);
      for(let i=-3;i<=3;i++) s.box(i*.0018-.00036,i*.0018+.00036,.0508,.05135,-.036,.009,.00015,COL.dark,m);
      return { body: b.mesh(), slide: s.mesh(), mag: g.mesh() };
    },
    shotgun() {
      const b = maker(), p = maker(), q = maker(), B = COL.blued, m = MAT.blued;
      b.lathe(0, .044, [[.10, .0150], [.125, .0150], [.130, .0122], [.655, .0112], [.655, .0088], [.62, .0086]], B, m, 22); b.lathe(0, .0165, [[.10, .0142], [.50, .0142], [.503, .0154], [.532, .0154], [.538, .0120], [.538, 0]], B, m, 20); b.box(-.0035, .0035, .010, .050, .505, .520, .001, COL.dark, MAT.steel);
      b.plate([[-.045, .012], [-.062, .040], [-.050, .058], [.108, .060], [.112, .050], [.112, -.002], [.100, -.010], [-.018, -.010]], -.0185, .0185, .005, B, m, 2); b.box(.0165, .0192, .026, .048, .020, .088, .001, COL.steel, MAT.steel); b.box(-.010, .010, -.0112, -.006, .022, .090, .001, COL.dark, m);
      b.tube([[0, -.008, -.012], [0, -.028, -.004], [0, -.040, .012], [0, -.040, .032], [0, -.028, .046], [0, -.008, .050]], Array(6).fill([.0065, .0020]), B, m, { n: 10, up: [1, 0, 0], cap: 0 }); b.tube([[0, -.008, .020], [0, -.019, .0225], [0, -.031, .028]], [[.0034, .0034], [.0032, .003], [.003, .0024]], COL.dark, MAT.steel, { n: 8, up: [1, 0, 0] });
      b.plate([[-.036, .034], [-.052, .046], [-.090, .030], [-.140, .030], [-.390, .012], [-.398, -.112], [-.375, -.116], [-.170, -.040], [-.110, -.030], [-.060, -.034], [-.032, -.008]], -.0190, .0190, .0125, COL.wood, MAT.wood, 4); b.plate([[-.389, .013], [-.410, .012], [-.418, -.114], [-.397, -.114]], -.0190, .0190, .006, COL.dark, MAT.polymer, 2);
      b.box(-.0016, .0016, .054, .0640, .634, .645, .0005, COL.dark, MAT.steel); b.tube([[0, .0652, .637], [0, .0652, .643]], [.0028, .0028], COL.brass, MAT.lamp, { n: 10 }); b.box(-.0022, .0022, .0600, .0625, -.040, .100, .0004, COL.dark, m); for (const z of [.000, .055]) screw(b, .0184, .008, z, .0036);
      const rib = []; for (let i = 0; i <= 26; i++) rib.push([.205 + i * .0075, i % 2 ? .0262 : .0236]); p.lathe(0, .0165, [[.200, .0150], [.203, .0215], ...rib, [.402, .0215], [.406, .0150]], COL.wood, MAT.wood, 22); for (const x of [-1, 1]) p.box(x * .0125 - .0015, x * .0125 + .0015, .010, .024, .090, .205, .0005, COL.steel, MAT.steel);
      q.lathe(0, 0, [[-.030, 0], [-.030, .0110], [-.0275, .0110], [-.0275, .0100], [-.014, .0100]], COL.brass, MAT.brass, 14); q.lathe(0, 0, [[-.014, .0101], [.026, .0101], [.029, .0085], [.0275, 0]], COL.shell, MAT.polymer, 14);
      // Vent rib and supports, below the bead line.
      b.box(-.003,.003,.058,.060,.108,.638,.00045,B,m);
      for(let i=0;i<10;i++){
        const z=.122+i*.054;
        b.box(-.0025,.0025,.054,.0582,z,z+.012,.0005,COL.dark,m);
      }
      for(const x of [-1,1]){
        for(const z of [.002,.064]) screw(b,x*.0184,.032,z,.003,x);
        b.box(x*.0186-.00045,x*.0186+.00045,.044,.045,-.037,.098,.0002,COL.brass,MAT.brass);
      }
      for(const z of [.207,.391]) p.lathe(0,.0165,[[z,.023],[z,.0268],[z+.005,.0268],[z+.005,.023]],B,m,32);
      q.lathe(0,0,[[-.0303,0],[-.0303,.0035],[-.030,.004]],COL.steel,MAT.steel);
      return { body: b.mesh(), pump: p.mesh(), shell: q.mesh() };
    },
    rifle() {
      const b = maker(), o = maker(), g = maker(), B = COL.blued, m = MAT.blued;
      b.plate([[-.036, .016], [-.060, .030], [-.100, .022], [-.150, .026], [-.170, .034], [-.360, .022], [-.372, -.098], [-.350, -.102], [-.180, -.034], [-.112, -.026], [-.074, -.040], [-.046, -.038], [-.028, -.010], [.120, -.012], [.330, -.002], [.352, .008], [.352, .024], [.120, .026], [.10, .022]], -.0195, .0195, .0115, COL.wood, MAT.wood, 4); b.plate([[-.359, .023], [-.376, .021], [-.388, -.101], [-.371, -.100]], -.0190, .0190, .006, COL.dark, MAT.polymer, 2);
      b.lathe(0, .034, [[.096, .0150], [.135, .0140], [.200, .0112], [.640, .0082], [.640, .0060], [.61, .0058]], B, m, 20); b.box(-.0145, .0145, .018, .046, -.030, .100, .005, B, m); b.box(.0085, .0152, .031, .0465, .012, .070, .001, COL.dark, m); b.box(-.0130, .0130, -.0145, -.008, .012, .086, .002, B, m);
      b.tube([[0, -.012, -.008], [0, -.030, .000], [0, -.040, .016], [0, -.039, .034], [0, -.027, .046], [0, -.012, .048]], Array(6).fill([.0060, .0018]), B, m, { n: 10, up: [1, 0, 0], cap: 0 }); b.tube([[0, -.012, .020], [0, -.022, .0225], [0, -.032, .028]], [[.0032, .0032], [.003, .0028], [.0028, .0022]], COL.steel, MAT.steel, { n: 8, up: [1, 0, 0] });
      // the glass: eyepiece, tube, turrets, bell, on two rings
      b.lathe(0, .082, [[-.092, .0150], [-.092, .0198], [-.050, .0205], [-.040, .0190], [-.024, .0132], [.120, .0132], [.150, .0205], [.198, .0218], [.198, .0186], [.186, .0180]], COL.poly, MAT.polymer, 24); b.lathe(0, .082, [[-.0905, 0], [-.0905, .0150]], [.05, .07, .10], MAT.ocular, 48); b.lathe(0, .082, [[.188, .0180], [.188, 0]], [.05, .07, .10], MAT.glass, 24);
      b.lathe(0, .082, [[.040, .0132], [.040, .0165], [.066, .0165], [.066, .0132]], COL.poly, MAT.polymer, 20); b.tube([[0, .096, .053], [0, .108, .053]], [.0088, .0085], COL.poly, MAT.polymer, { n: 14, cap: 1, up: [1, 0, 0] }); b.tube([[.014, .082, .053], [.026, .082, .053]], [.0088, .0085], COL.poly, MAT.polymer, { n: 14, cap: 1, up: [0, 1, 0] });
      for (const z of [-.012, .100]) { b.lathe(0, .082, [[z, .0132], [z, .0160], [z + .013, .0160], [z + .013, .0132]], COL.dark, MAT.steel, 20); b.box(-.0085, .0085, .044, .070, z, z + .013, .001, COL.dark, MAT.steel); }
      o.lathe(0, .034, [[-.085, 0], [-.085, .0070], [-.080, .0090], [-.030, .0090], [.070, .0088]], COL.steel, MAT.steel, 16); o.tube([[.006, .034, -.034], [.022, .026, -.036], [.036, .012, -.040], [.043, .000, -.043]], [.0048, .0040, .0036, .0040], COL.steel, MAT.steel, { n: 10 }); o.tube([[.043, .001, -.043], [.0465, -.005, -.0445]], [.0088, .0088], COL.dark, MAT.steel, { n: 12, cap: 4 });
      g.plate([[.016, .012], [.018, -.032], [.078, -.036], [.082, .012]], -.0105, .0105, .002, COL.dark, MAT.steel); g.lathe(.002, .015, [[.024, .0045], [.060, .0045], [.066, .0032], [.074, .0030], [.082, 0]], COL.brass, MAT.brass, 10);
      // Recessed ocular bezel, fluted focus grip and brass witness band.
      b.lathe(0,.082,[[-.092,.0147],[-.095,.015],[-.096,.017],[-.096,.020],[-.094,.021],[-.09,.020]],B,m,64);
      for(const r of [.0158,.0186]) b.lathe(0,.082,[[-.096,r],[-.0964,r+.0003],[-.096,r+.0006]],COL.dark,m,64);
      for(let i=0;i<36;i++){
        const a=i*TAU/36,x=.0202*Math.cos(a), y=.082+.0202*Math.sin(a);
        b.tube([[x,y,-.088],[x,y,-.064]],[.0011,.0012],COL.poly,MAT.polymer,{n:6,cap:1});
      }
      b.lathe(0,.082,[[-.060,.0205],[-.060,.0209],[-.058,.0209],[-.058,.0205]],COL.brass,MAT.brass,48);
      o.lathe(0,.034,[[-.086,0],[-.086,.005],[-.085,.006]],COL.dark,m);
      return { body: b.mesh(), bolt: o.mesh(), mag: g.mesh() };
    },
    bar() {
      const b = maker(), r = [.0092, .0092], P = [[0, 0, -.09], [0, 0, .10], [0, 0, .34], [0, .001, .455], [0, -.007, .495], [0, -.026, .520], [0, -.052, .524], [0, -.074, .512]]; b.tube(P, [r, r, r, r, r, r, [.0135, .0065], [.0165, .0026]], COL.red, MAT.paint, { n: 8, cap: 2, up: [1, 0, 0] }); // the swan neck and its claw
      b.tube([[0, 0, -.092], [0, 0, -.118], [0, .004, -.150]], [r, [.0125, .0066], [.0160, .0022]], COL.steel, MAT.steel, { n: 8, cap: 1, up: [1, 0, 0] }); b.tube([[0, -.056, .5235], [0, -.080, .508], [0, -.088, .498]], [[.0142, .0064], [.0172, .0024], [.0176, .0012]], COL.steel, MAT.steel, { n: 8, cap: 1, up: [1, 0, 0] });
      for(const z of [.103,.117,.38]) b.lathe(0,0,[[z,.009],[z,.0096],[z+.006,.0096],[z+.006,.009]],COL.brass,MAT.paint,16);
      const w = [], q = []; for (let i = 0; i <= 28; i++) { w.push([0, 0, -.062 + i * .0056]); q.push(i % 3 ? .0118 : .0111); } b.tube(w, q, COL.tape, MAT.cloth, { n: 14, cap: 1 }); return { body: b.mesh() };
    },
    flare() { const b = maker(); b.lathe(0, 0, [[-.09, 0], [-.09, .0125], [.08, .0125], [.08, .0098], [.092, .0095], [.092, 0]], COL.red, MAT.polymer, 14); b.lathe(0, 0, [[.092, .0080], [.112, .0050], [.118, 0]], [1, .55, .4], MAT.lamp, 10);
      for(const z of [.042,.056,.07]) b.lathe(0,0,[[z,.0127],[z+.006,.0127]],COL.bone,MAT.cloth,24);
      return { body: b.mesh() }; },
    firebomb() { const b = maker(); b.lathe(0, 0, [[-.10, 0], [-.10, .030], [.030, .031], [.062, .0135], [.108, .0120], [.112, .0140], [.120, .0140], [.120, 0]], [.16, .25, .14], MAT.glass, 18); b.tube([[0, 0, .116], [.004, .002, .136], [.010, -.006, .152]], [.0085, .0100, .0060], COL.tape, MAT.cloth, { n: 10 });
      b.lathe(0,0,[[.071,.014],[.074,.015],[.103,.014],[.105,.012]],COL.tape,MAT.cloth,24);
      return { body: b.mesh() }; },
    wrap() { const b = maker(); b.lathe(0, 0, [[-.026, 0], [-.026, .024], [.026, .024], [.026, 0]], COL.bone, MAT.cloth, 18);
      for(const z of [-.027,.027]) b.lathe(0,0,[[z,0],[z,.009],[z,.011]],COL.cuff,MAT.cloth,24);
      return { body: b.mesh() }; },
    case9() { const b = maker(); b.lathe(0, 0, [[-.010, 0], [-.010, .0050], [.009, .0050], [.009, .0040]], COL.brass, MAT.brass, 10);
      b.lathe(0,0,[[-.0104,0],[-.0104,.002],[-.010,.0023]],COL.steel,MAT.steel,16);
      return { body: b.mesh() }; },
  };
  function flashCard(seed) { const M = maker(); for (let k = 0; k < 3; k++) { const a = k * TAU / 6, c = Math.cos(a), s = Math.sin(a), P = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; if (k === 0) M.quad(P.map(([x, y]) => [x, y, 0]), [0, 0, 1], [seed, 1, 0], MAT.flash); } return M.mesh(); }
  const kept = {}, part = (id) => kept[id] || (kept[id] = BUILD[id]()), once = (k, f) => kept[k] || (kept[k] = f());

  /* ---------------------------------------------------------------- how each is held
   * hip, run, low (at a wall): [x, y, z, yaw, pitch, roll] of the weapon's origin. sight: the point brought to the eye's line,
   * and how far ahead of the eye it stops. right, left: a hand's place { at, y (along what is held), p (its palm), size }. */
  const S7 = Math.SQRT1_2, up = (z) => unit([0, 1, z]);
  const WEAPON = {
    pistol: { hip: [.105, -.135, .335, -.04, .035, 0], sight: [0, .0585, -.050], relief: .36, run: [.09, -.150, .33, -.50, -.22, .10], low: [.10, -.20, .33, -.35, .75, 0], muzzle: [0, .036, .122], port: [.014, .046, .026], flash: .075,
      right: { at: [0, -.043, -.018], y: up(.27), p: [S7, 0, -S7], g: { rx: .0165, rz: .027, trigger: true } }, left: { at: [-.003, -.056, -.006], y: unit([.10, 1, .30]), p: [-S7, 0, -S7], g: { rx: .029, rz: .043, open: 20 } }, kick: { z: .030, pitch: .15, up: .010, cam: .017, side: .006 } },
    shotgun: { hip: [.125, -.150, .30, -.045, .045, 0], sight: [0, .0652, .640], relief: .98, tip: .062, run: [.10, -.165, .29, -.80, -.02, -.30], low: [.10, -.20, .22, -.40, .80, 0], muzzle: [0, .044, .66], port: [.020, .038, .055], flash: .16,
      right: { at: [0, -.004, -.078], y: unit([0, .60, .80]), p: unit([.92, -.30, .10]), g: { rx: .0185, rz: .027, trigger: true, stock: 'shotgun' } }, left: { at: [0, .012, .300], y: unit([.22, .05, 1]), p: unit([-.25, -1, 0]), g: { rx: .025, rz: .025 } }, kick: { z: .070, pitch: .20, up: .016, cam: .052, side: .014 } },
    rifle: { hip: [.125, -.155, .28, -.045, .040, 0], sight: [0, .082, -.091], relief: .085, run: [.10, -.175, .28, -.80, -.02, -.30], low: [.10, -.20, .20, -.40, .80, 0], muzzle: [0, .034, .645], port: [.018, .040, .045], flash: .13,
      right: { at: [0, -.002, -.080], y: unit([0, .60, .80]), p: unit([.92, -.30, .10]), g: { rx: .0190, rz: .027, trigger: true, stock: 'rifle' } }, left: { at: [0, .004, .230], y: unit([.22, .05, 1]), p: unit([-.25, -1, 0]), g: { rx: .025, rz: .025 } }, kick: { z: .060, pitch: .16, up: .012, cam: .040, side: .010 } },
    bar: { hip: [.205, -.190, .42, -.42, .92, -.10], run: [.215, -.255, .38, -.30, .50, -.20], low: [.205, -.20, .36, -.42, 1.05, -.10], muzzle: [0, 0, .5], right: { at: [0, 0, 0], y: [0, 0, 1], p: unit([.75, -.45, 0]), g: { rx: .0120, rz: .0120 } }, kick: { z: 0, pitch: 0, up: 0, cam: 0, side: 0 } },
  };
  /** Blows, as [when (0–1), pose]: from over the shoulder, across and down, and back to the guard. The strike lands at STRUCK. */
  const STRUCK = .36, SWING = [[0, null], [.17, [.27, .035, .34, .25, 1.45, .35]], [.27, [.20, .050, .44, -.10, .95, -.10]], [.36, [.02, -.055, .60, -.42, .10, -.75]], [.46, [-.17, -.21, .55, -.95, -.45, -1.0]], [.62, [-.17, -.29, .48, -.90, -.35, -.8]], [1, null]];
  const SWING2 = [[0, null], [.17, [-.16, .015, .40, -1.05, 1.05, -1.2]], [.27, [-.07, .010, .50, -.75, .60, -1.4]], [.36, [.08, -.050, .60, -.05, .20, -1.55]], [.46, [.27, -.12, .52, .75, .05, -1.6]], [.62, [.31, -.20, .44, .85, .15, -1.3]], [1, null]];
  const JAB = [[0, null], [.20, [.13, -.12, .22, -.55, .30, .55]], [.40, [.02, -.085, .46, -1.20, .10, .85]], [.55, [.03, -.10, .42, -1.10, .10, .8]], [1, null]];

  /** Rotation, by columns: yaw to the right, pitch up, roll clockwise. */
  function axes(yaw, pitch, roll) { const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll), X = [cy, 0, -sy], Y = [-sy * sp, cp, -cy * sp], Z = [sy * cp, sp, cy * cp]; return [...sub(mul(X, cr), mul(Y, sr)), ...add(mul(X, sr), mul(Y, cr)), ...Z]; }
  const turn = (m, v) => [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]], mul9 = (a, b) => [...turn(a, b.slice(0, 3)), ...turn(a, b.slice(3, 6)), ...turn(a, b.slice(6, 9))];
  /** The axes of a hand whose y lies along `y` with its palm toward `p`. */
  function grasp(left, y, p) { y = unit(y); p = unit(sub(p, mul(y, dot(p, y)))); const t = mul(cross(y, p), left ? 1 : -1); return [...mul(add(p, t), left ? -S7 : S7), ...y, ...mul(sub(t, p), S7)]; }
  const lerp6 = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
  /** A pose along a list of [when, pose | null (the hold)]. */
  function along(keys, k, rest) { let i = 0; while (i < keys.length - 2 && k > keys[i + 1][0]) i++; const [a, A] = keys[i], [b, B] = keys[i + 1]; return lerp6(A || rest, B || rest, ease((k - a) / (b - a))); }
  /** A hand's way along [when, { at, y, p }]. */
  function way(keys, k) { let i = 0; while (i < keys.length - 2 && k > keys[i + 1][0]) i++; const [a, A] = keys[i], [b, B] = keys[i + 1], u = ease((k - a) / (b - a)); return { at: mix3(A.at, B.at, u), y: unit(mix3(A.y, B.y, u)), p: unit(mix3(A.p, B.p, u)) }; }

  /** The hold that brings a weapon's sight to the middle of the view, `relief` ahead of the eye, its butt dropped a little (tip) so as not to hide what is aimed at. */
  function sighting(W) { const o = turn(axes(0, W.tip || 0, 0), W.sight); return [-o[0], -o[1], W.relief - o[2], 0, W.tip || 0, 0]; }

  function create() {
    const spr = {}, S = (k, x, stiff, damp, dt) => { const q = spr[k] || (spr[k] = { x, v: 0 }); for (let n = Math.max(1, Math.ceil(dt * 120)), h = dt / n, i = 0; i < n; i++) { q.v += (stiff * (x - q.x) - damp * q.v) * h; q.x += q.v * h; } return q.x; }, push = (k, v) => { const q = spr[k] || (spr[k] = { x: 0, v: 0 }); q.v += v; };
    let held = null, draw = 1, act = null, shot = 9, shotBy = null, t = 0, step = 0, aimK = 0, runK = 0, lowK = 0, crK = 0, stop = 0, side = 0, seed = 0;
    const api = {
      /** One shot has gone. */
      fire(id) { const K = WEAPON[id].kick; shot = 0; shotBy = id; seed = Math.random(); push('kz', -K.z * 34); push('kp', K.pitch * 30 * (aimK > .5 ? .45 : 1)); push('ky', K.up * 26 * (aimK > .5 ? .35 : 1)); push('kr', (Math.random() - .5) * K.pitch * 14); push('kw', (Math.random() - .5) * K.pitch * 9); },
      swing() { act = { kind: side ? 'swing2' : 'swing', t: 0, span: .52 }; side ^= 1; return act.span * STRUCK; }, jab() { act = { kind: 'jab', t: 0, span: .42 }; return .15; }, toss(id) { act = { kind: 'toss', id, t: 0, span: .72 }; return .26; }, use() { act = { kind: 'use', t: 0, span: 1.15 }; },
      /** A blow has met something: everything stands for a moment. */
      struck() { stop = .06; push('kz', -.5); push('kr', .8); }, flinch(x = 0) { push('kr', x * 1.6 + (Math.random() - .5)); push('ky', -.5); push('kp', -1.2); }, land() { push('ky', -.6); },
      update(dt, now) {
        if (stop > 0) { stop -= dt; dt *= .06; } t += dt; shot += dt; const id = WEAPON[now.hold] ? now.hold : 'bar', W = WEAPON[id], P = part(id), list = [];
        if (held !== id) { held = id; draw = 0; if (act && act.kind !== 'toss') act = null; } draw = Math.min(1, draw + dt / .34); if (act && (act.t += dt / act.span) >= 1) act = null; const doing = act && act.kind, blow = doing === 'swing' || doing === 'swing2' || doing === 'jab', re = now.reload;
        const to = (v, want, rate) => v + (want - v) * (1 - Math.exp(-rate * dt)); aimK = to(aimK, now.aim && W.sight && !blow && !re && doing !== 'use' && doing !== 'toss' ? 1 : 0, 15); runK = to(runK, now.run && !blow && !re && !doing ? 1 : 0, 10); lowK = to(lowK, now.aim || re || blow || shot < .5 || !W.sight ? 0 : now.wall || 0, 9); crK = to(crK, now.crouch ? 1 : 0, 9);
        const a = ease(aimK), w = 1 - a * .9, eye = W.sight ? sighting(W) : W.hip;
        let q = lerp6(lerp6(lerp6(W.hip, W.run, ease(runK)), W.low, ease(lowK) * (1 - runK)), eye, a); q[0] -= .018 * crK * (1 - a); q[1] += .012 * crK * (1 - a); q[5] -= .10 * crK * (1 - a);
        // its weight: it trails the view, swings with the step, breathes, kicks
        const v = Math.min(1.6, (now.speed || 0) / 4), lx = S('lx', clamp((now.dx || 0) / Math.max(dt, .004) * .012, -.09, .09), 130, 17, dt), ly = S('ly', clamp((now.dy || 0) / Math.max(dt, .004) * .012, -.07, .07), 130, 17, dt), sd = S('sd', clamp((now.side || 0) / 4, -1, 1), 60, 13, dt), mv = S('mv', v, 50, 13, dt); step += dt * (4.6 + 2.6 * v) * (v > .05 ? 1 : 0);
        const bx = Math.sin(step) * .0085 * mv, by = -Math.abs(Math.cos(step)) * .010 * mv + .005 * mv, br = Math.sin(t * 1.5) * .0016, kz = S('kz', 0, 240, 21, dt), kp = S('kp', 0, 210, 19, dt), ky = S('ky', 0, 200, 19, dt), kr = S('kr', 0, 170, 16, dt), kw = S('kw', 0, 190, 18, dt), lw = 1 - a * .72;
        q[0] += (bx * (1 + runK * 1.8) - lx * .34 - sd * .010) * w; q[1] += (by * (1 + runK * 1.6) + br) * w + ly * .26 * w + ky; q[2] += kz; q[3] += -lx * .9 * lw + kw; q[4] += -ly * .8 * lw + kp + Math.sin(t * 1.1) * .003 * w; q[5] += (-lx * 1.1 - sd * .07 + bx * 2.4) * lw + kr;
        const D = ease(draw); q[1] -= .30 * (1 - D); q[4] -= .75 * (1 - D);
        if (blow) q = along(doing === 'jab' ? JAB : doing === 'swing' ? SWING : SWING2, act.t, q);
        if (doing === 'toss' || doing === 'use') { const k = Math.sin(Math.PI * clamp(act.t * 1.05, 0, 1)) ** .6; q[0] += .05 * k; q[1] -= .085 * k; q[4] -= .22 * k; q[5] += .28 * k; }
        // what moves on it, and where the hands go
        let slide = 0, mag = null, pump = 0, bolt = 0, lift = 0, shell = null, L = W.left && { at: W.left.at, y: W.left.y, p: W.left.p }, Rt = { at: W.right.at, y: W.right.y, p: W.right.p };
        const away = { at: [-.09, -.34, -.02], y: unit([.2, 1, .5]), p: [-S7, 0, -S7] };
        if (id === 'pistol') {
          slide = shot < .13 ? Math.sin(Math.PI * Math.min(1, shot / .11)) * .034 : 0; if (now.dry && !re) slide = .034; mag = [0, 0, 0];
          if (re) { const k = re.k, at = { at: [-.004, -.135, -.034], y: up(.27), p: [-S7, 0, -S7] }, rack = { at: [-.004, .044, -.030], y: unit([0, .1, 1]), p: unit([-.6, 1, 0]) }; const tilt = ease(k / .16) * (1 - ease((k - .82) / .18)); q[0] -= .055 * tilt; q[1] += .080 * tilt; q[3] += .10 * tilt; q[4] += .34 * tilt; q[5] += -.42 * tilt;
            L = way([[0, W.left], [.14, away], [.34, away], [.52, at], [.57, { ...at, at: [-.004, -.112, -.028] }], [.70, rack], [.76, { ...rack, at: [-.004, .044, -.066] }], [.81, rack], [1, W.left]], k); slide = re.empty ? (k < .76 ? .034 : 0) : k > .70 && k < .765 ? .034 * ease((k - .70) / .06) : 0;
            if (k < .10) mag = [0, 0, 0]; else if (k < .34) { const f = (k - .10) / .24; mag = [0, -.9 * f * f - .05 * f, -.25 * f * f]; } else if (k < .57) mag = sub(L.at, [-.004, -.112, -.028]); if (k > .57 && k < .62) q[1] += .010 * Math.sin((k - .57) / .05 * Math.PI); }
        } else if (id === 'shotgun') {
          if (!re && shot > .16 && shot < .56) pump = Math.sin(Math.PI * (shot - .16) / .40) * .085; if (pump) { L = { ...L, at: add(L.at, [0, 0, -pump]) }; q[2] -= pump * .22; q[4] += pump * .55; q[5] -= pump * .6; }
          const tilt = S('tl', re ? 1 : 0, 70, 15, dt); q[0] -= .050 * tilt; q[1] += .040 * tilt; q[3] += .12 * tilt; q[4] += .26 * tilt; q[5] += -.75 * tilt;
          if (re) { const k = re.k, port = { at: [-.018, -.058, .028], y: unit([.15, .1, 1]), p: unit([-.5, -1, 0]) }; L = way([[0, re.first ? W.left : { ...port, at: [-.018, -.056, .062] }], [.28, away], [.42, away], [.70, port], [.88, { ...port, at: [-.014, -.044, .066] }], [1, { ...port, at: [-.018, -.056, .062] }]], k); if (k > .40 && k < .90) shell = add(L.at, [.008, .034, .014]); spr.back = { x: 1, v: 0 }; }
          else { const b = S('back', 0, 60, 15, dt); if (b > .02) L = { ...L, at: add(L.at, [-.02 * b, -.10 * b, -.18 * b]) }; }
        } else if (id === 'rifle') {
          mag = [0, 0, 0]; const cyc = (k) => { lift = ease(k / .18) * (1 - ease((k - .82) / .18)); bolt = .078 * ease((k - .16) / .26) * (1 - ease((k - .56) / .26)); };
          if (!re && shotBy === 'rifle' && shot > .24 && shot < .88) cyc((shot - .24) / .64); if (re && re.k > .70) cyc((re.k - .70) / .30);
          if (re) { const k = re.k, tilt = ease(k / .16) * (1 - ease((k - .84) / .16)), at = { at: [-.006, -.050, .050], y: unit([.15, .1, 1]), p: unit([-.3, -1, 0]) }; q[0] -= .050 * tilt; q[1] += .045 * tilt; q[4] += .22 * tilt; q[5] += -.40 * tilt; L = way([[0, W.left], [.14, at], [.28, { ...away, at: [-.09, -.34, .06] }], [.40, { ...away, at: [-.09, -.34, .06] }], [.58, { ...at, at: [-.006, -.085, .050] }], [.64, at], [.80, W.left], [1, W.left]], k); if (k > .12 && k < .28) mag = sub(L.at, at.at); else if (k < .64 && k >= .28) mag = k < .40 ? [0, -2, 0] : sub(L.at, at.at); }
          if (lift > .001) { const c = Math.cos(lift * 1.05), s = Math.sin(lift * 1.05), kx = .0465, kyy = -.039, knob = [kx * c - kyy * s * 1, .034 + kx * s + kyy * c, -.0445 - bolt], g = ease(lift * 1.6); Rt = { at: mix3(Rt.at, add(knob, [.002, .006, -.004]), g), y: unit(mix3(Rt.y, [-.75, .55, .35], g)), p: unit(mix3(Rt.p, [.35, .35, -1], g)) }; q[5] -= .13 * lift; q[4] += .05 * lift; }
        }
        const G = axes(q[3], q[4], q[5]), O = [q[0], q[1], q[2]], world = (p) => add(O, turn(G, p)), put = (mesh, off = [0, 0, 0], m = G) => list.push({ mesh, m, at: world(off) });
        put(P.body); if (P.slide) put(P.slide, [0, 0, -slide]); if (P.mag && mag) put(P.mag, mag); if (P.pump) put(P.pump, [0, 0, -pump]); if (P.bolt) { const r = axes(0, 0, -lift * 1.05), c = [0, .034, 0]; list.push({ mesh: P.bolt, m: mul9(G, r), at: world(add(sub(c, turn(r, c)), [0, 0, -bolt])) }); } if (shell) put(P.shell, shell);
        // the arms: each hand where it holds, its sleeve from the wrist to an elbow below the picture
        const arm = (left, at, y, p, g, elbow) => { const m = grasp(left, y, p), key = 'h' + (left ? 'l' : 'r') + JSON.stringify(g || {}); list.push({ mesh: once(key, () => hand(left, g)), m, at }); const wr = add(at, turn(m, [WRIST[0] * (left ? -1 : 1), WRIST[1], WRIST[2]])), z = unit(sub(elbow, wr)), x0 = turn(m, [1, 0, 0]), yy = unit(cross(z, x0)), xx = cross(yy, z); list.push({ mesh: once('sleeve', sleeve), m: [...xx, ...yy, ...z], at: wr }); };
        const free = doing === 'toss' || doing === 'use'; arm(false, world(Rt.at), turn(G, Rt.y), turn(G, Rt.p), W.right.g, [mix(.30, .24, a) + q[0] * .25, -.46 + q[1] * .3, -.02 + Math.max(0, q[2] - .45)]);
        if (free) {
          const k = act.t; if (doing === 'toss') { const A = along([[0, [-.24, -.42, .24, 0, 0, 0]], [.20, [-.20, -.02, .22, -.2, 1.2, .3]], [.36, [-.05, .06, .50, .1, .1, .1]], [.55, [.02, -.16, .60, .2, -.7, 0]], [1, [-.22, -.46, .30, 0, -.4, 0]]], k, W.hip), m = axes(A[3], A[4], A[5]), at = [A[0], A[1], A[2]]; arm(true, at, turn(m, [0, .3, 1]), turn(m, [-S7, -.2, -S7]), { rx: .014, rz: .014 }, [-.30, -.44, .02]); if (k < .37) list.push({ mesh: part(act.id === 'firebomb' ? 'firebomb' : 'flare').body, m, at: add(at, turn(m, [0, .02, .06])) }); }
          else { const u = Math.sin(Math.PI * clamp(k, 0, 1)) ** .5, c = k * TAU * 2.2, at = [mix(-.20, -.015, u) + Math.cos(c) * .030 * u, mix(-.46, -.150, u) + Math.sin(c) * .034 * u, .40]; arm(true, at, [.2, .3, 1], [-S7, -.5, -.3], { rx: .020, rz: .020 }, [-.30, -.44, .06]); list.push({ mesh: part('wrap').body, m: axes(.4, .2, c), at: add(at, [.014, .020, .035]) }); }
        } else if (L) arm(true, world(L.at), turn(G, L.y), turn(G, L.p), W.left.g, [mix(-.27, -.22, a), -.45 + Math.min(0, q[1] + .1) * .4, .05]);
        const mz = world(W.muzzle); if (shot < .055 && W.flash && !blow) { const f = 1 - shot / .055, r = axes(0, 0, seed * TAU); list.push({ mesh: once('f' + Math.floor(seed * 4), () => flashCard(Math.floor(seed * 4) / 4 + .05)), m: r, at: add(mz, turn(G, [0, 0, .02])), scale: W.flash * (1.15 + .6 * (1 - f)), glow: true }); }
        return { list, muzzle: mz, port: W.port ? world(W.port) : mz, out: turn(G, [1, .35, 0]), aim: a, run: runK, busy: !!blow };
      },
    };
    return api;
  }
  return { create, WEAPON, part, hand, sleeve, axes, grasp, along, STRUCK, CASE: () => part('case9').body, SHELL: () => part('shotgun').shell };
});
