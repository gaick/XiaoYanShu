/*
 * 小研书 · Local paper recommendations
 * Adapted from duanju9/XiaoGitPlus, based on bigww41/xiaogit.
 * https://github.com/duanju9/XiaoGitPlus/tree/3a0d45ad2eec6439b8aab08e8dd5279923bf0f42
 * Details: NOTICE-XiaoGitPlus.txt and LICENSE-XiaoGitPlus.txt.
 *
 * MIT License
 * 
 * Copyright (c) 2026 bigww41
 * 
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
 * associated documentation files (the "Software"), to deal in the Software without restriction, including
 * without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the
 * following conditions:
 * 
 * The above copyright notice and this permission notice shall be included in all copies or substantial
 * portions of the Software.
 * 
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT
 * LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO
 * EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
 * IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE
 * USE OR OTHER DEALINGS IN THE SOFTWARE.
 */
(() => {
  "use strict";

  const list = x => Array.isArray(x) ? x : [];
  const unique = x => [...new Set(list(x).map(t => typeof t === "string" ? t.trim() : "").filter(Boolean))];
  const key = value => typeof value === "string" ? value.trim().toLowerCase() : "";
  const canon = value => key(value).replace(/^(?:https?:\/\/(?:dx\.)?doi.org\/|doi:\s*)/,"");
  const ids = a => new Set(list(a).map(canon).filter(Boolean));
  const facets = x => x.topics;
  const day = 86400000;
  const bump = (m,k,n=1) => { if(k)m.set(k,(m.get(k)||0)+n); };
  const compareTag = new Intl.Collator("zh-CN").compare;
  // Channels describe how the paper was fetched. The top-level field and
  // legacy categories are useful filters, but not inferred user interests.
  const broad = new Set(("综合学科 农业与生物科学 艺术与人文 生物化学、遗传学与分子生物学 商业、管理与会计 "+
    "化学工程 化学 计算机科学 决策科学 地球与行星科学 经济、计量经济与金融 能源 工程学 环境科学 免疫学与微生物学 "+
    "材料科学 数学 医学 神经科学 护理学 药理学、毒理学与药剂学 物理与天文学 心理学 社会科学 兽医学 牙医学 健康科学 水文地质 其他 未分类").split(" "));
  const keywords = p => unique(p?.tags).filter(t=>t!==p.field&&!broad.has(t));

  // An up-to-date save/like list takes precedence over old event logs. This
  // makes unliking or restoring a paper immediately reversible.
  function signals(state, papers) {
    const on = state?.personalize !== false;
    const s = on ? state || {} : {};
    const now = Date.now(), db = new Map(), frequency = new Map();
    for (const paper of list(papers)) {
      const id = canon(paper?.doi);
      if (!id || db.has(id)) continue;
      const topics = keywords(paper);
      for (const tag of topics) bump(frequency,tag);
      db.set(id, {
        id, paper, topics, share: 0,
        stars: Math.min(10000, Math.max(0, Number(paper.cited) || 0)),
        journal: key(paper.journal)
      });
    }
    const saved = ids(s.saved), likes = ids(s.likes), hidden = ids(state?.hidden);
    const history = ids(s.history), recent = new Map(), opens = [];
    const recorded = new Set(), viewed = new Map(), timed = new Set();
    const rows = list(s.events)
      .filter(e => e && Number.isFinite(e.at) && e.at > 0 && e.at <= now && (e.type==="view"||e.type==="read"))
      .sort((a, b) => b.at - a.at)
      .slice(0, 500);
    for (const event of rows) {
      const id = canon(event.doi);
      if (!db.has(id) || hidden.has(id)) continue;
      recorded.add(id);
      const age = now - event.at;
      if (age > 30*day) continue;
      const decay = 2 ** (-age / (7*day));
      if(event.type==="view"){
        opens.push(id);
        if(!viewed.has(id)) viewed.set(id,.35*decay);
      } else {
        const seconds=Number(event.seconds);
        if(!Number.isFinite(seconds)) continue;
        timed.add(id);
        if(seconds>=10) recent.set(id,Math.min(4.5,(recent.get(id)||0)+Math.min(3,seconds/15)*decay));
      }
    }
    // A view and its measured reading time refer to the same visit. A
    // brief timed skim is not an endorsement. Keep a small fallback for
    // older installs where the history has no time-stamped events at all.
    for(const [id,v] of viewed) if(!timed.has(id)) recent.set(id,v);
    for(const id of history) if(!recorded.has(id)&&!hidden.has(id)) recent.set(id,.2);

    // Adapted from interestEvidence in public/app.js. Each paper has one
    // vote budget, divided equally across its distinct keywords. Keep the
    // best TWO sources so excluding the candidate's own DOI is constant time.
    const weights = new Map(), evidence = new Map();
    const subscriptions = new Set(unique(s.following));
    for(const t of unique(s.interests)) if(!subscriptions.has(t)&&!broad.has(t)) bump(weights,t,9);
    if(on) for (const [id, x] of db) {
      const n = hidden.has(id) ? -5 : Math.min(12,
        (saved.has(id) ? 6 : 0) + (likes.has(id) ? 4 : 0) + (recent.get(id) || 0));
      if (!n) continue;
      x.reward=n;
      const source=x.source=saved.has(id)?"收藏":likes.has(id)?"喜欢":timed.has(id)?"阅读":"浏览";
      if(!x.topics.length)continue;
      x.share=n/x.topics.length;
      for(const t of x.topics) {
        bump(weights,t,x.share);
        if(n<=0) continue;
        const top=evidence.get(t)||[];
        top.push({id,source,share:x.share});
        top.sort((a,b)=>b.share-a.share);
        evidence.set(t,top.slice(0,2));
      }
    }
    return {db,hidden,saved,likes,history,opens,weights,recent,now,evidence,frequency};
  }

  // Subtract this paper before scoring it. A second corroborating keyword
  // contributes 70%, and more keywords cannot inflate the affinity further.
  function similarity(x,model) {
    const positive=[],negative=[];
    for(const tag of x.topics){
      const net=(model.weights.get(tag)||0)-x.share;
      if(Math.abs(net)<1e-9)continue;
      const rarity=1-.65*(model.frequency.get(tag)||0)/model.db.size;
      const value=rarity*Math.tanh(Math.abs(net)/3);
      const other=model.evidence.get(tag)?.find(e=>e.id!==x.id);
      (net>0?positive:negative).push({tag,value,other});
    }
    const top=xs=>xs.sort((a,b)=>b.value-a.value||compareTag(a.tag,b.tag));
    const sum=xs=>(xs[0]?.value||0)+.7*(xs[1]?.value||0);
    const affinity=25*sum(top(positive))-30*sum(top(negative));
    return {affinity,matches:positive.filter(t=>t.other).slice(0,2)};
  }

  function profile(state, papers) {
    return [...signals(state, papers).weights]
      .filter(([, score]) => score > 1e-9)
      .sort((a, b) => b[1] - a[1] || compareTag(a[0],b[0]))
      .map(([tag, score]) => ({tag, score}));
  }

  // Verbatim from XiaoGitPlus public/app.js at the commit above.
// Self-contained scorer shared by the feed and the downloadable module.
function sortProjects(
  items,
  {
    weights,
    interests,
    round = 0,
    history = [],
    follow = [],
    opens = [],
    hide = [],
    adjust = () => 0,
  },
) {
  const p = new Map(interests),
    [interest, popularity, discovery] = weights;
  const seen = new Set(history.slice(0, 50));
  const opened = new Map();
  for (const id of opens) opened.set(id, (opened.get(id) || 0) + 1);
  const score = (x) => {
    const tags = facets(x),
      matches = tags.map((t) => p.get(t) || 0);
    const affinity =
      matches.reduce((s, n) => s + Math.tanh(n / 6), 0) /
      Math.sqrt(matches.filter(Boolean).length || 1);
    const fresh = matches.every((n) => n <= 0) && !seen.has(x.id);
    const tie =
      Array.from(x.id).reduce(
        (v, c) => Math.imul(v ^ c.charCodeAt(0), 16777619),
        round,
      ) >>> 0;
    return (
      adjust(x) +
      interest * affinity +
      (popularity * Math.log10(1 + (x.stars || 0))) / 6 +
      discovery * (fresh ? 0.35 : 0) +
      (round ? (tie / 4294967296) * (15 + discovery) : 0) +
      (follow.includes(x.id.split("/")[0]) ? 18 : 0) -
      (seen.has(x.id) ? 40 : 0) -
      Math.min(25, 5 * (opened.get(x.id) || 0))
    );
  };
  return items
    .filter((x) => !hide.includes(x.id))
    .map((x) => [x, score(x)])
    .sort((a, b) => b[1] - a[1])
    .map(([x]) => x);
}
  // Adapted from public/discovery.js order(). Prefer a nearby alternative
  // when the same journal or main subject has just appeared. The strongest
  // candidate stays first and each DOI appears at most once.
  function order(items) {
    const out = items.slice();
    const lastJournal = new Map(), lastTopic = new Map();
    for (let i = 0; i < out.length; i++) {
      let pick = i, best = Infinity;
      for (let j = i; j < out.length && j <= i + 6; j++) {
        const x = out[j], topic = x.topics[0];
        const journalGap = i - (lastJournal.get(x.journal) ?? -Infinity);
        const topicGap = i - (lastTopic.get(topic) ?? -Infinity);
        const penalty = (journalGap === 1 ? 4 : journalGap === 2 ? 1 : 0)
          + (topicGap === 1 ? 5 : topicGap === 2 ? 2 : 0)
          + 0.45 * (j - i);
        if (penalty < best) { pick = j; best = penalty; }
        if (best === 0) break;
      }
      const chosen = out[pick];
      if (pick !== i) {
        out.copyWithin(i + 1, i, pick);
        out[i] = chosen;
      }
      if (chosen.journal) lastJournal.set(chosen.journal, i);
      if (chosen.topics[0]) lastTopic.set(chosen.topics[0], i);
    }
    return out;
  }


  // Item-to-item recommendations. See LICENSE-implicit.txt and
  // https://github.com/benfred/implicit/blob/v0.7.2/implicit/nearest_neighbours.py
  // The BM25 transform below is a JS port of bm25_weight with the constants
  // from BM25Recommender, Copyright (c) 2016 Ben Frederickson (MIT).
  // Here rows are papers and columns are terms from public metadata.
  const stop=new Set(("this that these those with among other effect effects from through can may based using used "+
    "were have was what some all which are how new different between where under results study studies test topic "+
    "data each into both article paper abstract case method methods analysis research model models approach "+
    "the and for but more than their our not its also are only been document via work about").split(" "));
  const bags=new WeakMap();
  function tokens(p){
    const title=key(p.title?.slice?.(0,640)),abstract=typeof p.abstract==="string"?p.abstract.slice(0,1300):"";
    const metadata=list(p.keywords).slice(0,10).filter(t=>typeof t==="string").join(" ").slice(0,650);
    const old=bags.get(p);
    if(old&&old.title===title&&old.abstract===abstract&&old.metadata===metadata)return old;
    const tf=new Map();
    let length=0;
    function add(term,weight){
      if(stop.has(term))return;
      bump(tf,term,weight);
      length+=weight;
    }
    function count(value,weight){
      for(const term of value.normalize("NFKC").toLowerCase().match(/[a-z][a-z0-9]{2,39}|[\u3400-\u9fff]{2,}/g)||[]){
        if(term.charCodeAt(0)<128)add(term,weight);
        else for(let i=1;i<term.length;i++)add(term.slice(i-1,i+1),weight);
      }
    }
    count(title,4);count(metadata,2);count(abstract,1);
    const result={title,abstract,metadata,tf,length};
    bags.set(p,result);
    return result;
  }
  function bm25Weight(tf,length,average,n,df){
    const k1=1.2,b=.75;
    const lengthNorm=(1-b)+b*length/average;
    const idf=Math.log(n)-Math.log1p(df);
    return tf*(k1+1)/(k1*lengthNorm+tf)*idf;
  }
  // The catalogue normally stays the same for several pages. The term
  // cache is invalidated by replacement, editing a title/keywords or filling
  // in an abstract. Only public document vectors are reused across calls.
  let catalogue=new WeakMap(),size=-1;
  function indexText(rows){
    let cached=size===rows.length;
    for(const x of rows){
      x.bag=tokens(x.paper);
      if(cached&&!catalogue.has(x.bag))cached=false;
    }
    if(cached){
      for(const x of rows)x.vector=catalogue.get(x.bag);
      return;
    }
    const df=new Map();
    let length=0;
    for(const x of rows){
      for(const term of x.bag.tf.keys())bump(df,term);
      length+=x.bag.length;
    }
    const average=length/rows.length||1;
    // Two empty pseudo-documents avoid a zero IDF in very small collections.
    const n=rows.length+(rows.length<8?2:0);
    size=rows.length;
    catalogue=new WeakMap();
    for(const x of rows){
      const terms=[];
      for(const [term,tf] of x.bag.tf){
        const w=bm25Weight(tf,x.bag.length,average,n,df.get(term));
        if(w>1e-8)terms.push([term,w]);
      }
      // Bound the cost per item. Normalisation prevents long abstracts from
      // defeating shorter title-only records by sheer number of words.
      terms.sort((a,b)=>b[1]-a[1]);
      terms.length=Math.min(terms.length,32);
      let norm=0;
      for(const row of terms)norm+=row[1]*row[1];
      norm=Math.sqrt(norm);
      for(const row of terms)row[1]/=norm;
      x.vector=terms;
      catalogue.set(x.bag,terms);
    }
  }

  // Interacted items are the only neighbours that can affect this user's
  // score. Invert just their sparse rows instead of an N x N similarity matrix.
  function itemKNN(samples){
    const postings=new Map();
    for(const x of samples)for(const [term,weight] of x.vector){
      if(!postings.has(term))postings.set(term,[]);
      postings.get(term).push([x,weight]);
    }
    return x=>{
      const overlaps=new Map();
      for(const [term,w] of x.vector){
        const hits=postings.get(term);
        if(!hits)continue;
        for(const [source,weight] of hits){
          if(x===source)continue;
          let hit=overlaps.get(source);
          if(!hit)overlaps.set(source,hit={source,score:0,terms:0});
          hit.score+=weight*w;
          hit.terms++;
        }
      }
      let norm=0,total=0,evidence,best=0;
      const nearest=[...overlaps.values()].sort((a,b)=>b.score-a.score).slice(0,20);
      for(const hit of nearest){
        const strength=hit.score*Math.tanh(hit.source.reward/4);
        total+=strength;
        norm+=hit.score;
        if(strength>best&&hit.terms>=2&&hit.score>=.12){evidence=hit.source;best=strength}
      }
      return {similarity:total/Math.max(1,norm),evidence:total>0?evidence:null};
    };
  }

  // A shared-parameter linear contextual bandit (LinUCB). Every document
  // is an arm with a content vector, so even a new DOI can be recommended.
  // The compact vocabulary is rebuilt from current feedback. No network,
  // persisted model or fabricated feedback for skipped cards.
  function linUCB(samples){
    const tags=new Map(),words=new Map(),journals=new Map();
    for(const x of samples){
      const w=Math.abs(x.reward);
      for(const t of x.topics)bump(tags,t,w/x.topics.length);
      for(const [t,v] of x.vector)bump(words,t,w*v);
      bump(journals,x.journal,w);
    }
    let d=0;
    function select(freq,count){
      return new Map([...freq].sort((a,b)=>b[1]-a[1]).slice(0,count).map(([t])=>[t,d++]));
    }
    const tagIds=select(tags,24),wordIds=select(words,36),journalIds=select(journals,4);
    // Sparse coordinates. Features with no training example still contribute
    // independent prior variance. Overflow terms are dropped, not hashed.
    function project(x){
      const index=[],values=[];
      let novel=0;
      function feature(dict,freq,t,w){
        const i=dict.get(t);
        if(i!==undefined){index.push(i);values.push(w)}
        else if(!freq.has(t))novel+=w*w;
      }
      const share=.78/Math.sqrt(x.topics.length||1);
      for(const t of x.topics)feature(tagIds,tags,t,share);
      for(const [t,v] of x.vector)feature(wordIds,words,t,.58*v);
      if(x.journal)feature(journalIds,journals,x.journal,.23);
      return {index,values,novel};
    }
    const inverse=new Float64Array(d*d),b=new Float64Array(d),product=new Float64Array(d);
    for(let i=0;i<d;i++)inverse[i*d+i]=1;
    // Update inverse(I + X'WX) with one weighted observation per DOI.
    // A sign is a target, feedback strength is its sample weight.
    for(const x of samples){
      const {index,values}=x.projection=project(x);
      const w=Math.abs(x.reward)/4;
      product.fill(0);
      for(let j=0;j<index.length;j++){
        const k=index[j],v=values[j];
        b[k]+=v*x.reward/4;
        for(let i=0;i<d;i++)product[i]+=v*inverse[k*d+i];
      }
      let denominator=1/w;
      for(let i=0;i<index.length;i++)denominator+=values[i]*product[index[i]];
      for(let i=0;i<d;i++)if(product[i]){
        const scale=product[i]/denominator;
        for(let j=0;j<d;j++)inverse[i*d+j]-=scale*product[j];
      }
    }
    const theta=new Float64Array(d);
    for(let i=0;i<d;i++)for(let j=0;j<d;j++)theta[i]+=inverse[i*d+j]*b[j];
    return x=>{
      const {index,values,novel}=x.projection||project(x);
      let mean=0,variance=novel;
      for(let i=0;i<index.length;i++){
        const row=index[i],v=values[i];
        mean+=v*theta[row];
        for(let j=0;j<index.length;j++)variance+=v*values[j]*inverse[row*d+index[j]];
      }
      if(x.reward){
        // Exact leave-one-out in this basis, for both mean and uncertainty.
        const leverage=variance*Math.abs(x.reward)/4;
        const denominator=Math.max(1e-9,1-leverage);
        mean=(mean-Math.sign(x.reward)*leverage)/denominator;
        variance/=denominator;
      }
      return {mean,uncertainty:Math.sqrt(Math.max(0,variance))};
    };
  }
  function train(model){
    const rows=[...model.db.values()];
    indexText(rows);
    const samples=rows.filter(x=>x.reward);
    if(!samples.length)return ()=>({gain:0,uncertainty:0});
    const neighbors=itemKNN(samples),predict=linUCB(samples);
    return x=>{
      const {similarity,evidence}=neighbors(x),{mean,uncertainty}=predict(x);
      return {gain:56*mean+34*similarity,uncertainty,evidence};
    };
  }

  // Incremental MMR. The maximum similarity among already shown papers
  // can only increase. Cache this maximum, not the whole pairwise matrix.
  function diversify(records,model){
    const index=new Map();
    for(const row of records){
      for(const [t,w] of model.db.get(row.id).vector){
        if(!index.has(t))index.set(t,[]);
        index.get(t).push(row,w);
      }
      row.overlap=0;row.temp=0;
    }
    return id=>{
      const touched=[];
      for(const [term,weight] of model.db.get(id)?.vector||[]){
        const hits=index.get(term);
        if(!hits)continue;
        for(let i=0;i<hits.length;i+=2){
          const row=hits[i];
          if(!row.temp)touched.push(row);
          row.temp+=hits[i+1]*weight;
        }
      }
      for(const row of touched){row.overlap=Math.max(row.overlap,row.temp);row.temp=0}
    };
  }
  // Rechecking every URL in a large catalogue on every scroll is costly.
  // Re-evaluate the local resolver when any of its inputs change.
  const availability=new WeakMap();
  function pdfBonus(p,state){
    if(state?.preferPdf===false||p.status==="closed")return 0;
    const resolver=window.XysNet?.pdfHref;
    if(!resolver)return p.pdf?17:p.oa?2:0;
    const {doi,pdf,oa,status}=p,other=list(p.pdfs).slice(0,5).join("\0");
    const old=availability.get(p);
    if(old&&old.resolver===resolver&&old.doi===doi&&old.pdf===pdf&&old.oa===oa&&old.status===status&&old.other===other)
      return old.bonus;
    const bonus=resolver(p)?17:oa?2:0;
    availability.set(p,{resolver,doi,pdf,oa,status,other,bonus});
    return bonus;
  }
  function similarPaper(evidence){
    const title=String(evidence.paper.title||"").replace(/\s+/g," ").trim();
    const ref=title?"《"+(title.length>90?title.slice(0,90)+"…":title)+"》":"另一篇论文";
    return "题名、关键词或摘要中的用词与你"+evidence.source+"过的"+ref+"相近。";
  }

  function rank(papers, state, seed = 0) {
    const model = signals(state, papers),predict=train(model);
    const round = Number.isSafeInteger(seed) && seed > 0 ? seed : 0;
    const pool = [...model.db.values()].filter(x => !model.hidden.has(x.id));
    // Give the original scorer a leave-one-out weight for acted-on papers.
    // Only internal descriptors are copied. Original titles and tags stay intact.
    const interests=new Map(model.weights);
    const input=pool.map(x=>!x.share?x:{...x,topics:x.topics.map(t=>{
      const alias=x.id+"\0"+t;
      interests.set(alias,(model.weights.get(t)||0)-x.share);
      return alias;
    })});
    const ranked = sortProjects(input, {
      weights: [82, 26, round ? 50 : 22],
      interests,
      round,
      history: [...model.history],
      opens: model.opens,
      adjust: x => {
        const p = x.paper;
        const published = Date.parse(p.date);
        const recency = Number.isFinite(published)
          ? 15 * 2 ** (-Math.max(0, Math.floor((model.now - published) / day)) / 90) : 0;
        // The feed favors readable cards and papers not yet acted on.
        const read = model.saved.has(x.id) || model.likes.has(x.id);
        const {gain,uncertainty}=predict(model.db.get(x.id));
        return recency + gain + 7*uncertainty + pdfBonus(p,state) + (p.abstract ? 3 : 0)
          - (read ? 18 : 0);
      }
    });
    return order(ranked.map(x=>model.db.get(x.id))).map(x => x.paper);
  }

  // Multiple tags from one discipline are not enough to claim a crossover.
  // A source-lane marker can raise priority, but is never proof by itself.
  const domains=[
    ["计算机科学","大语言模型 计算机视觉 自然语言处理 机器学习 机器人 软件工程 计算机系统 数据科学 人机交互 算法与理论 计算机网络 人工智能 深度学习 人工神经网络 卷积神经网络 图神经网络 强化学习 随机森林",/\b(?:machine learning|deep learning|artificial intelligence|(?:artificial|convolutional|recurrent|graph|deep) neural networks?|computer vision|LLMs?|large language models?|random forests?|XGBoost)\b|机器学习|深度学习|人工智能|大语言模型|(?:人工|卷积|图)神经网络|计算机视觉/i],
    ["水文地质","地下水 地下水补给 岩溶水 水文地球化学 地下水与地表水 地下水管理 水文地质勘查 含水层",/ground[ -]?water|aquifer|hydrogeolog|地下水|含水层/i],
    ["医学","医疗 临床医学 医学影像",/\b(?:medical imaging|clinical diagnosis|clinical trial|radiology|patient care)\b|医学影像|临床诊断/i],
    ["材料科学","材料学 材料工程",/\b(?:perovskites?|nanomaterials?|metamaterials?)\b|钙钛矿|纳米材料/i],
    ["能源","储能 光伏",/\b(?:solar cells?|photovoltaic|energy storage|battery materials)\b|太阳能电池|光伏/i],
    ["生物学","农业与生物科学 生物化学、遗传学与分子生物学",/\b(?:genomics|protein structure|genetics)\b|基因组学|蛋白质结构/i],
    ["心理学","认知心理学",/\b(?:psychology|psychological|cognitive development)\b|心理学/i],
    ["经济学","经济、计量经济与金融 金融学",/\b(?:economic growth|financial markets|econometrics)\b|计量经济|经济增长/i],
    ["生态学","生态系统",/\b(?:biodiversity|ecosystem services?|ecological diversity|forest ecosystems?|aquatic ecosystems?)\b|生物多样性|生态系统服务/i],
    ["天文学","天体物理",/\b(?:astronomy|astrophysics|exoplanet)\b|天体物理|系外行星/i]
  ];
  const subject=new Map();
  for(const [name,terms] of domains)for(const term of [name,...terms.split(" ")])subject.set(term,name);
  function crossEvidence(p,labels) {
    const found=new Map();
    for(const tag of labels){
      const group=subject.get(tag);
      if(group&&!found.has(group))found.set(group,tag);
    }
    const text=[p.title,...labels].join("\n");
    for(const [name,,pattern] of domains)if(!found.has(name)&&pattern.test(text))found.set(name,name);
    return [...found.values()].slice(0,2);
  }
  function explain(matches){
    const terms=matches.map(m=>"「"+m.tag+"」").join("和");
    const sources=[...new Set(matches.map(m=>m.other.source))];
    return "与你此前"+sources.join("或")+"过的其他论文有共同关键词"+terms+"。";
  }
  const plan=["fresh","personal","classic","fresh","cross","personal","fresh","personal","fresh","classic",
    "fresh","personal","explore","fresh","cross","personal","fresh","classic","personal","fresh"];
  function mix(candidates,allPapers,state={},options={}) {
    const items=[],reasons=new Map(),s=state||{},o=options||{};
    const previous=list(o.previous),on=s.personalize!==false;
    const blocked=new Set([...list(s.hidden).map(canon),...previous.map(p=>canon(p?.doi||p))]);
    const pool=new Map();
    for(const p of list(candidates)){
      const id=canon(p?.doi);
      if(id&&!blocked.has(id)&&!pool.has(id))pool.set(id,p);
    }
    const count=Math.min(pool.size,Number.isFinite(o.limit)?Math.max(0,Math.floor(o.limit)):20);
    if(!count)return {items,reasons};
    const seed=Number.isSafeInteger(o.seed)?o.seed:0;
    const model=signals(s,[...pool.values(),...list(allPapers),...previous.slice(-4)]);
    const predict=train(model);
    const {likes,saved,recent,history,now}=model;
    const follows=new Set(on?list(s.journals).map(key).filter(Boolean):[]),chosen=new Set(unique(s.following));
    const pinned=new Set(on?unique(s.interests):[]);
    const sortedCites=[...pool.values()].map(p=>Math.max(0,Number(p.cited)||0)).sort((a,b)=>a-b);
    const cutoff=Math.min(100,Math.max(20,sortedCites[Math.floor(sortedCites.length*.8)]||0));
    const records=[];
    const today=new Date(now);
    const date0=Date.UTC(today.getFullYear(),today.getMonth(),today.getDate());
    for(const [id,p] of pool){
      const x=model.db.get(id), tags=x.topics,channels=unique(p.channels);
      const labels=unique([...unique(p.tags),...list(p.categories),p.field]);
      const match=labels.find(t=>chosen.has(t)),route=channels.find(t=>chosen.has(t));
      const focus=o.focus&&(labels.includes(o.focus)||channels.includes(o.focus));
      const journal=key(p.journal),followed=follows.has(journal);
      const {affinity:priorAffinity,matches}=similarity(x,model);
      const {gain,uncertainty,evidence}=predict(x);
      const affinity=.48*priorAffinity+gain;
      const interest=matches.length>0||!!evidence;
      const explicit=labels.find(t=>pinned.has(t));
      const cites=Number.isFinite(+p.cited)?Math.max(0,Math.floor(+p.cited)):0;
      // A feed may have retrieved a broad term (e.g. karst tourism).
      // Its channel label alone cannot establish a second discipline.
      const crossed=crossEvidence(p,unique([...tags,p.field]));
      const age=(date0-Date.parse(p.date))/day;
      const dated=Number.isFinite(age)&&age>=0;
      const isFresh=dated&&age<=90;
      const prior=history.has(id)||recent.has(id)||saved.has(id)||likes.has(id);
      const why={};
      if(isFresh)why.fresh={kind:"fresh",label:"新发表",detail:"发表日期为 "+p.date+"，在近 90 天内。"};
      if(cites>=cutoff)why.classic={kind:"classic",label:cites>=100?"高被引":"引用较多",detail:"收录时已有 "+cites+" 次引用。引用数会随数据源更新。"};
      if(crossed.length===2)why.cross={kind:"cross",label:"交叉研究",detail:"题名和主题信息涉及「"+crossed[0]+"」与「"+crossed[1]+"」。"};
      if(on&&affinity>=0){
        if(interest&&affinity>0)why.personal={kind:"personal",label:"兴趣相近",detail:matches.length?explain(matches):similarPaper(evidence)};
        else if(followed)why.personal={kind:"personal",label:"关注期刊",detail:"来自你关注的期刊《"+p.journal+"》。"};
        else if(explicit||match)why.personal={kind:"personal",label:match?"订阅主题":"兴趣主题",detail:match?"匹配你订阅的「"+match+"」。":"匹配你选择的「"+explicit+"」。"};
        else if(route)why.personal={kind:"personal",label:"订阅主题",detail:"来自订阅主题「"+route+"」的检索结果。"};
      }
      const name=tags[0]||p.field;
      why.explore={kind:"explore",label:"拓展阅读",detail:name?"从「"+name+"」方向拓展阅读"+(p.journal?"，本文来自《"+p.journal+"》":"")+"。":p.journal?"来自《"+p.journal+"》的延伸阅读。":"从当前候选文献中补充阅读。"};
      // Seeded exploration borrows the per-ID tie breaker from sortProjects.
      let tie=seed;
      for(const c of id)tie=Math.imul(tie^c.charCodeAt(0),16777619);
      tie=Math.imul(tie^(tie>>>16),0x45d9f3b);
      const jitter=(tie>>>0)/4294967296*(seed?10:2);
      // UCB bonus (alpha = 0.125) grows for less familiar content.
      const base=affinity+7*uncertainty+(prior?-27:0)+(followed?8:0)+(focus?7:0)+(match?(tags.includes(match)?7:3):route?2:0)
        +pdfBonus(p,s)+(p.abstract?2:0)+(p.zh?1:0)+jitter;
      const recency=dated?12*2**(-age/60):0;
      const source=unique(p.lanes);
      records.push({p,id,journal,tags,field:p.field,why,base,bonus:{
        fresh:recency*2,personal:recency+Math.max(0,affinity)+(interest&&affinity>0?9:0)-jitter*.8,
        classic:Math.log10(1+cites)*12+(source.includes("classic")?2:0),
        cross:recency+(source.includes("cross")?3:0),
        explore:recency*.3+30*uncertainty-(interest||explicit?12:0)+(!why.fresh&&!why.classic&&!why.cross?5:0)
      }});
    }
    const lastJournal=new Map(),lastTag=new Map(),lastField=new Map();
    const frequencies=new Map(),sources=new Map(),subjects=new Map(),used=new Set();
    function remember(j,tags,f,index){
      if(j)lastJournal.set(j,index);
      for(const t of tags){lastTag.set(t,index);bump(subjects,t)}
      if(f)lastField.set(f,index);
      bump(frequencies,f);bump(sources,j);
    }
    const compare=diversify(records,model);
    const tail=previous.slice(-4);
    for(const p of tail)compare(canon(p?.doi||p));
    tail.forEach((p,i)=>remember(key(p?.journal),keywords(p),p?.field,i-tail.length));
    const near=(m,k,i)=>{const gap=i-(m.get(k)??-Infinity);return gap===1 ? 1 : gap===2 ? .4 : gap===3 ? .15 : 0};
    const available={},requested={};
    for(const kind of new Set(plan)){
      available[kind]=records.filter(r=>r.why[kind]).length;
      requested[kind]=0;
    }
    const slots=Array.from({length:count},(_,i)=>plan[(previous.length+i)%plan.length]);
    if(slots[0]==="fresh" && slots[1]==="personal" && available.personal)
      [slots[0],slots[1]]=["personal","fresh"];
    for(const kind of slots)requested[kind]++;
    for(const [i,want] of slots.entries()){
      requested[want]--;
      let best=null,chosenKind="",top=-Infinity;
      for(const r of records){
        if(used.has(r.id))continue;
        const {journal:j,tags,field:f,why}=r;
        const kind=available[want]?want:
          (why.fresh?"fresh":why.classic?"classic":why.cross?"cross":why.personal?"personal":"explore");
        if(!why[kind])continue;
        // The most repeated keyword counts once, irrespective of tag order.
        let repeat=0;
        for(const t of tags)repeat=Math.max(repeat,12*near(lastTag,t,i)+1.5*(subjects.get(t)||0));
        // MMR with lambda=.75 and relevance in units of 100.
        let score=r.base+r.bonus[kind]-(100/3)*r.overlap-16*near(lastJournal,j,i)-repeat
          -9*near(lastField,f,i)-2*(sources.get(j)||0)-2*(frequencies.get(f)||0);
        // Reserve scarce matches (e.g. two interdisciplinary papers) for
        // their actual slots before spending them on broader categories.
        for(const k of ["cross","classic","personal","fresh"]){
          if(k===kind||!why[k]||!requested[k])continue;
          const slack=available[k]-requested[k];
          if(slack<=0)score-=160;
          else if(slack<3)score-=15/slack;
        }
        if(score>top){best=r;chosenKind=kind;top=score}
      }
      if(!best)break;
      items.push(best.p);
      const reason=best.why[chosenKind],personal=best.why.personal;
      reasons.set(best.p.doi,chosenKind!=="personal"&&personal?.label==="兴趣相近"
        ? {...reason,detail:reason.detail+personal.detail}:reason);
      compare(best.id);
      used.add(best.id);
      remember(best.journal,best.tags,best.field,i);
      for(const k of Object.keys(best.why))available[k]--;
    }
    return {items,reasons};
  }

  window.XysRec = Object.freeze({rank, profile, mix, plan:Object.freeze(plan.slice())});
})();
