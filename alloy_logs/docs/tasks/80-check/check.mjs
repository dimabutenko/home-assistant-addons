// Add a place of a reusable block and edit its values (task 80) in headless Edge over the DevTools protocol. Run by run.sh.
// Usage: node check.mjs <work folder> <light|dark>. The lines are made up.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';


const [work, scheme = 'light'] = process.argv.slice(2);
const URL_ = 'http://127.0.0.1:12430/pipeline/';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const edge = spawn(EDGE, ['--headless=new', '--remote-debugging-port=12447', `--user-data-dir=${work}/edge-${scheme}`,
  '--window-size=1500,800', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
let page;
for (let i = 0; i < 100 && !page; i++) {
  await sleep(100);
  page = await fetch('http://127.0.0.1:12447/json').then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => 0);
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

let visit = 0;
const open = async () => {
  await send('Page.navigate', { url: `${URL_}?n=${++visit}#/process/loki.process.journal` });
  await sleep(2500);
};
const act = async (selector, nth = 0) => {
  const found = await js(`(() => { const e = document.querySelectorAll(${JSON.stringify(selector)})[${nth}]; e?.click(); return !!e; })()`);
  if (!found) report('NO ELEMENT', `${selector} ${nth}`);
  await sleep(600);
};
const press = async (selector, label) => {
  const found = await js(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(selector)})]
    .find((b) => b.innerText.trim().includes(${JSON.stringify(label)}) && !b.disabled); e?.click(); return !!e; })()`);
  if (!found) report('NO BUTTON', label);
  await sleep(700);
};
const size = (width, height, mobile = false) =>
  send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
const rows = () => all('.stages li');
const diff = () => js(`[...document.querySelectorAll('.diff .add, .diff .del')].map((e) => e.className[0] + e.textContent.slice(1).trimEnd())`);

try {
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.csp = []; addEventListener('securitypolicyviolation', (e) => csp.push(e.violatedDirective + ' ' + e.blockedURI))`,
  });
  const field = (name) => `app-side app-field[data-field="${name}"]`;
  const fill = (name, value) => type(`${field(name)} input, ${field(name)} textarea`, value);
  const toggle = (name) => act(`${field(name)} button[role="switch"]`);
  const save = async () => {
    await press('.actions .save', 'Save');
    await sleep(2500);
    report('saved', [await text('.banner.saved'), await text('app-side .failure')]);
  };
  const file = () => fetch(URL_ + 'api/pipeline').then((r) => r.json()).then((p) => p.files[0].source);

  await size(1500, 900);
  await open();
  await act('.add-stage');
  await act('.stage-type');
  report('1 types', (await all('mat-optgroup .mat-mdc-optgroup-label')));
  await press('mat-option', 'App log');
  report('1 fields', await all('app-side app-field'));
  report('1 Add is off without a required value', await js(`document.querySelector('app-side .apply').disabled`));
  await fill('containers', '{container_name="app_media"}');
  await fill('max_lines', '32');
  await fill('level', 'error');
  await shot(`add-${scheme}`);
  await act(`${field('containers')} .edit-regex`);
  report('1 selector window', await count('mat-dialog-container app-selector-editor'));
  await shot(`selector-${scheme}`);
  await key('Escape', 27);
  await sleep(600);
  await press('app-side .apply', 'Add');
  report('2 rows', await rows());
  await press('.review-pending', 'Review');
  report('2 diff', await diff());
  await save();

  await open();
  await act('.stage.block .pick', 0);
  report('3 fields', await all('app-side app-field'));
  await shot(`form-${scheme}`);
  await act(`${field('first')} .edit-regex`);
  report('3 regex window', await count('mat-dialog-container app-regex-editor'));
  await key('Escape', 27);
  await sleep(600);
  await fill('first', '^\\d{4}-');
  await fill('level', 'info');
  await fill('max_lines', '');
  await toggle('mask');
  report('3 Detach buttons with unsaved input', await count('app-side .detach'));
  await press('app-side button', 'Review');
  report('3 diff', await diff());
  await save();

  await open();
  await act('.stage.block .arrow');
  report('4 the switch is on', await rows());
  await act('.stage.block .pick', 0);
  await toggle('mask');
  await press('app-side button', 'Review');
  report('4 off: diff', await diff());
  await save();
  await open();
  await act('.stage.block .arrow');
  report('4 the switch is off', await rows());
  await act('.stage.block .pick', 0);
  await toggle('mask');
  await press('app-side button', 'Review');
  report('4 on again: diff', await diff());
  await save();
  report('file', await file());

  await size(390, 800, true);
  await open();
  await act('.stage.block .pick', 0);
  report('5 390 px: overflow', await js(`[document.documentElement.scrollWidth > innerWidth,
    [...document.querySelectorAll('app-side app-field')].some((e) => e.getBoundingClientRect().right > innerWidth)]`));
  await shot(`phone-${scheme}`);
  report('csp violations', await js('csp'));
} catch (e) {
  report('FAILED', e.stack);
} finally {
  report('console', problems);
  ws.close();
  edge.kill();
}
