/* OZONE — the recordings (audio.js plays them): loaded when first asked for, kept decoded while they are in use.
 *
 * manifest.json: { '<folder>/<name>': { s: seconds, n: how many takes (then the files are <name>1.mp3 …), loop: 1, rpm } }, made by
 * tools/pack-sounds.py. A loop's file holds a little of its own end before it and of its own start after it, PAD seconds each: an
 * MP3 decoder may put some silence at either end, so what is played round and round lies clear of both.
 *
 *   const B = bank(ctx, manifest)
 *   B.play(id, { out, gain, pan, rate, delay, tone, valid })     one event (a take at random, never the same twice running)
 *   B.loop(id, { out, wide, valid }) → { set({ gain, rate, pan, tone }), stop() }
 *     wide: the same loop twice, from two places in it and a hair apart in speed, left and right: broad, and it does not come round
 *   B.list (the manifest), B.has(id), B.load(id), B.hush() (every event at once), B.trim(keep) (forgets loops not in use) */
export const PAD = .12;
export function bank(ctx, manifest, base = new URL('./', import.meta.url)) {
  const cache = new Map(), last = new Map(), shots = new Set();
  const files = (id) => { const m = manifest[id]; return m.n ? Array.from({ length: m.n }, (_, i) => id + (i + 1)) : [id]; };
  function fetched(file) {
    if (!cache.has(file)) cache.set(file, fetch(new URL(file + '.mp3', base)).then((r) => { if (!r.ok) throw Error(file + ' ' + r.status); return r.arrayBuffer(); })
      .then((b) => ctx.decodeAudioData(b)).catch((e) => { cache.delete(file); throw e; }));
    return cache.get(file);
  }
  function take(id) {
    const n = manifest[id].n; if (!n) return id; let i = 1 + Math.floor(Math.random() * n); if (i === last.get(id)) i = i % n + 1; last.set(id, i); return id + i;
  }
  const panner = (to) => { if (!ctx.createStereoPanner) return { node: to, pan: null }; const p = ctx.createStereoPanner(); p.connect(to); return { node: p, pan: p.pan }; };
  const ease = (param, v, tc) => param.setTargetAtTime(v, ctx.currentTime, tc);

  async function play(id, { out, gain = .5, pan = 0, rate = 1, delay = 0, tone = 0, valid = () => true } = {}) {
    if (!manifest[id]) throw Error('No sound ' + id);
    const buffer = await fetched(take(id)); if (!valid()) return null;
    const src = ctx.createBufferSource(), amp = ctx.createGain(), p = panner(out), t = ctx.currentTime + delay; let f = null;
    src.buffer = buffer; src.playbackRate.value = rate; amp.gain.value = gain; if (p.pan) p.pan.value = pan;
    if (tone) { f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = tone; f.Q.value = .4; src.connect(f); f.connect(amp); } else src.connect(amp);
    amp.connect(p.node); src.start(t); shots.add(src);
    src.onended = () => { shots.delete(src); for (const n of [src, f, amp, p.pan && p.node]) if (n) n.disconnect(); };
    return src;
  }
  async function loop(id, { out, wide = false, valid = () => true } = {}) {
    if (!manifest[id]) throw Error('No sound ' + id);
    const buffer = await fetched(take(id)); if (!valid()) return null;
    const L = manifest[id].s, amp = ctx.createGain(), f = ctx.createBiquadFilter(), at = Math.random() * L, ends = [f, amp];
    f.type = 'lowpass'; f.frequency.value = 20000; f.Q.value = .4; amp.gain.value = 0; f.connect(amp);
    const mid = panner(out); amp.connect(mid.node); if (mid.pan) ends.push(mid.node);
    const srcs = (wide ? [[-.85, 0, 1], [.85, .5, .988]] : [[0, 0, 1]]).map(([side, off, slow]) => {
      const src = ctx.createBufferSource(); src.buffer = buffer; src.loop = true; src.loopStart = PAD; src.loopEnd = PAD + L; src.playbackRate.value = slow;
      if (wide) { const p = panner(f); if (p.pan) { p.pan.value = side; ends.push(p.node); } src.connect(p.node); } else src.connect(f);
      src.start(ctx.currentTime, PAD + (at + off * L) % L); return { src, slow };
    });
    srcs[0].src.onended = () => { for (const n of ends) n.disconnect(); for (const s of srcs) s.src.disconnect(); };
    return {
      set({ gain, rate, pan, tone }, tc = .08) {
        if (gain !== undefined) ease(amp.gain, gain, tc); if (rate !== undefined) for (const s of srcs) ease(s.src.playbackRate, rate * s.slow, tc);
        if (pan !== undefined && mid.pan) ease(mid.pan, pan, tc); if (tone !== undefined) ease(f.frequency, Math.min(20000, tone), tc);
      },
      stop(tc = .12) { ease(amp.gain, 0, tc); for (const s of srcs) s.src.stop(ctx.currentTime + tc * 6); },
    };
  }
  return {
    play, loop, list: manifest, has: (id) => !!manifest[id], info: (id) => manifest[id], load: (id) => Promise.all(files(id).map(fetched)),
    hush() { for (const s of shots) s.stop(); shots.clear(); }, trim(keep) { for (const k of cache.keys()) if (manifest[k] && manifest[k].loop && !keep.has(k)) cache.delete(k); },
  };
}
