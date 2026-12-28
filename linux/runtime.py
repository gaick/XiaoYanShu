"""Build an offline Linux x86-64 runtime. Run from either Windows x64 or Linux.

python3 linux/runtime.py --target build/runtime [--full] [--cache /path/to/cache]
Requires Python 3.11+, curl, and for --full the .NET SDK 10.0.300.
No system installs. Only the build step contacts upstream sources.
To reuse verified model files supply --opus-dir /path/to/translate-en_zh-1_9
and --model /path/to/Hy-MT2-1.8B-1.25Bit.gguf. The target must be empty.
To package a lite edition of a full build, omit the entire runtime/hy directory.
Keep the executable bits of python/bin/python3 and hy/HyWorker.
"""
import argparse
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
TRANS = ROOT / 'translate'
HY = ROOT / 'hy7'
PY_NAME = 'cpython-3.11.16%2B20260924-x86_64-unknown-linux-gnu-install_only_stripped.tar.gz'
PY_URL = 'https://github.com/astral-sh/python-build-standalone/releases/download/20260924/' + PY_NAME
PBS_SRC = 'https://codeload.github.com/astral-sh/python-build-standalone/tar.gz/refs/tags/20260924'
GCC = 'https://raw.githubusercontent.com/gcc-mirror/gcc/releases/gcc-8.5.0/'
GUARD = {
    'python.tar.gz': ('68c6739376b65258dee5058ccf6777232fe38d31a578965ae8bda327ec7da3a8',
                      ['https://releases.astral.sh/github/python-build-standalone/releases/download/20260924/' + PY_NAME, PY_URL]),
    'pbs.tar.gz': ('e733aa870d2f4dfe6a7ed5af0fdb10d8ec410d1999231cb7a5b1e35411eabf63', [PBS_SRC]),
    'COPYING.RUNTIME': ('9d6b43ce4d8de0c878bf16b54d8e7a10d9bd42b75178153e3af6a815bdc90f74', [GCC + 'COPYING.RUNTIME']),
    'COPYING3': ('8ceb4b9ee5adedde47b31e975c1d90c73ad27b6b165a1dcd80c7c545eb65b903', [GCC + 'COPYING3']),
}
TAG = '-cp311-cp311-manylinux_2_27_x86_64.manylinux_2_28_x86_64.whl'
WHEELS = {
    'ctranslate2-4.9.0' + TAG: (
        'a3/5d/4533eb4ea00da0248611e0e6b8b142b2f5c14f4f1110e6fcc2b5aff099cd',
        '9cb2363ff54810a3a38d0579fe2818138ba8d605215906e9e68022cfe5b663eb'),
    'sentencepiece-0.2.1' + TAG: (
        'ef/66/fb191403ade791ad2c3c1e72fe8413e63781b08cfa3aa4c9dfc536d6e795',
        '4f5a3e0d9f445ed9d66c0fec47d4b23d12cfc858b407a03c194c1b26c2ac2a63'),
}
OPUS = 'translate-en_zh-1_9'
OPUS_URL = 'https://argos-net.com/v1/' + OPUS + '.argosmodel'
OPUS_FILES = {
    'metadata.json': '106086bc1b77d2d5c298aa38be69e8e87263eeb4167b4614b08a030c43d31b6a',
    'README.md': '050e546664f0e70d80b6f83aa1da5f04ee85335f4a1b62d1c89184f76100b5dc',
    'sentencepiece.model': '872224b85a11edc9d769a94949fd387b67ea85b50708db9f91f32f5b497a9af3',
    'model/config.json': '3a8660f12559a223969532ff191e5e6f50d4ff24164517edbd6a5090dc5144c6',
    'model/model.bin': '1a039114d9456b6528fabb65b455b6f156319634a0f984b1f6018f7737d67598',
    'model/shared_vocabulary.json': 'c0b6e24705ec0489d5b810de365959c1013aecd644cfeca161b54ea1df6a7dc0',
}
MODEL = 'Hy-MT2-1.8B-1.25Bit.gguf'
MODEL_SHA = 'cc497fe8f033b52b3b8b00a7669e9661435432f9d4cd43f7ed24400c01507a93'
MODEL_URL = 'https://huggingface.co/tencent/Hy-MT2-1.8B-1.25Bit-GGUF/resolve/3f2fe202e781633b8c0210a88e6961719e76213e/' + MODEL


def valid(path, digest):
    if not path.is_file():
        return False
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest() == digest


