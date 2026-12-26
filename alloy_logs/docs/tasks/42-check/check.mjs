// Drives the page in headless Edge over the DevTools protocol. Needs serve.sh with the sample config of 39-spike.
// Usage: node check.mjs <empty work folder> [light|dark] [readonly]
// `readonly` needs a backend started with EDITABLE=0.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const [work, scheme = 'light', readonly] = process.argv.slice(2);
const URL_ = 'http://127.0.0.1:12420/pipeline/';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const edge = spawn(EDGE, ['--headless=new', '--remote-debugging-port=12422', `--user-data-dir=${work}/edge-${scheme}`,
  '--window-size=1500,800', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
let page;
for (let i = 0; i < 100 && !page; i++) {
  await sleep(100);
  page = await fetch('http://127.0.0.1:12422/json').then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => 0);
}
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0;
const pending = new Map();
const problems = [];
ws.addEventListener('message', ({ data }) => {
  const m = JSON.parse(data);
  if (m.id) return pending.get(m.id)(m);
  if (m.method === 'Page.javascriptDialogOpening') {
    console.log(`DIALOG: ${m.params.type} ${m.params.message}`);
    send('Page.handleJavaScriptDialog', { accept: true });
  }
  if (m.method === 'Log.entryAdded' && m.params.entry.level !== 'verbose') problems.push(`${m.params.entry.text} ${m.params.entry.url ?? ''}`);
  if (m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description);
  if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) {
    problems.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
  }
});
const send = (method, params = {}) => new Promise((resolve, reject) => {
  pending.set(++id, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)));
  const late = setTimeout(() => reject(new Error(`no answer: ${method} ${JSON.stringify(params).slice(0, 200)}`)), 20000);
  const done = pending.get(id);
  pending.set(id, (m) => { clearTimeout(late); done(m); });
  ws.send(JSON.stringify({ id, method, params }));
});
const js = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true })).result.value;
const mouse = (type, x, y, more = {}) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', pointerType: 'mouse', ...more });
const move = async (x, y, buttons = 0) => { await mouse('mouseMoved', x, y, { buttons }); await sleep(60); };
const click = async (x, y) => { await move(x, y); await mouse('mousePressed', x, y, { clickCount: 1 }); await mouse('mouseReleased', x, y, { clickCount: 1 }); await sleep(150); };
const key = async (name, code, text) => {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: name, windowsVirtualKeyCode: code, ...(text && { text }) });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: name, windowsVirtualKeyCode: code });
  await sleep(150);
};

