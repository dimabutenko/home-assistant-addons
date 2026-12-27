// The path of a line in view A of the debugger (task 75) in headless Edge over the DevTools protocol, against a patched Alloy. Run by run.sh.
// Usage: node check.mjs <work folder> <light|dark>. The lines are made up.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { connect } from 'node:net';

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
const current = () => text('.flow-card.current, .flow-frame.current');
const panelsText = () => all('.debug-rule, .debug-panels .io, .debug-panels > .note');
const state = () => js(`(() => { const ids = (s) => [...document.querySelectorAll(s)].map((e) => e.dataset.node);
  return { faded: ids('.flow-card.faded, .flow-frame.faded').filter((id) => !/^([0-9]|out)/.test(id)),
    reached: document.querySelectorAll('.step-line.reached').length + ' of ' + document.querySelectorAll('.step-line').length }; })()`);
const inView = () => js(`(() => { const v = document.querySelector('f-flow').getBoundingClientRect();
  const c = document.querySelector('.flow-card.current, .flow-frame.current').getBoundingClientRect();
  return c.left >= v.left && c.right <= v.right && c.top >= v.top && c.bottom <= v.bottom; })()`);
// A card may be outside of the view: Enter on it instead of a click at its place.
const press = async (id) => {
  if (!await count(`[data-node="${id}"]`)) return report('NO CARD', id);
  await js(`document.querySelector('[data-node="${id}"]').focus()`);
  await key('Enter', 13, '\r');
  await sleep(300);
};
const view = async (name) => {
  await js(`[...document.querySelectorAll('.debug-view button')].find((b) => b.innerText.trim() === ${JSON.stringify(name)}).click()`);
  await sleep(1200);
};
/** One made-up syslog message on its own connection: the last one of a connection comes out at its close. */
const syslog = async (app, message) => {
  await new Promise((resolve, reject) => {
    const socket = connect(12440, '127.0.0.1', () => socket.end(`<13>1 ${new Date().toISOString()} box ${app} - - - ${message}\n`));
    socket.on('close', resolve);
    socket.on('error', reject);
  });
  await sleep(100);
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
  report('1 before a recording: no path', [await count('[data-node="source"]'), await count('.flow-card')]);

  await act('.debug-bar .record'); await sleep(2500);
  report('2 two sources, no line: the source only', [await count('[data-node="source"]'), await count('.flow-frame.rules'), await text('[data-node="source"]')]);
  await push('app_cam', ['login password=hunter2 ok']);
  await push('noisy', ['noise 1']);
  await syslog('router', 'link up');
  await syslog('chatty', 'still here');
  await sleep(7500);

  await pickLine('login');
  const all_ = await cards();
  report('3 cards of the api line', [all_.length, ...all_.slice(0, 7), '...', ...all_.slice(-3)]);
  report('3 path', await state());
  await act('.debug-bar .first');
  report('3 First', [await current(), await panelsText(), await inView()]);
  await shot(`source-${scheme}`);
  await key('ArrowRight', 39);
  report('3 Right', [await current(), await panelsText()]);
  await act('.debug-bar .next-change');
  report('3 Next change', [await current(), await panelsText(), await inView()]);
  await shot(`rule-${scheme}`);
  await press('loki.relabel.site#18');
  report('3 the last rule', [await current(), await inView()]);
  await act('.debug-bar .step');
  report('3 Step goes to the input', await current());
  await act('.debug-bar .back');
  report('3 Back', await current());
  await press('50');
  report('3 the last stage', [await current(), await inView()]);
  await act('.debug-bar .first');
  report('3 First again', [await current(), await inView()]);
  await act('.fit');
  await sleep(500);
  await shot(`fit-${scheme}`);

  await open();
  await pickLine('noise 1');
  await press('loki.source.api.push#1');
  report('4 dropped by a rule', [await current(), await panelsText(), await state()]);
  await shot(`dropped-${scheme}`);

  await pickLine('still here');
  await press('loki.source.syslog.net#2');
  report('5 syslog ignores the drop', [await current(), await panelsText(), await state(), await count('.flow-frame.rules')]);
  await shot(`syslog-${scheme}`);

  await pickLine('login');
  report('6 another source: its chain, the input', [await count('.flow-frame.rules'), await current()]);
  await checkLine('noise 1');
  await press('loki.source.api.push#1');
  report('6 several lines', [await current(), await text('[data-node="source"]'), await count('.debug-panels .io')]);
  await shot(`several-${scheme}`);

  await pickLine('login');
  await press('loki.source.api.push#2');
  await view('Stepper');
  report('7 stepper keeps the place', await text('.debug-tree .pick.current'));
  await view('Flow');
  report('7 flow keeps the place', [await current(), await inView()]);
  await act('.debug-rule .open-editor');
  await sleep(1500);
  report('7 editor of the rule', [await js('location.hash'), await text('.rules .pick.selected')]);

  await open();
  await size(390, 800, true);
  await sleep(1200);
  await pickLine('login');
  await act('.debug-bar .first');
  await sleep(500);
  report('8 390 px: overflow, source in view', [await js(`[document.documentElement.scrollWidth > innerWidth,
    document.querySelector('.debug-body').scrollWidth > document.querySelector('.debug-body').clientWidth]`), await inView()]);
  await js(`document.querySelector('app-debug-flow').scrollIntoView()`);
  await sleep(400);
  await shot(`phone-${scheme}`);
  await press('loki.relabel.site#1');
  report('8 390 px: a rule in view', [await current(), await inView()]);
  await shot(`phone-rule-${scheme}`);
  await js(`document.querySelector('.debug-rule').scrollIntoView()`);
  await sleep(400);
  await shot(`phone-panels-${scheme}`);
  await act('.debug-bar .stop');
  report('csp violations', await js('csp'));
} catch (e) {
  report('FAILED', e.stack);
} finally {
  report('console', problems);
  ws.close();
  edge.kill();
}
