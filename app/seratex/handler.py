"""
The local HTTP server and its list of API routes.

Basic security:
  - This server only listens on 127.0.0.1 (it cannot be reached from the
    network). Shared projects are served by a separate server; see
    sharing.py and guest.py.
  - The Host header is checked to prevent DNS rebinding attacks.
  - Requests that change data must carry the X-SeraTex header. Other
    websites cannot add it without CORS permission, so they cannot make the
    browser change projects behind the user's back.
"""

import json
import mimetypes
import os
import queue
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
from . import sharing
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

# A small sign sent at intervals, to notice when a news connection is lost.
HEARTBEAT_SECONDS = 5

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

    # The owner of this computer uses this class; guests use GuestHandler.
    is_host = True

    # -----------------------------------------------------------------------
    # Entry points for each HTTP method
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
        """Discards a request body that the handler did not read (such as "{}" in
        POST /compile). Otherwise the leftover data would be read as the start of
        the next request on a keep-alive connection."""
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

            for route_method, pattern, handler_name in self._routes():
                if route_method != method:
                    continue

                match = pattern.fullmatch(path)

                if match:
                    self._authorize(handler_name, **match.groupdict())
                    handler = getattr(self, handler_name)
                    handler(**match.groupdict())
                    return

            if method == "GET" and path.startswith("/static/"):
                self._serve_static(path[len("/static/"):])
                return

            raise ApiError(404, "Address not found.")

        except ApiError as error:
            # The request body may not have been read, so the connection is
            # closed to keep the rest from being read as the next request.
            self.close_connection = True
            self._send_json({"error": error.message}, error.status)

        except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
            pass

        except Exception as error:
            traceback.print_exc()
            self._send_json({"error": f"Internal server error: {error}"}, 500)

    # -----------------------------------------------------------------------
    # Security
    # -----------------------------------------------------------------------

    def _routes(self):
        return ROUTES

    def _authorize(self, handler_name, project_id=None):
        """The owner of this computer may use every route; GuestHandler limits this."""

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
    # Helpers for requests and responses
    # -----------------------------------------------------------------------

    def log_message(self, format_string, *arguments):
        # Requests for static files and shared typing are not printed, to keep
        # the console readable.
        if "/static/" in self.path or "/live/" in self.path:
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

    def _send_bytes(self, data, content_type, status=200, download_name=None, extra_headers=()):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")

        if download_name:
            quoted = urllib.parse.quote(download_name)
            self.send_header("Content-Disposition", f"attachment; filename*=UTF-8''{quoted}")

        for name, value in extra_headers:
            self.send_header(name, value)

        self.end_headers()
        self.wfile.write(data)

    def _send_json(self, payload, status=200, extra_headers=()):
        # Letters outside ASCII are written as \uXXXX. Shared edits can contain
        # half an emoji, which cannot be written as UTF-8.
        data = json.dumps(payload).encode("ascii")
        self._send_bytes(data, "application/json; charset=utf-8", status, extra_headers=extra_headers)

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
    # Pages
    # -----------------------------------------------------------------------

    def page_dashboard(self):
        self._serve_file(os.path.join(config.STATIC_DIR, "index.html"))

    def page_editor(self, project_id):
        projects.get_project_dir(project_id)
        self._serve_file(os.path.join(config.STATIC_DIR, "editor.html"))

    def page_favicon(self):
        self._serve_file(os.path.join(config.STATIC_DIR, "img", "logo.svg"))

    # -----------------------------------------------------------------------
    # General API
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

        # shutdown() must be called from another thread, or it waits for itself.
        threading.Thread(target=self.server.shutdown, daemon=True).start()

    # -----------------------------------------------------------------------
    # Projects API
    # -----------------------------------------------------------------------

    def api_list_projects(self):
        found = projects.list_projects()

        for project in found:
            project["shared"] = sharing.get(project["id"]) is not None

        self._send_json({"projects": found})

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
            "live": sharing.live_project(project_id) is not None,
            "guest": not self.is_host,
        })

    def api_update_settings(self, project_id):
        project_dir = projects.get_project_dir(project_id)
        changes = self._read_json()
        live = sharing.live_project(project_id)

        if live:
            projects.check_shared_settings(changes)
            changes.pop("shell_escape", None)

        settings = projects.update_settings(project_dir, changes)

        if live:
            live.settings_changed(settings, self._client_id())

        self._send_json({"settings": settings})

    def api_duplicate_project(self, project_id):
        self._save_live_text(project_id)
        new_id = projects.duplicate_project(project_id)
        self._send_json({"id": new_id}, 201)

    def api_delete_project(self, project_id):
        if sharing.get(project_id):
            raise ApiError(409, "This project is being shared. Stop sharing it first.")

        projects.delete_project(project_id)
        self._send_json({"ok": True})

    def api_export_project(self, project_id):
        self._save_live_text(project_id)
        project_dir = projects.get_project_dir(project_id)
        settings = projects.load_settings(project_dir)
        data = projects.export_zip(project_dir)
        self._send_bytes(data, "application/zip", download_name=f"{settings['name']}.zip")

    # -----------------------------------------------------------------------
    # Files API
    # -----------------------------------------------------------------------

    def api_tree(self, project_id):
        project_dir = projects.get_project_dir(project_id)
        self._send_json({"tree": projects.list_tree(project_dir)})

    def api_read_file(self, project_id):
        project_dir = projects.get_project_dir(project_id)
        relative_path = self._require_query("path")
        live = sharing.live_project(project_id)

        if live:
            self._send_json(live.read_document(relative_path))
            return

        content = projects.read_text_file(project_dir, relative_path)
        self._send_json({"path": relative_path, "content": content})

    def api_write_file(self, project_id):
        project_dir = projects.get_project_dir(project_id)

        # An old tab, opened before the project was shared, sends the whole
        # file, which would overwrite what the others have written.
        if sharing.get(project_id):
            raise ApiError(409, "This project is now shared. Reload this page to keep editing.")

        relative_path = self._require_query("path")
        content = self._read_body().decode("utf-8")
        projects.write_text_file(project_dir, relative_path, content)
        self._send_json({"ok": True})

    def api_raw_file(self, project_id):
        project_dir = projects.get_project_dir(project_id)
        relative_path = self._require_query("path")
        data = projects.read_binary_file(project_dir, relative_path)
        content_type = content_type_for(relative_path)
        headers = []

        # HTML or SVG files in a project must not run scripts with the rights of
        # SeraTex. The browser's PDF viewer does not work under this rule.
        if content_type != "application/pdf":
            headers.append(("Content-Security-Policy", "sandbox"))

        self._send_bytes(data, content_type, extra_headers=headers)

    def api_new_entry(self, project_id):
        project_dir = projects.get_project_dir(project_id)
        data = self._read_json()
        projects.create_entry(project_dir, data.get("path"), data.get("kind", "file"))
        self._announce_files(project_id)
        self._send_json({"ok": True}, 201)

    def api_rename_entry(self, project_id):
        project_dir = projects.get_project_dir(project_id)
        data = self._read_json()
        live = sharing.live_project(project_id)

        if live:
            live.rename(data.get("from"), data.get("to"), self._client_id())
        else:
            projects.rename_entry(project_dir, data.get("from"), data.get("to"))

        self._send_json({"settings": projects.load_settings(project_dir)})

    def api_delete_entry(self, project_id):
        project_dir = projects.get_project_dir(project_id)
        data = self._read_json()
        live = sharing.live_project(project_id)

        if live:
            live.delete(data.get("path"), self._client_id())
        else:
            projects.delete_entry(project_dir, data.get("path"))

        self._send_json({"ok": True})

    def api_upload(self, project_id):
        project_dir = projects.get_project_dir(project_id)
        relative_path = self._require_query("path")
        data = self._read_body()
        saved_path = projects.save_upload(project_dir, relative_path, data)
        live = sharing.live_project(project_id)

        if live and projects.is_text_file(saved_path):
            live.replace_text(saved_path, projects.decode_text(data))

        self._announce_files(project_id)
        self._send_json({"path": saved_path}, 201)

    def api_references(self, project_id):
        project_dir = projects.get_project_dir(project_id)
        self._send_json(projects.collect_references(project_dir))

    # -----------------------------------------------------------------------
    # Compile and SyncTeX API
    # -----------------------------------------------------------------------

    def api_compile(self, project_id):
        is_manual = bool(self._read_json().get("manual"))
        live = sharing.live_project(project_id)

        if live:
            result = live.compile(self._client_id(), is_manual)
        else:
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


    # -----------------------------------------------------------------------
    # Sharing API (only for the owner of this computer)
    # -----------------------------------------------------------------------

    def api_share_status(self, project_id):
        self._send_json(sharing.describe(project_id))

    def api_share_start(self, project_id):
        # guest.py inherits from a class in this file, so it is imported here.
        from .guest import GuestHandler

        def create_listener(address):
            return SeraTexServer(address, GuestHandler)

        name = self._read_json().get("name")
        sharing.start(project_id, name, create_listener)
        print(f"  Sharing '{project_id}' on the local network.")
        self._send_json(sharing.describe(project_id))

    def api_share_stop(self, project_id):
        sharing.stop(project_id)
        print(f"  Stopped sharing '{project_id}'.")
        self._send_json(sharing.describe(project_id))

    def api_nearby(self):
        self._send_json({"nearby": sharing.find_nearby()})

    # -----------------------------------------------------------------------
    # API for editing together
    # -----------------------------------------------------------------------

    def _identity(self, project_id):
        """Identifies the owner of a connection, so no one can pose as someone else."""
        return "host"

    def _participant_name(self, project_id):
        return sharing.get(project_id).host_name

    def _client_id(self):
        return self.headers.get("X-SeraTex-Client") or None

    def _require_live(self, project_id):
        live = sharing.live_project(project_id)

        if live is None:
            raise ApiError(410, "This project is no longer shared.")

        return live

    def _save_live_text(self, project_id):
        live = sharing.live_project(project_id)

        if live:
            live.flush()

    def _announce_files(self, project_id):
        live = sharing.live_project(project_id)

        if live:
            live.files_changed(self._client_id())

    def api_live_events(self, project_id):
        live = self._require_live(project_id)
        client_id = self._require_query("client")
        identity = self._identity(project_id)
        name = self._participant_name(project_id)
        events = live.connect(client_id, identity, name, self.is_host)

        try:
            self.close_connection = True
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Connection", "close")
            self.end_headers()
            self.wfile.write(b"retry: 1000\n\n")

            while True:
                try:
                    event = events.get(timeout=HEARTBEAT_SECONDS)
                except queue.Empty:
                    self.wfile.write(b": heartbeat\n\n")
                    continue

                if event is None:
                    break

                self.wfile.write(b"data: " + json.dumps(event).encode("ascii") + b"\n\n")
        finally:
            live.disconnect(client_id, events)

    def api_live_edit(self, project_id):
        live = self._require_live(project_id)
        live.edit(self._client_id(), self._identity(project_id), self._read_json())
        self._send_json({"ok": True})

    def api_live_cursor(self, project_id):
        live = self._require_live(project_id)
        live.move_cursor(self._client_id(), self._identity(project_id), self._read_json())
        self._send_json({"ok": True})

    def api_live_leave(self, project_id):
        live = self._require_live(project_id)
        live.leave(self._client_id(), self._identity(project_id))
        self._send_json({"ok": True})

    def api_live_document(self, project_id):
        live = self._require_live(project_id)
        document_id = int(self._require_query("document"))
        self._send_json({"path": live.path_of(document_id)})

    def api_live_changes(self, project_id):
        live = self._require_live(project_id)
        document_id = int(self._require_query("document"))
        version = int(self._require_query("version"))
        self._send_json({"changes": live.changes_since(document_id, version)})


