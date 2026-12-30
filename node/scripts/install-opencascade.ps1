#requires -Version 5.1
[CmdletBinding(SupportsShouldProcess)]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$version = '8.0.2'
$outer = 'occt-combined-release-no-pch.zip'
$inner = "opencascade-$version-vc14-64-combined.zip"
$archivePath = Join-Path $env:USERPROFILE "Downloads\$outer"
$installBase = Join-Path $env:LOCALAPPDATA 'mcp-opencascade'
$target = Join-Path $installBase "occt-$version-vc14-64"
$kernel = Join-Path $target "opencascade-$version-vc14-64"
$marker = Join-Path $target '.mcp-opencascade-installed'
# Official Windows x64 binaries built with Visual C++ 14,
# https://github.com/Open-Cascade-SAS/OCCT/releases/download/V8_0_2/occt-combined-release-no-pch.zip
$sha256 = '5924E99C6569199A71823DF0579C8667CE391FDD94A1C79F8953926ACBCF4E92'

# The modelling libraries load TBB and jemalloc and nothing else from the third-party folder.
# Qt, VTK, Tcl/Tk, FFmpeg and the other folders are left in the archive.
$folders = "opencascade-$version-vc14-64/",
           '3rdparty-vc14-64/tbb-2021.13.0-x64/',
           '3rdparty-vc14-64/jemalloc-vc14-64/'
$required = "opencascade-$version-vc14-64/inc/Standard_Version.hxx",
            "opencascade-$version-vc14-64/win64/vc14/bin/TKernel.dll",
            "opencascade-$version-vc14-64/win64/vc14/lib/TKernel.lib",
            "opencascade-$version-vc14-64/win64/vc14/bin/TKBO.dll",
            "opencascade-$version-vc14-64/LICENSE_LGPL_21.txt",
            '3rdparty-vc14-64/tbb-2021.13.0-x64/bin/tbb12.dll',
            '3rdparty-vc14-64/jemalloc-vc14-64/bin/jemalloc.dll'

function Get-StreamHash([System.IO.Stream] $source) {
    $hasher = [System.Security.Cryptography.SHA256]::Create()
    try {
        return [BitConverter]::ToString($hasher.ComputeHash($source)).Replace('-', '')
    } finally {
        $hasher.Dispose()
    }
}

function Test-Installed {
    foreach ($file in $required) {
        if (-not (Test-Path -LiteralPath (Join-Path $target $file) -PathType Leaf)) { return $false }
    }
    return $true
}

if (Test-Path -LiteralPath $target) {
    if ((Test-Path -LiteralPath $marker -PathType Leaf) -and (Test-Installed) -and
        ([string](Get-Content -LiteralPath $marker -Raw)).Trim() -eq $sha256) {
        Write-Output "Open CASCADE Technology $version is already installed at $target"
        return
    }
    throw "Unrecognized or incomplete installation at $target. No files have been changed. Remove that folder and run again."
}

if (-not (Test-Path -LiteralPath $archivePath -PathType Leaf)) {
    throw "Expected the Open CASCADE Technology archive at $archivePath"
}

Write-Output "Checking $archivePath"
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$stream = [System.IO.File]::OpenRead($archivePath)
$archive = $null
$nested = $null
$nestedStream = $null
$nestedPath = Join-Path $installBase "$inner.part"
try {
    if ((Get-StreamHash $stream) -ne $sha256) {
        throw "SHA-256 mismatch for $archivePath. Check the Open CASCADE Technology download."
    }

    $stream.Position = 0
    $archive = [System.IO.Compression.ZipArchive]::new($stream, [System.IO.Compression.ZipArchiveMode]::Read, $true)
    $entry = $archive.GetEntry($inner)
    if ($null -eq $entry) { throw "Missing $inner in $archivePath" }
    if (-not $PSCmdlet.ShouldProcess($target, "Install Open CASCADE Technology $version")) { return }

    # The release wraps one archive in another. The inner one is copied beside the target, read, then removed.
    New-Item -ItemType Directory -Force -Path $installBase | Out-Null
    Write-Output "Unwrapping $inner"
    [System.IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $nestedPath, $true)
    $nestedStream = [System.IO.File]::OpenRead($nestedPath)
    $nested = [System.IO.Compression.ZipArchive]::new($nestedStream, [System.IO.Compression.ZipArchiveMode]::Read, $true)
    foreach ($file in $required) {
        if ($null -eq $nested.GetEntry($file)) { throw "Missing $file in $inner" }
    }

    Write-Output "Extracting to $target"
    $root = [System.IO.Path]::GetFullPath($target + [System.IO.Path]::DirectorySeparatorChar)
    foreach ($item in $nested.Entries) {
        $name = $item.FullName
        $wanted = $false
        foreach ($folder in $folders) { if ($name.StartsWith($folder, [System.StringComparison]::Ordinal)) { $wanted = $true } }
        if (-not $wanted) { continue }
        $path = [System.IO.Path]::GetFullPath((Join-Path $target $name))
        # An entry never leaves the target folder.
        if (-not $path.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase)) { throw "Unexpected entry $name in $inner" }
        if ($name.EndsWith('/')) {
            [System.IO.Directory]::CreateDirectory($path) | Out-Null
            continue
        }
        [System.IO.Directory]::CreateDirectory([System.IO.Path]::GetDirectoryName($path)) | Out-Null
        [System.IO.Compression.ZipFileExtensions]::ExtractToFile($item, $path, $false)
    }
} finally {
    if ($null -ne $nested) { $nested.Dispose() }
    if ($null -ne $nestedStream) { $nestedStream.Dispose() }
    if ($null -ne $archive) { $archive.Dispose() }
    $stream.Dispose()
    if (Test-Path -LiteralPath $nestedPath) { Remove-Item -LiteralPath $nestedPath -Force }
}

if (-not (Test-Installed)) { throw "The installation at $target is incomplete." }
$header = Get-Content -LiteralPath (Join-Path $kernel 'inc\Standard_Version.hxx') -Raw
if ($header -notmatch '#define\s+OCC_VERSION_COMPLETE\s+"' + [regex]::Escape($version) + '"') {
    throw "Failed to verify Open CASCADE Technology $version in $kernel"
}
Set-Content -LiteralPath $marker -Value $sha256 -Encoding Ascii

Write-Output "Open CASCADE Technology $version installed successfully."
Write-Output "Kernel     $kernel"
Write-Output "Libraries  $(Join-Path $kernel 'win64\vc14\bin')"
Write-Output "TBB        $(Join-Path $target '3rdparty-vc14-64\tbb-2021.13.0-x64\bin')"
Write-Output "jemalloc   $(Join-Path $target '3rdparty-vc14-64\jemalloc-vc14-64\bin')"
