// Complete app shell with deterministic, local-only transport and throwaway storage.
const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const path=require('node:path'),{pathToFileURL}=require('node:url')
async function run(){
 const b=await chromium.launch({executablePath:process.env.CHROME_PATH||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':'/usr/bin/google-chrome')})
 try{
  const p=await b.newPage({viewport:{width:1410,height:955}})
  const errors=[]
  p.setDefaultTimeout(3500)
  p.on('pageerror',e=>{console.error(e);errors.push(e.message)})
  await p.route(/^https?:/,r=>r.abort())
  await p.addInitScript(()=>{
   const host=new EventTarget()
   host.postMessage=m=>{
    const data={id:m.id,type:m.type,ok:true}
    if(m.type==='fetch')data.body=JSON.stringify({results:[]})
    if(m.type==='modelStatus')Object.assign(data,{provider:'deepseek',baseUrl:'https://api.deepseek.com',model:'deepseek-flash',configured:true})
    if(m.type==='translate')data.texts=m.texts.map(()=>'测试译文')
    if(m.type==='storageStatus')Object.assign(data,{ticket:'none',temp:0,other:0,pdf:0})
    setTimeout(()=>host.dispatchEvent(new MessageEvent('message',{data})),4)
   }
   window.chrome.webview=host
   window.XYS_WINDOWS=window.XYS_FULL=true
   if(!localStorage['xys-local-v4']){
    localStorage['xys-local-v4']=JSON.stringify({following:['水文地质','计算机科学'],holdFeed:true,auto:false,translate:true})
    localStorage['xys-papers-v4']=JSON.stringify(Array.from({length:30},(_,i)=>({doi:'10.1234/test'+i,title:'Water table changes in coastal aquifers '+i,date:'2026-01-15',journal:'Hydrology',status:'unknown',tags:['地下水'],authors:[]})))
   }
  })
  await p.goto(pathToFileURL(path.resolve(__dirname,'../app/index.html')).href)
  const state=()=>p.evaluate(()=>JSON.parse(localStorage['xys-local-v4']))
  const open=()=>p.click('#bottom .railitem[data-act=settings]')
  const option=name=>p.locator('.prefs [name='+name+']')
  const shot=async name=>{if(process.argv[2])await p.screenshot({path:path.resolve(process.argv[2],name+'.png'),fullPage:true})}
  await open()
  await p.waitForSelector('.prefs #xys-entry[data-ready=true]')
  assert.equal(await p.locator('#modal[open]').count(),0)
  assert.equal(await p.locator('#stream .prefs').count(),1)
  assert.equal(await p.locator('#search').isVisible(),false)
  assert.equal(await p.locator('.prefs [data-act=lang]').count(),3)
  assert(await option('chatHistory').isChecked())
  await p.waitForTimeout(170)
  await shot('preferences')
  await option('dark').check()
  await p.click('.prefs [data-act=lang][data-val=en]')
  assert.equal((await state()).lang,'en')
  assert.equal((await state()).theme,'dark')
  await shot('preferences-dark')
  await option('dark').uncheck()
  for(const width of [1640,1100,942,891,840,650,520,390,320]){
   await p.setViewportSize({width,height:820})
   await p.waitForTimeout(80)
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'viewport overflow at '+width)
   assert(await p.evaluate(()=>[...document.querySelectorAll('.prefs>section')].every(el=>el.clientWidth>=el.scrollWidth-1)),'section overflow at '+width)
   if(width===390)await shot('preferences-mobile')
  }
  await p.setViewportSize({width:1260,height:900})
  await p.click('#xys-entry')
  await p.waitForSelector('#xys-model[open]')
  await p.click('#xys-done')
  await p.click('.prefs [data-act=storage]')
  await p.click('#space-back')
  await p.waitForSelector('#modal[open]',{state:'detached'})
  assert(await p.locator('#stream .prefs').isVisible())
  await option('record').uncheck()
  await option('personalize').uncheck()
  await option('endless').uncheck()
  await option('translate').uncheck()
  assert((await p.textContent('#pref-topics')).includes('已关闭'))
  await option('chatHistory').uncheck()
  const s=await state()
  for(const k of ['record','personalize','endless','translate','chatHistory'])assert.equal(s[k],false,k)
  await p.reload()
  await open()
  assert(!await option('chatHistory').isChecked())
  await option('chatHistory').check()
  assert.equal((await state()).chatHistory,true)
  await p.click('#nav [data-act=nav][data-val=home]')
  assert.equal(await p.locator('.prefs').count(),0)
  assert(await p.locator('#search').isVisible())
  assert.deepEqual(errors,[])
  console.log('PASS full settings page, mobile and dark layout, nested dialogs, toggles and relaunch')
 }finally{await b.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1})
