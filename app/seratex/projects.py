"""
Pengelolaan proyek dan berkas.

Setiap proyek adalah satu folder di dalam projects/. Data internal SeraTex
(pengaturan dan hasil kompilasi) disimpan di subfolder .seratex yang
disembunyikan dari pohon berkas.
"""

import io
import json
import os
import re
import shutil
import time
import zipfile

from . import config
from . import upgrade
from .errors import ApiError


INTERNAL_DIR_NAME = ".seratex"
SETTINGS_FILE_NAME = "settings.json"
BUILD_DIR_NAME = "build"
FILE_TRASH_DIR_NAME = "trash"

# Names used up to version 1.1.0; see upgrade.py.
OLD_SETTINGS_FILE_NAME = "pengaturan.json"
OLD_FILE_TRASH_DIR_NAME = "sampah"

REPLACE_ATTEMPTS = 10
REPLACE_PAUSE_SECONDS = 0.05

ENGINES = ("pdflatex", "xelatex", "lualatex")

TEXT_EXTENSIONS = {
    ".tex", ".bib", ".cls", ".sty", ".bst", ".bbx", ".cbx", ".def", ".cfg",
    ".clo", ".dtx", ".ins", ".ltx", ".txt", ".md", ".csv", ".dat", ".tsv",
    ".lua", ".py", ".m", ".json", ".xml", ".tikz", ".pgf", ".latexmkrc",
}

IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".pdf", ".eps", ".svg", ".gif", ".bmp"}

# Di Windows, latexmk menjalankan pdflatex.exe atau biber.exe yang ada di
# folder proyek, bukan yang asli. Karena itu berkas program ditolak.
PROGRAM_EXTENSIONS = {".exe", ".com", ".bat", ".cmd", ".dll"}

PROJECT_ID_PATTERN = re.compile(r"^[a-z0-9][a-z0-9-]{0,63}$")
FORBIDDEN_NAME_CHARS = re.compile(r'[<>:"|?*\x00-\x1f]')


# ---------------------------------------------------------------------------
# Lokasi dan validasi
# ---------------------------------------------------------------------------

def slugify(name):
    """Mengubah nama proyek menjadi nama folder yang aman, misal 'Laporan M1' -> 'laporan-m1'."""
    lowered = name.strip().lower()
    slug = re.sub(r"[^a-z0-9]+", "-", lowered).strip("-")

    if not slug:
        slug = "project"

    return slug[:48]


def unique_project_id(name):
    base_id = slugify(name)
    candidate = base_id
    counter = 2

    while os.path.exists(os.path.join(config.PROJECTS_DIR, candidate)):
        candidate = f"{base_id}-{counter}"
        counter += 1

    return candidate


def get_project_dir(project_id):
    if not PROJECT_ID_PATTERN.match(project_id or ""):
        raise ApiError(400, "Invalid project name.")

    project_dir = os.path.join(config.PROJECTS_DIR, project_id)

    if not os.path.isdir(project_dir):
        raise ApiError(404, "Project not found.")

    return project_dir


def internal_dir(project_dir):
    path = os.path.join(project_dir, INTERNAL_DIR_NAME)
    os.makedirs(path, exist_ok=True)
    return path


def build_dir(project_dir):
    path = os.path.join(internal_dir(project_dir), BUILD_DIR_NAME)
    os.makedirs(path, exist_ok=True)
    return path


def normalize_relative_path(relative_path):
    """Merapikan path relatif dari browser: garis miring maju, tanpa './' di depan."""
    if relative_path is None:
        raise ApiError(400, "The file path is empty.")

    cleaned = relative_path.replace("\\", "/").strip()

    while cleaned.startswith("./"):
        cleaned = cleaned[2:]

    cleaned = cleaned.strip("/")

    if not cleaned:
        raise ApiError(400, "The file path is empty.")

    return cleaned


