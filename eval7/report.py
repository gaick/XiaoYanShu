"""Create an offline, self-contained comparison page from the blinded evaluation."""
from pathlib import Path
import json, statistics as stats, re, collections
root=Path(__file__).resolve().parent
def read(s):return json.loads((root/(s+'.json')).read_text(encoding='utf-8-sig'))
held,blind,key,lite,full=map(read,('heldout','blind','key','lite','hybrid'))
votes=[{r['id']:r for r in read('vote'+str(i))} for i in (1,2)]
costs=[read(k+'-cost') for k in ('lite','hybrid','cpu')]
assert len(held)==len(blind)==len(key)==len(lite)==len(full)==32
assert all(len(v)==32 for v in votes)
rows=[]
for s,b in zip(held,blind):
 i=s['id'];k=str(i)
 f=key[k];l='B' if f=='A' else 'A'
 assert f in 'AB' and all(s[t]==b[t] for t in s)
 assert b[f]==full[k]['text'] and b[l]==lite[k]['text']
 if s['type']=='标题': assert b[f]==b[l]
 names={f:'全量版',l:'轻量版','tie':'平局'}
 rr=[]
 for vote in votes:
  v=vote[i]
  rr.append(dict(w=names[v['win']],sf=v['severe'+f],sl=v['severe'+l],
       note=re.sub(r'(?<![a-zA-Z])[AB](?![a-zA-Z])',lambda m:names[m.group()],v['note'])))
 rows.append(dict(**s,lite=b[l],full=b[f],judge=rr,route=full[k]['backend']))
def summary(rnd):
 entries=[r['judge'][rnd] for r in rows]
 counts=collections.Counter(r['w'] for r in entries)
 a,b,t=counts['全量版'],counts['轻量版'],counts['平局']
 sf=sum(r['sf'] for r in entries);sl=sum(r['sl'] for r in entries)
 return dict(f=a,l=b,t=t,net=a-b,sf=sf,sl=sl,ok=(a-b>=10 and sf<=sl))
results=[summary(r) for r in (0,1)]
assert all(s['ok'] for s in results)
def cost(c):
 assert len(c['runs'])==3
 return {k:stats.median(q[k] for q in c['runs']) for k in c['runs'][0]}
