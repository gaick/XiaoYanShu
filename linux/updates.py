"""Opt-in release updates. No request field can select a path or download URL."""
from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import secrets
import shutil
import tarfile
import tempfile
import threading
import time
from urllib.parse import urlsplit
from model_client import PublicHTTPS, tls_context

LATEST = 'https://api.github.com/repos/gaick/XiaoYanShu/releases/latest'
VERSION = '0.11.1'
ACTIONS = ('updateStatus', 'updateCheck', 'updateDownload', 'updateCancel', 'updateInstall')


class Invalid(Exception):
    pass


def release(meta, full, current=VERSION):
    tag = meta.get('tag_name') or ''
    if (meta.get('draft') is not False or meta.get('prerelease') is not False or
            not re.fullmatch(r'v[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}', tag)):
        raise Invalid('未获取到有效的稳定版信息。')
    version = tag[1:]
    if tuple(map(int, version.split('.'))) <= tuple(map(int, current.split('.'))):
        return dict(version=version)
    name = 'XiaoYanShu-Linux-x64-' + ('Full' if full else 'Lite')
    url = 'https://github.com/gaick/XiaoYanShu/releases/download/' + tag + '/' + name + '.tar.gz'
    for a in meta['assets']:
        if (a['name'] == name + '.tar.gz' and a['browser_download_url'] == url and
                a['state'] == 'uploaded' and 0 < a['size'] <= 1024**3 and
                re.fullmatch('sha256:[0-9a-f]{64}', a.get('digest') or '')):
            return dict(version=version, name=name, url=url, size=a['size'], sha=a['digest'][7:])
    raise Invalid('新版本暂缺当前版本的安装包或 SHA-256 校验值。')


@contextmanager
def response(url):
    for i in range(2):
        u = urlsplit(url)
        if (u.scheme != 'https' or u.username is not None or u.port not in (None,443) or
                u.hostname not in (('api.github.com','github.com') if not i else
                                   ('release-assets.githubusercontent.com','objects.githubusercontent.com'))):
            raise Invalid('下载地址异常，更新已停止。')
        c = PublicHTTPS(u.hostname, timeout=22, context=tls_context())
        try:
            c.request('GET', u.path + (('?' + u.query) if u.query else ''),
                      headers={'User-Agent': 'XiaoYanShu/' + VERSION, 'Accept-Encoding':'identity'})
            with c.getresponse() as r:
                if r.status == 200:
                    yield r
                    return
                if not i and u.hostname == 'github.com' and 300 <= r.status < 400:
                    url = r.getheader('Location') or ''
                    continue
                raise Invalid('GitHub 暂时不可用（HTTP %d），请稍后重试。' % r.status)
        finally:
            c.close()


def unpack(archive, folder, package, check):
    names = set()
    size = 0
    with tarfile.open(archive, 'r|gz') as tar:
        for member in tar:
            check()
            parts = PurePosixPath(member.name).parts
            size += member.size
            if (not member.isreg() or len(parts)<2 or parts[0]!=package['name'] or
                    '..' in parts or size > 2500*1024**2 or len(names)>=35000 or
                    member.size<0 or '\\' in member.name):
                raise Invalid('压缩包内容异常，已停止安装。')
            path = folder.joinpath(*parts[1:])
            path.parent.mkdir(parents=True,exist_ok=True)
            with tar.extractfile(member) as src, path.open('xb') as dst:
                shutil.copyfileobj(src,dst,1024*256)
            path.chmod(0o700 if member.mode & 0o111 else 0o600)
            names.add(path.relative_to(folder).as_posix())
    if (not {'XiaoYanShu','linux/server.py','runtime/python/bin/python3','app/index.html'} <= names or
            not os.access(folder/'XiaoYanShu',os.X_OK) or not os.access(folder/'runtime/python/bin/python3',os.X_OK) or
            ('runtime/hy/HyWorker' in names) != package['name'].endswith('-Full')):
        raise Invalid('软件包不完整或版本不匹配。')


class Updates:
    def __init__(self, root, full):
        self.root, self.full = root, full
        self.state, self.message, self.received = 'idle', '', 0
        self.info, self.work, self.backup = {}, None, None
        self.lock, self.cancel = threading.RLock(), threading.Event()

    def check(self):
        if self.cancel.is_set():
            raise Invalid('已取消。')

    def cleanup(self):
        if self.work:
            self.work.cleanup()
            self.work = None

    def close(self):
        with self.lock:
            self.cancel.set()
            if self.state not in ('checking','downloading','cancelling'):
                self.cleanup()

    def download(self):
        if (self.root/'.git').exists() or not (self.root/'XiaoYanShu').is_file() or not (self.root/'runtime/python/bin/python3').is_file():
            raise Invalid('仅支持更新解压后的 Linux 发行包。')
        self.work = tempfile.TemporaryDirectory(prefix='.xys-',dir=self.root.parent)
        folder = Path(self.work.name)
        archive = folder/'package.tar.gz'
        sha = hashlib.sha256()
        start = time.monotonic()
        with response(self.info['url']) as r, archive.open('xb') as dst:
            while True:
                self.check()
                data = r.read(256*1024)
                if not data:
                    break
                if self.received+len(data)>self.info['size'] or time.monotonic()-start>1800:
                    raise Invalid('文件过大或下载超时。')
                dst.write(data)
                sha.update(data)
                self.received += len(data)
        if self.received!=self.info['size'] or self.info['sha']!=sha.hexdigest():
            raise Invalid('文件校验失败，已停止安装。')
        unpack(archive, folder/'new', self.info, self.check)
        archive.unlink()

    def run(self, action):
        try:
            if action=='updateCheck':
                with response(LATEST) as r:
                    raw=r.read(1048577)
                    if len(raw)>1048576:
                        raise Invalid('版本信息过大。')
                self.info=release(json.loads(raw), self.full)
                state='available' if 'url' in self.info else 'current'
            else:
                self.download()
                state='ready'
            with self.lock:
                self.check()
                self.state=state
        except Exception as exc:
            with self.lock:
                self.cleanup()
                self.state='available' if self.cancel.is_set() else 'error'
                self.message=str(exc) if isinstance(exc,Invalid) else '更新失败，请检查 GitHub 连接、写入权限和磁盘空间。'

    def install(self):
        # Directory was freshly created with user-only access, on the same filesystem.
        old=self.root.with_name(self.root.name+'.'+VERSION+'.'+secrets.token_hex(4)+'.bak')
        self.root.rename(old)
        try:
            (Path(self.work.name)/'new').rename(self.root)
        except OSError:
            old.rename(self.root)
            raise
        self.backup=old
        self.state='installed'

    def rpc(self, action):
        with self.lock:
            if action=='updateCancel' and self.state=='downloading':
                self.state='cancelling'
                self.cancel.set()
            elif (action=='updateCheck' and self.state in ('idle','current','available','error') or
                  action=='updateDownload' and self.state=='available'):
                self.cancel.clear()
                self.message,self.received='',0
                if action=='updateCheck':
                    self.info={}
                self.state='checking' if action=='updateCheck' else 'downloading'
                threading.Thread(target=self.run,args=(action,),daemon=True).start()
            elif action=='updateInstall' and self.state=='ready':
                try:
                    self.install()
                except OSError:
                    self.cleanup()
                    self.state='error'
                    self.message='无法替换程序，请检查安装目录是否可写。'
            return dict(ok=True,state=self.state,version=self.info.get('version',''),
                        message=self.message,size=self.info.get('size',0),received=self.received)
