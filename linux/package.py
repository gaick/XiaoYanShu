"""Create portable Linux x86-64 archives from a clean linux/runtime.py build."""
import argparse
import gzip
import io
from pathlib import Path
import tarfile
import tempfile
from runtime import MODEL, MODEL_SHA, OPUS, OPUS_FILES, valid

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'outputs'
EXEC = {'XiaoYanShu', 'runtime/python/bin/python3', 'runtime/hy/HyWorker'}


def files(runtime, full):
    for name in ('LICENSE', 'THIRD_PARTY_NOTICES.md', 'IMAGE_CREDITS.md',
                 'linux/server.py', 'linux/updates.py', 'linux/model_client.py', 'linux/bridge.js',
                 'linux/model_store.py', 'linux/secret_service.py'):
        yield name, ROOT / name
    for name in ('XiaoYanShu', '使用说明.txt'):
        yield name, ROOT / 'linux' / name
    for folder, prefix in ((ROOT / 'app', 'app'), (runtime, 'runtime')):
        for item in sorted(folder.rglob('*')):
            path = item.relative_to(folder)
            if item.is_symlink():
                raise ValueError(f'Unexpected link: {item}')
            if not item.is_file() or {'__pycache__', 'hy-cache'}.intersection(path.parts):
                continue
            if prefix == 'runtime' and not full and path.parts[0] == 'hy':
                continue
            if item.suffix.lower() in ('.pyo', '.pyc'):
                continue
            if any(p.startswith('.') and p != '.libs' for p in path.parts) or item.suffix.lower() in (
                    '.log', '.pdf', '.db', '.whl', '.tmp', '.exe', '.dll'):
                raise ValueError(f'Unexpected file: {item}')
            yield prefix + '/' + path.as_posix(), item


def pack(runtime, full):
    name = 'XiaoYanShu-Linux-x64-' + ('Full' if full else 'Lite')
    required = ['runtime/python/bin/python3', 'runtime/worker.py', 'runtime/pdf_layout.py',
                'runtime/term_engine.py', 'runtime/terms.tsv', 'runtime/supplement.tsv',
                'runtime/licenses/NOTICE.txt', 'app/pdf/pdf.mjs', 'app/pdf/pdf.worker.mjs',
                'app/index.html', 'app/pdf/index.html', 'app/model.js', 'app/model.css',
                'app/archive.js', 'app/chats.js', 'app/chats.css', 'app/preferences.js', 'app/preferences.css',
                'app/pdf/selection.js', 'app/updates.js', 'app/storage.js', 'linux/updates.py', 'linux/model_client.py',
                'linux/model_store.py', 'linux/secret_service.py']
    if full:
        required += ['runtime/hy/HyWorker', 'runtime/hy/licenses/NOTICE.txt']
        if not valid(runtime / 'hy' / MODEL, MODEL_SHA):
            raise ValueError('Invalid Hy-MT2 model')
    items = dict(files(runtime, full))
    for key in required:
        if key not in items or not items[key].stat().st_size:
            raise ValueError('Missing ' + key)
    for key in ('worker.py', 'term_engine.py', 'terms.tsv', 'supplement.tsv', 'pdf_layout.py'):
        source = ROOT / 'translate' / ('layout_public.py' if key == 'pdf_layout.py' else key)
        if source.read_bytes() != (runtime / key).read_bytes():
            raise ValueError('Rebuild stale runtime: ' + key)
    OUT.mkdir(exist_ok=True)
    dest = OUT / (name + '.tar.gz')
    with tempfile.TemporaryDirectory(dir=OUT) as folder:
        temp = Path(folder) / dest.name
        with temp.open('wb') as raw, gzip.GzipFile(filename='', fileobj=raw, mode='wb', compresslevel=5,
                                                    mtime=0) as compressed, \
                tarfile.open(mode='w|', fileobj=compressed) as archive:
            for key, src in items.items():
                entry = tarfile.TarInfo(name + '/' + key)
                entry.mode = 0o755 if key in EXEC else 0o644
                with src.open('rb') as stream:
                    content = io.BytesIO(stream.read().replace(b'\r\n', b'\n')) if key == 'XiaoYanShu' else stream
                    entry.size = len(content.getbuffer()) if key == 'XiaoYanShu' else src.stat().st_size
                    archive.addfile(entry, content)
        temp.replace(dest)
    print(dest.name, dest.stat().st_size, 'bytes', flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--runtime', type=Path, default=ROOT / 'runtime')
    parser.add_argument('--edition', choices=('both', 'lite', 'full'), default='both')
    args = parser.parse_args()
    for name, sha in OPUS_FILES.items():
        if not valid(args.runtime / OPUS / name, sha):
            raise SystemExit('Invalid OPUS-MT file: ' + name)
    if args.edition != 'full':
        pack(args.runtime, False)
    if args.edition != 'lite':
        pack(args.runtime, True)
