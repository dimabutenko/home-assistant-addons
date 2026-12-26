// Drives the page in headless Edge over the DevTools protocol. Needs serve.sh with its own config.
// Usage: node check.mjs <empty work folder> [light|dark] [readonly]
// `readonly` needs a backend started with EDITABLE=0.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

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
/** Clicks the row of the nth listed stage. */
const pick = async (n) => {
  await js(`document.querySelectorAll('.row .pick')[${n}].click()`);
  await sleep(200);
};
const heading = () => text('.details h2');
const titles = () => all('.row .pick strong');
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
/** Types into the focused element. */
const insert = async (value) => { await send('Input.insertText', { text: value }); await sleep(100); };
const chips = () => all('.details mat-chip-row');
const file = () => readFileSync(`${work}/config/journal.alloy`, 'utf8').replace(/\r\n/g, '\n');
const save = async () => { await press('Save'); await sleep(1500); };
const open = async (hash = '#/process/loki.process.journal') => {
  await js('location.href');
  await send('Page.navigate', { url: 'about:blank' });
  await js('location.href');
  await send('Page.navigate', { url: URL_ + hash });
  await sleep(2000);
};

try {
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.csp = []; addEventListener('securitypolicyviolation', (e) => csp.push(e.violatedDirective + ' ' + e.blockedURI))`,
  });
  writeFileSync(`${work}/metrics.txt`, 'loki_process_dropped_lines_total{component_id="loki.process.journal",reason="match_stage"} 1234\n');
  await open('#/');
  const p0 = await centre('[data-node="loki.process.journal"] .foot');
  await click(p0.x, p0.y);
  await sleep(1000);
  report('from the graph: address, heading', [await js('location.hash'), await text('.stages h2')]);
  await open();
  report('rows', await all('.row .pick'));
  report('dropped', await text('.reasons dl'));
  await shot(`list-${scheme}`);
  await tapOn('.row .arrow[aria-expanded]');
  report('one match open: rows', await count('.row'));
  // Every match that is still closed, the inner ones included.
  const openAll = async () => {
    while (await count('.row .arrow[aria-expanded="false"]')) await tapOn('.row .arrow[aria-expanded="false"]');
  };
  await openAll();
  report('all open: rows, arrows', [await count('.row'), await all('.row .meta'),
    await js(`[...document.querySelectorAll('.arrow[aria-label]')].map((e) => e.getAttribute('aria-label'))`)]);
  await shot(`open-${scheme}`);
  const commented = await centre('.row .pick:has(.comment)');
  await move(commented.x, commented.y);
  await sleep(200);
  report('tooltip', await text('.tip'));
  await move(5, 5);
  report('long comment: cut, column overflow', await js(`(() => { const c = document.querySelector('.row .comment');
    c.textContent = 'A very long comment. '.repeat(20); const s = document.querySelector('.stages');
    return [c.scrollWidth > c.clientWidth, s.scrollWidth > s.clientWidth]; })()`));
  await open();
  await pick(0);
  report('panel: heading, where, fields', [await heading(), await text('.details .where'), await count('.details app-field')]);
  if (readonly) {
    report('read-only: add, operations, review, edit', [await count('.add-stage'), await count('.details .more, .details .delete'),
      await count('.details .review'), await count('.details .edit')]);
    await press('Code');
    report('read-only code: edit', await count('.details .edit'));
  } else {
    await shot(`panel-${scheme}`);
    await type('.details .comment-input', 'Passwords stay here.');
    await pick(1);
    report('unsaved: blocked, heading stays', [await text('.banner.blocked'), await heading()]);
    await js(`location.hash = '#/'`);
    await sleep(300);
    report('unsaved: page stays over navigation', await count('.stages'));
    await js(`location.hash = '#/process/loki.process.journal'`);
    await press('Review changes');
    await save();
    report('form saved', [file().includes('// Passwords stay here.\n\tstage.replace'), await text('.banner.saved')]);

    await pick(1);
    await press('Code');
    await press('Edit');
    await type('.details .code-input', (await valueOf('.details .code-input')).replace('***', 'xxx'));
    await press('Review changes');
    await save();
    report('text saved', file().includes('"xxx"'));

    const before = file();
    await press('+ Add stage');
    report('new stage: heading', await heading());
    await type('.details app-field input, .details app-field textarea', '(?P<level>x)');
    await press('Add');
    report('added: banner, rows, last', [await text('.banner.pending span'), await count('.row'), (await all('.row .pick')).at(-1)]);
    await press('Move up');
    report('moved', (await titles()).slice(-3));
    await press('Delete');
    report('deleted: banner (nothing left), panel', [await count('.banner.pending'), await count('.details')]);

    await pick(0);
    await press('Delete');
    report('delete first: rows, banner', [(await titles()).slice(0, 2), await count('.banner.pending')]);
    await pick(0);
    report('saved text while pending: review, locked', [await count('.details .review'), await text('.details > .where')]);
    await press('Undo');
    report('undo: rows, banner', [(await titles()).slice(0, 2), await count('.banner.pending')]);

    await pick(2);
    await press('Add inside');
    await press('Add');
    report('add inside without fields', [await heading(), await count('.banner.pending')]);
    await type('.details app-field input, .details app-field textarea', 'x');
    await press('Add');
    report('added inside: heading, where, rows', [await heading(), await text('.details .where'), await count('.row')]);
    await press('Code');
    await type('.details .code-input', 'stage.decolorize {\n}');
    await press('Apply');
    report('draft as text applied: titles', (await titles()).slice(2, 8));
    await press('Discard all');
    report('discarded: banner, rows, file kept', [await count('.banner.pending'), await count('.row'), file() === before]);

    await pick(7);
    await press('Move up');
    await js(`location.hash = '#/'`);
    await sleep(500);
    report('graph while pending: banner, add block, ports', [await count('.banner.pending'), await count('.add-component'), await count('.graph.wirable')]);
    await js(`location.hash = '#/process/loki.process.journal'`);
    await sleep(300);
    await press('Review changes');
    report('review: diff lines', await count('.details pre.diff span.add'));
    await shot(`review-${scheme}`);
    await save();
    report('pending saved: order, banner', [file().indexOf('stage.static_labels') < file().indexOf('stage.match'), await count('.banner.pending')]);

    await pick(0);
    await press('Delete');
    writeFileSync(`${work}/config/journal.alloy`, file() + '// changed outside\n');
    await sleep(6000);
    await press('Review changes');
    await save();
    report('409', [await text('.details pre.failure'), await count('.details .reload')]);
    await press('Discard and reload');
    report('after reload: banner, panel', [await count('.banner.pending'), await count('.details')]);
    await press('Settings');
    report('settings of the component', await heading());

    await open();
    await pick(8);
    report('drop: head, cards', [await heading(), await all('.details mat-card h3'),
      await js(`[...document.querySelectorAll('.side-head button')].map((b) => b.getAttribute('aria-label'))`),
      await js(`(() => { const r = document.querySelector('.details app-help button .mat-mdc-button-touch-target');
        return r && [r.getBoundingClientRect().width, getComputedStyle(r).display]; })()`)]);
    await shot(`drop-${scheme}`);
    await pick(9);
    report('metrics: cards, chips', [await all('.details mat-card h3'), await chips()]);
    await shot(`metrics-${scheme}`);
    const input = '.details mat-chip-grid ~ input, .details [data-field="buckets"] input';
    await tapOn(input);
    await sleep(200);
    await insert('30');
    await key('Enter', 13, '\r');
    await insert('60,');
    await insert('120');
    report('chips: Enter, comma', await chips());
    await tapOn('.details .comment-input');
    await sleep(200);
    report('chips: blur', await chips());
    await js(`document.querySelector('.details mat-chip-row button').click()`);
    await sleep(200);
    report('chips: removed', await chips());
    const toggle = '.details [data-field="match_all"] mat-slide-toggle button';
    await pick(8);
    report('chips are unsaved input: blocked', await count('.banner.blocked'));
    await press('Review changes');
    await save();
    report('chips saved', file().match(/buckets = .*/)?.[0]);

    await pick(9);
    await js(`[...document.querySelectorAll('.details .add-block')].find((b) => b.innerText.includes('counter')).click()`);
    await sleep(300);
    const on = () => js(`document.querySelector(${JSON.stringify(toggle)}).getAttribute('aria-checked')`);
    const before2 = await on();
    await js(`document.querySelector(${JSON.stringify(toggle)}).click()`);
    await sleep(200);
    const after = await on();
    await js(`document.querySelector(${JSON.stringify(toggle)}).click()`);
    await sleep(200);
    report('toggle: absent, on, off again', [before2, after, await on(), await count('.details .nested')]);
    await shot(`nested-${scheme}`);
    await press('Discard');

    await pick(8);
    await press('Code');
    report('code view: source, edit, delete', [await count('.details app-source'), await count('.details .edit'), await count('.details .delete')]);
    await press('Form');
    report('form again', await count('.details mat-card'));
  }

  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 2, mobile: true });
  await open();
  const size = () => js('[innerWidth, document.documentElement.scrollWidth > innerWidth, '
    + "[...document.querySelectorAll('.stages, .details')].some((e) => e.scrollWidth > e.clientWidth)]");
  report('390 px list: width, page overflow, column overflow', await size());
  await shot(`phone-${scheme}`);
  await tapOn('.row .arrow[aria-expanded]');
  report('390 px long comment: cut, column overflow', await js(`(() => { const c = document.querySelector('.row .comment');
    c.textContent = 'A very long comment. '.repeat(20); const s = document.querySelector('.stages');
    return [c.scrollWidth > c.clientWidth, s.scrollWidth > s.clientWidth]; })()`));
  await pick(3);
  report('390 px open match with panel', await size());
  await shot(`phone-panel-${scheme}`);
  for (const [name, title] of [['drop', 'Drop'], ['metrics', 'Metrics']]) {
    await js(`[...document.querySelectorAll('.row .pick')].find((b) => b.querySelector('strong').innerText.trim() === '${title}').click()`);
    await sleep(400);
    report(`390 px ${name}`, await size());
    await shot(`phone-${name}-${scheme}`);
  }
  // The forms in a window tall enough to show them whole.
  for (const [prefix, width, height, scale] of [['form', 1500, 1500, 1], ['form-phone', 390, 2400, 2]]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: width < 700 });
    await open();
    for (const title of ['Drop', 'Metrics']) {
      await js(`[...document.querySelectorAll('.row .pick')].find((b) => b.querySelector('strong').innerText.trim() === '${title}').click()`);
      await sleep(500);
      await shot(`${prefix}-${title.toLowerCase()}-${scheme}`);
    }
  }
  report('csp violations', await js('csp'));
} catch (e) {
  report('FAILED', e.stack);
} finally {
  report('console', problems);
  ws.close();
  edge.kill();
}
