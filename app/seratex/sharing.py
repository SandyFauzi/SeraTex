"""
Berbagi proyek lewat jaringan lokal: WiFi, kabel, hotspot, atau Bluetooth.

Bawaannya mati. Selama ada proyek yang dibagikan, SeraTex membuka server
kedua yang bisa dijangkau laptop lain di jaringan yang sama. Server itu
hanya melayani proyek yang dibagikan (lihat guest.py) dan ditutup begitu
proyek terakhir berhenti dibagikan.

Tamu masuk dengan kode akses enam karakter, lalu mendapat tanda masuk
acak yang disimpan browser sebagai cookie. Keduanya hanya ada di memori,
jadi tidak berlaku lagi setelah berbagi dihentikan.

Laptop lain menemukan proyek yang dibagikan lewat pertanyaan singkat
(UDP broadcast) yang dijawab dengan nama proyek dan nama pembaginya.
Kode akses tidak pernah dikirim dalam jawaban itu.
"""

import hmac
import ipaddress
import json
import secrets
import socket
import threading
import time

from . import config
from . import projects
from .errors import ApiError
from .live import LiveProject


# Tanpa huruf dan angka yang mirip satu sama lain (0/O, 1/I/L).
CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
CODE_LENGTH = 6

MAX_FAILED_CODES = 5
FAILED_CODE_PAUSE_SECONDS = 30

MAX_NAME_LENGTH = 40

DISCOVERY_QUESTION = b"SERATEX-NEARBY-1"
DISCOVERY_SECONDS = 1.2


class Share:
    def __init__(self, project_id, host_name):
        self.project_id = project_id
        self.host_name = host_name
        self.code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LENGTH))
        self.live = LiveProject(project_id)

        # tanda masuk -> nama tamu
        self.guests = {}


_lock = threading.RLock()
_shares = {}
_listener = None
_discovery_socket = None
_failed_codes = {}


# ---------------------------------------------------------------------------
# Memulai dan menghentikan
# ---------------------------------------------------------------------------

def clean_name(value, fallback):
    text = " ".join(str(value or "").split())
    return text[:MAX_NAME_LENGTH] or fallback


def start(project_id, host_name, create_listener):
    """create_listener: fungsi yang membuka server tamu di satu port."""
    with _lock:
        if project_id in _shares:
            return _shares[project_id]

        project_dir = projects.get_project_dir(project_id)
        projects.prepare_for_sharing(project_dir)

        if _listener is None:
            _open_listener(create_listener)

        share = Share(project_id, clean_name(host_name, "Host"))
        _shares[project_id] = share
        return share


def stop(project_id):
    with _lock:
        share = _shares.get(project_id)

        if share is None:
            return

        # Bila berkas gagal ditulis, proyek tetap dibagikan dan teksnya aman.
        share.live.flush()
        del _shares[project_id]
        share.live.close()

        if not _shares:
            _close_listener()


def stop_all():
    for project_id in list(_shares):
        stop(project_id)


def _open_listener(create_listener):
    global _listener
    last_error = None

    for port in range(config.SHARE_PORT, config.SHARE_PORT + config.PORT_ATTEMPTS):
        try:
            _listener = create_listener((config.SHARE_HOST, port))
            break
        except OSError as error:
            last_error = error

    if _listener is None:
        raise ApiError(503, f"Sharing could not be started: {last_error}")

    threading.Thread(target=_listener.serve_forever, daemon=True).start()
    _start_discovery()


def _close_listener():
    global _listener
    global _discovery_socket

    if _discovery_socket is not None:
        _discovery_socket.close()
        _discovery_socket = None

    if _listener is not None:
        _listener.shutdown()
        _listener.server_close()
        _listener = None


# ---------------------------------------------------------------------------
# Keterangan untuk pembagi
# ---------------------------------------------------------------------------

def get(project_id):
    return _shares.get(project_id)


def live_project(project_id):
    """Sesi bersama proyek ini, atau None bila tidak sedang dibagikan."""
    share = _shares.get(project_id)
    return share.live if share else None


def describe(project_id):
    share = _shares.get(project_id)

    if share is None:
        return {"shared": False}

    port = _listener.server_address[1]
    links = [f"http://{address}:{port}/join/{share.code}" for address in local_addresses()]
    return {"shared": True, "code": share.code, "links": links, "host": share.host_name}