def resolve_project_path(project_dir, relative_path):
    """
    Mengubah path relatif menjadi path absolut di dalam proyek.

    Menolak path yang keluar dari folder proyek (misal '../..') dan path
    yang menyentuh folder internal .seratex.
    """
    cleaned = normalize_relative_path(relative_path)
    parts = cleaned.split("/")

    for part in parts:
        if part in ("", ".", ".."):
            raise ApiError(400, "Invalid file path.")

        if FORBIDDEN_NAME_CHARS.search(part):
            raise ApiError(400, f"The name '{part}' contains characters that are not allowed.")

    if parts[0] == INTERNAL_DIR_NAME:
        raise ApiError(400, "The .seratex folder is reserved for SeraTex.")

    absolute_path = os.path.realpath(os.path.join(project_dir, *parts))
    project_root = os.path.realpath(project_dir)

    if os.path.commonpath([absolute_path, project_root]) != project_root:
        raise ApiError(400, "The file path is outside the project.")

    return absolute_path


def to_relative(project_dir, absolute_path):
    relative = os.path.relpath(absolute_path, project_dir)
    return relative.replace("\\", "/")


def is_program_file(path):
    return os.path.splitext(path)[1].lower() in PROGRAM_EXTENSIONS


def refuse_program_file(relative_path):
    if is_program_file(relative_path or ""):
        raise ApiError(400, "Program files (.exe, .bat, .cmd, .com, .dll) cannot be added to a project.")


def is_text_file(path):
    name = os.path.basename(path).lower()
    extension = os.path.splitext(name)[1]

    if name in (".latexmkrc", "latexmkrc", "makefile", "readme"):
        return True

    return extension in TEXT_EXTENSIONS


# ---------------------------------------------------------------------------
# Pengaturan proyek
# ---------------------------------------------------------------------------

def default_settings(name):
    return {
        "name": name,
        "main": "main.tex",
        "engine": "pdflatex",
        "shell_escape": False,
        "ignore_latexmkrc": False,
        "auto_compile": True,
        "created": int(time.time()),
    }


def _find_settings_file(project_dir):
    """The settings file, also when an older version of SeraTex wrote it."""
    folder = internal_dir(project_dir)
    settings_path = os.path.join(folder, SETTINGS_FILE_NAME)

    if os.path.isfile(settings_path):
        return settings_path

    upgrade.rename_inside(folder, OLD_FILE_TRASH_DIR_NAME, FILE_TRASH_DIR_NAME)
    upgrade.rename_inside(folder, OLD_SETTINGS_FILE_NAME, SETTINGS_FILE_NAME)

    # The old file is still there if another program was using it.
    old_settings_path = os.path.join(folder, OLD_SETTINGS_FILE_NAME)

    if os.path.isfile(old_settings_path):
        return old_settings_path

    return settings_path


def load_settings(project_dir):
    settings_path = _find_settings_file(project_dir)
    folder_name = os.path.basename(project_dir)
    settings = default_settings(folder_name)

    if os.path.isfile(settings_path):
        try:
            with open(settings_path, "r", encoding="utf-8") as settings_file:
                stored = json.load(settings_file)
            settings.update(stored)
        except (OSError, ValueError):
            pass

    if settings.get("engine") not in ENGINES:
        settings["engine"] = "pdflatex"

    return settings


def save_settings(project_dir, settings):
    settings_path = os.path.join(internal_dir(project_dir), SETTINGS_FILE_NAME)

    with open(settings_path, "w", encoding="utf-8") as settings_file:
        json.dump(settings, settings_file, ensure_ascii=False, indent=2)


def update_settings(project_dir, changes):
    settings = load_settings(project_dir)
    old_engine = settings["engine"]

    if "name" in changes:
        new_name = str(changes["name"]).strip()

        if not new_name:
            raise ApiError(400, "The project name cannot be empty.")

        settings["name"] = new_name[:120]

    if "main" in changes:
        main_path = resolve_project_path(project_dir, changes["main"])

        if not os.path.isfile(main_path) or not main_path.lower().endswith(".tex"):
            raise ApiError(400, "The main file must be a .tex file in this project.")

        settings["main"] = to_relative(project_dir, main_path)

    if "engine" in changes:
        if changes["engine"] not in ENGINES:
            raise ApiError(400, "Unknown LaTeX engine.")

        settings["engine"] = changes["engine"]

    if "shell_escape" in changes:
        settings["shell_escape"] = bool(changes["shell_escape"])

        # Menyalakan shell-escape berarti isi proyek dipercaya, termasuk
        # latexmkrc yang tadinya diabaikan karena proyek pernah dibagikan.
        if settings["shell_escape"]:
            settings["ignore_latexmkrc"] = False

    if "auto_compile" in changes:
        settings["auto_compile"] = bool(changes["auto_compile"])

    save_settings(project_dir, settings)

    # Hasil kompilasi mesin lama bisa membingungkan latexmk, jadi dibersihkan.
    if settings["engine"] != old_engine:
        clear_build(project_dir)

    return settings