def fetch(cache, name, digest, urls):
    dest = cache / name
    if valid(dest, digest):
        return dest
    print('Fetching', name, flush=True)
    with tempfile.TemporaryDirectory(dir=cache) as folder:
        partial = Path(folder) / name
        for url in urls:
            cmd = ['curl.exe' if os.name == 'nt' else 'curl', '-fsSL', '--proto', '=https',
                   '--connect-timeout', '20', '--max-time', '600', '--retry', '3', '-o', partial, url]
            if subprocess.run(cmd).returncode == 0 and valid(partial, digest):
                partial.replace(dest)
                return dest
    raise SystemExit('Download or SHA-256 check failed: ' + name)


def install_python(target, cache):
    items = {name: fetch(cache, name, *args) for name, args in GUARD.items()}
    # The binary in this particular standalone build statically embeds libpython.
    # Keep standard-library sources, omit dev files, package managers and Tcl/Tk.
    with tarfile.open(items['python.tar.gz']) as package:
        for entry in package:
            if not entry.isfile():
                continue
            if entry.name == 'python/bin/python3.11':
                dst = target / 'python/bin/python3'
            elif entry.name.startswith('python/lib/python3.11/'):
                part = entry.name.split('/')[3]
                if part in ('site-packages', 'ensurepip', 'lib-dynload', 'tkinter', 'turtledemo', 'idlelib'):
                    continue
                dst = target / entry.name
            else:
                continue
            dst.parent.mkdir(parents=True, exist_ok=True)
            with package.extractfile(entry) as src, dst.open('wb') as out:
                shutil.copyfileobj(src, out)
    (target / 'python/bin/python3').chmod(0o755)
    stdlib = target / 'python/lib/python3.11'
    (stdlib / 'lib-dynload').mkdir()
    (stdlib / 'lib-dynload/README.txt').write_text('CPython extension modules are built in.\n', encoding='ascii')
    site = stdlib / 'site-packages'
    for name, (prefix, sha) in WHEELS.items():
        wheel = fetch(cache, name, sha, ['https://files.pythonhosted.org/packages/' + prefix + '/' + name])
        with zipfile.ZipFile(wheel) as package:
            package.extractall(site)
    subprocess.run([sys.executable, '-I', TRANS / 'pdf_deps.py', '--target', site,
                    '--platform', 'linux-x86_64', '--cache', cache], check=True)
    licenses = target / 'licenses'
    (licenses / 'python').mkdir(parents=True)
    with tarfile.open(items['pbs.tar.gz']) as source:
        for member in source:
            parts = member.name.split('/')
            if member.isfile() and len(parts) == 2 and parts[-1].startswith('LICENSE'):
                (licenses / 'python' / parts[-1]).write_bytes(source.extractfile(member).read())
    for name in ['COPYING3', 'COPYING.RUNTIME']:
        shutil.copyfile(items[name], licenses / name)
    for name in ['CT-LICENSE.txt', 'SP-LICENSE.txt', 'XiaoGitPlus-LICENSE.txt']:
        shutil.copyfile(TRANS / 'licenses' / name, licenses / name)
    shutil.copyfile(ROOT / 'LICENSE', licenses / 'XiaoYanShu-LICENSE.txt')
    note = (TRANS / 'licenses/NOTICE.txt').read_text(encoding='utf-8-sig').split('CPython 3.11')[0]
    note = note.replace('embedded Windows CPU runtime', 'embedded Linux CPU runtime')
    (licenses / 'NOTICE.txt').write_text(note + f"""
Linux x86-64 runtime for XiaoYanShu
The original project code is covered by XiaoYanShu-LICENSE.txt.
All third-party components retain their own licenses.

CPython 3.11.16, Python Software Foundation, distributed by Astral.
{PY_URL}
See ../python/lib/python3.11/LICENSE.txt and python/ for upstream license texts.
We kept the standalone interpreter and standard library for offline use.
The package managers, build tools and optional GUI libraries were omitted.

Linux wheels from https://pypi.org/
CTranslate2 4.9.0, SYSTRAN and The OpenNMT Authors. MIT, CT-LICENSE.txt.
https://github.com/OpenNMT/CTranslate2/tree/v4.9.0
The wheel includes GNU libgomp. See COPYING3 and COPYING.RUNTIME.
https://gcc.gnu.org/git/?p=gcc.git;a=tree;f=libgomp;hb=releases/gcc-8.5.0
SentencePiece 0.2.1, Google LLC. Apache-2.0, SP-LICENSE.txt.
https://github.com/google/sentencepiece/tree/v0.2.1
pypdfium2 and PDFium: https://github.com/pypdfium2-team/pypdfium2
The unmodified wheel, including third-party notices under pypdfium2-*.dist-info/licenses/,
is installed in ../python/lib/python3.11/site-packages/.

Translation and PDF layout are processed locally.
""", encoding='utf8')