const centre = (selector) => js(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
/** A point on the visible line, in window coordinates. */
const onLine = (edgeId) => js(`(() => { const p = document.querySelector('[data-line="${edgeId}"] [f-connection-path]');
  const q = p.getPointAtLength(p.getTotalLength() / 2).matrixTransform(p.getScreenCTM()); return { x: q.x, y: q.y }; })()`);
const tip = () => js(`document.querySelector('app-tip')?.innerText ?? ''`);
const panel = () => js(`document.querySelector('.details h2')?.firstChild.textContent.trim() ?? ''`);
const focused = () => js(`(() => { const e = document.getElementById(document.querySelector('f-flow')?.getAttribute('aria-activedescendant'));
  return e?.dataset.node ?? e?.dataset.line ?? document.activeElement.tagName; })()`);
const rects = () => js(`[...document.querySelectorAll('[data-node]')].map((n) => { const r = n.getBoundingClientRect();
  return { id: n.dataset.node, x: r.x, y: r.y, r: r.right, b: r.bottom }; })`);
const shot = async (name) => writeFileSync(`${work}/${name}.png`, Buffer.from((await send('Page.captureScreenshot')).data, 'base64'));
const report = (name, value) => console.log(`${name}: ${typeof value === 'string' ? value.replace(/\n/g, ' | ') : JSON.stringify(value)}`);

const health = (state) => writeFileSync(`${work}/components.json`, JSON.stringify([
  { localID: 'loki.write.default', health: { state } }, { localID: 'loki.source.api.push', health: { state: 'unhealthy' } }]));
const metrics = (n) => writeFileSync(`${work}/metrics.txt`,
  `loki_write_sent_entries_total{component_id="loki.write.default",host="a"} ${n}\n`);
const box = async (selector) => { const p = await centre(selector); return [p.x, p.y]; };
// The read before leaving: without it headless Edge at times never answers the second navigation (cause not found).
const open = async () => { await js('location.href'); await send('Page.navigate', { url: 'about:blank' }); await js('location.href'); await send('Page.navigate', { url: URL_ }); await sleep(2000); };
const tap = async (x, y) => {
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(300);
};
const tabToFlow = async () => {
  for (let i = 0; i < 8 && (await js('document.activeElement.tagName')) !== 'F-FLOW'; i++) await key('Tab', 9);
};
const count = (selector) => js(`document.querySelectorAll(${JSON.stringify(selector)}).length`);
const text = (selector) => js(`document.querySelector(${JSON.stringify(selector)})?.textContent.trim() ?? ''`);

try {
  health('healthy');
  metrics(100);
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.csp = []; addEventListener('securitypolicyviolation', (e) => csp.push(e.violatedDirective + ' ' + e.blockedURI))`,
  });
  await open();
  await shot(`first-${scheme}`);

  const nodes = await rects();
  const view = await js('({ w: innerWidth, h: innerHeight })');
  report('tiles, lines', [nodes.length, await count('.line')]);
  report('dashed lines', await js(`[...document.querySelectorAll('.line.config .f-connection-path')].map((p) => getComputedStyle(p).strokeDasharray)`));
  report('arrow', await js(`getComputedStyle(document.querySelector('.f-connection-path')).markerEnd`));
  report('fit view: all tiles inside', nodes.every((n) => n.x >= 0 && n.y >= 0 && n.r <= view.w && n.b <= view.h));
  const at_ = (list, name) => list.find((n) => n.id === name);
  const order = (list, axis) => at_(list, 'loki.source.api.push')[axis] < at_(list, 'loki.process.push')[axis]
    && at_(list, 'loki.process.push')[axis] < at_(list, 'loki.write.default')[axis];
  report('top to bottom', order(nodes, 'y'));

  await move(...await box('[data-node="loki.process.push"] .foot'));
  report('tile hover', await tip());
  await move(5, 100);
  report('tile hover left', (await tip()) || 'closed');

  const line = 'loki.source.api.push>loki.process.push:forward_to';
  let p = await onLine(line);
  await move(p.x, p.y);
  report('line hover', await tip());
  await click(p.x, p.y);
  report('line click: panel, hint, disconnect buttons', [await panel(), await text('.details p'), await count('.details .disconnect')]);
  await click(...await box('.details .close'));

  await click(...await box('[data-node="loki.write.default"] .foot'));
  report('tile click: panel, form inputs', [await panel(), await text('.details .where'), await count('.details app-field')]);
  await click(...await box('.details .view mat-button-toggle[value="code"] button'));
  report('source: terms', await count('.details .term'));
  await move(...await box('.details .term'));
  await sleep(200);
  report('term hover', await tip());
  await move(...await box('.details .hint'));
  report('panel ? hover', await tip());
  await shot(`panel-${scheme}`);
  await click(...await box('.details .close'));
  report('close', (await panel()) || 'closed');
  await move(...await box('.legend .hint'));
  report('legend ? hover', await tip());
  await move(5, 100);

  // Health and counters change, then the files.
  const stays = () => js(`document.querySelector('[data-node="loki.write.default"]').__seen === true`);
  await js(`document.querySelector('[data-node="loki.write.default"]').__seen = true`);
  await open();
  await js(`document.querySelector('[data-node="loki.write.default"]').__seen = true`);
  await tabToFlow();
  await key('Home', 36);
  await sleep(200);
  const before = [await focused(), JSON.stringify(await rects())];
  health('unhealthy');
  metrics(600);
  await sleep(10500);
  report('card after new data', await text('[data-node="loki.write.default"] .foot'));
  report('nodes, focus and layout stay', [await stays(), (await focused()) === before[0], JSON.stringify(await rects()) === before[1]]);
  writeFileSync(`${work}/config/30-extra.alloy`, 'loki.process "extra" {\n  forward_to = [loki.write.default.receiver]\n}\n');
  await sleep(6000);
  report('a new component: tiles, all inside', [await count('[data-node]'),
    (await rects()).every((n) => n.x >= 0 && n.y >= 0 && n.r <= view.w && n.b <= view.h)]);
  writeFileSync(`${work}/config/30-extra.alloy`, 'loki.process "extra" {\n');
  await sleep(6000);
  report('a broken file: banners', await js(`[...document.querySelectorAll('.banner')].map((b) => b.textContent)`));
  rmSync(`${work}/config/30-extra.alloy`);
  await sleep(6000);
  report('file removed: tiles, banners', [await count('[data-node]'), await count('.banner')]);

  // The direction.
  await click(...await box('mat-button-toggle[value="LR"] button'));
  await sleep(800);
  const turned = await rects();
  report('left to right, all inside', [order(turned, 'x'), turned.every((n) => n.x >= 0 && n.y >= 0 && n.r <= view.w && n.b <= view.h)]);
  await shot(`lr-${scheme}`);
  writeFileSync(`${work}/config/30-extra.alloy`, 'loki.process "extra" {\n  forward_to = []\n}\n');
  await sleep(6000);
  report('new component keeps the direction; sends nowhere', [order(await rects(), 'x'), await text('[data-node="loki.process.extra"] .foot')]);
  rmSync(`${work}/config/30-extra.alloy`);

  // Keyboard.
  await open();
  await tabToFlow();
  report('Tab to the canvas', [await focused(), await tip()]);
  const arrow = async (name, ctrl) => {
    const code = { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Home: 36 }[name];
    for (const type of ['keyDown', 'keyUp']) {
      await send('Input.dispatchKeyEvent', { type, key: name, windowsVirtualKeyCode: code, modifiers: ctrl ? 2 : 0 });
    }
    await sleep(250);
  };
  await arrow('Home');
  report('Home: a tile', [await focused(), await tip()]);
  await arrow('ArrowUp', true);
  report('Ctrl+Up: a line', [await focused(), await tip()]);
  await shot(`focus-line-${scheme}`);
  await key('Enter', 13, '\r');
  report('Enter on a line: panel', [await panel(), await text('.details p')]);
  await click(...await box('.details .close'));
  await tabToFlow();
  await arrow('Home');
  await arrow('ArrowUp', true);
  await key('Escape', 27);
  report('Escape', (await tip()) || 'closed');
  await arrow('Home');
  await key('Enter', 13, '\r');
  report('Enter on a tile', await panel());
  const was = JSON.stringify(await rects());
  const lines = await count('.line');
  for (const [k, n, t] of [[' ', 32, ' '], ['ArrowDown', 40], [' ', 32, ' '], ['Delete', 46]]) await key(k, n, t);
  report('Space, Delete change nothing', [JSON.stringify(await rects()) === was, (await count('.line')) === lines]);
  report('instructions', await js(`document.getElementById(document.querySelector('f-flow').getAttribute('aria-describedby'))?.textContent ?? ''`));
  const stops = [];
  await open();
  for (let i = 0; i < 12; i++) {
    await key('Tab', 9);
    stops.push(await js(`(() => { const e = document.activeElement; return e.tagName + (e.ariaLabel ? ' ' + e.ariaLabel : ' ' + e.textContent.trim().slice(0, 14)); })()`));
  }
  report('Tab stops', stops);

  // Pan, zoom and drag.
  await open();
  await move(...await box('[data-node="loki.process.push"] .foot'));
  await mouse('mouseWheel', 700, 400, { deltaX: 0, deltaY: -120 });
  await sleep(500);
  report('wheel closes the tooltip', (await tip()) || 'closed');
  const at = async () => (await rects())[0];
  const start = await at();
  await move(1400, 120);
  await mouse('mousePressed', 1400, 120, { buttons: 1, clickCount: 1 });
  await move(1340, 160, 1);
  await mouse('mouseReleased', 1340, 160, { clickCount: 1 });
  await sleep(200);
  const panned = await at();
  report('pan by drag', [Math.round(panned.x - start.x), Math.round(panned.y - start.y)]);
  await click(...await box('.toolbar .fit'));
  await sleep(500);
  const port = (node, side) => box(`[data-node="${node}"] .port.${side}`);
  const a = await port('loki.process.spare', 'bottom');
  const b = await port('loki.write.default', 'top');
  const links = await count('.line');
  await move(...a);
  await mouse('mousePressed', ...a, { buttons: 1, clickCount: 1 });
  await move(...b, 1);
  await mouse('mouseReleased', ...b, { clickCount: 1 });
  await sleep(300);
  report('drag from a port: panel, about, lines unchanged', [await panel(), await text('.details p'), (await count('.line')) === links]);
  if (await count('.details')) await click(...await box('.details .close'));
  // A drag that starts on a tile must not open it.
  const d = await box('[data-node="loki.write.default"] .foot');
  await move(...d);
  await mouse('mousePressed', ...d, { buttons: 1, clickCount: 1 });
  await move(d[0] + 80, d[1] + 30, 1);
  await mouse('mouseReleased', d[0] + 80, d[1] + 30, { clickCount: 1 });
  await sleep(300);
  report('drag on a tile: panel', (await panel()) || 'closed');

  // Add, connect, disconnect, delete.
  const size = () => js(`(() => { const p = document.querySelector('.details');
    return [Math.round(p.getBoundingClientRect().width), p.scrollWidth - p.clientWidth]; })()`);
  {
    const names = ['00-write.alloy', '10-sources.alloy', '20-process.alloy'];
    const read = (name) => readFileSync(`${work}/config/${name}`, 'utf8');
    const originals = names.map(read);
    const restore = async () => {
      names.forEach((name, i) => writeFileSync(`${work}/config/${name}`, originals[i]));
      for (const name of ['loki.relabel.extra.alloy', 'loki.source.api.extra.alloy', 'loki.relabel.late.alloy']) {
        rmSync(`${work}/config/${name}`, { force: true });
      }
      await open();
    };
    const press = async (selector) => {
      const found = await js(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return false;
        e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 0, clientY: 0 })); e.click(); return true; })()`);
      if (!found) report('NOT FOUND', selector);
      await sleep(400);
    };
    /** The panel of a tile; a type with a page of its own has it behind "Settings" in the bar. */
  const tile = async (name) => {
    if ((await js('location.hash')).length > 2) {
      await js(`location.hash = '#/'`);
      await sleep(1000);
    }
    await press(`[data-node="${name}"] .badge`);
    if ((await js('location.hash')).length > 2) await press('.component-settings');
  };
  const type = async (selector, value) => {
      await js(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); e.value = ${JSON.stringify(value)};
        e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await sleep(200);
    };
    const diff = () => js(`[...document.querySelectorAll('.diff .add, .diff .del')].map((s) => s.textContent.trimEnd())`);
    const files = () => js(`[...document.querySelectorAll('app-review h3')].map((p) => p.textContent)`);
    const save = async () => { await press('.details .save'); await sleep(2500); };
    const banners = () => js(`[...document.querySelectorAll('.banner')].map((b) => b.textContent.trim())`);
    const drag = async (from, to) => {
      const a = await box(`[data-node="${from}"] .port.bottom`);
      const b = await box(`[data-node="${to}"] .port.top`);
      await move(...a);
      await mouse('mousePressed', ...a, { buttons: 1, clickCount: 1 });
      await move(...b, 1);
      await mouse('mouseReleased', ...b, { clickCount: 1 });
      await sleep(400);
    };
    const wire = 'loki.process.spare>loki.write.default:forward_to';
    await open();

    if (readonly) {
      report('read-only: add button, legend entry', [await count('.add-component'), await count('.line-kind.wiring')]);
      await drag('loki.process.spare', 'loki.write.default');
      report('read-only: drag connects', (await panel()) || 'nothing');
      await tabToFlow();
      await key('Home', 36);
      await key('c', 67, 'c');
      await key('Enter', 13, '\r');
      report('read-only: C then Enter', (await panel()) || 'nothing');
      await press('.details .close');
      await press('[data-line="loki.source.api.push>loki.process.push:forward_to"]');
      report('read-only: line panel, disconnect', [await panel(), await count('.details .disconnect'), await count('.details .save')]);
      await press('.details .close');
      await tile('loki.write.default');
      report('read-only: delete button', await count('.details .delete'));
    } else {
      report('legend entry', await count('.line-kind.wiring'));
      await drag('loki.process.spare', 'loki.write.default');
      report('drag: panel, about, diff', [await panel(), await text('.details p'), await diff()]);
      await shot(`connect-${scheme}`);
      await press('.details .cancel');
      report('cancel: panel, file', [(await panel()) || 'closed', read('20-process.alloy') === originals[2]]);
      await drag('loki.process.spare', 'loki.write.default');
      await save();
      report('connected: line, banners', [await count(`[data-line="${wire}"]`), await banners()]);
      await drag('loki.process.spare', 'loki.write.default');
      report('connected twice', await text('.details .failure'));
      await press('.details .close');

      await press(`[data-line="${wire}"]`);
      report('line panel: diff before Disconnect', (await diff()).length);
      await press('.details .disconnect');
      report('disconnect: diff', await diff());
      await shot(`disconnect-${scheme}`);
      await save();
      report('disconnected: line, file as before', [await count(`[data-line="${wire}"]`), read('20-process.alloy') === originals[2]]);

      // From the keyboard: arrows to a tile, C, arrows to a target, Enter.
      const goTo = async (name) => {
        await tabToFlow();
        await key('Home', 36);
        const arrows = [['ArrowDown', 40], ['ArrowRight', 39], ['ArrowRight', 39], ['ArrowUp', 38], ['ArrowLeft', 37]];
        for (let i = 0, seed = 7; i < 200 && (await focused()) !== name; i++) {
          seed = (seed * 75) % 65537;
          await key(...arrows[seed % arrows.length]);
        }
        report('keyboard source', await focused());
      };
      await open();
      await goTo('loki.process.spare');
      await key('c', 67, 'c');
      await sleep(300);
      await shot(`keys-${scheme}`);
      // Another target than the one the library proposes.
      await key('ArrowDown', 40);
      await key('Enter', 13, '\r');
      report('keyboard: panel, about, diff', [await panel(), await text('.details p'), await diff()]);
      await press('.details .cancel');
      await open();
      await goTo('loki.process.spare');
      await key('c', 67, 'c');
      await key('Escape', 27);
      report('Escape cancels the connection', (await panel()) || 'no panel');
      await key('Enter', 13, '\r');
      report('then Enter opens the page of the tile', await js('location.hash'));
      await open();

      // Delete: a block that a source uses, then one that has its file alone later.
      await tile('loki.relabel.syslog');
      await press('.details .delete');
      report('panel width, overflow', await size());
      report('delete: panel, notes, files', [await panel(), await js(`[...document.querySelectorAll('.details li')].map((l) => l.textContent)`), await files()]);
      await shot(`delete-${scheme}`);
      await save();
      report('deleted: tile, mentions, banners', [await count('[data-node="loki.relabel.syslog"]'),
        read('10-sources.alloy').includes('loki.relabel.syslog'), await banners()]);
      await restore();

      // Add a block of rules that a source uses.
      await press('.add-component');
      report('panel width, overflow', await size());
      report('add: panel, types', [await panel(), await js(`[...document.querySelectorAll('.type-item .name')].map((s) => s.textContent)`)]);
      await shot(`types-${scheme}`);
      await press('.type-item');
      await press('.details .cancel');
      report('cancel of a type: back to the types', await count('.type-item'));
      const choose = (name) => js(`[...document.querySelectorAll('.type-item')].find((b) => b.querySelector('.name').textContent === '${name}').click()`);
      const usedBy = async (source) => {
        await press('.used-by .mat-mdc-select-trigger');
        await js(`[...document.querySelectorAll('mat-option')].find((o) => o.textContent.trim() === '${source}').click()`);
        await sleep(300);
      };
      await choose('loki.relabel');
      await sleep(300);
      report('new form: review disabled', await js(`document.querySelector('.details .review').disabled`));
      await type('.label-input', 'journal');
      report('taken label', await text('.details .failure'));
      await type('.label-input', 'extra');
      await usedBy('loki.source.journal.host');
      report('what is disconnected', await text('.used-by small'));
      await tile('loki.write.default');
      report('unsaved: panel, close button, banners', [await panel(), await count('.details .close'), await banners()]);
      await press('.details .review');
      report('add: files, diff', [await files(), await diff()]);
      await shot(`add-${scheme}`);
      await save();
      report('added: route, new file, source refers', [await js('location.hash'), existsSync(`${work}/config/loki.relabel.extra.alloy`),
        read('10-sources.alloy').includes('loki.relabel.extra.rules')]);
      await js(`location.hash = '#/'`);
      await sleep(1000);

      // A type without a page: its panel opens.
      await press('.add-component');
      await choose('loki.source.api');
      await sleep(300);
      await type('.label-input', 'extra');
      await press('.details .review');
      await save();
      report('added without a page: panel, form', [await panel(), await count('app-panel app-block-form'), await banners()]);
      // And it can be deleted again, with its file.
      await press('.details .delete');
      report('delete own file: notes, files', [await js(`[...document.querySelectorAll('.details li')].map((l) => l.textContent)`), await files()]);
      await save();
      report('file gone', !existsSync(`${work}/config/loki.source.api.extra.alloy`));
      await restore();

      // A 409 on a change of two files: nothing is written.
      await press('.add-component');
      await choose('loki.relabel');
      await sleep(300);
      await type('.label-input', 'late');
      await usedBy('loki.source.journal.host');
      writeFileSync(`${work}/config/10-sources.alloy`, `${read('10-sources.alloy')}// changed elsewhere\n`);
      await sleep(6000);
      await press('.details .review');
      await save();
      report('409: message, reload button, new file', [await text('.details pre.failure'), await text('.details .reload'),
        existsSync(`${work}/config/loki.relabel.late.alloy`)]);
      await press('.details .reload');
      report('discard and reload: panel', (await panel()) || 'closed');
      await restore();
    }
  }

  // Routes of the pages that are not ported.
  for (const route of ['#/process/loki.process.push', '#/rules/loki.relabel.api']) {
    await js(`location.hash = ${JSON.stringify(route)}`);
    await sleep(300);
    report(route, [await text('.missing'), await text('.navbar span'), await count('app-graph')]);
  }
  await click(...await box('.missing a'));
  await sleep(1000);
  report('link back: tiles', await count('[data-node]'));

  // Touch, on a narrow screen.
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await open();
  await shot(`phone-${scheme}`);
  await tap(...await box('[data-node="loki.process.push"] .hint'));
  report('tap on ?: tooltip, panel', [await tip(), (await panel()) || 'closed']);
  await tap(200, 130);
  report('tap elsewhere', (await tip()) || 'closed');
  p = await onLine(line);
  await tap(p.x, p.y);
  report('tap on a line: panel', [await panel(), await text('.details p')]);
  await shot(`phone-line-${scheme}`);
  await tap(...await box('.details .close'));
  await tap(...await box('[data-node="loki.process.push"] .badge'));
  report('tap on a tile: panel', await panel());
  await shot(`phone-panel-${scheme}`);

  // Forms and saving, on the narrow screen. Clicks and input are made by the page: the layout was checked above.
  const press = async (selector) => {
    const found = await js(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return false;
      e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 0, clientY: 0 })); e.click(); return true; })()`);
    if (!found) report('NOT FOUND', selector);
    await sleep(300);
  };
  const type = async (selector, value) => {
    await js(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); e.value = ${JSON.stringify(value)};
      e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await sleep(200);
  };
  const value = (selector) => js(`document.querySelector(${JSON.stringify(selector)})?.value`);
  const disabled = (selector) => js(`document.querySelector(${JSON.stringify(selector)})?.disabled`);
  /** The panel of a tile; a type with a page of its own has it behind "Settings" in the bar. */
  const tile = async (name) => {
    if ((await js('location.hash')).length > 2) {
      await js(`location.hash = '#/'`);
      await sleep(1000);
    }
    await press(`[data-node="${name}"] .badge`);
    if ((await js('location.hash')).length > 2) await press('.component-settings');
  };
  const file = (name) => readFileSync(`${work}/config/${name}`, 'utf8');
  /** The lines that differ, as removed and added. */
  const changes = (before, after) => {
    const a = before.split('\n');
    const b = after.split('\n');
    return [...a.filter((l) => !b.includes(l)).map((l) => `-${l}`), ...b.filter((l) => !a.includes(l)).map((l) => `+${l}`)];
  };
  const diff = () => js(`[...document.querySelectorAll('.diff .add, .diff .del')].map((s) => s.textContent.trimEnd())`);
  const save = async () => { await press('.details .review'); await press('.details .save'); await sleep(2500); };
  const banners = () => js(`[...document.querySelectorAll('.banner')].map((b) => b.textContent.trim())`);
  const address = '[data-slot="listener"] [data-field="address"] input';
  const original = file('10-sources.alloy');
  await open();

  if (!readonly) {
    for (const [name, first] of [['add', '.add-component'], ['line', '[data-line="loki.source.api.push>loki.process.push:forward_to"]']]) {
      await press(first);
      report(`390 px ${name}: width, overflow`, await size());
      await shot(`phone-${name}-${scheme}`);
      await press('.details .close');
    }
    await tile('loki.relabel.syslog');
    await press('.details .delete');
    report('390 px delete: width, overflow', await size());
    await shot(`phone-delete-${scheme}`);
    await press('.details .close');
  }

  if (readonly) {
    await tile('loki.source.syslog.network');
    report('read-only: form inputs off, review, save', [await disabled(address), await count('.review'), await count('.save')]);
    await press('.details .view mat-button-toggle[value="code"] button');
    report('read-only: edit button, terms', [await count('.details .edit'), await count('.details .term') > 0]);
  } else {
    await tile('loki.source.syslog.network');
    report('form: title, address, review disabled', [await panel(), await value(address), await disabled('.review')]);
    await shot(`form-${scheme}`);
    await type('.comment-input', 'Syslog of the network');
    await type(address, '0.0.0.0:1515');
    await press('.details .review');
    report('diff', await diff());
    await shot(`diff-${scheme}`);
    await press('.details .back');
    report('back keeps the input', [await value(address), await value('.comment-input')]);
    await save();
    report('saved: changed lines', changes(original, file('10-sources.alloy')));
    report('saved: panel, banners', [await count('app-panel'), await banners()]);

    // Unsaved input.
    await tile('loki.source.syslog.network');
    await type(address, '0.0.0.0:1516');
    health('unhealthy');
    await sleep(6000);
    await tile('loki.write.default');
    report('unsaved: input, panel, close button, banners',
      [await value(address), await panel(), await count('.details .close'), await banners()]);
    await press('.details .cancel');
    report('discard: panel, banners', [await count('app-panel'), await count('.banner')]);

    // The file changes in between.
    await tile('loki.source.syslog.network');
    await type(address, '0.0.0.0:1517');
    writeFileSync(`${work}/config/10-sources.alloy`, `${file('10-sources.alloy')}// changed elsewhere\n`);
    await sleep(6000);
    report('after an outside change the input stays', await value(address));
    await save();
    report('409', [await text('.details pre.failure'), await text('.details .reload')]);
    await press('.details .reload');
    await sleep(500);
    report('discard and reload: panel', await count('app-panel'));

    // A syntax error in the text.
    await tile('loki.process.spare');
    await press('.details .view mat-button-toggle[value="code"] button');
    await press('.details .edit');
    const good = file('20-process.alloy');
    await type('.code-input', 'loki.process "spare" {\n\tforward_to = [\n}');
    await save();
    report('422: message, file unchanged', [(await text('.details pre.failure')).slice(0, 120), file('20-process.alloy') === good]);
    await press('.details .back');
    await press('.details .cancel');
    report('cancel of the text: source shown, close button', [await count('app-source'), await count('.details .close')]);
    await press('.details .close');

    // A nested block.
    const sources = file('10-sources.alloy');
    await tile('loki.source.syslog.network');
    await press('[data-slot="listener"] > .add-slot > .add-block');
    report('new block: at least one field missing', await disabled('.review'));
    await type('[data-slot="listener"] > .nested:nth-of-type(2) [data-field="address"] input', '0.0.0.0:1600');
    await save();
    report('block added', changes(sources, file('10-sources.alloy')));
    await tile('loki.source.syslog.network');
    await press('[data-slot="listener"] > .nested:nth-of-type(2) > .card-head > .remove-block');
    await save();
    report('block removed: file as before', file('10-sources.alloy') === sources);

    // References: a choice of several and a choice of one.
    const processes = file('20-process.alloy');
    await tile('loki.process.spare');
    await press('[data-field="forward_to"] .mat-mdc-select-trigger');
    await press('mat-option');
    await press('.cdk-overlay-backdrop');
    await save();
    report('reference chosen', changes(processes, file('20-process.alloy')));
    const wired = file('10-sources.alloy');
    await tile('loki.source.journal.host');
    await press('[data-field="relabel_rules"] .mat-mdc-select-trigger');
    report('choices', await js(`[...document.querySelectorAll('mat-option')].map((o) => o.textContent.trim())`));
    await shot(`choices-${scheme}`);
    await press('mat-option');
    await save();
    report('reference removed', changes(wired, file('10-sources.alloy')));

    // A map and the hints of a form.
    const outputs = file('00-write.alloy');
    await tile('loki.write.default');
    await press('[data-field="external_labels"] .add-row');
    await type('[data-field="external_labels"] .map-row input[aria-label$="name"]', 'host,=');
    await type('[data-field="external_labels"] .map-row input[aria-label$="value"]', 'vm');
    await press('[data-field="external_labels"] .hint');
    report('map name, hint', [await value('[data-field="external_labels"] .map-row input'), (await tip()).slice(0, 60)]);
    await shot(`write-${scheme}`);
    await save();
    report('map saved', changes(outputs, file('00-write.alloy')));
    writeFileSync(`${work}/config/00-write.alloy`, outputs);
    writeFileSync(`${work}/config/10-sources.alloy`, original);
    writeFileSync(`${work}/config/20-process.alloy`, processes);
  }

  report('CSP violations', await js('csp'));
  report('style elements with a nonce', await js(`[...document.querySelectorAll('style')].map((s) => !!s.nonce)`));
  report('console', problems);
} finally {
  rmSync(`${work}/config/30-extra.alloy`, { force: true });
  await send('Browser.close').catch(() => {});
  edge.kill();
}
