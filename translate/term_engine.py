"""Shared terminology guard and optional local Hy-MT subprocess. No network."""
import atexit,json,re,os,subprocess,threading,queue,collections,time
from pathlib import Path

# Unqualified everyday senses must not overwrite a translation in another domain.
water=re.compile(r'\b(well[s]?|aquifers?|pumping|stream[s]?|drawdowns?|hydrogeolog\w+|water|groundwater|river[s]?|recharge|baseflow|runoff|borehole[s]?|hydraulic|catchment|spring[s]?|discharge|watershed[s]?|karst|waterborne|fractures?|hydrolog\w+|sediment[s]?)\b',re.I)
finance=re.compile(r'\b(portfolio|trading|assets?|stocks?|markets?|bank|financial|equity|funds?|investors?|profits?|losses|returns)\b',re.I)
compute=re.compile(r'\b(learning|datasets?|parameters?|neural|cpu|gpu|transformers?|inference|architecture|precision|recall|cache|algorithm[s]?|compiler|prediction|regression|tuning|software|data|network[s]?|prompt[s]?|training|detection|accuracy|model[s]?)\b',re.I)
# Only unambiguous, reviewed entries from external lists take part in automatic translation.
def augment(vocab):
    p=Path('supplement.tsv')
    if p.is_file():
        for line in p.read_text(encoding='utf8').splitlines():
            en,zh=line.split('\t')[:2]
            vocab.setdefault(en.lower(),zh)
    return vocab

def allow(src,term):
    key=term.lower()
    if 'drawdown' in key and finance.search(src) and not re.search(r'\b(wells?|groundwater|aquifers?|pumping)\b',src,re.I):return False
    if key in {'pruning','sparsity','generalization','generalisation','generalization error','throughput','tokenization'} and not compute.search(src):return False
    if key in {'storage coefficient','residence time','matrix potential','infiltration','spring flow'} and not water.search(src):return False
    return True

def hints(src,pattern,dictionary):
    result=[]
    for m in pattern.finditer(src):
        term=m[0]
        if not allow(src,term):continue
        zh=dictionary[term.lower()]
        if not any(zh==r[1] for r in result):result.append([term,zh])
    return result[:14]

# Only repair a known wrong sense when its exact source phrase occurs.
fixes=[
 ('drawdown','降深',r'缩编|缩水|下拉(?:时间)?|回撤|抽水量(?=(?:为|不足|低于|小于|约|在|不到|不超过|减少).{0,10}(?:米|m\b))'),
 ('spring discharge','泉流量',r'弹簧放电|春季流量|春季排放|弹簧流量|泉水排放量'),
 ('hydraulic head','水头',r'液压头|水力头|液压水头'),
 ('transmissivity','导水系数',r'透射率|透射度|透过率|透水率'),
 ('hydraulic conductivity','渗透系数',r'液压电导率|水力导率|水力传导率|导水率'),
 ('observation well','观测井',r'观察井'),
 ('gaining stream','得水河流',r'(?:获得的|增益|盈利的)(?:溪流|河流|流量)'),
 ('losing stream','失水河流',r'(?:失去的|损失的|亏损的)(?:溪流|河流|流量)'),
 ('generalization','泛化能力',r'通俗化|通用性|一般化|推广能力'),
 ('held-out test set','预留测试集',r'(?:搁置|暂停|保留|留出)的测试集'),
 ('inference latency','推理延迟',r'推论延迟|推断潜伏期'),
 ('out-of-distribution','分布外',r'分配外|外贡献|分布之外'),
 ('attention module','注意力模块',r'关注模块|注意模块'),
 ('key-value cache','键值缓存',r'密钥值缓存|密钥-值缓存|key-value\s*缓存'),
 ('data leakage','数据泄漏',r'数据泄露'),
 ('recall','召回率',r'召回情况|回忆率'),
 ('precision','精确率',r'精确度|精度'),
]
def correct(src,out):
    low=src.lower()
    for key,zh,wrong in fixes:
        if key not in low or not allow(src,key):continue
        if key=='precision' and not re.search(r'\b(recall|classifier|f1|accuracy|classification)\b',low):continue
        if key=='drawdown' and not re.search(r'\b(well[s]?|pumping|aquifer[s]?|drawdown[s]?)\b',low):continue
        if key=='drawdown' and 'pumping rate' in low and '抽水量' in out:continue
        out=re.sub(wrong,zh,out,flags=re.I)
    return out
def numbers(s):
    s=re.sub(r'(?<=\d)[,，](?=\d{3}(?!\d))','',s)
    return collections.Counter(re.findall(r'[0-9]+(?:\.[0-9]+)?',s))
def intact(src,zh):
    if not zh or re.search(r'NZ[A-V]\b|<\|[^>]{1,60}\|>',zh):return False
    if len(src)>35 and not re.search('[一-鿿]',zh):return False
    if len(src)>70 and len(zh.strip())*10<len(src):return False
    if len(zh)>max(150,2*len(src)):return False
    if numbers(src)!=numbers(zh):return False
    if re.search(r'(\S{4,12})\1{3}',zh):return False
    return True

class LocalHybrid:
    def __init__(self):
        self.p=None
        self.backend=''
        self.failed=False
        self.seq=0
        self.base=Path('hy')
        self.exe=self.base/('HyWorker.exe' if os.name=='nt' else 'HyWorker')
        self.model=self.base/'Hy-MT2-1.8B-1.25Bit.gguf'
        self.full=self.exe.is_file() and self.model.is_file()
        self.lock=threading.Lock()
        self.deadline=0
        # CPU by default on Linux, including WSL and systems without Vulkan.
        self.mode='auto' if os.name=='nt' else 'cpu'
        atexit.register(self.close)
    def close(self):
        with self.lock:
            self.stop()
    def stop(self):
        p,self.p=self.p,None
        if p is None:return
        try:
            if p.poll() is None:
                p.stdin.close()
                try:p.wait(timeout=1)
                except subprocess.TimeoutExpired:p.kill();p.wait(2)
        except OSError:pass
        try:p.stdout.close()
        except OSError:pass
    def idle(self):
        while True:
            time.sleep(15)
            with self.lock:
                if not self.p:return
                if time.monotonic()>=self.deadline:
                    self.stop()
                    return
    def ask(self,src,hints):
        with self.lock:
            if self.failed or not self.full:return None
            if self.p is None:
                self.p=subprocess.Popen([str(self.exe.absolute()),'--model',str(self.model.absolute()),'--backend',self.mode],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
                threading.Thread(target=self.idle,daemon=True).start()
            self.seq+=1
            q=queue.Queue(1)
            def receive(p):
                try:q.put(p.stdout.readline())
                except Exception:q.put(b'')
            self.p.stdin.write((json.dumps(dict(id=self.seq,texts=src,hints=hints),ensure_ascii=False)+'\n').encode('utf8'))
            self.p.stdin.flush()
            threading.Thread(target=receive,args=(self.p,),daemon=True).start()
            resp=json.loads(q.get(timeout=90))
            self.deadline=time.monotonic()+60
            if str(resp.get('id'))==str(self.seq) and not resp.get('ok'):
                return None
            if str(resp.get('id'))!=str(self.seq) or len(resp.get('texts') or [])!=len(src):
                raise ValueError('Invalid local result')
            self.backend=str(resp.get('backend','hybrid'))[:32]
            return resp['texts']
    def infer(self,src,gloss):
        if not src or not self.full or self.failed:return None
        try:return self.ask(src,gloss)
        except Exception:
            self.failed=True
            if self.p and self.p.poll() is None:self.p.kill()
            self.close()
            return None

