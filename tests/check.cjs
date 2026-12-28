/* No network calls. Tests the same network.js that the desktop app embeds. */
const assert=require('node:assert/strict')
global.window={}
require('../app/network.js')
const {discover}=window.XysNet
const calls=[]
let response
global.fetch=async s=>{
  const u=new URL(s)
  calls.push(u)
  return {ok:true,text:async()=>JSON.stringify(response(u))}
}
;(async()=>{
 const one={doi:'10.1234/work',title:'Aquifer response',publication_date:'2024-08-31',type:'article'}
 response=()=>({results:[one,{...one},{...one,title:'Editorial',publication_date:'2024-08-15'}]})
 let result=await discover('aquifer',{fieldId:17,per:3,fromDate:'2024-01-01',until:'2024-12-31',page:7})
 assert.equal(result.rawCount,3)
 assert.equal(result.items.length,1)
 assert.equal(result.lastDate,'2024-08-15')
 assert.equal(result.hasMore,true)
 const p=calls[0].searchParams
 assert.equal(p.get('search.title'),'aquifer')
 assert.equal(p.get('page'),'7')
 assert.equal(p.get('per_page'),'3')
 assert.match(p.get('filter'),/primary_topic.field.id:17/)
 assert.match(p.get('filter'),/from_publication_date:2024-01-01/)
 assert.match(p.get('filter'),/to_publication_date:2024-12-31/)
 response=()=>({results:[]})
 assert.deepEqual(await discover('aquifer'),{items:[],rawCount:0,lastDate:'',hasMore:false,source:'OpenAlex'})
 await assert.rejects(discover('a',{page:201}),/时间范围/)
 await assert.rejects(discover('a',{fromDate:'2021-02-29'}),/日期/)
 await assert.rejects(discover('a',{fieldId:'999'}),/学科编号/)
 await assert.rejects(discover('("bad',{lane:'cross'}),/双引号/)
 response=()=>{throw Error('blocked')}
 await assert.rejects(discover('a',{lane:'fresh'}),/OpenAlex/)
 await assert.rejects(discover('a',{lane:'wide',fieldId:17}),/OpenAlex/)
 await assert.rejects(discover('a OR b',{lane:'wide'}),/OpenAlex/)
 assert(calls.every(u=>u.hostname==='api.openalex.org'))
 response=u=>{
   if(u.hostname==='api.openalex.org')throw Error('unavailable')
   return {message:{items:[{DOI:one.doi,title:[one.title],type:'journal-article',published:{'date-parts':[[2024,8,31]]}},
    {DOI:'10.1234/other',title:['Editorial'],type:'journal-article',published:{'date-parts':[[2024,8,28]]}}]}}
 }
 result=await discover('aquifer',{lane:'wide',per:2,page:5})
 assert.equal(result.source,'Crossref')
 assert.equal(calls.at(-1).searchParams.get('offset'),'8')
 assert.equal(result.items.length,1)
 assert.equal(result.lastDate,'2024-08-28')
 assert.equal(result.hasMore,true)
 assert.equal(result.rawCount,2)
 console.log('PASS raw paging, filtering, input ranges, unavailable services, Crossref fallback')
})().catch(e=>{console.error(e);process.exitCode=1})
