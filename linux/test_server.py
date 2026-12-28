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
from urllib.parse import quote

sys.path.insert(0, str(Path(__file__).resolve().parent))
import server
import model_client


class Policy(unittest.TestCase):
    def test_url_scope(self):
        for url in ('https://api.openalex.org/works?filter=doi%3A10.1%2Fx&select=title',
                    'https://api.crossref.org/works?query.title=water&rows=1'):
            self.assertTrue(server.destination(url, False))
        for url in ('https://arxiv.org/pdf/2304.12345v2', 'https://openreview.net/pdf?id=abc_12',
                    'https://drpress.org/ojs/index.php/mmaa/article/download/33794/33066',
                    'https://link.springer.com/content/pdf/10.1007%2Fs10040-012-3456-7.pdf'):
            self.assertTrue(server.destination(url, True))
        for url in ('https://127.0.0.1/x', 'https://api.openalex.org@evil.invalid/works?filter=x',
                    'https://api.openalex.org/works?callback=hello',
                    'https://api.openalex.org/auth?select=title',
                    'http://arxiv.org/pdf/2410.12345', 'file:///etc/passwd',
                    'https://arxiv.org:443/pdf/2410.12345', 'https://arxiv.org.evil.invalid/pdf/2410.12345',
                    'https://pubs.usgs.gov/unsafe/%2e%2e/escape.pdf',
                    'https://drpress.org/ojs/index.php/mmaa/article/view/33794/33066',
                    'https://drpress.org/ojs/index.php/mmaa/article/download/33794/33066?token=abc',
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

    def test_oa_download_validation(self):
        url = 'https://drpress.org/ojs/index.php/mmaa/article/download/33794/33066'
        with patch.object(server, 'PublicHTTPS') as client:
            res = client.return_value.getresponse.return_value
            res.length = None
            res.getheader.return_value = None
            for status, body, reason in (
                (200, b'<html><title>Bot Verification</title>', '浏览器验证'),
                (200, b'<!DOCTYPE html><p>discussion</p>', '网页'),
                (200, b'%PDF-1.7\n', '不完整'),
                (403, b'', '限制了直接访问'),
                (429, b'', '请求过多'),
                (503, b'', '暂时无响应')
            ):
                res.status = status
                res.read.side_effect = [body, b'']
                with self.subTest(status=status, body=body), self.assertRaisesRegex(server.Problem, reason):
                    server.remote(url, True)
            res.status = 200
            res.read.side_effect = [b'%PDF-1.7\n', b'%%EOF', b'']
            self.assertEqual(server.remote(url, True), b'%PDF-1.7\n%%EOF')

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
        # Never let the tests see a user's opt-in marker or desktop bus.
        state = patch.dict(os.environ, XDG_STATE_HOME=str(root / 'state'),
                           DBUS_SESSION_BUS_ADDRESS='unix:path=' + str(root / 'no-bus'))
        state.start()
        self.addCleanup(state.stop)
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

    def test_storage(self):
        # Complete the periodic sweep on the first loop before simulating age.
        self.assertEqual(self.call('storageStatus')['temp'], 0)
        docs = self.srv.docs
        data = b'%PDF-1.7\nabc\n%%EOF'
        current = docs.add(data, 'current.pdf')['doc']
        old = docs.add(data, 'old.pdf')['doc']
        with docs.lock:
            last, info, file = docs.rows[old]
            docs.rows[old] = last - 1900, info, file
        self.assertEqual(self.srv.rpc({'type': 'storageStatus'})['temp'], len(data))
        self.assertTrue(file.exists())
        self.assertEqual(self.call('storageClear')['freed'], len(data))
        self.assertFalse(file.exists())
        self.assertEqual(docs.get(current)[1].read_bytes(), data)
        self.assertEqual(self.call('storageStatus')['session'], len(data))
        self.assertEqual(self.send(data={'type':'storagePurge'})[0], 400)

    def test_model_session(self):
        key = 'dummy-unit-only'
        for name in ('model.js', 'model.css'):
            self.assertEqual(self.send('/' + name)[:2], self.send('/pdf/' + name)[:2])
            self.assertEqual(self.send('/pdf/' + name)[0], 200)
        self.assertEqual(self.send(data={'type': 'modelStatus'}, **{'X-XYS-Token':'wrong'})[0], 403)
        status = self.call('modelStatus')
        self.assertEqual(status, dict(ok=True, configured=False, model='deepseek-flash',
                                      baseUrl='https://api.deepseek.com'))
        with patch.object(model_client, 'PublicHTTPS') as transport:
            self.assertEqual(self.send(data={'type':'modelTest'})[0], 400)
            saved = self.call('modelSave', baseUrl='https://MODEL.example:443/v1/chat/completions/',
                              model='test-a', apiKey=key)
            target = dict(model='test-a', baseUrl='https://model.example/v1')
            self.assertEqual(saved, dict(ok=True, configured=True, **target))
            self.assertEqual(saved, self.call('modelStatus'))
            chat = dict(type='modelChat', system='sys', prompt='如何理解这一句？', **target)
            for change, code in (({'baseUrl':'https://other.example'}, 409),
                                 ({'model':'test-b'}, 409), ({'prompt':'a' * 65001}, 400)):
                self.assertEqual(self.send(data={**chat, **change})[0], code)
            transport.assert_not_called()
            conn = transport.return_value
            res = conn.getresponse.return_value.__enter__.return_value
            res.status, res.length = 200, None
            res.read.return_value = json.dumps({'choices':[{'message':{'content':'答复 ' + key}}]}).encode()
            self.assertEqual(self.call('modelTest', prompt='PRIVATE_PDF')['reply'], '连接成功')
            self.assertNotIn(b'PRIVATE_PDF', conn.request.call_args.kwargs['body'])
            self.assertEqual(self.call('modelChat', **{k:v for k,v in chat.items() if k != 'type'})['reply'],
                             '答复 [已隐藏]')
            self.assertEqual(transport.call_args.args, ('model.example',))
            self.assertEqual(conn.request.call_args.args, ('POST', '/v1/chat/completions'))
            request = conn.request.call_args.kwargs
            self.assertEqual(request['headers']['Authorization'], 'Bearer ' + key)
            self.assertEqual(json.loads(request['body'])['messages'],
                             [{'role':'system', 'content':'sys'}, {'role':'user', 'content':chat['prompt']}])
            for code in (302, 401, 429, 500):
                res.status = code
                conn.request.reset_mock()
                res.read.reset_mock()
                status, raw, _ = self.send(data=chat)
                self.assertEqual(status, 502)
                self.assertNotIn(key.encode(), raw)
                conn.request.assert_called_once()
                res.read.assert_not_called()
            res.status, res.length = 200, model_client.LIMIT + 1
            self.assertEqual(self.send(data=chat)[0], 502)
            res.read.assert_not_called()
            self.assertFalse(self.call('modelClear')['configured'])
            self.assertEqual(self.send(data=chat)[0], 400)

    def test_model_destinations(self):
        msg = dict(type='modelSave', model='test', apiKey='dummy-unit-only')
        for url in ('http://invalid.example', 'https://localhost', 'https://test.local',
                    'https://127.0.0.1/', 'https://[::1]/', 'https://user:pw@model.example/',
                    'https://model.example/?token=123', 'https://model.example/..',
                    'https://model.example/%2e', 'https://model.example:0',
                    'https://model.example/dummy-unit-only'):
            with self.subTest(url=url):
                self.assertEqual(self.send(data=dict(msg,baseUrl=url))[0], 400)
        self.assertEqual(self.send(data=dict(msg,apiKey='a\r\nb'))[0], 400)
        self.assertEqual(self.send(data=dict(msg,baseUrl=''))[0], 200)
        fake_dns = [(2, 1, 6, '', ('1.1.1.1', 443)), (2, 1, 6, '', ('127.0.0.1', 443))]
        with patch.object(model_client.socket, 'getaddrinfo', return_value=fake_dns):
            # In-process RPC, so the DNS stub cannot affect the local HTTP client.
            with self.assertRaisesRegex(model_client.Problem, '不可访问'):
                self.srv.rpc(dict(type='modelTest'))

    def test_host_origin_session_and_size(self):
        self.assertEqual(self.srv.server_address[0], '127.0.0.1')
        for headers in ({'Origin':'https://example.org'}, {'Origin':'null'}, {'Host':'evil.invalid'},
                        {'X-XYS-Token':'incorrect'}, {'Sec-Fetch-Site':'cross-site'}):
            self.assertEqual(self.send(data={'type':'hello'}, **headers)[0], 403)
        self.assertEqual(self.send(data={}, **{'Content-Length':str(1024*1024)})[0], 413)
        self.assertEqual(self.send('/upload', b'%PDF-', **{'Content-Length':str(server.PDF_LIMIT+1)})[0], 413)
        self.assertEqual(self.send(data={}, **{'Content-Type':'text/plain'})[0], 415)
        self.assertEqual(self.call('hello')['version'], '0.11.1')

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

    def test_paper_source_and_history_page(self):
        pdf = b'%PDF-1.6\nSummary fixture\n%%EOF'
        digest = hashlib.sha256(pdf).hexdigest()
        paper = dict(title='流域径流与补给', doi='10.1234/fixture', startPage=12,
                     expectedHash=digest, path='/ignored/private.pdf')
        def upload(info):
            return self.send('/upload', pdf, **{'X-XYS-Name':quote('C:\\private\\test.pdf'),
                             'X-XYS-Paper':quote(json.dumps(info, ensure_ascii=False))})
        status, raw, _ = upload(paper)
        self.assertEqual(status, 200, raw)
        meta = json.loads(self.send('/document', {'doc':json.loads(raw)['doc'], 'kind':'json'})[1])
        self.assertEqual(meta, dict(name='test.pdf', hash=digest, size=len(pdf),
                                    title=paper['title'], doi=paper['doi'], startPage=12))
        with patch.object(server, 'remote', return_value=pdf) as download:
            link = 'https://arxiv.org/pdf/2401.12345'
            doc = self.call('pdf', url=link, paper=paper)['doc']
            download.assert_called_once_with(link, pdf=True)
            remote = json.loads(self.send('/document', {'doc':doc, 'kind':'json'})[1])
            self.assertEqual(remote, dict(meta, name='2401.12345.pdf'))
            status, raw, _ = self.send(data=dict(type='pdf', url=link,
                                      paper=dict(paper, expectedHash='f' * 64)))
            self.assertEqual(status, 400)
            self.assertIn('不一致', json.loads(raw)['error'])
        for bad in ['F' * 64, 'z', 'd' * 64, False]:
            self.assertEqual(upload(dict(paper, expectedHash=bad))[0], 400)
        self.assertEqual(len(self.srv.docs.rows), 2)
        status, raw, _ = upload(dict(paper, title='C:\\private\\test.pdf', doi='file:///abc', startPage=-1))
        self.assertEqual(status, 200)
        safe = json.loads(self.send('/document', {'doc':json.loads(raw)['doc'], 'kind':'json'})[1])
        self.assertEqual((safe['title'], safe['doi'], safe['startPage']), ('','',1))

    def test_authenticated_document_and_worker(self):
        pdf = b'%PDF-1.6\nTest fixture\n%%EOF'
        self.assertEqual(self.send('/upload', b'bad')[0], 400)
        status, raw, _ = self.send('/upload', pdf, **{'X-XYS-Name':'water.pdf'})
        self.assertEqual(status, 200)
        key = json.loads(raw)['doc']
        self.assertEqual(self.send('/document', {'doc':key, 'kind':'pdf'})[1], pdf)
        meta = json.loads(self.send('/document', {'doc':key, 'kind':'json'})[1])
        self.assertEqual(meta['hash'], hashlib.sha256(pdf).hexdigest())
        self.assertEqual((meta['title'], meta['doi'], meta['startPage']), ('','',1))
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
