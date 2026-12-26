// Drives the block editor in headless Edge over the DevTools protocol. Run by run.sh.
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
const field = '.details [data-field="expression"]';
const value = () => valueOf(`${field} textarea, ${field} input`);
const result = () => valueOf(`${D} .result`);
const chips = () => all(`${D} .chip`);
const focused = () => js(`(() => { const e = document.activeElement;
  return [e.tagName, e.className.split(' ').filter((c) => !/^(mat|mdc|cdk|ng)/.test(c)).join('.'), e.innerText?.replace(/\\s+/g, ' ').trim().slice(0, 40)]; })()`);
const insert = async (value) => { await send('Input.insertText', { text: value }); await sleep(150); };
const enter = () => key('Enter', 13, '\r');
const tab = () => key('Tab', 9);
/** Tabs until the focused element matches. */
const tabTo = async (selector, limit = 60) => {
  for (let i = 0; i < limit; i++) {
    if (await js(`document.activeElement.matches(${JSON.stringify(selector)})`)) return i;
    await tab();
  }
  report('NOT REACHED BY TAB', selector);
};
const size = (width, height, mobile = false) =>
  send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });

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
  const original = await value();
  report('1 field, pencil', [original, await count(`${field} .edit-regex`)]);
  await shot(`field-${scheme}`);

  await act(`${field} .edit-regex`);
  report('2 opened: chips, result', [await chips(), await result()]);
  await act(`${D} .apply`);
  report('2 apply without an edit: same value, not dirty', [(await value()) === original, await count('.details .views.concealed')]);

  await act(`${field} .edit-regex`);
  await byText(`${D} .chip`, 'text');
  await shot(`editor-${scheme}`);
  await type(`${D} input.value`, 'BPF id=');
  report('3 text edited', await result());
  await act(`${D} .add`);
  report('3 list: focus, offers', [await focused(), await count(`${D} .offer`)]);
  await type(`${D} .search`, 'does not');
  report('3 searched', await all(`${D} .offer b`));
  await type(`${D} .search`, '');
  await shot(`add-${scheme}`);
  await byText(`${D} .offer`, 'Spaces');
  report('3 added: result, focus', [await result(), await focused()]);
  await act(`${D} .earlier`);
  report('3 moved left', await result());
  await act(`${D} .delete`);
  report('3 deleted', await result());
  await byText(`${D} .chip`, 'one of words');
  await type(`${D} textarea.value`, 'LOAD\nUNLOAD\nPIN');
  await act(`${D} .capture button`);
  await type(`${D} input.name`, 'op !x');
  report('3 words, captured, named', [await result(), await valueOf(`${D} input.name`)]);
  await shot(`words-${scheme}`);
  await act(`${D} .or`);
  report('3 or', await result());
  await act(`${D} .ignore-case button`);
  report('3 ignore case', await result());
  await act(`${D} .cancel`);
  report('4 cancelled: value kept, windows', [(await value()) === original, await count(D)]);

  await act(`${field} .edit-regex`);
  await type(`${D} .result`, '^10.0.0.7 (a');
  report('5 typed, not a regex', [await all(`${D} .raw-reason`), await count(`${D} .chip`)]);
  await type(`${D} .result`, '^10.0.0.7$');
  report('5 address: chips, loose', [await chips(), await count(`${D} .chip.loose`)]);
  await act(`${D} .chip.loose`);
  report('5 warning', await text(`${D} .settings .warning`));
  await shot(`dot-${scheme}`);
  await act(`${D} .real-dot`);
  report('5 one dot made real', await result());

  // Escape and a click beside the window do not lose a change.
  await key('Escape', 27);
  await js(`document.querySelector('.cdk-overlay-backdrop').click()`);
  await sleep(300);
  report('5 escape and backdrop with a change: windows', await count(D));
  await act(`${D} .apply`);
  report('6 applied: value, windows', [await value(), await count(D)]);
  await act(`${field} .edit-regex`);
  await key('Escape', 27);
  await sleep(300);
  report('6 escape without a change: windows', await count(D));

  // A save goes through `alloy validate`.
  report('7 buttons', await all('.details .footer button'));
  await byText('.details .footer button', 'Review changes');
  await sleep(1500);
  await byText('.details button', 'Save');
  await sleep(2500);
  await open();
  await stage(0);
  report('7 saved, read again', await value());

  await stage(1);
  await act(`${field} .edit-regex`);
  report('8 raw: reason, chips', [await all(`${D} .raw-reason`), await count(`${D} .chip`)]);
  await shot(`raw-${scheme}`);
  await act(`${D} .cancel`);

  // The keyboard alone: from the field to the pencil, a block, the list, Apply.
  await stage(0);
  await js(`document.querySelector('${field} textarea, ${field} input').focus()`);
  await tab();
  report('9 tab from the field', await js(`document.activeElement.getAttribute('aria-label')`));
  await enter();
  await sleep(400);
  report('9 opened: focus', await focused());
  await tabTo('.chip');
  await enter();
  report('9 block chosen', await text(`${D} .settings h3`));
  await tabTo('.add');
  await enter();
  await insert('line end');
  await enter();
  await sleep(300);
  report('9 added by keys: result, focus', [await result(), await focused()]);
  await tabTo('.settings .delete');
  await enter();
  await sleep(300);
  report('9 deleted by keys: result, focus', [await result(), await focused()]);
  await tabTo('.apply');
  await enter();
  await sleep(400);
  report('9 closed: focus', await js(`document.activeElement.getAttribute('aria-label')`));

  await open('#/rules/loki.relabel.journal');
  await act('.rules .pick');
  const regex = '.details [data-field="regex"]';
  report('10 rule: value, pencil', [await valueOf(`${regex} input`), await count(`${regex} .edit-regex`)]);
  await act(`${regex} .edit-regex`);
  report('10 rule editor', [await text(`${D} .note`), await chips(), await count(`${D} .chip.loose`)]);
  await shot(`rule-${scheme}`);
  await act(`${D} .cancel`);

  await size(390, 800, true);
  await open();
  await stage(0);
  await act(`${field} .edit-regex`);
  const fits = () => js(`[innerWidth, document.documentElement.scrollWidth > innerWidth,
    [...document.querySelectorAll('.mat-mdc-dialog-surface, mat-dialog-content')].some((e) => e.scrollWidth > e.clientWidth)]`);
  await type(`${D} .result`, '^(?:\\S+ \\S+ (?P<level>DEBUG|INFO|WARNING|ERROR) |\\[[IWEF]\\d{4} )');
  await shot(`phone-${scheme}`);
  await byText(`${D} .chip`, 'one of words');
  report('11 390 px: width, page overflow, window overflow', await fits());
  await js(`document.querySelector('${D} .settings').scrollIntoView()`);
  await sleep(300);
  await shot(`phone-block-${scheme}`);
  await act(`${D} .add`);
  report('11 390 px list: overflow', await fits());
  await shot(`phone-add-${scheme}`);
  report('csp violations', await js('csp'));
} catch (e) {
  report('FAILED', e.stack);
} finally {
  report('console', problems);
  ws.close();
  edge.kill();
}
