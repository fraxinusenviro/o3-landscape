/* OZONE games — Deadfall's sky: a sinister, animated night sky drawn by a small fragment shader behind the game's logo.
 *
 * The red glow of a moon (the logo carries the moon itself) in a bruised sky, clouds of smoke drifting across it in layers, a red glow on the horizon, the odd
 * flicker of distant lightning, and fog breathing along the bottom. Standalone (its own WebGL context; nothing from the
 * engine), so it can draw on the splash while the engine is still loading and on the game browser's card.
 *
 *   OzoneSky.run(canvas, { until: () => boolean })   draws until `until` says stop, or the canvas leaves the page
 * Without WebGL it draws nothing and the canvas's CSS background shows.
 */
(function () {
  'use strict';
  const VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  const FS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
  precision highp float;
  #else
  precision mediump float;
  #endif
  uniform vec2 uR;uniform float uT;
  float h(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}  // a hash that holds in medium precision
  float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
  float fbm(vec2 p){float v=0.,a=.5;for(int k=0;k<5;k++){v+=a*n(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return v;}
  void main(){vec2 uv=gl_FragCoord.xy/uR.xy;float ar=uR.x/uR.y;vec2 q=vec2((uv.x-.5)*ar,uv.y);float t=uT;
   vec3 top=vec3(.012,.006,.018),mid=vec3(.11,.02,.03),low=vec3(.36,.06,.03);
   vec3 c=mix(low,mid,smoothstep(.0,.45,uv.y));c=mix(c,top,smoothstep(.4,1.,uv.y));
   float d=length(q-vec2(.04*ar,.6));c+=vec3(.9,.24,.08)*.42*exp(-d*3.2);                              // the moon's glow (the logo carries the moon)
   float drift=t*.025;vec2 cp=vec2(q.x*1.6+drift,q.y*2.6);                                                // smoke in three layers
   float c1=fbm(cp+vec2(0.,t*.01)),c2=fbm(cp*1.9-vec2(drift*1.6,0.)+4.),c3=fbm(cp*.7+vec2(drift*.5,7.));
   float clouds=smoothstep(.38,.66,c1*.6+c2*.4);float lower=smoothstep(.42,.8,c3)*smoothstep(.8,.15,uv.y);
   vec3 lit=mix(vec3(.02,.008,.014),vec3(.85,.22,.09),exp(-d*2.2)*1.1+.05)*(.55+.9*c2);c=mix(c,lit,clouds*.9);c=mix(c,vec3(.025,.008,.015),lower*.8);
   float fl=step(.985,fract(sin(floor(t*3.)*91.7)*43758.))*smoothstep(.0,.6,fbm(q*3.+floor(t*3.)))*(.6+.4*sin(t*40.));   // far lightning
   c+=vec3(.6,.55,.75)*fl*clouds*.6;
   float fog=fbm(vec2(q.x*2.-t*.04,uv.y*6.+t*.02))*smoothstep(.35,.0,uv.y);c=mix(c,vec3(.35,.12,.1),fog*.55);  // fog along the ground
   c*=1.-.55*pow(length(uv-.5)*1.25,2.);c+=(h(gl_FragCoord.xy+t)-.5)*.02;                                // vignette, a little grain
   gl_FragColor=vec4(c,1.);}`;
  function run(canvas, opts) {
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, premultipliedAlpha: false }); if (!gl) return null;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null;
    gl.useProgram(pr); const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uR = gl.getUniformLocation(pr, 'uR'), uT = gl.getUniformLocation(pr, 'uT'), t0 = performance.now(), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const frame = () => {
      if (!canvas.isConnected || (opts && opts.until && opts.until())) { const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); return; }
      const k = Math.min(window.devicePixelRatio || 1, 1.5) * 0.6, w = Math.max(2, Math.round(canvas.clientWidth * k)), hgt = Math.max(2, Math.round(canvas.clientHeight * k)); // drawn soft: a sky wants no detail
      if (canvas.width !== w || canvas.height !== hgt) { canvas.width = w; canvas.height = hgt; gl.viewport(0, 0, w, hgt); }
      gl.uniform2f(uR, w, hgt); gl.uniform1f(uT, still ? 20 : (performance.now() - t0) / 1000 + 20); gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!still) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame); return gl;
  }
  window.OzoneSky = { run };
  // the splash of a game page that carries one (tools/build-game-page.mjs puts the canvas there): drawn until the splash goes
  const c = document.getElementById('ozSky'); if (c) run(c, { until: () => { const s = document.getElementById('loading'); return !s || s.classList.contains('hidden') || s.style.display === 'none'; } });
})();
