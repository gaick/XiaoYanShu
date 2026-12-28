const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),path=require('path')
;(async()=>{
 const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'})
 try{
  const p=await browser.newPage()
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Cache</title>'}))
  // One private, ephemeral browser profile represents a user switching editions.
  for(const [pass,full,expected] of [[0,false,2],[1,true,2],[2,false,0],[3,true,0]]){
   await p.goto('https://test.invalid/'+pass)
   await p.evaluate(async({full,pass})=>{
    if(!pass)await new Promise((resolve,reject)=>{
     const req=indexedDB.open('XiaoYanShuReading',1)
     req.onupgradeneeded=()=>req.result.createObjectStore('abstracts',{keyPath:'doi'})
     req.onerror=reject
     req.onsuccess=()=>{
      const tr=req.result.transaction('abstracts','readwrite')
      tr.objectStore('abstracts').put({doi:'test',source:'Groundwater in karst regions',abstract:'The wells are located in the valley.',translation:'旧标题',zh:['旧摘要'],version:4})
      tr.oncomplete=()=>{req.result.close();resolve()}
     }
    })
    window.XYS_FULL=full
    window.calls=[]
    const ev=new EventTarget()
    ev.postMessage=({type,id,purpose,texts})=>{
     calls.push(purpose)
     const engine=full&&purpose==='abstract'?'hy-vulkan':'opus'
     const answer=purpose==='title'?'新标题':full?'新全量摘要':'新轻量摘要'
     setTimeout(()=>ev.dispatchEvent(new MessageEvent('message',{data:{type,id,ok:true,backend:engine,texts:texts.map(()=>answer)}})),4)
    }
    window.chrome.webview=ev
   },{full,pass})
   for(const f of ['typography','local'])await p.addScriptTag({path:path.resolve(__dirname,'../app/'+f+'.js')})
   await p.evaluate(()=>{
    LocalReader.init({enabled:true,update(){},onstate(){}})
    window.paper={doi:'test',title:'Groundwater in karst regions',machine:true,zh:'过期机译'}
    window.state=LocalReader.queuePaper(paper,0,true)
   })
   await p.waitForFunction(()=>state.ready&&state.zh.length&&paper.zh,null,{timeout:3000})
   await p.waitForTimeout(80)
   const data=await p.evaluate(()=>[calls,paper.zh,state.zh[0],state.backend])
   assert.deepEqual(data,[expected?['title','abstract']:[],'新标题',full?'新全量摘要':'新轻量摘要',full?'hy-vulkan':'opus'])
  }
  assert.deepEqual(errors,[])
  console.log('PASS legacy abstract recovery, edition-specific translation caches, warm app reload')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

