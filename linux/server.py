"""小研书 0.11.1 • Single-user desktop bridge. Requires Python 3.11+, stdlib only."""
from __future__ import annotations

import argparse
import hashlib
import http.client
import json
import mimetypes
import os
from pathlib import Path
import re
import secrets
import signal
import socket
import subprocess
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit, parse_qsl, unquote, urljoin
import webbrowser

HERE = Path(__file__).resolve().parent
# The packaged interpreter runs with -I and omits the directory of this script.
sys.path.insert(0, str(HERE))
from updates import Updates, ACTIONS as UPDATE_ACTIONS
from model_client import Problem, PublicHTTPS, public_ip, tls_context
from model_store import DesktopModels

ROOT = HERE.parent
APP = ROOT / 'app'
MIB = 1024 * 1024
PDF_LIMIT = 128 * MIB
IDLE = 240
HOST = '127.0.0.1'
CSP = ("default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; "
       "connect-src 'self'; font-src 'self' blob: data:; img-src 'self' blob: data:; "
       "style-src 'self' 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; "
       "object-src 'none'; form-action 'none'")
API = {
    'www.ebi.ac.uk': {'query', 'format', 'resultType', 'pageSize'},
    'api.openalex.org': {'filter', 'page', 'per_page', 'select', 'sort',
                         'search.title', 'search.title_and_abstract'},
    'api.crossref.org': {'filter', 'rows', 'offset', 'sort', 'order', 'query.title', 'select'}
}
# Only public, known PDF endpoints. Other articles remain accessible via the
# publication's site and the browser's file picker. No generic URL passthrough.
PDF_HOSTS = {
    'arxiv.org': r'/pdf/(?:[a-z.-]+/\d{7}|\d{4}\.\d{4,5})(?:v\d+)?(?:\.pdf)?',
    'openreview.net': r'/pdf',
    'aclanthology.org': r'/[\w.-]+\.pdf',
    'proceedings.mlr.press': r'/v\d+/[\w.-]+/[\w.-]+\.pdf',
    'www.jmlr.org': r'/papers/[\w./-]+\.pdf',
    'jmlr.org': r'/papers/[\w./-]+\.pdf',
    'link.springer.com': r'/content/pdf/10\.\d+/[\w.()-]+\.pdf',
    'www.nature.com': r'/articles/[\w.-]+\.pdf',
    'www.frontiersin.org': r'/(?:journals/[\w-]+/)?articles/10\.\d+/[\w.-]+/pdf',
    'www.biorxiv.org': r'/content/10\.\d+/[\w.-]+\.full\.pdf',
    'www.medrxiv.org': r'/content/10\.\d+/[\w.-]+\.full\.pdf',
    'pubs.usgs.gov': r'/[\w./-]+\.pdf',
    'pmc-oa-opendata.s3.amazonaws.com': r'/(PMC\d{1,10}\.\d{1,3})/\1\.pdf',
    'europepmc.org': r'/articles/PMC\d{1,10}',
    'openaccess.thecvf.com': r'/content[\w./-]+/papers/[\w.-]+\.pdf',
    'zenodo.org': r'/(?:api/)?records?/\d{1,12}/files/[\w.() ,\-+]+\.pdf(?:/content)?',
    'www.researchsquare.com': r'/article/rs-\d+/v\d+\.pdf',
    'www.mdpi.com': r'/\d{4}-[\dX]{4}/\d+/\d+/\d+/pdf(?:-v\d+)?',
    'mdpi-res.com': r'/d_attachment/[\w./-]+\.pdf',
    'eartharxiv.org': r'/repository/object/\d+/download/\d+/?',
    'journals.plos.org': r'/[a-z]+/article/file',
    'dl.acm.org': r'/doi/pdf/10\.1145/[\w.-]+',
    'www.sciencedirect.com': r'/science/article/pii/[a-zA-Z0-9]+/pdf',
    'www.tandfonline.com': r'/doi/pdf/10\.\d+/[\w.-]+',
    'onlinelibrary.wiley.com': r'/doi/pdf(?:direct)?/10\.\d+/[\w.-]+',
    'agupubs.onlinelibrary.wiley.com': r'/doi/pdf(?:direct)?/10\.\d+/[\w.-]+',
    'academic.oup.com': r'/[\w-]+/(?:advance-)?article-pdf/[\w./-]+\.pdf',
    'iopscience.iop.org': r'/article/10\.1088/[\w./-]+/pdf',
    'www.ecoeet.com': r'/pdf-\d+-\d+',
    'essopenarchive.org': r'/doi/pdf/10\.\d+/[\w.-]+/v\d+',
    'journal.uob.edu.bh': r'/bitstreams/[\da-f-]+/download',
    'hexagonmath.org': r'/pdf/\d{4}\.\d{4,5}',
    'water.usgs.gov': r'/[\w./-]+\.pdf',
    'ojs.aaai.org': r'/index\.php/[\w-]+/article/download/\d+/\d+(?:/\d+)?',
    'drpress.org': r'/ojs/index\.php/[\w-]+/article/download/\d+/\d+(?:/\d+)?',
    'proceedings.neurips.cc': r'/paper(?:_files/paper)?/\d{4}/file/[\w.-]+\.pdf',
    'papers.nips.cc': r'/paper(?:_files/paper)?/\d{4}/file/[\w.-]+\.pdf',
}
for name in ('hess', 'essd', 'esd', 'egusphere', 'nhess', 'tc', 'bg', 'acp', 'adgeo',
             'piahs', 'soil', 'wcd', 'esurf', 'gmd', 'amt', 'os', 'se'):
    PDF_HOSTS[name + '.copernicus.org'] = r'/(?:preprints|articles)/[\w./-]+\.pdf'
