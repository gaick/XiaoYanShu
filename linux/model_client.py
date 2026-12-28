"""Shared Windows/Linux session transport for native and compatible model APIs."""
import http.client
import ipaddress
import json
import os
from pathlib import Path
import re
import socket
import ssl
import sys
import threading
import time
from urllib.parse import urlsplit


class Problem(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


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
        addresses = socket.getaddrinfo(self.host, self.port, type=socket.SOCK_STREAM)
        if not addresses or not all(public_ip(a[4][0]) for a in addresses):
            raise Problem('此地址不可访问。', 403)
        deadline = time.monotonic() + self.timeout
        for family, kind, proto, _, addr in addresses:
            sock = socket.socket(family, kind, proto)
            try:
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    sock.close()
                    break
                sock.settimeout(remaining)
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
        raise Problem('无法连接远程服务，请检查网络。', 502)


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


DEFAULT_BASE = 'https://api.deepseek.com'
DEFAULT_MODEL = 'deepseek-flash'
PROVIDERS = {
    'deepseek': DEFAULT_BASE,
    'openai': 'https://api.openai.com/v1',
    'anthropic': 'https://api.anthropic.com/v1',
    'gemini': 'https://generativelanguage.googleapis.com/v1beta',
}
COMPLETIONS = '/chat/completions'
LIMIT = 2 * 1024 * 1024


def endpoint(raw):
    if not isinstance(raw, str) or len(raw) > 512:
        raise Problem('模型地址过长或无效。')
    raw = raw.strip() or DEFAULT_BASE
    # A base URL is not a general request target. No userinfo, IP literals,
    # encoded slashes, query credentials, fragments or relative path segments.
    match = re.fullmatch(r'https://([a-z0-9.-]+)(?::([0-9]{1,5}))?((?:/[\w.~\-]+)*)/?',
                         raw, re.ASCII | re.IGNORECASE)
    if not match:
        raise Problem('请填写 HTTPS 模型服务地址，不要包含账号、密钥或查询参数。')
    name, port, path = match.groups()
    name = name.lower()
    labels = name.split('.')
    if (len(name) > 253 or len(labels) < 2 or not labels[-1][:1].isalpha()
            or not all(re.fullmatch(r'[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?', part)
                       for part in labels)
            or name.endswith(('.localhost', '.local', '.internal', '.lan', '.home.arpa'))
            or any(part in ('.', '..') for part in path.split('/'))):
        raise Problem('请使用公网域名，不能使用本地地址、IP 或相对路径。')
    number = int(port or 443)
    if not 1 <= number <= 65535:
        raise Problem('模型服务端口无效。')
    if path.endswith(COMPLETIONS):
        path = path[:-len(COMPLETIONS)]
    return 'https://' + name + (f':{number}' if number != 443 else '') + path


def credentials(message):
    # Native providers cannot be directed at lookalike hosts or custom paths.
    # Pre-0.10 requests had no provider field and used Chat Completions.
    provider = message.get('provider')
    raw = message.get('baseUrl', '')
    if provider is None:
        base = endpoint(raw)
    elif provider == 'custom':
        if not isinstance(raw, str) or not raw.strip():
            raise Problem('请填写兼容接口的 HTTPS 地址。')
        base = endpoint(raw)
    elif isinstance(provider, str) and provider in PROVIDERS:
        base = PROVIDERS[provider]
        if raw not in ('', base, base + '/'):
            raise Problem('预设的模型服务地址不能修改，请重新选择服务商。')
    else:
        raise Problem('请选择支持的模型服务。')
    name, key = message.get('model'), message.get('apiKey')
    if (not isinstance(name, str) or not 1 <= len(name.strip()) <= 160 or
            re.search(r'[\x00-\x1f\x7f]', name)):
        raise Problem('请填写服务商提供的模型名称，最多 160 个字符。')
    if not isinstance(key, str) or not re.fullmatch(r'[!-~]{1,4096}', key):
        raise Problem('请填写有效的 API Key，不要包含空格或换行。')
    if len(key) > 6 and (key in base or key in name):
        raise Problem('请勿在模型地址或名称中填写 API Key。')
    name = name.strip()
    if provider == 'gemini':
        # No model names with an embedded URL, extra path, query or action.
        name = name.removeprefix('models/')
        if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._-]{0,159}', name):
            raise Problem('请填写 Gemini 模型 ID，不要包含网址或请求路径。')
    return base, name, key, provider


def destination(config):
    base, model, key, provider = config
    path = urlsplit(base).path
    headers = {'Content-Type': 'application/json', 'Accept': 'application/json',
               'Accept-Encoding': 'identity', 'User-Agent': 'XiaoYanShu/0.10.0'}
    if provider == 'anthropic':
        headers['anthropic-version'] = '2026-10-21'
        headers['x-api-key'] = key
        return path + '/messages', headers
    if provider == 'gemini':
        headers['x-goog-api-key'] = key
        return path + '/models/' + model + ':generateContent', headers
    headers['Authorization'] = 'Bearer ' + key
    return path + ('/responses' if provider == 'openai' else COMPLETIONS), headers


