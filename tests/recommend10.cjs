// Offline tests. The browser API is unchanged. Inspect the numerical routines
// on an isolated copy to avoid publishing internal model state to the UI.
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm')
const source=fs.readFileSync(path.resolve(__dirname,'../app/recommend.js'),'utf8')
const window={},clock={now:()=>Date.parse('2026-12-28T12:00:00Z')}
const clockDate=class extends Date {static now(){return clock.now()}}
vm.runInNewContext(source.replace('window.XysRec =','window.math = {bm25Weight,linUCB}; window.XysRec ='),{window,Date:clockDate})
const {mix}=window.XysRec,{bm25Weight,linUCB}=window.math
const close=(actual,expected)=>assert(Math.abs(actual-expected)<1e-10,actual+' != '+expected)

// Matches the transform in implicit.BM25Recommender, K1=1.2 and B=.75.
close(bm25Weight(4,7,5,20,2),4*2.2*Math.log(20/3)/(1.2*(.25+.75*7/5)+4))
const datum=(t,reward)=>({topics:[t],vector:[],journal:'',reward})
const pos=datum('A',4),neg=datum('B',-8)
const predict=linUCB([pos,neg])
const v=.78*.78
close(predict(datum('A')).mean,v/(1+v))
close(predict(datum('A')).uncertainty,Math.sqrt(v/(1+v)))
close(predict(datum('B')).mean,-2*v/(1+2*v))
assert(predict(datum('C')).uncertainty>predict(datum('A')).uncertainty)
close(predict(pos).mean,0)
close(predict(pos).uncertainty,.78)
close(predict(neg).mean,0)

// Correlated features. Compare leave-one-out against fitting without that
// sample. Refit on new descriptors, as the browser does for each page.
const seed=(topics,reward)=>({topics,vector:[['aquifer',1]],journal:'Groundwater',reward})
const left=seed(['karst','recharge'],6),right=seed(['recharge','well'],-5)
const both=linUCB([left,right])
const ref=linUCB([seed(['recharge','well'],-5)])(seed(['karst','recharge']))
close(both(left).mean,ref.mean)
close(both(left).uncertainty,ref.uncertainty)

const paper=(n,title,extra={})=>({doi:'10.4000/'+n,title,tags:[],journal:'J'+n,field:'Earth',date:'2025-04-08',...extra})
const orig=paper(0,'Hydrochemistry of alpine karst groundwater springs',{tags:['地下水']})
const like=paper(1,'Alpine karst springs transport and hydrochemistry',{tags:['裂隙']})
const other=paper(2,'Aquaculture ponds and offshore erosion',{tags:['浅海']})
const saved={saved:[orig.doi]}
const pair=(a,b,s=saved,extra={})=>mix([a,b],[orig,a,b],s,{limit:2,...extra})
const result=pair(other,like)
assert.equal(result.items[0],like)
assert.match(result.reasons.get(like.doi).detail,/收藏.*alpine karst/)
assert.equal(pair(like,other,{hidden:[orig.doi]}).items[0],other)
assert.equal(pair(like,other,{personalize:false,...saved}).reasons.get(like.doi).kind,'explore')
assert(!mix([orig],[orig],saved).reasons.get(orig.doi).detail.includes('收藏'))
const chinese=paper(3,'喀斯特泉域的水化学特征')
const similar=paper(4,'喀斯特泉域径流的水化学与示踪')
assert.equal(mix([other,similar],[chinese],{likes:[chinese.doi]}).items[0],similar)

// A new abstract or edited original keywords invalidate a cached vocabulary.
const changed=paper(5,'Seismic hazards')
assert.equal(pair(other,changed).reasons.get(changed.doi).kind,'explore')
changed.abstract='Monitoring hydrochemistry at alpine karst springs.'
assert.equal(pair(other,changed).reasons.get(changed.doi).kind,'personal')
changed.abstract=''
assert.equal(pair(other,changed).reasons.get(changed.doi).kind,'explore')
changed.keywords=['karst springs','hydrochemistry']
assert.equal(pair(other,changed).reasons.get(changed.doi).kind,'personal')

// Different DOIs and different tags, but effectively the same title.
// The previous page must still influence MMR with personalisation off.
const clone=paper(6,orig.title)
const fresh=paper(7,'Life cycle analysis of offshore wind turbines')
assert.equal(pair(clone,fresh,{personalize:false},{previous:[orig]}).items[0],fresh)
const clone2=paper(8,orig.title,{pdf:'https://example.org/article.pdf'})
const group=mix([clone,clone2,fresh],[],{}, {limit:3})
assert.equal(group.items[0],clone2)
assert.equal(group.items[1],fresh)

// Source-aware PDF preference is independent of behavioural personalisation.
const pdf=paper(9,'Rainfall',{oa:'https://example.org/public',pdfs:['https://example.org/a.pdf']})
const text=paper(10,'Wind')
let resolved=0
window.XysNet={pdfHref:p=>{resolved++;return p.pdfs?.[0]||''}}
pair(text,pdf,{})
const coldCount=resolved
pair(text,pdf,{})
assert.equal(resolved,coldCount)
pdf.pdfs[0]='https://example.org/b.pdf'
pair(text,pdf,{})
assert.equal(resolved,coldCount+1)
for(const personalize of [true,false])for(let seed=0;seed<=20;seed++){
 assert.equal(pair(text,pdf,{personalize},{seed}).items[0],pdf)
 const a=pair(text,pdf,{preferPdf:false,personalize},{seed}).items[0]
 const b=pair(text,{...pdf,pdfs:[],oa:''},{personalize},{seed}).items[0]
 assert.equal(a.doi,b.doi)
}
assert.equal(pair(like,pdf,{...saved}).items[0],like)
console.log('PASS · BM25, LinUCB, leave-one-out, content neighbours, reversible feedback, MMR, PDF preference')
