/* OZONE — WHAT WEATHER AND FIRE LOOK LIKE (4.7). Rain and snow in the air round the eye, the rings where drops land, flames, the smoke that
 * leans with the wind, sparks, what a fire leaves on the ground, the water of a hose, a rainbow and a stroke of lightning. As in cityfx.js,
 * every drop, flake and spark is worked out by the vertex shader from the time and a seed each, so nothing is kept for them.
 *
 *   OzoneWeatherFx.create(gl) → { top(data, n, x0, z0, size), draw(V) }
 *   OzoneWeatherFx.cover(n, x0, z0, size, topAt, out, from, to) → rows from..to of the map of what the rain lands on (pure, tested)
 *   OzoneWeatherFx.drops(amount, snow) → how many are drawn (pure)
 *
 * RAIN     falls in a box that goes with the eye, at the weather's own velocity (weather.js fall), so it slants with the wind; each streak is
 *          drawn along its motion past the viewer, so it slants with the viewer too. THE COVER MAP is a small picture of the height of whatever
 *          is uppermost at each place near the eye (a roof, a bridge's deck, the ground, the water): a drop below that is not drawn, so it
 *          does not rain indoors or under a bridge, and the rings appear on the roofs, the road and the water at their own heights.
 * V: { VP (takes places less the eye to the screen), eye, time, aspect, px (1 / the picture's height), sky (atmosphere.js), W: what a game's weather
 *      gives (rain: { amount, snow, fall, vel }, fires, scars, wind, hose, rainbow, bolt) } */
