# Exercise both actual EXE payloads in fresh working directories, without opening WebView2.
# Run with x64 Windows PowerShell 5.1 or pwsh after python build.py both.
param([string]$OutputDir = (Join-Path $PSScriptRoot '..\outputs'))
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

# Use the packaged interpreter, model, DLLs and workers. Refuse socket operations
# in the translation worker. No change to the machine's firewall or proxy settings.
$probe = @'
import hashlib, json, runpy, subprocess, sys
from pathlib import Path

edition, pdf_test = sys.argv[1:]
full = edition == 'Full'
for file in ('licenses/Intel-OpenMP-LICENSE.txt', 'licenses/Intel-OpenMP-THIRD-PARTY.txt',
             'licenses/Intel-oneTBB-LICENSE.txt', 'licenses/Intel-oneTBB-THIRD-PARTY.txt',
             'licenses/NOTICE.txt', 'lib/pypdfium2_raw/pdfium.dll',
             'lib/pypdfium2-5.16.1.dist-info/licenses/LICENSES/Apache-2.0.txt',
             'lib/pypdfium2-5.16.1.dist-info/licenses/LICENSES/BSD-3-Clause.txt',
             'translate-en_zh-1_9/model/model.bin', 'translate-en_zh-1_9/sentencepiece.model'):
    assert Path(file).stat().st_size > 0, file
omp = Path('lib/ctranslate2/libiomp5md.dll')
assert hashlib.sha256(omp.read_bytes()).hexdigest() == '982233366b0afcda1e0f55a0b134097e35b779613f54ddb69e685e6cd06b755f'
assert Path('hy').exists() == full
if full:
    assert Path('hy/HyWorker.exe').is_file() and Path('hy/Hy-MT2-1.8B-1.25Bit.gguf').is_file()

# Exercise the actual isolated model helper, with no valid endpoint or network call.
model_checks = [
    dict(type='modelStatus'),
    dict(type='modelSave', model='test', apiKey='dummy-unit-only', baseUrl='https://test.example/v1/'),
    dict(type='modelChat', baseUrl='https://other.example/v1', model='test', system='sys', prompt='msg'),
    dict(type='modelClear')]
batch = ''.join(json.dumps(m) + '\n' for m in model_checks)
run = subprocess.run([sys.executable, '-I', '-B', '-u', 'model_client.py'], input=batch.encode(),
                     capture_output=True, timeout=15, check=True)
assert b'dummy-unit-only' not in run.stdout + run.stderr
initial, saved, stale, cleared = map(json.loads, run.stdout.splitlines())
assert not initial['configured'] and initial == cleared
assert saved == dict(ok=True, configured=True, model='test', baseUrl='https://test.example/v1')
assert not stale['ok'] and stale['status'] == 409

# Exercise chat and test payloads in the packaged interpreter. No network access.
import http.client
def refuse_sockets(event, args):
    if event.startswith('socket.'):
        raise AssertionError('Model offline test attempted a connection')
sys.addaudithook(refuse_sockets)
helper = runpy.run_path('model_client.py')
class Stub:
    status, length, sock = 200, None, True
    def __init__(self, host, **kw): assert host == 'test.example'
    def connect(self): pass
    def close(self): pass
    def getresponse(self): return self
    def __enter__(self): return self
    def __exit__(self, *args): pass
    def request(self, method, path, body, headers):
        assert method == 'POST' and path == '/v1/chat/completions'
        assert headers['Authorization'] == 'Bearer dummy-unit-only'
        self.query = json.loads(body)['messages'][-1]['content']
        assert self.query in ('OK', '\u95ee\u9898')
    def read(self, n):
        return json.dumps({'choices':[{'message':{'content':'answer:' + self.query}}]}).encode()
session = helper['ModelSession']()
session.rpc.__globals__['PublicHTTPS'] = Stub
session.rpc(model_checks[1])
assert session.rpc(dict(type='modelTest', prompt='ignore this'))['ok']
chat = dict(model_checks[2], baseUrl=saved['baseUrl'], prompt='\u95ee\u9898')
assert session.rpc(chat)['reply'] == 'answer:\u95ee\u9898'
session.clear()

