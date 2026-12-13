// Library tab and the effect editor (wizard): layered live effects, Colours -> Pattern -> Tune -> Sensors, on top of api/wizard (app/layered.py).
'use strict';

const WZ = {
  data: null, item: null, orig: null, isNew: false, step: 0, reached: 0,
  live: null, timer: null, open: null, sensor: null, variations: null, dirty: false,
  clips: new Map(), pending: [],
  picking: new Set(),  // ids of the layers whose list of patterns is open
};
const WZ_STEPS = [N('Colours'), N('Pattern'), N('Tune'), N('Sensors')];
const WZ_BLENDS = { normal: N('cover'), add: N('add light'), screen: N('add softly'), multiply: N('tint'), max: N('brightest wins'), over: N('on top') };
const WZ_MASKS = { none: N('everywhere'), x: N('left to right'), y: N('bottom to top'), radial: N('from the centre') };
const WZ_MAPPINGS = { plane: N('front view'), apex: N('from the tip'), cone: N('around the cone'), wrap: N('wrapped') };
const WZ_REACTION = [[N('instant'), 0], [N('smooth'), 2], [N('very smooth'), 15]];
const WZ_SORTS = { saved: N('as saved'), name: N('by name'), pattern: N('by base pattern') };
const WZ_SHAPES = { any: N('any'), wall: N('wall'), tree: N('tree') };

const wzDevice = () => S.previewDevice || (S.status[0] && S.status[0].name) || (WZ.data && Object.keys(WZ.data.shapes)[0]);
const wzType = k => WZ.data.types[k];

async function wzOpen() {
  if (!WZ.data) $('#view-wizard').replaceChildren(h('div', { class: 'muted' }, T('Loading...')));
  if (!await wzLoad()) return;
  wzRender();
  if (!S.status.length) { await loadStatus(); if (S.tab !== 'wizard') return; wzRender(); }
  if (WZ.item) wzStart();
}

async function wzLoad() {
  try { WZ.data = await api('api/wizard'); return true; } catch (e) { toast(T('Effects: {error}', { error: TS(e.message) }), true, 8000); return false; }
}

// -- the library -----------------------------------------------------------------------------------------------
// the saved order, by name, or by the kind of the first (base) layer and then by name
function libSorted(items) {
  if (S.sort === 'saved') return items;
  const name = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  const base = i => T(wzType(i.layers[0].type).title);
  return [...items].sort(S.sort === 'pattern' ? (a, b) => base(a).localeCompare(base(b)) || name(a, b) : name);
}

function libSetSort(v) {
  S.sort = v;
  try { localStorage.setItem('library-sort', v); } catch { /* no storage */ }
  libRender();
}

async function libOpen() {
  S.creating = false;
  if (!WZ.data) $('#view-library').replaceChildren(h('div', { class: 'muted' }, T('Loading...')));
  if (await wzLoad()) libRender();
}

function libRender() {
  if (!WZ.data || S.tab !== 'library') return;
  WZ.pending = [];
  const search = h('input', { type: 'text', placeholder: T('Filter...'), value: S.filter, oninput: e => { S.filter = e.target.value; libRender(); const i = $('#view-library .toolbar input'); i.focus(); i.setSelectionRange(S.filter.length, S.filter.length); } });
  const sorted = libSorted(WZ.data.items);
  const list = sorted.filter(i => i.name.toLowerCase().includes(S.filter.toLowerCase()));
  $('#view-library').replaceChildren(...[
    h('div', { class: 'toolbar' },
      h('button', { class: 'primary', onclick: () => { S.creating = !S.creating; libRender(); } }, T('Create effect')),
      WZ.item && WZ.dirty ? h('button', { onclick: () => showTab('wizard') }, T('Continue editing "{name}"', { name: WZ.item.name })) : null,
      search,
      h('span', { class: 'row' }, T('Sort'), wzSelect(WZ_SORTS, S.sort, libSetSort), helpBtn('sort', N('Sort'))),
      h('span', { class: 'muted' }, T('{n} effects, all of them in "random".', { n: WZ.data.items.length }))),
    S.creating ? h('div', { class: 'card', style: 'margin-bottom:12px' },
      h('div', { class: 'row' },
        h('button', { onclick: () => libNew(wzTemplate('stripes'), 'effect') }, T('From scratch')),
        h('span', { class: 'muted' }, T('or from an existing effect:')), helpBtn('new_effect', N('Create effect'))),
      h('div', { class: 'row', style: 'margin-top:8px' }, sorted.map(i => h('button', { class: 'small', onclick: () => libNew(i, `${i.name.slice(0, 24)} copy`) }, i.name)))) : null,
    h('div', { class: 'grid' }, list.map(libCard)),
  ].filter(Boolean));
  libBadges();
  wzFetchClips();
}

function libCard(item) {
  const edit = () => libEdit(item);
  return h('div', { class: 'card fx' },
    wzThumb(item, edit, null),
    h('div', { class: 'name' }, item.name),
    h('div', { class: 'muted' }, `${item.layers.map(l => T(wzType(l.type).title)).join(' + ')}${item.shape && item.shape !== 'any' ? ' · ' + (item.shape === 'tree' ? T('for a tree') : T('for a wall')) : ''}`),
    h('div', { class: 'row', 'data-playing': item.name }),
    h('div', { class: 'row' },
      h('button', { class: 'small primary', onclick: () => libPlay(item.name) }, T('Play')),
      h('button', { class: 'small', onclick: edit }, T('Edit')),
      h('button', { class: 'small danger', onclick: () => libDelete(item.name) }, T('Delete'))));
}

// which garlands play an effect: updated in place, the previews keep running
function libBadges() {
  for (const box of document.querySelectorAll('#view-library [data-playing]')) {
    const on = S.status.filter(d => d.live && d.live.scene === box.dataset.playing).map(d => d.name);
    box.replaceChildren(...(on.length ? [h('span', { class: 'badge play' }, T('playing on {names}', { names: on.join(', ') }))] : []));
  }
}

const libDiscard = () => !(WZ.item && WZ.dirty) || confirm(T('Drop the unsaved changes of "{name}"?', { name: WZ.item.name }));

function libEdit(item) {
  if (WZ.item && WZ.dirty && WZ.orig === item.name) return showTab('wizard');
  if (!libDiscard()) return;
  wzEdit(item, false); showTab('wizard');
}

// a new effect: a template ("From scratch") or an unsaved copy of an existing one
function libNew(source, base) {
  if (!libDiscard()) return;
  wzEdit(source, true, base); showTab('wizard');
}

async function libPlay(name) {
  const dev = wzDevice();
  if (!dev) { toast(T('No garland configured.'), true); return; }
  try { await send('api/live/play', { scene: name, devices: [dev], restart: true }); toast(T('Playing "{name}" on {dev}.', { name, dev })); } catch (e) { toast(e.message, true, 9000); }
  loadStatus();
}

