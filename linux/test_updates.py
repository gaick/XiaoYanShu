"""Offline release tests use a synthetic tarball and a temporary installation."""
import hashlib
import io
import json
from pathlib import Path
import tarfile
import tempfile
import time
import unittest
from unittest.mock import patch
import updates

NAME='XiaoYanShu-Linux-x64-Lite'
TAG='v0.12.0'
URL=f'https://github.com/gaick/XiaoYanShu/releases/download/{TAG}/{NAME}.tar.gz'

def metadata(data):
    return dict(tag_name=TAG, draft=False, prerelease=False, assets=[
        dict(state='uploaded',name=NAME+'.tar.gz',browser_download_url=URL,
             size=len(data),digest='sha256:'+hashlib.sha256(data).hexdigest())])

def package(extra=None):
    buf=io.BytesIO()
    with tarfile.open(mode='w:gz',fileobj=buf) as tar:
        for name in ['XiaoYanShu','linux/server.py','runtime/python/bin/python3','app/index.html']:
            t=tarfile.TarInfo(NAME+'/'+name)
            t.mode=0o755
            t.size=3
            tar.addfile(t,io.BytesIO(b'new'))
        if extra:
            tar.addfile(extra)
    return buf.getvalue()

class Updater(unittest.TestCase):
    def test_selection(self):
        meta=metadata(package())
        self.assertEqual(updates.release(meta,False)['url'],URL)
        self.assertNotIn('url',updates.release(meta,False,'0.13.0'))
        with self.assertRaises(updates.Invalid):updates.release(meta,True)
        for field,val in [('digest',''),('browser_download_url','https://example.com/')]:
            item=metadata(b'abc')
            item['assets'][0][field]=val
            with self.assertRaises(updates.Invalid):updates.release(item,False)
        for tag in ('v0.1.0-beta', 'v../../../','1.0'):
            with self.assertRaises(updates.Invalid):updates.release(dict(meta,tag_name=tag),False)

    def test_extract(self):
        with tempfile.TemporaryDirectory() as home:
            root=Path(home)
            for index,name in enumerate([NAME+'/../evil','/tmp/bad',NAME+'/link']):
                t=tarfile.TarInfo(name)
                if index==2:t.type=tarfile.SYMTYPE
                path=root/'test.tar.gz'
                path.write_bytes(package(t))
                with self.assertRaises(updates.Invalid):
                    updates.unpack(path,root/str(index),dict(name=NAME),lambda:None)
            self.assertFalse((root/'evil').exists())

    def test_full_cycle(self):
        with tempfile.TemporaryDirectory() as home:
            root=Path(home)/NAME
            (root/'runtime/python/bin').mkdir(parents=True)
            (root/'runtime/python/bin/python3').touch()
            (root/'XiaoYanShu').write_bytes(b'old')
            data=package()
            api={updates.LATEST:json.dumps(metadata(data)).encode(), URL:data[:-1]}
            service=updates.Updates(root,False)
            def run(action):
                service.rpc(action)
                for _ in range(200):
                    time.sleep(.01)
                    status=service.rpc('updateStatus')
                    if status['state'] not in ('checking','downloading','cancelling'):return status['state']
                self.fail('Timed out')
            with patch.object(updates,'response',side_effect=lambda url:io.BytesIO(api[url])):
                self.assertEqual(run('updateCheck'),'available')
                self.assertEqual(run('updateDownload'),'error')
                self.assertEqual((root/'XiaoYanShu').read_bytes(),b'old')
                api[URL]=data
                self.assertEqual(run('updateCheck'),'available')
                self.assertEqual(run('updateDownload'),'ready')
                self.assertEqual(run('updateInstall'),'installed')
                self.assertEqual((service.backup/'XiaoYanShu').read_bytes(),b'old')
                self.assertEqual((root/'XiaoYanShu').read_bytes(),b'new')
                service.close()
if __name__=='__main__':
    unittest.main()
