// Cards of reusable blocks in the stage list (task 79) in headless Edge over the DevTools protocol. Run by run.sh.
// Usage: node check.mjs <work folder> <light|dark>. The lines are made up.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';


const [work, scheme = 'light'] = process.argv.slice(2);
const URL_ = 'http://127.0.0.1:12430/pipeline/';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const edge = spawn(EDGE, ['--headless=new', '--remote-debugging-port=12446', `--user-data-dir=${work}/edge-${scheme}`,
  '--window-size=1500,800', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
let page;
for (let i = 0; i < 100 && !page; i++) {
  await sleep(100);
  page = await fetch('http://127.0.0.1:12446/json').then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => 0);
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

const open = async () => {
  await send('Page.navigate', { url: URL_ + '#/process/loki.process.journal' });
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
  await size(1500, 900);
  await open();
  report('1 closed cards', await rows());
  await shot(`closed-${scheme}`);
  await act('.stage.block .arrow');
  report('2 the first block open', await rows());
  await act('.stage.fixed .pick', 1);
  report('2 the text of a stage of the definition', await text('.fixed-text'));
  await shot(`open-${scheme}`);

  await act('.slot .add-own');
  await act('.stage-type');
  await press('mat-option', 'Decolorize');
  await press('.actions .apply', 'Add');
  report('3 a stage added to the slot', await rows());
  await press('.review-pending', 'Review');
  report('3 diff', await diff());
  await press('.banner.pending .undo', 'Undo');
  report('3 undone: pending banner', await count('.banner.pending'));

  await act('.stage.block .pick', 0);
  report('4 panel of a block', [await text('app-side'), await count('app-side .detach')]);
  await shot(`panel-${scheme}`);
  await press('app-side .detach', 'Detach');
  report('4 detached', await rows());
  await press('.review-pending', 'Review');
  report('4 diff', await diff());
  await shot(`detach-${scheme}`);
  await press('.banner.pending .undo', 'Undo');

  await open();
  await act('.stage.block .pick', 2);
  report('5 missing definition', await text('app-side'));
  await press('app-side .edit', 'Edit');
  report('5 its text is editable', await js(`document.querySelector('app-side .code-input')?.value ?? ''`));

  await open();
  await act('.stage.block .pick', 0);
  await press('app-side [aria-label="Move down"]', '');
  await press('.review-pending', 'Review');
  report('6 move down: diff', await diff());
  await press('.banner.pending .undo', 'Undo');
  report('6 undone: pending banner', await count('.banner.pending'));

  // The block without a definition is deleted: with it nothing in the folder can be saved.
  await open();
  await act('.stage.block .pick', 2);
  await press('app-side button', 'Delete');
  await press('.review-pending', 'Review');
  report('7 delete: diff', await diff());
  await press('.actions .save', 'Save');
  await sleep(2000);
  await act('.stage.block .pick', 0);
  await press('app-side .detach', 'Detach');
  await press('.review-pending', 'Review');
  await press('.actions .save', 'Save');
  await sleep(2000);
  report('7 detached and saved', [await text('.banner.saved'), await text('.failure'), await rows()]);

  await size(390, 800, true);
  await open();
  await act('.stage.block .arrow');
  report('8 390 px: overflow', await js(`[document.documentElement.scrollWidth > innerWidth,
    document.querySelector('.stages').scrollWidth > document.querySelector('.stages').clientWidth]`));
  await shot(`phone-${scheme}`);
  report('csp violations', await js('csp'));
} catch (e) {
  report('FAILED', e.stack);
} finally {
  report('console', problems);
  ws.close();
  edge.kill();
}
