const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
global.window=global
require('../app/data.js')
require('../app/covers.js')
const photos=LIBRARY.photos,hashes=new Set()
for(const [id,p] of Object.entries(photos)){
 const bytes=fs.readFileSync(path.join(__dirname,'..','app','images',id+'.jpg'))
 assert.equal(bytes[0],255);assert.equal(bytes[1],216)
 const h=crypto.createHash('sha256').update(bytes).digest('hex')
 assert(!hashes.has(h));hashes.add(h)
 assert(p.tags.length&&p.author&&p.name&&p.license&&p.url.startsWith('https://')&&p.licenseUrl)
}
assert.equal(hashes.size,Object.keys(photos).length)
require('../app/keywords.js')
const get=XysCovers.create(photos)
function selected(p,choose=get){
 const id=choose(p)
 if(id){assert(photos[id],id);return id}
 const svg=XysCovers.art(p)
 assert(!/<(?:script|image|foreignObject)\b|https?:\/\/(?!www.w3.org)/i.test(svg))
 assert(!/NaN|undefined|Infinity/.test(svg))
 return '@'+svg.match(/data-cover="([a-z]+)"/)[1]
}
for(const [title,good] of [
 ['A Survey of Time Series Prediction Methods Based on Transformer',/^@(forecast|decompose|windows|multiseries|phase|horizon|lag|patch)$/],
 ['基于 Transformer 的时间序列预测',/^@(forecast|decompose|windows|multiseries|phase|horizon|lag|patch)$/],
 ['Attention is all you need',/^@(heads|language|matrix|encoder|position|attention|stack|align)$/],
 ['Power transformer insulation',/^@tag$/],
 ['Convolutional networks for 3D reconstruction',/^@(stereo|mesh|cloud|wireframe|voxels|multiview)$/],
 ['Simulation of solute transport',/^(@(plume|pores|filter)|geo0(10|50))$/],
 ['SMOTE: Synthetic Minority Over-sampling Technique',/^@sampling$/],
 ['Packet routing in heterogeneous communication networks',/^@route$/],
 ['Submarine groundwater discharge into a coastal lagoon',/^@discharge$/],
 ['Binary synchronizing automata',/^@(automaton|cycles|states)$/],
 ['Ordinals and recursive functions',/^@tree$/],
 ['IoT Intrusion Detection',/^(@security|tech0(42|43|75|83|87|95))$/],
 ['Using Data Mining for Student Retention',/^tech(093|103)$/],
 ['Seawater intrusion in a coastal aquifer',/^@intrusion$/],
 ['Karst groundwater and cave flow',/^(karst0|cave[012]|geo0(46|58|59|6[0-3]))$/],
 ['Hardware and GPU scheduling',/^(@(cooler|silicon|memory|threads|die)|tech0(03|18|32|48))$/],
 ['Random Forest for estimating groundwater recharge',/^(@(recharge|basin|flow)|geo0(05|54))$/],
 ['Hybrid Deep Learning for Forecasting Weekly Streamflow',/^geo0(22|23|25|73|74|76|77|79|80)$/],
 ['A new multimodal LLM for cancer MRI',/^tech0(20|54|61|67)$/],
 ['Deep learning for traffic sign detection',/^@sign$/],
 ['基于深度学习的交通标志识别',/^@sign$/],
 ['基于卷积神经网络的手写数字识别',/^@digits$/],
 ['Machine translation using language models',/^@(language|align|encoder)$/],
 ['Photovoltaic panels',/^@solar$/],
 ['Speech recognition',/^@(sound|spectrogram|harmonics|wave|frequency|framesound)$/],
 ['Knowledge-Augmented Large Language Model for Autonomous MODFLOW 6 Input File Generation',/^(@(gridwell|flow|strata)|geo00[15])$/],
 ['A century of land subsidence related to groundwater depletion',/^geo02[89]$/],
 ['Satellite imagery of floodplains',/^geo(076|098|099|103)$/],
 ['井内抽提试验',/^(@(pump|depth)|geo035)$/],
 ['地下水污染的时空演化',/^(@(plume|filter)|geo0(10|50|13))$/],
 ['随机森林算法',/^(@(layers|embedding|matrix|features|stack|cluster)|neurons[01]|tech0(07|13))$/],
 ['Economic geography of spring festivals',/^@tag$/],
 ['Challenges in ancient history',/^@tag$/]
]){
 const p=XysKeywords.enrich({doi:'10.1000/'+title,title,field:'计算机科学',tags:['水文地质']})
 const id=selected(p)
 assert.match(id,good,title+' → '+id)
 assert.equal(selected({...p,zh:'题名'}),id)
}
// The same title with different DOI and supporting metadata should not be
// assigned the same broad topic from the user's selected subscription.
for(const [i,[meta,pattern]] of [
 [{tags:['海水入侵']},/^@intrusion$/],
 [{keywords:['traffic sign detection']},/^@sign$/],
 [{tags:['Haptics']},/^tech017$/],
 [{zh:'手写数字识别'},/^@digits$/],
 [{zh:'手写数字识别',machine:true},/^@tag$/],
 [{field:'水文地质',tags:['水文地质']},/^@tag$/],
 [{keywords:['Robotics'],abstract:'Restoring medieval tapestries.'},/^@tag$/]
].entries()){
 assert.match(selected({doi:'10.1001/'+i,title:'An evaluation',...meta}),pattern)
}
const untrusted={title:'Unknown',tags:['</text><script>']}
assert.equal(selected(untrusted),'@tag')
assert(XysCovers.art(untrusted).includes('&#60;script&#62;'))
// Never fill a quota with unrelated stock photos. When several equally good
// illustrations do exist, rotate them; a unique subject can reuse a diagram.
for(const [title,count] of [['机器学习',5],['岩溶水',8],['机器人',10],['GPU',4],['地面沉降',2]]){
 const choose=XysCovers.create(photos)
 const ids=Array.from({length:48},(_,i)=>selected({title,doi:'10.1002/'+i,tags:[title]},choose))
 assert(new Set(ids).size>=count,title+' '+ids)
 assert(ids.every((id,i)=>i===0||id!==ids[i-1]),title+' '+ids)
}
const diagrams=new Set()
for(let i=0;i<24;i++){
 const p={title:'Sea-water intrusion',doi:'10.1003/'+i,tags:['机器学习']}
 assert.equal(selected(p),'@intrusion')
 diagrams.add(XysCovers.art(p))
}
assert(diagrams.size>10)
// Simulate appending more results, including a rerender of the previous
// cards. Reading a paper or receiving its translation must not reshuffle it.
for(const [title,n] of [
 ['Time series forecasting with Transformers',8],['Transformer architecture',8],
 ['大语言模型',12],['3D Reconstruction',6],['Groundwater level monitoring',9],
 ['Groundwater quality index',6],['Retrieval-augmented generation',8],
 ['GPU scheduling',9],['Speech synthesis',6]
]){
 const choose=XysCovers.create(photos),seen=[],papers=[]
 for(let batch=0;batch<4;batch++){
  for(let i=0;i<11;i++){
   const p=XysKeywords.enrich({title,doi:'10.1004/'+papers.length,tags:[]})
   const id=selected(p,choose)
   assert(!seen.slice(-5).includes(id),title+' repeated '+id+' after '+seen.slice(-5))
   papers.push(p)
   seen.push(id)
  }
  papers.forEach((p,i)=>assert.equal(selected({...p,zh:'翻译完成',machine:true},choose),seen[i]))
 }
 assert(new Set(seen).size>=n,title+' '+seen)
}
console.log('PASS',hashes.size,'attributed photos, bilingual topics, evidence priority, stable diagrams, safe fallback and cross-batch rotation')
