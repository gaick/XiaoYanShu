// The preview and request use the exact same passage list. No automatic cloud calls.
(() => {
'use strict'
const model=window.XysModel
if(!model)return
const icon=model.icon, el=id=>document.getElementById(id)
const entry=el('xys-pdf-model')
entry.insertAdjacentHTML('afterbegin',icon('model'))
model.paint()
const menu=document.createElement('div')
menu.className='xai'
menu.id='xys-selection-menu'
menu.dataset.xysTool=''
menu.setAttribute('role','group')
menu.setAttribute('aria-label','选句操作')
menu.hidden=true
if(menu.showPopover)menu.setAttribute('popover','manual')
menu.innerHTML=`<button data-mode="ask">${icon('model')}问 AI</button><button data-mode="translate">${icon('translate')}按原文重译</button><button id="xys-copy-selection" aria-label="复制所选文字" title="复制所选文字">${icon('copy')}</button>`
document.body.append(menu)
let pick,context,jump,paper,session=null
const box=document.createElement('dialog')
box.className='xai'
box.id='xys-assistant'
box.dataset.xysTool=''
box.setAttribute('aria-label','论文选句助手')
box.innerHTML=`
 <div class="xai-head">
  <div class="xai-switch"><button data-mode="ask">${icon('model')}问 AI</button><button data-mode="translate">${icon('translate')}按原文重译</button></div>
  <button class="xai-icon" id="xa-close" aria-label="关闭">${icon('close')}</button>
 </div>
 <div class="xa-body">
  <div class="xa-label"><span id="xa-location"></span><button id="xa-copy" title="复制选句">${icon('copy')}复制</button></div>
  <blockquote id="xa-quote"></blockquote>
  <div id="xa-prompt">
   <label for="xa-question">想了解这句话的哪一点？</label>
   <textarea id="xa-question" rows="3" maxlength="2000" placeholder="例如，这里的假设对研究结论有什么影响？" autocomplete="off"></textarea>
  </div>
  <p id="xa-translate-note" hidden></p>
  <section id="xa-result" hidden>
   <div class="xa-label"><b id="xa-output-title"></b><button id="xa-copy-output">${icon('copy')}复制</button></div>
   <p class="xai-sub" id="xa-previous" hidden></p>
   <div id="xa-output" aria-live="polite"></div>
   <p class="xai-sub" id="xa-generated"></p>
  </section>
  <div class="xa-options"><label><input type="checkbox" id="xa-related" checked>结合论文其他段落</label>
   <button id="xa-source-toggle" aria-expanded="false" aria-controls="xa-sources">预览上下文</button></div>
  <div id="xa-sources" hidden></div>
  <div id="xa-config-row">
   <button id="xa-config" data-model-button>${icon('link')}<span data-model-state>模型连接</span></button>
   <p id="xa-info"></p>
  </div>
  <p class="xai-msg" role="status" id="xa-status"></p>
 </div>
 <div class="xai-foot"><span id="xa-hint"></span><button id="xa-send" class="xai-primary">发送</button></div>`
document.body.append(box)
const get=id=>box.querySelector('#xa-'+id)
const question=get('question'), list=get('sources'), send=get('send')
const body=box.querySelector('.xa-body')
function dismiss(){
 if(menu.hidePopover&&menu.matches(':popover-open'))menu.hidePopover()
 menu.hidden=true
 pick=null
}
function select(value){
 dismiss()
 if(!context||!value?.text?.trim()||box.open)return
 pick={...value,text:value.text.trim()}
 const r=value.rect
 const parent=el('pair')?.open?el('pair'):document.body
 if(menu.parentNode!==parent)parent.append(menu)
 menu.hidden=false
 if(menu.showPopover)menu.showPopover()
 const x=Math.max(8,Math.min(innerWidth-menu.offsetWidth-8,(r.left+r.right-menu.offsetWidth)/2))
 const y=r.bottom+menu.offsetHeight+14<innerHeight?r.bottom+8:r.top-menu.offsetHeight-9
 menu.style.left=x+'px'
 menu.style.top=Math.max(7,Math.min(innerHeight-menu.offsetHeight-7,y))+'px'
}
function init(info){
 context=window.XysContext.create(info.pages)
 jump=info.jumpPage
 const {name,hash,title,doi}=info.meta||{}
 const first=info.pages[0]?.blocks?.[0]
 const candidate=first?.text?.trim()
 const likelyTitle=candidate?.length>8&&candidate.length<320&&(first.bold||first.size>=14)&&
  !/^(?:abstract|introduction|keywords|摘要|引言)\b/i.test(candidate)
 paper={hash,name,doi,title:title||(likelyTitle?candidate:'')||name}
}
function message(text='',bad=false){
 get('status').textContent=text
 get('status').classList.toggle('xai-error',bad)
}
function enabled(){
 const s=session
 if(!s)return
 const ok=s.dest?.configured
 const busy=!!s.pending
 send.textContent=busy?(s.pending==='ask'?'正在回答…':'正在重译…'):!ok?'配置模型':s.mode==='translate'?'发送并重译':'发送问题'
 send.disabled=busy||!s.parts?.length||!!(ok&&s.mode==='ask'&&!question.value.trim())
 get('hint').textContent=busy?'等待时可以切换标签':!ok?'未配置模型，选句不会发送':s.mode==='ask'?'Ctrl + Enter 发送':'不改动原文和本机译文'
 get('related').disabled=get('config').disabled=busy
 question.readOnly=s.pending==='ask'
 for(const tab of box.querySelectorAll('.xai-switch button')){
  const mode=tab.dataset.mode
  tab.dataset.ready=String(!!s.tabs[mode].result)
  tab.title=s.tabs[mode].result?(mode==='ask'?'查看已有回答':'查看已有重译结果'):''
  tab.setAttribute('aria-pressed',String(s.mode===mode))
 }
}
function connection(data){
 if(!session)return
 session.dest=data
 const ok=data?.configured
 get('config').querySelector('span').textContent=ok?data.model:'模型连接'
 get('config').title=ok?data.baseUrl+' · 修改模型连接':'设置模型连接'
 get('info').textContent=ok?
  '发送后，'+new URL(data.baseUrl).host+' 将收到选句'+(session.mode==='ask'?'、问题和':'和')+'预览中的原文片段。调用可能计费，回复按设置保存在本机。':
  '支持 DeepSeek、GPT、Claude、Gemini 和兼容接口。可选择在本机记住密钥。'
 enabled()
}
function renderParts(){
 const s=session
 if(!s)return
 list.replaceChildren()
 s.parts=null
 message(s.tabs[s.mode].error,!!s.tabs[s.mode].error)
 try{
  s.parts=context(s.sel,s.mode==='ask'?question.value:'',get('related').checked)
  for(const p of s.parts){
   const item=document.createElement('div')
   const b=document.createElement('button')
   b.textContent='第 '+p.page+' 页 · 第 '+p.paragraph+' 段'
   b.title='关闭对话并查看原文页'
   b.onclick=()=>{
    if(s.pending)return
    box.close()
    if(el('pair')?.open)el('pair').close()
    jump(p.page)
   }
   const reason=document.createElement('span')
   reason.textContent=p.reason
   const text=document.createElement('p')
   text.textContent=p.original
   item.append(b,reason,text)
   list.append(item)
  }
 }catch(e){message(e.message,true)}
 get('source-toggle').textContent=(list.hidden?'预览上下文':'收起上下文')+' · '+(s.parts?.length||0)+' 段'
 enabled()
}
function labelResult(){
 const ask=session.mode==='ask',result=session.tabs[session.mode].result
 const edited=ask&&result&&result.question!==question.value.trim()
 get('output-title').textContent=edited?'上次回答':ask?'回答':'重译结果'
 get('previous').hidden=!edited
 get('previous').textContent=edited?result.question:''
}
function showResult(){
 const result=session.tabs[session.mode].result
 resetCopy(get('copy-output'))
 get('result').hidden=!result
 get('output').textContent=result?.reply||''
 get('generated').textContent=result?result.model+' · '+result.saved+' · 请核对原文中的数值和结论。':''
 get('generated').classList.toggle('xai-error',!!result?.failed)
 labelResult()
}
function setMode(mode){
 if(!session||session.mode===mode)return
 const current=session.tabs[session.mode]
 if(current){current.scroll=body.scrollTop;current.preview=!list.hidden}
 const ask=mode==='ask'
 session.mode=mode
 const tab=session.tabs[mode]
 list.hidden=!tab.preview
 get('source-toggle').setAttribute('aria-expanded',String(!list.hidden))
 get('prompt').hidden=!ask
 get('translate-note').hidden=ask
 get('translate-note').textContent=session.sel.side==='en'?'根据所在段落的术语和上下文，将所选英文重新译成中文。':'模型将从同段英文中找出选句对应的原文，重新译成中文。若两边分句不同，建议直接选择英文。'
 showResult()
 renderParts()
 connection(session.dest)
 body.scrollTop=tab.scroll||0
 if(tab.reveal){tab.reveal=false;get(tab.error?'status':'result').scrollIntoView({block:'nearest'})}
 if(ask&&!tab.result)question.focus({preventScroll:true})
}
function open(mode){
 if(!pick||box.open)return
 // Tab state belongs to this selection. Archive only complete, successful turns.
 const s=session={sel:pick,pending:null,dest:model.current,tabs:{ask:{},translate:{}}}
 dismiss()
 get('location').textContent='第 '+s.sel.page+' 页 · '+(s.sel.side==='zh'?'中文译文':'英文原文')
 get('quote').textContent=s.sel.text
 get('quote').lang=s.sel.side==='zh'?'zh-CN':'en'
 question.value=''
 get('related').checked=true
 box.showModal()
 setMode(mode)
 model.refresh().catch(e=>{if(session===s)message(e.message,true)})
}
async function archive(s,mode,result){
 try{
  const {page,block,side,text}=s.sel
  const receipt=await window.XysArchive.append({...paper,page,paragraph:block+1,side,quote:text,
   mode,question:result.question,reply:result.reply,model:result.model})
  result.saved=receipt.disabled?'本机记录已关闭':'已存入「AI 对话」'
 }catch{
  result.failed=true
  result.saved='未能保存，请复制留存'
 }
 // A different selection or response might already be visible.
 if(s===session&&box.open&&s.mode===mode&&s.tabs[mode].result===result){
  get('generated').textContent=result.model+' · '+result.saved+' · 请核对原文中的数值和结论。'
  get('generated').classList.toggle('xai-error',!!result.failed)
 }
}
async function submit(){
 const s=session
 if(!s||s.pending||send.disabled)return
 if(!s.dest?.configured){model.open();return}
 // A late reply belongs to the mode that sent it, even if the other tab
 // is now visible. Keep the previous success until its replacement arrives.
 const {mode,dest}=s,tab=s.tabs[mode],input=mode==='ask'?question.value.trim():''
 s.pending=mode
 tab.error=''
 enabled()
 message()
 try{
  const request=XysContext.request(s.sel,input,s.parts,mode)
  const response=await model.chat(dest,request.system,request.prompt)
  if(!response.reply?.trim())throw Error('没有收到模型正文，请重试。')
  tab.result={reply:response.reply,model:dest.model,question:input,saved:'正在保存…'}
  archive(s,mode,tab.result)
 }catch(e){
  if(session===s&&box.open){tab.error=e.message;model.refresh().catch(()=>{})}
 }finally{
  s.pending=null
  if(s===session&&box.open){
   connection(model.current)
   if(s.mode!==mode)tab.reveal=true
   else{
    if(tab.error)message(tab.error,true)
    else showResult()
    get(tab.error?'status':'result').scrollIntoView({block:'nearest'})
   }
  }
 }
}
const copies=new WeakMap()
function resetCopy(button){
 const job=copies.get(button)
 if(!job)return
 clearTimeout(job.timer)
 button.innerHTML=job.before
 copies.delete(button)
}
async function copy(button,text){
 if(!text)return
 resetCopy(button)
 const job={before:button.innerHTML}
 copies.set(button,job)
 let label='已复制'
 try{await navigator.clipboard.writeText(text)}
 catch{label='复制失败'}
 if(copies.get(button)!==job)return
 button.textContent=label
 job.timer=setTimeout(()=>resetCopy(button),1300)
}
menu.addEventListener('pointerdown',e=>e.preventDefault())
menu.addEventListener('contextmenu',e=>e.preventDefault())
for(const b of menu.querySelectorAll('[data-mode]'))b.onclick=()=>open(b.dataset.mode)
for(const b of box.querySelectorAll('[data-mode]'))b.onclick=()=>setMode(b.dataset.mode)
el('xys-copy-selection').onclick=e=>copy(e.currentTarget,pick?.text)
get('copy').onclick=e=>copy(e.currentTarget,session?.sel.text)
get('copy-output').onclick=e=>copy(e.currentTarget,get('output').textContent)
get('close').onclick=()=>box.close()
box.addEventListener('close',()=>{
 if(box.open)return
 session=null
 resetCopy(get('copy'))
 resetCopy(get('copy-output'))
 list.replaceChildren()
 question.value=''
 for(const id of ['quote','output','previous','generated','status'])get(id).textContent=''
 window.XysSelection?.clear()
})
get('source-toggle').onclick=()=>{
 list.hidden=!list.hidden
 get('source-toggle').setAttribute('aria-expanded',String(!list.hidden))
 get('source-toggle').textContent=(list.hidden?'预览上下文':'收起上下文')+' · '+(session.parts?.length||0)+' 段'
}
get('related').onchange=renderParts
question.oninput=()=>{session.tabs.ask.error='';labelResult();renderParts()}
question.onkeydown=e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&!e.isComposing){e.preventDefault();submit()}}
send.onclick=submit
window.addEventListener('xys-model-update',e=>connection(e.detail))
window.XysAssistant=Object.freeze({init,select,dismiss})
})()
