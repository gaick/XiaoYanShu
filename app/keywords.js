/* Local, deterministic keyword suggestions, no network calls.
 * Keep display keywords separate from the broad categories used for subscriptions.
 * A search string or subscription channel is never evidence for a keyword.
 */
(() => {
  "use strict";
  const array = x => Array.isArray(x) ? x : [];
  const clean = (x,n=100) => typeof x === "string" ? x.slice(0,n).normalize("NFKC")
    .replace(/<[^>]{0,200}>|[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\ufeff]/g," ").replace(/\s+/g," ").trim() : "";
  const hasHan = /[\u3400-\u9fff]/;
  const key = x => x.toLowerCase().replace(/[’']s\b/g,"").replace(/[\s_‐-―−/-]+/g," ").trim();
  const seenSources = new WeakMap();
  const labels = new Map(), searchTerms = new Map(), prefixes = new Set();
  // Each entry is one concept. Its first English name doubles as a search
  // phrase for a chip. A complete phrase wins over the individual words.
  const vocabulary = `
孔隙水=porewater|pore water;原核生物群落=prokaryotic communities|prokaryotic community;微生物群落=microbiota;滨海潟湖=coastal lagoon;实数集=the reals|real numbers;表层岩溶带=epikarst;往返效率=round trip efficiency
文档识别=document recognition;手写数字识别=handwritten digit recognition;手写识别=handwriting recognition;梯度学习=gradient based learning;梯度下降=gradient descent;卷积网络=convolutional network;多层感知机=multilayer perceptron;磷循环=phosphorus cycling|phosphorus cycle;氮循环=nitrogen cycling;碳循环=carbon cycling|carbon cycle;河岸带=riparian zone|riparian;生物地球化学循环=biogeochemical cycle|biogeochemical cycling;储能密度=energy storage density;平准化储能成本=levelized cost of storage;图像识别=image recognition;手写数字=handwritten digit
管理活动=management activities|yönetim faaliyetlerinde;微单倍型=microhaplotype;经济运行=economy;离岸交付=offshore delivery;工程效能=engineering effectiveness;眼动追踪=eye tracking;心率=heart rate;皮肤电反应=galvanic skin response;地质灾害=geohazard;碳汇=carbon sink;地下水组分=groundwater component;背景值=background values;水文地质模型=hydrogeological modeling|hydrogeological modelling;开源软件=open source software;学术评价=research assessment;地下水污染风险=groundwater contamination risk
地下水可持续利用=groundwater sustainability;极端水文事件=hydrological extremes|hydrological extreme|hydrologic extremes;水资源压力=water stress;递归算法=recursive algorithm;良定义性=well definedness;过拟合=overfitting;垂向分布=vertical distribution;空间交叉验证=spatial cross validation;交叉验证=cross validation;含水层韧性=aquifer resilience
序数=ordinal;递归函数=recursive function|recursively defined function;计算逻辑=computational logic;元启发式算法=metaheuristic;神经形态计算=neuromorphic computing|neuromorphic;计算智能=computational intelligence;嗅觉交互=olfactory interface;味觉感知=taste perception|sweetness perception;视频定位=video localization;雷达里程计=radar odometry|radar only odometry;多普勒效应=doppler effect|doppler;知识图谱补全=knowledge graph completion;时序知识图谱=temporal knowledge graph;科学教育=science education;可穿戴设备=wearable device|wearable;跌倒检测=fall detection;行为识别=activity recognition
数据泄漏=data leakage|leakage free;类别不平衡=class imbalance;卒中预测=stroke prediction;集成学习=ensemble learning|ensemble based;硬件指纹=hardware fingerprinting|PUF fingerprinting;网络攻击检测=cyberattack detection;情境感知=context aware;命名实体识别=named entity recognition;句子表征=sentence representation;数学焦虑=math anxiety;认知网络=cognitive network;可信强化学习=trustworthy reinforcement learning;用户体验=user experience|UX;交通标志识别=traffic sign recognition|traffic sign classification;行人检测=pedestrian detection;指令微调=instruction tuned
文献计量学=bibliometrics|bibliometric;可满足性问题=satisfiability problem;科研诚信=research integrity;无监督学习=unsupervised learning|unsupervised;左心耳=left atrial appendage;空间聚类=spatial clustering;空间自相关=spatial autocorrelation|local autocorrelation;指针分析=pointer analysis;演示文稿生成=presentation generation;安全漏洞=security vulnerability|architectural vulnerabilities;图像配准=image registration;跨语言学习=cross lingual learning;数据质量=data quality;量子启发算法=quantum inspired;人类决策=human decision making;低秩适配=low rank adaptation|LoRA;程序设计竞赛=competitive programming;肿瘤分割=tumor segmentation;特征选择=feature selection;混合研究方法=mixed methods;网络风险=cyber risk;K均值聚类=K means;决策树=decision tree;动作捕捉=motion capture;生物力学=biomechanics;软件开发=software development;数字取证=digital forensics|digital forensic investigation;恶意软件=malware
教育媒体=educational media|media edukasi;儿童行为=child behavior|perilaku anak;网络钓鱼=phishing;聊天机器人=chatbot|telegram bot;交互式多媒体=interactive multimedia|multimedia interaktif;系统综述=systematic literature review|tinjauan literatur sistematis;层次聚类=hierarchical clustering|klaster hierarki;教育管理=educational administration|manajemen pendidikan;人工智能=artificial intelligence|yapay zekâ;数据驱动=data driven;环境意识=environmental awareness;学习策略=learning strategy;物理教学=physics education|physics learning
露天开采=open pit mining|open pit mine;边坡稳定性=slope stability;石灰岩=limestone;断层=fault architecture;地下水治理=groundwater governance|groundwater free zone;水安全=water security;水质指数=water quality index|water quality indices;地下水降压=groundwater depressurisation|groundwater depressurization;氡=radon;地下水结垢=groundwater scaling;地下水储量异常=groundwater storage anomaly;岩石破裂=rock fracturing;矿山开采=mining induced;瞬变电磁法=transient electromagnetic;生物刺激=biostimulation;生物强化=bioaugmentation;离心模型试验=centrifuge modeling;地铁工程=metro project;质量管理=quality management;淡咸水作用=fresh groundwater saltwater|freshwater saltwater interaction;新兴污染物=contaminants of emerging concern|emerging contaminants;地下水污染物=groundwater contaminant;数学模型=mathematical model;主要离子=major ions;水化学背景=groundwater background;波浪周期=wave period;构造演化=tectonic evolution;构造地质学=structural geology;岩溶漏斗=doline;森林蛙类=forest frog;壁虎属=Gekko;秋海棠属=Begonia;新物种=new species;岩溶森林=karst forest;岩溶生态=karst ecosystem;二氧化碳封存=CO2 storage|CO 2 storage|CO2 sequestration|二氧化碳动态封存
地下水管理=groundwater management;地下水监测=groundwater monitoring;地下水演化=groundwater evolution;地下水调控=groundwater regulation;地下水测年=groundwater age dating|dating methods;水龄=water age;环境示踪剂=environmental tracers;弥散=dispersion;佩克莱数=Peclet number;地下水运移=groundwater transport;含水层储热=aquifer thermal energy storage;深层地下水=deep groundwater;浅层地下水=shallow groundwater;地下水动态=groundwater regime;地下水依赖=groundwater dependence
轻质非水相液体=LNAPL|light nonaqueous phase liquid;井内抽提试验=baildown test;水文可视化=hydrochemical visualization;数据可视化=data visualization|visualization;反距离加权=inverse distance weighting|反距离加权法;随机模拟=stochastic simulation;随机建模=stochastic modeling|stochastic modelling;地质建模=geological modeling|geological modelling;模型参数=model parameter;井堵塞=well clogging;辐射井=radial collector well;浓度流量关系=concentration discharge relationship|浓度与流量关系;水化学分析=hydrochemical analysis;原位化学氧化=in situ chemical oxidation;超声=ultrasound;井筒修复=well rehabilitation;参数辨识=parameter identification;测年=dating method;地下水盐化=groundwater salinization|groundwater salinisation;地下水监测网=groundwater monitoring network;人类活动=anthropogenic factor|anthropogenic activity|human activity;季节变化=seasonal variation|annual cycle;环境因子=environmental factors;城市开发=urban development;Sentinel-1=Sentinel 1
双重差分法=difference in differences|difference in difference|双重差分;因果效应=causal effect;异质性=heterogeneous effect|heterogeneity;回归系数=regression coefficient;最大似然估计=maximum likelihood estimation;随机游走=random walk;谱定理=spectral theorem;马尔可夫链=markov chain;热核=heat kernel;聊天机器人=chatbot;情感计算=affective computing;情绪识别=emotion recognition;多任务学习=multitask learning|multi task learning;翻转课堂=flipped classroom;大模型推理=LLM reasoning;临床决策支持=clinical decision support;风险因素=risk factor;结核病=tuberculosis;青光眼=glaucoma;糖尿病视网膜病变=diabetic retinopathy;传染病=infectious disease;珊瑚礁=coral reef;社会经济地位=socioeconomic status;通货膨胀=inflation;市场势力=market power;相对论=relativity;交通网络=transportation network;标题生成=title generation
无监督学习=unsupervised learning;情感识别=affect recognition;注意力机制=attention mechanism;深度学习=deep learning model;半监督学习=semi supervised learning;环境监测=environmental monitoring;自然资源=natural resources;钙钛矿光伏=perovskite photovoltaics;混合储能=hybrid energy storage;固体电解质=solid electrolyte;锂金属电池=lithium metal battery|lithium metal batteries;钠离子电池=sodium ion cells;电池寿命=battery lifetime|battery life;锂离子=li ion|lithium ion;热失控=thermal runaway;锂枝晶=lithium dendrite;循环稳定性=cycling stability|cycle stability;吸收层=absorber layer;界面工程=interface engineering;缺陷钝化=defect passivation;光电转换效率=power conversion efficiency;超导体=superconductor
地下水=groundwater|ground water|subsurface water;地下水位=groundwater level|ground water level|water table|groundwater table|地下水水位|潜水位;地下水埋深=depth to groundwater|groundwater depth|water table depth
地下水补给=groundwater recharge|ground water recharge|aquifer recharge|natural recharge;人工回灌=managed aquifer recharge|artificial recharge|artificial groundwater recharge|人工补给|含水层回灌;储存回采=aquifer storage and recovery|aquifer storage recovery
地下水储量=groundwater storage|地下水储存量;地下水消耗=groundwater depletion|地下水亏损;地下水开采=groundwater extraction|groundwater abstraction|groundwater pumping|groundwater withdrawal|地下水抽取;地下水超采=groundwater overexploitation|overexploitation of groundwater|groundwater overdraft
地下水排泄=groundwater discharge;海底地下水排泄=submarine groundwater discharge|地下水排海;地下水流=groundwater flow;地下水模型=groundwater model|groundwater modeling|groundwater modelling|groundwater flow model|地下水建模|地下水流模型
地下水污染=groundwater contamination|groundwater pollution|contaminated groundwater;地下水修复=groundwater remediation;地下水质=groundwater quality|地下水水质;地下水年龄=groundwater age|groundwater dating|地下水测年;地下水洪涝=groundwater flooding|groundwater flood;地下水潜力=groundwater potential
水文地质=hydrogeology|hydrogeological|hydrogeologic;含水层=aquifer;承压含水层=confined aquifer;潜水含水层=unconfined aquifer;滨海含水层=coastal aquifer|沿海含水层|海岸含水层;裂隙含水层=fractured aquifer|fractured rock aquifer;弱透水层=aquitard
岩溶含水层=karst aquifer|karstic aquifer|carbonate aquifer;岩溶泉=karst spring|karstic spring;岩溶=karst|karstic|喀斯特;裂隙岩体=fractured rock;泉水=spring water;基岩=bedrock;砂岩=sandstone;沉积物=sediment;地层=stratigraphy;非均质性=heterogeneity|heterogeneous|非均质
海水入侵=seawater intrusion|sea water intrusion|saltwater intrusion|salt water intrusion|saline intrusion|咸水入侵;淡水透镜体=freshwater lens|fresh water lens;咸淡水混合=saltwater mixing|freshwater saltwater mixing|咸淡水混合带;盐化=salinization|salinisation|盐渍化;咸水含水层=saline aquifer;潮汐=tidal|tide;海平面上升=sea level rise|rising sea level;海岸带=coastal zone|coastline;地面沉降=land subsidence|ground subsidence|urban subsidence|地表沉降|城市沉降;地表形变=land deformation|surface deformation|ground deformation|地面形变;地裂缝=ground fissure|earth fissure
地表水=surface water;地表水与地下水=surface water groundwater|groundwater surface water|groundwater and surface water|surface water and groundwater|地下水与地表水;河流与地下水=river aquifer interaction|stream aquifer interaction|river groundwater interaction|河水与地下水;潜流带=hyporheic zone;基流=baseflow|base flow;径流=runoff;河流流量=streamflow|stream flow|river discharge;水库=reservoir;流域=watershed|catchment|river basin;湿地=wetland;三角洲=delta;河口=estuary;河网=river network
抽水试验=pumping test|aquifer test;水力梯度=hydraulic gradient;水力联系=hydraulic connectivity|hydraulic connection;渗透系数=hydraulic conductivity|水力传导系数;包气带=vadose zone|unsaturated zone|非饱和带;入渗=infiltration;渗漏=leakage|seepage;抽水=pumping;井深=well depth;水井=water well|wells;监测井=monitoring well|observation well;监测网络=monitoring network|监测网;供水=water supply;缺水=water scarcity|water shortage;水资源管理=water resources management|water management
水文地球化学=hydrogeochemistry|hydrogeochemical;水化学=hydrochemistry|hydrochemical|water chemistry;水岩作用=water rock interaction|水岩相互作用;氧化还原=redox;反硝化=denitrification;硝酸盐=nitrate;硝酸盐污染=nitrate contamination|nitrate pollution;硝酸盐还原=nitrate reduction;砷污染=arsenic contamination|arsenic pollution;砷迁移=arsenic transport|arsenic mobilization;砷=arsenic;微塑料=microplastic;PFAS=PFAS|per and polyfluoroalkyl substances|全氟和多氟烷基物质
稳定同位素=stable isotope|stable isotopes;同位素示踪=isotope tracing|isotopic tracer|isotope tracer;示踪剂=tracer;氚=tritium;放射性碳=radiocarbon|carbon 14|碳十四;稀土元素=rare earth elements;重金属=heavy metal;污染物运移=contaminant transport;溶质运移=solute transport;反应运移=reactive transport;溶解有机碳=dissolved organic carbon;有机碳=organic carbon;电导率=electrical conductivity;氮循环=nitrogen cycle;饮用水=drinking water;废水处理=wastewater treatment|污水处理;再生水=reclaimed water|recycled water;生物修复=bioremediation;可渗透反应墙=permeable reactive barrier
地热水=geothermal water;地热能=geothermal energy;储热=thermal energy storage|heat storage;二氧化碳封存=carbon sequestration|co2 storage|co2 sequestration|碳封存;煤矿开采=coal mining;地震=earthquake|seismicity;电阻率成像=electrical resistivity tomography|electrical resistivity imaging|电阻率层析成像;电阻率=resistivity;核磁共振=nuclear magnetic resonance|NMR;测井=well logging|borehole logging;地球物理=geophysics|geophysical
降雨=rainfall;降水=precipitation;干旱=drought;气候变化=climate change|climate variability;全球变暖=global warming;多年冻土=permafrost|冻土;冰川=glacier|glacial;冰川融水=glacier melt|glacial meltwater;融雪=snowmelt|snow melt;蒸散发=evapotranspiration;土壤水分=soil moisture|soil water|土壤含水量;水文模型=hydrological model|hydrologic model|hydrological modeling|hydrological modelling;洪水=flood|flooding;极端降水=extreme precipitation;土地利用=land use;土地覆盖=land cover;灌溉=irrigation;植被=vegetation;地下水依赖生态系统=groundwater dependent ecosystems|地下水依赖型生态系统;华北平原=north china plain;黄河三角洲=yellow river delta;青藏高原=tibetan plateau
数值模拟=numerical simulation|numerical modeling|numerical modelling|numerical model;有限元法=finite element method|finite element|有限元;解析解=analytical solution;克里金插值=kriging|克里金;不确定性=uncertainty|uncertainties;模型率定=model calibration;参数反演=parameter estimation|parameter inversion;敏感性分析=sensitivity analysis;蒙特卡洛=monte carlo;物理约束=physics informed|physics based|physics constrained|physics guided|物理引导
MODFLOW=MODFLOW|modflow 6;Richards方程=richards equation|Richards 方程;InSAR=InSAR|interferometric synthetic aperture radar|SBAS InSAR|PS InSAR;GRACE=GRACE|grace fo;GNSS=GNSS;遥感=remote sensing|satellite remote sensing;卫星观测=satellite imagery|satellite observations|卫星监测;地理信息系统=geographic information system|GIS
大语言模型=large language model|LLM|大模型|大型语言模型|语言大模型;多模态大模型=multimodal large language model|MLLM;小语言模型=small language model;视觉语言模型=vision language model|visual language model|VLM;生成式AI=generative AI|generative artificial intelligence|生成式人工智能;人工智能=artificial intelligence|AI;多智能体=multi agent|multiagent|multi agent system|多智能体系统;智能体=AI agent|intelligent agent|agentic AI|language agent;检索增强生成=retrieval augmented generation|RAG;长上下文=long context;提示工程=prompt engineering;提示学习=prompt learning;上下文学习=in context learning;少样本学习=few shot learning;零样本学习=zero shot learning;思维链=chain of thought;指令微调=instruction tuning|instruction fine tuning;微调=fine tuning|finetuning;知识蒸馏=knowledge distillation|model distillation|模型蒸馏;大模型幻觉=LLM hallucination|hallucination in large language models
机器学习=machine learning;可解释机器学习=explainable machine learning|interpretable machine learning;可解释AI=explainable AI|explainable artificial intelligence|XAI|可解释人工智能;深度学习=deep learning;神经网络=neural network;深度神经网络=deep neural network|DNN;图神经网络=graph neural network|GNN;卷积神经网络=convolutional neural network|CNN;图卷积网络=graph convolutional network|GCN;物理信息神经网络=physics informed neural network|PINN|物理约束神经网络;长短期记忆网络=long short term memory|LSTM;Transformer=Transformer|transformer model;视觉Transformer=vision transformer|ViT;注意力机制=attention mechanism;自注意力=self attention;随机森林=random forest;梯度提升=gradient boosting;XGBoost=XGBoost;支持向量机=support vector machine|SVM;强化学习=reinforcement learning;深度强化学习=deep reinforcement learning;联邦学习=federated learning;迁移学习=transfer learning;自监督学习=self supervised learning;对比学习=contrastive learning;多模态学习=multimodal learning|multi modal learning;扩散模型=diffusion model;生成对抗网络=generative adversarial network|GAN;时间序列预测=time series forecasting|time series prediction;时空预测=spatiotemporal forecasting|spatiotemporal prediction
计算机视觉=computer vision;图像分割=image segmentation;目标检测=object detection;三维重建=3D reconstruction;视频生成=video generation;图像生成=image generation;超分辨率=super resolution;图像去噪=image denoising;自然语言处理=natural language processing|NLP;问答系统=question answering;语音识别=speech recognition;情感分析=sentiment analysis;推荐系统=recommender system|recommendation system;知识图谱=knowledge graph;信息检索=information retrieval;机器翻译=machine translation;机器人=robot|robotics|robotic;路径规划=path planning;运动规划=motion planning;自动驾驶=autonomous driving|autonomous vehicle;无人机=UAV|drone|unmanned aerial vehicle;虚拟现实=virtual reality|VR;增强现实=augmented reality
软件工程=software engineering;代码生成=code generation;程序修复=program repair;漏洞检测=vulnerability detection;网络安全=cybersecurity|cyber security|network security;隐私保护=privacy preserving|privacy protection;差分隐私=differential privacy;区块链=blockchain;云计算=cloud computing;边缘计算=edge computing;物联网=internet of things|IoT;无线通信=wireless communication;传感器网络=sensor network;异常检测=anomaly detection;入侵检测=intrusion detection;数据挖掘=data mining;聚类=clustering;贝叶斯推断=bayesian inference;多目标优化=multi objective optimization|multiobjective optimization
太阳能电池=solar cell|photovoltaic cell;钙钛矿=perovskite;锂离子电池=lithium ion battery|lithium ion batteries|li ion battery|锂电池;钠离子电池=sodium ion battery|sodium ion batteries;固态电池=solid state battery|solid state batteries;储能=energy storage;风力发电=wind power|wind turbine;太阳能=solar energy|solar power;光伏=photovoltaics|photovoltaic;可再生能源=renewable energy;智能电网=smart grid;碳排放=carbon emission|co2 emission;碳捕集=carbon capture;电动汽车=electric vehicle;燃料电池=fuel cell;制氢=hydrogen production;光催化=photocatalysis|photocatalytic;电催化=electrocatalysis|electrocatalytic;纳米颗粒=nanoparticle;石墨烯=graphene;金属有机框架=metal organic framework|MOF;二维材料=2D materials|two dimensional materials;电解质=electrolyte;催化剂=catalyst;聚合物=polymer;半导体=semiconductor;吸附=adsorption
生物多样性=biodiversity;生态系统服务=ecosystem service;空气污染=air pollution;空气质量=air quality;颗粒物=particulate matter;碳足迹=carbon footprint;生命周期评价=life cycle assessment;海洋酸化=ocean acidification;粮食安全=food security;作物产量=crop yield;精准农业=precision agriculture;水稻=rice;小麦=wheat;玉米=maize;光合作用=photosynthesis;根际=rhizosphere;土壤有机碳=soil organic carbon
癌症=cancer;肿瘤=tumor|tumour;肺癌=lung cancer;乳腺癌=breast cancer;肝癌=liver cancer|hepatocellular carcinoma;糖尿病=diabetes|diabetes mellitus;高血压=hypertension;心血管疾病=cardiovascular disease;阿尔茨海默病=Alzheimer disease|Alzheimers disease;帕金森病=Parkinson disease;抑郁症=depression|depressive disorder;免疫治疗=immunotherapy;抗生素=antibiotic;耐药性=antimicrobial resistance|antibiotic resistance;肠道菌群=gut microbiota|gut microbiome;微生物群落=microbial community|microbial communities;细菌=bacteria|bacterial;病毒=virus|viral;基因表达=gene expression;基因编辑=gene editing|genome editing;基因组学=genomics;单细胞测序=single cell sequencing|single cell RNA sequencing;转录组学=transcriptomics;蛋白质结构=protein structure;药物发现=drug discovery;生物标志物=biomarker;医学影像=medical imaging;磁共振成像=magnetic resonance imaging|MRI;临床试验=clinical trial;随机对照试验=randomized controlled trial|randomised controlled trial;队列研究=cohort study;荟萃分析=meta analysis|meta分析;系统综述=systematic review
量子计算=quantum computing|quantum computation;量子纠缠=quantum entanglement;量子态=quantum state;量子比特=qubit;超导=superconductivity|superconducting;拓扑绝缘体=topological insulator;暗物质=dark matter;黑洞=black hole;引力波=gravitational wave;系外行星=exoplanet;太阳风=solar wind;湍流=turbulence|turbulent flow;偏微分方程=partial differential equation;图论=graph theory;博弈论=game theory;因果推断=causal inference
社会网络=social network;社交媒体=social media;高等教育=higher education;在线学习=online learning;学习动机=learning motivation;批判性思维=critical thinking;心理健康=mental health;工作记忆=working memory;情绪调节=emotion regulation;认知负荷=cognitive load;青少年=adolescent;老龄化=population aging|population ageing;人口迁移=human migration;城市化=urbanization|urbanisation;城乡差距=urban rural disparity;城市规划=urban planning;文化遗产=cultural heritage;数字人文=digital humanities;考古学=archaeology|archeology;货币政策=monetary policy;经济增长=economic growth;数字经济=digital economy;金融科技=fintech|financial technology;绿色金融=green finance;收入不平等=income inequality;劳动力市场=labor market|labour market;供应链=supply chain;公司治理=corporate governance;消费者行为=consumer behavior|consumer behaviour
`;
  const weak = new Set("地球科学 计算机科学 人工智能 医学 环境科学 能源 社会科学 数学 化学 材料科学 生物学 物理学 工程学 计算机 数据科学 地质学 水文地质 水文学 统计学 教育学 地下水 含水层 农业 地表水 地球化学 生态系统 生态 环境 土壤 土地 水资源 机器学习 神经网络 计算机视觉 太阳能 光伏 电池 多模态 机器人 大数据".split(" "));
  const skip = new Set("大模型 图像 视频 推理 注意力 程序设计 算法 算法与理论 优化 网络 仿真 历史 文学 建筑 水文 水文地质勘查 遥感与ai 污染修复 污染 修复 模拟 模型 中国 西北 西南 华北 华南 平原 山区 水位 埋深 排泄 水动力 示踪 补给 补给量 回灌 开采 超采 水化学特征 相互作用 交换 盆地 季节性 沿海 滨海 可解释 预测 综述 变化 影响因素 驱动因素 时空变化 动力学 城市 生态 环境".split(" "));
  let chinese, maxWords=1;
  function add(label,term) {
    const k=key(term);
    if(!k || labels.has(k))return;
    labels.set(k,label);
    for(let i=k.indexOf(" ");i>0;i=k.indexOf(" ",i+1))prefixes.add(k.slice(0,i));
    maxWords=Math.max(maxWords,k.split(" ").length);
  }
  for(const entry of vocabulary.split(/[;\n]/).filter(Boolean)){
    const [name,values]=entry.split("="), aliases=values.split("|");
    [name,...aliases].forEach(t=>add(name,t));
    if(/^[\u3400-\u9fff]+$/.test(name))searchTerms.set(name,aliases[0]);
  }
  function register(pairs){
    const known=new Set();
    for(const [name,en] of pairs){
      known.add(name);
      if(skip.has(name)||["管理学","物理学","地质学","化学","能源","医学","地球科学","计算机","统计学","矿坑","矿山","矿井","脆弱性"].includes(name)||!en)continue;
      const preferred=labels.get(key(en))||labels.get(key(name))||name;
      add(preferred,en);
      add(preferred,name);
    }
    const names=[...labels.keys()].filter(t=>hasHan.test(t)).sort((a,b)=>b.length-a.length);
    chinese=new RegExp(names.map(t=>t.replace(/[.*+?^{}()|[\]\\$]/g,"\\$&")).join("|"),"gi");
    return [...searchTerms].filter(([name])=>!known.has(name));
  }
  register([]);
  function concept(text){
    const k=key(text);
    return labels.get(k) || (k.endsWith("s")&&labels.get(k.slice(0,-1))) ||
      (k.endsWith("ies")&&labels.get(k.slice(0,-3)+"y")) || "";
  }

  // Match complete words to avoid false hits such as 'AI' within 'rainfall'.
  function scan(text,hit){
    if(!text)return;
    if(hasHan.test(text))for(const m of text.matchAll(chinese)) hit(labels.get(key(m[0])),m.index);
    for(const row of text.matchAll(/[\p{Script=Latin}0-9]+(?:[’']s)?(?:[ \t_‐-―−/-]+[\p{Script=Latin}0-9]+(?:[’']s)?)*/giu)){
      const words=key(row[0]).split(" ");
      for(let i=0;i<words.length;i++){
        let phrase="";
        for(let j=i;j<words.length && j<i+maxWords;j++){
          phrase+=(j>i?" ":"")+words[j];
          const label=labels.get(phrase)||(phrase.endsWith("s")&&labels.get(phrase.slice(0,-1)))||
            (phrase.endsWith("ies")&&labels.get(phrase.slice(0,-3)+"y"));
          if(label && phrase!=="leakage" && (!/^(?:grace|rag|gan)$/.test(phrase)||row[0].includes(phrase.toUpperCase())))hit(label,row.index+i);
          if(!prefixes.has(phrase))break;
        }
      }
    }
  }
  const noise=/^(?:other|miscellaneous|general|unknown|none|null|unclassified|n\/a|undefined|keywords?|articles?|research|reviews?|stud(?:y|ies)|analys[ie]s|method(?:s|ology)?|model(?:s|ling|ing)?|results?|cases?|data|dataset|open access|human[s]?|male|female|adult|aged|animals?|introduction|background|approach|evaluation|performance|effect|impact|system|theory|science|technology|research article|journal article|preprint|其他(?:学科|研究)?|综合学科|来源未标注|预印本|推荐|首页|关键词|相关研究|研究|分析|方法|结果|现状|问题|对策|模型|数据|综述|影响|机制|效果|应用|文献|理论|实验|进展|综合|发展)$/i;
  const useless=/https?:|www\.|\.org\/|10\.\d{4,}\/|[@<>{}=\\]|(?:^|\s)(?:AND|OR|NOT)(?:\s|$)|[\uFFFD]/;
  const generic=/^(?:(?:recent|narrative|comparative|novel|efficient|improved|new|integrated|general|comprehensive|multi.criteria|spatiotemporal|defensive|experimental|empirical|practical|systematic|different|unified|theoretical|alternative|proposed|innovative)\s+)*(?:survey|development|design|tool|methodolog(?:y|ie)|framework|problem|expression|characteristic|cause|species|progress|concept|advancement|principle|challenge|feature|solution|prediction|variability|taxonomy|prospect|comparison|technique|procedure|system|application|factor|approach|parameter|metric|measure|perspective|example|contribution|paper|data|result|review|insight|analysis|investigation|model|classification|assessment|optimization|conclusion|future direction|technology|strateg(?:y|ie)|integrated|integrity|institutional|secure|detect|principled|analyzing|comparing|need|aspect|recommendation|case stud(?:y|ie))s?$/i;
  function useful(t){
    return !!t && (t.length>=2||/^[砷氚氟氡]$/.test(t)) && /\p{L}/u.test(t) && !noise.test(t) &&
      !useless.test(t)&&!generic.test(t)&&!/^(?:implications?|concerns?|evidence|considerations?|et al|available|strategic|abstracts?|discussion|supplementary material|information)$/i.test(t);
  }
  function short(t){
    return useful(t) && t.length<=(hasHan.test(t)?12:30) && t.split(" ").length<=4 && !/[;!?,:，。？；！：、]/.test(t);
  }
  function sourceList(values){
    const out=[],seen=new Set();
    for(const input of array(values).slice(0,24)){
      const value=clean(input?.display_name||input);
      if(!useful(value)||value.length>80||seen.has(key(value)))continue;
      seen.add(key(value));out.push(value);
      if(out.length===10)break;
    }
    return out;
  }
  const similar=[
    "人工智能 机器学习 深度学习 神经网络 深度神经网络 可解释机器学习 可解释AI",
    "神经网络 图神经网络 图卷积网络","神经网络 卷积神经网络","神经网络 物理信息神经网络",
    "生成式AI 生成式人工智能 人工智能","语言模型 大语言模型 多模态大模型 小语言模型",
    "地表水与地下水 地表水 地下水","人工回灌 地下水补给","水文地球化学 水化学 地球化学",
    "地下水 地下水位 地下水埋深","盐化 盐渍化","海水入侵 咸水入侵",
    "地面沉降 地表形变","地表水与地下水 河流与地下水","污染修复 地下水修复 生物修复",
    "太阳能电池 光伏 太阳能","机器人 机械臂","癌症 肿瘤","降雨 降水","遥感 卫星观测",
    "图像分割 语义分割 实例分割","地球物理 电阻率成像","数值模拟 仿真",
    "异质性 非均质性","地下水洪涝 洪水","含水层储热 储热 储能","地下水模型 地下水流",
    "地下水补给 补给","地下水模型 水文地质模型","水文地质 地下水",
    "太阳能电池 钙钛矿光伏","人工智能 神经网络 图神经网络","遥感 InSAR","地下水测年 地下水年龄",
    "地下水 地下水质 地下水水质","河流 河水","水质 地下水质 地下水水质 水质指数",
    "时序知识图谱 知识图谱补全 知识图谱","机器学习 人工智能 深度学习 深度学习模型",
    "地下水污染 地下水污染物","矿山开采 露天开采","高等教育 教育学"
  ].map(s=>new Set(s.split(" ")));
  function overlap(a,b){
    const x=key(a),y=key(b);
    if(x===y || (concept(x)&&concept(x)===concept(y)))return true;
    if(x.length>=2 && y.length>=2 && (x.includes(y)||y.includes(x)))return true;
    return similar.some(group=>group.has(a)&&group.has(b));
  }
  const boundaries=/\b(?:a|an|the|and|or|to|from|of|on|under|via|by|with|without|their|at|into|through|that|using|based|use|between|within|in|for|as|than|its|this|these|over|across|against|how|what|who|which|why|when|where|new|novel|towards?|beyond|improving|improved|understanding|assessing|evaluating|exploring|investigating|predicting|comparative|analysis|review|study|assessments?|evaluation|applications?|effects?|impacts?|influence|challenges?|research|potential|role|changes?|evidence|insights?|case|approach|methods?|models?|are|is|can|do|does|has|have|was|were)\b|[,:;…!?.()[\]{}|/，。；：？！、（）“”]+|及其|中的|基于|面向|利用|关于|针对|通过|如何|以及|关系|分析|评价|研究|影响|进展|作用|机制|应用|探索|问题|策略|方法|[的和与及]/gi;
  function phrases(title,hit){
    for(const piece of title.split(boundaries)){
      const value=piece.replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu,"").trim();
      if(!short(value)||(!hasHan.test(value) && value.length<4 && !/^[A-Z\d]+$/.test(value)))continue;
      if(!/^[\p{L}\d'’+\-‐‑– ]+$/u.test(value) ||
         /^(?:自然|相关|不同|各种|其中|主要|如何|传统|高效|国际|重要性|general|comprehensive|graphical|novel|all you need|attention|experimental|comparison|different|higher|current|multiple|future|practical)$/i.test(value))continue;
      let known=false;scan(value,()=>{known=true});
      if(!known)hit(value);
    }
  }
  function enrich(p){
    if(!p||typeof p!=="object")return p;
    const old=array(Array.isArray(p.categories)?p.categories:p.tags);
    p.categories=[...new Set(old.slice(0,12).flat(2).filter(t=>typeof t==="string"&&t.trim()))].slice(0,12);
    const original=sourceList(p.keywords);
    if(p.keywords!==undefined)p.keywords=original;
    // A generated title can change on the next translation pass. Keep
    // recommendations grounded in the supplied metadata across restarts.
    const title=clean(p.title,650),zh=p.machine?'':clean(p.zh,480);
    const summary=clean(p.abstract,3200)|| (p.basis==="abstract"?clean(p.note,480):"");
    const searchable=s=>" "+key(s.replace(/[^\p{L}\d\s]/gu," "))+" ";
    const titleText=searchable(title+" "+zh), abstractText=original.length?searchable(summary):"";
    const candidates=new Map();
    function offer(label,score,source){
      if(!short(label))return;
      const k=key(label);
      const prev=candidates.get(k);
      if(!prev||score>prev.score)candidates.set(k,{label,score,source});
    }
    function rank(label){
      if(weak.has(label))return -26;
      return Math.min(label.length,7);
    }
    const titleSource="从题名提取", keywordSource="数据库关键词";
    for(const [i,text] of [title,zh].entries()){
      scan(text,(label,pos)=>offer(label,100-4*i+rank(label)-Math.min(pos/80,4),titleSource));
    }
    original.forEach((phrase,i)=>{
      const label=concept(phrase);
      const query=hasHan.test(phrase)?phrase:searchable(phrase);
      const inTitle=titleText.includes(query);
      const inAbstract=abstractText.includes(query);
      // Indexed terms can be broad or noisy. Prefer those independently
      // corroborated by the abstract or title when that text is available.
      const penalty=summary && !inTitle && !inAbstract ? 43:0;
      if(label){
        const prev=candidates.get(key(label));
        if(prev?.source===titleSource)prev.score+=4;
        else offer(label,81+rank(label)-i*.6-penalty,keywordSource);
      }else{
        if(short(phrase))offer(phrase,(inTitle?85:62)-i*.6-penalty,keywordSource);
        scan(phrase,n=>offer(n,65+rank(n)-i*.6-penalty,keywordSource));
      }
    });
    if([...candidates.values()].filter(c=>c.score>=81).length<5){
      const freq=new Map();
      scan(summary,label=>freq.set(label,(freq.get(label)||0)+1));
      for(const [label,n] of freq)offer(label,41+Math.min(5,n)*3+rank(label),"从摘要提取");
    }
    const choose=()=>{
      const picked=[];
      for(const c of [...candidates.values()].sort((a,b)=>b.score-a.score)){
        if(picked.length===4||(picked.length>=2&&c.score<49))break;
        if(picked.length>=2&&weak.has(c.label))continue;
        if(!picked.some(other=>overlap(other.label,c.label)))picked.push(c);
      }
      return picked;
    };
    let picked=choose();
    if(picked.length<2){
      // Preserve a real title phrase in the original language rather than
      // guessing the topic of an unfamiliar field.
      for(const text of [zh,title])phrases(text,t=>offer(t,39,titleSource));
      for(const t of [...p.categories, p.subfield,p.field]){
        const name=clean(t);
        if(name && !/^(?:遥感与AI|污染修复|水文地质勘查|其他学科)$/.test(name)){
          const topic=concept(name)||name;
          offer(topic,topic===p.field?33:43,"学科分类");
        }
      }
      scan(clean(p.journal,180),label=>offer(label,25,"期刊主题"));
      offer(clean(p.place),20,"研究地区");
      picked=choose();
    }
    p.tags=picked.map(c=>c.label);
    seenSources.set(p,new Map(picked.map(c=>[c.label,c.source])));
    return p;
  }
  function source(p,tag){
    if(!p||typeof p!=="object")return "";
    if(!seenSources.has(p))enrich(p);
    return seenSources.get(p)?.get(tag)||"";
  }
  window.XysKeywords=Object.freeze({enrich,source,register});
})();

