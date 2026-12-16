"""
Server HTTP lokal dan daftar rute API.

Keamanan dasar:
  - Server hanya mendengarkan di 127.0.0.1 (tidak bisa diakses dari jaringan).
  - Header Host diperiksa untuk mencegah serangan DNS rebinding.
  - Request yang mengubah data wajib membawa header X-SeraTex. Situs lain
    tidak bisa menambahkan header itu tanpa izin CORS, jadi tidak bisa
    menyuruh browser mengubah proyek diam-diam.
"""

import json
import mimetypes
import os
import re
import sys
import threading
import traceback
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from . import VERSION
from . import compiler
from . import config
from . import projects
from . import synctex
from .errors import ApiError


CONTENT_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".bmp": "image/bmp",
    ".ico": "image/x-icon",
    ".pdf": "application/pdf",
    ".txt": "text/plain; charset=utf-8",
    ".woff2": "font/woff2",
}

PROJECT_ROUTE = r"/api/projects/(?P<project_id>[a-z0-9][a-z0-9-]*)"


def content_type_for(path):
    extension = os.path.splitext(path)[1].lower()

    if extension in CONTENT_TYPES:
        return CONTENT_TYPES[extension]

    guessed, _ = mimetypes.guess_type(path)
    return guessed or "application/octet-stream"