medians=list(map(cost,costs))
assert len([r for r in rows if r['type']=='标题'])==8
assert len([r for r in rows if r['field']=='水文地质'])==16
print(results,medians)
page="""<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>小研书 · 轻量版与全量版英译中盲评</title>
<style>
:root{--ink:#173132;--muted:#536c70;--green:#006d62;--soft:#e3f4ee;--line:#dae6e4;--warn:#9f4217}
*{box-sizing:border-box}
body{margin:0;background:#f2f6f5;color:var(--ink);font:15px/1.66 "Segoe UI","Microsoft YaHei",system-ui,sans-serif;font-variant-numeric:tabular-nums}
main{max-width:1176px;margin:auto;padding:0 30px 42px}
h1,h2,h3,p{margin:0}h1{font-size:clamp(22px,2.55vw,34px);line-height:1.34;letter-spacing:-.02em}h1 span{color:var(--green);margin-right:.7em}h2{font-size:19px;line-height:1.5}h3{font-size:15px}
header{padding:34px 0 19px}header p{margin-top:8px;color:var(--muted)}
.overview{display:grid;grid-template-columns:1.2fr 1fr;gap:16px}
.panel{background:white;border:1px solid var(--line);border-radius:15px;padding:21px 24px}
.hgroup,.tools,.nav,.legend,.settings,.judgment{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.hgroup,.tools{justify-content:space-between}
.note{color:var(--muted);font-size:13px}.success{color:var(--green);font-weight:650}
.legend{justify-content:flex-start;gap:16px;font-size:13px;margin:9px 0 4px;color:var(--muted)}
.legend span:before{content:"";display:inline-block;inline-size:9px;block-size:9px;border-radius:3px;background:var(--chip);margin-right:6px}
.c1{--chip:#008678}.c2{--chip:#95b5cc}.c3{--chip:#cddbd9}.bar{display:flex;gap:2px;height:12px;border-radius:4px;overflow:hidden;margin:6px 0}
.bar i{background:var(--chip)}
.level{margin:10px 0 14px}.level .hgroup{font-size:14px}.level .hgroup b{font-size:16px}
table{width:100%;border-collapse:collapse;margin:10px 0 9px}td,th{padding:7px 1px;font-size:14px;text-align:right;border-bottom:1px solid #e7eeed}th{font-weight:500;color:var(--muted)}td:first-child,th:first-child{text-align:left}td:last-child,th:last-child{color:var(--green);font-weight:650}
details{margin:14px 0 21px;padding:0 4px;color:var(--muted);font-size:14px}summary{cursor:pointer;color:var(--green);font-weight:600}
details p{max-width:96ch;margin:8px 0}details table{max-width:690px;background:white}details td,details th{padding:5px}
button,select,input{font:inherit;color:var(--ink);background:white;border:1px solid #b8cfcb;border-radius:8px;min-height:40px;padding:6px 12px;max-width:100%;min-width:0}
button,select{cursor:pointer}button:hover:not(:disabled),select:hover{border-color:var(--green);background:#e7f6f2}button:disabled{cursor:default;opacity:.45}
:focus-visible{outline:3px solid #008976;outline-offset:2px}.tools{margin-bottom:12px}.nav{font-size:14px}.nav button{min-height:35px}.settings{margin:0 0 14px;font-size:14px}.settings #pick{flex:1;min-width:130px}.settings button{color:var(--green)}
#sample{overflow-wrap:anywhere}.topline{font-size:14px;color:var(--green);margin:0 0 7px}
#source{font:550 clamp(18px,2.1vw,22px)/1.44 "Segoe UI",Arial,sans-serif;color:#1c3637}
#ref{background:#ebf6f3;padding:13px 15px;border-radius:8px;margin:14px 0 16px;color:#175e52}
#ref b{margin-right:12px;font-size:14px}.pair{display:grid;grid-template-columns:1fr 1fr;gap:0;font-size:16px;margin:12px 0 16px}
.pair>div:first-child{padding-right:26px}.pair>div+div{padding-left:26px;border-left:1px solid var(--line)}
.pair h3{margin-bottom:5px}.focus{font-size:14px;color:var(--muted);margin-bottom:6px}.verdict{display:grid;grid-template-columns:150px 1fr;gap:8px 18px;border-top:1px solid var(--line);padding:12px 0 3px;font-size:14px}
.err{display:block;color:var(--warn);font-size:13px;margin-top:4px}.neutral{color:#4e6669}.verdict b{font-size:14px}.tail{margin-top:13px}
#empty{text-align:center;padding:38px 12px}.nav .next{background:var(--green);color:white;border-color:var(--green)}.nav .next:hover:not(:disabled){background:#024d45}
@media(max-width:910px){.overview{grid-template-columns:1fr 1fr}.panel{padding:18px}main{padding-inline:16px}.settings #pick{order:5;flex-basis:100%}}
@media(max-width:760px){.overview,.pair,.verdict{grid-template-columns:1fr}.overview{gap:10px}header{padding:22px 0 14px}.pair>div:first-child{padding:0}.pair>div+div{padding:14px 0 0;border:0}.panel{padding:16px}h1 span{display:block;font-size:17px;margin-bottom:6px}.settings select{flex:auto}.settings{gap:6px}.settings #result{width:60%}.tools{gap:8px}.nav{width:100%;justify-content:flex-end}.nav span{margin-right:auto}.verdict{gap:4px}.err{display:inline;margin-left:10px}.note{font-size:13px}button,select{padding:6px 9px}.legend{gap:12px}td,th{font-size:13px}.level:last-child{margin-bottom:4px}.hgroup{gap:4px}#source{font-size:18px}}
@media(max-width:370px){main{padding-inline:9px}.panel{padding:13px}.level .hgroup{font-size:13px}.level .hgroup b{font-size:14px}.legend{gap:8px}}
.cost th,.cost td{white-space:nowrap}.cost tr>:last-child{font-weight:400;color:var(--ink)}.cost tr>:nth-child(3){color:var(--green);font-weight:650}
.cost th small{display:block;font-size:12px}.cost th:first-child{vertical-align:bottom}.cost tr>:first-child{padding-right:5px}
@media(max-width:955px){.overview{grid-template-columns:1fr}.cost th,.cost td{white-space:normal}}
@media(max-width:440px){.cost td,.cost th,details td,details th{font-size:12px}.cost th small{font-size:11px}.cost td:not(:first-child){white-space:nowrap}.cost tr>:first-child{padding-right:0}}
</style></head><body><main>
<header><h1><span>小研书</span>轻量版与全量版的英译中盲评</h1>
<p>两轮 AI 盲评中，全量版分别净胜 {N1} 条和 {N2} 条，严重错误均减少。8 个标题共用 OPUS-MT，译文完全相同。</p></header>
<section class="overview">
<div class="panel"><div class="hgroup"><h2>32 条模拟论文样本</h2><span class="success">两轮均达到门槛</span></div>
<div class="legend"><span class="c1">全量版胜</span><span class="c2">轻量版胜</span><span class="c3">平局</span></div>
{SCORE}
<p class="note">每轮全量版胜数减去轻量版胜数须至少为 10，且严重错误条数不增加。平局也可能是两版均有误。</p>
</div>
<div class="panel"><h2>本机翻译开销</h2>
<table class="cost"><thead><tr><th>测试指标</th><th>轻量版<small>CPU</small></th><th>全量版<small>GPU 加速</small></th><th>全量版<small>仅 CPU</small></th></tr></thead><tbody>{COST}</tbody></table>
<p class="note">两轮盲评只比较轻量版与 GPU 加速全量版。全量版仅用 CPU 时另测速度和资源占用，译文未参加盲评。除首次预热外，表中均为三次测试的中位数。</p></div></section>
<details><summary>展开测试方法、逐轮耗时和适用范围</summary>
<p>这组测试含 32 条原创模拟学术样本，水文地质和计算机各 16 条，每个学科各有 4 个标题、8 个正文句、4 个长句。译文对照采用首轮运行的原始输出。两版共用术语词库。</p>
<p>轻量版全程使用 OPUS-MT。全量版标题使用 OPUS-MT，正文句走摘要翻译流程，长句走 PDF 翻译流程，均在本机优先调用混元 Hy-MT2-1.8B 1.25 位量化模型，必要时回退 OPUS-MT。每批 4 条，混合批次的日志无法说明具体哪条回退。</p>
<p>每条随机分配 A、B 顺序，32 条中两版各有 16 条排在前面。两次 AI 盲评使用相同的随机顺序，根据英文、参考译法及考点评价语义、专业术语、数量、否定关系及可读性。下方理由已将 A、B 替换为真实版本。严重错误包括核心对象、重要数值或结论有误，以及关系颠倒。胜负与严重错误分别判断。</p>
<p>AI 撰写的例句和参考译法未经领域专家校核。两轮评审使用同一批样本，不能视为 64 个独立样本。结果仅适用于这组句子和配置，不能据此推断真实整篇论文的准确率或其他电脑上的表现。</p>
<p>测试机运行 Windows，配备 16 个逻辑处理器及 RTX 3060 Laptop 显卡。轻量版在 CPU 上翻译，全量版的两种测试分别使用 Vulkan 显卡加速和强制仅用 CPU 的模式。三种配置各用本身的默认计算资源设置，CPU 占用会随计算分工而变化。显卡负载未计入 CPU 占用，后台其他程序也可能造成波动。</p>
<p>计时覆盖每轮 32 条输入，不含 PDF 解析、界面排版和首次预热。CPU 时间累计主翻译进程与子进程的用户态及内核态耗时，除以实际用时和 16 得到 CPU 占用。各项指标单独取中位数。首次预热为单次观测，包含加载与翻译一个预热句。</p>
<table><thead><tr><th>模式与轮次</th><th>用时</th><th>CPU 时间</th><th>CPU 占用</th></tr></thead><tbody>{RUNS}</tbody></table></details>
<details><summary>另看真实论文的 12 段抽查结果 · 全量版胜 10 段，2 段打平</summary>
<p>同一篇地下水水质与机器学习论文的两版阅读器实测。<a href="https://doi.org/10.29196/jubes.v34i5.7041" target="_blank" rel="noopener noreferrer">查看论文出处</a>。22 页中有 17 页识别到正文，88 段均生成中文。两版重新打开文档时都能直接读取缓存。成功生成译文不代表内容正确。</p>
<p>对去除引文标记后长度为 220 至 1,750 个字符的 30 段，按阅读顺序等距抽取 12 段，交换两版显示顺序后由 AI 逐段盲评一次。两版各有 6 段排在前面。下表按 PDF 文件页码标注。该结果来自单篇论文，只作补充，未纳入 32 条模拟样例的两轮评分。</p>
<table style="table-layout:fixed;width:100%;max-width:100%;overflow-wrap:anywhere"><thead><tr><th style="width:11%">序号</th><th style="width:11%">页码</th><th style="width:16%">胜出</th><th style="text-align:left">评审观察</th></tr></thead><tbody><tr><td>1</td><td>1</td><td>全量版</td><td style='text-align:left;white-space:normal'>全量版较好地保留了地表水短缺与地下水超采的关系。轻量版补写了跨页截断处的内容。</td></tr><tr><td>2</td><td>2</td><td>全量版</td><td style='text-align:left;white-space:normal'>全量版将 Dammam 译成达马姆。轻量版误写为大马士革。</td></tr><tr><td>3</td><td>3</td><td>全量版</td><td style='text-align:left;white-space:normal'>全量版将自流井译对。轻量版写成“马先蒿地下水井”。两版对主管机构的翻译都有误。</td></tr><tr><td>4</td><td>3</td><td>全量版</td><td style='text-align:left;white-space:normal'>全量版保留 IWQIs 缩写及截断的句子，轻量版补写了区域性指标。</td></tr><tr><td>5</td><td>5</td><td>全量版</td><td style='text-align:left;white-space:normal'>两版均保留井号和方程号。全量版对计算步骤的说明更清楚。</td></tr><tr><td>6</td><td>6</td><td>全量版</td><td style='text-align:left;white-space:normal'>轻量版把 Gradient Boosting 译为“渐变助推”，将模型训练称为“培训”。全量版使用“梯度提升”和“训练”。</td></tr><tr><td>7</td><td>9</td><td>打平</td><td style='text-align:left;white-space:normal'>轻量版混淆方差与差异，额外生成 XX。全量版在解释 RMSE 时混淆 MSE 与 RMSE。两段均需核对。</td></tr><tr><td>8</td><td>10</td><td>全量版</td><td style='text-align:left;white-space:normal'>全量版完整保留灌溉水质指数和模型训练的含义。轻量版漏掉了灌溉。</td></tr><tr><td>9</td><td>13</td><td>全量版</td><td style='text-align:left;white-space:normal'>两版前几项指标数值一致。全量版译出“泛化”，轻量版用的是“概括”。</td></tr><tr><td>10</td><td>13</td><td>全量版</td><td style='text-align:left;white-space:normal'>全量版区分了训练和测试的决定系数，轻量版把测试结果的等号译成“相接”。</td></tr><tr><td>11</td><td>14</td><td>全量版</td><td style='text-align:left;white-space:normal'>全量版区分了折线图和散点图。轻量版把图形误译为地块。</td></tr><tr><td>12</td><td>18</td><td>打平</td><td style='text-align:left;white-space:normal'>两版均保留了影响因素的先后顺序和氯离子的中等影响。</td></tr></tbody></table></details>
<section><div class="tools"><h2>逐句看译文</h2><div class="nav"><span id="count"></span><button id="prev">上一条</button><button class="next" id="next">下一条</button></div></div>
<div class="settings"><select aria-label="学科" id="field"><option value="">全部学科</option><option>水文地质</option><option>计算机</option></select>
<select aria-label="句型" id="type"><option value="">全部句型</option><option>标题</option><option>正文</option><option>长句</option></select>
<select aria-label="盲评结果" id="result"><option value="">全部结果</option><option value="win">两轮全量版胜</option><option value="tie">两轮均为平局</option><option value="diff">两轮判定不同</option><option value="err">任一版有严重错误</option><option value="both">两版均有严重错误</option><option value="better">仅轻量版有严重错误</option></select>
<select id="pick" aria-label="查看例句"></select><button id="reset">重置</button></div>
<div aria-live="polite" class="panel"><div id="empty" hidden>没有符合条件的例句，请调整筛选或重置。</div>
<div id="sample"><div class="hgroup topline"><b id="title"></b><span class="note" id="route"></span></div>
<p lang="en" id="source"></p><div id="ref"><b>参考译法</b><span id="zh"></span></div>
<div class="pair"><div><h3>轻量版</h3><p id="lite"></p></div><div><h3 class="success">全量版</h3><p id="full"></p></div></div>
<p class="focus" id="focus"></p><div id="rounds"></div></div></div>
<p class="note tail">上方统计覆盖全部 32 条。筛选只作用于逐句对照。可用键盘左右键切换例句。</p></section></main>
<script>
const rows=DATASET;
const el=x=>document.getElementById(x), val=x=>el(x).value, put=(id,s)=>el(id).textContent=s;
const opts=['field','type','result'];let curr=10,available=[];
function verdict(r,mode){
 const a=r.judge,sl=a.some(j=>j.sl),sf=a.some(j=>j.sf);
 return !mode||({win:a.every(j=>j.w==='全量版'),tie:a.every(j=>j.w==='平局'),diff:a[0].w!==a[1].w,err:sf||sl,both:sf&&sl,better:sl&&!sf})[mode]
}
function filter(){
 available=rows.filter(r=>(!val('field')||r.field===val('field'))&&(!val('type')||r.type===val('type'))&&verdict(r,val('result')));
 if(!available.some(r=>r.id===curr))curr=available[0]?.id||0;
 el('pick').replaceChildren(...available.map(r=>new Option(r.id+' · '+r.source.slice(0,61)+(r.source.length>61?'…':''),String(r.id))));
 if(!available.length)el('pick').add(new Option('无匹配例句',''));
 show()
}
function show(){
 const ix=available.findIndex(r=>r.id===curr),r=available[ix];put('count',(ix+1)+' / '+available.length);
 el('empty').hidden=!!r;el('sample').hidden=!r;el('pick').disabled=!r;
 el('next').disabled=el('prev').disabled=available.length<2;if(!r)return;
 el('pick').value=String(curr);
 put('title',r.field+' · '+r.type+' · 样本 '+r.id);
 put('route','全量版调用 '+({opus:'OPUS-MT','hy-vulkan':'混元 · GPU','mixed-vulkan':'混合批次 · 含回退'}[r.route]||r.route));
 put('source',r.source);put('zh',r.ref);put('lite',r.lite);put('full',r.full);put('focus','考点　'+r.focus);
 el('rounds').replaceChildren();
 r.judge.forEach((j,n)=>{
 const row=document.createElement('div');row.className='verdict';const d=document.createElement('div'),b=document.createElement('b');
 b.className=j.w==='平局'?'neutral':'success';b.textContent='第'+(n?'二':'一')+'轮 · '+j.w+(j.w==='平局'?'':'胜');d.append(b);
 if(j.sl||j.sf){const s=document.createElement('span');s.className='err';s.textContent=(j.sl&&j.sf?'两版均':j.sf?'全量版':'轻量版')+'有严重错误';d.append(s)}
 const note=document.createElement('p');note.textContent=j.note;row.append(d,note);el('rounds').append(row);
 })
}
function move(n){if(available.length>1){curr=available[(available.findIndex(r=>r.id===curr)+n+available.length)%available.length].id;show()}}
for(const id of opts)el(id).onchange=filter;
el('reset').onclick=()=>{for(const s of opts)el(s).value='';curr=10;filter()};
el('prev').onclick=()=>move(-1);el('next').onclick=()=>move(1);
el('pick').onchange=()=>{curr=Number(val('pick'));show()};
document.addEventListener('keydown',e=>{if(e.target.tagName==='SELECT'||e.altKey||e.metaKey||e.ctrlKey)return;if(e.key==='ArrowLeft')move(-1);if(e.key==='ArrowRight')move(1)});
filter();
</script></body></html>"""
score=''
for n,s in enumerate(results):
 bars=''.join(f'<i class="c{i}" style="flex:{v}"></i>' for i,v in enumerate([s['f'],s['l'],s['t']],1) if v)
 score+=f"""<div class="level"><div class="hgroup"><b>第{'一二'[n]}轮 · 净胜 {s['net']} 条</b><span>全量胜 {s['f']}　轻量胜 {s['l']}　平 {s['t']}</span></div><div aria-hidden="true" class="bar">{bars}</div><div class="note">严重错误　轻量版 {s['sl']} 条　全量版 {s['sf']} 条</div></div>"""
cost=''
for title,field,unit in [('翻译 32 条','seconds',' 秒'),('CPU 占用','cpu_percent','%'),('累计 CPU 时间','cpu_seconds',' 秒'),('首次预热','load',' 秒')]:
 values=costs if field=='load' else medians
 cost+='<tr><td>'+title+'</td>'+''.join(f'<td>{m[field]:.2f}{unit}</td>' for m in values)+'</tr>'
runs=''.join(f"""<tr><td>{name} · {i}</td><td>{c['seconds']:.3f} 秒</td><td>{c['cpu_seconds']:.3f} 秒</td><td>{c['cpu_percent']:.2f}%</td></tr>""" for name,costrun in zip(('轻量 CPU','全量 GPU','全量 CPU'),costs) for i,c in enumerate(costrun['runs'],1))
page=page.replace('{SCORE}',score).replace('{COST}',cost).replace('{RUNS}',runs).replace('{N1}',str(results[0]['net'])).replace('{N2}',str(results[1]['net']))
(root/'report.html').write_text(page.replace('DATASET',json.dumps(rows,ensure_ascii=False).replace('<','\\u003c')),encoding='utf8')

