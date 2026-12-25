/* OZONE — what is held up in front of the eye: a game's hands and what is in them (render.hands in islandflight.js).
 *
 * A thing half a metre from the eye cannot be drawn with the world: it would go through the wall one stands against, swell
 * with a rifle's glass, and the world's stains (laid by place) would run across it at every step. So it has a pass of its own,
 * after the world and before the post kit: its own lens (LENS, whatever s.zoom is), a sliver of the depth range nearer than
 * all else, and materials that are fixed to the mesh. It stands in the scene's light all the same: the sun, the sky, the shadow
 * map and the exposure are the nature kit's (naturekit.js SHADOW, LIT, ENC).
 *
 *   create(gl) → { draw(list, V) }
 *     list   [{ mesh, m, at, scale, glow }]  mesh { verts, indices }, STRIDE floats a vertex: place, normal, colour, material;
 *            m nine numbers, where its x, y and z go (by columns), and at, in EYE SPACE: +x right, +y up, +z ahead, metres;
 *            glow: drawn as light, added (a muzzle's flash; MAT.flash)
 *     V      { cy, sy, cp, sp, asp, light (NK.light), sky, expo, shadow { P, M }, blast }
 *
 * Classic script; needs naturekit.js. islandflight.js makes one the first time a game asks for hands. */
