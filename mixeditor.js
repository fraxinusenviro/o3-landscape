/* OZONE — the biome mix editor (mixeditor.js, 1.88), shared by the Island Creator (islandview.js) and the planet's
 * Ecology tab (planetview.js).
 *
 * A list of the biomes a generated place has, each with its percentage of the land, that can be edited: a share typed or
 * slid, a biome taken out (×), a biome added from the list of all of them. Nothing changes until Apply, since making the
 * place again takes a moment; "As generated" goes back to the biomes the site makes on its own (no mix). Percentages need
 * not add up to 100: they are scaled to, and the total is shown.
 *
 *   OzoneMixEditor(host, {
 *     biomes: [{ id, name, rgb: [r, g, b] (0..255), group }],   every biome that may be added, in order
 *     natural: () => ({ id: share }),                             the shares as generated (any scale), for "As generated"
 *     mix: () => [[id, pct]] | null,                              the mix now in force
 *     apply: (mix | null) => void,                                commit
 *     note: '…'                                                   a line under the list
 *   }) → { refresh() }  (call refresh when the place or its natural shares change) */
(function (root) {
  'use strict';
  function OzoneMixEditor(host, opt) {
    const byId = Object.fromEntries(opt.biomes.map((b) => [b.id, b]));
    let draft = null, dirty = false;
    const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
    host.classList.add('mix-ed');
    const head = el('div', 'mix-head', '<b>Biome mix</b><span class="mix-state"></span>'), list = el('div', 'mix-rows'), foot = el('div', 'mix-foot');
    const add = el('select', 'mix-add'), addB = el('button', 'mp-chip', '+ Add'), natB = el('button', 'mp-chip', 'As generated'), evenB = el('button', 'mp-chip', 'Scale to 100%'), applyB = el('button', 'mp-chip mix-apply', 'Apply');
    for (const b of [addB, natB, evenB, applyB]) b.type = 'button';
    add.setAttribute('aria-label', 'A biome to add to the mix'); addB.title = 'Add the chosen biome at 5% of the land';
    natB.title = 'Back to the biomes the site makes on its own: the mix is cleared'; evenB.title = 'Scale every share so they add up to 100%';
    applyB.title = 'Make the place again with this mix';
    const total = el('span', 'mix-total'), note = el('p', 'mix-note', opt.note || '');
    foot.append(add, addB, evenB, natB, applyB, total);
    host.append(head, list, foot, note);

    const naturalRows = () => { const n = opt.natural() || {}, t = Object.values(n).reduce((a, v) => a + v, 0) || 1;
      return Object.entries(n).filter(([id, v]) => byId[id] && v / t >= 0.001).sort((a, b) => b[1] - a[1]).map(([id, v]) => [id, Math.round(v / t * 1000) / 10]); };
    const rows = () => draft || (opt.mix() ? opt.mix().map((e) => e.slice()) : naturalRows());
    function render() {
      const R = rows(), sum = R.reduce((a, e) => a + e[1], 0), inForce = !!opt.mix();
      head.querySelector('.mix-state').textContent = dirty ? ' · edited, not applied' : inForce ? ' · custom' : ' · as generated';
      list.textContent = '';
      R.forEach(([id, v], i) => {
        const b = byId[id], r = el('div', 'mix-row');
        r.innerHTML = `<i style="background:rgb(${(b ? b.rgb : [128, 128, 128]).join(',')})"></i><span class="mix-name" title="${b ? b.name : id}">${b ? b.name : id}</span>`;
        const sl = el('input'), num = el('input'), x = el('button', 'mix-x', '×');
        sl.type = 'range'; sl.min = 0; sl.max = 100; sl.step = 0.5; sl.value = v; sl.className = 'range'; sl.setAttribute('aria-label', (b ? b.name : id) + ' share');
        num.type = 'number'; num.min = 0; num.max = 100; num.step = 0.1; num.value = v; num.setAttribute('aria-label', (b ? b.name : id) + ' percent');
        x.type = 'button'; x.title = 'Take ' + (b ? b.name : id) + ' out of the mix'; x.setAttribute('aria-label', x.title);
        const set = (val) => { const d = rows(); d[i][1] = Math.max(0, Math.min(100, +val || 0)); draft = d; dirty = true; };
        sl.addEventListener('input', () => { set(sl.value); num.value = sl.value; foot.querySelector('.mix-total').textContent = totalText(); head.querySelector('.mix-state').textContent = ' · edited, not applied'; });
        num.addEventListener('change', () => { set(num.value); render(); });
        x.addEventListener('click', () => { const d = rows(); d.splice(i, 1); draft = d; dirty = true; render(); });
        r.append(sl, num, el('span', 'mix-pc', '%'), x); list.append(r);
      });
      if (!R.length) list.append(el('p', 'mix-note', 'No biomes: add one below.'));
      const have = new Set(R.map((e) => e[0])); let g = null, html = '';
      for (const b of opt.biomes) { if (have.has(b.id)) continue; if (b.group !== g) { if (g !== null) html += '</optgroup>'; g = b.group; html += `<optgroup label="${g || 'Other'}">`; } html += `<option value="${b.id}">${b.name}</option>`; }
      add.innerHTML = html + (g !== null ? '</optgroup>' : ''); addB.disabled = !add.options.length;
      total.textContent = totalText(sum); applyB.disabled = !dirty || !R.some((e) => e[1] > 0); applyB.classList.toggle('mix-due', dirty);
    }
    const totalText = (sum) => { if (sum == null) sum = rows().reduce((a, e) => a + e[1], 0); return `Total ${Math.round(sum * 10) / 10}%` + (Math.abs(sum - 100) > 0.05 && sum > 0 ? ' (scaled to 100)' : ''); };
    addB.addEventListener('click', () => { if (!add.value) return; const d = rows(); d.push([add.value, 5]); draft = d; dirty = true; render(); });
    evenB.addEventListener('click', () => { const d = rows(), s = d.reduce((a, e) => a + e[1], 0); if (!(s > 0)) return; for (const e of d) e[1] = Math.round(e[1] / s * 1000) / 10; draft = d; dirty = true; render(); });
    natB.addEventListener('click', () => { draft = null; dirty = false; opt.apply(null); render(); });
    applyB.addEventListener('click', () => { const d = rows().filter((e) => e[1] > 0); draft = null; dirty = false; opt.apply(d.length ? d : null); render(); });
    render();
    return { refresh() { if (!dirty) draft = null; render(); }, reset() { draft = null; dirty = false; render(); } };
  }
  root.OzoneMixEditor = OzoneMixEditor;
})(typeof self !== 'undefined' ? self : this);
