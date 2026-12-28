// Offline renderer test. Credentials are random dummies. No browser request can leave the fixture.
const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {chromium}=require('playwright-core')
const {randomUUID}=require('node:crypto')
global.window={}
require('../app/pdf/context.js')
const ctx=window.XysContext
function evidence(){
 const selected={page:1,block:1,side:'en',text:'Aquifer recharge declined.'}
 const pages=[
  {blocks:[{text:'Hydrogeological survey'},{text:selected.text+' This is a field study.'},{text:'A subsequent dry season.'}]},
  {blocks:[{text:'This additional paragraph contains material about unrelated species.'}]},
  {blocks:[{text:'Calibration uncertainty and sampling errors in the aquifer limit interpretation of recharge.',zh:'观测误差限制了补给量的解读。'}]}]
 const passages=ctx.create(pages)
 const found=passages(selected,'地下水补给量的估算有哪些局限？')
 assert.deepEqual(found.map(x=>x.page),[1,1,1,3])
 const narrow=passages(selected,'局限',false)
 assert.deepEqual(narrow.map(x=>x.paragraph),[2])
 const payload=JSON.parse(ctx.request(selected,'DO NOT SEND',narrow,'translate').prompt)
 assert(!('question' in payload))
 assert.deepEqual(payload.passages,narrow)
 assert.throws(()=>passages({...selected,text:'x'.repeat(3001)}),/3000/)
}
async function run(){
 evidence()
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':'/usr/bin/google-chrome')})
 try{
  const p=await browser.newPage({viewport:{width:1280,height:840}})
  p.setDefaultTimeout(5200)
  const key=randomUUID(),types=[],errors=[],bad=[]
  const empty={configured:false,model:'deepseek-flash',baseUrl:'https://api.deepseek.com'}
  let status=empty
  p.on('pageerror',e=>errors.push(e.message))
  await p.route(/^https?:/,r=>{if(r.request().url().includes(key))bad.push(true);return r.abort()})
  await p.exposeFunction('native',m=>{
   const resp={id:m.id,type:m.type,ok:true}
   if(!m.type?.startsWith('model'))return resp
   types.push(m.type)
   if(m.type==='modelSave'){
    assert.equal(m.apiKey,key)
    status={configured:true,provider:m.provider,baseUrl:m.baseUrl||empty.baseUrl,model:m.model}
   }else if(m.type==='modelClear')status=empty
   else if(m.type==='modelTest'||m.type==='modelChat'){
    const {baseUrl,model,provider}=m
    assert.deepEqual({baseUrl,model,provider,configured:true},status)
    if(m.type==='modelTest')assert.deepEqual(Object.keys(m).sort(),['baseUrl','id','model','provider','type'])
    assert(!JSON.stringify(m).includes(key))
    return {...resp,reply:'连接成功'}
   }
   return {...resp,...status}
  })
  await p.addInitScript(()=>{
   const ev=new EventTarget()
   ev.postMessage=async m=>ev.dispatchEvent(new MessageEvent('message',{data:await window.native(m)}))
   window.chrome.webview=ev
  })
  await p.goto(pathToFileURL(path.resolve(__dirname,'../app/index.html')).href)
  await p.locator('[data-act=settings]:visible').first().click()
  await p.locator('#xys-entry').click()
  await p.waitForSelector('#xys-key:enabled')
  assert.equal(await p.inputValue('#xys-model-name'),empty.model)
  assert.equal(await p.getAttribute('#xys-key','type'),'password')
  assert(await p.locator('#xys-test').isDisabled())
  const choose=id=>p.click('#xys-model [data-provider="'+id+'"]')
  assert.equal(await p.locator('#xys-model [data-provider]').count(),5)
  if(process.env.XYS_PREVIEW)await p.screenshot({path:path.join(__dirname,'setup10.png')})
  await choose('custom')
  await p.fill('#xys-base','http://example.com')
  await p.fill('#xys-model-name','my-model')
  await p.fill('#xys-key',key)
  assert(await p.locator('#xys-save').isDisabled())
  await p.fill('#xys-base','https://example.com')
  assert.equal(await p.inputValue('#xys-key'),'')
  await choose('deepseek')
  assert(await p.isHidden('#xys-base'))
  await p.fill('#xys-key',key)
  await p.click('#xys-test')
  await p.waitForSelector('#xys-remove:enabled')
  assert.match(await p.textContent('#xys-config-note'),/测试成功/)
  assert.equal(await p.inputValue('#xys-key'),'')
  assert.deepEqual(types.filter(t=>t!=='modelStatus'),['modelSave','modelTest'])
  for(const [provider,baseUrl,model] of [
    ['openai','https://api.openai.com/v1','gpt-6-luna'],
    ['anthropic','https://api.anthropic.com/v1','claude-haiku-5-5'],
    ['gemini','https://generativelanguage.googleapis.com/v1beta','gemini-3.5-flash-lite']]){
   await p.fill('#xys-key',key)
   await choose(provider)
   assert.equal(await p.inputValue('#xys-key'),'')
   assert(await p.isHidden('#xys-base'))
   assert.equal(await p.inputValue('#xys-base'),baseUrl)
   assert.equal(await p.inputValue('#xys-model-name'),model)
   assert((await p.textContent('#xys-dest')).includes(new URL(baseUrl).hostname))
   assert(await p.locator('#xys-test').isDisabled())
   if(process.env.XYS_PREVIEW&&provider==='anthropic')await p.screenshot({path:path.join(__dirname,'setup10-claude.png')})
   await p.fill('#xys-key',key)
   await p.click('#xys-test')
   await p.waitForSelector('#xys-remove:enabled')
   assert.deepEqual(status,{configured:true,provider,baseUrl,model})
   await p.click('#xys-done')
   await p.waitForSelector('#xys-model',{state:'detached'})
   await p.evaluate(()=>XysModel.chat(XysModel.current,'system','question'))
   await p.click('#xys-entry')
   await p.waitForSelector('#xys-remove:enabled')
   assert.equal(await p.getAttribute('#xys-model [aria-pressed="true"]','data-provider'),provider)
  }
  await choose('custom')
  await p.fill('#xys-base','https://another.example.com/v1')
  assert(await p.locator('#xys-test').isDisabled())
  await p.fill('#xys-key',key)
  await p.fill('#xys-model-name','custom-model')
  await p.click('#xys-save')
  await p.waitForSelector('#xys-model',{state:'detached'})
  assert.equal(await p.textContent('#xys-entry [data-model-state]'),'custom-model')
  await p.click('#xys-entry')
  await p.waitForSelector('#xys-remove:enabled')
  assert.equal(await p.inputValue('#xys-base'),'https://another.example.com/v1')
  assert.equal(await p.inputValue('#xys-key'),'')
  await p.click('#xys-remove')
  await p.waitForSelector('#xys-remove',{state:'hidden'})
  assert.equal(await p.textContent('#xys-entry [data-model-state]'),'待配置')
  assert.equal(status.configured,false)
  assert(!await p.evaluate(k=>[document.documentElement.outerHTML,JSON.stringify(localStorage),JSON.stringify(sessionStorage)].some(x=>x.includes(k)),key))
  assert.deepEqual(bad,[])
  assert.deepEqual(errors,[])
  console.log('PASS · cross-page context, excerpt mode, GPT/Claude/Gemini/DeepSeek/custom, save/test/reopen/remove, no key in DOM or Web Storage')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
