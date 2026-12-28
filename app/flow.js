// 小研书 · per-query paging and exposure history. A refresh requests the head
// again without moving the cursor that supplies the bottom of the feed.
(() => {
'use strict'
const progressKey='xys-progress-v4', seenKey='xys-impressions-v4'
const today=()=>new Date().toISOString().slice(0,10)
const lengths={fresh:50,classic:15,cross:10,wide:50,pdf:40}
function create({st,read,feedQuery,isBuiltIn,expressions,onlyPdf=()=>false}){
 const progress=new Map(), exposed=new Set()
 for(const item of read(progressKey,[])||[]){
  if(Array.isArray(item)&&typeof item[0]==='string'&&item[1]?.page>0&&Number.isSafeInteger(item[1].page))progress.set(...item)
 }
 for(const id of read(seenKey,[])||[])if(typeof id==='string')exposed.add(id)
 let timer
 function saveSeen(){
  clearTimeout(timer)
  if(st.record)try{localStorage.setItem(seenKey,JSON.stringify([...exposed].slice(-3000)))}catch{}
 }
 function seen(id){
  if(!st.record||exposed.has(id))return
  exposed.add(id)
  if(exposed.size>3000)exposed.delete(exposed.values().next().value)
  clearTimeout(timer);timer=setTimeout(saveSeen,450)
 }
 function clearSeen(){exposed.clear();try{localStorage.removeItem(seenKey)}catch{}}
 window.addEventListener('pagehide',saveSeen)
 const allowed=name=>{
  const custom=st.custom.find(t=>t.name===name)
  return custom?custom.online===true||(st.auto&&custom.online!==false):isBuiltIn(name)
 }
 function track(names,lane,query){
  const {fieldId,q}=query||feedQuery(names[0])
  const per=lengths[lane],key=JSON.stringify([lane,names,fieldId,q,per])
  return {names,lane,fieldId,q,key,per}
 }
 function cross(names){
  // Only combine public preset terms. User-defined queries are never
  // combined or derived from a user's past searches or reading history.
  const fields=names.filter(n=>n&&isBuiltIn(n)&&!st.custom.some(c=>c.name===n))
  if(fields.length<2)return []
  const pairs=[]
  const comp='计算机科学',hydro='水文地质'
  function add(a,b){
   const left=expressions(a),right=expressions(b)
   const standard=a===hydro&&b===comp
   const q=standard?'(groundwater OR aquifer OR hydrogeology) AND ("machine learning" OR "deep learning" OR "artificial intelligence")':'('+left+') AND ('+right+')'
   pairs.push(track([a,b],'cross',{q}))
  }
  if(fields.includes(comp)&&fields.includes(hydro))add(hydro,comp)
  for(let i=1;i<fields.length&&pairs.length<5;i++){
   const a=fields[i-1],b=fields[i]
   if(!pairs.some(t=>t.names.includes(a)&&t.names.includes(b)))add(a,b)
  }
  return pairs
 }
 const isDoi=q=>/^10\.\d{4,9}\//i.test(q)
 function head(name){return track([name],onlyPdf()&&!isDoi(feedQuery(name).q)?'pdf':'fresh')}
 function bonus(names){
  if(onlyPdf())return []
  const extra=names.slice(0,2).filter(n=>!isDoi(feedQuery(n).q)).map(n=>track([n],st.preferPdf!==false?'pdf':'classic'))
  return [...extra,...cross(names).slice(0,1)]
   .filter(t=>!progress.has(t.key))
 }
 function next(names,exclude=new Set()){
  const choices=[]
  for(const name of names){
   const fresh=head(name)
   choices.push(fresh)
   if(onlyPdf())continue
   if(st.preferPdf!==false&&!isDoi(fresh.q))choices.push(track([name],'pdf'))
   if(progress.get(fresh.key)?.done)choices.push(track([name],'wide'))
   else if(!/^10\.\d{4,9}\//i.test(fresh.q))choices.push(track([name],'classic'))
  }
  if(!onlyPdf())choices.push(...cross(names))
  // Offer a recent page for each topic before another round. Draw extra
  // candidates less frequently from the smaller cited and overlap pools.
  const priority=t=>{
   const rounds=progress.get(t.key)?.turn||0
   return rounds*({fresh:1,wide:1,pdf:1,classic:2,cross:2}[t.lane])+({fresh:0,wide:.1,pdf:.2,classic:.35,cross:.5}[t.lane])
  }
  return choices.filter(t=>!exclude.has(t.key)&&!progress.get(t.key)?.done)
   .sort((a,b)=>priority(a)-priority(b)||(progress.get(a.key)?.at||0)-(progress.get(b.key)?.at||0))[0]
 }
 async function fetchPage(t,refresh=false){
  const old=progress.get(t.key)
  const page=refresh?1:old?.page||1
  const until=refresh?today():old?.until||today()
  const result=await XysNet.discover(t.q,{fieldId:t.fieldId,lane:t.lane==='pdf'?'fresh':t.lane,pdf:t.lane==='pdf',per:t.per,page,until})
  for(const p of result.items){
   p.channels=t.names.filter(Boolean)
   p.lanes=[t.lane]
  }
  // Delayed commit so switching tabs or filters cannot skip a page.
  const commit=()=>{
   if(refresh&&old&&(!old.done||!result.hasMore))return
   let pos={page:page+1,turn:(old?.turn||0)+1,at:Date.now(),until,done:!result.hasMore}
   if(!pos.done&&pos.page*t.per>10000){
    // Date-ordered lanes can continue into older results. Keep the boundary
    // date inclusive; DOI deduplication handles the overlapping records.
    if(['fresh','wide','pdf'].includes(t.lane)&&result.lastDate&&result.lastDate<until){
     pos.page=1;pos.until=result.lastDate
    }else pos.done=true
   }
   progress.delete(t.key);progress.set(t.key,pos)
   while(progress.size>180)progress.delete(progress.keys().next().value)
   try{localStorage.setItem(progressKey,JSON.stringify([...progress]))}catch{}
  }
  return {...result,commit}
 }
 return {seen,wasSeen:id=>st.record&&exposed.has(id),clearSeen,allowed,head,wide:n=>track([n],onlyPdf()?'pdf':'wide'),bonus,next,fetchPage}
}
window.XysFlow=Object.freeze({create})
})()
