"""Build the reviewed local bilingual glossary. Python >=3.10, requests, beautifulsoup4."""
from pathlib import Path
import csv, io, json, re, unicodedata, requests,collections
from bs4 import BeautifulSoup
HERE=Path(__file__).resolve().parent
sources=[]
rows={}
ogg='https://data.gov.tw/license'
ccb='https://creativecommons.org/licenses/by/4.0/'
def read(name,url):
 p=HERE/name
 if not p.exists():
  r=requests.get(url,timeout=40)
  r.raise_for_status()
  p.write_bytes(r.content)
 return p.read_text(encoding='utf-8-sig')
def norm(text):
 return ' '.join(unicodedata.normalize('NFKC',text).strip().split())
def add(en,zh,cat,id):
 en,zh=norm(en),norm(zh)
 if not re.fullmatch("[a-zA-Z][a-zA-Z 0-9–'./-]{2,65}",en) or en.endswith(('-', '/')):return
 if not re.fullmatch(r"[\u3400-\u9fffA-Za-z0-9 /.\-β]{2,28}",zh) or not re.search('[\u3400-\u9fff]',zh):return
 if len(zh)>2*len(en)+2:return
 key=cat,en.casefold()
 rows.setdefault(key,[en,zh,cat,id])
def source(id,title,url,license,licenseUrl,note):
 sources.append(dict(id=id,title=title,url=url,license=license,licenseUrl=licenseUrl,note=note))
geo=r'\b(?:hydro\w+|aquifer|water|groundwater|seepage|runoff|spillway|stream|river|watershed|interflow|baseflow|flood|rainfall|rainwater|snowmelt|evaporation|evapotranspiration|infiltration|sediment|precipitation|drought|tidal|lake|drainage|floodplain|reservoir|spring|pond|transpiration|channel|tributary|catchment|discharge|permeability|percolation|well|levee|irrigation|dam|karst|\w+water|glacier|run-off)\b'
hg=r'\b(?:aquifer|interaquifer|ground water|groundwater|spring|springs|water table|artesian|karst|hydrogeolog\w+)\b'
reject={'age','after','drainage wind','jet stream','ice stream','internal water','mineral spring','hydrolysis','hydrophyte','spring','jet stream','water','drainage','stream','discharge','channel','well','wind','time','plane','man','union','top','bottom','core','base','column','color','image','plate','field','air','bank','source','system','rate','range','drift','period','series','stage','system','member','group','formation','bed','joint','slip','figure','age dating','burden','stress','strain','alteration','path','zone','compaction','agent','secondary','parent','matrix','cement','contact','phase','depression','fault','pipe','table','relief','control','floor','cover','level','strength','work','shape','the','scale','erosion cycle','gravity','translation','gas','surface','basin','texture','ground','source code control','function','constant','cooling','unit','accumulation','pumping','reservoir','transmissivity','displacement','reaction','dry','cold','solution','section','influence','density','background','linear','time series','axis','branch','fold','mass','streamflow','natural','shear','flow','activity','broken','types','slope','power','content','tension','registration','saturation','replacement','grade','projection','conductivity','pale','slide','stress field','pressure','load','element','body','contact angle','wall','gradient','index','test','space','margin','relaxation','gap','load','surface tension','assembly','cap','area','injection','anomaly','regular','occurrence','point','focus','halo','void','mode','transition','factor','liquid','degree','record','ideal','mass balance','mass movement','body wave'}
reject.update('cycle|dip|fire|hornbl|jet|stock|window|hydrocarbon|carnivorous dinosaur|dinosaur egg|upper mantle|lower mantle|mantle plume|greenstone belt|rock assemblage|rock association|seismic hazard|helium gas|smoky topaz|bounding box|arithmetic and logic unit|heuristic method|hard disk|high end|virtual memory|local host|write protection|time and date stamp|date and time stamp|a-jadeite|hot spot|mohole|ancient anthropoid|ancient ape|pinch|twin|ore|gem|oil|motherboard|ruby|relic|relict|streak|tremor|amber|crust|mantle|wet season|dry season'.split('|'))
cswords=set('algorithm accumulator array assembler bandwidth binary buffer byte cache chipset compiler computer database decoder descriptor digitization encryption encoding ethernet firewall flowchart hardware hyperlink internet kernel keyboard laptop microprocessor modem motherboard multimedia network protocol recursion router server software spreadsheet subnet syntax tablet terminal topology transistor unicode virtualization workstation'.split())
for num,subject,name in [('15272','地质学','兩岸對照名詞-地質學'),('15275','计算机','兩岸對照名詞-計算機'),('15253','水文学','地理學名詞-兩岸地理學')]:
 id='naer'+num
 title='國家教育研究院-'+name+'學術名詞'
 data=read(num+'.csv','https://opendata.naer.edu.tw/學術名詞/'+title+'.csv')
 source(id,title,'https://data.gov.tw/dataset/'+num,'政府資料開放授權條款第1版',ogg,'國家教育研究院 2024 年 7 月 8 日 CSV 版本，取英文名称与中国大陆译名，筛选、归类并规范标记。')
 votes=collections.defaultdict(set)
 for r in csv.reader(io.StringIO(data)):
  if len(r)!=5 or not r[0].isdigit():continue
  en,zh=norm(r[1]),norm(r[3])
  en=re.split(r'(?:;|,)\s*',en)[0].strip()
  en=re.sub(r'\s*\([A-Z][A-Z0-9-]*\)$','',en)
  zh=re.sub(r'【[^】]*】','',zh).replace('[','').replace(']','').strip()
  zh=re.sub(r'\((相|型|作用|学|量|岩|系)\)',r'\1',zh)
  low=en.casefold()
  if low in reject or not zh:continue
  if num=='15275' and not re.search(r'[ -]',low) and low not in cswords:continue
  if num=='15253' and not re.search(geo,low):continue
  target='水文地质' if num!='15275' and re.search(hg,low) else subject
  votes[(en,target)].add(zh)
 for (en,category),possibilities in votes.items():
  if len(possibilities)==1:add(en,next(iter(possibilities)),category,id)
