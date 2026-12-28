// Local browser fixtures exercise the real cards, details, Linux bridge, and
// Windows WebView messaging. No public API calls or user profile.
const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const origin='https://reader-fixture.invalid/'
const root=path.resolve(__dirname,'..')
const paper={title:'Hydrogeology of a study area',abstract:'Water and storage in a shallow regional aquifer.',journal:'Hydrology',field:'水文地质',authors:['A Reader'],date:'2023-09-16',tags:['水文地质'],status:'unknown',cited:17}
const first='https://arxiv.org/pdf/2401.01234v1',next='https://arxiv.org/pdf/2401.01234v2'
const books=[{...paper,doi:'10.1234/first',pdf:first,pdfs:[next]},{...paper,title:'Groundwater transport',doi:'10.1234/second'}]
async function trial(browser,linux){
 const ctx=await browser.newContext()
 try{
  const errors=[],pdfs=[],requests=[],identities=[]
  const p=await ctx.newPage()
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(5000)
  function rpc(m){
   const result={id:m.id,type:m.type,ok:true}
   if(m.type==='hello')return {...result,pdfHosts:['arxiv.org'],full:false}
   if(m.type==='pdf'){
    pdfs.push(m.url)
    identities.push(JSON.parse(JSON.stringify(m.paper||{})))
    return m.url===first?{...result,ok:false,error:'expired'}:{...result,doc:'d'.repeat(32)}
   }
   if(m.type==='fetch'){
    const u=new URL(m.url)
    if(u.searchParams.get('filter')==='doi:10.1234/second'){
     requests.push(u.hostname)
     return {...result,body:JSON.stringify({results:[{doi:'10.1234/second',locations:[{is_oa:true,pdf_url:next}]}]})}
    }
    return {...result,body:'{"results":[]}'}
   }
   if(m.type==='translate')return {...result,texts:m.texts.map(()=> '本机译文')}
   return result
  }
  await ctx.route('**/*',r=>{
   const request=r.request()
   const url=new URL(request.url())
   if(url.origin+'/'!==origin)return r.abort()
   if(url.pathname==='/rpc')return r.fulfill({json:rpc(request.postDataJSON())})
   if(url.pathname==='/pdf/')return r.fulfill({contentType:'text/html',body:'<p>Fixture</p>'})
   if(url.pathname==='/bridge.js')return r.fulfill({path:path.join(root,'linux/bridge.js')})
   if(url.pathname==='/'){
    let html=fs.readFileSync(path.join(root,'app/index.html'),'utf8')
    if(linux)html=html.replaceAll('<script ','<script type="text/x-xys" ').replace('</head>','<script src="/bridge.js"></script></head>')
    return r.fulfill({contentType:'text/html',body:html})
   }
   const file=path.join(root,'app',url.pathname)
   return fs.existsSync(file)?r.fulfill({path:file}):r.abort()
  })
  if(!linux){
   await p.exposeFunction('nativePdf',rpc)
   await p.addInitScript(()=>{
    const ev=new EventTarget()
    ev.postMessage=async m=>ev.dispatchEvent(new MessageEvent('message',{data:await window.nativePdf(m)}))
    window.chrome.webview=ev
   })
  }
  await p.addInitScript(books=>{
   localStorage.setItem('xys-papers-v4',JSON.stringify(books))
   localStorage.setItem('xys-local-v4',JSON.stringify({translate:false,auto:false,endless:false,following:[],holdFeed:true}))
  },books)
  await p.goto(origin+(linux?'#'+'s'.repeat(43):''))
  assert.equal(await p.locator('.paper .haspdf').first().innerText(),'PDF')
  await p.locator('.paper .haspdf').first().click()
  await p.waitForFunction(url=>JSON.parse(localStorage['xys-papers-v4']).some(x=>x.pdf===url),next)
  assert.deepEqual(pdfs,[first,next])
  assert.deepEqual(identities,[0,0].map(i=>({title:books[i].title,doi:books[i].doi})))
  assert.deepEqual(requests,[])
  assert.equal(ctx.pages().length,linux?2:1,'reserve one tab for retries')
  await p.locator('[data-act=read].text[data-val="10.1234/second"]').click()
  const action=p.locator('.readfoot [data-act=pdf]')
  assert.equal(await action.innerText(),'查找开放 PDF')
  await action.click()
  await p.waitForFunction(()=>document.querySelector('.readfoot [data-act=pdf]')?.textContent.includes('PDF 对照阅读'))
  assert.deepEqual(requests,['api.openalex.org'])
  assert.deepEqual(pdfs,[first,next,next])
  assert.deepEqual(identities.at(-1),{title:books[1].title,doi:books[1].doi})
  assert.equal(ctx.pages().length,linux?3:1)
  const target={title:books[1].title,doi:books[1].doi,startPage:7,expectedHash:'a'.repeat(64)}
  await p.evaluate(async({target,link})=>{
   const paper={...target,path:'/must-not-be-sent',question:'This stays local'}
   const session=window.XysPdfSession?.(paper)
   if(session){try{await session.read(link)}finally{session.finish()}}
   else await window.LocalReader.pdf(link,paper)
  },{target,link:next})
  assert.deepEqual(identities.at(-1),target)
  assert.deepEqual(errors,[])
  console.log('PASS · '+(linux?'Linux':'Windows')+' bridge, PDF card fallback, one tab, click-to-search and successful URL cache')
 }finally{await ctx.close()}
}
async function run(){
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':'/usr/bin/google-chrome')})
 try{await trial(browser,false);await trial(browser,true)}finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
