#!/bin/bash
#
# SeraTex Setup for macOS (EXPERIMENTAL: not tested on a Mac).
#
# Prepares the two things SeraTex needs:
#   1. Python (portable: python-build-standalone in runtime/python-mac)
#   2. LaTeX (portable: TeX Live in runtime/texlive-mac)
#
# If Python or LaTeX (such as MacTeX) is already there and passes the test,
# setup uses it and does not install a second copy.
#
# Does not use sudo, change the system PATH, or write to ~/Library.
# Temporary files go in runtime/tmp.
#
# SeraTex.command runs this script the first time, and again if it did not
# finish. To run it by hand: ./SeraTex.command --setup [options]
#
#   --portable      always install portable copies, even if the Mac has its own
#   --unattended    do not wait for a key after a failure or a warning
#   --mirror URL    use one particular TeX Live mirror (its tlnet folder)
#
# Written for bash 3.2, which ships with macOS (no features of bash 4 or later).

set -u


# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT_DIR="$(dirname "$SCRIPT_DIR")"
RUNTIME_DIR="$ROOT_DIR/runtime"
PYTHON_DIR="$RUNTIME_DIR/python-mac"
PYTHON_EXE="$PYTHON_DIR/bin/python3"
TEXLIVE_DIR="$RUNTIME_DIR/texlive-mac"
TEXLIVE_READY_MARKER="$TEXLIVE_DIR/seratex-ready.txt"

# The name written by setup up to version 1.1.0.
OLD_TEXLIVE_READY_MARKER="$TEXLIVE_DIR/seratex-siap.txt"

TEMP_DIR="$RUNTIME_DIR/tmp"
LOG_FILE="$RUNTIME_DIR/setup-mac.log"

# The Python on this Mac that setup chose; read by SeraTex.command.
PYTHON_PATH_FILE="$RUNTIME_DIR/python-path-mac.txt"

# Written once everything is ready. Without it, SeraTex.command runs setup again.
SETUP_DONE_FILE="$RUNTIME_DIR/setup-done-mac.txt"

PYTHON_SERIES="3.12"
MINIMUM_FREE_GB=4

TEXLIVE_MIRRORS=(
    "https://mirror.unpad.ac.id/ctan/systems/texlive/tlnet"
    "https://mirror.aarnet.edu.au/pub/CTAN/systems/texlive/tlnet"
    "https://ftp.jaist.ac.jp/pub/CTAN/systems/texlive/tlnet"
    "https://mirror.ctan.org/systems/texlive/tlnet"
    "https://mirrors.mit.edu/CTAN/systems/texlive/tlnet"
)

# The same as in the Windows version (app/setup.ps1).
TEXLIVE_COLLECTIONS=(
    "collection-basic"
    "collection-latex"
    "collection-latexrecommended"
    "collection-latexextra"
    "collection-fontsrecommended"
    "collection-mathscience"
    "collection-pictures"
    "collection-plaingeneric"
    "collection-bibtexextra"
    "collection-binextra"
    "collection-publishers"
    "collection-xetex"
    "collection-luatex"
    "collection-langenglish"
    "collection-langother"
)

# Files that must be there for the SeraTex templates and toolbar to work with
# the LaTeX already on this Mac.
REQUIRED_TEX_FILES=(
    "amsmath.sty"
    "graphicx.sty"
    "hyperref.sty"
    "lmodern.sty"
    "booktabs.sty"
    "tikz.sty"
    "csquotes.sty"
    "biblatex.sty"
    "indonesian.ldf"
)

UNATTENDED=0
PORTABLE=0
USES_SYSTEM_PYTHON=0
USES_SYSTEM_LATEX=0
MIRROR=""
SELECTED_MIRROR=""
TEXLIVE_BIN=""
CACHES_READY=1

while [ $# -gt 0 ]; do
    case "$1" in
        --unattended)
            UNATTENDED=1
            ;;
        --portable)
            PORTABLE=1
            ;;
        --mirror)
            MIRROR="${2:-}"
            shift
            ;;
    esac

    shift
done


# ---------------------------------------------------------------------------
# Messages
# ---------------------------------------------------------------------------

write_step() {
    printf '\n\033[36m==> %s\033[0m\n' "$1"
    printf '==> %s\n' "$1" >> "$LOG_FILE"
}

write_info() {
    printf '    %s\n' "$1"
    printf '    %s\n' "$1" >> "$LOG_FILE"
}

write_good() {
    printf '    \033[32m[OK] %s\033[0m\n' "$1"
    printf '    [OK] %s\n' "$1" >> "$LOG_FILE"
}