# Permit only journal-specific Open Journal Systems download paths, never
# arbitrary matching hosts, query strings, or a redirect outside this policy.
for name in ('icce-ojs-tamu.tdl.org', 'jrisetgeotam.brin.go.id', 'jets.itb.ac.id',
             'revistas.ufrj.br', 'geomatejournal.com', 'crop.wkau.kz',
             'journal.smartpublisher.id', 'e-journal.politanisamarinda.ac.id',
             'indojurnal.com', 'ijsrcseit.com', 'mesopotamian.press', 'jurnalp4i.com',
             'ijournalar.com', 'peninsula-press.ae', 'scholarpublishing.org'):
    PDF_HOSTS[name] = r'/(?:[\w.-]+/){1,4}article/download/[\w-]+/[\w-]+(?:/[\w-]+)?'
PDF_QUERY = {
    'openreview.net': r'id=[a-zA-Z0-9_-]{1,128}',
    'europepmc.org': r'pdf=render',
    'zenodo.org': r'(?:download=1)?',
    'www.researchsquare.com': r'(?:c=\d{1,16})?',
    'www.tandfonline.com': r'(?:needAccess=true)?',
    'www.ecoeet.com': r'(?:filename=[a-zA-Z0-9._-]+\.pdf)?',
    'journals.plos.org': r'id=10\.1371/journal\.[a-z]+\.\d+&type=printable',
    'mdpi-res.com': r'(?:version=\d{1,16})?',
}


def destination(url, pdf):
    if (not isinstance(url, str) or len(url) > 8192 or not url.isascii() or
            re.search(r'[\x00-\x20\x7f\\]', url)):
        raise Problem('链接格式无效。')
    u = urlsplit(url)
    host = u.netloc
    if u.scheme != 'https' or host not in (PDF_HOSTS if pdf else API):
        raise Problem('此来源请先在浏览器下载，再打开本地 PDF。')
    path = unquote(u.path, errors='strict')
    if '..' in path or '//' in path or not path.isascii():
        raise Problem('链接路径无效。')
    if pdf:
        query_ok = re.fullmatch(PDF_QUERY.get(host, ''), u.query, re.ASCII)
        if not query_ok or not re.fullmatch(PDF_HOSTS[host], path, re.ASCII):
            raise Problem('此链接请先在浏览器下载，再打开本地 PDF。')
    else:
        pairs = parse_qsl(u.query, keep_blank_values=True, strict_parsing=True,
                          max_num_fields=12, errors='strict')
        if host == 'www.ebi.ac.uk':
            params = dict(pairs)
            if (u.path != '/europepmc/webservices/rest/search' or u.fragment or len(pairs) != 4 or
                    not re.fullmatch(r'DOI:"10\.\d{4,9}/[a-z0-9._()/-]{1,220}" AND OPEN_ACCESS:Y AND HAS_PDF:Y',
                                     params.pop('query', ''), re.ASCII) or
                    params != {'format':'json', 'resultType':'core', 'pageSize':'1'}):
                raise Problem('只支持按 DOI 查找单篇开放论文。')
        elif (u.path != '/works' or u.fragment or not pairs or
                not all(k in API[host] for k, _ in pairs) or
                len(dict(pairs)) != len(pairs)):
            raise Problem('只支持论文检索接口。')
    return host, u.path + (('?' + u.query) if u.query else '')


