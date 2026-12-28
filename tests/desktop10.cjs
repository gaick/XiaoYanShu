// No external calls. Optional argument with {cs,hydro}{0,1}.json raw OpenAlex snapshots.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict')
const fs=require('node:fs'), path=require('node:path'), {pathToFileURL}=require('node:url')
const example=process.argv[2], delay=n=>new Promise(r=>setTimeout(r,n))
const paper=(topic,flag,n)=>({
 doi:'10.1234/'+topic+flag+'_'+n,publication_date:'2026-01-11',
 title:(topic==='cs'?'Computer vision for traffic sign detection':'Groundwater quality monitoring in a coastal aquifer')+' '+n,
 type:'article',primary_location:{is_oa:flag,pdf_url:flag?'https://arxiv.org/pdf/2601.'+(10000+n):null,
 source:{display_name:'Research journal '+n,type:'journal'}},language:'en'
})
async function main(){
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':'/usr/bin/google-chrome')})
 const errors=[],calls=[],requests=[]
 try{
  const p=await browser.newPage({viewport:{width:1392,height:925}})
  p.setDefaultTimeout(4500)
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  await p.route(/^https?:/,r=>r.abort())
  let status='current'
  await p.exposeFunction('native',async m=>{
   const out={type:m.type,ok:true,id:m.id}
   if(m.type==='fetch'){
    const u=new URL(m.url),filter=u.searchParams.get('filter')||''
    const topic=filter.includes('field.id:17')?'cs':'hydro',flag=filter.includes('has_pdf_url:true')
    const n=+u.searchParams.get('per_page')||30
    requests.push({topic,flag})
    const results=example?JSON.parse(fs.readFileSync(path.join(example,topic+Number(flag)+'.json'),'utf8')).slice(0,n):
     Array.from({length:n},(_,i)=>paper(topic,flag,i))
    return {...out,body:JSON.stringify({results})}
   }
   if(m.type==='translate')return {...out,texts:m.texts.map(()=>''),backend:'opus'}
   if(m.type.startsWith('update')){
    assert.deepEqual(Object.keys(m).sort(),['id','type'])
    calls.push(m.type)
    if(m.type==='updateDownload')status='ready'
    if(m.type==='updateInstall')status='installed'
    return {...out,state:status,version:status==='current'?'0.8.1':'0.12.0',size:123456789}
   }
   return out
  })
  await p.addInitScript(()=>{
   const channel=new EventTarget()
   channel.postMessage=async m=>channel.dispatchEvent(new MessageEvent('message',{data:await window.native(m)}))
   window.chrome.webview=channel
   window.XYS_WINDOWS=true
   localStorage.setItem('xys-local-v4',JSON.stringify({translate:false,following:['水文地质','计算机科学']}))
  })
  await p.goto(pathToFileURL(path.resolve(__dirname,'../app/index.html')).href)
  await p.waitForSelector('.paper')
  await p.waitForFunction(()=>!document.querySelector('#tools .pending'))
  await delay(600)
  const shot=async s=>{if(example)await p.screenshot({path:path.resolve(__dirname,'desk10-'+s+'.png')})}
  assert(requests.some(r=>r.flag))
  console.log('First feed:',await p.locator('.paper').count(),'PDF links:',await p.locator('.haspdf').count())
  await shot('feed')
  const pdf=p.locator('.pdf-only')
  await pdf.click()
  await delay(450)
  assert.equal(await pdf.getAttribute('aria-pressed'),'true')
  assert(await p.locator('.paper').count()>0)
  assert.equal(await p.locator('.paper:not(:has(.haspdf))').count(),0)
  await shot('pdf')
  for(const width of [1440,1080,840,620,520,390]){
   await p.setViewportSize({width,height:820})
   await delay(150)
   const issues=await p.evaluate(()=>{
    const cards=Array.from(document.querySelectorAll('.paper')).filter(x=>!x.classList.contains('parked')).map(x=>x.getBoundingClientRect())
    const overlap=cards.some((r,i)=>cards.slice(0,i).some(q=>q.right>r.left+1&&q.left<r.right-1&&q.bottom>r.top+1&&q.top<r.bottom-1))
    return {overlap,overflow:document.documentElement.scrollWidth>innerWidth+1}
   })
   if(width===390||width===1080)await shot(width)
   assert.deepEqual(issues,{overlap:false,overflow:false},'width '+width+' '+JSON.stringify(issues))
  }
  await p.setViewportSize({width:1360,height:920})
  await pdf.click()
  await p.locator('.tune').first().click()
  assert(await p.locator('input[name=preferPdf]').isChecked())
  await p.uncheck('input[name=preferPdf]')
  await p.click('[data-act=applyTune]')
  assert.equal(await p.evaluate(()=>JSON.parse(localStorage['xys-local-v4']).preferPdf),false)
  await p.locator('[data-act=settings].railitem').click()
  await shot('settings')
  assert.equal(calls.length,0)
  const update=p.locator('#xys-version button')
  await update.click()
  await p.waitForFunction(()=>document.querySelector('#xys-version').textContent.includes('无需降级'))
  status='available'
  await update.click()
  await p.waitForFunction(()=>document.querySelector('#xys-version button').textContent==='下载新版')
  assert.deepEqual(calls,['updateCheck','updateCheck'])
  await update.click()
  await p.waitForFunction(()=>document.querySelector('#xys-version button').textContent==='安装并重启')
  p.once('dialog',d=>d.dismiss())
  await update.click()
  assert(!calls.includes('updateInstall'))
  p.once('dialog',d=>d.accept())
  await update.click()
  await p.waitForFunction(()=>document.querySelector('#xys-version button').textContent==='安装完成')
  assert.deepEqual(calls,['updateCheck','updateCheck','updateDownload','updateInstall'])
  assert.deepEqual(errors,[])
  console.log('PASS · PDF lane/toggle, preference, responsive layout, update checks, download, cancel and install confirmation')
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
