"""Offline tests: python3 -B linux/test_server.py (no models or network required)."""
import hashlib
import http.client
import json
import os
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import server


class Policy(unittest.TestCase):
    def test_url_scope(self):
        for url in ('https://api.openalex.org/works?filter=doi%3A10.1%2Fx&select=title',
                    'https://api.crossref.org/works?query.title=water&rows=1'):
            self.assertTrue(server.destination(url, False))
        for url in ('https://arxiv.org/pdf/2304.12345v2', 'https://openreview.net/pdf?id=abc_12',
                    'https://link.springer.com/content/pdf/10.1007%2Fs10040-012-3456-7.pdf'):
            self.assertTrue(server.destination(url, True))
        for url in ('https://127.0.0.1/x', 'https://api.openalex.org@evil.invalid/works?filter=x',
                    'https://api.openalex.org/works?callback=hello',
                    'https://api.openalex.org/auth?select=title',
                    'http://arxiv.org/pdf/2410.12345', 'file:///etc/passwd',
                    'https://arxiv.org:443/pdf/2410.12345', 'https://arxiv.org.evil.invalid/pdf/2410.12345',
                    'https://pubs.usgs.gov/unsafe/%2e%2e/escape.pdf',
                    'https://openreview.net/pdf?id=x&url=https://example.org',
                    'https://arxiv.org/pdf/2410.12345\r\nHost: evil.invalid'):
            for pdf in (True, False):
                with self.subTest(url=url, pdf=pdf), self.assertRaises(server.Problem):
                    server.destination(url, pdf)

    def test_no_local_targets(self):
        for addr in ('127.0.0.1', '0.0.0.0', '10.1.2.3', '192.168.1.1', '169.254.169.254',
                     '::1', '::ffff:127.0.0.1', '64:ff9b::7f00:1', 'fe80::1', 'fc00::1', 'ff02::1'):
            self.assertFalse(server.public_ip(addr), addr)
        fake_dns = [(2, 1, 6, '', ('127.0.0.1', 443))]
        with patch.object(server.socket, 'getaddrinfo', return_value=fake_dns), self.assertRaises(server.Problem):
            server.remote('https://arxiv.org/pdf/2410.12345', True)

    def test_redirect_must_be_revalidated(self):
        with patch.object(server, 'PublicHTTPS') as client:
            res = client.return_value.getresponse.return_value
            res.status = 302
            res.getheader.return_value = 'https://169.254.169.254/data.pdf'
            with self.assertRaises(server.Problem):
                server.remote('https://arxiv.org/pdf/2410.12345', True)
            self.assertEqual(client.call_count, 1)

    def test_origin_is_stable_but_token_rotates(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, XDG_STATE_HOME=tmp):
            with server.create_server() as first:
                port, token = first.server_port, first.token
            with server.create_server() as second:
                self.assertEqual(port, second.server_port)
                self.assertNotEqual(token, second.token)