def reject_non_pdf(data):
    # A publisher can serve HTML (including a verification page) with HTTP 200.
    # Inspect only the prefix and never send HTML or server text to the UI.
    prefix = data[:8192].lower()
    if any(s in prefix for s in (b'bot verification', b'recaptcha', b'cf-chl-',
                                 b'verify you are human', b'verifying you are human')):
        raise Problem('来源网站要求浏览器验证。')
    if b'<html' in prefix or b'<!doctype html' in prefix:
        raise Problem('来源网站返回了网页。')
    raise Problem('此链接没有返回可直接阅读的 PDF。')


def remote(url, pdf=False):
    deadline = time.monotonic() + (55 if pdf else 12)
    limit = PDF_LIMIT if pdf else 24 * MIB
    for _ in range(4):
        host, path = destination(url, pdf)
        conn = PublicHTTPS(host, timeout=12 if pdf else 8, context=tls_context())
        try:
            conn.request('GET', path, headers={
                'User-Agent': 'XiaoYanShu/0.11.1 (+https://github.com/gaick/XiaoYanShu)',
                'Accept': 'application/pdf' if pdf else 'application/json',
                'Accept-Encoding': 'identity', 'Connection': 'close'})
            response = conn.getresponse()
            if pdf and response.status in (301, 302, 303, 307, 308) and response.getheader('Location'):
                url = urljoin(url, response.getheader('Location'))
                continue  # validate host, path and resolved addresses on every hop
            if pdf and response.status in (401, 403, 407):
                raise Problem('来源网站限制了直接访问。', response.status)
            if pdf and response.status == 429:
                raise Problem('来源网站请求过多，请稍后重试。', 429)
            if (pdf and response.status in (408, 500, 502, 503, 504)
                    and not response.getheader('Retry-After')):
                raise Problem('来源网站暂时无响应。', response.status)
            if response.status != 200:
                raise Problem('文献来源暂时不可用。', response.status if response.status >= 400 else 502)
            if response.length is not None and response.length > limit:
                raise Problem('文献来源响应过大。', 413)
            data = bytearray()
            while True:
                block = response.read(64 * 1024)
                if not block:
                    break
                if len(data) + len(block) > limit or time.monotonic() > deadline:
                    raise Problem('下载超时或内容过大。', 413)
                data.extend(block)
                if pdf and len(data) >= 8192 and not data.startswith(b'%PDF-'):
                    reject_non_pdf(data)
            if pdf:
                if not data.startswith(b'%PDF-'):
                    reject_non_pdf(data)
                if b'%%EOF' not in data[-65536:]:
                    raise Problem('PDF 不完整，请检查文件或在浏览器中查看。')
                return data
            body = data.decode('utf-8-sig')
            if not body.lstrip().startswith('{'):
                raise Problem('论文服务响应无效。', 502)
            return body
        finally:
            conn.close()
    raise Problem('请通过出版商网站下载。')


def encode(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(',', ':')).encode('utf-8')


def terminate(process):
    try:
        if os.name == 'posix':
            os.killpg(process.pid, signal.SIGKILL)
        elif process.poll() is None:
            process.kill()
    except ProcessLookupError:
        pass