class SeraTexHandler(BaseHTTPRequestHandler):
    server_version = "SeraTex/" + VERSION
    protocol_version = "HTTP/1.1"

    # -----------------------------------------------------------------------
    # Pintu masuk tiap metode HTTP
    # -----------------------------------------------------------------------

    def do_GET(self):
        self._dispatch("GET")

    def do_POST(self):
        self._dispatch("POST")

    def do_PUT(self):
        self._dispatch("PUT")

    def do_DELETE(self):
        self._dispatch("DELETE")

    def _dispatch(self, method):
        self.body_consumed = False

        try:
            self._route_request(method)
        finally:
            self._discard_unread_body()

    def _discard_unread_body(self):
        """Membuang isi request yang tidak dibaca handler (misal "{}" pada
        POST /compile). Tanpa ini, sisa data tersebut terbaca sebagai awal
        request berikutnya pada koneksi keep-alive."""
        if self.body_consumed or self.close_connection:
            return

        length = int(self.headers.get("Content-Length") or 0)

        if length == 0:
            return

        if length > 1024 * 1024:
            self.close_connection = True
            return

        try:
            self.rfile.read(length)
        except OSError:
            self.close_connection = True

    def _route_request(self, method):
        try:
            self._check_host()

            if method != "GET":
                self._check_custom_header()

            parsed = urllib.parse.urlsplit(self.path)
            self.query = urllib.parse.parse_qs(parsed.query)
            path = urllib.parse.unquote(parsed.path)

            for route_method, pattern, handler_name in ROUTES:
                if route_method != method:
                    continue

                match = pattern.fullmatch(path)

                if match:
                    handler = getattr(self, handler_name)
                    handler(**match.groupdict())
                    return

            if method == "GET" and path.startswith("/static/"):
                self._serve_static(path[len("/static/"):])
                return

            raise ApiError(404, "Address not found.")

        except ApiError as error:
            # Isi request mungkin belum dibaca, jadi koneksi ditutup agar
            # sisa datanya tidak terbaca sebagai request berikutnya.
            self.close_connection = True
            self._send_json({"error": error.message}, error.status)

        except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
            pass

        except Exception as error:
            traceback.print_exc()
            self._send_json({"error": f"Internal server error: {error}"}, 500)

    # -----------------------------------------------------------------------
    # Keamanan
    # -----------------------------------------------------------------------

    def _check_host(self):
        port = self.server.server_address[1]
        allowed_hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}
        host = self.headers.get("Host", "")

        if host not in allowed_hosts:
            raise ApiError(403, "Host not allowed.")

    def _check_custom_header(self):
        if self.headers.get("X-SeraTex") != "1":
            raise ApiError(403, "Request rejected (missing X-SeraTex header).")

    # -----------------------------------------------------------------------
    # Alat bantu request dan respons
    # -----------------------------------------------------------------------

    def log_message(self, format_string, *arguments):
        # Request berkas statis tidak dicetak agar konsol tetap bersih.
        if "/static/" in self.path:
            return

        super().log_message(format_string, *arguments)

    def _query_value(self, name, default=None):
        values = self.query.get(name)

        if not values:
            return default

        return values[0]

    def _require_query(self, name):
        value = self._query_value(name)

        if value is None or value == "":
            raise ApiError(400, f"Parameter '{name}' is required.")

        return value

    def _read_body(self):
        length = int(self.headers.get("Content-Length") or 0)

        if length > config.MAX_UPLOAD_BYTES:
            raise ApiError(413, "The data is too large.")

        self.body_consumed = True

        if length == 0:
            return b""

        return self.rfile.read(length)

    def _read_json(self):
        body = self._read_body()

        if not body:
            return {}

        try:
            return json.loads(body.decode("utf-8"))
        except ValueError:
            raise ApiError(400, "Invalid JSON data.")

    def _send_bytes(self, data, content_type, status=200, download_name=None):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")

        if download_name:
            quoted = urllib.parse.quote(download_name)
            self.send_header("Content-Disposition", f"attachment; filename*=UTF-8''{quoted}")

        self.end_headers()
        self.wfile.write(data)

    def _send_json(self, payload, status=200):
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self._send_bytes(data, "application/json; charset=utf-8", status)

    def _serve_file(self, absolute_path):
        if not os.path.isfile(absolute_path):
            raise ApiError(404, "File not found.")

        with open(absolute_path, "rb") as served_file:
            data = served_file.read()

        self._send_bytes(data, content_type_for(absolute_path))

    def _serve_static(self, relative_path):
        static_root = os.path.realpath(config.STATIC_DIR)
        absolute_path = os.path.realpath(os.path.join(static_root, relative_path))

        if os.path.commonpath([absolute_path, static_root]) != static_root:
            raise ApiError(404, "File not found.")

        self._serve_file(absolute_path)

    # -----------------------------------------------------------------------
    # Halaman
    # -----------------------------------------------------------------------

    def page_dashboard(self):
        self._serve_file(os.path.join(config.STATIC_DIR, "index.html"))

    def page_editor(self, project_id):
        projects.get_project_dir(project_id)
        self._serve_file(os.path.join(config.STATIC_DIR, "editor.html"))

    def page_favicon(self):
        self._serve_file(os.path.join(config.STATIC_DIR, "img", "logo.svg"))

    # -----------------------------------------------------------------------
    # API umum
    # -----------------------------------------------------------------------

    def api_info(self):
        refresh = self._query_value("refresh") == "1"
        engine = config.detect_engine(refresh=refresh)
        self._send_json({
            "version": VERSION,
            "engine": engine,
            "projects_dir": config.PROJECTS_DIR,
        })

    def api_templates(self):
        self._send_json({"templates": projects.list_templates()})

    def api_shutdown(self):
        self._send_json({"ok": True})
        print("\nSeraTex was shut down from the browser.")

        # shutdown() harus dipanggil dari thread lain agar tidak menunggu dirinya sendiri.
        threading.Thread(target=self.server.shutdown, daemon=True).start()

    # -----------------------------------------------------------------------
    # API proyek
    # -----------------------------------------------------------------------

    def api_list_projects(self):
        self._send_json({"projects": projects.list_projects()})

    def api_create_project(self):
        data = self._read_json()
        project_id = projects.create_project(data.get("name"), data.get("template"))
        self._send_json({"id": project_id}, 201)

    def api_import_project(self):
        name = self._query_value("name", "")
        data = self._read_body()
        project_id = projects.import_zip(data, name)
        self._send_json({"id": project_id}, 201)

    def api_project(self, project_id):
        project_dir = projects.get_project_dir(project_id)
        settings = projects.load_settings(project_dir)
        paths = compiler.output_paths(project_dir, settings)
        pdf_exists = os.path.isfile(paths["pdf"])

        self._send_json({
            "id": project_id,
            "settings": settings,
            "tree": projects.list_tree(project_dir),
            "pdf": pdf_exists,
            "pdf_version": int(os.path.getmtime(paths["pdf"]) * 1000) if pdf_exists else 0,
        })

    def api_update_settings(self, project_id):
        project_dir = projects.get_project_dir(project_id)
        settings = projects.update_settings(project_dir, self._read_json())
        self._send_json({"settings": settings})

    def api_duplicate_project(self, project_id):
        new_id = projects.duplicate_project(project_id)
        self._send_json({"id": new_id}, 201)

    def api_delete_project(self, project_id):
        projects.delete_project(project_id)
        self._send_json({"ok": True})

    def api_export_project(self, project_id):
        project_dir = projects.get_project_dir(project_id)
        settings = projects.load_settings(project_dir)
        data = projects.export_zip(project_dir)
        self._send_bytes(data, "application/zip", download_name=f"{settings['name']}.zip")

    # -----------------------------------------------------------------------
    # API berkas
    # -----------------------------------------------------------------------

    def api_tree(self, project_id):
        project_dir = projects.get_project_dir(project_id)
        self._send_json({"tree": projects.list_tree(project_dir)})

    def api_read_file(self, project_id):
        project_dir = projects.get_project_dir(project_id)
        relative_path = self._require_query("path")
        content = projects.read_text_file(project_dir, relative_path)
        self._send_json({"path": relative_path, "content": content})

    def api_write_file(self, project_id):
        project_dir = projects.get_project_dir(project_id)
        relative_path = self._require_query("path")
        content = self._read_body().decode("utf-8")
        projects.write_text_file(project_dir, relative_path, content)
        self._send_json({"ok": True})

    def api_raw_file(self, project_id):
        project_dir = projects.get_project_dir(project_id)
        relative_path = self._require_query("path")
        data = projects.read_binary_file(project_dir, relative_path)
        self._send_bytes(data, content_type_for(relative_path))

    def api_new_entry(self, project_id):
        project_dir = projects.get_project_dir(project_id)
        data = self._read_json()
        projects.create_entry(project_dir, data.get("path"), data.get("kind", "file"))
        self._send_json({"ok": True}, 201)

    def api_rename_entry(self, project_id):
        project_dir = projects.get_project_dir(project_id)
        data = self._read_json()
        projects.rename_entry(project_dir, data.get("from"), data.get("to"))
        self._send_json({"settings": projects.load_settings(project_dir)})

    def api_delete_entry(self, project_id):
        project_dir = projects.get_project_dir(project_id)
        data = self._read_json()
        projects.delete_entry(project_dir, data.get("path"))
        self._send_json({"ok": True})

    def api_upload(self, project_id):
        project_dir = projects.get_project_dir(project_id)
        relative_path = self._require_query("path")
        saved_path = projects.save_upload(project_dir, relative_path, self._read_body())
        self._send_json({"path": saved_path}, 201)

    def api_references(self, project_id):
        project_dir = projects.get_project_dir(project_id)
        self._send_json(projects.collect_references(project_dir))

    # -----------------------------------------------------------------------
    # API kompilasi dan SyncTeX
    # -----------------------------------------------------------------------

    def api_compile(self, project_id):
        result = compiler.compile_project(project_id)
        print(f"  Compile '{project_id}': {result['status']} ({result['duration_ms']} ms)")
        self._send_json(result)

    def api_pdf(self, project_id):
        data, _ = compiler.read_pdf(project_id)
        self._send_bytes(data, "application/pdf")

    def api_download_pdf(self, project_id):
        data, file_name = compiler.read_pdf(project_id)
        self._send_bytes(data, "application/pdf", download_name=file_name)

    def api_log(self, project_id):
        text = compiler.read_raw_log(project_id)
        self._send_bytes(text.encode("utf-8"), "text/plain; charset=utf-8")

    def api_synctex_forward(self, project_id):
        result = synctex.forward(
            project_id,
            self._require_query("file"),
            int(self._require_query("line")),
            int(self._query_value("column", "0")),
        )
        self._send_json(result)

    def api_synctex_reverse(self, project_id):
        result = synctex.reverse(
            project_id,
            int(self._require_query("page")),
            float(self._require_query("x")),
            float(self._require_query("y")),
        )
        self._send_json(result)


