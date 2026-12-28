'use strict';
const assert = require('node:assert/strict');
global.window={};
require('../app/recommend.js');
const {mix,profile,rank}=window.XysRec;
const date=days=>new Date(Date.now()-days*86400000).toISOString().slice(0,10);
const mk=(n,days=1,tag='标签'+n,extra={})=>Object.freeze({doi:'10.1234/q'+n,title:'Topic '+n,date:date(days),tags:[tag],field:'学科'+n%3,journal:'Journal '+n%7,cited:0,...extra});
const enjoyed=mk(1000,200,'视觉'),
 state={saved:[enjoyed.doi]};
const candidates=Object.freeze(Array.from({length:8},(_,i)=>mk(i))
 .concat(Array.from({length:6},(_,i)=>mk(10+i,120,'视觉')),
 Array.from({length:3},(_,i)=>mk(20+i,300+i,'基础理论',{cited:215+i})),
 Array.from({length:2},(_,i)=>mk(30+i,200,'机器学习',{field:'水文地质'})),
 [mk(40,600,'科学史')]));
const all=[...candidates,enjoyed];
const a=mix(candidates,all,state,{limit:20,seed:1});
const counts={};
for(const [doi,r] of a.reasons){counts[r.kind]=(counts[r.kind]||0)+1; assert.ok(r.detail&&r.label&&doi);}
console.log('mix',counts);
assert.deepEqual(counts,{fresh:8,personal:6,classic:3,cross:2,explore:1});
assert(a.items.every(p=>candidates.includes(p)&&a.reasons.get(p.doi)));
assert.deepEqual(mix(candidates,all,state,{limit:20,seed:1}).items,a.items);
assert.notDeepEqual(mix(candidates,all,state,{limit:20,seed:2}).items,a.items);
const b=mk(11,1,'人工智能'),c=mk(12,1,'地理'),orig=mk(98,90,'人工智能'),pair=[c,b],lib=[...pair,orig];
for(const feedback of [{likes:[orig.doi]},{saved:[orig.doi]},{history:[orig.doi]},{events:[{doi:orig.doi,type:'read',at:Date.now(),seconds:47}]},{events:[{doi:orig.doi,type:'view',at:Date.now()}]}]){
 const liked=mix(pair,lib,feedback);
 assert.equal(liked.items[0],b);
 const off=mix(pair,lib,{...feedback,personalize:false});
 assert.deepEqual(off,mix(pair,lib,{personalize:false}));
 assert.deepEqual(profile({...feedback,personalize:false},lib),[]);
}
assert.equal(mix(pair,lib,{hidden:[orig.doi]}).items[0],c);
assert.equal(mix(pair,lib,{hidden:[c.doi],personalize:false}).items[0],b);
assert.equal(mix(pair,lib,{journals:[b.journal]}).items[0],b);
assert.equal(mix(pair,lib,{following:['人工智能']}).items[0],b);
assert.deepEqual(mix([b,c,b,{...b,doi:b.doi.toUpperCase()},{...c,doi:'https://doi.org/'+c.doi}],lib,{}, {previous:[b]}).items,[c]);
assert.deepEqual(mix(pair,lib,{}, {limit:0}).items,[]);
const wrong=mk(500,750,'艺术',{lanes:['classic','cross'],cited:1,tags:['大语言模型','机器人'],field:'计算机科学'});
assert.equal(mix([wrong],[],{}).reasons.get(wrong.doi).kind,'explore');
console.log('PASS');