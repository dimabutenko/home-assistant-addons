// Library tab and the effect editor (wizard): layered live effects, Colours -> Pattern -> Tune -> Sensors, on top of api/wizard (app/layered.py).
'use strict';

const WZ = {
  data: null, item: null, orig: null, isNew: false, step: 0, reached: 0,
  live: null, timer: null, open: null, sensor: null, variations: null, ask: null, formula: null, dirty: false,
  clips: new Map(), pending: [],
};
const WZ_STEPS = ['Colours', 'Pattern', 'Tune', 'Sensors'];
const WZ_BLENDS = { normal: 'cover', add: 'add light', screen: 'add softly', multiply: 'tint', max: 'brightest wins' };
const WZ_MASKS = { none: 'everywhere', x: 'left to right', y: 'bottom to top', radial: 'from the centre' };
const WZ_MAPPINGS = { plane: 'front view', apex: 'from the tip', cone: 'around the cone', wrap: 'wrapped' };
const WZ_REACTION = [['instant', 0], ['smooth', 2], ['very smooth', 15]];

const wzDevice = () => S.previewDevice || (S.status[0] && S.status[0].name) || (WZ.data && Object.keys(WZ.data.shapes)[0]);
const wzType = k => WZ.data.types[k];

async function wzOpen() {
  if (!WZ.data) $('#view-wizard').replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
  if (!await wzLoad()) return;
  wzRender();
  if (!S.status.length) { await loadStatus(); if (S.tab !== 'wizard') return; wzRender(); }
  if (WZ.item) wzStart();
}

async function wzLoad() {
  try { WZ.data = await api('api/wizard'); return true; } catch (e) { toast('Effects: ' + e.message, true, 8000); return false; }
}

// -- the library -----------------------------------------------------------------------------------------------
async function libOpen() {
  S.creating = false;
  if (!WZ.data) $('#view-library').replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
  if (await wzLoad()) libRender();
}

function libRender() {
  if (!WZ.data || S.tab !== 'library') return;
  WZ.pending = [];
  const search = h('input', { type: 'text', placeholder: 'Filter...', value: S.filter, oninput: e => { S.filter = e.target.value; libRender(); const i = $('#view-library .toolbar input'); i.focus(); i.setSelectionRange(S.filter.length, S.filter.length); } });
  const list = WZ.data.items.filter(i => i.name.toLowerCase().includes(S.filter.toLowerCase()));
  $('#view-library').replaceChildren(...[
    h('div', { class: 'toolbar' },
      h('button', { class: 'primary', onclick: () => { S.creating = !S.creating; libRender(); } }, 'Create effect'),
      WZ.item && WZ.dirty ? h('button', { onclick: () => showTab('wizard') }, `Continue editing "${WZ.item.name}"`) : null,
      search,
      h('span', { class: 'muted' }, `${WZ.data.items.length} effects, all of them in "random".`)),
    S.creating ? h('div', { class: 'card', style: 'margin-bottom:12px' },
      h('div', { class: 'row' },
        h('button', { onclick: () => libNew(wzTemplate('stripes'), 'effect') }, 'From scratch'),
        h('span', { class: 'muted' }, 'or from an existing effect:')),
      h('div', { class: 'row', style: 'margin-top:8px' }, WZ.data.items.map(i => h('button', { class: 'small', onclick: () => libNew(i, `${i.name.slice(0, 24)} copy`) }, i.name)))) : null,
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
    h('div', { class: 'muted' }, `${item.layers.map(l => wzType(l.type).title).join(' + ')}${item.shape && item.shape !== 'any' ? ' · for a ' + item.shape : ''}`),
    h('div', { class: 'row', 'data-playing': item.name }),
    h('div', { class: 'row' },
      h('button', { class: 'small primary', onclick: () => libPlay(item.name) }, 'Play'),
      h('button', { class: 'small', onclick: edit }, 'Edit'),
      h('button', { class: 'small danger', onclick: () => libDelete(item.name) }, 'Delete')));
}

// which garlands play an effect: updated in place, the previews keep running
function libBadges() {
  for (const box of document.querySelectorAll('#view-library [data-playing]')) {
    const on = S.status.filter(d => d.live && d.live.scene === box.dataset.playing).map(d => d.name);
    box.replaceChildren(...(on.length ? [h('span', { class: 'badge play' }, `playing on ${on.join(', ')}`)] : []));
  }
}

const libDiscard = () => !(WZ.item && WZ.dirty) || confirm(`Drop the unsaved changes of "${WZ.item.name}"?`);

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
  if (!dev) { toast('No garland configured.', true); return; }
  try { await send('api/live/play', { scene: name, devices: [dev], restart: true }); toast(`Playing "${name}" on ${dev}.`); } catch (e) { toast(e.message, true, 9000); }
  loadStatus();
}