def _route(method, path_pattern, handler_name):
    return (method, re.compile(path_pattern), handler_name)


ROUTES = [
    _route("GET", r"/", "page_dashboard"),
    _route("GET", r"/favicon\.ico", "page_favicon"),
    _route("GET", r"/(?:project|proyek)/(?P<project_id>[a-z0-9][a-z0-9-]*)", "page_editor"),

    _route("GET", r"/api/info", "api_info"),
    _route("GET", r"/api/templates", "api_templates"),
    _route("POST", r"/api/shutdown", "api_shutdown"),

    _route("GET", r"/api/projects", "api_list_projects"),
    _route("POST", r"/api/projects", "api_create_project"),
    _route("POST", r"/api/projects/import", "api_import_project"),

    _route("GET", PROJECT_ROUTE, "api_project"),
    _route("DELETE", PROJECT_ROUTE, "api_delete_project"),
    _route("POST", PROJECT_ROUTE + r"/settings", "api_update_settings"),
    _route("POST", PROJECT_ROUTE + r"/duplicate", "api_duplicate_project"),
    _route("GET", PROJECT_ROUTE + r"/export", "api_export_project"),

    _route("GET", PROJECT_ROUTE + r"/tree", "api_tree"),
    _route("GET", PROJECT_ROUTE + r"/file", "api_read_file"),
    _route("PUT", PROJECT_ROUTE + r"/file", "api_write_file"),
    _route("GET", PROJECT_ROUTE + r"/raw", "api_raw_file"),
    _route("POST", PROJECT_ROUTE + r"/new", "api_new_entry"),
    _route("POST", PROJECT_ROUTE + r"/rename", "api_rename_entry"),
    _route("POST", PROJECT_ROUTE + r"/delete", "api_delete_entry"),
    _route("POST", PROJECT_ROUTE + r"/upload", "api_upload"),
    _route("GET", PROJECT_ROUTE + r"/references", "api_references"),

    _route("POST", PROJECT_ROUTE + r"/compile", "api_compile"),
    _route("GET", PROJECT_ROUTE + r"/pdf", "api_pdf"),
    _route("GET", PROJECT_ROUTE + r"/pdf/download", "api_download_pdf"),
    _route("GET", PROJECT_ROUTE + r"/log", "api_log"),
    _route("GET", PROJECT_ROUTE + r"/synctex/forward", "api_synctex_forward"),
    _route("GET", PROJECT_ROUTE + r"/synctex/reverse", "api_synctex_reverse"),
]


class SeraTexServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = False

    def handle_error(self, request, client_address):
        # Browser sering memutus koneksi lebih dulu (pindah halaman, PDF
        # dimuat ulang). Itu wajar, jadi tidak perlu mencetak jejak galat.
        error = sys.exc_info()[1]

        if isinstance(error, (ConnectionResetError, ConnectionAbortedError, BrokenPipeError)):
            return

        super().handle_error(request, client_address)


def create_server(preferred_port):
    """Membuat server di port pilihan, atau port berikutnya bila sedang dipakai."""
    last_error = None

    for port in range(preferred_port, preferred_port + config.PORT_ATTEMPTS):
        try:
            server = SeraTexServer((config.HOST, port), SeraTexHandler)
            return server, port
        except OSError as error:
            last_error = error

    raise RuntimeError(f"No free port found starting from {preferred_port}: {last_error}")
