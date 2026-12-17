<#
    Membuat ZIP SeraTex siap bagi di folder .release\.

    Isinya berkas yang tercatat di Git ditambah kedua peluncur .exe. Folder
    runtime\ dan projects\ tidak pernah ikut, sehingga dokumen pribadi aman.

        powershell -ExecutionPolicy Bypass -File release.ps1
#>

$ErrorActionPreference = "Stop"

$RootDir = $PSScriptRoot
$ReleaseDir = Join-Path $RootDir ".release"
$StagingDir = Join-Path $ReleaseDir "staging"
$PackageDir = Join-Path $StagingDir "SeraTex"

$versionSource = Get-Content -Path (Join-Path $RootDir "app\seratex\__init__.py") -Raw

if ($versionSource -notmatch 'VERSION = "(\d+\.\d+\.\d+)"') {
    throw "The version number was not found in app\seratex\__init__.py."
}

$Version = $Matches[1]
$ZipPath = Join-Path $ReleaseDir "SeraTex-$Version-windows-x64.zip"

& (Join-Path $RootDir "setup\launcher\build.ps1")

if (Test-Path $StagingDir) {
    Remove-Item $StagingDir -Recurse -Force
}

$files = @(git -C $RootDir ls-files)

if ($LASTEXITCODE -ne 0 -or $files.Count -eq 0) {
    throw "Could not read the file list from Git."
}

$files += "SETUP.exe"
$files += "SeraTex.exe"

foreach ($file in $files) {
    $destination = Join-Path $PackageDir $file
    $folder = Split-Path -Parent $destination
    New-Item -ItemType Directory -Force -Path $folder | Out-Null
    Copy-Item -LiteralPath (Join-Path $RootDir $file) -Destination $destination
}

# Compress-Archive di PowerShell 5.1 menulis path dengan garis miring
# terbalik, yang tidak dapat diekstrak dengan benar di macOS.
$tar = Join-Path $env:SystemRoot "System32\tar.exe"
& $tar -a -c -f $ZipPath -C $StagingDir "SeraTex"

if ($LASTEXITCODE -ne 0) {
    throw "The ZIP could not be created."
}

Remove-Item $StagingDir -Recurse -Force

$hash = (Get-FileHash -LiteralPath $ZipPath -Algorithm SHA256).Hash.ToLowerInvariant()
$checksum = "$hash  $(Split-Path -Leaf $ZipPath)"
Set-Content -Path (Join-Path $ReleaseDir "SHA256SUMS.txt") -Value $checksum -Encoding ASCII

Write-Host "Built: $ZipPath"
Write-Host "SHA-256: $hash"