write_warn() {
    printf '    \033[33m[!] %s\033[0m\n' "$1"
    printf '    [!] %s\n' "$1" >> "$LOG_FILE"
}

wait_for_enter() {
    if [ "$UNATTENDED" -eq 0 ]; then
        read -r -p "$1" _
    fi
}

stop_setup() {
    printf '\n\033[31m[FAILED] %s\033[0m\n' "$1"
    echo "The full log is in: $LOG_FILE"
    printf '[FAILED] %s\n' "$1" >> "$LOG_FILE"

    # Hold the window so there is time to read the error.
    wait_for_enter "Press Enter to close this window."
    exit 1
}

download() {
    local url="$1"
    local destination="$2"

    write_info "Downloading $url"

    if ! curl -L --fail --retry 3 --retry-delay 3 --progress-bar -o "$destination" "$url"; then
        stop_setup "Download failed: $url"
    fi
}


# ---------------------------------------------------------------------------
# First checks
# ---------------------------------------------------------------------------

check_location() {
    write_step "Checking the SeraTex folder location"
    write_info "Location: $ROOT_DIR"

    if [ "$(uname -s)" != "Darwin" ]; then
        stop_setup "This script is for macOS only. On Windows, open SeraTex.bat."
    fi

    # TeX Live and some LaTeX programs have trouble with spaces, special
    # characters, and non-ASCII letters in paths. This also refuses iCloud
    # folders (which contain spaces and ~), and those are best avoided anyway.
    if printf '%s' "$ROOT_DIR" | LC_ALL=C grep -q '[^A-Za-z0-9/._-]'; then
        stop_setup "The folder path contains spaces or special characters. Move the SeraTex folder to a simple path, such as ~/SeraTex, then open SeraTex again."
    fi

    write_good "This location can be used."
}

check_free_space() {
    # Only the portable TeX Live needs a lot of space.
    local free_kb
    local free_gb
    free_kb="$(df -Pk "$ROOT_DIR" | awk 'NR == 2 { print $4 }')"
    free_gb=$((free_kb / 1024 / 1024))
    write_info "Free space: $free_gb GB"

    if [ "$free_gb" -lt "$MINIMUM_FREE_GB" ]; then
        stop_setup "Less than $MINIMUM_FREE_GB GB of free space. Free up some space, then open SeraTex again."
    fi
}


# ---------------------------------------------------------------------------
# Python and LaTeX already on this Mac
# ---------------------------------------------------------------------------

find_system_python() {
    local candidate
    local code
    code="import sys, http.server, json, zipfile, subprocess; sys.exit(0 if sys.version_info >= (3, 8) else 1)"

    candidate="$(command -v python3)"

    if [ -z "$candidate" ]; then
        return
    fi

    # /usr/bin/python3 is only a link to the Command Line Tools. Without
    # those tools, running it opens Apple's installation dialog.
    if [ "$candidate" = "/usr/bin/python3" ] && ! xcode-select -p > /dev/null 2>&1; then
        return
    fi

    if "$candidate" -c "$code" > /dev/null 2>&1; then
        echo "$candidate"
    fi
}

test_system_latex() {
    # A real compile with the LaTeX already on this Mac.
    local test_dir="$TEMP_DIR/system-latex"
    local compiled=1
    mkdir -p "$test_dir"

    cat > "$test_dir/test.tex" << 'DOCUMENT'
\documentclass{article}
\usepackage{amsmath}
\usepackage{graphicx}
\begin{document}
SeraTex test: \(E = mc^2\).
\end{document}
DOCUMENT

    if (cd "$test_dir" && latexmk -pdf -interaction=nonstopmode -halt-on-error test.tex >> "$LOG_FILE" 2>&1) \
        && [ -f "$test_dir/test.pdf" ]; then
        compiled=0
    fi

    rm -rf "$test_dir"
    return "$compiled"
}

use_system_latex() {
    # Succeeds (0) if the LaTeX already on this Mac is ready to use.
    local program
    local file
    local missing=""

    # A Terminal opened before MacTeX was installed does not know its folder yet.
    if [ -d "/Library/TeX/texbin" ]; then
        export PATH="$PATH:/Library/TeX/texbin"
    fi

    if ! command -v pdflatex > /dev/null 2>&1; then
        write_info "No LaTeX found on this Mac."
        return 1
    fi

    write_info "Found LaTeX: $(command -v pdflatex)"

    if ! command -v latexmk > /dev/null 2>&1; then
        write_warn "It does not include latexmk, which SeraTex needs."
        return 1
    fi

    for file in "${REQUIRED_TEX_FILES[@]}"; do
        if [ -z "$(kpsewhich "$file" 2> /dev/null)" ]; then
            missing="$missing $file"
        fi
    done

    if [ -n "$missing" ]; then
        write_warn "It is missing packages SeraTex needs:$missing"
        return 1
    fi

    write_info "Testing it with a short document"

    if ! test_system_latex; then
        write_warn "The test document did not compile. See $LOG_FILE"
        return 1
    fi

    for program in xelatex lualatex biber synctex; do
        if ! command -v "$program" > /dev/null 2>&1; then
            write_warn "$program is not available, so the feature that uses it will not work."
        fi
    done

    return 0
}


