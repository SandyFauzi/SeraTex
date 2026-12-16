"""
Pembaca berkas log LaTeX.

Mengubah log mentah menjadi daftar galat dan peringatan yang rapi, lengkap
dengan nama berkas, nomor baris, dan petunjuk perbaikan berbahasa Inggris.
"""

import os
import re


# TeX memotong baris log setiap 79 karakter.
LOG_LINE_WIDTH = 79

FILE_LINE_ERROR = re.compile(r"^((?:[A-Za-z]:)?[^:]+?\.\w+):(\d+): (.*)$")
TEX_ERROR = re.compile(r"^! (.*)$")
LINE_MARKER = re.compile(r"^l\.(\d+) ?(.*)$")
LATEX_WARNING = re.compile(r"^(LaTeX|LaTeX Font|Package ([\w.-]+)|Class ([\w.-]+)) Warning: (.*)$")
INPUT_LINE = re.compile(r"on input line (\d+)")
BAD_BOX = re.compile(r"^(Overfull|Underfull) \\[hv]box .*?(?:at lines? (\d+)(?:--\d+)?)?$")
MISSING_CHARACTER = re.compile(r"^Missing character: There is no (.+?) (?:\(U\+[0-9A-F]+\) )?in font (.+?)!$")
FILE_OPEN = re.compile(r'^"?((?:[A-Za-z]:)?[^\s()"]*?[\w-]\.[A-Za-z]{1,8})"?')

# Petunjuk untuk galat yang paling sering dialami pemula.
HINTS = [
    (
        "Undefined control sequence",
        "Unknown command. Check its spelling (for example \\alpha, not \\alfa) "
        "or load the package that provides it with \\usepackage.",
    ),
    (
        "Missing $ inserted",
        "A math symbol (^, _, \\alpha, etc.) is used outside math mode. "
        "Wrap it in $...$ or put it inside an equation environment.",
    ),
    (
        "not found",
        "File not found. Check the file name and folder (upper and lower case matter), "
        "or make sure the package is installed.",
    ),
    (
        "Missing } inserted",
        "Unbalanced braces. Make sure every { has a matching }.",
    ),
    (
        "Extra }, or forgotten",
        "There is an extra } or an \\end without a matching \\begin.",
    ),
    (
        "Too many }'s",
        "There is an extra }. Delete it or add the matching {.",
    ),
    (
        "Environment",
        "Unknown environment. Check the spelling in \\begin{...} or load the package that provides it.",
    ),
    (
        "ended by \\end",
        "\\begin{...} and \\end{...} do not match. Check the order of nested environments.",
    ),
    (
        "Misplaced alignment tab character &",
        "The & character is only allowed in tables or align. To print a plain &, type \\&.",
    ),
    (
        "Double subscript",
        "Two subscripts in a row. Group them with braces, for example x_{i_j}.",
    ),
    (
        "Double superscript",
        "Two superscripts in a row. Group them with braces, for example x^{2^n}.",
    ),
    (
        "Paragraph ended before",
        "A command argument was not closed before a new paragraph. Usually a } is missing.",
    ),
    (
        "Missing \\begin{document}",
        "There is text before \\begin{document}. Move it into the document body.",
    ),
    (
        "Unicode character",
        "pdfLaTeX does not support this Unicode character. Replace it with a LaTeX command "
        "(for example \\alpha) or switch the engine to XeLaTeX/LuaLaTeX in Settings.",
    ),
    (
        "Reference",
        "The referenced label was not found. Check the \\label{...}; if you just added it, "
        "compile once more.",
    ),
    (
        "Citation",
        "Citation not found. Check the key in the .bib file and make sure the bibliography is printed.",
    ),
    (
        "Overfull \\hbox",
        "Text runs past the right margin, usually because of a long word or formula, or an image that is too wide.",
    ),
    (
        "Float(s) lost",
        "A figure or table is in a place where it is not allowed, such as inside \\footnote or minipage.",
    ),
    (
        "Emergency stop",
        "Compilation stopped completely. Look at the first error above; the others are often just consequences.",
    ),
    (
        "Missing character",
        "The current font does not have this character. Choose another font with \\setmainfont "
        "or write the symbol with a math command.",
    ),
]


def find_hint(message):
    for keyword, hint in HINTS:
        if keyword in message:
            return hint

    return ""


def unwrap_log_lines(text):
    """Menyambung kembali baris log yang dipotong TeX pada lebar 79 karakter."""
    raw_lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    lines = []
    buffer = ""

    for raw_line in raw_lines:
        buffer += raw_line

        if len(raw_line) == LOG_LINE_WIDTH:
            continue

        lines.append(buffer)
        buffer = ""

    if buffer:
        lines.append(buffer)

    return lines


class FileTracker:
    """
    Menebak berkas yang sedang dibaca TeX dari tanda kurung di log.

    TeX menulis '(./bab1.tex' saat membuka berkas dan ')' saat menutupnya.
    Kurung lain yang bukan nama berkas dicatat sebagai None agar tetap seimbang.
    """

    def __init__(self):
        self.stack = []

    def current(self):
        for item in reversed(self.stack):
            if item is not None:
                return item

        return None

    def scan(self, line):
        index = 0

        while index < len(line):
            character = line[index]

            if character == "(":
                match = FILE_OPEN.match(line[index + 1:])

                if match:
                    self.stack.append(match.group(1))
                    index += 1 + len(match.group(0))
                    continue

                self.stack.append(None)

            elif character == ")":
                if self.stack:
                    self.stack.pop()

            index += 1


