"""
Renames what older versions of SeraTex left behind.

Up to version 1.1.0 some folders and files had Indonesian names. They get
their English names the first time a newer version finds them, so projects
stay available after an update. Nothing is deleted or overwritten here.
"""

import os
import time

from . import config


OLD_PROJECTS_DIR = os.path.join(config.ROOT_DIR, "proyek")
OLD_PROJECT_TRASH_NAME = ".sampah"

RENAME_ATTEMPTS = 5
RENAME_PAUSE_SECONDS = 0.2


def rename(old_path, new_path):
    """Renames a file or folder. Returns False if another program is using it."""
    for attempt in range(RENAME_ATTEMPTS):
        if attempt > 0:
            time.sleep(RENAME_PAUSE_SECONDS)

        try:
            os.rename(old_path, new_path)
            return True
        except FileExistsError:
            return False
        except OSError:
            continue

    return False


def rename_inside(folder, old_name, new_name):
    """Renames one item in a folder, unless the new name is already taken."""
    old_path = os.path.join(folder, old_name)
    new_path = os.path.join(folder, new_name)

    if os.path.exists(old_path) and not os.path.exists(new_path):
        rename(old_path, new_path)


def prepare_folders():
    """Moves the projects of older versions to the current projects folder."""
    moved = _move_folder(OLD_PROJECTS_DIR, config.PROJECTS_DIR)

    if not moved and not os.path.isdir(config.PROJECTS_DIR):
        # Another program is using the old folder. Its projects must not
        # seem to be gone, so this session keeps working in that folder.
        config.set_projects_dir(OLD_PROJECTS_DIR)

    if not moved:
        print("  Some projects could not be moved from the old 'proyek' folder to 'projects',")
        print("  because another program is using them. Close it, then start SeraTex again.")
        print()

    old_trash_dir = os.path.join(config.PROJECTS_DIR, OLD_PROJECT_TRASH_NAME)
    _move_folder(old_trash_dir, config.PROJECT_TRASH_DIR)

    rename_inside(
        config.TEXLIVE_DIR,
        config.OLD_TEXLIVE_MARKER_NAME,
        config.TEXLIVE_MARKER_NAME,
    )


def _move_folder(old_dir, new_dir):
    """
    Moves a folder, or its contents if the new folder already exists.

    Returns True if nothing is left in the old folder.
    """
    if not os.path.isdir(old_dir):
        return True

    if not os.path.exists(new_dir):
        return rename(old_dir, new_dir)

    for name in sorted(os.listdir(old_dir)):
        rename(os.path.join(old_dir, name), _free_path(new_dir, name))

    try:
        os.rmdir(old_dir)
    except OSError:
        return False

    return True


def _free_path(folder, name):
    """A path for this name that does not exist yet, such as 'report-2'."""
    stem, extension = os.path.splitext(name)
    candidate = os.path.join(folder, name)
    counter = 2

    while os.path.exists(candidate):
        candidate = os.path.join(folder, f"{stem}-{counter}{extension}")
        counter += 1

    return candidate