def prepare_for_sharing(project_dir):
    """
    Mematikan hal-hal yang bisa menjalankan perintah di laptop pembagi.

    Tetap mati setelah berbagi selesai, sebab tamu mungkin sudah mengubah
    isi dokumen. Pemilik menyalakannya lagi lewat Project settings.
    """
    settings = load_settings(project_dir)
    check_shared_settings(settings)
    settings["shell_escape"] = False
    settings["ignore_latexmkrc"] = True
    save_settings(project_dir, settings)


def check_shared_settings(changes):
    if changes.get("engine") == "lualatex":
        raise ApiError(
            400,
            "LuaLaTeX cannot be used in a shared project, because Lua code in a document "
            "can change files on the host's computer. Choose XeLaTeX or pdfLaTeX instead.",
        )


def clear_build(project_dir):
    path = os.path.join(project_dir, INTERNAL_DIR_NAME, BUILD_DIR_NAME)

    if os.path.isdir(path):
        shutil.rmtree(path, ignore_errors=True)


# ---------------------------------------------------------------------------
# Daftar proyek dan templat
# ---------------------------------------------------------------------------

def latest_modification(project_dir):
    latest = os.path.getmtime(project_dir)

    for current_dir, dir_names, file_names in os.walk(project_dir):
        if INTERNAL_DIR_NAME in dir_names:
            dir_names.remove(INTERNAL_DIR_NAME)

        for file_name in file_names:
            file_time = os.path.getmtime(os.path.join(current_dir, file_name))
            latest = max(latest, file_time)

    return int(latest)


def list_projects():
    projects = []

    for entry in os.scandir(config.PROJECTS_DIR):
        if not entry.is_dir() or entry.name.startswith("."):
            continue

        if not PROJECT_ID_PATTERN.match(entry.name):
            continue

        settings = load_settings(entry.path)
        projects.append({
            "id": entry.name,
            "name": settings["name"],
            "main": settings["main"],
            "engine": settings["engine"],
            "modified": latest_modification(entry.path),
        })

    projects.sort(key=lambda project: project["modified"], reverse=True)
    return projects


def list_templates():
    templates = []

    if not os.path.isdir(config.TEMPLATES_DIR):
        return templates

    for entry in sorted(os.scandir(config.TEMPLATES_DIR), key=lambda item: item.name):
        info_path = os.path.join(entry.path, "template.json")

        if not entry.is_dir() or not os.path.isfile(info_path):
            continue

        with open(info_path, "r", encoding="utf-8") as info_file:
            info = json.load(info_file)

        info["id"] = entry.name
        templates.append(info)

    templates.sort(key=lambda template: template.get("order", 99))
    return templates


def create_project(name, template_id):
    name = (name or "").strip()

    if not name:
        raise ApiError(400, "The project name cannot be empty.")

    template_dir = os.path.join(config.TEMPLATES_DIR, template_id or "")
    template_info_path = os.path.join(template_dir, "template.json")

    if not template_id or not os.path.isfile(template_info_path):
        raise ApiError(400, "Template not found.")

    with open(template_info_path, "r", encoding="utf-8") as info_file:
        template_info = json.load(info_file)

    project_id = unique_project_id(name)
    project_dir = os.path.join(config.PROJECTS_DIR, project_id)

    shutil.copytree(
        template_dir,
        project_dir,
        ignore=shutil.ignore_patterns("template.json"),
    )

    settings = default_settings(name[:120])
    settings["main"] = template_info.get("main", "main.tex")
    settings["engine"] = template_info.get("engine", "pdflatex")
    save_settings(project_dir, settings)

    return project_id


