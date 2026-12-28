"""Generate a standalone lazy terminology dialog. Input data and builder are colocated.
Pass the translator source directory as the only argument if not ../translate.
"""
import csv,json,sys,re,collections
from pathlib import Path
here=Path(__file__).resolve().parent
worker=Path(sys.argv[1]) if len(sys.argv)>1 else here.parent/'translate'
def read(p):
 with p.open(encoding='utf-8-sig') as f:
  return [r for r in csv.reader(f,delimiter='\t') if r]
def guess(en,zh,source):
 if re.search('自流|碳酸氢根|变密度流|密度驱动流|电导率|电阻率成像|污染物|淡咸水|咸淡水|基质势|MODFLOW|隔水|吸附|全氟|PFAS|PFOA|PFOS|优先流|比流量|水稳定同位素|稳态流|瞬变流|持水曲线|水文地球化学|苯并三唑|安赛蜜|卡马西平|双氯芬酸',zh):return '水文地质'
 if re.search('加速侵蚀|盐土|风沙土|风积土|高山草|人工冻土|InSAR|冲洪积扇',zh):return '地质学'
 if re.search('退水期|土地覆盖|土地利用',zh):return '水文学'
 if re.search('分布式系统',zh):return '计算机'
 if re.search('曲线下面积|思维链|类别不平衡|领域自适应|领域偏移|K 近邻|语言建模|偏依赖图|循环层|ResNet|缩放定律|SegNet|沙普利加性解释|合成数据|词错误率',zh):return '人工智能'
 if re.search('地下|潜水|承压|水层|越流|水头|水位|井|水文地质|水力|渗透|泉|包气|孔隙|含水|水质|示踪|给水|回灌|补给|弥散|降深|抽水|运移|测压|水化学|入侵|排泄|降落漏斗|淡水透镜|岩溶|含盐|盐化|上层滞水|储水|渗流|反硝化|溶解|污染羽|渗透|停留时间|下伏|压密|零通量|流动路径|水岩|多孔介质|越流|流量井|静水|热储|地热|侧向径流|零流量',zh):return '水文地质'
 if re.search('河|径流|水文|流域|地表水|水资源|蒸散|降水|基流|含水率|气候|水量|洪|湿地|河床|气候|旱季|雨季|水当量|水分|土壤含水|枯水|湖|海岸|海底|近岸|入渗|集水|干沟|江|灌溉|降雨|水库|河流|降雪',zh):return '水文学'
 if re.search('岩|沉积|地层|地质|断层|裂隙|节理|地球|塌陷|中新世|冲洪积|沉降|相带|土壤|冲积|孔隙|平原|地电|剖面|高原|三角洲|地貌',zh) or source=='naer15272':return '地质学'
 if re.search('缓存|内存|硬件|键值|程序|文件|源码|代码|开源|运行时|吞吐量|执行时间|编程|算法复杂|空间复杂度|时间复杂度|计算复杂度|计算机|数据结构|处理器|数据库|软件|浮点|递归|分布式计算|计算开销|消息传递|属性数据|自动数据处理|人机交互|操作系统|电路|计算资源|计算效率|编译|开发者|调度',zh) or source=='naer15275':return '计算机'
 if re.search('网络|机器学习|智能|视觉|神经|注意力|参数|推理|泛化|序列|注意|损失|学习|向量|分类|验证集|图谱|卷积|微调|概率|正则|监督|过拟合|预训练|梯度|自然语言|嵌入|解码|编码|采样|特征|分布外|分布内|训练|大模型|语言模型|模型推|图像|融合|稀疏|剪枝|优化算法|量化|拟合|模型权重|模型性能|实验消融|识别|预留|鲁棒|模型架构|数据集|问答|提取|步长|模型训练|映射|预测|感知|检索|扩散模型|消融|强化学习|计算机视觉|多模态|单元|生成式|蒸馏|生成模型|层归一化|递归网络|数据增强|大规模语料|数据泄漏|决策树|深度模型|归一化|随机森林|准确率|残差连接|精确率|召回率|隐藏层|假阳性|假阴性|点云|权重|测试集|提示词|自回归|知识蒸馏|提示工程|批量|误差反向传播|幻觉|卷积|分词|前馈|点积|回归|小样本|零样本|混淆矩阵|预训练|交叉验证|上下文|语料|低秩|多头|搜索|语义|门控|目标检测|语言处理|时间序列|序列长度|位置编码|混合专家|语音|神经元|拟合|分类器|自动驾驶|自然语言|浅层|神经元|模型压缩|结构化数据|决策边界|超参数|推断|标签|集成|模型|语料库|机器人|令牌|词元|推理|前向传播|表示学习|分布偏移',zh,re.I) or re.search(r'\b(bert|llms?|gpt|cnn|convgru|chatgpt|imagenet|xgboost|transformers?|lstm)\b',en,re.I):return '人工智能'
 return '研究通用'
src=json.loads((here/'sources.json').read_text(encoding='utf8'))
src_id={s['id'] for s in src}
rows={e.lower():[e,z,d,s,0,'',''] for e,z,d,s in read(here/'glossary.tsv')}
auto={}
for e,z in read(worker/'terms.tsv'):auto[e.lower()]=(e,z,'xys')
for e,z,s in read(worker/'supplement.tsv'):auto.setdefault(e.lower(),(e,z,s))
for k,(e,z,s) in auto.items():
 prev=rows.get(k)
 field=prev[2] if prev else guess(e,z,s)
 rows[k]=[e,z,field,s,1,prev[3] if prev and (prev[3]!=s or z!=prev[1]) else '',prev[1] if prev and z!=prev[1] else '']
assert all(r[3] in src_id and (not r[5] or r[5] in src_id) for r in rows.values())
asjson=lambda v:json.dumps(v,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c')
doc=(here/'dialog.js').read_text(encoding='utf8')
assert doc.count('__LEX_DATA__')==1 and doc.count('__LEX_SOURCES__')==1
doc=doc.replace('__LEX_DATA__',asjson([rows[k] for k in sorted(rows)])).replace('__LEX_SOURCES__',asjson(src))
(here/'bundle.js').write_bytes(('\n;'+doc.strip()+'\n').encode('utf8'))
print(f'{len(rows)} searchable, {len(auto)} auto, {len(rows)-len(auto)} reference-only')
print(collections.Counter(row[2] for row in rows.values()))

