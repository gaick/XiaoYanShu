// Original text is immutable. Only translation input and the separate
// Chinese reading layer use this text without inline citation markers.
(() => {
'use strict'
const bracket=String.raw`[\[［]\s*[1-9]\d{0,2}(?:\s*[,;，、；–—−-]\s*[1-9]\d{0,2})*\s*[\]］]`
const numeric=new RegExp(bracket+String.raw`(?:\s*(?:[,;，、；–—−-]\s*)?`+bracket+')*','gu')
const year=String.raw`(?:18|19|20)\d{2}[a-z]?`
const surname=String.raw`(?:\p{Lu}[\p{L}’'-]+(?:\s+(?:de|van|von|der|\p{Lu}[\p{L}’.'-]+)){0,3})`
const author=String.raw`(?:${surname}(?:,\s*${surname}){0,5}(?:\s+(?:and|&)\s+${surname})?(?:\s+et al\.?)?|[\u3400-\u9fff]{2,5}等?)`
const dated=String.raw`${author}(?:\s*[,，]\s*|\s+)${year}(?:\s*[,，]\s*${year})*`
const parenthetical=new RegExp(String.raw`[(（\[]\s*(?:e\.g\.,?\s*|see\s+)?${dated}(?:\s*[;；]\s*${dated})*\s*[)）\]]`,'gu')
function split(value){
 const raw=String(value||''), refs=[]
 const add=(text,at)=>{
  refs.push({text,at})
  return ' '.repeat(text.length)
 }
 let body=raw.replace(numeric,(text,at,source)=>{
  const left=source.slice(Math.max(0,at-65),at),right=source.slice(at+text.length,at+text.length+30)
  // Retain intervals, vectors, units, array indices, cross-referenced
  // equations and code. Never strip a paragraph made of a number.
  if(!left&&!right||/(?:\b(?:interval|range|array|matrix|vector|indices|index|shape|dimension|domain|tensor|eqs?\.?|equations?|figs?\.?|figures?|tables?|steps?|algorithm|section|parameters?|coordinates?|sizes?|lengths?|axis|values?|layers?|bins?|denotes?)|区间|范围|向量|数组|矩阵|公式|方程|等于|取值|属于|图|表|[=<>±×/∈→+^])\s*(?:is|of|was|as|为|是)?\s*$/i.test(left))return text
  if(/(?:^|[^a-zA-Z])(?:[A-Za-z]|[A-Z][a-z]?|[a-zA-Z_]\w*_\w+|arr|idx|vec|nums|mat|data|list|tensor|mask|dist|dp)$/.test(left))return text
  if(/^\s*(?:×|=|≠|≤|≥|[*/<>]|(?:m|kg|km|cm|mm|mol|mg|ppm|nm|Hz|K|s|V|MPa)\b)/.test(right))return text
  if(/[,\-–—]/.test(text)&&/\b(?:in|within|between|over|from|on|of|to)\s*$/i.test(left))return text
  if(!left.trim()&&/^\s*(?:[A-Z]\.\s|[a-z])/.test(right))return text
  return add(text,at)
 })
 body=body.replace(parenthetical,(text,at)=>{
  if(/\b(?:January|February|March|April|May|June|July|August|September|October|November|December|Spring|Summer|Autumn|Winter|Year|Since|Until|From|Before|After|Between|In|During|Table|Figure|Section|Equation|Sample|Period|Data)\b/.test(text))return text
  return add(text,at)
 })
 body=body.replace(/\s+([,.;:!?)），。；：、！？])/g,'$1').replace(/ +/g,' ').trim()
 if(!body||!refs.length)return {body:raw,refs:[]}
 return {body,refs:[...new Set(refs.sort((a,b)=>a.at-b.at).map(r=>r.text.trim()))]}
}
function chinese(value){
 const t=String(value||'').trim()
 if(!/[\u3400-\u9fff]/.test(t))return t
 return t.replace(/[\t\u00a0 ]+/g,' ')
  .replace(/([\u3400-\u9fff）”]) *(?:-- *){1,3}(?=[\u3400-\u9fff“])/g,'$1——')
  .replace(/([\u3400-\u9fff]) +(?=[\u3400-\u9fff])/g,'$1')
  .replace(/\s+([。，、；：！？）])/g,'$1').replace(/([（“]) +/g,'$1')
  .replace(/ *" *([\u3400-\u9fff][^"\n]{0,36}?) *" */g,'“$1”')
  .replace(/ *\(([A-Za-z][A-Za-z0-9\-+/ .]{0,18})\) *(?=[\u3400-\u9fff，。；、,;:.]|$)/g,'（$1）')
  .replace(/([\u3400-\u9fff）”])\s*([,:;!?])\s*/g,(_,s,c)=>s+({',':'，',':':'：',';':'；','!':'！','?':'？'}[c]))
  .replace(/[,;:] *(?=[\u3400-\u9fff“])/g,m=>({',':'，',':':'：',';':'；'}[m[0]]))
  .replace(/\b([A-Z]{2,8}), *(?=[A-Z]{2,8}\b)/g,'$1、')
  .replace(/([\u3400-\u9fff）”])\. *(?=[\u3400-\u9fff“]|$)/g,'$1。')
  .replace(/([，。；：、！？（]) +/g,'$1')
  .replace(/(\d)(?=[\u3400-\u9fff])/g,'$1 ')
  .replace(/([\u3400-\u9fff])(?=[A-Za-z0-9])/g,'$1 ')
  .replace(/([A-Za-z])(?=[\u3400-\u9fff])/g,'$1 ')
  .replace(/^(\d+(?:\.\d+)*[.、]?) *(?=[\u3400-\u9fff])/,'$1 ')
  .trim()
}
// Distinguish model names from electrical equipment. Only apply to machine
// translations, never the text selected from the source page.
function transformerContext(text){
 return /\btransformers?\b/i.test(text)&&
  /\b(?:time[- ]series (?:forecast|predict)|patchtst\b|crossformer\b|self[- ]attention\b|multi[- ]head attention\b|large language models?\b|vision transformer\b|transformer architecture\b|transformer[- ]based neural\b)/i.test(text)&&
  !/\b(?:electri\w*|voltages?|current transformers?|alternating current|windings?|substations?|insulat\w+|dielectric\w*|power transformers?|transformer (?:oil|fault|health|temperature|condition)|magnetic flux|kva|kv|distribution transformers?)\b/i.test(text)
}
function machine(value,source,context){
 if(/变压器/.test(value)&&/\btransformers?\b/i.test(source)&&transformerContext(source+' '+(context||'')))
  value=value.replace(/变压器/g,'Transformer')
 return chinese(value)
}
// Conservative review cues only. Never silently change model output here.
function risk(en,zh){
 if(!zh)return ''
 if(/\b(?:fractures?|fractured|fracturing)\b/i.test(en)&&/骨折/.test(zh)&&/\b(?:rock|packer|boreholes?|aquifer|hydraulic|groundwater|limestone|bedrock|wells?|permeability)\b/i.test(en))return '岩体中的 fracture 通常指裂隙，请核对术语。'
 if(/\bunfilled\b/i.test(en)&&!/(?:未|不|无|没有|空白|留空|空缺)/.test(zh))return '原文含 unfilled，请核对是否保留了“未填补”的含义。'
 if(/\b(?:neither|never|without|no|not|didn’t|didn't)\b/i.test(en)&&!/(?:不|未|并非|无|没|否|非|缺|而非|零|禁止|从来|免|仅|防止|除|拒绝)/.test(zh))return '原文含否定表达，请核对结论的方向。'
 if(/\briver stage\b/i.test(en)&&/舞台|阶段/.test(zh))return 'river stage 通常指河流水位，请核对术语。'
 return ''
}
function engine(b){
 if(!b)return window.XYS_FULL?'全量版':'轻量版'
 if(b==='opus')return 'OPUS-MT'
 if(b==='fallback')return '已回退至 OPUS-MT'
 if(b==='mixed')return '混合翻译'
 return (b.startsWith('mixed-')?'混合翻译':'混元 MT2')+(b.endsWith('vulkan')?' · GPU':b.endsWith('cpu')?' · CPU':'')
}
window.XysType=Object.freeze({split,chinese,machine,transformerContext,risk,engine})
})()