def _leave_out_internal_folders(folder, names):
    """Skips old output and deleted files, but not the user's own folders."""
    if os.path.basename(folder) != INTERNAL_DIR_NAME:
        return []

    return [BUILD_DIR_NAME, FILE_TRASH_DIR_NAME, OLD_FILE_TRASH_DIR_NAME]


def duplicate_project(project_id):
    source_dir = get_project_dir(project_id)
    settings = load_settings(source_dir)
    new_name = f"{settings['name']} (copy)"
    new_id = unique_project_id(new_name)
    target_dir = os.path.join(config.PROJECTS_DIR, new_id)

    shutil.copytree(
        source_dir,
        target_dir,
        ignore=_leave_out_internal_folders,
    )

    settings["name"] = new_name
    settings["created"] = int(time.time())
    save_settings(target_dir, settings)

    return new_id


def delete_project(project_id):
    """Memindahkan proyek ke projects/.trash agar masih bisa dipulihkan secara manual."""
    project_dir = get_project_dir(project_id)
    os.makedirs(config.PROJECT_TRASH_DIR, exist_ok=True)

    stamp = time.strftime("%Y%m%d-%H%M%S")
    target = os.path.join(config.PROJECT_TRASH_DIR, f"{project_id}-{stamp}")
    shutil.move(project_dir, target)


# ---------------------------------------------------------------------------
# Pohon berkas dan operasi berkas
# ---------------------------------------------------------------------------

def list_tree(project_dir):
    """Mengembalikan daftar datar semua folder dan berkas proyek."""
    items = []

    for current_dir, dir_names, file_names in os.walk(project_dir):
        if INTERNAL_DIR_NAME in dir_names:
            dir_names.remove(INTERNAL_DIR_NAME)

        dir_names.sort(key=str.lower)

        for dir_name in dir_names:
            absolute_path = os.path.join(current_dir, dir_name)
            items.append({
                "path": to_relative(project_dir, absolute_path),
                "type": "folder",
            })

        for file_name in sorted(file_names, key=str.lower):
            absolute_path = os.path.join(current_dir, file_name)
            items.append({
                "path": to_relative(project_dir, absolute_path),
                "type": "file",
                "size": os.path.getsize(absolute_path),
                "text": is_text_file(file_name),
            })

    return items


def read_text_file(project_dir, relative_path):
    path = resolve_project_path(project_dir, relative_path)

    if not os.path.isfile(path):
        raise ApiError(404, "File not found.")

    if not is_text_file(path):
        raise ApiError(400, "This is not a text file.")

    with open(path, "rb") as text_file:
        return decode_text(text_file.read())


def decode_text(raw):
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        # Berkas lama dari editor Windows sering memakai Latin-1/CP1252.
        return raw.decode("cp1252", errors="replace")


def write_text_file(project_dir, relative_path, content):
    path = resolve_project_path(project_dir, relative_path)
    os.makedirs(os.path.dirname(path), exist_ok=True)

    # Tulis ke berkas sementara lalu ganti, agar berkas tidak rusak
    # bila listrik padam di tengah penyimpanan.
    temporary_path = path + ".seratex-tmp"

    with open(temporary_path, "w", encoding="utf-8", newline="") as text_file:
        text_file.write(content)

    _replace_file(temporary_path, path)


def _replace_file(temporary_path, path):
    """Windows menolak mengganti berkas yang sedang dibaca program lain."""
    for _ in range(REPLACE_ATTEMPTS):
        try:
            os.replace(temporary_path, path)
            return
        except PermissionError:
            time.sleep(REPLACE_PAUSE_SECONDS)

    os.replace(temporary_path, path)


def read_binary_file(project_dir, relative_path):
    path = resolve_project_path(project_dir, relative_path)

    if not os.path.isfile(path):
        raise ApiError(404, "File not found.")

    with open(path, "rb") as binary_file:
        return binary_file.read()