# ---------------------------------------------------------------------------
# Python
# ---------------------------------------------------------------------------

install_python() {
    write_step "Preparing Python"

    if [ -x "$PYTHON_EXE" ] && "$PYTHON_EXE" -c "import http.server" > /dev/null 2>&1; then
        write_good "Portable Python is already installed, skipped."
        return
    fi

    if [ "$PORTABLE" -eq 0 ]; then
        local system_python
        system_python="$(find_system_python)"

        if [ -n "$system_python" ]; then
            printf '%s' "$system_python" > "$PYTHON_PATH_FILE"
            USES_SYSTEM_PYTHON=1
            write_good "Using the Python already on this Mac: $system_python"
            return
        fi

        write_info "No Python 3.8 or newer found on this Mac."
    fi

    write_info "Installing portable Python $PYTHON_SERIES"

    local arch

    case "$(uname -m)" in
        arm64)
            arch="aarch64"
            ;;
        x86_64)
            arch="x86_64"
            ;;
        *)
            stop_setup "Unknown Mac processor type: $(uname -m)"
            ;;
    esac

    # python-build-standalone provides a Python that can be moved around
    # without installing it in the system. The file name of the latest release
    # comes from the GitHub API, so this script does not depend on one release
    # date. The "+" in the file name is written as "%2B" in the download address.
    local release_json="$TEMP_DIR/python-release.json"
    local api_url="https://api.github.com/repos/astral-sh/python-build-standalone/releases/latest"
    download "$api_url" "$release_json"

    local series_pattern
    local file_pattern
    local python_url
    series_pattern="$(printf '%s' "$PYTHON_SERIES" | sed 's/\./\\./g')"
    file_pattern="cpython-${series_pattern}\.[0-9]+(\+|%2B)[0-9]+-${arch}-apple-darwin-install_only\.tar\.gz"
    python_url="$(grep -oE 'https://[^"]+' "$release_json" | grep -E "/${file_pattern}$" | head -n 1)"

    if [ -z "$python_url" ]; then
        stop_setup "Python $PYTHON_SERIES for Mac ($arch) was not found in the latest python-build-standalone release."
    fi

    local archive="$TEMP_DIR/python-mac.tar.gz"
    local extract_dir="$TEMP_DIR/python-extract"
    download "$python_url" "$archive"

    rm -rf "$extract_dir"
    mkdir -p "$extract_dir"

    if ! tar -xzf "$archive" -C "$extract_dir"; then
        stop_setup "The Python archive could not be opened."
    fi

    rm -rf "$PYTHON_DIR"
    mv "$extract_dir/python" "$PYTHON_DIR"
    rm -rf "$extract_dir" "$archive" "$release_json"

    local check
    check="$("$PYTHON_EXE" -c "import http.server, json, zipfile, subprocess; print('ready')" 2> /dev/null)"

    if [ "$check" != "ready" ]; then
        stop_setup "Portable Python was installed but does not run."
    fi

    write_good "Portable Python is ready."
}


# ---------------------------------------------------------------------------
# Portable TeX Live
# ---------------------------------------------------------------------------

select_mirror() {
    write_step "Looking for a reachable TeX Live mirror"

    local candidates=("${TEXLIVE_MIRRORS[@]}")

    if [ -n "$MIRROR" ]; then
        candidates=("${MIRROR%/}")
    fi

    local candidate
    local code

    for candidate in "${candidates[@]}"; do
        code="$(curl -s -L -o /dev/null --max-time 20 -w '%{http_code}' "$candidate/tlpkg/texlive.tlpdb.sha512")"

        if [ "$code" = "200" ]; then
            write_good "Using mirror: $candidate"
            SELECTED_MIRROR="$candidate"
            return
        fi

        write_warn "Mirror not available ($code): $candidate"
    done

    stop_setup "No TeX Live mirror could be reached. Check your internet connection, then open SeraTex again."
}

