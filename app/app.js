(() => {
'use strict'
const $ = s=>document.querySelector(s)
const $$ = s=>Array.from(document.querySelectorAll(s))
const el=(s)=>document.getElementById(s)
const {photos,notices}=window.LIBRARY
const topics=['地下水补给','岩溶水','污染修复','水文地球化学','数值模拟','地下水与地表水','海水入侵','地面沉降','遥感与AI','气候变化','地下水管理','水文地质勘查']
const colors=['#219e96','#3982bd','#d59347','#9d73cb','#6e85c5','#519899','#427eab','#b97259','#647caa','#6c9c5e','#b48346','#ae726e']
const sections={home:['compass','发现'],new:['newspaper','最新论文'],journals:['library','期刊'],saved:['bookmark','我的收藏'],history:['history','浏览历史'],chats:['chat','AI 对话']}
const SKEY='xys-local-v4', CKEY='xys-papers-v4'
const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}}
const defaults={saved:[],likes:[],history:[],events:[],hidden:[],interests:[],subscriptions:[],journals:[],metrics:{},sync:'',original:false,theme:'light',record:true,auto:false,lastCheck:0,view:'list'}
const st={...defaults,personalize:true,preferPdf:true,endless:true,rotation:0,...(read(SKEY,null)||read('xys-local-v3',null)||read('xys-local-v2',null)||read('xys-local-v1',{}))}
for(const key of ['saved','likes','history','hidden','interests','journals','events'])if(!Array.isArray(st[key]))st[key]=[]
const safeUrl=x=>{try{let u=new URL(x);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password?u.href:''}catch{return ''}}
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const chatIcon='<path d="M4.5 4h15A2.5 2.5 0 0 1 22 6.5v9a2.5 2.5 0 0 1-2.5 2.5H9l-6.5 4v-5.5A3 3 0 0 1 2 15V6.5A2.5 2.5 0 0 1 4.5 4Z"/><path d="M7 9h10m-10 4h6"/>'
const I=(id,size=19)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${id==='chat'?chatIcon:ICONS[id]||''}</svg>`
const btn=(a,ic,t,v='',cls='',title=t,more='')=>`<button type="button" class="${cls}" data-act="${a}" data-val="${esc(v)}" aria-label="${esc(title)}" title="${esc(title)}" ${more}>${ic?I(ic):''}${t?`<span>${esc(t)}</span>`:''}</button>`
const link=(url,t,ic='arrow-up-right',cls='')=>safeUrl(url)?`<a class="${cls}" href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer">${esc(t)}${ic?I(ic,16):''}</a>`:''
const doiUrl=p=>'https://doi.org/'+p.doi.split('/').map(encodeURIComponent).join('/')
const tags=p=>p.tags.filter(t=>typeof t==="string")
const enrich=p=>XysKeywords.enrich(p)
function keywordButtons(p){
 return tags(p).slice(0,4).map((tag,i)=>{
  const origin=XysKeywords.source(p,tag)
  return btn('topic','',tag,tag,'tag keyword'+(i===0?' primaryTag':''),[tag,origin,'查看同标签论文'].filter(Boolean).join(' · '))
 }).join('')
}
function updateKeywords(p){
 const old=JSON.stringify(p.tags)
 enrich(p)
 if(old===JSON.stringify(p.tags))return
 const replacement=keywordButtons(p)
 if(active===p.doi&&mode==='read'&&el('readingTags'))el('readingTags').innerHTML=replacement
 for(const card of stream.querySelectorAll('.paper')){
  if(card.dataset.doi===p.doi&&card.querySelector('.kwset'))card.querySelector('.kwset').innerHTML=replacement
 }
 if(!refreshFrame)refreshFrame=requestAnimationFrame(()=>{refreshFrame=null;layout()})
}
const keyDot=t=>`<i class="dot" style="--dot:${colors[topics.indexOf(t)]||'#259c93'}"></i>`
const byDate=(a,b)=>b.date.localeCompare(a.date)
const db=new Map()
const valid=p=>p&&/^10\.\d{4,9}\/\S+$/i.test(p.doi)&&typeof p.title==='string'&&typeof p.journal==='string'&&typeof p.date==='string'&&Array.isArray(p.tags)&&Array.isArray(p.authors)
const retained=()=>new Set([...st.saved,...st.likes,...st.history,...st.hidden,...st.events.map(e=>e?.doi)])
const previous=read(CKEY,null)
const imported=previous||read('xys-papers-v3',null)||read('xys-papers-v2',null)||read('xys-papers-v1',[])
if(Array.isArray(imported))for(const p of imported)if(valid(p))db.set(p.doi,p)
let migrated=false
if(Array.isArray(window.LEGACY_SAVED)){
 const ids=retained(),refreshed=read('xys-updates-v1',{})||{}
 for(const old of window.LEGACY_SAVED){
  if(!valid(old)||!ids.has(old.doi)||db.has(old.doi))continue
  const meta=refreshed[old.doi]
  const item={...old}
  if(meta&&typeof meta.status==='string')Object.assign(item,{status:meta.status,oa:safeUrl(meta.oa),pdf:safeUrl(meta.pdf||old.pdf),cited:Number(meta.cited)||0})
  db.set(item.doi,item);migrated=true
 }
}
const all=()=>[...db.values()]
const journals=()=>[...new Set(all().map(p=>p.journal))].sort((a,b)=>a.localeCompare(b))
const fields={journal:'',oa:false,pdf:false,unread:false,zh:false,date:'',min:'',zone:'',sort:''}
let filters={...fields},page='home',topic='',query='',seed=0,rows=[],shown=0,mode='',active='',readerList=[],idx=-1
let justAdded=[],remote=[],busy=false,searching=false,modalOnClose=null,toastTimer,searchToken=0
let syncToken=0,syncState=null,onlineError='',announcedAt=0
const picked=new Set()
const listView=()=>!!query&&st.view==='list'
const reader=el('modal'),input=el('q'),main=el('main'),bar=el('bar'),stream=el('stream')
function persist(){try{localStorage.setItem(SKEY,JSON.stringify(st))}catch{toast('本机存储空间不足，请先导出备份')}}
function cache(){
 const items=all(),keep=retained()
 const keepers=items.filter(p=>keep.has(p.doi))
 const other=items.filter(p=>!keep.has(p.doi)).slice(-900)
 // Full abstracts and translations go into IndexedDB. Keep an immediately
 // usable catalogue, protecting every personal reference ahead of the feed.
 for(let count=other.length;count>=0;count=count?Math.max(0,count-120):-1){
  const bundle=keepers.concat(count?other.slice(-count):[]).map(({abstract,...p})=>p)
  try{localStorage.setItem(CKEY,JSON.stringify(bundle));return}catch{}
 }
 toast('本机空间不足，请导出备份。现有文库仍然保留。')
}
function toast(text,undo=''){
 const t=el('toast')
 clearTimeout(toastTimer)
 t.innerHTML=esc(text)+(undo?btn('undo','','撤销',undo):'')
 if(reader.open) reader.append(t); else document.body.append(t)
 t.classList.add('show'); toastTimer=setTimeout(()=>t.classList.remove('show'),3000)
}
function toggle(list,x){
 const k=list.indexOf(x)
 if(k<0){list.unshift(x);return true}
 list.splice(k,1);return false
}
function log(doi,type){
 if(st.record){st.events.unshift({doi,type,at:Date.now()});st.events.length=Math.min(st.events.length,500)}
 persist()
}
function flag(name,doi){
 const on=toggle(st[name],doi)
 log(doi,name==='saved'?'save':'like')
 for(const b of $$('[data-act="'+name+'"]'))if(b.dataset.val===doi){
  b.classList.toggle('marked',on);b.setAttribute('aria-pressed',String(on))
  b.title=b.ariaLabel=(on?'取消':'')+(name==='likes'?'喜欢':'收藏')
 }
 nav()
 if(name==='saved')toast(on?'已加入我的收藏':'已取消收藏')
 else if(on&&name==='likes'&&st.personalize)toast('已喜欢，后续会推荐更多相关论文')
 cache()
 if(page==='saved')reloadAfterReader()
}
function nav(){
 el('nav').innerHTML=Object.entries(sections).map(([k,[ic,t]])=>`<button data-act="nav" data-val="${k}" class="railitem ${page===k&&!topic&&!query?'chosen':''}" title="${t}">${I(ic,21)}<span>${t}</span>${k==='saved'&&st.saved.length?`<small>${st.saved.length}</small>`:''}</button>`).join('')
 el('nav').children[0].insertAdjacentHTML('afterend',btn('find','search','辅助检索','', 'railitem '+(query?'chosen':'')))
 if(L.native)el('nav').insertAdjacentHTML('beforeend',btn('pdf','file-text','打开 PDF','','railitem','内置阅读器打开本地 PDF'))
 const shortLabels={find:'检索',new:'最新',saved:'收藏',history:'历史',chats:'对话',pdf:'PDF'}
 for(const item of el('nav').children){
  const short=shortLabels[item.dataset.val||item.dataset.act]
  if(short){
   item.dataset.short=short
   item.querySelector('span').dataset.short=short
   item.setAttribute('aria-label',item.title)
  }
 }
 const favorites=selectedTopics()
 el('subs').innerHTML=`<div class="subhead"><button data-act="topics">我的主题</button>${btn('topics','plus','','','bare','管理主题与自定义订阅')}</div><div class="sublist">${favorites.map(t=>`<button class="sub ${t===topic?'current':''}" data-act="topic" data-val="${esc(t)}">${keyDot(t)}<span>${esc(t)}</span></button>`).join('')||btn('topics','plus','添加主题','','sub')}</div>`
 el('bottom').innerHTML=`<button class="local" data-act="settings"><div>${I('languages',18)}<span id="localStatus">本地文库</span></div><small>已收录 · ${db.size} 篇</small>
 <svg class="contour" viewBox="0 0 180 43" fill="none" stroke="currentColor" preserveAspectRatio="none">${Array.from({length:12},(_,i)=>`<path d="M-4 ${7+i*3} C42 ${i*2-12} 86 ${51+i*2} 126 ${16+i*3} S190 ${8+i*3} 211 ${-3+i*2}"/>`).join('')}</svg></button>${btn('settings','settings','设置','','railitem'+(page==='settings'?' chosen':''),'设置与数据')}`
 setStatus(transState)
}
function switchPage(p,options={}){
 close()
 picked.clear()
 page=p;topic=options.topic||'';query=options.query||''
 seed=0;filters={...fields,...options.filters}
 opts={...basic};terms='';networkDone=false;moreResults=true;onlineError=''
 input.value=query;remote=[];searchToken++;searching=false
 render()
}
function renderHeader(){
 const utility=utilityPage()
 main.dataset.page=page
 el('search').hidden=utility;bar.hidden=utility
 if(utility){
  el('pageTitle').textContent=page==='settings'?'设置':'AI 对话'
  el('tools').innerHTML=page==='chats'&&L.native?btn('pdf','file-text','打开 PDF','','soft','打开本地 PDF 开始选句提问'):''
  return
 }
 el('pageTitle').textContent=query?'搜索':page==='home'?'发现':sections[page][1]
 const sync=btn('sync','refresh-cw',page==='new'?'获取新文':busy?'更新中':'更新','','iconbtn sync '+(busy?'pending':''),busy?'正在联网更新':topic&&page==='home'?'更新当前主题':'更新我的主题',busy?'disabled':'')
 el('tools').innerHTML=page==='home'&&!query?btn('topics','settings-2','主题','','iconbtn manageTopics','管理我的主题')+sync+btn('shuffle','shuffle','换一批','','primary','换一批推荐',rows.length<2?'disabled':'')
 :page==='saved'?btn('export','file-down','导出 RIS','','soft','导出当前列表到 Zotero')
 :page==='history'?btn('clearHistory','trash-2','清空历史','','soft')
 :query?btn('web','globe',searching?'正在检索':'联网检索','','primary','联网检索',searching?'disabled':'')
 :page==='journals'?sync+btn('metrics','square-pen','期刊指标','','soft')
 :sync
 $('kbd').hidden=!!input.value
 $('[data-act=resetSearch]').hidden=!input.value
 const fc=Object.values(filters).filter(Boolean).length
 let tabs=[]
 if(query)tabs=[['','全部结果'],['web','联网结果']]
 else if(page==='journals')tabs=[['','全部期刊'],['follow','已关注']]
 else if(page==='saved')tabs=[['','收藏'],['likes','喜欢']]
 else if(page==='new')tabs=[['','我的主题'],['all','全部文库'],['follow','关注期刊'],['added','本次新增']]
 else if(page==='history')tabs=[['','最近浏览'],['hidden','已隐藏']]
 else tabs=['',...feedTabs()].map(t=>[t,t||'推荐'])
 bar.innerHTML=`<div id="topics">${tabs.map(([k,t])=>btn('tab','',t,k,'tab '+(k===topic?'on':''),t,'aria-pressed="'+(k===topic)+'"')).join('')}</div>
 ${page==='home'&&!query?btn('allTopics','chevron-down','','','moretopics bare','全部主题')+btn('pdfOnly','file-text','仅 PDF','','filter pdf-only','只看带公开 PDF 链接的论文','aria-pressed="'+!!filters.pdf+'"'):''}
 ${page==='journals'?'':btn('filters','sliders-horizontal',fc?'筛选 ('+fc+')':'筛选','','filter '+(fc?'active':''))}`
 const tabsBox=el('topics')
 const selected=$('#topics .on')
 if(selected)tabsBox.scrollLeft=Math.max(0,selected.offsetLeft+selected.offsetWidth-tabsBox.clientWidth+23)
 tabsBox.onwheel=e=>{if(tabsBox.scrollWidth>tabsBox.clientWidth&&Math.abs(e.deltaY)>Math.abs(e.deltaX)){e.preventDefault();tabsBox.scrollLeft+=e.deltaY}}
}
function matches(p,q){
 const bag=[p.field,p.zh,p.title,p.journal,p.doi,p.note,p.place,...p.tags,...(p.categories||[]),...(p.keywords||[]),...p.authors].join(' ').toLowerCase()
 return q.toLowerCase().replace(/^https?:\/\/(dx\.)?doi.org\//,'').trim().split(/\s+/).every(x=>bag.includes(x))
}
const listBy=ids=>ids.map(x=>db.get(x)).filter(Boolean)
function getRows(){
 let r
 if(query){
   const local=topic==='web'?[]:all().filter(p=>matches(p,query))
   r=[...new Set([...local,...listBy(remote)])]
   if(opts.pdf&&!/^((https?:\/\/)?doi.org\/)?10\.\d+\//i.test(terms||query))r=r.filter(p=>pdfHref(p))
 }else if(page==='home'){
  const blocked=new Set([...st.hidden,...skipped])
  r=all().filter(p=>!blocked.has(p.doi)&&(topic?inTopic(p,topic):belongs(p)))
 }else if(page==='history')r=listBy(topic==='hidden'?st.hidden:st.history)
 else if(page==='saved')r=listBy(topic==='likes'?st.likes:st.saved)
 else if(page==='new'){
  r=(topic==='added'?listBy(justAdded):all()).filter(p=>!st.hidden.includes(p.doi)&&(topic==='follow'?st.journals.includes(p.journal):topic||filters.journal||belongs(p))).sort(byDate)
 }else r=[]
 const f=filters
 r=r.filter(p=>{
  let m=st.metrics[p.journal]||{}
  return (!f.journal||p.journal===f.journal)&&(!f.oa||safeUrl(p.oa))&&(!f.pdf||pdfHref(p))&&(!f.zh||p.zh)&&(!f.unread||!st.history.includes(p.doi))&&(!f.date||p.date>=f.date)&&(!f.min||(m.jif!==''&&m.jif!=null&&+m.jif>=+f.min))&&(!f.zone||m.zone===f.zone)
 })
 if(f.sort==='date')r.sort(byDate)
 if(f.sort==='cited')r.sort((a,b)=>b.cited-a.cited)
 if(f.sort==='jif')r.sort((a,b)=>(Number(st.metrics[b.journal]?.jif)||0)-(Number(st.metrics[a.journal]?.jif)||0))
 return r
}
const selectCover=window.XysCovers.create(photos)
const photo=p=>selectCover(p,inferred(p))
const titleOf=p=>(st.lang==='en'||!p.zh)?p.title:p.machine?XysType.machine(p.zh,p.title):XysType.chinese(p.zh)
const access=p=>safeUrl(p.oa)?p.type==='preprint'?'开放预印本':p.status==='green'?'开放存档':'开放获取':'期刊访问'
const metricLabel=m=>[m?.jif?'IF '+m.jif:'',m?.zone||''].filter(Boolean).join(' · ')
function actions(p,detail=false){
 const id=p.doi
 return ['likes','saved'].map((k,i)=>{
  const on=st[k].includes(id),name=i?'收藏':'喜欢'
  return btn(k,i?'bookmark':'heart',detail?name:'',id,'react '+(on?'marked':''),(on?'取消':'')+name,`aria-pressed="${on}"`)
 }).join('')
}
function rowItem(p){
 const id=esc(p.doi),title=titleOf(p),m=metricLabel(st.metrics[p.journal])
 return `<article class="paper rowitem" data-doi="${id}">
 <input type="checkbox" class="pick" data-act="pick" data-val="${id}" aria-label="选择这篇论文" ${picked.has(p.doi)?'checked':''}>
 <div class="copy">
 <div class="source">${btn('journal','',p.journal,p.journal)}<time>${esc(p.date)}</time></div>
 <button class="text" data-act="read" data-val="${id}">${paperText(p,true)}</button>
 <footer class="cardFoot"><div class="kwset">${keywordButtons(p)}</div><div class="row rowFacts"><small>${access(p)}</small>${p.status!=='unknown'?'<small>被引 '+Number(p.cited)+' 次</small>':''}${m?'<small>'+esc(m)+'</small>':''}</div>
 <div class="reactions">${actions(p)}${btn('more','ellipsis','',p.doi,'bare','更多操作')}</div></footer></div></article>`
}
function updatePicked(){
 const b=el('strip').querySelector('[data-act=export]')
 if(b)b.querySelector('span').textContent=picked.size?'导出所选 '+picked.size+' 篇':'导出 RIS'
}
function card(p,n){
 if(listView())return rowItem(p)
 const oa=!!safeUrl(p.oa)
 const mt=metricLabel(st.metrics[p.journal])
 const title=titleOf(p),coverId=photo(p),art=photos[coverId]
 const ratio=art?.figure?1.44:art?.w&&art.h?Math.min(1.88,Math.max(1.3,art.w/art.h)):5/3
 return `<article class="paper" data-doi="${esc(p.doi)}">
  <div class="media">
  <button class="cover${art?.figure?' figure':''}" data-act="read" data-val="${esc(p.doi)}" style="--ratio:${ratio}" aria-label="阅读 ${esc(title)}">
   ${coverId?`<img src="images/${coverId}.jpg" alt="" width="${art.w}" height="${art.h}" decoding="async" loading="${n<8?'eager':'lazy'}">`:XysCovers.art(p)}
   <span class="access">${I(oa?'lock-open':'book-open',13)}${access(p)}</span>
  </button>
  ${pdfHref(p)?btn('pdf','file-text','PDF',p.doi,'haspdf',L.native?'打开 PDF 中英对照阅读':'查看 PDF'):''}
  ${explainButton(p)}
  </div>
  <div class="copy">
   <div class="source"><button data-act="journal" data-val="${esc(p.journal)}" title="${esc(p.journal)}">${esc(p.journal)}</button><time>${esc(p.date.replaceAll('-','.'))}</time></div>
   <button data-act="read" class="text" data-val="${esc(p.doi)}">${paperText(p)}</button>
   ${mt?`<div class="metric">${esc(mt)}</div>`:''}
   <footer class="cardFoot"><div class="kwset">${keywordButtons(p)}</div><div class="reactions">${actions(p)}${btn('more','ellipsis','',p.doi,'bare','更多操作')}</div></footer>
  </div></article>`
}
function empty(message,action='nav',label='返回发现',val='home'){
 return `<div class="empty">${I('inbox',40)}<h3>${esc(message)}</h3>${btn(action,'',label,val,'soft')}</div>`
}
const hasFilter=()=>Object.values(filters).some(Boolean)
function feedStatus(){
 const s=syncState
 if(query||hasFilter()||page!=='home'&&page!=='new')return
 const area=el('strip')
 const date=st.lastCheck?new Date(st.lastCheck).toLocaleString('zh-CN',{hour12:false,month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):st.sync
 const base=date?'上次更新 '+date:'本机文库'
 const text=(busy?'正在更新'+(s?.names.length>1?' · '+s.done+' / '+s.names.length+' 个主题':''):base)+'　'+rows.length+' 篇'
 const progress=busy?I('refresh-cw',14):'<i class="feedDot"></i>'
 let extra=''
 if(!busy&&s?.failed.length)extra=btn('retryFeed','refresh-cw','重试未更新主题','','thin')
 else if(!busy&&justAdded.length&&!(page==='new'&&topic==='added'))extra=btn('newPapers','arrow-right','查看新增 '+justAdded.length+' 篇','','thin')
 else if(!busy&&page==='new')extra=btn('topics','settings-2','管理主题','','thin')
 const warning=!busy&&s?.failed.length?(s.done===s.failed.length?'未能联网，已保留本机文库':s.failed.length+' 个主题未更新'):''
 if(isHome()&&rows.length){
  const title=st.personalize?'个性化推荐':'推荐偏好'
  const line=busy?'正在更新主题':pendingPage?'正在加载下一批':rollingError?'网络暂停 · 本机仍可阅读':!canFlow()?'本机文库':flow.next(liveNames())?'下滑自动加载':'已获取全部结果'
  const feedback=warning||line
  area.innerHTML=`<div class="feedStatus rolling">${btn('tune','layers-3',title,'','tune','调整推荐偏好')}<span class="flowText ${busy||pendingPage?'spinning':''}" role="status">${busy||pendingPage?I('refresh-cw',14):'<i class="feedDot"></i>'}${esc(feedback)}<small>· 已获取 ${rows.length} 篇</small></span>${extra||btn('tune','sliders-horizontal','调整偏好','','thin')}</div>`
  return
 }
 area.innerHTML=rows.length?`<div class="feedStatus" role="status"><span class="${busy?'spinning':''}">${progress}${esc(text)}</span>${warning?'<small>'+esc(warning)+'</small>':''}${extra}</div>`:''
}
function firstFeed(){
 const names=page==='home'&&topic?[topic]:selectedTopics()
 const selected=names.length?names.slice(0,3).join(' · ')+(names.length>3?' 等 '+names.length+' 个主题':''):'全部学科'
 const failed=syncState?.failed?.length
 if(busy){
  return `<div class="awaitFeed">
    <div class="fetchBanner"><span class="spinning">${I('refresh-cw',17)}</span><div role="status"><strong>正在获取近期论文</strong><small>${esc(selected)}</small></div>${btn('topics','settings-2','修改主题','','thin')}</div>
    <div class="ghostGrid" aria-hidden="true">${[1.72,1.43,1.88,1.57,1.7,1.47].map(r=>`<div class="ghost"><div style="aspect-ratio:${r}"></div><i></i><b></b><b></b><i></i></div>`).join('')}</div>
  </div>`
 }
 const checked=syncState?.names?.some(n=>!names.length||names.includes(n))
 const title=failed?'这次更新没有完成':checked?'暂未找到匹配的近期论文':'这个主题还没有论文'
 const details=failed?syncState.error||'请检查网络连接后重试。':selected
 return `<div class="feedBlank"><span>${I(failed?'cloud-download':'book-open-text',30)}</span><h3>${esc(title)}</h3><p>${esc(details)}</p>
  <div class="row">${btn('topics','settings-2','修改主题','','soft')}${btn('sync','refresh-cw',failed?'重新获取':'联网更新','','primary')}</div>
  ${btn('find','search','使用辅助检索','','thin')}</div>`
}
function append(){
 const from=shown
 const increment=isHome()?(from?20:30):18
 rankNext(from,increment)
 shown=Math.min(shown+increment,rows.length)
 for(const p of rows.slice(from,shown))L.queuePaper(p,2,true)
 if(from<shown)stream.insertAdjacentHTML('beforeend',rows.slice(from,shown).map((p,i)=>card(p,i+from)).join(''))
 if(isHome()){
  observeCards(from)
  tailStatus();layout();return
 }
 el('tail').innerHTML=shown<rows.length?btn('load','chevron-down','继续加载','','soft'):rows.length?'已看完当前列表 · '+rows.length+' 篇':''
 if(query&&networkDone&&moreResults&&shown>=rows.length)el('tail').innerHTML=btn('moreWeb','cloud-download','检索下一页','','soft')
 layout()
}
let gridWidth=0
function layout(){
 if(page==='journals'||listView()||!rows.length)return
 const w=stream.clientWidth, gap=w<650?14:19
 const cols=w<490?1:w<860?2:w<1190?3:w<1530?4:5
 const cw=(w-gap*(cols-1))/cols, heights=Array(cols).fill(0)
 const cards=$$('.paper')
 if(!cards.length)return
 for(let node of cards)node.style.width=cw+'px'
 const sizes=cards.map(a=>a.offsetHeight)
 cards.forEach((node,i)=>{
  const z=heights.indexOf(Math.min(...heights))
  node.style.transform=`translate(${z*(cw+gap)}px,${heights[z]}px)`
  heights[z]+=sizes[i]+gap
 })
 stream.style.height=Math.max(...heights)-gap+'px'
 gridWidth=w
}
function render(preserve=false){
 const y=preserve?window.scrollY:0,old=shown
 resetFlow(preserve)
 window.XysChats?.unmount()
 if(utilityPage()){
  mountUtility()
  window.scrollTo(0,y)
  return
 }
 const fixed=preserve&&isHome()&&!filters.sort?rows.slice(0,shown):[]
 rows=getRows()
 if(fixed.length){
  const eligible=new Set(rows.map(p=>p.doi))
  const keep=fixed.filter(p=>eligible.delete(p.doi))
  rows=keep.concat(rows.filter(p=>eligible.has(p.doi)))
 }
 nav();renderHeader()
 const filtered=Object.values(filters).some(Boolean)
 let label=filters.journal||query||''
 el('strip').innerHTML=label||filtered||(page==='history'&&!st.record)?`<div class="status"><span>${esc(label||(page==='history'&&!st.record?'浏览记录已暂停':'筛选结果'))} · ${rows.length} 篇</span>${filtered?btn('clearFilter','x','清除筛选','','thin'):''}</div>`:''
 feedStatus()
 for(const id of picked)if(!rows.some(p=>p.doi===id))picked.delete(id)
 if(query){
  el('strip').firstElementChild.insertAdjacentHTML('beforeend',btn('find','settings-2','调整检索','','thin')+btn('export','download','导出 RIS','','thin')+btn('view',listView()?'book-open':'list',listView()?'卡片':'列表','','thin'))
  updatePicked()
 }
 stream.className=page==='journals'?'journals':listView()?'compact':''
 stream.style.height='';stream.innerHTML='';el('tail').innerHTML='';shown=0
 if(!rows.length&&!query&&!filtered&&(page==='home'||(page==='new'&&(!topic||topic==='all'))))stream.innerHTML=firstFeed()
 else if(query&&!rows.length&&!filtered&&searching)stream.innerHTML=`<div class="feedBlank" role="status"><span class="spinning">${I('refresh-cw',27)}</span><h3>正在检索论文</h3><p>${esc(terms||query)}</p></div>`
 else if(query&&!rows.length&&!filtered&&(onlineError||networkDone))stream.innerHTML=empty(onlineError||'未找到匹配论文，可尝试减少关键词',onlineError?'web':'find',onlineError?'重新检索':'调整检索')
 else if(page==='journals')showJournals()
 else if(!rows.length){
  stream.innerHTML=filtered?empty('没有符合这些条件的论文','clearFilter','清除筛选'):query?empty(searching?'正在检索公开数据库…':'未找到对应论文','web','联网检索'):page==='new'&&topic==='follow'?empty('还未关注期刊','nav','浏览期刊','journals'):page==='new'&&topic==='added'?empty('本次还没有新增记录','sync','获取新文'):page==='history'?empty(topic==='hidden'?'没有隐藏的论文':st.record?'还没有阅读记录':'已暂停记录浏览历史'):page==='saved'?empty(topic==='likes'?'还没有喜欢的论文':'还没有收藏的论文'):page==='home'?empty('尚未收录该主题的论文','sync','联网获取论文'):empty('没有更多论文')
 }else{
  if(preserve&&isHome()&&old&&fixed.length){
   shown=Math.min(old,rows.length)
   stream.innerHTML=rows.slice(0,shown).map(card).join('')
   observeCards(0)
   tailStatus();layout()
  }else{
   append()
   while(preserve&&shown<old&&shown<rows.length)append()
  }
 }
 if(isHome()&&!shown&&!busy&&(filtered||skipped.size))tailStatus()
 window.scrollTo(0,y)
 fill()
}
function fill(){
 if(reader.open||!rows.length)return
 const near=el('tail').getBoundingClientRect().top<innerHeight+560
 if(!isHome()){if(shown<rows.length&&near)append();return}
 const trigger=stream.children[Math.max(0,shown-10)]
 if(scrollY>0&&(near||trigger&&trigger.getBoundingClientRect().top<innerHeight+160)&&lowBuffer())fetchNext()
 if(near&&shown<rows.length)append()
}
let tick
window.addEventListener('scroll',()=>{if(tick)return;tick=requestAnimationFrame(()=>{tick=null;el('up').hidden=scrollY<520;fill()})},{passive:true})
new ResizeObserver(()=>{if(gridWidth!==stream.clientWidth)layout()}).observe(stream)
document.fonts.ready.then(layout)



// Dialogs are mutually exclusive so that the reader keeps its current position.
function modal(kind,head,body,cls=''){
 if(mode==='read'&&kind!=='read')finishRead()
 const old=el('toast')
 if(old&&reader.contains(old))document.body.append(old)
 mode=kind
 reader.className=cls
 reader.setAttribute('aria-label',head||'论文详情')
 reader.innerHTML=(head?`<div class="modalhead"><h2>${esc(head)}</h2>${btn('close','x','','','bare','关闭')}</div>`:'')+body
 if(!reader.open)reader.showModal()
 document.body.classList.add('locked')
 reader.scrollTop=0
}
function close(){
 if(!reader.open)return
 finishRead()
 if(reader.contains(el('toast')))document.body.append(el('toast'))
 reader.close();mode='';reader.innerHTML=''
 document.body.classList.remove('locked')
 if(modalOnClose){const cb=modalOnClose;modalOnClose=null;cb()}
}
function reloadAfterReader(){
 if(reader.open)modalOnClose=()=>render(true);else render(true)
}
reader.addEventListener('cancel',e=>{e.preventDefault();close()})
reader.addEventListener('click',e=>{
 if(e.target!==reader)return
 let b=reader.getBoundingClientRect()
 if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)close()
})
function showJournals(){
 const counts=new Map()
 for(const p of all())counts.set(p.journal,(counts.get(p.journal)||0)+1)
 const js=journals().filter(j=>!topic||st.journals.includes(j)).sort((a,b)=>Number(st.journals.includes(b))-Number(st.journals.includes(a))||counts.get(b)-counts.get(a))
 stream.innerHTML=js.length?js.map(j=>{
  const followed=st.journals.includes(j),m=st.metrics[j]
  return `<div class="journal"><div class="jpic">${I('book-open-text',24)}</div>
   <button class="jtitle" data-act="journal" data-val="${esc(j)}"><b>${esc(j)}</b><small>本地 ${counts.get(j)} 篇 ${esc(metricLabel(m))} ${esc(m?.year)}</small></button>
   ${btn('metrics','square-pen','',j,'bare','录入个人期刊指标')}
   ${btn('follow',followed?'check':'plus',followed?'已关注':'关注',j,followed?'soft':'primary')}</div>`
 }).join(''):topic?empty('尚未关注任何期刊','nav','选择期刊','journals'):empty('更新论文后会在这里显示来源期刊','sync','获取论文')
}
const option=(v,t,s)=>`<option value="${esc(v)}" ${v===s?'selected':''}>${esc(t)}</option>`
const journalOpts=v=>journals().map(j=>option(j,j,v)).join('')
const check=(name,t,on)=>`<label class="check"><input type="checkbox" name="${name}" ${on?'checked':''}>${t}</label>`
const field=(label,html)=>`<label class="field"><span>${label}</span>${html}</label>`
const select=(name,values,s)=>`<select name="${name}">${values.map(([v,t])=>option(v,t,s)).join('')}</select>`
const foot=(a,t,alt='',altname='重置')=>`<div class="foot">${alt?btn(alt,'',altname,'','soft'):''}${btn(a,'',t,'','primary')}</div>`
function metrics(j){
 if(!journals().length){toast('请先联网获取论文，再录入期刊指标');return}
 j=j||journals()[0]
 const m=st.metrics[j]||{}
 modal('metrics','个人期刊指标',`<div class="inside"><p class="hint">仅保存在本机，作为个人筛选条件。请按你有权使用的版本填写，分区可注明学科和大类或小类。</p>
 ${field('期刊',`<select id="metricJournal">${journalOpts(j)}</select>`)}
 ${field('来源与版本',`<input id="year" maxlength="60" value="${esc(m.year)}" placeholder="如 2025 年本校期刊目录">`)}
 <div class="duo">${field('期刊影响因子',`<input type="number" step="any" min="0" max="9999" id="jif" value="${esc(m.jif)}" placeholder="可留空">`)}
 ${field('分区或自定级别',`<input id="zone" maxlength="45" value="${esc(m.zone)}" placeholder="如 地球科学一区">`)}</div>${foot('saveMetric','保存指标')}</div>`)
 el('metricJournal').onchange=e=>metrics(e.target.value)
}
function filterBox(){
 const m=Object.values(st.metrics)
 const f=filters
 const sorts=[['','默认排序'],['date','发表时间从新到旧'],['cited','被引次数从高到低']]
 if(m.some(x=>x.jif))sorts.push(['jif','个人录入的影响因子从高到低'])
 modal('filters','筛选论文',`<div class="inside"><form id="filterform">
 ${field('期刊',`<select name="journal">${option('','所有期刊',f.journal)}${journalOpts(f.journal)}</select>`)}
 ${field('排序方式', select('sort',sorts,f.sort))}
 ${field('发表日期不早于',`<input name="date" type="date" value="${esc(f.date)}">`)}
 <div class="duo">${check('oa','仅看开放获取',f.oa)}${check('pdf','有 PDF 链接',f.pdf)}${check('zh','仅看中文题目',f.zh)}${check('unread','仅看未读',f.unread)}</div>
 ${m.length?`<div class="duo">${field('最低影响因子',`<input type="number" name="min" step="any" min="0" value="${esc(f.min)}" placeholder="不限">`)}${field('个人期刊分区',select('zone',[['','不限'],...[...new Set(m.map(x=>x.zone).filter(Boolean))].map(x=>[x,x])],f.zone))}</div>`:`<p class="hint">在「期刊」中录入自己的影响因子或分区后，可在此筛选。</p>`}
 </form>${foot('apply','应用筛选','clearFilter')}</div>`)
}

// Topics belong to the reader. A subscription is a label plus an editable query.
const hydroTopics=topics.slice()
const computing=['大语言模型','机器学习','计算机视觉','自然语言处理','机器人','软件工程','计算机系统','数据科学','算法与理论','人机交互','计算机网络']
const fieldQueries={
 '计算机科学':'("large language model" OR "computer vision" OR "machine learning" OR "computer science" OR "software engineering" OR "computer systems" OR "deep learning" OR "neural network" OR "reinforcement learning" OR "artificial intelligence" OR robotics)',
 '水文地质':'(groundwater OR aquifer OR hydrogeology OR karst)',
 '大语言模型':'("large language model" OR LLM OR LLMs)','机器学习':'("machine learning" OR "deep learning")','计算机视觉':'("computer vision" OR "object detection" OR "image segmentation")','自然语言处理':'"natural language processing"','机器人':'(robotics OR robot)','软件工程':'"software engineering"','计算机系统':'("operating system" OR "distributed systems" OR "computer architecture")','数据科学':'("data science" OR "data mining")','算法与理论':'(algorithm OR "computational complexity")','人机交互':'"human computer interaction"','计算机网络':'("computer network" OR "network routing")',
 '岩溶水':'(karst AND (aquifer OR spring OR groundwater))','地下水与地表水':'groundwater AND "surface water"','遥感与AI':'("remote sensing" AND groundwater)','地面沉降':'"land subsidence"','海水入侵':'("seawater intrusion" OR "saltwater intrusion")','水文地质勘查':'(hydrogeology OR "aquifer characterization")','污染修复':'(groundwater AND remediation)','数值模拟':'(groundwater AND (simulation OR modeling OR modelling))','气候变化':'"climate change"','水文地球化学':'(hydrogeochemistry OR hydrogeochemical)','地下水补给':'"groundwater recharge"','地下水管理':'"groundwater management"',
 '天文学':'(astronomy OR astrophysics)','地球科学':'("earth science" OR geoscience)','物理学':'(physics OR quantum)','数学':'(mathematics OR mathematical)','材料科学':'("materials science" OR nanomaterials)','生态学':'(ecology OR ecological)','环境科学':'("environmental science" OR environmental)','经济学':'(economics OR economic)','心理学':'(psychology OR psychological)'
}
const otherFields=Object.keys(fieldQueries).filter(k=>!['计算机科学','水文地质',...computing,...hydroTopics].includes(k))
topics.push('计算机科学','水文地质',...computing,...otherFields)
st.custom=Array.isArray(st.custom)?st.custom.filter(x=>x&&typeof x.name==='string'&&typeof x.q==='string'):[]
if(!Array.isArray(st.following))st.following=['计算机科学','水文地质',...st.interests.filter(t=>topics.includes(t))]
st.following=[...new Set(st.following)]
if(!['both','zh','en'].includes(st.lang))st.lang=st.original?'en':'both'
if(typeof st.translate!=='boolean')st.translate=true
let drafted=[],subscriptions=[],transState={},refreshFrame,editing=''
const selectedTopics=()=>st.following
const expressions=t=>st.custom.find(o=>o.name===t)?.q||fieldQueries[t]||t
function inferred(p){return p.field||(p.tags.some(t=>computing.includes(t))?'计算机科学':p.tags.some(t=>hydroTopics.includes(t))?'水文地质':'其他研究')}
function inTopic(p,name){
 if(!name)return true
 const fieldName=inferred(p)
 if(name===fieldName||p.tags.includes(name)||p.categories?.includes(name)||p.channels?.includes(name))return true
 if(name==='计算机科学')return [...p.tags,...(p.categories||[])].some(t=>computing.includes(t))
 if(name==='水文地质')return fieldName==='水文地质'
 const custom=st.custom.find(q=>q.name===name)
 return custom?matches(p,custom.q)||matches(p,name):false
}
const belongs=p=>!st.following.length||st.following.some(name=>inTopic(p,name))
function feedTabs(){
 let names=[...st.following]
 if(!names.length)names.push(...[...new Set(all().map(inferred))].filter(isBuiltIn).slice(0,8))
 if(names.includes('计算机科学'))names.push(...computing.slice(0,4))
 if(names.includes('水文地质'))names.push(...hydroTopics.slice(0,4))
 if(topic)names.push(topic)
 return [...new Set(names)]
}
function blend(r){
 if(st.following.length<2)return r
 const sections=st.following.map(()=>[])
 const rest=[]
 for(const p of r){
  const index=st.following.findIndex(name=>inTopic(p,name))
  if(index<0)rest.push(p);else sections[index].push(p)
 }
 const out=[]
 for(let i=0;i<Math.max(...sections.map(s=>s.length));i++)for(const s of sections)if(s[i])out.push(s[i])
 return [...out,...rest]
}
function topicBox(edit=true,continued=false){
 editing=''
 if(!continued){drafted=st.following.slice();subscriptions=st.custom.map(x=>({...x}))}
 const groups=[['学科',['计算机科学','水文地质',...otherFields]],['计算机方向',computing],['水文地质方向',hydroTopics]]
 const chip=t=>btn('interest','',t,t,'chip',expressions(t),`aria-pressed="${drafted.includes(t)}"`)
 const rows=groups.map(([name,ts])=>`<section class="topicGroup"><h3>${name}</h3><div class="options">${ts.map(chip).join('')}</div></section>`).join('')
 modal('interests','我的主题',`<div class="inside manager">
 <div class="summaryRow"><span class="hint">推荐和更新跟随所选主题，辅助检索始终面向全部学科。</span>${btn('unselect','','清空选择','','thin')}</div>
 <div class="customPanel">
 <h3>自定义主题</h3>
 ${subscriptions.map((o,i)=>`<div class="savedFeed">${chip(o.name)}<span>${esc(o.q)}</span>${btn('editFeed','square-pen','',i,'bare','编辑检索词')}${btn('removeFeed','x','',i,'bare','删除主题')}</div>`).join('')}
 <div class="newFeed"><input id="newName" placeholder="主题名，如科学计算" maxlength="42" aria-label="自定义主题名"><input id="newWords" placeholder="检索词，如 scientific computing" maxlength="350" aria-label="主题检索式"><button class="soft" data-act="addFeed">添加</button></div>
 <small>留空时使用主题名。两三个英文单词按短语匹配，独立关键词可用 AND 或 OR 连接。</small>
 </div>${rows}</div>
 <div class="foot topicfoot"><div class="spacer" id="chosenCount"></div>${btn('saveTopics','','仅保存','','soft')}${btn('saveSync','refresh-cw','保存并更新','','primary')}</div>`,'wide topicdialog')
 updateCount()
 for(const x of [el('newName'),el('newWords')])x.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();newCustom()}}
}
function updateCount(){
 el('chosenCount').textContent=drafted.length?'已选 '+drafted.length+' 个主题':'不限学科'
}
function newCustom(){
 const name=el('newName').value.trim(),q=el('newWords').value.trim()||name
 if(!name){toast('请填写主题名');return false}
 if(topics.includes(name)||['推荐','全部'].includes(name)){toast('此名称已在预设主题中，请直接选择或换个名称');return false}
 const idx=subscriptions.findIndex(item=>item.name===name)
 if(editing&&editing!==name){
  if(idx>=0){toast('已存在同名自定义主题，请换一个名称');return false}
  subscriptions=subscriptions.map(item=>item.name===editing?{name,q}:item)
  drafted=drafted.map(item=>item===editing?name:item)
 }else if(idx>=0)subscriptions[idx].q=q
 else subscriptions.unshift({name,q})
 if(!drafted.includes(name))drafted.unshift(name)
 topicBox(true,true);return true
}
function applyTopics(now){
 if((el('newName').value.trim()||el('newWords').value.trim())&&!newCustom())return
 // Invalidate any earlier request before changing the topic definitions.
 syncToken++;busy=false;syncState=null;justAdded=[]
 const changed=st.custom.filter(v=>!subscriptions.some(x=>x.name===v.name&&x.q===v.q)).map(x=>x.name)
 if(changed.length){
  for(const p of all())if(p.channels)p.channels=p.channels.filter(c=>!changed.includes(c))
  cache()
 }
 st.following=drafted.slice();st.custom=subscriptions.slice();st.interests=st.following.slice()
 st.feedConfigured=true;st.holdFeed=!now
 if(!now)for(const c of st.custom)c.online=false
 persist();switchPage('home')
 if(now)sync(true)
 else toast('主题已保存，点击「更新」获取论文')
}
const fieldIds={'计算机科学':17,'环境科学':23,'材料科学':25,'数学':26,'心理学':32,'经济学':20,'地球科学':19}
const isBuiltIn=name=>!name||Object.hasOwn(fieldQueries,name)
function feedQuery(name){
 const custom=st.custom.find(t=>t.name===name)
 const fieldId=custom?undefined:fieldIds[name]
 let q=fieldId?'':expressions(name)
 if(custom&&/^[a-zA-Z0-9-]+(?: [a-zA-Z0-9-]+){1,2}$/.test(q)&&!/(^| )(AND|OR|NOT) /i.test(q))q='"'+q+'"'
 return {q,fieldId}
}
// Discovery uses local candidates immediately and commits remote pages only
// after a request is still relevant. All personal evidence stays in this view.
const flow=XysFlow.create({st,read,feedQuery,isBuiltIn,expressions,onlyPdf:()=>page==='home'&&!query&&!!filters.pdf})
const isHome=()=>page==='home'&&!query
const contextKey=()=>JSON.stringify([page,topic,query,filters,st.following,st.custom.map(c=>[c.name,c.q])])
const liveNames=()=>(topic?[topic]:st.following.length?st.following:['']).filter(flow.allowed)
const canFlow=()=>isHome()&&st.endless&&!st.holdFeed&&liveNames().length>0
const reasons=new Map(),skipped=new Set()
let pendingPage=null,rollingError='',pausePaging=false,streamKey='',requested=false,viewEpoch=0
let readingId='',readFrom=0,readTime=0
const impressions=new IntersectionObserver(entries=>{
 if(!isHome()||document.hidden||reader.open)return
 for(const e of entries)if(e.isIntersecting&&e.intersectionRatio>=.42&&e.target.isConnected)flow.seen(e.target.dataset.doi)
},{threshold:.42})
// Keep card positions and DOI anchors on long scrolls. Distant cards release
// their images, button trees and SVGs. They are restored before re-entering.
let windowing=false
const cardWindow=new IntersectionObserver(entries=>{
 if(!isHome()||!windowing)return
 let changed=false
 for(const entry of entries){
  const node=entry.target
  if(!node.isConnected||node.parentNode!==stream)continue
  if(!entry.isIntersecting&&node.firstElementChild&&!node.contains(document.activeElement)){
   node.style.height=entry.boundingClientRect.height+'px'
   node.replaceChildren()
  }else if(entry.isIntersecting&&!node.firstElementChild){
   const paper=db.get(node.dataset.doi)
   if(!paper)continue
   const box=document.createElement('template')
   box.innerHTML=card(paper,node.cardNumber)
   node.replaceChildren(...box.content.firstElementChild.children)
   node.style.height='';changed=true
  }
 }
 if(changed)layout()
},{rootMargin:'2400px 0px'})
function observeCards(from){
 const start=shown>140&&!windowing?0:from
 if(shown>140)windowing=true
 for(let i=start;i<shown;i++){
  const node=stream.children[i]
  if(!node)continue
  node.cardNumber=i
  impressions.observe(node)
  if(windowing)cardWindow.observe(node)
 }
}
function startRead(doi){
 finishRead()
 if(st.record){readingId=doi;readFrom=document.hidden?0:Date.now();readTime=0}
}
function finishRead(){
 if(!readingId)return
 if(readFrom)readTime+=Date.now()-readFrom
 const seconds=Math.min(1800,Math.floor(readTime/1000))
 if(st.record&&seconds>=3){
  st.events.unshift({doi:readingId,type:'read',at:Date.now(),seconds})
  st.events.length=Math.min(st.events.length,500);persist()
 }
 readingId='';readFrom=0;readTime=0
}
window.addEventListener('pagehide',finishRead)
document.addEventListener('visibilitychange',()=>{
 if(document.hidden&&readFrom){readTime+=Date.now()-readFrom;readFrom=0}
 if(!document.hidden){
  if(readingId)readFrom=Date.now()
  if(isHome())fill()
 }
})
function invalidate(){
 viewEpoch++;pendingPage=null;rollingError='';pausePaging=false;requested=false
}
function resetFlow(preserve){
 impressions.disconnect();cardWindow.disconnect();windowing=false
 const key=contextKey()
 const same=streamKey===key
 streamKey=key
 if(!same||!preserve)invalidate()
 if(!same){skipped.clear();reasons.clear()}
}
// Visible cards never change order in response to feedback. Re-score only
// the unpublished part of the next batch, excluding articles already drawn.
function rankNext(from,n){
 if(!isHome()||!rows.length||filters.sort)return
 const prefix=rows.slice(0,from), pool=rows.slice(from)
 const unseen=pool.filter(p=>!flow.wasSeen(p.doi))
 const candidates=unseen.length>=Math.min(n,pool.length)?unseen:pool
 const result=XysRec.mix(candidates,all(),st,{previous:prefix,seed:seed+st.rotation,focus:topic,limit:n})
 const picked=new Set(result.items.map(p=>p.doi))
 for(const [id,why] of result.reasons)reasons.set(id,why)
 rows=prefix.concat(result.items,pool.filter(p=>!picked.has(p.doi)))
}
function explainButton(p){
 const r=isHome()&&reasons.get(p.doi)
 if(!r)return ''
 const glyph={classic:'book-marked',personal:'bookmark',fresh:'clock-3',cross:'layers-3',explore:'compass'}[r.kind]
 return btn('why',glyph,r.label,p.doi,'why '+r.kind,'为什么推荐 · '+r.detail)
}
function why(id){
 const p=db.get(id),reason=reasons.get(id)
 if(!p||!reason)return
 modal('why','为什么推荐这篇论文',`<div class="inside reasonBox">
 <h3>${esc(titleOf(p))}</h3><div class="kwset">${keywordButtons(p)}</div><div class="basis"><b>${I('history',17)}${esc(reason.label)}</b><p>${esc(reason.detail)}</p></div>
 <p class="hint">${st.personalize?'喜欢、收藏、关注期刊和有效阅读会影响接下来的推荐。点“不感兴趣”可隐藏这篇并减少类似内容。':'个性化已关闭，当前按主题、出版日期与引用情况选取。'}</p>
 <div class="row">${btn('hide','eye-off','不感兴趣',id,'soft')}${btn('tune','settings-2','推荐偏好','','soft')}<div class="spacer"></div>${btn('read','book-open','阅读',id,'primary')}</div></div>`)
}
function mixChart(){
 const names={fresh:'新发表',personal:'兴趣相关',classic:'高被引',cross:'交叉研究',explore:'拓展阅读'}
 const plan=XysRec.plan
 const items=Object.entries(names).map(([k,label])=>({k,label,n:plan.filter(t=>t===k).length}))
 return `<div class="mixChart"><h3>${I('layers-3',16)} 推荐如何组成<small>每 ${plan.length} 篇的目标</small></h3>
 <div class="mixBar" aria-hidden="true">${items.map(t=>`<i class="${t.k}" style="flex:${t.n}"></i>`).join('')}</div>
 <div class="mixKey">${items.map(t=>`<span><i class="${t.k}"></i>${t.label} <b>${t.n}</b></span>`).join('')}</div>
 <p class="hint">候选不足时由其他类别补足。关闭个性化后，不再根据阅读行为和关注期刊排序。</p></div>`
}
function preferences(){
 const list=st.personalize?XysRec.profile(st,all()).filter(t=>!st.following.includes(t.tag)).slice(0,6):[]
 const tags=list.map(t=>`<span class="tag">${esc(t.tag)}</span>`).join('')
 const sources=st.following.length?st.following.join('、'):'全部学科'
 modal('tune','推荐偏好',`<div class="inside tuning">
 <section><h3>${I('layers-3',17)} 我的主题</h3><p>${esc(sources)}</p></section>
 <section><h3>${I('history',17)} 近期兴趣</h3>${tags?'<div class="row">'+tags+'</div>':`<p class="hint">${st.personalize?'多读几篇，或用喜欢和收藏标记感兴趣的论文。':'个性化已关闭。'}</p>`}</section>
 ${check('personalize','根据我的阅读和反馈推荐',st.personalize)}
 ${check('preferPdf','优先推荐带公开 PDF 链接的论文',st.preferPdf!==false)}
 ${check('endless','接近底部时自动联网续页',st.endless)}
 ${mixChart()}
 <details class="rankDetails"><summary>如何推荐？</summary><p>收藏、喜欢和阅读会增加相近论文的优先级，点「不感兴趣」会减少类似内容。阅读记录的影响每 7 天减半。</p>
 <p>先按题名、摘要和关键词找到相近论文，再根据你的反馈学习偏好。内容相似的论文会错开展示，也会留出位置探索新方向。推荐在本机完成。</p></details>
 <div class="row">${btn('topics','settings-2','管理主题','','soft')}${btn('hidden','eye-off','已隐藏 '+st.hidden.length,'','soft')}<div class="spacer"></div>${btn('applyTune','check','保存','','primary')}</div></div>`)
}
function setTune(){
 const prefer=$('.tuning [name=preferPdf]').checked
 const changed=st.personalize!==$('.tuning [name=personalize]').checked||prefer!==st.preferPdf
 st.preferPdf=prefer
 st.personalize=$('.tuning [name=personalize]').checked
 st.endless=$('.tuning [name=endless]').checked
 persist();close();invalidate()
 if(changed){reasons.clear();skipped.clear();render()}
 else{feedStatus();tailStatus()}
 toast('推荐偏好已保存')
}
function tailStatus(){
 const node=el('tail')
 if(!isHome())return
 const rest=rows.length-shown
 const act=btn('fetchNext','chevron-down','继续获取','','soft')
 const warning=rollingError||pausePaging
 if(warning&&canFlow())node.innerHTML=`<div class="footLoad"><span>${rollingError?esc(rollingError):'这几页没有新的匹配结果'}</span>${btn('fetchNext','refresh-cw',rollingError?'重试':'继续查找','','thin')}${rest?btn('load','chevron-down','查看本地剩余','','soft'):''}</div>`
 else if(rest)node.innerHTML=btn('load','chevron-down','继续加载','','soft')
 else if(busy||pendingPage)node.innerHTML=`<div class="footLoad spinning" role="status">${I('refresh-cw',16)} 正在获取更多论文…</div>`
 else if(!rows.length&&!skipped.size&&!hasFilter())node.innerHTML=''
 else if(canFlow()&&flow.next(liveNames()))node.innerHTML=act
 else if(!st.holdFeed&&!st.endless&&liveNames().length&&flow.next(liveNames()))node.innerHTML=act
 else if(!liveNames().length||st.holdFeed)node.innerHTML=btn('sync','refresh-cw','联网更新此主题','','soft')
 else node.innerHTML=`<div class="footLoad"><span>当前主题已刷完</span>${btn('topics','plus','调整主题','','thin')}${skipped.size?btn('resetFeed','refresh-cw','回看已刷论文','','thin'):''}</div>`
}
function updateCandidates(){
 if(!isHome())return
 const before=rows.slice(0,shown),ids=new Set(before.map(p=>p.doi))
 const more=getRows().filter(p=>!ids.has(p.doi))
 rows=before.concat(more)
 if(!shown&&rows.length){
  stream.innerHTML='';append()
 }
 if(mode==='read'&&readerList.length&&idx>=0&&idx+10>=readerList.length){
  if(shown<rows.length)append()
  readerList=rows.slice(0,shown).map(p=>p.doi)
  for(const b of reader.querySelectorAll('[data-act=next]'))b.disabled=idx+1>=readerList.length
  const n=reader.querySelector('.readhead small')
  if(n)n.textContent=(idx+1)+' / '+readerList.length
 }
 const count=el('bottom').querySelector('.local small')
 if(count)count.textContent='已收录 · '+db.size+' 篇'
 if(hasFilter()){
  const label=el('strip').querySelector('.status>span')
  if(label)label.textContent=(filters.journal||'筛选结果')+' · '+rows.length+' 篇'
 }
 feedStatus();tailStatus()
}
function lowBuffer(){
 return rows.length-shown<50||!requested
}
async function fetchNext(manual=false){
 if(!isHome()||busy||pendingPage||(!manual&&(!canFlow()||pausePaging||rollingError||document.hidden)))return
 const names=liveNames()
 if(!names.length||st.holdFeed)return
 if(!flow.next(names))return
 const token=++viewEpoch, job={token}
 pendingPage=job;pausePaging=false;rollingError='';requested=true
 const start=rows.length
 const failed=new Set()
 let error=''
 tailStatus();feedStatus()
 try{
  // Bound the work even when the filters exclude every candidate.
  for(let attempt=0;attempt<3;attempt++){
   const lane=flow.next(names,failed)
   if(!lane)break
   try{
    const batch=await flow.fetchPage(lane)
    if(token!==viewEpoch)return
    addPapers(batch.items,true)
    batch.commit()
    updateCandidates()
    if(rows.length>start)break
   }catch(e){
    if(token!==viewEpoch)return
    error=e.message||'暂时无法联网，已保留阅读进度'
    failed.add(lane.key)
    if(!navigator.onLine||/请求较多|失败|无法|fetch|联网|超时|连接|HTTP (429|5)/i.test(error))break
    if(lane.lane==='cross'||lane.lane==='classic')continue
    break
   }
  }
  if(rows.length===start){
   if(error)rollingError=error
   else pausePaging=!!flow.next(names)
  }
 }finally{
  if(token===viewEpoch){
   pendingPage=null;tailStatus();feedStatus()
   if(!reader.open&&shown<rows.length&&(manual||el('tail').getBoundingClientRect().top<innerHeight+560))append()
  }
 }
}
function shuffleFeed(){
 if(!isHome())return
 if(!rows.length||busy&&shown>=rows.length){toast('正在获取下一批论文');return}
 if(pendingPage&&shown>=rows.length){toast('更多论文正在加载，请稍候');return}
 const passed=rows.slice(0,shown)
 for(const p of passed)skipped.add(p.doi)
 if(!getRows().length&&(!canFlow()||!flow.next(liveNames()))){
  skipped.clear()
  for(const p of passed.slice(0,Math.min(9,Math.floor(passed.length/2))))skipped.add(p.doi)
 }
 seed++;st.rotation++;persist()
 if(!getRows().length&&canFlow()&&!busy){
  const key=contextKey()
  fetchNext(true).then(()=>{
   if(key!==contextKey())return
   if(!getRows().length){for(const p of passed)skipped.delete(p.doi);toast(rollingError||'暂时没有更多论文');return}
   render()
  })
 }else render()
}
window.addEventListener('online',()=>{if(isHome()&&rollingError&&canFlow()&&!pendingPage)fetchNext(true)})
function showProgress(force=false){
 if(query)return
 if(page==='journals'||page==='new'||page==='home'){
  const preserve=window.scrollY>90||reader.open
  if(force||!rows.length||page==='journals')render(preserve)
  else{nav();renderHeader();feedStatus()}
 }
}
async function sync(forceAll=false,explicitNames=null,automatic=false){
 if(busy)return
 const focus=!forceAll&&page==='home'&&topic&&!query?topic:''
 const names=explicitNames?.slice()||(focus?[focus]:st.following.length?st.following.slice():[''])
 if(!names.length)return
 invalidate()
 if(!automatic){
  st.holdFeed=false;skipped.clear()
  for(const c of st.custom)if(names.includes(c.name))c.online=true
  persist()
 }
 const token=++syncToken
 const current=syncState={names,failed:[],done:0,error:''}
 busy=true;announcedAt=Date.now();justAdded=[]
 renderHeader();showProgress()
 const known=new Set(db.keys()),pending=names.slice(),received=new Set()
 const bonus=automatic&&!st.endless?[]:flow.bonus(names.filter(flow.allowed))
 const accept=batch=>{
  for(const p of batch.items)received.add(p.doi)
  addPapers(batch.items,true)
  batch.commit()
 }
 async function run(){
  while(pending.length&&token===syncToken){
   const name=pending.shift()
   if(automatic&&!flow.allowed(name))continue
   try{
    const batch=await flow.fetchPage(flow.head(name),true)
    if(token!==syncToken)return
    accept(batch)
    if(batch.items.length<12&&!(filters.pdf&&isHome())){
     const wide=await flow.fetchPage(flow.wide(name),true).catch(()=>null)
     if(token!==syncToken)return
     if(wide)accept(wide)
    }
    if(received.size) {
     st.feedConfigured=true
     persist()
    }
   }catch(e){
    if(token!==syncToken)return
    current.failed.push(name);current.error=e.message||'请检查网络连接后重试。'
   }
   if(token!==syncToken)return
   current.done++
   if(!rows.length&&received.size)showProgress(true)
   else feedStatus()
  }
 }
 try{
  await Promise.all([run(),run()])
  if(token!==syncToken)return
  // A failed extra source must not prevent browsing the current feed.
  if(received.size&&bonus.length){
   async function mixIn(){
    while(bonus.length&&token===syncToken){
     const track=bonus.shift()
     if(current.failed.some(n=>track.names.includes(n)))continue
     try{
      const batch=await flow.fetchPage(track)
      if(token===syncToken)accept(batch)
     }catch{}
    }
   }
   await Promise.all([mixIn(),mixIn()])
  }
  if(token!==syncToken)return
  justAdded=[...received].filter(id=>!known.has(id))
  if(current.done>current.failed.length){
   st.started4=true
   st.lastCheck=Date.now()
   st.sync=new Date().toLocaleString('zh-CN',{hour12:false,month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})
   persist()
  }
 }finally{
  if(token===syncToken){
   busy=false
   nav();renderHeader()
   if(isHome()&&(reader.open||window.scrollY>90)&&shown){updateCandidates();fill()}
   else showProgress(!automatic||window.scrollY<90||!rows.length||page==='new')
   if(!query&&!reader.open&&(!automatic||current.failed.length)){
    toast(current.done===current.failed.length?'更新未完成，已保留本机数据':
     '获取 '+received.size+' 篇论文，新增 '+justAdded.length+' 篇'+(current.failed.length?'，部分主题未更新':''))
   }
  }
 }
}

