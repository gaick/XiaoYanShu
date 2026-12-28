"""Install the pinned PDFium wrapper into a clean, isolated Python library.

Windows x64: python translate/pdf_deps.py --target translate/portable/lib
Linux x86-64 (glibc >= 2.17): python3 translate/pdf_deps.py --target runtime/python/lib/python3.11/site-packages
Cross-build: add --platform win_amd64 or --platform linux-x86_64.
An existing verified wheel can be supplied in --cache. No system install or pip is needed.
"""
import argparse
import hashlib
import os
from pathlib import Path
import platform
import shutil
import tempfile
import urllib.request
import zipfile

VERSION = '5.16.1'
WHEELS = {
    'win_amd64': (
        'win_amd64',
        '27/50/73023b28115d518e2e6a5b8f55e597bc6f64302bedc0fb80abb90fbe2e1c',
        '90e3484ee3eec10daddf2d1509e7d7bd06e845437b76941e870720633df13391'),
    'linux-x86_64': (
        'manylinux_2_17_x86_64.manylinux2014_x86_64',
        'b9/53/cd274fdf1992f05bfd748f9b59748857367bb7782f4105ad18d867464b0d',
        'd0267f03985910f8e43e7b59047a8e89a26c64d842c7f30e3328f560edcb2f98'),
}
DEFAULT_CACHE = Path(__file__).resolve().parent / 'cache'


def install(target, platform_name=None, cache=DEFAULT_CACHE):
    if not platform_name:
        if platform.system() not in ('Windows', 'Linux') or platform.machine().lower() not in ('amd64', 'x86_64'):
            raise SystemExit('Specify --platform for an x64 cross-build.')
        platform_name = 'win_amd64' if os.name == 'nt' else 'linux-x86_64'
    tag, prefix, expected = WHEELS[platform_name]
    name = f'pypdfium2-{VERSION}-py3-none-{tag}.whl'
    cache = Path(cache)
    cache.mkdir(parents=True, exist_ok=True)
    source = cache / name
    if not source.is_file() or hashlib.sha256(source.read_bytes()).hexdigest() != expected:
        with tempfile.TemporaryDirectory(dir=cache) as tmp:
            path = Path(tmp) / name
            url = f'https://files.pythonhosted.org/packages/{prefix}/{name}'
            with urllib.request.urlopen(url, timeout=120) as stream, path.open('wb') as dest:
                shutil.copyfileobj(stream, dest)
            if hashlib.sha256(path.read_bytes()).hexdigest() != expected:
                raise SystemExit('SHA256 mismatch: ' + name)
            path.replace(source)
    # Install the entire verified distribution, including PDFium third-party notices.
    target = Path(target)
    with zipfile.ZipFile(source) as package:
        package.extractall(target)
    info = target / f'pypdfium2-{VERSION}.dist-info'
    if not (info / 'licenses').is_dir():
        raise SystemExit('Missing PDFium licenses')
    print('PDF layout:', name, 'installed into', target)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--target', type=Path, required=True)
    parser.add_argument('--platform', choices=WHEELS)
    parser.add_argument('--cache', type=Path, default=DEFAULT_CACHE)
    opt = parser.parse_args()
    install(opt.target, opt.platform, opt.cache)