async function libDelete(name) {
  if (!confirm(T('Delete "{name}"?', { name }))) return;
  try { await api('api/wizard/' + encodeURIComponent(name), { method: 'DELETE' }); } catch (e) { toast(e.message, true); return; }
  if (WZ.orig === name) WZ.item = null;
  await wzLoad(); libRender();
}

// -- items ---------------------------------------------------------------------------------------------
function wzLayer(kind, id) {
  const t = wzType(kind);
  const params = Object.fromEntries(t.params.map(p => [p.key, p.default]));
  for (const [k, c] of Object.entries(t.choices)) params[k] = c.default;
  const layer = { id, type: kind, mapping: 'plane', params, palette: null, blend: t.blend || 'screen', opacity: 1, base: 0, mask: { type: 'none', from: 0, to: 1, invert: false } };
  if (t.readings) layer.readings = clone(t.readings);
  return layer;
}
const wzReading = (ly, key) => (ly.readings || []).findIndex(r => r.id === key);
const wzTemplate = kind => ({ name: '', shape: 'any', brightness: 0.9, event: 'none',
  colors: { mode: 'fixed', palettes: [wzType(kind).palette], at: [] }, layers: [wzLayer(kind, 'l1')], bind: {} });

function wzFreeName(base) {
  const taken = new Set(WZ.data.items.map(i => i.name));
  let name = /copy$/.test(base) ? base : `My ${base}`, k = 2;
  const stem = name;
  while (taken.has(name)) name = `${stem.slice(0, 29)} ${k++}`;
  return name;
}

function wzEdit(item, isNew, base) {
  wzStop();
  WZ.item = clone(item); WZ.isNew = isNew; WZ.orig = isNew ? null : item.name;
  if (isNew) WZ.item.name = wzFreeName(base);
  // only a layer whose pattern nobody has picked opens with the list; a saved or copied effect has its patterns
  WZ.picking = new Set(isNew && base === 'effect' ? WZ.item.layers.map(l => l.id) : []);
  WZ.step = 0; WZ.reached = isNew && base === 'effect' ? 0 : WZ_STEPS.length - 1;
  WZ.open = null; WZ.sensor = null; WZ.variations = null; WZ.dirty = isNew;
}

function wzBack() { showTab('library'); }  // unsaved changes stay: "Continue editing" in the library

// a setting changed: the preview takes it, the page is redrawn if asked
function wzChanged(redraw = true) {
  WZ.dirty = true;
  if (redraw) wzRender();
  clearTimeout(WZ.timer); WZ.timer = setTimeout(wzUpdate, 250);
}

// -- preview -------------------------------------------------------------------------------------------
async function wzStart() {
  wzStop();
  const dev = wzDevice();
  if (!dev || !WZ.item) return;
  const mine = WZ.live = { id: null, timer: null };
  try {
    const r = await send('api/wizard/preview/start', { device: dev, item: WZ.item });
    if (WZ.live !== mine) return;
    mine.id = r.id;
    mine.anim = makeAnim(document.getElementById('wz-canvas'), r.layout, [new Uint8Array(3 * r.layout.length)], 12, 2.6);
    wzTick(mine);
  } catch (e) { if (WZ.live === mine) { WZ.live = null; toast(e.message, true, 7000); } }
}

async function wzUpdate() {
  if (!WZ.item) return;
  if (!WZ.live || !WZ.live.id) return wzStart();
  try { await send(`api/wizard/preview/${WZ.live.id}/update`, WZ.item); } catch (e) {
    if (/expired/.test(e.message)) wzStart(); else toast(e.message, true, 7000);
  }
}

async function wzTick(mine) {
  if (WZ.live !== mine) return;
  if (document.hidden) { mine.timer = setTimeout(() => wzTick(mine), 1000); return; }  // nobody looks: no frames
  try {
    const r = await api(`api/live/preview/${mine.id}/frame`);
    if (WZ.live !== mine) return;
    mine.anim.frames[0] = Uint8Array.from(atob(r.frame), c => c.charCodeAt(0)); mine.anim.last = -1;
    const now = document.getElementById('wz-now');
    if (now && WZ.open && r.values[WZ.open]) {
      const v = r.values[WZ.open];
      now.textContent = T('the effect sees {n} %', { n: Math.round(v.value * 100) }) + (v.kick > 0.05 ? ' · ' + T('jump!') : '');
    }
  } catch (e) {
    if (WZ.live === mine && /expired/.test(e.message)) wzStart(); else if (WZ.live === mine) toast(e.message, true);
    return;
  }
  mine.timer = setTimeout(() => wzTick(mine), 80);
}

function wzStop() {
  clearTimeout(WZ.timer);
  const L = WZ.live; if (!L) return;
  WZ.live = null; clearTimeout(L.timer); stopAnim(L.anim);
  if (L.id) fetch(`api/live/preview/${L.id}/stop`, { method: 'POST' }).catch(() => {});
}

async function wzManual(body) {
  if (!WZ.live || !WZ.live.id) return;
  try { await send(`api/live/preview/${WZ.live.id}/manual`, { name: WZ.open, ...body }); } catch (e) { toast(e.message, true); }
}

// -- thumbnails: short loops rendered by the add-on, fetched in one request after the page is drawn ------------------
function wzThumb(item, onclick, caption, selected) {
  const canvas = h('canvas', { width: 220 });
  const key = JSON.stringify([wzDevice(), item.layers, item.colors, item.brightness, item.bind]);
  const c = WZ.clips.get(key);
  if (c) makeAnim(canvas, c.layout, c.frames, c.fps, 1.7);
  else WZ.pending.push({ key, item, canvas });
  return h('button', { class: 'wz-thumb' + (selected ? ' sel' : ''), onclick }, canvas, caption ? h('span', {}, caption) : null);
}

async function wzFetchClips() {
  const todo = WZ.pending.splice(0), dev = wzDevice();
  if (!todo.length || !dev) return;
  const uniq = [...new Map(todo.map(t => [t.key, t])).values()];
  for (let i = 0; i < uniq.length; i += 12) {
    const part = uniq.slice(i, i + 12);
    let r;
    try { r = await send('api/wizard/clips', { device: dev, items: part.map(t => t.item) }); } catch (e) { toast(e.message, true, 7000); return; }
    part.forEach((t, k) => WZ.clips.set(t.key, { layout: r.layout, fps: r.fps, frames: decode(r.clips[k]) }));
    for (const t of todo) {
      const c = WZ.clips.get(t.key);
      if (c && part.some(p => p.key === t.key) && t.canvas.isConnected) makeAnim(t.canvas, c.layout, c.frames, c.fps, 1.7);
    }
  }
  while (WZ.clips.size > 240) WZ.clips.delete(WZ.clips.keys().next().value);
}