def route(method, path_pattern, handler_name):
    return (method, re.compile(path_pattern), handler_name)


HOST_ROUTES = [
    route("GET", r"/", "page_dashboard"),

    route("GET", r"/api/templates", "api_templates"),
    route("POST", r"/api/shutdown", "api_shutdown"),

    route("GET", r"/api/projects", "api_list_projects"),
    route("POST", r"/api/projects", "api_create_project"),
    route("POST", r"/api/projects/import", "api_import_project"),

    route("DELETE", PROJECT_ROUTE, "api_delete_project"),
    route("POST", PROJECT_ROUTE + r"/duplicate", "api_duplicate_project"),

    route("GET", PROJECT_ROUTE + r"/share", "api_share_status"),
    route("POST", PROJECT_ROUTE + r"/share", "api_share_start"),
    route("DELETE", PROJECT_ROUTE + r"/share", "api_share_stop"),
    route("GET", r"/api/nearby", "api_nearby"),
]

# Routes that guests can use too, after their access token is checked.
PROJECT_ROUTES = [
    route("GET", r"/favicon\.ico", "page_favicon"),
    route("GET", r"/project/(?P<project_id>[a-z0-9][a-z0-9-]*)", "page_editor"),
    route("GET", r"/api/info", "api_info"),

    route("GET", PROJECT_ROUTE, "api_project"),
    route("POST", PROJECT_ROUTE + r"/settings", "api_update_settings"),
    route("GET", PROJECT_ROUTE + r"/export", "api_export_project"),

    route("GET", PROJECT_ROUTE + r"/tree", "api_tree"),
    route("GET", PROJECT_ROUTE + r"/file", "api_read_file"),
    route("PUT", PROJECT_ROUTE + r"/file", "api_write_file"),
    route("GET", PROJECT_ROUTE + r"/raw", "api_raw_file"),
    route("POST", PROJECT_ROUTE + r"/new", "api_new_entry"),
    route("POST", PROJECT_ROUTE + r"/rename", "api_rename_entry"),
    route("POST", PROJECT_ROUTE + r"/delete", "api_delete_entry"),
    route("POST", PROJECT_ROUTE + r"/upload", "api_upload"),
    route("GET", PROJECT_ROUTE + r"/references", "api_references"),

    route("POST", PROJECT_ROUTE + r"/compile", "api_compile"),
    route("GET", PROJECT_ROUTE + r"/pdf", "api_pdf"),
    route("GET", PROJECT_ROUTE + r"/pdf/download", "api_download_pdf"),
    route("GET", PROJECT_ROUTE + r"/log", "api_log"),
    route("GET", PROJECT_ROUTE + r"/synctex/forward", "api_synctex_forward"),
    route("GET", PROJECT_ROUTE + r"/synctex/reverse", "api_synctex_reverse"),

    route("GET", PROJECT_ROUTE + r"/live/events", "api_live_events"),
    route("GET", PROJECT_ROUTE + r"/live/changes", "api_live_changes"),
    route("GET", PROJECT_ROUTE + r"/live/document", "api_live_document"),
    route("POST", PROJECT_ROUTE + r"/live/edit", "api_live_edit"),
    route("POST", PROJECT_ROUTE + r"/live/cursor", "api_live_cursor"),
    route("POST", PROJECT_ROUTE + r"/live/leave", "api_live_leave"),
]

ROUTES = HOST_ROUTES + PROJECT_ROUTES


class SeraTexServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = False

    def handle_error(self, request, client_address):
        # Browsers often close a connection early (leaving the page, reloading
        # the PDF). That is normal, so no traceback is printed.
        error = sys.exc_info()[1]

        if isinstance(error, (ConnectionResetError, ConnectionAbortedError, BrokenPipeError)):
            return

        super().handle_error(request, client_address)


def create_server(preferred_port):
    """Opens the server on the chosen port, or on the next one that is free."""
    last_error = None

    for port in range(preferred_port, preferred_port + config.PORT_ATTEMPTS):
        try:
            server = SeraTexServer((config.HOST, port), SeraTexHandler)
            return server, port
        except OSError as error:
            last_error = error

    raise RuntimeError(f"No free port found starting from {preferred_port}: {last_error}")