function settings(){
 if(page==='settings'&&mode==='storage'){close();return}
 switchPage('settings')
}
function utilityPage(){return page==='settings'||page==='chats'}
function mountUtility(){
 rows=[];shown=0;stream.style.height=''
 stream.className='utility-page'
 stream.replaceChildren()
 el('strip').replaceChildren();el('tail').replaceChildren()
 nav();renderHeader()
 if(page==='settings'){
  XysPreferences.mount({root:stream,st,db,L,profile:XysRec.profile(st,all()).slice(0,5),
   transState,btn,I,esc,link,check,languageBar,photos,notices,importData,persist,invalidate,render,daily,syncLanguage})
 }else XysChats.mount({root:stream,I,esc,btn,link,toast,openSource:openChatSource,db})
}
async function openChatSource(entry,local=false){
 const original=db.get(entry.doi)
 const meta={title:entry.title,doi:entry.doi,startPage:entry.page,expectedHash:entry.hash}
 if(local||!entry.doi)return L.pdf('',meta)
 const p=original||{title:entry.title,doi:entry.doi,status:'unknown'}
 const result=await XysNet.openPdf(p,url=>L.pdf(url,meta),meta)
 if(original&&!result.cancelled)cache()
 return result
}
function download(name,body,mime){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([body],{type:mime}));a.download=name
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),10000)
}
function ris(list){
 if(!list.length){toast('没有可以导出的论文');return}
 const clean=s=>String(s).replace(/[\r\n]/g,' ')
 let out=list.map(p=>['TY  - JOUR','TI  - '+clean(p.title),...p.authors.map(a=>'AU  - '+clean(a)),'JO  - '+clean(p.journal),'PY  - '+p.date.slice(0,4),'DA  - '+p.date.replaceAll('-','/'),'DO  - '+clean(p.doi),'UR  - '+doiUrl(p),...p.tags.map(t=>'KW  - '+clean(t)),'ER  - ',''].join('\r\n')).join('\r\n')
 download('小研书-'+list.length+'篇.ris',out,'application/x-research-info-systems')
}
async function importData(e){
 try{
  const file=e.target.files[0]
  if(!file||file.size>14000000)throw Error()
  const d=JSON.parse(await file.text())
  if(d.version!==1||!d.state||!Array.isArray(d.items)||!d.items.every(p=>valid(p)&&p.authors.every(a=>typeof a==='string')&&p.tags.every(t=>typeof t==='string')))throw Error()
  for(const p of d.items)if(!db.has(p.doi)){db.set(p.doi,enrich(p));L.restore(p)}
  for(const k of ['saved','likes','journals','interests','queries'])st[k]=[...new Set([...(st[k]||[]),...(Array.isArray(d.state[k])?d.state[k].filter(x=>typeof x==='string'):[])])]
  if(Array.isArray(d.state.custom))for(const tag of d.state.custom)if(typeof tag?.name==="string"&&typeof tag.q==="string"&&!st.custom.some(o=>o.name===tag.name))st.custom.push({name:tag.name,q:tag.q})
  if(Array.isArray(d.state.following))st.following=[...new Set([...st.following,...d.state.following.filter(t=>typeof t==='string')])]
  for(const [j,m] of Object.entries(d.state.metrics||{}))if(m&&journals().includes(j)&&!st.metrics[j])st.metrics[j]={year:String(m.year||''),zone:String(m.zone||''),jif:String(m.jif||'')}
  cache();persist();close();render(true);toast('已合并备份')
 }catch{toast('不是有效的小研书备份')}
}

