"""小研书 0.8.0 • Single-user desktop bridge. Requires Python 3.11+, stdlib only."""
from __future__ import annotations

import argparse
import hashlib
import http.client
import ipaddress
import json
import mimetypes
import os
from pathlib import Path
import re
import secrets
import signal
import socket
import ssl
import subprocess
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit, parse_qsl, unquote, urljoin
import webbrowser

HERE = Path(__file__).resolve().parent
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
}


class Problem(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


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
        query_ok = (re.fullmatch(r'id=[a-zA-Z0-9_-]{1,128}', u.query)
                    if host == 'openreview.net' else not u.query)
        if not query_ok or not re.fullmatch(PDF_HOSTS[host], path, re.ASCII):
            raise Problem('此链接请先在浏览器下载，再打开本地 PDF。')
    else:
        pairs = parse_qsl(u.query, keep_blank_values=True, strict_parsing=True,
                          max_num_fields=12, errors='strict')
        if (u.path != '/works' or u.fragment or not pairs or
                not all(k in API[host] for k, _ in pairs) or
                len(dict(pairs)) != len(pairs)):
            raise Problem('只支持论文检索接口。')
    return host, u.path + (('?' + u.query) if u.query else '')


def public_ip(address):
    ip = ipaddress.ip_address(address)
    if not ip.is_global or ip.is_multicast or ip.is_reserved or ip.is_loopback:
        return False
    if ip.version == 6:
        # Exclude mapped addresses, 6to4, IPv4 translation and tunnelling.
        return ip in ipaddress.ip_network('2000::/3') and not (ip.ipv4_mapped or ip.sixtofour or ip.teredo)
    return True


class PublicHTTPS(http.client.HTTPSConnection):
    """Connect to the exact verified IP. Keep the original name for TLS/SNI."""
    def connect(self):
        addresses = socket.getaddrinfo(self.host, 443, type=socket.SOCK_STREAM)
        if not addresses or not all(public_ip(a[4][0]) for a in addresses):
            raise Problem('此地址不可访问。', 403)
        for family, kind, proto, _, addr in addresses:
            sock = socket.socket(family, kind, proto)
            try:
                sock.settimeout(self.timeout)
                sock.connect(addr)
            except OSError:
                sock.close()
                continue
            try:
                self.sock = self._context.wrap_socket(sock, server_hostname=self.host)
            except BaseException:
                sock.close()
                raise
            return
        raise Problem('无法连接文献服务。', 502)


def tls_context():
    context = ssl.create_default_context()
    # Standalone Python can be built against a different default CA file.
    # Use the distribution's trust store, never disable certificate checks.
    if (sys.platform == 'linux' and not context.cert_store_stats()['x509_ca']
            and not os.getenv('SSL_CERT_FILE') and not os.getenv('SSL_CERT_DIR')):
        for bundle in ('/etc/ssl/certs/ca-certificates.crt', '/etc/pki/tls/certs/ca-bundle.crt',
                       '/etc/ssl/ca-bundle.pem', '/etc/ssl/cert.pem'):
            if Path(bundle).is_file():
                context.load_verify_locations(cafile=bundle)
                break
    return context


def remote(url, pdf=False):
    deadline = time.monotonic() + (55 if pdf else 12)
    limit = PDF_LIMIT if pdf else 24 * MIB
    for _ in range(4):
        host, path = destination(url, pdf)
        conn = PublicHTTPS(host, timeout=12 if pdf else 8, context=tls_context())
        try:
            conn.request('GET', path, headers={
                'User-Agent': 'XiaoYanShu/0.8.0 (+https://github.com/gaick/XiaoYanShu)',
                'Accept': 'application/pdf' if pdf else 'application/json',
                'Accept-Encoding': 'identity', 'Connection': 'close'})
            response = conn.getresponse()
            if pdf and response.status in (301, 302, 303, 307, 308) and response.getheader('Location'):
                url = urljoin(url, response.getheader('Location'))
                continue  # validate host, path and resolved addresses on every hop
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
                if pdf and len(data) >= 1024 and b'%PDF-' not in data[:1024]:
                    raise Problem('此链接没有返回可直接阅读的 PDF。')
            if pdf:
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

    def add(self, data, name):
        if not data or len(data) > PDF_LIMIT or b'%PDF-' not in data[:1024]:
            raise Problem('请选择有效的 PDF 文件，最大 128 MB。')
        name = re.sub(r'[\x00-\x1f\x7f/\\]', '', name)[:180] or '论文.pdf'
        key = secrets.token_urlsafe(24)
        path = Path(self.tmp.name).resolve() / (key + '.pdf')
        info = dict(name=name, size=len(data), hash=hashlib.sha256(data).hexdigest(), startPage=1)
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
    if path in ('/pdf/typography.js', '/pdf/glossary.js'):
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
    if path == '/app.js':
        data = data.replace('小研书 0.7 ·'.encode(), '小研书 0.8 ·'.encode())
    mime = {'.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
            '.wasm': 'application/wasm', '.html': 'text/html', '.svg': 'image/svg+xml'}
    return mime.get(file.suffix) or mimetypes.guess_type(file.name)[0] or 'application/octet-stream', data


class Handler(BaseHTTPRequestHandler):
    server_version = 'XiaoYanShu/0.8.0'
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
                        body = encode(srv.docs.add(data, unquote(self.headers.get('X-XYS-Name', '论文.pdf'))))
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
                        quit_after_response = message.get('type') == 'quit'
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
        self.runtime = runtime or Runtime(ROOT / 'runtime')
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
            return dict(ok=True, full=self.runtime.full, version='0.8.0')
        if action == 'quit':
            return dict(ok=True)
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
                return self.docs.add(content, name)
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
    parser = argparse.ArgumentParser(description='小研书 0.8.0 · 本机阅读服务')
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


if __name__ == '__main__':
    main()