class Runtime:
    """One shared JSON-lines translator, independent short-lived layout jobs."""
    def __init__(self, folder):
        self.folder = folder.resolve()
        self.python = self.folder / 'python/bin/python3'
        self.full = (self.folder / 'hy/HyWorker').is_file()
        self.lock = threading.Lock()
        self.processes = set()
        self.guard = threading.Lock()
        self.worker = None
        self.closed = False

    def spawn(self, *args):
        with self.guard:
            if self.closed:
                raise Problem('服务已停止。', 503)
            try:
                proc = subprocess.Popen([str(self.python), '-I', '-u', *args], cwd=self.folder,
                                        stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                        stderr=subprocess.DEVNULL, start_new_session=os.name == 'posix')
            except OSError:
                raise Problem('本机翻译组件不可用，请检查软件包及其执行权限。', 503)
            self.processes.add(proc)
            return proc

    def discard(self, proc):
        if proc.poll() is None:
            terminate(proc)
        proc.wait()
        proc.stdin.close()
        proc.stdout.close()
        with self.guard:
            self.processes.discard(proc)

    def close(self):
        with self.guard:
            self.closed = True
            for proc in self.processes:
                if proc.poll() is None:
                    terminate(proc)
                proc.wait()
        with self.lock:
            if self.worker:
                self.discard(self.worker)
                self.worker = None

    def layout(self, path):
        proc = self.spawn('pdf_layout.py', str(path))
        try:
            result, _ = proc.communicate(timeout=155)
            if proc.returncode or len(result) > 17 * MIB:
                raise Problem('PDF 解析失败，请尝试拆分文件后读取。')
            return json.loads(result)
        except subprocess.TimeoutExpired:
            raise Problem('PDF 解析超时，请尝试拆分文件。')
        finally:
            self.discard(proc)

    def translate(self, message):
        texts = message.get('texts')
        if (message.get('purpose') not in ('title', 'abstract', 'pdf') or
                not isinstance(texts, list) or not 0 < len(texts) <= 12 or
                not all(isinstance(t, str) for t in texts) or sum(map(len, texts)) > 64000):
            raise Problem('请分批翻译。')
        ticket = secrets.token_hex(12)
        line = encode(dict(id=ticket, texts=texts, purpose=message['purpose'])) + b'\n'
        with self.lock:
            if self.worker is None:
                self.worker = self.spawn('worker.py')
            proc = self.worker
            watchdog = threading.Timer(155, terminate, (proc,))
            watchdog.daemon = True
            watchdog.start()
            try:
                proc.stdin.write(line)
                proc.stdin.flush()
                result = json.loads(proc.stdout.readline(4 * MIB))
                if result.get('id') != ticket or not result.get('ok'):
                    raise ValueError()
                return dict(ok=True, texts=result['texts'], backend=result.get('backend', 'opus'))
            except (OSError, ValueError, AttributeError, KeyError):
                self.discard(proc)
                self.worker = None
                raise Problem('本机翻译超时或组件运行失败，请重试。', 503)
            finally:
                watchdog.cancel()


class Documents:
    """Only ephemeral IDs from this run can address a document, never a path."""
    def __init__(self):
        self.tmp = tempfile.TemporaryDirectory(prefix='xiaoyanshu-')
        self.rows = {}
        self.lock = threading.Lock()

    def cleanup(self, now):
        for key, (last, _, path) in list(self.rows.items()):
            if last + 1800 < now:
                path.unlink(missing_ok=True)
                del self.rows[key]

    def add(self, data, name, paper=None):
        if not data or len(data) > PDF_LIMIT or b'%PDF-' not in data[:1024]:
            raise Problem('请选择有效的 PDF 文件，最大 128 MB。')
        if paper is None:
            paper = {}
        if not isinstance(paper, dict):
            raise Problem('论文信息无效。')
        title, doi = paper.get('title', ''), paper.get('doi', '')
        if not isinstance(title, str) or re.match(r'^(?:[a-zA-Z]:[\\/]|[/\\]|file:)', title.strip(), re.I):
            title = ''
        title = ' '.join(title.split())[:1200]
        if not isinstance(doi, str) or not re.fullmatch(r'10\.[0-9]{4,9}/[^\s\x00-\x1f\x7f\\]{1,500}', doi):
            doi = ''
        page = paper.get('startPage', 1)
        if type(page) is not int or not 1 <= page <= 1_000_000:
            page = 1
        digest = hashlib.sha256(data).hexdigest()
        expected = paper.get('expectedHash', '')
        if expected != '' and expected != digest:
            raise Problem('该 PDF 与对话中的文件不一致，请选择当时使用的原文件。')
        name = re.sub(r'[\x00-\x1f\x7f]', '', re.split(r'[/\\]', name)[-1])[:180] or '论文.pdf'
        key = secrets.token_urlsafe(24)
        path = Path(self.tmp.name).resolve() / (key + '.pdf')
        info = dict(name=name, size=len(data), hash=digest, startPage=page, title=title, doi=doi)
        with self.lock:
            now = time.monotonic()
            self.cleanup(now)
            if len(self.rows) >= 32 or sum(i[1]['size'] for i in self.rows.values()) + len(data) > 512*MIB:
                raise Problem('打开的 PDF 过多，请退出小研书并重新启动。')
            with path.open('xb') as output:
                output.write(data)
            self.rows[key] = now, info, path
        return dict(ok=True, doc=key)

    def get(self, key):
        with self.lock:
            row = self.rows.get(key) if isinstance(key, str) else None
            if not row:
                raise Problem('文档已过期，请从首页重新打开。', 404)
            self.rows[key] = (time.monotonic(), *row[1:])
            return row[1], row[-1]


