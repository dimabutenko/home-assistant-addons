// View A of the debugger (task 67) in headless Edge over the DevTools protocol, against a patched Alloy. Run by run.sh.
// Usage: node check.mjs <work folder> <light|dark>. The lines are made up.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const [work, scheme = 'light'] = process.argv.slice(2);
const URL_ = 'http://127.0.0.1:12430/pipeline/';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const edge = spawn(EDGE, ['--headless=new', '--remote-debugging-port=12436', `--user-data-dir=${work}/edge-${scheme}`,
  '--window-size=1500,800', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
let page;
for (let i = 0; i < 100 && !page; i++) {
  await sleep(100);
  page = await fetch('http://127.0.0.1:12436/json').then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => 0);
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

const shot = async (name) => writeFileSync(`${work}/${name}.png`, Buffer.from((await send('Page.captureScreenshot')).data, 'base64'));
const report = (name, value) => console.log(`${name}: ${typeof value === 'string' ? value.replace(/\n/g, ' | ') : JSON.stringify(value)}`);
const all = (selector) => js(`[...document.querySelectorAll(${JSON.stringify(selector)})].map((e) => e.innerText.replace(/\\s+/g, ' ').trim())`);
const count = (selector) => js(`document.querySelectorAll(${JSON.stringify(selector)}).length`);
const text = (selector) => js(`document.querySelector(${JSON.stringify(selector)})?.innerText.replace(/\\s+/g, ' ').trim() ?? ''`);
const type = async (selector, value) => {
  await js(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); e.value = ${JSON.stringify(value)};
    e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(150);
};

const open = async (hash = '#/debug/loki.process.journal') => {
  await send('Page.navigate', { url: 'about:blank' });
  await js('location.href');
  await send('Page.navigate', { url: URL_ + hash });
  await sleep(2000);
};
const act = async (selector) => {
  if (!await count(selector)) return report('NO ELEMENT', selector);
  await js(`document.querySelector(${JSON.stringify(selector)}).click()`);
  await sleep(400);
};
const size = (width, height, mobile = false) =>
  send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });

/** Made-up lines into the made-up source. */
const push = async (container, lines) => {
  const now = BigInt(Date.now()) * 1000000n;
  const res = await fetch('http://127.0.0.1:12439/loki/api/v1/push', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ streams: [{ stream: { container_name: container }, values: lines.map((l, i) => [String(now + BigInt(i)), l]) }] }),
  });
  if (!res.ok) report('PUSH FAILED', res.status);
  await sleep(100);
};
const lines = () => all('.line-row button');
const pickLine = async (part) => {
  const found = await js(`(() => { const e = [...document.querySelectorAll('.line-row button')]
    .find((b) => b.innerText.includes(${JSON.stringify(part)})); e?.click(); return !!e; })()`);
  if (!found) report('NO LINE', part);
  await sleep(500);
};
const checkLine = async (part) => {
  await js(`[...document.querySelectorAll('.line-row')].find((r) => r.innerText.includes(${JSON.stringify(part)}))
    ?.querySelector('input').click()`);
  await sleep(500);
};
const cards = () => all('.flow-card, .flow-frame');
const card = (path) => `[data-node="${path}"]`;
const current = () => text('.flow-card.current, .flow-frame.current');
const panelsText = () => all('.debug-panels .io, .debug-panels > .note');
const faded = () => js(`[...document.querySelectorAll('.flow-card.faded, .flow-frame.faded')].map((e) => e.dataset.node)`);
const reached = () => js(`document.querySelectorAll('.step-line.reached').length + ' of ' + document.querySelectorAll('.step-line').length`);
const inView = () => js(`(() => { const v = document.querySelector('f-flow').getBoundingClientRect();
  const c = document.querySelector('.flow-card.current, .flow-frame.current').getBoundingClientRect();
  return c.left >= v.left && c.right <= v.right && c.top >= v.top && c.bottom <= v.bottom; })()`);
const rect = (path) => js(`(() => { const r = document.querySelector('[data-node="${path}"]').getBoundingClientRect();
  return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; })()`);
// A card may be outside of the view: Enter on it instead of a click at its place.
const press = async (path) => {
  await js(`document.querySelector('${card(path)}').focus()`);
  await key('Enter', 13, '\r');
  await sleep(300);
};
const view = async (name) => {
  await js(`[...document.querySelectorAll('.debug-view button')].find((b) => b.innerText.trim() === ${JSON.stringify(name)}).click()`);
  await sleep(1200);
};

