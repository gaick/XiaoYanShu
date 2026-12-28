"""Local CPU translation for Xiaoyanshu, based on XiaoGitPlus translate.py.
MIT copyright (c) 2026 bigww41, see licenses/XiaoGitPlus-LICENSE.txt.
"""
import sys
sys.dont_write_bytecode=True
import json, os, re
from pathlib import Path
for stream in (sys.stdin,sys.stdout,sys.stderr):
    stream.reconfigure(encoding="utf-8",errors="replace")
base=Path(__file__).resolve().parent
os.chdir(base)
# In isolated mode Linux leaves the script's directory out of sys.path.
# Import the bundled helper from this worker's own folder, never the caller's cwd.
if str(base) not in sys.path:
    sys.path.insert(0,str(base))
os.environ["CT2_VERBOSE"]="0"
import ctranslate2
import sentencepiece
import term_engine as guard
hybrid=guard.LocalHybrid()
last_backend="opus"

model=Path("translate-en_zh-1_9")
tokenizer=sentencepiece.SentencePieceProcessor(model_file=str(model/"sentencepiece.model"))
translator=ctranslate2.Translator(str(model/"model"),device="cpu",compute_type="int8",intra_threads=2,inter_threads=1)

vocab={k.lower():v for k,v in (line.split("\t",1) for line in Path("terms.tsv").read_text(encoding="utf-8-sig").splitlines() if line)}
guard.augment(vocab)
# A short section label is different from its use inside a sentence.
labels=set("abstract introduction background methods methodology results discussion conclusions conclusion acknowledgements acknowledgments".split())
terms=re.compile(r"(?<![a-z])(?:"+"|".join(map(re.escape,sorted((t for t in vocab if t not in labels),key=len,reverse=True)))+r")(?![a-z])",re.I)
scientific_tokens=re.compile(r"\b(?:WMT|BLEU|GPU|CPU|BERT|LSTM|ReLU|GELU|CNN|RNN|SVM|GDE|GIS|MODFLOW|RMSE|MAE|NSE|KGE|softmax)s?\b|\b[A-Za-z][₀-₉ₐ-ₜ]+\b")
# Preserve values and their labels together, even in lists of similar metrics.
metrics=re.compile(r"(?<!\w)(?:[a-zA-Z]{1,8}[²₂]?\s*[=<>≤≥≈]\s*)?[+−-]?\d+\.\d+%?(?!\d)")
place_names=re.compile(r"\b(?:Bahr|Wadi|Jabal|Shatt) [Aa]l[- ][A-Z][a-z]+\b")
def label(s):
    section=re.fullmatch(r"((?:\d+(?:\.\d+)*\.?\s+)?)([A-Za-z]+(?:\s+[A-Za-z]+){0,4})[.:]?",s)
    if section and section[2].lower() in vocab:
        return section[1]+vocab[section[2].lower()]
    return None
