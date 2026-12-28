"""Exercise the shipped Linux apps entirely offline, including real inference.

From the checkout on Linux, run:
python3 linux/verify_archive.py outputs/XiaoYanShu-Linux-x64-{Lite,Full}.tar.gz
"""
import argparse
import hashlib
import http.client
import json
import os
from pathlib import Path, PurePosixPath
import re
import select
import subprocess
import sys
import tarfile
import tempfile
from urllib.parse import quote, urlsplit

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'translate'))
from verify_layout_public import fixture


def check(condition, message):
    if not condition:
        raise RuntimeError(message)


def unpack(archive, tmp):
    name = archive.name.removesuffix('.tar.gz')
    check(name.endswith(('-Lite', '-Full')), 'Expected a Lite or Full release archive')
    with tarfile.open(archive, 'r|gz') as bundle:
        for member in bundle:
            p = PurePosixPath(member.name)
            check(p.parts and p.parts[0] == name and '..' not in p.parts and
                  (member.isfile() or member.isdir()), 'Unexpected archive entry')
            member.mode &= 0o755
            if hasattr(tarfile, 'data_filter'):
                bundle.extract(member, tmp, filter='data')
            else:  # Ubuntu versions with an older tarfile and no extraction filters
                bundle.extract(member, tmp)
    return tmp / name


class Client:
    def __init__(self, process):
        ready, _, _ = select.select([process.stdout], [], [], 45)
        check(ready, 'Timed out waiting for the launcher')
        link = urlsplit(process.stdout.readline().decode().strip())
        check(link.hostname == '127.0.0.1' and link.scheme == 'http' and link.port
              and re.fullmatch(r'[A-Za-z0-9_-]{43}', link.fragment), 'Bad launch handshake')
        self.port = link.port
        self.headers = {'Origin': 'http://' + link.netloc, 'X-XYS-Token': link.fragment}

    def request(self, path, body=None, *, status=200, auth=True):
        headers = self.headers.copy() if auth else {}
        if isinstance(body, bytes):
            headers.update({'Content-Type': 'application/pdf', 'X-XYS-Name': quote('现场 水位.pdf')})
        elif body is not None:
            headers['Content-Type'] = 'application/json'
            body = json.dumps(body).encode()
        conn = http.client.HTTPConnection('127.0.0.1', self.port, timeout=175)
        try:
            conn.request('GET' if body is None else 'POST', path, body, headers)
            response = conn.getresponse()
            data = response.read()
            check(response.status == status, f'{path}: expected HTTP {status}, got {response.status}')
            check(response.getheader('Cache-Control') == 'no-store', 'Unexpected HTTP caching')
            if response.getheader('Content-Type', '').startswith('application/json'):
                return json.loads(data)
            return data
        finally:
            conn.close()

    def rpc(self, kind, **params):
        result = self.request('/rpc', {'type': kind, **params})
        check(result.get('ok'), f'Unsuccessful {kind} request')
        return result

    def translate(self, purpose, source, expected):
        result = self.rpc('translate', purpose=purpose, texts=[source])
        engine = result['backend']
        check(engine == expected, f'{purpose} expected {expected}, got {engine}')
        check(len(result['texts']) == 1 and re.search('[\u3400-\u9fff]', result['texts'][0]),
              f'No Chinese translation for {purpose}')
        return engine


