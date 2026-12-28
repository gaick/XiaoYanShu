// Topic illustrations, not figures or results from the paper. All selection is local.
(() => {
'use strict'
function hash(s){
 let n=2166136261
 for(const c of s)n=Math.imul(n^c.charCodeAt(),16777619)
 // Adjacent drawing coordinates should not all get the same colour or value.
 n=Math.imul(n^(n>>>16),0x7feb352d)
 n=Math.imul(n^(n>>>15),0x846ca68b)
 return ((n^(n>>>16))>>>0)/4294967296
}
const clean=(x,n=160)=>typeof x==='string'?x.slice(0,n).normalize('NFKC').replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,' ').trim():''
const norm=(x,n)=>clean(x,n).toLowerCase().replace(/[-‐‑–—_/]+/g,' ').replace(/\s+/g,' ')
const list=(a,n)=>Array.isArray(a)?a.slice(0,n).map(x=>clean(x)).filter(Boolean):[]
const keyFor=p=>clean(p.doi,300)||clean(p.title,600)||list(p.tags,4).join(' ')

// Match the depicted object, not every remotely associated stock-photo tag.
// For instance, only a subset of "computer vision" photographs depict a
// medical scan. Numbers are geoNNN; tNN means techNNN; @ means a local sketch.
// Specific subjects and tasks outrank general methods like deep learning.
const rules=[
 // Forecasting, attention and the finer application areas seen in the feed.
 // Keep concrete subjects (e.g. MRI, groundwater level) stronger than methods.
 [5.5,/\b(?:time ?series|temporal forecasting|long horizon forecasting|forecast horizon|time dependent sequences?|patchtst|crossformer|autoformer|fedformer|arima|sarima)\b|时间序列|时序预测|时序分析|时序建模/,'@forecast @decompose @windows @multiseries @phase @horizon @lag @patch'],
 [5.8,/\b(?:patchtst|time ?series patch\w*|patch\w* time ?series)\b|时序分块/,'@patch @windows'],
 [4.4,/\b(?:(?<!power )(?<!distribution )(?<!electric )transformers?(?! (?:oil|substations?|faults?|windings?|insulation|protection|maintenance))|self attention|multi head attention|attention mechanisms?|attention is all you need|attention heads?)\b|多头注意力|自注意力|注意力机制/,'@heads @language @matrix @encoder @position @attention @stack @align'],
 [5,/\b(?:retrieval augmented|rag|dense retrieval|semantic search|document retrieval|information retrieval|text retrieval|vector databases?)\b|检索增强|向量检索|语义检索|信息检索|向量数据库/,'@retrieve @embedding @index @rerank @sources @chunks @vectors @neighbors'],
 [5,/\b(?:mixture of experts|moe|expert routing)\b|混合专家|专家路由/,'@experts @route'],
 [5,/\b(?:tokeni[sz]\w*|byte pair encoding|subword\w*)\b|分词器|子词|词元化/,'@tokens @vocab'],
 [4.7,/\b(?:machine translation|cross lingual|multilingual translation|neural translation)\b|机器翻译|跨语言/,'@align @language @encoder'],
 [4.6,/\b(?:vision language|multimodal|multi modal|vlms?|mllms?)\b|视觉语言|多模态/,'@multimodal @fusion @frames @embedding @align @heads'],
 [4.6,/\b(?:image generation|text to image|generative images?|diffusion models?|denoising diffusion|diffusion based|latent diffusion|image synthesis)\b|图像生成|扩散模型|文生图/,'@denoise @diffusion @frames @fusion'],
 [5,/\b(?:image embeddings?|word embeddings?|sentence embeddings?|representation learning|latent space|contrastive learning|dimensionality reduction|t sne|umap)\b|词嵌入|词向量|表示学习|对比学习|潜在空间|降维/,'@embedding @cluster @neighbors @vectors @matrix @community'],
 [5,/\b(?:k means|clustering|dbscan|gaussian mixtures?)\b|聚类|高斯混合/,'@cluster @embedding'],
 [4.5,/\b(?:convolutional neural networks?|cnn[s]?|convolutional layers?|convolutions?)\b|卷积神经网络|卷积层/,'@kernel @features @layers'],
 [4.5,/\b(?:lstm[s]?|rnn[s]?|recurrent neural networks?|gru[s]?)\b|长短期记忆|循环神经网络/,'@recurrent @multiseries @layers'],
 [4.5,/\b(?:reinforcement learning|markov decision|q learning|policy gradient)\b|强化学习|马尔可夫决策/,'@policy @route @tree @reward'],
 [4.6,/\b(?:recommender systems?|recommendation systems?|collaborative filtering|matrix factori[sz]\w*|personalized recommendations?)\b|个性化推荐|推荐系统|协同过滤|矩阵分解/,'@recommend @matrix @embedding'],
 [5,/\b(?:3d reconstruction|3d generation|structure from motion|stereo vision|neural radiance fields?|gaussian splatting|point clouds?|volumetric reconstruction|virtual reality|augmented reality|vr headsets?|extended reality)\b|三维重建|点云|立体视觉|虚拟现实|增强现实|神经辐射场|高斯泼溅/,'@mesh @stereo @voxels @wireframe @cloud @multiview'],
 [4,/\b(?:operating systems?|os kernels?|microservices?|edge computing|distributed computing|cloud edge)\b|操作系统|微服务|边缘计算|分布式计算/,'@stack t4 t19 t37 t75 t95'],
 [5,/\b(?:query optimi[sz]\w*|postgresql|data index\w*|relational databases?|sql queries)\b|查询优化|关系数据库|数据库索引/,'@index @tree @matrix t43 t49'],
 [5,/\b(?:hydraulic conductivity|porous media|porosity|pore scale|permeability|preferential flow|fractured (?:rock|aquifers?)|darcy flow)\b|孔隙率|多孔介质|渗透系数|裂隙水|裂隙含水层|达西流/,'@pores @strata 36 37 83 rocks1'],
 [5,/\b(?:ground ?water storage|aquifer systems?|confined aquifers?|unconfined aquifers?|ground ?water flow|hydrogeological model\w*|piezometr\w*)\b|地下水储量|承压含水层|潜水含水层|地下水流动|水文地质模型/,'@strata @flow @gridwell @depth 1 5'],
 [5,/\b(?:solute transport|contaminant transport|pollution plume|contaminant plume|nitrate leaching|nitrate transport)\b|溶质运移|污染羽|污染物迁移|硝酸盐淋失/,'@plume @pores @filter 10 50'],
 [7,/\b(?:smote|synthetic minority over ?sampling|imbalanced (?:classes|data|classification)|class imbalance)\b|类别不平衡|少数类过采样/,'@sampling'],
 [7,/\b(?:packet routing|routing (?:algorithms?|protocols?)|dynamic routing|communication networks?|network flows?|routing in (?:computer|sensor|wireless) networks)\b|路由算法|通信网络|网络流量/,'@route'],
 [7,/\bsubmarine ground ?water discharge\b|海底地下水排泄/,'@discharge'],
 [7,/\b(?:automata|automaton|state machines?|transition systems?)\b|自动机|有限状态机/,'@automaton @cycles @states'],
 [7,/\b(?:recursive(?:ly defined)? functions?|recursion|binary trees?|decision trees?|recurrences?|parse trees?)\b|递归函数|递归树|二叉树|语法树/,'@tree'],
 [6,/\b(?:sea|salt) ?water (?:encroachment|intrusion|mixing)|saline intrusion|咸淡水混合|海水入侵|咸水入侵/,'@intrusion'],
 [6,/\b(?:surface water.*ground ?water|ground ?water.*surface water|stream aquifer|ground ?water.*river exchange|hyporheic)|地表水.*地下水|地下水.*地表水|潜流带/,'5'],
 [6,/\b(?:acid mine drainage|mine (?:water|drainage)|acid rock drainage)|矿山酸性|酸性矿井|矿井水/,'69 70 71 72'],
 [6,/\b(?:pumping tests?|aquifer tests?|drawdowns?|well hydraulics|pumping effects?|baildown tests?)\b|抽水试验|井内抽提试验|水位降深/,'35 @pump @depth'],
 [7,/\b(?:land|ground|aquifer|surface) subsidence|地面沉降/,'28 29'],
 [6,/\b(?:algal blooms?|eutrophication|cyanobacteria)\b|藻华|蓝藻|富营养化/,'52'],
 [6,/\b(?:salt|saline|hypersaline) lakes?|盐湖/,'42 110 111 112'],
 [6,/\b(?:modflow|ground ?water (?:flow )?model\w*|ground ?water (?:flow )?simulations?)\b|地下水流?模型|地下水数值模拟/,'1 5 @gridwell @flow @strata'],
 [6,/\b(?:ground ?water|aquifer|natural|managed aquifer) recharge|地下水补给|含水层补给|人工回灌/,'54 5 @recharge @basin @flow'],
 [6,/\b(?:ground ?water|aquifer) (?:levels?|heads?|depth|fluctuation|monitoring|table)|\bwater table\b|\bwell depths?\b|井深|地下水位|地下水监测/,'4 7 8 9 11 12 @depth @monitor @wells'],
 [6,/\b(?:ground ?water|aquifer) (?:extraction|abstraction|pumping|withdrawal|depletion)|地下水开采|地下水超采/,'6 30 35 @pump @wells @depth'],
 [6,/\b(?:ground ?water|aquifer|soil) (?:contamination|pollution|remediation)|地下水污染|含水层污染|土壤污染/,'10 50 13 @plume @filter'],
 [6,/\b(?:ground ?water|well water|drinking water|ground ?water resource) quality|地下水质|饮用水质/,'12 13 16 17 @samples @ions'],
 [6,/\b(?:karst|limestone|cave).*(?:chemistry|quality|isotop)|岩溶.*水化学/,'46'],
 [6,/\b(?:center pivot|centre pivot) irrigation|喷灌/,'pp1 32 85 101'],
 [6,/\b(?:ground penetrating radar|gpr)\b|探地雷达/,'2'],
 [6,/\b(?:adcp|acoustic doppler)\b|声学多普勒/,'80'],
 [5,/\b(?:sinkholes?|dolines?)\b|天坑|落水洞|岩溶塌陷/,'59 61 63 64 65'],
 [5,/\b(?:caves?|speleothems?|cenotes?|caverns?)\b|溶洞|石笋/,'cave0 cave1 cave2 46 60'],
 [5,/\b(?:karst\w*|limestones?|carbonate aquifers?)\b|岩溶|喀斯特|石灰岩/,'karst0 cave1 46 58 59 60 61 62 63'],
 [5,/\bartesian\b|自流井|承压水/,'34 41 43 44'],
 [5,/\b(?:spring discharge|karst springs?|groundwater springs?|spring water)\b|泉流量|岩溶泉|泉水/,'14 15 39 62'],
 [5,/\b(?:boreholes?|drill(?:ing)?|well logs?)\b|钻探|钻孔|钻井|测井/,'47 48 81 82'],
 [5,/\b(?:hydrochem\w*|hydrogeochem\w*|water chemistry|water quality|water sampling|water (?:pollution|contaminants?))\b|水化学|水文地球化学|水质|水样/,'13 15 16 17 20 46 @samples @ions @piper'],
 [5,/\b(?:isotop\w*|deuterium|tritium)\b|同位素|氘|氚/,'67 68'],
 [5,/\btracers?\b|示踪/,'38'],
 [5,/\b(?:permafrost|active layer thaw)\b|冻土/,'57'],
 [5,/\b(?:geothermal|hot springs?|hydrothermal)\b|地热|温泉/,'3 33 56'],
 [5,/\b(?:oil wells?|petroleum|shale gas|crude oil|hydraulic fracturing)\b|页岩气|石油|油井|水力压裂/,'49 51 43'],
 [5,/\b(?:glaci\w+|ice sheets?|ice caps?)\b|冰川|冰盖/,'glacier0 glacier1 glacier2 104 105'],
 [5,/\b(?:river delta|deltas|estuari\w*|sediment plume)\b|三角洲|河口/,'21 26 93 94 95 96'],
 [5,/\b(?:precipitation|rainfall|meteorolog\w*|storm forecasts?|weather forecasts?)\b|降雨|降水|气象|天气预报/,'8 t51'],
 [5,/\b(?:forest fires?|wildfires?|postfire)\b|山火|森林火灾/,'18'],
 [5,/\b(?:irrigat\w*|irrigated lands?)\b|灌溉/,'pp1 27 30 31 32 84 85 101'],
 [5,/\b(?:floods?|flooding|inundation|floodplains?)\b|洪涝|洪水|内涝/,'76 98 99 103'],
 [5,/\b(?:droughts?|water scarcity|desiccation)\b|干旱|缺水/,'earth0 earth1 40 53 79 86 87 92'],
 [5,/\b(?:streamflow|stream flow|river discharge|stream gaug\w+|stream gage\w*|river flow|runoff)\b|河流流量|径流|水文站/,'22 23 25 73 74 76 77 79 80'],
 [5,/\b(?:soil moisture|soil profile|stratigraph\w*|porous media|litholog\w*|sediment cores?|core samples?)\b|地层|多孔介质|沉积物|土壤含水|岩芯/,'36 37 83 rocks1'],
 [5,/\b(?:coastal erosion|shoreline change)\b|海岸侵蚀/,'66'],
 [5,/\b(?:earthquakes?|seismic\w*)\b|地震/,'t40'],
 [5,/\b(?:reservoirs?|dams?)\b|水库|大坝/,'53 97'],
 [4,/\b(?:ground ?water|aquifers?|hydrogeolog\w*|subsurface (?:flow|water)|hydraulic conductivity)\b|地下水|含水层|水文地质|渗透系数/,'1 4 5 7 8 11 12 33 34 35 54 @flow @strata @wells @depth @gridwell @basin'],
 [4,/\b(?:agricultur\w*|farm(?:ers?|land|ing|s)?|croplands?|crop yield|wheat|crops?)\b|农业|农田|农作物|作物产量|小麦/,'pp1 pp2 farms0 farms1 farms2 27 30 31 32 84 98'],
 [4,/\b(?:salinity|salini[zs]ation|brackish)\b|盐度|盐渍化/,'38 42 86 93 94 100 110 111'],
 [5,/\b(?:nitrates?|arsenic|fluoride|pfas|microplastics?|lnapl|heavy metals?|contaminant transport)\b|水污染|污染物|硝酸盐|重金属|微塑料/,'10 13 15 16 17 50 @samples @filter'],
 [4,/\b(?:wastewater|industrial water)\b|污水|废水/,'45'],
 [4,/\b(?:wetlands?|marshes?|mangroves?)\b|湿地|沼泽|红树林/,'wetland0 wetland1 21 96'],
 [4,/\b(?:watersheds?|rivers?|riverine|drainage basins?|catchments?|surface water)\b|河流|流域|地表水/,'px0 px1 19 20 22 73 74 valley0 wetland1'],
 [4,/\blakes?\b|湖泊/,'alps0 alps2 forest0 forest1 forest2 4 53 89 91 104'],
 [4,/\b(?:coast\w*|marine|oceans?|shorelines?|submarine groundwater)\b|海岸|沿海|海洋|海底地下水/,'pm0 pm1 pm2 coast0 coast1 coast2 21 66 93'],
 [4,/\b(?:arid|semiarid|deserts?|dunes?)\b|沙漠|干旱区|沙丘/,'desert0 desert1 88 102 108 109'],
 [4,/\b(?<!random )(?:forests?|forest cover|forestry|deforestation|vegetation)\b|(?<!随机)森林|植被/,'forest0 forest1 forest2 wetland0 wetland1 11'],
 [4,/\b(?:volcan\w*|lava)\b|火山/,'px2 3 55 56'],
 [4,/\b(?:snow\w*|winter storm)\b|积雪|融雪/,'glacier0 9 75 77 78 106 t51'],
 [4,/\b(?:soil|sediments?|geolog\w*|outcrop\w*)\b|土壤|岩石|地质构造/,'36 37 50 83 rocks0 rocks1'],
 [4,/\b(?:urban|cities|city|urbanization)\b|城市|城镇化/,'city0 city1 103 t46'],
 [3,/\b(?:remote sensing|landsat|sentinel [12]|insar|satellite imagery|earth observation)\b|遥感|卫星影像/,'26 86 89 93 94 96 98 99 101 104 t46'],
 [3,/\b(?:climate|global warming)\b|气候|全球变暖/,'8 53 105 t16 t51'],
 [3,/\b(?:hydrolog\w*|water resources)\b|水文过程|水文学|水资源/,'5 8 22 25 54 73 74'],

 // Computing and applied sciences. Avoid matching "graph" in "geography",
 // "star" in "start", "cloud computing" in "point cloud", etc.
 [6,/\b(?:traffic signs?|road signs?|traffic lights?)\b|交通标志|交通标识|路牌|交通信号灯/,'@sign'],
 [6,/\b(?:handwrit\w*|mnist|handwritten digits?|optical character recognition|document recognition|ocr)\b|手写|光学字符识别|文档识别/,'@digits'],
 [6,/\b(?:brain tumou?rs?|mri|magnetic resonance imaging|cerebral|neuroimaging|brain imaging)\b|脑肿瘤|脑部|磁共振成像|脑影像/,'t20 t54 t61 t67'],
 [6,/\b(?:medical imag\w*|medical segmentation|radiology|radiological)\b|医学影像|医学图像|放射科/,'t20 t54 t61 t67'],
 [6,/\b(?:plant|leaf|crop) (?:disease|detection|classification|recognition|segmentation)|植物病害|作物病害|叶片识别/,'t2'],
 [6,/\b(?:self driving|autonomous driving|driverless|autonomous vehicles?|vehicle detection|pedestrian detection)\b|自动驾驶|车辆检测|行人检测/,'t86 t90 train1'],
 [6,/\b(?:robot(?:ic)? (?:arms?|hands?|grasps?)|robot(?:ic)? grasping|robot(?:ic)? manipulation|grippers?|dexterous)\b|机械臂|机械手|抓取|灵巧手/,'bot0 t5 t17 t33 t50 t53 t65 t74'],
 [6,/\b(?:code generation|program repair|code completion|compiler\w*|source code|program synthesis)\b|编译器|代码生成|代码补全|程序修复|源代码/,'code0 code1 code2 t1 t8 t82 t85 t88'],
 [6,/\b(?:drone\w*|uavs?|unmanned aerial\w*)\b|无人机/,'t39 t84 t89 t96 t98'],
 [6,/\b(?:organ on a chip|microfluid\w*)\b|器官芯片|微流控/,'t24 t47 t63'],
 [6,/\b(?:fiber optic\w*|optical communications?|photonic\w*)\b|光纤|光通信|光子学/,'t23 t27 t41 t58 t59'],
 [6,/\b(?:genomic\w*|genes?|genetic variants?|dna|rna|genome\w*|sequencing|bioinformatics|transcriptom\w*)\b|基因|测序|生物信息/,'t10 t28 t62 t72 t97'],
 [6,/\b(?:gpus?|graphics processing units?)\b|图形处理器|显卡/,'t3 t18 t32 t48 @cooler @silicon @memory @threads @die'],
 [5,/\b(?:traffic flows?|urban traffic|road traffic|traffic congestion|intelligent transportation|pedestrians?)\b|道路交通|交通流|交通拥堵|行人/,'train0 train1 t90'],
 [5,/\b(?:robot\w*|manipulators?)\b|机器人/,'bot0 bot1 t5 t12 t17 t21 t25 t33 t44 t45 t50 t65 t74'],
 [5,/\b(?:lidar|laser scanning|point clouds?)\b|激光雷达|点云/,'t30 t86'],
 [5,/\b(?:virtual reality|augmented reality|vr headsets?)\b|增强现实|虚拟现实/,'t6'],
 [5,/\b(?:black holes?|neutron stars?|galax\w*|cosmolog\w*|astronom\w*|astrophysic\w*)\b|黑洞|星系|天文|中子星/,'space0 t38 t60'],
 [5,/\b(?:navier stokes|computational fluid dynamics|turbulence|turbulent flow|fluid mechanics)\b|流体力学|湍流/,'t6 t22 t56'],
 [5,/\b(?:data cent(?:er|re)s?|cloud computing|supercomput\w*|high performance computing|servers?|databases?)\b|数据中心|超级计算|云计算|服务器|数据库/,'datacenter0 datacenter1 datacenter2 t4 t9 t19 t37 t43 t49 t77 t91'],
 [5,/\b(?:gis|geospatial|urban mapping)\b|地理信息系统|城市建模/,'t46 26 94 96 101'],
 [5,/\b(?:aerosols?|particulate matter|air pollution)\b|气溶胶|空气污染/,'t16'],
 [5,/\b(?:nuclear magnetic resonance|nmr|geophysical surveys?|electrical resistivity)\b.*(?:aquifers?|groundwater|rock|soil)|\b(?:aquifers?|groundwater|sandstone|hydraulic conductivity).*(?:nmr|nuclear magnetic resonance|electrical resistivity)\b|电阻率成像/,'36 47 83'],
 [5,/\b(?:wireless|antennas?|5g|6g|wifi|wi fi|radio frequency|mimo)\b|无线|天线|射频/,'t42 t64 t76 t92 t102 @antenna'],
 [5,/\b(?:internet of things|iot|microcontrollers?|arduino|embedded systems?)\b|物联网|嵌入式|单片机/,'t42 t75 t95'],
 [5,/\b(?:cpus?|microprocessors?|chipsets?|semiconductors?|integrated circuits?|fpga|asics?|hardware|chips?|electronic circuits?|processors?|computer architecture)\b|芯片|微处理器|半导体|集成电路|硬件/,'chip0 chip1 chip2 t15 t52 t68 t69 t79'],
 [5,/\b(?:microscop\w*|fluorescen\w*|cell cultures?|tumou?rs?|cancer|biomedical|biotechnolog\w*)\b|显微镜|荧光|肿瘤|癌症|生物技术/,'bio0 bio1 t47 t73'],
 [5,/\b(?:mri scanner|ct scanner)\b|核磁共振设备/,'t61 t67'],
 [5,/\b(?:cyber\w*|malware|intrusion detection|phishing|network security|denial of service|ransomware)\b|网络安全|恶意软件|入侵检测|网络钓鱼/,'t83 t87 t43 @security'],
 [5,/\b(?:speech recognition|speech synthesis|voice activity|spoken language|automatic speech|speech processing|speech separation|text to speech|voice recognition|acoustic signals?|audio|speech enhancement)\b|语音|音频|声学信号/,'@sound @spectrogram @harmonics @wave @frequency @framesound'],
 [5,/\b(?:protein\w*|biolog\w*|molecular biology|bacteria\w*|microbial)\b|蛋白质|微生物|细菌/,'bio0 bio1 t62 t73'],
 [5,/\b(?:solar cells?|photovoltaic\w*|solar panels?)\b|光伏|太阳能电池/,'@solar'],
 [4,/\b(?:computer networks?|network traffic|ethernet|distributed systems?|packet routing)\b|网络流量|计算机网络|分布式系统/,'t83 t87 t43 datacenter1'],
 [4,/\b(?:programming|software|github|web development|debugging|javascript|python code)\b|软件|编程|程序设计/,'code0 code1 code2 t1 t8 t82 t85 t88'],
 [4,/\b(?:object detection|image recognition|image classification|image segmentation|computer vision|imagenet|yolo\w*|visual tracking)\b|计算机视觉|图像分割|目标检测|图像分类/,'t2 t14 t21 t99 @features @frames @kernel'],
 [4,/\b(?:large language models?|language models?|llms?|chatgpt|gpt\w*|chatbots?|natural language|nlp|machine translation|tokenization|text generation|text classification|question answering|retrieval augmented generation)\b|语言模型|自然语言|文本生成|机器翻译|多模态大模型|问答系统/,'@language @tokens @vocab @align @matrix @heads @encoder @position @attention @branch @embedding @stack'],
 [4,/\b(?:graph neural networks?|(?:knowledge |hyper)graphs?|graphs?|graph theory|graph learning|graph convolution\w*|social networks?|gnns?)\b|图神经网络|知识图谱|图卷积|图论|社交网络/,'@graph t7 neurons0 @cluster @community @route'],
 [4,/\b(?:quantum\w*|atomic clocks?)\b|量子|原子钟/,'t35'],
 [4,/\b(?:education\w*|student\w*|learning outcomes|teaching)\b|教育|学生|教学/,'t93 t103'],
 [4,/\b(?:human computer interaction|hci|user interfaces?)\b|人机交互|用户界面/,'t100 t103 bot1'],
 [3,/\b(?:image processing|photography|camera\w*|optics|video surveillance)\b|图像处理|摄影|摄像机|光学/,'lens0 lens1 t99 t29'],
 [3,/\b(?:ai|artificial intelligence|reinforcement learning|deep learning|machine learning|neural networks?|self supervised|neural nets?|random forests?|support vector machines?|svms?|cnns?|rnns?|lstms?)\b|人工智能|机器学习|深度学习|神经网络|强化学习|随机森林|支持向量机/,'t7 t13 neurons0 neurons1 @layers @embedding @matrix @features @stack @cluster'],
 [3,/\b(?:chemistry|chemical analysis|analytical chemistry|laboratory tests?)\b|化学分析|化学实验/,'glasses0 glasses1 glasses2 16 17'],
 [3,/\b(?:statistics|data mining|data science|statistical analysis|bibliometric\w*)\b|数据挖掘|数据科学|统计分析|文献计量/,'t31 @graph']
]
const id=x=>/^\d+$/.test(x)?'geo'+x.padStart(3,'0'):/^t\d+$/.test(x)?'tech'+x.slice(1).padStart(3,'0'):x
const topics=rules.map(([weight,re,ids])=>({weight,re,ids:ids.split(' ').map(id)}))

// Additional direct matches for image labels where the tag describes the
// pictured object unambiguously. Do not match generic labels like "model",
// "spring", "memory", "network", "data", or "computing" in isolation.
const directTags=new Set([
 'hpc','parallel computing','edge computing','neuroscience','haptics','telescope',
 'air traffic','semiconductor','computer architecture','point cloud','uav','aerosol',
 'microcontroller','lidar','antenna','circuit','optical communication','sequencing',
 'drilling','borehole','streamgage','streamflow','sinkhole','estuary','wetland',
 'oasis','dunes','permafrost','cyanobacteria','irrigation','erosion','meltwater',
 'floodplain','plume','glacier','geophysics','geochemistry','hydrothermal'
])
function imageIndex(photos){
 const index=new Map()
 for(const [name,photo] of Object.entries(photos)){
  for(const label of list(photo.tags,24)){
   const tag=norm(label)
   if(!directTags.has(tag))continue
   if(!index.has(tag))index.set(tag,new Set())
   index.get(tag).add(name)
  }
 }
 return index
}

function evidence(p,index){
 // Never let a broad subscription category or a machine translation decide
 // the cover. A topic in both title and chips carries more evidence.
 const title=norm(p.title,680),zh=p.machine?'':norm(p.zh,420)
 const tags=list(p.tags,4).filter(t=>t!==p.field&&(!Array.isArray(p.categories)||
  !['学科分类','期刊主题','研究地区'].includes(window.XysKeywords?.source?.(p,t)))).map(x=>norm(x)).join('\n')
 const keywords=list(p.keywords,6).map(x=>norm(x)).join('\n')
 const summary=norm(p.abstract,1200)
 // An automatically inferred "Transformer" chip can also refer to
 // electrical equipment. Avoid illustrating power systems with attention.
 const electrical=/\b(?:power|electric|distribution) transformers?\b|\btransformers? (?:oil|substations?|faults?|windings?|insulation|protection|maintenance)\b|变压器/.test(title)
 const matches=[]
 for(const topic of topics){
  const {re,weight}=topic
  if(electrical&&topic.ids.includes('@position')&&!re.test(title))continue
  const t=re.test(title),z=!!zh&&re.test(zh),g=!!tags&&re.test(tags),k=!!keywords&&re.test(keywords),a=!!summary&&re.test(summary)
  if(!(t||z||g||k||a))continue
  const quality=t ? 1+(g ? .08 : 0)+(k ? .04 : 0)
                : z ? .92+(g ? .04 : 0)
                : g ? .9+(k||a ? .06 : 0)
                : k&&a ? .8 : k ? (summary ? .42 : .68) : .32
  matches.push({...topic,score:weight*quality})
 }
 for(const tag of new Set((tags+'\n'+(summary?'':keywords)).split('\n'))){
  if(index.has(tag))matches.push({ids:index.get(tag),score:3})
 }
 return matches
}

const sketches=new WeakMap()
function assign(p,name){
 if(name.startsWith('@')||!name){
  sketches.set(p,name.slice(1))
  return ''
 }
 return name
}
// Visually related compositions also need spacing, especially in a batch
// of wells, monitoring studies or water quality papers.
const variants=[
 ['@wells','@depth','@strata','@monitor','@plume','@filter'],
 ['@recharge','@pump','@intrusion'],['@mesh','@cloud'],['@experts','@multimodal'],
 ['@tokens','@vocab'],['@matrix','@recommend'],['@embedding','@cluster','@community'],
 ['@branch','@index'],['@cycles','@states','@automaton'],['@denoise','@diffusion','@frames']
]
const familyById=new Map(variants.flatMap(row=>row.map(name=>[name,row])))
function create(photos){
 const recent=new Map(),family=new Map(),memo=new Map(),index=imageIndex(photos)
 let order=0
 return function choose(p){
  const key=keyFor(p)
  if(key&&memo.has(key))return assign(p,memo.get(key))
  const totals=new Map()
  for(const {ids,score} of evidence(p,index)){
   for(const name of ids){
    if(!name.startsWith('@')&&!photos[name])continue
    const row=totals.get(name)||{best:0,other:0}
    row.other+=Math.min(score,row.best)
    row.best=Math.max(score,row.best)
    totals.set(name,row)
   }
  }
  let peak=0,primary=0
  for(const row of totals.values()){
   // Reward a joint match (e.g. monitoring well + rainfall), but several
   // generic tags cannot outweigh a single, specific research subject.
   row.value=row.best+Math.min(.85,.15*row.other)
   if(row.best>=2.55){
    peak=Math.max(peak,row.value)
    primary=Math.max(primary,row.best)
   }
  }
  let selected='',rank=-Infinity
  for(const [name,row] of totals){
   // One candidate can win all the secondary signals, e.g. wireless
   // equipment also tagged as IoT. Keep equally good primary matches.
   if(row.best<2.55||(row.value<peak*.89&&row.best<primary))continue
   const hit=recent.get(name)
   const age=hit?order-hit.index:Infinity
   // Prefer a fresh illustration across the whole visible row and previous
   // batch. Only compare closely matching candidates, never fill a gap with
   // an unrelated image. Within a small pool, favour the least recent one.
   const discount=age<=5 ? 7+(6-age)*1.1 : age<24 ? 1.55*(24-age)/18 : 0
   // Prefer the sharper image when several candidates describe the same topic.
   const image=photos[name]
   const pixels=image?.w&&image.h?Math.min(image.w,image.h*1.7):740
   const quality=image?.figure?0:Math.max(-.35,Math.min(.12,(pixels-600)/1000))
   const group=familyById.get(name),gap=order-(family.get(group)??-100)
   const variantPenalty=group&&gap<=5 ? .45*(6-gap) : 0
   const value=row.value+quality-discount-variantPenalty-.08*Math.min(6,hit?.count||0)+.15*hash(key+'|'+name)
   if(value>rank){selected=name;rank=value}
  }
  if(selected){
   recent.set(selected,{index:order,count:(recent.get(selected)?.count||0)+1})
   const group=familyById.get(selected)
   if(group)family.set(group,order)
  }
  order++
  if(key){
   memo.set(key,selected)
   if(memo.size>4096)memo.delete(memo.keys().next().value)
  }
  return assign(p,selected)
 }
}


// Compact original vector illustrations for subjects underserved by photos.
// No synthetic observations, measured values, or paper figures are implied.
const palettes=[
 ['#132d41','#78dbd6','#fcba6c'],['#302751','#a5b9ff','#f5a8b1'],
 ['#123b43','#88ddbf','#ffe097'],['#233461','#83cef4','#f7bb88'],
 ['#403042','#f2b79d','#96d5d2'],['#253433','#cddf88','#eaa480']
]
const repeat=(n,draw)=>Array.from({length:n},(_,i)=>draw(i)).join('')
const circle=(x,y,r,c,a=1)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" opacity="${a}"/>`
const box=(x,y,w,h,c,a=1,r=0)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${c}" opacity="${a}"/>`
const path=(d,c,w=2,a=1,f='none')=>`<path d="${d}" fill="${f}" stroke="${c}" stroke-width="${w}" stroke-opacity="${a}" stroke-linecap="round" stroke-linejoin="round"/>`
const escape=s=>s.replace(/[<>&"']/g,c=>'&#'+c.charCodeAt(0)+';')
function atlas(kind,ink,main,accent,rand,white){
 // Decorative shapes carry no measurements. Use no numeric axes or results.
 const snow='#f7f4eb',ocean='#14566a',gold='#e57c45',jade='#3d9d94'
 const pale=['phase','windows','align','vocab','encoder','cluster','frames','stereo','wave','features','policy','frequency','recommend','vectors','sources','cooler','denoise','threads'].includes(kind)
 if(pale)[ink,main,accent]=[snow,ocean,gold]
 let b=box(0,0,600,360,ink)
 const line=(d,c=main,w=3,a=1)=>path(d,c,w,a)
 const fill=(d,c=main)=>path(d,'none',0,1,c)
 const point=(x,y,r=7,c=main)=>circle(x,y,r+3,ink)+circle(x,y,r,c)
 const group=(t,d)=>`<g transform="${t}">${d}</g>`
 const trace=(n,fn)=>'M'+Array.from({length:n},(_,i)=>fn(i).map(v=>+v.toFixed(1)).join(' ')).join('L')
 const π=Math.PI,phase=rand(32)*π
 const wave=(x,t=0)=>Math.sin(x/38+phase+t)+.54*Math.sin(x/14+t)+.14*Math.cos(x/4+t)
 const curve=(y,h,x=50,w=500,t=0)=>trace(101,i=>[x+i*w/100,y+h*wave(i*w/100,t)])
 const tick=(x,y,h)=>line(`M${x} ${y}v${h}`,main,2,.27)
 const tile=(x,y,w,h,c=main,a=1)=>box(x,y,w,h,c,a,5)
 const panel=(x,y,w,h,c=main)=>tile(x,y,w,h,c,.13)+tile(x,y,w,5,c,.8)
 const matrix=(x,y,n,m,s,c=main)=>repeat(n,i=>repeat(m,j=>box(x+i*s,y+j*s,s-3,s-3,i===j?accent:c,i===j?.98:.14+.66*rand(i*m+j),2)))
 const bars=(x,y,n,w=55,c=main)=>repeat(n,i=>tile(x,y+i*21,w*(.45+.55*rand(x+i)),9,c,.82))
 const mountain=(x,y,w,h)=>group(`translate(${x} ${y}) scale(${w/100} ${h/100})`,tile(0,0,100,100,main,.24)+circle(68,28,13,accent)+fill('M0 80L36 25 60 66 75 50 100 83V100H0Z',main))
 switch(kind){

 case 'multiview':
  b+=group('translate(300 178)',fill('M-68 -29L0 -57 68 -29V45L0 73 -68 45Z',main)+fill('M-68 -29L0 0V73L-68 45Z',ink+'63')+fill('M68 -29L0 0V73L68 45Z',ink+'98'))
  for(let i=0;i<4;i++){
   const x=i%2?473:127,y=i<2?94:263
   b+=line(`M${x} ${y}L${i%2?368:232} 154M${x} ${y}L${i%2?368:232} 223`,main,3,.73)
   b+=tile(x-37,y-23,74,46)+point(x,y,16,accent)+circle(x,y,9,ink)
  }
  break
 case 'antenna':
  b+=line('M236 286L300 130 364 286M248 251L331 209H269L352 251Z',main,6)
  for(let i=0;i<4;i++){
   const w=46+39*i,h=31+23*i
   b+=line(`M${300+w} ${130-h}q${h} ${h} 0 ${h*2}M${300-w} ${130-h}q-${h} ${h} 0 ${h*2}`,i%2?main:accent,7,1-.11*i)
  }
  b+=point(300,130,18,accent)
  break
 case 'reward':
  for(let i=0;i<8;i++)for(let j=0;j<4;j++){
   const x=93+59*i,y=89+59*j
   b+=tile(x-26,y-26,52,52,i===7&&!j?accent:main,.24+.55*(i+3-j)/10)
   if(i===7&&!j)b+=point(x,y,12,accent)
   else b+=group(`translate(${x} ${y}) rotate(${i===7||j>0&&rand(j*8+i)>.59?-90:0})`,line('M-12 0H12m-9 -9 9 9 -9 9',ink,4))
  }
  break

 case 'silicon':
  for(let i=0;i<4;i++)b+=group(`rotate(${90*i} 300 180)`,repeat(9,j=>line(`M${224+j*19} 80v-33`,main,6,.68)))
  b+=tile(195,75,210,210,main)+tile(202,82,196,196,ink)+matrix(213,93,8,8,22)
  break
 case 'memory':
  b+=repeat(4,i=>{
   const x=76+i*117
   return panel(x,72,96,92)+matrix(x+12,85,4,4,19)+line(`M${x+48} 164v73`,accent,5)
  })
  b+=tile(68,192,462,12,accent)+repeat(12,i=>tile(70+i*39,232,31,50))
  break
 case 'threads':
  b+=repeat(10,i=>{
   const y=73+i*23,x=158+Math.floor(rand(i)*4)*51,c=i%3?main:accent
   return line(`M61 ${y}H539`,main,2,.26)+tile(x,y-8,157+rand(i+81)*71,16,c)+circle(65,y,7,c)
  })
  break
 case 'cooler':
  b+=tile(86,84,437,192,main,.87)+tile(95,93,419,174,ink)+repeat(22,i=>box(130+i*16,278,11,16,accent))
  for(const x of [202,405])b+=circle(x,180,82,main,.2)+repeat(9,i=>group(`translate(${x} 180) rotate(${40*i})`,fill('M-7 -12Q-40 -36 -12 -76Q14 -61 6 -8Z',main)))+point(x,180,18,accent)
  break
 case 'die':
  b+=group('translate(300 179) scale(1 .48) rotate(45)',tile(-163,-163,326,326,main)+tile(-154,-154,308,308,ink)+repeat(4,i=>group(`rotate(${i*90})`,matrix(-140,-140,4,4,23)+tile(-40,-140,168,53,main,.4)))+tile(-41,-41,82,82,accent))
  break
 case 'neighbors':
  for(let i=0;i<74;i++){
   const x=72+458*rand(i),y=62+232*rand(i+81),near=Math.hypot(x-302,y-174)<97
   if(near)b+=line(`M302 174L${x} ${y}`,accent,2,.6)
   b+=circle(x,y,5,near?accent:main,near?1:.7)
  }
  b+=line('M205 174a97 97 0 1 0 194 0a97 97 0 1 0 -194 0',accent,3)+point(302,174,10,accent)
  break
 case 'vectors':
  for(let i=0;i<12;i++){
   const θ=-.42*π+i*.054*π,c=i===4||i===5?accent:main,h=129+143*rand(i)
   b+=group(`translate(157 246) rotate(${θ*180/π})`,line(`M0 0H${h}m-14 -8 14 8 -14 8`,c,i===4?6:3,.88))
  }
  b+=point(157,246,9,accent)
  break
 case 'rerank':
  for(let i=0;i<6;i++){
   const y=88+i*37,Y=88+[4,2,0,5,1,3][i]*37,c=Y<150?accent:main
   b+=tile(83,y-10,128,19,c)+tile(388,Y-10,128,19,c)+line(`M211 ${y}L388 ${Y}`,c,3,.75)
  }
  break
 case 'sources':
  for(let i=0;i<3;i++){
   const x=65+i*170,c=i===1?accent:main
   b+=panel(x,64,127,130,c)+bars(x+15,84,5,96,c)+line(`M${x+64} 198Q${x+64} 271 300 271`,c,4)
  }
  b+=tile(221,244,158,59,accent)+bars(236,260,2,121,ink)
  break
 case 'chunks':
  b+=tile(96,61,173,238,main,.19)+bars(113,81,10,140)
  for(let i=0;i<3;i++){
   const y=66+i*81,c=i===1?accent:main
   b+=line(`M269 ${y+33}h63m-12 -10 12 10 -12 10`,c)+tile(346,y,149,65,c,.18)+bars(358,y+8,3,121,c)
  }
  break
 case 'wireframe':
  // Project meridians and latitude curves onto a torus.
  for(let i=0;i<29;i++)b+=line(trace(48,j=>{
   const a=i*2*π/29,t=j*2*π/47,r=148+62*Math.cos(t)
   return [300+r*Math.cos(a),180+(.43*r*Math.sin(a)+62*Math.sin(t))]
  }),i%7?main:accent,2,.9)
  break
 case 'denoise':
  b+=mountain(161,63,278,234)
  b+=repeat(15,i=>repeat(10,j=>rand(i*10+j)>i/14?box(161+i*18.6,63+j*23.4,19,24,rand(i*10+j+51)>.51?ink:main,.95):''))
  break
 case 'fusion':
  b+=mountain(68,102,151,155)+bars(387,109,7,134)+line('M188 180H414',accent,4)
  b+=repeat(8,i=>tile(229+i*17,180-42*rand(i),11,84*rand(i),accent))
  break
 case 'forecast':
  b+=tile(342,60,213,240,accent,.08)+tick(342,58,244)
  b+=fill('M342 180Q393 91 450 120T550 67V254Q477 271 427 230T342 180',accent+'42')
  b+=line('M342 180Q393 134 450 173T550 146',accent,6)+line(trace(101,i=>[44+2.98*i,180+42*wave(i*2.98)*Math.min(1,(100-i)/14)]),main,5)+point(342,180,8,accent)
  break
 case 'decompose':
  b+=line(curve(172,53,34,197),accent,5)
  for(const y of [87,180,273])b+=line(`M228 180C288 180 251 ${y} 313 ${y}`,main,2,.56)+tick(313,y-26,52)
  b+=line('M329 112Q424 108 554 62',accent,5)+line(trace(80,i=>[329+i*2.86,180+27*Math.sin(i/4+phase)]),main,4)+line(trace(65,i=>[329+i*3.5,273+35*(rand(i)-.5)]),main)
  break
 case 'windows': case 'patch':
  for(let i=0;i<4;i++){
   const x=42+127*i,c=i===2?accent:main
   if(kind==='patch')b+=panel(x,78,122,127,c)+line(curve(140,27,x+6,110,i),c,4)+line(`M${x+61} 218v28`,c)+tile(x+15,256,92,30,c)
   else b+=tile(x,73,176-i*12,199,main,.08)+tile(x,273-i*42,135,17,c)
  }
  if(kind==='windows')b+=line(curve(161,41),main,5)
  break
 case 'multiseries':
  for(let i=4;i>=0;i--)b+=group(`translate(${i*19} ${253-37*i}) skewY(-5)`,fill(curve(0,22,46,414,i)+`V62H46Z`,ink)+line(curve(0,22,46,414,i),i===2?accent:main,4,.95-i*.09))
  break
 case 'phase':
  for(let r=48;r<=132;r+=28)b+=circle(298,178,r,main,.13)+circle(298,178,r-2,ink)
  b+=repeat(72,i=>group(`translate(298 178) rotate(${5*i})`,line(`M0 -46V-${95+29*wave(i*6)}`,i%18<5?accent:main,4)))
  b+=circle(298,178,14,accent)
  break
 case 'horizon':
  b+=line('M45 223 Q88 260 108 194 T186 202 T267 162',main,5)
  b+=repeat(15,i=>line(`M267 162C330 ${45+i*19} 352 ${205+i*8} 420 ${133+i*11}S520 ${62+i*14} 554 ${53+i*16}`,i===6?accent:main,i===6?6:2,.88))+point(267,162,9,accent)
  break
 case 'lag':
  b+=line(curve(104,27),accent,4)+line('M43 231H557',main,2,.4)
  b+=repeat(27,i=>{const x=51+i*19,y=231-69*Math.cos(i/1.75)*Math.exp(-i/22);return line(`M${x} 231V${y}`,main)+circle(x,y,6,i%5?main:accent)})
  break
 case 'heads':
  for(let i=0;i<3;i++){
   const x=96+i*149
   b+=line(`M300 299Q${x+56} 296 ${x+56} 242V115Q${x+56} 63 300 64`,main,5,.54)
   b+=matrix(x,121,5,5,23,i===1?white:main)
  }
  b+=tile(192,51,216,23,accent)+tile(192,286,216,23,main)
  break
 case 'matrix': case 'recommend':
  b+=matrix(68,80,kind==='recommend'?8:5,8,25)+matrix(403,80,5,8,25)
  b+=line('M288 179h49m-14 -12 14 12 -14 12',accent,6)
  if(kind==='matrix')b+=matrix(213,117,2,5,25,accent)
  else b+=repeat(5,i=>tile(350,83+i*42,22,28,accent))
  break
 case 'encoder':
  for(let i=0;i<7;i++){
   const h=209-Math.min(i,6-i)*53,c=i===3?accent:main
   b+=tile(61+73*i,180-h/2,41,h,c,i===3?1:.88)
   if(i<6)b+=line(`M${110+i*73} 180h15`,main,3)
  }
  break
 case 'position':
  b+=repeat(10,i=>line(trace(127,j=>[48+j*4,79+i*22+9*Math.sin(j/(1.35**i)+phase)]),i===4?accent:main,3,.93))
  break
 case 'attention':
  b+=repeat(9,i=>tile(47+i*57,239,45,29,i===4?accent:main))
  for(let i=0;i<5;i++)b+=line(`M${69+57*i} 227q${(8-i)*28.5} ${-302+46*i} ${(8-i)*57} 0`,i===4?accent:main,3+i/2,.62+i*.09)
  break
 case 'stack':
  for(let i=0;i<4;i++)b+=group(`translate(300 ${247-i*47})`,fill('M-170 0L0 -66 170 0 0 66Z',ink)+line('M-170 0L0 -66 170 0 0 66Z',i===2?accent:main,4)+group('matrix(1 .38 -1 .38 0 -50)',repeat(6,r=>repeat(6,j=>box(r*22,j*22,18,18,i===2?accent:main,.19+.65*rand(r*6+j),2)))))
  break
 case 'align':
  for(let i=0;i<7;i++){
   const y=81+33*i,Y=81+33*[0,2,1,4,3,6,5][i],c=i===3?accent:main
   b+=tile(211-105*rand(i)-43,y-8,105*rand(i)+43,16,c)+tile(389,Y-8,125*rand(i+40)+41,16,c)
   b+=line(`M223 ${y}C303 ${y} 297 ${Y} 377 ${Y}`,c,3,.81)
  }
  break
 case 'tokens': case 'vocab':
  for(let i=0;i<5;i++){
   const y=86+i*41
   let x=kind==='tokens'?52:228
   if(kind==='vocab')b+=tile(54,y,123,23,main,.69)+line(`M187 ${y+12}h23`,accent,4)
   for(let j=0;x<524;j++){
    const w=Math.min(546-x,29+Math.floor(rand(37*i+j)*91))
    b+=tile(x,y,w,24,j%3===0?accent:main,.48+.52*rand(i+70*j));x+=w+7
   }
  }
  break
 case 'branch': case 'index':
  if(kind==='index')b+=bars(49,121,6,88)+line('M146 179H202',accent,4)
  for(let i=0;i<3;i++){
   const x=kind==='index'?214:82,y=81+99*i
   b+=line(`M${x} 180 Q${x+19} ${y} 315 ${y}`,i===1?accent:main,4)
   for(let k=0;k<3;k++)b+=line(`M315 ${y}Q390 ${y} 424 ${y+(k-1)*26}`,main,2)+tile(434,y+(k-1)*26-6,48+45*rand(12*i+k),13,i===1&&k===0?accent:main)
   b+=point(315,y,10,i===1?accent:main)
  }
  b+=point(kind==='index'?214:82,180,14,accent)
  break
 case 'retrieve':
  for(let i=0;i<4;i++)b+=group(`translate(${65+i*46} ${68+i*23})`,tile(0,0,153,161,main)+tile(3,3,147,155,ink)+bars(21,24,6,112))
  b+=line('M370 219L414 175M492 196l54 53',accent,9)+point(455,153,59,accent)+circle(455,153,51,ink)+bars(421,128,3,74,white)
  break
 case 'experts': case 'multimodal':
  for(let i=0;i<3;i++){
   const y=85+i*96,c=i===1?accent:main
   b+=line(`M158 ${y}C286 ${y} 248 180 367 180`,c,i===1?7:3,.89)
   if(kind==='experts')b+=matrix(74,y-35,3,3,24,c)
   else if(!i)b+=mountain(63,y-30,85,64)
   else if(i===1)b+=bars(63,y-23,3,78,c)
   else b+=line(curve(y,17,63,79,2),c,4)
  }
  b+=point(367,180,27,accent)+line('M401 180h37',main,4)+bars(448,139,5,96)
  break
 case 'frames': case 'diffusion':
  for(let i=0;i<4;i++){
   const x=40+i*132,y=kind==='frames'?94+i*20:117
   b+=mountain(x,y,121,127)
   if(kind==='frames')b+=repeat(5,j=>tile(x+j*25,y+135,17,8,main,.5))
   else b+=repeat(9,j=>repeat(8,k=>rand(j*8+k)>(i/3)?box(x+j*13.6,y+k*16,14,16,rand(j*8+k+90)>.52?ink:main,.89):''))
  }
  if(kind==='diffusion')b+=line('M48 87H550m-20 -10 20 10 -20 10M550 277H48m20 -10 -20 10 20 10',accent,4)
  break

 case 'embedding': case 'cluster': case 'community': {
  const centres=kind==='embedding'?[[169,192],[273,111],[425,226]]:[[135,134],[286,234],[455,120]]
  if(kind==='community')b+=line('M135 134L286 234 455 120 135 134',white,2,.65)
  centres.forEach(([x,y],j)=>{
   const c=[main,accent,pale?jade:white][j]
   if(kind==='cluster')b+=circle(x,y,88,c,.1)
   if(kind==='embedding')b+=line(`M260 276L${x} ${y}`,c,3)
   for(let i=0;i<24;i++){
    const t=i*2.4+phase,r=Math.sqrt(i+1)*15,X=x+r*Math.cos(t),Y=y+r*Math.sin(t)*(kind==='embedding'?.54:1)
    if(kind==='community')b+=line(`M${x} ${y}L${X} ${Y}`,c,1.7,.55)
    b+=circle(X,Y,3+4*rand(i+j),c,.79)
   }
   b+=point(x,y,8,c)
  })
  break
 }
 case 'kernel':
  b+=matrix(58,69,8,8,28)+line('M113 152h84v84h-84zM197 152L367 126M197 236L367 235',accent,4)+matrix(371,127,4,4,28)
  break
 case 'features':
  b+=mountain(43,92,157,169)+line('M218 177h55m-18 -15 18 15 -18 15',accent,6)
  for(let i=0;i<4;i++)b+=group(`translate(${294+i*29} ${82+i*21}) skewY(-9)`,tile(0,0,144,153,snow)+matrix(0,0,5,5,29))
  break
 case 'recurrent':
  for(let i=0;i<4;i++){
   const x=82+i*144
   b+=line(`M${x} 113v124M${x-24} 157c-106 -89 106 -89 48 0m-2 -12 2 12 12 -4`,main,4)
   if(i<3)b+=line(`M${x} 180h106m-14 -10 14 10 -14 10`,white,4)
   b+=circle(x,180,32,accent)+tile(x-33,237,66,22,main)
  }
  break
 case 'policy':
  b+=repeat(8,i=>repeat(4,j=>tile(72+i*57,66+j*57,52,52,main,[4,11,16,19,25].includes(i*4+j)?.86:.09)))
  b+=line('M98 92V206H269V149H383V263H497V92m-14 18 14 -18 14 18',accent,8)+point(98,92,13,accent)
  break
 case 'mesh': case 'cloud': {
  const pos=(i,j)=>{const x=i*19-152,y=j*19-152,z=54*Math.sin(x/65+phase)*Math.cos(y/59)+.001*x*y;return [300+.85*(x-y),179+.29*(x+y)-z]}
  if(kind==='cloud'){
   const dots=Array.from({length:3},()=>[])
   for(let i=0;i<27;i++)for(let j=0;j<27;j++){
    const [x,y]=pos(i*16/26,j*16/26)
    dots[(i+2*j)%3].push(`M${Math.round(x)} ${Math.round(y)}v.1`)
   }
   dots.forEach((list,i)=>{b+=line(list.join(''),[main,white,accent][i],4.5)})
  }else for(let i=0;i<17;i++){
   b+=line(trace(17,j=>pos(i,j)),i%8?main:accent,i%8?2:5)
   b+=line(trace(17,j=>pos(j,i)),main,2,.85)
   b+=line(trace(i+1,j=>pos(i-j,j))+trace(i+1,j=>pos(16-j,16-i+j)),main,1.4,.63)
  }
  break
 }
 case 'stereo':
  b+=line('M97 243L300 101 506 243M97 243H506',main,3,.57)
  b+=mountain(237,56,126,118)
  for(const x of [95,505])b+=tile(x-46,216,92,58)+point(x,245,19,accent)+circle(x,245,10,ink)
  break
 case 'voxels':
  for(let i=0;i<6;i++)for(let j=0;j<6;j++)for(let k=0;k<Math.round(1+4*Math.exp(-((i-2)**2+(j-3)**2)/4));k++){
   const c=k===4?accent:main
   b+=group(`translate(${300+40*(i-j)} ${157+14*(i+j)-22*k})`,fill('M-39 0L0 -13 39 0V21L0 34 -39 21Z',ink)+fill('M-39 0L0 -13 39 0 0 13Z',c)+fill('M-39 0L0 13V34L-39 21Z',c+'88')+fill('M39 0L0 13V34L39 21Z',c+'52'))
  }
  break
 case 'cycles': case 'states': {
  const points=kind==='states'?[[120,180],[259,85],[420,85],[490,218],[276,266]]:[[156,126],[342,78],[445,227],[251,276]]
  for(let i=0;i<points.length;i++){
   const [x,y]=points[i],[u,v]=points[(i+1)%points.length]
   b+=line(`M${x} ${y}L${u} ${v}`,main,4)
   b+=group(`translate(${(x+u)/2} ${(y+v)/2}) rotate(${Math.atan2(v-y,u-x)*180/π})`,fill('M-9 -11L12 0 -9 11Z',accent))
  }
  b+=line(kind==='cycles'?'M156 126L445 227M342 78L251 276':'M259 85L276 266M420 85L276 266',main,3,.55)
  points.forEach(([x,y],i)=>{b+=point(x,y,31,i===0?accent:main)+circle(x,y,26,ink)+(i?'':circle(x,y,17,accent))})
  break
 }
 case 'spectrogram':
  for(let i=0;i<24;i++){
   const y=69+i*9
   b+=line(trace(71,j=>[54+j*7,y+7*Math.sin(j/8+phase)+rand(i*17+j)*7]),i%4?main:accent,i%4?4:8,i%4?.38:.96)
  }
  break
 case 'harmonics':
  for(let i=1;i<=6;i++)b+=line(trace(126,j=>[49+j*4,180+104*Math.sin(j*i*π/62.5+phase)/i]),i===1?accent:main,4,.95-i*.07)
  break
 case 'wave':
  b+=repeat(28,i=>line(trace(92,j=>[44+j*5.56,180+Math.sin(j*π/91)**2*105*Math.sin(j/7+phase+i/8)]),i%9?main:accent,i%9?1.7:4,.83))
  break
 case 'frequency':
  b+=line(curve(134,28,43,200),main,4)+line('M224 238L322 150m-23 -3 23 3 -1 23',accent,6)
  for(let i=0;i<18;i++){
   const h=i%5===1?143-i*5:12+rand(i)*38
   b+=tile(351+11*i,251-h,7,h,i%5===1?accent:main)
  }
  break
 case 'framesound':
  b+=line(curve(122,46),main,5)+line('M181 68v126l-89 57M268 68v126L511 251',accent,3)
  b+=repeat(42,i=>{const h=22+rand(i)*68;return tile(91+i*10,259-h/2,6,h,accent)})
  break

 case 'flow': case 'gridwell': case 'basin': case 'depth': case 'monitor': case 'wells': case 'strata': case 'plume': case 'filter': case 'pores': case 'ions': case 'samples': case 'piper': {
  const sky='#e4f2f3',sand='#d7b992',earth='#8e634c',rock='#726c68',aqua='#89ccca',blue='#438ea7'
  const water=(d,c)=>{b+=fill(d+'V360H0Z',c)}
  const shaft=(x,y,h)=>{b+=box(x-11,y,22,h,ocean)+box(x-7,y+4,14,h-8,snow)+box(x-7,y+100,14,h-104,blue)+box(x-17,y,34,7,rock)}
  b=box(0,0,600,360,sky)
  switch(kind){
  case 'pores':
   b+=box(0,0,600,360,aqua)
   for(let i=0;i<6;i++)for(let j=0;j<4;j++){
    const x=112*i+50*(j%2),y=110*j,r=32+rand(4*i+j)*16
    b+=circle(x,y,r+4,earth)+circle(x,y,r,sand)
   }
   b+=line('M24 165C116 130 102 199 190 169 S315 177 354 174S441 139 540 176m-18 -20 18 20 -26 3',ocean,7)
   break
  case 'samples':
   for(let i=0;i<5;i++){
    const x=107+i*95,y=153+rand(i)*75
    b+=line(`M${x-27} 84V251a27 27 0 0 0 54 0V84M${x-34} 84h68`,ocean,6)
    b+=fill(`M${x-20} ${y}q20 9 40 0V250a20 20 0 0 1 -40 0Z`,[jade,gold,blue,sand,ocean][i])
    b+=line(`M${x-12} 119v94`,white,6,.7)
   }
   b+=line('M54 139H551M54 290H551',rock,9)
   break
  case 'ions':
   b=box(0,0,600,360,ocean)
   for(let i=0;i<24;i++){
    const x=78+(i%6)*89+rand(i)*24,y=72+Math.floor(i/6)*68+rand(i+30)*19,c=i%5<2?aqua:sand
    b+=circle(x,y,16+rand(i)*10,c)+line(`M${x-8} ${y}h16`+(i%5<2?'m-8 -8v16':''),ocean,4)
   }
   break
  case 'piper':
   b+=group('translate(300 50)',line('M0 0L73 126 0 252 -73 126Z M-230 252L-157 126 -84 252Z M230 252L157 126 84 252Z',ocean,3)+repeat(4,i=>{
    const k=(i+1)/5,x=73*k,y=126*k
    return line(`M${x} ${y}l-73 126M-${x} ${y}l73 126M${84+x} ${252-y}h${146-2*x}l${-73+x} ${y-126}M-${84+x} ${252-y}h-${146-2*x}l${73-x} ${y-126}`,blue,2,.64)
   }))
   b+=line('M207 279L300 118 393 279',gold,2,.87)
   for(const [x,y] of [[207,279],[393,279],[300,118]])b+=circle(x,y,9,gold)
   break
  case 'flow': case 'gridwell': {
   b=box(0,0,600,360,kind==='flow'?aqua:sand)
   for(let i=0;i<12;i++)b+=line(`M${-130+68*i} 0q140 77 64 183t39 203`,ocean,3,.45)
   if(kind==='gridwell'){
    for(let i=0;i<11;i++)b+=line(`M0 ${i*37}h600M${i*54} 0v360`,snow,2,.86)
    for(let i=0;i<6;i++)b+=circle(324,185,144-21*i,blue,.31)
    b+=circle(324,185,17,ocean)+circle(324,185,10,snow)
   }else{
    for(let i=0;i<6;i++)b+=line(`M-12 ${66*i}C175 ${120+66*i} 203 ${66*i-80} 352 ${66*i} S502 ${66*i-63} 640 ${66*i}`,white,5,.82)
    b+=repeat(5,i=>line(`M331 ${48+66*i}l20 18 -29 5`,ocean,5))
   }
   break
  }
  case 'basin':
   b+=circle(438,93,45,'#f3cd84')
   water('M0 105L91 63 162 158 243 195 343 202 476 129 600 96',sand)
   water('M0 133L91 95 162 177 243 217 343 230 476 151 600 112',earth)
   water('M0 176Q335 315 600 181',aqua)
   water('M0 273Q332 361 600 267',rock)
   b+=fill('M162 158H415L343 202 243 195Z',blue)
   for(let i=0;i<4;i++)b+=line(`M${222+i*50} 177v87m-10 -12 10 12 10 -12`,ocean,4)
   break
  default:
   water('M0 115Q132 70 278 111T600 92',sand)
   water('M0 134Q132 89 278 130T600 111',earth)
   water('M0 150Q132 121 278 157T600 138',sand)
   water('M0 174Q132 158 278 189T600 174',aqua)
   water('M0 268Q238 247 369 284T600 255',rock)
   water('M0 299Q238 269 369 310T600 275',blue)
   if(kind==='strata'){
    water('M0 327Q238 302 369 334T600 303',earth)
    b+=line('M60 212Q213 192 412 237m-15 -16 15 16 -21 5',ocean,6)
    shaft(119,53,205);shaft(499,59,270)
   }else if(kind==='plume'||kind==='filter'){
    b+=tile(75,60,84,35,rock)+line('M119 89V188',gold,9)
    b+=fill('M104 176C148 167 152 186 209 190S338 191 410 235C306 248 148 245 104 176',gold)
    b+=repeat(48,i=>circle(175+rand(i)*185,196+rand(i+22)*34,2.7,earth))
    if(kind==='filter')b+=box(398,150,32,132,rock)+repeat(8,i=>line(`M402 ${162+i*16}h24`,snow,4))+line('M443 235h87m-19 -13 19 13 -19 13',ocean,5)
    else shaft(465,59,202)
   }else if(kind==='wells'){
    for(let i=0;i<5;i++)shaft(98+i*102,66,136+rand(i)*64)
   }else if(kind==='monitor'){
    shaft(113,59,180)
    b+=tile(177,45,352,108,snow)+line(curve(99,24,191,321),ocean,4)+line('M129 65H177',rock,5)
   }else{
    shaft(222,46,186);shaft(412,74,220)
    b+=line('M260 97h36M260 174h36M278 97v77 M452 122h36M452 201h36M470 122v79',ocean,4)
   }
  }
  break
 }
 default:return ''
 }
 return b
}


function art(p){
 const kind=sketches.get(p)||'tag'
 const seed=keyFor(p),rand=i=>hash(seed+'|'+i)
 const [ink,main,accent]=palettes[Math.floor(rand(0)*palettes.length)]
 const white='#f4f7ff'
 const body=atlas(kind,ink,main,accent,rand,white)||classic(kind,p,ink,main,accent,rand,white)
 return svg(kind,body)
}
function classic(kind,p,ink,main,accent,rand,white){
 const grid=repeat(16,i=>path('M'+i*40+' 0v360M0 '+i*40+'h600',main,1,.075))
 let body=box(0,0,600,360,ink)+grid
 switch(kind){
 case 'sampling': {
  // Show interpolation between minority neighbours without inventing measurements.
  const dots=Array.from({length:62},(_,i)=>{
   const a=rand(10+i)*Math.PI*2,r=Math.sqrt(rand(100+i))
   return [194+128*r*Math.cos(a),178+103*r*Math.sin(a)]
  })
  for (const [x,y] of dots)body+=circle(x,y,5,main,.74)
  const points=[[352,135],[429,93],[501,150],[381,226],[468,249]]
  for(const [a,b] of [[0,1],[1,2],[0,3],[2,4],[3,4],[1,3]]){
   const [x,y]=points[a],[u,v]=points[b]
   body+=path(`M${x} ${y}L${u} ${v}`,accent,2,.48)
   const t=.3+.39*rand(127+a+b)
   body+=circle(x+(u-x)*t,y+(v-y)*t,7,accent)+circle(x+(u-x)*t,y+(v-y)*t,4,ink)
  }
  for(const [x,y] of points)body+=circle(x,y,10,accent)
  break
 }
 case 'route': {
  const nodes=[[60,180],[157,81],[154,199],[180,272],[277,108],[291,228],[390,68],[421,173],[413,271],[541,148],[535,254]]
  const routes=[[0,2,4,7,9],[0,1,4,6,9],[0,2,5,7,9]]
  const route=routes[Math.floor(rand(28)*routes.length)]
  for(const [i,j] of [[0,1],[0,2],[0,3],[1,2],[1,4],[2,3],[2,4],[2,5],[3,5],[4,5],[4,6],[4,7],[5,7],[5,8],[6,7],[6,9],[7,8],[7,9],[7,10],[8,10],[9,10]]){
   const hot=route.indexOf(i)>=0&&route.indexOf(j)===route.indexOf(i)+1
   body+=path('M'+nodes[i].join(' ')+'L'+nodes[j].join(' '),hot?accent:main,hot?6:2.4,hot?1:.44)
  }
  nodes.forEach(([x,y],i)=>{
   const c=route.includes(i)?accent:main
   body+=circle(x,y,17,ink)+circle(x,y,14,c)+circle(x,y,10,ink)+circle(x,y,4,c)
  })
  break
 }
 case 'discharge': {
  body=box(0,0,600,360,'#ceebf1')+box(225,142,375,218,'#407b9f')
  body+=path('M0 79 Q93 48 211 128 C288 175 387 177 600 274V360H0Z','none',0,1,'#d4b990')
  body+=path('M0 116 Q106 82 227 149 L379 191 Q212 265 0 267Z','none',0,1,'#74c2be')
  body+=path('M0 240 Q138 229 237 210 T600 281 L600 360H0Z','none',0,1,'#927e65')
  body+=path('M0 264 Q138 249 237 229 T600 305','#dbc199',8)
  for(let i=0;i<3;i++){
   const x=268+52*i,y=156+i*14
   body+=path(`M51 ${135+i*35} Q${x-58} ${158+i*35} ${x} ${y-4}m-13 1 13 -1 0 13`,'#195b61',4)
   for(let j=0;j<9;j++)body+=circle(x+rand(i*20+j)*38,y-rand(100+i*20+j)*20,1+rand(j)*3,white,.74)
  }
  break
 }
 case 'automaton': {
  const line=(d,c=main)=>path(d,c,3)
  const edge=(x,y,deg)=>`<g transform="translate(${x} ${y}) rotate(${deg})">${path('M-13 -6 L0 0 -13 6Z',main,1,1,main)}</g>`
  body+=line('M27 188 H76 M147 169 L245 112 M147 203 L245 253 M317 111 L435 169 M317 254 L435 204 M279 222 V144')
  body+=edge(76,188,0)+edge(245,112,-30)+edge(245,253,28)+edge(435,169,26)+edge(435,204,-24)+edge(279,144,-90)
  body+=line('M489 156 C557 67 606 245 506 201')+edge(506,201,206)
  const names=['0','1','2','3']
  if(rand(2)>.5)names.splice(1,2,'2','1')
  ;[[113,188],[279,97],[279,260],[470,188]].forEach(([x,y],i)=>{
   body+=circle(x,y,37,i===3?accent:main)+circle(x,y,34,ink)+(i===3?circle(x,y,28,accent)+circle(x,y,25,ink):'')
   body+=`<text x="${x}" y="${y+8}" font-family="Georgia,serif" font-style="italic" text-anchor="middle" font-size="26" fill="${white}">q${names[i]}</text>`
  })
  break
 }
 case 'tree': {
  const branch=(x,y,span,level)=>{
   if(level<3)for(const sign of [-1,1]){
    const cx=x+sign*span
    body+=path(`M${x} ${y}L${cx} ${y+69}`,main,2.5,.75)
    branch(cx,y+69,span/2,level+1)
   }
   body+=circle(x,y,18-level*2,ink)+circle(x,y,16-level*2,level===3?accent:main)
   if(level<3)body+=circle(x,y,12-level*2,ink)
  }
  branch(300,66,116+rand(2)*16,0)
  break
 }
 case 'sign': {
  // The task (localising a sign) matters more here than a generic AI label.
  const x=rand(2)>.5?350:138
  body+=box(0,0,600,360,'#92bfd3')+circle(280,80,58,'#e9eff0',.45)
  body+=path('M0 208L110 114 202 187 297 124 381 178 515 104 600 172V360H0Z','none',0,1,'#688990')
  body+=path('M0 186L126 214 289 183 448 206 600 148V360H0Z','none',0,1,'#39746c')
  body+=path('M0 360L278 206H320L600 360Z','none',0,1,'#495666')
  body+=path('M62 360L284 206M538 360L315 206',white,4)+path('M300 326V277M300 253V233M300 221V211',white,6)
  body+=box(x+48,150,9,138,'#becbd1')+circle(x+52,145,49,'#bd392f')+circle(x+52,145,36,white)
  body+=`<text x="${x+52}" y="161" text-anchor="middle" font-weight="700" font-size="43" fill="#1f3446">${rand(8)>.5?50:30}</text>`
  body+=path(`M${x-7} 87h118v116h-118z`,'#94ffca',4)
  break
 }
 case 'intrusion': case 'pump': case 'recharge': {
  const sea=kind==='intrusion'
  body=box(0,0,600,360,'#cce7ed')
  body+=path('M0 124Q95 78 180 115T373 124L600 222V360H0Z','none',0,1,'#d2b58e')
  body+=path('M0 132Q95 84 180 123T372 132L600 230','#a67e51',5,.45)
  body+=path(kind==='recharge'?'M0 164Q150 120 315 165T600 219V360H0Z':'M0 156C126 146 155 164 225 207C291 158 328 162 447 158L600 218V360H0Z','none',0,1,'#74c3c4')
  body+=path('M0 268Q124 244 283 286T600 268V360H0Z','none',0,1,'#897a6f')
  body+=repeat(95,i=>circle(Math.round(rand(i+100)*600),Math.round(209+rand(i+200)*139),2,'#144452',.19))
  if(sea){
   body+=path('M423 146H600V298Q380 333 134 261Q356 248 423 146Z','none',0,1,'#305f99')
   body+=path('M497 226Q411 261 321 261m16 -10l-16 10 16 10',white,5)
   body+=repeat(4,i=>path(`M${438+36*i} 158q9 -6 18 0t18 0`,white,2,.7))
  }
  if(kind==='recharge'){
   body+=repeat(4,i=>path(`M${116+i*76} 69v128m-11 -18l11 18 11 -18`,'#187383',5))
  }else{
   body+=path('M225 239V72h59v19','#305160',19)+path('M225 227V89m-7 12l7 -12 7 12',white,4)
   body+=path('M85 202l94 22m-13 -13l13 13 -18 6','#1a636f',5)
   if(!sea)body+=path('M405 190l-128 35m18 6l-18 -6 12 -14','#1a636f',5)
  }
  break
 }
 case 'digits': {
  const sample=['M0 5l21 -13v64','M0 0Q19 -15 30 0T0 55h35','M0 -5h30l-17 23Q48 33 24 54Q8 64 0 48','M31 53V-6L0 33H44','M32 -5H7L1 20Q42 9 33 41Q24 67 0 48','M0 -4h39L11 58','M13 54Q-23 28 31 16C63 -13 -11 -21 7 9Q20 19 32 25T13 54']
  body+=repeat(6,i=>`<g transform="translate(${36+i*90} ${i%2?139:106}) rotate(${(rand(i)-.5)*12} 35 48)">${box(0,0,76,103,white,.09,8)}<g transform="translate(20 28)">${path(sample[Math.floor(rand(i+1)*sample.length)],main,5)}</g></g>`)
  body+=repeat(6,i=>circle(74+i*90,268,i===2?6:3,accent))
  break
 }
 case 'language': {
  // Alternate between a token attention matrix and token-to-token connections.
  if(rand(14)<.5){
   body+=repeat(8,i=>box(67,72+i*27,35+Math.round(rand(i)*88),12,main,.72,4))
   body+=repeat(8,i=>repeat(8,j=>box(225+j*29,62+i*29,25,25,j===i?accent:main,j>i ? .06 : .24+rand(i*8+j)*.76,3)))
   body+=repeat(8,i=>circle(510,74+i*29,3+rand(i)*6,accent,.8))
  }else{
   body+=repeat(7,i=>repeat(3,j=>{
    const x=82+i*72,y=82+Math.floor(rand(i*3+j)*7)*72
    return path(`M${x} 121C${x} 179 ${y} 181 ${y} 239`,j?main:accent,j?2:3,j ? .3 : .86)
   }))
   body+=repeat(7,i=>box(54+i*72,90,56,32,i===3?accent:main,.87,8)+box(54+i*72,238,56,32,i===4?accent:main,.87,8))
  }
  break
 }
 case 'graph': case 'layers': {
  const nodes=kind==='graph'?Array.from({length:15},(_,i)=>[56+rand(i)*490,68+rand(i+21)*225]):
    [3,5,5,2].flatMap((n,i)=>Array.from({length:n},(_,k)=>[110+i*127,180+48*(k-(n-1)/2)]))
  for(const [x,y] of nodes)for(const [u,v] of nodes)if(kind==='graph'?x<u&&Math.hypot(x-u,y-v)<186:u-x===127)
   body+=path(`M${x} ${y}L${u} ${v}`,main,2,.46)
  nodes.forEach(([x,y],i)=>{body+=circle(x,y,15,ink)+circle(x,y,10,i%3?main:accent)})
  break
 }
 case 'security':
  body+=path('M300 58L398 96V162Q398 240 300 292Q202 240 202 162V96Z',main,6)
  body+=path('M256 167v-24a44 44 0 0 1 88 0v24',white,8)+box(241,155,118,70,main,1,12)+circle(300,180,11,ink)+box(295,180,10,26,ink)
  break
 case 'solar':
  body=box(0,0,600,360,'#e4ddd1')+circle(429,104,51,'#ecae50')
  body+=path('M0 202l133 -54 134 34 211 -50 122 72v156H0Z','none',0,1,'#849e97')
  body+=`<g transform="matrix(1 .09 -.5 .8 97 125)">${repeat(12,i=>repeat(5,j=>box(i*43,j*50,40,47,'#23577b',1,3)))}</g>`
  break
 case 'sound':
  body+=repeat(82,i=>{const h=9+Math.abs(Math.sin(i/9))*rand(i)*205;return box(50+i*6,180-h/2,4,h,i<28?accent:main,.95,2)})
  break
 default: {
  // No subject match: use the paper's own keyword rather than an unrelated scene.
  const good=x=>x&&x.length>1&&!/^(其他(学科|领域|主题)?|综合|未分类|未知|来源未标注|unknown|other|general)$/i.test(x)
  const tag=[...list(p.tags,4),...list(p.keywords,4),clean(p.subfield),clean(p.journal),clean(p.title),clean(p.field)].find(good)||'论文'
  const cut=Array.from(tag),label=cut.length>23?cut.slice(0,22).join('')+'…':tag
  const units=Array.from(label).reduce((n,c)=>n+(/[^\x00-\x7f]/.test(c)?1:.61),0)
  const size=Math.min(55,Math.floor(432/units))
  const x=452+Math.floor(rand(3)*100),y=20+Math.floor(rand(5)*280)
  body=box(0,0,600,360,ink)+repeat(15,i=>path(`M${x-44-i*18} ${y}a${44+i*18} ${44+i*18} 0 1 0 ${88+i*36} 0a${44+i*18} ${44+i*18} 0 1 0 -${88+i*36} 0`,main,1.5,.22))
  body+=box(62,121,46,5,accent,1,2)+`<text x="60" y="201" font-size="${size}" font-weight="600" fill="${white}">${escape(label)}</text>`
 }
 }
 return body
}
function svg(kind,body){
 return `<svg data-cover="${kind}" aria-hidden="true" viewBox="0 0 600 360" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" style="position:absolute;inset:0;pointer-events:none" xmlns="http://www.w3.org/2000/svg">${body}</svg>`
}
window.XysCovers={create,art}
})()
