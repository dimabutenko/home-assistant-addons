// Drives "From a sample line" in headless Edge over the DevTools protocol, against a real Alloy. Run by run.sh.
// Usage: node check.mjs <work folder> <light|dark|off>; off: Alloy runs without live debugging.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const [work, scheme = 'light'] = process.argv.slice(2);
const PUSH = 'http://127.0.0.1:12439/loki/api/v1/push';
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
// The streams of live debugging the page has open, by request id.
const streams = new Set();
let opened = 0;
ws.addEventListener('message', ({ data }) => {
  const m = JSON.parse(data);
  if (m.id) return pending.get(m.id)(m);
  if (m.method === 'Page.javascriptDialogOpening') {
    console.log(`DIALOG: ${m.params.type} ${m.params.message}`);
    send('Page.handleJavaScriptDialog', { accept: true });
  }
  if (m.method === 'Network.requestWillBeSent' && m.params.request.url.includes('/web/debug/')) {
    streams.add(m.params.requestId);
    opened++;
  }
  if (['Network.loadingFailed', 'Network.loadingFinished'].includes(m.method)) streams.delete(m.params.requestId);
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
const pick = async (n) => {
  await js(`document.querySelectorAll('.row .pick')[${n}].click()`);
  await sleep(300);
};
/** Types into the focused element. */
const insert = async (value) => { await send('Input.insertText', { text: value }); await sleep(100); };
const open = async (hash = '#/process/loki.process.journal') => {
  await send('Page.navigate', { url: 'about:blank' });
  await js('location.href');
  await send('Page.navigate', { url: URL_ + hash });
  await sleep(2000);
};
const press = async (label) => {
  await js(`[...document.querySelectorAll('button')].find((b) => b.innerText.trim() === ${JSON.stringify(label)}).click()`);
  await sleep(350);
};
const click_ = async (selector) => {
  if (!await js(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); e?.click(); return !!e; })()`)) {
    report('NO ELEMENT', selector);
  }
  await sleep(300);
};
/** Selects the first `length` characters of the sample line with the keyboard. */
const selectBeginning = async (length) => {
  await js(`(() => { const e = document.querySelector('textarea.sample'); e.focus(); e.setSelectionRange(0, 0); })()`);
  for (let i = 0; i < length; i++) {
    for (const type_ of ['keyDown', 'keyUp']) {
      await send('Input.dispatchKeyEvent', { type: type_, key: 'ArrowRight', windowsVirtualKeyCode: 39, modifiers: 8 });
    }
  }
  await sleep(300);
};
const push = async (lines) => {
  const now = BigInt(Date.now()) * 1000000n;
  const body = JSON.stringify({ streams: [{ stream: { service: 'web-api' }, values: lines.map((l, i) => [String(now + BigInt(i)), l]) }] });
  const response = await fetch(PUSH, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
  if (!response.ok) report('PUSH', response.status);
};
const LINES = [
  '[12:03:44] WARNING: disk almost full (93%)',
  'Dec 26 12:00:01 host7 sshd[123]: Failed password for root from 10.0.0.5 port 22 | retry+1?',
  'ошибка №5: дверь открыта',
];

try {
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  await send('Network.enable');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme === 'off' ? 'light' : scheme }] });
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.csp = []; addEventListener('securitypolicyviolation', (e) => csp.push(e.violatedDirective + ' ' + e.blockedURI))`,
  });
  const field = '.details [data-field="selector"]';
  const panel = `${field} app-sample-line`;
  const selectorText = () => valueOf(`${field} app-selector ~ .control input`);
  const tall = () => send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 1700, deviceScaleFactor: 1, mobile: false });
  await tall();
  await open();
  await pick(0);
  const original = await selectorText();
  await click_(`${field} .from-sample`);
  await click_(`${panel} .from-log`);

  if (scheme === 'off') {
    await sleep(1500);
    report('off: state, streams open', [await text(`${panel} .state`), streams.size]);
    await shot('off');
  } else {
    report('1 waiting', [await text(`${panel} .state`), await text(`${panel} .from-log`), streams.size]);
    await shot(`waiting-${scheme}`);
    await push(LINES);
    await sleep(1500);
    report('2 lines', await all(`${panel} .lines button`));
    await shot(`lines-${scheme}`);
    await js(`document.querySelector('${panel} .lines button').click()`);
    await sleep(500);
    report('2 picked: line, streams open, list, button', [await valueOf(`${panel} textarea`), streams.size,
      await count(`${panel} .lines`), await text(`${panel} .from-log`)]);

    await selectBeginning('[12:03:44] WARNING: '.length);
    const parts = () => all(`${panel} .parts > *`);
    report('3 parts', await parts());
    report('3 regex, matched', [await text(`${panel} .regex`), await text(`${panel} mark`)]);
    await js(`[...document.querySelectorAll('${panel} button.part')].find((b) => b.innerText.trim() === 'WARNING').click()`);
    await sleep(200);
    await js(`document.querySelector('${panel} button.part').click()`);
    await sleep(200);
    report('3 toggled', [await parts(), await text(`${panel} .regex`), await text(`${panel} mark`)]);
    await shot(`selected-${scheme}`);
    await click_(`${panel} .use`);
    report('3 used: text, panels', [await selectorText(), await count(panel)]);

    await click_(`${field} .from-sample`);
    report('4 opened again: line, parts', [await valueOf(`${panel} textarea`), await count(`${panel} .parts`)]);
    await js(`document.querySelector('${panel} textarea').focus()`);
    await insert(LINES[1]);
    await selectBeginning(LINES[1].length);
    report('4 pasted: matched is the line', (await text(`${panel} mark`)) === LINES[1]);
    report('4 regex', await text(`${panel} .regex`));
    await click_(`${panel} .use`);
    report('4 used', await selectorText());
    report('4 problem under the field', await text(`${field} small.failure`));

    await press('Add line condition');
    await js(`document.querySelectorAll('${field} .line-condition .form mat-select')[2].click()`);
    await sleep(300);
    await js(`[...document.querySelectorAll('mat-option')].find((o) => o.innerText.trim() === 'starts with any of').click()`);
    await sleep(300);
    await js(`document.querySelectorAll('${field} .from-sample')[1].click()`);
    await sleep(300);
    await js(`document.querySelector('${panel} textarea').focus()`);
    await insert(LINES[2]);
    await selectBeginning('ошибка №5'.length);
    await click_(`${panel} .use`);
    report('5 an empty variant is replaced', [await selectorText(), await count(`${field} .line-condition:last-of-type .variant`)]);
    // Discard closes the panel.
    await press('Discard');
    await pick(0);
    report('5 discarded', (await selectorText()) === original);

    await click_(`${field} .from-sample`);
    await click_(`${panel} .from-log`);
    report('6 reading', streams.size);
    await click_(`${field} .from-sample`);
    await sleep(300);
    report('6 closed with the panel: streams, panels', [streams.size, await count(panel)]);
    await click_(`${field} .from-sample`);
    await click_(`${panel} .from-log`);
    report('6 reading again', streams.size);
    await pick(1);
    report('6 another stage: streams, panels, requests', [streams.size, await count('app-sample-line'), opened]);

    // 50 lines at most, then the stream closes.
    await click_(`${field} .add-line`);
    await js(`document.querySelectorAll('${field} .line-condition .form mat-select')[2].click()`);
    await sleep(300);
    await js(`[...document.querySelectorAll('mat-option')].find((o) => o.innerText.trim() === 'starts with any of').click()`);
    await sleep(300);
    await click_(`${field} .from-sample`);
    await click_(`${panel} .from-log`);
    await push(Array.from({ length: 60 }, (_, i) => `line ${i}`));
    await sleep(1500);
    report('7 limit: lines, streams open', [await count(`${panel} .lines button`), streams.size]);

    // After a quiet minute the proxy cuts the stream; the page opens it again.
    if (scheme === 'light') {
      await click_(`${panel} .from-log`);
      const before = opened;
      await sleep(65000);
      await push(['after a quiet minute']);
      await sleep(3000);
      report('8 quiet: requests opened again, lines', [opened - before, await all(`${panel} .lines button`)]);
      await click_(`${panel} .from-log`);
    }

    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 2, mobile: true });
    await open();
    await pick(0);
    await click_(`${field} .from-sample`);
    await click_(`${panel} .from-log`);
    await push(LINES);
    await sleep(1500);
    await js(`document.querySelector('${panel}').scrollIntoView()`);
    await shot(`phone-lines-${scheme}`);
    await js(`document.querySelectorAll('${panel} .lines button')[1].click()`);
    await sleep(300);
    await selectBeginning('Dec 26 12:00:01 host7 sshd[123]: '.length);
    const size = () => js(`[innerWidth, document.documentElement.scrollWidth > innerWidth,
      [...document.querySelectorAll('.details')].some((e) => e.scrollWidth > e.clientWidth)]`);
    report('390 px: width, page overflow, panel overflow', await size());
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 1100, deviceScaleFactor: 2, mobile: true });
    await sleep(500);
    await js(`document.querySelector('${panel}').scrollIntoView()`);
    await sleep(200);
    await shot(`phone-selected-${scheme}`);
  }
  report('csp violations', await js('csp'));
} catch (e) {
  report('FAILED', e.stack);
} finally {
  report('console', problems);
  ws.close();
  edge.kill();
}
