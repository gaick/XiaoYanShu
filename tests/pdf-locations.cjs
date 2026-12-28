// Offline, no publication text or remote PDF downloads.
const assert=require('node:assert/strict')
global.window={}
require('../app/network.js')
const {normalize,pdfLinks,pdfHref,openPdf,discover,search}=window.XysNet
const make=values=>({title:'Aquifer storage estimates',publication_date:'2024-02-01',doi:'10.1234/water',...values})
const url='https://journal.example.org/papers/1.pdf'
const archive='https://arxiv.org/pdf/2401.00011v2'
const closed={is_oa:false,pdf_url:'https://example.org/private.pdf'}
const repository={is_oa:true,landing_page_url:'https://arxiv.org/abs/2401.00011v2'}
const multiple=make({primary_location:closed,best_oa_location:{is_oa:true,pdf_url:url},locations:[
  closed,repository,{is_oa:true,pdf_url:archive},{is_oa:true,pdf_url:'javascript:alert(1)'},
  {is_oa:true,pdf_url:'https://doi.org/10.1234/water'},{is_oa:true,pdf_url:'https://content.openalex.org/file.pdf'},
  {is_oa:true,pdf_url:'https://user:secret@open.example.org/private.pdf'},
  {is_oa:true,pdf_url:'https://signed.example.org/1.pdf?access_token=bad'}]})
