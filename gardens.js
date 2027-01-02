/* OZONE — GARDENS (4.10): what people grow. For looking at: a cottage border, clipped box, roses round a lawn, gravel with grasses in it, a pond, a
 * rockery, a bower over the path; and for eating: beds of lettuce, cabbages, carrots, leeks, tomatoes and beans on canes, pumpkins, sweetcorn, herbs,
 * strawberries, a fruit tree, a greenhouse, a heap of compost and a butt of rain. Allotments on empty ground, and a knot garden in a park.
 *
 * Every plant is grown from a few numbers, so no two beds are the same and the same bed always is. The shapes are made with cityworks.js maker() in
 * the street furniture's vertices, lie on the ground as it goes (M.drop), and are kinds of its PROPS: whatever draws those draws these.
 *   OzoneGardens.props({ K }) → { garden…: (M, h, extra) }      OzoneGardens.CROPS, STYLES
 *   OzoneGardens.place(X)     → { gardens }: a front and a back garden for the houses, allotments and a parterre, into X.props (cityworks.js plan);
 *                               the last of all it lays, so nothing else moves. `gardens` (city.js), in percent, says how many.
 * A garden's own frame: x along the house, z from it to the street; yaw as the furniture's. No DOM, no GL. Tested in test/gardens.test.js. */
