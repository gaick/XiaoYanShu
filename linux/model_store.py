"""Opt-in Linux desktop credentials. The JSON sent to the desktop keyring
contains the validated model destination and key together, never an RPC.
"""
import json
import os
from pathlib import Path
import subprocess
import sys
import threading

from model_client import ModelSession, Problem, credentials

HELPER = Path(__file__).resolve().with_name('secret_service.py')
LOCKED = '无法读取已保存的密钥。请解锁桌面钥匙串后重新打开模型连接，或移除密钥。'


def service(action, payload=b''):
    # Only private pipes carry the secret. Don't relay diagnostic output or
    # exception text to the caller. Never fall back to a plain file backend.
    env = dict(os.environ, SECRET_BACKEND='service', G_MESSAGES_DEBUG='')
    try:
        result = subprocess.run([sys.executable, '-I', '-B', str(HELPER), action],
                                input=payload, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                env=env, timeout=25 if action == 'store' else 8)
    except (OSError, subprocess.SubprocessError):
        raise OSError('Keyring unavailable') from None
    if result.returncode:
        raise OSError('Keyring unavailable')
    return result.stdout


class DesktopModels(ModelSession):
    def __init__(self):
        super().__init__()
        root = Path(os.environ.get('XDG_STATE_HOME') or Path.home() / '.local/state')
        # An empty opt-in marker avoids any keyring prompt for session-only
        # connections. Neither the install directory nor browser data is used.
        self.marker = root / 'xiaoyanshu' / 'remember-model-v1'
        self.changes = threading.Lock()
        self.loaded = False
        self.remembered = False
        self.warning = ''

    def _restore(self):
        if self.loaded:
            return
        self.loaded = True
        if not self.marker.is_file():
            return
        try:
            raw = service('lookup')
            if len(raw) > 16384:
                raise ValueError
            data = json.loads(raw)
            if not isinstance(data, dict):
                raise ValueError
            self.reset(credentials(data))
            self.remembered = True
            self.warning = ''
        except (Problem, OSError, ValueError, RecursionError):
            self.warning = LOCKED

    def _save(self, config):
        base, name, key, provider = config
        payload = json.dumps(dict(baseUrl=base, model=name, apiKey=key, provider=provider)).encode()
        new = False
        try:
            self.marker.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
            if not self.marker.is_file():
                self.marker.touch(mode=0o600, exist_ok=False)
                new = True
            service('store', payload)
        except OSError:
            if new:
                try:
                    self.marker.unlink(missing_ok=True)
                except OSError:
                    pass
            raise Problem('未能加密保存密钥。请确认已安装 libsecret 并解锁桌面钥匙串，'
                          '或取消勾选「记住密钥」仅本次使用。', 503) from None
        self.remembered = True
        self.warning = ''

    def _forget(self):
        try:
            if self.remembered or self.warning or self.marker.is_file():
                service('clear')
                self.marker.unlink(missing_ok=True)
        except OSError:
            raise Problem('未能移除已保存的密钥。请解锁桌面钥匙串后重试。', 503) from None
        self.remembered = False
        self.warning = ''

    def _configure(self, message):
        remember = message.get('remember', False)
        if not isinstance(remember, bool):
            raise Problem('请确认是否记住密钥。')
        if message.get('apiKey', '') == '':
            # Never reuse a key for a changed provider, model or custom path.
            current = self.config
            if (not current or message.get('provider') != current[3] or
                    message.get('baseUrl') != current[0] or message.get('model') != current[1]):
                raise Problem('模型连接已更改，请重新填写 API Key。', 409)
            config = current
        else:
            config = credentials(message)
        if remember:
            self._save(config)
        else:
            self._forget()
        self.reset(config)

    def rpc(self, message):
        kind = message.get('type')
        with self.changes:
            if kind == 'modelClear':
                self._forget()
                self.loaded = True
                self.clear()
            else:
                if kind == 'modelStatus' and self.warning:
                    self.loaded = False
                self._restore()
                if kind == 'modelSave':
                    self._configure(message)
            if kind in ('modelSave', 'modelClear', 'modelStatus'):
                data = super().rpc({'type': 'modelStatus'})
                if self.remembered:
                    data['remembered'] = True
                if self.warning:
                    data.update(vaultWarning=self.warning, hasSaved=True)
                return data
        # Keep model requests outside the changes lock. modelClear can
        # interrupt a pending HTTP request. Server shutdown only clears RAM.
        return super().rpc(message)
