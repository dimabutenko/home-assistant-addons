// Twinkly Garland UI. All URLs are relative: required for HA ingress (page lives under a path prefix).
'use strict';

// ---- helpers ----------------------------------------------------------------
const $ = (s, r = document) => r.querySelector(s);

function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e[k] = v;
    else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'hidden') e[k] = v;
    else e.setAttribute(k, v);
  }
  for (const c of kids.flat(Infinity)) if (c !== undefined && c !== null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}

async function api(path, opts) {
  const r = await fetch(path, opts);
  const t = await r.text();
  let j; try { j = JSON.parse(t); } catch { j = t; }
  if (!r.ok) {
    const d = typeof j === 'object' && j ? j.detail : j;
    // a list of garlands that failed: one line each
    if (Array.isArray(d) && d.every(o => o && o.error)) throw new Error(d.map(o => `${o.device}: ${TS(o.error)}`).join('\n'));
    throw new Error(typeof d === 'string' ? d : JSON.stringify(d));
  }
  return j;
}
const send = (path, body, method = 'POST') => api(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const clone = o => JSON.parse(JSON.stringify(o));

let toastTimer = null;
function toast(msg, err = false, ms = 4000) {
  const t = $('#toast'); t.textContent = TS(msg); t.className = err ? 'err' : ''; t.hidden = false;
  clearTimeout(toastTimer); if (ms) toastTimer = setTimeout(() => t.hidden = true, ms);
}

function savedSetting(key, fallback) {
  try { return localStorage.getItem(key) || fallback; } catch { return fallback; /* no storage */ }
}

const S = {
  pals: [], status: [],
  tab: 'library', filter: '', sort: savedSetting('library-sort', 'saved'), creating: false, previewDevice: null,
  palSel: null, palDraft: null,
};
const palByName = n => S.pals.find(p => p.name === n);
const palTitle = p => (p.builtin ? T(p.name) : p.name);  // the built-in names are translated, the user's own are not
const gradient = stops => `linear-gradient(90deg, ${stops.map(s => `${s[1]} ${(s[0] * 100).toFixed(0)}%`).join(', ')})`;

// ---- "?" next to a setting: what it means and how it behaves (help.js) -----------------------------------------
// A click and not a hover, so it works on a phone; a click anywhere or Escape closes it.
function helpText(keys) {
  const key = [keys].flat().find(k => HELP_EN[k]);
  return key && ((LANG === 'ru' && HELP_RU[key]) || HELP_EN[key]);
}

function helpDialog(title, ...body) {
  const d = h('dialog', { class: 'help', onclick: () => d.close() }, title ? h('h3', {}, title) : null, body,
    h('div', { class: 'muted' }, T('Click to close.')));
  d.addEventListener('close', () => d.remove());
  document.body.append(d); d.showModal();
}

function helpBtn(keys, title) {
  title = T(title);
  return h('button', { class: 'small help', type: 'button', 'aria-label': T('Help: {title}', { title }), onclick: e => {
    e.preventDefault(); e.stopPropagation();  // inside a <label> the click would otherwise go on to its control
    helpDialog(title, (helpText(keys) || T('No help yet.')).split('\n').map(line => h('p', {}, line)));
  } }, '?');
}

// ---- animated dots on canvas ------------------------------------------------
const anims = new Set();
// only the canvases that can be seen are drawn: a library of 50 moving pictures is too much for a phone
const inView = window.IntersectionObserver ? new IntersectionObserver(entries => { for (const e of entries) e.target.seen = e.isIntersecting; }, { rootMargin: '100px' }) : null;
function decode(frames) { return frames.map(b => Uint8Array.from(atob(b), c => c.charCodeAt(0))); }

function drawFrame(a, idx) {
  const g = a.canvas.getContext('2d'), fr = a.frames[idx];
  g.clearRect(0, 0, a.canvas.width, a.canvas.height);
  for (let i = 0; i < a.pos.length; i++) {
    g.fillStyle = `rgb(${fr[3 * i]},${fr[3 * i + 1]},${fr[3 * i + 2]})`;
    g.beginPath(); g.arc(a.pos[i][0], a.pos[i][1], a.radius, 0, 6.2832); g.fill();
  }
}

function makeAnim(canvas, layout, frames, fps, radius) {
  const xs = layout.map(p => p[0]), ys = layout.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const pad = radius * 2 + 2, W = canvas.width;
  const sc = (W - 2 * pad) / ((x1 - x0) || 1);
  canvas.height = Math.round((y1 - y0) * sc + 2 * pad);
  const pos = layout.map(p => [pad + (p[0] - x0) * sc, canvas.height - pad - (p[1] - y0) * sc]);
  const a = { canvas, pos, frames, fps, radius, t0: performance.now(), last: -1 };
  anims.add(a);
  return a;
}
function stopAnim(a) { if (a) anims.delete(a); }
function tick(now) {
  for (const a of anims) {
    if (!a.canvas.isConnected) { anims.delete(a); if (inView) { inView.unobserve(a.canvas); a.canvas.watched = false; } continue; }
    if (inView) {
      if (!a.canvas.watched) { inView.observe(a.canvas); a.canvas.watched = true; }
      if (!a.canvas.seen) continue;
    }
    const idx = Math.floor((now - a.t0) / 1000 * a.fps) % a.frames.length;
    if (idx === a.last) continue;
    a.last = idx;
    drawFrame(a, idx);
  }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

// ---- tabs -----------------------------------------------------------------------
function showTab(t) {
  S.tab = t;
  const tab = t === 'wizard' ? 'library' : t;  // the editor of the library effects has no tab of its own
  for (const b of document.querySelectorAll('.tab')) b.classList.toggle('active', b.dataset.tab === tab);
  for (const v of ['library', 'wizard', 'garlands', 'palettes', 'scan']) $('#view-' + v).hidden = v !== t;
  if (t !== 'scan' && typeof scanStopCamera === 'function' && !SC.running) scanStopCamera();
  if (t !== 'wizard' && typeof wzStop === 'function') wzStop();
  if (t !== 'garlands') glStop();
  if (t === 'library') { libOpen(); loadStatus(); }
  if (t === 'wizard') wzOpen();
  if (t === 'garlands') { GL.views.clear(); renderGarlands(); loadStatus(); glStart(); }
  if (t === 'palettes') renderPalettes();
  if (t === 'scan') renderScan();
}
for (const b of document.querySelectorAll('.tab')) b.onclick = () => showTab(b.dataset.tab);

// ---- data loading -----------------------------------------------------------------
async function loadStatus(fresh = true) {
  try { S.status = await api('api/status' + (fresh ? '?fresh=true' : '')); } catch (e) { toast(T('Status failed: {error}', { error: TS(e.message) }), true); return; }
  initDevicePick();
  const typing = document.activeElement && ['INPUT', 'SELECT'].includes(document.activeElement.tagName) && document.activeElement.closest('#view-garlands');
  if (S.tab === 'garlands' && !typing) renderGarlands();
  if (S.tab === 'library') libBadges();
}
// One garland for all previews (library, editor): its LED layout is what every picture is drawn on.
function initDevicePick() {
  const names = S.status.map(x => x.name), sel = document.getElementById('dev-select');
  if (!names.length) { if (sel) sel.replaceChildren(); return; }
  if (!S.previewDevice || !names.includes(S.previewDevice)) {
    let saved = null; try { saved = localStorage.getItem('preview-device'); } catch { /* no storage */ }
    S.previewDevice = names.includes(saved) ? saved : names[0];
  }
  if (!sel) return;
  sel.replaceChildren(...names.map(n => h('option', { value: n, selected: n === S.previewDevice }, n)));
  sel.onchange = () => setPreviewDevice(sel.value);
}

function setPreviewDevice(name) {
  if (name === S.previewDevice) return;
  S.previewDevice = name;
  try { localStorage.setItem('preview-device', name); } catch { /* no storage */ }
  const sel = document.getElementById('dev-select'); if (sel) sel.value = name;
  if (S.tab === 'library') libRender();
  if (S.tab === 'wizard' && typeof wzRender === 'function') { wzRender(); if (WZ.item) wzStart(); }
  if (S.tab === 'scan' && typeof scanLoadMode === 'function' && !SC.running) { scanLoadMode(name); renderScan(); }
}

// the layout, shape or colours changed: the thumbnails of the library are drawn again
function layoutChanged() { GL.views.clear(); if (typeof WZ !== 'undefined') WZ.clips.clear(); }

// ---- garlands ------------------------------------------------------------------------
// The picture on a card is the frame last sent to that garland, drawn on its LEDs as they hang.
const GL = { views: new Map(), run: null };  // views: name -> {canvas, anim}

function glView(name) {
  let v = GL.views.get(name);
  if (!v) {
    GL.views.set(name, v = { canvas: h('canvas', { width: 360, class: 'gl-view' }), anim: null });
    api(`api/devices/${encodeURIComponent(name)}/view`).then(layout => {
      v.anim = makeAnim(v.canvas, layout, [new Uint8Array(3 * layout.length)], 30, 2.6);
    }).catch(e => { GL.views.delete(name); toast(`${name}: ${e.message}`, true); });
  } else if (v.anim) { anims.add(v.anim); v.anim.last = -1; }
  return v.canvas;
}

function glStop() { if (GL.run) clearTimeout(GL.run.timer); GL.run = null; }

function glStart() {
  glStop();
  const mine = GL.run = { timer: null, stale: 0 };
  const next = async () => {
    let wait = 60;
    try {
      if (!document.hidden) {
        const frames = await api('api/live/frames');
        if (GL.run !== mine) return;
        if (!Object.keys(frames).length) wait = 1000;  // nothing plays: look now and then
        for (const [name, f] of Object.entries(frames)) {
          const v = GL.views.get(name);
          if (!v || !v.anim) continue;
          v.anim.frames[0] = Uint8Array.from(atob(f.frame), c => c.charCodeAt(0));
          v.anim.last = -1; anims.add(v.anim);
        }
        // a stream started, ended or changed its effect (a new round): the cards follow
        const changed = S.status.some(d => (d.live && d.live.scene) !== (frames[d.name] && frames[d.name].scene));
        if (changed && Date.now() - mine.stale > 3000) { mine.stale = Date.now(); await loadStatus(); }
      }
    } catch { wait = 3000; }
    if (GL.run === mine) mine.timer = setTimeout(next, wait);
  };
  next();
}

// the editor of the effect a garland plays
async function editPlaying(name) {
  if (!await wzLoad()) return;
  const item = WZ.data.items.find(i => i.name === name);
  if (item) return libEdit(item);
  toast(`"${name}" does not exist any more.`, true);
}

const fpsInput = d => h('span', { class: 'muted' }, T('Live frames/s') + ' ', helpBtn('live_fps', 'Live frames a second'), ' ',
  h('input', { type: 'number', min: 2, max: 25, step: 1, style: 'width:60px', value: Math.round(d.live_fps || 12), onchange: e => saveLiveFps(d.name, Number(e.target.value)) }));

async function saveLiveFps(name, v) {
  try {
    v = Math.max(2, Math.min(25, v || 12));
    await send(`api/devices/${encodeURIComponent(name)}/settings`, { live_fps: v }, 'PUT');
    toast(T('Live effects on {name}: {n} frames a second.', { name, n: v }));
    loadStatus();
  } catch (e) { toast(T('Not saved: {error}', { error: TS(e.message) }), true, 8000); }
}

function deviceCard(d) {
  const title = h('h2', {}, h('span', { class: 'dot' + (d.online ? ' on' : '') }), `${d.name} (${d.host})`);
  let now;
  if (!d.online) now = h('div', { class: 'bad' }, T('Offline ({error})', { error: d.error ? TS(d.error) : T('no answer') }));
  else if (d.scanning) now = h('div', { class: 'warn' }, T('A position scan is running.'));
  else if (d.live) now = [
    h('div', {}, h('b', {}, T('Live effect: {name}', { name: d.live.scene })), h('span', { class: 'muted' }, '  ·  ' + T('{fps} fps · {s} s · frame {ms} ms', { fps: d.live.fps, s: d.live.seconds, ms: d.live.compute_ms }))),
    h('div', { class: 'muted' }, T('The garland is streamed in real time. It goes back to how it was when you stop it.') + (d.live.relogins ? ' ' + T('Re-logins: {n}.', { n: d.live.relogins }) : '')),
    glView(d.name),
    h('div', { class: 'row', style: 'margin-top:8px' },
      h('button', { class: 'primary', onclick: () => editPlaying(d.live.scene) }, T('Edit this effect')),
      h('button', { onclick: () => stopLive(d.name) }, T('Stop live effect')))];
  else now = [
    h('div', {}, h('b', {}, d.mode === 'off' ? T('Off') : T('On (mode: {mode})', { mode: d.mode })), h('span', { class: 'muted' }, `  ·  fw ${d.firmware}`)),
    h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { onclick: () => loadStatus(true) }, T('Refresh')))];
  return h('div', { class: 'card' }, title, now,
    h('div', { class: 'row', style: 'margin-top:8px' },
      fpsInput(d),
      h('span', { class: 'muted' }, T('Shape') + ' ', helpBtn('device_shape', 'Shape'), ' ',
        h('select', { class: 'small', onchange: e => saveShape(d.name, e.target.value) }, [['wall', N('wall / window')], ['tree', N('tree (cone)')]].map(([v, t]) => h('option', { value: v, selected: (d.shape || 'wall') === v }, T(t))))),
      (d.shape === 'tree' ? h('span', { class: 'muted' }, T('Back dimming %') + ' ', helpBtn('shade', 'Back dimming'), ' ',
        h('input', { type: 'number', min: 0, max: 100, step: 5, style: 'width:64px', value: Math.round((d.shade === undefined ? 0.5 : d.shade) * 100), onchange: e => saveShade(d.name, Number(e.target.value)) })) : null),
      h('span', { class: 'muted' }, T('Real size of the lit area, w x h:') + ' ', helpBtn('aspect', 'Real size of the lit area')),
      h('input', { type: 'number', min: 1, step: 'any', id: `pw-${d.name}`, style: 'width:80px', placeholder: T('width'), value: d.aspect ? Math.round(d.aspect * 100) : '' }),
      h('span', {}, 'x'),
      h('input', { type: 'number', min: 1, step: 'any', id: `ph-${d.name}`, style: 'width:80px', placeholder: T('height'), value: d.aspect ? 100 : '' }),
      h('button', { class: 'small', onclick: () => saveAspect(d.name) }, T('Save size'))));
}

