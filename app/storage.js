// An allowlist, never an origin reset. The PDF reader has a different WebView
// profile on Windows. Its translation store is never opened for writing here.
(() => {
 'use strict'
 const host=window.chrome?.webview, calls=new Map()
 let serial=0
 host?.addEventListener('message',e=>calls.get(e.data?.id)?.(e.data))
 function rpc(type,ticket){
  if(!host)return Promise.resolve({ok:true,temp:0})
  return new Promise((resolve,reject)=>{
   const id='storage-'+Date.now()+'-'+(++serial)
   const done=(m)=>{clearTimeout(timer);calls.delete(id);m?.ok?resolve(m):reject(Error('本机存储暂不可用，请重新统计。'))}
   const timer=setTimeout(()=>done(),25000)
   calls.set(id,done)
   try{host.postMessage({type,id,ticket})}catch{done()}
  })
 }
 function size(n){
  if(!Number.isFinite(n)||n<0)return '未统计'
  if(n<1024)return n+' B'
  const unit=Math.min(3,Math.floor(Math.log(n)/Math.log(1024)))
  return (n/1024**unit).toFixed(unit===1?1:2)+' '+['B','KiB','MiB','GiB'][unit]
 }
 const measure=value=>new TextEncoder().encode(JSON.stringify(value)).length
 async function visit(database,table,write,callback){
  return new Promise((resolve,reject)=>{
   const req=indexedDB.open(database)
   req.onupgradeneeded=()=>req.transaction.abort()
   req.onerror=req.onblocked=()=>reject(Error('无法访问本机阅读数据。'))
   req.onsuccess=()=>{
    const db=req.result
    try{
     const tx=db.transaction(table,write?'readwrite':'readonly')
     tx.oncomplete=()=>{db.close();resolve()}
     tx.onabort=()=>{db.close();reject(Error('本机阅读数据暂时不可用。'))}
     const c=tx.objectStore(table).openCursor()
     c.onsuccess=()=>{if(c.result){callback(c.result);c.result.continue()}}
    }catch(e){db.close();reject(e)}
   }
  })
 }
 async function drafts(protectedIds,remove){
  // Preserve every personal reference, current catalogue and all translations,
  // including partial progress, legacy formats and the other edition's entries.
  const keep=protectedIds()
  const library=JSON.parse(localStorage.getItem('xys-papers-v4')||'[]')
  for(const p of library)keep.add(p.doi)
  const state=JSON.parse(localStorage.getItem('xys-local-v4')||'{}')
  for(const k of ['saved','likes','history','hidden'])for(const id of state[k]||[])keep.add(id)
  for(const e of state.events||[])keep.add(e.doi)
  const keys=new Set()
  let reading=0,discard=0
  await visit('XiaoYanShuReading','abstracts',!!remove,c=>{
   const r=c.value, n=measure(r)
   reading+=n
   const match=typeof c.key==='string'&&c.key.match(/^(10\.\d{4,9}\/\S+)\|7-(lite|full)$/i)
   if(!match||r?.version!==7||r.doi!==c.key||keep.has(match[1])||
      typeof r.source!=='string'||typeof r.abstract!=='string'||r.translation!==''||
      !Array.isArray(r.zh)||r.zh.some(v=>v!==''))return
   if(remove){if(!remove.has(c.key))return;c.delete()}
   keys.add(c.key);discard+=n
  })
  return {keys,reading,discard}
 }
 async function pdfSize(){
  if(!indexedDB.databases)return null
  if(!(await indexedDB.databases()).some(x=>x.name==='XYS-PDF'))return 0
  let bytes=0
  await visit('XYS-PDF','translations',false,c=>{bytes+=measure(c.value)})
  return bytes
 }
 function show({modal,protectedIds,saved,back}){
  const win=!!window.XYS_WINDOWS
  modal('storage','存储管理','<section id="storage" class="inside">'+
   '<div class="space-intro"><b>论文与译文会保留</b><p>已收藏 '+saved+' 篇。清理不会改动收藏、喜欢、历史、原始 PDF 和已有译文。</p></div>'+
   '<div class="space-group"><div><b>临时缓存</b><strong data-size="temp">统计中…</strong></div>'+
   '<p class="hint" id="space-detail">仅清理已移出文库且没有译文的摘要和过期临时文件。</p>'+
   '<button type="button" class="soft" id="space-clear" disabled>清理缓存</button></div>'+
   (win?'<div class="space-group"><div><b>其他版本的翻译组件</b><strong data-size="other">统计中…</strong></div>'+
   '<p class="hint" id="space-other">不含当前版本。重新使用其他版本时会从对应的 EXE 解压。</p>'+
   '<button type="button" class="soft" id="space-purge" disabled>移除其他版本组件</button></div>':'')+
   '<div class="space-group kept"><h3>保留项目</h3>'+
   '<div><span>标题与摘要数据库</span><span data-size="reading">—</span></div>'+
   (host?'<div><span>PDF 译文数据库</span><span data-size="pdf">—</span></div>':'')+
   (win?'<div><span>当前翻译组件</span><span data-size="engines">—</span></div>':
    host?'<div><span>本次阅读的临时 PDF</span><span data-size="session">—</span></div>':'')+
   '<p class="hint">占用为估算值。'+(win?'当前组件首次翻译时解压。':'')+
    (host?'再次打开内容相同的 PDF 可接着翻译。删除单篇译文请到阅读器右上角的帮助中操作。':'')+'</p></div>'+
   '<div class="space-foot"><button type="button" id="space-back">返回设置</button><button type="button" id="space-check">重新统计</button></div>'+
   '<p class="hint" role="status" aria-live="polite"></p></section>')
  const area=document.getElementById('storage'),find=s=>area.querySelector(s)
  const state=find('[role=status]'), clear=find('#space-clear'), purge=find('#space-purge'),check=find('#space-check')
  let snapshot,available,total=0
  find('#space-back').onclick=back
  check.onclick=()=>refresh()
  clear.onclick=()=>{
   if(confirm('清理约 '+size(total)+' 临时缓存？\n仅移除文库外未翻译的摘要和过期临时文件。原文、译文、收藏和历史都会保留。'))refresh('storageClear')
  }
  if(purge)purge.onclick=()=>{
   if(confirm('移除其他版本的 '+snapshot.count+' 套翻译组件（约 '+size(snapshot.other)+'）？\n请先关闭其他版本的小研书。当前组件、个人资料与译文会保留，其他版本下次使用时会重新解压。'))refresh('storagePurge')
  }
  async function refresh(type='storageStatus'){
   check.disabled=clear.disabled=true
   if(purge)purge.disabled=true
   state.textContent=type==='storageStatus'?'正在统计…':'正在清理…'
   try{
    const result=await rpc(type,snapshot?.ticket)
    const freed=type==='storageClear'?(await drafts(protectedIds,available.keys)).discard:0
    snapshot=result
    available=await drafts(protectedIds)
    if(!win&&host)snapshot.pdf=await pdfSize().catch(()=>null)
    total=available.discard+(snapshot.temp||0)
    const sizes={...snapshot,temp:total,reading:snapshot.reading??available.reading}
    for(const item of area.querySelectorAll('[data-size]'))item.textContent=size(sizes[item.dataset.size])
    find('#space-detail').textContent='文库外未翻译的摘要 '+available.keys.size+' 条 · 过期临时文件 '+size(snapshot.temp||0)+'。'+
     (win?'只清理超过 24 小时的解析临时文件。':host?'临时 PDF 随服务退出清除。':'')
    clear.disabled=!total
    if(purge){
     purge.disabled=!snapshot.other
     find('#space-other').textContent=snapshot.count?'另有 '+snapshot.count+' 套组件。重新使用其他版本时会从对应的 EXE 解压，无需联网。':'没有发现可移除的其他版本组件。'
    }
    state.textContent=(type==='storageStatus'?'':'已清理约 '+size((result.freed||0)+freed)+'。')+(result.skipped?'已跳过部分无法安全清理的文件。':'')
   }catch{state.textContent='统计或清理未完成，请关闭其他版本后重新统计。'}
   finally{check.disabled=false}
  }
  refresh()
 }
 window.XysStorage=Object.freeze({show})
})()
