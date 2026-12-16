"""
Kompilasi proyek LaTeX dengan latexmk.

latexmk menjalankan pdfLaTeX/XeLaTeX/LuaLaTeX, biber/BibTeX, dan
kompilasi ulang sebanyak yang dibutuhkan agar rujukan dan daftar isi benar.
Hasilnya disimpan di .seratex/build agar folder proyek tetap bersih.
"""

import os
import signal
import subprocess
import threading
import time

from . import config
from . import latex_log
from . import projects
from .errors import ApiError


ENGINE_FLAGS = {
    "pdflatex": "-pdf",
    "xelatex": "-xelatex",
    "lualatex": "-lualatex",
}

# Satu kunci per proyek agar dua kompilasi tidak berjalan bersamaan.
_locks = {}
_locks_guard = threading.Lock()


def _project_lock(project_id):
    with _locks_guard:
        if project_id not in _locks:
            _locks[project_id] = threading.Lock()

        return _locks[project_id]


def output_paths(project_dir, settings):
    """Path PDF, log, dan synctex hasil kompilasi untuk berkas utama proyek."""
    build = projects.build_dir(project_dir)
    stem = os.path.splitext(os.path.basename(settings["main"]))[0]

    return {
        "pdf": os.path.join(build, stem + ".pdf"),
        "log": os.path.join(build, stem + ".log"),
        "blg": os.path.join(build, stem + ".blg"),
        "build": build,
        "stem": stem,
    }


def _kill_process_tree(process):
    """Menghentikan latexmk beserta proses anaknya (pdflatex, biber, dll.)."""
    if os.name == "nt":
        subprocess.run(
            ["taskkill", "/F", "/T", "/PID", str(process.pid)],
            capture_output=True,
        )
    else:
        # latexmk dijalankan sebagai pemimpin grup proses (start_new_session),
        # jadi seluruh grup bisa dihentikan sekaligus.
        try:
            os.killpg(process.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass


def _read_text(path):
    if not os.path.isfile(path):
        return ""

    with open(path, "rb") as log_file:
        raw = log_file.read()

    return raw.decode("utf-8", errors="replace")


def _build_command(latexmk, settings, build_relative):
    command = [
        latexmk,
        ENGINE_FLAGS[settings["engine"]],
        "-synctex=1",
        "-interaction=nonstopmode",
        "-file-line-error",
        "-f",
        "-outdir=" + build_relative,
    ]

    if settings.get("shell_escape"):
        command.append("-shell-escape")

    if settings.get("ignore_latexmkrc"):
        command.insert(1, "-norc")

    command.append(settings["main"])
    return command


def _refuse_planted_programs(project_dir):
    """Penjelasannya ada di projects.PROGRAM_EXTENSIONS."""
    for name in os.listdir(project_dir):
        if projects.is_program_file(name):
            raise ApiError(
                400,
                f"The project folder contains a program file ('{name}') that LaTeX could run "
                "by mistake. Delete it, then compile again.",
            )


def compile_project(project_id):
    project_dir = projects.get_project_dir(project_id)
    settings = projects.load_settings(project_dir)
    engine_info = config.detect_engine()

    if not engine_info["available"]:
        raise ApiError(
            503,
            "No LaTeX engine is installed. Close SeraTex, then run SETUP.",
        )

    main_path = os.path.join(project_dir, settings["main"])

    if not os.path.isfile(main_path):
        raise ApiError(400, f"Main file '{settings['main']}' not found. Choose another one in Settings.")

    _refuse_planted_programs(project_dir)

    latexmk = config.find_program("latexmk")
    paths = output_paths(project_dir, settings)
    build_relative = projects.INTERNAL_DIR_NAME + "/" + projects.BUILD_DIR_NAME
    command = _build_command(latexmk, settings, build_relative)

    lock = _project_lock(project_id)

    with lock:
        started_at = time.time()
        timed_out = False

        process = subprocess.Popen(
            command,
            cwd=project_dir,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            start_new_session=not config.IS_WINDOWS,
        )

        try:
            raw_output, _ = process.communicate(timeout=config.COMPILE_TIMEOUT_SECONDS)
        except subprocess.TimeoutExpired:
            timed_out = True
            _kill_process_tree(process)
            raw_output, _ = process.communicate()

        duration_ms = int((time.time() - started_at) * 1000)

    output_text = raw_output.decode("utf-8", errors="replace")
    log_text = _read_text(paths["log"])
    entries = latex_log.parse_log(log_text, project_dir, settings["main"])

    blg_text = _read_text(paths["blg"])

    if blg_text:
        entries.extend(latex_log.parse_bibliography_log(blg_text, project_dir, paths["stem"] + ".blg"))

    if timed_out:
        entries.insert(0, {
            "level": "error",
            "file": None,
            "line": None,
            "message": f"Compilation was stopped after exceeding {config.COMPILE_TIMEOUT_SECONDS} seconds.",
            "hint": "There may be an endless loop, such as a file that uses \\input on itself.",
            "context": "",
        })

    counts = {"error": 0, "warning": 0, "typesetting": 0}

    for entry in entries:
        counts[entry["level"]] = counts.get(entry["level"], 0) + 1

    pdf_exists = os.path.isfile(paths["pdf"])
    pdf_version = int(os.path.getmtime(paths["pdf"]) * 1000) if pdf_exists else 0

    if not pdf_exists:
        status = "failed"
    elif counts["error"] > 0:
        status = "errors"
    else:
        status = "success"

    # Bila log tidak ada sama sekali, tampilkan keluaran latexmk sebagai gantinya.
    if not log_text and not entries:
        entries.append({
            "level": "error",
            "file": None,
            "line": None,
            "message": "latexmk did not produce a log. See the raw log for details.",
            "hint": "",
            "context": output_text[-3000:],
        })
        counts["error"] += 1

    return {
        "status": status,
        "pdf": pdf_exists,
        "pdf_version": pdf_version,
        "duration_ms": duration_ms,
        "entries": entries,
        "counts": counts,
        "engine": settings["engine"],
        "output": output_text[-20000:],
    }


def read_raw_log(project_id):
    project_dir = projects.get_project_dir(project_id)
    settings = projects.load_settings(project_dir)
    paths = output_paths(project_dir, settings)
    return _read_text(paths["log"])


def read_pdf(project_id):
    project_dir = projects.get_project_dir(project_id)
    settings = projects.load_settings(project_dir)
    paths = output_paths(project_dir, settings)

    if not os.path.isfile(paths["pdf"]):
        raise ApiError(404, "There is no PDF yet. Compile the project first.")

    with open(paths["pdf"], "rb") as pdf_file:
        return pdf_file.read(), paths["stem"] + ".pdf"