// Reading and translation controls
const L=window.LocalReader
const fetching=new Set(),missing=new Map()
function paperText(p,list=false){
 const title=titleOf(p)
 const both=title!==p.title&&st.lang==='both'
 const authors=p.authors.slice(0,list?6:3).join(', ')+(p.authors.length>(list?6:3)?' et al.':'')
 const sub=list?authors:both?p.title:p.note&&st.lang!=='en'?p.note:authors
 return `<h2 class="${title===p.title&&!list?'en':''}">${esc(title)}</h2>${list&&both?`<div class="entitle">${esc(p.title)}</div>`:''}<p class="${list?'author':''}">${esc(sub)}</p>`
}
function repaintPaper(p,why){
 if(why==='restore'&&p.abstract)updateKeywords(p)
 if(mode==='read'&&active===p.doi)updateText(p)
 if(why==='body'||!p.zh)return
 for(const card of stream.querySelectorAll('article')){
  if(card.dataset.doi!==p.doi)continue
  const b=card.querySelector('.text')
  if(!b)continue
  if(b){b.innerHTML=paperText(p,card.classList.contains('rowitem'));b.title=p.machine?'本机翻译 · 原文请见详情':''}
  if(!refreshFrame)refreshFrame=requestAnimationFrame(()=>{refreshFrame=null;layout()})
 }
}
function setStatus(info){
 const previous=transState
 transState=info
 const status=el('localStatus')
 if(status)status.textContent=info.failure?'翻译暂停，查看设置':info.native&&info.enabled?(info.pdfBusy?'PDF 阅读优先':info.count?'正在本机翻译':'本机翻译已就绪'):'本地文库'
 if(info.failure&&!previous.failure)toast('本地翻译暂停，保留原文。可在设置中重试')
 if(mode==='read'&&(previous.failure!==info.failure||previous.enabled!==info.enabled||previous.pdfBusy!==info.pdfBusy||previous.count&&!info.count))updateText(db.get(active))
}
const pdfOpening=new Set()
function pdfHref(p){return XysNet.pdfHref(p)}
function pdfHelp(p,error){
 const same=mode==='read'&&active===p.doi
 if(reader.open&&!same&&mode!=='pdf-help'){toast(error.message);return}
 const href=safeUrl(error.source)||doiUrl(p)
 const name=new URL(href).hostname
 const titles={verification:'需要在浏览器中验证',html:'来源返回了网页',access:'来源限制直接访问',network:'暂时连不上原文网站',large:'文件过大',rate:'来源暂时限流',incomplete:'文件下载不完整',missing:'还没有找到公开全文',unavailable:'暂时无法查询全文'}
 const panel=`<section class="pdf-help" role="status" aria-live="polite">
   <div><b>${esc(titles[error.code]||'PDF 未能载入')}</b>${same?btn('pdfDismiss','x','','','bare','收起提示'):''}</div>
   <p class="hint">${esc(name)}${error.tried>1?' · 已尝试 '+Number(error.tried)+' 个链接':''}</p>
   <p>${esc(error.message)}</p>
   <div class="pdf-options">${link(href,'浏览器打开','arrow-up-right','primary')}
   ${error.code==='large'?'':btn('pdf','file-text','打开本地 PDF','','soft')}
   ${['large','missing'].includes(error.code)?'':btn('pdf','refresh-cw','重试',p.doi,'soft')}</div>
   </section>`
 if(same){
  reader.querySelector('.pdf-help')?.remove()
  reader.querySelector('.readfoot').insertAdjacentHTML('beforebegin',panel)
 }else modal('pdf-help','获取论文全文',panel)
}
async function openPdf(id){
 const p=db.get(id),url=p?pdfHref(p):''
 if(p&&pdfOpening.has(id)){toast('正在尝试打开这篇论文，请稍候');return}
 if(!L.native){
  if(url)window.open(url,'_blank','noopener')
  else{
   const f=document.createElement('input')
   f.type='file';f.accept='.pdf,application/pdf'
   f.onchange=()=>{if(f.files[0])window.open(URL.createObjectURL(f.files[0]),'_blank','noopener')}
   f.click()
  }
  return
 }
 const started=reader.querySelector('.reading')
 const trigger=reader.open?reader.querySelector('.readfoot [data-act=pdf]'):null
 const help=reader.querySelector('.pdf-help')
 if(help)for(const button of help.querySelectorAll('[data-act=pdf]'))button.disabled=true
 if(trigger)trigger.disabled=true
 if(p){
  pdfOpening.add(id)
  toast(url?'正在打开 PDF，链接失效时会尝试其他开放版本…':'正在按 DOI 查找开放 PDF…')
 }
 try{
  const paper=p?{doi:p.doi,title:p.title}:null
  const result=p?await XysNet.openPdf(p,url=>L.pdf(url,paper),paper):await L.pdf()
  if(p&&el('toast').textContent.startsWith('正在打开 PDF'))el('toast').classList.remove('show')
  if(!result.cancelled&&help?.isConnected){
   if(mode==='pdf-help')close()
   else help.remove()
  }
  if(p&&!result.cancelled){
   if(st.record&&!(mode==='read'&&active===p.doi)){
    st.history=[p.doi,...st.history.filter(x=>x!==p.doi)].slice(0,400)
    log(p.doi,'view')
   }
   if(trigger&&active===p.doi)trigger.querySelector('span').textContent='PDF 对照阅读'
   cache()
  }
 }
 catch(e){
  if(p&&e.code&&(!started||started.isConnected)){
   el('toast').classList.remove('show')
   pdfHelp(p,e)
  }else toast(e.message)
 }
 finally{
  if(trigger)trigger.disabled=false
  if(help)for(const button of help.querySelectorAll('[data-act=pdf]'))button.disabled=false
  pdfOpening.delete(id)
 }
}
function languageBar(){
 return `<div class="langs" aria-label="阅读语言">${[['both','双语'],['zh','中文'],['en','原文']].map(([k,t])=>btn('lang','',t,k,'',t,`aria-pressed="${st.lang===k}"`)).join('')}</div>`
}
function syncLanguage(){
 for(const btn of $$('[data-act=lang]'))btn.setAttribute('aria-pressed',String(st.lang===btn.dataset.val))
 if(mode==='read')updateText(db.get(active))
 for(const card of $$('.paper')){
  const p=db.get(card.dataset.doi)
  if(p&&card.firstElementChild)card.querySelector('.text').innerHTML=paperText(p,card.classList.contains('rowitem'))
 }
 layout()
}
function heading(p){
 const title=titleOf(p)
 return `<h2>${esc(title)}</h2>${st.lang==='both'&&p.zh?`<p class="orig" lang="en">${esc(p.title)}</p>`:''}`
}
function abstractHtml(p){
 const d=L.restore(p,true),en=d.en,cn=d.zh
 if(!en.length){
  const fail=missing.get(p.doi)
  if(fail)return `<div class="blankAbs">${esc(fail)} ${btn('abstract','refresh-cw','重新获取',p.doi,'thin')}</div>`
  return `<p class="hint">正在读取摘要…</p>`
 }
 const bilingual=st.lang==='both',showZh=st.lang!=='en'
 const tasks=en.reduce((sum,line,i)=>sum+(L.isEnglish(line)&&!cn[i]?1:0),0)
 const supported=en.some(L.isEnglish)
 let note=!showZh?'英文原文':!supported?'保留原文':!tasks?'本机译文':!L.native?'本地翻译需 桌面版':!st.translate?'自动翻译已关闭':transState.failure?'翻译暂停':transState.pdfBusy?'等待 PDF 翻译完成':`本机翻译中 · ${en.length-tasks}/${en.length}`
 if(showZh&&supported&&!tasks&&d.backend)note+=' · '+XysType.engine(d.backend)
 const retry=showZh&&tasks&&L.native&&(!st.translate||transState.failure)
 const actions=retry?btn('retryTranslate','refresh-cw',!st.translate?'启用翻译':'重试','','thin'):''
 const translated=cn.map((s,i)=>XysType.machine(s,en[i],p.title))
 const cautions=showZh?[...new Set(en.map((line,i)=>XysType.risk(line,translated[i])).filter(Boolean))]:[]
 return `<div class="absHeader"><h3>摘要</h3><small>${esc(note)}</small>${actions}</div>
 ${cautions.length?`<p class="hint" style="color:#b97517">${esc(cautions.join(" "))}</p>`:""}
 <div class="pairs ${bilingual?'two':'one'}">
 ${bilingual?'<div class="pair pairlabel"><span>英文原文</span><span>中文译文</span></div>':''}
 ${en.map((line,i)=>{
  const machine=translated[i]||(!L.isEnglish(line)?XysType.split(line).body:'')
  const fallback=!L.isEnglish(line)?line:!L.native?'暂无本地译文':!st.translate?'翻译已关闭':transState.failure?'未能翻译':'正在翻译…'
  if(bilingual)return `<div class="pair"><p lang="en">${esc(line)}</p><p lang="zh-CN" class="${!machine?'waiting':''}">${esc(machine||fallback)}</p></div>`
  return `<span lang="${showZh&&machine?'zh-CN':'en'}">${esc(showZh&&machine?machine:line)}${showZh&&machine?'':' '}</span>`
 }).join('')}</div>`
}
function updateText(p){
 if(!p||mode!=='read'||active!==p.doi||!el('abs'))return
 const hd=el('dualTitle')
 hd.innerHTML=heading(p)
 const note=$('.reading .note')
 if(note)note.hidden=st.lang==='en'
 const ab=el('abs')
 const scroll=$('.reading')
 const old=scroll.scrollTop
 ab.innerHTML=abstractHtml(p)
 scroll.scrollTop=old
}
function showSources(){
 const p=db.get(active)
 if(!p||mode!=='read')return
 const cover=photos[photo(p)],m=st.metrics[p.journal],r=L.restore(p,true)
 const refs=[...new Set(r.en.flatMap(line=>XysType.split(line).refs))]
 const d=el('sources')
 d.innerHTML=`<div class="modalhead"><h2>来源与引文</h2>${btn('closeSources','x','','','bare','关闭')}</div>
 <div class="sourceBody">
  <section><h3>论文出处</h3><div class="sourceTitle">${esc(p.title)}</div><p>${esc(p.journal)} · ${esc(p.date)}</p>
  <p>DOI　${link(doiUrl(p),p.doi)}</p>
  ${p.status!=='unknown'?`<p>收录时被引 ${Number(p.cited)||0} 次</p>`:''}
  ${XysNet.pdfLinks(p).length?`<p>PDF 来源　${XysNet.pdfLinks(p).map(url=>link(url,new URL(url).hostname)).join('　')}</p>`:''}
  <p class="hint">PDF 链接来自题录和公开存档，可能是预印本或作者稿。点击在线阅读时若直链不可用，会按 DOI 在 OpenAlex 和 Europe PMC 查找替代版本。</p>
  ${m?`<p>个人指标　${esc(metricLabel(m))}　${esc(m.year)}</p>`:''}
  <p class="hint">${safeUrl(p.oa)?p.status==='green'?'存档版本可能与正式发表版本不同。':'请以来源页面标明的开放范围为准。':'暂未检出开放版本，可通过学校图书馆访问期刊。'}</p></section>
  ${refs.length?`<section><h3>摘要引文</h3><p>${esc(refs.join('　'))}</p><p class="hint">按原文顺序列出，完整条目可在论文末尾查阅。</p></section>`:''}
  <section><h3>关键词来源</h3>${tags(p).map(t=>`<div class="tagOrigin"><b>${esc(t)}</b><small>${esc(XysKeywords.source(p,t)||'题录信息')}</small></div>`).join('')}
  <p class="hint">关键词用于检索和推荐，可能与作者在论文中列出的关键词不同。</p></section>
  ${cover?`<section class="imageSource"><img src="images/${photo(p)}.jpg" alt=""><div><h3>主题配图</h3><p>${link(cover.url,cover.name)}</p><p>${esc(cover.author)} · ${link(cover.licenseUrl,cover.license)}</p></div></section>`:'<section><h3>主题示意</h3><p>小研书根据论文题名和关键词生成的示意封面，非论文原图。</p></section>'}
  <p class="hint">译文由本机生成，术语、数值及公式请核对原文。</p>
 </div>`
 d.showModal();d.scrollTop=0
}
el('sources').addEventListener('click',e=>{if(e.target===el('sources'))el('sources').close()})
function openPaper(id){
 readerList=(isHome()?rows.slice(0,shown):rows).map(p=>p.doi);idx=readerList.indexOf(id)
 if(idx<0)return
 showPaper()
}
function showPaper(){
 const p=db.get(readerList[idx]);if(!p)return
 startRead(p.doi)
 active=p.doi
 if(st.record){st.history=[active,...st.history.filter(x=>x!==active)].slice(0,400);log(active,'view')}
 if(isHome()&&idx+10>=readerList.length){
  if(lowBuffer())fetchNext()
  if(shown<rows.length){append();readerList=rows.slice(0,shown).map(p=>p.doi)}
 }
 const oa=safeUrl(p.oa),isStored=st.hidden.includes(active)
 const originalLink=doiUrl(p),pdf=pdfHref(p),s=L.queuePaper(p,0,true)
 modal('read','',`<div class="readhead">
   ${btn('prev','chevron-left','','','bare','上一篇（←）',!idx?'disabled':'')}<small>${idx+1} / ${readerList.length}</small>
   ${btn('next','chevron-right','','','bare','下一篇（→）',idx+1===readerList.length?'disabled':'')}
   <div class="spacer"></div>${languageBar()}<div class="spacer"></div>
   ${btn('font','minus','',-1,'bare','减小字号')+btn('font','plus','',1,'bare','增大字号')}
   ${actions(p)}${btn('close','x','','','bare','关闭（Esc）')}</div>
   <div class="reading" style="--reading:${st.font||16}px">
   <section class="content">
     <div class="source">${btn('journal','',p.journal,p.journal)}<time>${esc(p.date)}</time></div>
     <div id="dualTitle">${heading(p)}</div>
     <p class="byline">${esc(p.authors.join(', '))}</p>
     <div class="row paperTags"><div class="kwset" id="readingTags">${keywordButtons(p)}</div>${p.place?`<span class="place">${I('map-pin',14)}${esc(p.place)}</span>`:''}${p.type==='preprint'?'<span class="place">预印本</span>':''}</div>
     ${p.note?`<section class="note" ${st.lang==='en'?'hidden':''}><h3>${I('book-open-text',18)}中文导读<small>基于${p.basis==='abstract'?'摘要':'题名'}</small></h3><p>${esc(p.note)}</p></section>`:''}
     <div id="abs">${abstractHtml(p)}</div>
     <div class="row"><button type="button" class="chip" data-lex>查术语</button>${btn('related','search','查找相似论文',active,'chip')}${btn('copy','copy','复制 DOI',active,'chip')}${btn('ris','file-down','导出 RIS',active,'chip')}${btn('pdf','file-text','打开本地 PDF','','chip')}${btn(isStored?'restore':'hide',isStored?'eye':'eye-off',isStored?'取消隐藏':'不感兴趣',active,'chip')}</div>
    </section></div>
   <div class="readfoot">${pdf?btn('pdf','book-open-text',L.native?'PDF 对照阅读':'阅读 PDF',active,'primary'):L.native?btn('pdf','search','查找开放 PDF',active,'soft','按 DOI 在 OpenAlex 和 Europe PMC 查找开放 PDF'):btn('pdf','file-text','本地 PDF','','soft')}
    ${link(oa||originalLink,oa?(pdf?'开放原文':'查看开放版本'):'查看原文','arrow-up-right',pdf?'soft':'primary')}
   ${btn('sources','book-marked','来源与引文','','soft','查看论文出处、关键词来源与配图署名')}
   <div class="spacer"></div>${btn('next','arrow-right','下一篇','','soft','下一篇（→）',idx+1===readerList.length?'disabled':'')}</div>`,'reader')
 if(!s.abstract)s.loading.then(()=>{if(!s.abstract&&active===p.doi&&mode==='read'&&!missing.has(active))loadAbstract(active)})
 if(page==='history'||filters.unread)reloadAfterReader()
}
async function loadAbstract(id){
 if(fetching.has(id))return
 const p=db.get(id)
 fetching.add(id);missing.delete(id);updateText(p)
 try{
  const text=await XysNet.abstract(id)
  if(text){L.setAbstract(p,text);updateKeywords(p);cache()}
  else missing.set(id,'数据源暂未提供摘要，可打开原文查看。')
 }catch{missing.set(id,'摘要暂时无法获取。')}
 finally{fetching.delete(id);updateText(p)}
}
function next(n){
 if(!reader.open||mode!=='read'||idx+n<0||idx+n>=readerList.length)return
 idx+=n;showPaper()
}
function more(id){
 const p=db.get(id)
 modal('more','论文操作',`<div class="inside menu"><h3>${esc(titleOf(p))}</h3>${link(doiUrl(p),'前往期刊原文','external-link','line')}
 ${btn('related','search','查找相似论文',id,'line')}
 ${isHome()&&reasons.has(id)?btn('why','sparkles','为什么推荐',id,'line'):''}
 ${btn('copy','copy','复制 DOI',id,'line')}
 ${btn('ris','file-down','导出 RIS',id,'line')}
 ${btn('follow','book-marked',st.journals.includes(p.journal)?'取消关注期刊':'关注这本期刊',p.journal,'line')}
 ${st.hidden.includes(id)?btn('restore','eye','取消隐藏',id,'line'):btn('hide','eye-off','不感兴趣，隐藏论文',id,'line')}</div>`)
}