def _project_relative(file_name, project_dir):
    """Mengubah nama berkas di log menjadi path relatif proyek, atau None bila di luar proyek."""
    if not file_name:
        return None

    cleaned = file_name.strip().strip('"')

    if os.path.isabs(cleaned):
        absolute_path = os.path.normpath(cleaned)
    else:
        absolute_path = os.path.normpath(os.path.join(project_dir, cleaned))

    project_root = os.path.normpath(project_dir)

    try:
        common = os.path.commonpath([os.path.normcase(absolute_path), os.path.normcase(project_root)])
    except ValueError:
        return None

    if common != os.path.normcase(project_root):
        return None

    relative = os.path.relpath(absolute_path, project_root).replace("\\", "/")

    if relative.startswith(".seratex/"):
        return None

    return relative


def _collect_context(lines, start_index):
    """Mengambil potongan baris sesudah galat sampai penanda 'l.<nomor>'."""
    context = []
    line_number = None
    index = start_index

    while index < len(lines) and index < start_index + 12:
        line = lines[index]
        marker = LINE_MARKER.match(line)

        if marker:
            line_number = int(marker.group(1))
            context.append(line)

            if index + 1 < len(lines) and lines[index + 1].strip():
                context.append(lines[index + 1])

            break

        if line.startswith("!") or FILE_LINE_ERROR.match(line):
            break

        context.append(line)
        index += 1

    return "\n".join(context).strip(), line_number, index


def parse_log(text, project_dir, main_file):
    """
    Mengurai log LaTeX.

    Mengembalikan daftar entri dict: level (error/warning/typesetting),
    file (relatif proyek atau None), line, message, hint, context.
    """
    lines = unwrap_log_lines(text)
    tracker = FileTracker()
    entries = []
    seen = set()

    def add_entry(level, file_name, line_number, message, context=""):
        relative_file = _project_relative(file_name, project_dir)

        # Bila berkasnya tidak dapat ditebak tetapi nomor barisnya ada,
        # kemungkinan besar galat itu berasal dari berkas utama. Berkas di
        # luar proyek (misal paket .sty) dibiarkan tanpa tautan.
        if file_name is None and line_number is not None:
            relative_file = main_file

        key = (level, relative_file, line_number, message)

        if key in seen:
            return

        seen.add(key)
        entries.append({
            "level": level,
            "file": relative_file,
            "line": line_number,
            "message": message,
            "hint": find_hint(message),
            "context": context,
        })

    index = 0

    while index < len(lines):
        line = lines[index]

        file_line_match = FILE_LINE_ERROR.match(line)

        if file_line_match:
            context, _, next_index = _collect_context(lines, index + 1)
            add_entry(
                "error",
                file_line_match.group(1),
                int(file_line_match.group(2)),
                file_line_match.group(3).strip(),
                context,
            )
            index = max(next_index, index + 1)
            continue

        error_match = TEX_ERROR.match(line)

        if error_match:
            context, line_number, next_index = _collect_context(lines, index + 1)
            add_entry("error", tracker.current(), line_number, error_match.group(1).strip(), context)
            index = max(next_index, index + 1)
            continue

        warning_match = LATEX_WARNING.match(line)

        if warning_match:
            message = warning_match.group(4).strip()
            source = warning_match.group(2) or warning_match.group(3)
            index += 1

            # Pesan peringatan paket bisa berlanjut ke baris berikutnya
            # dengan awalan '(namapaket)'.
            while index < len(lines):
                next_line = lines[index]
                stripped = next_line.strip()

                if not stripped:
                    break

                is_continuation = source and stripped.startswith(f"({source})")
                is_indented = next_line.startswith(" ") and not stripped.startswith("(")

                if not (is_continuation or is_indented):
                    break

                if is_continuation:
                    stripped = stripped[len(source) + 2:].strip()

                message += " " + stripped
                index += 1

            line_match = INPUT_LINE.search(message)
            line_number = int(line_match.group(1)) if line_match else None

            if source:
                message = f"[{source}] {message}"

            add_entry("warning", tracker.current(), line_number, message)
            continue

        bad_box_match = BAD_BOX.match(line)

        if bad_box_match:
            line_number = int(bad_box_match.group(2)) if bad_box_match.group(2) else None
            add_entry("typesetting", tracker.current(), line_number, line.strip())
            index += 1
            continue

        missing_match = MISSING_CHARACTER.match(line)

        if missing_match:
            message = f"Missing character: {missing_match.group(1)} is not in font {missing_match.group(2)}"
            add_entry("warning", None, None, message)
            index += 1
            continue

        if not LINE_MARKER.match(line):
            tracker.scan(line)

        index += 1

    return entries


def parse_bibliography_log(text, project_dir, log_name):
    """Mengambil galat dan peringatan dari log biber (.blg) atau BibTeX."""
    entries = []

    for line in text.splitlines():
        stripped = line.strip()

        if " ERROR - " in stripped or stripped.startswith("I couldn't open"):
            message = stripped.split(" ERROR - ", 1)[-1]
            entries.append(_bib_entry("error", message, log_name))

        elif " WARN - " in stripped:
            message = stripped.split(" WARN - ", 1)[-1]
            entries.append(_bib_entry("warning", message, log_name))

        elif stripped.startswith("Warning--"):
            entries.append(_bib_entry("warning", stripped[len("Warning--"):], log_name))

    return entries


def _bib_entry(level, message, log_name):
    return {
        "level": level,
        "file": None,
        "line": None,
        "message": f"[{log_name}] {message}",
        "hint": "Check the .bib file: keys, braces, and commas between fields.",
        "context": "",
    }
