"""Offline model profile regressions. Always run against a disposable desktop bus mock."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import model_client
import model_store

KEY = 'dummy-unit-fixture-only'
TARGET = {'provider': 'custom', 'baseUrl': 'https://model.example/v1', 'model': 'demo'}
SAVE = {'type': 'modelSave', 'apiKey': KEY, **TARGET}
STATUS = {'type': 'modelStatus'}
CLEAR = {'type': 'modelClear'}


class Remember(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.state = Path(tmp.name)
        env = patch.dict(os.environ, XDG_STATE_HOME=tmp.name,
                         DBUS_SESSION_BUS_ADDRESS='unix:path=' + str(self.state / 'no-bus'))
        env.start()
        self.addCleanup(env.stop)
        self.stored = None
        mock = patch.object(model_store.subprocess, 'run', side_effect=self.helper)
        self.run_helper = mock.start()
        self.addCleanup(mock.stop)

    def helper(self, argv, **kw):
        self.assertNotIn(KEY, str(argv))
        self.assertNotIn(KEY, str(kw['env']))
        self.assertEqual(kw['stderr'], subprocess.DEVNULL)
        self.assertEqual(kw['stdout'], subprocess.PIPE)
        self.assertEqual(kw['env']['SECRET_BACKEND'], 'service')
        result = b''
        if argv[-1] == 'store':
            self.stored = kw['input']
        elif argv[-1] == 'lookup':
            result = self.stored
        else:
            self.assertEqual(argv[-1], 'clear')
            self.stored = None
        return subprocess.CompletedProcess(argv, 0 if result is not None else 1, stdout=result)

    def test_remember_and_restart(self):
        first = model_store.DesktopModels()
        self.assertFalse(first.rpc(STATUS)['configured'])
        self.assertTrue(first.rpc(SAVE)['configured'])
        self.run_helper.assert_not_called()
        self.assertFalse(model_store.DesktopModels().rpc(STATUS)['configured'])
        state = first.rpc(dict(type='modelSave', remember=True, **TARGET))
        self.assertEqual(state, dict(ok=True, configured=True, remembered=True, **TARGET))
        self.assertEqual(json.loads(self.stored), dict(apiKey=KEY, **TARGET))
        self.assertEqual(first.marker.read_bytes(), b'')
        first.clear()  # server shutdown clears RAM only
        second = model_store.DesktopModels()
        with patch.object(model_client, 'PublicHTTPS') as connection:
            self.assertEqual(second.rpc(STATUS), state)
            connection.assert_not_called()
        self.assertTrue(second.rpc(dict(type='modelSave', remember=False, **TARGET))['configured'])
        self.assertIsNone(self.stored)
        self.assertFalse(first.marker.exists())
        self.assertFalse(model_store.DesktopModels().rpc(STATUS)['configured'])

    def test_destinations_and_replace(self):
        current = model_store.DesktopModels()
        remembered = current.rpc(dict(SAVE, remember=True))
        before = self.stored
        for change in ({'provider': 'deepseek'}, {'baseUrl': 'https://model.example/v2'},
                       {'baseUrl': 'https://other.example/v1'}, {'model': 'other'}):
            with self.subTest(change=change), self.assertRaises(model_client.Problem):
                current.rpc(dict({'type': 'modelSave', 'remember': False, **TARGET}, **change))
        with self.assertRaises(model_client.Problem):
            current.rpc(dict(SAVE, remember='true'))
        self.assertEqual(current.rpc(STATUS), remembered)
        self.assertEqual(self.stored, before)
        state = current.rpc(dict(SAVE, remember=True, provider='openai', model='gpt-test',
                                 baseUrl='https://api.openai.com/v1', apiKey=KEY + '-new'))
        self.assertEqual(json.loads(self.stored)['apiKey'], KEY + '-new')
        other = model_store.DesktopModels()
        self.assertEqual(other.rpc(STATUS), state)
        self.assertFalse(other.rpc(CLEAR)['configured'])
        self.assertIsNone(self.stored)
        self.assertFalse(model_store.DesktopModels().rpc(STATUS)['configured'])

    def test_no_plaintext_fallback(self):
        client = model_store.DesktopModels()
        self.run_helper.side_effect = subprocess.TimeoutExpired(['helper'], 8, output=KEY.encode())
        with self.assertRaises(model_client.Problem) as exc:
            client.rpc(dict(SAVE, remember=True))
        self.assertNotIn(KEY, str(exc.exception))
        self.assertFalse(client.marker.exists())
        self.assertFalse(client.rpc(STATUS)['configured'])
        self.assertTrue(client.rpc(SAVE)['configured'])
        self.assertEqual(self.run_helper.call_count, 1)
        self.assertFalse(any(p.is_file() for p in self.state.rglob('*')))

    def test_damaged_or_locked(self):
        first = model_store.DesktopModels()
        state = first.rpc(dict(SAVE, remember=True))
        saved = self.stored
        self.stored = b'invalid'
        second = model_store.DesktopModels()
        unavailable = second.rpc(STATUS)
        self.assertTrue(unavailable['hasSaved'])
        self.assertIn('vaultWarning', unavailable)
        self.assertFalse(unavailable['configured'])
        self.stored = saved
        self.assertEqual(second.rpc(STATUS), state)
        self.run_helper.side_effect = OSError(KEY)
        for msg in (dict(SAVE, remember=True), dict(SAVE, remember=False), CLEAR):
            with self.assertRaises(model_client.Problem) as exc:
                second.rpc(msg)
            self.assertNotIn(KEY, str(exc.exception))
            self.assertTrue(second.marker.is_file())
            self.assertEqual(second.rpc(STATUS), state)


if __name__ == '__main__':
    unittest.main(verbosity=2)
