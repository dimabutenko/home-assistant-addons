// Drives the page in headless Edge over the DevTools protocol. Needs serve.sh with the sample config of 39-spike.
// Usage: node check.mjs <empty work folder> [light|dark]
import { spawn } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';

const [work, scheme = 'light'] = process.argv.slice(2);
const URL_ = 'http://127.0.0.1:12400/pipeline/';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const edge = spawn(EDGE, ['--headless=new', '--remote-debugging-port=12402', `--user-data-dir=${work}/edge-${scheme}`,
  '--window-size=1500,800', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
let page;
for (let i = 0; i < 100 && !page; i++) {
  await sleep(100);
  page = await fetch('http://127.0.0.1:12402/json').then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => 0);
}
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0;
const pending = new Map();
const problems = [];
ws.addEventListener('message', ({ data }) => {
  const m = JSON.parse(data);
  if (m.id) return pending.get(m.id)(m);
  if (m.method === 'Log.entryAdded' && m.params.entry.level !== 'verbose') problems.push(`${m.params.entry.text} ${m.params.entry.url ?? ''}`);
  if (m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description);
  if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) {
    problems.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
  }
});
const send = (method, params = {}) => new Promise((resolve, reject) => {
  pending.set(++id, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)));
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
const panel = () => js(`document.querySelector('app-details h2')?.firstChild.textContent ?? ''`);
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
const open = async () => { await send('Page.navigate', { url: 'about:blank' }); await send('Page.navigate', { url: URL_ }); await sleep(2000); };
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
  report('line click: hint, no panel', [await tip(), await panel()]);

  await click(...await box('[data-node="loki.write.default"] .foot'));
  report('tile click: panel', [await panel(), await text('.details .where'), await count('.details .term')]);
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
  report('Enter on a line: hint, no panel', [await tip(), await panel()]);
  await key('Escape', 27);
  report('Escape', (await tip()) || 'closed');
  await arrow('Home');
  await key('Enter', 13, '\r');
  report('Enter on a tile', await panel());
  const was = JSON.stringify(await rects());
  const lines = await count('.line');
  for (const [k, n, t] of [['c', 67, 'c'], ['Enter', 13, '\r'], [' ', 32, ' '], ['ArrowDown', 40], [' ', 32, ' '], ['Delete', 46]]) await key(k, n, t);
  report('C, Space, Delete change nothing', [JSON.stringify(await rects()) === was, (await count('.line')) === lines]);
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
  report('drag from a port connects nothing', (await count('.line')) === links);
  // A drag that starts on a tile must not open it.
  const d = await box('[data-node="loki.write.default"] .foot');
  await move(...d);
  await mouse('mousePressed', ...d, { buttons: 1, clickCount: 1 });
  await move(d[0] + 80, d[1] + 30, 1);
  await mouse('mouseReleased', d[0] + 80, d[1] + 30, { clickCount: 1 });
  await sleep(300);
  report('drag on a tile: panel', (await panel()) || 'closed');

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
  report('tap on a line', await tip());
  await tap(...await box('[data-node="loki.process.push"] .badge'));
  report('tap on a tile: panel', await panel());
  await shot(`phone-panel-${scheme}`);

  report('CSP violations', await js('csp'));
  report('style elements with a nonce', await js(`[...document.querySelectorAll('style')].map((s) => !!s.nonce)`));
  report('console', problems);
} finally {
  rmSync(`${work}/config/30-extra.alloy`, { force: true });
  await send('Browser.close').catch(() => {});
  edge.kill();
}
