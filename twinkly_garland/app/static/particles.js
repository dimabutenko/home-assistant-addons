// Particles tab: balls that move and collide, set up with sliders; a slider can follow a channel (a sensor).
'use strict';

const PT = { data: null, cur: null, orig: null, live: null, timer: null };

async function ptOpen() {
  try { PT.data = await api('api/particles'); } catch (e) { toast('Particles: ' + e.message, true); return; }
  if (!PT.cur) ptPick(PT.orig || (PT.data.items[0] && PT.data.items[0].name), false);
  ptRender();  // the controls at once: asking the garlands for their status can take seconds
  if (!S.status.length) await loadStatus();
  if (S.tab === 'particles') ptStart();
}

function ptPick(name, redraw = true) {
  const it = PT.data.items.find(i => i.name === name) || PT.data.defaults[0];
  PT.cur = clone(it); PT.orig = PT.data.items.some(i => i.name === name) ? name : null;
  if (redraw) { ptRender(); ptStart(); }
}

function ptNew() {
  let name = 'My balls', k = 2;
  while (PT.data.items.some(i => i.name === name)) name = `My balls ${k++}`;
  PT.cur = { ...clone(PT.data.defaults[0]), name }; PT.orig = null; ptRender(); ptStart();
}

// -- preview -------------------------------------------------------------------------------------------
function ptSchedule() { clearTimeout(PT.timer); PT.timer = setTimeout(ptStart, 400); }

async function ptStart() {
  ptStop();
  const dev = S.previewDevice || (S.status[0] && S.status[0].name);
  if (!dev || !PT.cur) return;
  const mine = PT.live = { id: null, timer: null };
  try {
    const r = await send('api/particles/preview/start', { device: dev, item: PT.cur });
    if (PT.live !== mine) return;
    const canvas = document.getElementById('pt-canvas');
    mine.id = r.id;
    mine.anim = makeAnim(canvas, r.layout, [new Uint8Array(3 * r.layout.length)], 12, 2.6);
    ptTick(mine);
  } catch (e) { toast(e.message, true, 7000); }
}

async function ptTick(mine) {
  if (PT.live !== mine) return;
  try {
    const r = await api(`api/live/preview/${mine.id}/frame`);
    if (PT.live !== mine) return;
    mine.anim.frames[0] = Uint8Array.from(atob(r.frame), c => c.charCodeAt(0)); mine.anim.last = -1;
  } catch (e) {
    if (PT.live === mine && /expired/.test(e.message)) ptStart(); else if (PT.live === mine) toast(e.message, true);
    return;
  }
  mine.timer = setTimeout(() => ptTick(mine), 80);
}

function ptStop() {
  const L = PT.live; if (!L) return;
  PT.live = null; clearTimeout(L.timer); stopAnim(L.anim);
  if (L.id) fetch(`api/live/preview/${L.id}/stop`, { method: 'POST' }).catch(() => {});
}

async function ptJump() {  // an event of the "throw" channel, to see the reaction without waiting for the sensor
  if (!PT.live || !PT.live.id || !PT.cur.kick) { toast('Pick a sensor for "Throw the balls up" first.'); return; }
  try { await send(`api/live/preview/${PT.live.id}/manual`, { name: PT.cur.kick, kick: true }); } catch (e) { toast(e.message, true); }
}

// -- saving and the garland ------------------------------------------------------------------------------
async function ptSave() {
  const items = PT.data.items.filter(i => i.name !== PT.orig && i.name !== PT.cur.name).concat([PT.cur]);
  try { await send('api/particles', items, 'PUT'); } catch (e) { toast(e.message, true, 9000); return false; }
  PT.data = await api('api/particles'); PT.orig = PT.cur.name.trim(); ptPick(PT.orig);
  toast('Saved.'); return true;
}

async function ptDelete() {
  if (!PT.orig || !confirm(`Delete "${PT.orig}"?`)) return;
  try { await send('api/particles', PT.data.items.filter(i => i.name !== PT.orig), 'PUT'); } catch (e) { toast(e.message, true, 9000); return; }
  PT.data = await api('api/particles'); PT.cur = null; PT.orig = null; ptOpen();
}

async function ptPlay() {
  if (!await ptSave()) return;
  const dev = S.previewDevice;
  try {
    await send('api/live/play', { scene: PT.orig, devices: [dev], restart: true });
    toast(`Playing on ${dev}. The evening automation switches to another scene at its next 10-minute step.`, false, 8000);
  } catch (e) { toast(e.message, true, 9000); }
}

