<#
    Setup SeraTex

    Menyiapkan dua komponen yang dibutuhkan SeraTex:
      1. Python untuk menjalankan server lokal.
      2. LaTeX (pdfLaTeX, latexmk, dan kawan-kawannya).

    Bila Python atau LaTeX sudah terpasang di laptop dan lolos uji, setup
    memakainya dan tidak memasang salinan kedua. Yang belum ada dipasang
    sebagai versi portabel ke dalam folder runtime\ di samping aplikasi.

    Tidak ada yang ditulis ke registry, PATH sistem, menu Start, atau
    folder pengguna di drive C. Berkas sementara juga disimpan di
    runtime\tmp, bukan di folder TEMP Windows.

    Dijalankan lewat SETUP.exe atau SETUP.bat. Parameter:
      -Portable     selalu pasang versi portabel walau Python/LaTeX sudah
                    ada, misal untuk menyiapkan folder yang akan dibagikan
      -Unattended   jalankan tanpa pertanyaan (untuk pengujian otomatis)
      -Mirror URL   paksa memakai mirror TeX Live tertentu (folder tlnet)
#>
param(
    [Alias("TanpaTanya")]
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

# Berkas yang harus ada agar templat dan toolbar SeraTex dapat dipakai
# dengan LaTeX yang sudah terpasang di laptop.
$RequiredTexFiles = @(
    "amsmath.sty",
    "graphicx.sty",
    "hyperref.sty",
    "lmodern.sty",
    "booktabs.sty",
    "tikz.sty",
    "csquotes.sty",
    "biblatex.sty",
    "indonesian.ldf"
)

$MinimumFreeGB = 4
$LatexTestTimeoutSeconds = 180

$RootDir = Split-Path -Parent $PSScriptRoot
$RuntimeDir = Join-Path $RootDir "runtime"
$PythonDir = Join-Path $RuntimeDir "python"
$TexLiveDir = Join-Path $RuntimeDir "texlive"
$TexLiveBin = Join-Path $TexLiveDir "bin\windows"
$TexLiveReadyMarker = Join-Path $TexLiveDir "seratex-siap.txt"
$TempDir = Join-Path $RuntimeDir "tmp"
$LogFile = Join-Path $RuntimeDir "setup.log"

# Lokasi Python laptop yang dipilih setup; dibaca SeraTex.exe dan MULAI.bat.
$PythonPathFile = Join-Path $RuntimeDir "python-path.txt"

$script:UsesSystemPython = $false
$script:UsesSystemLatex = $false


# ---------------------------------------------------------------------------
# Tampilan pesan
# ---------------------------------------------------------------------------

function Write-Step([string]$Text) {
    Write-Host ""
    Write-Host "==> $Text" -ForegroundColor Cyan
    Add-Content -Path $LogFile -Value "==> $Text"
}

function Write-Info([string]$Text) {
    Write-Host "    $Text"
    Add-Content -Path $LogFile -Value "    $Text"
}

function Write-Good([string]$Text) {
    Write-Host "    [OK] $Text" -ForegroundColor Green
    Add-Content -Path $LogFile -Value "    [OK] $Text"
}

function Write-Warn([string]$Text) {
    Write-Host "    [!] $Text" -ForegroundColor Yellow
    Add-Content -Path $LogFile -Value "    [!] $Text"
}

function Stop-Setup([string]$Text) {
    Write-Host ""
    Write-Host "[FAILED] $Text" -ForegroundColor Red
    Write-Host "The full log is in: $LogFile"
    Add-Content -Path $LogFile -Value "[FAILED] $Text"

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
        Add-Content -Path $LogFile -Value $_
    }
}

function Confirm-Question([string]$Question, [bool]$DefaultYes) {
    if ($Unattended) {
        return $DefaultYes
    }

    $hint = if ($DefaultYes) { "[Y/n]" } else { "[y/N]" }
    $answer = Read-Host "$Question $hint"

    if ([string]::IsNullOrWhiteSpace($answer)) {
        return $DefaultYes
    }

    return $answer.Trim().ToLower().StartsWith("y")
}


# ---------------------------------------------------------------------------
# Pemeriksaan awal
# ---------------------------------------------------------------------------

