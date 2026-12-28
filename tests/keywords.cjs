// node work/tests/keywords.cjs
// No live requests. Optional local OpenAlex samples are read without rewriting them.
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const assert = require('node:assert/strict')
const file = name => path.resolve(__dirname, '..', name)
const script = name => fs.readFileSync(file('app/' + name + '.js'), 'utf8')
const plain = x => JSON.parse(JSON.stringify(x))
function load(scripts, fetch) {
  const w = {}
  const ctx = vm.createContext({window:w, fetch, AbortController, URL, URLSearchParams, setTimeout, clearTimeout})
  for (const name of scripts) vm.runInContext(script(name), ctx, {filename:name+'.js'})
  return w
}
const record = {
  title:'Large language models for groundwater recharge', doi:'10.1234/gw',
  publication_date:'2020-01-01', primary_location:{source:{display_name:'Groundwater'}},
  primary_topic:{subfield:{display_name:'Water Science and Technology'}},
  abstract_inverted_index:{Random:[0], forest:[1]},
  keywords:[{display_name:'random forest', score:0.88}, {display_name:'Random Forest'},
    {display_name:'N/A'}, 'survey', null, {}, 'https://example.com/ignore']
}
const calls = []
const {XysNet:net,XysKeywords:k} = load(['keywords','network'], async address => {
  const u = new URL(address)
  calls.push(u)
  if(u.hostname==='api.openalex.org' && calls.length>1) throw new Error('offline')
  const data = u.hostname==='api.openalex.org' ? {results:[record]} : {message:{items:[{
    DOI:'10.1234/test', title:['Solar cells with novel interfaces'],
    subject:['perovskite','interface engineering'], type:'journal-article',
    published:{'date-parts':[[2022,5,19]]}
  }]}}
  return {ok:true,text:async()=>JSON.stringify(data)}
})
function check(p) {
  assert.equal(k.enrich(p),p)
  assert(p.tags.length>=2 && p.tags.length<=4,JSON.stringify([p.title,p.tags]))
  assert.equal(new Set(p.tags).size,p.tags.length)
  assert(!p.tags.includes('地下水') || !p.tags.includes('地下水质'))
  assert(!p.tags.some(t=>/^(?:survey|development|problems?|characteristics|concern|framework)$/i.test(t)))
  const original = JSON.stringify(p)
  const sources = p.tags.map(t=>k.source(p,t))
  assert(sources.every(Boolean))
  k.enrich(p)
  assert.equal(JSON.stringify(p),original)
  assert.equal(JSON.stringify(p.tags.map(t=>k.source(p,t))),JSON.stringify(sources))
  return p
}
async function main(){
  const legacy = load(['network']).XysNet.normalize(record)
  assert(legacy.tags.includes('地下水补给'))
  assert(!legacy.categories)
  const simple = load(['keywords']).XysKeywords.enrich({title:'海水入侵与滨海含水层水质'})
  assert(simple.tags.includes('海水入侵'))

  const [p] = await net.search('10.1234/gw')
  assert(calls[0].searchParams.get('select').split(',').includes('keywords'))
  check(p)
  assert.deepEqual(plain(p.keywords),['random forest'])
  assert.deepEqual(plain(p.categories),plain(legacy.tags))
  assert.equal(k.source(p,'大语言模型'),'从题名提取')
  assert.equal(k.source(p,'地下水补给'),'从题名提取')
  assert.equal(k.source(p,'随机森林'),'数据库关键词')
  assert.equal(k.source(p,'无关词'),'')
  const [cr] = await net.search('10.1234/test')
  assert.equal(calls[2].hostname,'api.crossref.org')
  assert(calls[2].searchParams.get('select').split(',').includes('subject'))
  check(cr)
  assert(cr.tags.includes('太阳能电池') && cr.tags.includes('钙钛矿'))

  const old = check({title:'Survey of knowledge graphs',tags:[['数据科学'],'数据科学'],
    channels:['地下水补给','火山监测']})
  assert.deepEqual(plain(old.categories),['数据科学'])
  assert.equal(k.source(old,'数据科学'),'学科分类')
  assert(!old.channels.some(c=>old.tags.includes(c)))
  const summary = check({title:'Groundwater quality',abstract:'An assessment of nitrate contamination using random forests.'})
  assert.equal(k.source(summary,'硝酸盐污染'),'从摘要提取')
  const chinese = check({title:'基于深度学习的地下水水位预测',tags:['遥感与AI']})
  assert(chinese.tags.includes('地下水位')&&chinese.tags.includes('深度学习'))
  const field = check({title:'秦汉简牍中的边疆治理与交通网络',field:'历史地理',channels:['火星探测']})
  assert(!field.tags.includes('火星探测'))
  const aliases=check({title:'Groundwater quality and water quality in a coastal aquifer',
    keywords:['ground water','water quality','Groundwater quality','groundwater','salinity']})
  assert(aliases.tags.includes('地下水质') && !aliases.tags.includes('水质'))
  const duplicates = check({title:'Retrieval-augmented generation for large language models (LLMs)',
    keywords:['RAG','large language model','LLM','LLMs','language model']})
  assert.deepEqual(plain(duplicates.tags).sort(),['大语言模型','检索增强生成'].sort())
  const extra=[['groundwater sustainability','地下水可持续利用'],['hydrological extremes','极端水文事件'],
    ['water stress','水资源压力'],['recursive algorithm','递归算法'],['well-definedness','良定义性'],
    ['overfitting','过拟合'],['vertical distribution','垂向分布'],['spatial cross-validation','空间交叉验证'],
    ['aquifer resilience','含水层韧性']]
  for(const [en,zh] of extra) {
    assert(k.enrich({title:en}).tags.includes(zh),en)
    assert(net.translate(zh)!==zh,zh)
  }
  assert.equal(net.translate('地下水补给'),'groundwater recharge')
  assert.equal(net.translate('10.1234/gw'),'10.1234/gw')
  const counts=[0,0,0,0,0]
  for(const sample of ['live/results','papers/curated','papers/extra','papers/initial','papers/second','papers/third','papers/land']){
    const f=file(sample+'.json')
    if(!fs.existsSync(f))continue
    const data=JSON.parse(fs.readFileSync(f,'utf8'))
    const papers=data.results?data.results.map(net.normalize).filter(Boolean):data
    for(const paper of papers)counts[check(paper).tags.length]++
    console.log('PASS',sample,papers.length)
  }
  console.log('PASS keyword provenance, legacy records, OpenAlex, Crossref, source matching, idempotence',counts)
}
main().catch(e=>{console.error(e);process.exitCode=1})