sentence_break=re.compile(r"(?<=[!?。！？])\s+|(?<!\be\.g\.)(?<!\bi\.e\.)(?<!\bet al\.)(?<!\bFig\.)(?<!\bDr\.)(?<!\b[A-Z]\.)(?<=\.)\s+(?=[A-Z0-9(])|\n+")
han=r"[\u3400-\u9fff]"
def clean(text,original):
    text=text.replace("▁"," ").strip()
    for source,target in [
        ("地下水水平","地下水位"),("地下水补救","地下水修复"),("地下水质量","地下水水质"),
        ("地底沉降","地面沉降"),("喀斯特含水层","岩溶含水层"),("深入学习","深度学习"),
        ("含水层的储存和恢复","含水层储存与回采"),("淡水透镜体体","淡水透镜体"),
        ("支持矢量机","支持向量机"),("决定树","决策树"),("随机林","随机森林"),("机能学习","机器学习"),
        ("渐变助推机","梯度提升机"),("水质质量","水质"),
        ("喀斯特春季","岩溶泉"),("地下水位位","地下水位"),("卡尔曼滤镜","卡尔曼滤波"),
        ("多孔媒体","多孔介质"),("地下水模型型号","地下水模型"),("该型号","该模型"),
        ("培训模型","训练模型"),("出自.","来源"),("解释性物理引导","可解释的物理引导"),
        ("含水层储存和恢复","含水层储存与回采")
    ]:
        text=text.replace(source,target)
    if re.search(r'\bartesian\b',original,re.I):
        text=text.replace('动脉地带','自流区').replace('动脉井','自流井')
    if re.search(r'\bgradient boosting\b',original,re.I):
        text=text.replace('梯度提升 Machine','梯度提升机').replace('渐入','梯度提升')
    if re.search(r'\b(?:aquifer|groundwater|hydrogeolog\w*|region|basin|governorate)\b',original,re.I) and re.search(r'\bdepression\b',original,re.I):
        text=text.replace('萧条','洼地')
    text=re.sub(r'" *([\u3400-\u9fffA-Za-z0-9 -]{1,24}?) *"(?=\s*\([A-Z]{2,6}\))',r'\1',text)
    if re.search(r"\b(?:LLMs?|neural|learning|natural language|computer|software|AI|GPU|language models?)\b",original,re.I):
        for a,b in (("地貌","格局"),("带来了生命","注入了活力"),("学习速率","学习率"),("预先培训","预训练"),("预先训练","预训练"),("研究界现在越来越多地","研究界正逐渐"),("预培训","预训练"),("培训后","后训练"),("培训数据","训练数据"),("基础设施模型","基础模型"),("大语言模型模型","大语言模型")):
            text=text.replace(a,b)
    if re.search(r":\s*(?:a|an)\s+(?:comprehensive\s+)?(?:survey|review)\s*$",original,re.I):
        text=re.sub(r"[:：]\s*(?:一项|一个)?(?:全面)?(?:调查|概览|审查|回顾|评述)$","综述",text)
    if re.search(r"\bLLMs?\b",original,re.I) and not re.search(r"\bLLC\b",original):
        text=text.replace("有限责任公司","大语言模型").replace("法学硕士","大语言模型").replace("律师事务所","大语言模型")
        text=text.replace("大语言模型业绩","大语言模型性能")
    if re.search(r"\b(fine[- ]tuning|fine[- ]tuned)\b",original,re.I):
        text=text.replace("精细调整","微调").replace("精细调节","微调")
    if re.search(r"test[- ]time scaling",original,re.I):
        text=re.sub(r"(试验|测试)时间的?(扩大|扩展|缩放)","推理时扩展",text)
    # Keep the original capitalization of mixed-case acronyms and project names.
    for short in set(re.findall(r"\b[A-Za-z][A-Za-z0-9.-]{1,18}\b",original)):
        if sum(c.isupper() for c in short)>=2:
            text=re.sub(r"(?<![a-zA-Z0-9])"+re.escape(short)+r"(?![a-zA-Z0-9])",lambda _:short,text,flags=re.I)
    text=re.sub(r"(?<="+han+r")\s+(?="+han+r")","",text)
    text=re.sub(r"\s*[,;:]\s*(?="+han+r")",lambda m:{",":"，",";":"；",":":"："}[m.group().strip()],text)
    text=re.sub(r"(?<="+han+r")\s*,\s*","，",text)
    text=re.sub(r"\s+([。，！？；：])",r"\1",text)
    text=re.sub(r"\s*\.$","。" if original.endswith(".") else "",text)
    text=re.sub(r"(?<=\d)-(?=\d{4}年)","–",text)
    if text and original.endswith(".") and not text.endswith(("。","！","？","!","?",")","）")):text+="。"
    return guard.correct(original,text)

