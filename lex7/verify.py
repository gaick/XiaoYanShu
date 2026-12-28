"""Offline integrity and regression checks for the local bilingual glossary."""
from pathlib import Path
from collections import Counter
import csv,json,hashlib,re

p=Path(__file__).resolve().parent
data=(p/'glossary.tsv').read_bytes()
assert b'\r' not in data and not data.startswith(b'\xef\xbb\xbf')
rows=list(csv.reader(data.decode('utf8').splitlines(),delimiter='\t'))
sources=json.loads((p/'sources.json').read_text(encoding='utf8'))
assert all(len(row)==4 and all(row) for row in rows)
entries={e.casefold():z for e,z,_,_ in rows}
assert len(rows)==len(entries)
assert all(re.search(r'[a-zA-Z]',e) and re.search(r'[\u3400-\u9fff]',z) for e,z,_,_ in rows)
assert {s['id']:s['count'] for s in sources}==Counter(r[3] for r in rows)
checks={'groundwater recharge':'地下水补给','drawdown':'降深','transmissivity':'导水系数','unconfined aquifer':'潜水含水层','hydraulic conductivity':'渗透系数','spring discharge':'泉流量','aquitard':'弱透水层','artificial intelligence':'人工智能','gradient':'梯度','neural network':'神经网络','recall':'召回率','precision':'精确率','data leakage':'数据泄漏','key-value cache':'键值缓存','held-out test set':'留出测试集'}
for key,value in checks.items():assert entries.get(key)==value,(key,entries.get(key))
print(len(rows),'headwords;',len(checks),'terminology checks passed;',hashlib.sha256(data).hexdigest())

