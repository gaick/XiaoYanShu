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
const translation=cp.spawn(exe,['-I','-u','worker.py'],{cwd:folder,windowsHide:true})
const start=Date.now()
console.log('loaded',layout.pages.length,layout.pages.map(p=>p.blocks.length))
translation.stderr.on('data',s=>console.log(s.toString()))
const waiters=new Map()
require('readline').createInterface({input:translation.stdout}).on('line',s=>{let v=JSON.parse(s);waiters.get(v.id)(v);waiters.delete(v.id)})
const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'})
try{
const p=await b.newPage({viewport:{width:1700,height:1260}})
p.setDefaultTimeout(40000)
let calls=0,errors=[]
p.on('pageerror',e=>{errors.push(e.message);console.log(e.stack)})
p.on('console',e=>{if(e.type()==='error')console.log('browser error',e.text().slice(0,160))})
const origin='https://pdf.xiaoyanshu.invalid/'
await p.route('**/*',async r=>{
 const url=r.request().url();if(!url.startsWith(origin))return r.abort()
 const rel=url.slice(origin.length)
 if(rel==='document.json')return r.fulfill({json:{name:path.basename(src),hash:crypto.createHash('sha256').update(pdf).digest('hex'),size:pdf.length}})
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
  assert.equal(m.purpose,'pdf')
  const result=await new Promise(r=>{waiters.set(m.id,r);translation.stdin.write(JSON.stringify(m)+'\n')})
  if(calls===1)console.log('first engine', result.backend)
  fs.appendFileSync(prefix+'-translations.txt',m.texts.map((s,i)=>s.slice(0,48)+' | '+result.texts[i]+'\n').join(''))
  return {...result,type:m.type}
 }
 return {ok:true,id:m.id,type:m.type}
})
await p.addInitScript(()=>{
 const ev=new EventTarget()
 ev.postMessage=async m=>ev.dispatchEvent(new MessageEvent('message',{data:await window.native(m)}))
 window.chrome.webview=ev
})
if(process.env.XYS_FULL)await p.addInitScript(()=>window.XYS_FULL=true)
await p.goto(origin+'index.html')
await p.waitForSelector('.para')
const wait=t=>p.waitForTimeout(t)
async function target(i){
 const e=p.locator('#page')
 await e.fill(String(i));await e.press('Enter')
 await wait(600)
}
const capture=async key=>await p.screenshot({path:prefix+key+'.png'})
const complete=i=>p.waitForFunction(({i,n})=>document.querySelectorAll('.row[data-page="'+i+'"] .para').length===n,{i,n:layout.pages[i-1].blocks.length},{timeout:130000})
await target(2);await complete(2);await capture('p2')
const blocks=layout.pages[1].blocks
assert.equal(layout.pages.length,22)
assert.equal(blocks.reduce((a,b)=>a+b.lines.length,0),37)
assert.equal(blocks.length,6)
if(process.env.XYS_PREVIEW){
 const block=blocks[1], row=p.locator('.row[data-page="2"]')
 const rect=await row.locator('.paper').first().boundingBox()
 const scale=rect.width/layout.pages[1].w
 const xy=(l,n)=>{
  const [x,y,w,h]=block.lines[l]
  return [rect.x+scale*(x+w*Buffer.from(block.glyphs[l],'base64').readUInt16LE(n*2)/65535),rect.y+scale*(y+h/2)]
 }
 const stop=block.text.indexOf('.')+1
 await p.mouse.move(...xy(0,0))
 await p.mouse.down({button:'right'})
 await p.mouse.move(...xy(1,stop-block.lineStarts[1]),{steps:12})
 await p.mouse.up({button:'right'})
 await p.waitForSelector('#xys-selection-menu:visible')
 await capture('-select')
 await p.locator('#xys-selection-menu [data-mode=ask]').click()
 assert.equal(await p.textContent('#xa-quote'),block.text.slice(0,stop))
 await p.fill('#xa-question','文中用了哪些模型来评估地下水水质？它们在本研究中的表现有什么差异？')
 await p.locator('#xa-source-toggle').click()
 await capture('-ask')
 assert.equal(await p.textContent('#xa-send'),'配置模型')
 await p.click('#xa-send')
 await p.waitForSelector('#xys-key:enabled')
 await p.click('#xys-done')
 assert((await p.inputValue('#xa-question')).includes('地下水'))
 await p.click('#xa-close')
 await p.waitForSelector('#xys-assistant',{state:'hidden'})
}
for(let i=0;i<6;i++){
 const t=p.locator('.row[data-page="2"] .para').nth(i)
 await t.click()
 const en=await p.locator('#en').textContent(), zh=await p.locator('#zh').textContent()
 if(i===0){
   await p.locator('#pair [data-lex]').click()
   await p.locator('#lex7q').fill('降深')
   assert.match(await p.locator('#lex7 .lex7list:visible').innerText(),/drawdown/i)
   await p.keyboard.press('Escape')
   assert(await p.locator('#pair').isVisible())
 }
 assert.equal(en,blocks[i].text)
 assert(/[\u3400-\u9fff]/.test(zh))
 console.log(i+1,en.slice(0,30),zh.slice(-42))
 assert(await t.evaluate(e=>e.firstElementChild.getBoundingClientRect().bottom<=e.getBoundingClientRect().bottom+1))
 await p.keyboard.press('Escape')
}
await target(1)
await complete(1)
await capture('1')
await p.locator('.para').first().click()
assert(await p.locator('#pair').isVisible())
await p.keyboard.press('Escape')
await p.locator('#toggle').click()
await wait(1700)
const c=calls
await wait(400)
assert.equal(c,calls)
await p.locator('#toggle').click()
const n=prefix==='att'?4:Math.min(layout.pages.length,4)
await target(n)
await complete(n)
await capture(n)
await p.locator('#plus').click()
await wait(350)
const align=await p.evaluate(()=>{
 document.getElementById('bar').scrollLeft=60
 return Array.from(document.querySelectorAll('.row')).every(el=>{
 const [a,b]=Array.from(el.querySelectorAll('.paper')).map(e=>e.getBoundingClientRect())
 return Math.abs(a.y-b.y)<.1&&a.height===b.height
 })
})
assert(align)
await p.locator('#fit').click()
await target(2);await complete(2);await capture('2')
await p.waitForFunction(()=>document.getElementById('toggle').textContent.includes('已完成'),null,{timeout:460000})
console.log('all translated',Date.now()-start,'ms',calls,await p.locator('#progress').textContent())
await capture('final');
await p.locator('#refs').click()
assert((await p.locator('#refList').textContent()).includes('[10]'))
assert.equal(await p.locator('.refEntry').count(),5)
await capture('refs')
await p.locator('.refEntry').nth(2).click()
assert((await p.locator('#en').innerText()).includes('[10]'))
assert(!/\[\d+\]/.test(await p.locator('#zh').innerText()))
await p.keyboard.press('Escape')
await p.waitForTimeout(300)
 await target(3);await capture('3');await target(6);await capture('6')
await p.setViewportSize({width:915,height:820});await wait(700);await capture('narrow')
const cBefore=calls;await p.reload()
await p.waitForFunction(()=>document.getElementById('toggle').textContent.includes('已完成'),null,{timeout:8000})
await p.waitForSelector('.para');await wait(600)
assert.equal(calls,cBefore)
console.log('PASS',prefix,errors,calls)
assert.equal(errors.length,0)
}finally{translation.stdin.end();await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
