<#
    Setup SeraTex

    Menyiapkan dua komponen yang dibutuhkan SeraTex:
      1. Python untuk menjalankan server lokal.
      2. LaTeX (pdfLaTeX, latexmk, dan kawan-kawannya).

    Bila Python atau LaTeX sudah terpasang di laptop, setup memakainya dan
    hanya melengkapi paket yang kurang. Yang belum ada dipasang sebagai
    versi portabel ke dalam folder runtime\ di samping aplikasi.

    Pemasang TeX Live tidak mendukung path ber-spasi. Bila folder SeraTex
    berada di path seperti itu (misal C:\Users\Nama Lengkap\Downloads),
    TeX Live dipasang ke C:\ProgramData\SeraTex; SeraTex mengenal keduanya.

    Tidak ada yang ditulis ke registry atau PATH sistem, dan tidak perlu
    izin administrator.

    Dijalankan lewat SETUP.exe atau SETUP.bat. Parameter:
      -Portable     selalu pasang versi portabel walau Python/LaTeX sudah
                    ada, misal untuk menyiapkan folder yang akan dibagikan
      -Unattended   tidak menahan jendela bila gagal dan tidak membuka SeraTex
      -Mirror URL   paksa memakai mirror TeX Live tertentu (folder tlnet)
#>
param(
    [switch]$Unattended,
    [switch]$Portable,
    [string]$Mirror = ""
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12


# ---------------------------------------------------------------------------
# Konfigurasi
# ---------------------------------------------------------------------------

$PythonVersion = "3.12.10"
$PythonUrl = "https://www.python.org/ftp/python/$PythonVersion/python-$PythonVersion-embed-amd64.zip"

# Urutan mirror yang dicoba. Mirror Unpad paling cepat dari Indonesia,
# tetapi HTTPS-nya ditolak Windows 10 sehingga dipakai lewat HTTP.
# Installer tetap memeriksa checksum SHA-512 setiap paket terhadap basis
# data paket. Tanda tangan GPG basis data itu sendiri tidak diperiksa di
# Windows (log menulis "not verified"). Untuk memakai mirror HTTPS saja,
# jalankan: SETUP.bat -Mirror https://mirror.aarnet.edu.au/pub/CTAN/systems/texlive/tlnet
$TexLiveMirrors = @(
    "http://mirror.unpad.ac.id/ctan/systems/texlive/tlnet",
    "https://mirror.aarnet.edu.au/pub/CTAN/systems/texlive/tlnet",
    "https://ftp.jaist.ac.jp/pub/CTAN/systems/texlive/tlnet",
    "https://mirror.ctan.org/systems/texlive/tlnet",
    "https://mirrors.mit.edu/CTAN/systems/texlive/tlnet"
)

# Koleksi TeX Live yang dipasang. Dokumentasi dan kode sumber paket tidak
# ikut diunduh agar ukurannya jauh lebih kecil.
$TexLiveCollections = @(
    "collection-basic",
    "collection-latex",
    "collection-latexrecommended",
    "collection-latexextra",
    "collection-fontsrecommended",
    "collection-mathscience",
    "collection-pictures",
    "collection-plaingeneric",
    "collection-bibtexextra",
    "collection-binextra",
    "collection-publishers",
    "collection-xetex",
    "collection-luatex",
    "collection-langenglish",
    "collection-langother"
)

# Program yang dipakai SeraTex. Package adalah nama paketnya di TeX Live
# dan MiKTeX; program tanpa nama paket selalu ikut distribusi LaTeX.
$RequiredTexPrograms = @(
    @{ Name = "latexmk"; TexLivePackage = "latexmk"; MiktexPackage = "latexmk" },
    @{ Name = "synctex"; TexLivePackage = "synctex"; MiktexPackage = "" },
    @{ Name = "biber"; TexLivePackage = "biber"; MiktexPackage = "biber-windows-x64" },
    @{ Name = "xelatex"; TexLivePackage = "collection-xetex"; MiktexPackage = "" },
    @{ Name = "lualatex"; TexLivePackage = "collection-luatex"; MiktexPackage = "" }
)

# Berkas yang dipakai templat dan toolbar SeraTex, beserta nama paketnya.
$RequiredTexFiles = @(
    @{ Name = "amsmath.sty"; Package = "amsmath" },
    @{ Name = "amssymb.sty"; Package = "amsfonts" },
    @{ Name = "graphicx.sty"; Package = "graphics" },
    @{ Name = "geometry.sty"; Package = "geometry" },
    @{ Name = "hyperref.sty"; Package = "hyperref" },
    @{ Name = "lmodern.sty"; Package = "lm" },
    @{ Name = "booktabs.sty"; Package = "booktabs" },
    @{ Name = "tikz.sty"; Package = "pgf" },
    @{ Name = "csquotes.sty"; Package = "csquotes" },
    @{ Name = "biblatex.sty"; Package = "biblatex" },
    @{ Name = "indonesian.ldf"; Package = "babel-indonesian" }
)

$MinimumFreeGB = 4

# Batas panjang path folder SeraTex untuk TeX Live portabel. Berkas TeX
# Live bersarang dalam, sedangkan Windows membatasi path 260 karakter.
$MaximumBasePathLength = 80
$LatexTestTimeoutSeconds = 180

$RootDir = Split-Path -Parent $PSScriptRoot
$RuntimeDir = Join-Path $RootDir "runtime"
$PythonDir = Join-Path $RuntimeDir "python"
$TempDir = Join-Path $RuntimeDir "tmp"

# Tempat TeX Live bila folder SeraTex tidak cocok. Sama dengan
# SHARED_DIR di app\seratex\config.py.
$SharedDir = Join-Path $env:ProgramData "SeraTex"
$TexLiveMarkerName = "seratex-ready.txt"

# The name written by setup up to version 1.1.0.
$OldTexLiveMarkerName = "seratex-siap.txt"

# Diisi Set-TexLiveLocation.
$script:TexLiveDir = ""
$script:TexLiveBin = ""
$script:TexLiveReadyMarker = ""
$LogFile = Join-Path $RuntimeDir "setup.log"

# Lokasi Python laptop yang dipilih setup; dibaca SeraTex.exe dan START.bat.
$PythonPathFile = Join-Path $RuntimeDir "python-path.txt"

$script:UsesSystemPython = $false
$script:UsesSystemLatex = $false


# ---------------------------------------------------------------------------
# Tampilan pesan
# ---------------------------------------------------------------------------

function Write-Step([string]$Text) {
    Write-Host ""
    Write-Host "==> $Text" -ForegroundColor Cyan
    Add-Content -LiteralPath $LogFile -Value "==> $Text"
}

function Write-Info([string]$Text) {
    Write-Host "    $Text"
    Add-Content -LiteralPath $LogFile -Value "    $Text"
}

function Write-Good([string]$Text) {
    Write-Host "    [OK] $Text" -ForegroundColor Green
    Add-Content -LiteralPath $LogFile -Value "    [OK] $Text"
}

function Write-Warn([string]$Text) {
    Write-Host "    [!] $Text" -ForegroundColor Yellow
    Add-Content -LiteralPath $LogFile -Value "    [!] $Text"
}

function Stop-Setup([string]$Text) {
    Write-Host ""
    Write-Host "[FAILED] $Text" -ForegroundColor Red
    Write-Host "The full log is in: $LogFile"
    Add-Content -LiteralPath $LogFile -Value "[FAILED] $Text"

    # Jendela ditahan agar pesan galat sempat dibaca.
    if (-not $Unattended) {
        Read-Host "Press Enter to close this window" | Out-Null
    }

    exit 1
}

function Write-CommandOutput {
    # Pengganti Tee-Object: di PowerShell 5.1, Tee-Object menulis UTF-16
    # sehingga isi setup.log bercampur pengodean.
    process {
        Write-Host $_
        Add-Content -LiteralPath $LogFile -Value $_
    }
}


# ---------------------------------------------------------------------------
# Pemeriksaan awal
# ---------------------------------------------------------------------------

function Test-InstallLocation {
    Write-Step "Checking this computer"
    Write-Info "SeraTex folder: $RootDir"

    if (-not [Environment]::Is64BitOperatingSystem) {
        Stop-Setup "SeraTex needs 64-bit Windows."
    }

    Write-Good "SeraTex can be installed here."
}

function Test-TexLivePath([string]$Path) {
    # Pemasang TeX Live hanya andal di path sederhana. Folder OneDrive
    # dihindari karena ribuan berkas TeX Live akan ikut diunggah.
    if ($Path -notmatch '^[A-Za-z]:[\\A-Za-z0-9._-]*$') {
        return $false
    }

    if ($Path.Length -gt $MaximumBasePathLength) {
        return $false
    }

    foreach ($cloudFolder in @($env:OneDrive, $env:OneDriveConsumer, $env:OneDriveCommercial)) {
        if ($cloudFolder -and $Path.StartsWith($cloudFolder, [StringComparison]::OrdinalIgnoreCase)) {
            return $false
        }
    }

    return $true
}

function Set-TexLiveLocation([string]$BaseDir) {
    $script:TexLiveDir = Join-Path $BaseDir "texlive"
    $script:TexLiveBin = Join-Path $script:TexLiveDir "bin\windows"
    $script:TexLiveReadyMarker = Join-Path $script:TexLiveDir $TexLiveMarkerName
}

function Find-PortableTexLive {
    # Mencari TeX Live portabel yang sudah selesai dipasang. Yang berada di
    # folder bersama tidak berguna untuk folder yang akan dibagikan.
    $bases = @($RuntimeDir)

    if (-not $Portable) {
        $bases += $SharedDir
    }

    foreach ($base in $bases) {
        Set-TexLiveLocation $base

        $oldMarker = Join-Path $script:TexLiveDir $OldTexLiveMarkerName

        if ((Test-Path -LiteralPath $script:TexLiveReadyMarker) -or (Test-Path -LiteralPath $oldMarker)) {
            return $true
        }
    }

    return $false
}

function Select-TexLiveBase {
    # Memilih tempat pemasangan pertama yang path-nya cocok dan ruangnya cukup.
    $bases = @()

    if (Test-TexLivePath $RootDir) {
        $bases += $RuntimeDir
    }
    elseif ($Portable) {
        Stop-Setup ("A portable folder needs a short path without spaces, outside OneDrive. " +
            "Move the SeraTex folder to a path such as D:\SeraTex, then run SETUP again.")
    }

    if (-not $Portable) {
        $bases += $SharedDir
    }

    foreach ($base in $bases) {
        $driveName = (Split-Path -Qualifier $base).TrimEnd(":")
        $freeGB = [math]::Round((Get-PSDrive -Name $driveName).Free / 1GB, 1)
        Write-Info "Free space on drive ${driveName}: $freeGB GB"

        if ($freeGB -ge $MinimumFreeGB) {
            return $base
        }
    }

    Stop-Setup "TeX Live needs $MinimumFreeGB GB of free space. Free up some space, then run SETUP again."
}


# ---------------------------------------------------------------------------
# Python dan LaTeX yang sudah ada di laptop
# ---------------------------------------------------------------------------

function Find-Program([string]$Name) {
    $command = Get-Command $Name -CommandType Application -ErrorAction SilentlyContinue |
        Select-Object -First 1

    if ($null -eq $command) {
        return $null
    }

    return $command.Source
}

function Test-PythonProgram([string]$Program, [string[]]$Arguments) {
    # Python benar-benar dijalankan, bukan hanya dicari: Windows menaruh
    # python.exe palsu yang cuma membuka Microsoft Store. Hasilnya path
    # Python yang sebenarnya, atau $null bila tidak dapat dipakai.
    $ErrorActionPreference = "Continue"

    $code = "import sys, http.server, json, zipfile, subprocess; " +
        "print(sys.executable if sys.version_info >= (3, 8) else '')"

    try {
        $output = & $Program @Arguments -c $code 2>$null | Select-Object -Last 1
    }
    catch {
        return $null
    }

    if ([string]::IsNullOrWhiteSpace($output)) {
        return $null
    }

    $path = $output.Trim()

    if (Test-Path -LiteralPath $path) {
        return $path
    }

    return $null
}

function Find-SystemPython {
    $programs = @(Get-Command "python.exe" -CommandType Application -All -ErrorAction SilentlyContinue)

    foreach ($program in $programs) {
        $path = Test-PythonProgram $program.Source @()

        if ($null -ne $path) {
            return $path
        }
    }

    # Installer python.org tidak menambahkan Python ke PATH secara bawaan,
    # tetapi selalu menyediakan peluncur py.exe.
    $launcher = Find-Program "py.exe"

    if ($null -ne $launcher) {
        return Test-PythonProgram $launcher @("-3")
    }

    return $null
}

function Test-LatexCompile([string]$Latexmk) {
    # Uji kompilasi sungguhan: latexmk milik MiKTeX, misalnya, ada tetapi
    # tidak berjalan bila Perl belum terpasang. Diberi batas waktu karena
    # MiKTeX bisa menunggu jawaban pengguna saat ada paket yang kurang.
    $testDir = Join-Path $TempDir "system-latex"
    New-Item -ItemType Directory -Force -Path $testDir | Out-Null

    $document = @(
        "\documentclass{article}",
        "\usepackage{amsmath}",
        "\usepackage{graphicx}",
        "\begin{document}",
        "SeraTex test: \(E = mc^2\).",
        "\end{document}"
    )
    Set-Content -LiteralPath (Join-Path $testDir "test.tex") -Value $document -Encoding ASCII

    # Dijalankan lewat .NET, bukan Start-Process: Start-Process di PowerShell
    # 5.1 gagal bila nama foldernya mengandung tanda [ ].
    $options = "-pdf -interaction=nonstopmode -halt-on-error test.tex"
    $startInfo = New-Object System.Diagnostics.ProcessStartInfo
    $startInfo.FileName = "cmd.exe"
    $startInfo.Arguments = "/d /s /c `"`"$Latexmk`" $options > output.txt 2>&1`""
    $startInfo.WorkingDirectory = $testDir
    $startInfo.UseShellExecute = $false

    $process = [System.Diagnostics.Process]::Start($startInfo)
    $finished = $process.WaitForExit($LatexTestTimeoutSeconds * 1000)

    if (-not $finished) {
        cmd.exe /d /c "taskkill /PID $($process.Id) /T /F >nul 2>&1"
    }

    Get-Content -LiteralPath (Join-Path $testDir "output.txt") -ErrorAction SilentlyContinue |
        Add-Content -LiteralPath $LogFile

    $compiled = $finished -and (Test-Path -LiteralPath (Join-Path $testDir "test.pdf"))
    Remove-Item -LiteralPath $testDir -Recurse -Force -ErrorAction SilentlyContinue
    return $compiled
}

function Install-SystemTexPackage([string]$Package, [bool]$IsMiktex) {
    # Melengkapi LaTeX yang sudah ada lewat pengelola paketnya sendiri.
    # Hasilnya diperiksa pemanggil, jadi kegagalan di sini tidak menghentikan setup.
    $ErrorActionPreference = "Continue"
    Write-Info "Installing missing package: $Package"

    if ($IsMiktex) {
        $manager = Find-Program "miktex"
        $arguments = @("packages", "install", $Package)
    }
    else {
        $manager = Find-Program "tlmgr"
        $arguments = @("install", $Package)
    }

    if ($null -eq $manager) {
        return
    }

    & $manager @arguments 2>&1 |
        ForEach-Object { [string]$_ } |
        Add-Content -LiteralPath $LogFile
}

function Test-TexFile([string]$Name) {
    $ErrorActionPreference = "Continue"
    $kpsewhich = Find-Program "kpsewhich"

    if ($null -eq $kpsewhich) {
        return $false
    }

    $found = & $kpsewhich $Name 2>$null | Select-Object -First 1
    return -not [string]::IsNullOrWhiteSpace($found)
}

function Complete-SystemLatex([bool]$IsMiktex) {
    # Memasang hanya program dan paket yang kurang. Mengembalikan nama yang
    # tetap tidak ada, atau daftar kosong bila semuanya lengkap.
    $missing = @()

    foreach ($program in $RequiredTexPrograms) {
        if ($null -ne (Find-Program $program.Name)) {
            continue
        }

        $package = if ($IsMiktex) { $program.MiktexPackage } else { $program.TexLivePackage }

        if ($package -ne "") {
            Install-SystemTexPackage $package $IsMiktex
        }

        if ($null -eq (Find-Program $program.Name)) {
            $missing += $program.Name
        }
    }

    # Tanpa program yang lengkap, paketnya tidak perlu diteruskan.
    if ($missing.Count -gt 0) {
        return $missing
    }

    foreach ($file in $RequiredTexFiles) {
        if (Test-TexFile $file.Name) {
            continue
        }

        Install-SystemTexPackage $file.Package $IsMiktex

        if (-not (Test-TexFile $file.Name)) {
            $missing += $file.Name
        }
    }

    return $missing
}

function Find-SystemLatex {
    # Mengembalikan nama distribusi LaTeX yang siap dipakai, atau $null.
    $pdflatex = Find-Program "pdflatex"

    if ($null -eq $pdflatex) {
        Write-Info "No LaTeX found on this computer."
        return $null
    }

    Write-Info "Found LaTeX: $pdflatex"

    $versionLines = @(& {
        $ErrorActionPreference = "Continue"
        & $pdflatex --version 2>$null
    })
    $version = [string]($versionLines | Select-Object -First 1)
    $isMiktex = $version -match "MiKTeX"

    $missing = @(Complete-SystemLatex $isMiktex)

    if ($missing.Count -gt 0) {
        Write-Warn "It is missing parts that could not be added: $($missing -join ', ')"
        return $null
    }

    Write-Info "Testing it with a short document"

    if (-not (Test-LatexCompile (Find-Program "latexmk"))) {
        Write-Warn "The test document did not compile. See $LogFile"
        return $null
    }

    return $version
}


# ---------------------------------------------------------------------------
# Unduhan
# ---------------------------------------------------------------------------

function Invoke-Download([string]$Url, [string]$Destination) {
    Write-Info "Downloading $Url"

    # Bilah kemajuan curl ditulis ke stderr. Di PowerShell 5.1, stderr
    # program luar bisa dianggap galat bila preferensinya "Stop".
    $ErrorActionPreference = "Continue"

    $curl = Join-Path $env:SystemRoot "System32\curl.exe"

    if (Test-Path $curl) {
        & $curl -L --fail --retry 3 --retry-delay 3 --progress-bar -o $Destination $Url

        if ($LASTEXITCODE -eq 0) {
            return
        }

        Write-Warn "curl could not download it (exit code $LASTEXITCODE). Trying another way."
    }

    # WebClient memakai pengaturan proxy Windows, berbeda dengan curl.
    $client = New-Object System.Net.WebClient
    $client.DownloadFile($Url, $Destination)
}

function Expand-Zip([string]$ZipPath, [string]$Destination) {
    $ErrorActionPreference = "Continue"
    New-Item -ItemType Directory -Force -Path $Destination | Out-Null

    $tar = Join-Path $env:SystemRoot "System32\tar.exe"

    if (Test-Path $tar) {
        & $tar -xf $ZipPath -C $Destination

        if ($LASTEXITCODE -eq 0) {
            return
        }
    }

    Expand-Archive -LiteralPath $ZipPath -DestinationPath $Destination -Force
}

function Test-TexLiveMirror([string]$Repository) {
    $testUrl = "$Repository/tlpkg/texlive.tlpdb.sha512"
    $curl = Join-Path $env:SystemRoot "System32\curl.exe"

    if (Test-Path $curl) {
        $code = & $curl -s -L -o NUL --max-time 20 -w "%{http_code}" $testUrl
    }
    else {
        try {
            $response = Invoke-WebRequest -Uri $testUrl -UseBasicParsing -TimeoutSec 20
            $code = [string]$response.StatusCode
        }
        catch {
            $code = "000"
        }
    }

    if ($code -eq "200") {
        Write-Good "Using mirror: $Repository"
        return $true
    }

    Write-Warn "Mirror not available ($code): $Repository"
    return $false
}


# ---------------------------------------------------------------------------
# Python
# ---------------------------------------------------------------------------

function Install-Python {
    Write-Step "Preparing Python"

    $pythonExe = Join-Path $PythonDir "python.exe"

    if (Test-Path -LiteralPath $pythonExe) {
        Write-Good "Portable Python is already installed, skipped."
        return
    }

    if (-not $Portable) {
        $systemPython = Find-SystemPython

        if ($null -ne $systemPython) {
            $encoding = New-Object System.Text.UTF8Encoding($false)
            [System.IO.File]::WriteAllText($PythonPathFile, $systemPython, $encoding)
            $script:UsesSystemPython = $true
            Write-Good "Using the Python already on this computer: $systemPython"
            return
        }

        Write-Info "No Python 3.8 or newer found on this computer."
    }

    Write-Info "Installing portable Python $PythonVersion (about 11 MB)."
    $zipPath = Join-Path $TempDir "python-embed.zip"
    Invoke-Download $PythonUrl $zipPath
    Expand-Zip $zipPath $PythonDir
    Remove-Item -LiteralPath $zipPath -Force

    $check = & $pythonExe -c "import http.server, json, zipfile, subprocess; print('ready')"

    if ($check -ne "ready") {
        Stop-Setup "Portable Python was installed but does not run."
    }

    Write-Good "Portable Python is ready."
}


# ---------------------------------------------------------------------------
# TeX Live portabel
# ---------------------------------------------------------------------------

function ConvertTo-ForwardSlash([string]$Path) {
    return $Path.Replace("\", "/")
}

function New-TexLiveProfile([string]$ProfilePath) {
    $texDir = ConvertTo-ForwardSlash $TexLiveDir

    $lines = @(
        "# Portable TeX Live installation profile for SeraTex",
        "selected_scheme scheme-custom",
        "TEXDIR $texDir",
        "TEXMFLOCAL $texDir/texmf-local",
        "TEXMFSYSCONFIG $texDir/texmf-config",
        "TEXMFSYSVAR $texDir/texmf-var",
        "TEXMFCONFIG `$TEXMFSYSCONFIG",
        "TEXMFVAR `$TEXMFSYSVAR",
        "TEXMFHOME `$TEXMFLOCAL",
        "binary_windows 1"
    )

    foreach ($collection in $TexLiveCollections) {
        $lines += "$collection 1"
    }

    $lines += @(
        "instopt_adjustpath 0",
        "instopt_adjustrepo 1",
        "instopt_letter 0",
        "instopt_portable 1",
        "instopt_write18_restricted 1",
        "tlpdbopt_autobackup 0",
        "tlpdbopt_create_formats 1",
        "tlpdbopt_desktop_integration 0",
        "tlpdbopt_file_assocs 0",
        "tlpdbopt_generate_updmap 0",
        "tlpdbopt_install_docfiles 0",
        "tlpdbopt_install_srcfiles 0",
        "tlpdbopt_post_code 1",
        "tlpdbopt_w32_multi_user 0"
    )

    Set-Content -Path $ProfilePath -Value $lines -Encoding ASCII
}

function Install-TexLiveFrom([string]$Repository) {
    # Satu kali percobaan dari satu mirror. Mengembalikan versi pdfTeX yang
    # terpasang, atau teks kosong bila belum selesai.
    $installTempDir = Join-Path (Split-Path -Parent $script:TexLiveDir) "tmp"
    New-Item -ItemType Directory -Force -Path $installTempDir | Out-Null

    $installerZip = Join-Path $installTempDir "install-tl.zip"
    $installerDir = Join-Path $installTempDir "install-tl"
    $profilePath = Join-Path $installTempDir "seratex.profile"
    $pdflatex = Join-Path $script:TexLiveBin "pdflatex.exe"

    foreach ($leftover in @($script:TexLiveDir, $installerDir)) {
        if (Test-Path $leftover) {
            Remove-Item $leftover -Recurse -Force
        }
    }

    Invoke-Download "$Repository/install-tl.zip" $installerZip
    Expand-Zip $installerZip $installerDir

    $installerBat = Get-ChildItem -Path $installerDir -Recurse -Filter "install-tl-windows.bat" |
        Select-Object -First 1

    if ($null -eq $installerBat) {
        throw "install-tl-windows.bat was not found in the installer."
    }

    New-TexLiveProfile $profilePath

    Write-Info "Downloading and installing TeX Live packages (about 1.3 GB)."
    Write-Info "This can take 15-60 minutes, depending on your internet connection."
    Write-Info "Keep this window open."
    Write-Host ""

    $savedTemp = $env:TEMP
    $env:TEMP = $installTempDir
    $env:TMP = $installTempDir

    try {
        # cmd.exe menggabungkan stderr ke stdout agar PowerShell tidak
        # menganggap pesan installer sebagai galat. Path dijamin tanpa spasi
        # oleh Select-TexLiveBase, jadi tidak perlu tanda kutip tambahan.
        $commandLine = "$($installerBat.FullName) -no-gui -profile $profilePath -repository $Repository 2>&1"
        cmd.exe /d /c $commandLine | Write-CommandOutput
    }
    finally {
        $env:TEMP = $savedTemp
        $env:TMP = $savedTemp
    }

    Remove-Item $installerZip, $installerDir, $profilePath -Recurse -Force -ErrorAction SilentlyContinue

    if (-not (Test-Path $pdflatex)) {
        return ""
    }

    $version = [string](cmd.exe /d /c "$pdflatex --version 2>&1" | Select-Object -First 1)

    if ($version -notmatch "pdfTeX") {
        return ""
    }

    return $version
}

function Install-TexLive {
    Write-Step "Preparing LaTeX"

    if (Find-PortableTexLive) {
        Write-Good "Portable TeX Live is already installed, skipped."
        return
    }

    if (-not $Portable) {
        $systemLatex = Find-SystemLatex

        if ($null -ne $systemLatex) {
            $script:UsesSystemLatex = $true
            Write-Good "Using the LaTeX already on this computer: $systemLatex"
            return
        }

        Write-Info "Installing a portable TeX Live instead."
    }

    Set-TexLiveLocation (Select-TexLiveBase)
    Write-Info "Install folder: $script:TexLiveDir"

    $repositories = $TexLiveMirrors

    if ($Mirror -ne "") {
        $repositories = @($Mirror.TrimEnd("/"))
    }

    # Unduhan 1,3 GB bisa terputus di tengah jalan. Mirror berikutnya dicoba
    # otomatis agar pengguna tidak perlu mengulang setup sendiri.
    foreach ($repository in $repositories) {
        if (-not (Test-TexLiveMirror $repository)) {
            continue
        }

        try {
            $version = Install-TexLiveFrom $repository
        }
        catch {
            Write-Warn $_.Exception.Message
            $version = ""
        }

        if ($version -ne "") {
            # Penanda ini memberi tahu SeraTex bahwa TeX Live portabel siap dipakai.
            Set-Content -LiteralPath $script:TexLiveReadyMarker -Value "Portable TeX Live is ready: $version" -Encoding ASCII
            Write-Good "TeX Live installed: $version"
            return
        }

        Write-Warn "The installation from this mirror did not finish. Trying the next one."
    }

    Stop-Setup "TeX Live could not be installed. Check your internet connection, then run SETUP again."
}

function Install-ExtraTexPackages {
    Write-Step "Checking additional tools"

    $tlmgr = Join-Path $TexLiveBin "tlmgr.bat"
    $required = @(
        @{ Program = "latexmk.exe"; Package = "latexmk" },
        @{ Program = "synctex.exe"; Package = "synctex" },
        @{ Program = "biber.exe"; Package = "biber" }
    )

    foreach ($item in $required) {
        $programPath = Join-Path $TexLiveBin $item.Program

        if (Test-Path $programPath) {
            Write-Good "$($item.Program) is available."
            continue
        }

        Write-Info "Installing package $($item.Package)"
        cmd.exe /d /c "$tlmgr install $($item.Package) 2>&1" | Write-CommandOutput

        if (Test-Path $programPath) {
            Write-Good "$($item.Program) is available."
        }
        else {
            Write-Warn "$($item.Program) is not available. Features that use it may not work."
        }
    }
}

function Initialize-TexCaches {
    Write-Step "Preparing font caches (once only, 1-5 minutes)"

    $warmupDir = Join-Path $TempDir "warmup"
    New-Item -ItemType Directory -Force -Path $warmupDir | Out-Null

    $document = @(
        "\documentclass{article}",
        "\usepackage{iftex}",
        "\ifPDFTeX",
        "  \usepackage[T1]{fontenc}",
        "\else",
        "  \usepackage{fontspec}",
        "\fi",
        "\usepackage{amsmath}",
        "\usepackage[english]{babel}",
        "\begin{document}",
        "SeraTex test: \(E = mc^2\).",
        "\end{document}"
    )
    Set-Content -LiteralPath (Join-Path $warmupDir "test.tex") -Value $document -Encoding ASCII

    $latexmk = Join-Path $TexLiveBin "latexmk.exe"
    $engines = @("-pdf", "-xelatex", "-lualatex")
    $allPassed = $true

    Push-Location -LiteralPath $warmupDir

    try {
        foreach ($engine in $engines) {
            Write-Info "Testing $engine"
            $commandLine = "$latexmk $engine -interaction=nonstopmode -halt-on-error test.tex 2>&1"
            cmd.exe /d /c $commandLine | Add-Content -LiteralPath $LogFile

            if ($LASTEXITCODE -eq 0 -and (Test-Path "test.pdf")) {
                Write-Good "$engine compiled successfully."
            }
            else {
                Write-Warn "$engine failed to compile. See $LogFile"
                $allPassed = $false
            }

            cmd.exe /d /c "$latexmk -C test.tex >nul 2>&1"
        }

    }
    finally {
        Pop-Location
    }

    Remove-Item -LiteralPath $warmupDir -Recurse -Force -ErrorAction SilentlyContinue
    return $allPassed
}

function Initialize-Biber([string]$Biber) {
    # Biber membongkar dirinya ke folder par-* di TEMP pada jalan pertama
    # (30-90 detik). Dilakukan di sini agar kompilasi pertama yang memakai
    # daftar pustaka tidak lambat.
    Write-Step "Preparing bibliographies (once only, up to 90 seconds)"

    $ErrorActionPreference = "Continue"
    & $Biber --version 2>&1 |
        ForEach-Object { [string]$_ } |
        Add-Content -LiteralPath $LogFile

    if ($LASTEXITCODE -eq 0) {
        Write-Good "Biber is ready."
    }
    else {
        Write-Warn "Biber failed to run. See $LogFile"
    }
}


# ---------------------------------------------------------------------------
# Pembersihan
# ---------------------------------------------------------------------------

function Clear-TempFiles {
    Write-Step "Removing temporary files"

    # Folder par-* adalah cache biber; menghapusnya membuat kompilasi
    # berikutnya dengan daftar pustaka kembali lambat.
    if (Test-Path -LiteralPath $TempDir) {
        Get-ChildItem -LiteralPath $TempDir -Force |
            Where-Object { $_.Name -notlike "par-*" } |
            Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
    }

    Write-Good "Done."
}


# ---------------------------------------------------------------------------
# Alur utama
# ---------------------------------------------------------------------------

try {
    New-Item -ItemType Directory -Force -Path $TempDir | Out-Null
    Add-Content -LiteralPath $LogFile -Value ""
}
catch {
    Write-Host "[FAILED] Windows does not allow writing to this folder: $RootDir" -ForegroundColor Red
    Write-Host "Move the SeraTex folder somewhere else, such as Documents, then run SETUP again."

    if (-not $Unattended) {
        Read-Host "Press Enter to close this window" | Out-Null
    }

    exit 1
}

# Semua program yang dijalankan dari sini memakai folder sementara milik
# SeraTex, sama dengan yang dipakai aplikasinya.
$env:TEMP = $TempDir
$env:TMP = $TempDir

Add-Content -LiteralPath $LogFile -Value "===== SeraTex Setup: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') ====="

Write-Host "=============================================" -ForegroundColor Cyan
Write-Host "  SeraTex Setup - local LaTeX editor" -ForegroundColor Cyan
Write-Host "=============================================" -ForegroundColor Cyan

$cachesReady = $true

try {
    Test-InstallLocation
    Install-Python
    Install-TexLive

    if ($script:UsesSystemLatex) {
        Initialize-Biber (Find-Program "biber")
    }
    else {
        Install-ExtraTexPackages
        $cachesReady = Initialize-TexCaches
        Initialize-Biber (Join-Path $script:TexLiveBin "biber.exe")
    }

    Clear-TempFiles
}
catch {
    Stop-Setup $_.Exception.Message
}

Write-Host ""
Write-Host "=============================================" -ForegroundColor Green
Write-Host "  Setup finished." -ForegroundColor Green
Write-Host "=============================================" -ForegroundColor Green
Write-Host ""

$texLiveInFolder = $script:TexLiveDir.StartsWith($RuntimeDir, [StringComparison]::OrdinalIgnoreCase)

if ($script:UsesSystemPython -or $script:UsesSystemLatex -or -not $texLiveInFolder) {
    Write-Host "SeraTex is ready on this computer."
    Write-Host "To make a folder that also works on other computers without"
    Write-Host "internet, run: SETUP.bat -Portable"
}
else {
    Write-Host "This SeraTex folder is now portable: copy the whole folder to"
    Write-Host "another computer (for example on a USB drive), no setup needed."
}

if ($Unattended) {
    exit 0
}

# Peringatan dibiarkan terbaca dulu; bila semua lancar, SeraTex langsung
# dibuka dan jendela setup tertutup sendiri (benar-benar satu klik).
if (-not $cachesReady) {
    Write-Warn "A test document failed to compile. SeraTex can still be opened, but check $LogFile"
    Read-Host "Press Enter to open SeraTex" | Out-Null
}

$launcher = Join-Path $RootDir "SeraTex.exe"

if (-not (Test-Path -LiteralPath $launcher)) {
    $launcher = Join-Path $RootDir "START.bat"
}

Write-Host "Opening SeraTex..."
$startInfo = New-Object System.Diagnostics.ProcessStartInfo
$startInfo.FileName = $launcher
$startInfo.WorkingDirectory = $RootDir
$startInfo.UseShellExecute = $true
[System.Diagnostics.Process]::Start($startInfo) | Out-Null
exit 0
