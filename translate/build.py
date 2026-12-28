"""Build an isolated CPU-only Windows runtime. No local pip installs."""
import hashlib, shutil, subprocess, sys, zipfile
from pathlib import Path

HERE=Path(__file__).resolve().parent
CACHE=HERE/'cache'
OUT=HERE/'portable'
MODEL='translate-en_zh-1_9'
PY='python-3.11.9-embed-amd64.zip'
CT='ctranslate2-4.9.0-cp311-cp311-win_amd64.whl'
SP='sentencepiece-0.2.1-cp311-cp311-win_amd64.whl'
import pdf_deps
OMP_VERSION='2025.3.0.640'
OMP=f'intelopenmp.redist.win.{OMP_VERSION}.nupkg'
OMP_SHA='982233366b0afcda1e0f55a0b134097e35b779613f54ddb69e685e6cd06b755f'
ARG='argos.zip'
HASHES={
    OMP:'a4212c4aec3e528864d56d8b0c87103cd5c21a888d1985124909a1f85624a449',
    PY:'009d6bf7e3b2ddca3d784fa09f90fe54336d5b60f0e0f305c37f400bf83cfd3b',
    CT:'a81306ee947ff9e8fdffd016c9131801c56472a89c50161a00dc802bd55d47b9',
    SP:'82d9ead6591015f009cb1be1cb1c015d5e6f04046dbb8c9588b931e869a29728',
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
    if not valid(OMP):
        download(f'https://api.nuget.org/v3-flatcontainer/intelopenmp.redist.win/{OMP_VERSION}/{OMP}',OMP)
    if not valid(PY):download('https://www.python.org/ftp/python/3.11.9/'+PY,PY)
    for f,version in [(CT,'ctranslate2==4.9.0'),(SP,'sentencepiece==0.2.1')]:
        if not valid(f):
            subprocess.run([sys.executable,'-m','pip','download','--no-deps','--only-binary=:all:',
                '--platform','win_amd64','--python-version','311','--implementation','cp','--abi','cp311',
                '--disable-pip-version-check','--index-url','https://pypi.org/simple','--dest',str(CACHE),version],check=True)
    if not valid(ARG):
        subprocess.run([sys.executable,str(HERE/'model_get.py')],check=True)
    for f in HASHES:
        if not valid(f):raise ValueError('SHA256 mismatch for '+f)

def install_openmp():
    # Use the Intel redistributable package, including its specific license.
    # Require byte-for-byte parity with the OpenMP runtime expected by this CT2 build.
    with zipfile.ZipFile(CACHE/OMP) as pkg, zipfile.ZipFile(CACHE/CT) as ct:
        dll=pkg.read('runtimes/win-x64/native/libiomp5md.dll')
        if hashlib.sha256(dll).hexdigest()!=OMP_SHA or ct.read('ctranslate2/libiomp5md.dll')!=dll:
            raise ValueError('Intel OpenMP version does not match CTranslate2')
        for source,dest in [('license.txt','Intel-OpenMP-LICENSE.txt'),
                            ('share/doc/compiler/licensing/openmp/third-party-programs.txt',
                             'Intel-OpenMP-THIRD-PARTY.txt')]:
            if pkg.read(source)!=(HERE/'licenses'/dest).read_bytes():
                raise ValueError('Intel license mismatch: '+dest)
        (OUT/'lib'/'ctranslate2'/'libiomp5md.dll').write_bytes(dll)


def build():
    fetch()
    OUT.mkdir(exist_ok=True)
    if (OUT/'lib'/'pymupdf').exists() or (OUT/'hy').exists():
        raise ValueError('Use a clean build directory for the PDFium runtime.')
    with zipfile.ZipFile(CACHE/PY) as z:
        for name in z.namelist():
            if not name.lower().startswith('vcruntime'):z.extract(name,OUT)
    pdf_deps.install(OUT/'lib')
    (OUT/'python311._pth').write_text('python311.zip\n.\nlib\n',encoding='ascii')
    for wheel in (CT,SP):
        with zipfile.ZipFile(CACHE/wheel) as z:
            for name in z.namelist():
                if name.startswith(('ctranslate2/converters/','ctranslate2/specs/','sentencepiece/package_data/','ctranslate2/cudnn')):continue
                if name=='ctranslate2/libiomp5md.dll':continue
                if name.endswith(('.cxx','.i','_pb2.py')):continue
                z.extract(name,OUT/'lib')
    install_openmp()
    with zipfile.ZipFile(CACHE/ARG) as z:
        for name in ['metadata.json','README.md','sentencepiece.model','model/shared_vocabulary.json','model/model.bin','model/config.json']:
            z.extract(MODEL+'/'+name,OUT)
    shutil.copytree(HERE/'licenses',OUT/'licenses',dirs_exist_ok=True,ignore=shutil.ignore_patterns('AGPL*'))
    shutil.copyfile(HERE/'layout_public.py',OUT/'pdf_layout.py')
    for f in ('terms.tsv','supplement.tsv','term_engine.py','worker.py'):
        shutil.copyfile(HERE/f,OUT/f)
    print('Built',OUT)

if __name__=='__main__':build()