def create_entry(project_dir, relative_path, kind):
    refuse_program_file(relative_path)
    path = resolve_project_path(project_dir, relative_path)

    if os.path.exists(path):
        raise ApiError(409, "A file or folder with that name already exists.")

    if kind == "folder":
        os.makedirs(path)
        return

    os.makedirs(os.path.dirname(path), exist_ok=True)

    with open(path, "w", encoding="utf-8", newline="") as new_file:
        new_file.write("")


def rename_entry(project_dir, old_relative, new_relative):
    refuse_program_file(new_relative)
    old_path = resolve_project_path(project_dir, old_relative)
    new_path = resolve_project_path(project_dir, new_relative)

    if not os.path.exists(old_path):
        raise ApiError(404, "File not found.")

    if os.path.exists(new_path):
        raise ApiError(409, "A file or folder with that name already exists.")

    os.makedirs(os.path.dirname(new_path), exist_ok=True)
    os.rename(old_path, new_path)

    # Bila berkas utama diganti namanya, pengaturan ikut diperbarui.
    settings = load_settings(project_dir)
    old_main = os.path.realpath(os.path.join(project_dir, settings["main"]))

    if os.path.normcase(old_main) == os.path.normcase(old_path):
        settings["main"] = to_relative(project_dir, new_path)
        save_settings(project_dir, settings)


def delete_entry(project_dir, relative_path):
    """Memindahkan berkas ke .seratex/trash, bukan menghapus permanen."""
    path = resolve_project_path(project_dir, relative_path)

    if not os.path.exists(path):
        raise ApiError(404, "File not found.")

    settings = load_settings(project_dir)
    main_path = os.path.realpath(os.path.join(project_dir, settings["main"]))

    if os.path.normcase(main_path) == os.path.normcase(path):
        raise ApiError(400, "The main file cannot be deleted. Choose another main file first.")

    trash_dir = os.path.join(internal_dir(project_dir), FILE_TRASH_DIR_NAME)
    os.makedirs(trash_dir, exist_ok=True)

    stamp = time.strftime("%Y%m%d-%H%M%S")
    target = os.path.join(trash_dir, f"{stamp}-{os.path.basename(path)}")
    shutil.move(path, target)


def save_upload(project_dir, relative_path, data):
    if len(data) > config.MAX_UPLOAD_BYTES:
        raise ApiError(413, "The file is too large.")

    refuse_program_file(relative_path)
    path = resolve_project_path(project_dir, relative_path)
    os.makedirs(os.path.dirname(path), exist_ok=True)

    with open(path, "wb") as upload_file:
        upload_file.write(data)

    return to_relative(project_dir, path)


# ---------------------------------------------------------------------------
# Impor dan ekspor ZIP (misal dari Overleaf)
# ---------------------------------------------------------------------------

def _common_top_folder(names):
    """Bila semua isi ZIP berada di satu folder, kembalikan nama folder itu."""
    top_parts = set()

    for name in names:
        top_parts.add(name.split("/", 1)[0])

    if len(top_parts) != 1:
        return ""

    top = top_parts.pop()
    all_inside = all(name.startswith(top + "/") for name in names)

    if all_inside:
        return top + "/"

    return ""


def _guess_main_file(project_dir):
    if os.path.isfile(os.path.join(project_dir, "main.tex")):
        return "main.tex"

    candidates = []

    for current_dir, dir_names, file_names in os.walk(project_dir):
        if INTERNAL_DIR_NAME in dir_names:
            dir_names.remove(INTERNAL_DIR_NAME)

        for file_name in file_names:
            if not file_name.lower().endswith(".tex"):
                continue

            path = os.path.join(current_dir, file_name)

            with open(path, "r", encoding="utf-8", errors="replace") as tex_file:
                head = tex_file.read(20000)

            if "\\documentclass" in head:
                depth = to_relative(project_dir, path).count("/")
                candidates.append((depth, to_relative(project_dir, path)))

    if candidates:
        candidates.sort()
        return candidates[0][1]

    return "main.tex"


