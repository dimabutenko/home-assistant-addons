// Spike check (task 01). Needs puppeteer-core, Edge, env SPIKE_USER / SPIKE_PASSWORD of a local throwaway user.
import puppeteer from 'puppeteer-core'
const exe='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const b=await puppeteer.launch({executablePath:exe,headless:true})
for (const pfx of ['/api/hassio_ingress/testtoken','/api/hassio_ingress/other-prefix-2']) {
  const ctx=await b.createBrowserContext(); const p=await ctx.newPage()
  const errs=[], bad=[], reqs=[]
  p.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,160))})
  p.on('pageerror',e=>errs.push('PAGEERR '+String(e).slice(0,160)))
  p.on('response',r=>{const u=new URL(r.url()); reqs.push(u.pathname); if(r.status()>=400)bad.push(r.status()+' '+u.pathname)})
  const base='http://127.0.0.1:8100'+pfx
  await p.goto(base+'/',{waitUntil:'networkidle0'})
  const login=await p.evaluate(()=>({url:location.pathname,inputs:document.querySelectorAll('input').length,text:document.body.innerText.slice(0,80).replace(/\s+/g,' ')}))
  console.log('==',pfx,'\nlogin page:',JSON.stringify(login))
  console.log('API_URL:',await p.evaluate(()=>window.API_URL))
  // login through the UI
  await p.type('input[autocomplete="username"], input[name=username], #username',process.env.SPIKE_USER).catch(e=>console.log('no username field'))
  await p.type('input[type=password]',process.env.SPIKE_PASSWORD)
  await Promise.all([p.waitForNavigation({waitUntil:'networkidle0'}).catch(()=>{}),p.keyboard.press('Enter')])
  await new Promise(r=>setTimeout(r,2500))
  console.log('after login path:',await p.evaluate(()=>location.pathname),'token in storage:',await p.evaluate(()=>!!localStorage.getItem('token')))
  const cookies=(await p.cookies()).map(c=>c.name+' path='+c.path)
  console.log('cookies:',cookies.join(' | '))
  await p.goto(base+'/projects/1',{waitUntil:'networkidle0'}); await new Promise(r=>setTimeout(r,1500))
  console.log('deep link reload ->',await p.evaluate(()=>location.pathname),'logged in:',await p.evaluate(()=>!!localStorage.getItem('token')))
  const sw=await p.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistrations();return r.map(x=>x.scope)})
  console.log('service workers:',JSON.stringify(sw))
  // refresh cookie path used?
  const rr=await p.evaluate(async(b)=>{const r=await fetch(b+'/api/v2/user/token/refresh',{method:'POST',credentials:'include'});return r.status},base)
  console.log('refresh call status:',rr)
  console.log('console errors:',JSON.stringify(errs.slice(0,6)),'\nbad responses:',JSON.stringify(bad.slice(0,8)))
  console.log('requests outside prefix:',JSON.stringify([...new Set(reqs)].filter(x=>!x.startsWith(pfx)).slice(0,5)))
  await ctx.close()
}
await b.close()
