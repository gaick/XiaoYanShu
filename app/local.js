// Offline bilingual reading. Plain English text only travels over the private WebView pipe.
(() => {
'use strict'
const host=window.chrome?.webview, native=!!host?.postMessage
const pending=new Map(), queue=new Map(), data=new Map()
let serial=0, timer, running=false, enabled=true, failure='', updated=()=>{}, onstate=()=>{}, pdfBusy=false
const cacheKey=doi=>doi+'|7-'+(window.XYS_FULL?'full':'lite')
const keyOf=(doi,i)=>doi+'|'+i
// A catalogue language can refer to the abstract alone. Screen each text
// separately before sending it to a model trained only for English.
const foreignCues=[
 /\b(?:dan|dalam|terhadap|berbasis|untuk|dengan|pengaruh|pada|melalui|pengembangan|penerapan|sebagai|sistem|menggunakan|penelitian|analisis|tinjauan|administratif|kehadiran|karyawan|pembelajaran|berdasarkan|mahasiswa|yang)\b/gi,
 /\b(?:del|los|las|para|sobre|investigación|mediante|desde|estudio|por|una|sus|entre|análisis|con|sistema|como|caso)\b/gi,
 /\b(?:dos|das|nas|uma|com|pelo|pela|estudo|análise|avaliação|ensino|pesquisa|para|sobre)\b/gi,
 /\b(?:des|dans|une|sur|pour|avec|les|par|aux|chez|étude|recherche|entre)\b/gi,
 /\b(?:der|das|und|zur|die|von|den|auf|mit|eine|aus|durch|unter|bei)\b/gi
]
function isEnglish(t){
 if(!/[a-zA-Z]{2,}/.test(t)||(t.match(/[\u4e00-\u9fff]/g)||[]).length>=t.length*.18)return false
 if(/\b(?:the|for|with|using|based|from|through|are|of|and|between|this|were|which|towards)\b/i.test(t))return true
 return !foreignCues.some(pattern=>new Set(t.toLowerCase().match(pattern)||[]).size>=2)
}
const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter('en',{granularity:'sentence'}):null
function sentences(text){
 const parts=segmenter?[...segmenter.segment(text)].map(r=>r.segment):text.split(/(?<=[.?!])\s+/)
 const results=[]
 for(const piece of parts){
  const s=piece.trim()
  if(!s)continue
  const prev=results[results.length-1]
  if(prev&&(/(?:\b(?:dr|mr|figs?|refs?|eqs?|e\.g|i\.e|et al|no|approx|vs|resp|cf)|\b[A-Z])\.$/i.test(prev)||/^[,;:]/.test(s)))results[results.length-1]+=' '+s
  else results.push(s)
 }
 return results
}
const store=new Promise(resolve=>{
 try{
  const req=indexedDB.open('XiaoYanShuReading',1)
  req.onupgradeneeded=()=>req.result.createObjectStore('abstracts',{keyPath:'doi'})
  req.onerror=req.onblocked=()=>resolve(null)
  req.onsuccess=()=>resolve(req.result)
 }catch{resolve(null)}
})
async function save(s){
 const db=await store
 if(!db)return
 try{
  const t=db.transaction('abstracts','readwrite')
  t.objectStore('abstracts').put({doi:cacheKey(s.doi),source:s.source,translation:s.translation,abstract:s.abstract,zh:s.zh,backend:s.backend,version:7})
 }catch{}
}
function restore(p,original){
 const item=data.get(p.doi)
 if(item)return item
 if(p.machine&&(!isEnglish(p.title)||(native&&enabled&&p.mtVersion!==7))){p.zh='';p.machine=false}
 const text=p.abstract||''
 const s={doi:p.doi,source:p.title,translation:'',abstract:text,en:sentences(text),zh:[],ready:false}
 data.set(p.doi,s)
 s.loading=store.then(db=>new Promise(resolve=>{
  if(!db)return resolve()
  try{
   const records=db.transaction('abstracts').objectStore('abstracts')
   // Only recover the English text from other editions and older releases.
   const keys=[cacheKey(p.doi),p.doi+'|7-'+(window.XYS_FULL?'lite':'full'),p.doi]
   function read(i){
    const r=records.get(keys[i])
    r.onerror=()=>resolve()
    r.onsuccess=()=>{
     const prev=r.result
     if(prev?.source===s.source){
      if(!s.abstract&&prev.abstract){p.abstract=s.abstract=prev.abstract;s.en=sentences(s.abstract)}
      if(i===0&&prev.version===7){
       if(prev.translation&&isEnglish(p.title)){
        s.translation=prev.translation
        if(!p.zh){p.zh=prev.translation;p.machine=true;p.mtVersion=7}
       }
       if(s.abstract===prev.abstract&&Array.isArray(prev.zh)){
        s.zh=prev.zh.map((line,j)=>s.en[j]&&isEnglish(s.en[j])&&typeof line==='string'?line:'')
        s.backend=prev.backend
       }
      }
     }
     if(!s.abstract&&i+1<keys.length)read(i+1)
     else resolve()
    }
   }
   read(0)
  }catch{resolve()}
 })).then(()=>{
  s.ready=true
  if(!original&&s.abstract)save(s)
  if(s.translation||s.abstract)updated(p,'restore')
 })
 return s
}
function status(){onstate({native,enabled,failure,running,count:queue.size,pdfBusy})}
window.addEventListener('pdf-priority',e=>{
 pdfBusy=!!e.detail?.busy
 if(pdfBusy&&timer){clearTimeout(timer);timer=null}
 status()
 if(!pdfBusy)schedule()
})
function call(type,props,ms){
 return new Promise((resolve,reject)=>{
  if(!native)return reject(Error('请使用内置 Python 的 桌面版'))
  const id='xys-'+type+'-'+Date.now()+'-'+(++serial)
  const token=setTimeout(()=>{pending.delete(id);reject(Error(type==='pdf'?'打开 PDF 超时':'本地翻译超时，请重试'))},ms)
  pending.set(id,m=>{clearTimeout(token);pending.delete(id);m.ok?resolve(m):reject(Error(m.error||'本机服务暂时不可用'))})
  try{host.postMessage({type,id,...props})}catch(err){clearTimeout(token);pending.delete(id);reject(err)}
 })
}
if(native)host.addEventListener('message',e=>{
 const m=e.data
 if(m?.type==='translate'||m?.type==='pdf')pending.get(m.id)?.(m)
})
function schedule(){
 if(!native||!enabled||failure||running||timer||!queue.size||pdfBusy)return
 timer=setTimeout(pump,30)
}
function enqueue(p,s,i,text,priority){
 if(!text||!native||!enabled||!isEnglish(text))return
 const k=keyOf(p.doi,i)
 const old=queue.get(k)
 if(old&&old.priority<=priority&&old.text===text)return
 queue.set(k,{p,s,i,text,priority})
}
function queuePaper(p,priority=3,includeAbstract=false){
 const s=restore(p)
 s.loading.then(()=>{
  if(!p.zh&&!s.translation)enqueue(p,s,-1,p.title,priority)
  if(includeAbstract&&(!window.XYS_FULL||priority===0))for(let i=0;i<s.en.length;i++){
   if(!s.zh[i])enqueue(p,s,i,s.en[i],priority===0?1:priority+5)
  }
  schedule()
 })
 return s
}
async function pump(){
 timer=null
 if(!native||!enabled||failure||running||!queue.size||pdfBusy)return
 running=true
 const candidates=[...queue.values()].sort((a,b)=>a.priority-b.priority)
 const batch=[]
 let length=0
 for(const job of candidates){
  if(job.priority!==candidates[0].priority||batch.length>=6||length>650)break
  if((job.i<0)!==(candidates[0].i<0))continue
  batch.push(job);length+=job.text.length
 }
 status()
 try{
  const {texts,backend}=await call('translate',{purpose:batch[0].i<0?'title':'abstract',texts:batch.map(j=>j.i<0?j.text:XysType.split(j.text).body)},180000)
  if(!Array.isArray(texts)||texts.length!==batch.length)throw Error('翻译结果不完整，请重试')
  const changed=new Map()
  for(const [n,{p,s,i,text}] of batch.entries()){
   const zh=String(texts[n]||'').trim()
   queue.delete(keyOf(p.doi,i))
   if(!zh)continue
   if(i<0){s.translation=zh;p.zh=zh;p.machine=true;p.mtVersion=7}
   else if(s.en[i]===text){s.zh[i]=zh;s.backend=s.backend&&backend&&s.backend!==backend?'mixed':backend}
   changed.set(p,s)
  }
  for(const [p,s] of changed){save(s);updated(p,batch[0].i<0?'title':'body')}
 }catch(err){failure=String(err.message||err).slice(0,160)}
 finally{running=false;status();schedule()}
}
function setAbstract(p,text,priority=0){
 const s=restore(p)
 if(text&&text!==s.abstract){
  p.abstract=s.abstract=text;s.en=sentences(text);s.zh=[];s.backend=''
  s.loading.then(()=>save(s))
 }
 return queuePaper(p,priority,true)
}
function init(opts){
 updated=opts.update;onstate=opts.onstate;enabled=opts.enabled
 status()
}
function setEnabled(on){
 enabled=on
 if(on){failure='';schedule()}
 status()
}
// Keep the selection's identity local. Do not serialize the catalogue entry,
// a conversation, a filesystem path or any model connection settings.
function pdf(url='',paper){
 const {title,doi,startPage,expectedHash}=paper||{}
 return call('pdf',{url,paper:{title,doi,startPage,expectedHash}},300000)
}
window.LocalReader=Object.freeze({native,init,restore,queuePaper,setAbstract,setEnabled,pdf,isEnglish})
})()
