<#
    Builds SeraTex-Setup.exe in .release\: the single file that people
    download to install SeraTex.

    Uses only what ships with Windows: the C# compiler of .NET Framework 4
    (csc.exe) and System.Drawing to draw the icon. Nothing has to be
    installed. The contents come from the files tracked by Git, so runtime\
    and projects\ never go in and private documents are safe:

        powershell -ExecutionPolicy Bypass -File installer\build.ps1
#>

$ErrorActionPreference = "Stop"

$SourceDir = $PSScriptRoot
$RootDir = Split-Path -Parent $SourceDir
$ReleaseDir = Join-Path $RootDir ".release"
$OutputPath = Join-Path $ReleaseDir "SeraTex-Setup.exe"
$PayloadPath = Join-Path $ReleaseDir "payload.zip"
$VersionPath = Join-Path $ReleaseDir "Version.cs"
$IconPath = Join-Path $SourceDir "seratex.ico"
$ManifestPath = Join-Path $SourceDir "app.manifest"
$Compiler = Join-Path $env:WINDIR "Microsoft.NET\Framework64\v4.0.30319\csc.exe"

Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem


# ---------------------------------------------------------------------------
# The icon: the same logo as app\static\img\logo.svg (a 32 x 32 square)
# ---------------------------------------------------------------------------

function New-Pen([string]$Hex, [double]$Width) {
    $pen = New-Object System.Drawing.Pen([System.Drawing.ColorTranslator]::FromHtml($Hex), [single]$Width)
    $pen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $pen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    $pen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
    return $pen
}

function New-LogoBitmap([int]$Size) {
    $bitmap = New-Object System.Drawing.Bitmap($Size, $Size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $graphics.Clear([System.Drawing.Color]::Transparent)

    $scale = $Size / 32.0
    $graphics.ScaleTransform([single]$scale, [single]$scale)

    # Lines are at least about 1.1 pixels wide, to stay visible in a 16-pixel icon.
    $minimumWidth = 1.1 / $scale

    # Background: a square with rounded corners (radius 7).
    $diameter = 14
    $background = New-Object System.Drawing.Drawing2D.GraphicsPath
    $background.AddArc(0, 0, $diameter, $diameter, 180, 90)
    $background.AddArc(32 - $diameter, 0, $diameter, $diameter, 270, 90)
    $background.AddArc(32 - $diameter, 32 - $diameter, $diameter, $diameter, 0, 90)
    $background.AddArc(0, 32 - $diameter, $diameter, $diameter, 90, 90)
    $background.CloseFigure()

    $backgroundBrush = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml("#17181b"))
    $graphics.FillPath($backgroundBrush, $background)

    # The light coming in, and the prism.
    $whitePen = New-Pen "#f2f3f5" ([Math]::Max(1.6, $minimumWidth))
    $graphics.DrawLine($whitePen, [single]2, [single]18.5, [single]12.5, [single]15.5)

    $prismPen = New-Pen "#f2f3f5" ([Math]::Max(1.8, $minimumWidth))
    $prism = @(
        (New-Object System.Drawing.PointF(16, 5.5)),
        (New-Object System.Drawing.PointF(27, 25.5)),
        (New-Object System.Drawing.PointF(5, 25.5))
    )
    $graphics.DrawPolygon($prismPen, [System.Drawing.PointF[]]$prism)

    # The spectrum coming out.
    $rays = @(
        @("#ff6b6b", 19.5, 15.5, 30, 12),
        @("#ffd166", 19.8, 16.5, 30, 16),
        @("#4cc9f0", 20, 17.5, 30, 20)
    )

    foreach ($ray in $rays) {
        $rayPen = New-Pen $ray[0] ([Math]::Max(1.6, $minimumWidth))
        $graphics.DrawLine($rayPen, [single]$ray[1], [single]$ray[2], [single]$ray[3], [single]$ray[4])
        $rayPen.Dispose()
    }

    $whitePen.Dispose()
    $prismPen.Dispose()
    $backgroundBrush.Dispose()
    $graphics.Dispose()

    return $bitmap
}

function ConvertTo-PngBytes($Bitmap) {
    $stream = New-Object System.IO.MemoryStream
    $Bitmap.Save($stream, [System.Drawing.Imaging.ImageFormat]::Png)
    return ,$stream.ToArray()
}

