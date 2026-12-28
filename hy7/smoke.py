import os,json,sys,pathlib,subprocess,time
d=pathlib.Path(__file__).resolve().parent
p=sys.argv[1] if len(sys.argv)>1 else 'publish/Hy-MT2-1.8B-1.25Bit.gguf'
mode=sys.argv[2] if len(sys.argv)>2 else "cpu"
def gpu():
 return subprocess.check_output(['nvidia-smi.exe','--query-gpu=memory.used','--format=csv,noheader,nounits'],text=True).strip() if mode!='cpu' else 0
env=os.environ.copy()
env['DOTNET_BUNDLE_EXTRACT_BASE_DIR']=str(d/'tmp'/'extract')
start=time.monotonic()
print("Initial MiB",gpu(),flush=True)
w=subprocess.Popen([str(d/'publish/HyWorker.exe'),'--backend',mode,'--model',p], cwd=d, stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True,encoding='utf8',env=env)
try:
 def run(t):
  w.stdin.write(json.dumps(t,ensure_ascii=False)+'\n');w.stdin.flush()
  s=w.stdout.readline()
  print(round(time.monotonic()-start,2),s.strip(),gpu(),flush=True)
  return json.loads(s)
 assert run(dict(id="id", texts=['drawdown'], hints=[[['drawdown','降深']]]))['texts']==['降深']
 assert not run(dict(id="error", texts=1))['ok']
 source='The drawdown at the observation well was less than 0.25 m after 72 hours of pumping.'
 r=run(dict(id=2,texts=[source,'The proposed method reduces peak memory usage by 37% without increasing inference latency.'],hints=[[['drawdown','降深'],['observation well','观测井']],[['inference latency','推理延迟']]]))
 assert r['id']==2 and r['ok'] and '0.25' in r['texts'][0] and '37' in r['texts'][1], r
 w.stdin.close()
 assert w.wait(10)==0
finally:
 if w.poll() is None:w.kill()

