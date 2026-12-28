param(
    [string]$AppDir = (Join-Path $PSScriptRoot '..\app'),
    [string]$Output = '',
    [string]$Icon = (Join-Path $PSScriptRoot '..\app.ico'),
    [string]$RuntimeDir = (Join-Path $PSScriptRoot '..\translate\portable'),
    [string]$ReaderDir = '',
    [switch]$Full,
    [switch]$RequireReader,
    [switch]$NoTranslator,
    [switch]$NoPdfLayout,
    [switch]$SelfTest,
    [switch]$Probe
)
# Run from PowerShell. The resulting x64 EXE needs .NET Framework 4.8, VC++ x64 and Evergreen WebView2.
$ErrorActionPreference = 'Stop'
$build = Join-Path $PSScriptRoot 'build'
$sourceRoot = Split-Path -Parent $PSScriptRoot
if ((Split-Path -Leaf $sourceRoot) -eq 'work') { $sourceRoot = Split-Path -Parent $sourceRoot }
$release = Join-Path $sourceRoot 'outputs'
if ($SelfTest -and $Probe) { throw 'Use either -SelfTest or -Probe' }
if ($SelfTest) {
    if (!$PSBoundParameters.ContainsKey('AppDir')) { $AppDir = Join-Path $PSScriptRoot 'test' }
    $Output = Join-Path $build 'SelfTest.exe'
}
if ($Probe) { $Output = Join-Path $build 'Probe.exe' }
if (!$Output) {
    $name = -join ([char[]]@(0x5C0F, 0x7814, 0x4E66))
    $Output = Join-Path $release ($name + '.exe')
}
$AppDir = (Resolve-Path -LiteralPath $AppDir).ProviderPath.TrimEnd('\')
if (!$ReaderDir) {
    $ReaderDir = Join-Path $AppDir 'pdf'
    if ($SelfTest -and !(Test-Path -LiteralPath (Join-Path $ReaderDir 'index.html'))) {
        $ReaderDir = Join-Path $PSScriptRoot '..\app\pdf'
    }
}
$Output = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Output)
if (!(Test-Path -LiteralPath (Join-Path $AppDir 'index.html'))) { throw 'Missing index.html' }
function Test-XysRuntimeParts {
    param([string[]]$Names)
    foreach ($part in $Names) {
        $file = Join-Path $RuntimeDir $part
        if (!(Test-Path -LiteralPath $file -PathType Leaf) -or (Get-Item -LiteralPath $file).Length -eq 0) { return $false }
    }
    return $true
}
function Test-XysBasicEntry {
    param([string]$Path)
    # Only include the established CPython + translation runtime. Nothing else in the
    # working folder, e.g. layout helpers, wheels or additional libraries, is public.
    if ($Path -match '(^|/)(_?(py)?mupdf|fitz|pdf[_-]layout|agpl[-_.]3)') { return $false }
    return $Path -match '^((pythonw?\.exe|python\.cat|python\d+\.(cat|dll|zip|_pth)|vcruntime[\w-]*\.dll|lib(crypto|ssl|ffi)[\w-]*\.dll|sqlite3\.dll|[\w-]+\.pyd|worker\.py|model_client\.py|term_engine\.py|supplement\.tsv|terms\.tsv|LICENSE\.txt)|lib/(ctranslate2|sentencepiece)(-[\d.]+\.dist-info)?/.+|translate-en_zh-1_9/(metadata\.json|README\.md|sentencepiece\.model|model/(shared_vocabulary\.json|model\.bin|config\.json))|licenses/[^/]+\.(md|txt))$'
}
if (!$NoTranslator -and (Test-Path -LiteralPath (Join-Path $RuntimeDir 'worker.py')) -and
    !(Test-XysRuntimeParts @('term_engine.py','supplement.tsv','terms.tsv'))) {
    throw 'Incomplete translation runtime. Run python translate/build.py again.'
}
$withTranslation = !$NoTranslator -and (Test-XysRuntimeParts @('python.exe','worker.py','term_engine.py','supplement.tsv','terms.tsv','translate-en_zh-1_9\sentencepiece.model','translate-en_zh-1_9\model\model.bin','lib\ctranslate2\__init__.py','lib\sentencepiece\__init__.py'))
$withLayout = $withTranslation -and !$NoPdfLayout -and
    (Test-XysRuntimeParts @('pdf_layout.py','lib\pypdfium2\__init__.py','lib\pypdfium2_raw\pdfium.dll')) -and
    (Test-Path -LiteralPath (Join-Path $ReaderDir 'index.html') -PathType Leaf) -and
    (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'PdfReader.cs') -PathType Leaf)
