from pathlib import Path
import json,psutil,subprocess,time,statistics,random,os,sys,shutil
root=Path(__file__).resolve().parent.parent
d=root/'eval7'
source=json.loads((d/'heldout.json').read_text(encoding='utf-8-sig'))
assert len(source)==32
def dump(name,j):(d/(name+'.json')).write_text(json.dumps(j,ensure_ascii=False,indent=1),encoding='utf8')
def runtime(full):
    return root/('xys7/full' if full else 'translate/portable')
def run(full):
    path=runtime(full)
    engine='hybrid' if full else 'lite'
    p=subprocess.Popen([str(path/'python.exe'),'-I','-u','worker.py'],cwd=path,text=True,encoding='utf8',stdin=subprocess.PIPE,stdout=subprocess.PIPE,creationflags=0x8000000)
    def request(texts,purpose):
        p.stdin.write(json.dumps(dict(id=11,texts=texts,purpose=purpose))+'\n')
        p.stdin.flush()
        a=json.loads(p.stdout.readline())
        assert a.get('ok') and len(a['texts'])==len(texts),a
        return a
    try:
        t=time.perf_counter()
        warm=request(['We compared two models on a separate test dataset.'],'abstract')
        load=time.perf_counter()-t
        print(engine,'warmup',load,warm.get('backend'),flush=True)
        if full:assert warm.get('backend','').startswith('hy-'),warm
        procs=[psutil.Process(p.pid)]+psutil.Process(p.pid).children(recursive=True)
        def cpu():
            times=[pr.cpu_times() for pr in procs]
            return sum(x.user+x.system for x in times)
        runs=[]
        for iteration in range(3):
            results={}
            start=cpu()
            t=time.perf_counter()
            for task,label in [('标题','title'),('正文','abstract'),('长句','pdf')]:
                values=[c for c in source if c['type']==task]
                for i in range(0,len(values),4):
                    group=values[i:i+4]
                    out=request([e['source'] for e in group],label)
                    for c,zh in zip(group,out['texts']):results[str(c['id'])]=dict(text=zh,backend=out['backend'])
            elapsed=time.perf_counter()-t
            cost=cpu()-start
            runs.append(dict(seconds=round(elapsed,3),cpu_seconds=round(cost,3),cpu_percent=round(cost/elapsed/psutil.cpu_count()*100,2)))
            print(engine,iteration,runs[-1],flush=True)
            if iteration==0:dump(engine,results)
        dump(engine+'-cost',dict(load=load,runs=runs))
    finally:
        p.stdin.close()
        try:p.wait(10)
        except subprocess.TimeoutExpired:p.kill()
def blind():
    def read(f):return json.loads((d/(f+'.json')).read_text(encoding='utf8'))
    lite,full=map(read,['lite','hybrid'])
    rng=random.Random(3071194)
    indices=list(range(len(source)));rng.shuffle(indices)
    key={};blind=[]
    for c in source:
        i=str(c['id'])
        a,b=lite[i]['text'],full[i]['text']
        if c['type']=='标题':assert a==b
        key[i]='A' if c['id']-1 in indices[:16] else 'B'
        if key[i]=='A':a,b=b,a
        blind.append(dict(**c,A=a,B=b))
    dump('blind',blind);dump('key',key)
if __name__=='__main__':
    if 'lite' in sys.argv:run(False)
    if 'full' in sys.argv:run(True)
    if 'blind' in sys.argv:blind()

