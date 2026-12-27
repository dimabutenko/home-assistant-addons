// The debugger page (task 66) in headless Edge over the DevTools protocol, against a patched Alloy. Run by run.sh.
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
const tree = () => all('.debug-tree .pick');
const middle = () => text('.debug-step');
const goTo = async (path) => act(`.debug-tree [data-path="${path}"]`);
const current = () => text('.debug-tree .pick.current');

try {
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `try { localStorage.setItem('alloy-graph.debug.view', 'stepper'); } catch {} window.csp = []; addEventListener('securitypolicyviolation', (e) => csp.push(e.violatedDirective + ' ' + e.blockedURI))`,
  });
  await size(1500, 900);

  await open('');
  report('1 link in the top bar', await js(`document.querySelector('.navbar .debugger')?.getAttribute('href')`));
  await act('.navbar .debugger');
  await sleep(1500);
  report('1 state', await text('.debug-state'));
  report('1 tree of the files', await tree());
  await shot(`empty-${scheme}`);

  await act('.debug-bar .record'); await sleep(900);
  report('2 state', await text('.debug-state'));
  await push('web', ['login user=bob password=hunter2 ok']);
  await push('noisy', ['noise 1']);
  await push('app_cam', ['GET /healthcheck 200']);
  await push('app_cam', ['frame stored']);
  await push('app_router', ['[1] E boom', ' at trace line', '[2] I fine']);
  await sleep(1500);
  report('2 right away', await lines());
  await sleep(9000);
  report('3 endings', await lines());
  report('3 state', await text('.debug-state'));

  await pickLine('login user');
  report('4 tree', await tree());
  await act('.debug-bar .next-change');
  report('4 next change', [await current(), await middle()]);
  report('4 marks', await all('.io mark'));
  await shot(`changed-${scheme}`);
  await key('ArrowRight', 39);
  report('4 Right', await current());
  await key('ArrowLeft', 37);
  report('4 Left', await current());
  await key('Home', 36);
  report('4 Home', [await current(), await middle()]);

  await pickLine('noise 1');
  await goTo('4');
  report('5 dropped by match', [await current(), await middle()]);
  await pickLine('healthcheck');
  report('5 dropped inside a match', await tree());
  await goTo('5.1');
  report('5 stage', await middle());
  await shot(`dropped-${scheme}`);
  await act('.debug-tree .arrow[aria-label="Inner stages of 5"]');
  await goTo('5');
  report('5 the match around', await text('.io .note'));
  report('5 closed by the arrow', [await current(), (await tree()).length]);
  await act('.debug-tree .arrow[aria-label="Inner stages of 5"]');

  await pickLine('at trace line');
  await goTo('2.1');
  report('6 joined', [await current(), await middle()]);
  await pickLine('[1] E boom');
  await goTo('2.2');
  report('6 first line of the block', [await current(), await middle()]);

  await checkLine('frame stored');
  await checkLine('healthcheck');
  await goTo('5');
  report('7 several lines', [await tree(), await count('.io'), await text('.debug-lines .where')]);
  await shot(`several-${scheme}`);

  await type('.debug-filter input', 'frame');
  report('8 filter', [await lines(), await text('.debug-lines .where')]);
  await key('ArrowRight', 39);
  await type('.debug-filter input', '');

  await goTo('1');
  await act('.open-editor');
  await sleep(1200);
  report('9 editor', [await js('location.hash'), await text('.details h2')]);
  await open();
  await pickLine('frame stored');
  await goTo('5.3');
  await act('.open-editor');
  await sleep(1200);
  report('9 editor, inner stage', [await js('location.hash'), await text('.details h2'), await count('.stages .row')]);
  await shot(`editor-${scheme}`);

  await open('#/process/loki.process.journal');
  report('9 link of the stage page', await js(`document.querySelector('.debug-link a')?.getAttribute('href')`));
  await act('.debug-link a');
  await sleep(1500);
  report('9 recording stays', [await text('.debug-state'), (await lines()).length]);

  // Virtual scroll: rows added on top do not move a list which is scrolled down.
  for (let i = 0; i < 12; i++) await push('web', Array.from({ length: 10 }, (_, j) => `bulk ${i}-${j}`));
  await sleep(2500);
  const top = () => js(`(() => { const v = document.querySelector('cdk-virtual-scroll-viewport'); const y = v.getBoundingClientRect().top;
    const row = [...v.querySelectorAll('.line-row')].find((r) => r.getBoundingClientRect().bottom > y + 1);
    return [v.scrollTop, row?.querySelector('.text').textContent]; })()`);
  await js(`document.querySelector('cdk-virtual-scroll-viewport').scrollTop = 1000`);
  await sleep(500);
  report('10 scrolled', await top());
  await push('web', ['added on top 1', 'added on top 2', 'added on top 3']);
  await sleep(2500);
  report('10 after three more lines', await top());
  report('10 rows in the DOM', [await count('.line-row'), await text('.debug-lines .where')]);
  await js(`document.querySelector('cdk-virtual-scroll-viewport').scrollTop = 0`);

  await act('.debug-component mat-select');
  await act('mat-option:nth-of-type(2)');
  await sleep(1200);
  report('11 other component', [await js('location.hash'), await text('.banner.elsewhere'), await text('.debug-state'), await tree(),
    await count('.line-row'), await js(`document.querySelector('.debug-bar .record')?.disabled`)]);
  await act('.banner.elsewhere a');
  await sleep(1200);

  // A reload while recording.
  for (const dir of ['config', 'running']) {
    const file = `${work}/${scheme}/${dir}/journal.alloy`;
    writeFileSync(file, readFileSync(file, 'utf8').replace('site = "home"', 'site = "house"'));
  }
  report('12 reload', (await fetch('http://127.0.0.1:12438/-/reload')).status);
  await sleep(500);
  await push('web', ['after the reload']);
  await sleep(2500);
  report('12 state', [await text('.debug-state'), (await lines()).length]);
  report('12 old stages stay', await (async () => { await goTo('3'); return text('.debug-step app-source'); })());
  await shot(`reloaded-${scheme}`);

  await act('.debug-bar .record'); await sleep(900);
  await push('web', ['held at stop']);
  await push('app_router', ['[3] W held']);
  await sleep(1200);
  await act('.debug-bar .stop');
  report('13 stopped', [await text('.debug-state'), await lines()]);
  await sleep(6500);
  report('13 later', await lines());
  await act('.debug-bar .clear');
  report('14 cleared', [await text('.debug-state'), (await lines()).length, await middle()]);

  await act('.debug-bar .record'); await sleep(900);
  await push('web', ['phone password=abc line']);
  await push('app_cam', ['phone healthcheck']);
  await sleep(7500);
  await pickLine('phone password');
  await goTo('1');
  await size(390, 800, true);
  await sleep(500);
  report('15 390 px: overflow, order (tops of list, tree, stage)', await js(`[document.documentElement.scrollWidth > innerWidth,
    document.querySelector('.debug-body').scrollWidth > document.querySelector('.debug-body').clientWidth,
    ...['.debug-lines', '.debug-tree', '.debug-step'].map((s) => Math.round(document.querySelector(s).getBoundingClientRect().top))]`));
  report('15 390 px: list', await lines());
  await shot(`phone-${scheme}`);
  await js(`document.querySelector('.debug-step').scrollIntoView()`);
  await sleep(400);
  await shot(`phone-step-${scheme}`);
  await act('.debug-bar .stop');
  await open('#/process/loki.process.journal');
  report('16 390 px, stage page: Settings inside the bar, link to the debugger', await js(`(() => {
    const b = document.querySelector('.navbar .component-settings').getBoundingClientRect();
    return [b.right <= document.querySelector('.navbar nav').getBoundingClientRect().right, !!document.querySelector('.debug-link a')]; })()`));
  await shot(`phone-editor-${scheme}`);
  report('csp violations', await js('csp'));
} catch (e) {
  report('FAILED', e.stack);
} finally {
  report('console', problems);
  ws.close();
  edge.kill();
}
