// Task 02 check. Needs puppeteer-core and Edge; no credentials: the page must sign in by itself.
// Usage: node autologin-check.mjs   (front proxy mimicking ingress on 127.0.0.1:8100, see spike/test-front.conf)
// Vikunja rate-limits requests per IP (HTTP 429, also on websocket handshakes): wait about a minute between runs. WebSocket handshake errors are ignored here for that reason (checked separately: 101 under both prefixes).
import puppeteer from 'puppeteer-core'
const exe = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const b = await puppeteer.launch({executablePath: exe, headless: true})
let fail = 0, step = 'start'
const check = (name, ok, extra = '') => { console.log(ok ? 'PASS' : 'FAIL', name, extra); if (!ok) fail++ }
const settle = () => new Promise(r => setTimeout(r, 2500))
let first = true
for (const pfx of ['/api/hassio_ingress/testtoken', '/api/hassio_ingress/other-prefix-2']) {
  if (!first) { console.log('waiting 70 s for the Vikunja login rate limit'); await new Promise(r => setTimeout(r, 70000)) }
  first = false
  console.log('==', pfx)
  const ctx = await b.createBrowserContext(); const p = await ctx.newPage()
  const errs = [], logins = [], bad = []
  p.on('console', m => { if (m.type() === 'error' && !m.text().startsWith('WebSocket connection')) errs.push(m.text().slice(0, 160)) })
  p.on('pageerror', e => errs.push('PAGEERR ' + String(e).slice(0, 160)))
  p.on('response', r => { const u = new URL(r.url()); if (r.status() >= 400) bad.push(step + ': ' + r.status() + ' ' + u.pathname.slice(pfx.length)); if (u.pathname.endsWith('/_autologin') || u.pathname.endsWith('/token/refresh')) logins.push(r.status() + ' ' + u.pathname) })
  const base = 'http://127.0.0.1:8100' + pfx
  const state = () => p.evaluate(() => ({path: location.pathname, token: !!localStorage.getItem('token'), login: !!document.querySelector('input[type=password]')}))
  await p.goto(base + '/', {waitUntil: 'networkidle0'}); await settle()
  let s = await state()
  check('first load: signed in, no login page', s.token && !s.login && !s.path.endsWith('/login'), JSON.stringify(s))
  check('first load: auto-login call made once', logins.filter(x => x.includes('_autologin')).length === 1, JSON.stringify(logins))
  step = 'deeplink'
  await p.goto(base + '/projects/1', {waitUntil: 'networkidle0'}); await settle()
  s = await state(); check('deep link reload stays signed in', s.token && !s.login, JSON.stringify(s))
  const n = logins.filter(x => x.includes('_autologin')).length
  check('no second auto-login while token valid', n === 1, 'count=' + n)
  step = 'deltoken'
  await p.evaluate(() => localStorage.removeItem('token'))
  await p.goto(base + '/', {waitUntil: 'networkidle0'}); await settle()
  s = await state(); check('token deleted: signs in again', s.token && !s.login, JSON.stringify(s) + ' calls=' + JSON.stringify(logins.slice(-2)))
  step = 'expiry'
  // expiry: replace token with an expired-looking one; script refreshes through the cookie
  await p.evaluate(() => { const h = btoa('{"alg":"HS256","typ":"JWT"}'); const pl = btoa('{"exp":1,"iat":1}'); localStorage.setItem('token', h + '.' + pl + '.x') })
  const before = logins.length
  await p.goto(base + '/', {waitUntil: 'networkidle0'}); await settle()
  s = await state(); const newer = logins.slice(before)
  check('expired token: replaced, still signed in', s.token && !s.login && newer.some(x => x.startsWith('200')), JSON.stringify(newer))
  const rr = await p.evaluate(async b => (await fetch(b + '/api/v2/user/token/refresh', {method: 'POST', credentials: 'include'})).status, base)
  check('refresh call through prefix', rr === 200, 'status=' + rr)
  check('no console errors', errs.length === 0, JSON.stringify(errs.slice(0, 4)))
  console.log('HTTP >=400 seen:', JSON.stringify(bad))
  await ctx.close()
}
await b.close()
console.log(fail ? fail + ' FAILED' : 'ALL PASSED'); process.exit(fail ? 1 : 0)