async function libDelete(name) {
  if (!confirm(`Delete "${name}"?`)) return;
  try { await api('api/wizard/' + encodeURIComponent(name), { method: 'DELETE' }); } catch (e) { toast(e.message, true); return; }
  if (WZ.orig === name) WZ.item = null;
  await wzLoad(); libRender();
}

// -- items ---------------------------------------------------------------------------------------------
function wzLayer(kind, id) {
  const t = wzType(kind);
  const params = Object.fromEntries(t.params.map(p => [p.key, p.default]));
  for (const [k, c] of Object.entries(t.choices)) params[k] = c.default;
  const layer = { id, type: kind, params, palette: null, blend: 'screen', opacity: 1, mask: { type: 'none', from: 0, to: 1, invert: false } };
  if (t.readings) layer.readings = clone(t.readings);
  return layer;
}
const wzReading = (ly, key) => (ly.readings || []).findIndex(r => r.id === key);
const wzTemplate = kind => ({ name: '', mapping: 'plane', shape: 'any', brightness: 0.9, event: 'none',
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
  WZ.step = 0; WZ.reached = isNew && base === 'effect' ? 0 : WZ_STEPS.length - 1;
  WZ.open = null; WZ.sensor = null; WZ.variations = null; WZ.ask = null; WZ.formula = null; WZ.dirty = isNew;
}

function wzBack() { showTab('library'); }  // unsaved changes stay: "Continue editing" in the library

// a setting changed: the preview takes it, the page is redrawn if asked
function wzChanged(redraw = true) {
  WZ.dirty = true; WZ.ask = null; WZ.formula = null;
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
  try {
    const r = await api(`api/live/preview/${mine.id}/frame`);
    if (WZ.live !== mine) return;
    mine.anim.frames[0] = Uint8Array.from(atob(r.frame), c => c.charCodeAt(0)); mine.anim.last = -1;
    const now = document.getElementById('wz-now');
    if (now && WZ.open && r.values[WZ.open]) {
      const v = r.values[WZ.open];
      now.textContent = `the effect sees ${Math.round(v.value * 100)} %` + (v.kick > 0.05 ? ' · jump!' : '');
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
  const key = JSON.stringify([wzDevice(), item.layers, item.colors, item.mapping, item.brightness, item.bind]);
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
  if (r.ask) { WZ.ask = r.ask; wzRender(); return false; }
  WZ.item = r.item; WZ.orig = r.item.name; WZ.isNew = false; WZ.reached = WZ_STEPS.length - 1; WZ.dirty = false; WZ.ask = null;
  await wzLoad(); wzRender(); wzUpdate(); toast('Saved.');
  return true;
}

function wzDecide(how) {
  for (const a of WZ.ask) WZ.item.bind[a.slot].apply = how;
  WZ.ask = null; wzSave();
}

async function wzDelete() {
  if (!WZ.orig || !confirm(`Delete "${WZ.orig}"?`)) return;
  try { await api('api/wizard/' + encodeURIComponent(WZ.orig), { method: 'DELETE' }); } catch (e) { toast(e.message, true); return; }
  WZ.item = null; showTab('library');
}

async function wzPlay() {
  if (!await wzSave()) return;
  const dev = wzDevice();
  try {
    await send('api/live/play', { scene: WZ.orig, devices: [dev], restart: true });
    toast(`Playing on ${dev}.`);
  } catch (e) { toast(e.message, true, 9000); }
}

async function wzStopGarland() {
  try { await send('api/live/stop', { devices: [wzDevice()] }); toast('Stopped.'); } catch (e) { toast(e.message, true); }
}

async function wzVariations() {
  try { WZ.variations = (await send('api/wizard/variations', WZ.item)).items; wzRender(); } catch (e) { toast(e.message, true); }
}

// -- small controls ----------------------------------------------------------------------------------------
function wzSeg(options, value, onpick) {
  return h('span', { class: 'wz-seg' }, options.map(([v, label]) => h('button', { class: v === value ? 'on' : null, onclick: () => onpick(v) }, label)));
}
function wzSelect(map, value, onpick) {
  return h('select', { class: 'small', onchange: e => onpick(e.target.value) },
    Object.entries(map).map(([v, label]) => h('option', { value: v, selected: v === value }, label)));
}
function wzRange(value, lo, hi, step, oninput) {
  const out = h('span', { class: 'muted wz-val' }, String(+Number(value).toFixed(3)));
  return h('div', { class: 'wz-range' }, h('input', { type: 'range', min: lo, max: hi, step, value, oninput: e => { out.textContent = e.target.value; oninput(Number(e.target.value)); } }), out);
}
const wzNum = (value, onchange) => h('input', { type: 'number', step: 'any', value, class: 'wz-num', onchange: e => { if (e.target.value !== '') onchange(Number(e.target.value)); } });

function wzSensorButton(slot) {
  const b = WZ.item.bind[slot];
  return h('button', { class: 'wz-sensor' + (b ? ' on' : ''), title: b ? b.sensor.entity : 'Let a Home Assistant sensor drive this',
    onclick: () => wzToggle(slot) }, b ? '◉ ' + b.sensor.entity.split('.')[1].replace(/_/g, ' ').slice(0, 24) : '◎ sensor');
}

// a slider that a sensor can drive: {slot, label, lo, hi, step, value, set}
function wzSlider(o) {
  const b = WZ.item.bind[o.slot];
  const pusher = wzPusher(o.slot);
  return h('div', { class: 'wz-row' },
    h('div', { class: 'wz-head' }, h('span', {}, o.label), wzSensorButton(o.slot)),
    pusher ? h('div', { class: 'muted' }, `jumps to ${WZ.item.bind[pusher].push_to} when ${WZ.item.bind[pusher].sensor.entity} jumps`) : null,
    b ? h('div', { class: 'muted' }, `follows the sensor: ${b.from} to ${b.to}`)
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
  if (!list.length) return [h('div', { class: 'muted' }, WZ.sensor.results ? 'Nothing found.' : 'Type a part of the name, e.g. power, temperature, door.')];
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
  const bind = { sensor: s, channel: old ? old.channel : '' };
  for (const k of ['jump', 'color', 'push', 'push_to']) if (old && old[k] !== undefined) bind[k] = old[k];
  if (wzIsJump(slot) && !bind.jump) bind.jump = 'ring';
  const slider = wzSliderOf(slot);
  const pusher = wzPusher(slot);
  if (slider && pusher) {  // one sensor on a slider: its own one replaces the push of another
    WZ.item.bind[pusher].push = '';
    toast(`"${wzSlotLabel(slot)}" is not pushed by ${WZ.item.bind[pusher].sensor.entity} any more: a slider takes one sensor.`, false, 6000);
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
  return ['brightness', ...WZ.item.layers.flatMap(l => [...wzType(l.type).params.map(p => p.key), ...(l.readings || []).map(r => r.id), 'opacity'].map(k => `${l.id}.${k}`))];
}

// {value, lo, hi} of the slider behind a slot, null for the slots without one (colours, event, jump)
function wzSliderOf(slot) {
  if (slot === 'brightness') return { value: WZ.item.brightness, lo: 0.05, hi: 1, step: 0.05 };
  const [id, key] = slot.split('.');
  const ly = WZ.item.layers.find(l => l.id === id);
  if (!ly || !key) return null;
  if (key === 'opacity') return { value: ly.opacity, lo: 0, hi: 1, step: 0.05 };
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
  const actions = [...(wzIsJump(slot) ? [] : [['', 'nothing of its own']]), ['ring', 'ring at a random place'], ['flash', 'flash'], ['burst', 'burst of blinks'], ['comet', 'shooting star'], ['brighten', 'brighten'], ['push', 'push a slider']];
  const coloured = ['ring', 'flash', 'burst', 'comet'].includes(event ? WZ.item.event : b.jump) && !(event && WZ.item.event === 'flash');
  return [
    event ? null : h('div', { class: 'row' }, 'on a jump', wzSeg(actions, b.jump || '', v => set('jump', v))),
    !event && b.jump === 'push' ? wzPush(slot, b) : null,
    coloured ? h('div', { class: 'row' }, event ? 'colour of the ring' : 'in',
      wzSeg([['auto', 'its colour'], ['own', 'own colour']], b.color ? 'own' : 'auto', v => set('color', v === 'own' ? b.color || '#ffffff' : '')),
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
  return h('div', { class: 'row' }, 'push',
    wzSelect({ '': 'pick a slider...', ...Object.fromEntries(free.map(t => [t, wzSlotLabel(t)])) }, b.push || '', pick),
    slider ? ['to', wzNum(b.push_to, v => { b.push_to = Math.min(slider.hi, Math.max(slider.lo, v)); wzChanged(); }),
      h('span', { class: 'muted' }, `(${slider.lo} to ${slider.hi}), then it glides back`)] : null);
}

function wzPicker(slot, slider) {
  const b = WZ.item.bind[slot], st = WZ.sensor || (WZ.sensor = { q: '', results: null });
  const search = h('input', { type: 'text', placeholder: b ? 'another sensor...' : 'search a sensor...', value: st.q,
    oninput: e => { clearTimeout(st.timer); const q = e.target.value; st.timer = setTimeout(() => wzSearch(q), 300); } });
  const results = h('div', { id: 'wz-results', class: 'wz-results' }, b && !st.results ? [] : wzResults(slot));
  if (!b) return h('div', { class: 'wz-picker' }, search, results);

  const s = b.sensor, info = st.info, unit = (info && info.unit) || '';
  const set = (key, v, refresh = true) => { s[key] = v; if (s.max === s.min) s.max = s.min + 1; wzChanged(); if (refresh) wzSensorInfo(slot); };
  const scale = () => {
    const to = key => slider ? wzNum(b[key], v => { b[key] = Math.min(slider.hi, Math.max(slider.lo, v)); wzChanged(); }) : null;
    if (s.auto) {
      return h('div', { class: 'wz-scale' },
        h('div', { class: 'row' }, 'lowest of the last 30 minutes', slider ? ['→', to('from')] : null),
        h('div', { class: 'row' }, 'highest', slider ? ['→', to('to')] : null));
    }
    return h('div', { class: 'wz-scale' },
      h('div', { class: 'row' }, 'at', wzNum(s.min, v => set('min', v)), unit, slider ? ['→', to('from')] : ' = low'),
      h('div', { class: 'row' }, 'at', wzNum(s.max, v => set('max', v)), unit, slider ? ['→', to('to')] : ' = high'));
  };
  const sense = Math.round(1 + (0.5 - s.kick) / 0.48 * 9);
  const attrs = st.attributes || [];
  return h('div', { class: 'wz-picker' },
    h('div', { class: 'row' }, h('b', {}, (st.entity && st.entity.name) || s.entity),
      h('span', { class: 'muted' }, info ? (info.value === null ? 'not available now' : `now ${wzRound(info.value)} ${unit}`) : 'reading...'),
      h('span', { class: 'muted', id: 'wz-now' })),
    attrs.length || s.attribute ? h('div', { class: 'row' }, 'value',
      h('select', { class: 'small', onchange: e => wzPickEntity(slot, st.entity || { entity_id: s.entity, attributes: attrs }, e.target.value) },
        h('option', { value: '' }, 'state'), [...new Set([...attrs, s.attribute].filter(Boolean))].map(a => h('option', { value: a, selected: a === s.attribute }, a)))) : null,
    info && info.points.length ? [wzChart(info), h('div', { class: 'muted' }, `last 30 minutes: ${wzRound(info.lo)} to ${wzRound(info.hi)} ${unit} · ${info.jumps.length} jumps (vertical marks)`)] : null,
    info && info.note ? h('div', { class: 'muted' }, info.note) : null,
    scale(),
    h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: s.auto, onchange: e => set('auto', e.target.checked) }), 'follow the last 30 minutes'),
    h('div', { class: 'row' }, 'reaction', wzSeg(WZ_REACTION.map(([label, v]) => [v, label]), s.smooth, v => set('smooth', v, false))),
    h('div', { class: 'row' }, 'jump sensitivity',
      h('input', { type: 'range', min: 1, max: 10, step: 1, value: sense, onchange: e => set('kick', wzRound(0.5 - (e.target.value - 1) / 9 * 0.48)) })),
    wzJump(slot, b),
    h('div', { class: 'row' }, 'try by hand',
      wzIsJump(slot) ? null : [h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: 0.5, oninput: e => wzManual({ value: Number(e.target.value) }) }),
        h('button', { class: 'small', onclick: () => wzManual({ value: null }) }, 'back to the sensor')],
      h('button', { class: 'small', onclick: () => wzManual({ kick: true }) }, 'test a jump')),
    h('div', { class: 'row' }, search, h('button', { class: 'small danger', onclick: () => { delete WZ.item.bind[slot]; WZ.open = null; wzChanged(); } }, 'Remove the sensor')),
    results);
}

// -- step 1: colours ---------------------------------------------------------------------------------------
function wzPalettePick(value, onpick) {
  const own = Array.isArray(value);
  return h('div', {},
    h('div', { class: 'wz-pals' },
      WZ.data.palettes.map(p => h('button', { class: 'wz-pal' + (value === p.name ? ' sel' : ''), title: p.name, onclick: () => onpick(p.name) },
        h('span', { class: 'swatch', style: `background:${gradient(p.stops)}` }), h('span', {}, p.name))),
      h('button', { class: 'wz-pal' + (own ? ' sel' : ''), onclick: () => { if (!own) onpick(['#ff3000', '#0060ff']); } },
        h('span', { class: 'swatch', style: `background:linear-gradient(90deg,${(own ? value : ['#ff3000', '#0060ff']).join(',')})` }), h('span', {}, 'own colours'))),
    own ? h('div', { class: 'row', style: 'margin-top:6px' },
      value.map((c, i) => h('input', { type: 'color', value: c, onchange: e => onpick(value.map((x, k) => k === i ? e.target.value : x)) })),
      value.length < 6 ? h('button', { class: 'small', onclick: () => onpick([...value, '#ffffff']) }, '+ colour') : null,
      value.length > 2 ? h('button', { class: 'small', onclick: () => onpick(value.slice(0, -1)) }, '− colour') : null) : null);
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
  const title = i => col.mode === 'blend' ? ['Sensor low', 'Sensor high'][i] : col.mode === 'steps' ? `Step ${i + 1}` : null;
  const threshold = i => {
    if (col.mode !== 'steps' || !i) return null;
    const s = b && !b.sensor.auto ? b.sensor : null;
    const shown = s ? wzRound(s.min + col.at[i - 1] * (s.max - s.min)) : Math.round(col.at[i - 1] * 100);
    return h('div', { class: 'row' }, 'from', wzNum(shown, v => {
      const at = s ? (v - s.min) / (s.max - s.min) : v / 100;
      col.at[i - 1] = Math.min(1, Math.max(0, at)); col.at.sort((x, y) => x - y); wzChanged();
    }), s ? (WZ.open === 'colors' && WZ.sensor && WZ.sensor.info && WZ.sensor.info.unit) || 'of the sensor' : '% of the sensor range');
  };
  return [
    h('div', { class: 'row', style: 'margin-bottom:10px' }, 'Colours', wzSeg([['fixed', 'fixed'], ['blend', 'blend by a sensor'], ['steps', 'steps by a sensor']], col.mode, mode)),
    col.mode === 'fixed' ? null : h('div', { class: 'wz-row' }, h('div', { class: 'wz-head' }, h('span', {}, 'Which sensor'), wzSensorButton('colors')),
      b ? null : h('div', { class: 'warn' }, 'No sensor yet: the first colours are shown.'), WZ.open === 'colors' ? wzPicker('colors', null) : null),
    col.palettes.map((p, i) => h('div', { class: 'wz-row' }, title(i) ? h('h3', {}, title(i)) : null, threshold(i),
      wzPalettePick(p, v => { col.palettes[i] = v; wzChanged(); }))),
    col.mode === 'steps' ? h('div', { class: 'row' },
      col.palettes.length < 4 ? h('button', { class: 'small', onclick: () => { col.palettes.push('lava'); mode('steps'); } }, '+ step') : null,
      col.palettes.length > 2 ? h('button', { class: 'small', onclick: () => { col.palettes.pop(); mode('steps'); } }, '− step') : null) : null,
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
  const card = (ly, n) => h('div', { class: 'card layer' },
    h('div', { class: 'layer-head' }, h('b', {}, `Layer ${n + 1}: ${wzType(ly.type).title}`),
      n ? h('button', { class: 'small', onclick: () => { [layers[n - 1], layers[n]] = [layers[n], layers[n - 1]]; wzChanged(); } }, '↑ lower') : null,
      layers.length > 1 ? h('button', { class: 'small danger', onclick: () => { layers.splice(n, 1); wzDropBinds(ly.id); wzChanged(); } }, 'Remove') : null),
    h('div', { class: 'wz-types' }, Object.entries(WZ.data.types).map(([kind, t]) => {
      const sample = { ...wzTemplate(kind), mapping: WZ.item.mapping, colors: { mode: 'fixed', palettes: [ly.palette || WZ.item.colors.palettes[0]], at: [] } };
      return wzThumb(sample, () => {
        if (kind === ly.type) return;
        layers[n] = { ...wzLayer(kind, ly.id), blend: ly.blend, opacity: ly.opacity, mask: ly.mask, palette: ly.palette };
        wzDropBinds(ly.id); wzChanged();
      }, t.title, kind === ly.type);
    })));
  let id = 1; while (layers.some(l => l.id === 'l' + id)) id++;
  return [
    h('div', { class: 'muted', style: 'margin-bottom:8px' }, 'Up to ' + WZ.data.max_layers + ' layers: layer 1 is at the bottom, the others are mixed on top of it (mixing is set in Tune).'),
    layers.map(card),
    layers.length < WZ.data.max_layers ? h('button', { onclick: () => { layers.push(wzLayer('twinkle', 'l' + id)); wzChanged(); } }, '+ Layer') : null,
  ];
}

// the values of a "readings" layer: each is a slider a sensor can drive; stars and wave sources also have a place
function wzReadings(ly) {
  const list = ly.readings, placed = ly.params.look === 'stars' || ly.params.look === 'waves';
  const place = (r, key, label) => h('div', { class: 'wz-row' }, label, wzRange(r[key], 0, 1, 0.05, v => { r[key] = v; wzChanged(false); }));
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
      wzSlider({ slot: `${ly.id}.${r.id}`, label: `Reading ${i + 1}`, lo: 0, hi: 1, step: 0.05, value: r.level, set: v => { r.level = v; } }),
      placed ? [place(r, 'x', 'across'), place(r, 'y', 'height')] : null,
      list.length > 1 ? h('button', { class: 'small danger', onclick: () => remove(r) }, `Remove reading ${i + 1}`) : null)),
    list.length < wzType(ly.type).max_readings ? h('button', { class: 'small', onclick: add }, '+ Reading') : null,
  ];
}