try {
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.csp = []; addEventListener('securitypolicyviolation', (e) => csp.push(e.violatedDirective + ' ' + e.blockedURI))`,
  });
  await size(1500, 900);

  await open();
  report('1 flow is the default', [await count('app-debug-flow'), await count('.debug-tree')]);
  report('1 cards without lines', await cards());
  report('1 input at the left', await rect('0'));
  await shot(`empty-${scheme}`);

  await act('.debug-bar .record'); await sleep(900);
  await push('web', ['login user=bob password=hunter2 ok']);
  await push('noisy', ['noise 1']);
  await push('app_cam', ['GET /healthcheck 200']);
  await push('app_cam', ['frame stored']);
  await push('app_router', ['[1] E boom', ' at trace line', '[2] I fine']);
  await sleep(10000);

  await pickLine('login user');
  report('2 cards', await cards());
  report('2 at input', await panelsText());
  report('2 path, faded', [await reached(), await faded()]);
  await act('.debug-bar .next-change');
  report('3 next change', [await current(), await panelsText(), await all('.debug-panels mark')]);
  await shot(`changed-${scheme}`);
  await key('ArrowRight', 39);
  report('3 Right', await current());
  const [cx, cy, cw] = await rect('1');
  await click(cx + cw / 2, cy + 30);
  report('3 click', await current());
  await js(`document.querySelector('${card('3')}').focus()`);
  await key('Enter', 13, '\r');
  report('3 Enter', await current());
  await key('Home', 36);
  report('3 Home', await current());

  await press('3');
  await view('Stepper');
  report('4 stepper keeps the place', [await text('.debug-tree .pick.current'), await count('app-debug-flow')]);
  await key('ArrowRight', 39);
  await view('Flow');
  report('4 flow keeps the place', [await current(), await inView()]);
  await view('Stepper');
  await open();
  report('4 the choice is kept', await count('.debug-tree'));
  await view('Flow');
  await pickLine('login user');
  await key('ArrowRight', 39);
  await key('ArrowLeft', 37);
  report('4 arrows after the toggle', [await count('app-debug-flow'), await current()]);

  await pickLine('frame stored');
  report('5 match open', [await count('.flow-frame'), await cards()]);
  await press('5.3');
  report('5 inner stage', [await current(), await panelsText()]);
  await shot(`frame-${scheme}`);
  await act('.flow-frame .arrow[aria-label="Inner stages of 5"]');
  report('5 closed by the arrow', [await count('.flow-frame'), await current()]);
  await act('.flow-card .arrow[aria-label="Inner stages of 5"]');
  report('5 opened again', await count('.flow-frame'));

  await pickLine('healthcheck');
  await press('5.1');
  report('6 dropped', [await current(), await panelsText(), await reached(), await faded()]);
  await shot(`dropped-${scheme}`);

  await checkLine('frame stored');
  await checkLine('login user');
  report('7 several lines', [await cards(), await count('.debug-panels .io')]);
  await shot(`several-${scheme}`);

  const [x, y] = await rect('0');
  await move(x + 20, y - 40);
  await mouse('mousePressed', x + 20, y - 40, { clickCount: 1 });
  await move(x - 280, y - 40, 1);
  await mouse('mouseReleased', x - 280, y - 40, { clickCount: 1 });
  await sleep(1500);
  report('8 a dragged view stays across a poll (left of input)', (await rect('0'))[0]);
  await act('app-debug-flow .zoom-out');
  await act('app-debug-flow .fit');
  await sleep(600);
  report('8 fit: input, output', [await rect('0'), await rect('out')]);

  await act('.debug-bar .stop');
  await act('.debug-component mat-select');
  await js(`[...document.querySelectorAll('mat-option')].find((o) => o.innerText.trim() === 'loki.process.long').click()`);
  await sleep(1500);
  report('9 component', await js('location.hash'));
  await act('.debug-bar .record'); await sleep(900);
  await push('web', ['a secret line']);
  await sleep(8000);
  report('9 state', [await text('.debug-state'), await text('.banner'), await lines()]);
  await pickLine('a secret line');
  report('9 long chain: cards, frames, input', [await count('.flow-card'), await count('.flow-frame'), await rect('0')]);
  await js('document.activeElement.blur()');
  await act('.debug-bar .next-change');
  for (let i = 0; i < 12; i++) await key('ArrowRight', 39);
  report('9 after 12 steps: current in view', [await current(), await inView()]);
  await act('.debug-bar .next-change');
  report('9 next change far away', [await current(), await inView(), await panelsText()]);
  await shot(`long-${scheme}`);
  await key('Home', 36);
  await sleep(300);
  report('9 Home', [await current(), await inView()]);
  await act('app-debug-flow .fit');
  await sleep(600);
  await shot(`long-fit-${scheme}`);
  report('9 before stop', [await text('.debug-state'), await all('.debug-bar button')]);
  await act('.debug-bar .stop');
  // Back to the first component, with a recording of it, for the phone.
  await open();
  await act('.debug-bar .record'); await sleep(900);
  await push('web', ['login user=bob password=hunter2 ok']);
  await sleep(8000);
  await act('.debug-bar .stop');

  await size(390, 800, true);
  await open();
  await pickLine('login user');
  await act('.debug-bar .next-change');
  await sleep(500);
  report('10 390 px: overflow, order (tops of list, canvas, panels)', await js(`[document.documentElement.scrollWidth > innerWidth,
    ...['.debug-lines', 'app-debug-flow', '.debug-panels'].map((s) => Math.round(document.querySelector(s).getBoundingClientRect().top))]`));
  report('10 390 px: top to bottom, current in view', [await rect('0'), await rect('1'), await inView()]);
  report('10 390 px: component name cut', await js(`(() => { const e = document.querySelector('.debug-component .mat-mdc-select-value-text');
    return [e.scrollWidth > e.clientWidth, e.innerText]; })()`));
  await shot(`phone-${scheme}`);
  await js(`document.querySelector('.debug-panels').scrollIntoView()`);
  await sleep(400);
  await shot(`phone-panels-${scheme}`);
  report('csp violations', await js('csp'));
} catch (e) {
  report('FAILED', e.stack);
} finally {
  report('console', problems);
  ws.close();
  edge.kill();
}