// -- saving and the garland ------------------------------------------------------------------------------
async function wzSave() {
  WZ.item.name = WZ.item.name.trim();
  let r;
  try { r = await send('api/wizard', { item: WZ.item, orig: WZ.orig }, 'PUT'); } catch (e) { toast(e.message, true, 9000); return false; }
  WZ.item = r.item; WZ.orig = r.item.name; WZ.isNew = false; WZ.reached = WZ_STEPS.length - 1; WZ.dirty = false;
  await wzLoad(); wzRender(); wzUpdate(); toast(T('Saved.'));
  return true;
}

async function wzDelete() {
  if (!WZ.orig || !confirm(T('Delete "{name}"?', { name: WZ.orig }))) return;
  try { await api('api/wizard/' + encodeURIComponent(WZ.orig), { method: 'DELETE' }); } catch (e) { toast(e.message, true); return; }
  WZ.item = null; showTab('library');
}

async function wzPlay() {
  if (!await wzSave()) return;
  const dev = wzDevice();
  try {
    await send('api/live/play', { scene: WZ.orig, devices: [dev], restart: true });
    toast(T('Playing on {dev}.', { dev }));
  } catch (e) { toast(e.message, true, 9000); }
}

async function wzStopGarland() {
  try { await send('api/live/stop', { devices: [wzDevice()] }); toast(T('Stopped.')); } catch (e) { toast(e.message, true); }
}

async function wzVariations() {
  try { WZ.variations = (await send('api/wizard/variations', WZ.item)).items; wzRender(); } catch (e) { toast(e.message, true); }
}

// -- small controls ----------------------------------------------------------------------------------------
function wzSeg(options, value, onpick) {
  return h('span', { class: 'wz-seg' }, options.map(([v, label]) => h('button', { class: v === value ? 'on' : null, onclick: () => onpick(v) }, T(label))));
}
function wzSelect(map, value, onpick) {
  return h('select', { class: 'small', onchange: e => onpick(e.target.value) },
    Object.entries(map).map(([v, label]) => h('option', { value: v, selected: v === value }, T(label))));
}
function wzRange(value, lo, hi, step, oninput) {
  const out = h('span', { class: 'muted wz-val' }, String(+Number(value).toFixed(3)));
  return h('div', { class: 'wz-range' }, h('input', { type: 'range', min: lo, max: hi, step, value, oninput: e => { out.textContent = e.target.value; oninput(Number(e.target.value)); } }), out);
}
const wzNum = (value, onchange) => h('input', { type: 'number', step: 'any', value, class: 'wz-num', onchange: e => { if (e.target.value !== '') onchange(Number(e.target.value)); } });

function wzSensorButton(slot) {
  const b = WZ.item.bind[slot];
  return h('button', { class: 'wz-sensor' + (b ? ' on' : ''), title: b ? b.sensor.entity : T('Let a Home Assistant sensor drive this'),
    onclick: () => wzToggle(slot) }, b ? '◉ ' + b.sensor.entity.split('.')[1].replace(/_/g, ' ').slice(0, 24) : '◎ ' + T('sensor'));
}

// a slider that a sensor can drive: {slot, label, help, lo, hi, step, value, set}
function wzSlider(o) {
  const b = WZ.item.bind[o.slot];
  const pusher = wzPusher(o.slot);
  return h('div', { class: 'wz-row' },
    h('div', { class: 'wz-head' }, h('span', { class: 'wz-label' }, o.label, helpBtn(o.help, o.label)), wzSensorButton(o.slot)),
    pusher ? h('div', { class: 'muted' }, T('jumps to {value} when {entity} jumps', { value: WZ.item.bind[pusher].push_to, entity: WZ.item.bind[pusher].sensor.entity })) : null,
    b ? h('div', { class: 'muted' }, T('follows the sensor: {from} to {to}', { from: b.from, to: b.to }))
      : wzRange(o.value, o.lo, o.hi, o.step, v => { o.set(v); wzChanged(false); }),
    WZ.open === o.slot ? wzPicker(o.slot, o) : null);
}

// -- the sensor picker -------------------------------------------------------------------------------------
function wzToggle(slot) {
  WZ.open = WZ.open === slot ? null : slot; WZ.sensor = { q: '', results: null, info: null };
  wzRender();
  if (WZ.open && WZ.item.bind[slot]) wzSensorInfo(slot);
}

async function wzSearch(q) {
  WZ.sensor.q = q;
  let list;
  try { list = await api('api/ha/entities?q=' + encodeURIComponent(q)); } catch (e) { toast(e.message, true); return; }
  if (!WZ.sensor || WZ.sensor.q !== q) return;
  WZ.sensor.results = list;
  const box = document.getElementById('wz-results'); if (box) box.replaceChildren(...wzResults(WZ.open));
}

function wzResults(slot) {
  const list = WZ.sensor.results || [];
  if (!list.length) return [h('div', { class: 'muted' }, WZ.sensor.results ? T('Nothing found.') : T('Type a part of the name, e.g. power, temperature, door.'))];
  return list.map(e => h('button', { class: 'wz-ent', onclick: () => wzPickEntity(slot, e) },
    h('span', {}, e.name || e.entity_id), h('span', { class: 'muted' }, `${e.entity_id} · ${e.state} ${e.unit}`)));
}

const wzRound = v => +Number(v).toPrecision(3);

async function wzPickEntity(slot, e, attribute = '') {
  const old = WZ.item.bind[slot];
  const s = { smooth: 2, kick: 0.25, auto: false, ...(old ? old.sensor : {}), entity: e.entity_id, attribute, min: 0, max: 1 };
  let info = null;
  try { info = await send('api/wizard/sensor', { sensor: s }); } catch (err) { toast(err.message, true, 7000); }
  if (info) {  // the scale starts as the range of the last half hour
    const lo = info.lo ?? info.value, hi = info.hi ?? info.value;
    const binary = /^(binary_sensor|switch|input_boolean|light|person|media_player)\./.test(s.entity) && !attribute;
    if (!binary && lo !== null && lo !== undefined) { s.min = wzRound(lo); s.max = wzRound(hi > lo ? hi : lo + Math.max(1, Math.abs(lo) * 0.1)); }
    if (s.max === s.min) s.max = s.min + 1;
  }
  const bind = { sensor: s };
  for (const k of ['jump', 'color', 'push', 'push_to']) if (old && old[k] !== undefined) bind[k] = old[k];
  if (wzIsJump(slot) && !bind.jump) bind.jump = 'ring';
  const slider = wzSliderOf(slot);
  const pusher = wzPusher(slot);
  if (slider && pusher) {  // one sensor on a slider: its own one replaces the push of another
    WZ.item.bind[pusher].push = '';
    toast(T('"{slider}" is not pushed by {entity} any more: a slider takes one sensor.', { slider: wzSlotLabel(slot), entity: WZ.item.bind[pusher].sensor.entity }), false, 6000);
  }
  if (slider) {
    bind.from = old ? old.from : slider.reading ? 0 : slider.value;  // a reading is shown over its whole range
    bind.to = old ? old.to : slider.reading ? 1 : +(Math.round((slider.value + (slider.hi - slider.value) * 0.6) / slider.step) * slider.step).toFixed(3);
  }
  WZ.item.bind[slot] = bind;
  if (WZ.open === slot) WZ.sensor = { q: '', results: null, info: null, attributes: e.attributes || [], entity: e };
  wzChanged();
  if (WZ.open === slot) wzSensorInfo(slot);  // the chart and its jumps with the scale that was just set
}

