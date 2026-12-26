// Drives the selector builder in headless Edge over the DevTools protocol.
// Needs `../43-check/serve.sh ./config <work folder>`. Usage: node check.mjs <empty work folder> [light|dark]
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const [work, scheme = 'light'] = process.argv.slice(2);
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
  const field = '.details [data-field="selector"]';
  const textInput = `${field} app-selector ~ .control input`;
  const selectorText = () => valueOf(textInput);
  const labelRow = (n) => `${field} .label-condition:nth-of-type(${n})`;
  const rows = () => js(`[...document.querySelectorAll('${field} .condition')].map((c) =>
    [...c.querySelectorAll('mat-select, input, mat-chip-row, mat-slide-toggle button')].map((e) => e.matches('input') ? e.value
      : e.matches('button') ? e.getAttribute('aria-checked') : e.innerText.trim()).filter(Boolean).join(' · '))`);
  const nth = (selector, n) => js(`(() => { document.querySelectorAll(${JSON.stringify(selector)})[${n}].click(); return true; })()`);
  const choose = async (selector, n, option) => {
    await nth(selector, n);
    await sleep(300);
    await js(`[...document.querySelectorAll('mat-option')].find((o) => o.innerText.trim() === ${JSON.stringify(option)}).click()`);
    await sleep(300);
  };
  const typeNth = async (selector, n, value) => {
    await js(`(() => { const e = document.querySelectorAll(${JSON.stringify(selector)})[${n}]; e.value = ${JSON.stringify(value)};
      e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await sleep(150);
  };

  // A window tall enough to show the whole form.
  const tall = () => send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 1700, deviceScaleFactor: 1, mobile: false });
  await tall();
  await open();
  await pick(0);
  report('1 rows', await rows());
  const original = await selectorText();
  report('1 text', original);
  await shot(`builder-${scheme}`);

  // Through the text: the builder follows.
  await type(textInput, '{service="db"} |~ "^(ERROR|FATAL)"');
  report('2 from text', await rows());
  await type(textInput, '{service="db"} | json');
  report('2 unsupported', [await text(`${field} .no-builder`), await count(`${field} .condition`)]);
  await type(textInput, original);
  report('2 back: nothing to review', await js(`[...document.querySelectorAll('.details button')].find((b) => b.innerText.trim() === 'Review changes').disabled`));

  // Through the builder: only the edited condition is rewritten.
  await js(`document.querySelector('${field} .add-variant').click()`);
  await sleep(200);
  report('3 empty beginning: text unchanged, fields', [await selectorText() === original, await count(`${field} .variant`)]);
  await typeNth(`${field} .variant input`, 2, '\\d{1,3} dbg');
  report('3 beginning added', await selectorText());
  await tapOn(`${field} .line-condition app-pieces input`);
  await sleep(200);
  await insert('refused, again');
  await key('Enter', 13, '\r');
  report('3 word with a comma', await selectorText());
  await js(`document.querySelector('${field} .add-label').click()`);
  await sleep(200);
  await typeNth(`${field} .label-condition input`, 4, 'host');
  report('3 label added', await selectorText());
  await choose(`${field} .label-condition mat-select`, 2, 'is one of');
  await tapOn(`${field} .label-condition:last-of-type app-pieces input`).catch(() => 0);
  await js(`document.querySelectorAll('${field} .label-condition app-pieces input')[1]?.focus()`);
  await insert('nas');
  await key('Enter', 13, '\r');
  report('3 is one of', await selectorText());
  await js(`document.querySelector('${field} .add-line').click()`);
  await sleep(200);
  await choose(`${field} .line-condition .form mat-select`, 2, 'does not contain');
  await typeNth(`${field} .line-condition input`, (await count(`${field} .line-condition input`)) - 1, 'a.b (c)');
  report('3 does not contain', await selectorText());
  await nth(`${field} .line-condition .case button`, 1);
  await sleep(200);
  report('3 ignore case', await selectorText());
  await shot(`edited-${scheme}`);
  await nth(`${field} .remove-condition`, (await count(`${field} .remove-condition`)) - 1);
  await sleep(200);
  report('3 removed', await selectorText());

  await press('Review changes');
  await shot(`review-${scheme}`);
  await save();
  report('4 saved', [await text('.banner.saved'), file().split('\n').filter((l) => l.includes('selector'))]);

  await open();
  await pick(1);
  report('5 escapes: rows', await rows());
  await typeNth(`${field} .line-condition input`, 0, 'link up');
  report('5 the other condition keeps its source', await selectorText());
  await press('Discard');
  await pick(2);
  report('6 or', [await text(`${field} .no-builder`), await selectorText()]);
  await shot(`text-only-${scheme}`);

  await press('+ Add stage');
  await choose('.details .stage-type', 0, 'Match');
  report('7 new: conditions, add', [await count(`${field} .condition`), await js(`document.querySelector('.details .apply').disabled`)]);
  await js(`document.querySelector('${field} .add-line').click()`);
  await sleep(200);
  await typeNth(`${field} .line-condition input`, 0, 'x');
  report('7 no label: text, problem', [await selectorText(), await text(`${field} small.failure`)]);
  await js(`document.querySelector('${field} .add-label').click()`);
  await sleep(200);
  await typeNth(`${field} .label-condition input`, 0, 'job');
  report('7 with label: text, problem', [await selectorText(), await text(`${field} small.failure`)]);

  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 2, mobile: true });
  await open();
  await pick(0);
  await sleep(400);
  const size = () => js(`[innerWidth, document.documentElement.scrollWidth > innerWidth,
    [...document.querySelectorAll('.details')].some((e) => e.scrollWidth > e.clientWidth)]`);
  report('390 px: width, page overflow, panel overflow', await size());
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 2000, deviceScaleFactor: 2, mobile: true });
  await sleep(500);
  await shot(`phone-${scheme}`);
  report('csp violations', await js('csp'));
} catch (e) {
  report('FAILED', e.stack);
} finally {
  report('console', problems);
  ws.close();
  edge.kill();
}