guard = """
import runpy, sys
attempts = []
def offline(event, args):
    if event.startswith('socket.'):
        attempts.append(event)
        raise PermissionError('Offline test: ' + event)
sys.addaudithook(offline)
runpy.run_path('worker.py', run_name='__main__')
assert not attempts, attempts
"""
samples = {
    'title': 'Assessing groundwater quality with machine learning',
    'abstract': 'The study area lies between two rivers connected by a broad valley.',
    'pdf': 'The drawdown at the observation well was less than 0.25 m after 72 hours of pumping.'
}
batch = ''.join(json.dumps(dict(id=k, purpose=k, texts=[v])) + '\n' for k, v in samples.items())
proc = subprocess.run([sys.executable, '-I', '-B', '-u', '-c', guard], input=batch.encode('utf-8'),
                      stdout=subprocess.PIPE, timeout=210, check=True)
engines = []
for kind, line in zip(samples, proc.stdout.splitlines(), strict=True):
    msg = json.loads(line)
    assert msg['ok'] and msg['id'] == kind and len(msg['texts']) == 1, msg
    allowed = ('hy-cpu', 'hy-vulkan') if full and kind != 'title' else ('opus',)
    assert msg['backend'] in allowed and any('\u3400' <= c <= '\u9fff' for c in msg['texts'][0]), msg
    engines.append(kind + '=' + msg['backend'])
sys.argv = [pdf_test, '--runtime', str(Path.cwd())]
runpy.run_path(pdf_test, run_name='__main__')
print('Offline first use OK:', edition, ', '.join(engines))
'@

foreach ($edition in 'Lite','Full') {
    $exe = (Resolve-Path -LiteralPath (Join-Path $OutputDir "XiaoYanShu-Windows-x64-$edition.exe")).ProviderPath
    $temp = Join-Path ([IO.Path]::GetTempPath()) ('Xys-Offline-' + [Guid]::NewGuid().ToString('N'))
    $runtime = Join-Path $temp 'runtime'
    [void][IO.Directory]::CreateDirectory($temp)
    try {
        $assembly = [Reflection.Assembly]::LoadFile($exe)
        $stream = $assembly.GetManifestResourceStream('translator.zip')
        if (!$stream) { throw "Missing translator.zip in $exe" }
        try {
            $archive = [IO.Compression.ZipArchive]::new($stream, [IO.Compression.ZipArchiveMode]::Read)
            try { [IO.Compression.ZipFileExtensions]::ExtractToDirectory($archive, $runtime) }
            finally { $archive.Dispose() }
        } finally { $stream.Dispose() }
        $script = Join-Path $temp 'exercise.py'
        [IO.File]::WriteAllText($script, $probe, [Text.Encoding]::ASCII)
        $test = Join-Path $PSScriptRoot '..\translate\verify_layout_public.py'
        $start = [Diagnostics.ProcessStartInfo]::new((Join-Path $runtime 'python.exe'), "-I -B -u `"$script`" $edition `"$test`"")
        $start.WorkingDirectory = $runtime
        $start.UseShellExecute = $false
        $vars = $start.EnvironmentVariables
        $vars.Clear()
        $vars['SystemRoot'] = $env:SystemRoot
        $vars['WINDIR'] = $env:SystemRoot
        $vars['PATH'] = "$env:SystemRoot\System32;$env:SystemRoot"
        foreach ($key in 'TMP','TEMP','HOME','USERPROFILE','APPDATA','LOCALAPPDATA','DOTNET_BUNDLE_EXTRACT_BASE_DIR') {
            $vars[$key] = $temp
        }
        foreach ($key in 'HTTP_PROXY','HTTPS_PROXY','ALL_PROXY') { $vars[$key] = 'http://127.0.0.1:1' }
        $process = [Diagnostics.Process]::Start($start)
        try {
            $process.WaitForExit()
            if ($process.ExitCode -ne 0) { throw "$edition offline check failed ($($process.ExitCode))" }
        } finally { $process.Dispose() }
    } finally {
        if ((Split-Path -Leaf $temp) -match '^Xys-Offline-[0-9a-f]{32}$' -and
            [IO.Path]::GetFullPath((Split-Path -Parent $temp)) -eq [IO.Path]::GetTempPath().TrimEnd('\')) {
            Remove-Item -LiteralPath $temp -Recurse -Force
        }
    }
}