// -- step 3: tune ------------------------------------------------------------------------------------------
async function wzFormula(n, save) {
  let name = null;
  if (save) { name = prompt('Name of the new formula', `${WZ.item.name} layer ${n + 1}`.slice(0, 32)); if (!name) return; }
  try {
    const r = await send('api/wizard/formula', { item: WZ.item, layer: n, name });
    if (save) toast(`"${name}" is in the Formulas tab now.`, false, 6000);
    WZ.formula = { n, ...r }; wzRender();
  } catch (e) { toast(e.message, true, 9000); }
}

function wzTune() {
  const it = WZ.item;
  const layer = (ly, n) => {
    const t = wzType(ly.type), m = ly.mask;
    const f = WZ.formula && WZ.formula.n === n ? WZ.formula : null;
    return h('div', { class: 'card layer' }, h('h3', {}, `Layer ${n + 1}: ${t.title}`),
      ly.readings ? wzReadings(ly) : null,
      t.params.map(p => wzSlider({ slot: `${ly.id}.${p.key}`, label: p.label, lo: p.min, hi: p.max, step: p.step, value: ly.params[p.key], set: v => { ly.params[p.key] = v; } })),
      Object.entries(t.choices).map(([k, c]) => h('div', { class: 'row wz-row' }, c.label,
        wzSelect(Object.fromEntries(c.options.map(o => [o, o])), ly.params[k], v => { ly.params[k] = v; wzChanged(); }))),
      h('div', { class: 'row wz-row' }, 'Colours of this layer',
        wzSelect({ '': 'as the effect', ...Object.fromEntries(WZ.data.palettes.map(p => [p.name, p.name])), ...(Array.isArray(ly.palette) ? { own: 'own colours' } : {}) },
          Array.isArray(ly.palette) ? 'own' : ly.palette || '', v => { if (v !== 'own') { ly.palette = v || null; wzChanged(); } })),
      wzSlider({ slot: `${ly.id}.opacity`, label: 'Opacity', lo: 0, hi: 1, step: 0.05, value: ly.opacity, set: v => { ly.opacity = v; } }),
      n ? h('div', { class: 'row wz-row' }, 'Mixed with the layers below:', wzSelect(WZ_BLENDS, ly.blend, v => { ly.blend = v; wzChanged(); })) : null,
      h('div', { class: 'row wz-row' }, 'Shown', wzSelect(WZ_MASKS, m.type, v => { m.type = v; wzChanged(); })),
      m.type === 'none' ? null : [
        h('div', { class: 'wz-row' }, 'fades in from', wzRange(m.from, 0, 1, 0.05, v => { m.from = v; wzChanged(false); })),
        h('div', { class: 'wz-row' }, 'to', wzRange(m.to, 0, 1, 0.05, v => { m.to = v; wzChanged(false); })),
        h('label', { class: 'row wz-row' }, h('input', { type: 'checkbox', checked: m.invert, onchange: e => { m.invert = e.target.checked; wzChanged(); } }), 'the other way round')],
      t.kind === 'pattern' ? h('div', { class: 'row' },
        h('button', { class: 'small', onclick: () => { if (f) { WZ.formula = null; wzRender(); } else wzFormula(n, false); } }, f ? 'Hide the formula' : 'Show the formula'),
        f ? h('button', { class: 'small', onclick: () => wzFormula(n, true) }, 'Copy to the Formulas tab') : null) : null,
      f ? [h('pre', { class: 'wz-code' }, f.code),
        f.inputs.length ? h('div', { class: 'muted' }, 'Inputs: ' + f.inputs.map(i => `${i.name} = ${i.entity}`).join(', ')) : null,
        f.notes.map(x => h('div', { class: 'muted' }, x)),
        h('div', { class: 'muted' }, 'One way only: an edited formula does not turn back into layers.')] : null);
  };
  return [
    it.layers.map(layer),
    h('div', { class: 'card layer' }, h('h3', {}, 'The whole effect'),
      wzSlider({ slot: 'brightness', label: 'Brightness', lo: 0.05, hi: 1, step: 0.05, value: it.brightness, set: v => { it.brightness = v; } })),
  ];
}

