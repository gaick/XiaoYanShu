const {chromium}=require('playwright-core')
const path=require('path'),fs=require('fs'),cp=require('child_process'),assert=require('assert'),crypto=require('crypto')
process.chdir(__dirname)
;(async()=>{
const folder=path.resolve(process.env.XYS_FULL?'../xys7/full':'../translate/portable'), exe=path.join(folder,'python.exe')
const src=path.resolve(process.argv[2]||'attention.pdf')
const prefix=process.argv[3]||'att'
const pdf=fs.readFileSync(src)
const layout=JSON.parse(cp.execFileSync(exe,['-I','-u','pdf_layout.py',src],{cwd:folder,windowsHide:true,maxBuffer:100e6}))
assert(layout.ok)
global.window=global;require('../app/typography.js');const invalid=XysType.split(layout.pages[1].blocks[2].text)
layout.pages.forEach((p,i)=>{if(i!==1)p.blocks=[]})
let fail=true
const requests=[]
const translation=cp.spawn(exe,['-I','-u','worker.py'],{cwd:folder,windowsHide:true})
const start=Date.now()
console.log('loaded',layout.pages.length,layout.pages.map(p=>p.blocks.length))
translation.stderr.on('data',s=>console.log(s.toString()))
const waiters=new Map()
require('readline').createInterface({input:translation.stdout}).on('line',s=>{let v=JSON.parse(s);waiters.get(v.id)(v);waiters.delete(v.id)})
const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'})
try{
const p=await b.newPage({viewport:{width:1440,height:950}})
p.setDefaultTimeout(12000)
let calls=0,errors=[]
p.on('pageerror',e=>{errors.push(e.message);console.log(e.stack)})
p.on('console',e=>{if(e.type()==='error')console.log('browser error',e.text().slice(0,160))})
const origin='https://pdf.xiaoyanshu.invalid/'
await p.route('**/*',async r=>{
 const url=r.request().url();if(!url.startsWith(origin))return r.abort()
 const rel=url.slice(origin.length)
 if(rel==='seed')return r.fulfill({contentType:'text/html',body:'<main></main>'})
 if(rel==='document.json')return r.fulfill({json:{name:path.basename(src),startPage:2,hash:crypto.createHash('sha256').update(pdf).digest('hex'),size:pdf.length}})
 if(rel==='glossary.js')return r.fulfill({path:path.resolve('../app/glossary.js')})
 if(['model.css','model.js','archive.js'].includes(rel))return r.fulfill({path:path.resolve('../app',rel)})
 if(rel==='typography.js')return r.fulfill({path:path.resolve('../app/typography.js')})
 if(rel==='document.pdf')return r.fulfill({contentType:'application/pdf',body:pdf})
 return r.fulfill({path:path.resolve('../app/pdf',rel),contentType:rel.endsWith('.mjs')?'application/javascript':undefined})
})
await p.exposeFunction('native',async m=>{
 if(m.type==='layout')return {...layout,type:m.type,id:m.id}
 if(m.type==='translate'){
  calls++
  requests.push(...m.texts)
  return {ok:true,id:m.id,type:m.type,texts:m.texts.map(t=>t===invalid.body&&fail?t:'有效中文译文')}

 }
 return {ok:true,id:m.id,type:m.type}
})
await p.addInitScript(()=>{
 const ev=new EventTarget()
 ev.postMessage=async m=>ev.dispatchEvent(new MessageEvent('message',{data:await window.native(m)}))
 window.chrome.webview=ev
})

await p.goto(origin+'seed')
await p.evaluate(({hash,n})=>new Promise((ok,no)=>{
 const r=indexedDB.open('XYS-PDF',1)
 r.onupgradeneeded=()=>r.result.createObjectStore('translations')
 r.onsuccess=()=>{
  const x=r.result.transaction('translations','readwrite')
  const target=x.objectStore('translations')
  for(const ver of ['5.0','7.0-lite']){
   target.put(Array.from({length:n},()=>ver==='5.0'?'错误的旧版本缓存':{src:'wrong',zh:'错误的新缓存'}),'layout-'+ver+':'+hash+':1')
  }
  x.oncomplete=()=>{r.result.close();ok()}
  x.onabort=no
 }
}),{hash:crypto.createHash('sha256').update(pdf).digest('hex'),n:layout.pages[1].blocks.length})
if(process.env.XYS_FULL)await p.addInitScript(()=>window.XYS_FULL=true)
await p.goto(origin+'index.html')
await p.waitForFunction(()=>document.getElementById('toggle').innerText.includes('重试'))
assert.equal(await p.locator('#page').inputValue(),'2')
assert.equal(requests.length,6)
assert((await p.locator('#progress').textContent()).includes('5/6'))
await p.waitForSelector('.row[data-page="2"] .para')
assert.equal(await p.locator('.para').count(),5)
fail=false
await p.locator('#toggle').click()
await p.waitForFunction(()=>document.getElementById('toggle').textContent.includes('已完成'))
assert.equal(requests.length,7)
assert.equal(requests[6],invalid.body)
assert.equal(await p.locator('.para').count(),6)
assert(!/错误的/.test(await p.locator('#pages').textContent()))
assert.deepEqual(errors,[])
console.log('PASS stale version and equal-length cache mismatch, startup page 2, untranslated English detected, only missed paragraph retried')
}finally{translation.stdin.end();await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