async function wzSensorInfo(slot) {
  const b = WZ.item.bind[slot];
  if (!b) return;
  const asked = JSON.stringify(b.sensor);
  try {
    const info = await send('api/wizard/sensor', { sensor: b.sensor });
    if (WZ.open !== slot || JSON.stringify(b.sensor) !== asked) return;
    WZ.sensor.info = info;
    if (!WZ.sensor.entity) {
      const found = (await api('api/ha/entities?q=' + encodeURIComponent(b.sensor.entity))).find(x => x.entity_id === b.sensor.entity);
      if (found && WZ.open === slot) { WZ.sensor.entity = found; WZ.sensor.attributes = found.attributes; }
    }
    wzRender();
  } catch (e) { toast(e.message, true, 7000); }
}

const wzIsJump = slot => /^jump[1-8]$/.test(slot);
// the binding of another sensor that pushes this slider on a jump
const wzPusher = slot => Object.keys(WZ.item.bind).find(s => s !== slot && WZ.item.bind[s].push === slot);
// after sliders are gone: a push that pointed at one has nothing to push
function wzCleanPushes() {
  for (const b of Object.values(WZ.item.bind)) if (b.push && !wzSliderSlots().includes(b.push)) b.push = '';
}
function wzSliderSlots() {
  return ['brightness', ...WZ.item.layers.flatMap(l => [...wzType(l.type).params.map(p => p.key), ...(l.readings || []).map(r => r.id), 'opacity', 'base'].map(k => `${l.id}.${k}`))];
}

// {value, lo, hi} of the slider behind a slot, null for the slots without one (colours, event, jump)
function wzSliderOf(slot) {
  if (slot === 'brightness') return { value: WZ.item.brightness, lo: 0.05, hi: 1, step: 0.05 };
  const [id, key] = slot.split('.');
  const ly = WZ.item.layers.find(l => l.id === id);
  if (!ly || !key) return null;
  if (key === 'opacity' || key === 'base') return { value: ly[key], lo: 0, hi: 1, step: 0.05 };
  const r = wzReading(ly, key);
  if (r >= 0) return { value: ly.readings[r].level, lo: 0, hi: 1, step: 0.05, reading: true };
  const p = wzType(ly.type).params.find(x => x.key === key);
  return { value: ly.params[key], lo: p.min, hi: p.max, step: p.step };
}

function wzChart(info) {
  const c = h('canvas', { width: 600, height: 110, class: 'wz-chart' });
  const g = c.getContext('2d'), pts = info.points;
  if (!pts.length) return c;
  const lo = info.lo, hi = info.hi > lo ? info.hi : lo + 1;
  const css = getComputedStyle(document.documentElement);
  g.strokeStyle = css.getPropertyValue('--warn'); g.lineWidth = 1;
  for (const j of info.jumps) { g.beginPath(); g.moveTo(j * 600, 0); g.lineTo(j * 600, 110); g.stroke(); }
  g.strokeStyle = css.getPropertyValue('--acc'); g.lineWidth = 2; g.beginPath();
  pts.forEach((v, i) => { const x = i / Math.max(1, pts.length - 1) * 600, y = 100 - (v - lo) / (hi - lo) * 90; i ? g.lineTo(x, y) : g.moveTo(x, y); });
  g.stroke();
  return c;
}

// what one sensor does when it jumps (the event sensor has its action in "When a sensor jumps")
function wzJump(slot, b) {
  const event = slot === 'event';
  const set = (key, v) => { if (v) b[key] = v; else delete b[key]; wzChanged(); };
  const actions = [...(wzIsJump(slot) ? [] : [['', N('nothing of its own')]]), ['ring', N('ring at a random place')], ['flash', N('flash')], ['burst', N('burst of blinks')], ['comet', N('shooting star')], ['brighten', N('brighten')], ['push', N('push a slider')]];
  const coloured = ['ring', 'flash', 'burst', 'comet'].includes(event ? WZ.item.event : b.jump) && !(event && WZ.item.event === 'flash');
  return [
    event ? null : h('div', { class: 'row' }, T('on a jump'), helpBtn('jump_action', N('On a jump')), wzSeg(actions, b.jump || '', v => set('jump', v))),
    !event && b.jump === 'push' ? wzPush(slot, b) : null,
    coloured ? h('div', { class: 'row' }, event ? T('colour of the ring') : T('in'), helpBtn('jump_color', N('Colour of the jump')),
      wzSeg([['auto', N('its colour')], ['own', N('own colour')]], b.color ? 'own' : 'auto', v => set('color', v === 'own' ? b.color || '#ffffff' : '')),
      b.color ? h('input', { type: 'color', value: b.color, onchange: e => set('color', e.target.value) }) : null) : null,
  ];
}

// which slider jumps and how far: any without a sensor of its own, or the one of this sensor
function wzPush(slot, b) {
  const free = wzSliderSlots().filter(t => t === slot || (!WZ.item.bind[t] && (!wzPusher(t) || wzPusher(t) === slot)));
  const slider = b.push ? wzSliderOf(b.push) : null;
  const pick = target => {
    b.push = target;
    const s = target ? wzSliderOf(target) : null;
    if (s) b.push_to = wzRound(s.value + (s.hi - s.value > s.value - s.lo ? s.hi - s.value : s.lo - s.value) * 0.6);
    else delete b.push_to;
    wzChanged();
  };
  return h('div', { class: 'row' }, T('push'), helpBtn('push', N('Push a slider')),
    wzSelect({ '': N('pick a slider...'), ...Object.fromEntries(free.map(t => [t, wzSlotLabel(t)])) }, b.push || '', pick),
    slider ? [T('to'), wzNum(b.push_to, v => { b.push_to = Math.min(slider.hi, Math.max(slider.lo, v)); wzChanged(); }),
      h('span', { class: 'muted' }, T('({lo} to {hi}), then it glides back', { lo: slider.lo, hi: slider.hi }))] : null);
}