(function (root, factory) { const api = factory(root); if (typeof module === 'object' && module.exports) module.exports = api; else root.OzoneHands = api; })(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';
  const STRIDE = 10, LENS = 1.72, NEAR = .02, FAR = 6;
  const MAT = { cloth: 0, glove: 1, blued: 2, steel: 3, wood: 4, skin: 5, lamp: 6, glass: 7, brass: 8, polymer: 9, paint: 10, flash: 11, ocular: 12 };
  const VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;layout(location=1) in vec3 aNorm;layout(location=2) in vec3 aCol;layout(location=3) in float aMat;
uniform mat3 uM,uView;uniform vec4 uAt;uniform vec3 uLens; // uView: the eye's right, up and ahead in the world, by columns; uLens: x and y scale, —
out vec3 vL,vN,vRel,vC,vE;flat out int vMat;
void main(){
  vec3 p=uM*(aPos*uAt.w)+uAt.xyz;vL=aPos;vE=p;vRel=uView*p;vN=uView*(uM*aNorm);vC=aCol;vMat=int(aMat+.5);
  gl_Position=vec4(p.x*uLens.x,p.y*uLens.y,p.z*${((FAR + NEAR) / (FAR - NEAR)).toFixed(6)}-${(2 * FAR * NEAR / (FAR - NEAR)).toFixed(6)},p.z);
}`;
  const fs = (NK) => `#version 300 es
precision highp float;precision highp int;
uniform vec3 uSunDir;${NK.SHADOW}${NK.ENC}${NK.LIT}
uniform vec3 uZen,uBlast;uniform float uDay;
in vec3 vL,vN,vRel,vC,vE;flat in int vMat;out vec4 frag;
float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
// What a surface sees in the direction r: the sky's own two colours, the ground under them; softer the rougher it is.
vec3 around(vec3 r,float rough){vec3 up=mix(uFogC,uZen,smoothstep(-.05,.8,r.y)),down=uFogC*.22;float w=.06+.5*rough;return mix(down,up,smoothstep(-w,w,r.y));}
void main(){
  if(vMat==${MAT.flash}){ // a star of hot gas: the mesh is a card, vL.xy from its middle
    float r=length(vL.xy),a=atan(vL.y,vL.x),s=.35+.65*pow(abs(cos(a*2.5+vC.x*6.)),3.);float v=max(0.,1.-r/s);v=v*v*1.5+exp(-r*r*26.)*2.2;
    frag=vec4(mix(vec3(1.,.38,.1),vec3(1.,.86,.6),clamp(v,0.,1.))*v*vC.y,1.);return;}
  vec3 view=normalize(-vRel),n=normalize(vN);if(dot(n,view)<0.)n=-n;
  vec3 c=vC;float rough=.8,metal=0.,spec=.04,fuzz=0.,fine=clamp(.0011/max(length(fwidth(vL)),1e-6),0.,1.);
  float big=n3(vL*38.),mid=n3(vL*160.),hair=n3(vL*vec3(900.,900.,60.));
  if(vMat==${MAT.cloth}){vec3 q=vL*1500.;
    float weave=sin(q.x+q.y+q.z)*sin(q.z-q.x-q.y);
    c*=(.62+.42*big+.22*mid)*(1.+.12*fine*weave);
    rough=.95;fuzz=.35;}
  else if(vMat==${MAT.glove}){float grain=n3(vL*950.);
    c*=(.65+.28*big+.30*mid)*(1.+.24*fine*(grain-.5));rough=.5+.25*mid;spec=.05;n=normalize(n+(vec3(mid,grain,hair)-.5)*.14*fine);}
  else if(vMat==${MAT.blued}){float w=smoothstep(.66,.86,big*.6+hair*.4);c=mix(c,vec3(.30,.29,.27),w*.55);float brush=(hair-.5)*fine;
    c*=.98+.32*brush+.19*(mid-.5);
    rough=.26+.23*mid+.12*brush;metal=.72;}
  else if(vMat==${MAT.steel}){c*=.75+.35*hair;c=mix(c,vec3(.2,.1,.05),smoothstep(.62,.85,big)*.5);rough=.38+.25*mid;metal=.9;}
  else if(vMat==${MAT.wood}){float g=n3(vL*vec3(150.,150.,9.)+n3(vL*vec3(20.,20.,5.))*3.),k=n3(vL*vec3(700.,700.,26.));float rings=sin(37.*g+4.*k);
    c*=(.58+.75*g)*(.90+.2*k+.125*rings*fine);c=mix(c,c*.45,smoothstep(.72,.88,big)*.7);rough=.42+.25*mid;spec=.05;}
  else if(vMat==${MAT.skin}){c*=.85+.2*big;rough=.55;spec=.035;}
  else if(vMat==${MAT.glass} || vMat==${MAT.ocular}){rough=.04;spec=.12;metal=0.;}
  else if(vMat==${MAT.brass}){c*=.8+.3*big;rough=.28+.2*mid;metal=1.;}
  else if(vMat==${MAT.polymer}){c*=.8+.3*mid;rough=.62;n=normalize(n+(n3(vL*1300.)-.5)*.2*fine);}
  else if(vMat==${MAT.paint}){float chip=smoothstep(.60,.66,big*.62+mid*.38);c=mix(c*(.75+.3*mid),mix(vec3(.17,.09,.05),vec3(.28,.27,.26),mid),chip);rough=mix(.45,.6,chip);metal=.5*chip;}
  if(vMat==${MAT.lamp}){frag=vec4(vC*1.6,1.);return;}
  c=pow(max(c,0.),vec3(2.2));
  float shade=shadowAt(vRel,n).x*step(0.,uSunDir.y),nl=max(dot(n,uSunDir),0.),nv=max(dot(n,view),1e-3);
  // Down in the corner of the view it is its own shade: what lies low and close to the body sees less of the sky.
  float ao=mix(.55,1.,smoothstep(-.42,-.06,vE.y));
  vec3 F0=mix(vec3(spec),c,metal),h=normalize(uSunDir+view),F=F0+(max(vec3(1.-rough),F0)-F0)*pow(1.-nv,5.);
  float a2=pow(rough,4.),d=max(dot(n,h),0.);d=d*d*(a2-1.)+1.;float D=min(a2/(3.14159*d*d),24.);
  vec3 light=c*(1.-metal)*lit(n,nl,shade,ao)+around(reflect(-view,n),rough)*F*ao*(.45+.55*shade)+uSunCol*2.6*shade*nl*F0*D*.25/max(mix(nl*nv,1.,rough*rough),.05);
  light+=c*fuzz*uFogC*pow(1.-nv,3.)*.5;
  light+=(c*.8+F0*.5)*vec3(.010,.012,.017); // never quite black: one knows what one is holding
  light+=(c+F0*.6)*uBlast*max(.15,dot(n,normalize(vec3(0.)-vRel)*-.35+normalize(vRel)*.2+vec3(0.,.5,0.)));
  // Coated eyepiece. Local coordinates keep the rim fixed to the moving scope.
  if(vMat==${MAT.ocular}){
    vec2 uv=(vL.xy-vec2(0.,.082))/.015;
    float radius=length(uv);
    float glint=exp(-18.*dot(uv-vec2(-.38,.45),uv-vec2(-.38,.45)));
    vec3 coating=mix(vec3(.05,.11,.14),vec3(.15,.28,.55),smoothstep(-.3,.7,uv.y));
    light=(light*.42+uFogC*(coating*.42+glint*.31))*(1.-.84*smoothstep(.52,1.,radius));
  }
  frag=vec4(enc(light),1.);
}`;
  function create(gl) {
    const NK = root.OzoneNature, sh = (t, src) => { const x = gl.createShader(t); gl.shaderSource(x, src); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw Error('hands: ' + gl.getShaderInfoLog(x)); return x; };
    const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs(NK))); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error('hands: ' + gl.getProgramInfoLog(p));
    const U = {}; for (const k of ['uM', 'uAt', 'uView', 'uLens', 'uSunDir', 'uSunCol', 'uAmbC', 'uNightA', 'uFogC', 'uExpo', 'uShM', 'uShP', 'uShT', 'uZen', 'uBlast']) U[k] = gl.getUniformLocation(p, k);
    const kept = new Map(); gl.useProgram(p); gl.uniform1i(U.uShT, 5);
    function upload(mesh) {
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, mesh.verts, gl.STATIC_DRAW);
      [[3, 0], [3, 3], [3, 6], [1, 9]].forEach(([n, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, STRIDE * 4, o * 4); });
      const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW); gl.bindVertexArray(null); const g = { vao, n: mesh.indices.length }; kept.set(mesh, g); return g;
    }
    /** Leaves the depth range, blending and depth mask as they were found; the program and the vertex array are the caller's to set again. */
    function draw(list, V) {
      if (!list || !list.length) return; const L = V.light, lin = (c) => c.map((v) => Math.pow(Math.max(0, v), 2.2) / L.expo);
      gl.useProgram(p); gl.uniformMatrix3fv(U.uView, false, [V.cy, 0, V.sy, -V.sp * V.sy, V.cp, V.sp * V.cy, V.cp * V.sy, V.sp, -V.cp * V.cy]); gl.uniform3f(U.uLens, LENS / V.asp, LENS, 0);
      gl.uniform3fv(U.uSunDir, L.dir); gl.uniform3fv(U.uSunCol, L.sun); gl.uniform3fv(U.uAmbC, L.amb); gl.uniform3fv(U.uNightA, L.night); gl.uniform3fv(U.uFogC, L.fog); gl.uniform1f(U.uExpo, V.expo); gl.uniform3fv(U.uZen, lin((V.sky && V.sky.zen) || [.19, .43, .69]));
      gl.uniform4fv(U.uShP, V.shadow ? V.shadow.P : [0, 0, 0, 0]); if (V.shadow && V.shadow.M) gl.uniformMatrix4fv(U.uShM, false, V.shadow.M); const b = V.blast || 0; gl.uniform3f(U.uBlast, 2.2 * b, 1.25 * b, .5 * b);
      gl.enable(gl.DEPTH_TEST); gl.depthRange(0, .01);
      for (let pass = 0; pass < 2; pass++) {
        if (pass) { if (!list.some((q) => q.glow)) break; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); }
        for (const q of list) { if (!!q.glow !== !!pass || !q.mesh) continue; const g = kept.get(q.mesh) || upload(q.mesh); gl.uniformMatrix3fv(U.uM, false, q.m); gl.uniform4f(U.uAt, q.at[0], q.at[1], q.at[2], q.scale || 1); gl.bindVertexArray(g.vao); gl.drawElements(gl.TRIANGLES, g.n, gl.UNSIGNED_INT, 0); }
        if (pass) { gl.disable(gl.BLEND); gl.depthMask(true); }
      }
      gl.depthRange(0, 1); gl.bindVertexArray(null);
    }
    return { draw };
  }
  return { STRIDE, LENS, MAT, create };
});
