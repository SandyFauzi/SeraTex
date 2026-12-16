"""
Server untuk tamu yang membuka proyek bersama dari laptop lain.

Tamu hanya bisa memakai proyek yang kodenya mereka masukkan. Daftar
proyek, pengaturan berbagi, dan tombol Shut down tidak tersedia di sini.
"""

import http.cookies
import ipaddress
import os

from . import VERSION
from . import config
from . import sharing
from .errors import ApiError
from .handler import PROJECT_ROUTES
from .handler import SeraTexHandler
from .handler import route


# Tanda masuk dikirim lagi oleh browser pada setiap request.
COOKIE_PREFIX = "seratex-"

GUEST_ROUTES = [
    route("GET", r"/(?:join(?:/[A-Za-z0-9]*)?)?", "page_join"),
    route("POST", r"/api/join", "api_join"),
] + PROJECT_ROUTES


class GuestHandler(SeraTexHandler):
    is_host = False

    # Koneksi yang diam lebih lama dari ini ditutup.
    timeout = 120

    def _routes(self):
        return GUEST_ROUTES

    def _check_host(self):
        """
        Hanya alamat IP yang diterima, bukan nama domain.

        Situs jahat bisa mengarahkan domainnya ke laptop ini (DNS
        rebinding), tetapi browser tetap mengirim nama domain itu di
        header Host.
        """
        address, _, port = self.headers.get("Host", "").rpartition(":")

        try:
            ipaddress.IPv4Address(address)
        except ValueError:
            raise ApiError(403, "Open this page with the link you received.")

        if port != str(self.server.server_address[1]):
            raise ApiError(403, "Host not allowed.")

    def _authorize(self, handler_name, project_id=None):
        # Halaman editor sendiri tidak memuat isi proyek.
        if project_id is None or handler_name == "page_editor":
            return

        if sharing.guest_name(project_id, self._identity(project_id)) is None:
            raise ApiError(401, "Enter the access code to open this project.")

    def _identity(self, project_id):
        cookies = http.cookies.SimpleCookie()

        try:
            cookies.load(self.headers.get("Cookie", ""))
        except http.cookies.CookieError:
            return None

        cookie = cookies.get(COOKIE_PREFIX + project_id)
        return cookie.value if cookie else None

    def _participant_name(self, project_id):
        return sharing.guest_name(project_id, self._identity(project_id))

    # -----------------------------------------------------------------------
    # Halaman dan API khusus tamu
    # -----------------------------------------------------------------------

    def page_join(self):
        self._serve_file(os.path.join(config.STATIC_DIR, "join.html"))

    def page_editor(self, project_id):
        self._serve_file(os.path.join(config.STATIC_DIR, "editor.html"))

    def api_join(self):
        data = self._read_json()
        address = self.client_address[0]
        project_id, token = sharing.join(address, data.get("code"), data.get("name"))
        cookie = f"{COOKIE_PREFIX}{project_id}={token}; Path=/; HttpOnly; SameSite=Strict"
        self._send_json({"project": project_id}, extra_headers=[("Set-Cookie", cookie)])

    def api_info(self):
        engine = config.detect_engine()
        self._send_json({"version": VERSION, "engine": {"available": engine["available"]}})
