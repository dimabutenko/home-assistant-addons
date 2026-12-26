// Drives the page in headless Edge over the DevTools protocol. Needs serve.sh with the sample config.
// Usage: node check.mjs <empty work folder> [light|dark]
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const [work, scheme = 'light'] = process.argv.slice(2);
const URL_ = 'http://127.0.0.1:12393/pipeline/';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const edge = spawn(EDGE, ['--headless=new', '--remote-debugging-port=12395', `--user-data-dir=${work}/edge-${scheme}`,
  '--window-size=1500,800', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
let page;
for (let i = 0; i < 100 && !page; i++) {
  await sleep(100);
  page = await fetch('http://127.0.0.1:12395/json').then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => 0);
}
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0;
const pending = new Map();
const problems = [];
ws.addEventListener('message', ({ data }) => {
  const m = JSON.parse(data);
  if (m.id) return pending.get(m.id)(m);
  if (m.method === 'Log.entryAdded' && m.params.entry.level !== 'verbose') problems.push(m.params.entry.text);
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
const log = () => js(`document.querySelector('.log').textContent`);
const rects = () => js(`[...document.querySelectorAll('[data-node]')].map((n) => { const r = n.getBoundingClientRect();
  return { id: n.dataset.node, x: r.x, y: r.y, r: r.right, b: r.bottom }; })`);
const shot = async (name) => writeFileSync(`${work}/${name}.png`, Buffer.from((await send('Page.captureScreenshot')).data, 'base64'));
const report = (name, value) => console.log(`${name}: ${typeof value === 'string' ? value.replace(/\n/g, ' | ') : JSON.stringify(value)}`);

try {
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.csp = []; addEventListener('securitypolicyviolation', (e) => csp.push(e.violatedDirective + ' ' + e.blockedURI))`,
  });
  await send('Page.navigate', { url: URL_ });
  await sleep(2000);
  await shot(`first-${scheme}`);

  const nodes = await rects();
  const view = await js('({ w: innerWidth, h: innerHeight })');
  report('tiles, lines', [nodes.length, await js(`document.querySelectorAll('.line').length`)]);
  report('dashed lines', await js(`[...document.querySelectorAll('.line.config .f-connection-path')].map((p) => getComputedStyle(p).strokeDasharray)`));
  report('fit view: all tiles inside', nodes.every((n) => n.x >= 0 && n.y >= 0 && n.r <= view.w && n.b <= view.h));
  const x = (name) => nodes.find((n) => n.id === name).x;
  report('left to right', x('loki.source.api.push') < x('loki.process.push') && x('loki.process.push') < x('loki.write.default'));

  await move(...Object.values(await centre('[data-node="loki.process.push"]')));
  report('tile hover', await tip());
  await move(5, 100);
  report('tile hover left', (await tip()) || 'closed');

  const line = 'loki.source.api.push>loki.process.push:forward_to';
  let p = await onLine(line);
  await move(p.x, p.y);
  report('line hover', await tip());
  await click(p.x, p.y);
  report('line click', await log());
  await click((await centre('[data-node="loki.write.default"]')).x, (await centre('[data-node="loki.write.default"]')).y);
  report('tile click', await log());

  // Keyboard: Tab goes over the tiles, then the lines.
  await send('Page.navigate', { url: URL_ });
  await sleep(1500);
  const focused = () => js(`(() => { const e = document.getElementById(document.querySelector('f-flow').getAttribute('aria-activedescendant'));
    return e?.dataset.node ?? e?.dataset.line ?? document.activeElement.tagName; })()`);
  const arrow = async (name, ctrl) => {
    const code = { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Home: 36 }[name];
    for (const type of ['keyDown', 'keyUp']) {
      await send('Input.dispatchKeyEvent', { type, key: name, windowsVirtualKeyCode: code, modifiers: ctrl ? 2 : 0 });
    }
    await sleep(200);
  };
  await key('Tab', 9);
  report('first Tab', [await focused(), await tip()]);
  await arrow('Home');
  report('Home: a tile', [await focused(), await tip()]);
  await key('Enter', 13, '\r');
  report('Enter on a tile', await log());
  const at0 = JSON.stringify(await rects());
  for (const [k, n, t] of [[' ', 32, ' '], ['ArrowDown', 40], [' ', 32, ' ']]) await key(k, n, t);
  report('Space, arrow, Space: tile stays', JSON.stringify(await rects()) === at0);
  await arrow('Home');
  await arrow('ArrowLeft', true);
  report('Ctrl+Left: a line', [await focused(), await tip(), await js(`document.getElementById(document.querySelector('f-flow').getAttribute('aria-activedescendant')).ariaLabel`)]);
  await shot(`focus-line-${scheme}`);
  await key('Enter', 13, '\r');
  report('Enter on a line', await log());
  const before = await focused();
  const lines = await js(`document.querySelector('.rate').textContent`);
  const place = JSON.stringify(await rects());
  await sleep(5500);
  report('counters change, focus and layout stay', [lines, await js(`document.querySelector('.rate').textContent`), (await focused()) === before, JSON.stringify(await rects()) === place]);
  await key('Escape', 27);
  report('Escape', (await tip()) || 'closed');

  // Connecting from the keyboard: walk to the unconnected processor, C, arrows, Enter.
  await arrow('Home');
  const walk = ['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'ArrowRight'];
  const visited = new Set();
  for (let i = 0; i < 60 && (await focused()) !== 'loki.process.spare'; i++) {
    await arrow(walk[Math.floor(i / 4) % walk.length]);
    visited.add(await focused());
  }
  report('arrows visited', [...visited]);
  const count = () => js(`document.querySelectorAll('.line').length`);
  const was = [await focused(), await count()];
  await key('c', 67, 'c');
  await key('Enter', 13, '\r');
  await sleep(300);
  report('keyboard connect', [...was, await count(), await log()]);

  // Pan and zoom.
  await send('Page.navigate', { url: URL_ });
  await sleep(1500);
  const at = async () => (await rects())[0];
  const start = await at();
  await move(1400, 80);
  await mouse('mousePressed', 1400, 80, { buttons: 1, clickCount: 1 });
  await move(1350, 120, 1);
  await mouse('mouseReleased', 1350, 120, { clickCount: 1 });
  await sleep(200);
  const panned = await at();
  report('pan by drag', [Math.round(panned.x - start.x), Math.round(panned.y - start.y)]);
  await mouse('mouseWheel', 700, 400, { deltaX: 0, deltaY: -240 });
  await sleep(500);
  const zoomed = await at();
  report('wheel zoom: width', [Math.round(panned.r - panned.x), Math.round(zoomed.r - zoomed.x)]);
  const button = await centre('.legend button');
  await click(button.x, button.y);
  await sleep(500);
  report('Fit view button: width', Math.round((await at()).r - (await at()).x));

  // Connecting by drag.
  const port = (node, type) => centre(`[data-node="${node}"] .port.${type}`);
  const drag = async (from, to) => {
    const a = await port(from, 'out');
    const b = await port(to, 'in');
    await move(a.x, a.y);
    await mouse('mousePressed', a.x, a.y, { buttons: 1, clickCount: 1 });
    await move((a.x + b.x) / 2, (a.y + b.y) / 2, 1);
    await move(b.x, b.y, 1);
    const state = await js(`document.querySelector('[data-node="${to}"] .port.in').classList.contains('f-connector-connectable') ? 'valid' : 'invalid'`);
    await mouse('mouseReleased', b.x, b.y, { clickCount: 1 });
    await sleep(300);
    return [state, await log(), await js(`document.querySelectorAll('.line').length`)];
  };
  report('drag, invalid pair', await drag('loki.source.journal.host', 'loki.source.api.push'));
  report('drag, valid pair', await drag('loki.process.spare', 'loki.write.default'));
  await shot(`connected-${scheme}`);

  report('CSP violations', await js('csp'));
  report('style elements with a nonce', await js(`[...document.querySelectorAll('style')].map((s) => !!s.nonce)`));
  report('console', problems);
} finally {
  await send('Browser.close').catch(() => {});
  edge.kill();
}
