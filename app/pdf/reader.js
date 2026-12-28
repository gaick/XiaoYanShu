// All PDF resources come from the isolated, in-memory desktop origin.
const $ = id => document.getElementById(id)
const element = (tag,cls,parent) => {const e=document.createElement(tag);e.className=cls;parent.append(e);return e}
const icon=name=>`<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${window.ICONS[name]||''}</svg>`
const host=window.chrome?.webview, pending=new Map()
let seq=0
function send(type,extra={}){
 return new Promise((resolve,reject)=>{
  if(!host)return reject(Error('请从小研书 桌面版打开 PDF。'))
  const id='pdf-'+Date.now()+'-'+(++seq)
  const t=setTimeout(()=>{pending.delete(id);reject(Error('本地处理超时，请重试。'))},180000)
  pending.set(id,m=>{clearTimeout(t);pending.delete(id);m.ok?resolve(m):reject(Error(m.error||'本地服务暂时不可用。'))})
  try{host.postMessage({type,id,...extra})}catch(e){pending.delete(id);clearTimeout(t);reject(e)}
 })
}
host?.addEventListener('message',e=>pending.get(e.data?.id)?.(e.data))
const scroll=$('scroll'), wrap=$('pages'), bar=$('bar')
let doc, meta, pages=[], index=0, zoom=1, fraction=.5, drag=null, suppress=false, frame=0
let ready=false, busy=false, paused=false, failure='', epoch=0, total=0, count=0, selected=null
let db=null, storageOK=true, modelContext=''
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n))
const txt=e=>String(e?.message||e).slice(0,160)
function alertUser(s=''){$('alert').hidden=!s;$('alert').textContent=s}
const cached=()=>new Promise(resolve=>{
 try{
  const r=indexedDB.open('XYS-PDF',1)
  r.onupgradeneeded=()=>r.result.createObjectStore('translations')
  r.onerror=r.onblocked=()=>resolve(null)
  r.onsuccess=()=>resolve(r.result)
 }catch{resolve(null)}
})
// Do not accept translations made before watermark-aware layout detection.
const key=i=>'layout-8.0-'+(window.XYS_FULL?'full':'lite')+':'+meta.hash+':'+i
const usable=(b,s)=>typeof s==='string'&&s.trim()&&(
 /[\u3400-\u9fff]/.test(s)||(b.text.match(/[A-Za-z]{3,}/g)||[]).length<5)
