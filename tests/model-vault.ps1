# Run on Windows after preparing the portable Python runtime. No credentials or network required.
param([string]$RuntimeDir = (Join-Path $PSScriptRoot '..\translate\portable'))
$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$parent = (Resolve-Path -LiteralPath ([IO.Path]::GetTempPath())).ProviderPath
$leaf = 'XysVault-' + [guid]::NewGuid().ToString('N')
$sandbox = Join-Path $parent $leaf
if (!(Test-Path -LiteralPath (Join-Path $RuntimeDir 'python.exe'))) { throw 'Expected a portable Python runtime' }
[void](New-Item -ItemType Directory -Path $sandbox)
try {
    $sandbox = (Resolve-Path -LiteralPath $sandbox).ProviderPath
    $runtime = Join-Path $sandbox 'runtime'
    [void](New-Item -ItemType Directory -Path $runtime)
    Get-ChildItem -LiteralPath $RuntimeDir -File | Where-Object {
        $_.Name -eq 'python.exe' -or $_.Extension -in '.pyd', '.dll', '.zip', '._pth'
    } | Copy-Item -Destination $runtime
    Copy-Item -LiteralPath (Join-Path $project 'linux\model_client.py') -Destination (Join-Path $runtime 'client.py')

    # Keep the real Python worker and credential validation. Only replace its HTTPS transport.
    $stub = @'
import json, runpy, sys
def offline(event, args):
    if event.startswith("socket."):
        raise PermissionError("Offline test")
sys.addaudithook(offline)
class Stub:
    status, length, sock = 200, None, True
    def __init__(self, host, **options):
        assert host == "models.example" and options["port"] == 443
    def connect(self): pass
    def close(self): pass
    def getresponse(self): return self
    def __enter__(self): return self
    def __exit__(self, *args): pass
    def request(self, method, path, body, headers):
        assert method == "POST" and path == "/v1/chat/completions"
        self.result = {"Bearer XYS_FAKE_FIRST_LOCAL_ONLY": "first",
                       "Bearer XYS_FAKE_NEXT_LOCAL_ONLY": "next"}[headers["Authorization"]]
    def read(self, limit):
        return json.dumps({"choices": [{"message": {"content": self.result}}]}).encode()
worker = runpy.run_path("client.py")["worker"]
worker.__globals__["PublicHTTPS"] = Stub
worker()
'@
    [IO.File]::WriteAllText((Join-Path $runtime 'model_client.py'), $stub)
    $sources = @((Join-Path $PSScriptRoot 'ModelVaultSmoke.cs'),
                 (Join-Path $project 'desktop\ModelConnection.cs'),
                 (Join-Path $project 'desktop\ModelVault.cs'))
    $flags = @('/nologo', '/target:exe', '/platform:x64', '/codepage:65001',
               '/reference:System.dll,System.Web.Extensions.dll,System.Security.dll')
    foreach ($build in @('original', 'upgraded')) {
        $folder = Join-Path $sandbox $build
        [void](New-Item -ItemType Directory -Path $folder)
        $exe = Join-Path $folder 'probe.exe'
        & $compiler @flags "/out:$exe" "/define:$($build.ToUpperInvariant())" @sources
        if ($LASTEXITCODE) { throw "Failed to build $build test" }
        $steps = if ($build -eq 'original') { 'session', 'persist' }
                 else { 'upgrade', 'opt-in', 'replace', 'remove', 'seed', 'damaged', 'fresh' }
        foreach ($step in $steps) {
            & $exe $step
            if ($LASTEXITCODE) { throw "Model vault test failed at $step" }
            Write-Output "PASS $build $step"
        }
    }
} finally {
    $target = (Resolve-Path -LiteralPath $sandbox).ProviderPath
    if ($target -ne (Join-Path $parent $leaf) -or (Get-Item -LiteralPath $target).Attributes.HasFlag([IO.FileAttributes]::ReparsePoint)) {
        throw 'Refusing to remove an unexpected sandbox path'
    }
    Remove-Item -LiteralPath $target -Recurse -Force
}