function wzPicker(slot, slider) {
  const b = WZ.item.bind[slot], st = WZ.sensor || (WZ.sensor = { q: '', results: null });
  const search = h('input', { type: 'text', placeholder: b ? T('another sensor...') : T('search a sensor...'), value: st.q,
    oninput: e => { clearTimeout(st.timer); const q = e.target.value; st.timer = setTimeout(() => wzSearch(q), 300); } });
  const results = h('div', { id: 'wz-results', class: 'wz-results' }, b && !st.results ? [] : wzResults(slot));
  if (!b) return h('div', { class: 'wz-picker' }, h('div', { class: 'row' }, T('Pick a sensor'), helpBtn('sensor', N('Sensor'))), search, results);

  const s = b.sensor, info = st.info, unit = (info && info.unit) || '';
  const set = (key, v, refresh = true) => { s[key] = v; if (s.max === s.min) s.max = s.min + 1; wzChanged(); if (refresh) wzSensorInfo(slot); };
  const scaleHead = h('div', { class: 'row' }, T('Scale of the sensor'), helpBtn('scale', N('Scale')));
  const scale = () => {
    const to = key => slider ? wzNum(b[key], v => { b[key] = Math.min(slider.hi, Math.max(slider.lo, v)); wzChanged(); }) : null;
    if (s.auto) {
      return h('div', { class: 'wz-scale' },
        h('div', { class: 'row' }, T('lowest of the last 30 minutes'), slider ? ['→', to('from')] : null),
        h('div', { class: 'row' }, T('highest'), slider ? ['→', to('to')] : null));
    }
    return h('div', { class: 'wz-scale' },
      h('div', { class: 'row' }, T('at'), wzNum(s.min, v => set('min', v)), unit, slider ? ['→', to('from')] : ' = ' + T('low')),
      h('div', { class: 'row' }, T('at'), wzNum(s.max, v => set('max', v)), unit, slider ? ['→', to('to')] : ' = ' + T('high')));
  };
  const sense = Math.round(1 + (0.5 - s.kick) / 0.48 * 9);
  const attrs = st.attributes || [];
  return h('div', { class: 'wz-picker' },
    h('div', { class: 'row' }, h('b', {}, (st.entity && st.entity.name) || s.entity),
      h('span', { class: 'muted' }, info ? (info.value === null ? T('not available now') : T('now {value} {unit}', { value: wzRound(info.value), unit })) : T('reading...')),
      h('span', { class: 'muted', id: 'wz-now' }), helpBtn('sensor', N('Sensor'))),
    attrs.length || s.attribute ? h('div', { class: 'row' }, T('value'), helpBtn('attribute', N('Value')),
      h('select', { class: 'small', onchange: e => wzPickEntity(slot, st.entity || { entity_id: s.entity, attributes: attrs }, e.target.value) },
        h('option', { value: '' }, T('state')), [...new Set([...attrs, s.attribute].filter(Boolean))].map(a => h('option', { value: a, selected: a === s.attribute }, a)))) : null,
    info && info.points.length ? [wzChart(info), h('div', { class: 'muted' }, T('last 30 minutes: {lo} to {hi} {unit} · jumps: {n} (vertical marks)', { lo: wzRound(info.lo), hi: wzRound(info.hi), unit, n: info.jumps.length }) + ' ', helpBtn('chart', N('Chart')))] : null,
    info && info.note ? h('div', { class: 'muted' }, TS(info.note)) : null,
    scaleHead, scale(),
    h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: s.auto, onchange: e => set('auto', e.target.checked) }), T('follow the last 30 minutes'), helpBtn('auto', N('Follow the last 30 minutes'))),
    h('div', { class: 'row' }, T('reaction'), helpBtn('reaction', N('Reaction')), wzSeg(WZ_REACTION.map(([label, v]) => [v, label]), s.smooth, v => set('smooth', v, false))),
    h('div', { class: 'row' }, T('jump sensitivity'), helpBtn('sensitivity', N('Jump sensitivity')),
      h('input', { type: 'range', min: 1, max: 10, step: 1, value: sense, onchange: e => set('kick', wzRound(0.5 - (e.target.value - 1) / 9 * 0.48)) })),
    wzJump(slot, b),
    h('div', { class: 'row' }, T('try by hand'), helpBtn('manual', N('Try by hand')),
      wzIsJump(slot) ? null : [h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: 0.5, oninput: e => wzManual({ value: Number(e.target.value) }) }),
        h('button', { class: 'small', onclick: () => wzManual({ value: null }) }, T('back to the sensor'))],
      h('button', { class: 'small', onclick: () => wzManual({ kick: true }) }, T('test a jump'))),
    h('div', { class: 'row' }, search, h('button', { class: 'small danger', onclick: () => { delete WZ.item.bind[slot]; WZ.open = null; wzChanged(); } }, T('Remove the sensor'))),
    results);
}

// -- step 1: colours ---------------------------------------------------------------------------------------
function wzPalettePick(value, onpick) {
  const own = Array.isArray(value);
  return h('div', {},
    h('div', { class: 'row', style: 'margin-bottom:6px' }, T('Palette'), helpBtn('palette', N('Palette'))),
    h('div', { class: 'wz-pals' },
      WZ.data.palettes.map(p => h('button', { class: 'wz-pal' + (value === p.name ? ' sel' : ''), title: palTitle(p), onclick: () => onpick(p.name) },
        h('span', { class: 'swatch', style: `background:${gradient(p.stops)}` }), h('span', {}, palTitle(p)))),
      h('button', { class: 'wz-pal' + (own ? ' sel' : ''), onclick: () => { if (!own) onpick(['#ff3000', '#0060ff']); } },
        h('span', { class: 'swatch', style: `background:linear-gradient(90deg,${(own ? value : ['#ff3000', '#0060ff']).join(',')})` }), h('span', {}, T('own colours')))),
    own ? h('div', { class: 'row', style: 'margin-top:6px' },
      value.map((c, i) => h('input', { type: 'color', value: c, onchange: e => onpick(value.map((x, k) => k === i ? e.target.value : x)) })),
      value.length < 6 ? h('button', { class: 'small', onclick: () => onpick([...value, '#ffffff']) }, T('+ colour')) : null,
      value.length > 2 ? h('button', { class: 'small', onclick: () => onpick(value.slice(0, -1)) }, T('− colour')) : null) : null);
}

