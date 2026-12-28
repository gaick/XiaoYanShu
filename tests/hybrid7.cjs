const {chromium}=require('playwright-core')
const assert=require('node:assert/strict'),path=require('node:path')
const {pathToFileURL}=require('node:url')
const input=Array.from({length:40},(_,i)=>({
 doi:'10.1111/test'+i,
 title:i%2?'Deep learning and computer vision for high resolution remote sensing':'Groundwater quality and machine learning for agricultural irrigation',
 abstract:'Recent reports [12] show comparable results. An independent test (Lee et al., 2020) was also conducted. Values stay within [0,1].',
 journal:'Research Methods',date:'2026-12-01',field:i%2?'计算机科学':'水文地质',status:'unknown',authors:['Example Author'],
 tags:[i%2?'计算机视觉':'水文地质勘查'],keywords:['spatial cross-validation','hydrological extremes','MODFLOW','decision trees']
}))
;(async()=>{
 const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'})
 try{
  const p=await browser.newPage()
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.route('https://**/*',r=>r.abort())
  await p.addInitScript(data=>{
   localStorage.setItem('xys-local-v4', JSON.stringify({started4:true,following:['水文地质','计算机科学'],holdFeed:true,endless:false}))
   localStorage.setItem('xys-papers-v4',JSON.stringify(data))
   window.XYS_FULL=true;window.calls=[];const ev=new EventTarget()
   ev.postMessage=({type,id,texts,purpose})=>{
    if(type==='translate'){
     calls.push([purpose,texts]);globalThis.sent=(globalThis.sent||[]).concat(texts)
     setTimeout(()=>ev.dispatchEvent(new MessageEvent('message',{data:{type,id,ok:true,backend:purpose==='title'?'opus':'hy-vulkan',texts:texts.map(s=>'这是一行测试译文。')}})),5)
    }
   }
   window.chrome.webview=ev
  },input)
  await p.goto(pathToFileURL(path.resolve(__dirname,'../app/index.html')).href)
  p.setDefaultTimeout(5000)
  await p.waitForSelector('.paper .keyword')
  for(const width of [380,520,780,880,1130,1290,1520,1920]){
   await p.setViewportSize({width,height:840})
   await p.waitForTimeout(120)
   const checks=await p.evaluate(()=>[...document.querySelectorAll('.paper')].map(el=>{
    const buttons=el.querySelectorAll('.keyword'),a=el.querySelector('.reactions').getBoundingClientRect()
    const outside=Array.from(buttons).some(t=>{
     const b=t.getBoundingClientRect()
     return Math.max(a.top,b.top)<Math.min(a.bottom,b.bottom)&&Math.max(a.left,b.left)<Math.min(a.right,b.right)
    })
    return [buttons.length,el.scrollWidth-el.clientWidth,outside]
   }))
   assert(checks.length>5&&checks.every(([n,d,overlap])=>n>=2&&n<=4&&d<=1&&!overlap),width+' '+JSON.stringify(checks.slice(0,4)))
  }
  await p.waitForFunction(()=>window.calls.length>0)
  assert(await p.evaluate(()=>calls.every(c=>c[0]==='title')))
  await p.locator('.paper .cover').first().click()
  await p.waitForFunction(()=>document.querySelector('#abs')?.innerText.includes('本机译文'))
  assert(await p.evaluate(()=>calls.some(c=>c[0]==='abstract')&&calls.filter(c=>c[0]==='abstract').every(c=>c[1].every(t=>/Recent reports|independent test|Values stay/.test(t)))))
  assert.match(await p.locator('#abs').innerText(),/混元 MT2 · GPU/)
  await p.locator('.reading [data-lex]').click()
  await p.locator('#lex7q').fill('drawdown')
  assert.match(await p.locator('#lex7 .lex7list:visible').innerText(),/降深/)
  await p.screenshot({path:path.join(__dirname,'lex7.png')})
  await p.keyboard.press('Escape')
  assert(await p.locator('#abs').isVisible())
  assert(await p.evaluate(()=>XysType.risk('Longer gaps were left unfilled.','较长的空隙被填充。').includes('未填补')&&!XysType.risk('Longer gaps were left unfilled.','未填补较长的空隙。')))
  assert(await p.evaluate(()=>sent.some(t=>t.includes('[0,1]'))&&sent.every(t=>!t.includes('[12]')&&!t.includes('Lee et al.'))))
  assert((await p.locator('#abs').innerText()).includes('[12]'))
  await p.locator('button[data-act=lang][data-val=zh]').click()
  assert(!(await p.locator('#abs').innerText()).includes('[12]'))
  await p.locator('[data-act=sources]').click()
  assert((await p.locator('#sources').innerText()).includes('[12]'))
  assert.equal(await p.locator('.reading .imageSource').count(),0)
  await p.keyboard.press('Escape')
  await p.locator('#readingTags .keyword').nth(1).click()
  assert(await p.locator('#topics .on').innerText()!=='推荐')
  await p.locator('.tune').first().click()
  assert.equal(await p.locator('.mixKey span').count(),5)
  assert.equal(await p.locator('.mixKey b').evaluateAll(es=>es.reduce((n,e)=>n+Number(e.textContent),0)),20)
  assert.deepEqual(errors,[])
  console.log('PASS engine routing, terminology and alerts, multi-keyword cards across 8 widths, source panel, citation-free translation, original text, tag navigation and mix chart')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