function Test-InstallLocation {
    Write-Step "Checking the SeraTex folder location"
    Write-Info "Location: $RootDir"

    # TeX Live dan beberapa program LaTeX bermasalah dengan spasi,
    # karakter khusus, atau huruf non-ASCII pada path.
    if ($RootDir -match '[\s!$&''();<>?*{}~%^#]' -or $RootDir -match '[^\x21-\x7E]') {
        Stop-Setup ("The folder path contains spaces or special characters. " +
            "Move the SeraTex folder to a simple path, such as D:\SeraTex, then run SETUP again.")
    }

    $drive = (Split-Path -Qualifier $RootDir).ToUpper()

    if ($drive -eq "C:") {
        Write-Warn "The SeraTex folder is on drive C."
        Write-Warn "Another drive is recommended (for example D:\SeraTex)."

        if (-not (Confirm-Question "Install on drive C anyway?" $false)) {
            Stop-Setup "Setup was cancelled. Move the SeraTex folder to another drive, then run SETUP again."
        }
    }

    if (-not [Environment]::Is64BitOperatingSystem) {
        Stop-Setup "SeraTex needs 64-bit Windows."
    }

    Write-Good "This location can be used."
}

function Test-FreeSpace {
    # Hanya TeX Live portabel yang membutuhkan ruang besar, jadi ruang
    # kosong baru diperiksa bila TeX Live memang akan dipasang.
    $driveName = (Split-Path -Qualifier $RootDir).TrimEnd(":")
    $freeBytes = (Get-PSDrive -Name $driveName).Free
    $freeGB = [math]::Round($freeBytes / 1GB, 1)
    Write-Info "Free space on drive ${driveName}: $freeGB GB"

    if ($freeGB -lt $MinimumFreeGB) {
        Stop-Setup "Less than $MinimumFreeGB GB of free space. Free up some space, then run SETUP again."
    }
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
    Set-Content -Path (Join-Path $testDir "test.tex") -Value $document -Encoding ASCII

    $outputFile = Join-Path $testDir "output.txt"
    $errorFile = Join-Path $testDir "error.txt"

    $process = Start-Process -FilePath $Latexmk `
        -ArgumentList "-pdf", "-interaction=nonstopmode", "-halt-on-error", "test.tex" `
        -WorkingDirectory $testDir `
        -RedirectStandardOutput $outputFile `
        -RedirectStandardError $errorFile `
        -NoNewWindow `
        -PassThru

    $finished = $process.WaitForExit($LatexTestTimeoutSeconds * 1000)

    if (-not $finished) {
        cmd.exe /d /c "taskkill /PID $($process.Id) /T /F >nul 2>&1"
    }

    Get-Content -Path $outputFile, $errorFile -ErrorAction SilentlyContinue |
        Add-Content -Path $LogFile

    $compiled = $finished -and (Test-Path (Join-Path $testDir "test.pdf"))
    Remove-Item $testDir -Recurse -Force -ErrorAction SilentlyContinue
    return $compiled
}