function wzColours() {
  const col = WZ.item.colors;
  const mode = m => {
    const extra = ['ocean', 'sunset', 'forest', 'lava'].find(p => !col.palettes.includes(p));
    col.mode = m;
    if (m !== 'fixed' && col.palettes.length < 2) col.palettes.push(extra);
    if (m === 'fixed') { col.palettes.length = 1; delete WZ.item.bind.colors; if (WZ.open === 'colors') WZ.open = null; }
    if (m === 'blend') col.palettes.length = 2;
    col.at = m === 'steps' ? col.palettes.slice(1).map((_, i) => wzRound((i + 1) / col.palettes.length)) : [];
    wzChanged();
  };
  const b = WZ.item.bind.colors;
  const title = i => col.mode === 'blend' ? T([N('Sensor low'), N('Sensor high')][i]) : col.mode === 'steps' ? T('Step {n}', { n: i + 1 }) : null;
  const threshold = i => {
    if (col.mode !== 'steps' || !i) return null;
    const s = b && !b.sensor.auto ? b.sensor : null;
    const shown = s ? wzRound(s.min + col.at[i - 1] * (s.max - s.min)) : Math.round(col.at[i - 1] * 100);
    return h('div', { class: 'row' }, T('from'), helpBtn('step_from', N('Threshold of a step')), wzNum(shown, v => {
      const at = s ? (v - s.min) / (s.max - s.min) : v / 100;
      col.at[i - 1] = Math.min(1, Math.max(0, at)); col.at.sort((x, y) => x - y); wzChanged();
    }), s ? (WZ.open === 'colors' && WZ.sensor && WZ.sensor.info && WZ.sensor.info.unit) || T('of the sensor') : T('% of the sensor range'));
  };
  return [
    h('div', { class: 'row', style: 'margin-bottom:10px' }, T('Colours'), helpBtn('colour_mode', N('Colours')), wzSeg([['fixed', N('fixed')], ['blend', N('blend by a sensor')], ['steps', N('steps by a sensor')]], col.mode, mode)),
    col.mode === 'fixed' ? null : h('div', { class: 'wz-row' }, h('div', { class: 'wz-head' }, h('span', {}, T('Which sensor')), wzSensorButton('colors')),
      b ? null : h('div', { class: 'warn' }, T('No sensor yet: the first colours are shown.')), WZ.open === 'colors' ? wzPicker('colors', null) : null),
    col.palettes.map((p, i) => h('div', { class: 'wz-row' }, title(i) ? h('h3', {}, title(i)) : null, threshold(i),
      wzPalettePick(p, v => { col.palettes[i] = v; wzChanged(); }))),
    col.mode === 'steps' ? h('div', { class: 'row' },
      col.palettes.length < 4 ? h('button', { class: 'small', onclick: () => { col.palettes.push('lava'); mode('steps'); } }, T('+ step')) : null,
      col.palettes.length > 2 ? h('button', { class: 'small', onclick: () => { col.palettes.pop(); mode('steps'); } }, T('− step')) : null) : null,
  ];
}

// -- step 2: pattern ---------------------------------------------------------------------------------------
function wzDropBinds(id) {
  for (const slot of Object.keys(WZ.item.bind)) if (slot.startsWith(id + '.')) delete WZ.item.bind[slot];
  if (WZ.open && WZ.open.startsWith(id + '.')) WZ.open = null;
  wzCleanPushes();
}

function wzPattern() {
  const layers = WZ.item.layers;
  const thumb = (ly, kind, onclick, selected) => {
    const sample = { ...wzTemplate(kind), layers: [{ ...wzLayer(kind, 'l1'), mapping: ly.mapping }], colors: { mode: 'fixed', palettes: [ly.palette || WZ.item.colors.palettes[0]], at: [] } };
    return wzThumb(sample, onclick, T(wzType(kind).title), selected);
  };
  const list = (ly, n) => h('div', { class: 'wz-types' }, Object.keys(WZ.data.types).map(kind => thumb(ly, kind, () => {
    WZ.picking.delete(ly.id);
    if (kind === ly.type) return wzRender();
    layers[n] = { ...wzLayer(kind, ly.id), blend: wzType(kind).blend || ly.blend, mapping: ly.mapping, opacity: ly.opacity, base: ly.base, mask: ly.mask, palette: ly.palette };
    wzDropBinds(ly.id); wzChanged();
  }, kind === ly.type)));
  const chosen = ly => {
    const open = () => { WZ.picking.add(ly.id); wzRender(); };
    return h('div', { class: 'wz-chosen' }, thumb(ly, ly.type, open), h('button', { class: 'small', onclick: open }, T('Change pattern')));
  };
  const card = (ly, n) => h('div', { class: 'card layer' },
    h('div', { class: 'layer-head' }, h('b', {}, T('Layer {n}: {title}', { n: n + 1, title: T(wzType(ly.type).title) })),
      n ? h('button', { class: 'small', onclick: () => { [layers[n - 1], layers[n]] = [layers[n], layers[n - 1]]; wzChanged(); } }, T('↑ lower')) : null,
      layers.length > 1 ? h('button', { class: 'small danger', onclick: () => { layers.splice(n, 1); WZ.picking.delete(ly.id); wzDropBinds(ly.id); wzChanged(); } }, T('Remove')) : null),
    WZ.picking.has(ly.id) ? list(ly, n) : chosen(ly));
  let id = 1; while (layers.some(l => l.id === 'l' + id)) id++;
  return [
    h('div', { class: 'muted', style: 'margin-bottom:8px' }, T('Up to {n} layers: layer 1 is at the bottom, the others are mixed on top of it (mixing is set in Tune).', { n: WZ.data.max_layers }) + ' ', helpBtn('layers', N('Layers'))),
    layers.map(card),
    layers.length < WZ.data.max_layers ? h('button', { onclick: () => { layers.push(wzLayer('twinkle', 'l' + id)); WZ.picking.add('l' + id); wzChanged(); } }, T('+ Layer')) : null,
  ];
}

// the values of a "readings" layer: each is a slider a sensor can drive; with its place
function wzReadings(ly) {
  const list = ly.readings;
  const place = (r, key, label) => h('div', { class: 'wz-row' }, h('span', { class: 'wz-label' }, T(label), helpBtn('reading_place', label)), wzRange(r[key], 0, 1, 0.05, v => { r[key] = v; wzChanged(false); }));
  const remove = r => {
    list.splice(list.indexOf(r), 1);
    const slot = `${ly.id}.${r.id}`;
    delete WZ.item.bind[slot];
    if (WZ.open === slot) WZ.open = null;
    wzCleanPushes();
    wzChanged();
  };
  const add = () => {
    let id = 1; while (list.some(r => r.id === 'r' + id)) id++;
    const k = list.length;
    list.push({ id: 'r' + id, level: 0.5, x: wzRound(0.1 + (k * 0.618) % 0.8), y: wzRound(0.15 + (k * 0.414) % 0.7) });
    wzChanged();
  };
  return [
    list.map((r, i) => h('div', { class: 'wz-reading' },
      wzSlider({ slot: `${ly.id}.${r.id}`, label: T('Reading {n}', { n: i + 1 }), help: 'reading', lo: 0, hi: 1, step: 0.05, value: r.level, set: v => { r.level = v; } }),
      place(r, 'x', N('across')), place(r, 'y', N('height')),
      list.length > 1 ? h('button', { class: 'small danger', onclick: () => remove(r) }, T('Remove reading {n}', { n: i + 1 })) : null)),
    list.length < wzType(ly.type).max_readings ? h('button', { class: 'small', onclick: add }, T('+ Reading')) : null,
  ];
}

