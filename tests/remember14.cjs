// Offline UI regression. The mock vault survives a simulated process restart.
// The platform-specific tests exercise real storage separately.
const assert=require('node:assert/strict')
const {randomUUID}=require('node:crypto')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {chromium}=require('playwright-core')

async function test(browser,windows){
 const p=await browser.newPage({viewport:{width:1340,height:880}})
 const key=randomUUID(),errors=[],ops=[]
 const empty={configured:false,baseUrl:'https://api.deepseek.com',model:'deepseek-flash',provider:'deepseek'}
 const blocked='无法加密保存密钥。'
 const warning='无法读取已保存的密钥。'
 let current=empty,saved=null,failSave=false,failClear=false
 p.setDefaultTimeout(4500)
 p.on('dialog',d=>d.accept())
 p.on('pageerror',e=>errors.push(e.message))
 await p.route(/^https?:/,r=>{
  if((r.request().url()+r.request().postData()).includes(key))errors.push('key in network request')
  return r.abort()
 })
 await p.exposeFunction('native',m=>{
  const resp={type:m.type,id:m.id,ok:true}
  if(!m.type.startsWith('model'))return m.type==='fetch'?{...resp,body:'{"results":[]}'}:resp
  if(m.type!=='modelStatus')ops.push(m.type)
  if(m.type!=='modelSave'&&JSON.stringify(m).includes(key))errors.push('key outside save')
  if(m.type==='modelSave'){
   const {provider,baseUrl,model,remember}=m
   const same=current.configured&&provider===current.provider&&baseUrl===current.baseUrl&&model===current.model
   if(typeof remember!=='boolean'||(m.apiKey?m.apiKey!==key:!same))errors.push('invalid save')
   if(failSave==='session'){
    current={configured:true,provider,baseUrl,model,vaultWarning:blocked}
    return {...resp,...current}
   }
   if(failSave)return {...resp,ok:false,error:blocked}
   current={configured:true,provider,baseUrl,model,remembered:remember}
   saved=remember?current:null
  }else if(m.type==='modelClear'){
   if(failClear)return {...resp,ok:false,error:'无法删除本机密钥。'}
   current=empty
   saved=null
  }else if(m.type==='modelChat'||m.type==='modelTest'){
   if(!current.configured||['provider','baseUrl','model'].some(f=>m[f]!==current[f]))errors.push('wrong destination')
   return {...resp,reply:'连接成功'}
  }
  return {...resp,...current}
 })
 await p.addInitScript(isWindows=>{
  const host=new EventTarget()
  host.postMessage=async m=>host.dispatchEvent(new MessageEvent('message',{data:await window.native(m)}))
  window.chrome.webview=host
  window.XYS_WINDOWS=isWindows
  window.XYS_FULL=true
  localStorage['xys-local-v4']=JSON.stringify({following:['地下水','时序预测'],holdFeed:true,auto:false,translate:false})
 },windows)
 const remember=p.locator('#xys-remember')
 const open=async()=>{
  await p.click('#xys-entry')
  await p.waitForSelector('#xys-key:enabled')
 }
 const restart=async()=>{
  current=saved||empty
  await p.goto(pathToFileURL(path.resolve(__dirname,'../app/index.html')).href)
  await p.click('#bottom .railitem[data-act=settings]')
  await open()
 }
 const close=async(selector='#xys-done')=>{
  await p.click(selector)
  await p.waitForSelector('#xys-model',{state:'detached'})
 }
 const clean=async()=>{
  assert.equal(await p.inputValue('#xys-key'),'')
  assert(await p.evaluate(k=>![document.documentElement.outerHTML,JSON.stringify(window.XysModel.current),
   JSON.stringify(localStorage),JSON.stringify(sessionStorage)].some(x=>x.includes(k)),key))
 }
 const choose=id=>p.click('#xys-model [data-provider="'+id+'"]')
 const locked=async()=>{
  assert(await p.isDisabled('#xys-save'))
  assert(await p.isDisabled('#xys-test'))
 }
 await restart()
 assert(!await remember.isChecked())
 await locked()
 await p.fill('#xys-key',key)
 await close('#xys-save')
 assert.equal(saved,null)
 assert(current.configured)
 await restart()
 assert(!current.configured)
 await locked()
 await p.fill('#xys-key',key)
 await remember.check()
 await p.click('#xys-test')
 await p.waitForSelector('#xys-config-note:has-text("测试成功")')
 assert(saved?.remembered)
 await clean()
 assert.deepEqual(ops,['modelSave','modelSave','modelTest'])
 await restart()
 assert(await remember.isChecked())
 assert.match(await p.textContent('#xys-vault-note'),windows?/Windows/:/钥匙串/)
 assert.equal(await p.inputValue('#xys-model-name'),empty.model)
 assert(await p.isEnabled('#xys-test'))
 await clean()
 assert.deepEqual(ops,['modelSave','modelSave','modelTest'])
 if(windows&&process.argv[2]){
  await p.mouse.move(0,0)
  await p.waitForTimeout(180)
  await p.screenshot({path:path.resolve(process.argv[2],'remember.png')})
 }
 await p.evaluate(()=>XysModel.chat(XysModel.current,'sys','sample question'))
 assert.equal(ops.at(-1),'modelChat')
 await p.fill('#xys-model-name','different-model')
 await locked()
 await choose('openai')
 await clean()
 assert(!await remember.isChecked())
 await locked()
 await choose('custom')
 await p.fill('#xys-base','https://model.example/v1')
 await p.fill('#xys-model-name','test-model')
 await p.fill('#xys-key',key)
 await remember.check()
 await close('#xys-save')
 await restart()
 assert(await remember.isChecked())
 assert.equal(await p.inputValue('#xys-base'),'https://model.example/v1')
 await clean()
 await p.fill('#xys-key',key)
 await p.fill('#xys-base','https://other.example/v1')
 assert(!await remember.isChecked())
 await clean()
 await locked()
 await close()
 await open()
 assert(await remember.isChecked())
 await remember.uncheck()
 await close('#xys-save')
 assert(current.configured&&!current.remembered)
 assert.equal(saved,null)
 await open()
 await clean()
 await remember.check()
 await close('#xys-save')
 assert(saved?.remembered)
 await restart()
 await clean()
 failClear=true
 await p.click('#xys-remove')
 await p.waitForSelector('#xys-config-note:has-text("无法删除本机密钥")')
 assert(saved?.remembered&&await remember.isChecked())
 failClear=false
 await p.click('#xys-remove')
 await p.waitForSelector('#xys-remove',{state:'hidden'})
 assert.equal(saved,null)
 await restart()
 assert(!await remember.isChecked())
 await locked()
 failSave=true
 await p.fill('#xys-key',key)
 await remember.check()
 await p.click('#xys-save')
 await p.waitForSelector('#xys-config-note:has-text("无法加密保存密钥")')
 assert.equal(saved,null)
 assert(!await p.evaluate(()=>XysModel.current.configured))
 await close()
 // A host may report a configured session plus a vault warning.
 failSave='session'
 await open()
 await p.fill('#xys-key',key)
 await remember.check()
 await p.click('#xys-test')
 await p.waitForSelector('#xys-config-note:has-text("无法加密保存密钥")')
 await clean()
 assert(!await remember.isChecked())
 assert.equal(ops.at(-1),'modelSave')
 await close()
 failSave=false
 saved={...empty,hasSaved:true,vaultWarning:warning}
 await restart()
 await p.waitForSelector('#xys-model:has-text("无法读取已保存的密钥")')
 await clean()
 await p.click('#xys-remove')
 await p.waitForSelector('#xys-remove',{state:'hidden'})
 assert.equal(saved,null)
 assert.deepEqual(errors,[])
 await p.close()
}

async function run(){
 const executablePath=process.env.CHROME_PATH||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':'/usr/bin/google-chrome')
 const browser=await chromium.launch({executablePath})
 try{
  for(const windows of [true,false])await test(browser,windows)
  console.log('PASS Windows and Linux UI · opt-in, restart, no key echo, destination guards, toggle, clear and failure states')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