def static(path):
    # No decoding, directory listing, cwd files, runtime assets or user files.
    if not re.fullmatch(r'/[\w./-]*', path, re.ASCII) or '..' in path or '//' in path:
        raise Problem('资源不存在。', 404)
    if path == '/bridge.js':
        return 'text/javascript', (HERE / 'bridge.js').read_bytes()
    if path == '/favicon.ico':
        path = '/logo.svg'
    if path in ('/', '/pdf/'):
        path += 'index.html'
    if path in ('/pdf/typography.js', '/pdf/glossary.js', '/pdf/model.js', '/pdf/model.css', '/pdf/archive.js'):
        path = path[4:]
    if not re.fullmatch(r'/(?:[\w.-]+\.(?:js|css|svg)|index\.html|images/[\w.-]+\.(?:jpg|webp|png)|'
                        r'pdf/(?:index\.html|[\w.-]+\.(?:js|mjs|css|svg)|'
                        r'(?:cmaps|wasm|standard_fonts|iccs)/[\w.-]+\.(?:bcmap|wasm|ttf|pfb|icc|js)))',
                        path, re.ASCII):
        raise Problem('资源不存在。', 404)
    file = (APP / path[1:]).resolve()
    if not file.is_relative_to(APP.resolve()) or not file.is_file():
        raise Problem('资源不存在。', 404)
    data = file.read_bytes()
    if file.suffix == '.html':
        # The bridge loads the original scripts in order after the handshake.
        data = data.replace(b'<script ', b'<script type="text/x-xys" ').replace(
            b' type="module"', b' data-module="true"')
        data = data.replace(b'</head>', b'<script src="/bridge.js"></script></head>')
    if path == '/pdf/reader.js':
        for kind in ('pdf', 'json'):
            src = ("fetch('/document." + kind + "',{cache:'no-store'})").encode()
            data = data.replace(src, ("window.XysDocument('" + kind + "')").encode())
    mime = {'.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
            '.wasm': 'application/wasm', '.html': 'text/html', '.svg': 'image/svg+xml'}
    return mime.get(file.suffix) or mimetypes.guess_type(file.name)[0] or 'application/octet-stream', data


