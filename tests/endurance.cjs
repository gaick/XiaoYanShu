const {chromium}=require('playwright-core')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const assert=require('node:assert/strict')
const url=pathToFileURL(path.resolve(__dirname,'../app/index.html')).href
const sleep=n=>new Promise(r=>setTimeout(r,n))
async function run(){
 const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'})
 const errs=[]
 try{
 const ctx=await b.newContext({viewport:{width:1260,height:850}})
 const p=await ctx.newPage()
 p.setDefaultTimeout(4000)
 p.on('pageerror',e=>{errs.push(e);console.error('page error',e.message)})
 let offline=false, stall=false, release
 const calls=[]
 await ctx.route(/^https?:\/\//,async r=>{
  const u=new URL(r.request().url()), s=u.searchParams
  if(u.hostname!=='api.openalex.org')throw Error('unexpected network call '+u)
  const page=Number(s.get('page')), per=Number(s.get('per_page')), query=s.get('search.title')||s.get('search.title_and_abstract')||''
  const id=s.get('filter').includes('field.id:17')?'cs':s.has('search.title_and_abstract')?'cross':'hydro'
  const lane=s.get('sort').startsWith('cited')?'classic':id==='cross'?'cross':'fresh'
  const key=[id,lane,page].join('-')
  calls.push({key,query,offline,stall})
  if(offline)return r.abort('internetdisconnected')
  if(stall){stall=false;await new Promise(resolve=>{release=resolve})}
  const results=Array.from({length:per},(_,i)=>({
    doi:'10.1234/'+key+'-'+i,publication_date:'2022-01-12',title:(id==='cs'?'Computer vision':'Hydrogeology')+' test paper '+key+' '+i,
    type:'article',abstract_inverted_index:{Test:[0],abstract:[1],text:[2]},primary_location:{source:{display_name:'Journal '+i,type:'journal'}},cited_by_count:i,language:'en'
  }))
  await r.fulfill({headers:{'access-control-allow-origin':'*'},json:{results}})
 })
 const getIds=()=>p.locator('.paper').evaluateAll(nodes=>nodes.map(n=>n.dataset.doi))
 const click=q=>p.locator(q).first().click()
 const down=async()=>{await p.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));await sleep(160)}
 const status=()=>p.evaluate(()=>({state:JSON.parse(localStorage['xys-local-v4']),progress:JSON.parse(localStorage['xys-progress-v4']),ids:JSON.parse(localStorage['xys-papers-v4']).map(p=>p.doi)}))
 const awaitCalls=async n=>{for(let i=0;i<60&&calls.length<n;i++)await sleep(50);assert.ok(calls.length>=n,'request count '+calls.length+' expected '+n)}
 await p.goto(url)
 await p.waitForSelector('.paper')
 await p.waitForFunction(()=>!document.querySelector('#tools .pending'))
 console.log('first',calls.map(c=>c.key))
 const first=await getIds(), count=calls.length
 assert(first.length>0)
 offline=true
 await down()
 await awaitCalls(count+1)
 await p.waitForSelector('#tail [data-act=fetchNext]')
 assert.match(await p.locator('#tail').innerText(),/重试/)
 assert.deepEqual((await getIds()).slice(0,first.length),first)
 offline=false
 await click('#tail [data-act=fetchNext]')
 await awaitCalls(count+2)
 await sleep(300)
 assert.equal(calls[count].key,calls[count+1].key)
 assert(!/重试/.test(await p.locator('#tail').innerText()))
 for(let i=0;i<55;i++)await down()
 const long=await getIds()
 assert(long.length>1000); const active=await p.locator('.paper .cover').count();assert(active>0&&active<140);console.log('active cards',active)
 assert.equal(new Set(long).size,long.length)
 assert.deepEqual(long.slice(0,first.length),first)
 await p.evaluate(()=>window.scrollTo(0,0))
 await sleep(150)
 assert.deepEqual(await getIds(),long);await p.waitForSelector('.paper:first-child .why');await click('.paper:first-child [data-act=read]');await click('[data-act=lang][data-val=en]');await click('[data-act=close]')
 console.log('PASS offline, exact retry, bidirectional scroll, unique cards',first.length,long.length,calls.map(c=>c.key))
 await click('#topics [data-val="计算机科学"]')
 const old=await status(), req0=calls.length
 stall=true
 await down()
 await awaitCalls(req0+1)
 const stale=calls[req0].key
 assert(release,'expected a held fetch')
 await click('#topics [data-val="水文地质"]')
 const selected=await getIds()
 release()
 await sleep(300)
 const after=await status()
 assert.deepEqual(after.progress,old.progress)
 assert.deepEqual(await getIds(),selected)
 assert.deepEqual(old.ids,after.ids)
 await click('#topics [data-val="计算机科学"]')
 await down()
 await awaitCalls(req0+2)
 assert.equal(calls.at(-1).key,stale)
 console.log('PASS discarded stale '+stale+', consumed on next visit')
 await click('#tools [data-act=topics]')
 await click('[data-act=unselect]')
 await p.fill('#newName','私有主题')
 await p.fill('#newWords','private research words')
 const savedCount=calls.length
 await click('[data-act=saveTopics]')
 await sleep(240)
 assert.equal(calls.length,savedCount)
 await p.reload()
 await sleep(240)
 await down()
 assert.equal(calls.length,savedCount)
 console.log('PASS save-only and restart with auto disabled')
 await p.evaluate(()=>{
   const st=JSON.parse(localStorage['xys-local-v4'])
   st.auto=true;st.lastCheck=Date.now()-90000000
   localStorage['xys-local-v4']=JSON.stringify(st)
 })
 await p.reload()
 await sleep(450)
 assert.equal(calls.length,savedCount,'saved-only private words leaked during auto check: '+JSON.stringify(calls.slice(savedCount)))
 console.log('PASS save-only after 25h with auto enabled')
 assert.equal(errs.length,0)
 }finally{await b.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