g='https://developers.google.com/machine-learning/glossary'
def heads(code):
 html=read('glossary-'+code+'.html',g+'?hl='+code)
 if ccb not in html:raise ValueError('Recheck Google license')
 return {s['id']:norm(s.get_text(' ',strip=True)) for s in BeautifulSoup(html,'html.parser').select('h2[id]')}
a,b=heads('en'),heads('zh-cn')
source('gml','Google Developers · Machine Learning Glossary','https://developers.google.com/machine-learning/glossary?hl=zh-cn','CC BY 4.0',ccb,'Google 2026 年 12 月 11 日中英文术语表，按标题锚点匹配。仅选录词条标题，调整部分译名、简写和标记。')
corrections={'accuracy':'准确率','action space':'动作空间','activation function':'激活函数','agent':'智能体','anomaly detection':'异常检测','backpropagation':'反向传播','base model':'基础模型','batch normalization':'批量归一化','batch size':'批量大小','binary classification':'二分类','boosting':'提升法','centroid':'质心','clipping':'裁剪','contextualized language embedding':'上下文化语言嵌入','convolutional filter':'卷积滤波器','deep neural network':'深度神经网络','dense layer':'全连接层','dimensions':'维度','distribution':'分布','dropout regularization':'随机失活正则化','dynamic':'动态','eager execution':'即时执行','ensemble':'集成','episode':'回合','epoch':'训练轮次','feature':'特征','few-shot learning':'少样本学习','gradient':'梯度','gradient descent':'梯度下降','graph':'图','ground truth':'真实标签','hidden layer':'隐藏层','item matrix':'物品矩阵','label leakage':'标签泄漏','layer':'层','learning rate':'学习率','markov property':'马尔可夫性','momentum':'动量','multinomial regression':'多项回归','neural network':'神经网络','noise':'噪声','normalization':'归一化','policy':'策略','precision':'精确率','prompt':'提示词','recall':'召回率','representation':'表示','return':'回报','serving':'模型服务','state':'状态','step':'步','sub-agent':'子智能体','text span':'文本片段','weight':'权重','ablation':'消融','scaling':'缩放','positive class':'正类','negative class':'负类','inference':'推理','agentic loop':'智能体循环','categorical data':'类别型数据','attention':'注意力','gradient accumulation':'梯度累积','feedback loop':'反馈回路','regularization':'正则化','multitask':'多任务','training-serving skew':'训练与服务偏差'}
skip=set('ai slop|fiddle|serving|agentic|generative agents|crash blossom|action|axis-aligned condition|cost|model|example|static|dynamic|items|earth mover|ensemble|prior belief|distillation|vibe coding|predictive rate parity|groundedness|environment grounding|scaling|return|policy|temperature|toxicity|unawareness|speed|trajectory|attribute|host|step|reflection|performance|step size|object|language|wide model|state|weight|graph|grounding|temperature|function transformation|prompt|golden dataset|sensitive attribute|unidirectional|device|tower|objective|target|task|sketching|noise|online|offline|broad|feature|distribution|action|summary|feedback|threshold|prompt set|ground truth|loss|rater|false|queue|leaf|example|iteration|subsampling|regular|preset|ranking|training|parameter|probabilistic|instance|depth|batch|environment|static|layer|gradient|reward|metric|validation|parse|hint|label|dimensions|attribute|image|temperature|activation|token|memory|compute|encoder|decoder|false|negative|performance|proxy|parameter|confabulation|node|items|data set or dataset|n|component|upweighting|unit|adaptation|prediction|representation|permutation variable importances|class|embedding|prompt|items|instance|post-trained model|multimodal instruction-tuned|oblique condition|uplift modeling|specificational coding|TPU worker|size invariance|true|observe|tower'.lower().split('|'))
for k,e in a.items():
 z=b.get(k,'')
 if not re.search('[\u3400-\u9fff]',z):continue
 e=re.sub(r'\s*\([^()]*\)$','',e).strip()
 z=re.sub(r'\s*\([^()]*\)$','',z).strip()
 e=re.sub(r'^L ([012]) ',r'L\1 ',e)
 z=re.sub(r'^L ([012]) ',r'L\1 ',z)
 if e.lower() in skip or e.lower() in ('genai or genai','bias','generator','operation','rank','heuristic','clipping','chat','linear','scoring','agent','guardrails','borrowing') or len(e)<3:continue
 z=corrections.get(e.lower(),z)
 add(e,z,'人工智能','gml')