const candidate=loc=>pdfHref(normalize(make({locations:[{is_oa:true,landing_page_url:loc}]})))
const calls=[]
let handler
global.fetch=async (url,opts)=>{
 assert.equal(opts.credentials,'omit')
 const u=new URL(url)
 calls.push(u)
 return {ok:true,text:async()=>JSON.stringify(handler(u))}
}
async function main(){
 const p=normalize(multiple)
 assert.deepEqual(pdfLinks(p),[archive,url])
 assert.equal(candidate('https://www.example.org/paper/1'),'')
 assert.equal(candidate('https://openreview.net/forum?id=test_1'),'https://openreview.net/pdf?id=test_1')
 assert.equal(candidate('https://openaccess.thecvf.com/content/CVPR2025/html/Example.html'),
  'https://openaccess.thecvf.com/content/CVPR2025/papers/Example.pdf')
 assert.equal(candidate('https://proceedings.mlr.press/v10/test.html'),'https://proceedings.mlr.press/v10/test/test.pdf')
 assert.equal(candidate('https://aclanthology.org/2023.test.1/'),'https://aclanthology.org/2023.test.1.pdf')
 assert.equal(candidate('http://www.mdpi.com/2073-4441/19/1/42'),'https://www.mdpi.com/2073-4441/19/1/42/pdf')
 assert.equal(candidate('https://pmc.ncbi.nlm.nih.gov/articles/PMC10009416/pdf/'),
  'https://pmc-oa-opendata.s3.amazonaws.com/PMC10009416.1/PMC10009416.1.pdf')
 assert.equal(pdfHref(normalize({...multiple,open_access:{is_oa:false}})),'')
 assert.equal(pdfHref(normalize(make({doi:'10.48550/arXiv.2401.00011v2'}))),archive)
 assert.equal(pdfHref(normalize(make({doi:'10.48550/arXiv.2401.00011v2',open_access:{is_oa:false}}))),'')
 assert.equal(pdfHref({doi:'10.1234/x',pdf:'https://127.0.0.1/1.pdf'}),'')
 assert.equal(calls.length,0)
 const attempts=[]
 assert((await openPdf(p,async u=>{
  attempts.push(u)
  if(u===archive)throw Error('offline')
  return {ok:true}
 })).ok)
 assert.equal(calls.length,0)
 assert.deepEqual(attempts,[archive,url])
 assert.equal(pdfHref(p),url)
 assert.deepEqual(pdfLinks(p),[url,archive])
 window.XysPdfHosts=new Set(['arxiv.org'])
 assert.deepEqual(pdfLinks(p),[archive])
 delete window.XysPdfHosts
 const old=normalize(make({doi:'10.1234/old'}))
 handler=()=>({results:[multiple,{...multiple,doi:old.doi}]})
 assert((await openPdf(old,async u=>({ok:u===archive}))).ok)
 assert.equal(calls[0].searchParams.get('filter'),'doi:'+old.doi)
 assert.equal(old.pdf,archive)
 assert.equal(calls.length,1)
 const miss=normalize(make({doi:'10.1234/miss',locations:[],open_access:{is_oa:false}}))
 handler=()=>({resultList:{result:[{doi:old.doi,isOpenAccess:'Y',hasPDF:'Y'},
  {doi:miss.doi,isOpenAccess:'Y',hasPDF:'Y',fullTextUrlList:{fullTextUrl:[
   {availabilityCode:'S',documentStyle:'pdf',url:'https://example.org/subscription.pdf'},
   {availabilityCode:'OA',documentStyle:'pdf',url}]}}]}})
 let finished=false,reads=[]
 window.XysPdfSession=()=>({read:async u=>{reads.push(u);return {ok:true}},finish(){finished=true}})
 await openPdf(miss)
 assert(finished)
 assert.equal(calls.length,2)
 assert.equal(calls[1].hostname,'www.ebi.ac.uk')
 assert.equal(calls[1].searchParams.get('query'),'DOI:"10.1234/miss" AND OPEN_ACCESS:Y AND HAS_PDF:Y')
 assert.deepEqual(reads,[url])
 assert.equal(pdfHref(miss),url)
 delete window.XysPdfSession
 const unavailable={doi:'10.1234/unavailable'}
 handler=u=>u.hostname==='www.ebi.ac.uk'?{resultList:{result:[{doi:old.doi,isOpenAccess:'Y',hasPDF:'Y'}]}}:{results:[multiple]}
 await assert.rejects(openPdf(unavailable,async u=>{reads.push(u);return {ok:true}}),/暂未找到/)
 assert.equal(calls.length,4)
 assert.deepEqual(reads,[url])
 await assert.rejects(openPdf(unavailable),/暂未找到/)
 assert.equal(calls.length,4,'repeated clicks should not flood metadata providers')
 // Same DOI as the user report, no live metadata or PDF required.
 const dr='https://drpress.org/ojs/index.php/mmaa/article/download/33794/33066'
 const report={doi:'10.54097/82pw7746'}
 handler=u=>u.hostname==='www.ebi.ac.uk'?{resultList:{result:[]}}:{results:[
  {...multiple,doi:'10.54097/other'},
  {doi:report.doi,locations:[{is_oa:true,pdf_url:dr}]}
 ]}
 const attemptsDr=[]
 await assert.rejects(openPdf(report,async u=>{
  attemptsDr.push(u)
  throw Error('来源网站要求浏览器验证。')
 }),err=>err.code==='verification'&&err.source===dr&&err.tried===1&&/验证/.test(err.message))
 assert.deepEqual(attemptsDr,[dr],'do not retry a human check automatically')
 assert(!report.pdf,'a verification page is not a successful download')
 assert((await openPdf(report,async u=>{attemptsDr.push(u);return {ok:true}})).ok)
 assert.equal(calls.length,6,'retries should reuse exact DOI metadata from failed opens')
 assert.deepEqual(attemptsDr,[dr,dr],'manual retry should recover the exact source')
 assert.equal(report.pdf,dr)
 handler=()=>({resultList:{result:[]}})
 const existing=normalize(make({doi:'10.1234/truncated',locations:[{is_oa:true,pdf_url:url}]}))
 const interrupted=[]
 assert((await openPdf(existing,async u=>{
  interrupted.push(u)
  if(interrupted.length===1)throw Error('PDF 不完整，请检查文件或在浏览器中查看。')
  return {ok:true}
 })).ok)
 assert.deepEqual(interrupted,[url,url],'one retry for a truncated PDF')
 for(const [text,code] of [
  ['来源网站返回了网页。','html'],['来源网站限制了直接访问。','access'],
  ['来源网站请求过多，请稍后重试。','rate'],['untrusted data','other']
 ]){
  let tries=0
  await assert.rejects(openPdf(existing,async()=>{tries++;throw Error(text)}),
   err=>err.code===code&&err.source===url&&!err.message.includes('untrusted data'))
  assert.equal(tries,1)
 }
 // Some open Europe PMC records include only a verified PMCID.
 const pm=normalize(make({doi:'10.1234/pmcid',locations:[]}))
 handler=()=>({resultList:{result:[{doi:pm.doi,isOpenAccess:'Y',hasPDF:'Y',pmcid:'PMC10009416'}]}})
 await openPdf(pm,async()=>({ok:true}))
 assert.equal(pm.pdf,'https://pmc-oa-opendata.s3.amazonaws.com/PMC10009416.1/PMC10009416.1.pdf')
 const failed={doi:'10.1234/retracted'}
 handler=()=>({results:[{doi:failed.doi,is_retracted:true}]})
 for(let i=0;i<2;i++)await assert.rejects(openPdf(failed,async()=>assert.fail('withdrawn')),/撤回/)
 handler=()=>{throw Error('offline')}
 const outage={doi:'10.1234/outage'}
 for(let i=0;i<2;i++)await assert.rejects(openPdf(outage),e=>e.code==='unavailable'&&!e.source)
 handler=()=>({results:[multiple,make({doi:'10.1234/unusable'})]})
 const result=await discover('water',{per:2,pdf:true})
 assert.deepEqual([result.items.length,result.rawCount,result.hasMore],[1,2,true])
 assert.equal((await search('water',{pdf:true})).length,1)
 for(const u of calls.slice(-2)){
  assert.match(u.searchParams.get('filter'),/is_oa:true,has_pdf_url:true/)
  assert(u.searchParams.get('select').split(',').includes('locations'))
 }
 handler=()=>{throw Error('fail')}
 await assert.rejects(discover('water',{lane:'wide',pdf:true}),/OpenAlex/)
 await assert.rejects(search('water',{pdf:true}),/OpenAlex/)
 assert(calls.every(u=>u.hostname!=='api.crossref.org'))
 console.log('PASS · OA locations, DOI refresh, Europe PMC, challenge detection, manual and bounded retries, alternate PDF, direct filtering and source pagination')
}
main().catch(e=>{console.error(e);process.exitCode=1})