function retrieve(){
 return new Promise(resolve=>{
  const fallback=()=>{storageOK=false;resolve()}
  if(!db)return fallback()
  try{
   const tr=db.transaction('translations','readonly')
   tr.oncomplete=resolve;tr.onabort=fallback
   const st=tr.objectStore('translations')
   for(const p of pages){
    if(!p.blocks.length)continue
    const req=st.get(key(p.i))
    req.onsuccess=()=>{
     const r=req.result
     if(!Array.isArray(r)||r.length!==p.blocks.length)return
     p.blocks.forEach((b,i)=>{if(r[i]?.src===b.text&&usable(b,r[i].zh)){b.zh=XysType.machine(r[i].zh,b.text,modelContext);b.engine=r[i].engine}})
    }
   }
  }catch{fallback()}
 })
}
function write(p){
 if(!db)return
 try{
  const tr=db.transaction('translations','readwrite')
  tr.onabort=()=>{storageOK=false;status()}
  const st=tr.objectStore('translations')
  st.put(p.blocks.map(b=>({src:b.text,zh:b.zh||'',engine:b.engine})),key(p.i))
 }catch{storageOK=false}
}
function pageRow(p,i){
 for(const b of p.blocks){
  const {body,refs}=XysType.split(b.text)
  b.source=body
  b.refs=refs
 }
 const row=element('div','row',wrap)
 row.dataset.page=i+1
 const paper=()=>element('div','paper',element('div','pane',row))
 const en=paper(),zh=paper()
 for(const el of [en,zh]){el.style.width=p.w+'px';el.style.height=p.h+'px'}
 const badge=element('div','badge',row)
 return {...p,i,row,en,zh,badge,serial:0}
}
function recalc(){
 total=0;count=0
 pages.forEach(p=>{total+=p.blocks.length;count+=p.blocks.filter(b=>b.zh).length})
}
function status(){
 const done=count===total&&total>0
 const m=pages.filter(p=>p.blocks.length).length
 const current=pages[index].blocks
 $('refs').hidden=!current.some(b=>b.refs.length)
 const state=failure?'翻译中断':done?'已译':paused?'已暂停':'翻译中'
 const local=current.length?`本页 ${current.filter(b=>b.zh).length}/${current.length} 段`:'本页保留原文'
 $('progress').textContent=`${state} ${count}/${total} 段 · ${local}`
 $('progress').title=`共 ${pages.length} 页，其中 ${m} 页识别到可译段落。图表、公式和参考文献等保留原文。`
 $('meter').firstElementChild.style.width=(total?100*count/total:0)+'%'
 $('note').textContent=!storageOK?'本机处理 · 本次无法保存进度':done?`已缓存识别到的段落${pages.length>m?' · '+(pages.length-m)+' 页保留原文':''}`:'本地 Python · '+(paused?'暂停后保留进度':'优先翻译当前页')
 $('note').textContent=(window.XYS_FULL?'全量版':'轻量版')+' · '+$('note').textContent
 const t=$('toggle')
 t.disabled=done||!ready
 t.innerHTML=done?icon('check')+'已完成':failure?icon('refresh-cw')+'重试':paused?icon('play')+'继续翻译':icon('pause')+'暂停翻译'
 for(const p of pages){
  const k=p.blocks.filter(b=>b.zh).length
  const missed=p.blocks.filter(b=>b.missed).length
  p.badge.hidden=!p.error&&!missed&&p.blocks.length>0&&(k===p.blocks.length||!!failure)
  p.badge.textContent=p.error?'此页无法绘制，请查看原版 PDF':missed?missed+' 段待重试':!p.blocks.length?'未识别到可译正文':paused?'翻译暂停':p.i===index?'本页翻译中…':'等待翻译'
 }
}
async function translate(){
 if(busy||paused||!ready||failure||count>=total)return
 busy=true
 const pass=epoch
 try{
  const p=pages.filter(p=>p.blocks.some(b=>!b.zh&&!b.missed)).sort((a,b)=>Math.abs(a.i-index)-Math.abs(b.i-index)||b.i-a.i)[0]
  if(!p)throw Error(`有 ${total-count} 段未生成中文，已保留原文。可点击「重试」补译。`)
  const batch=[];let length=0
  for(const b of p.blocks){
   if(b.zh||b.missed)continue
   if(batch.length&&(length+b.text.length>(window.XYS_FULL?920:1550)||batch.length===6))break
   batch.push(b);length+=b.text.length
  }
  const {texts,backend}=await send('translate',{purpose:'pdf',texts:batch.map(b=>b.source)})
  if(pass!==epoch)return
  if(!Array.isArray(texts)||texts.length!==batch.length)throw Error('翻译结果不完整，请重试。')
  for(const [j,b] of batch.entries()){
   if(!usable(b,texts[j])){b.missed=true;if(selected===b)pairText(b);continue}
   b.zh=XysType.machine(texts[j],b.text,modelContext);b.engine=backend;count++
   if(p.rendered)overlay(p,b)
   if(selected===b)pairText(b)
  }
  write(p)
 }catch(e){if(pass===epoch){failure=txt(e);alertUser(failure)}}
 finally{busy=false;status();if(!paused&&!failure&&count<total)setTimeout(translate,12)}
}
function differentNumbers(b){
 const numbers=t=>(t.normalize('NFKC').replace(/(?<=\d),(?=\d{3}\b)/g,'').match(/\d+(?:\.\d+)?/g)||[]).sort().join('|')
 return b.zh&&numbers(b.source)!==numbers(b.zh)
}
function pairText(b){
 if($('en').textContent!==b.text)$('en').textContent=b.text
 $('engineLabel').textContent='中文机译 · '+XysType.engine(b.engine)
 const warning=[differentNumbers(b)?'两侧的数字可能不一致，请核对原文。':'',XysType.risk(b.source,b.zh)].join('')
 $('numbers').hidden=!warning
 $('numbers').textContent=warning
 $('zh').textContent=b.zh||(b.missed?'这一段未生成中文，待重试。':paused?'翻译已暂停':'这一段正在等待本地翻译…')
 document.querySelector('[data-copy="zh"]').disabled=!b.zh
}
function expand(p,b){
 if(suppress)return
 selected=b
 $('pair').dataset.page=p.i+1
 $('pair').dataset.block=p.blocks.indexOf(b)
 $('heading').textContent=`第 ${p.i+1} 页 · 第 ${p.blocks.indexOf(b)+1} 段`
 pairText(b)
 $('pair').showModal()
 $('pair').scrollTop=0
}
function references(){
 const p=pages[index],list=$('refList')
 $('refTitle').textContent=`第 ${index+1} 页 · 引文`
 list.replaceChildren()
 p.blocks.forEach((b,n)=>{
  if(!b.refs.length)return
  const button=element('button','refEntry',list)
  element('small','',button).textContent=`第 ${n+1} 段`
  element('span','',button).textContent=b.zh||b.source
  element('b','',button).textContent=b.refs.join('　')
  button.onclick=()=>{$('references').close();expand(p,b)}
 })
 $('references').showModal()
 $('references').scrollTop=0
}
function rect(el,x,y,w,h){
 el.style.cssText=`left:${x}px;top:${y}px;width:${w}px;height:${h}px`
}
function mark(p,b){
 const el=element('div','mark',p.markers)
 rect(el,b.x,b.y,b.w,b.h)
 b.mark=el
 el.onclick=()=>expand(p,b)
 el.onmouseenter=()=>{el.classList.add('active');b.para?.classList.add('active')}
 el.onmouseleave=()=>{el.classList.remove('active');b.para?.classList.remove('active')}
}
function overlay(p,b){
 if(!b.zh||b.para)return
 // Only cover actual source lines. Untranslated regions, margins, plots and displayed math are untouched.
 for(const [x,y,w,h] of b.lines){
  if(p.background){
   // Restore the original watermark beneath this line, leaving charts and
   // neighbouring text intact while other blocks are still being translated.
   const s=p.ratio, a=Math.floor((x-.77)*s), top=Math.floor((y-.39)*s)
   const width=Math.ceil((x+w+.77)*s)-a, height=Math.ceil((y+h+.66)*s)-top
   p.copy.getContext('2d').drawImage(p.background,a,top,width,height,a,top,width,height)
   continue
  }
  const mask=element('div','cover',p.masks)
  rect(mask,x-.77,y-.39,w+1.54,h+1.05)
  mask.style.background=b.bg||'white'
 }
 const el=b.para=element('div','para',p.chinese)
 rect(el,b.x,b.y,b.w,b.h)
 el.tabIndex=0;el.setAttribute('role','button')
 const content=element('span','',el)
 content.lang='zh-CN'
 content.textContent=b.zh
 const heading=b.bold&&b.lines.length<=3
 const caption=/^(?:fig(?:ure)?\.?|table|scheme|plate|box|algorithm)\s*[(\d]/i.test(b.text)
 if(b.bold)el.classList.add('strong')
 if(heading)el.classList.add('section')
 if(caption)el.classList.add('caption')
 if(!b.bold&&!caption&&b.lines.length>=3&&b.w>14*b.size&&
    (b.lines[0][0]-b.x>b.size*.7||/^[A-Z][a-z]/.test(b.text)))content.style.textIndent='2em'
 // Fit the complete translation, including long English tokens. Click opens a full-size version.
 const lines=b.lines.length
 let lineHeight=lines===1?1.10:heading?1.25:caption?1.34:1.52
 const max=Math.min(b.size*(heading?1.08:caption?1:1.055),b.h/lineHeight)
 content.style.lineHeight=lineHeight
 let low=max*.54,high=max,sz=high
 const test=()=>{
  content.style.fontSize=sz+'px'
  return content.getBoundingClientRect().height/p.z
 }
 let h=test()
 if(lines>1&&h>b.h+.2){
  lineHeight=Math.max(heading?1.12:1.31,lineHeight*b.h/h)
  content.style.lineHeight=lineHeight
  h=test()
 }
 if(h>b.h+.2){
  for(let n=0;n<6;n++){
   sz=(low+high)/2;h=test()
   if(h>b.h+.2)high=sz
   else low=sz
  }
  sz=low;h=test()
 }
 const factor=Math.min(1,b.h/Math.max(1,h),b.w/Math.max(1,content.scrollWidth))
 if(factor<1)content.style.transform='scale('+factor+')'
 if((heading||caption)&&Math.abs(b.x+b.w/2-p.w/2)<10)content.style.textAlign='center'
 if(lines>1&&sz*factor<7)el.title='点击放大对照'
 if(differentNumbers(b)||XysType.risk(b.source,b.zh)){el.classList.add('review');el.title=XysType.risk(b.source,b.zh)||'数字可能不一致，点击核对中英文'}
 el.onclick=()=>expand(p,b)
 el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();expand(p,b)}}
 el.onmouseenter=()=>{el.classList.add('active');b.mark.classList.add('active')}
 el.onmouseleave=()=>{el.classList.remove('active');b.mark.classList.remove('active')}
}
function unmount(p){
 window.XysSelection?.unmount(p)
 p.serial++
 p.task?.cancel();p.task=null
 p.processing=false;p.rendered=false
 if(p.background)p.background.width=p.background.height=0
 p.background=p.copy=null
 for(const el of [p.en,p.zh]){
  for(const c of el.querySelectorAll('canvas')){c.width=0;c.height=0}
  el.replaceChildren()
 }
 for(const b of p.blocks){b.mark=null;b.para=null}
 p.masks=p.markers=p.chinese=null
}
async function show(p){
 if(p.processing||p.rendered||p.error)return
 p.processing=true
 const ticket=++p.serial
 try{
  const page=await doc.getPage(p.i+1)
  if(ticket!==p.serial)return
  const base=page.getViewport({scale:1})
  const scale=Math.min(5400/Math.max(base.width,base.height),Math.sqrt(7000000/(base.width*base.height)),Math.max(1.65,p.z*Math.max(1.45,devicePixelRatio)))
  const viewport=page.getViewport({scale})
  const c=element('canvas','',p.en)
  c.width=Math.ceil(viewport.width);c.height=Math.ceil(viewport.height)
  p.task=page.render({canvas:c,canvasContext:c.getContext('2d'),viewport})
  await p.task.promise
  if(ticket!==p.serial)return
  p.task=null
  const copy=p.copy=element('canvas','',p.zh)
  copy.width=c.width;copy.height=c.height
  copy.getContext('2d').drawImage(c,0,0)
  if(p.watermark&&p.blocks.length){
   try{
    const ops=await page.getOperatorList()
    if(ticket!==p.serial)return
    const bg=document.createElement('canvas')
    bg.width=c.width;bg.height=c.height
    p.task=page.render({canvas:bg,viewport,operationsFilter:i=>!textOps.has(ops.fnArray[i])})
    await p.task.promise
    if(ticket!==p.serial)return
    p.background=bg
   }catch{
    if(ticket!==p.serial)return
    // If a PDF cannot be replayed, use the normal line masks.
   }finally{if(ticket===p.serial)p.task=null}
  }
  p.markers=element('div','layer',p.en)
  p.masks=element('div','layer',p.zh)
  p.chinese=element('div','layer',p.zh)
  p.rendered=true;p.ratio=scale
  for(const b of p.blocks){mark(p,b);overlay(p,b)}
  page.cleanup()
 }catch(e){
  if(ticket===p.serial&&e?.name!=='RenderingCancelledException'){
   p.error=true;p.badge.hidden=false;p.badge.textContent='此页无法绘制，请查看原版 PDF'
   alertUser(`第 ${p.i+1} 页显示异常，可打开原版 PDF 核对。`)
  }
 }finally{if(ticket===p.serial)p.processing=false}
}

