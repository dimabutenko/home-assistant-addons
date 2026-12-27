// The breakpoint of the debugger (task 68) in headless Edge over the DevTools protocol, against a patched Alloy. Run by run.sh.
// Usage: node check.mjs <work folder> <light|dark>. The lines are made up.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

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
const current = () => text('.flow-card.current, .flow-frame.current, .debug-tree .pick.current');
const view = async (name) => {
  await js(`[...document.querySelectorAll('.debug-view button')].find((b) => b.innerText.trim() === ${JSON.stringify(name)}).click()`);
  await sleep(1200);
};
const choose = async (field, start) => {
  await act(`.${field} mat-select`);
  const found = await js(`(() => { const o = [...document.querySelectorAll('mat-option')]
    .find((o) => o.innerText.trim().startsWith(${JSON.stringify(start)})); o?.click(); return !!o; })()`);
  if (!found) report('NO OPTION', start);
  await sleep(300);
};
const setPoint = async (stage, when, expression) => {
  if (!await count('.debug-breakpoint')) await act('.debug-bar .breakpoint');
  await choose('breakpoint-stage', `${stage} ·`);
  await choose('breakpoint-when', when);
  if (expression !== undefined) await type('.breakpoint-expression input', expression);
  await act('.debug-breakpoint .set');
  await sleep(1200);
};
const selected = () => all('.line-row.selected button');
const marked = () => js(`[...document.querySelectorAll('.line-row')].filter((r) => r.querySelector('.bp'))
  .map((r) => r.querySelector('.text').innerText)`);
const state = async (name) => report(name, [await text('.debug-bar .breakpoint'), await current(), await selected()]);
const disabled = (selector) => js(`document.querySelector(${JSON.stringify(selector)})?.disabled`);

try {
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.csp = []; addEventListener('securitypolicyviolation', (e) => csp.push(e.violatedDirective + ' ' + e.blockedURI))`,
  });
  await size(1500, 900);

  // Set before the recording: dropped inside a match.
  await open();
  await setPoint('5.1', 'the line is dropped');
  report('1 before Record', [await text('.debug-bar .breakpoint'), await text('.banner')]);
  await act('.debug-bar .record'); await sleep(900);
  report('1 armed', await text('.debug-bar .breakpoint'));
  await push('web', ['login user=bob password=hunter2 ok']);
  await push('app_cam', ['GET /healthcheck 200']);
  await push('app_cam', ['frame stored']);
  await sleep(9000);
  await state('2 hit, the match opened');
  report('2 card says it', await text('[data-node="5.1"]'));
  report('2 marked lines', await marked());
  await shot(`hit-${scheme}`);

  // The same breakpoint waits for the next line; the list follows it.
  for (let i = 0; i < 20; i++) await push('web', [`filler ${i}`]);
  await act('.debug-breakpoint .arm');
  report('3 armed again', await text('.debug-bar .breakpoint'));
  await push('app_cam', ['GET /healthcheck again']);
  for (let i = 0; i < 5; i++) await push('web', [`later ${i}`]);
  await sleep(9000);
  await state('3 second hit');
  const at = () => js(`(() => { const v = document.querySelector('cdk-virtual-scroll-viewport').getBoundingClientRect();
    const r = document.querySelector('.line-row.current')?.getBoundingClientRect();
    return r ? [Math.round(r.top - v.top), r.bottom <= v.bottom + 1] : 'not rendered'; })()`);
  report('3 list on the hit', await at());
  for (let i = 0; i < 5; i++) await push('web', [`newest ${i}`]);
  await sleep(2500);
  report('3 stays while newer arrive', await at());
  report('3 next disabled at the newest', await disabled('.next-breakpoint'));
  await type('.debug-filter input', 'healthcheck 200');
  await pickLine('healthcheck 200');
  await key('Home', 36);
  await type('.debug-filter input', 'healthcheck');
  await act('.debug-bar .next-breakpoint');
  await state('3 next breakpoint');

  // After Stop: a search of the recorded lines, and a refusal.
  await act('.debug-bar .stop');
  await setPoint('1', 'the line reaching', 'password=\\S+');
  report('4 marked after Stop, no hit', [await text('.debug-bar .breakpoint'), await marked(), await disabled('.debug-breakpoint .arm')]);
  await setPoint('1', 'the line reaching', 'broken(');
  report('4 refused', await text('.banner.refused'));
  report('4 the old one stays', await marked());
  await act('.debug-breakpoint .remove');
  report('4 removed', [await marked(), await count('.debug-breakpoint .remove')]);

  // The stepper, the input and a top-level stage.
  await view('Stepper');
  await setPoint('3', 'a line reaches');
  report('5 tree row says it', await text('.debug-tree [data-path="3"]'));
  await act('.debug-bar .record'); await sleep(900);
  await push('web', ['stepper line']);
  await sleep(3000);
  await state('5 hit in the stepper');
  await shot(`stepper-${scheme}`);
  // Another tab, or the page opened later.
  await open();
  await state('6 opened anew');
  await setPoint('0', 'the line reaching', '^needle$');
  await push('web', ['hay', 'needle']);
  await sleep(3000);
  await state('6 the input');

  await view('Flow');
  await size(390, 800, true);
  await open();
  await act('.debug-bar .breakpoint');
  await sleep(500);
  report('7 390 px: overflow', await js('document.documentElement.scrollWidth > innerWidth'));
  await state('7 390 px');
  await shot(`phone-${scheme}`);
  await act('.debug-bar .stop');
  report('csp violations', await js('csp'));
} catch (e) {
  report('FAILED', e.stack);
} finally {
  report('console', problems);
  ws.close();
  edge.kill();
}