async function ptStopGarland() {
  try { await send('api/live/stop', { devices: [S.previewDevice] }); toast('Stopped.'); } catch (e) { toast(e.message, true); }
}

// -- the page --------------------------------------------------------------------------------------------
function ptChannelSelect(value, onchange, none) {
  return h('select', { class: 'small', onchange: e => onchange(e.target.value) },
    h('option', { value: '' }, none), PT.data.channels.map(c => h('option', { value: c.id, selected: c.id === value }, c.name)));
}

function ptNumber(value, lo, hi, step, onchange) {
  return h('input', { type: 'number', min: lo, max: hi, step, value, style: 'width:72px', onchange: e => onchange(Number(e.target.value)) });
}

function ptParam([key, label, lo, hi, step, bindable]) {
  const p = PT.cur.params, b = PT.cur.bind[key];
  const out = h('span', { class: 'muted' }, String(p[key]));
  const slider = h('input', { type: 'range', min: lo, max: hi, step, value: p[key], oninput: e => { p[key] = Number(e.target.value); out.textContent = e.target.value; ptSchedule(); } });
  const follow = bindable ? ptChannelSelect(b && b.channel, id => {
    if (id) PT.cur.bind[key] = { channel: id, from: b ? b.from : lo, to: b ? b.to : p[key] || hi }; else delete PT.cur.bind[key];
    ptRender(); ptSchedule();
  }, 'fixed') : null;
  return h('div', { style: 'margin-bottom:10px' },
    h('div', { class: 'row', style: 'justify-content:space-between' }, h('span', {}, label), follow),
    b ? h('div', { class: 'row' }, h('span', { class: 'muted' }, 'sensor low'), ptNumber(b.from, lo, hi, step, v => { b.from = v; ptSchedule(); }),
      h('span', { class: 'muted' }, 'sensor high'), ptNumber(b.to, lo, hi, step, v => { b.to = v; ptSchedule(); }))
      : h('div', { class: 'row' }, h('div', { style: 'flex:1;display:grid' }, slider), out));
}

function ptRender() {
  const root = $('#view-particles');
  const cur = PT.cur, p = cur.params;
  const select = (value, list, onchange) => h('select', { onchange: e => { onchange(e.target.value); ptSchedule(); } },
    list.map(v => h('option', { value: v, selected: v === value }, v)));
  const canvas = (PT.live && PT.live.anim && PT.live.anim.canvas) || h('canvas', { id: 'pt-canvas', width: 480, style: 'width:100%;background:var(--canvas);border-radius:8px' });
  root.replaceChildren(h('div', { class: 'editor' },
    h('div', { class: 'card sticky' }, canvas,
      h('div', { class: 'row', style: 'margin-top:8px' },
        h('button', { class: 'primary', onclick: ptPlay }, 'Save and play on the garland'),
        h('button', { onclick: ptStopGarland }, 'Stop'),
        h('button', { onclick: ptJump }, 'Test a jump'))),
    h('div', { class: 'card' },
      h('div', { class: 'row', style: 'margin-bottom:12px' },
        h('select', { onchange: e => ptPick(e.target.value) },
          PT.orig ? null : h('option', { selected: true }, '(not saved)'),
          PT.data.items.map(i => h('option', { value: i.name, selected: i.name === PT.orig }, i.name))),
        h('button', { onclick: ptNew }, '+ New'),
        h('input', { type: 'text', value: cur.name, maxlength: 32, oninput: e => { cur.name = e.target.value; } }),
        h('button', { onclick: ptSave }, 'Save'),
        PT.orig ? h('button', { class: 'danger', onclick: ptDelete }, 'Delete') : null),
      PT.data.schema.map(ptParam),
      h('div', { class: 'row', style: 'margin-bottom:10px' }, h('span', {}, 'When two balls hit'), select(p.on_hit, PT.data.on_hit, v => { p.on_hit = v; })),
      h('div', { class: 'row', style: 'margin-bottom:10px' }, h('span', {}, 'Colours'), select(p.palette, PT.data.palettes, v => { p.palette = v; })),
      h('div', { class: 'row' }, h('span', {}, 'Throw the balls up when this jumps'), ptChannelSelect(cur.kick, id => { cur.kick = id; ptSchedule(); }, 'never')),
      h('div', { class: 'muted', style: 'margin-top:10px' }, 'Sensors are the channels of the Channels tab.'))));
}