def request_body(msg, config):
    base, model, _, provider = config
    test = msg['type'] == 'modelTest'
    if (not test or provider or 'baseUrl' in msg) and (
            msg.get('baseUrl') != base or msg.get('model') != model or
            msg.get('provider') != provider):
        raise Problem('模型连接已更改，请重新确认发送目标后再试。', 409)
    if test:
        # Never forward a supplied document, prompt or other user input on a test.
        system, prompt = 'Reply with OK only.', 'OK'
    else:
        system, prompt = msg.get('system'), msg.get('prompt')
        if (not isinstance(system, str) or not isinstance(prompt, str) or
                not system.strip() or not prompt.strip() or len(system) > 8192 or len(prompt) > 65000):
            raise Problem('模型请求为空或过长，请缩短选段或问题。')
    if provider == 'openai':
        payload = dict(model=model, instructions=system, input=prompt, store=False,
                       max_output_tokens=640 if test else 4096)
        if model == 'gpt-6-luna':
            payload['reasoning'] = {'effort': 'none' if test else 'low'}
    elif provider == 'anthropic':
        payload = dict(model=model, system=system, messages=[dict(role='user', content=prompt)],
                       max_tokens=512 if test else 4096)
    elif provider == 'gemini':
        payload = dict(systemInstruction=dict(parts=[dict(text=system)]),
                       contents=[dict(role='user', parts=[dict(text=prompt)])],
                       generationConfig=dict(maxOutputTokens=640 if test else 4096))
    else:
        payload = dict(model=model, stream=False, messages=[
            dict(role='system', content=system), dict(role='user', content=prompt)])
        if urlsplit(base).hostname == 'api.deepseek.com' and test:
            payload['thinking'] = {'type': 'disabled'}
        if re.match(r'^(?:o[134]|gpt-[56])(?:[.-]|$)', model):
            payload['max_completion_tokens'] = 640 if test else 4096
        else:
            payload['max_tokens'] = 128 if test else 3072
    return json.dumps(payload, ensure_ascii=False).encode('utf-8')


def extract_answer(data, provider):
    # Only render final text. Skip tool calls, reasoning and thought blocks.
    refused = '服务商未能返回这段内容，请核实选句和问题。'
    if provider == 'openai':
        if data.get('status') in ('failed', 'cancelled'):
            raise Problem('OpenAI 未完成此次请求，请稍后再试。', 502)
        parts = [part for message in data['output'] if message.get('type') == 'message'
                 for part in message['content']]
        if any(p.get('type') == 'refusal' for p in parts):
            raise Problem(refused, 502)
        answer = '\n'.join(p['text'] for p in parts if p.get('type') == 'output_text')
        truncated = data.get('status') == 'incomplete'
    elif provider == 'anthropic':
        if data.get('stop_reason') == 'refusal':
            raise Problem(refused, 502)
        answer = '\n'.join(p['text'] for p in data['content'] if p.get('type') == 'text')
        truncated = data.get('stop_reason') == 'max_tokens'
    elif provider == 'gemini':
        if data.get('promptFeedback', {}).get('blockReason'):
            raise Problem(refused, 502)
        candidate = data['candidates'][0]
        if candidate.get('finishReason') not in (None, 'STOP', 'MAX_TOKENS'):
            raise Problem(refused, 502)
        answer = '\n'.join(p['text'] for p in candidate.get('content', {}).get('parts', [])
                           if 'text' in p and not p.get('thought'))
        truncated = candidate.get('finishReason') == 'MAX_TOKENS'
    else:
        choice = data['choices'][0]
        if choice.get('finish_reason') == 'content_filter' or choice['message'].get('refusal'):
            raise Problem(refused, 502)
        answer = choice['message']['content']
        if isinstance(answer, list):
            answer = '\n'.join(x['text'] for x in answer if x.get('type') == 'text')
        truncated = choice.get('finish_reason') == 'length'
    return answer, truncated