// -- step 3: tune ------------------------------------------------------------------------------------------
// a setting with `show` rules is there only when all choices of one of them match
const wzShown = (ly, o) => !o.show || o.show.some(c => Object.entries(c).every(([k, v]) => v.includes(ly.params[k])));

function wzTune() {
  const it = WZ.item;
  const wzSettings = (ly, t) => {
    const sliders = t.params.filter(p => wzShown(ly, p)).map(p => wzSlider({ slot: `${ly.id}.${p.key}`, label: T(p.label), help: [`param.${ly.type}.${p.key}`, `param.${p.key}`], lo: p.min, hi: p.max, step: p.step, value: ly.params[p.key], set: v => { ly.params[p.key] = v; } }));
    const choices = Object.entries(t.choices).filter(([, c]) => wzShown(ly, c)).map(([k, c]) => h('div', { class: 'row wz-row' }, T(c.label), helpBtn(`param.${ly.type}.${k}`, c.label),
      wzSelect(Object.fromEntries(c.options.map(o => [o, o])), ly.params[k], v => { ly.params[k] = v; wzChanged(); })));
    // choices that decide which sliders there are come first
    return Object.values(t.choices).some(c => c.show) ? [choices, sliders] : [sliders, choices];
  };
  const layer = (ly, n) => {
    const t = wzType(ly.type), m = ly.mask;
    return h('div', { class: 'card layer' }, h('h3', {}, T('Layer {n}: {title}', { n: n + 1, title: T(t.title) })),
      WZ.data.shapes[wzDevice()] === 'tree' || ly.mapping !== 'plane'
        ? h('div', { class: 'row wz-row' }, T('On a tree'),
          wzSeg(Object.entries(WZ_MAPPINGS), ly.mapping, v => { ly.mapping = v; wzChanged(); }), treeHelp())
        : null,
      ly.readings ? wzReadings(ly) : null,
      wzSettings(ly, t),
      h('div', { class: 'row wz-row' }, T('Colours of this layer'), helpBtn('layer_palette', N('Colours of this layer')),
        wzSelect({ '': N('as the effect'), ...Object.fromEntries(WZ.data.palettes.map(p => [p.name, palTitle(p)])), ...(Array.isArray(ly.palette) ? { own: N('own colours') } : {}) },
          Array.isArray(ly.palette) ? 'own' : ly.palette || '', v => { if (v !== 'own') { ly.palette = v || null; wzChanged(); } })),
      wzSlider({ slot: `${ly.id}.opacity`, label: T('Opacity'), help: 'opacity', lo: 0, hi: 1, step: 0.05, value: ly.opacity, set: v => { ly.opacity = v; } }),
      wzSlider({ slot: `${ly.id}.base`, label: T('Base brightness'), help: 'base', lo: 0, hi: 1, step: 0.05, value: ly.base, set: v => { ly.base = v; } }),
      n ? h('div', { class: 'row wz-row' }, T('Mixed with the layers below:'), helpBtn('blend', N('Mixing')), wzSelect(WZ_BLENDS, ly.blend, v => { ly.blend = v; wzChanged(); })) : null,
      h('div', { class: 'row wz-row' }, T('Shown'), helpBtn('mask', N('Shown')), wzSelect(WZ_MASKS, m.type, v => { m.type = v; wzChanged(); })),
      m.type === 'none' ? null : [
        h('div', { class: 'wz-row' }, h('span', { class: 'wz-label' }, T('fades in from'), helpBtn('mask_from', N('Fades in from'))), wzRange(m.from, 0, 1, 0.05, v => { m.from = v; wzChanged(false); })),
        h('div', { class: 'wz-row' }, h('span', { class: 'wz-label' }, T('to'), helpBtn('mask_to', N('Fades in to'))), wzRange(m.to, 0, 1, 0.05, v => { m.to = v; wzChanged(false); })),
        h('label', { class: 'row wz-row' }, h('input', { type: 'checkbox', checked: m.invert, onchange: e => { m.invert = e.target.checked; wzChanged(); } }), T('the other way round'), helpBtn('mask_invert', N('The other way round')))]);
  };
  return [
    it.layers.map(layer),
    h('div', { class: 'card layer' }, h('h3', {}, T('The whole effect')),
      wzSlider({ slot: 'brightness', label: T('Brightness'), help: 'brightness', lo: 0.05, hi: 1, step: 0.05, value: it.brightness, set: v => { it.brightness = v; } })),
  ];
}

// -- step 4: sensors ---------------------------------------------------------------------------------------
function wzSlotLabel(slot) {
  if (slot === 'brightness') return T('Brightness');
  if (slot === 'colors') return T('Colours');
  if (slot === 'event') return T('Jumps');
  if (wzIsJump(slot)) return T('Jump sensor {n}', { n: slot.slice(4) });
  const [id, key] = slot.split('.');
  const n = WZ.item.layers.findIndex(l => l.id === id);
  if (n < 0) return slot;
  const t = wzType(WZ.item.layers[n].type);
  const r = wzReading(WZ.item.layers[n], key);
  const label = key === 'opacity' ? T('Opacity') : key === 'base' ? T('Base brightness') : r >= 0 ? T('Reading {n}', { n: r + 1 }) : T(t.params.find(p => p.key === key).label);
  return T('Layer {n} ({title}): {label}', { n: n + 1, title: T(t.title), label });
}

