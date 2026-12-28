'use strict';
const assert=require('node:assert/strict');
global.window={};
require('../app/recommend.js');
const {rank,profile,mix}=window.XysRec;
const now=Date.parse('2026-11-19T12:00:00Z'),day=86400000,clock=Date.now;
Date.now=()=>now;
const date=days=>new Date(now-days*day).toISOString().slice(0,10);
const mk=(id,tags,extra={})=>Object.freeze({
  doi:'10.1000/'+id,tags:Object.freeze(tags),title:'Test '+id,date:date(300),
  field:'计算机科学',categories:['机器学习'],channels:['水文地质'],journal:'J'+id,cited:0,...extra
});
const a='图像分割',b='病灶检测',c='特征融合',d='少样本学习';
const origin=mk('a',[a,b,c,d]),other=mk('b',[a,'病理切片']);
const one=mk('one',[a,'插值']),two=mk('two',['外部验证',b,'边界损失',a]);
const none=mk('none',['带宽分配','链路预测']);
const saved={saved:['https://doi.org/10.1000/A']};
const values=(s,lib=[origin])=>Object.fromEntries(profile(s,lib).map(r=>[r.tag,r.score]));
const event=(type,seconds=0,days=0)=>({doi:'DOI:10.1000/A',type,seconds,at:now-days*day});
const feed=(pool,state=saved,lib=[origin],opts={})=>mix(pool,lib,state,opts);
const why=(p,state=saved,lib=[origin])=>feed([p],state,lib).reasons.get(p.doi);
const fields=Object.freeze([a,b,c,d]);
try{
  // One DOI has a fixed budget. Position and multiplicity cannot amplify it.
  assert.deepEqual(values(saved),Object.fromEntries(fields.map(t=>[t,1.5])));
  assert.deepEqual(values(saved,[mk('a',[d,c,b,a,' '+a+' ',a,'计算机科学'])]),values(saved));
  assert.deepEqual(values(saved,[origin,mk('A',[a])]),values(saved));
  assert.deepEqual(values({likes:[origin.doi]}),Object.fromEntries(fields.map(t=>[t,1])));
  assert.equal(values({...saved,likes:[origin.doi]})[a],2.5);
  assert.deepEqual(values({...saved,hidden:[origin.doi]}),{});
  assert.deepEqual(values({events:[event('save'),event('like')]}),{});
  assert.deepEqual(values({events:[event('view'),event('read',9)],history:[origin.doi]}),{});
  assert.deepEqual(values({events:[event('read',90,31)],history:[origin.doi]}),{});
  assert.equal(values({events:[event('view'),event('read',45,7)]})[c],.375);
  assert.equal(values({events:[event('read',45),event('read',1000)]})[b],1.125);
  assert.equal(values({...saved,likes:[origin.doi],events:[event('read',90)]})[d],3);
  assert.deepEqual(values({following:['医学影像'],interests:['医学影像']}),{});
  assert.deepEqual(values({...saved},[mk('a',['计算机科学'])]),{});

  // Overlap is measured against other papers, never the candidate itself.
  assert.equal(why(origin).kind,'explore');
  assert.equal(why(origin,{...saved,likes:[other.doi]},[origin,other]).label,'兴趣相近');
  assert.ok(why(origin,{...saved,likes:[other.doi]},[origin,other]).detail.includes('喜欢'));
  const mixed=feed([one,two,none]);
  assert.equal(mixed.items[0],two);
  const explanation=mixed.reasons.get(two.doi).detail;
  assert.ok(explanation.includes(a)&&explanation.includes(b));
  assert.ok(!explanation.includes(c)&&!explanation.includes('机器学习'));
  assert.equal(why(none).kind,'explore');
  assert.equal(why(none,{following:['机器学习']}).label,'订阅主题');
  assert.equal(why(none,{following:['水文地质']}).detail,'来自订阅主题「水文地质」的检索结果。');
  for(let seed=1;seed<=12;seed++){
    const twoFirst=feed([one,two,none],saved,[origin],{seed});
    assert.equal(twoFirst.items[0],two);
  }
  const hidden={hidden:[origin.doi]};
  assert.equal(feed([one,two,none],hidden).items[0],none);
  const subscribed=mk('subscribed',[a],{channels:['定制主题']});
  assert.equal(feed([subscribed,none],{...hidden,following:['定制主题']}).items[0],none);
  const cancelled={likes:[origin.doi],hidden:[other.doi]};
  assert.equal(why(one,cancelled,[origin,other]).kind,'explore');
  assert.equal(values(cancelled,[origin,other])[a],undefined);
  const duplicates=[one,two,none,origin,{...one,doi:one.doi.toUpperCase()}];
  assert.deepEqual(feed(duplicates,hidden,[origin],{previous:[two]}).items,[none,one]);

  // Turning personalization off preserves subscriptions and exact hiding only.
  const off={personalize:false,following:['机器学习'],hidden:[origin.doi]};
  const noisy={...off,history:[two.doi],events:[event('read',60)],saved:[one.doi],likes:[two.doi],
    interests:[a,b,c],journals:[none.journal]};
  assert.deepEqual(profile(noisy,duplicates),[]);
  assert.deepEqual(feed(duplicates,noisy),feed(duplicates,off));
  assert.deepEqual(rank(duplicates,noisy),rank(duplicates,off));
  assert.deepEqual(feed([one,two,none],off),feed([one,two,none],{...off,hidden:[]}));
  assert.ok(!feed(duplicates,noisy).items.includes(origin));
  assert.ok([...feed(duplicates,noisy).reasons.values()].every(r=>r.kind!=='personal'));

  // A source lane, retrieval channel or vague method alone does not prove
  // interdisciplinary content. A concrete title or pair of domains can.
  const noise={lanes:['cross'],channels:['水文地质','医学'],categories:['海水入侵','医学影像']};
  assert.equal(why(mk('bad',['机器学习','数值模拟'],noise),{}).kind,'explore');
  assert.equal(why(mk('bad',['机器人','计算机视觉'],noise),{}).kind,'explore');
  assert.equal(why(mk('bad',['神经网络','脑皮层'],{field:'医学',title:'Biological neural networks in the cortex'}),{}).kind,'explore');
  assert.equal(why(mk('ok',['含水层','机器学习'],noise),{}).kind,'cross');
  assert.equal(why(mk('ok',['集成模型'],{title:'Groundwater estimation with random forests'}),{}).kind,'cross');
  assert.equal(why(mk('ok',['医学影像','卷积神经网络'],{field:'医学'}),{}).kind,'cross');

  // Repeated secondary tags must count across the previous page boundary.
  const prev=mk('last',['其他方向',a],{field:'生物学'});
  const adjacent=mk('near',['不同主词',a]),alternative=mk('alt',['聚类','分词']);
  assert.equal(feed([adjacent,alternative],{},[],{previous:[prev]}).items[0],alternative);
  // Excess labels without evidence carry no extra score.
  const padded={...one,tags:[a,'填充词一','填充词二','填充词三']};
  assert.deepEqual(feed([two,padded,none]).items.map(p=>p.doi),mixed.items.map(p=>p.doi));
  const cold=Array.from({length:32},(_,i)=>mk('c'+i,['主题'+i,'公共标签'],{date:date(5),field:'领域'+i%4}));
  const batch1=feed(cold,{},[],{limit:20}),batch2=feed(cold,{},[],{limit:20,previous:batch1.items});
  assert.equal(new Set([...batch1.items,...batch2.items].map(p=>p.doi)).size,32);
  assert.equal(new Set(batch1.items.slice(0,4).map(p=>p.field)).size,4);
  assert.equal(batch1.items.length,20);
  console.log('PASS rec6',explanation,'page sizes',batch1.items.length,batch2.items.length);
} finally {
  Date.now=clock;
}