(function (root, factory) { const api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.OzoneGardens = api; })(typeof self === 'object' ? self : this, function () {
  'use strict';
  const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), hash = (a, b = 0, c = 0) => { const x = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return x - Math.floor(x); }, pick = (L, h) => L[Math.min(L.length - 1, Math.floor(h * L.length))], tone = (c, k) => c.map((v) => v * k);
  const SOIL = [.17, .115, .075], BOX = [.085, .2, .06], LEAF = [[.16, .31, .09], [.2, .36, .13], [.12, .26, .1], [.27, .38, .16]], GREY = [.42, .5, .4], TIMBER = [.45, .34, .22], STONE = [.55, .53, .49], GRAVEL = [.62, .57, .48], BRICK = [.5, .24, .17];
  const BLOOM = [[[.75, .1, .22], [.9, .55, .65]], [[.42, .22, .62], [.66, .5, .8]], [[.92, .72, .12], [.95, .5, .08]], [[.95, .94, .9], [.9, .86, .6]], [[.22, .3, .72], [.55, .62, .88]], [[.85, .25, .1], [.95, .8, .2]]];
  /** The crops of a kitchen garden: how far apart they stand, and how each is drawn. */
  const CROPS = ['lettuce', 'cabbage', 'carrot', 'leek', 'tomato', 'beans', 'pumpkin', 'corn', 'strawberry', 'herbs', 'chard', 'beet', 'pepper', 'aubergine'];
  const APART = { lettuce: .3, cabbage: .46, carrot: .17, leek: .17, tomato: .5, beans: .3, pumpkin: .95, corn: .34, strawberry: .32, herbs: .36, chard: .34, beet: .25, pepper: .47, aubergine: .54 }, ROWS = { lettuce: .32, cabbage: .46, carrot: .26, leek: .26, tomato: .6, beans: .55, pumpkin: .95, corn: .42, strawberry: .38, herbs: .36, chard: .38, beet: .32, pepper: .52, aubergine: .55 };
  const STYLES = ['cottage', 'clipped', 'roses', 'gravel', 'shrubs', 'kitchen'];

  function props({ K, specimens = {} }) {
    const P = {}, leaf = (M, pts, c, out = [0, 1, 0]) => { M.face(pts, c, K.paint, [0, .12, 1], out); };
    /** A mound of leaves: r across, t high. */
    const mound = (M, x, z, y, r, t, c, n = 7, lean = 0) => { void lean; if (r < .09) { M.turned(x, z, [[r * .7, y], [r, y + t * .5], [.005, y + t]], 4, [tone(c, .85), tone(c, 1.15)], K.paint, [0, .08, 1], false); return; } M.turned(x, z, r < .2 ? [[r * .6, y - .02], [r, y + t * .42], [r * .6, y + t * .88], [.01, y + t]] : [[r * .55, y - .02], [r, y + t * .32], [r * .86, y + t * .68], [r * .42, y + t * .95], [.01, y + t]], r < .2 ? 5 : n, [tone(c, .62), tone(c, 1), tone(c, 1.25), tone(c, 1.3)].slice(0, r < .2 ? 3 : 4), K.paint, [0, .08, 1], false); };
    // Two sides of a folded blade meet along an arched midrib. Narrow strap leaves
    // bend back at the tip, broad leaves cup up around the centre of a rosette.
    function blade(M, x, z, y, a, l, t, w, c) {
      const u = Math.cos(a), v = Math.sin(a), lift = w < .04 ? .22 * t : .28 * w;
      const at = (d, b, h) => [x + u * l * d - v * w * b, y + h, z + v * l * d + u * w * b];
      const root = [x, y, z], tip = at(1, 0, t), mid = at(.54, 0, .7 * t + lift);
      if (M.detail === -2) {
        leaf(M, [at(0,-.78,0), at(0,.78,0), tip], c);
        return;
      }
      if (M.detail > 0 && w > .03) {
        const rib = tone(c,1.48), left = at(.54,-.048,.7*t+lift+w*.026), right = at(.54,.048,.7*t+lift+w*.026);
        leaf(M,[root,left,right],rib);
        leaf(M,[left,tip,right],rib);
      }
      for (const side of [-1, 1]) {
        const edge = at(.54, side, .7 * t + lift + .23 * w), col = tone(c, side < 0 ? .94 : 1.06);
        if (M.detail < 0) leaf(M, [root, edge, tip], col);
        else if (M.detail > 0) {
          const base = at(.24, side * .64, .34 * t + lift * .6 + .13 * w);
          const end = at(.8, side * .72, .9 * t + lift * .62 + .14 * w);
          leaf(M, [root, base, mid], tone(col, .8));
          leaf(M, [mid, base, edge, end], col);
          leaf(M, [mid, end, tip], tone(col, 1.14));
        } else {
          leaf(M, [root, edge, mid], tone(col, .82));
          leaf(M, [mid, edge, tip], tone(col, 1.12));
        }
      }
    }
    function bloom(M, x, y, z, r, c, heart, compact = false) {
      const n = M.detail > 0 ? 9 : 5, centre = [x, y, z], disc = [];
      for (let i = 0; i < n; i++) {
        const a = TAU * i / n + x + z;
        const point = (b, d, h) => [x + r * d * Math.cos(b), y + r * h, z + r * d * Math.sin(b)];
        disc.push(point(a, .36, .26));
        if (M.detail < 0) continue;
        const w = 2.95/n, lift = .31 + .18 * (i % 2);
        const left = point(a-w,.69,.19), right = point(a+w,.69,.19);
        const col = tone(c,.89 + .19*(i%2));
        if (M.detail > 0) {
          const mid = point(a,.64,.13);
          leaf(M,[centre,left,mid],tone(col,.76));
          leaf(M,[centre,mid,right],tone(col,.87));
          leaf(M,[mid,left,point(a-w*.58,.95,lift),point(a,1,lift-.04)],col);
          leaf(M,[mid,point(a,1,lift-.04),point(a+w*.58,.95,lift),right],tone(col,1.09));
        } else if (compact) leaf(M,[centre,left,point(a,1,lift),right],col);
        else leaf(M,[centre,left,point(a-w*.5,.97,lift),point(a+w*.5,.97,lift),right],col);
      }
      if (M.detail < 0) leaf(M, disc.map(([u, v, w]) => [x + (u - x) * 2.5, v, z + (w - z) * 2.5]), c);
      else if (M.detail > 0) {
        M.turned(x,z,[[r*.31,y+r*.08],[r*.37,y+r*.21],[r*.21,y+r*.37]],n,heart || tone(c,.6),K.paint);
      } else leaf(M, disc, heart || tone(c, .6));
    }
    function spire(M, x, z, y, t, c, g) {
      M.bar([x, y, z], [x, y + t, z], .018, g, K.paint);
      for (let i = 0; i < 4; i++) blade(M, x, z, y + t * (.08 + i * .09), i * 2.4 + x, .13, .1, .034, g);
      for (let i = 0; i < 7; i++) {
        const r = .047 - .004 * i, a = i * 2.4 + z, b = y + t * (.5 + .074 * i);
        const u = x + Math.cos(a) * r * .86, v = z + Math.sin(a) * r * .86;
        if (M.detail > 0) {
          const rim = [];
          for (let j=0;j<10;j++) {
            const q=j*TAU/10;
            rim.push([u+Math.cos(q)*r,b-r*(1+.27*Math.cos(q-a)),v+Math.sin(q)*r]);
          }
          for(let j=0;j<10;j++) {
            const lip=rim[j], next=rim[(j+1)%10], inner=[u,b+.35*r,v];
            leaf(M,[lip,next,inner],tone(c,.52+.08*(j%2)),[0,-1,0]);
          }
        }
        leaf(M, [[x,b,z], [x,b+r*1.4,z], [u,b+r,v]], g, [Math.sin(a),0,-Math.cos(a)]);
        M.turned(u, v, [[r, b - r], [r * .65, b + r * .9], [.002, b + r * 1.3]], 4, [tone(c, .76 + i * .055), tone(c, 1.18)], K.paint, undefined, false);
      }
    }
    const ground = (M, x0, x1, z0, z1, up, c, skin = K.gravel, step = 1.2) => { const nx = Math.max(1, Math.round((x1 - x0) / step)), nz = Math.max(1, Math.round((z1 - z0) / step)), p = (i, j) => { const x = x0 + (x1 - x0) * i / nx, z = z0 + (z1 - z0) * j / nz; return [x, M.drop(x, z) + up, z]; }; for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) M.face([p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)], c, skin, [0, 0, 1], [0, 1, 0]); };
    /** What a border is planted with, one plant at (x, z); s: its size, tall: toward the back. */
    // The seed head tilts with the stalk. Petals and seeds share its local plane.
    function sunflower(M,x,z,y,h) {
      const t=1.28+.5*hash(h,74), a=h*TAU, u=Math.cos(a), v=Math.sin(a), g=[.25,.4,.095];
      const at=(f)=>[x+.12*u*f,y+f*t,z+.12*v*f];
      M.bar(at(0),at(1),.032,g,K.paint);
      for(let i=0;i<9;i++){
        const [X,Y,Z]=at(.1+i*.093);
        blade(M,X,Z,Y,a+2.4*i,.28-.013*i,.05+.017*i,.088,tone(g,.77+.06*i));
      }
      const [X,Y,Z]=at(1);
      const point=(b,r,d)=>{
        const w=r*Math.cos(b), q=r*Math.sin(b);
        return [X-v*w+u*(d*.936-q*.35),Y+q*.936+d*.35,Z+u*w+v*(d*.936-q*.35)];
      };
      const normal=[u,.35,v], count=M.detail>0?26:M.detail<0?10:17;
      for(let i=0;i<count;i++){
        const b=i*TAU/count, w=3.65/count, r=.187+.027*hash(h,i);
        leaf(M,[point(b,.054,0),point(b-w,.136,.006),point(b,r,.023*Math.sin(i)),point(b+w,.136,.006)],i%2?[1,.69,.04]:[.96,.49,.018],normal);
        const l=point(b,.103,.012), m=point(b+TAU/count,.103,.012);
        leaf(M,[l,m,point(0,0,.038)],tone([.3,.145,.044],.85+.3*hash(h,i)),normal);
        leaf(M,[l,m,point(0,0,-.02)],g,normal.map(k=>-k));
      }
      if(M.detail>0) for(let i=0;i<88;i++){
        const b=i*2.4, r=.094*Math.sqrt((i+.5)/88), d=.04-r*.25;
        leaf(M,[point(b,r-.006,d),point(b+.006/r,r,d+.003),point(b,r+.006,d)],i%3?[.54,.3,.09]:[.18,.08,.025],normal);
      }
    }
    function springFlowers(M,x,z,y,h,tulip) {
      const g=tulip?[.23,.43,.24]:[.19,.34,.08];
      for(let i=0;i<4;i++){
        const a=h*TAU+i*2.4, X=x+.115*Math.cos(a), Z=z+.115*Math.sin(a), Y=y+.3+.17*hash(h,i);
        M.bar([x,y,z],[X,Y,Z],.011,g,K.paint);
        blade(M,x,z,y,a+.66,.18,.28,.044,g);
        blade(M,x,z,y,a-.5,.14,.21,.033,tone(g,1.25));
        if(!tulip){ bloom(M,X,Y,Z,.088,[.93,.075,.035],[.075,.039,.048]); continue; }
        const c=pick([[.94,.18,.28],[.99,.62,.09],[.71,.2,.51]],hash(h,75));
        for(let j=0;j<6;j++){
          const b=a+j*TAU/6, r=j%2?.054:.043;
          const p=(offset,d,t)=>[X+r*d*Math.cos(b+offset),Y+t,Z+r*d*Math.sin(b+offset)];
          leaf(M,[[X,Y,Z],p(-.69,1,.067),p(-.37,.91,.118),p(.37,.91,.122),p(.69,1,.067)],tone(c,j%2?.93:1.17),[Math.cos(b),0,Math.sin(b)]);
        }
      }
    }
    function plant(M, x, z, h, tall, cols, kind) {
      if (!kind) {
        const choice = hash(h,122);
        if (tall > .6 && choice < .3) return sunflower(M,x,z,M.drop(x,z)+.023,h);
        if (tall <= .6 && choice < .32) return springFlowers(M,x,z,M.drop(x,z)+.023,h,choice<.16);
      }
      const y = M.drop(x, z) + .03, t = kind ? { foxglove: .1, grass: .15, lavender: .4, daisy: .8 }[kind] : hash(h, 1), g = tone(pick(LEAF, hash(h, 2)), .85 + .4 * hash(h, 3)), c = pick(cols, hash(h, 4));
      if (tall > .6 && t < .5) { mound(M, x, z, y, .2, .26, g, 6); for (let i = 0; i < 3; i++) { const a = hash(h, i, 5) * TAU; spire(M, x + Math.cos(a) * .11, z + Math.sin(a) * .11, y + .1, .6 + .55 * hash(h, i, 6), c, g); } } // foxgloves, delphiniums
      else if (t < .34) { const q = hash(h, 7) < .4 ? [.52, .5, .3] : g; for (let i = 0; i < 9; i++) blade(M, x, z, y, i * 2.4 + h * 9, .18 + .16 * hash(h, i, 8), .32 + .3 * hash(h, i, 9), .012, tone(q, .8 + .4 * hash(h, i, 10))); } // grasses, irises
      else if (t < .46) {
        for (let i = 0; i < 10; i++) {
          const a = i * 2.4 + h * 5, k = hash(h, i, 15);
          blade(M, x, z, y, a, .2, .12 + .1 * k, .028, GREY);
          if (i % 2) continue;
          const X = x + Math.cos(a) * .14, Z = z + Math.sin(a) * .14, Y = y + .32 + .13 * k;
          M.bar([x, y, z], [X, Y, Z], .009, GREY, K.paint);
          // Lavender flowers open in whorls, with paler buds at the tip.
          M.turned(X,Z,[[.012,Y],[.016,Y+.056],[.006,Y+.135]],4,[[.32,.19,.48],[.58,.38,.82]],K.paint,undefined,false);
          if (!(M.detail < 0)) for (let j=0;j<12;j++) {
            const b=j*2.4+a, r=.041-.0016*j, y0=Y+.01*j;
            const p=(b,d,u)=>[X+Math.cos(b)*r*d,y0+u,Z+Math.sin(b)*r*d];
            leaf(M,[[X,y0,Z],p(b-.44,.8,.009),p(b,1,.029),p(b+.44,.8,.009)],tone([.48,.27,.74],.84+.04*j));
          }
        }
      } else {
        const r = .16 + .1 * hash(h, 11), u = .2 + .19 * hash(h, 12) + .2 * tall;
        for (let i = 0; i < 6; i++) {
          const a = i * 2.4 + h * 6, q = r * Math.sqrt((i + .5) / 6);
          const X = x + Math.cos(a) * q, Z = z + Math.sin(a) * q, Y = y + u * (1.2 - .48 * q / r);
          blade(M, x, z, y, a, r, u * .52, .063, g);
          M.bar([x, y, z], [X, Y, Z], .009, g, K.paint);
          blade(M, (x + X) / 2, (z + Z) / 2, (y + Y) / 2, a + 1, .1, .055, .035, tone(g, 1.18));
          bloom(M, X, Y, Z, .046 + .026 * hash(h, i, 15), tone(c, .85 + .3 * hash(h, i, 16)), [.96, .62, .08]);
        }
      }
    }
    const edge = (M, a, b, h, style) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / (style === 'board' ? 1.2 : .24))); for (let i = 0; i < n; i++) { const p = [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n], q = [a[0] + (b[0] - a[0]) * (i + (style === 'board' ? 1 : .88)) / n, a[1] + (b[1] - a[1]) * (i + (style === 'board' ? 1 : .88)) / n]; M.bar([p[0], M.drop(...p) + .035, p[1]], [q[0], M.drop(...q) + .035, q[1]], style === 'board' ? .05 : .09, style === 'board' ? TIMBER : tone(style === 'stone' ? STONE : BRICK, .8 + .35 * hash(h, i, 77)), style === 'board' ? K.wood : K.concrete); } };

    /** A border of flowers against a wall or a fence: l by d, the tall ones behind (-z). */
    P.gardenBorder = (M, h, e = {}) => { const l = e.l || 3, d = e.d || .9, cols = pick(BLOOM, hash(h, 30)).concat(hash(h, 31) < .6 ? pick(BLOOM, hash(h, 32)) : []); ground(M, -l / 2, l / 2, -d / 2, d / 2, .025, SOIL); edge(M, [-l / 2, d / 2], [l / 2, d / 2], h, pick(['brick', 'stone', 'board'], hash(h, 33))); const rows = Math.max(1, Math.round(d / .5)), n = Math.max(1, Math.round(l / .5)); for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) { const k = hash(h, i, j + 34); if (k < .08) continue; plant(M, -l / 2 + (i + .5 + (k - .5) * .5) * l / n, -d / 2 + (j + .5 + (hash(h, i, j + 60) - .5) * .4) * d / rows, k + i * .37 + j, rows > 1 ? 1 - j / (rows - 1) : .3, cols); } };
    function floweringShrub(M, x, z, y, h, r, c, b) {
      const t = .46 + .18 * h;
      mound(M, x, z, y, r*.86, t, c, 8);
      for (let j = 0; j < 11; j++) {
        const a = j*2.4 + h*6, q = r * Math.sqrt((j+.5)/11);
        const X = x + Math.cos(a)*q, Z = z + Math.sin(a)*q;
        const Y = y + t*(1.1 - .48*(q/r)**2);
        M.bar([x,y+.1,z], [X,Y,Z], .014, c, K.paint);
        for (const s of [-1,1]) blade(M,X,Z,Y-.04,a+s,.12,.05,.056,tone(c,1.4));
        bloom(M,X,Y,Z,.095,tone(b,.87+.25*hash(h,j)),[1,.77,.17]);
      }
    }
    /** Shrubs along a foundation: clipped, loose and in flower by turns. */
    P.gardenShrubs = (M, h, e = {}) => { const l = e.l || 3, d = e.d || .9; ground(M, -l / 2, l / 2, -d / 2, d / 2, .025, [.3, .2, .12]); const n = Math.max(1, Math.round(l / .85)); for (let i = 0; i < n; i++) { const x = -l / 2 + (i + .5) * l / n, k = hash(h, i, 41), r = .3 + .12 * hash(h, i, 42), z = (hash(h, i, 43) - .5) * (d - 2 * r) * .6, y = M.drop(x, z), c = k < .35 ? BOX : tone(pick(LEAF, hash(h, i, 44)), .8); if (k < .2) { M.turned(x, z, [[.28, y], [.3, y + .15], [.16, y + .8], [.01, y + 1.25]], 9, [tone(c, .7), c, tone(c, 1.2)], K.paint, [0, .05, 1], false); continue; }
        if (k > .6) floweringShrub(M,x,z,y,k,r,c,pick(pick(BLOOM, hash(h,46)), hash(h,i,47)));
        else mound(M, x, z, y, r, .5 + .3 * hash(h, i, 45), c, 9);
      }
    };
    /** A hedge along x: l long, t high, w through; gap: [from, to] left open. */
    P.gardenHedge = (M, h, e = {}) => { const l = e.l || 4, t = e.t || .7, w = e.w || .36, n = Math.max(2, Math.round(l / .55)), c = tone(e.c || BOX, .9 + .3 * h), Y = (i) => M.drop(-l / 2 + l * i / n, 0), j = (i, k) => (hash(h * 31, i, k) - .5) * .045; for (let i = 0; i < n; i++) { const a = -l / 2 + l * i / n, b = -l / 2 + l * (i + 1) / n, ya = Y(i), yb = Y(i + 1), A = (s, k, q) => [a, ya + q + j(i, k), s * w / 2 * (q > .1 ? .92 : 1) + j(i, k + 5)], B = (s, k, q) => [b, yb + q + j(i + 1, k), s * w / 2 * (q > .1 ? .92 : 1) + j(i + 1, k + 5)]; for (const s of [-1, 1]) M.face([A(s, 1 + s, -.05), B(s, 1 + s, -.05), B(s, 3 + s, t), A(s, 3 + s, t)], tone(c, .85 + .3 * hash(h, i, s + 9)), K.paint, [0, .05, 1], [0, .1, s]); M.face([A(-1, 2, t), B(-1, 2, t), B(1, 4, t), A(1, 4, t)], tone(c, 1.35 + .2 * hash(h, i, 12)), K.paint, [0, .05, 1], [0, 1, 0]); if (!(M.detail < 0)) for (let k = 0; k < 9; k++) {
        const f = hash(h,i,k), x = a + (b-a)*f, s = k%2 ? 1 : -1;
        blade(M,x,s*w*.4,ya+(yb-ya)*f+t-.04,s*1.57+k*.3,.085,.055+.03*f,.032,tone(c,1.3+.4*f));
      }
      if (!i) M.face([A(-1, 0, -.05), A(1, 2, -.05), A(1, 4, t), A(-1, 2, t)], c, K.paint, [0, .05, 1], [-1, 0, 0]); if (i === n - 1) M.face([B(-1, 0, -.05), B(1, 2, -.05), B(1, 4, t), B(-1, 2, t)], c, K.paint, [0, .05, 1], [1, 0, 0]); } };
    /** Something clipped: a ball, a cone, a spiral, tiers, a bird. */
    P.gardenTopiary = (M, h, e = {}) => { const y = M.drop(0, 0), t = e.t ?? Math.floor(hash(h, 51) * 5), c = BOX, s = e.s || 1; const T = (r) => {
      if (!(M.detail < 0)) for (let j = 1; j < r.length; j++) {
        const [radius, height] = r[j];
        if (radius < .1) continue;
        for (let i = 0; i < 14; i++) {
          const a = i*TAU/14 + j*2.4 + h, q = radius*s*.93;
          blade(M, Math.cos(a)*q, Math.sin(a)*q, y+height*s, a, .064*s, .05*s, .03*s, tone(c,1.15+.4*hash(h,i,j)));
        }
      }
      M.turned(0, 0, r.map(([a, b]) => [a * s, y + b * s]), 11, [tone(c, .75), c, tone(c, 1.1), tone(c, 1.3), tone(c, 1.1), c, tone(c, 1.25)].slice(0, r.length - 1).concat(Array(Math.max(0, r.length - 8)).fill(c)), K.paint, [0, .05, 1], false); }; if (e.pot) M.turned(0, 0, [[.2, y], [.28, y + .36], [.3, y + .4], [.25, y + .4]], 12, [.6, .33, .2], K.concrete, [0, 0, 1], false); if (t === 0) T([[.2, 0], [.42, .22], [.46, .45], [.36, .72], [.02, .88]]); else if (t === 1) T([[.4, 0], [.42, .12], [.2, 1], [.01, 1.55]]); else if (t === 2) { M.bar([0, y, 0], [0, y + 1.3 * s, 0], .06, [.3, .22, .15], K.wood); for (const [u, r] of [[.25, .36], [.75, .28], [1.18, .2]]) M.turned(0, 0, [[.02, y + (u - r * .55) * s], [r * s, y + (u - r * .15) * s], [r * .94 * s, y + (u + r * .25) * s], [.02, y + (u + r * .6) * s]], 11, [tone(c, .7), c, tone(c, 1.3)], K.paint, [0, .05, 1], false); } else if (t === 3) { for (let i = 0; i < 18; i++) { const u = i / 18, a = u * TAU * 2.6, r = .3 * (1 - u) + .03; M.turned(Math.cos(a) * r * s, Math.sin(a) * r * s, [[.02, y + u * 1.4 * s], [(.16 - .08 * u) * s, y + (u * 1.4 + .09) * s], [.02, y + (u * 1.4 + .2) * s]], 6, [tone(c, .8), tone(c, 1.2)], K.paint, [0, .05, 1], false); } } else { T([[.3, 0], [.34, .3], [.2, .42]]); M.turned(0, 0, [[.04, y + .42 * s], [.2 * s, y + .58 * s], [.17 * s, y + .8 * s], [.03, y + .92 * s]], 9, c, K.paint, [0, .05, 1], false); mound(M, .17 * s, 0, y + .86 * s, .1 * s, .18 * s, tone(c, 1.1), 7); M.bar([.24 * s, y + .95 * s, 0], [.36 * s, y + .93 * s, 0], .03, c, K.paint); leaf(M, [[-.12 * s, y + .66 * s, -.03], [-.42 * s, y + .98 * s, -.1], [-.46 * s, y + .9 * s, 0], [-.42 * s, y + .98 * s, .1], [-.12 * s, y + .66 * s, .03]], tone(c, 1.2)); } }; // a pigeon, with luck
    function rose(M, x, z, h, up, r) {
      const y = M.drop(x,z), C = pick(BLOOM.slice(0,4), hash(h,52)), g = [.13,.28,.09];
      if (up) M.bar([x,y,z], [x,y+up,z], .035, [.3,.25,.15], K.wood);
      for (let i = 0; i < 4; i++) {
        const a = i * 2.4 + h;
        mound(M, x + Math.cos(a)*r*.4, z + Math.sin(a)*r*.4, y+up+r*.12*i, r*.46, r*.83, tone(g,.76+.15*i), 5);
        if (!(M.detail < 0)) for(let j=0;j<6;j++){
          const b=a+j*2.4, d=r*(.39+.27*hash(h,i,j));
          blade(M,x+Math.cos(b)*d,z+Math.sin(b)*d,y+up+r*(.24+.12*i),b,.13,.06+.087*hash(h,j,i),.056,tone(g,.85+.5*hash(j,i,h)));
        }
      }
      for (let i = 0; i < 8; i++) {
        const a = i * 2.4 + h * 7, q = r * Math.sqrt((i + .5) / 8);
        const X = x + Math.cos(a)*q, Z = z + Math.sin(a)*q, Y = y + up + r*(1.7 - .92*(q/r)**2);
        M.bar([x,y+up,z], [X,Y,Z], .009, g, K.paint);
        for (const b of [-1,1]) {
          blade(M,X,Z,Y-.025,a+b,.1,.046,.043,tone(g,1.3));
          blade(M,(x+X)*.5,(z+Z)*.5,(y+up+Y)*.5,a+b*.55,.18,.09,.062,g);
        }
        bloom(M,X,Y,Z,.079,C[i%2]);
        bloom(M,X,Y+.023,Z,.048,tone(C[i%2],1.22));
      }
    }
    P.gardenRoses = (M, h, e = {}) => {
      const R = e.r || 1, n = 16;
      for (let i = 0; i < n; i++) {
        const a = i / n * TAU, b = (i + 1) / n * TAU, p = (t, r) => [Math.cos(t) * r, M.drop(Math.cos(t) * r, Math.sin(t) * r) + .03, Math.sin(t) * r];
        M.face([p(a, 0), p(a, R), p(b, R)], SOIL, K.gravel, [0, 0, 1], [0, 1, 0]);
        M.bar(p(a, R + .04), p(b, R + .04), .09, tone(STONE, .8 + .3 * hash(h, i)), K.concrete);
      }
      rose(M,0,0,h,.85,.26);
      const m = Math.max(4, Math.round(R * 5));
      for (let i = 0; i < m; i++) {
        const a = i / m * TAU + h;
        rose(M,Math.cos(a)*R*.68,Math.sin(a)*R*.68,h,0,.2+.05*hash(h,i,4));
      }
    };
    /** A garden of gravel: grasses, grey leaves and stones set in it. */
    P.gardenGravel = (M, h, e = {}) => { const l = e.l || 3, d = e.d || 2; ground(M, -l / 2, l / 2, -d / 2, d / 2, .025, tone(GRAVEL, .9 + .2 * h)); for (const s of [-1, 1]) { edge(M, [-l / 2, s * d / 2], [l / 2, s * d / 2], h + s, 'board'); edge(M, [s * l / 2, -d / 2], [s * l / 2, d / 2], h + s * 2, 'board'); } const n = Math.round(l * d * .9); for (let i = 0; i < n; i++) { const x = (hash(h, i, 53) - .5) * (l - .5), z = (hash(h, i, 54) - .5) * (d - .5), y = M.drop(x, z) + .02, k = hash(h, i, 55); if (k < .3) { const r = .12 + .22 * hash(h, i, 56); M.turned(x, z, [[r, y - .03], [r * 1.05, y + r * .35], [r * .7, y + r * .7], [.02, y + r * .82]], 6, [tone(STONE, .8), tone(STONE, .95), tone(STONE, 1.1)], K.stone, [0, 0, 1], false); } else if (k < .7) for (let j = 0; j < 12; j++) blade(M, x, z, y, j * 2.4 + i, .22 + .2 * hash(h, i, j), .35 + .35 * hash(h, j, i), .009, tone([.56, .52, .32], .75 + .5 * hash(h, j, i + 3))); else { mound(M, x, z, y, .17, .17, GREY, 7); if (k > .85) for (let j = 0; j < 7; j++) blade(M, x, z, y + .06, j * .9, .26, .2, .03, [.34, .44, .36]); } } };
    /** The way from the door to the street: from z = 0 to z = l. style: 0 flags, 1 brick, 2 gravel between boards, 3 stepping stones. */
    P.gardenPath = (M, h, e = {}) => {
      const l = e.l || 3, w = e.w || 1, t = e.t ?? Math.floor(hash(h, 57) * 4), n = Math.max(1, Math.round(l / (t === 3 ? .62 : t === 0 ? .6 : 1))); for (let i = 0; i < n; i++) { const a = l * i / n, b = l * (i + 1) / n, q = .96 + .1 * hash(h, i, 58), up = .045; if (t === 3) { const x = (hash(h, i, 59) - .5) * .12, z = (a + b) / 2, r = .24 + .05 * hash(h, i, 61), R = []; for (let j = 0; j < 8; j++) { const A = j / 8 * TAU, k = r * (.88 + .24 * hash(h, i, j + 70)); R.push([x + Math.cos(A) * k * 1.25, M.drop(x, z) + up, z + Math.sin(A) * k]); } M.face(R, tone(STONE, q), K.stone, [0, 0, 1], [0, 1, 0]); continue; }
        const P2 = (x, z, u = up) => [x, M.drop(x, z) + u, z], W = w / 2; if (t === 0) { const c = hash(h, i, 60) < .5 ? .1 : -.14; for (const [x0, x1] of [[-W, c * w - .01], [c * w + .01, W]]) M.face([P2(x0, a + .01), P2(x1, a + .01), P2(x1, b - .01), P2(x0, b - .01)], tone(STONE, q * (.92 + .16 * hash(h, i, x0 * 9))), K.stone, [0, 0, 1], [0, 1, 0]); M.face([P2(-W, a, .02), P2(W, a, .02), P2(W, b, .02), P2(-W, b, .02)], [.3, .27, .22], K.gravel, [0, 0, 1], [0, 1, 0]); } else M.face([P2(-W, a), P2(W, a), P2(W, b), P2(-W, b)], t === 1 ? tone(BRICK, q) : tone(GRAVEL, q), t === 1 ? K.brick : K.gravel, [0, 0, 1], [0, 1, 0]); }
      if (t === 1 || t === 2) for (const s of [-1, 1]) edge(M, [s * (w / 2 + .03), 0], [s * (w / 2 + .03), l], h + s, t === 1 ? 'brick' : 'board'); };
    /** A bower over the path, and what climbs it. */
    P.gardenArbor = (M, h) => { const y = M.drop(0, 0), c = hash(h, 62) < .5 ? [.86, .85, .8] : TIMBER, g = [.15, .28, .1], C = pick(BLOOM, hash(h, 63)); for (const x of [-.65, .65]) for (const z of [-.3, .3]) M.bar([x, M.drop(x, z) - .1, z], [x, y + 2.15, z], .07, c, K.wood); for (const z of [-.3, .3]) M.bar([-.85, y + 2.18, z], [.85, y + 2.18, z], .08, c, K.wood); for (let i = 0; i < 6; i++) M.bar([-.75 + i * .3, y + 2.24, -.5], [-.75 + i * .3, y + 2.24, .5], .045, c, K.wood); for (const x of [-.65, .65]) for (let i = 1; i < 6; i++) M.bar([x, y + i * .34, -.3], [x, y + i * .34, .3], .025, c, K.wood); for (let i = 0; i < 26; i++) { const u = i / 25, a = u < .4 ? [-.68, .2 + u * 4.9] : u > .6 ? [.68, .2 + (1 - u) * 4.9] : [(u - .5) * 6.8, 2.24], x = a[0] + (hash(h, i, 64) - .5) * .16, z = (hash(h, i, 65) - .5) * .6, r = .13 + .09 * hash(h, i, 66); mound(M, x, z, y + a[1] - .06, r, r * 1.3, tone(g, .8 + .5 * hash(h, i, 67)), 5); blade(M,x,z,y+a[1],i*2.4,.21,.09,.065,g); if (i % 2) bloom(M, x + .05, y + a[1] + r, z + .08, .075, C[i % 2]); } };
    /** A pond between stones, with lilies and reeds. */
    function lily(M,x,z,y,flower) {
      const n=M.detail>0?28:12;
      for (let i = 0; i < n; i++) {
        const p = j => [x+.12*Math.cos(j*5.7/n),y+.014+.002*Math.sin(j*5.7/n*4),z+.12*Math.sin(j*5.7/n)];
        leaf(M, [[x,y+.01,z],p(i),p(i+1)], tone([.16,.34,.12],.95+.11*(i%2)));
        if (M.detail>0 && i%2===0) leaf(M,[[x,y+.011,z],p(i),p(i+.16)],[.32,.49,.17]);
      }
      if (flower) {
        bloom(M,x,y+.014,z,.078,[.94,.58,.72]);
        bloom(M,x,y+.035,z,.052,[1,.86,.9],[1,.69,.08]);
      }
    }
    function reeds(M, x, z, y, h) {
      for (let i = 0; i < 12; i++) {
        const a = i * 2.4, X = x + .09 * Math.cos(a), Z = z + .09 * Math.sin(a);
        const t = .55 + .33 * hash(h, i, 74), g = tone([.26,.4,.13], .82 + .35 * hash(h,i));
        blade(M, X, Z, y, a, .08 + .16 * hash(h,i,2), t, .024, g);
        if (i % 4) continue;
        M.bar([X,y,Z], [X,y+t+.23,Z], .012, g, K.paint);
        M.turned(X, Z, [[.006,y+t], [.024,y+t+.02], [.021,y+t+.18], [.007,y+t+.2]],
          5, [[.22,.13,.08], [.39,.21,.09], [.55,.34,.18]], K.paint);
      }
    }
    function alpine(M, x, z, y, h) {
      const c = pick(pick(BLOOM, hash(h,78)), h);
      for (let i = 0; i < 12; i++) {
        const a = h * TAU + i * 2.4, f = i / 12;
        blade(M, x, z, y, a, .14 - .09*f, .035 + .08*f, .043, tone([.21,.4,.27], .78 + .5*f));
        if (i % 4) continue;
        const tip = [x + Math.cos(a)*.08, y+.14+.045*hash(h,i), z + Math.sin(a)*.08];
        M.bar([x,y,z], tip, .007, LEAF[0], K.paint);
        bloom(M, ...tip, .041, c, [.99,.64,.14]);
      }
    }
    P.gardenPond = (M, h, e = {}) => { const R = e.r || 1.1, n = 18, rr = (i) => R * (.82 + .26 * hash(h, i % n, 68)), y = Math.min(...[0, 1, 2, 3].map((i) => M.drop(Math.cos(i * 1.57) * R, Math.sin(i * 1.57) * R))) + .04, p = (i, k = 1) => { const a = i / n * TAU; return [Math.cos(a) * rr(i) * k * 1.2, y, Math.sin(a) * rr(i) * k]; }; M.face(Array.from({ length: n }, (_, i) => p(i)), [.05, .11, .1], K.water, [0, .9, 1], [0, 1, 0]); for (let i = 0; i < n; i++) { const q = p(i, 1.04), r = .15 + .09 * hash(h, i, 69), g = M.drop(q[0], q[2]); M.turned(q[0], q[2], [[r, g - .1], [r * 1.05, y + .05], [r * .7, y + .12], [.02, y + .15]], 6, [tone(STONE, .75), tone(STONE, .9 + .2 * hash(h, i, 71)), tone(STONE, 1.1)], K.stone, [0, 0, 1], false); } for (let i = 0; i < 5; i++) { const a = hash(h, i, 72) * TAU, k = R * .6 * Math.sqrt(hash(h, i, 73)), x = Math.cos(a) * k, z = Math.sin(a) * k; lily(M,x,z,y,i<2); } reeds(M, R*.74, R*.56, y, h); };
    /** A rockery: stones in tiers, and small bright things between them. */
    P.gardenRockery = (M, h, e = {}) => { const R = e.r || 1; for (let i = 0; i < 16; i++) { const a = i * 2.4, k = R * Math.sqrt(i / 16), x = Math.cos(a) * k * 1.2, z = Math.sin(a) * k, t = .5 * (1 - k / R) + .12, r = .2 + .14 * hash(h, i, 75), y = M.drop(x, z); M.turned(x, z, [[r * 1.1, y - .08], [r, y + t * .7], [r * .6, y + t], [.02, y + t + .03]], 6, [tone(STONE, .75), tone(STONE, .8 + .35 * hash(h, i, 76)), tone(STONE, 1.05)], K.stone, [0, 0, 1], false); if (i % 2) alpine(M, x + r * .8, z + r * .5, y + t * .5, hash(h,i,79)); } };

    /* ------------------------------------------------------------------------------------------ to eat */
    const canes = (M, x, z, y, t) => M.bar([x, y - .05, z], [x, y + t, z], .018, [.6, .5, .3], K.wood);
    function nightshade(M,x,z,y,h,purple) {
      const g=purple?[.22,.33,.12]:[.14,.37,.105], t=.64+.13*hash(h,3);
      M.bar([x,y,z],[x,y+t,z],.02,g,K.paint);
      for(let i=0;i<8;i++){
        const a=h*TAU+i*2.4, Y=y+t*(.36+.087*i), X=x+.12*Math.cos(a), Z=z+.12*Math.sin(a);
        M.bar([x,Y-.095,z],[X,Y,Z],.012,g,K.paint);
        for(const s of [-1,1]) blade(M,X,Z,Y,a+s*.86,.14,.046,purple?.078:.048,tone(g,.88+.28*hash(h,i)));
        if(i>=5){ bloom(M,X,Y,Z,.04,purple?[.69,.42,.84]:[.98,.96,.82],[1,.68,.08]); continue; }
        const col=purple?[.29,.092,.32]:pick([[.82,.08,.035],[.99,.56,.045],[.34,.57,.09]],hash(h,i,44));
        const rings=purple?[[.009,Y-.19],[.055,Y-.159],[.06,Y-.1],[.024,Y-.03],[.035,Y-.024],[.006,Y]]:
          [[.025,Y-.126],[.058,Y-.112],[.069,Y-.04],[.05,Y-.018],[.01,Y]];
        M.turned(X,Z,rings,6,rings.slice(1).map((_,j)=>j===rings.length-2?g:tone(col,.72+.19*j)),K.paint);
      }
    }
    const GROW = {
      pepper(M,x,z,y,h) { nightshade(M,x,z,y,h,false); },
      aubergine(M,x,z,y,h) { nightshade(M,x,z,y,h,true); },
      beet(M,x,z,y,h) {
        M.turned(x,z,[[.04,y-.015],[.058,y+.024],[.015,y+.067]],7,[.43,.075,.16],K.paint);
        for(let i=0;i<7;i++){
          const a=i*2.4+h, X=x+.046*Math.cos(a), Z=z+.046*Math.sin(a), Y=y+.115+.05*hash(h,i);
          leaf(M,[[x,y+.045,z],[X-.01*Math.sin(a),Y,Z+.01*Math.cos(a)],[X+.01*Math.sin(a),Y,Z-.01*Math.cos(a)]],[.74,.09,.23]);
          blade(M,X,Z,Y,a,.125,.095+.072*hash(h,i),.05,tone([.22,.34,.13],.81+.31*hash(i,h)));
        }
      },
      lettuce(M, x, z, y, h) {
        const c = hash(h, 1) < .35 ? [.42, .13, .14] : [.35, .57, .12];
        for (let i = 0; i < 14; i++) {
          const f = i / 14, a = h * 7 + i * 2.4;
          blade(M, x, z, y, a, .145 - .12 * f, .065 + f * .09 + .026 * hash(h, i), .066 - .025 * f, tone(c, .78 + f * .58));
        }
      },
      cabbage(M, x, z, y, h) {
        const c = hash(h, 1) < .3 ? [.36, .2, .4] : [.31, .49, .34];
        M.turned(x, z, [[.06, y + .02], [.112, y + .12], [.084, y + .19], [.004, y + .22]], 7, [c, tone(c, 1.25), tone(c, 1.45)], K.paint, undefined, false);
        for (let i = 0; i < 10; i++) {
          const a = i * 2.4 + h * 6;
          blade(M, x, z, y, a, i < 6 ? .22 : .121, i < 6 ? .09 + .06 * hash(h, i) : .195, .084, tone(c, .77 + .05 * i));
        }
      },
      carrot(M, x, z, y, h) {
        M.turned(x, z, [[.018, y - .01], [.025, y + .02], [.007, y + .035]], 5, [.9, .32, .035], K.paint);
        for (let i = 0; i < 4; i++) {
          const a = i * 1.6 + h * 9, t = .16 + .08 * hash(h, i), c = tone([.2, .43, .11], 1 + .07 * i);
          blade(M, x, z, y + .025, a, .092, t, .012, c);
          for (const side of [-1, 1]) {
            blade(M, x + Math.cos(a)*.05, z + Math.sin(a)*.05, y+.025+t*.92, a+side*1.1, .065, .052, .013, c);
            if (M.detail > 0) for (const f of [.29,.58]) {
              blade(M, x + Math.cos(a)*.05*f, z + Math.sin(a)*.05*f, y+.025+t*.92*f, a+side*1.35, .057, .05, .008, c);
            }
          }
        }
      },
      leek(M, x, z, y, h) {
        M.turned(x,z,[[.026,y],[.021,y+.09],[.019,y+.16]],6,[[.85,.88,.75],[.56,.71,.43]],K.paint);
        for (let i = 0; i < 7; i++) {
          const a = (i%2)*Math.PI + h*TAU + i*.13;
          blade(M,x,z,y+.12,a,.07+.026*i,.31-.033*i,.024,tone([.22,.4,.27],1.24-.07*i));
        }
      },
      tomato(M, x, z, y, h) {
        canes(M, x, z, y, 1.35);
        const g = [.17, .35, .09];
        M.bar([x, y, z], [x + .022, y + 1.24, z], .022, g, K.paint);
        for (let i = 0; i < 8; i++) {
          const a = i * 2.4 + h * 5, Y = y + .2 + i * .14, X = x + .13 * Math.cos(a), Z = z + .13 * Math.sin(a);
          M.bar([x + .014, Y, z], [X, Y + .08, Z], .012, g, K.paint);
          for (let j = -1; j <= 1; j++) blade(M, X, Z, Y + .08, a + j * 1.12, .13, .018, .052, tone(g, .76 + .38 * hash(h, i, j)));
          blade(M, x, z, Y, a - 1.2, .19, .09, .065, tone(g, 1.18));
          if (i >= 6) { bloom(M, X, Y + .08, Z, .029, [.98, .76, .04]); continue; }
          const c = pick([[.82, .065, .024], [.95, .29, .035], [.49, .62, .1]], clamp((i + hash(h, i) * 3) / 9, 0, .99));
          const r = .035 + .017 * hash(h, i, 3);
          M.turned(X, Z, [[.005, Y + .08 - 2*r], [r, Y + .08 - r], [r * .8, Y + .07], [.005, Y + .08]], 6, [tone(c, .77), c, tone(c, 1.15)], K.paint, undefined, false);
        }
      },
      beans(M, x, z, y, h, r = .45) {
        for (let i = 0; i < 7; i++) {
          const a = i * TAU / 7, g = tone([.17, .36, .09], .86 + .34 * hash(h, i));
          const point = (u) => [x + Math.cos(a) * r * (1-u), y + 1.87 * u, z + Math.sin(a) * r * (1-u)];
          M.bar(point(0), point(1), .022, [.6, .5, .3], K.wood);
          for (let j = 0; j < 8; j++) {
            const [X, Y, Z] = point((j + .23 + .64*hash(h,i,j)) / 9), b = a + .6 * Math.sin(j * 2.4 + h * 7);
            for (let k = -1; k <= 1; k++) blade(M, X, Z, Y, b + k * 1.1, .16, .03 + .11*hash(h,j,k), .068, tone(g, 1 + .12 * k));
            if (j % 3 === 1) {
              bloom(M, X, Y, Z, .043, [.92, .14, .06]);
              M.turned(X, Z, [[.002, Y - .17], [.014, Y - .11], [.008, Y]], 4, [.44, .62, .12], K.paint, undefined, false);
            }
          }
        }
      },
      pumpkin(M, x, z, y, h) {
        for (let i = 0; i < 9; i++) {
          const a = i * 2.4 + h, q = .11 + .12 * hash(h, i);
          const X = x + Math.cos(a) * q, Z = z + Math.sin(a) * q;
          M.bar([x, y, z], [X, y + .08, Z], .014, [.32, .43, .09], K.paint);
          for (let j = -1; j <= 1; j++) blade(M, X, Z, y + .08, a + j * .58, j ? .16 : .22, .08, .076, tone([.18, .34, .12], .8 + .4 * hash(h, i, j)));
        }
        for (let i = 0; i < 2; i++) {
          const a = h * 9 + i * 2.6, X = x + Math.cos(a) * .3, Z = z + Math.sin(a) * .3, r = .12 + .07 * hash(h, i, 3);
          // Fluted fruit with a recessed shoulder and a crooked stalk.
          const n = M.detail < 0 ? 8 : 16;
          const rib = j => {
            const b = TAU * j / n, R = r * (j % 2 ? .84 : 1);
            return [[.12, 0], [.92, .34], [1, .92], [.62, 1.32], [.06, 1.17]].map(([d,t]) => [X + Math.cos(b)*R*d, y + r*t, Z + Math.sin(b)*R*d]);
          };
          let prev = rib(0);
          for (let j = 1; j <= n; j++) {
            const next = rib(j);
            for (let k = 0; k < 4; k++) M.face([prev[k], prev[k+1], next[k+1], next[k]], tone([.95,.34,.035], .72 + k * .08 + (j % 2) * .11), K.paint);
            prev = next;
          }
          M.bar([X, y + r * 1.15, Z], [X + .03, y + r * 1.6, Z], .03, [.35, .4, .18], K.paint);
        }
      },
      corn(M, x, z, y, h) {
        const t = 1.3 + .4 * hash(h, 1), g = [.24, .42, .13];
        M.bar([x, y, z], [x, y + t, z], .034, g, K.paint);
        for (let i = 0; i < 8; i++) {
          const a = i * 2.8 + h * 6 + .38 * hash(h, i), k = (i + 1) / 10;
          const l = .54 - .22*k, Y = y + k*t, c = tone(g, .82 + .46*k);
          const at = (d, w, up) => [x + Math.cos(a)*l*d - Math.sin(a)*w, Y + up, z + Math.sin(a)*l*d + Math.cos(a)*w];
          for (const side of [-1,1]) {
            const edge = at(.52,side*.052,.23+.1*k), mid = at(.52,0,.21+.1*k);
            leaf(M, [[x,Y,z], mid, edge], tone(c,.86));
            leaf(M, [mid, edge, at(1,0,.09+.26*k)], tone(c,1.13));
          }
        }
        M.turned(x + .04, z, [[.01, y + .62], [.042, y + .7], [.035, y + .84], [.01, y + .9]], 6, [g, [.6,.69,.21], [.98,.71,.12]], K.paint);
        for (let i = 0; i < 6; i++) blade(M, x, z, y + t, i * 2.4, .095, .21 + .08*hash(h,i), .011, [.8,.62,.24]);
      },
      strawberry(M, x, z, y, h) {
        for (let i = 0; i < 5; i++) {
          const a = i * 2.4 + h * 9, X = x + Math.cos(a) * .094, Z = z + Math.sin(a) * .094, Y = y + .045 + .053 * hash(h,i);
          M.bar([x,y,z], [X,Y,Z], .008, LEAF[1], K.paint);
          for (let j = -1; j <= 1; j++) blade(M, X, Z, Y, a + j * 1.2, .09, .025, .036, LEAF[(i+3+j)%3]);
          if (i % 2) bloom(M, X, Y+.006, Z, .031, [.98,.96,.93], [.96,.67,.05]);
          else M.turned(X, Z, [[.003,Y-.048],[.024,Y-.02],[.017,Y-.005],[.003,Y]], 6, [[.68,.04,.035],[.91,.07,.04],LEAF[1]], K.paint);
        }
      },
      herbs(M, x, z, y, h) {
        for (let i = 0; i < 5; i++) {
          const a = i * 2.4 + h, t = .17 + .13 * hash(h,i), X = x + .076*Math.cos(a), Z = z + .076*Math.sin(a);
          M.bar([x,y,z],[X,y+t,Z],.009, LEAF[1], K.paint);
          for (let j = 1; j <= 3; j++) for (const side of [0, Math.PI]) {
            blade(M, x+(X-x)*j/3, z+(Z-z)*j/3, y+t*j/3, a+side+j*1.57, .095-.012*j, .045, .029, tone(LEAF[1],.8+.17*j));
          }
        }
      },
      chard(M, x, z, y, h) {
        const stalk = pick([[.8,.1,.2],[.9,.7,.1],[.9,.9,.85]], hash(h,1));
        for (let i = 0; i < 8; i++) {
          const a = i*2.4+h, f = i/8, u = Math.cos(a), v = Math.sin(a);
          const X = x + u*(.09-.06*f), Z = z + v*(.09-.06*f), Y = y+.11+.06*f;
          const len = .19-.13*f, rise = .12+.175*f;
          M.bar([x,y,z],[X,Y,Z],.016,stalk,K.paint);
          blade(M,X,Z,Y,a,len,rise,.073,tone([.15,.34,.13],.8+.56*f));
          if (!(M.detail < 0)) {
            const tip = [X+u*len*.54,Y+rise*.7+.022,Z+v*len*.54];
            leaf(M, [[X-v*.009,Y,Z+u*.009],[X+v*.009,Y,Z-u*.009],tip],tone(stalk,1.1));
          }
        }
      },
    };
    /** A bed of crops in rows along x, in boards or in the open ground. e: { l, d, crops, raised }. */
    P.gardenBed = (M, h, e = {}) => {
      const l = e.l || 2.4, d = e.d || 1.2, up = e.raised === false ? .09 : .3, base = M.drop(0, 0); let hi = base; for (const [x, z] of [[-l / 2, -d / 2], [l / 2, -d / 2], [l / 2, d / 2], [-l / 2, d / 2]]) hi = Math.max(hi, M.drop(x, z)); const y = hi + up; // level, whatever the ground does
      if (e.raised !== false) { const c = tone(TIMBER, .8 + .4 * hash(h, 81)), lo = -.35; for (const s of [-1, 1]) { for (let k = 0; k < 2; k++) { M.box(-l / 2 - .04, l / 2 + .04, k ? y - .14 : base + lo, k ? y + .03 : y - .15, s > 0 ? d / 2 : -d / 2 - .04, s > 0 ? d / 2 + .04 : -d / 2, tone(c, k ? 1 : .88), K.wood); M.box(s > 0 ? l / 2 : -l / 2 - .04, s > 0 ? l / 2 + .04 : -l / 2, k ? y - .14 : base + lo, k ? y + .03 : y - .15, -d / 2, d / 2, tone(c, k ? .95 : .84), K.wood); } for (const t of [-1, 1]) M.box(s * l / 2 - .05, s * l / 2 + .05, base + lo, y + .07, t * d / 2 - .05, t * d / 2 + .05, tone(c, .7), K.wood); } }
      const mix = e.crops || [pick(CROPS, hash(h, 82)), pick(CROPS, hash(h, 83))], soil = tone(SOIL, .9 + .3 * hash(h, 84)); M.box(-l / 2, l / 2, base - .3, y, -d / 2, d / 2, soil, K.gravel); if (e.raised === false) for (let i = 0; i < Math.round(d / .42); i++) { const z = -d / 2 + (i + .5) * d / Math.round(d / .42); M.face([[-l / 2, y, z - .14], [l / 2, y, z - .14], [l / 2, y + .05, z], [-l / 2, y + .05, z]], tone(soil, 1.1), K.gravel, [0, 0, 1], [0, 1, -.4]); M.face([[-l / 2, y + .05, z], [l / 2, y + .05, z], [l / 2, y, z + .14], [-l / 2, y, z + .14]], tone(soil, .85), K.gravel, [0, 0, 1], [0, 1, .4]); }
      const m = mix.length, W = l / m; mix.forEach((kind, k) => { const x0 = -l / 2 + W * k, n = Math.max(1, Math.floor((W - .12) / APART[kind])), rows = Math.max(1, Math.floor((d - .06) / ROWS[kind])); M.box(x0 + .05, x0 + .07, y, y + .22, d / 2 - .12, d / 2 - .1, [.85, .82, .7], K.wood); M.box(x0 + .01, x0 + .13, y + .18, y + .28, d / 2 - .11, d / 2 - .1, [.9, .88, .8], K.paint); // its label
        if (kind === 'beans') { GROW.beans(M, x0 + W / 2, 0, y, h, Math.min(W, d) * .42); return; }
        for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) { const k2 = hash(h + k, i, j + 85); if (k2 < .05) continue; GROW[kind](M, x0 + .06 + (i + .5) * (W - .12) / n + (k2 - .5) * .03, -d / 2 + (j + .5) * d / rows + (hash(h, i, j + 90) - .5) * .03, y + (e.raised === false ? .03 : 0), k2 + i * .31 + j * .7); } });
    };
    /** A greenhouse: a low wall, its frame, glass, a bench and what is on it. l by 2. */
    P.gardenGlass = (M, h, e = {}) => { const l = e.l || 2.6, w = 1.95, g = M.drop(0, 0), c = hash(h, 91) < .5 ? [.88, .88, .86] : [.14, .26, .18], X = l / 2, Z = w / 2, eh = g + 1.55, rh = g + 2.25, GL = [.5, .62, .6], bar = (a, b, t = .04) => M.bar(a, b, t, c, K.paint, [0, .4, 1]); M.box(-X, X, g - .3, g + .42, Z - .09, Z, BRICK, K.brick); M.box(-X, X, g - .3, g + .42, -Z, -Z + .09, BRICK, K.brick); M.box(-X, -X + .09, g - .3, g + .42, -Z, Z, BRICK, K.brick); ground(M, -X, X, -Z, Z, .03, STONE, K.concrete);
      for (const s of [-1, 1]) { M.face([[-X, g + .42, s * Z], [X, g + .42, s * Z], [X, eh, s * Z], [-X, eh, s * Z]], GL, K.glass, [.35, 1, 1], [0, 0, s]); M.face([[-X, eh, s * Z], [X, eh, s * Z], [X, rh, 0], [-X, rh, 0]], GL, K.glass, [.35, 1, 1], [0, 1, s]); const n = Math.round(l / .65); for (let i = 0; i <= n; i++) { const x = -X + l * i / n; bar([x, g + .42, s * (Z + .005)], [x, eh, s * (Z + .005)], .035); bar([x, eh, s * (Z + .005)], [x, rh + .005, 0], .035); } bar([-X, eh, s * Z], [X, eh, s * Z], .055); M.face([[s * X, g + .42, -Z], [s * X, g + .42, s < 0 ? Z : -.4], [s * X, eh, s < 0 ? Z : -.4], [s * X, eh, -Z]], GL, K.glass, [.35, 1, 1], [s, 0, 0]); M.face([[s * X, eh, -Z], [s * X, eh, Z], [s * X, rh, 0]], GL, K.glass, [.35, 1, 1], [s, 0, 0]); bar([s * X, eh, -Z], [s * X, eh, Z]); bar([s * X, eh, -Z], [s * X, rh, 0]); bar([s * X, eh, Z], [s * X, rh, 0]); }
      bar([-X - .05, rh, 0], [X + .05, rh, 0], .06); M.face([[X, g + .42, .4], [X, g + .42, Z], [X, eh, Z], [X, eh, .4]], GL, K.glass, [.35, 1, 1], [1, 0, 0]); for (const z of [-.4, .4]) bar([X, g, z], [X, rh - .25, z], .05); M.box(-X + .15, X - .3, g + .72, g + .77, -Z + .12, -.35, TIMBER, K.wood, undefined, true); const n = Math.floor((l - .6) / .28); for (let i = 0; i < n; i++) { const x = -X + .3 + i * .28; M.turned(x, -.6, [[.06, g + .77], [.085, g + .9]], 7, [.6, .33, .2], K.paint); mound(M, x, -.6, g + .88, .1, .2, tone(pick(LEAF, hash(h, i, 92)), 1), 5); if (i % 2) GROW.tomato(M, x, .55, g + .05, hash(h, i, 93)); } };
    P.gardenCompost = (M, h) => { const g = M.drop(0, 0), c = tone(TIMBER, .8 + .2 * h); for (let b = 0; b < 2; b++) { const x = -.55 + b * 1.1; for (let i = 0; i < 5; i++) { const y = g + .05 + i * .17; for (const s of [-1, 1]) { M.box(x + s * .5 - .015, x + s * .5 + .015, y, y + .12, -.5, .5, tone(c, .85 + .25 * hash(h, i, s + b)), K.wood); if (s < 0 || i < 3) M.box(x - .5, x + .5, y, y + .12, s * .5 - .015, s * .5 + .015, tone(c, .85 + .25 * hash(h, i, s + b + 4)), K.wood); } } M.turned(x, 0, [[.49, g], [.48, g + .4 + .2 * b], [.2, g + .62 + .2 * b], [.02, g + .7 + .2 * b]], 8, [.2, .15, .09], K.gravel, [0, 0, 1], false); for (let i = 0; i < 6; i++) blade(M, x + (hash(h, i, 94) - .5) * .5, (hash(h, i, 95) - .5) * .5, g + .5 + .2 * b, i, .14, .03, .05, pick([[.5, .42, .15], [.3, .4, .15], [.75, .4, .1]], hash(h, i, 96))); } };
    P.gardenButt = (M, h) => { const g = M.drop(0, 0), c = hash(h, 97) < .5 ? [.1, .17, .12] : [.38, .27, .17]; for (const x of [-.22, .22]) M.box(x - .08, x + .08, g - .1, g + .3, -.24, .24, BRICK, K.brick); M.turned(0, 0, [[.25, g + .3], [.3, g + .6], [.31, g + .85], [.27, g + 1.2], [.28, g + 1.23], [.02, g + 1.25]], 14, c, c[0] > .2 ? K.wood : K.paint, [0, .3, 1], false); M.bar([0, g + .42, .28], [0, g + .42, .37], .035, [.7, .55, .2], K.steel); M.turned(.5, .3, [[.11, g], [.13, g + .24], [.12, g + .24]], 10, [.25, .42, .3], K.enamel, [0, .4, 1], false); M.bar([.6, g + .1, .3], [.82, g + .28, .34], .03, [.25, .42, .3], K.paint); };
    /** A fruit tree, pruned to an open head; what hangs in it. */
    P.gardenFruit = (M, h, e = {}) => { const g = M.drop(0, 0), s = e.s || .85 + .35 * h, w = [.28, .22, .17], fruit = pick([[.75, .12, .08], [.55, .6, .15], [.85, .55, .1], [.3, .12, .28]], hash(h, 98)); M.turned(0, 0, [[.1 * s, g - .1], [.075 * s, g + .3], [.06 * s, g + 1 * s]], 7, w, K.wood, [0, 0, 1], false); if (!e.specimen) M.turned(0, 0, [[.5, g + .02], [.42, g + .07], [.1, g + .06]], 10, [.32, .23, .14], K.gravel, [0, 0, 1], false); for (let i = 0; i < 6; i++) { const a = i * 1.05 + h * 6, q = [Math.cos(a) * .75 * s, g + (1.7 + .3 * hash(h, i, 99)) * s, Math.sin(a) * .75 * s]; M.bar([0, g + .9 * s, 0], q, .05 * s, w, K.wood); for (let j = 0; j < 3; j++) { const b = a + (j - 1) * .5, k = (.55 + .22 * j) * s, x = Math.cos(b) * k, z = Math.sin(b) * k, y = g + (1.25 + .32 * ((j + i) % 3)) * s, r = (.3 + .1 * hash(h, i, j)) * s; M.bar(q,[x,y+r*.5,z],.026*s,w,K.wood);
        for (let k = 0; k < (M.detail < 0 ? 4 : 13); k++) {
          const u = b + k*2.4;
          blade(M,x+Math.cos(u)*r*.69,z+Math.sin(u)*r*.69,y+r*(.28+.78*hash(h,i,k)),u,(.17+.13*hash(h,k,i))*s,(.05+.2*hash(h,i,k))*s,.092*s,LEAF[k%4]);
        }
        M.turned(x, z, [[.05, y], [r, y + r * .5], [r * .8, y + r], [.03, y + r * 1.3]], 6, [tone(LEAF[i % 3], .9), tone(LEAF[i % 3], 1.15 + .2 * hash(h, j, i)), tone(LEAF[i % 3], 1.5)], K.paint, [0, .06, 1], false); for (let f = 0; f < 2; f++) { const u = f * 2.5 + i; M.turned(x + Math.cos(u) * r * .9, z + Math.sin(u) * r * .9, [[.005, y + r * .22], [.048, y + r * .22 + .045], [.005, y + r * .22 + .085]], 5, fruit, K.paint, [0, .5, 1]); } } } };
    /** A scarecrow, in somebody's old coat. */
    P.gardenScare = (M, h) => { const g = M.drop(0, 0), coat = pick([[.3, .25, .18], [.2, .26, .36], [.4, .16, .12]], h); M.bar([0, g - .2, 0], [0, g + 1.7, 0], .05, TIMBER, K.wood); M.bar([-.7, g + 1.3, 0], [.7, g + 1.34, 0], .04, TIMBER, K.wood); M.turned(0, 0, [[.3, g + .6], [.2, g + 1.1], [.19, g + 1.35], [.06, g + 1.42]], 8, coat, K.canvas); for (const s of [-1, 1]) M.bar([s * .15, g + 1.32, 0], [s * .6, g + 1.3, 0], .13, coat, K.canvas); M.turned(0, 0, [[.05, g + 1.42], [.13, g + 1.52], [.12, g + 1.66], [.03, g + 1.74]], 9, [.78, .66, .42], K.canvas); M.turned(0, 0, [[.26, g + 1.68], [.25, g + 1.7], [.12, g + 1.71], [.1, g + 1.86], [.01, g + 1.88]], 10, [.55, .42, .2], K.canvas); M.turned(.35, 0, [[.005, g + 1.38], [.05, g + 1.42], [.045, g + 1.49], [.005, g + 1.56]], 7, [.42, .44, .5], K.paint); };
    // Low bedding plants repeat hundreds of times in a knot garden.
    function bedding(M, x, z, y, h, colour) {
      for (let i = 0; i < 5; i++) {
        blade(M,x,z,y,i*TAU/5+h,.14,.11+.045*hash(h,i),.082,LEAF[i%3]);
      }
      for (const [u,v] of [[.012,0],[0,.012]]) {
        leaf(M, [[x-u,y,z-v],[x+u,y,z+v],[x,y+.118,z]], LEAF[0], [v,0,-u]);
      }
      const c = colour || pick(pick(BLOOM,h),hash(h,102));
      bloom(M,x,y+.115,z,.132,tone(c,.85+.3*h),[.96,.73,.22],true);
    }
    /** A knot garden: box in a pattern, its beds full of one thing each, gravel between, an urn in the middle. 9 m square. */
    P.gardenParterre = (M, h) => { const S = 4.5, sty = Math.floor(hash(h, 101) * 3); ground(M, -S, S, -S, S, .03, tone(GRAVEL, 1.05), K.gravel, 1.5); const hedge = (a, b, t = .38, w = .26) => { const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / .9)); for (let i = 0; i < n; i++) { const p = [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n], q = [a[0] + (b[0] - a[0]) * (i + 1) / n, a[1] + (b[1] - a[1]) * (i + 1) / n], y0 = M.drop(...p), y1 = M.drop(...q), dx = (q[0] - p[0]), dz = q[1] - p[1], l = Math.hypot(dx, dz), nx = -dz / l * w / 2, nz = dx / l * w / 2; for (const s of [-1, 1]) M.face([[p[0] + nx * s, y0, p[1] + nz * s], [q[0] + nx * s, y1, q[1] + nz * s], [q[0] + nx * s, y1 + t, q[1] + nz * s], [p[0] + nx * s, y0 + t, p[1] + nz * s]], tone(BOX, .9 + .2 * hash(h, i, s)), K.paint, [0, .05, 1], [nx * s, .1, nz * s]); M.face([[p[0] - nx, y0 + t, p[1] - nz], [q[0] - nx, y1 + t, q[1] - nz], [q[0] + nx, y1 + t, q[1] + nz], [p[0] + nx, y0 + t, p[1] + nz]], tone(BOX, 1.4), K.paint, [0, .05, 1], [0, 1, 0]); } };
      const C = pick(BLOOM, hash(h, 102)), D = pick(BLOOM, hash(h, 103)); for (const a of [-1, 1]) for (const b of [-1, 1]) { const q = (u, v) => [a * u, b * v], I = .75, O = S - .35; hedge(q(I, 1.7), q(I, O)); hedge(q(I, O), q(O, O)); hedge(q(O, O), q(O, I)); hedge(q(O, I), q(1.7, I)); { let p = q(1.7, I); for (let i = 1; i <= 4; i++) { const t = i / 4 * Math.PI / 2, n = q(I + .95 * Math.cos(t) * 1, I + .95 * Math.sin(t)); hedge(p, n); p = n; } } const mid = (I + O) / 2 + .2; if (sty === 0) { hedge(q(I + 1, I + 1), q(O, O), .32, .2); } else if (sty === 1) { let p = null; for (let i = 0; i <= 8; i++) { const t = i / 8 * TAU, n = q(mid + Math.cos(t) * .8, mid + Math.sin(t) * .8); if (p) hedge(p, n, .32, .2); p = n; } } else { hedge(q(mid - .95, mid), q(mid, mid + .95), .32, .2); hedge(q(mid, mid + .95), q(mid + .95, mid), .32, .2); hedge(q(mid + .95, mid), q(mid, mid - .95), .32, .2); hedge(q(mid, mid - .95), q(mid - .95, mid), .32, .2); }
        for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) { const u = I + .28 + i * .36, v = I + .28 + j * .36; if (u > O - .2 || v > O - .2 || Math.hypot(u - I, v - I) < 1.15) continue; const inn = sty === 0 ? u > v : Math.hypot(u - mid, v - mid) < .68, edgeOf = sty === 0 ? Math.abs(u - v) < .2 : Math.abs(Math.hypot(u - mid, v - mid) - .85) < .2; if (edgeOf) continue; const [x, z] = q(u, v), k = hash(h, i * a, j * b); bedding(M,x,z,M.drop(x,z),k,(inn ? C : D)[k < .5 ? 0 : 1]); } const [tx, tz] = q(O, O), y = M.drop(tx, tz); M.turned(tx, tz, [[.3, y], [.32, y + .2], [.15, y + .85], [.01, y + 1.25]], 9, [tone(BOX, .8), BOX, tone(BOX, 1.3)], K.paint, [0, .05, 1], false); }
      const y = M.drop(0, 0); M.turned(0, 0, [[.45, y], [.45, y + .12], [.26, y + .16], [.22, y + .6], [.34, y + .68], [.14, y + .74], [.12, y + .84], [.4, y + 1.12], [.44, y + 1.2], [.36, y + 1.2]], 16, [.72, .69, .62], K.stone, [0, 0, 1], false); mound(M, 0, 0, y + 1.14, .34, .36, LEAF[1], 9); for (let i = 0; i < 9; i++) mound(M, Math.cos(i * 2.4) * .24, Math.sin(i * 2.4) * .24, y + 1.36, .06, .08, C[i % 2], 5); };
    Object.assign(specimens, GROW);
    for (const k of ['grass','foxglove','lavender','daisy']) {
      specimens[k] = (M,x,z,y,h) => plant(M,x,z,h,k === 'foxglove' ? 1 : .3,k === 'daisy' ? BLOOM[3] : pick(BLOOM,h),k);
    }
    specimens.flowering = (M,x,z,y,h) => floweringShrub(M,x,z,y,h,.38,LEAF[2],pick(pick(BLOOM,h),hash(h,46)));
    specimens.bedding = bedding;
    specimens.sunflower = sunflower;
    specimens.tulip = (M,x,z,y,h) => springFlowers(M,x,z,y,h,true);
    specimens.poppy = (M,x,z,y,h) => springFlowers(M,x,z,y,h,false);
    specimens.reeds = reeds;
    specimens.alpine = alpine;
    specimens.rose = (M,x,z,y,h) => rose(M,x,z,h,0,.24);
    specimens.standard = (M,x,z,y,h) => rose(M,x,z,h,.85,.26);
    specimens.lily = (M,x,z,y) => lily(M,x,z,y,true);
    specimens.fruit = (M,x,z,y,h) => P.gardenFruit(M,h,{specimen:true});
    specimens.topiary = (M,x,z,y,h) => P.gardenTopiary(M,h);
    specimens.hedge = (M,x,z,y,h) => P.gardenHedge(M,h,{l:1.6});
    return P;
  }

  /* ---------------------------------------------------------------------------------------------------- where they are */
  /** Where the facade shader puts the door of a house's street wall w long (buildings.js bkWall): in the middle bay, or the first of two. */
  const doorAt = (w) => { const usable = w - 1.6, n = Math.max(1, Math.floor(usable / 2.5 + .3)), bay = usable / n; return n % 2 ? 0 : .5 * bay - usable / 2; };
  /** X: what cityworks.js lends the furniture's other modules; shed: whether there is a shed to put on an allotment. → { gardens: [{ kind, x, z, yaw, … }] } */
  function place(X) {
    const { S, seed, zone, roadGap, nearB, near, take, dry, ground, props: list, roads, buildings } = X, many = clamp((S.gardens ?? 60) / 60, 0, 1.67), out = { gardens: [], camps: [] }; if (!(many > 0) || (S.furniture ?? 60) <= 0) return out; const rnd = (...a) => hash(seed % 977 + 3.1, a[0] * 1.37 + (a[1] || 0) * 17.3, a[2] || 0);
    const groups = new Map(); for (const b of buildings) { const k = b.parcel ?? b.id; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(b); } const wear = (S.wear ?? 35) / 100;
    let n = 0; for (const b of buildings) {
      n++; if (!b.w || b.part || b.minHeight || b.derelict || b.district !== 'residential' || (b.height || 0) > 14 || b.w < 5 || b.depth < 5) continue; const keen = rnd(n, 1); if (keen > .78 * many * (1.1 - .5 * wear)) continue;
      const A = b.angle || 0, ux = Math.cos(A), uz = Math.sin(A), gapAt = (s) => roadGap(b.x - uz * (b.depth / 2 + 3) * s, b.z + ux * (b.depth / 2 + 3) * s), f = b.front ? (b.front[0] * -uz + b.front[1] * ux > 0 ? 1 : -1) : gapAt(1) <= gapAt(-1) ? 1 : -1;
      // u along the house, v out from its wall: toward the street (way 1) or away from it (way −1). A thing's own z goes the way v does.
      const put = (kind, way, u, v, l, d, extra, o = {}) => { const s = f * way, x = b.x + ux * u - uz * (b.depth / 2 + v) * s, z = b.z + uz * u + ux * (b.depth / 2 + v) * s, yaw = A + (s > 0 ? 0 : Math.PI) + (o.turn || 0), c = Math.cos(yaw), q = Math.sin(yaw), e = o.from0 ? 0 : -d / 2; let lo = 1e9, hi = -1e9;
        for (const [a, t] of [[-l / 2, e], [l / 2, e], [l / 2, e + d], [-l / 2, e + d], [0, e + d / 2]]) { const X1 = x + a * c - t * q, Z1 = z + a * q + t * c; if (!dry(X1, Z1) || roadGap(X1, Z1) < (o.gap ?? 2.85) || nearB(X1, Z1, -.02)) return false; const g = ground(X1, Z1); lo = Math.min(lo, g); hi = Math.max(hi, g); } if (hi - lo > (o.slope ?? .45)) return false;
        const m = Math.max(1, Math.round(l / .8)), k = Math.max(1, Math.round(d / .8)), R = Math.min(.42, Math.max(.16, Math.min(l, d) / 2)); const spots = []; for (let i = 0; i < m; i++) for (let j = 0; j < k; j++) { const a = -l / 2 + (i + .5) * l / m, t = e + (j + .5) * d / k, X1 = x + a * c - t * q, Z1 = z + a * q + t * c; if (near(X1, Z1, R * .7)) return false; spots.push([X1, Z1]); } for (const p of spots) take(p[0], p[1], R);
        const g = { kind, x, z, yaw, h: rnd(n, kind.length, Math.round(u * 7 + v * 3)), extra: { l, d, ...extra } }; list.push(g); out.gardens.push(g); return true; };
      const T = groups.get(b.parcel ?? b.id).length > 1, wx = b.x - uz * (b.depth / 2 + .01) * f, wz = b.z + ux * (b.depth / 2 + .01) * f, room = roadGap(wx, wz) - 2.75, style = STYLES[Math.floor(rnd(n, 2) * 5 + (rnd(n, 3) < .12 ? 1 : 0)) % 6], half = b.w / 2, du = doorAt(b.w) * -f; // where its door is
      if (room > .8 && !T && room < 16) {
        // The way to the door first, then what is on either side of it.
        const pw = .95 + .3 * rnd(n, 4); put('gardenPath', 1, du, .02, pw, room - .05, { l: room - .05, w: pw, t: Math.floor(rnd(n, 5) * 4) }, { from0: true, gap: 2.55, slope: 2.5 }); 
        for (const s of [-1, 1]) { const side = half - s * du - pw / 2 - .35, mid = s * du + pw / 2 + .2 + side / 2; if (side < 1) continue; const d = clamp(room * .4, .55, style === 'cottage' ? 1.5 : 1); put(style === 'shrubs' || style === 'clipped' && rnd(n, s + 6) < .5 ? 'gardenShrubs' : 'gardenBorder', 1, s * mid, .1 + d / 2, side, d, {});
          if (room > 2.2) { const v = room - .35, rest = (d + room) / 2; if (style === 'clipped') { put('gardenHedge', 1, s * mid, v, side, .36, { l: side, t: .55 + .3 * rnd(n, 7), w: .36 }); put('gardenTopiary', 1, du + s * (pw / 2 + .5), v - .75, .7, .7, {}); } else if (style === 'cottage') { if (room > 3) put('gardenBorder', 1, s * mid, v - .15, side, .6, {}); } else if (style === 'roses' && room > 3.6) put('gardenRoses', 1, s * mid, rest, 1.7, 1.7, { r: Math.min(.85, side / 2 - .1) }); else if (style === 'gravel' && room - d > 1.9) put('gardenGravel', 1, s * mid, rest, side, Math.min(2.6, room - d - .9), {}); else if (style === 'shrubs') put('gardenHedge', 1, s * mid, v, side, .5, { l: side, t: .9 + .4 * rnd(n, 8), w: .5, c: [.12, .22, .08] }); else if (style === 'kitchen' && room - d > 1.9) put('gardenBed', 1, s * mid, rest, Math.min(side, 2.6), 1.1, {}); } }
        if (room > 3 && rnd(n, 9) < .2) put('gardenArbor', 1, du, room - .5, 1.9, .5, {}, { slope: .3, gap: 2.6 });
      }
      if (T) continue;
      // Behind it: for the table, or for sitting in; round what has been left there already.
      const eat = rnd(n, 10) < .48, lim = Math.max(2, b.w / 2 + 1); if (eat) { const rows = rnd(n, 11) < .5, m = 1 + Math.floor(rnd(n, 12) * 3.4); for (let i = 0; i < m; i++) put('gardenBed', -1, (i - (m - 1) / 2) * (rows ? 1.75 : 2.9), rows ? 4.2 : 3.4 + 1.9 * (i % 2), rows ? 2.6 : 2.4, 1.15, { raised: rnd(n, 13) < .7 }, { turn: rows ? Math.PI / 2 : 0 }); if (rnd(n, 14) < .4) put('gardenGlass', -1, -lim + 1.1, 5.6, 2.6, 2, {}, { slope: .3 }); if (rnd(n, 15) < .5) put('gardenCompost', -1, lim - .8, 6.3, 2.2, 1.1, {}); if (rnd(n, 16) < .6) put('gardenButt', -1, half - .5, .45, .75, .7, {}); if (rnd(n, 17) < .5) put('gardenFruit', -1, -half * .4, 7.6, 1.6, 1.6, {}); }
      else { put('gardenBorder', -1, -half * .45, 6.4, Math.min(half, 4), 1, {}, {}); if (rnd(n, 18) < .3) put('gardenPond', -1, half * .4, 4.6, 2.5, 2.1, { r: .95 }, { slope: .22 }); else if (rnd(n, 19) < .3) put('gardenRockery', -1, half * .4, 5, 2.3, 2, { r: .9 }); else if (rnd(n, 20) < .3) put('gardenRoses', -1, half * .3, 4.6, 2, 2, { r: .9 }); if (rnd(n, 21) < .4) put('gardenFruit', -1, half * .7, 7.4, 1.6, 1.6, {}); if (rnd(n, 22) < .5) put('gardenBorder', -1, half * .5, .55, half * .8, .8, {}); }
    }
    /* ALLOTMENTS, on open ground by a quiet street: plots in two rows with a path between; and a PARTERRE or two where a park or the civic quarter has the room. */
    let al = 0, pa = 0; const flat = (x, z, c, s, w, d, tol) => { let lo = 1e9, hi = -1e9; for (let a = -w / 2; a <= w / 2 + .01; a += w / 5) for (let t = -d / 2; t <= d / 2 + .01; t += d / 5) { const X1 = x + a * c - t * s, Z1 = z + a * s + t * c; if (!dry(X1, Z1) || roadGap(X1, Z1) < 3.3 || nearB(X1, Z1, 1) || near(X1, Z1, .9)) return false; const g = ground(X1, Z1); lo = Math.min(lo, g); hi = Math.max(hi, g); } return hi - lo < tol; }, seen = [];
    roads.forEach((r, ri) => { if (r.bridge) return; for (let i = 1; i < r.line.length; i++) { const [ax, az] = r.line[i - 1], [bx, bz] = r.line[i], l = Math.hypot(bx - ax, bz - az); if (l < 8) continue; for (let k = 0; k < l; k += 26) { const dx = (bx - ax) / l, dz = (bz - az) / l, side = rnd(ri, i, k) < .5 ? 1 : -1, zn = zone(ax + dx * k - dz * (r.half + 12) * side, az + dz * k + dx * (r.half + 12) * side), want = zn === 'vacant' || zn === 'residential' ? 'plots' : zn === 'park' || zn === 'civic' ? rnd(ri, i, k + 1) < .4 ? 'plots' : 'knot' : ''; if (!want || (want === 'plots' ? al >= 6 * many : pa >= 4 * many)) continue;
      const w = want === 'plots' ? 15 : 10.4, d = want === 'plots' ? 13 : 10.4, o = r.half + 3.6 + d / 2, x = ax + dx * k - dz * o * side, z = az + dz * k + dx * o * side, yaw = Math.atan2(dz, dx) + (side > 0 ? Math.PI : 0), c = Math.cos(yaw), s = Math.sin(yaw); if (seen.some((q) => Math.hypot(q[0] - x, q[1] - z) < 170) || !flat(x, z, c, s, w, d, want === 'plots' ? 1.3 : .5)) continue; seen.push([x, z]); const at = (a, t) => [x + a * c - t * s, z + a * s + t * c], add = (kind, a, t, extra, turn = 0, h = rnd(ri, a + k, t + 50)) => { const [X1, Z1] = at(a, t), g = { kind, x: X1, z: Z1, yaw: yaw + turn, h, extra }; list.push(g); out.gardens.push(g); }; for (let a = -w / 2 + .8; a < w / 2; a += 1.6) for (let t = -d / 2 + .8; t < d / 2; t += 1.6) take(...at(a, t), .9); out.camps.push({ x, z, r: Math.hypot(w, d) / 2, floor: Math.min(w, d) / 2, garden: true, wild: true });
      if (want === 'knot') { pa++; add('gardenParterre', 0, 0, {}); continue; } al++; add('gardenPath', 0, -d / 2, { l: d, w: 1, t: 2 });
      for (let p = 0; p < 6; p++) { const a = (p % 2 ? 1 : -1) * 4, t = -d / 2 + 2.1 + Math.floor(p / 2) * 4.3, q = (v) => rnd(ri + p * 7, k, v), C2 = () => pick(CROPS, q(C2.n++)); C2.n = 30; for (const e of [-1.2, .5]) add('gardenBed', a - Math.sign(a) * .6, t + e, { l: 4.4, d: 1.15, raised: q(1) < .35, crops: [C2(), C2(), C2()] }); const e = a + Math.sign(a) * 2.9, k2 = q(2); if (k2 < .3) add('shed', e, t - .2, undefined, a > 0 ? -Math.PI / 2 : Math.PI / 2); else if (k2 < .5) add('gardenGlass', e, t - .2, { l: 2.6 }, Math.PI / 2); else if (k2 < .7) { add('gardenCompost', e, t - 1, {}); add('gardenButt', e, t + .6, {}); } else if (k2 < .85) add('gardenFruit', e, t, { s: .8 }); else add('gardenScare', e - Math.sign(a) * .9, t + 1.35, {}); }
      for (const s2 of [-1, 1]) add('gardenHedge', s2 * (w / 2 - .1), 0, { l: d, t: .95, w: .45, c: [.13, .22, .09] }, Math.PI / 2); } } });
    return out;
  }
  return { props, place, doorAt, CROPS, STYLES, hash };
});
