// Drives the matching of the block editor in headless Edge over the DevTools protocol. Run by run.sh.
// Usage: node check.mjs <work folder> <light|dark>.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const [work, scheme = 'light'] = process.argv.slice(2);
const URL_ = 'http://127.0.0.1:12430/pipeline/';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const edge = spawn(EDGE, ['--headless=new', '--remote-debugging-port=12435', `--user-data-dir=${work}/edge-${scheme}`,
  '--window-size=1500,800', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
let page;
for (let i = 0; i < 100 && !page; i++) {
  await sleep(100);
  page = await fetch('http://127.0.0.1:12435/json').then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => 0);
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

const centre = (selector) => js(`(() => { const e = document.querySelector(${JSON.stringify(selector)});
  e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
const tapOn = async (selector) => { const p = await centre(selector); await click(p.x, p.y); };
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
const valueOf = (selector) => js(`document.querySelector(${JSON.stringify(selector)})?.value ?? ''`);
const open = async (hash = '#/process/loki.process.journal') => {
  await send('Page.navigate', { url: 'about:blank' });
  await js('location.href');
  await send('Page.navigate', { url: URL_ + hash });
  await sleep(2000);
};
/** Clicks the element as a mouse does. */
const act = async (selector) => {
  if (!await count(selector)) return report('NO ELEMENT', selector);
  await js(`document.querySelector(${JSON.stringify(selector)}).click()`);
  await sleep(350);
};
const byText = async (selector, label) => {
  const found = await js(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(selector)})]
    .find((b) => b.innerText.trim().startsWith(${JSON.stringify(label)})); e?.click(); return !!e; })()`);
  if (!found) report('NO ELEMENT', `${selector} ${label}`);
  await sleep(350);
};
const stage = async (n) => { await js(`document.querySelectorAll('.row .pick')[${n}].click()`); await sleep(400); };

const D = 'app-regex-editor';
const M = `${D} app-match-lines`;
const field = '.details [data-field="expression"]';
const insert = async (value) => { await send('Input.insertText', { text: value }); await sleep(150); };
const size = (width, height, mobile = false) =>
  send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
const rows = () => js(`[...document.querySelectorAll('${M} li')].map((li) => [li.querySelector('.mark').innerText.trim(),
  [...li.querySelectorAll('.line > *')].map((e) => e.tagName === 'MARK' ? (e.classList.contains('captured') ? '{' : '[')
    + e.textContent + (e.classList.contains('captured') ? '}' : ']') : e.textContent).join(''),
  [...li.querySelectorAll('.value')].map((v) => v.textContent.trim()).join('; ')].join(' '))`);
/** Scrolls the content of the window to the matching. */
const down = async () => { await js(`(document.querySelector('${M} ul') ?? document.querySelector('${M} .pasted'))?.scrollIntoView({ block: 'end' })`); await sleep(300); };

// The open streams of live debugging, by request id.
const streams = new Set();
ws.addEventListener('message', ({ data }) => {
  const m = JSON.parse(data);
  if (m.method === 'Network.requestWillBeSent' && m.params.request.url.includes('/web/debug/')) streams.add(m.params.requestId);
  if (['Network.loadingFinished', 'Network.loadingFailed'].includes(m.method)) streams.delete(m.params.requestId);
});

const LINES = ['made-up: я😀 ошибка 7 в модуле', 'made-up: ERROR Timeout after 3 s', 'made-up: all is well'];
const push = () => fetch('http://127.0.0.1:12439/loki/api/v1/push', { method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ streams: [{ stream: { job: 'made-up' }, values: LINES.map((l, i) => [`${Date.now()}00000${i}`, l]) }] }) })
  .then((r) => { if (!r.ok) report('PUSH', r.status); }).catch((e) => report('PUSH', e.message));
let pushing;

try {
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  await send('Network.enable');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.csp = []; addEventListener('securitypolicyviolation', (e) => csp.push(e.violatedDirective + ' ' + e.blockedURI))`,
  });
  await size(1500, 900);
  await open();
  await stage(0);
  await act(`${field} .edit-regex`);
  report('1 opened: rows, streams, note', [await count(`${M} li`), streams.size, await text(`${M} .note.source`)]);
  await act(`${M} .from-log`);
  await sleep(1000);
  report('2 waiting', [await text(`${M} .state`), await text(`${M} .from-log`), streams.size]);
  pushing = setInterval(push, 1500);
  await sleep(3500);
  clearInterval(pushing);
  await sleep(1000);
  report('3 lines arrive: count, state', [await text(`${M} .count`), await text(`${M} .state`)]);
  report('3 rows', (await rows()).slice(0, 3));
  await act(`${M} .from-log`);
  report('4 stopped: button, streams, rows kept', [await text(`${M} .from-log`), streams.size, await count(`${M} li`)]);
  await down();
  await shot(`live-${scheme}`);

  await type(`${D} .result`, '(ошибка');
  await sleep(500);
  report('5 compile error', [await text(`${M} .compile`), await count(`${M} li`)]);
  await js(`document.querySelector('${D} .result').scrollIntoView()`);
  await shot(`error-${scheme}`);
  await type(`${D} .result`, 'модуле$');
  await sleep(500);
  report('5 edited: count', await text(`${M} .count`));
  await act(`${D} .cancel`);

  await act(`${field} .edit-regex`);
  await act(`${M} .from-log`);
  await sleep(500);
  report('6 reading again: streams', streams.size);
  await act(`${D} .cancel`);
  await sleep(500);
  report('6 window closed: windows, streams', [await count(D), streams.size]);

  await stage(1);
  await act(`${field} .edit-regex`);
  report('7 source: note, From the log', [await text(`${M} .note.source`), await count(`${M} .from-log`)]);
  await type(`${M} .pasted`, 'debug\ninfo\n\ntrace');
  await sleep(500);
  report('7 values', [await text(`${M} .count`), await rows()]);
  await down();
  await shot(`source-${scheme}`);
  await type(`${M} .pasted`, Array.from({ length: 205 }, (_, i) => `made-up ${i}`).join('\n'));
  await sleep(700);
  report('7 too many', [await count(`${M} li`), await all(`${M} .note`)]);
  await act(`${D} .cancel`);

  await open('#/rules/loki.relabel.journal');
  await act('.rules .pick');
  await act('.details [data-field="regex"] .edit-regex');
  report('8 rule: note, From the log', [await text(`${M} .note.source`), await count(`${M} .from-log`)]);
  await type(`${M} .pasted`, '10.0.0.7\n10.0.0.7 and more\n110.0.0.7');
  await sleep(500);
  report('8 whole value', [await text(`${M} .count`), await rows()]);
  await down();
  await shot(`rule-${scheme}`);
  await act(`${D} .cancel`);

  await size(390, 800, true);
  await open();
  await stage(0);
  await act(`${field} .edit-regex`);
  await type(`${M} .pasted`, `${LINES.join('\n')}\n${'x'.repeat(200)}`);
  await sleep(500);
  await down();
  report('9 390 px: page overflow, window overflow', await js(`[document.documentElement.scrollWidth > innerWidth,
    [...document.querySelectorAll('.mat-mdc-dialog-surface, mat-dialog-content')].some((e) => e.scrollWidth > e.clientWidth)]`));
  await shot(`phone-${scheme}`);
  report('csp violations', await js('csp'));
} catch (e) {
  report('FAILED', e.stack);
} finally {
  clearInterval(pushing);
  report('console', problems);
  ws.close();
  edge.kill();
}
