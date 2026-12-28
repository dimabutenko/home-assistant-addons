// The blocks in the debugger page (task 83) in headless Edge over the DevTools protocol, against a patched Alloy. Run by
// run.sh. Usage: node check.mjs <work folder> <light|dark>. The lines are made up.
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
const middle = () => text('.debug-step');

/** The tree as it is shown: the rows of the blocks between those of the stages. */
const tree = () => all('.debug-tree > ul:not(.debug-path) > li');
const goTo = async (path) => act(`.debug-tree [data-path="${path}"]`);
const current = () => text('.debug-tree .pick.current');
const frames = () => all('.flow-frame.block');
const inEditor = async (name, path, line = 'login') => {
  await open();
  await pickLine(line);
  await goTo(path);
  report(`${name} link`, await js(`document.querySelector('.debug-step .open-editor')?.getAttribute('href')`));
  await act('.debug-step .open-editor');
  await sleep(1200);
  report(`${name} editor`, [await js('location.hash'), await text('.details h2')]);
};

try {
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `try { if (!localStorage.getItem('alloy-graph.debug.view')) localStorage.setItem('alloy-graph.debug.view', 'stepper'); } catch {} window.csp = []; addEventListener('securitypolicyviolation', (e) => csp.push(e.violatedDirective + ' ' + e.blockedURI))`,
  });
  await size(1500, 900);

  await open();
  report('1 tree before Record', await tree());
  await shot(`before-${scheme}`);

  await act('.debug-bar .record'); await sleep(900);
  await push('app_photo', ['login password=hunter2 secret ok']);
  await push('web_front', ['GET / password=abc']);
  await sleep(8000);
  report('2 endings', await lines());
  await pickLine('login');
  report('2 tree', await tree());
  await goTo('3');
  report('2 stage of a slot', await middle());
  await goTo('4');
  await shot(`stepper-${scheme}`);
  await key('ArrowRight', 39);
  report('2 Right passes the row of a block', await current());

  // Positions: 1 match and 1.1 of the definition, 2 the slot, 3 of the definition after it; then 4 the match with a
  // place (4.1) and a stage of its own (4.2), and 5.
  await inEditor('3 definition', '1.1');
  await inEditor('3 slot', '2');
  await inEditor('3 after the slot', '3');
  await inEditor('3 place in a match', '4.1', 'GET /');
  await inEditor('3 after a place in a match', '4.2', 'GET /');
  await inEditor('3 after the places', '5');

  await open();
  await act('mat-button-toggle[value="flow"] button');
  await sleep(1500);
  report('4 frames without a line', await frames());
  await pickLine('login');
  report('4 frames', await frames());
  report('4 cards', await all('.flow-card'));
  await act('.flow-card[data-node="3"]');
  await act('.zoom .fit');
  await sleep(500);
  await shot(`flow-${scheme}`);
  report('4 faded frames', await all('.flow-frame.block.faded'));
  await pickLine('GET /');
  report('4 faded frames of the other line', await all('.flow-frame.block.faded'));
  report('4 frames of the other line', await frames());
  await act('.zoom .fit');
  await sleep(500);
  await shot(`flow-match-${scheme}`);
  report('4 boxes inside their frames', await js(`(() => { const r = (e) => e.getBoundingClientRect();
    return [...document.querySelectorAll('.flow-frame.block')].map((f) => { const a = r(f);
      return [...document.querySelectorAll('.flow-card, .flow-frame')].filter((c) => { const b = r(c);
        return c !== f && b.left >= a.left && b.right <= a.right && b.top >= a.top && b.bottom <= a.bottom; })
        .map((c) => c.getAttribute('data-node')).join(' '); }); })()`));

  await size(390, 800, true);
  await open();
  await pickLine('login');
  await act('.zoom .fit');
  await shot(`phone-flow-${scheme}`);
  await act('mat-button-toggle[value="stepper"] button');
  await sleep(500);
  report('5 phone tree', await tree());
  report('5 overflow', await js('document.documentElement.scrollWidth - innerWidth'));
  await shot(`phone-stepper-${scheme}`);
  await size(1500, 900);

  await open('#/debug/loki.process.other');
  report('6 without blocks', [await tree(), await count('.group.block')]);
  report('7 csp', await js('window.csp'));
  report('7 console', problems);
} catch (e) {
  report('FAILED', e.stack);
} finally {
  ws.close();
  edge.kill();
}