def import_zip(data, name):
    try:
        archive = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile:
        raise ApiError(400, "This is not a valid ZIP file.")

    names = []

    for info in archive.infolist():
        normalized = info.filename.replace("\\", "/")

        if info.is_dir() or normalized.startswith("__MACOSX/"):
            continue

        names.append(normalized)

    if not names:
        raise ApiError(400, "The ZIP file is empty.")

    prefix = _common_top_folder(names)

    if not name:
        name = prefix.strip("/") or "Imported project"

    project_id = unique_project_id(name)
    project_dir = os.path.join(config.PROJECTS_DIR, project_id)
    os.makedirs(project_dir)

    try:
        for info in archive.infolist():
            normalized = info.filename.replace("\\", "/")

            if info.is_dir() or normalized.startswith("__MACOSX/"):
                continue

            relative = normalized[len(prefix):]

            if not relative or relative.split("/")[0] == INTERNAL_DIR_NAME:
                continue

            refuse_program_file(relative)

            # resolve_project_path menolak path berbahaya seperti '../../x'.
            target = resolve_project_path(project_dir, relative)
            os.makedirs(os.path.dirname(target), exist_ok=True)

            with archive.open(info) as source, open(target, "wb") as destination:
                shutil.copyfileobj(source, destination)
    except Exception:
        shutil.rmtree(project_dir, ignore_errors=True)
        raise

    settings = default_settings(name[:120])
    settings["main"] = _guess_main_file(project_dir)
    save_settings(project_dir, settings)

    return project_id


def export_zip(project_dir):
    buffer = io.BytesIO()

    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        for current_dir, dir_names, file_names in os.walk(project_dir):
            if INTERNAL_DIR_NAME in dir_names:
                dir_names.remove(INTERNAL_DIR_NAME)

            for file_name in file_names:
                absolute_path = os.path.join(current_dir, file_name)
                archive.write(absolute_path, to_relative(project_dir, absolute_path))

    return buffer.getvalue()


# ---------------------------------------------------------------------------
# Label, kutipan, dan berkas untuk pelengkapan otomatis
# ---------------------------------------------------------------------------

LABEL_PATTERN = re.compile(r"\\label\{([^}]+)\}")
BIB_ENTRY_PATTERN = re.compile(r"@(\w+)\s*\{\s*([^,\s]+)\s*,", re.IGNORECASE)
BIB_TITLE_PATTERN = re.compile(r"title\s*=\s*[{\"](.+?)[}\"]\s*,?\s*$", re.IGNORECASE | re.MULTILINE)


def collect_references(project_dir):
    labels = []
    citations = []
    files = []

    for current_dir, dir_names, file_names in os.walk(project_dir):
        if INTERNAL_DIR_NAME in dir_names:
            dir_names.remove(INTERNAL_DIR_NAME)

        for file_name in file_names:
            absolute_path = os.path.join(current_dir, file_name)
            relative_path = to_relative(project_dir, absolute_path)
            extension = os.path.splitext(file_name)[1].lower()
            files.append(relative_path)

            if extension == ".tex":
                _collect_labels(absolute_path, relative_path, labels)

            if extension == ".bib":
                _collect_bib_entries(absolute_path, relative_path, citations)

    return {"labels": labels, "citations": citations, "files": files}


def _collect_labels(absolute_path, relative_path, labels):
    with open(absolute_path, "r", encoding="utf-8", errors="replace") as tex_file:
        for line_number, line in enumerate(tex_file, start=1):
            code = line.split("%", 1)[0] if "\\%" not in line else line

            for match in LABEL_PATTERN.finditer(code):
                labels.append({
                    "key": match.group(1),
                    "file": relative_path,
                    "line": line_number,
                })


def _collect_bib_entries(absolute_path, relative_path, citations):
    with open(absolute_path, "r", encoding="utf-8", errors="replace") as bib_file:
        content = bib_file.read()

    matches = list(BIB_ENTRY_PATTERN.finditer(content))

    for index, match in enumerate(matches):
        entry_type = match.group(1).lower()

        if entry_type in ("comment", "string", "preamble"):
            continue

        end = matches[index + 1].start() if index + 1 < len(matches) else len(content)
        body = content[match.end():end]
        title_match = BIB_TITLE_PATTERN.search(body)
        title = title_match.group(1).strip() if title_match else ""

        citations.append({
            "key": match.group(2),
            "type": entry_type,
            "title": title.replace("{", "").replace("}", ""),
            "file": relative_path,
        })