const basic={from:'',to:'',sort:'relevance',scope:'title',oa:false,pdf:false,page:1}
let opts={...basic}, terms='', networkDone=false,moreResults=true
st.queries=st.queries||[]
function smartSearch(prefill, custom){
 const value=prefill??(input.value||query),now=new Date().getFullYear()
 const cur=custom||(!prefill&&query?opts:basic)
 modal('find','辅助检索',`<div class="inside advanced">
  ${field('研究问题、关键词或 DOI',`<input id="request" maxlength="220" placeholder="例如 大语言模型 推理" value="${esc(value)}">`)}
  <div class="row samples">${['大语言模型','计算机视觉','地下水补给 同位素','太阳能电池'].map(q=>btn('sample','',q,q,'chip')).join('')}</div>
  ${field('英文检索词 · 可编辑',`<textarea rows="2" id="terms" maxlength="400" placeholder="输入中文主题后，在这里调整英文词或 AND、OR、NOT 条件"></textarea>`)}
  <p class="hint" id="preview"></p>
  <div class="duo">
   ${field('检索范围',select('scope',[['title','论文标题'],['abstract','标题和摘要']],cur.scope))}
   ${field('排序',select('sort',[['relevance','相关性'],['date','最新发表'],['cited','被引次数']],cur.sort))}
   ${field('起始年',`<input type="number" min="1600" max="${now}" name="from" value="${esc(cur.from)}" placeholder="不限">`)}
   ${field('截止年',`<input type="number" min="1600" max="${now}" name="to" value="${esc(cur.to)}" placeholder="${now}">`)}
  </div>
  <div class="duo">${check('oa','仅检索开放版本',cur.oa)}${check('pdf','仅检索有 PDF 链接的论文',cur.pdf)}</div>
  <div class="foot">${btn('saveQuery','bookmark','保存检索','','soft')}<div class="spacer"></div>${btn('runQuery','search','联网检索','','primary')}</div>
  ${st.queries.length?`<h3>已保存的检索</h3><div class="savedqueries">${st.queries.map((s,i)=>{try{const v=JSON.parse(s);return `<div class="row">${btn('reuse','history',v.q,String(i),'line')+btn('dropQuery','x','',String(i),'bare','删除检索')}</div>`}catch{return ''}}).join('')}</div>`:''}
  <p class="hint">按多学科术语表转换中文，未识别的词可手动改成英文。题名或摘要检索优先使用 OpenAlex，部分查询可回退到 Crossref。输入完整 DOI 时直接查找，不限制年份和开放状态。</p>
 </div>`,'wide')
 const q=el('request'),t=el('terms')
 function refresh(){
  const v=t.value.trim()
  try{el('preview').textContent=v?'检索式　'+(XysNet.preview?.(v,readOptions())||v):''}catch(err){el('preview').textContent=err.message}
 }
 function translate(){t.value=XysNet.translate?.(q.value)||q.value;refresh()}
 q.oninput=translate;t.oninput=refresh
 for(const x of $$('.advanced select,.advanced input:not(#request)'))x.onchange=refresh
 translate()
 if(custom?.terms)t.value=custom.terms
 else if(!prefill&&query===value&&terms)t.value=terms
 refresh();q.focus()
}
function readOptions(){
 const get=n=>$('.advanced [name="'+n+'"]')
 return {from:get('from').value,to:get('to').value,sort:get('sort').value,scope:get('scope').value,oa:get('oa').checked,pdf:get('pdf').checked,page:1}
}
function lookupForm(save){
 const o=readOptions(),en=el('terms').value.trim(),q=el('request').value.trim()||en
 if(!en||!q)return toast('请输入研究词或 DOI')
 if([o.from,o.to].some(v=>v&&(!Number.isInteger(+v)||+v<1600||+v>new Date().getFullYear()))||(o.from&&o.to&&+o.from>+o.to))return toast('请检查起止年份')
 if(save){
  const item=JSON.stringify({q,...o,terms:en})
  st.queries=[item,...st.queries.filter(v=>v!==item)].slice(0,35);persist()
  smartSearch(q,{...o,terms:en});toast('检索已保存，在辅助检索中可再次使用')
 }else{
  switchPage('home',{query:q,topic:'web'})
  opts=o;terms=en;online(false)
 }
}
function addPapers(list,discovery=false){
 const ids=[]
 for(const p of list){
  if(!valid(p))continue
  if(!db.has(p.doi)){db.set(p.doi,enrich(p));ids.push(p.doi);L.queuePaper(p,discovery?5:3,!discovery);continue}
  const existing=db.get(p.doi)
  existing.channels=[...new Set([...(existing.channels||[]),...(p.channels||[])])]
  existing.lanes=[...new Set([...(existing.lanes||[]),...(p.lanes||[])])]
  if(p.pdf){
   existing.pdf=safeUrl(p.pdf)
   if(p.pdfs?.length)existing.pdfs=p.pdfs.map(safeUrl).filter(Boolean).slice(0,5)
   else delete existing.pdfs
  }
  if(p.abstract&&!existing.abstract){existing.abstract=p.abstract;L.setAbstract(existing,p.abstract,4)}
  if(p.status&&p.status!=='unknown'){
   Object.assign(existing,{oa:safeUrl(p.oa),status:p.status,cited:Number(p.cited)||0})
   if(p.status==='closed'){existing.pdf='';delete existing.pdfs}
  }
  for(const key of ['field','language','type','sourceType'])if(p[key])existing[key]=p[key]
  if(p.authors.length>existing.authors.length)existing.authors=p.authors
  if(p.keywords?.length)existing.keywords=p.keywords
  if(p.categories?.length)existing.categories=p.categories
  updateKeywords(existing)
  L.queuePaper(existing,discovery?5:3,!discovery)
 }
 if(list.length)cache()
 return ids
}
function daily(){
 if(st.auto&&!st.holdFeed&&!busy&&!document.hidden&&Date.now()-Math.max(Number(st.lastCheck)||0,announcedAt)>86400000){
  const enabled=(st.following.length?st.following:['']).filter(flow.allowed)
  if(enabled.length)sync(true,enabled,true)
 }
}
function bootstrap(){
 if(st.holdFeed)return
 if(st.started4&&db.size||st.feedConfigured&&!st.endless)return daily()
 const selected=st.following.length?st.following:['']
 const safe=selected.filter(name=>isBuiltIn(name)&&!st.custom.some(t=>t.name===name))
 // A first launch may fetch public preset topics, never saved private terms
 // unless a previous installation already enabled scheduled updates.
 const names=st.auto?selected.filter(flow.allowed):safe
 if(names.length)sync(true,names,true)
}
async function online(more=false){
 if(searching||!query)return
 const token=++searchToken
 const n=more?opts.page+1:1
 searching=true;onlineError='';renderHeader()
 if(!more){remote=[];networkDone=false;topic='web';picked.clear();render()}
 else el('tail').textContent='正在获取更多结果…'
 try{
  const ps=await XysNet.search(terms||query,{...opts,page:n})
  if(token!==searchToken)return
  addPapers(ps)
  const old=remote.length
  remote=[...new Set([...remote,...ps.map(p=>p.doi)])]
  networkDone=true;moreResults=remote.length>old&&n<20&&!/^((https?:\/\/)?doi.org\/)?10\.\d+\//i.test(query)
  opts.page=n
  toast(ps.length?'本页检索到 '+ps.length+' 篇论文':more?'没有更多结果':'未找到结果，可减少关键词或扩大年份范围')
 }catch(e){
  if(token!==searchToken)return
  onlineError=e.message||'暂时无法连接，请稍后重试';toast(onlineError)
 }finally{
  if(token===searchToken){searching=false;render(more)}
 }
}
function hide(id,undo=false){
 close()
 st.hidden=st.hidden.filter(v=>v!==id)
 if(!undo)st.hidden.unshift(id)
 log(id,'hide')
 render(true);toast(undo?'已恢复这篇论文':'已隐藏这篇论文',undo?'':id)
}
async function copyDoi(id){
 try{await navigator.clipboard.writeText(id);toast('DOI 已复制')}
 catch{
  const t=document.createElement('textarea');t.value=id
  ;(reader.open?reader:document.body).append(t);t.select()
  const ok=document.execCommand('copy');t.remove();toast(ok?'DOI 已复制':'请手动复制 '+id)
 }
}
function act(a,v,b){
 switch(a){
 case 'sources':showSources();break
 case 'closeSources':el('sources').close();break
 case 'why':why(v);break
 case 'tune':preferences();break
 case 'pdfOnly':
  filters.pdf=!filters.pdf
  render()
  if(filters.pdf&&rows.length<20&&canFlow())fetchNext()
  break
 case 'applyTune':setTune();break
 case 'fetchNext':fetchNext(true);break
 case 'resetFeed':skipped.clear();render();break
 case 'nav':switchPage(v);break
 case 'tab':if(searching)break;topic=v;seed=0;render();break
 case 'topic':switchPage('home',{topic:v});break
 case 'allTopics':topicBox(false);break
 case 'topics':topicBox(true);break
 case 'interest':toggle(drafted,v);b.setAttribute('aria-pressed',String(drafted.includes(v)));updateCount();break
 case 'unselect':drafted=[];topicBox(true,true);break
 case 'saveTopics':case 'saveSync':applyTopics(a==='saveSync');break
 case 'addFeed':newCustom();break
 case 'removeFeed':drafted=drafted.filter(t=>t!==subscriptions[Number(v)].name);subscriptions.splice(Number(v),1);topicBox(true,true);break
 case 'editFeed':{
  const o=subscriptions[Number(v)]
  editing=o.name;$('.newFeed [data-act=addFeed]').textContent='修改'
  el('newName').value=o.name;el('newWords').value=o.q;el('newWords').focus();break
 }
 case 'lang':st.lang=v;persist();syncLanguage();break
 case 'font':st.font=Math.max(13,Math.min(23,(st.font||16)+Number(v)));persist();$('.reading').style.setProperty('--reading',st.font+'px');break
 case 'pdf':openPdf(v);break
 case 'pdfDismiss':reader.querySelector('.pdf-help')?.remove();break
 case 'retryTranslate':st.translate=true;persist();L.setEnabled(true);if(mode==='read')L.queuePaper(db.get(active),0,true);else{rows.slice(0,shown).forEach(p=>L.queuePaper(p,2,true));settings()}break
 case 'close':close();break
 case 'read':openPaper(v);break
 case 'prev':next(-1);break
 case 'next':next(1);break
 case 'abstract':loadAbstract(v);break
 case 'more':more(v);break
 case 'copy':copyDoi(v);break
 case 'like':case 'likes':case 'saved':flag(a,v);break
 case 'load':append();break
 case 'top':window.scrollTo({top:0,behavior:'smooth'});break
 case 'resetSearch':switchPage('home');input.focus();break
 case 'shuffle':shuffleFeed();break
 case 'sync':sync();break
 case 'retryFeed':if(syncState?.failed?.length)sync(true,syncState.failed);break
 case 'newPapers':switchPage('new',{topic:'added'});break
 case 'journal':switchPage('new',{topic:'all',filters:{journal:v}});break
 case 'follow':{
  const on=toggle(st.journals,v);persist()
  if(mode==='more')close()
  if(page==='journals')render(true)
  toast(on?'已关注，在最新论文中查看':'已取消关注');break
 }
 case 'metrics':metrics(v);break
 case 'saveMetric':{
  const j=el('metricJournal').value,m={jif:el('jif').value,zone:el('zone').value.trim(),year:el('year').value.trim()}
  if(!el('jif').checkValidity())return toast('请填写有效影响因子')
  if(!m.year&&(m.zone||m.jif))return toast('请填写来源与版本，便于区分不同年份')
  if(!m.jif&&!m.zone)delete st.metrics[j];else st.metrics[j]=m
  persist();close();render(true);toast('个人期刊指标已更新');break
 }
 case 'settings':settings();break
 case 'storage':XysStorage.show({modal,protectedIds:()=>new Set([...db.keys(),...retained()]),saved:st.saved.length,back:settings});break
 case 'filters':filterBox();break
 case 'apply':{
  const form=el('filterform')
  if(!form.reportValidity())return
  filters={...fields,...Object.fromEntries(new FormData(form))};close();render();if(filters.pdf&&rows.length<20&&canFlow())fetchNext();break
 }
 case 'clearFilter':close();filters={...fields};render();break
 case 'hide':hide(v);break
 case 'restore':case 'undo':hide(v,true);break
 case 'hidden':switchPage('history',{topic:'hidden'});break
 case 'clearHistory':modal('confirm','清空浏览历史',`<div class="inside"><p>将清除本机浏览记录和阅读产生的推荐偏好，保留收藏、喜欢和已隐藏的论文。</p>${foot('clearNow','确认清空','close','取消')}</div>`);break
 case 'clearNow':st.history=[];st.events=st.events.filter(e=>e.type!=='view'&&e.type!=='read');flow.clearSeen();persist();close();render();break
 case 'view':st.view=listView()?'cards':'list';picked.clear();persist();render();break
 case 'pick':togglePick(v,b.checked);break
 case 'export':ris(picked.size?rows.filter(p=>picked.has(p.doi)):rows);break
 case 'ris':ris([db.get(v)]);break
 case 'backup':download('小研书-个人备份.json',JSON.stringify({version:1,state:st,items:all()}),'application/json');break
 case 'import':el('fileImport').click();break
 case 'find':smartSearch();break
 case 'saveQuery':lookupForm(true);break
 case 'runQuery':lookupForm(false);break
 case 'sample':el('request').value=v;el('request').oninput();break
 case 'reuse':{const obj=JSON.parse(st.queries[+v]);smartSearch(obj.q,obj);break}
 case 'dropQuery':st.queries.splice(+v,1);persist();smartSearch(el('request').value,{...readOptions(),terms:el('terms').value});break
 case 'web':online(false);break
 case 'moreWeb':online(true);break
 case 'related':{
  const p=db.get(v)
  const keywords=p.tags.filter(t=>Object.hasOwn(fieldQueries,t)||XysNet.translate(t)!==t||/^[A-Za-z0-9][A-Za-z0-9. +‐–-]*$/.test(t)).slice(0,2)
  const words=keywords.map(t=>Object.hasOwn(fieldQueries,t)?fieldQueries[t]:XysNet.preview(t)).join(' AND ')
  const fallback=p.title.match(/[a-zA-Z0-9-]{4,}/g)?.filter(t=>!/^(from|with|this|that|than|through|using|study|based|what|into|more|than|about|between|their)$/i.test(t)).slice(0,4).join(' ')||p.title
  smartSearch(keywords.join(' ')||fallback,{...basic,terms:words||fallback,scope:'abstract'});break
 }
 }
}
function togglePick(id,on){
 if(on)picked.add(id);else picked.delete(id)
 updatePicked()
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-act]')
 if(b&&!b.disabled)act(b.dataset.act,b.dataset.val||'',b)
})
el('search').addEventListener('submit',e=>{
 e.preventDefault()
 const q=input.value.trim();input.blur()
 if(!q){switchPage('home');return}
 switchPage('home',{query:q})
})
input.oninput=()=>{$('kbd').hidden=!!input.value;$('[data-act=resetSearch]').hidden=!input.value}
document.addEventListener('keydown',e=>{
 if(el('sources').open||document.getElementById('lex7')?.open)return
 if(e.isComposing||e.ctrlKey||e.altKey||e.metaKey)return
 if(e.key==='Escape'&&!reader.open){if(query||input.value)switchPage('home');input.blur();return}
 if(e.key==='Enter'&&mode==='find'&&e.target===el('request')){e.preventDefault();lookupForm(false);return}
 if(e.target.closest('input,textarea,select'))return
 if(e.key==='/'&&!reader.open){e.preventDefault();if(utilityPage()){el('chat-search')?.focus()}else{input.focus();input.select()}}
 if(mode!=='read')return
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();next(e.key==='ArrowRight'?1:-1)}
 if(e.key.toLowerCase()==='s'&&!e.repeat)flag('saved',active)
})
L.init({enabled:st.translate,update:repaintPaper,onstate:setStatus})
for(const n of $$('[data-i]'))n.innerHTML=I(n.dataset.i)
document.documentElement.dataset.theme=st.theme
persist()
for(const p of all()){enrich(p);L.restore(p,!p.abstract)}
if(!previous||migrated)cache()
render()
bootstrap()
document.addEventListener('visibilitychange',daily)
setInterval(daily,3600000)
})()
