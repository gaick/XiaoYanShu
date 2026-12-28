"""Assemble the full Windows runtime beside the OPUS runtime without modifying it."""
from pathlib import Path
import hashlib,shutil
here=Path(__file__).resolve().parent
base=here.parent/'translate'/'portable'
dst=here.parent/'xys7'/'full'
def stage():
    gguf='Hy-MT2-1.8B-1.25Bit.gguf'
    model=here/'publish'/gguf
    with model.open('rb') as fp:
        digest=hashlib.file_digest(fp,'sha256').hexdigest()
    if digest!='cc497fe8f033b52b3b8b00a7669e9661435432f9d4cd43f7ed24400c01507a93':
        raise ValueError('Unexpected model checksum')
    if not (base/'term_engine.py').exists() or (base/'hy').exists():raise ValueError('Build the OPUS runtime first')
    if dst.exists():
        if not (dst/'hy'/'HyWorker.exe').is_file() or not (dst/'worker.py').is_file():
            raise FileExistsError('Unexpected xys7/full directory. Use a clean working copy.')
        expected={q.relative_to(base) for q in base.rglob('*') if q.is_file()}
        expected.update(Path('hy/licenses')/q.name for q in (here/'licenses').glob('*.txt'))
        expected.update((Path('hy/HyWorker.exe'),Path('hy')/gguf))
        extras=[q.relative_to(dst) for q in dst.rglob('*') if q.is_file() and q.relative_to(dst) not in expected
                and '__pycache__' not in q.parts and 'hy-cache' not in q.parts]
        if extras:raise ValueError(f'Unexpected files in build directory: {extras}')
    shutil.copytree(base,dst,dirs_exist_ok=True,ignore=shutil.ignore_patterns('__pycache__','*.pyc'))
    (dst/'hy').mkdir(exist_ok=True)
    shutil.copytree(here/'licenses',dst/'hy'/'licenses',dirs_exist_ok=True)
    for f in ('HyWorker.exe',gguf):shutil.copy2(here/'publish'/f,dst/'hy'/f)
    print('Staged',dst)
if __name__=='__main__':stage()