function renderGarlands() {
  $('#view-garlands').replaceChildren(h('div', { class: 'devices' }, S.status.length ? S.status.map(deviceCard) : h('div', { class: 'card muted' }, T('Loading devices... (add devices in the add-on options)'))));
}

async function saveShade(name, pct) {
  try {
    await send(`api/devices/${encodeURIComponent(name)}/settings`, { shade: Math.max(0, Math.min(100, pct)) / 100 }, 'PUT');
    toast(T('Back dimming saved. A running effect takes it when it is started again.'));
    layoutChanged(); loadStatus();
  } catch (e) { toast(T('Not saved: {error}', { error: TS(e.message) }), true, 8000); }
}

async function saveShape(name, shape) {
  try {
    await send(`api/devices/${encodeURIComponent(name)}/settings`, { shape }, 'PUT');
    toast(shape === 'tree' ? T('Set as a tree: effects can use the mapping "from the tip" (choose it in the effect editor). Enter the width at the base and the height below.') : T('Set as a wall.'));
    layoutChanged(); loadStatus();
  } catch (e) { toast(T('Not saved: {error}', { error: TS(e.message) }), true, 8000); }
}

async function saveAspect(name) {
  const w = Number(document.getElementById(`pw-${name}`).value), hh = Number(document.getElementById(`ph-${name}`).value);
  const aspect = w > 0 && hh > 0 ? w / hh : null;
  try {
    await send(`api/devices/${encodeURIComponent(name)}/settings`, { aspect }, 'PUT');
    toast(aspect ? T('Proportions saved ({ratio} : 1).', { ratio: aspect.toFixed(2) }) : T('Proportions reset.'));
    layoutChanged(); loadStatus();
  } catch (e) { toast(T('Not saved: {error}', { error: TS(e.message) }), true, 8000); }
}

