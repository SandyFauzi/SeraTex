"""
Sesi penyuntingan bersama untuk satu proyek yang sedang dibagikan.

Server memegang teks yang sah. Setiap berkas punya nomor versi yang naik
satu pada tiap suntingan. Browser mengirim suntingan beserta versi yang
dilihatnya; server menyesuaikannya dengan suntingan yang lebih dulu masuk
(lihat operations.py), lalu meneruskannya ke semua peserta.

Kabar ke browser dikirim lewat Server-Sent Events: satu koneksi HTTP yang
dibiarkan terbuka. Setiap peserta punya antrean kabar sendiri.

Teks ditulis ke berkas proyek paling lambat SAVE_DELAY detik setelah
suntingan terakhir, dan selalu ditulis dulu sebelum dikompilasi.
"""

import queue
import threading
import time

from . import compiler
from . import operations
from . import projects
from .errors import ApiError


SAVE_DELAY = 0.5

# Waktu bagi peserta yang terputus untuk menyambung lagi sebelum
# dianggap keluar.
RECONNECT_SECONDS = 10

COLOR_COUNT = 8


class Participant:
    def __init__(self, client_id, identity, name, is_host, color):
        self.client_id = client_id
        self.identity = identity
        self.name = name
        self.is_host = is_host
        self.color = color
        self.events = None
        self.cursor = None

    def describe(self):
        return {
            "client": self.client_id,
            "name": self.name,
            "host": self.is_host,
            "color": self.color,
            "cursor": self.cursor,
        }


class SharedDocument:
    def __init__(self, document_id, path, text):
        self.document_id = document_id
        self.path = path
        self.text = text
        self.history = []
        self.sequences = {}
        self.is_saved = True

    @property
    def version(self):
        return len(self.history)


