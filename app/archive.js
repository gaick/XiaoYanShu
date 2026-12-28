// The library owns the archive. Windows PDF windows use a separate origin
// and only get a write receipt. Linux tabs share the library origin.
(() => {
 'use strict'
 const reader=!!document.getElementById('xys-pdf-model')
 const relay=reader&&!!window.XYS_WINDOWS,host=window.chrome?.webview
 const channel=!relay&&typeof BroadcastChannel==='function'?new BroadcastChannel('xys-paper-chats-v1'):null
 const pending=new Map()
 const notify=()=>window.dispatchEvent(new Event('xys-chats-changed'))
 if(channel)channel.onmessage=notify
 const changed=()=>{notify();channel?.postMessage('changed')}
 function enabled(){
  try{return JSON.parse(localStorage.getItem('xys-local-v4')||'{}')?.chatHistory!==false}
  catch{return false}
 }
 function database(){
  return new Promise((resolve,reject)=>{
   const request=indexedDB.open('XYS-Paper-Chats',1)
   request.onupgradeneeded=()=>{
    const store=request.result.createObjectStore('turns',{keyPath:'id'})
    store.createIndex('paper','hash')
   }
   request.onblocked=request.onerror=()=>reject(Error('无法打开本机对话记录'))
   request.onsuccess=()=>resolve(request.result)
  })
 }
 async function run(mode,op){
  const db=await database()
  try{
   return await new Promise((resolve,reject)=>{
    const tx=db.transaction('turns',mode)
    tx.onabort=()=>reject(Error('对话记录未能写入本机'))
    const out=op(tx.objectStore('turns'))
    tx.oncomplete=()=>resolve(out?.result)
   })
  }finally{db.close()}
 }
 function record(raw){
  const field=(key,max)=>typeof raw[key]==='string'?raw[key].trim().slice(0,max):''
  const hash=field('hash',65),mode=field('mode',16),quote=field('quote',3000),reply=field('reply',150000)
  const question=field('question',2000)
  if(!/^[a-f0-9]{64}$/.test(hash)||!['ask','translate','follow'].includes(mode)||!quote||!reply||
     (mode!=='translate'&&!question)||!Number.isSafeInteger(raw.page)||raw.page<1)throw Error('缺少有效的对话或论文信息')
  const name=field('name',256).split(/[\\/]/).pop()||'本地 PDF'
  const doi=field('doi',255)
  // Construct a fresh row. Never persist a native message, API credentials,
  // request headers, system prompts, full context or local file paths.
  return {id:crypto.randomUUID(),at:Date.now(),hash,name,title:field('title',650)||name,
   doi:/^10\.\d{4,9}\/[^\s]+$/i.test(doi)?doi:'',page:raw.page,paragraph:Number.isSafeInteger(raw.paragraph)?raw.paragraph:0,
   side:raw.side==='zh'?'zh':'en',quote,mode,question,reply,model:field('model',160),
   parent:mode==='follow'?field('parent',40):''}
 }
 async function save(raw){
  if(!enabled())return {disabled:true}
  const entry=record(raw)
  await run('readwrite',store=>store.add(entry))
  changed()
  return {entry}
 }
 function append(entry){
  if(!relay)return save(entry)
  return new Promise((resolve,reject)=>{
   const id='archive-'+crypto.randomUUID()
   const finish=m=>{
    pending.delete(id);clearTimeout(timer)
    if(m?.ok)resolve({disabled:!!m.disabled})
    else reject(Error('对话未保存，请先复制回复。'))
   }
   const timer=setTimeout(finish,15000)
   pending.set(id,finish)
   try{host.postMessage({type:'chatArchive',id,entry})}catch{finish()}
  })
 }
 if(host)host.addEventListener('message',async e=>{
  const m=e.data
  if(relay&&m?.type==='chatArchive'){pending.get(m.id)?.(m);return}
  if(reader||m?.type!=='chatIncoming'||typeof m.id!=='string')return
  const result={type:'chatReceipt',id:m.id,ok:false,disabled:false}
  try{
   const out=await save(m.entry)
   result.ok=true;result.disabled=!!out.disabled
  }catch{}
  host.postMessage(result)
 })
 async function remove(hash,id){
  await run('readwrite',store=>{
   const cursor=store.index('paper').openKeyCursor(IDBKeyRange.only(hash))
   cursor.onsuccess=()=>{
    const hit=cursor.result
    if(!hit)return
    if(!id||id===hit.primaryKey)store.delete(hit.primaryKey)
    hit.continue()
   }
  })
  changed()
 }
 window.XysArchive=Object.freeze(reader?{append}:{
  append,enabled,remove,read:()=>run('readonly',store=>store.getAll()),changed
 })
})()
