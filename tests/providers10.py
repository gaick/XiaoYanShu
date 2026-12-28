"""Offline contract tests for the shared Windows/Linux model client.

Run with python tests/providers10.py. All requests use a dummy in-memory transport.
"""
import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'linux'))
import model_client as client

KEY = 'dummy-unit-only'
TEXT = '含水层第 2 页'
PROMPT = '为什么取这个值？'
SYS = '根据论文回答'
MODELS = {
    'deepseek': ('deepseek-flash', 'https://api.deepseek.com', '/chat/completions'),
    'openai': ('gpt-6-luna', 'https://api.openai.com/v1', '/v1/responses'),
    'anthropic': ('claude-haiku-5-5', 'https://api.anthropic.com/v1', '/v1/messages'),
    'gemini': ('gemini-3.5-flash-lite', 'https://generativelanguage.googleapis.com/v1beta',
               '/v1beta/models/gemini-3.5-flash-lite:generateContent'),
    'custom': ('custom-chat', 'https://proxy.example/v1', '/v1/chat/completions'),
}


def fixture(provider, answer):
    if provider == 'anthropic':
        return dict(content=[dict(type='thinking', thinking='ignore'), dict(type='text', text=answer)])
    if provider == 'gemini':
        return dict(candidates=[dict(finishReason='STOP', content=dict(
            parts=[dict(text='ignore', thought=True), dict(text=answer)]))])
    if provider == 'openai':
        return dict(status='completed', output=[dict(type='reasoning'), dict(
            type='message', content=[dict(type='output_text', text=answer)])])
    return dict(choices=[dict(message=dict(content=answer, reasoning_content='ignore'))])


class Providers(unittest.TestCase):
    def setUp(self):
        self.session = client.ModelSession()
        self.addCleanup(self.session.clear)
        stub = patch.object(client, 'PublicHTTPS')
        self.transport = stub.start()
        self.addCleanup(stub.stop)
        self.send = self.transport.return_value.request
        self.reply = self.transport.return_value.getresponse.return_value.__enter__.return_value
        self.reply.status, self.reply.length = 200, None

    def target(self, provider):
        model, base, _ = MODELS[provider]
        destination = dict(provider=provider, baseUrl=base, model=model)
        status = self.session.rpc(dict(type='modelSave', apiKey=KEY, **destination))
        self.assertEqual(dict(ok=True, configured=True, **destination), status)
        self.assertEqual(status, self.session.rpc(dict(type='modelStatus')))
        return destination

    def test_native_and_compatible(self):
        for provider, (model, url, path) in MODELS.items():
            with self.subTest(provider=provider):
                dest = self.target(provider)
                self.reply.read.return_value = json.dumps(fixture(provider, TEXT + KEY)).encode()
                for kind in ('modelTest', 'modelChat'):
                    test = kind == 'modelTest'
                    response = self.session.rpc(dict(type=kind, system=SYS, prompt=PROMPT, **dest))
                    self.assertEqual(response['reply'], '连接成功' if test else TEXT + '[已隐藏]')
                    self.assertEqual(self.transport.call_args.args, (url.split('/')[2],))
                    self.assertEqual(self.send.call_args.args, ('POST', path))
                    body = self.send.call_args.kwargs['body']
                    self.assertNotIn(KEY, body.decode())
                    req = json.loads(body)
                    headers = self.send.call_args.kwargs['headers']
                    auth = {k: v for k, v in headers.items() if KEY in v}
                    if test:
                        self.assertNotIn(PROMPT, body.decode())
                        self.assertNotIn(SYS, body.decode())
                    prompt = 'OK' if test else PROMPT
                    system = 'Reply with OK only.' if test else SYS
                    if provider == 'gemini':
                        self.assertEqual(auth, {'x-goog-api-key': KEY})
                        self.assertEqual(req['systemInstruction']['parts'][0]['text'], system)
                        self.assertEqual(req['contents'][0]['parts'][0]['text'], prompt)
                        self.assertNotIn('model', req)
                    elif provider == 'anthropic':
                        self.assertEqual(auth, {'x-api-key': KEY})
                        self.assertTrue(headers['anthropic-version'])
                        self.assertEqual(req['system'], system)
                        self.assertEqual(req['messages'], [dict(role='user', content=prompt)])
                    else:
                        self.assertEqual(auth, {'Authorization': 'Bearer ' + KEY})
                        if provider == 'openai':
                            self.assertIs(req['store'], False)
                            self.assertEqual(req['instructions'], system)
                            self.assertEqual(req['input'], prompt)
                        else:
                            self.assertEqual(req['messages'], [dict(role='system', content=system),
                                                               dict(role='user', content=prompt)])
                    if provider != 'gemini':
                        self.assertEqual(req['model'], model)
        self.assertFalse(self.session.rpc(dict(type='modelClear'))['configured'])

    def test_endpoint_and_provider_cannot_drift(self):
        for provider in MODELS:
            target = self.target(provider)
            for change in (dict(provider='other'), dict(model='different'),
                           dict(baseUrl='https://wrong.example')):
                for kind in ('modelChat', 'modelTest'):
                    with self.assertRaisesRegex(client.Problem, '连接已更改'):
                        self.session.rpc(dict(type=kind, system=SYS, prompt=PROMPT, **{**target, **change}))
            with self.assertRaises(client.Problem):
                self.session.rpc(dict(type='modelSave', provider=provider, model='foo', apiKey=KEY,
                                      baseUrl='' if provider == 'custom' else 'https://wrong.example'))
        for model in ('..', '../x', 'gm?x=1', 'gm/extra', 'gm:generateContent', 'gm%2fkey'):
            with self.assertRaises(client.Problem):
                self.session.rpc(dict(type='modelSave', provider='gemini', model=model, apiKey=KEY))
        self.transport.assert_not_called()

    def test_malformed_refusal_truncation(self):
        for provider in MODELS:
            target = self.target(provider)
            msg = dict(type='modelChat', prompt=PROMPT, system=SYS, **target)
            self.reply.read.return_value = b'invalid response with dummy-unit-only'
            with self.assertRaisesRegex(client.Problem, '格式不符'):
                self.session.rpc(msg)
            data = fixture(provider, TEXT)
            if provider == 'openai':
                data['status'] = 'incomplete'
                rejected = {'output': [dict(type='message', content=[dict(type='refusal')])]}
            elif provider == 'anthropic':
                data['stop_reason'] = 'max_tokens'
                rejected = dict(stop_reason='refusal')
            elif provider == 'gemini':
                data['candidates'][0]['finishReason'] = 'MAX_TOKENS'
                rejected = dict(promptFeedback=dict(blockReason='SAFETY'))
            else:
                data['choices'][0]['finish_reason'] = 'length'
                rejected = dict(choices=[dict(finish_reason='content_filter')])
            self.reply.read.return_value = json.dumps(data).encode()
            self.assertIn('长度上限', self.session.rpc(msg)['reply'])
            self.reply.read.return_value = json.dumps(rejected).encode()
            with self.assertRaisesRegex(client.Problem, '服务商'):
                self.session.rpc(msg)


if __name__ == '__main__':
    unittest.main(verbosity=2)