(function (root, factory) { const api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.OzoneWeatherFx = api; })(typeof self === 'object' ? self : this, function () {
  'use strict';
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), MOST = 4200, ARC = 96, BOLT = 26;
  /** How many drops (or flakes) are in the air for that much of it. */
  const drops = (amount, snow) => (amount <= .01 ? 0 : Math.round(clamp(snow ? 500 + 2300 * amount : 350 + 3850 * amount * amount ** .25, 0, MOST)));
  /** Rows from..to (to not included) of the cover map: n × n heights over the square at (x0, z0), size across. → out (a Float32Array n × n). */
  function cover(n, x0, z0, size, topAt, out = new Float32Array(n * n), from = 0, to = n) { const c = size / n; for (let j = from; j < to; j++) for (let i = 0; i < n; i++) out[j * n + i] = topAt(x0 + (i + .5) * c, z0 + (j + .5) * c); return out; }
  // uWhat: 0 rain and snow, 1 the rings, 2 flame, 3 smoke, 4 sparks, 5 a scar on the ground, 6 a hose, 7 the rainbow, 8 lightning.
  const VS = `#version 300 es
precision highp float;precision highp int;
layout(location=0) in vec4 aA;
uniform mat4 uVP;uniform vec3 uEye;uniform float uT,uAspect,uPx;uniform int uWhat;uniform vec4 uA,uB,uC,uBox;uniform highp sampler2D uTop;
out vec2 vQ;out vec4 vC;out float vK;
float h1(float n){return fract(sin(n*127.1)*43758.5453);}
float topAt(vec2 xz){vec2 uv=(xz-uBox.xy)/uBox.z;if(uBox.w<.5||uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.)return -1e5;return texture(uTop,uv).r;}
vec3 bolt(float j){float f=j/${BOLT}.,w=sin(f*3.1416);return uA.xyz+vec3((h1(j+uB.x)-.5)*150.*w+(h1(j*.37+uB.x)-.5)*40.*f,uB.y*(1.-f),(h1(j*1.7+uB.x*3.)-.5)*150.*w+(h1(j*.61+uB.x)-.5)*40.*f);}
void main(){
  vec2 k=vec2(gl_VertexID==1||gl_VertexID==2||gl_VertexID==4?1.:-1.,gl_VertexID==2||gl_VertexID==4||gl_VertexID==5?1.:-1.);vQ=k;vC=vec4(1.);vK=0.;
  vec3 p=vec3(0.),tail=vec3(0.);float size=.01,wide=1.;bool streak=false;float ang=aA.x*6.2831853;vec2 dir=vec2(cos(ang),sin(ang));
  if(uWhat==0){
    if(aA.w>uC.w){gl_Position=vec4(0.,0.,2.,1.);return;}
    vec3 S=vec3(uA.w*2.,uA.w*1.3,uA.w*2.),b=aA.xyz*S+uB.xyz*uT;
    if(uB.w>.5)b.xz+=vec2(sin(uT*1.3+aA.w*40.),cos(uT*1.1+aA.w*31.))*.3;
    p=uA.xyz+(fract((b-uA.xyz)/S+.5)-.5)*S;
    if(p.y<topAt(p.xz)+.03){gl_Position=vec4(0.,0.,2.,1.);return;}
    float nr=smoothstep(.35,1.2,distance(p,uEye));
    if(uB.w>.5){size=.016+.02*fract(aA.w*7.);vC=vec4(.95,.97,1.,.9*nr);}
    else{tail=p-(uB.xyz-uC.xyz)*.034;streak=true;size=.0045;wide=1.3;vC=vec4(.74,.8,.88,(.3+.25*fract(aA.w*5.))*nr);}
  }else if(uWhat==1){
    if(aA.w>uC.w){gl_Position=vec4(0.,0.,2.,1.);return;}
    float L=.4,q=uT/L+aA.z,n=floor(q),f=fract(q);vec2 S=vec2(uA.w*2.),b=fract(aA.xy+n*vec2(.618,.4142))*S,xz=uA.xz+(fract((b-uA.xz)/S+.5)-.5)*S;
    float top=topAt(xz);if(top<-1e4){gl_Position=vec4(0.,0.,2.,1.);return;}
    float r=.03+.14*f;vec3 w=vec3(xz.x+k.x*r,top+.03,xz.y+k.y*r)-uEye;vK=f;vC.a=(1.-f)*.4;gl_Position=uVP*vec4(w*(1.-min(.02,.04/max(length(w),1.))),1.);return;
  }else if(uWhat==2){
    float s=uA.w,L=(.4+.45*aA.w)*(.7+.3*s),t=mod(uT+aA.z*L,L),f=t/L,rad=.46*s*aA.y*(1.-.85*f);
    p=uA.xyz+vec3(dir.x*rad,(.05+2.9*t*(.6+.6*aA.w))*pow(s,.6),dir.y*rad);
    p.xz+=uB.xy*t*t*.9+vec2(sin(uT*9.+ang),cos(uT*7.+ang))*.04*s;
    size=mix(.3,.06,f)*s;vC=vec4(mix(vec3(1.5,.82,.24),vec3(1.1,.2,.03),f),.3*(1.-f)*sqrt(uB.z));
  }else if(uWhat==3){
    float s=uA.w,L=(5.+4.*aA.w)*sqrt(s),t=mod(uT+aA.z*L,L),f=t/L,rise=(1.9-.9*f)*sqrt(s);
    p=uA.xyz+vec3(dir.x*.2*s,rise*t,dir.y*.2*s);
    p.xz+=uB.xy*t*(.2+.8*f)+vec2(sin(t*.9+ang),cos(t*.7+ang))*.11*t*sqrt(s);
    size=(.25+1.9*f)*s;vC=vec4(vec3(uB.w),smoothstep(0.,.08,f)*(1.-f)*(1.-f)*uB.z*.75);vK=f;
  }else if(uWhat==4){
    float s=uA.w,L=1.4+1.6*aA.w,t=mod(uT+aA.z*L,L),f=t/L;
    vec3 v=vec3(dir.x*.5*aA.y+uB.x*.8,1.6+2.2*aA.w,dir.y*.5*aA.y+uB.y*.8);
    p=uA.xyz+vec3(dir.x*.2*s,.5*s,dir.y*.2*s)+v*t+vec3(sin(t*5.+ang*3.),0.,cos(t*4.+ang*5.))*.18*t;
    tail=p-v*.04;streak=true;size=.012;vC=vec4(mix(vec3(2.,1.3,.5),vec3(1.6,.35,.05),f),(1.-f)*uB.z);
  }else if(uWhat==5){
    vec3 w=uA.xyz+vec3(k.x,0.,k.y)*uA.w-uEye;gl_Position=uVP*vec4(w*(1.-min(.02,.05/max(length(w),1.))),1.);return;
  }else if(uWhat==6){
    float sp=fract(aA.z+uT*.9),span=distance(uA.xyz,uB.xyz),h=span*.18;
    vec3 a=uA.xyz,b=uB.xyz+vec3(aA.x-.5,0.,aA.y-.5)*1.8;
    p=mix(a,b,sp)+vec3(0.,4.*h*sp*(1.-sp),0.)+(aA.xyw-.5)*.3*sp;
    tail=p-normalize(b-a+vec3(0.,4.*h*(1.-2.*sp),0.))*.45;streak=true;size=.03+.05*sp;vC=vec4(.85,.92,1.,.5);
  }else if(uWhat==7){
    vec3 ax=uA.xyz,u=normalize(cross(ax,vec3(0.,1.,0.))),v=cross(u,ax);
    float ph=(float(gl_InstanceID)+k.y*.5+.5)/${ARC}.*6.2831853,th=radians(41.3+1.5*k.x);
    vec3 d=ax*cos(th)+(u*cos(ph)+v*sin(ph))*sin(th);vC.a=uA.w*smoothstep(-.02,.1,d.y);gl_Position=uVP*vec4(d*900.,1.);return;
  }else{
    float i=float(gl_InstanceID);p=bolt(i);tail=bolt(i+1.);streak=true;size=.5;wide=2.4;vC=vec4(1.6,1.75,2.2,uA.w);
  }
  vec4 c=uVP*vec4(p-uEye,1.);
  if(c.w<.08){gl_Position=vec4(0.,0.,2.,1.);return;}
  vec2 a=c.xy/c.w,o;float hw=max(size*1.45/c.w,uPx*wide);
  if(streak){
    vec4 e=uVP*vec4(tail-uEye,1.);if(e.w<.08){gl_Position=vec4(0.,0.,2.,1.);return;}
    vec2 b=e.xy/e.w,m=(b-a)*vec2(uAspect,1.);float l=length(m);vec2 ax=l>1e-6?m/l:vec2(0.,1.);
    o=mix(a,b,k.y*.5+.5)+(vec2(ax.y,-ax.x)*k.x*hw+ax*k.y*hw)/vec2(uAspect,1.);
  }else o=a+k*hw/vec2(uAspect,1.);
  gl_Position=vec4(o,c.z/c.w,1.);
}`;
  const FS = `#version 300 es
precision highp float;precision highp int;
in vec2 vQ;in vec4 vC;in float vK;uniform vec3 uLight,uHaze;uniform int uWhat;uniform float uT;uniform vec4 uA,uB;out vec4 o;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
void main(){
  float r=length(vQ);
  if(uWhat==0){float a=uB.w>.5?max(0.,1.-r*r):(1.-abs(vQ.x))*(1.-vQ.y*vQ.y);o=vec4(vC.rgb*uLight,vC.a*a);return;}
  if(uWhat==1){float a=smoothstep(.5,.78,r)*smoothstep(1.,.84,r)+.6*smoothstep(.35,0.,r)*(1.-vK)*(1.-vK);o=vec4(uLight*vec3(.92,.95,1.),vC.a*a);return;}
  if(uWhat==5){
    // What a fire leaves: soot, darker in the middle, ragged at the edge; while it still glows, sparks of it show through.
    float n=ns(vQ*3.3+uA.xz)*.6+ns(vQ*9.+uA.zx)*.4,a=smoothstep(1.,.25,r+(n-.5)*.7)*.86;if(a<.01)discard;
    vec3 c=vec3(.035,.032,.03)*uLight*(.6+.8*n)+vec3(1.4,.42,.06)*uB.x*smoothstep(.62,.9,ns(vQ*14.+uT*.35))*smoothstep(.9,.2,r);o=vec4(c,a);return;}
  if(uWhat==7){
    // Violet inside, red outside, and a little brighter sky within the bow.
    float x=vQ.x*.5+.5;vec3 c=clamp(vec3(smoothstep(.35,.85,x)+.35*smoothstep(.2,0.,x),1.-abs(x-.5)*2.6,smoothstep(.6,.1,x)),0.,1.);
    o=vec4(c*(.6+.6*uLight),vC.a*.34*smoothstep(0.,.25,x)*smoothstep(1.,.75,x));return;}
  if(uWhat==8){o=vec4(vC.rgb,vC.a*(1.-abs(vQ.x)));return;}
  if(r>1.)discard;
  if(uWhat==3){float a=(1.-r)*(1.-r)*vC.a;o=vec4(vC.rgb*uLight*(.85+.2*vQ.y)+vec3(1.,.42,.1)*pow(1.-vK,9.)*.7*uA.w/(uA.w+1.),a);return;}
  if(uWhat==6){o=vec4(vC.rgb*uLight,vC.a*(1.-r)*(1.-r)*2.);return;}
  o=vec4(vC.rgb,vC.a*(1.-r*r));
}`;
  function create(gl) {
    const mk = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader'); return s; };
    const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, VS)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'program');
    const U = {}; for (const k of ['uVP', 'uEye', 'uT', 'uAspect', 'uPx', 'uWhat', 'uA', 'uB', 'uC', 'uBox', 'uTop', 'uLight', 'uHaze']) U[k] = gl.getUniformLocation(p, k);
    const seeds = new Float32Array(MOST * 4); let k = 11; for (let i = 0; i < seeds.length; i++) { k = (Math.imul(k, 1664525) + 1013904223) >>> 0; seeds[i] = k / 4294967296; }
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, seeds, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0); gl.vertexAttribDivisor(0, 1); gl.bindVertexArray(null);
    const tex = gl.createTexture(), box = [0, 0, 1, 0], UNIT = 14, light = [1, 1, 1]; let texN = 0;
    const api = {
      drawn: 0,
      /** The cover map: n × n heights (a Float32Array) over the square whose corner is (x0, z0), size across. null: there is none. */
      top(data, n, x0, z0, size) {
        if (!data || gl.isContextLost()) { box[3] = 0; return; }
        gl.activeTexture(gl.TEXTURE0 + UNIT); gl.bindTexture(gl.TEXTURE_2D, tex);
        if (n !== texN) { texN = n; for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, n, n, 0, gl.RED, gl.FLOAT, data); }
        else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n, n, gl.RED, gl.FLOAT, data);
        gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0); box[0] = x0; box[1] = z0; box[2] = size; box[3] = 1;
      },
      draw(V) {
        const W = V.W; if (!W || gl.isContextLost()) return false; const R = W.rain, fires = W.fires || [], scars = W.scars || [], n = R ? drops(R.amount, R.snow) : 0;
        if (!n && !fires.length && !scars.length && !W.hose && !W.rainbow && !W.bolt) return false;
        const sky = V.sky, e = V.eye, wind = W.wind || [0, 0]; for (let i = 0; i < 3; i++) light[i] = sky ? Math.min(1.2, Math.sqrt(Math.max(.001, sky.amb[i] * .66 + sky.sunTint[i] * sky.power * .48))) : 1;
        gl.useProgram(p); gl.uniformMatrix4fv(U.uVP, false, V.VP); gl.uniform3fv(U.uEye, e); gl.uniform1f(U.uT, V.time % 3600); gl.uniform1f(U.uAspect, V.aspect); gl.uniform1f(U.uPx, V.px || .001); gl.uniform3fv(U.uLight, light); gl.uniform3fv(U.uHaze, sky?.fog || [.77, .845, .87]); gl.uniform4fv(U.uBox, box);
        gl.activeTexture(gl.TEXTURE0 + UNIT); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(U.uTop, UNIT);
        const cull = gl.isEnabled(gl.CULL_FACE); gl.disable(gl.CULL_FACE); gl.depthMask(false); gl.enable(gl.BLEND); gl.bindVertexArray(vao); let drawn = 0;
        const mix = () => gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE), add = () => gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ZERO, gl.ONE);
        const go = (what, count) => { gl.uniform1i(U.uWhat, what); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count); drawn += count; }, far = (q) => Math.hypot(q.x - e[0], q.y - e[1], q.z - e[2]);
        if (W.rainbow && W.rainbow.k > .02) { add(); const s = W.rainbow.sun; gl.uniform4f(U.uA, -s[0], -s[1], -s[2], W.rainbow.k); go(7, ARC); }
        if (W.bolt && W.bolt.k > .02) { add(); gl.uniform4f(U.uA, W.bolt.x, W.bolt.y, W.bolt.z, W.bolt.k); gl.uniform4f(U.uB, W.bolt.seed, W.bolt.high || 900, 0, 0); go(8, BOLT); }
        mix();
        for (const q of scars) if (far(q) < 240) { gl.uniform4f(U.uA, q.x, q.y + .03, q.z, q.r); gl.uniform4f(U.uB, q.glow || 0, 0, 0, 0); go(5, 1); }
        if (n && !R.snow && box[3]) { gl.uniform4f(U.uA, e[0], e[1], e[2], 9); gl.uniform4f(U.uC, 0, 0, 0, 1); go(1, Math.min(900, n >> 1)); }
        // The fires, the farthest first: its smoke, then the flames and the sparks over it.
        const L = fires.map((f) => [far(f), f]).filter((q) => q[0] < 320).sort((a, b) => b[0] - a[0]);
        for (const [d, f] of L) { const s = f.size, k2 = f.heat, smoke = f.smoke ?? k2; if (smoke > .03) { gl.uniform4f(U.uA, f.x, f.y + s * .5, f.z, s); gl.uniform4f(U.uB, wind[0], wind[1], clamp(smoke * 1.3, 0, 1.3), f.steam ? .8 : .16); go(3, d < 90 ? 54 : 26); } }
        add();
        for (const [d, f] of L) { if (f.heat < .06 || f.state !== 'burning') continue; const s = f.size * (.55 + .45 * Math.min(1, f.heat)); gl.uniform4f(U.uA, f.x, f.y, f.z, s); gl.uniform4f(U.uB, wind[0] * .16, wind[1] * .16, Math.min(1, f.heat), 0); if (d < 200) go(2, Math.round(clamp(40 + 30 * f.size, 40, 120) * (d < 70 ? 1 : .5))); if (d < 110) { gl.uniform4f(U.uB, wind[0], wind[1], Math.min(1, f.heat), 0); go(4, Math.round(clamp(10 + 14 * f.size, 10, 60))); } }
        mix();
        if (W.hose) { const a = W.hose.from, b = W.hose.to; gl.uniform4f(U.uA, a[0], a[1], a[2], 0); gl.uniform4f(U.uB, b[0], b[1], b[2], 0); go(6, 520); }
        if (n) { const C = R.centre || e; gl.uniform4f(U.uA, C[0], C[1], C[2], R.snow ? 13 : 11); gl.uniform4f(U.uB, R.fall[0], R.fall[1], R.fall[2], R.snow ? 1 : 0); gl.uniform4f(U.uC, R.vel[0], R.vel[1], R.vel[2], 1); go(0, n); }
        gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0); gl.disable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(true); if (cull) gl.enable(gl.CULL_FACE); gl.bindVertexArray(null); api.drawn = drawn; return true;
      },
    };
    return api;
  }
  return { create, cover, drops, MOST, VS, FS };
});