def mask(text):
    # Short pseudonyms let the network reorder domain-specific noun groups.
    names={}
    if re.search(r"NZ[A-Z]",text):return text,names
    def add(m):
        if not guard.allow(text,m[0]):return m[0]
        token="NZ"+chr(65+len(names))
        if len(names)>=22:return m[0]
        names[token]=vocab.get(m[0].lower(),m[0])
        return token
    masked=terms.sub(add,place_names.sub(add,metrics.sub(add,text)))
    if not re.search(r"\b(power|electrical|electric|voltage|transformer oil|distribution transformers?)\b",text,re.I):
        masked=re.sub(r"\bTransformers?\b",add,masked)
    return scientific_tokens.sub(add,masked),names

def split_long(s):
    # Do not rely on the decoder's token limit for splitting paragraphs.
    if len(s)<1500 and len(tokenizer.encode(s,out_type=str))<=154:
        yield s
        return
    middle=len(s)//2
    after=middle+middle//2
    before=middle//2
    for pat in [r"(?<=[,;:])\s+",r"\s+"]:
        gaps=list(re.finditer(pat,s[before:after]))
        if gaps:
            middle=before+min(gaps,key=lambda g:abs(before+g.start()-middle)).start()
            break
    for half in [s[:middle].strip(),s[middle:].strip()]:
        if half:yield from split_long(half)

def decode(texts):
    if not texts:return []
    pieces=tokenizer.encode(texts,out_type=str)
    results=translator.translate_batch(pieces,beam_size=3,max_input_length=0,max_decoding_length=384,
                                       no_repeat_ngram_size=4,max_batch_size=18)
    return [tokenizer.decode(r.hypotheses[0]) if len(r.hypotheses[0])<384 else "" for r in results]

def readable_case(s):
    # The model treats long ALL-CAPS titles like a series of abbreviations.
    # Preserve technical symbols and common acronyms, plus the original PDF.
    if not s.isupper() or len(re.findall(r'\b[A-Z]{4,}\b',s))<4:return s
    known=set('AI ML GIS GPS SAR GRACE MODFLOW SWAT LSTM CNN RNN ANN DNN BERT GAN SVM RF KNN XGBOOST LLM LLMS GPT GPU CPU TPU DNA RNA MRI CT PET UAV UAVS RGB NLP NMT RL VLM HCI API SQL FPGA CFD PCA US USA UK EU UN IPCC WHO FAO NASA NOAA USGS GLDAS NDVI DEM VOC PFAS TDS WQI RSE RMSE MAPE MAE AUC ROC'.split())
    def word(m):
        t=m[0]
        return t if len(t)==1 or t in known or scientific_tokens.fullmatch(t) else t.lower()
    out=re.sub(r"\b[A-Z]+\b",word,s)
    return out[:1].upper()+out[1:]

