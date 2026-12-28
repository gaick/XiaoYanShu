// Match the subject of the study before choosing a topical illustration.
// No image search request, viewing history or personal data leaves the device.
(() => {
'use strict'
const rules=[
 [/karst|sinkhole|limestone|speleothem|岩溶|喀斯特|溶洞|石灰岩/,'karst cave sinkhole limestone','spring rock geology'],
 [/salt.?water|sea.?water|saline intrusion|海水入侵|咸水入侵/,'intrusion coastal coast estuary','salinity sea delta'],
 [/salini|saline|brackish|盐度|盐渍|咸水/,'salinity salt','coastal lake'],
 [/subsidence|deformation|沉降|形变/,'subsidence deformation','radar urban sinkhole'],
 [/recharge|infiltrat|percolat|补给|入渗/,'recharge discharge spring','aquifer soil well'],
 [/borehole|drill|geophys|resistivit|勘查|钻井|钻孔|物探/,'drilling borehole geophysics exploration','geology well survey'],
 [/artesian|pumping|extracti.*water|groundwater extraction|drawdown|抽水|开采|承压/,'artesian pumping extraction','well monitoring aquifer'],
 [/hydro.?chem|geochem|water quality|physicochemical|水质|地球化学|水化学/,'quality hydrochemistry geochemistry','sampling chemistry laboratory'],
 [/isotop|tracer|同位素|示踪/,'isotope tracer','laboratory chemistry'],
 [/contamin|pollut|nitrate|remediat|pfas|arsenic|fluoride|microplastic|wastewater|污染|硝酸|重金属|修复|废水/,'contamination pollution remediation wastewater','sampling quality laboratory chemistry'],
 [/flood|洪涝|洪水/,'flood floodplain','river streamflow'],
 [/drought|arid|scarcity|desert|干旱|缺水|沙漠/,'drought arid dry','desert oasis'],
 [/irrigat|agricult|cropland|farmland|农业|农田|灌溉/,'irrigation agriculture farm crops','canal soil'],
 [/river|stream|surface water|runoff|watershed|河流|径流|地表水|流域/,'stream river watershed streamflow','gage discharge interaction'],
 [/glaci|permafrost|snow|冰川|冻土|积雪/,'glacier snow ice permafrost','climate mountain'],
 [/climate|warming|rainfall|precipitation|气候|降雨|降水/,'climate weather','drought glacier hydrology'],
 [/reservoir|lake|湖泊|水库/,'reservoir lake','river wetland'],
 [/ecosystem|forest|ecolog|vegetation|biodiversity|wetland|生态|植被|湿地|森林/,'wetland forest vegetation','stream lake'],
 [/geothermal|volcan|地热|火山/,'geothermal volcano volcanic','geology rock'],
 [/\bmines?\b|(?<!data )\bmining\b|矿区|采矿/,'mine mining','drainage rock'],
 [/submarine groundwater|beach|ocean|海底地下水|海岸带/,'coastal coast sea discharge','salinity monitoring'],
 [/stratigr|sediment|litholog|soil|porous|土壤|沉积|地层|多孔/,'soil rock sediment stratigraphy','aquifer geology'],
 [/modflow|numerical simulation|groundwater (?:flow|model)|地下水流|数值模拟/,'modflow numerical aquifer','groundwater geology'],
 [/groundwater (?:level|monitor|depth|table)|water table|地下水位|地下水监测/,'monitoring well level','borehole'],
 [/remote sens|satellite|landsat|insar|grace\b|遥感|卫星/,'remote_sensing satellite radar aerial','map drone'],
 [/ground.?water|aquifer|hydrogeol|地下水|含水层|水文地质/,'groundwater aquifer hydrogeology','well spring monitoring geology',.54],
 [/hydrolog|water resources|水文学|水资源/,'hydrology streamflow','water river'],
 [/(?<!hydro)geolog|geoscience|earth science|(?<!水文)地质|地球科学/,'geology rock','canyon volcano',.6],
 [/robot|manipulation|grasping|机器人|机械臂/,'robotics robot_arm robot_hand manipulation','control autonomous'],
 [/autonomous|self driving|trajectory|navigation|odometry|drone|\buav\b|自动驾驶|无人机|导航/,'autonomous navigation vehicle drone uav','robotics lidar traffic'],
 [/language model|\bllms?\b|\bgpt|natural language|text generation|translation|chatbot|tokeniz|语言模型|自然语言|翻译/,'language_model nlp','ai neural_network code programming'],
 [/segmentation|object detection|computer vision|image |video |visual recognition|图像|视觉|视频|目标检测/,'computer_vision image_recognition imaging segmentation object_detection','camera lens lidar'],
 [/neural network|deep learning|transformer|diffusion model|深度学习|神经网络/,'neural_network deep_learning','ai gpu visualization'],
 [/machine learning|artificial intelligence|reinforcement learning|\bai\b|机器学习|人工智能/,'machine_learning ai','neural_network gpu hpc',.76],
 [/software|programming|source code|bug |compiler|github|debugg|软件|编程|代码/,'software code programming source_code','pc'],
 [/graph|network topology|图论|知识图谱/,'graph','visualization algorithm'],
 [/algorithm|logic|theor|complexity|mathematic|optimization|算法|理论|数学|优化/,'algorithm mathematics math','graph visualization code'],
 [/data science|data mining|visualization|statistics|大数据|数据科学|统计|可视化/,'data_science statistics visualization','graph computing'],
 [/server|cloud computing|database|distributed|data center|operating system|计算机系统|分布式|服务器|云计算/,'server hpc storage cloud system','computing network'],
 [/wireless|5g\b|6g\b|communication|\biot\b|routing|computer network|计算机网络|无线|通信|物联网/,'network iot wireless communication','server electronics'],
 [/(?<!water )security|privacy|cyber|intrusion detection|malware|密码|隐私|网络安全/,'security','code network server'],
 [/chip|\bgpu|\bcpu|processor|circuit|fpga|hardware|semiconductor|芯片|电路|处理器|硬件/,'processor chip gpu circuit hardware','electronics embedded'],
 [/interaction|interface|wearable|augmented reality|virtual reality|交互|虚拟现实/,'hci virtual_reality','pc robotics'],
 [/bioinformatic|genom|\bdna\b|\brna\b|protein|基因|蛋白|生物/,'dna genomics bioinformatics biology','microscope laboratory'],
 [/medical|clinical|cancer|disease|tumor|mri\b|health|医学|临床|癌症|疾病/,'medical_imaging mri medicine medical','microscope biology laboratory'],
 [/psycholog|brain |neuroscience|心理|脑|神经科学/,'brain neuroscience','mri hci'],
 [/astro|stars?\b|galax|planet|black hole|cosmology|天文|星系|行星|黑洞/,'astronomy space galaxy','telescope'],
 [/quantum|physics|photon|物理|量子/,'physics quantum optics','light visualization'],
 [/materials science|nanoparticle|nanomaterial|材料|纳米/,'materials microscopy','microscope chemistry'],
 [/economic|finance|economy|经济|金融/,'economics finance city','urban statistics']
]
const tokens=s=>s.split(' ')
const normalize=x=>String(x||'').toLowerCase().trim().replace(/[\s_-]+/g,'_')
const hash=s=>{let n=2166136261;for(const c of s)n=Math.imul(n^c.charCodeAt(),16777619);return (n>>>0)/4294967296}
const fallback={
 '计算机科学':'computing chip programming server ai software pc visualization',
 '水文地质':'groundwater aquifer monitoring spring well hydrology',
 '环境科学':'wetland river pollution forest sampling quality',
 '地球科学':'geology rock glacier volcano',
 '其他研究':'abstract visualization pc city light'
}
function create(photos){
 const rows=Object.entries(photos).map(([id,r])=>({id,tags:r.tags.map(normalize),used:0,last:-1000}))
 const memo=new Map()
 let order=0
 function choose(p,field=p.field){
  const key=p.doi||p.title
  if(memo.has(key))return memo.get(key)
  const score=new Map()
  const add=(tags,w)=>{for(const t of tokens(tags))score.set(t,Math.max(score.get(t)||0,w))}
  const title=(p.title||'').toLowerCase().replace(/[‐‑–-]/g,' ')
  const subject=[...(p.tags||[]),field].join(' ').toLowerCase()
  const abstract=typeof p.abstract==='string'?p.abstract.slice(0,660).toLowerCase():''
  const water=/ground.?water|hydrogeol|aquifer|irrigation|water quality|地下水|含水层/.test(title)
  for(const [re,main,secondary,weight=1] of rules){
   const w=(re.test(title)?10:re.test(subject)?5.5:abstract&&re.test(abstract)?1.6:0)*weight
   if(!w)continue
   add(main,w);add(secondary,w*.55)
  }
  if(water)add('groundwater aquifer well monitoring',7.5)
  add(fallback[water?'水文地质':field]||fallback['其他研究'],score.size?1.5:4)
  // Rank direct topic matches ahead of nearby topics, then prefer less
  // recently shown illustrations. Keep the same image on a reopened paper.
  let peak=0
  const ranked=rows.map(row=>{
   const values=row.tags.map((t,i)=>(score.get(t)||0)*(i<2?1:i<5?.91:.78)).sort((a,b)=>b-a)
   const cross=water&&row.id.startsWith('tech')&&!row.tags.some(t=>['remote_sensing','satellite','agriculture','geophysics'].includes(t))
   const value=((values[0]||0)+.24*(values[1]||0)+.1*(values[2]||0))*(cross?.32:1)
   peak=Math.max(peak,value)
   return {row,value}
  })
  let best,high=-Infinity
  for(const {row,value} of ranked){
   if(value<peak*.32)continue
   const gap=order-row.last
   const penalty=gap<4?2:gap<12?.82:gap<32?.46:gap<60?.24:0
   const rank=value/Math.max(peak,1)-penalty-.16*Math.min(row.used,6)+.13*hash(row.id+'|'+key)
   if(rank>high){best=row;high=rank}
  }
  best.used++
  best.last=order++
  memo.set(key,best.id)
  if(memo.size>4096)memo.delete(memo.keys().next().value)
  return best.id
 }
 return choose
}
window.XysCovers={create}
})()