def response_text(res, key, test, provider=None):
    status = res.status
    if 300 <= status < 400:
        raise Problem('模型接口返回重定向，已停止请求，请填写最终 HTTPS 地址。', 502)
    if status != 200:
        hint = {400: '请检查模型名称、接口格式或上下文长度。',
                401: 'API Key 无效，请检查密钥。',
                402: '模型账户余额不足，请检查服务商账户。',
                403: '请检查密钥和模型访问权限。',
                404: '请检查接口地址及模型名称。',
                413: '请缩短选段或问题。',
                422: '请检查模型名称和请求格式。',
                429: '请检查服务商额度或稍后再试。',
                503: '模型服务暂时繁忙，请稍后再试。',
                529: '模型服务暂时繁忙，请稍后再试。'}
        # Upstream error bodies may contain the Authorization header or prompt.
        raise Problem('模型请求失败（HTTP %d），%s' % (status, hint.get(status, '请稍后再试。')), 502)
    if res.length is not None and res.length > LIMIT:
        raise Problem('模型回复过大，请缩短问题。', 502)
    raw = res.read(LIMIT + 1)
    if len(raw) > LIMIT:
        raise Problem('模型回复过大，请缩短问题。', 502)
    try:
        answer, truncated = extract_answer(json.loads(raw.decode('utf-8-sig')), provider)
        if not isinstance(answer, str):
            raise ValueError()
        answer.encode('utf-8')
    except (KeyError, TypeError, IndexError, ValueError, AttributeError, RecursionError):
        raise Problem('模型回复格式不符，请核对服务商、接口类型及模型名称。', 502) from None
    if not answer.strip():
        if truncated:
            raise Problem('推理达到输出上限，未收到正文。请缩短问题或更换模型。', 502)
        raise Problem('模型未返回可显示的文字，请检查模型设置。', 502)
    if len(answer) > 64000:
        raise Problem('模型回复过长，请缩短问题。', 502)
    if test:
        return '连接成功'
    suffix = '\n\n（模型输出达到长度上限）' if truncated else ''
    return answer.strip().replace(key, '[已隐藏]') + suffix


def interrupt(conn):
    if conn is not None:
        try:
            # HTTPConnection detaches its socket on "Connection: close", but
            # the HTTPResponse file object still reads it until the body ends.
            active = getattr(conn, '_active_socket', None) or conn.sock
            if active is not None:
                active.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass
        conn.close()


class ModelSession:
    """One explicit in-memory connection shared across a desktop and its PDF windows."""
    ACTIONS = ('modelStatus', 'modelSave', 'modelClear', 'modelTest', 'modelChat')

    def __init__(self):
        self.lock = threading.Lock()
        self.config = None
        self.current = None

    def reset(self, config):
        with self.lock:
            self.config = config
            previous, self.current = self.current, None
        interrupt(previous)

    def clear(self):
        self.reset(None)

    def rpc(self, message):
        kind = message.get('type')
        if kind not in self.ACTIONS:
            raise Problem('未知的模型操作。')
        if kind == 'modelSave':
            self.reset(credentials(message))
        elif kind == 'modelClear':
            self.clear()
        with self.lock:
            config = self.config
        if kind in ('modelSave', 'modelStatus', 'modelClear'):
            base, model, _, provider = config or (DEFAULT_BASE, DEFAULT_MODEL, None, None)
            data = dict(ok=True, configured=bool(config), baseUrl=base, model=model)
            if provider:
                data['provider'] = provider
            return data
        if not config:
            raise Problem('请先配置模型连接。')
        body = request_body(message, config)
        base, _, key, provider = config
        target = urlsplit(base)
        path, headers = destination(config)
        test = kind == 'modelTest'
        timeout = 30 if test else 115
        conn = PublicHTTPS(target.hostname, port=target.port or 443,
                           timeout=timeout, context=tls_context())
        with self.lock:
            if self.current is not None:
                raise Problem('上一个模型请求尚未结束，请稍后再试。', 409)
            if self.config is not config:
                raise Problem('模型连接已更改，请重新确认。', 409)
            self.current = conn
        # In addition to individual socket timeouts, cut off slow trickle replies.
        timer = threading.Timer(timeout, interrupt, args=(conn,))
        timer.daemon = True
        timer.start()
        try:
            conn.connect()
            conn.auto_open = 0  # A concurrent Clear must not trigger an automatic reconnect.
            conn._active_socket = conn.sock
            with self.lock:
                if self.current is not conn or not timer.is_alive() or not conn.sock:
                    raise Problem('模型请求已取消。', 409)
            conn.request('POST', path, body=body, headers=headers)
            with conn.getresponse() as response:
                answer = response_text(response, key, test, provider)
            with self.lock:
                if self.current is not conn:
                    raise Problem('模型连接已更改，已丢弃上次回复。', 409)
            return dict(ok=True, reply=answer)
        except ssl.SSLCertVerificationError:
            raise Problem('无法验证模型服务的 HTTPS 证书。', 502) from None
        except TimeoutError:
            raise Problem('模型请求超时，请稍后重试。', 504) from None
        except (OSError, http.client.HTTPException, ValueError, AttributeError):
            raise Problem('连接模型服务失败，请检查网络和接口地址。', 502) from None
        finally:
            timer.cancel()
            with self.lock:
                if self.current is conn:
                    self.current = None
            conn.close()


def worker():
    """Windows uses anonymous UTF-8 pipes. No keys in arguments, files or logs."""
    session = ModelSession()
    for line in sys.stdin.buffer:
        try:
            result = session.rpc(json.loads(line))
        except Problem as error:
            result = dict(ok=False, error=str(error), status=error.status)
        except Exception:
            result = dict(ok=False, error='模型请求失败，请检查配置。')
        sys.stdout.buffer.write(json.dumps(result, ensure_ascii=False).encode('utf-8') + b'\n')
        sys.stdout.buffer.flush()
        del line, result


if __name__ == '__main__':
    worker()