def translate(texts,detail=False):
    global last_backend
    last_backend="opus"
    batches=[]
    for text in texts:
        normalized=readable_case(re.sub(r"[\u2010\u2011\u2012\u2013\u2212]","-",text).strip())
        normalized=re.sub(r"(?<=\d{4})-(?=\d{4}\b)","–",normalized)
        chunks=[list(split_long(s.strip())) for s in sentence_break.split(normalized) if s.strip()]
        batches.append(chunks)
    output={}
    pairs={}
    for chunks in batches:
        for parts in chunks:
            for s in parts:
                if s in output or s in pairs:continue
                if not re.search("[A-Za-z]{2}",s) or re.fullmatch(r"(?:https?://|10\.\d+/)\S+",s):
                    output[s]=s
                elif s.lower() in vocab and guard.allow(s,s) or (len(s)<82 and label(s)):
                    output[s]=vocab.get(s.lower()) or label(s)
                else:pairs[s]=mask(s)
    # Titles stay on OPUS. For reading, send full words and terminology to Hy-MT.
    # Keep a local OPUS path available for missing, unsafe or invalid results.
    if detail and hybrid.full and pairs:
        pending=list(pairs)
        if sum(map(len,pending))<=3800 and len(pending)<=32:
            gloss=[guard.hints(s,terms,vocab) for s in pending]
            result=hybrid.infer(pending,gloss)
            if result:
                for s,raw in zip(pending,result):
                    if not isinstance(raw,str):continue
                    zh=clean(raw,s)
                    if guard.intact(s,zh):
                        output[s]=zh
                        del pairs[s]
                last_backend=('mixed-' if pairs else 'hy-')+hybrid.backend
            else:last_backend='fallback'
        else:last_backend='fallback'
    retry=[]
    for s,result in zip(pairs,decode([x[0] for x in pairs.values()])):
        names=pairs[s][1]
        if names and (not all(result.count(k)==1 for k in names) or re.search(r"NZ[A-Z]",re.sub('|'.join(names),'',result))):
            retry.append(s)
            continue
        for token,value in names.items():result=result.replace(token,value)
        output[s]=clean(result,s) or s
    for s,result in zip(retry,decode(retry)):
        output[s]=clean(result,s) or s
    # Retry lost vocabulary with a less crowded mask before accepting ordinary
    # translation. Reject duplicated or missing tokens and numeric regressions.
    rescue={}
    for s in retry:
        required=guard.hints(s,terms,vocab)
        absent={k.lower():z for k,z in required if z not in output[s]}
        if not absent:continue
        replacements={}
        def remask(m):
            if m[0].lower() not in absent or len(replacements)>=14:return m[0]
            tag="NZ"+chr(65+len(replacements))
            replacements[tag]=absent[m[0].lower()]
            return tag
        rescue[s]=(terms.sub(remask,s),replacements,required)
    for s,draft in zip(rescue,decode([v[0] for v in rescue.values()])):
        _,replacements,required=rescue[s]
        if not all(draft.count(k)==1 for k in replacements):continue
        for k,z in replacements.items():draft=draft.replace(k,z)
        zh=clean(draft,s)
        if guard.intact(s,zh) and sum(z in zh for _,z in required)>sum(z in output[s] for _,z in required):
            output[s]=zh
    # If the model dropped a placeholder and also changed a number on its
    # plain-text retry, translate the surrounding prose independently.
    recover={}
    for s in pairs:
        if not re.search(r'\d\.\d',s):continue
        if sorted(re.findall(r'\d+\.\d+',s))==sorted(re.findall(r'\d+\.\d+',output[s])):continue
        parts=[];pos=0
        for match in metrics.finditer(s):
            parts.extend([s[pos:match.start()],match[0]])
            pos=match.end()
        if pos:
            parts.append(s[pos:])
            recover[s]=parts
    fragments=list(dict.fromkeys(part.strip() for parts in recover.values() for part in parts[::2]
                                 if re.search(r'[A-Za-z]{2}',part)))
    repaired={s:clean(t,s) or s for s,t in zip(fragments,decode(fragments))}
    for s,parts in recover.items():
        output[s]=''.join(repaired.get(part.strip(),part) if i%2==0 else part for i,part in enumerate(parts))
    return ["".join(" ".join(output[s]+("　" if s.lower()=="abstract." else "") for s in parts) for parts in chunks) for chunks in batches]

if __name__=="__main__":
    for line in sys.stdin:
        ticket=None
        try:
            message=json.loads(line.lstrip("\ufeff"))
            ticket=message["id"]
            texts=message["texts"]
            if not isinstance(texts,list) or not all(isinstance(x,str) for x in texts):
                raise ValueError("文本格式无效")
            if len(texts)>256 or sum(len(t) for t in texts)>256000:
                raise ValueError("请分批翻译")
            response={"id":ticket,"ok":True,"texts":translate(texts,message.get("purpose") in ("abstract","pdf")),"backend":last_backend}
        except Exception as e:
            response={"id":ticket,"ok":False,"error":str(e)[:300]}
        print(json.dumps(response,ensure_ascii=False,separators=(",",":")),flush=True)