class LiveProject:
    def __init__(self, project_id):
        self.project_id = project_id
        self.project_dir = projects.get_project_dir(project_id)
        self.is_open = True

        self._lock = threading.RLock()
        self._documents = {}
        self._next_document_id = 1
        self._participants = {}
        self._people_version = 0

        # revision naik pada setiap perubahan proyek, agar permintaan
        # kompilasi yang datang bersamaan cukup dilayani satu kali.
        self._revision = 0
        self._compile_lock = threading.Lock()
        self._compiled_revision = -1
        self._last_result = None

        self._save_needed = threading.Event()
        threading.Thread(target=self._save_loop, daemon=True).start()

    # -----------------------------------------------------------------------
    # Peserta dan kabar
    # -----------------------------------------------------------------------

    def connect(self, client_id, identity, name, is_host):
        """Mendaftarkan peserta dan mengembalikan antrean kabarnya."""
        with self._lock:
            self._require_open()
            participant = self._participants.get(client_id)

            if participant is None:
                participant = Participant(client_id, identity, name, is_host, self._free_color())
                self._participants[client_id] = participant
            elif participant.identity != identity:
                raise ApiError(403, "This connection belongs to someone else.")

            # Koneksi lama (bila masih ada) diminta berhenti.
            if participant.events is not None:
                participant.events.put(None)

            events = queue.Queue()
            participant.name = name
            participant.events = events
            self._broadcast_people()
            return events

    def _free_color(self):
        """Warna yang paling sedikit dipakai peserta saat ini."""
        used = [participant.color for participant in self._participants.values()]
        return min(range(COLOR_COUNT), key=used.count)

    def disconnect(self, client_id, events):
        """Dipanggil saat koneksi kabar putus; peserta masih boleh kembali."""
        with self._lock:
            participant = self._participants.get(client_id)

            if participant is None or participant.events is not events:
                return

            participant.events = None

        timer = threading.Timer(RECONNECT_SECONDS, self._remove_if_gone, args=[client_id])
        timer.daemon = True
        timer.start()

    def leave(self, client_id, identity):
        with self._lock:
            participant = self._participant(client_id, identity)
            del self._participants[client_id]

            if participant.events is not None:
                participant.events.put(None)

            self._broadcast_people()

    def _remove_if_gone(self, client_id):
        with self._lock:
            participant = self._participants.get(client_id)

            if participant is not None and participant.events is None:
                del self._participants[client_id]
                self._broadcast_people()

    def _participant(self, client_id, identity):
        participant = self._participants.get(client_id)

        if participant is None or participant.identity != identity:
            raise ApiError(409, "Not connected to this shared project.")

        return participant

    def _require_open(self):
        if not self.is_open:
            raise ApiError(410, "This project is no longer shared.")

    def broadcast(self, event, exclude=None):
        with self._lock:
            for participant in self._participants.values():
                if participant.events is not None and participant.client_id != exclude:
                    participant.events.put(event)

    def _describe_people(self):
        return {
            "version": self._people_version,
            "list": [participant.describe() for participant in self._participants.values()],
        }

    def _broadcast_people(self):
        self._people_version += 1
        self.broadcast({"type": "people", "people": self._describe_people()})

    def close(self):
        """Mengakhiri sesi: simpan semua teks, lalu kabari semua peserta."""
        with self._lock:
            self.flush()
            self.broadcast({"type": "ended"})
            self.is_open = False

            for participant in self._participants.values():
                if participant.events is not None:
                    participant.events.put(None)

            self._participants.clear()

        self._save_needed.set()

    # -----------------------------------------------------------------------
    # Dokumen
    # -----------------------------------------------------------------------

    def read_document(self, relative_path):
        with self._lock:
            self._require_open()
            document = self._open_document(relative_path)

            return {
                "path": document.path,
                "document": document.document_id,
                "version": document.version,
                "content": operations.from_units(document.text),
                "people": self._describe_people(),
            }

    def path_of(self, document_id):
        with self._lock:
            return self._find_document(document_id).path

    def changes_since(self, document_id, version):
        """Suntingan yang terlewat oleh browser, misal setelah terputus."""
        with self._lock:
            document = self._find_document(document_id)

            if not 0 <= version <= document.version:
                raise ApiError(422, "Unknown document version.")

            return document.history[version:]

    def edit(self, client_id, identity, data):
        with self._lock:
            self._require_open()
            participant = self._participant(client_id, identity)
            document = self._find_document(data.get("document"))
            sequence = data.get("sequence")
            version = data.get("version")

            if not isinstance(sequence, int) or not isinstance(version, int):
                raise ApiError(400, "Invalid edit.")

            # Browser mengirim ulang suntingan bila jawabannya tidak sampai.
            # Nomor urut mencegah suntingan yang sama diterapkan dua kali.
            if sequence <= document.sequences.get(client_id, 0):
                return

            if not 0 <= version <= document.version:
                raise ApiError(422, "Unknown document version.")

            cursor = _read_cursor(data.get("cursor"))

            try:
                operation = operations.parse(data.get("operation"))

                for past in document.history[version:]:
                    past_operation = past["operation"]
                    _, operation = operations.transform(past_operation, operation)
                    cursor = _move_cursor(cursor, past_operation)

                text = operations.apply(document.text, operation)
            except operations.OperationError as error:
                raise ApiError(422, str(error))

            document.sequences[client_id] = sequence
            self._record(document, text, operation, client_id, sequence, cursor)
            self._remember_cursor(participant, document, cursor)

    def move_cursor(self, client_id, identity, data):
        with self._lock:
            self._require_open()
            participant = self._participant(client_id, identity)
            document = self._find_document(data.get("document"))
            cursor = _read_cursor(data.get("cursor"))
            version = data.get("version")

            if cursor is None or not isinstance(version, int) or not 0 <= version <= document.version:
                raise ApiError(400, "Invalid cursor.")

            for past in document.history[version:]:
                cursor = _move_cursor(cursor, past["operation"])

            self._remember_cursor(participant, document, cursor)
            self.broadcast(
                {"type": "cursor", "client": client_id, "cursor": participant.cursor},
                exclude=client_id,
            )

    def replace_text(self, relative_path, content):
        """Mengganti isi satu berkas, misal dari unggahan, sebagai satu suntingan."""
        with self._lock:
            self._require_open()
            document = self._open_document(relative_path)
            new_text = _normalize_text(content)

            if new_text == document.text:
                return

            operation = operations.difference(document.text, new_text)
            self._record(document, new_text, operation, None, 0, None)

    def _record(self, document, text, operation, client_id, sequence, cursor):
        document.text = text
        document.is_saved = False
        entry = {
            "type": "edit",
            "document": document.document_id,
            "version": document.version + 1,
            "operation": operation,
            "client": client_id,
            "sequence": sequence,
            "cursor": cursor,
        }
        document.history.append(entry)
        self._revision += 1

        for participant in self._participants.values():
            other_cursor = participant.cursor

            if other_cursor is None or other_cursor["document"] != document.document_id:
                continue

            participant.cursor = {**other_cursor, **_move_cursor(other_cursor, operation)}

        self.broadcast(entry)
        self._save_needed.set()

    def _remember_cursor(self, participant, document, cursor):
        if cursor is not None:
            participant.cursor = {"document": document.document_id, **cursor}

    def _open_document(self, relative_path):
        path = projects.resolve_project_path(self.project_dir, relative_path)
        clean_path = projects.to_relative(self.project_dir, path)

        for document in self._documents.values():
            if document.path == clean_path:
                return document

        text = _normalize_text(projects.read_text_file(self.project_dir, clean_path))
        document = SharedDocument(self._next_document_id, clean_path, text)
        self._documents[document.document_id] = document
        self._next_document_id += 1
        return document

    def _find_document(self, document_id):
        document = self._documents.get(document_id)

        if document is None:
            raise ApiError(404, "This file is no longer in the project.")

        return document

    # -----------------------------------------------------------------------
    # Menyimpan ke berkas
    # -----------------------------------------------------------------------

    def _save_loop(self):
        while self.is_open:
            self._save_needed.wait()
            self._save_needed.clear()
            time.sleep(SAVE_DELAY)

            try:
                self.flush()
            except (OSError, ApiError) as error:
                # Misal disk penuh. Teksnya masih ada di memori dan dicoba
                # lagi pada putaran berikutnya.
                print(f"  Could not save a shared file, trying again: {error}")
                self._save_needed.set()

    def flush(self):
        with self._lock:
            if not self.is_open:
                return

            for document in self._documents.values():
                if document.is_saved:
                    continue

                content = operations.from_units(document.text)
                projects.write_text_file(self.project_dir, document.path, content)
                document.is_saved = True

    # -----------------------------------------------------------------------
    # Berkas dan pengaturan
    # -----------------------------------------------------------------------

    def files_changed(self, exclude=None):
        with self._lock:
            self._revision += 1
            self.broadcast({"type": "files"}, exclude)

    def settings_changed(self, settings, exclude=None):
        with self._lock:
            self._revision += 1
            self.broadcast({"type": "settings", "settings": settings}, exclude)

    def rename(self, old_path, new_path, exclude=None):
        with self._lock:
            self._require_open()
            self.flush()
            projects.rename_entry(self.project_dir, old_path, new_path)
            old_clean = projects.normalize_relative_path(old_path)
            new_clean = projects.normalize_relative_path(new_path)

            for document in self._documents.values():
                if _is_inside(document.path, old_clean):
                    document.path = new_clean + document.path[len(old_clean):]

            self.broadcast({"type": "renamed", "from": old_clean, "to": new_clean}, exclude)
            self.settings_changed(projects.load_settings(self.project_dir), exclude)
            self.files_changed(exclude)

    def delete(self, path, exclude=None):
        with self._lock:
            self._require_open()
            self.flush()
            projects.delete_entry(self.project_dir, path)
            clean_path = projects.normalize_relative_path(path)

            for document in list(self._documents.values()):
                if _is_inside(document.path, clean_path):
                    del self._documents[document.document_id]

            self.broadcast({"type": "deleted", "path": clean_path}, exclude)
            self.files_changed(exclude)

    # -----------------------------------------------------------------------
    # Kompilasi
    # -----------------------------------------------------------------------

    def compile(self, client_id, is_manual):
        """
        Mengompilasi proyek dan membagikan hasilnya.

        Bila beberapa peserta berhenti mengetik bersamaan, permintaan yang
        menunggu giliran memakai hasil yang sudah memuat perubahan mereka.
        """
        with self._lock:
            needed_revision = self._revision

        with self._compile_lock:
            has_result = self._last_result is not None

            if has_result and not is_manual and self._compiled_revision >= needed_revision:
                return self._last_result

            with self._lock:
                self.flush()
                revision = self._revision

            self.broadcast({"type": "compile", "running": True}, client_id)
            result = None

            try:
                result = compiler.compile_project(self.project_id)
                self._last_result = result
                self._compiled_revision = revision
            finally:
                self.broadcast({"type": "compile", "running": False, "result": result}, client_id)

            return result


def _normalize_text(content):
    # CodeMirror selalu memakai \n sebagai pemisah baris.
    unified = content.replace("\r\n", "\n").replace("\r", "\n")
    return operations.to_units(unified)


def _is_inside(path, folder):
    return path == folder or path.startswith(folder + "/")


def _read_cursor(value):
    if not isinstance(value, dict):
        return None

    anchor = value.get("anchor")
    head = value.get("head")

    if not isinstance(anchor, int) or not isinstance(head, int):
        return None

    return {"anchor": anchor, "head": head}


def _move_cursor(cursor, operation):
    if cursor is None:
        return None

    return {
        "anchor": operations.transform_position(cursor["anchor"], operation),
        "head": operations.transform_position(cursor["head"], operation),
    }