source('xys','小研书 · 领域补充词表','','MITNC-1.0', 'https://github.com/the-shop/mitnc/blob/main/versions/MITNC-1.0/LICENSE','本项目按水文地质、计算机论文常用译法补充与核订，仅供阅读参考。')
for line in (HERE/'extra.txt').read_text(encoding='utf8').splitlines():
 if not line.strip():continue
 if line.startswith('['):cat=line[1:-1];continue
 e,z=line.split('=')
 key=(cat,e.casefold())
 if key in rows and rows[key][1]!=z:rows.pop(key)
 add(e,z,cat,'xys')
choose={}
for row in sorted(rows.values(),key=lambda r: (r[3]=='xys',r[2] not in ('水文地质','水文学'))):
 choose.setdefault(row[0].casefold(),row)
all_rows=sorted(choose.values(),key=lambda r:(r[0].casefold(),r[2]))
for r in all_rows:
 assert len(r)==4 and all(v and not re.search(r'[\r\n\t]',v) for v in r)
for src in sources:src['count']=sum(r[-1]==src['id'] for r in all_rows)
for i in (2,3):print(collections.Counter(r[i] for r in all_rows))
print(len(all_rows),'rows,',len(set(r[0].casefold() for r in all_rows)),'English headwords')
(HERE/'glossary.tsv').write_bytes(''.join('\t'.join(r)+'\n' for r in all_rows).encode('utf8'))
(HERE/'sources.json').write_bytes((json.dumps(sources,ensure_ascii=False,indent=2)+'\n').encode('utf8'))