function Find-MissingTexFiles([string]$Kpsewhich) {
    $ErrorActionPreference = "Continue"
    $missing = @()

    foreach ($file in $RequiredTexFiles) {
        $found = & $Kpsewhich $file 2>$null | Select-Object -First 1

        if ([string]::IsNullOrWhiteSpace($found)) {
            $missing += $file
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
    $latexmk = Find-Program "latexmk"

    if ($null -eq $latexmk) {
        Write-Warn "It does not include latexmk, which SeraTex needs."
        return $null
    }

    $versionLines = @(& {
        $ErrorActionPreference = "Continue"
        & $pdflatex --version 2>$null
    })
    $version = [string]($versionLines | Select-Object -First 1)
    $isMiktex = $version -match "MiKTeX"

    # MiKTeX mengunduh paket yang kurang saat dibutuhkan; TeX Live tidak.
    if (-not $isMiktex) {
        $kpsewhich = Find-Program "kpsewhich"

        if ($null -ne $kpsewhich) {
            $missing = @(Find-MissingTexFiles $kpsewhich)

            if ($missing.Count -gt 0) {
                Write-Warn "It is missing packages SeraTex needs: $($missing -join ', ')"
                return $null
            }
        }
    }

    Write-Info "Testing it with a short document"

    if (-not (Test-LatexCompile $latexmk)) {
        Write-Warn "The test document did not compile. See $LogFile"
        return $null
    }

    foreach ($program in @("xelatex", "lualatex", "biber", "synctex")) {
        if ($null -eq (Find-Program $program)) {
            Write-Warn "$program is not available, so the feature that uses it will not work."
        }
    }

    if ($isMiktex) {
        Write-Info "MiKTeX downloads a package the first time a document needs it,"
        Write-Info "so stay online the first time you use a template."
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

        if ($LASTEXITCODE -ne 0) {
            throw "Download failed (curl exit code $LASTEXITCODE): $Url"
        }

        return
    }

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

    Expand-Archive -Path $ZipPath -DestinationPath $Destination -Force
}

function Select-TexLiveMirror {
    Write-Step "Looking for a reachable TeX Live mirror"

    $candidates = $TexLiveMirrors

    if ($Mirror -ne "") {
        $candidates = @($Mirror.TrimEnd("/"))
    }

    $curl = Join-Path $env:SystemRoot "System32\curl.exe"

    foreach ($candidate in $candidates) {
        $testUrl = "$candidate/tlpkg/texlive.tlpdb.sha512"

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
            Write-Good "Using mirror: $candidate"
            return $candidate
        }

        Write-Warn "Mirror not available ($code): $candidate"
    }

    Stop-Setup "No TeX Live mirror could be reached. Check your internet connection, then run SETUP again."
}


# ---------------------------------------------------------------------------
# Python
# ---------------------------------------------------------------------------

function Install-Python {
    Write-Step "Preparing Python"

    $pythonExe = Join-Path $PythonDir "python.exe"

    if (Test-Path $pythonExe) {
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
    Remove-Item $zipPath -Force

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
        "# Profil instalasi TeX Live portabel untuk SeraTex",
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

function Install-TexLive {
    Write-Step "Preparing LaTeX"

    $pdflatex = Join-Path $TexLiveBin "pdflatex.exe"

    if (Test-Path $TexLiveReadyMarker) {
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

    Test-FreeSpace

    if (Test-Path $TexLiveDir) {
        Write-Warn "Found an unfinished installation. Removing it and starting over."
        Remove-Item $TexLiveDir -Recurse -Force
    }

    $repository = Select-TexLiveMirror

    $installerZip = Join-Path $TempDir "install-tl.zip"
    $installerDir = Join-Path $TempDir "install-tl"

    Invoke-Download "$repository/install-tl.zip" $installerZip

    if (Test-Path $installerDir) {
        Remove-Item $installerDir -Recurse -Force
    }

    Expand-Zip $installerZip $installerDir

    $installerBat = Get-ChildItem -Path $installerDir -Recurse -Filter "install-tl-windows.bat" |
        Select-Object -First 1

    if ($null -eq $installerBat) {
        Stop-Setup "install-tl-windows.bat was not found in the installer."
    }

    $profilePath = Join-Path $TempDir "seratex.profile"
    New-TexLiveProfile $profilePath

    Write-Info "Downloading and installing TeX Live packages (about 1.3 GB)."
    Write-Info "This can take 15-60 minutes, depending on your internet connection."
    Write-Info "Keep this window open."
    Write-Host ""

    # cmd.exe menggabungkan stderr ke stdout agar PowerShell tidak
    # menganggap pesan installer sebagai galat. Path dijamin tanpa spasi
    # oleh Test-InstallLocation, jadi tidak perlu tanda kutip tambahan.
    $commandLine = "$($installerBat.FullName) -no-gui -profile $profilePath -repository $repository 2>&1"
    cmd.exe /d /c $commandLine | Write-CommandOutput

    $version = cmd.exe /d /c "$pdflatex --version 2>&1" | Select-Object -First 1

    if (-not (Test-Path $pdflatex) -or -not ($version -match "pdfTeX")) {
        Stop-Setup "TeX Live was not installed completely. Run SETUP again to retry."
    }

    # Penanda ini memberi tahu SeraTex bahwa TeX Live portabel siap dipakai.
    Set-Content -Path $TexLiveReadyMarker -Value "TeX Live portabel siap: $version" -Encoding ASCII
    Write-Good "TeX Live installed: $version"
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
        "\usepackage[indonesian]{babel}",
        "\begin{document}",
        "Uji SeraTex: \(E = mc^2\).",
        "\end{document}"
    )
    Set-Content -Path (Join-Path $warmupDir "test.tex") -Value $document -Encoding ASCII

    $latexmk = Join-Path $TexLiveBin "latexmk.exe"
    $engines = @("-pdf", "-xelatex", "-lualatex")
    $allPassed = $true

    Push-Location $warmupDir

    try {
        foreach ($engine in $engines) {
            Write-Info "Testing $engine"
            $commandLine = "$latexmk $engine -interaction=nonstopmode -halt-on-error test.tex 2>&1"
            cmd.exe /d /c $commandLine | Add-Content -Path $LogFile

            if ($LASTEXITCODE -eq 0 -and (Test-Path "test.pdf")) {
                Write-Good "$engine compiled successfully."
            }
            else {
                Write-Warn "$engine failed to compile. See $LogFile"
                $allPassed = $false
            }

            cmd.exe /d /c "$latexmk -C test.tex >nul 2>&1"
        }

        # Biber versi TeX Live membongkar dirinya ke folder par-* di TEMP
        # pada jalan pertama (30-90 detik). Dilakukan di sini agar kompilasi
        # pertama praktikan yang memakai daftar pustaka tidak lambat.
        Write-Info "Preparing biber (bibliographies)"
        $biber = Join-Path $TexLiveBin "biber.exe"

        if (Test-Path $biber) {
            cmd.exe /d /c "`"$biber`" --version 2>&1" | Add-Content -Path $LogFile

            if ($LASTEXITCODE -eq 0) {
                Write-Good "Biber is ready."
            }
            else {
                Write-Warn "Biber failed to run. See $LogFile"
            }
        }
    }
    finally {
        Pop-Location
    }

    Remove-Item $warmupDir -Recurse -Force -ErrorAction SilentlyContinue
    return $allPassed
}


# ---------------------------------------------------------------------------
# Pembersihan
# ---------------------------------------------------------------------------

function Clear-TempFiles {
    Write-Step "Removing temporary files"

    # Folder par-* adalah cache biber; menghapusnya membuat kompilasi
    # berikutnya dengan daftar pustaka kembali lambat.
    if (Test-Path $TempDir) {
        Get-ChildItem -Path $TempDir -Force |
            Where-Object { $_.Name -notlike "par-*" } |
            Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
    }

    Write-Good "Done."
}


# ---------------------------------------------------------------------------
# Alur utama
# ---------------------------------------------------------------------------

New-Item -ItemType Directory -Force -Path $RuntimeDir | Out-Null
New-Item -ItemType Directory -Force -Path $TempDir | Out-Null

# Semua program yang dijalankan dari sini memakai folder sementara milik
# SeraTex, bukan C:\Users\...\AppData\Local\Temp.
$env:TEMP = $TempDir
$env:TMP = $TempDir

Add-Content -Path $LogFile -Value ""
Add-Content -Path $LogFile -Value "===== Setup SeraTex: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') ====="

Write-Host "=============================================" -ForegroundColor Cyan
Write-Host "  SeraTex Setup - local LaTeX editor" -ForegroundColor Cyan
Write-Host "=============================================" -ForegroundColor Cyan

$cachesReady = $true

try {
    Test-InstallLocation
    Install-Python
    Install-TexLive

    if (-not $script:UsesSystemLatex) {
        Install-ExtraTexPackages
        $cachesReady = Initialize-TexCaches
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

if ($script:UsesSystemPython -or $script:UsesSystemLatex) {
    Write-Host "SeraTex uses the programs already installed on this computer."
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

if (-not (Test-Path $launcher)) {
    $launcher = Join-Path $RootDir "MULAI.bat"
}

Write-Host "Opening SeraTex..."
Start-Process -FilePath $launcher -WorkingDirectory $RootDir
exit 0