class Handler(BaseHTTPRequestHandler):
    server_version = 'XiaoYanShu/0.11.1'
    sys_version = ''

    def log_message(self, *args):
        # Do not retain document names, URLs, tokens or snippets in logs.
        pass

    def send(self, status, mime, body):
        self.send_response(status)
        self.send_header('Content-Type', mime + ('; charset=utf-8' if mime.startswith('text/') else ''))
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Security-Policy', CSP)
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Frame-Options', 'DENY')
        self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
        self.send_header('Connection', 'close')
        self.end_headers()
        self.wfile.write(body)

    def setup(self):
        super().setup()
        self.connection.settimeout(25)

    def do_GET(self):
        self.handle_local(False)

    def do_POST(self):
        self.handle_local(True)

    def handle_local(self, post):
        srv = self.server
        quit_after_response = False
        try:
            if (self.headers.get_all('Host') != [srv.host] or
                    self.headers.get('Sec-Fetch-Site', 'none') not in ('same-origin', 'none') or
                    self.headers.get_all('Origin', []) not in ([], [srv.origin]) or
                    not self.requestline.split(' ')[1].startswith('/') or
                    self.requestline.split(' ')[1].startswith('//')):
                raise Problem('仅限本机访问。', 403)
            if not post:
                mime, body = static(self.path)
            else:
                if (self.headers.get_all('Origin') != [srv.origin] or
                        len(self.headers.get_all('X-XYS-Token', [])) != 1 or
                        not secrets.compare_digest(self.headers['X-XYS-Token'].encode(), srv.token.encode())):
                    raise Problem('请重新启动小研书。', 403)
                if (self.path not in ('/rpc', '/upload', '/document') or 'Transfer-Encoding' in self.headers or
                        len(self.headers.get_all('Content-Length', [])) != 1):
                    raise Problem('无效请求。')
                upload = self.path == '/upload'
                expected = 'application/pdf' if upload else 'application/json'
                if self.headers.get_content_type() != expected:
                    raise Problem('请求类型不符。', 415)
                length = int(self.headers['Content-Length'])
                if not 0 < length <= (PDF_LIMIT if upload else 512*1024):
                    raise Problem('请求过大。', 413)
                srv.active = time.monotonic()
                mime = 'application/json'
                if upload:
                    with srv.big_jobs:
                        data = self.rfile.read(length)
                        if len(data) != length:
                            raise Problem('传输不完整。')
                        paper = json.loads(unquote(self.headers.get('X-XYS-Paper', '{}')))
                        body = encode(srv.docs.add(data, unquote(self.headers.get('X-XYS-Name', '论文.pdf')), paper))
                else:
                    data = self.rfile.read(length)
                    if len(data) != length:
                        raise Problem('传输不完整。')
                    message = json.loads(data)
                    if not isinstance(message, dict):
                        raise Problem('无效请求。')
                    if self.path == '/document':
                        info, path = srv.docs.get(message.get('doc'))
                        if message.get('kind') == 'pdf':
                            mime, body = 'application/pdf', path.read_bytes()
                        elif message.get('kind') == 'json':
                            body = encode(info)
                        else:
                            raise Problem('文档格式无效。')
                    else:
                        body = encode(srv.rpc(message))
                        quit_after_response = message.get('type') == 'quit' or srv.updates.state == 'installed'
        except Problem as exc:
            self.send(exc.status, 'application/json', encode(dict(ok=False, error=str(exc), status=exc.status)))
            return
        except (ValueError, TypeError, RecursionError):
            self.send(400, 'application/json', encode(dict(ok=False, error='请求格式无效。')))
            return
        except (OSError, http.client.HTTPException):
            self.send(502, 'application/json', encode(dict(ok=False, error='连接失败或文献无法读取。', status=502)))
            return
        self.send(200, mime, body)
        if quit_after_response:
            srv.running = False


class Desktop(ThreadingHTTPServer):
    request_queue_size = 32
    # Permit immediate restart after a previous connection entered TIME_WAIT.
    # On Windows SO_REUSEADDR has different semantics and can permit two binds.
    allow_reuse_address = os.name == 'posix'

    def __init__(self, port, runtime=None):
        super().__init__((HOST, port), Handler)
        self.host = f'{HOST}:{self.server_port}'
        self.origin = 'http://' + self.host
        self.token = secrets.token_urlsafe(32)
        self.url = self.origin + '/#' + self.token
        self.docs = Documents()
        self.models = DesktopModels()
        self.runtime = runtime or Runtime(ROOT / 'runtime')
        self.updates = Updates(ROOT, self.runtime.full)
        self.active = time.monotonic()
        self.running = True
        self.slots = threading.BoundedSemaphore(24)
        self.big_jobs = threading.BoundedSemaphore(2)

    def process_request(self, request, client_address):
        if not self.slots.acquire(blocking=False):
            return self.shutdown_request(request)
        super().process_request(request, client_address)

    def process_request_thread(self, request, client_address):
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.slots.release()

    def handle_error(self, request, client_address):
        if not isinstance(sys.exception(), OSError):
            print('小研书请求处理失败。', file=sys.stderr)

    def rpc(self, msg):
        action = msg.get('type')
        if action in ('hello', 'ping'):
            if msg.get('doc'):
                self.docs.get(msg['doc'])
            info = dict(ok=True, full=self.runtime.full, version='0.11.1')
            if action == 'hello' and not msg.get('doc'):
                info['pdfHosts'] = sorted(PDF_HOSTS)
            return info
        if action == 'quit':
            return dict(ok=True)
        if action in ('storageStatus', 'storageClear'):
            # Only release this launch's expired PDF leases. Active readers,
            # browser profiles and extracted application files are out of scope.
            with self.docs.lock:
                now = time.monotonic()
                expired = sum(row[1]['size'] for row in self.docs.rows.values() if row[0] + 1800 < now)
                if action == 'storageClear':
                    self.docs.cleanup(now)
                return dict(ok=True, temp=0 if action == 'storageClear' else expired,
                            freed=expired if action == 'storageClear' else 0,
                            session=sum(row[1]['size'] for row in self.docs.rows.values()))
        if action in UPDATE_ACTIONS:
            return self.updates.rpc(action)
        if isinstance(action, str) and action in DesktopModels.ACTIONS:
            return self.models.rpc(msg)
        if action == 'translate':
            return self.runtime.translate(msg)
        if action == 'fetch':
            return dict(ok=True, body=remote(msg.get('url')))
        if action in ('pdf', 'layout'):
            with self.big_jobs:
                if action == 'layout':
                    _, path = self.docs.get(msg.get('doc'))
                    return self.runtime.layout(path)
                url = msg.get('url')
                content = remote(url, pdf=True)
                name = unquote(urlsplit(url).path.rsplit('/', 1)[-1])
                if not name.lower().endswith('.pdf'):
                    name += '.pdf'
                return self.docs.add(content, name, msg.get('paper'))
        raise Problem('不支持该操作。')

    def run(self):
        # Run on the main thread so Ctrl+C, SIGTERM and the sidebar quit button
        # use the same shutdown path. Closed tabs cease to renew their leases.
        self.timeout = .35
        next_cleanup = 0
        while self.running and time.monotonic() - self.active < IDLE:
            self.handle_request()
            now = time.monotonic()
            if now >= next_cleanup:
                with self.docs.lock:
                    self.docs.cleanup(now)
                next_cleanup = now + 60

    def server_close(self):
        super().server_close()
        if hasattr(self, 'runtime'):
            self.updates.close()
            self.models.clear()
            self.runtime.close()
            self.docs.tmp.cleanup()


