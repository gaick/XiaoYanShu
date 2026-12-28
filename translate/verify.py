"""Exercise the bundled runtime just as the host does, over anonymous pipes."""
import json, subprocess, time
from pathlib import Path

here=Path(__file__).resolve().parent/'portable'
def verify():
    proc=subprocess.Popen([str(here/'python.exe'),'-I','-u','worker.py'],cwd=str(here),
        stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,encoding='utf-8')
    def request(idx,texts):
        proc.stdin.write(json.dumps({'id':idx,'texts':texts},ensure_ascii=False)+'\n')
        proc.stdin.flush()
        line=proc.stdout.readline()
        assert line,proc.stderr.read()
        r=json.loads(line)
        assert r['id']==idx
        return r
    try:
        start=time.perf_counter()
        lines=['Groundwater levels vary with rainfall in the North China Plain.',
               'A deep learning model can predict groundwater recharge.',
               'Hydraulic conductivity and transmissivity vary greatly across the aquitard.']
        r=request('中文批次',lines*10)
        assert r['ok'] and len(r['texts'])==30,r
        for term,t in zip(['地下水位','深度学习','渗透系数'],r['texts']):assert term in t,t
        print('30 sentences, cold start: %.2fs'%(time.perf_counter()-start),r['texts'][:3])
        assert request(2,['','已有中文','10.1016/j.ejrh.2026.000001'])['texts']==['','已有中文','10.1016/j.ejrh.2026.000001']
        assert request(3,['a',123])['ok'] is False
        assert request(4,[])['texts']==[]
        paragraph=' '.join(lines*12)+' Final water depth is 723 metres.'
        result=request('long',[paragraph])['texts'][0]
        assert '723' in result and result.count('地下水位')>=12
        print('Long text:',len(paragraph),'->',len(result),'characters. Tail retained.')
        test='The models achieved R² = 0.9032, R² = 0.8292 and R² = 0.8184, with RMSE = 4.2161.'
        numeric=request('numeric',[test])['texts'][0]
        assert all(numeric.count(v)==1 for v in ('0.9032','0.8292','0.8184','4.2161')),numeric
        result=request('upper',['GROUNDWATER RECHARGE IN A KARST AQUIFER USING LSTM AND GIS'])['texts'][0]
        assert '地下水补给' in result and 'LSTM' in result and 'GIS' in result,result
    finally:
        proc.stdin.close()
        proc.wait(timeout=10)
        assert not proc.stdout.read()
        err=proc.stderr.read()
        assert not err,err
        assert proc.returncode==0
    print('UTF-8, batching, invalid input recovery, long paragraphs and EOF exit passed.')
if __name__=='__main__':verify()