async function stopLive(name) {
  try { await send('api/live/stop', { devices: [name] }); toast(T('Live effect stopped.')); } catch (e) { toast(e.message, true, 8000); }
  loadStatus();
}

document.getElementById('next-effect').onclick = async e => {
  const b = e.currentTarget; b.disabled = true;
  try {
    const out = await send('api/live/next', {});
    toast(out.map(o => `${o.device}: ${o.live || TS(o.error)}`).join(' · '), out.some(o => o.error));
  } catch (err) { toast(err.message, true, 8000); }
  b.disabled = false;
  loadStatus();
};

// ---- palettes ----------------------------------------------------------------------------
function renderPalettes() {
  const root = $('#view-palettes'); root.replaceChildren();
  const sel = S.palDraft;
  const list = h('div', {}, h('button', { class: 'primary', style: 'margin-bottom:10px', onclick: newPalette }, T('+ New palette')),
    S.pals.map(p => h('div', { class: 'card pal-item' + (sel && sel.orig === p.name ? ' sel' : ''), onclick: () => { S.palDraft = { orig: p.name, builtin: p.builtin, name: p.name, stops: clone(p.stops) }; renderPalettes(); } },
      h('b', {}, palTitle(p), p.builtin ? h('span', { class: 'muted' }, '  ' + T('built-in')) : null),
      h('div', { class: 'swatch', style: `background:${gradient(p.stops)}` }))));
  let edit;
  if (!sel) edit = h('div', { class: 'card muted' }, T('Select a palette to see or edit it. Built-in ones are read-only: duplicate them to make your own.'));
  else {
    const bar = h('div', { class: 'swatch', style: `height:32px;background:${gradient(sel.stops)}` });
    const refresh = () => { sel.stops.sort((a, b) => a[0] - b[0]); bar.style.background = gradient(sel.stops); };
    edit = h('div', { class: 'card' },
      h('h2', {}, sel.builtin ? T('{name} (built-in, read-only)', { name: T(sel.name) }) : T('Edit palette')),
      bar,
      h('div', { class: 'row', style: 'margin-top:10px' }, T('Colour stops'), helpBtn('palette_stops', N('Colour stops'))),
      h('div', { class: 'field', style: 'margin-top:10px' }, h('label', {}, T('Name'), h('input', { type: 'text', maxlength: 32, value: sel.name, disabled: sel.builtin, oninput: e => sel.name = e.target.value }))),
      sel.stops.map((s, i) => h('div', { class: 'stop' },
        h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: s[0], disabled: sel.builtin, oninput: e => { s[0] = Number(e.target.value); refresh(); } }),
        h('span', { class: 'muted' }, `${Math.round(s[0] * 100)}%`),
        h('input', { type: 'color', value: s[1], disabled: sel.builtin, oninput: e => { s[1] = e.target.value; refresh(); } }),
        sel.builtin ? null : h('button', { class: 'small danger', disabled: sel.stops.length <= 2, onclick: () => { sel.stops.splice(i, 1); renderPalettes(); } }, T('Remove')))),
      h('div', { class: 'row', style: 'margin-top:8px' },
        sel.builtin ? null : h('button', { onclick: () => { sel.stops.push([0.5, '#ffffff']); refresh(); renderPalettes(); } }, T('+ Add colour')),
        sel.builtin ? null : h('button', { class: 'primary', onclick: savePalette }, T('Save')),
        h('button', { onclick: () => { S.palDraft = { orig: null, builtin: false, name: uniquePal(sel.name + ' copy'), stops: clone(sel.stops) }; renderPalettes(); } }, T('Duplicate')),
        !sel.builtin && sel.orig ? h('button', { class: 'danger', onclick: deletePalette }, T('Delete')) : null),
      h('div', { class: 'muted' }, T('Effects sample the palette from its first colour (dark / low) to its last (bright / high).')));
  }
  root.append(h('div', { class: 'pals' }, list, edit));
}
function uniquePal(base) {
  let n = base.slice(0, 32), k = 2;
  while (palByName(n)) { const suf = ` ${k++}`; n = base.slice(0, 32 - suf.length) + suf; }
  return n;
}
function newPalette() { S.palDraft = { orig: null, builtin: false, name: uniquePal('my palette'), stops: [[0, '#000000'], [1, '#ff8800']] }; renderPalettes(); }
async function savePalette() {
  const d = S.palDraft, name = d.name.trim();
  const custom = S.pals.filter(p => !p.builtin && p.name !== d.orig).map(p => ({ name: p.name, stops: p.stops }));
  custom.push({ name, stops: d.stops });
  try {
    const renamed = d.orig && d.orig !== name ? `?renamed_from=${encodeURIComponent(d.orig)}&renamed_to=${encodeURIComponent(name)}` : '';
    await send('api/palettes' + renamed, custom, 'PUT');  // effects that used the old name keep working
    S.pals = await api('api/palettes'); S.palDraft = { orig: name, builtin: false, name, stops: clone(d.stops) };
    toast(T('Palette saved.')); layoutChanged(); renderPalettes();
  } catch (e) { toast(T('Not saved: {error}', { error: TS(e.message) }), true, 8000); }
}
async function deletePalette() {
  const d = S.palDraft;
  if (!confirm(T('Delete palette "{name}"? Effects that use it fall back to rainbow.', { name: d.orig }))) return;
  try { await send('api/palettes', S.pals.filter(p => !p.builtin && p.name !== d.orig).map(p => ({ name: p.name, stops: p.stops })), 'PUT'); S.pals = await api('api/palettes'); S.palDraft = null; layoutChanged(); renderPalettes(); } catch (e) { toast(e.message, true); }
}

// ---- start -------------------------------------------------------------------------------
const previewHelp = () => $('#dev-help').replaceChildren(helpBtn('preview_device', N('Preview on')));
window.addEventListener('DOMContentLoaded', async () => {  // after the other scripts: the library uses the wizard
  try { S.pals = await api('api/palettes'); } catch (e) { $('#view-library').textContent = T('Failed to load: {error}', { error: TS(e.message) }); return; }
  applyStaticText();
  const lang = $('#lang-select');
  lang.value = LANG;
  lang.onchange = () => { setLanguage(lang.value); previewHelp(); showTab(S.tab); };
  previewHelp();
  libOpen();
  await loadStatus();
  libRender();  // the saved "Preview on" garland is known now
  setInterval(() => { if ((S.tab === 'library' || S.tab === 'garlands') && !document.hidden) loadStatus(false); }, 45000);
});