if ($RequireReader -and (!$withLayout -or !(Test-Path -LiteralPath (Join-Path $ReaderDir 'pdf.mjs')) -or
        !(Test-Path -LiteralPath (Join-Path $ReaderDir 'pdf.worker.mjs')))) {
    throw 'Missing offline translator, layout engine or PDF.js. Run python build.py lite or python build.py full.'
}
New-Item -ItemType Directory -Force -Path $build,([IO.Path]::GetDirectoryName($Output)) | Out-Null
$package = Join-Path $build 'WebView2.nupkg'
$version = '1.0.4022.49'
$sha = 'EE9DE67E5BB9EF3A96C5689B2EFC8188E2DF160A0E79234C0404243782FDE5FB'
if (!(Test-Path -LiteralPath $package)) {
    $uri = "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg"
    & curl.exe -fsSL --max-time 90 --retry 2 $uri -o "$package.part"
    if ($LASTEXITCODE -ne 0) { throw 'Failed to download WebView2 SDK' }
    Move-Item -LiteralPath "$package.part" -Destination $package -Force
}
if ((Get-FileHash -LiteralPath $package -Algorithm SHA256).Hash -ne $sha) { throw 'Invalid WebView2 SDK checksum' }
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$sdk=[IO.Compression.ZipFile]::OpenRead($package)
$core='Microsoft.Web.WebView2.Core.dll'
$win='Microsoft.Web.WebView2.WinForms.dll'
$native='WebView2Loader.dll'
try {
    foreach ($file in "lib/net462/$core","lib/net462/$win","runtimes/win-x64/native/$native","LICENSE.txt","NOTICE.txt") {
        $entry=$sdk.GetEntry($file)
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry,(Join-Path $build $entry.Name),$true)
    }
} finally { $sdk.Dispose() }

