// The rules page in headless Edge over the DevTools protocol. Needs ../43-check/serve.sh with ./config.
// Usage: node check.mjs <empty work folder> [light|dark] [readonly]
// `readonly` needs a backend started with EDITABLE=0.
import { spawn } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';

const [work, scheme = 'light', readonly] = process.argv.slice(2);
const URL_ = 'http://127.0.0.1:12430/pipeline/';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const edge = spawn(EDGE, ['--headless=new', '--remote-debugging-port=12432', `--user-data-dir=${work}/edge-${scheme}`,
  '--window-size=1500,800', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
let page;
for (let i = 0; i < 100 && !page; i++) {
  await sleep(100);
  page = await fetch('http://127.0.0.1:12432/json').then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => 0);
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
/** Clicks the nth listed rule. */
const pick = async (n) => {
  await js(`document.querySelectorAll('.rules .pick')[${n}].click()`);
  await sleep(200);
};
const heading = () => text('.details h2');
const rows = () => all('.rules .pick');
/** Sets the input of the field with this label. */
const field = async (label, value) => {
  await js(`(() => { const f = [...document.querySelectorAll('.details mat-form-field')]
    .find((f) => f.querySelector('mat-label')?.innerText.trim() === ${JSON.stringify(label)});
    const e = f.querySelector('input, textarea'); e.value = ${JSON.stringify(value)};
    e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(150);
};
// By the text or, for an icon, by the name; what is not on the page is looked for in the menu of the panel head.
const press = async (label) => {
  const click_ = () => js(`(() => { const b = [...document.querySelectorAll('button')].find((b) => (b.innerText.trim() === ${JSON.stringify(label)}
    || b.getAttribute('aria-label') === ${JSON.stringify(label)}) && b.getClientRects().length && !b.disabled); b?.click(); return !!b; })()`);
  let found = await click_();
  if (!found && await count('.details .more')) {
    await js(`document.querySelector('.details .more').click()`);
    await sleep(300);
    found = await click_();
    if (!found) await key('Escape', 27);
  }
  if (!found) report('NO BUTTON', label);
  await sleep(350);
};
const file = () => readFileSync(`${work}/config/rules.alloy`, 'utf8').replace(/\r\n/g, '\n');
const order = () => [...file().matchAll(/target_label  = "(\w+)"|action = "(\w+)"/g)].map((m) => m[1] ?? m[2]);
const save = async () => { await press('Save'); await sleep(1500); };
const open = async (hash = '#/rules/loki.relabel.journal') => {
  await js('location.href');
  await send('Page.navigate', { url: 'about:blank' });
  await js('location.href');
  await send('Page.navigate', { url: URL_ + hash });
  await sleep(2000);
};
const drag = async (from, to) => {
  const box = (n) => js(`(() => { const r = document.querySelectorAll('.rules .pick')[${n}].getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  const a = await box(from);
  const b = await box(to);
  await move(a.x, a.y);
  await mouse('mousePressed', a.x, a.y, { clickCount: 1 });
  for (let i = 1; i <= 10; i++) await move(a.x, a.y + ((b.y - a.y) * i) / 10 + (to > from ? 6 : -6), 1);
  await mouse('mouseReleased', a.x, b.y, { clickCount: 1 });
  await sleep(500);
};

try {
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.csp = []; addEventListener('securitypolicyviolation', (e) => csp.push(e.violatedDirective + ' ' + e.blockedURI))`,
  });
  await open('#/');
  const p0 = await centre('[data-node="loki.relabel.journal"] .foot');
  await click(p0.x, p0.y);
  await sleep(1000);
  report('from the graph: address, heading', [await js('location.hash'), await text('.rules h2')]);
  await open();
  report('rows', await rows());
  await shot(`rules-${scheme}`);
  await pick(0);
  report('panel: heading, where', [await heading(), await text('.details .where')]);
  if (readonly) {
    report('read-only: add, operations, review, draggable', [await count('.add-rule'), await count('.details .more, .details .delete'),
      await count('.details .review'), await count('.rules .cdk-drag:not(.cdk-drag-disabled)')]);
    await drag(0, 2);
    report('read-only drag: banner', await count('.banner.pending'));
  } else {
    await shot(`panel-${scheme}`);
    await field('target_label', 'service');
    await pick(1);
    report('unsaved: blocked, heading stays', [await text('.banner.blocked'), await heading()]);
    await js(`location.hash = '#/'`);
    await sleep(300);
    report('unsaved: page stays over navigation', await count('.rules'));
    await js(`location.hash = '#/rules/loki.relabel.journal'`);
    await press('Review changes');
    await save();
    report('form saved', [order(), await text('.banner.saved')]);

    const before = file();
    await press('+ Add rule');
    report('new rule: heading', await heading());
    await field('target_label', 'level');
    await press('Add');
    report('added: banner, rows, last', [await text('.banner.pending span'), await count('.rules li'), (await rows()).at(-1)]);
    report('added: heading, where', [await heading(), await text('.details .where')]);
    await press('Move up');
    report('moved', await rows());
    await field('target_label', 'severity');
    await press('Apply');
    report('draft applied', (await rows())[2]);
    await press('Copy');
    report('copied: rows, selected', [await rows(), await text('.rules .pick.selected')]);
    await press('Delete');
    report('copy deleted: rows, panel', [await count('.rules li'), await count('.details')]);
    await press('Undo');
    await press('Undo');
    report('undo twice: rows', await rows());
    await press('Discard all');
    report('discarded: banner, rows, file kept', [await count('.banner.pending'), await count('.rules li'), file() === before]);

    await drag(0, 2);
    report('dragged down: rows, banner', [await rows(), await count('.banner.pending')]);
    await shot(`dragged-${scheme}`);
    await drag(2, 0);
    report('dragged back: banner (nothing left)', await count('.banner.pending'));
    await drag(2, 0);
    report('dragged up: rows', await rows());
    await pick(1);
    report('saved text while pending: review, locked', [await count('.details .review'), await text('.details > .where')]);
    await press('Delete');
    await press('Review changes');
    report('review: diff lines', [await count('.details pre.diff span.add'), await count('.details pre.diff span.del')]);
    await shot(`review-${scheme}`);
    await save();
    report('pending saved: order, banner', [order(), await count('.banner.pending')]);

    await pick(0);
    await press('Delete');
    writeFileSync(`${work}/config/rules.alloy`, file() + '// changed outside\n');
    await sleep(6000);
    await press('Review changes');
    await save();
    report('409', [await text('.details pre.failure'), await count('.details .reload')]);
    await press('Discard and reload');
    report('after reload: banner, panel', [await count('.banner.pending'), await count('.details')]);
    await press('Settings');
    report('settings of the component', await heading());
  }

  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 2, mobile: true });
  await open();
  const size = () => js('[innerWidth, document.documentElement.scrollWidth > innerWidth, '
    + "[...document.querySelectorAll('.rules, .details')].some((e) => e.scrollWidth > e.clientWidth)]");
  report('390 px list: width, page overflow, column overflow', await size());
  await shot(`phone-${scheme}`);
  await pick(0);
  report('390 px with panel', await size());
  await shot(`phone-panel-${scheme}`);
  report('csp violations', await js('csp'));
} catch (e) {
  report('FAILED', e.stack);
} finally {
  report('console', problems);
  ws.close();
  edge.kill();
}
