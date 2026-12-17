"""
Folder locations and preparing the environment.

Everything SeraTex stores is in one folder:

    SeraTex/
        app/        the application (server and interface)
        projects/   the user's LaTeX projects
        runtime/    portable Python and TeX Live installed by setup

If the path of the SeraTex folder does not suit TeX Live (for example
because it has spaces), setup on Windows puts TeX Live in
C:/ProgramData/SeraTex.

Windows uses runtime/python and runtime/texlive; macOS uses
runtime/python-mac and runtime/texlive-mac, so one folder can hold both
without one overwriting the other.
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

# The same as $SharedDir in app/setup.ps1.
SHARED_DIR = os.path.join(os.environ.get("ProgramData", "C:\\ProgramData"), "SeraTex")

# Written by setup once TeX Live is installed and has passed its test.
# Without this marker, an interrupted installation is not used.
TEXLIVE_MARKER_NAME = "seratex-ready.txt"

# The name written by setup up to version 1.1.0.
OLD_TEXLIVE_MARKER_NAME = "seratex-siap.txt"

# Written at the end of setup. Without it, SeraTex.bat (Windows) or
# SeraTex.command (macOS) runs setup again.
SETUP_DONE_NAME = "setup-done.txt" if IS_WINDOWS else "setup-done-mac.txt"
SETUP_DONE_FILE = os.path.join(RUNTIME_DIR, SETUP_DONE_NAME)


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
    """The portable TeX Live folder: inside the SeraTex folder, or the shared one."""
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
    """The TeX Live program folder for this operating system."""
    bin_root = os.path.join(TEXLIVE_DIR, "bin")

    if IS_WINDOWS:
        return os.path.join(bin_root, "windows")

    # On macOS the name is universal-darwin (or x86_64-darwinlegacy on older
    # Macs), so it is looked up instead of relying on one name.
    if os.path.isdir(bin_root):
        for name in sorted(os.listdir(bin_root)):
            if "darwin" in name:
                return os.path.join(bin_root, name)

    return os.path.join(bin_root, "universal-darwin")


TEXLIVE_BIN_DIR = _texlive_bin_dir()

HOST = "127.0.0.1"
DEFAULT_PORT = 8765
PORT_ATTEMPTS = 20

# The second server, open only while a project is shared over the local
# network (see sharing.py).
SHARE_HOST = "0.0.0.0"
SHARE_PORT = 8790
DISCOVERY_PORT = 8790

COMPILE_TIMEOUT_SECONDS = 240
MAX_UPLOAD_BYTES = 200 * 1024 * 1024

# The detected LaTeX engine is kept, so it is not looked up on every request.
_engine_info = None


def prepare_environment():
    """Prepares the working folders and the environment of child processes."""
    os.makedirs(PROJECTS_DIR, exist_ok=True)
    os.makedirs(TEMP_DIR, exist_ok=True)

    # The portable TeX Live comes first, so that MiKTeX or another TeX Live
    # on this computer is not used by accident.
    if _has_ready_marker(TEXLIVE_DIR):
        current_path = os.environ.get("PATH", "")
        os.environ["PATH"] = TEXLIVE_BIN_DIR + os.pathsep + current_path

    # Temporary files of LaTeX and Python go in runtime/tmp, not in
    # C:\Users\...\AppData\Local\Temp (Windows) or /var/folders (macOS).
    os.environ["TEMP"] = TEMP_DIR
    os.environ["TMP"] = TEMP_DIR

    if not IS_WINDOWS:
        os.environ["TMPDIR"] = TEMP_DIR


def request_setup():
    """Makes setup run the next time SeraTex is opened."""
    try:
        os.remove(SETUP_DONE_FILE)
    except OSError:
        pass


def find_program(name):
    """Finds a program in the prepared PATH. Returns None if it is not there."""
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
    Detects the LaTeX distribution that will be used.

    Returns a dict with: available, source, version, latexmk, synctex.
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
