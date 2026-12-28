const {chromium}=require('playwright-core')
const path=require('node:path')
const assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'})
 try{
  const page=await browser.newPage()
  page.on('response',async r=>{
   if(!r.ok())console.log('HTTP',r.status(),(await r.text().catch(()=>'' )).slice(0,230))
  })
  page.on('requestfailed',r=>console.log('failed',r.failure()))
  await page.addScriptTag({path:path.join(__dirname,'../app/network.js')})
  const discover=async(q,options={})=>{
   const d=await page.evaluate(({q,options})=>XysNet.discover(q,options),{q,options})
   assert.equal(d.source,'OpenAlex')
   assert(d.items.length>0)
   assert(d.items.length<=d.rawCount)
   assert.equal(d.hasMore,d.rawCount>=(options.per||50))
   assert.ok(d.lastDate)
   if(options.lane==='classic')assert.ok(d.items.every((p,i,a)=>!i||p.cited<=a[i-1].cited))
   else if(options.lane!=='cross')assert.ok(d.items.every((p,i,a)=>!i||p.date<=a[i-1].date))
   assert.ok(d.items.every(p=>(!options.until||p.date<=options.until)&&(!options.fromDate||p.date>=options.fromDate)))
   console.log(options.lane||'fresh',options.page||1,'raw',d.rawCount,'items',d.items.length,'hasMore',d.hasMore,'last',d.lastDate,'first',d.items[0]?.title.slice(0,100),'citations',d.items[0]?.cited)
   return d
  }
  const cross='(groundwater OR aquifer OR hydrogeology) AND ("machine learning" OR "deep learning" OR "artificial intelligence")'
  const pairs=async(q,options)=>{
    const [a,b]=await Promise.all([discover(q,options),discover(q,{...options,page:2})])
    const ids=new Set(a.items.map(p=>p.doi))
    const repeats=b.items.filter(p=>ids.has(p.doi))
    console.log('repeats',repeats.length)
    assert.equal(repeats.length,0)
    return a
  }
  await pairs('',{fieldId:17})
  const d=await pairs(cross,{lane:'cross',per:25})
  const relevant=d.items.filter(p=>/groundwater|aquifer|hydrogeol/i.test(p.title+' '+p.abstract)&&/machine learning|deep learning|artificial intelligence/i.test(p.title+' '+p.abstract))
  console.log('cross matches',relevant.length,d.items.length)
  assert(relevant.length>d.items.length/2)
  await pairs('groundwater OR aquifer OR hydrogeology',{lane:'classic'})
  await discover('machine learning',{fieldId:17,fromDate:'2023-01-01',until:'2023-12-31',per:12})
  await discover('groundwater',{lane:'wide',per:20})
  console.log('PASS')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