function ConvertTo-DibBytes($Bitmap) {
    # A classic icon image: BITMAPINFOHEADER, BGRA pixels from the bottom row to
    # the top, then a 1-bit AND mask (all zeros, because alpha is used instead).
    $size = $Bitmap.Width
    $stream = New-Object System.IO.MemoryStream
    $writer = New-Object System.IO.BinaryWriter($stream)

    $maskRowBytes = [int]([Math]::Ceiling($size / 32.0) * 4)
    $pixelBytes = $size * $size * 4
    $maskBytes = $maskRowBytes * $size

    $writer.Write([uint32]40)
    $writer.Write([int32]$size)
    $writer.Write([int32]($size * 2))
    $writer.Write([uint16]1)
    $writer.Write([uint16]32)
    $writer.Write([uint32]0)
    $writer.Write([uint32]($pixelBytes + $maskBytes))
    $writer.Write([int32]0)
    $writer.Write([int32]0)
    $writer.Write([uint32]0)
    $writer.Write([uint32]0)

    $area = New-Object System.Drawing.Rectangle(0, 0, $size, $size)
    $data = $Bitmap.LockBits($area, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $row = New-Object byte[] ($size * 4)

    for ($y = $size - 1; $y -ge 0; $y--) {
        $rowStart = [IntPtr]::Add($data.Scan0, $y * $data.Stride)
        [System.Runtime.InteropServices.Marshal]::Copy($rowStart, $row, 0, $row.Length)
        $writer.Write($row)
    }

    $Bitmap.UnlockBits($data)
    $writer.Write((New-Object byte[] $maskBytes))
    $writer.Flush()
    return ,$stream.ToArray()
}

function Write-IconFile([string]$Path, [int[]]$Sizes) {
    # Size 256 is stored as PNG to keep it small; the others are classic
    # bitmaps, because some parts of Windows cannot read small PNG icons.
    $images = @()

    foreach ($size in $Sizes) {
        $bitmap = New-LogoBitmap $size

        if ($size -ge 256) {
            $images += ,(ConvertTo-PngBytes $bitmap)
        }
        else {
            $images += ,(ConvertTo-DibBytes $bitmap)
        }

        $bitmap.Dispose()
    }

    $file = [System.IO.File]::Create($Path)
    $writer = New-Object System.IO.BinaryWriter($file)

    # ICONDIR
    $writer.Write([uint16]0)
    $writer.Write([uint16]1)
    $writer.Write([uint16]$Sizes.Count)

    # One ICONDIRENTRY for each size
    $offset = 6 + 16 * $Sizes.Count

    for ($index = 0; $index -lt $Sizes.Count; $index++) {
        $size = $Sizes[$index]
        $dimension = if ($size -ge 256) { 0 } else { $size }

        $writer.Write([byte]$dimension)
        $writer.Write([byte]$dimension)
        $writer.Write([byte]0)
        $writer.Write([byte]0)
        $writer.Write([uint16]1)
        $writer.Write([uint16]32)
        $writer.Write([uint32]$images[$index].Length)
        $writer.Write([uint32]$offset)

        $offset += $images[$index].Length
    }

    foreach ($image in $images) {
        $writer.Write([byte[]]$image)
    }

    $writer.Close()
}


# ---------------------------------------------------------------------------
# The files that get installed
# ---------------------------------------------------------------------------

function Get-PayloadFiles {
    # Returns pairs: the file in this repository, and its place in the
    # installed folder. Only SeraTex.bat is at the top, so that it is clear
    # what to open.
    $pairs = @(
        @("SeraTex.bat", "SeraTex.bat"),
        @("installer/seratex.ico", "app/seratex.ico"),
        @("GUIDE.md", "app/docs/GUIDE.md"),
        @("LICENSE", "app/docs/LICENSE"),
        @("NOTICE", "app/docs/NOTICE"),
        @("THIRD_PARTY_NOTICES.md", "app/docs/THIRD_PARTY_NOTICES.md")
    )

    $appFiles = @(git -C $RootDir ls-files app)

    if ($LASTEXITCODE -ne 0 -or $appFiles.Count -eq 0) {
        throw "Could not read the file list from Git."
    }

    foreach ($file in $appFiles) {
        $pairs += ,@($file, $file)
    }

    return $pairs
}

function New-Payload {
    if (Test-Path -LiteralPath $PayloadPath) {
        Remove-Item -LiteralPath $PayloadPath -Force
    }

    $archive = [System.IO.Compression.ZipFile]::Open($PayloadPath, [System.IO.Compression.ZipArchiveMode]::Create)

    try {
        foreach ($pair in Get-PayloadFiles) {
            $source = Join-Path $RootDir $pair[0]
            $level = [System.IO.Compression.CompressionLevel]::Optimal
            [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $source, $pair[1], $level) | Out-Null
        }
    }
    finally {
        $archive.Dispose()
    }
}


# ---------------------------------------------------------------------------
# Compiling
# ---------------------------------------------------------------------------

function New-VersionFile {
    $versionSource = Get-Content -Path (Join-Path $RootDir "app\seratex\__init__.py") -Raw

    if ($versionSource -notmatch 'VERSION = "(\d+\.\d+\.\d+)"') {
        throw "The version number was not found in app\seratex\__init__.py."
    }

    $lines = @(
        "using System.Reflection;",
        "[assembly: AssemblyTitle(`"SeraTex Setup`")]",
        "[assembly: AssemblyProduct(`"SeraTex`")]",
        "[assembly: AssemblyCopyright(`"Copyright (C) 2026 SandyFauzi. GPL-3.0-only.`")]",
        "[assembly: AssemblyVersion(`"$($Matches[1]).0`")]"
    )
    Set-Content -LiteralPath $VersionPath -Value $lines -Encoding ASCII
}

if (-not (Test-Path $Compiler)) {
    throw "The C# compiler that ships with Windows was not found at $Compiler"
}

New-Item -ItemType Directory -Force -Path $ReleaseDir | Out-Null
Write-IconFile $IconPath @(16, 24, 32, 48, 64, 128, 256)
New-Payload
New-VersionFile

& $Compiler /nologo /target:winexe /optimize+ `
    "/win32icon:$IconPath" `
    "/win32manifest:$ManifestPath" `
    "/resource:$PayloadPath,payload.zip" `
    "/resource:$IconPath,seratex.ico" `
    /reference:System.IO.Compression.dll `
    /reference:System.Web.Extensions.dll `
    /reference:Microsoft.CSharp.dll `
    "/out:$OutputPath" `
    $VersionPath `
    (Join-Path $SourceDir "Installer.cs")

if ($LASTEXITCODE -ne 0) {
    throw "Could not compile the installer."
}

Remove-Item -LiteralPath $PayloadPath, $VersionPath -Force

$hash = (Get-FileHash -LiteralPath $OutputPath -Algorithm SHA256).Hash.ToLowerInvariant()
Write-Host "Built: $OutputPath"
Write-Host "SHA-256: $hash"
