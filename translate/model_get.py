import concurrent.futures, hashlib, math, subprocess, pathlib, time
base=pathlib.Path(__file__).resolve().parent
part=base/'cache'/'chunks'
link='https://argos-net.com/v1/translate-en_zh-1_9.argosmodel'
part.mkdir(parents=True,exist_ok=True)
size=70743021
step=2*1024**2
sha='433e7c4f034d87fbe2353161e05f18646d7999452f801a4e1f0378522b9850ab'
def fetch(n):
 start=n*step; end=min((n+1)*step,size)
 f=part/str(n)
 for k in range(6):
  pos=start+(f.stat().st_size if f.exists() else 0)
  if pos==end:return f
  if pos>end:raise ValueError(f)
  with f.open('ab') as fd:
   ret=subprocess.run(['curl.exe','-fsSL','--connect-timeout','10','--max-time','38','--range',f'{pos}-{end-1}',link],stdout=fd)
  if f.stat().st_size==end-start:print(n,'ok',flush=True);return f
  time.sleep(2+k)
 raise ValueError(f)
if __name__=='__main__':
 out=base/'cache'/'argos.zip'
 def verified(f):
  return f.is_file() and hashlib.sha256(f.read_bytes()).hexdigest()==sha
 if verified(out):raise SystemExit(0)
 temp=part/'model.download'
 # Some mirrors ignore Range headers. First try a regular download.
 ok=subprocess.run(['curl.exe','-fsSL','--retry','2','--connect-timeout','15',
                    '--max-time','240',link,'-o',str(temp)]).returncode==0
 if not ok or not verified(temp):
  with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
   files=list(pool.map(fetch,range(math.ceil(size/step))))
  with temp.open('wb') as fo:
   for f in files:fo.write(f.read_bytes())
 if not verified(temp):raise ValueError('OPUS-MT SHA256 mismatch')
 temp.replace(out)
 print('SHA256 ok')
