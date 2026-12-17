"""
Lokasi folder dan persiapan lingkungan.

Semua data SeraTex berada di dalam satu folder:

    SeraTex/
        app/        kode aplikasi (server dan tampilan)
        projects/   proyek LaTeX milik pengguna
        runtime/    Python dan TeX Live portabel hasil setup

Bila folder SeraTex berada di path yang tidak cocok untuk TeX Live (misal
ada spasi), setup Windows menaruh TeX Live di C:/ProgramData/SeraTex.

Windows memakai runtime/python dan runtime/texlive; macOS memakai
runtime/python-mac dan runtime/texlive-mac, sehingga satu folder bisa
berisi keduanya tanpa saling menimpa.
"""

import os
import shutil
import subprocess


IS_WINDOWS = os.name == "nt"

APP_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROOT_DIR = os.path.dirname(APP_DIR)

STATIC_DIR = os.path.join(APP_DIR, "static")
TEMPLATES_DIR = os.path.join(APP_DIR, "templates")

PROJECTS_DIR = os.path.join(ROOT_DIR, "projects")
PROJECT_TRASH_NAME = ".trash"
PROJECT_TRASH_DIR = os.path.join(PROJECTS_DIR, PROJECT_TRASH_NAME)

RUNTIME_DIR = os.path.join(ROOT_DIR, "runtime")
TEMP_DIR = os.path.join(RUNTIME_DIR, "tmp")

# Sama dengan $SharedDir di setup/setup.ps1.
SHARED_DIR = os.path.join(os.environ.get("ProgramData", "C:\\ProgramData"), "SeraTex")

# Ditulis setup setelah TeX Live selesai terpasang dan lolos uji.
# Tanpa penanda ini, instalasi yang terputus di tengah jalan tidak dipakai.
TEXLIVE_MARKER_NAME = "seratex-ready.txt"

# The name written by setup up to version 1.1.0.
OLD_TEXLIVE_MARKER_NAME = "seratex-siap.txt"


def set_projects_dir(path):
    """Uses another projects folder until SeraTex is closed."""
    global PROJECTS_DIR
    global PROJECT_TRASH_DIR

    PROJECTS_DIR = path
    PROJECT_TRASH_DIR = os.path.join(path, PROJECT_TRASH_NAME)


def _has_ready_marker(texlive_dir):
    for name in (TEXLIVE_MARKER_NAME, OLD_TEXLIVE_MARKER_NAME):
        if os.path.isfile(os.path.join(texlive_dir, name)):
            return True

    return False


def _texlive_dir():
    """Folder TeX Live portabel: di dalam folder SeraTex, atau folder bersama."""
    if not IS_WINDOWS:
        return os.path.join(RUNTIME_DIR, "texlive-mac")

    local_dir = os.path.join(RUNTIME_DIR, "texlive")
    shared_dir = os.path.join(SHARED_DIR, "texlive")

    for candidate in (local_dir, shared_dir):
        if _has_ready_marker(candidate):
            return candidate

    return local_dir


TEXLIVE_DIR = _texlive_dir()


def _texlive_bin_dir():
    """Folder program TeX Live untuk sistem operasi yang sedang dipakai."""
    bin_root = os.path.join(TEXLIVE_DIR, "bin")

    if IS_WINDOWS:
        return os.path.join(bin_root, "windows")

    # Di macOS namanya universal-darwin (atau x86_64-darwinlegacy untuk Mac
    # lama); dicari agar tidak bergantung pada satu nama.
    if os.path.isdir(bin_root):
        for name in sorted(os.listdir(bin_root)):
            if "darwin" in name:
                return os.path.join(bin_root, name)

    return os.path.join(bin_root, "universal-darwin")


TEXLIVE_BIN_DIR = _texlive_bin_dir()

HOST = "127.0.0.1"
DEFAULT_PORT = 8765
PORT_ATTEMPTS = 20

# Server kedua yang hanya terbuka selama ada proyek yang dibagikan lewat
# jaringan lokal (lihat sharing.py).
SHARE_HOST = "0.0.0.0"
SHARE_PORT = 8790
DISCOVERY_PORT = 8790

COMPILE_TIMEOUT_SECONDS = 240
MAX_UPLOAD_BYTES = 200 * 1024 * 1024

# Hasil deteksi mesin LaTeX disimpan agar tidak dihitung ulang tiap request.
_engine_info = None


def prepare_environment():
    """Menyiapkan folder kerja dan variabel lingkungan untuk proses anak."""
    os.makedirs(PROJECTS_DIR, exist_ok=True)
    os.makedirs(TEMP_DIR, exist_ok=True)

    # TeX Live portabel didahulukan agar tidak tertukar dengan MiKTeX
    # atau TeX Live lain yang mungkin sudah terpasang di laptop.
    if _has_ready_marker(TEXLIVE_DIR):
        current_path = os.environ.get("PATH", "")
        os.environ["PATH"] = TEXLIVE_BIN_DIR + os.pathsep + current_path

    # Berkas sementara LaTeX dan Python disimpan di runtime/tmp, bukan di
    # C:\Users\...\AppData\Local\Temp (Windows) atau /var/folders (macOS).
    os.environ["TEMP"] = TEMP_DIR
    os.environ["TMP"] = TEMP_DIR

    if not IS_WINDOWS:
        os.environ["TMPDIR"] = TEMP_DIR


def find_program(name):
    """Mencari program di PATH yang sudah disiapkan. Mengembalikan None bila tidak ada."""
    return shutil.which(name)


def _first_output_line(command):
    try:
        completed = subprocess.run(
            command,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=30,
        )
    except (OSError, subprocess.SubprocessError):
        return ""

    for line in completed.stdout.splitlines():
        if line.strip():
            return line.strip()

    return ""


def detect_engine(refresh=False):
    """
    Mendeteksi distribusi LaTeX yang akan dipakai.

    Mengembalikan dict berisi: available, source, version, latexmk, synctex.
    """
    global _engine_info

    if _engine_info is not None and not refresh:
        return _engine_info

    pdflatex = find_program("pdflatex")
    latexmk = find_program("latexmk")
    synctex = find_program("synctex")

    if pdflatex is None:
        _engine_info = {
            "available": False,
            "source": "",
            "version": "",
            "latexmk": latexmk is not None,
            "synctex": synctex is not None,
        }
        return _engine_info

    pdflatex_dir = os.path.normcase(os.path.dirname(pdflatex))
    portable_dir = os.path.normcase(TEXLIVE_BIN_DIR)

    if pdflatex_dir == portable_dir:
        source = "Portable TeX Live"
    else:
        source = "System LaTeX"

    _engine_info = {
        "available": latexmk is not None,
        "source": source,
        "version": _first_output_line([pdflatex, "--version"]),
        "latexmk": latexmk is not None,
        "synctex": synctex is not None,
    }
    return _engine_info
