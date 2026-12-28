// Run in an isolated browser profile. No real paper, service or personal state.
const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const path=require('node:path'),{pathToFileURL}=require('node:url')
;(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME_PATH||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':'/usr/bin/google-chrome')})
 try{
  const p=await b.newPage({viewport:{width:1260,height:890}})
  p.setDefaultTimeout(5000)
  const errors=[],sent=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.route(/^https?:/,r=>r.abort())
  let deny=true
  await p.exposeFunction('native',m=>{
   const out={id:m.id,ok:true,type:m.type}
   if(m.type==='pdf')return deny?{...out,ok:false,error:'来源网站要求浏览器验证。'}:out
   if(m.type==='fetch')return {...out,body:JSON.stringify({results:[]})}
   if(!m.type.startsWith('storage'))return out
   sent.push(m.type)
   if(m.type!=='storageStatus')assert.equal(m.ticket,'ok')
   const purge=m.type==='storagePurge'
   return {...out,ticket:'ok',count:purge?0:2,temp:0,engines:657103935,other:purge?0:523499312,pdf:314578,reading:4508870,freed:purge?523499312:0}
  })
  await p.addInitScript(()=>{
   const ev=new EventTarget()
   ev.postMessage=async m=>ev.dispatchEvent(new MessageEvent('message',{data:await window.native(m)}))
   window.chrome.webview=ev
   window.XYS_WINDOWS=window.XYS_FULL=true
   localStorage.setItem('xys-local-v4',JSON.stringify({translate:false,saved:['10.1100/body'],endless:false,auto:false,following:[],holdFeed:true}))
   localStorage.setItem('xys-papers-v4',JSON.stringify([{title:'Time series forecasting with Transformers',journal:'Computer Science',date:'2026-01-03',authors:['A Reader'],tags:['机器学习'],doi:'10.1100/body',status:'unknown',pdf:'https://arxiv.org/pdf/2401.12345',abstract:'A comparison of time series forecasting models.'}]))
  })
  await p.goto(pathToFileURL(path.resolve(__dirname,'../app/index.html')).href)
  await p.locator('[data-act=read].text').first().click()
  await p.locator('.readfoot [data-act=pdf]').click()
  await p.waitForSelector('.pdf-help')
  assert((await p.locator('.pdf-help').innerText()).includes('验证'))
  assert.equal(await p.locator('.pdf-help a').getAttribute('href'),'https://arxiv.org/pdf/2401.12345')
  const shot=async key=>{if(process.argv[2])await p.screenshot({path:process.argv[2]+key+'.png'})}
  await shot('help')
  deny=false
  await p.locator('.pdf-options button').last().click()
  await p.waitForSelector('.pdf-help',{state:'detached'})
  await p.locator('.readhead [data-act=close]').click()
  await p.evaluate(async()=>{
   window.testDb=async (name,store,fn)=>new Promise((ok,no)=>{
    const req=indexedDB.open(name,1)
    req.onupgradeneeded=()=>req.result.createObjectStore(store)
    req.onsuccess=()=>{
     const db=req.result,tx=db.transaction(store,'readwrite')
     const out=fn(tx.objectStore(store))
     tx.oncomplete=()=>{db.close();ok(out?.result)};tx.onabort=no
    }
    req.onerror=no
   })
   await testDb('XYS-PDF','translations',t=>t.put([{src:'A',zh:'原有进度'}],'layout-8.0-full:test:0'))
   await testDb('XiaoYanShuReading','abstracts',t=>{
    const add=(id,more)=>t.put({doi:'10.1100/'+id,source:'A',version:7,abstract:'B',translation:'',zh:[],...more})
    add('orphan|7-full',{})
    add('saved|7-lite',{zh:['','已完成']})
    add('translated|7-full',{translation:'中文标题'})
    add('unknown|7-lite',{version:6})
   })
  })
  const snapshot=()=>p.evaluate(async()=>({
   local:[localStorage['xys-local-v4'],localStorage['xys-papers-v4']],
   papers:await testDb('XiaoYanShuReading','abstracts',t=>t.getAll()),
   pages:await testDb('XYS-PDF','translations',t=>t.getAll())
  }))
  const before=await snapshot()
  await p.locator('[data-act=settings].railitem').click()
  await p.locator('[data-act=storage]').click()
  await p.waitForSelector('#space-clear:enabled')
  await shot('storage')
  for(const width of [390,1260]){
   await p.setViewportSize({width,height:810})
   assert(await p.evaluate(()=>document.querySelector('#storage').scrollWidth<=document.querySelector('#modal').clientWidth+1))
  }
  p.once('dialog',d=>d.dismiss())
  await p.click('#space-clear')
  assert.deepEqual(await snapshot(),before)
  p.once('dialog',d=>d.accept())
  await p.click('#space-clear')
  await p.waitForFunction(()=>document.querySelector('#storage [role=status]').textContent.includes('已清理'))
  const expected={...before,papers:before.papers.filter(r=>r.doi!=='10.1100/orphan|7-full')}
  assert.deepEqual(await snapshot(),expected)
  p.once('dialog',d=>d.dismiss())
  await p.click('#space-purge')
  assert.deepEqual(sent,['storageStatus','storageClear'])
  p.once('dialog',d=>d.accept())
  await p.click('#space-purge')
  await p.waitForFunction(()=>document.querySelector('#storage [data-size=other]').textContent==='0 B')
  assert.deepEqual(sent,['storageStatus','storageClear','storagePurge'])
  assert.deepEqual(await snapshot(),expected)
  assert.deepEqual(errors,[])
  console.log('PASS PDF challenge, manual retry, storage UI, cancel/confirm, selective cleanup, preserved reader and library')
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
