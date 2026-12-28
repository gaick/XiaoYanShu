// Run with node tests/selection9.cjs [optional path to the 22-page JUBES 5043.pdf].
// Uses a local PDFium build, Chrome + playwright-core. No network or credentials.
// Default: verify writes to IndexedDB. XYS_TEST_RELAY=1: verify Windows receipts.
const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {execFileSync}=require('node:child_process')
const {createHash}=require('node:crypto')
const root=path.resolve(__dirname,'..')
const py=process.env.XYS_TEST_PYTHON||path.join(root,process.platform==='win32'?'translate/portable/python.exe':'runtime/python/bin/python3')
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'xys-selection-'))
const run=(args)=>execFileSync(py,['-I','-B',...args],{cwd:root,windowsHide:true,maxBuffer:32*1024*1024})
const source=process.argv[2]?path.resolve(process.argv[2]):path.join(temp,'fixture.pdf')
const sample='研究区位于相互连通的两条河流之间。为验证降水变化与地下水位的联系，我们对不同位置的观测井开展了持续的地下水位测量，并对抽水期间各站点的降深进行了详细统计。'
const origin='https://pdf.xiaoyanshu.invalid/'
let browser
async function test(){
 if(!process.argv[2])run(['-c','from pathlib import Path;import runpy,sys;runpy.run_path("translate/verify_layout_public.py")["fixture"](Path(sys.argv[1]))',source])
 const layout=JSON.parse(run(['translate/layout_public.py',source]))
 assert(layout.ok,layout.error)
 const i=process.argv[2]?1:0
 const relay=process.env.XYS_TEST_RELAY==='1',receipts=[]
 const meta={name:path.basename(source),hash:createHash('sha256').update(fs.readFileSync(source)).digest('hex'),startPage:i+1}
 if(!relay)Object.assign(meta,{title:'Groundwater observation test',doi:'10.1234/example'})
 const block=layout.pages[i].blocks[1]
 const first=Array.from(block.text)
 const [l,t,,h]=block.lines[0]
 const point=(line,offset)=>{
  const [x,y,width,height]=block.lines[line]
  const xs=Buffer.from(block.glyphs[line],'base64')
  return {x:x+(offset*2>=xs.length?1:xs.readUInt16LE(offset*2)/65535)*width,y:y+height/2}
 }
 assert.equal(block.lines.length,3)
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':'/usr/bin/google-chrome')})
 const p=await browser.newPage({viewport:{width:1840,height:1200}})
 const errors=[],calls=[]
 let configured=false,failNext=false,gate
 const answer='离线模拟回复 <b>仅显示纯文本</b>', translation='仅用于验证切换的独立译文'
 p.on('pageerror',e=>errors.push(e.message))
 await p.route('**/*',r=>{
  const url=r.request().url()
  if(!url.startsWith(origin))return r.abort()
  const name=url.slice(origin.length)
  if(name==='document.pdf')return r.fulfill({path:source,contentType:'application/pdf'})
  if(name==='document.json')return r.fulfill({json:meta})
  if(['typography.js','glossary.js','model.js','model.css','archive.js'].includes(name))return r.fulfill({path:path.join(root,'app',name)})
  const filename=path.join(root,'app/pdf',name)
  if(!fs.existsSync(filename))return r.abort()
  return r.fulfill({path:filename,contentType:name.endsWith('.mjs')?'application/javascript':undefined})
 })
 await p.exposeFunction('native',m=>{
  if(m.type==='chatArchive'){
   assert(relay)
   receipts.push(m.entry)
   return {ok:true,type:m.type,id:m.id,disabled:false}
  }
  if(m.type==='layout')return {...layout,id:m.id}
  if(m.type==='translate')return {ok:true,id:m.id,texts:m.texts.map(()=>sample),backend:'opus'}
  if(m.type==='modelSave'){
   assert.equal(m.apiKey,'offline-test-value')
   assert.equal(m.baseUrl,'https://mock.invalid/v1')
   configured=true
  }
  if(m.type==='modelStatus'||m.type==='modelSave')return {ok:true,id:m.id,configured,model:'test',baseUrl:'https://mock.invalid/v1'}
  if(m.type==='modelChat'){
   assert.equal(configured,true)
   assert.equal(m.baseUrl,'https://mock.invalid/v1')
   assert(!m.prompt.includes(path.basename(source)))
   assert(!m.prompt.includes('offline-test-value'))
   calls.push(JSON.parse(m.prompt))
   if(failNext){failNext=false;return {ok:false,id:m.id,error:'模拟重试失败'}}
   if(gate)return gate.then(reply=>({ok:true,id:m.id,reply}))
   return {ok:true,id:m.id,reply:calls.at(-1).question?answer:translation}
  }
  return {ok:true,id:m.id}
 })
 await p.addInitScript(relay=>{
  window.XYS_WINDOWS=relay
  const ev=new EventTarget()
  ev.postMessage=async m=>ev.dispatchEvent(new MessageEvent('message',{data:await window.native(m)}))
  window.chrome.webview=ev
 },relay)
 await p.goto(origin+'index.html')
 const row=p.locator('.row[data-page="'+(i+1)+'"]')
 const english=row.locator('.paper').first()
 const translated=row.locator('.para').nth(1).locator('span')
 await translated.waitFor({state:'attached'})
 await p.evaluate(()=>{
  window.hits=[]
  const api=window.XysAssistant
  window.XysAssistant={...api,select:s=>{
   window.hits.push({...s,rect:s.rect.toJSON()})
   api.select(s)
  }}
 })
 const menu=p.locator('#xys-selection-menu')
 // Reading before the first turn would create an empty object store schema.
 let archiveCount=0
 const saved=async()=>relay?receipts:p.evaluate(()=>new Promise((resolve,reject)=>{
  const req=indexedDB.open('XYS-Paper-Chats',1)
  req.onerror=()=>reject(req.error)
  req.onsuccess=()=>{
   const db=req.result
   const read=db.transaction('turns').objectStore('turns').getAll()
   read.onerror=()=>reject(read.error)
   read.onsuccess=()=>{db.close();resolve(read.result)}
  }
 }))
 async function checkSave(n,sel,mode,question,reply){
  await p.waitForFunction(()=>document.querySelector('#xa-generated').textContent.includes('已存入「AI 对话」'),null,{timeout:3000})
  const entries=await saved()
  assert.equal(entries.length,n,'save each successful reply once')
  const entry=entries.find(e=>e.mode===mode&&e.quote===sel.text&&e.reply===reply&&e.question===(question||''))
  assert(entry,'question, quote and reply should be archived together')
  assert.equal(entry.name,meta.name)
  assert.equal(entry.hash,meta.hash)
  assert.equal(entry.page,sel.page)
  assert.equal(entry.paragraph,sel.block+1)
  assert.equal(entry.side,sel.side)
  assert.equal(entry.model,'test')
  if(meta.title){assert.equal(entry.title,meta.title);assert.equal(entry.doi,meta.doi)}
  else assert(entry.title,'local document must have a filename or a detected title')
  assert(!JSON.stringify(entry).includes('offline-test-value'))
  for(const key of ['prompt','passages','apiKey','system','path'])assert(!Object.hasOwn(entry,key))
 }
 async function assistant(mode,sel,question){
  const before=calls.length
  const archived=archiveCount
  await menu.locator('[data-mode="'+mode+'"]').click({timeout:2500})
  await p.waitForSelector('#xys-assistant[open]')
  assert.equal(await p.locator('#xa-quote').textContent(),sel.text)
  assert.equal(await p.locator('#xa-output').isVisible(),false,'a fresh selection must not show another passage’s answer')
  assert.equal(await p.inputValue('#xa-question'),'')
  if(question)await p.locator('#xa-question').fill(question)
  await p.locator('#xa-source-toggle').click()
  if(!configured){
   assert.equal(await p.textContent('#xa-send'),'配置模型')
   await p.click('#xa-send')
   await p.waitForSelector('#xys-key:enabled')
   await p.fill('#xys-key','offline-test-value')
   await p.click('#xys-save')
   await p.waitForSelector('#xys-model',{state:'detached'})
   assert.equal(await p.inputValue('#xa-question'),question)
   assert.equal(await p.textContent('#xa-send'),'发送问题')
   assert((await p.textContent('#xa-info')).includes('mock.invalid'))
  }
  if(mode==='translate'){
   await p.uncheck('#xa-related')
   assert.equal(await p.locator('#xa-sources p').count(),1)
  }
  assert.equal(calls.length,before,'no API call before confirmation')
  const preview=await p.locator('#xa-sources p').allTextContents()
  assert(preview.length>0)
  await p.locator('#xa-send').click()
  await p.waitForSelector('#xa-output:visible')
  assert.equal(await p.locator('#xa-output').textContent(),question?answer:translation)
  assert.equal(await p.locator('#xa-output b').count(),0)
  assert.equal(calls.length,before+1)
  const prompt=calls.at(-1)
  assert.equal(prompt.selection,sel.text)
  assert.equal(prompt.page,sel.page)
  assert.equal(prompt.paragraph,sel.block+1)
  assert.equal(prompt.language,sel.side)
  assert.equal(prompt.question,question)
  assert.deepEqual(prompt.passages.map(x=>x.original),preview)
  await checkSave(archived+1,sel,mode,question,question?answer:translation)
  if(mode==='ask'){
   const switchTo=tab=>p.locator('#xys-assistant .xai-switch [data-mode="'+tab+'"]').click()
   const assertReply=async value=>{
    assert.equal(await p.locator('#xa-output').isVisible(),true,'answer must remain visible after switching tabs')
    assert.equal(await p.textContent('#xa-output'),value)
   }
   await switchTo('translate')
   assert.equal(await p.locator('#xa-output').isVisible(),false)
   await switchTo('ask')
   assert.equal(await p.inputValue('#xa-question'),question)
   await assertReply(answer)
   assert.equal(calls.length,before+1,'switching tabs must not call the model')
   await switchTo('translate')
   await p.click('#xa-send')
   await p.waitForSelector('#xa-output:visible')
   await assertReply(translation)
   await checkSave(archived+2,sel,'translate','',translation)
   assert.equal(calls.at(-1).question,undefined)
   assert(!JSON.stringify(calls.at(-1)).includes(answer))
   for(const tab of ['ask','translate','ask']){
    await switchTo(tab)
    await assertReply(tab==='ask'?answer:translation)
   }
   assert.equal(calls.length,before+2)
   failNext=true
   await p.click('#xa-send')
   await p.waitForFunction(()=>document.querySelector('#xa-status').textContent.includes('模拟重试失败'),null,{timeout:3000})
   await assertReply(answer)
   await switchTo('translate')
   await assertReply(translation)
   await switchTo('ask')
   await assertReply(answer)
   assert.equal(calls.length,before+3)
   assert.equal((await saved()).length,archived+2,'a failed retry must not create a turn')
   // Resolve only after switching, without relying on a race against a delay.
   const draft=question+'请举例。'
   await p.fill('#xa-question',draft)
   await assertReply(answer)
   assert.equal(await p.textContent('#xa-previous'),question)
   const late=async (from,to,newText,otherText,expectedCount)=>{
    let release
    gate=new Promise(resolve=>{release=resolve})
    await p.click('#xa-send')
    await switchTo(to)
    await assertReply(otherText)
    assert(await p.locator('#xa-send').isDisabled())
    await p.evaluate(()=>document.querySelector('#xa-send').click())
    if(to==='ask')await p.locator('#xa-question').press('Control+Enter')
    release(newText)
    await p.waitForSelector('#xa-send:enabled',{timeout:3000})
    gate=null
    assert.equal(calls.length,expectedCount,'a pending request must not be duplicated')
    await assertReply(otherText)
    await switchTo(from)
    await assertReply(newText)
    await checkSave(archived+expectedCount-before-1,sel,from,from==='ask'?draft:'',newText)
   }
   await late('ask','translate','延迟返回的回答',translation,before+4)
   assert.equal(await p.inputValue('#xa-question'),draft)
   await switchTo('translate')
   await late('translate','ask','延迟返回的译文','延迟返回的回答',before+5)
  }
  await p.locator('#xa-close').click()
  await p.waitForSelector('.selection',{state:'detached'})
  archiveCount=(await saved()).length
 }
 async function drag(a,b){
  const old=await p.evaluate(()=>window.hits.length)
  await p.mouse.move(a.x,a.y)
  await p.mouse.down({button:'right'})
  await p.mouse.move(b.x,b.y,{steps:8})
  await p.mouse.up({button:'right'})
  const hits=await p.evaluate(()=>window.hits)
  assert.equal(hits.length,old+1,'one callback for each drag')
  const last=hits.at(-1)
  assert.equal(last.page,i+1)
  assert.equal(last.block,1)
  assert(last.rect.width>0&&last.rect.height>0)
  assert.equal(await p.locator('#pair').isVisible(),false)
  return last
 }
 async function screen(pt){
  const rect=await english.boundingBox()
  const scale=rect.width/layout.pages[i].w
  return {x:rect.x+pt.x*scale,y:rect.y+pt.y*scale}
 }
 await p.waitForTimeout(450)
 const end=first.indexOf('.')+1
 assert(end>3&&end<block.lineStarts[2])
 const line=end>block.lineStarts[1]?1:0
 let sel=await drag(await screen({x:l-.2,y:t+h*.5}),await screen(point(line,end-block.lineStarts[line])))
 assert.equal(sel.side,'en')
 assert.equal(sel.text,first.slice(0,end).join(''))
 await menu.locator('#xys-copy-selection').click()
 assert.equal(await p.locator('.selection').count(),1)
 await assistant('ask',sel,'这句话中的方法是如何应用的？')
 const next=layout.pages[i].blocks[2]
 const [x,y,width,height]=next.lines[0]
 const until=x+width*Buffer.from(next.glyphs[0],'base64').readUInt16LE(16)/65535
 sel=await drag(await screen(point(2,3)),await screen({x:until,y:y+height/2}))
 assert.equal(sel.endBlock,2)
 assert.equal(sel.segments.length,2)
 assert.equal(sel.text,first.slice(block.lineStarts[2]+3).join('').trim()+'\n'+next.text.slice(0,8).trim())
 const last=block.lineStarts[2]+14
 const excerpt=first.slice(5,last).join('').trim()
 async function backwards(){
  const hit=await drag(await screen(point(2,14)),await screen(point(0,5)))
  assert.equal(hit.text,excerpt)
  assert.equal(await p.locator('.selection .highlight').count(),3)
 }
 await backwards()
 await p.keyboard.press('Escape')
 assert.equal(await p.locator('.selection').count(),0)
 await p.locator('#plus').click()
 await p.waitForTimeout(520)
 await backwards()
 const p1=await translated.evaluate(el=>{
  function position(i){
   const r=document.createRange()
   r.setStart(el.firstChild,i);r.setEnd(el.firstChild,i+1)
   const rect=r.getBoundingClientRect()
   return {x:rect.left+.2,y:rect.top+rect.height*.5}
  }
  return [position(1),position(45)]
 })
 sel=await drag(...p1)
 assert.equal(sel.side,'zh')
 assert.equal(sel.text,sample.slice(1,45))
 assert((await p.locator('.selection .highlight').count())>1)
 await assistant('translate',sel)
 assert.equal(await p.locator('.selection').count(),0)
 const normal=await screen({x:l+10,y:t+h*.5})
 await p.mouse.click(normal.x,normal.y)
 await p.waitForSelector('#pair[open]')
 await p.evaluate(()=>document.getElementById('en').scrollIntoView({block:'center'}))
 const pairCoords=await p.locator('#en').evaluate(el=>{
  const range=document.createRange()
  range.setStart(el.firstChild,0)
  range.setEnd(el.firstChild,12)
  const rect=range.getBoundingClientRect()
  return {x:rect.left+.1,y:rect.top+rect.height/2,end:rect.right-.1}
 })
 await p.mouse.move(pairCoords.x,pairCoords.y)
 await p.mouse.down()
 await p.mouse.move(pairCoords.end,pairCoords.y,{steps:6})
 await p.mouse.up()
 const pair=await p.evaluate(()=>window.hits.at(-1))
 assert(pair.pair)
 assert.equal(pair.text,first.slice(0,12).join('').trim())
 assert.equal(pair.page,i+1)
 assert.equal(pair.block,1)
 assert.equal(pair.side,'en')
 assert.equal((await p.evaluate(()=>getSelection().toString())).trim(),pair.text)
 await assistant('ask',pair,'这句话的研究背景是什么？')
 assert(await p.locator('#pair').isVisible())
 await p.keyboard.press('Escape')
 await p.waitForSelector('#pair',{state:'hidden'})
 assert.equal(await menu.isVisible(),false)
 // Exercise full button set even if this fixture has no citations.
 await p.evaluate(()=>{document.querySelector('#refs').hidden=false})
 for(const width of [320,390,620,759,761,870,915,1020,1040,1140,1170,1280,1440,1840]){
  await p.setViewportSize({width,height:820})
  const hit=await p.evaluate(()=>{
   const buttons=[...document.querySelectorAll('header button,header input,header #total')].filter(b=>b.offsetWidth)
   for(const [i,b] of buttons.entries()){
    const r=b.getBoundingClientRect()
    if(r.left<0||r.right>innerWidth)return b.id+' outside'
    for(const other of buttons.slice(0,i)){
     const q=other.getBoundingClientRect()
     if(r.top<q.bottom&&r.bottom>q.top&&r.left<q.right&&q.left<r.right)return b.id+' overlaps '+other.id
    }
   }
   return null
  })
  assert.equal(hit,null,'width '+width+': '+hit)
 }
 assert.deepEqual(errors,[])
 assert.equal((await saved()).length,9,'successful English and Chinese questions, translations and retries')
 console.log('PASS · PDF chat archive',relay?'Windows bridge':'IndexedDB')
 console.log('PASS · English, cross-block, reverse, zoom, Chinese, Escape, modal, ask, retranslate, preview, tab retention, retry and delayed replies',path.basename(source))
}
test().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{
 if(browser)await browser.close()
 if(!process.argv[2])fs.rmSync(source,{force:true})
 fs.rmdirSync(temp)
})
