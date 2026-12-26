// Drives the selector window of stage.match (task 56) in headless Edge over the DevTools protocol. Run by run.sh.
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

const D = 'app-selector-editor';
const M = `${D} app-match-lines`;
const size = (width, height, mobile = false) =>
  send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
/** Drags the mouse over `piece` in the checked line `row`, from its first to its last character. */
const drag = async (row, piece) => {
  const p = await js(`(() => { const line = document.querySelectorAll('${M} li .line')[${row}];
    line.closest('li').scrollIntoView({ block: 'center' });
    const at = line.textContent.indexOf(${JSON.stringify(piece)});
    const point = (offset) => { const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
      let node; while ((node = walker.nextNode())) { if (offset < node.length) break; offset -= node.length; }
      const r = document.createRange(); r.setStart(node, offset); r.setEnd(node, offset + 1); return r.getClientRects()[0]; };
    const a = point(at), b = point(at + ${piece.length} - 1);
    return { from: [a.left + 1, a.top + a.height / 2], to: [b.right - 1, b.top + b.height / 2] }; })()`);
  await move(...p.from);
  await mouse('mousePressed', ...p.from, { clickCount: 1, buttons: 1 });
  await move((p.from[0] + p.to[0]) / 2, p.from[1], 1);
  await move(...p.to, 1);
  await mouse('mouseReleased', ...p.to, { clickCount: 1 });
  await sleep(300);
};
const values = (selector) => js(`[...document.querySelectorAll(${JSON.stringify(selector)})].map((e) => e.value)`);
const rows = () => js(`[...document.querySelectorAll('${M} li')].map((li) => [li.querySelector('.mark').innerText.trim(),
  [...li.querySelectorAll('.line > *')].map((e) => e.tagName === 'MARK' ? '[' + e.textContent + ']' : e.textContent).join(''),
  li.querySelector('.why')?.textContent ?? ''].join(' '))`);
/** Scrolls the content of the window to the element, at its top or its bottom. */
const scroll = async (selector, block = 'start') => {
  await js(`document.querySelector(${JSON.stringify(selector)})?.scrollIntoView({ block: '${block}' })`); await sleep(300);
};
const field = '.details [data-field="selector"]';
const fieldValue = () => valueOf(`${field} input, ${field} textarea`);
const openWindow = async (n) => {
  await js(`[...document.querySelectorAll('.row .pick')].filter((e) => /match/i.test(e.innerText))[${n}].click()`);
  await sleep(400);
  await act(`${field} .edit-regex`);
};
const LINES = 'session opened for user 1000 by cron\nsession closed for user 1000, debug\nsession opened for root\nnew connection from 10.0.0.7';
const paste = async () => { await type(`${M} .pasted`, LINES); await sleep(900); };
const conditions = async () => [await values(`${D} .label-condition input`), await values(`${D} textarea.regex`), await valueOf(`${D} .result`)];

try {
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.csp = []; addEventListener('securitypolicyviolation', (e) => csp.push(e.violatedDirective + ' ' + e.blockedURI))`,
  });
  await size(1500, 1000);
  await open();

  report('rows', await all('.row .pick'));
  await openWindow(0);
  const original = await fieldValue();
  report('1 opened', await conditions());
  report('1 same text', await valueOf(`${D} .result`) === original);
  await shot(`conditions-${scheme}`);
  await paste();
  report('2 lines', [await text(`${M} .count`), await rows()]);
  await scroll(`${M} h3`);
  await shot(`lines-${scheme}`);
  await act(`${D} .apply`);
  report('3 applied untouched: field unchanged, nothing pending', [await fieldValue() === original, await count('.details .footer button:not([disabled])')]);

  await act(`${field} .edit-regex`);
  await paste();
  // A piece of a line goes into the condition that was used last.
  await tapOn(`${D} [aria-label="Line condition 1"] textarea.regex`);
  await drag(0, ' opened');
  report('selection', [await js('getSelection().toString()'), await text(`${M} .slot`)]);
  await byText(`${M} .picked button`, 'This text');
  await sleep(700);
  report('4 picked', [await conditions(), await text(`${M} .count`)]);
  await scroll(`${D} .line-condition`);
  await shot(`blocks-${scheme}`);
  await act(`${D} .add-label`);
  await type(`${D} [aria-label="Label condition 3"] .name input`, 'level');
  await type(`${D} [aria-label="Label condition 3"] .value input`, 'info');
  await act(`${D} .add-line`);
  await act(`${D} .line-condition:last-of-type app-regex-blocks .add`);
  await byText(`${D} .offer`, 'Digits');
  await sleep(700);
  report('5 label and condition added', [await conditions(), await text(`${M} .count`), await rows()]);
  await act(`${D} .line-condition:last-of-type .remove-condition`);
  await sleep(500);
  report('6 condition removed', await conditions());
  const wanted = await valueOf(`${D} .result`);
  await act(`${D} .apply`);
  await byText('.details .footer button', 'Review changes');
  await sleep(1500);
  await byText('.details button', 'Save');
  await sleep(2500);
  await open();
  await openWindow(0);
  report('7 saved and read back', [await fieldValue() === wanted, await fieldValue()]);
  await act(`${D} .cancel`);

  await openWindow(1);
  report('8 not read', [await text(`${D} .raw-reason`), await valueOf(`${D} .result`), await count(`${D} .line-condition`)]);
  await shot(`text-only-${scheme}`);
  await type(`${D} .result`, '{} |= "warn"');
  await sleep(500);
  report('9 typed', [await conditions(), await text(`${D} .warning`)]);
  await act(`${D} .cancel`);

  await size(390, 800, true);
  await open();
  await openWindow(0);
  await paste();
  report('10 390 px: overflow of page and window', await js(`[document.documentElement.scrollWidth > innerWidth,
    [...document.querySelectorAll('.mat-mdc-dialog-surface, mat-dialog-content')].some((e) => e.scrollWidth > e.clientWidth)]`));
  await scroll('app-selector-editor mat-dialog-content > .title');
  await shot(`phone-${scheme}`);
  report('csp violations', await js('csp'));
} catch (e) {
  report('FAILED', e.stack);
} finally {
  report('console', problems);
  ws.close();
  edge.kill();
}
