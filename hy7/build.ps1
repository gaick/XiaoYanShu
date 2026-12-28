param([switch] $WithModel)
$ErrorActionPreference='Stop'
Push-Location -LiteralPath $PSScriptRoot
try {
    $env:DOTNET_CLI_HOME=Join-Path $PSScriptRoot '.cli'
    $env:DOTNET_CLI_TELEMETRY_OPTOUT='1'
    $env:DOTNET_NOLOGO='1'
    $env:DOTNET_GENERATE_ASPNET_CERTIFICATE='false'
    $env:NUGET_PACKAGES=Join-Path $PSScriptRoot '.packages'
    dotnet.exe restore HyWorker.csproj --locked-mode --source https://api.nuget.org/v3/index.json
    if ($LASTEXITCODE -ne 0) {throw 'NuGet restore failed.'}
    dotnet.exe publish HyWorker.csproj -c Release -o publish --no-restore --disable-build-servers
    if ($LASTEXITCODE -ne 0) {throw 'HyWorker build failed.'}
    if ($WithModel) {
        $file='Hy-MT2-1.8B-1.25Bit.gguf'
        $expected='CC497FE8F033B52B3B8B00A7669E9661435432F9D4CD43F7ED24400C01507A93'
        $dest=Join-Path $PSScriptRoot "publish\$file"
        if (-not (Test-Path -LiteralPath $dest)){
            $uri="https://huggingface.co/tencent/Hy-MT2-1.8B-1.25Bit-GGUF/resolve/3f2fe202e781633b8c0210a88e6961719e76213e/$file"
            curl.exe -fLsS --retry 3 -o "$dest.download" $uri
            if ($LASTEXITCODE -ne 0) {throw 'Download failed.'}
            if ((Get-FileHash -Algorithm SHA256 -LiteralPath "$dest.download").Hash -ne $expected) {throw 'Model hash mismatch.'}
            Move-Item -LiteralPath "$dest.download" -Destination $dest
        }
        if ((Get-FileHash -Algorithm SHA256 -LiteralPath $dest).Hash -ne $expected) {throw 'Model hash mismatch.'}
        Get-Item -LiteralPath $dest
    }
    Get-Item -LiteralPath '.\publish\HyWorker.exe'
}
finally { Pop-Location }