class Bridge(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        root = Path(self.folder.name)
        # Exercise the actual isolated subprocess protocol, without real model weights.
        (root / 'worker.py').write_text(
            'import sys,json\nfor line in sys.stdin:\n'
            ' r=json.loads(line); r.update(ok=True,backend="opus"); print(json.dumps(r))\n',
            encoding='utf-8')
        (root / 'pdf_layout.py').write_text(
            'import json,sys\nassert open(sys.argv[1],"rb").read(5)==b"%PDF-"\n'
            'print(json.dumps({"ok":True,"pages":[{"blocks":[]}] }))\n', encoding='utf-8')
        runtime = server.Runtime(root)
        runtime.python = Path(sys.executable)
        self.srv = server.Desktop(0, runtime)
        self.thread = threading.Thread(target=self.srv.run, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.srv.running = False
        self.thread.join(2)
        self.srv.server_close()
        self.folder.cleanup()

    def send(self, path='/rpc', data=None, **headers):
        client = http.client.HTTPConnection('127.0.0.1', self.srv.server_port, timeout=5)
        method = 'GET' if data is None else 'POST'
        if method == 'POST':
            headers.setdefault('X-XYS-Token', self.srv.token)
            headers.setdefault('Origin', self.srv.origin)
            if isinstance(data, bytes):
                headers.setdefault('Content-Type', 'application/pdf')
            else:
                data = server.encode(data)
                headers.setdefault('Content-Type', 'application/json')
        try:
            client.request(method, path, data, headers)
            r = client.getresponse()
            return r.status, r.read(), dict(r.getheaders())
        finally:
            client.close()

    def call(self, action, **kwargs):
        status, raw, _ = self.send(data=dict(type=action, **kwargs))
        self.assertEqual(status, 200, raw)
        return json.loads(raw)

    def test_host_origin_session_and_size(self):
        self.assertEqual(self.srv.server_address[0], '127.0.0.1')
        for headers in ({'Origin':'https://example.org'}, {'Origin':'null'}, {'Host':'evil.invalid'},
                        {'X-XYS-Token':'incorrect'}, {'Sec-Fetch-Site':'cross-site'}):
            self.assertEqual(self.send(data={'type':'hello'}, **headers)[0], 403)
        self.assertEqual(self.send(data={}, **{'Content-Length':str(1024*1024)})[0], 413)
        self.assertEqual(self.send('/upload', b'%PDF-', **{'Content-Length':str(server.PDF_LIMIT+1)})[0], 413)
        self.assertEqual(self.send(data={}, **{'Content-Type':'text/plain'})[0], 415)
        self.assertEqual(self.call('hello')['version'], '0.8.1')

    def test_only_bundled_scripts_and_assets(self):
        for path in ('/server.py', '/../linux/server.py', '/%2e%2e/linux/server.py', '/runtime/worker.py',
                     '/document.pdf', '/document.json', '/pdf/document.pdf', '//evil.invalid'):
            self.assertGreaterEqual(self.send(path)[0], 400, path)
        for path in ('/', '/bridge.js', '/pdf/', '/pdf/glossary.js', '/pdf/typography.js',
                     '/pdf/pdf.worker.mjs', '/pdf/wasm/openjpeg.wasm', '/pdf/reader.js'):
            status, raw, hdr = self.send(path)
            self.assertEqual(status, 200, path)
            self.assertNotIn(self.srv.token.encode(), raw)
            self.assertIn("script-src 'self'", hdr['Content-Security-Policy'])
            self.assertNotIn('Access-Control-Allow-Origin', hdr)
            if path.endswith('reader.js'):
                self.assertEqual(raw.count(b'window.XysDocument('), 2)
                self.assertNotIn(b"fetch('/document.", raw)

    def test_authenticated_document_and_worker(self):
        pdf = b'%PDF-1.6\nTest fixture\n%%EOF'
        self.assertEqual(self.send('/upload', b'bad')[0], 400)
        status, raw, _ = self.send('/upload', pdf, **{'X-XYS-Name':'water.pdf'})
        self.assertEqual(status, 200)
        key = json.loads(raw)['doc']
        self.assertEqual(self.send('/document', {'doc':key, 'kind':'pdf'})[1], pdf)
        meta = json.loads(self.send('/document', {'doc':key, 'kind':'json'})[1])
        self.assertEqual(meta['hash'], hashlib.sha256(pdf).hexdigest())
        self.assertEqual(self.send('/document', {'doc':'../server.py','kind':'pdf'})[0], 404)
        self.assertEqual(self.send('/document', {'doc':key,'kind':'pdf'}, **{'X-XYS-Token':'bad'})[0], 403)
        self.assertTrue(self.call('layout', doc=key)['pages'])
        for purpose in ('title', 'abstract', 'pdf'):
            response = self.call('translate', purpose=purpose, texts=['A regional aquifer'])
            self.assertEqual(response['texts'], ['A regional aquifer'])
        self.assertEqual(self.send(data=dict(type='translate', purpose='title', texts=['a']*13))[0], 400)
        self.assertTrue(self.call('quit')['ok'])
        self.thread.join(2)
        self.assertFalse(self.thread.is_alive())


if __name__ == '__main__':
    unittest.main(verbosity=2)
