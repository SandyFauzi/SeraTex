<#
    Membuat SETUP.exe dan SeraTex.exe di folder utama SeraTex.

    Hanya memakai alat bawaan Windows: kompiler C# dari .NET Framework 4
    (csc.exe) dan System.Drawing untuk menggambar ikon. Tidak ada yang
    perlu dipasang. Jalankan ulang skrip ini bila logo atau kode peluncur
    berubah:

        powershell -ExecutionPolicy Bypass -File setup\peluncur\build.ps1
#>

$ErrorActionPreference = "Stop"

$SourceDir = $PSScriptRoot
$RootDir = Split-Path -Parent (Split-Path -Parent $SourceDir)
$IconPath = Join-Path $SourceDir "seratex.ico"
$ManifestPath = Join-Path $SourceDir "app.manifest"
$Compiler = Join-Path $env:WINDIR "Microsoft.NET\Framework64\v4.0.30319\csc.exe"

Add-Type -AssemblyName System.Drawing


# ---------------------------------------------------------------------------
# Ikon: logo yang sama dengan app\static\img\logo.svg (kotak 32 x 32)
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

    # Garis minimal sekitar 1,1 piksel agar ikon 16 piksel tetap terbaca.
    $minimumWidth = 1.1 / $scale

    # Latar: kotak membulat dengan jari-jari 7.
    $diameter = 14
    $background = New-Object System.Drawing.Drawing2D.GraphicsPath
    $background.AddArc(0, 0, $diameter, $diameter, 180, 90)
    $background.AddArc(32 - $diameter, 0, $diameter, $diameter, 270, 90)
    $background.AddArc(32 - $diameter, 32 - $diameter, $diameter, $diameter, 0, 90)
    $background.AddArc(0, 32 - $diameter, $diameter, $diameter, 90, 90)
    $background.CloseFigure()

    $backgroundBrush = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml("#17181b"))
    $graphics.FillPath($backgroundBrush, $background)

    # Cahaya masuk dan prisma.
    $whitePen = New-Pen "#f2f3f5" ([Math]::Max(1.6, $minimumWidth))
    $graphics.DrawLine($whitePen, [single]2, [single]18.5, [single]12.5, [single]15.5)

    $prismPen = New-Pen "#f2f3f5" ([Math]::Max(1.8, $minimumWidth))
    $prism = @(
        (New-Object System.Drawing.PointF(16, 5.5)),
        (New-Object System.Drawing.PointF(27, 25.5)),
        (New-Object System.Drawing.PointF(5, 25.5))
    )
    $graphics.DrawPolygon($prismPen, [System.Drawing.PointF[]]$prism)

    # Spektrum yang keluar.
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
    # Gambar ikon klasik: BITMAPINFOHEADER, piksel BGRA dari baris bawah ke
    # atas, lalu topeng AND 1-bit (semua nol karena transparansi memakai alfa).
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
    # Ukuran 256 disimpan sebagai PNG agar kecil; ukuran lain sebagai
    # bitmap klasik karena sebagian bagian Windows tidak membaca PNG kecil.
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

    # ICONDIRENTRY untuk tiap ukuran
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
# Kompilasi
# ---------------------------------------------------------------------------

function Build-Launcher([string]$SourceName, [string]$OutputName) {
    $source = Join-Path $SourceDir $SourceName
    $output = Join-Path $RootDir $OutputName

    & $Compiler /nologo /target:exe /optimize+ `
        "/win32icon:$IconPath" `
        "/win32manifest:$ManifestPath" `
        "/out:$output" `
        $source

    if ($LASTEXITCODE -ne 0) {
        throw "Could not compile $SourceName."
    }

    Write-Host "Built: $output"
}

if (-not (Test-Path $Compiler)) {
    throw "The C# compiler that ships with Windows was not found at $Compiler"
}

Write-IconFile $IconPath @(16, 24, 32, 48, 64, 128, 256)
Write-Host "Built: $IconPath"

Build-Launcher "SetupLauncher.cs" "SETUP.exe"
Build-Launcher "SeraTexLauncher.cs" "SeraTex.exe"