function wzSensors() {
  const it = WZ.item;
  const rows = Object.keys(it.bind).filter(s => s !== 'event' && !wzIsJump(s));
  const names = { ring: N('ring at a random place'), flash: N('flash'), burst: N('burst of blinks'), comet: N('shooting star'), brighten: N('brighten') };
  const onJump = b => !b.jump ? '' : ' · ' + (b.jump === 'push' ? T('pushes {slider} on a jump', { slider: b.push ? wzSlotLabel(b.push) : T('nothing yet') }) : T('{action} on a jump', { action: T(names[b.jump]) }));
  const only = Object.keys(it.bind).filter(wzIsJump);
  if (WZ.open && wzIsJump(WZ.open) && !it.bind[WZ.open]) only.push(WZ.open);  // a new one, no sensor picked yet
  const freeJump = [1, 2, 3, 4, 5, 6, 7, 8].map(n => 'jump' + n).find(s => !only.includes(s));
  const jumps = [...new Set(it.layers.map(l => wzType(l.type).jump).filter(Boolean))];
  return [
    h('div', { class: 'card layer' }, h('h3', { class: 'wz-label' }, T('When a sensor jumps'), helpBtn('event', N('When a sensor jumps'))),
      h('div', { class: 'row wz-row' },
        wzSelect({ none: N('nothing happens'), flash: N('a flash of light'), ring: N('a ring at a random place'), burst: N('a burst of quick blinks'), comet: N('a shooting star along the wire'), brighten: N('the picture brightens'), ...(jumps.length || it.event === 'throw' ? { throw: jumps.map(j => T(j)).join(', ') || N('nothing in these layers reacts') } : {}) }, it.event, v => {
          it.event = v;
          if (v === 'none') { delete it.bind.event; if (WZ.open === 'event') WZ.open = null; }
          else if (!it.bind.event) { WZ.open = 'event'; WZ.sensor = { q: '', results: null }; }
          wzChanged();
        }),
        it.event === 'none' ? null : wzSensorButton('event')),
      WZ.open === 'event' && it.event !== 'none' ? wzPicker('event', null) : null,
      h('div', { class: 'muted' }, T('A sensor of a slider can also have its own action: open it and choose "on a jump".'))),
    h('div', { class: 'card layer' }, h('h3', { class: 'wz-label' }, T('Sensors only for a jump'), helpBtn('jump_only', N('Sensors only for a jump'))),
      only.map(slot => h('div', { class: 'wz-row' },
        h('div', { class: 'wz-head' }, h('span', {}, wzSlotLabel(slot) + (it.bind[slot] ? onJump(it.bind[slot]) : '')), wzSensorButton(slot)),
        WZ.open === slot ? wzPicker(slot, null) : null)),
      freeJump ? h('button', { class: 'small', onclick: () => wzToggle(freeJump) }, T('+ sensor for a jump')) : null,
      h('div', { class: 'muted' }, T('Drives nothing by itself: on a jump it makes a ring, a flash, blinks or a shooting star, brightens the picture or pushes a slider.'))),
    h('div', { class: 'card layer' }, h('h3', {}, T('What follows sensors')),
      rows.length ? rows.map(slot => h('div', { class: 'wz-row' },
        h('div', { class: 'wz-head' }, h('span', {}, wzSlotLabel(slot) + onJump(it.bind[slot])), wzSensorButton(slot)),
        WZ.open === slot ? wzPicker(slot, wzSliderOf(slot)) : null))
        : h('div', { class: 'muted' }, T('Nothing yet. Press "◎ sensor" next to a slider in Tune, or choose the colours "by a sensor" in Colours.'))),
  ];
}

// "?" next to the choice how an effect lies on a tree: a picture of all the ways (tests/tree_mappings_picture.py draws it).
// A click and not a hover, so it works on a phone; a click anywhere or Escape closes it.
function treeHelp() {
  const open = e => {
    e.preventDefault();  // inside a <label> the click would otherwise go on to its control
    helpDialog(T('On a tree'), helpText('mapping').split('\n').map(line => h('p', {}, line)),
      h('div', { class: 'muted' }, T('The same effects on a wall and on the front of a tree:')),
      h('div', { class: 'help-scroll' }, h('img', { src: 'static/tree-mappings.png', alt: T('Stripes and rings on a wall and on a tree: front view, from the tip, around the cone, wrapped') })));
  };
  return h('button', { class: 'small help', type: 'button', 'aria-label': T('Help: {title}', { title: T('On a tree') }), onclick: open }, '?');
}

// -- the page ----------------------------------------------------------------------------------------------
function wzStepTo(n) { WZ.step = n; WZ.reached = Math.max(WZ.reached, n); WZ.open = null; wzRender(); }

function wzEditor() {
  const it = WZ.item;
  const canvas = document.getElementById('wz-canvas') || h('canvas', { id: 'wz-canvas', width: 480 });
  const names = Object.keys(WZ.data.shapes);
  const body = [wzColours, wzPattern, wzTune, wzSensors][WZ.step]();
  return h('div', { class: 'editor' },
    h('div', { class: 'card sticky wz-preview' },
      names.length > 1 ? h('div', { class: 'row', style: 'margin-bottom:8px' }, wzSeg(names.map(n => [n, `${n} (${T(WZ.data.shapes[n])})`]), wzDevice(), n => { setPreviewDevice(n); })) : null,
      canvas,
      WZ.data.shapes[wzDevice()] === 'tree' || it.layers.some(l => l.mapping !== 'plane')
        ? null
        : h('div', { class: 'muted', style: 'margin-top:8px' }, T('For a tree: set the shape of the garland to "tree" on the Garlands tab, the ways to lay a layer on it appear in Tune.') + ' ', treeHelp()),
      h('div', { class: 'row', style: 'margin-top:8px' }, T('Meant for'), helpBtn('meant_for', N('Meant for')),
        wzSeg(Object.entries(WZ_SHAPES), it.shape || 'any', v => { it.shape = v; WZ.dirty = true; wzRender(); })),
      h('div', { class: 'row', style: 'margin-top:8px' },
        helpBtn('name', N('Name')),
        h('input', { type: 'text', value: it.name, maxlength: 32, oninput: e => { it.name = e.target.value; WZ.dirty = true; } }),
        h('button', { onclick: wzSave }, T('Save')),
        h('button', { class: 'primary', onclick: wzPlay }, T('Save and play on the garland')),
        h('button', { onclick: wzStopGarland }, T('Stop'))),
      h('div', { class: 'row', style: 'margin-top:8px' },
        h('button', { onclick: wzBack }, T('← All effects')),
        h('button', { onclick: wzVariations }, T('6 random variations')), helpBtn('variations', N('6 random variations')),
        WZ.orig ? h('button', { class: 'danger', onclick: wzDelete }, T('Delete')) : null),
      WZ.variations ? h('div', { class: 'wz-grid small', style: 'margin-top:8px' },
        WZ.variations.map(v => wzThumb(v, () => {
          it.layers = clone(v.layers); it.colors = clone(v.colors); wzChanged();
        }, null, JSON.stringify([v.layers, v.colors]) === JSON.stringify([it.layers, it.colors])))) : null),
    h('div', {},
      h('div', { class: 'wz-steps' }, WZ_STEPS.map((s, n) => h('button', { class: n === WZ.step ? 'on' : null, disabled: n > WZ.reached, onclick: () => wzStepTo(n) }, `${n + 1}. ${T(s)}`))),
      body,
      h('div', { class: 'row', style: 'margin-top:12px' },
        WZ.step ? h('button', { onclick: () => wzStepTo(WZ.step - 1) }, T('Back')) : null,
        WZ.step < WZ_STEPS.length - 1 ? h('button', { class: 'primary', onclick: () => wzStepTo(WZ.step + 1) }, T('Next: {step}', { step: T(WZ_STEPS[WZ.step + 1]) })) : null)));
}

function wzRender() {
  if (!WZ.data || S.tab !== 'wizard') return;
  WZ.pending = [];
  const focus = document.activeElement && document.activeElement.closest && document.activeElement.closest('.wz-picker') && document.activeElement.type === 'text';
  $('#view-wizard').replaceChildren(...[WZ.item ? wzEditor() : []].flat(Infinity).filter(Boolean));
  if (focus) { const el = document.querySelector('.wz-picker input[type=text]'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }
  wzFetchClips();
}