def exercise(app, tmp):
    full = app.name.endswith('-Full')
    check((app / 'runtime/hy/HyWorker').is_file() == full, 'Unexpected edition contents')
    for item in ('XiaoYanShu', 'runtime/python/bin/python3', *(('runtime/hy/HyWorker',) if full else ())):
        check(os.access(app / item, os.X_OK), f'Not executable: {item}')
    env = {**os.environ, 'HOME': str(tmp), 'XDG_STATE_HOME': str(tmp / 'state'), 'TMPDIR': str(tmp),
           'XDG_RUNTIME_DIR': str(tmp), 'DBUS_SESSION_BUS_ADDRESS': 'unix:path=' + str(tmp / 'no-bus')}
    process = subprocess.Popen(['./XiaoYanShu', '--no-browser', '--port', '0'], cwd=app,
                               stdout=subprocess.PIPE, env=env, stdin=subprocess.DEVNULL)
    try:
        client = Client(process)
        home = client.request('/')
        check(b'/bridge.js' in home and b'app.js' in home and b'network.js' in home, 'Broken homepage')
        check(b'/bridge.js' in client.request('/pdf/'), 'Missing reader bridge')
        for file in ('/bridge.js', '/app.js', '/glossary.js', '/pdf/glossary.js',
                     '/pdf/typography.js', '/model.js', '/model.css', '/pdf/model.js', '/pdf/model.css',
                     '/archive.js', '/pdf/archive.js', '/chats.js', '/chats.css', '/preferences.js', '/preferences.css',
                     '/pdf/selection.js', '/pdf/pdf.mjs', '/pdf/pdf.worker.mjs'):
            check(client.request(file), f'Missing {file}')
        check(client.request('/archive.js') == client.request('/pdf/archive.js'), 'Wrong reader archive')
        check(client.request('/pdf/reader.js').count(b'window.XysDocument(') == 2, 'Bad reader paths')
        client.request('/rpc', {'type':'hello'}, auth=False, status=403)
        client.request('/rpc', {'type':'fetch', 'url':'http://127.0.0.1/'}, status=400)
        info = client.rpc('hello')
        check(info['full'] == full and info['version'] == '0.11.1', 'Edition or release mismatch')
        check(client.rpc('updateStatus')['state'] == 'idle', 'Updater should be idle')
        check(client.request('/updates.js') and client.request('/details.css'), 'Missing update controls')
        check(not client.rpc('modelStatus')['configured'], 'Leaked model session')
        state = client.rpc('modelSave', baseUrl='https://model.example/v1/chat/completions/',
                           apiKey='dummy-offline-key', model='offline-test')
        check(state == dict(ok=True, configured=True, model='offline-test',
                            baseUrl='https://model.example/v1'), 'Unexpected model state')
        check(not client.rpc('modelClear')['configured'], 'Model session did not clear')
        title = client.translate('title', 'Assessing groundwater quality with machine learning', 'opus')
        text = 'The study area lies between two rivers connected by a broad valley.'
        expected = 'hy-cpu' if full else 'opus'
        abstract = client.translate('abstract', text, expected)

        path = tmp / '现场 水位.pdf'
        fixture(path)
        data = path.read_bytes()
        doc = client.request('/upload', data)['doc']
        check(client.request('/storage.js') and client.rpc('storageStatus')['session'] == len(data), 'Storage status')
        check(client.rpc('storageClear')['freed'] == 0, 'An active PDF must not be removed')
        meta = client.request('/document', {'kind':'json', 'doc':doc})
        check(meta['hash'] == hashlib.sha256(data).hexdigest() and meta['name'] == path.name,
              'Bad PDF fingerprint or filename')
        check(client.request('/document', {'kind':'pdf', 'doc':doc}) == data, 'Original PDF changed')
        client.request('/document.pdf', status=404)
        pages = client.rpc('layout', doc=doc)['pages']
        check(len(pages) == 2 and all(len(p['blocks']) == 5 and p['watermark'] for p in pages),
              'Unexpected PDFium layout')
        block = pages[0]['blocks'][1]
        check(len(block['lines']) == 3 and block['text'].startswith(text), 'Missing paragraph')
        pdf_engine = client.translate('pdf', block['text'].split('. ', 1)[0] + '.', expected)
        client.rpc('quit')
        check(process.wait(15) == 0, 'Unclean shutdown')
        print(f'{app.name} OK · homepage, API, title={title}, abstract={abstract}, '
              f'PDF={pdf_engine}, 2 pages / 10 blocks, original, shutdown', flush=True)
    finally:
        if process.poll() is None:
            process.terminate()
            try:
                process.wait(10)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
        process.stdout.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archives', nargs='+', type=Path)
    for archive in parser.parse_args().archives:
        print('Testing', archive.name, flush=True)
        with tempfile.TemporaryDirectory(prefix='xiaoyanshu-ci-') as directory:
            tmp = Path(directory).resolve()
            exercise(unpack(archive, tmp), tmp)


if __name__ == '__main__':
    main()
