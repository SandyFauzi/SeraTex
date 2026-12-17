"""
Matches positions in the source with positions in the PDF (SyncTeX).

  forward : a line in the editor  -> a position in the PDF
  reverse : a click in the PDF    -> a line in the editor

PDF coordinates are in points (1/72 inch) from the top left corner of the
page, the same as in the output of the synctex program.
"""

import os
import subprocess

from . import compiler
from . import config
from . import projects
from .errors import ApiError


def _run_synctex(arguments, project_dir):
    synctex = config.find_program("synctex")

    if synctex is None:
        raise ApiError(503, "The synctex program was not found. Install SeraTex again to add it.")

    completed = subprocess.run(
        [synctex] + arguments,
        cwd=project_dir,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=20,
    )
    return completed.stdout


def _parse_records(output):
    """Reads synctex output, made of 'Key:Value' lines, into a list of records."""
    records = []
    current = None
    inside_result = False

    for line in output.splitlines():
        if line.startswith("SyncTeX result begin"):
            inside_result = True
            continue

        if line.startswith("SyncTeX result end"):
            break

        if not inside_result or ":" not in line:
            continue

        key, value = line.split(":", 1)

        # Every record starts with the key Output (forward) or Output/Input (reverse).
        if key == "Output" or current is None:
            current = {}
            records.append(current)

        current[key] = value

    return records


def _require_pdf(project_dir, settings):
    paths = compiler.output_paths(project_dir, settings)

    if not os.path.isfile(paths["pdf"]):
        raise ApiError(404, "There is no PDF yet. Compile the project first.")

    return paths


def forward(project_id, relative_file, line, column):
    project_dir = projects.get_project_dir(project_id)
    settings = projects.load_settings(project_dir)
    paths = _require_pdf(project_dir, settings)

    # Make sure the file really is in the project.
    projects.resolve_project_path(project_dir, relative_file)
    cleaned_file = projects.normalize_relative_path(relative_file)

    pdf_relative = os.path.relpath(paths["pdf"], project_dir)
    absolute_file = os.path.join(project_dir, *cleaned_file.split("/"))

    # synctex matches file names exactly as TeX recorded them. TeX Live
    # usually records './main.tex', while MiKTeX records an absolute path.
    candidates = [
        cleaned_file,
        "./" + cleaned_file,
        absolute_file,
        absolute_file.replace("\\", "/"),
    ]

    for input_name in candidates:
        location = f"{int(line)}:{max(int(column), 0)}:{input_name}"
        output = _run_synctex(["view", "-i", location, "-o", pdf_relative], project_dir)
        records = _parse_records(output)

        for record in records:
            if "Page" not in record:
                continue

            return {
                "page": int(record["Page"]),
                "x": float(record.get("x", 0)),
                "y": float(record.get("y", 0)),
                "h": float(record.get("h", 0)),
                "v": float(record.get("v", 0)),
                "width": float(record.get("W", 0)),
                "height": float(record.get("H", 0)),
            }

    raise ApiError(404, "This line could not be located in the PDF. Try compiling again.")


def reverse(project_id, page, x, y):
    project_dir = projects.get_project_dir(project_id)
    settings = projects.load_settings(project_dir)
    paths = _require_pdf(project_dir, settings)
    pdf_relative = os.path.relpath(paths["pdf"], project_dir)

    location = f"{int(page)}:{float(x):.2f}:{float(y):.2f}:{pdf_relative}"
    output = _run_synctex(["edit", "-o", location], project_dir)
    records = _parse_records(output)

    for record in records:
        input_path = record.get("Input")

        if not input_path:
            continue

        if os.path.isabs(input_path):
            absolute_path = os.path.normpath(input_path)
        else:
            absolute_path = os.path.normpath(os.path.join(project_dir, input_path))

        project_root = os.path.normpath(project_dir)

        try:
            common = os.path.commonpath([absolute_path, project_root])
        except ValueError:
            # A different drive, so certainly outside the project.
            continue

        if os.path.normcase(common) != os.path.normcase(project_root):
            continue

        return {
            "file": projects.to_relative(project_dir, absolute_path),
            "line": max(int(record.get("Line", 1)), 1),
            "column": max(int(record.get("Column", 0)), 0),
        }

    raise ApiError(404, "The text you clicked is not linked to any source line.")
