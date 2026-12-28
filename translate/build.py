"""Build an isolated CPU-only Windows runtime. No local pip installs."""
import hashlib, json, os, pathlib, shutil, subprocess, sys, zipfile
from pathlib import Path

HERE=Path(__file__).resolve().parent
CACHE=HERE/'cache'
OUT=HERE/'portable'
MODEL='translate-en_zh-1_9'
PY='python-3.11.9-embed-amd64.zip'
CT='ctranslate2-4.9.0-cp311-cp311-win_amd64.whl'
SP='sentencepiece-0.2.1-cp311-cp311-win_amd64.whl'
PDF='pymupdf-1.28.2-cp310-abi3-win_amd64.whl'
ARG='argos.zip'
HASHES={
    PY:'009d6bf7e3b2ddca3d784fa09f90fe54336d5b60f0e0f305c37f400bf83cfd3b',
    CT:'a81306ee947ff9e8fdffd016c9131801c56472a89c50161a00dc802bd55d47b9',
    SP:'82d9ead6591015f009cb1be1cb1c015d5e6f04046dbb8c9588b931e869a29728',
    PDF:'ebd244918798502d7b4504c90410d1711a4d7675a32584ca30f1bab419ecbffe',
    ARG:'433e7c4f034d87fbe2353161e05f18646d7999452f801a4e1f0378522b9850ab',
}
def valid(f):
    return (CACHE/f).is_file() and hashlib.sha256((CACHE/f).read_bytes()).hexdigest()==HASHES[f]

def download(url,f):
    dest=CACHE/(f+'.download')
    subprocess.run(['curl.exe','-fsSL','--retry','3','--connect-timeout','15','--max-time','240',url,'-o',str(dest)],check=True)
    if hashlib.sha256(dest.read_bytes()).hexdigest()!=HASHES[f]:
        raise ValueError('SHA256 mismatch for '+f)
    dest.replace(CACHE/f)

def fetch():
    CACHE.mkdir(exist_ok=True)
    if not valid(PY):download('https://www.python.org/ftp/python/3.11.9/'+PY,PY)
    for f,version in [(CT,'ctranslate2==4.9.0'),(SP,'sentencepiece==0.2.1'),(PDF,'PyMuPDF==1.28.2')]:
        if not valid(f):
            subprocess.run([sys.executable,'-m','pip','download','--no-deps','--only-binary=:all:',
                '--platform','win_amd64','--python-version','311','--implementation','cp','--abi','cp311',
                '--disable-pip-version-check','--index-url','https://pypi.org/simple','--dest',str(CACHE),version],check=True)
    if not valid(ARG):
        subprocess.run([sys.executable,str(HERE/'model_get.py')],check=True)
    for f in HASHES:
        if not valid(f):raise ValueError('SHA256 mismatch for '+f)

def build():
    fetch()
    OUT.mkdir(exist_ok=True)
    with zipfile.ZipFile(CACHE/PY) as z:z.extractall(OUT)
    (OUT/'python311._pth').write_text('python311.zip\n.\nlib\n',encoding='ascii')
    for wheel in (CT,SP,PDF):
        with zipfile.ZipFile(CACHE/wheel) as z:
            for name in z.namelist():
                if name.startswith(('ctranslate2/converters/','ctranslate2/specs/','sentencepiece/package_data/','pymupdf/mupdf-devel/')):continue
                if name.endswith(('.cxx','.i','_pb2.py')):continue
                z.extract(name,OUT/'lib')
    with zipfile.ZipFile(CACHE/ARG) as z:
        for name in ['metadata.json','README.md','sentencepiece.model','model/shared_vocabulary.json','model/model.bin','model/config.json']:
            z.extract(MODEL+'/'+name,OUT)
    shutil.copytree(HERE/'licenses',OUT/'licenses',dirs_exist_ok=True)
    for f in ('terms.tsv','supplement.tsv','term_engine.py','worker.py','pdf_layout.py'):
        shutil.copyfile(HERE/f,OUT/f)
    print('Built',OUT)

if __name__=='__main__':build()