def install_opus(target, cache, local):
    if local:
        for name in OPUS_FILES:
            dest = target / OPUS / name
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(local / name, dest)
    else:
        model = fetch(cache, 'argos.zip', '433e7c4f034d87fbe2353161e05f18646d7999452f801a4e1f0378522b9850ab', [OPUS_URL])
        with zipfile.ZipFile(model) as package:
            for name in OPUS_FILES:
                package.extract(OPUS + '/' + name, target)
    for name, digest in OPUS_FILES.items():
        if not valid(target / OPUS / name, digest):
            raise SystemExit('OPUS model check failed: ' + name)


def install_hybrid(target, cache, local):
    model = local or fetch(cache, MODEL, MODEL_SHA, [MODEL_URL])
    if not valid(model, MODEL_SHA):
        raise SystemExit('Invalid Hy-MT2 model')
    dst = target / 'hy'
    dst.mkdir()
    # The original Windows project and lock file remain untouched.
    with tempfile.TemporaryDirectory(dir=cache) as folder:
        project = Path(folder)
        shutil.copyfile(HY / 'Program.cs', project / 'Program.cs')
        for name in ('HyWorker.csproj', 'packages.lock.json'):
            data = (HY / name).read_text(encoding='utf-8-sig')
            (project / name).write_text(data.replace('win-x64', 'linux-x64'), encoding='utf8')
        env = dict(os.environ, DOTNET_CLI_HOME=str(cache / '.cli'),
                   DOTNET_CLI_TELEMETRY_OPTOUT='1', DOTNET_NOLOGO='1',
                   DOTNET_GENERATE_ASPNET_CERTIFICATE='false',
                   NUGET_PACKAGES=str(cache / '.packages'), NUGET_HTTP_CACHE_PATH=str(cache / '.http'))
        subprocess.run(['dotnet', 'restore', 'HyWorker.csproj', '--locked-mode',
                        '--source', 'https://api.nuget.org/v3/index.json'], cwd=project, env=env, check=True)
        subprocess.run(['dotnet', 'publish', 'HyWorker.csproj', '-c', 'Release', '-o', 'publish',
                        '--no-restore', '--disable-build-servers'], cwd=project, env=env, check=True)
        shutil.copyfile(project / 'publish/HyWorker', dst / 'HyWorker')
    (dst / 'HyWorker').chmod(0o755)
    shutil.copyfile(model, dst / MODEL)
    directory = dst / 'licenses'
    shutil.copytree(HY / 'licenses', directory)
    notice = directory / 'NOTICE.txt'
    text = notice.read_text(encoding='utf-8-sig').replace('Windows x64', 'Linux x64').replace('win-x64', 'linux-x64')
    notice.write_text(text, encoding='utf8')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--target', type=Path, required=True)
    parser.add_argument('--cache', type=Path, default=ROOT / 'build/linux-cache')
    parser.add_argument('--full', action='store_true')
    parser.add_argument('--opus-dir', type=Path)
    parser.add_argument('--model', type=Path)
    opts = parser.parse_args()
    target, cache = opts.target.resolve(), opts.cache.resolve()
    if target == cache or target in cache.parents:
        raise SystemExit('Choose a cache directory outside the runtime.')
    if target.exists() and any(target.iterdir()):
        raise SystemExit('Please supply a new or empty --target directory.')
    cache.mkdir(parents=True, exist_ok=True)
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=target.parent) as folder:
        stage = Path(folder) / 'runtime'
        install_python(stage, cache)
        install_opus(stage, cache, opts.opus_dir)
        for name in ('worker.py', 'term_engine.py', 'terms.tsv', 'supplement.tsv'):
            shutil.copyfile(TRANS / name, stage / name)
        shutil.copyfile(TRANS / 'layout_public.py', stage / 'pdf_layout.py')
        if opts.full:
            install_hybrid(stage, cache, opts.model)
        if target.exists():
            target.rmdir()
        stage.rename(target)
    print('Offline Linux runtime:', target)


if __name__ == '__main__':
    main()

