// In-app upgrades are independent of paper synchronisation. An optional background
// check never starts a download or an install. Only the native host selects files.
(() => {
 'use strict'
 const host=window.chrome?.webview
 if(!host?.postMessage)return
 const key='xys-release-check-v1',daily=86400000
 const read=()=>{try{return JSON.parse(localStorage.getItem(key)||'{}')||{}}catch{return {}}}
 const write=info=>{try{localStorage.setItem(key,JSON.stringify(info))}catch{}}
 let seq=0, next, snapshot={state:'idle'}, request=0
 const waiting=new Map()
 host.addEventListener('message',ev=>waiting.get(ev.data?.id)?.(ev.data))
 function rpc(type){
  return new Promise((resolve,reject)=>{
   const id='update-'+Date.now()+'-'+ ++seq
   const timer=setTimeout(()=>{waiting.delete(id);reject(Error('未能连接本机更新服务。'))},15000)
   waiting.set(id,data=>{clearTimeout(timer);waiting.delete(id);resolve(data)})
   host.postMessage({type,id})
  })
 }
 const pending=()=>['checking','downloading','installing','cancelling'].includes(snapshot.state)
 const size=n=>(n/1048576).toFixed(1)+' MiB'
 function show(){
  const el=document.getElementById('xys-version')
  const {state,message,version,received,size:total}=snapshot
  const update=['notice','available','downloading','ready'].includes(state)
  document.documentElement.classList.toggle('has-update',update)
  if(!el)return
  const b=el.querySelector('button'), note=el.querySelector('[role=status]'),bar=el.querySelector('progress')
  el.querySelector('input').checked=!!read().enabled
  b.disabled=pending()&&state!=='downloading'||state==='installed'
  b.textContent=({checking:'检查中…',available:'下载新版',downloading:'取消下载',cancelling:'取消中…',ready:'安装并重启',installing:'正在安装…',installed:'安装完成',error:'重新检查'})[state]||'检查更新'
  const edition=(window.XYS_WINDOWS?'Windows':'Linux')+' · '+(window.XYS_FULL?'全量版':'轻量版')
  note.textContent=({
   idle:'0.11.1 · '+edition,
   notice:'上次发现 '+version+'，请检查更新以确认。',
   checking:'正在检查 GitHub 上的稳定版…',
   available:'发现 '+version+' · '+edition+' · '+size(total),
   downloading:received===total?'正在校验和准备安装包…':'正在下载 '+version+' · '+size(received)+' / '+size(total),
   cancelling:'正在清理下载文件…',
   ready:version+' 已通过 SHA-256 校验。安装会重启程序并关闭所有阅读窗口，旧版将备份到原目录旁。',
   installing:'正在更新程序，请勿退出。',
   installed:'已安装 '+version+'，正在启动新版。',
   current:version==='0.11.1'?'已是最新版。':'当前为 0.11.1，公开稳定版为 '+version+'。无需降级。',
   error:message||'暂时无法检查更新。'
  })[state]||'请重新检查。'
  bar.hidden=state!=='downloading'
  if(!bar.hidden){bar.max=total||1;bar.value=received||0}
  note.classList.toggle('update-error',state==='error')
 }
 async function action(type){
  const ticket=++request
  clearTimeout(next)
  try{
   const data=await rpc(type)
   if(ticket!==request)return
   if(!data.ok||!data.state)throw Error(data.error||'此版本不支持程序内更新。')
   const wasChecking=snapshot.state==='checking'||type==='updateCheck'
   snapshot=data
   if(wasChecking&&['current','available'].includes(data.state)){
    write({...read(),last:Date.now(),available:data.state==='available'?data.version:''})
   }
  }catch(err){
   if(ticket!==request)return
   snapshot={state:'error',message:err.message}
  }
  show()
  if(pending())next=setTimeout(()=>action('updateStatus'),650)
 }
 function mount(){
  const el=document.getElementById('xys-version')
  if(!el)return
  el.innerHTML='<div><b>软件更新</b><button type="button" class="soft">检查更新</button></div><p class="hint" role="status"></p><progress aria-label="软件下载进度" hidden></progress><label><input type="checkbox"> 启动时自动检查新版本，每天最多一次</label>'
  el.querySelector('input').onchange=e=>{write({...read(),enabled:e.target.checked})}
  el.querySelector('button').onclick=()=>{
   const cmd=({available:'updateDownload',ready:'updateInstall',downloading:'updateCancel'})[snapshot.state]||'updateCheck'
   if(cmd==='updateInstall'&&!confirm('安装 '+snapshot.version+' 并重启小研书？所有阅读窗口将关闭。已记住的密钥和对话会保留，仅本次使用的密钥会清除。请等模型回复后再安装。'))return
   el.querySelector('button').disabled=true
   action(cmd)
  }
  show()
  if(snapshot.state==='error')action('updateStatus')
 }
 window.XysUpdates={mount}
 const saved=read()
 if(saved.enabled&&Date.now()-(Number(saved.last)||0)>=daily){
  write({...saved,last:Date.now()})
  action('updateCheck')
 }else if(saved.enabled&&saved.available&&saved.available.split('.').map(Number).some((v,i,a)=>v>[0,11,0][i]&&a.slice(0,i).every((n,j)=>n===[0,11,0][j]))){
  snapshot={state:'notice',version:saved.available}
  document.documentElement.classList.add('has-update')
 }
})()