def create_server(port=None):
    if port is not None:
        return Desktop(port)
    # Browser storage is origin-bound. Reuse the same port across restarts and
    # editions; never point a browser at a pre-existing listener on that port.
    state = Path(os.environ.get('XDG_STATE_HOME') or Path.home() / '.local/state') / 'xiaoyanshu'
    state.mkdir(mode=0o700, parents=True, exist_ok=True)
    file = state / 'port'
    if file.is_file():
        port = int(file.read_text(encoding='ascii').strip())
        if not 1024 <= port <= 65535:
            raise ValueError('无效端口。')
        return Desktop(port)
    for _ in range(30):
        try:
            server = Desktop(18000 + secrets.randbelow(12000))
        except OSError:
            continue
        try:
            with file.open('x', encoding='ascii') as output:
                output.write(str(server.server_port))
        except BaseException:
            server.server_close()
            raise
        return server
    raise OSError('本机端口不可用。')


def main():
    parser = argparse.ArgumentParser(description='小研书 0.11.1 · 本机阅读服务')
    parser.add_argument('--no-browser', action='store_true', help='在终端显示一次启动链接')
    parser.add_argument('--port', type=int, help='指定回环端口，0 表示测试用随机端口')
    options = parser.parse_args()
    if options.port is not None and not 0 <= options.port <= 65535:
        parser.error('端口范围为 0 至 65535。')
    if os.name == 'posix':
        os.umask(0o077)
    try:
        server = create_server(options.port)
    except (OSError, ValueError):
        parser.exit(1, '无法启动小研书。请确认另一版本已经退出，并检查状态目录与端口。\n')
    with server:
        def stop(*_):
            server.running = False
        signal.signal(signal.SIGTERM, stop)
        signal.signal(signal.SIGINT, stop)
        if options.no_browser or not webbrowser.open_new_tab(server.url):
            print(server.url, flush=True)
            print('请仅在本机浏览器中打开此临时链接，切勿分享。', file=sys.stderr, flush=True)
        server.run()
    if server.updates.state == 'installed':
        try:
            os.chdir(ROOT)
            os.execv(str(ROOT/'XiaoYanShu'), [str(ROOT/'XiaoYanShu'), *sys.argv[1:]])
        except OSError:
            print('新版已安装，请手动启动 XiaoYanShu。旧版保留在', server.updates.backup, file=sys.stderr)


if __name__ == '__main__':
    main()
