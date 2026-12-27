// Drives the blocks from a selection in a line in headless Edge over the DevTools protocol. Run by run.sh.
// The mouse selects in real text; touch selection cannot be driven here.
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

const LINE = 'made-up: unit 42 (eth0) a+b|c failed, code 7';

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
  await js('getSelection().removeAllRanges()');
  await move(...p.from);
  await mouse('mousePressed', ...p.from, { clickCount: 1, buttons: 1 });
  await move((p.from[0] + p.to[0]) / 2, p.from[1], 1);
  await move(...p.to, 1);
  await mouse('mouseReleased', ...p.to, { clickCount: 1 });
  await sleep(300);
};
/** Selects the piece and takes the offer, with the mouse. */
const pick = async (piece, offer) => {
  await drag(0, piece);
  const p = await js(`(() => { const b = [...document.querySelectorAll('${M} .picked button')]
    .find((e) => e.innerText.trim() === ${JSON.stringify(offer)}); if (!b) return null; b.scrollIntoView({ block: 'nearest' });
    const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  if (!p) return report('NO OFFER', `${offer} for ${piece}: ${await text(`${M} .picked`)}`);
  await click(...p);
  await sleep(500);
  report(`picked "${piece}" as ${offer}`, [await valueOf(`${D} .result`), await text(`${M} .count`), await count(`${M} .picked`)]);
};
const chips = () => all(`${D} .chains .chip`);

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
  await stage(0);
  await act(`${field} .edit-regex`);
  await type(`${D} .result`, '');
  await type(`${M} .pasted`, `${LINE}\nmade-up: unit 7 (wlan) a+b|c failed, code 12\nanother line`);
  await sleep(600);
  report('1 empty expression', [await chips(), await text(`${M} .count`)]);
  const top = () => js(`Math.round(document.querySelector('${M} li .line').getBoundingClientRect().y)`);
  await js(`document.querySelector('${M} .slot').scrollIntoView({ block: 'end' })`);
  const before = await top();
  await drag(0, 'made-up: unit ');
  report('2 the line stays where it was', [before, await top()]);
  report('2 offers for a text with spaces', await all(`${M} .picked button`));
  await shot(`offers-${scheme}`);
  await pick('made-up: unit ', 'This text');
  await drag(0, '42');
  report('3 offers for digits', await all(`${M} .picked button`));
  await pick('42', 'A number');
  await pick(' (', 'This text');
  await pick('eth0', 'A word');
  await pick(') a+b|c ', 'This text');
  await pick('failed', 'Any text');
  await pick(', code ', 'This text');
  await pick('7', 'A number');
  report('4 blocks', await chips());
  report('4 rows', await rows());
  await js(`document.querySelector('${D} mat-dialog-content').scrollTop = 0`);
  await sleep(300);
  await shot(`blocks-${scheme}`);
  await act(`${D} .chains .chip:nth-of-type(2)`);
  await pick('42', 'A word');
  report('5 after the selected block', await chips());
  await drag(0, 'unit');
  const elsewhere = await centre(`${M} li:nth-child(3) .line`);
  await click(elsewhere.x, elsewhere.y);
  report('6 a click in a line drops the offers', await count(`${M} .picked`));
  const result = await valueOf(`${D} .result`);
  await act(`${D} .apply`);
  report('7 applied', [await valueOf(`${field} input, ${field} textarea`) === result, await count(D)]);

  await size(390, 800, true);
  await open();
  await stage(0);
  await act(`${field} .edit-regex`);
  await type(`${D} .result`, '');
  await type(`${M} .pasted`, `${LINE}\n${'x'.repeat(200)}`);
  await sleep(600);
  await drag(0, 'made-up: unit ');
  report('8 390 px: overflow of page and window', await js(`[document.documentElement.scrollWidth > innerWidth,
    [...document.querySelectorAll('.mat-mdc-dialog-surface, mat-dialog-content')].some((e) => e.scrollWidth > e.clientWidth)]`));
  await shot(`phone-${scheme}`);
  await drag(1, 'x'.repeat(30));
  report('8 390 px: overflow with a long piece', await js(`[...document.querySelectorAll('mat-dialog-content')]
    .some((e) => e.scrollWidth > e.clientWidth)`));
  report('csp violations', await js('csp'));
} catch (e) {
  report('FAILED', e.stack);
} finally {
  report('console', problems);
  ws.close();
  edge.kill();
}