function jump(i){
 if(!pages.length)return
 const p=pages[clamp(Math.round(i)||0,0,pages.length-1)]
 scroll.scrollTop=p.row.offsetTop-14
 $('page').value=p.i+1
 schedule()
}
function sync(){
 frame=0
 const a=scroll.scrollTop, h=scroll.clientHeight, bottom=a+h
 let best=0,top=0
 for(const p of pages){
  const y=p.row.offsetTop, b=y+p.height
  const score=Math.min(b,bottom)-Math.max(y,a)
  if(score>best){best=score;top=p.i}
  if(b<a-h*.85||y>bottom+h*.85){
   if(p.rendered||p.processing)unmount(p)
  }else if(b>a-h*.38&&y<bottom+h*.38)show(p)
 }
 if(index!==top){index=top;if(ready)status()}
 if(document.activeElement!==$('page'))$('page').value=index+1
 $('prev').disabled=index===0
 $('next').disabled=index===pages.length-1
}
function schedule(){if(!frame)frame=requestAnimationFrame(sync)}
function pan(){
 const travel=bar.scrollWidth-bar.clientWidth
 fraction=travel>0?bar.scrollLeft/travel:.5
 for(const p of pages){
  const overflow=Math.max(0,p.w*p.z-p.area)
  p.row.style.setProperty('--dx',(-p.w*p.z/2+(.5-fraction)*overflow)+'px')
 }
}
let qualityTimer
function resize(z=zoom,anchor=scroll.clientHeight*.35){
 if(!pages.length)return
 window.XysSelection?.clear()
 const current=pages.find(p=>p.row.offsetTop+p.height>=scroll.scrollTop+anchor)||pages[index]
 const at=(scroll.scrollTop+anchor-current.row.offsetTop)/(current.height||1)
 const first=!current.height
 zoom=clamp(Math.round(z*100)/100,.65,3)
 const area=pages[0].en.parentElement.clientWidth
 for(const p of pages){
  p.area=area;p.z=area/p.w*zoom;p.height=p.h*p.z
  p.row.style.height=p.height+'px'
  p.row.style.setProperty('--z',p.z)
 }
 $('fit').textContent=zoom===1?'适宽':Math.round(zoom*100)+'%'
 $('plus').disabled=zoom>=3;$('minus').disabled=zoom<=.65
 bar.hidden=zoom<=1
 bar.firstElementChild.style.width=100*zoom+'%'
 bar.scrollLeft=(bar.scrollWidth-bar.clientWidth)*fraction
 pan()
 if(!first)scroll.scrollTop=current.row.offsetTop+at*current.height-anchor
 schedule()
 clearTimeout(qualityTimer)
 qualityTimer=setTimeout(()=>{
  for(const p of pages)if(p.rendered&&(p.ratio<1.18*p.z||p.ratio>Math.max(2,p.z*3.4)))unmount(p)
  schedule()
 },350)
}
function bind(){
 document.querySelectorAll('[data-icon]').forEach(e=>{
  e.insertAdjacentHTML('afterbegin',icon(e.dataset.icon))
  if(e.title)e.setAttribute('aria-label',e.title)
 })
 $('prev').onclick=()=>jump(index-1)
 $('next').onclick=()=>jump(index+1)
 $('page').onfocus=e=>e.target.select()
 $('page').onchange=e=>jump(Number(e.target.value)-1)
 $('page').onkeydown=e=>{if(e.key==='Enter')e.target.blur()}
 $('minus').onclick=()=>resize(zoom-.15)
 $('plus').onclick=()=>resize(zoom+.15)
 $('fit').onclick=()=>resize(1)
 $('help').onclick=()=>$('info').showModal()
 $('refs').onclick=references
 $('original').onclick=()=>send('original').catch(e=>alertUser(txt(e)))
 $('toggle').onclick=()=>{
  if(!ready)return
  if(failure){
   for(const p of pages)for(const b of p.blocks)delete b.missed
   failure='';paused=false;alertUser()
  }
  else paused=!paused
  status();translate()
 }
 $('forget').onclick=async()=>{
  if(!ready||!db)return
  if(!window.confirm('删除这篇论文在当前版本的 PDF 译文？下次需要重新翻译。原文件、收藏、摘要和其他论文都会保留。'))return
  const wasPaused=paused
  epoch++;paused=true;ready=false;$('forget').disabled=true;status()
  try{
   await new Promise((resolve,reject)=>{
    const tx=db.transaction('translations','readwrite')
    tx.oncomplete=resolve;tx.onabort=reject
    const store=tx.objectStore('translations')
    for(const p of pages)store.delete(key(p.i))
   })
  }catch{
   paused=wasPaused;ready=true;$('forget').disabled=false;status();translate()
   $('info').close();alertUser('删除未完成，原有译文已保留。');return
  }
  ready=true;$('forget').disabled=false;failure=''
  for(const p of pages){
   for(const b of p.blocks){delete b.zh;delete b.missed;delete b.engine}
   if(p.rendered||p.processing)unmount(p)
  }
  recalc();status();schedule();alertUser();$('info').close()
 }
 $('pair').onclose=()=>{selected=null}
 document.querySelectorAll('[data-close]').forEach(e=>e.onclick=()=>e.closest('dialog').close())
 document.querySelectorAll('dialog').forEach(d=>d.onclick=e=>{if(e.target===d)d.close()})
 document.querySelectorAll('[data-copy]').forEach(el=>el.onclick=async()=>{
  try{await navigator.clipboard.writeText($(el.dataset.copy).textContent);el.innerHTML=icon('check')}
  catch{
   const r=document.createRange();r.selectNodeContents($(el.dataset.copy))
   const s=getSelection();s.removeAllRanges();s.addRange(r)
   el.textContent='Ctrl + C'
  }
  setTimeout(()=>el.innerHTML=icon('copy'),1800)
 })
 document.addEventListener('keydown',e=>{
  if(document.querySelector('dialog[open]')||e.target.closest('input, textarea, [contenteditable], [data-xys-tool]'))return
  if(e.ctrlKey&&['+','=','-','0'].includes(e.key)){e.preventDefault();resize(e.key==='0'?1:zoom+(e.key==='-'?-.15:.15))}
  if(['ArrowLeft','ArrowRight','Home','End','PageDown','PageUp'].includes(e.key)){
   e.preventDefault()
   jump(e.key==='Home'?0:e.key==='End'?pages.length-1:index+(['ArrowLeft','PageUp'].includes(e.key)?-1:1))
  }
 })
 scroll.addEventListener('scroll',schedule,{passive:true})
 scroll.addEventListener('wheel',e=>{
  if(e.ctrlKey){e.preventDefault();resize(zoom+(e.deltaY<0?.1:-.1),e.clientY-scroll.getBoundingClientRect().top)}
  else if(zoom>1&&(e.shiftKey||Math.abs(e.deltaX)>Math.abs(e.deltaY))){
   e.preventDefault();bar.scrollLeft+=e.deltaX||e.deltaY
  }
 },{passive:false})
 scroll.addEventListener('pointerdown',e=>{
  suppress=false
  if(zoom<=1||e.button!==0)return
  drag={x:e.clientX,at:bar.scrollLeft}
 })
 window.addEventListener('pointermove',e=>{
  if(!drag)return
  if(Math.abs(e.clientX-drag.x)>4){suppress=true;scroll.classList.add('drag')}
  if(suppress)bar.scrollLeft=drag.at-(e.clientX-drag.x)*2
 })
 function drop(){drag=null;scroll.classList.remove('drag');setTimeout(()=>{suppress=false},32)}
 window.addEventListener('pointerup',drop);window.addEventListener('pointercancel',drop)
 bar.addEventListener('scroll',pan,{passive:true})
 new ResizeObserver(()=>resize()).observe(scroll)
}
let textOps
async function start(){
 bind()
 if(!host)throw Error('请从小研书 桌面版打开 PDF。')
 const layout=send('layout').catch(e=>({error:txt(e)}))
 const store=cached()
 const path=s=>new URL(s,import.meta.url).href
 const lib=await import('./pdf.mjs')
 textOps=new Set(['showText','showSpacedText','nextLineShowText','nextLineSetSpacingShowText'].map(name=>lib.OPS[name]))
 lib.GlobalWorkerOptions.workerSrc=path('pdf.worker.mjs')
 const [json,file]=await Promise.all([fetch('/document.json',{cache:'no-store'}),fetch('/document.pdf',{cache:'no-store'})])
 if(!json.ok||!file.ok)throw Error('无法读取 PDF，请重新打开。')
 meta=await json.json()
 $('name').textContent=$('name').title=meta.name
 const job=lib.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,enableXfa:false,stopAtErrors:false,cMapUrl:path('cmaps/'),cMapPacked:true,standardFontDataUrl:path('standard_fonts/'),wasmUrl:path('wasm/'),iccUrl:path('iccs/')})
 job.onPassword=()=>{job.destroy();problem('此文件需要密码，请使用已解锁的版本或查看原版 PDF。')}
 doc=await job.promise
 $('total').textContent='/ '+doc.numPages
 const info=await layout
 if(!info.pages||info.pages.length!==doc.numPages)throw Error(info.error||'版面与原文页数不符，请使用原版 PDF。')
 pages=info.pages.map(pageRow)
 if(!pages.length)throw Error('未能读取页面。')
 const intro=pages[0].blocks.map(b=>b.text).join(' ').slice(0,3800)
 if(XysType.transformerContext(intro))modelContext=intro
 db=await store
 $('forget').disabled=!db
 await retrieve()
 window.XysSelection?.install({pages,scroll,bar})
 window.XysAssistant?.init?.({pages,meta,send,jumpPage:n=>jump(n-1)})
 recalc()
 ready=true
 $('loading').hidden=true
 resize()
 if(Number.isInteger(meta.startPage)&&meta.startPage>1){
  index=clamp(meta.startPage-1,0,pages.length-1)
  jump(index)
 }
 status()
 translate()
}
function problem(message){
 $('loading').hidden=false
 $('loading').querySelector('.spin').hidden=true
 $('loading').querySelector('p').textContent=message
 $('note').textContent='可以用右上角的原版 PDF 阅读'
 $('toggle').textContent='无法翻译'
 $('progress').textContent='当前文件不支持对照'
 $('tip').textContent=''
 $('forget').disabled=true
}
start().catch(e=>problem(txt(e)))
