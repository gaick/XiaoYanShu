/* 小研书 · Public bibliographic feeds. No credentials and no third-party scripts.
 * A query goes only to /works on OpenAlex, falling back to Crossref. Neither
 * reading history nor the rest of the local library is sent to either API.
 */
(() => {
  "use strict";
  const oaRoot = "https://api.openalex.org/works?";
  const crRoot = "https://api.crossref.org/works?";
  const selected = "title,doi,publication_date,primary_location,best_oa_location,authorships,open_access,cited_by_count,abstract_inverted_index,primary_topic,type,language,keywords";
  const crFields = "DOI,title,author,published,published-online,published-print,container-title,is-referenced-by-count,type,abstract,publisher,subject";
  const webview = window.chrome?.webview;
  const pending = new Map(), inFlight = new Map();
  let serial = 0;
  const bridge = typeof webview?.postMessage === "function" && typeof webview?.addEventListener === "function";
  const arr = value => Array.isArray(value) ? value : [];
  const stamp = d => [d.getFullYear(),d.getMonth()+1,d.getDate()].map(n => String(n).padStart(2,"0")).join("-");
  const today = () => stamp(new Date());
  const raw = x => typeof x === "string" ? x.trim() : "";
  const entities = {amp:"&",lt:"<",gt:">",quot:'"',apos:"'",nbsp:" ",ndash:"–",mdash:"—",minus:"−"};
  function plain(value) {
    return raw(value).replace(/<\/?(?:jats:)?(?:p|title|sec|br)\b[^>]*>/gi," ")
      .replace(/<\/?[a-z][^>]{0,200}>/gi,"")
      .replace(/&([a-z]+|#(?:x[\da-f]+|\d+));/gi,(all,key) => {
        if (key[0] !== "#") return Object.hasOwn(entities,key) ? entities[key] : all;
        const n = Number(key[1] === "x" ? "0"+key.slice(1) : key.slice(1));
        return n > 0 && n <= 1114111 ? String.fromCodePoint(n) : " ";
      }).replace(/\s+/g," ").trim();
  }
  function cleanDoi(value) {
    let doi = raw(value).replace(/^(?:doi:\s*|https?:\/\/(?:dx\.)?doi\.org\/)/i,"");
    try { doi = decodeURIComponent(doi); } catch {}
    return /^10\.\d{4,9}\/[^\s"'<>?#,|]{1,240}$/i.test(doi) ? doi.toLowerCase() : "";
  }
  function link(value) {
    try {
      const u = new URL(raw(value));
      return /^https?:$/.test(u.protocol) && !u.username && !u.password ? u.href : "";
    } catch { return ""; }
  }
  function validDate(value) {
    if (!/^\d{4}-\d\d-\d\d$/.test(value) || value > today()) return false;
    const dt = Date.parse(value);
    return Number.isFinite(dt) && new Date(dt).toISOString().slice(0,10) === value;
  }
  function restoreAbstract(index) {
    if (!index || typeof index !== "object") return "";
    const words = [];
    for (const [word, positions] of Object.entries(index)) {
      for (const i of arr(positions)) if (Number.isInteger(i) && i >= 0 && i < 12000) words[i] = word;
    }
    return plain(words.join(" ")).replace(/^(?:abstract|summary)\b[.:：\s]*/i,"").trim();
  }

  const hydro = /ground[\s‐‑–-]?water|aquifers?|hydrogeol|hydro[\s-]?geochem|subsurface water|water table|water[- ]bearing|phreatic|hyporheic|karst(?:ic)?\s+(?:spring|water|aquifer|conduit|hydro|catchment|basin)|seawater intrusion|地下水|含水层|水文地质|岩溶水/i;
  const exclude = /^(?:society news|journal news|call for papers|cover image|table of contents|issue information|corrigendum|errat(?:um|a)|correction\b|retract(?:ion|ed)|publisher.s note|editorial\b|obituary|book review|comment on|reply to|in memoriam|response to|front matter|preface\b|withdrawn|announcement|author correction)/i;
  const rules = [
    ["地面沉降",/subsiden|land deformation|aquifer compaction|地面沉降/i],
    ["海水入侵",/(?:sea|salt|saline|marine)\s?-?water intrusion|salt[ -]?water|salt intrusion|seawater|salini[sz]ation|coastal aquifer|海水入侵/i],
    ["岩溶水",/karst|carbonate aquifer|cave water|solution conduits?|岩溶/i],
    ["地下水与地表水",/surface[- ]?water|stream[- ]?aquifer|river[- ]?aquifer|bank filtration|hyporheic|submarine groundwater|base[ -]?flow|streamflow|groundwater.{0,12}(?:river|lake|stream)|groundwater discharge|地表水/i],
    ["地下水补给",/recharge|replenish|infiltration|rainfall percolation|地下水补给/i],
    ["污染修复",/contamina|remediat|pollut|nitrate|arsenic|toxic|heavy metal|microplastic|wastewater|vulnerabilit|PFAS|leachat|污染|修复/i],
    ["遥感与AI",/machine learning|artificial intelligence|\bAI\b|deep learning|remote sensing|satellite|InSAR|neural network|random forest|\bGRACE\b|XGBoost|LSTM|explainable|遥感|机器学习/i],
    ["水文地球化学",/hydrochem|geochem|isotop|water quality|geogenic|major ions|salinity|solute|redox|fluoride|trace element|同位素|水化学|水质/i],
    ["气候变化",/climat|warming|drought|glacial|permafrost|monsoon|气候/i],
    ["数值模拟",/model(?:ing|ling|s)?\b|simulat|MODFLOW|numerical|finite element|finite difference|analytical solution|density-dependent|flow and transport|数值模拟/i],
    ["地下水管理",/management|depletion|abstraction|pumping|withdrawal|irrigat|governance|sustainab|water security|overexploitation|overdraft|resource|water demand|开采|管理/i],
    ["水文地质勘查",/geophys|tomograph|survey|resistivity|pumping test|conductivit|borehole|mapping|hydraulic|characteri[sz]|exploration|潜力|勘查/i]
  ];
  const places = [
    [/north china plain/i,"华北平原"],[/tibetan plateau/i,"青藏高原"],[/loess plateau/i,"黄土高原"],
    [/yangtze/i,"长江流域"],[/yellow river/i,"黄河流域"],[/\bchina\b/i,"中国"],[/\bindia\b/i,"印度"],
    [/\b(?:usa|united states|california|texas)\b/i,"美国"],[/\baustralia\b/i,"澳大利亚"],
    [/\b(?:uk|united kingdom|england)\b/i,"英国"],[/\bcanada\b/i,"加拿大"],[/\bspain\b/i,"西班牙"],
    [/\bitaly\b/i,"意大利"],[/\bgermany\b/i,"德国"],[/\bfrance\b/i,"法国"],[/\biran\b/i,"伊朗"],
    [/\bbangladesh\b/i,"孟加拉国"],[/\bmexico\b/i,"墨西哥"],[/\bmorocco\b/i,"摩洛哥"],
    [/\bbrazil\b/i,"巴西"],[/\bpakistan\b/i,"巴基斯坦"],[/\bjapan\b/i,"日本"]
  ];
  const fields={
    10:"综合学科",11:"农业与生物科学",12:"艺术与人文",13:"生物化学、遗传学与分子生物学",
    14:"商业、管理与会计",15:"化学工程",16:"化学",17:"计算机科学",18:"决策科学",19:"地球与行星科学",
    20:"经济、计量经济与金融",21:"能源",22:"工程学",23:"环境科学",24:"免疫学与微生物学",
    25:"材料科学",26:"数学",27:"医学",28:"神经科学",29:"护理学",30:"药理学、毒理学与药剂学",
    31:"物理与天文学",32:"心理学",33:"社会科学",34:"兽医学",35:"牙医学",36:"健康科学"
  };
  const computing=[
    ["大语言模型",/\bLLMs?\b|language models?|instruction tun|reasoning models?|agentic AI|language agents?|retrieval.augmented generation|大语言模型/i],
    ["机器人",/robot|manipulat(?:ion|or)|embodied (?:AI|intelligence)|autonomous driving|机器人/i],
    ["软件工程",/software|code generation|code review|code completion|debugging|program synthesis|program repair|test generation|软件工程/i],
    ["人机交互",/human.computer|human.AI|augmented reality|virtual reality|mixed reality|user experience|user interface|\bhci\b|usability|eye.track|human.robot interaction|人机交互/i],
    ["计算机视觉",/image (?:generation|segmentation|processing|synthesis|restoration|classification)|visual (?:reason|recognition|question)|video |vision.language|computer vision|object detection|3d (?:reconstruction|generation)|gaussian splatting|semantic segmentation|visual tracking|vision transformer|计算机视觉/i],
    ["自然语言处理",/natural language|\bNLP\b|text (?:classification|generation|summari)|machine translation|sentiment analysis|word embedding|speech recognition|question answering|linguistic|自然语言/i],
    ["计算机网络",/wireless|internet of things|internet protocol|sensor networks?|network traffic|5g|6g|network routing|communication networks?|networking|网络通信/i],
    ["计算机系统",/operating system|distributed system|edge computing|cloud computing|processor|GPU|CPU|memory management|parallel computing|kernel scheduler|storage systems?|computer architecture|hardware accelerat|操作系统/i],
    ["数据科学",/data mining|data science|database|query optimization|knowledge graph|recommender system|recommendation system|data analytics|information retrieval|数据科学/i],
    ["算法与理论",/algorithm|combinatorial|approximation scheme|graph theor|time complexity|complexity theory|linear programming|graph partition|automata|theorem proving|算法/i],
    ["机器学习",/machine learning|deep learning|reinforcement learning|representation learning|neural network|transformer|diffusion model|federated learning|artificial intelligence|generative ai|classification|self.supervised learning|contrastive learning|机器学习/i]
  ];
  function classify(w,title,journal,extra) {
    const topic=w.primary_topic || {};
    const fieldCode=String(topic.field?.id||"").split("/").pop();
    const isHydro=hydro.test(title) || /\bMODFLOW\b/i.test(title) ||
      /^(?:Groundwater|Hydrogeology Journal)$/i.test(journal) ||
      (hydro.test(extra) && /recharge|subsiden|hydrauli|hydrolog|water |karst|seepage|spring|flow model|infiltration|nitrate|river basin/i.test(title));
    const field=isHydro ? "水文地质" : fields[fieldCode] ||
      (topic.field?.display_name==="Computer Science" || computing.some(([,re])=>re.test(title)) ? "计算机科学" : "其他学科");
    const candidates=isHydro ? rules : field==="计算机科学" ? computing : [];
    const tags = candidates.filter(([,re])=>re.test(title)).map(([name])=>name).slice(0,3);
    if (!tags.length) {
      const keywords=[topic.subfield?.display_name,topic.display_name,extra].filter(Boolean).join(" ");
      tags.push(...candidates.filter(([,re])=>re.test(keywords)).slice(0,2).map(([name])=>name));
    }
    if (!tags.length) tags.push(field==="水文地质" ? "水文地质勘查" : field);
    return {field,tags};
  }
  function normalize(w) {
    if (!w || w.is_retracted || w.is_paratext) return null;
    const title = plain(w.title || w.display_name);
    const date = raw(w.publication_date);
    const doi = cleanDoi(w.doi);
    const source = w.primary_location?.source;
    const arxiv = /^10\.48550\/arxiv\./i.test(doi);
    const type = arxiv ? "preprint" : raw(w.type) || "article";
    const sourceType = raw(source?.type) || (type==="preprint" ? "repository" : "unknown");
    let journal = plain(source?.display_name || w.primary_location?.raw_source_name) ||
      (arxiv ? "arXiv" : type==="preprint" ? "预印本" : "来源未标注");
    if (!doi || !validDate(date) || !title || exclude.test(title)) return null;
    if (journal === "Ground Water") journal = "Groundwater";
    if (journal === "Journal of Hydrology Regional Studies") journal = "Journal of Hydrology: Regional Studies";
    const extra = restoreAbstract(w.abstract_inverted_index) || plain(w.abstract).replace(/^(?:abstract|summary)\b[.:：\s]*/i,"").trim();
    const {field,tags} = classify(w,title,journal,extra);
    const authors = arr(w.authorships).map(a => plain(a?.author?.display_name || a?.raw_author_name)).filter(Boolean);
    const status = raw(w.open_access?.oa_status) || "unknown";
    const closed = w.open_access?.is_oa===false || status==="closed";
    const freeLink = closed ? "" : link(w.open_access?.oa_url) || link(w.best_oa_location?.landing_page_url);
    const pdf=closed ? "" : link(w.best_oa_location?.pdf_url) ||
      (w.primary_location?.is_oa ? link(w.primary_location.pdf_url) : "") ||
      (/\.pdf(?:$|[?#])|^https?:\/\/arxiv\.org\/pdf\//i.test(freeLink) ? freeLink : "");
    const oa=freeLink || pdf;
    const cited = Math.max(0,Math.trunc(Number(w.cited_by_count)||0));
    const place = places.find(([re]) => re.test(title))?.[1] || "";
    const keywords=arr(w.keywords).slice(0,24)
      .sort((a,b)=>(Number(b?.score)||0)-(Number(a?.score)||0))
      .map(k=>plain(k?.display_name || k)).filter(k=>k && k.length<=80).slice(0,10);
    const paper={doi,title,zh:"",note:"",basis:"",journal,date,authors,cited,oa,status,tags,place,field,abstract:extra,pdf,type,sourceType,language:raw(w.language)};
    if(keywords.length) paper.keywords=keywords;
    const subfield=plain(w.primary_topic?.subfield?.display_name);
    if(subfield) paper.subfield=subfield.slice(0,80);
    return window.XysKeywords?.enrich?.(paper) || paper;
  }
  function crossrefDate(w) {
    const dates = ["published-online","published","published-print"].map(field => {
      const parts = w?.[field]?.["date-parts"]?.[0];
      return arr(parts).slice(0,3).map(n=>String(n).padStart(2,"0")).join("-");
    });
    return dates.find(validDate);
  }
  function crossref(w,context) {
    const sourceType=({"proceedings-article":"conference","journal-article":"journal","posted-content":"repository"})[w?.type] || "unknown";
    return normalize({
      doi:w?.DOI, title:w?.title?.[0], publication_date:crossrefDate(w),
      type:sourceType==="repository" ? "preprint" : "article",abstract:w?.abstract,
      keywords:arr(w?.keywords).concat(arr(w?.subject)),
      primary_location:{source:{type:sourceType,display_name:w?.["container-title"]?.[0] || w?.publisher}},
      authorships:arr(w?.author).map(a=>({raw_author_name:a?.name || [a?.given,a?.family].filter(Boolean).join(" ")})),
      cited_by_count:w?.["is-referenced-by-count"]
    },context);
  }
  function unique(rows,sort) {
    const data = new Map();
    for (const item of rows) if (item && !data.has(item.doi)) data.set(item.doi,item);
    const out=[...data.values()];
    if (sort==="date") out.sort((a,b) => b.date.localeCompare(a.date));
    if (sort==="cited") out.sort((a,b) => b.cited-a.cited);
    return out;
  }

  if (bridge) webview.addEventListener("message",event => {
    const m=event.data;
    if (m?.type === "fetch" && pending.has(m.id)) pending.get(m.id)(m);
  });
  function native(url,ms) {
    return new Promise((resolve,reject) => {
      const id="xys-"+Date.now()+"-"+(++serial);
      const timer=setTimeout(()=>{pending.delete(id); reject(new Error("连接超时"));},ms);
      const cleanup=()=>{clearTimeout(timer);pending.delete(id);};
      pending.set(id, msg => {
        cleanup();
        if (msg.ok) resolve(msg.body);
        else reject(new Error(msg.status ? "HTTP "+msg.status : "网络连接失败"));
      });
      try { webview.postMessage({type:"fetch",id,url}); }
      catch (err) { cleanup(); reject(err); }
    });
  }
  async function browser(url,ms) {
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),ms);
    try {
      const response=await fetch(url,{signal:controller.signal,credentials:"omit",referrerPolicy:"no-referrer"});
      if (!response.ok) throw new Error("HTTP "+response.status);
      return await response.text();
    } finally { clearTimeout(timer); }
  }
  // Crossref's public pool may throttle simultaneous requests even for
  // distinct papers. Queue fallback requests for this window only.
  let nextCrossref = Promise.resolve(), lastStart = 0;
  function crossRequest(url) {
    const queued = Date.now();
    const task=nextCrossref.then(async()=>{
      if (Date.now()-queued > 30000) throw new Error("备用检索服务繁忙");
      const delay=1050-(Date.now()-lastStart);
      if (delay>0 && delay<=1050) await new Promise(resolve=>setTimeout(resolve,delay));
      lastStart=Date.now();
      return (bridge ? native : browser)(url,15000);
    });
    nextCrossref=task.catch(()=>{});
    return task;
  }
  async function request(root,params) {
    const url = root+new URLSearchParams(params).toString();
    if (inFlight.has(url)) return inFlight.get(url);
    const task = (async()=>{
      const txt = await (root===oaRoot ? (bridge ? native : browser)(url,12000) : crossRequest(url));
      const response = JSON.parse(txt);
      const rows = root===oaRoot ? response?.results : response?.message?.items;
      if (!Array.isArray(rows)) throw new Error("数据格式异常");
      return rows;
    })();
    inFlight.set(url,task);
    try { return await task; } finally { inFlight.delete(url); }
  }
  const translations = [
    ["医疗","healthcare"],["金融学","finance"],["地质工程","geological engineering"],["科学计算","scientific computing"],
    ["光伏发电","photovoltaic power generation"],["深度强化学习","deep reinforcement learning"],["图神经网络","graph neural networks"],
    ["计算机图形学","computer graphics"],["语言模型","language model"],["多智能体系统","multi agent systems"],
    ["计算机科学","computer science"],["计算机网络","computer network"],["计算机系统","computer systems"],["计算机体系结构","computer architecture"],
    ["计算机视觉","computer vision"],["视觉语言模型","vision language model"],["视觉问答","visual question answering"],
    ["视觉推理","visual reasoning"],["图像生成","image generation"],["图像分割","image segmentation"],["语义分割","semantic segmentation"],
    ["实例分割","instance segmentation"],["图像识别","image recognition"],["图像处理","image processing"],["目标检测","object detection"],
    ["目标跟踪","object tracking"],["三维重建","3D reconstruction"],["高斯泼溅","gaussian splatting"],["图像","image"],["视频","video"],
    ["多模态大模型","multimodal large language model"],["多模态","multimodal"],["大语言模型","large language model"],["大型语言模型","large language model"],
    ["语言大模型","large language model"],["大模型","large language model"],["小语言模型","small language model"],["语言模型","language model"],
    ["智能体","AI agent"],["多智能体","multi agent"],["生成式人工智能","generative AI"],["生成式AI","generative AI"],
    ["检索增强生成","retrieval augmented generation"],["检索增强","retrieval augmented"],["思维链","chain of thought"],["指令微调","instruction tuning"],
    ["微调","fine tuning"],["幻觉","hallucination"],["模型压缩","model compression"],["模型蒸馏","model distillation"],["知识蒸馏","knowledge distillation"],
    ["知识图谱","knowledge graph"],["推理","reasoning"],["预训练","pretraining"],["自然语言处理","natural language processing"],
    ["机器翻译","machine translation"],["文本分类","text classification"],["文本生成","text generation"],["情感分析","sentiment analysis"],
    ["语音识别","speech recognition"],["语音合成","speech synthesis"],["推荐系统","recommender system"],["信息检索","information retrieval"],
    ["图神经网络","graph neural network"],["卷积神经网络","convolutional neural network"],["循环神经网络","recurrent neural network"],
    ["深度强化学习","deep reinforcement learning"],["强化学习","reinforcement learning"],["联邦学习","federated learning"],["迁移学习","transfer learning"],
    ["自监督学习","self supervised learning"],["无监督学习","unsupervised learning"],["对比学习","contrastive learning"],["表征学习","representation learning"],
    ["扩散模型","diffusion model"],["生成对抗网络","generative adversarial network"],["注意力机制","attention mechanism"],["注意力","attention"],
    ["深度学习模型","deep learning model"],["数据科学","data science"],["数据挖掘","data mining"],["数据库","database"],["大数据","big data"],
    ["时间序列","time series"],["异常检测","anomaly detection"],["计算机","computer"],["数据结构","data structure"],["分布式系统","distributed systems"],
    ["操作系统","operating system"],["分布式计算","distributed computing"],["云计算","cloud computing"],["边缘计算","edge computing"],
    ["并行计算","parallel computing"],["高性能计算","high performance computing"],["编译器","compiler"],["软件工程","software engineering"],
    ["代码生成","code generation"],["软件测试","software testing"],["程序设计","programming"],["程序分析","program analysis"],
    ["机器人","robotics"],["具身智能","embodied intelligence"],["无人机","drone"],["机械臂","robot arm"],["自动驾驶","autonomous driving"],
    ["人机交互","human computer interaction"],["虚拟现实","virtual reality"],["增强现实","augmented reality"],["用户体验","user experience"],
    ["算法与理论","algorithms"],["图算法","graph algorithm"],["算法","algorithm"],["优化","optimization"],["无线网络","wireless network"],
    ["物联网","internet of things"],["网络","network"],["仿真","simulation"],["数值分析","numerical analysis"],["控制理论","control theory"],
    ["数学","mathematics"],["统计学","statistics"],["图论","graph theory"],["运筹学","operations research"],["物理学","physics"],
    ["量子计算","quantum computing"],["天文学","astronomy"],["黑洞","black hole"],["引力波","gravitational wave"],
    ["化学","chemistry"],["材料科学","materials science"],["纳米材料","nanomaterials"],["半导体","semiconductor"],["催化剂","catalyst"],
    ["锂离子电池","lithium ion battery"],["固态电池","solid state battery"],["钙钛矿","perovskite"],["太阳能电池","solar cell"],["光伏","photovoltaics"],
    ["可再生能源","renewable energy"],["储能","energy storage"],["电池","battery"],["能源","energy"],["风能","wind energy"],
    ["环境科学","environmental science"],["碳排放","carbon emissions"],["碳中和","carbon neutrality"],["生物多样性","biodiversity"],["生态系统","ecosystem"],
    ["医学影像","medical imaging"],["医学","medicine"],["心理学","psychology"],["神经科学","neuroscience"],["认知科学","cognitive science"],
    ["社会科学","social science"],["经济学","economics"],["经济增长","economic growth"],["劳动经济","labor economics"],["金融","finance"],
    ["教育学","education"],["高等教育","higher education"],["教育","education"],["学习效果","learning outcomes"],["社会学","sociology"],
    ["管理学","management"],["文学","literature"],["历史","history"],["哲学","philosophy"],["语言学","linguistics"],["建筑","architecture"],
    ["地球科学","earth science"],["地质学","geology"],["水文学","hydrology"],["水文","hydrology"],["水利工程","hydraulic engineering"],
    ["地下水与地表水","groundwater surface water"],["水文地球化学","hydrogeochemistry"],["地下水管理","groundwater management"],
    ["水文地质勘查","hydrogeological"],["遥感与ai","remote sensing"],["污染修复","remediation"],
    ["水文地质","hydrogeology"],["地下水位","groundwater level"],["地下水","groundwater"],["地表水","surface water"],
    ["含水层","aquifer"],["地下河","underground river"],["水化学","hydrochemistry"],["地球化学","geochemistry"],
    ["地面沉降","land subsidence"],["海水入侵","seawater intrusion"],["咸水入侵","saltwater intrusion"],
    ["岩溶水","karst"],["岩溶","karst"],["喀斯特","karst"],["数值模拟","numerical model"],["气候变化","climate change"],
    ["遥感","remote sensing"],["人工智能","artificial intelligence"],["深度学习","deep learning"],["机器学习","machine learning"],
    ["稳定同位素","stable isotope"],["同位素","isotope"],["硝酸盐","nitrate"],["重金属","heavy metal"],["微塑料","microplastic"],
    ["污染","contamination"],["修复","remediation"],["补给","recharge"],["水质","water quality"],["模拟","model"],
    ["模型","model"],["河流","river"],["灌溉","irrigation"],["降水","precipitation"],["干旱","drought"],
    ["华北平原","north china plain"],["青藏高原","tibetan plateau"],["黄土高原","loess plateau"],["黄河","yellow river"],
    ["长江","yangtze"],["中国","china"],["西北","northwest"],["新疆","xinjiang"],["内蒙古","inner mongolia"],
    ["地表水与地下水","surface water groundwater"],["水岩相互作用","water rock interaction"],["水岩作用","water rock interaction"],
    ["地下水流","groundwater flow"],["地下水储量","groundwater storage"],["地下水水位","groundwater level"],
    ["地下水水质","groundwater quality"],["地下水水化学","groundwater hydrochemistry"],["人工回灌","managed aquifer recharge"],
    ["水文地质调查","hydrogeological survey"],["潜水含水层","unconfined aquifer"],["承压含水层","confined aquifer"],
    ["水力传导系数","hydraulic conductivity"],["渗透系数","hydraulic conductivity"],["给水度","specific yield"],
    ["包气带","vadose zone"],["非饱和带","unsaturated zone"],["饱和带","saturated zone"],["地下水年龄","groundwater age"],
    ["流动系统","flow system"],["水位","water level"],["埋深","depth"],["回灌","recharge"],["排泄","discharge"],
    ["开采","pumping"],["超采","overexploitation"],["抽水试验","pumping test"],["水资源","water resources"],
    ["水循环","water cycle"],["补给量","recharge"],["灌区","irrigation district"],["绿洲","oasis"],
    ["水动力","hydrodynamic"],["裂隙","fracture"],["孔隙度","porosity"],["渗透率","permeability"],
    ["氢氧同位素","hydrogen oxygen isotopes"],["氮氧同位素","nitrogen oxygen isotopes"],["示踪剂","tracer"],["示踪","tracing"],
    ["硝酸盐氮","nitrate nitrogen"],["氨氮","ammonia nitrogen"],["砷","arsenic"],["氟","fluoride"],["溶质运移","solute transport"],
    ["污染源","pollution source"],["污染物","pollutant"],["风险评价","risk assessment"],["脆弱性","vulnerability"],
    ["反硝化","denitrification"],["硝化","nitrification"],["盐渍化","salinization"],["咸淡水","freshwater saltwater"],
    ["地下水漏斗","groundwater depression cone"],["相互作用","interaction"],["交换","exchange"],["河水","river water"],
    ["降雨","rainfall"],["蒸散发","evapotranspiration"],["蒸发","evaporation"],["流域","basin"],["盆地","basin"],
    ["季节性","seasonal"],["干旱区","arid"],["半干旱区","semiarid"],["沿海","coastal"],["滨海","coastal"],
    ["随机森林","random forest"],["神经网络","neural network"],["可解释","explainable"],["预测","prediction"],
    ["不确定性","uncertainty"],["敏感性分析","sensitivity analysis"],["数据同化","data assimilation"],
    ["参数反演","parameter estimation"],["综述","review"],["鄂尔多斯","ordos"],["松嫩平原","songnen plain"],
    ["河西走廊","hexi corridor"],["塔里木","tarim"],["柴达木","qaidam"],["黑河","heihe"],["渭河","wei river"],
    ["准噶尔","junggar"],["关中","guanzhong"],["黄河三角洲","yellow river delta"],["长江三角洲","yangtze river delta"],
    ["北京","beijing"],["陕西","shaanxi"],["山西","shanxi"],["甘肃","gansu"],["青海","qinghai"],["西藏","tibet"],
    ["广西","guangxi"],["云南","yunnan"],["贵州","guizhou"],["四川","sichuan"],["华北","north china"],
    ["华南","south china"],["西南","southwest"],["平原","plain"],["山区","mountain"],["矿区","mining area"],
    ["矿井","mine"],["矿山","mine"],["矿坑","pit"],["煤矿","coal mine"],["突水","water inrush"],["涌水量","water inflow"],
    ["农业","agriculture"],["城市","urban"],["生态","ecological"],["环境","environmental"],["土壤","soil"],
    ["污染羽","contaminant plume"],["有机污染物","organic contaminants"],["氮","nitrogen"],["盐度","salinity"],
    ["水化学特征","hydrochemical characteristics"],["水文地质模型","hydrogeological model"],["动力学","dynamics"],
    ["时空变化","spatiotemporal variation"],["变化","change"],["驱动因素","drivers"],["影响因素","factors"]
  ];
  // Also let a keyword chip start a translated search. Standalone network
  // clients need neither the keyword extractor nor any additional script.
  translations.push(...(window.XysKeywords?.register?.(translations) || []));
  translations.sort((a,b)=>b[0].length-a[0].length);
  const dict=new Map(translations.map(([cn,en])=>[cn.toLowerCase(),en]));
  const matchCn=new RegExp(translations.map(([cn])=>cn).join("|"),"gi");
  function translate(query="") {
    const doi=cleanDoi(query);
    if (doi) return doi;
    // Replace known Chinese terms once, longest first. Unknown place names
    // are retained for manual editing. Keep parentheses and exact phrases.
    return raw(query).normalize("NFKC").replace(/[“”]/g,'"')
      .replace(/(?:\bNOT|不含|排除)\s*([\u3400-\u9fff]+)/gi,(all,term)=>{
        const en=dict.get(term);
        return en ? " NOT "+(en.includes(" ")?'"'+en+'"':en)+" " : all;
      })
      .replace(matchCn,word=>" "+dict.get(word.toLowerCase())+" ")
      .replace(/[，,;；、:|]/g," ").replace(/\s+/g," ").trim()
      .replace(/(^|\s)(?:的|与|和|及|及其|研究)(?=\s|$)/g," ")
      .replace(/(^|\s)(?:或|或者)(?=\s|$)/g," OR ")
      .replace(/(^|\s)(?:排除|不含)(?=\s|$)/g," NOT ")
      .replace(/\s+/g," ").replace(/"\s*([^"]*?)\s*"/g,'"$1"')
      .replace(/\(\s+/g,"(").replace(/\s+\)/g,")").trim();
  }
  const boolean=/\b(?:AND|OR|NOT)\b|["()]/i;
  function expression(query,checking=false) {
    const translated=translate(query);
    if (!translated || !/[\p{L}\p{N}]/u.test(translated)) return "";
    if (checking && (translated.match(/"/g)||[]).length%2)
      throw new Error("请补全检索式中的英文双引号。");
    const tokens=translated.match(/"[^"]*"|[()]|[^\s()"]+/g)||[];
    const output=[];
    let isTerm=false, depth=0, invalid=false;
    for (const token of tokens) {
      const op=token.toUpperCase();
      if (op==="AND" || op==="OR") {
        if (!isTerm) invalid=true;
        output.push(op); isTerm=false;
      } else if (op==="NOT") {
        output.push(op); isTerm=false;
      } else if (token===")") {
        if (!isTerm || !depth) invalid=true;
        depth--; output.push(token); isTerm=true;
      } else {
        if (isTerm) output.push("AND");
        if (token==="(") depth++;
        if (token==='""') invalid=true;
        output.push(token); isTerm=token!=="(";
      }
    }
    if (checking && (invalid || depth!==0 || !isTerm))
      throw new Error("请检查括号及 AND、OR、NOT 前后的检索词。");
    return output.join(" ").replace(/\( /g,"(").replace(/ \)/g,")");
  }
  function preview(query="",options={}) {
    return cleanDoi(query) || expression(query);
  }
  async function lookup(query="",latest=false,options={}) {
    const doi=cleanDoi(query);
    const target=doi || expression(query,true);
    if (!target && !latest) return [];
    const opts=options||{};
    const year=n=>/^\d{4}$/.test(String(n)) ? Number(n) : 0;
    const from=doi ? 0 : year(opts.from), to=doi ? 0 : year(opts.to);
    if (from && to && from>to) throw new Error("起始年份不能晚于结束年份。");
    const min=from ? from+"-01-01" : "";
    const max=to && to<new Date().getFullYear() ? to+"-12-31" : today();
    if (min && min>max) return [];
    const page=doi ? 1 : Math.max(1, Math.floor(Number(opts.page)||1));
    const per=latest ? (opts.feed ? 100 : 70) : 40;
    if (page*per>10000) throw new Error("检索范围过大，请缩小年份区间或增加关键词。");
    const sort=latest ? "date" : ["date","cited"].includes(opts.sort) ? opts.sort : "relevance";
    const withAbstract=opts.scope==="abstract";
    const onlyOA=!doi && opts.oa===true;
    const filters=["has_doi:true","type:article|review|preprint|book-chapter","is_retracted:false","to_publication_date:"+max];
    const byField=latest && !doi && Object.hasOwn(fields,opts.fieldId)
    if(byField)filters.push("primary_topic.field.id:"+opts.fieldId)
    if(latest && opts.feed && !doi)filters.push("language:en","has_abstract:true","primary_location.source.type:journal|conference");
    if (min) filters.push("from_publication_date:"+min);
    if (onlyOA) filters.push("is_oa:true");
    const params=doi ? {filter:"doi:"+doi,per_page:1} : {
      filter:filters.join(","),page,per_page:per,
      sort:({date:"publication_date:desc",cited:"cited_by_count:desc",relevance:"relevance_score:desc"})[sort]
    };
    if (!doi && target) params[withAbstract?"search.title_and_abstract":"search.title"]=target;
    params.select=selected;
    if (new URLSearchParams(params).toString().length > 7950) throw new Error("检索式过长，请缩短后再试。");
    const accept=p=>!!p && (doi ? p.doi===doi :
      ((!onlyOA || !!p.oa) && (!min || p.date>=min) && p.date<=max));
    try {
      const rows=await request(oaRoot,params);
      return unique(rows.map(normalize).filter(accept),sort);
    } catch {
      // Crossref cannot enforce OA or scoped Boolean search. Never silently
      // drop a requested restriction or turn OR/NOT into AND.
      const translated=translate(query);
      if (!doi && (opts.feed || byField || withAbstract || onlyOA || boolean.test(translated)))
        throw new Error("当前检索条件需要 OpenAlex，暂时无法获取结果，请稍后重试。");
      const words=!translated || doi ? [] : translated.toLowerCase().split(/\s+/);
      const backup=doi ? {filter:"doi:"+doi,rows:1,select:crFields} : {
        ...(words.length ? {"query.title":words.join(" ")} : {}),
        filter:"type:journal-article,type:proceedings-article,type:posted-content,type:book-chapter,until-pub-date:"+max+(min?",from-pub-date:"+min:""),
        sort:({date:"published",cited:"is-referenced-by-count",relevance:"relevance"})[sort],
        order:"desc",rows:per,offset:(page-1)*per,select:crFields
      };
      try {
        const rows=await request(crRoot,backup);
        return unique(rows.map(row=>crossref(row,doi?"doi":"title")).filter(p=>accept(p) && words.every(word=>p.title.toLowerCase().includes(word))),sort);
      } catch { throw new Error("暂时无法连接 OpenAlex 和 Crossref，请检查网络后重试。"); }
    }
  }
  async function abstract(value) {
    const doi=cleanDoi(value);
    if (!doi) return "";
    const filter="doi:"+doi;
    let answered=false;
    try {
      const rows=await request(oaRoot,{filter,per_page:1,select:"doi,abstract_inverted_index"});
      const entry=rows.find(r=>cleanDoi(r?.doi)===doi);
      const text=restoreAbstract(entry?.abstract_inverted_index);
      if (text) return text;
      answered=true;
    } catch {}
    try {
      const rows=await request(crRoot,{filter,rows:1,select:"DOI,abstract"});
      const entry=rows.find(r=>cleanDoi(r?.DOI)===doi);
      return plain(entry?.abstract).replace(/^(?:abstract|summary)\b[.:：\s]*/i,"").trim();
    } catch {
      if (answered) return "";
      throw new Error("摘要服务暂时无法连接，请稍后重试。");
    }
  }
  // Seed-free discovery. Prefer indexed English journal and proceedings
  // records with abstracts. Narrow subjects can also draw from preprints,
  // additional languages and records without a deposited abstract.
  async function feed(q="",opts={}) {
    const n=Math.min(70,Math.max(12,Number(opts.limit)||70));
    const {fieldId}=opts;
    const exact=!!cleanDoi(q);
    if (exact) return lookup(q,true);
    let rows=[],answered=false;
    try {
      rows=await lookup(q,true,{fieldId,feed:true});
      answered=true;
    } catch(e) {
      if(e.message?.startsWith("请"))throw e;
    }
    if(rows.length<Math.min(n,24)) {
      try {
        const additional=await lookup(q,true,{fieldId});
        rows=unique([...rows,...additional],"date");
      } catch(e) {if(!answered)throw e}
    }
    return chooseFeed(rows,n);
  }
  // Separate fixed-size pages keep the user's scroll position independent
  // of refreshes. A filtered-out record still consumes a slot at the source.
  async function discover(q="",options={}) {
    const {fieldId,page=1,lane="fresh",per=50}=options;
    const until=options.until||today(), from=options.fromDate||"";
    if(!Number.isSafeInteger(page)||page<1||!Number.isSafeInteger(per)||per<1||per>100)
      throw new Error("论文分页参数无效，每次可读取 1 至 100 条。");
    if(page*per>10000)throw new Error("请缩小时间范围后继续检索。");
    if(!["fresh","wide","classic","cross"].includes(lane))throw new Error("未知的推荐类型。");
    if(!validDate(until)||(from&&(!validDate(from)||from>until)))throw new Error("推荐日期区间无效。");
    const byField=fieldId!==undefined&&fieldId!==null&&fieldId!=="";
    if(byField&&!Object.hasOwn(fields,fieldId))throw new Error("未知的学科编号。");
    const doi=cleanDoi(q), target=doi?"":expression(q,true);
    if(!doi&&!target&&(raw(q)||lane==="cross"))throw new Error("请填写有效的关键词或 DOI。");
    const sort=lane==="classic"?"cited":lane==="cross"?"relevance":"date";
    const filters=["has_doi:true","type:article|review|preprint|book-chapter","is_retracted:false","to_publication_date:"+until];
    if(from)filters.push("from_publication_date:"+from);
    if(byField)filters.push("primary_topic.field.id:"+fieldId);
    if(doi)filters.push("doi:"+doi);
    else if(lane!=="wide")filters.push("language:en","has_abstract:true","primary_location.source.type:journal|conference");
    const params={filter:filters.join(","),page,per_page:per,
      sort:({date:"publication_date:desc,cited_by_count:desc",cited:"cited_by_count:desc",relevance:"relevance_score:desc"})[sort],
      select:selected};
    if(target)params[lane==="cross"?"search.title_and_abstract":"search.title"]=target;
    if(new URLSearchParams(params).toString().length>7950)throw new Error("检索式过长，请缩短后再试。");
    const accept=p=>p&&(!doi||p.doi===doi)&&(!from||p.date>=from)&&p.date<=until;
    function pack(rows,items,source,lastDate) {
      const rawCount=rows.length;
      return {items:unique(items.filter(accept),sort),hasMore:!doi&&rawCount>=per,rawCount,
        lastDate:validDate(lastDate)?lastDate:"",source};
    }
    let rows;
    try {rows=await request(oaRoot,params);}
    catch(e) {
      // Keep all field, phrase and boolean constraints even when a source
      // is unavailable. Crossref can handle only the simpler wide searches.
      const words=translate(q);
      if(lane!=="wide"||byField||(!doi&&boolean.test(words)))
        throw new Error(e.message.includes("429")?"OpenAlex 请求较多，请稍后重试。":"暂时无法连接 OpenAlex，请稍后重试。");
      const terms=doi?[]:words.toLowerCase().split(/\s+/).filter(Boolean);
      const filter=[doi?"doi:"+doi:"type:journal-article,type:proceedings-article,type:posted-content,type:book-chapter","until-pub-date:"+until];
      if(from)filter.push("from-pub-date:"+from);
      const backup={filter:filter.join(","),sort:"published",order:"desc",rows:per,offset:(page-1)*per,select:crFields};
      if(terms.length)backup["query.title"]=terms.join(" ");
      try {rows=await request(crRoot,backup);}
      catch {throw new Error("论文服务暂时不可用，请检查网络后重试。");}
      const normalized=rows.map(w=>crossref(w,doi?"doi":"title"));
      const filtered=normalized.filter(p=>p&&terms.every(word=>p.title.toLowerCase().includes(word)));
      return pack(rows,filtered,"Crossref",crossrefDate(rows.at(-1)));
    }
    return pack(rows,rows.map(normalize),"OpenAlex",rows.at(-1)?.publication_date);
  }
  function score(p) {
    const latin=(p.title.match(/[a-zA-Z]/g)||[]).length;
    return (p.language==="en" ? 3 : 0) + (latin>p.title.length*.45?3:-6)
      + (p.abstract?.length>=250?4:0) + (p.authors?.length?1:0)
      + (p.pdf?4:p.oa?1:0) + (p.sourceType==="journal"||p.sourceType==="conference"?3:0)
      + (/^(?:ACM |IEEE |Proceedings of |Nature |Science |Groundwater$|Hydrogeology Journal|Journal of Hydrology|Water Resources Research)/i.test(p.journal)?2:0)
      - (p.title.toUpperCase()===p.title?3:0);
  }
  function chooseFeed(rows,n) {
    const pool=[],titles=new Set();
    rows.forEach((p,i)=>{
      const key=p.title.toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
      if(titles.has(key))return;
      titles.add(key);
      pool.push({p,base:score(p)-i*.055});
    });
    const result=[],sources=new Map(),topics=new Map();
    // Penalize repetition gradually instead of discarding a busy journal.
    while (pool.length && result.length<n) {
      let best=-Infinity,pick=0;
      const keepClosed=result.length%6===4 && result.filter(p=>!p.oa).length<Math.ceil(result.length/6);
      pool.forEach(({p,base},i)=>{
        const value=base-2.2*(sources.get(p.journal)||0)-1.1*(topics.get(p.tags[0])||0)+(keepClosed&&!p.oa?8:0);
        if(value>best){best=value;pick=i}
      });
      const {p}=pool.splice(pick,1)[0];
      result.push(p);
      sources.set(p.journal,(sources.get(p.journal)||0)+1);
      topics.set(p.tags[0],(topics.get(p.tags[0])||0)+1);
    }
    return result;
  }
  window.XysNet=Object.freeze({latest:(q="",opts={})=>lookup(q,true,opts),feed,discover,search:(q="",opts={})=>lookup(q,false,opts),preview,translate,abstract,normalize});
})();