$site = Join-Path $build 'site.zip'
$siteStream = [IO.File]::Open($site,[IO.FileMode]::Create,[IO.FileAccess]::ReadWrite)
$zip=[IO.Compression.ZipArchive]::new($siteStream,[IO.Compression.ZipArchiveMode]::Create,$false,[Text.Encoding]::UTF8)
try {
    foreach ($f in (Get-ChildItem -LiteralPath $AppDir -File -Recurse)) {
        if (($f.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw "Unexpected linked file in application folder: $($f.Name)" }
        $key=$f.FullName.Substring($AppDir.Length+1).Replace('\','/')
        if ($key -match '^pdf/') { continue }
        if (!$withLayout -and $key -match '(^|/)(_?(py)?mupdf|fitz|pdf[_-]layout)|\.(py[co]?|pyd|whl|dll|exe|zip)$') {
            throw "Unexpected non-web file in basic build: $key"
        }
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$f.FullName,$key,[IO.Compression.CompressionLevel]::Optimal) | Out-Null
    }
    if ($withLayout) {
        $ReaderDir = (Resolve-Path -LiteralPath $ReaderDir).ProviderPath.TrimEnd('\')
        foreach ($f in (Get-ChildItem -LiteralPath $ReaderDir -File -Recurse)) {
            if (($f.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw "Unexpected linked file in reader: $($f.Name)" }
            $key='pdf/'+$f.FullName.Substring($ReaderDir.Length+1).Replace('\','/')
            [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$f.FullName,$key,[IO.Compression.CompressionLevel]::Optimal) | Out-Null
        }
    } else { Write-Host 'PDF viewer: native WebView2. No layout components will be included.' }
} finally { $zip.Dispose(); $siteStream.Dispose() }

$translationArgs = @()
if ($withTranslation) {
    $RuntimeDir = (Resolve-Path -LiteralPath $RuntimeDir).ProviderPath.TrimEnd('\')
    $base = if ($withLayout) { 'translator' } else { 'translator-basic' }
    if ($Full) {
        if (!$withLayout -or !(Test-XysRuntimeParts @('hy\HyWorker.exe','hy\Hy-MT2-1.8B-1.25Bit.gguf'))) { throw 'Missing hybrid engine, model or PDF support' }
        $base = 'translator-full'
    } elseif (Test-Path -LiteralPath (Join-Path $RuntimeDir 'hy')) { throw 'Full runtime requires the -Full build flag' }
    $ompPath = 'lib\ctranslate2\libiomp5md.dll'
    if (!(Test-XysRuntimeParts @($ompPath,'licenses\Intel-OpenMP-LICENSE.txt','licenses\Intel-OpenMP-THIRD-PARTY.txt',
          'licenses\Intel-oneTBB-LICENSE.txt','licenses\Intel-oneTBB-THIRD-PARTY.txt','licenses\NOTICE.txt'))) {
        throw 'Missing offline runtime or notices. Rebuild with python translate/build.py.'
    }
    if ((Get-FileHash -LiteralPath (Join-Path $RuntimeDir $ompPath) -Algorithm SHA256).Hash -ne
        '982233366B0AFCDA1E0F55A0B134097E35B779613F54DDB69E685E6CD06B755F') {
        throw 'Unexpected Intel OpenMP runtime. Rebuild with python translate/build.py.'
    }
    $bundle = Join-Path $build "$base.zip"
    $manifest = Join-Path $build "$base.manifest"
    $entries = @(Get-ChildItem -LiteralPath $RuntimeDir -File -Force -Recurse | Where-Object {
        $key = $_.FullName.Substring($RuntimeDir.Length+1).Replace('\','/')
        $key -ne 'model_client.py' -and $key -notmatch '(^|/)(hy-cache|__pycache__)/|\.pyc$|\.pyo$' -and
        $key -notmatch '(^|/)(cudnn[^/]*|vcruntime[^/]*)\.dll$|(^|/)(pymupdf|fitz|agpl-3)' -and ($withLayout -or (Test-XysBasicEntry $key))
    } | Sort-Object FullName)
    $modelHelper = Join-Path $PSScriptRoot '..\linux\model_client.py'
    $inventory = [Text.StringBuilder]::new()
    [void]$inventory.AppendLine('model_client.py|' + (Get-FileHash -LiteralPath $modelHelper -Algorithm SHA256).Hash)
    if (!$withLayout) { [void]$inventory.AppendLine('basic-0.10.0-notices') }
    foreach ($f in $entries) {
        if (($f.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw "Unexpected linked file in runtime folder: $($f.Name)" }
        $key=$f.FullName.Substring($RuntimeDir.Length+1).Replace('\','/')
        [void]$inventory.AppendLine("$key|$($f.Length)|$($f.LastWriteTimeUtc.Ticks)")
    }
    if (!(Test-Path -LiteralPath $bundle) -or !(Test-Path -LiteralPath $manifest) -or
        [IO.File]::ReadAllText($manifest) -cne $inventory.ToString()) {
        $raw = [IO.File]::Open("$bundle.tmp",[IO.FileMode]::Create,[IO.FileAccess]::ReadWrite)
        $z = [IO.Compression.ZipArchive]::new($raw,[IO.Compression.ZipArchiveMode]::Create,$false,[Text.Encoding]::UTF8)
        try {
            [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($z,$modelHelper,'model_client.py',[IO.Compression.CompressionLevel]::Fastest) | Out-Null
            foreach ($f in $entries) {
                $key = $f.FullName.Substring($RuntimeDir.Length+1).Replace('\','/')
                if (!$withLayout -and $key -eq 'licenses/NOTICE.txt') {
                    # Omit only the optional layout package description in the aggregate
                    # component list. All distributed components retain their notices.
                    $notes = [IO.File]::ReadAllText($f.FullName)
                    $notes = $notes -creplace '(?ms)^PyMuPDF [\d.]+ including MuPDF, by Artifex Software, Inc\..*?^Local layout script pdf_layout\.py is provided as source under AGPL-3\.0-only\.\r?\n(\r?\n)?',''
                    $entry = $z.CreateEntry($key,[IO.Compression.CompressionLevel]::Fastest)
                    $entry.LastWriteTime = $f.LastWriteTime
                    $writer = [IO.StreamWriter]::new($entry.Open(),[Text.UTF8Encoding]::new($false))
                    try { $writer.Write($notes) } finally { $writer.Dispose() }
                } else {
                    [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($z,$f.FullName,$key,[IO.Compression.CompressionLevel]::Fastest) | Out-Null
                }
            }
        } finally { $z.Dispose(); $raw.Dispose() }
        Move-Item -LiteralPath "$bundle.tmp" -Destination $bundle -Force
        [IO.File]::WriteAllText($manifest,$inventory.ToString())
    }
    if (!$withLayout) {
        $verify = [IO.Compression.ZipFile]::OpenRead($bundle)
        try {
            if ($verify.Entries.Count -ne ($entries.Count + 1)) { throw 'Unexpected translation archive size' }
            foreach ($item in $verify.Entries) {
                if (!(Test-XysBasicEntry $item.FullName)) { throw "Unexpected runtime entry in basic build: $($item.FullName)" }
            }
        } finally { $verify.Dispose() }
    }
    $digest = Join-Path $build "$base.version"
    [IO.File]::WriteAllText($digest, (Get-FileHash -LiteralPath $bundle -Algorithm SHA256).Hash.Substring(0,20))
    $translationArgs = @("/resource:$bundle,translator.zip","/resource:$digest,translator.version")
    Write-Host ("Offline translator: {0} files, compressed to {1:N1} MiB." -f ($entries.Count + 1),((Get-Item -LiteralPath $bundle).Length / 1MB))
} else { Write-Warning 'Offline translation omitted (disabled or incomplete runtime). PDF uses native WebView2.' }
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$flags = @('/nologo','/target:winexe','/platform:x64','/optimize+','/codepage:65001',
    "/out:$Output","/win32manifest:$PSScriptRoot\app.manifest",
    '/reference:System.dll,System.Core.dll,System.Windows.Forms.dll,System.Drawing.dll,System.Security.dll,System.Net.Http.dll,System.Web.Extensions.dll,System.IO.Compression.dll',
    "/reference:$build\$core","/reference:$build\$win",
    "/resource:$build\$core,$core","/resource:$build\$win,$win","/resource:$build\$native,$native",
    "/resource:$build\LICENSE.txt,LICENSE.txt","/resource:$build\NOTICE.txt,NOTICE.txt",
    "/resource:$site,site.zip") + $translationArgs
if (Test-Path -LiteralPath $Icon) { $flags += "/win32icon:$Icon" }
if ($Full) { if (!$withTranslation) { throw 'Missing full runtime' }; $flags += '/define:HYBRID' }
if ($SelfTest) { $flags += '/define:SELFTEST' }
if ($Probe) { $flags += '/define:PROBE' }
$sources = @('Program.cs','Translator.cs','PdfWindow.cs','ModelConnection.cs','ModelVault.cs','Updates.cs','Storage.cs','ChatBridge.cs')
if ($withLayout) { $flags += '/define:PDF_LAYOUT'; $sources += 'PdfReader.cs' }
$sources = @($sources | ForEach-Object { Join-Path $PSScriptRoot $_ })
& $compiler @flags @sources
if ($LASTEXITCODE -ne 0) { throw 'C# compilation failed' }
Get-Item -LiteralPath $Output | Select-Object FullName,Length,LastWriteTime
if ($SelfTest -or $Probe) {
    $log=Join-Path $build 'test-result.txt'
    Set-Content -LiteralPath $log -Value ''
    if ($SelfTest) { [IO.File]::WriteAllText((Join-Path $build 'reader-result.txt'),'') }
    $test=Start-Process -FilePath $Output -WorkingDirectory $build -PassThru -WindowStyle Hidden
    if (!$test.WaitForExit(200000)) { $test.Kill(); throw 'Native test timeout' }
    Get-Content -LiteralPath $log -Encoding UTF8
    if ($test.ExitCode -ne 0) { throw "Native host failed with code $($test.ExitCode)" }
}