def local_addresses():
    """Alamat IPv4 laptop ini, alamat jaringan utama di urutan pertama."""
    addresses = []

    # Tidak ada data yang dikirim; sistem hanya memilih kartu jaringan
    # yang akan dipakai untuk menuju alamat itu.
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
        try:
            probe.connect(("192.0.2.1", 9))
            addresses.append(probe.getsockname()[0])
        except OSError:
            pass

    try:
        addresses.extend(socket.gethostbyname_ex(socket.gethostname())[2])
    except OSError:
        pass

    usable = []

    for address in addresses:
        if address not in usable and not ipaddress.ip_address(address).is_loopback:
            usable.append(address)

    # 169.254.x.x dipakai Bluetooth atau kabel langsung tanpa router.
    usable.sort(key=lambda address: ipaddress.ip_address(address).is_link_local)
    return usable or ["127.0.0.1"]


# ---------------------------------------------------------------------------
# Tamu
# ---------------------------------------------------------------------------

def join(address, code, name):
    """Menukar kode akses dengan tanda masuk. Mengembalikan (proyek, tanda masuk)."""
    with _lock:
        failures, blocked_until = _failed_codes.get(address, (0, 0))

        if time.monotonic() < blocked_until:
            raise ApiError(429, "Too many wrong codes. Wait half a minute, then try again.")

        typed = str(code or "").strip().upper().encode("utf-8")

        for share in _shares.values():
            if hmac.compare_digest(typed, share.code.encode("utf-8")):
                _failed_codes.pop(address, None)
                token = secrets.token_urlsafe(24)
                share.guests[token] = clean_name(name, f"Guest {len(share.guests) + 1}")
                return share.project_id, token

        failures += 1

        if failures >= MAX_FAILED_CODES:
            _failed_codes[address] = (0, time.monotonic() + FAILED_CODE_PAUSE_SECONDS)
        else:
            _failed_codes[address] = (failures, 0)

        raise ApiError(403, "That code is not right. Check it on the host's screen.")


def guest_name(project_id, token):
    """Nama tamu pemegang tanda masuk ini, atau None bila tidak berlaku."""
    share = _shares.get(project_id)

    if share is None or not token:
        return None

    return share.guests.get(token)


# ---------------------------------------------------------------------------
# Menemukan proyek di sekitar
# ---------------------------------------------------------------------------

def _start_discovery():
    """Menjawab pertanyaan dari laptop lain. Tanpa ini tautan tetap bisa dipakai."""
    global _discovery_socket

    answering = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)

    try:
        answering.bind((config.SHARE_HOST, config.DISCOVERY_PORT))
    except OSError:
        answering.close()
        return

    _discovery_socket = answering
    threading.Thread(target=_answer_questions, args=[answering], daemon=True).start()


def _answer_questions(answering):
    while True:
        try:
            question, sender = answering.recvfrom(64)
        except ConnectionResetError:
            # Windows melaporkan di sini bila penanya sudah menutup soketnya.
            continue
        except OSError:
            return

        if question != DISCOVERY_QUESTION:
            continue

        with _lock:
            if _listener is None:
                return

            shared = []

            for share in _shares.values():
                settings = projects.load_settings(share.live.project_dir)
                shared.append({"project": settings["name"][:120], "host": share.host_name})

            answer = {"port": _listener.server_address[1], "shared": shared}

        try:
            answering.sendto(json.dumps(answer).encode("utf-8"), sender)
        except OSError:
            continue


def find_nearby():
    """Menanyakan ke jaringan lokal proyek apa saja yang sedang dibagikan."""
    own_addresses = local_addresses()
    sockets = []

    # Satu soket per kartu jaringan, agar WiFi, kabel, dan hotspot ditanya semua.
    for address in own_addresses:
        asking = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)

        try:
            asking.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
            asking.bind((address, 0))
            asking.sendto(DISCOVERY_QUESTION, ("255.255.255.255", config.DISCOVERY_PORT))
            asking.settimeout(0.05)
            sockets.append(asking)
        except OSError:
            asking.close()

    found = {}
    deadline = time.monotonic() + DISCOVERY_SECONDS

    while sockets and time.monotonic() < deadline:
        for asking in sockets:
            try:
                data, sender = asking.recvfrom(8192)
            except OSError:
                continue

            if sender[0] not in own_addresses:
                _read_answer(data, sender[0], found)

    for asking in sockets:
        asking.close()

    return list(found.values())


def _read_answer(data, address, found):
    """Jawaban datang dari laptop lain, jadi isinya diperiksa satu per satu."""
    try:
        answer = json.loads(data.decode("utf-8"))
        port = int(answer["port"])
        shared = list(answer["shared"])[:20]

        for item in shared:
            project = clean_name(item["project"], "Untitled project")
            host = clean_name(item["host"], "Host")
            found[(project, host, port)] = {
                "project": project,
                "host": host,
                "address": f"{address}:{port}",
                "link": f"http://{address}:{port}/join",
            }
    except (ValueError, KeyError, TypeError, AttributeError):
        return