write_profile() {
    local profile_path="$1"
    local platform="$2"
    local collection

    {
        echo "# Portable TeX Live installation profile for SeraTex (macOS)"
        echo "selected_scheme scheme-custom"
        echo "TEXDIR $TEXLIVE_DIR"
        echo "TEXMFLOCAL $TEXLIVE_DIR/texmf-local"
        echo "TEXMFSYSCONFIG $TEXLIVE_DIR/texmf-config"
        echo "TEXMFSYSVAR $TEXLIVE_DIR/texmf-var"
        echo "TEXMFCONFIG \$TEXMFSYSCONFIG"
        echo "TEXMFVAR \$TEXMFSYSVAR"
        echo "TEXMFHOME \$TEXMFLOCAL"
        echo "binary_$platform 1"

        for collection in "${TEXLIVE_COLLECTIONS[@]}"; do
            echo "$collection 1"
        done

        echo "instopt_adjustpath 0"
        echo "instopt_adjustrepo 1"
        echo "instopt_letter 0"
        echo "instopt_portable 1"
        echo "instopt_write18_restricted 1"
        echo "tlpdbopt_autobackup 0"
        echo "tlpdbopt_create_formats 1"
        echo "tlpdbopt_desktop_integration 0"
        echo "tlpdbopt_file_assocs 0"
        echo "tlpdbopt_generate_updmap 0"
        echo "tlpdbopt_install_docfiles 0"
        echo "tlpdbopt_install_srcfiles 0"
        echo "tlpdbopt_post_code 1"
    } > "$profile_path"
}

