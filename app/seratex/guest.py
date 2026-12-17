"""
The server for guests who open a shared project from another computer.

Guests can only use the project whose code they entered. The project list,
the sharing controls, and the Shut down button are not available here.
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


# The browser sends this access token again with every request.
COOKIE_PREFIX = "seratex-"

GUEST_ROUTES = [
    route("GET", r"/(?:join(?:/[A-Za-z0-9]*)?)?", "page_join"),
    route("POST", r"/api/join", "api_join"),
] + PROJECT_ROUTES


class GuestHandler(SeraTexHandler):
    is_host = False

    # Connections that stay silent for longer than this are closed.
    timeout = 120

    def _routes(self):
        return GUEST_ROUTES

    def _check_host(self):
        """
        Accepts only IP addresses, not domain names.

        A malicious website can point its domain at this computer (DNS
        rebinding), but the browser still sends that domain name in the Host
        header.
        """
        address, _, port = self.headers.get("Host", "").rpartition(":")

        try:
            ipaddress.IPv4Address(address)
        except ValueError:
            raise ApiError(403, "Open this page with the link you received.")

        if port != str(self.server.server_address[1]):
            raise ApiError(403, "Host not allowed.")

    def _authorize(self, handler_name, project_id=None):
        # The editor page itself contains nothing from the project.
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
    # Pages and API for guests only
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