// -- step 4: sensors ---------------------------------------------------------------------------------------
function wzSlotLabel(slot) {
  if (slot === 'brightness') return 'Brightness';
  if (slot === 'colors') return 'Colours';
  if (slot === 'event') return 'Jumps';
  if (wzIsJump(slot)) return `Jump sensor ${slot.slice(4)}`;
  const [id, key] = slot.split('.');
  const n = WZ.item.layers.findIndex(l => l.id === id);
  if (n < 0) return slot;
  const t = wzType(WZ.item.layers[n].type);
  const r = wzReading(WZ.item.layers[n], key);
  const label = key === 'opacity' ? 'Opacity' : r >= 0 ? `Reading ${r + 1}` : t.params.find(p => p.key === key).label;
  return `Layer ${n + 1} (${t.title}): ${label}`;
}

function wzSensors() {
  const it = WZ.item;
  const rows = Object.keys(it.bind).filter(s => s !== 'event' && !wzIsJump(s));
  const onJump = b => b.jump ? ` · ${b.jump === 'push' ? 'pushes ' + (b.push ? wzSlotLabel(b.push) : 'nothing yet') : b.jump} on a jump` : '';
  const only = Object.keys(it.bind).filter(wzIsJump);
  if (WZ.open && wzIsJump(WZ.open) && !it.bind[WZ.open]) only.push(WZ.open);  // a new one, no sensor picked yet
  const freeJump = [1, 2, 3, 4, 5, 6, 7, 8].map(n => 'jump' + n).find(s => !only.includes(s));
  const jumps = [...new Set(it.layers.map(l => wzType(l.type).jump).filter(Boolean))];
  return [
    h('div', { class: 'card layer' }, h('h3', {}, 'When a sensor jumps'),
      h('div', { class: 'row wz-row' },
        wzSelect({ none: 'nothing happens', flash: 'a flash of light', ring: 'a ring at a random place', burst: 'a burst of quick blinks', comet: 'a shooting star along the wire', brighten: 'the picture brightens', ...(jumps.length || it.event === 'throw' ? { throw: jumps.join(', ') || 'nothing in these layers reacts' } : {}) }, it.event, v => {
          it.event = v;
          if (v === 'none') { delete it.bind.event; if (WZ.open === 'event') WZ.open = null; }
          else if (!it.bind.event) { WZ.open = 'event'; WZ.sensor = { q: '', results: null }; }
          wzChanged();
        }),
        it.event === 'none' ? null : wzSensorButton('event')),
      WZ.open === 'event' && it.event !== 'none' ? wzPicker('event', null) : null,
      h('div', { class: 'muted' }, 'A sensor of a slider can also have its own action: open it and choose "on a jump".')),
    h('div', { class: 'card layer' }, h('h3', {}, 'Sensors only for a jump'),
      only.map(slot => h('div', { class: 'wz-row' },
        h('div', { class: 'wz-head' }, h('span', {}, wzSlotLabel(slot) + (it.bind[slot] ? onJump(it.bind[slot]) : '')), wzSensorButton(slot)),
        WZ.open === slot ? wzPicker(slot, null) : null)),
      freeJump ? h('button', { class: 'small', onclick: () => wzToggle(freeJump) }, '+ sensor for a jump') : null,
      h('div', { class: 'muted' }, 'Drives nothing by itself: on a jump it makes a ring, a flash, blinks or a shooting star, brightens the picture or pushes a slider.')),
    h('div', { class: 'card layer' }, h('h3', {}, 'What follows sensors'),
      rows.length ? rows.map(slot => h('div', { class: 'wz-row' },
        h('div', { class: 'wz-head' }, h('span', {}, wzSlotLabel(slot) + onJump(it.bind[slot])), wzSensorButton(slot)),
        WZ.open === slot ? wzPicker(slot, wzSliderOf(slot)) : null))
        : h('div', { class: 'muted' }, 'Nothing yet. Press "◎ sensor" next to a slider in Tune, or choose the colours "by a sensor" in Colours.')),
  ];
}

