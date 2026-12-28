// node tests/recommend-bench10.cjs [papers.json] [baseline/recommend.js]
// Optional local JSON: [{doi,title,abstract,field,journal,date,group}, ...].
// group is a held-out topic label. No interactions or documents leave Node.
'use strict'
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
global.window=global
require('../app/keywords.js')
require('../app/network.js')
const scenarios=[
  'karst springs hydrochemical recharge',
  'precipitation isotope tracer hydrology',
  'saline intrusion coastal offshore',
  'medical segmentation lung imaging',
  'satellite subsidence radar monitoring',
  'parallel scheduling memory optimization',
  'graph convolution neural classification',
  'robotics navigation trajectory control',
  'river sediment erosion dynamics',
  'semantic language translation attention'
]
function generated(){
 return scenarios.flatMap((s,g)=>Array.from({length:90},(_,i)=>({
  group:String(g),doi:'10.4000/'+g+'-'+i,title:(i%2?'Multivariate analysis of ':'Study of ')+s.split(' ')[i%4]+' using geospatial methods',
  abstract:'The method tests '+s.split(' ').filter((_,k)=>k!==i%4).join(' ')+' in '+i+' scenarios.',
  field:'Science',journal:'J'+i%23,cited:i,date:'2026-10-'+String(1+i%27).padStart(2,'0')
 })))
}
const input=process.argv[2]?JSON.parse(fs.readFileSync(process.argv[2],'utf8')):generated()
const groups=new Map(),labels=new Map()
const papers=[]
for(const {key,group=key?.replace(/\d+$/,''),...record} of input){
 if(group==='pre'||group==='conf')continue
 assert(group&&record.doi&&!labels.has(record.doi))
 if(!groups.has(group))groups.set(group,[])
 groups.get(group).push(record.doi)
 labels.set(record.doi,group)
 papers.push(XysKeywords.enrich({...record,tags:[],categories:[]}))
}
const realNow=Date.now
Date.now=()=>Date.parse('2026-12-28T12:00:00Z')
try{
 console.log(process.argv[2]?'Local evaluation corpus':'Synthetic smoke test',papers.length,'papers')
 for(const moduleName of [process.argv[3]?path.resolve(process.argv[3]):null,path.resolve(__dirname,'../app/recommend.js')].filter(Boolean)){
  require(moduleName)
  const {mix}=XysRec
  const times=[],results={}
  let cases=0,hits=0
  for(const [group,ids] of groups){
   assert(ids.length>=24,'Each topic needs at least 24 records.')
   let count=0
   for(let j=0;j<6;j++){
    const saved=ids.slice(j*4,j*4+4)
    const pool=papers.filter(p=>!saved.includes(p.doi))
    const start=performance.now()
    const {items}=mix(pool,papers,{saved},{limit:20,seed:j})
    times.push(performance.now()-start)
    assert.equal(items.length,20)
    const top=items.slice(0,10)
    assert(top.every(p=>!saved.includes(p.doi)))
    count+=top.filter(p=>labels.get(p.doi)===group).length
    cases++
   }
   results[group]=count
   hits+=count
  }
  const cold=times.shift()
  times.sort((a,b)=>a-b)
  const ms=t=>Math.round(t*10)/10
  console.log(path.basename(path.dirname(moduleName)),results,{cases,hits,of:cases*10,
   pct:ms(100*hits/(cases*10)),coldMs:ms(cold),medianMs:ms(times[Math.floor(times.length/2)]),
   p95ms:ms(times[Math.ceil(times.length*.95)-1])})
 }
}finally{Date.now=realNow}