find_texlive_bin() {
    # The program folder for Macs in TeX Live: universal-darwin (or
    # x86_64-darwinlegacy on older Macs).
    local candidate

    for candidate in "$TEXLIVE_DIR"/bin/*darwin*; do
        if [ -d "$candidate" ]; then
            echo "$candidate"
            return
        fi
    done
}

install_texlive() {
    write_step "Preparing LaTeX"

    if [ -f "$TEXLIVE_READY_MARKER" ] || [ -f "$OLD_TEXLIVE_READY_MARKER" ]; then
        write_good "Portable TeX Live is already installed, skipped."
        return
    fi

    if [ "$PORTABLE" -eq 0 ]; then
        if use_system_latex; then
            USES_SYSTEM_LATEX=1
            write_good "Using the LaTeX already on this Mac: $(pdflatex --version | head -n 1)"
            return
        fi

        write_info "Installing a portable TeX Live instead."
    fi

    check_free_space

    if [ -d "$TEXLIVE_DIR" ]; then
        write_warn "Found an unfinished installation. Removing it and starting over."
        rm -rf "$TEXLIVE_DIR"
    fi

    if ! command -v perl > /dev/null 2>&1; then
        stop_setup "Perl was not found on this Mac, but the TeX Live installer needs it."
    fi

    select_mirror

    local archive="$TEMP_DIR/install-tl-unx.tar.gz"
    local installer_dir="$TEMP_DIR/install-tl"
    download "$SELECTED_MIRROR/install-tl-unx.tar.gz" "$archive"

    rm -rf "$installer_dir"
    mkdir -p "$installer_dir"

    if ! tar -xzf "$archive" -C "$installer_dir" --strip-components=1; then
        stop_setup "The TeX Live installer could not be opened."
    fi

    local installer="$installer_dir/install-tl"

    if [ ! -f "$installer" ]; then
        stop_setup "install-tl was not found in the installer."
    fi

    local platform
    platform="$(perl "$installer" --print-platform 2> /dev/null)"

    if [ -z "$platform" ]; then
        stop_setup "The TeX Live installer does not recognize this type of Mac."
    fi

    write_info "TeX Live platform: $platform"

    local profile="$TEMP_DIR/seratex.profile"
    write_profile "$profile" "$platform"

    write_info "Downloading and installing TeX Live packages (about 1.3 GB)."
    write_info "This can take 15-60 minutes, depending on your internet connection."
    write_info "Keep this window open."
    echo

    perl "$installer" -profile "$profile" -repository "$SELECTED_MIRROR" 2>&1 | tee -a "$LOG_FILE"

    local pdflatex="$TEXLIVE_DIR/bin/$platform/pdflatex"
    local version=""

    if [ -x "$pdflatex" ]; then
        version="$("$pdflatex" --version 2> /dev/null | head -n 1)"
    fi

    case "$version" in
        *pdfTeX*)
            ;;
        *)
            stop_setup "TeX Live was not installed completely. Open SeraTex again to retry."
            ;;
    esac

    # This marker tells SeraTex that the portable TeX Live is ready to use.
    echo "Portable TeX Live is ready: $version" > "$TEXLIVE_READY_MARKER"
    write_good "TeX Live installed: $version"
}

install_extra_packages() {
    write_step "Checking additional tools"

    local item
    local program
    local package

    for item in "latexmk:latexmk" "synctex:synctex" "biber:biber"; do
        program="${item%%:*}"
        package="${item##*:}"

        if [ -x "$TEXLIVE_BIN/$program" ]; then
            write_good "$program is available."
            continue
        fi

        write_info "Installing package $package"
        "$TEXLIVE_BIN/tlmgr" install "$package" 2>&1 | tee -a "$LOG_FILE"

        if [ -x "$TEXLIVE_BIN/$program" ]; then
            write_good "$program is available."
        else
            write_warn "$program is not available. Features that use it may not work."
        fi
    done
}

initialize_caches() {
    write_step "Preparing font caches (once only, 1-5 minutes)"

    local warmup_dir="$TEMP_DIR/warmup"
    mkdir -p "$warmup_dir"

    cat > "$warmup_dir/test.tex" << 'DOCUMENT'
\documentclass{article}
\usepackage{iftex}
\ifPDFTeX
  \usepackage[T1]{fontenc}
\else
  \usepackage{fontspec}
\fi
\usepackage{amsmath}
\usepackage[english]{babel}
\begin{document}
SeraTex test: \(E = mc^2\).
\end{document}
DOCUMENT

    local engine

    for engine in -pdf -xelatex -lualatex; do
        write_info "Testing $engine"

        if (cd "$warmup_dir" && latexmk "$engine" -interaction=nonstopmode -halt-on-error test.tex >> "$LOG_FILE" 2>&1) \
            && [ -f "$warmup_dir/test.pdf" ]; then
            write_good "$engine compiled successfully."
        else
            write_warn "$engine failed to compile. See $LOG_FILE"
            CACHES_READY=0
        fi

        (cd "$warmup_dir" && latexmk -C test.tex > /dev/null 2>&1)
    done

    # The first time it runs, biber unpacks itself into a par-* folder in TMPDIR.
    write_info "Preparing biber (bibliographies)"

    if biber --version >> "$LOG_FILE" 2>&1; then
        write_good "Biber is ready."
    else
        write_warn "Biber failed to run. See $LOG_FILE"
    fi

    rm -rf "$warmup_dir"
}

clear_temp_files() {
    write_step "Removing temporary files"

    # The par-* folders are the biber cache and are kept on purpose.
    find "$TEMP_DIR" -mindepth 1 -maxdepth 1 ! -name 'par-*' -exec rm -rf {} +

    write_good "Done."
}


# ---------------------------------------------------------------------------
# Main steps
# ---------------------------------------------------------------------------

mkdir -p "$RUNTIME_DIR" "$TEMP_DIR"

# Every program started from here uses SeraTex's own temporary folder, not
# /var/folders.
export TMPDIR="$TEMP_DIR"

echo "" >> "$LOG_FILE"
echo "===== SeraTex Setup (macOS): $(date '+%Y-%m-%d %H:%M:%S') =====" >> "$LOG_FILE"

printf '\033[36m=============================================\033[0m\n'
printf '\033[36m  SeraTex Setup - local LaTeX editor (macOS)\033[0m\n'
printf '\033[36m  The Mac version is still experimental.\033[0m\n'
printf '\033[36m=============================================\033[0m\n'

check_location
install_python
install_texlive

if [ "$USES_SYSTEM_LATEX" -eq 0 ]; then
    TEXLIVE_BIN="$(find_texlive_bin)"

    if [ -z "$TEXLIVE_BIN" ]; then
        stop_setup "The TeX Live program folder for Mac was not found in $TEXLIVE_DIR/bin."
    fi

    export PATH="$TEXLIVE_BIN:$PATH"

    install_extra_packages
    initialize_caches
fi

clear_temp_files

echo
printf '\033[32m=============================================\033[0m\n'
printf '\033[32m  Setup finished.\033[0m\n'
printf '\033[32m=============================================\033[0m\n'

echo "Setup finished: $(date '+%Y-%m-%d %H:%M:%S')" > "$SETUP_DONE_FILE"

# Leave time to read a warning. If everything went well, SeraTex.command opens
# SeraTex in this same window right away.
if [ "$CACHES_READY" -eq 0 ]; then
    write_warn "A test document failed to compile. SeraTex can still be opened, but check $LOG_FILE"
    wait_for_enter "Press Enter to open SeraTex."
fi

exit 0