// "?" next to the choice how an effect lies on a tree: a picture of all the ways (tests/tree_mappings_picture.py draws it).
// A click and not a hover, so it works on a phone; a click anywhere or Escape closes it.
function treeHelp() {
  const open = e => {
    e.preventDefault();  // inside a <label> the click would otherwise go on to its control
    const d = h('dialog', { class: 'help-pic', onclick: () => d.close() },
      h('div', { class: 'muted' }, 'The same effects on a wall and on the front of a tree. Click to close.'),
      h('div', { class: 'help-scroll' }, h('img', { src: 'static/tree-mappings.png', alt: 'Stripes and rings on a wall and on a tree: front view, from the tip, around the cone, wrapped' })));
    d.addEventListener('close', () => d.remove());
    document.body.append(d); d.showModal();
  };
  return h('button', { class: 'small help', type: 'button', title: 'What do these look like?', onclick: open }, '?');
}

// -- the page ----------------------------------------------------------------------------------------------
function wzStepTo(n) { WZ.step = n; WZ.reached = Math.max(WZ.reached, n); WZ.open = null; WZ.formula = null; wzRender(); }

function wzEditor() {
  const it = WZ.item;
  const canvas = document.getElementById('wz-canvas') || h('canvas', { id: 'wz-canvas', width: 480 });
  const names = Object.keys(WZ.data.shapes);
  const body = [wzColours, wzPattern, wzTune, wzSensors][WZ.step]();
  return h('div', { class: 'editor' },
    h('div', { class: 'card sticky wz-preview' },
      names.length > 1 ? h('div', { class: 'row', style: 'margin-bottom:8px' }, wzSeg(names.map(n => [n, `${n} (${WZ.data.shapes[n]})`]), wzDevice(), n => { setPreviewDevice(n); })) : null,
      canvas,
      WZ.data.shapes[wzDevice()] === 'tree' || it.mapping !== 'plane'
        ? h('div', { class: 'row', style: 'margin-top:8px' }, 'On a tree',
          wzSeg(Object.entries(WZ_MAPPINGS), it.mapping, v => { it.mapping = v; wzChanged(false); wzRender(); wzStart(); }), treeHelp())
        : h('div', { class: 'muted', style: 'margin-top:8px' }, 'For a tree: set the shape of the garland to "tree" on the Garlands tab, the ways to lay an effect on it appear here. ', treeHelp()),
      h('div', { class: 'row', style: 'margin-top:8px', title: 'Which garlands "random" may give this effect to. Saved with the effect.' }, 'Meant for',
        wzSeg([['any', 'any'], ['wall', 'wall'], ['tree', 'tree']], it.shape || 'any', v => { it.shape = v; WZ.dirty = true; wzRender(); })),
      h('div', { class: 'row', style: 'margin-top:8px' },
        h('input', { type: 'text', value: it.name, maxlength: 32, oninput: e => { it.name = e.target.value; WZ.dirty = true; } }),
        h('button', { onclick: wzSave }, 'Save'),
        h('button', { class: 'primary', onclick: wzPlay }, 'Save and play on the garland'),
        h('button', { onclick: wzStopGarland }, 'Stop')),
      WZ.ask ? h('div', { class: 'wz-ask' },
        WZ.ask.map(a => h('div', {}, `The sensor settings "${a.channel}" are also used by: ${a.used_by.join(', ')}.`)),
        h('div', { class: 'row', style: 'margin-top:6px' },
          h('button', { onclick: () => wzDecide('everywhere') }, 'Change everywhere'),
          h('button', { onclick: () => wzDecide('here') }, 'Only here'),
          h('button', { onclick: () => { WZ.ask = null; wzRender(); } }, 'Cancel'))) : null,
      h('div', { class: 'row', style: 'margin-top:8px' },
        h('button', { onclick: wzBack }, '← All effects'),
        h('button', { onclick: wzVariations }, '6 random variations'),
        WZ.orig ? h('button', { class: 'danger', onclick: wzDelete }, 'Delete') : null),
      WZ.variations ? h('div', { class: 'wz-grid small', style: 'margin-top:8px' },
        WZ.variations.map(v => wzThumb(v, () => {
          it.layers = clone(v.layers); it.colors = clone(v.colors); wzChanged();
        }, null, JSON.stringify([v.layers, v.colors]) === JSON.stringify([it.layers, it.colors])))) : null),
    h('div', {},
      h('div', { class: 'wz-steps' }, WZ_STEPS.map((s, n) => h('button', { class: n === WZ.step ? 'on' : null, disabled: n > WZ.reached, onclick: () => wzStepTo(n) }, `${n + 1}. ${s}`))),
      body,
      h('div', { class: 'row', style: 'margin-top:12px' },
        WZ.step ? h('button', { onclick: () => wzStepTo(WZ.step - 1) }, 'Back') : null,
        WZ.step < WZ_STEPS.length - 1 ? h('button', { class: 'primary', onclick: () => wzStepTo(WZ.step + 1) }, `Next: ${WZ_STEPS[WZ.step + 1]}`) : null)));
}

function wzRender() {
  if (!WZ.data || S.tab !== 'wizard') return;
  WZ.pending = [];
  const focus = document.activeElement && document.activeElement.closest && document.activeElement.closest('.wz-picker') && document.activeElement.type === 'text';
  $('#view-wizard').replaceChildren(...[WZ.item ? wzEditor() : []].flat(Infinity).filter(Boolean));
  if (focus) { const el = document.querySelector('.wz-picker input[type=text]'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }
  wzFetchClips();
}
