"""LAN sharing proxy for selected InfinityOS modules.

The main API stays on 127.0.0.1:8787.  This module can start a second HTTP
listener on 0.0.0.0:<port> that proxies only the selected app pages and API
prefixes.  A separate random token protects the listener; the local API token
never leaves the machine.
"""
from __future__ import annotations

import html
import http.client
import json
import os
import posixpath
import secrets
import socket
import subprocess
import threading
import time
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from . import core

SETTINGS_PATH = core.DATA_DIR / "sharing.json"
DEFAULT_PORT = 8788
DEFAULT_SETTINGS = {
    "enabled": False,
    "port": DEFAULT_PORT,
    "modules": ["media"],
    "whole_shell": False,
    "token": "",
}

MODULES = {
    "media": {
        "label": "Медиа",
        "pages": ["/apps/media", "/apps/media.html", "/mediastore", "/downloads", "/miniplayer"],
        "prefixes": ["/api/media/", "/api/photos/", "/api/torrent/"],
    },
    "books": {
        "label": "Книги",
        "pages": ["/apps/books", "/apps/books.html"],
        "prefixes": ["/api/books/", "/api/collection/"],
    },
    "notes": {
        "label": "Заметки",
        "pages": ["/apps/notes", "/apps/notes.html", "/notes", "/apps/notes_edit.html"],
        "prefixes": ["/api/notes/"],
    },
    "calendar": {
        "label": "Календарь",
        "pages": ["/apps/calendar", "/apps/calendar.html"],
        "prefixes": ["/api/calendar/"],
    },
    "zim": {
        "label": "ZIM-библиотека",
        "pages": ["/apps/zim", "/apps/zim.html", "/zim", "/zim/view", "/apps/zim_view.html"],
        "prefixes": ["/api/zim/"],
    },
    "kb": {
        "label": "База знаний",
        "pages": ["/apps/kb", "/apps/kb.html"],
        "prefixes": ["/api/kb/"],
    },
    "docker": {
        "label": "Docker",
        "pages": ["/apps/docker", "/apps/docker.html"],
        "prefixes": ["/api/docker/", "/docker/api/"],
    },
    "files": {
        "label": "Файлы",
        "pages": ["/apps/files", "/apps/files.html", "/filemanager"],
        "prefixes": ["/api/files/", "/filemanager/"],
    },
    "store": {
        "label": "Магазин приложений",
        "pages": ["/apps/store", "/apps/store.html"],
        "prefixes": ["/api/store/"],
    },
    "screenshots": {
        "label": "Скриншоты",
        "pages": ["/apps/screenshots", "/apps/screenshots.html", "/screenshots"],
        "prefixes": ["/api/screenshots/"],
    },
    "snapshots": {
        "label": "Снимки системы",
        "pages": ["/apps/snapshots", "/apps/snapshots.html"],
        "prefixes": ["/api/snapshots/"],
    },
    "portproton": {
        "label": "PortProton",
        "pages": ["/apps/portproton", "/apps/portproton.html"],
        "prefixes": ["/api/portproton/"],
    },
}

SHARED_PREFIXES = (
    "/static/",
    "/assets/",
    "/vendor/",
    "/custom/",
    "/wallpaper-fs/",
    "/api/icons",
    "/api/wallpaper/file",
)

_LOCK = threading.Lock()
_STATE = {
    "enabled": False,
    "port": DEFAULT_PORT,
    "modules": ["media"],
    "whole_shell": False,
    "token": "",
}
_SERVER = None
_THREAD = None
_LAST_ERROR = ""


def _load():
    try:
        data = json.loads(SETTINGS_PATH.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        data = {}
    if not isinstance(data, dict):
        data = {}
    merged = dict(DEFAULT_SETTINGS)
    merged.update({key: data[key] for key in DEFAULT_SETTINGS if key in data})
    return merged


def _save(data):
    try:
        SETTINGS_PATH.parent.mkdir(parents=True, exist_ok=True)
        tmp = SETTINGS_PATH.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
        os.replace(tmp, SETTINGS_PATH)
        try:
            os.chmod(SETTINGS_PATH, 0o600)
        except OSError:
            pass
    except OSError:
        pass


def _normalise_modules(value):
    if not isinstance(value, (list, tuple, set)):
        return []
    modules = []
    for item in value:
        name = str(item or "").strip()
        if name == "all":
            return ["all"]
        if name in MODULES and name not in modules:
            modules.append(name)
    return modules


def settings():
    data = _load()
    changed = False
    if not str(data.get("token") or "").strip():
        data["token"] = secrets.token_urlsafe(24)
        changed = True
    try:
        data["port"] = int(data.get("port") or DEFAULT_PORT)
    except (TypeError, ValueError):
        data["port"] = DEFAULT_PORT
    if data["port"] < 1024 or data["port"] > 65535:
        data["port"] = DEFAULT_PORT
    data["enabled"] = bool(data.get("enabled"))
    data["whole_shell"] = bool(data.get("whole_shell"))
    data["modules"] = _normalise_modules(data.get("modules"))
    if changed:
        _save(data)
    return data


def _lan_ips():
    ips = []
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if (ip and not ip.startswith("127.") and not ip.startswith("169.254.")
                    and ip not in ips):
                ips.append(ip)
    except OSError:
        pass
    if not ips:
        try:
            out = subprocess.run(["hostname", "-I"], capture_output=True,
                                 text=True, timeout=3).stdout
            for ip in out.split():
                if not ip.startswith("127.") and ip not in ips:
                    ips.append(ip)
        except Exception:  # noqa: BLE001
            pass
    return ips or ["127.0.0.1"]


def status():
    data = settings()
    urls = [
        "http://%s:%d/?token=%s" % (ip, data["port"], urllib.parse.quote(data["token"]))
        for ip in _lan_ips()
    ]
    return {
        "ok": True,
        "enabled": data["enabled"],
        "port": data["port"],
        "modules": data["modules"],
        "whole_shell": data["whole_shell"],
        "token": data["token"],
        "running": _SERVER is not None,
        "urls": urls,
        "available": list(MODULES),
        "error": _LAST_ERROR,
    }


def _stop_locked():
    global _SERVER, _THREAD
    if _SERVER is None:
        return
    try:
        _SERVER.shutdown()
    except Exception:  # noqa: BLE001
        pass
    try:
        _SERVER.server_close()
    except Exception:  # noqa: BLE001
        pass
    _SERVER = None
    _THREAD = None


def apply():
    global _SERVER, _THREAD, _LAST_ERROR
    with _LOCK:
        _stop_locked()
        data = settings()
        _STATE.update({
            "enabled": data["enabled"],
            "port": data["port"],
            "modules": list(data["modules"]),
            "whole_shell": data["whole_shell"],
            "token": data["token"],
        })
        _LAST_ERROR = ""
        if not data["enabled"]:
            return
        try:
            server = ThreadingHTTPServer(("0.0.0.0", data["port"]), SharingHandler)
        except OSError as exc:
            _LAST_ERROR = "Не удалось занять порт %d: %s" % (data["port"], exc)
            return
        server.daemon_threads = True
        _SERVER = server
        _THREAD = threading.Thread(target=server.serve_forever,
                                   name="infinity-sharing", daemon=True)
        _THREAD.start()


def start_if_enabled():
    apply()


def save_settings(payload):
    payload = payload if isinstance(payload, dict) else {}
    data = settings()
    if "enabled" in payload:
        data["enabled"] = bool(payload.get("enabled"))
    if "whole_shell" in payload:
        data["whole_shell"] = bool(payload.get("whole_shell"))
    if "modules" in payload:
        data["modules"] = _normalise_modules(payload.get("modules"))
    if "port" in payload:
        try:
            port = int(payload.get("port") or DEFAULT_PORT)
        except (TypeError, ValueError):
            return {"ok": False, "error": "Порт должен быть числом"}
        if port < 1024 or port > 65535:
            return {"ok": False, "error": "Порт должен быть от 1024 до 65535"}
        data["port"] = port
    token = str(payload.get("token") or "").strip()
    if token:
        if len(token) < 8:
            return {"ok": False, "error": "Код доступа слишком короткий"}
        data["token"] = token
    _save(data)
    apply()
    result = status()
    if _LAST_ERROR:
        result["ok"] = False
        result["error"] = _LAST_ERROR
    return result


def regenerate_token():
    data = settings()
    data["token"] = secrets.token_urlsafe(24)
    _save(data)
    apply()
    return status()


def _token_ok(value, expected):
    return bool(value) and bool(expected) and secrets.compare_digest(str(value), str(expected))


def _allowed(path, modules):
    if path in ("/", "/favicon.ico"):
        return True
    for prefix in SHARED_PREFIXES:
        if path == prefix.rstrip("/") or path.startswith(prefix):
            return True
    selected = set(MODULES) if "all" in modules else set(modules)
    for name in selected:
        info = MODULES.get(name)
        if info is None:
            continue
        if path in info["pages"]:
            return True
        for prefix in info["prefixes"]:
            if path == prefix.rstrip("/") or path.startswith(prefix):
                return True
    return False


def _page(title, body):
    return (
        "<!doctype html><html lang=\"ru\"><head><meta charset=\"utf-8\">"
        "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">"
        "<title>%s</title><style>"
        "body{margin:0;min-height:100vh;display:grid;place-items:center;"
        "background:#070b14;color:#e8ecff;font:15px/1.5 system-ui,sans-serif}"
        ".card{width:min(720px,calc(100%% - 32px));padding:28px;border:1px solid #27324a;"
        "border-radius:18px;background:#101827;box-shadow:0 24px 70px #0008}"
        "h1{margin:0 0 8px;font-size:24px}p{color:#9aa7c2}"
        "a{display:block;margin:8px 0;padding:12px 14px;border:1px solid #2b3853;"
        "border-radius:10px;color:#e8ecff;text-decoration:none;background:#0c1422}"
        "a:hover{border-color:#67d7e8}code{color:#67d7e8;word-break:break-all}"
        "input{width:100%%;box-sizing:border-box;margin:10px 0;padding:11px 12px;"
        "border:1px solid #2b3853;border-radius:10px;background:#0c1422;color:#e8ecff}"
        "button{padding:10px 16px;border:0;border-radius:10px;background:#67d7e8;"
        "color:#061018;font-weight:700;cursor:pointer}"
        "</style></head><body><div class=\"card\"><h1>%s</h1>%s</div></body></html>"
        % (html.escape(title), html.escape(title), body)
    )


class SharingHandler(BaseHTTPRequestHandler):
    server_version = "InfinityOS-Sharing/1.0"
    protocol_version = "HTTP/1.0"

    def log_message(self, fmt, *args):
        pass

    def do_GET(self):
        self._handle("GET")

    def do_HEAD(self):
        self._handle("HEAD")

    def do_POST(self):
        self._handle("POST")

    def do_PUT(self):
        self._handle("PUT")

    def do_PATCH(self):
        self._handle("PATCH")

    def do_DELETE(self):
        self._handle("DELETE")

    def _cookie_token(self):
        cookie = self.headers.get("Cookie") or ""
        for part in cookie.split(";"):
            key, _, value = part.strip().partition("=")
            if key == "infinity_sharing":
                return value
        return ""

    def _send_html(self, status, title, body):
        data = _page(title, body).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(data)

    def _login_page(self, path, invalid):
        action = html.escape(path or "/")
        message = (
            "<p>Неверный код доступа.</p>" if invalid
            else "<p>Введите код из Настройки → Общий доступ.</p>"
        )
        self._send_html(
            401,
            "InfinityOS — Общий доступ",
            "<p>%s</p><form method=\"get\" action=\"%s\">"
            "<input name=\"token\" type=\"password\" autofocus placeholder=\"Код доступа\">"
            "<button type=\"submit\">Открыть</button></form>" % (message, action),
        )

    def _error_page(self, status, message):
        self._send_html(status, "InfinityOS — Общий доступ", "<p>%s</p>" % html.escape(message))

    def _index_page(self, state, token):
        modules = state["modules"]
        selected = list(MODULES) if "all" in modules else [m for m in modules if m in MODULES]
        links = []
        for name in selected:
            info = MODULES[name]
            page = info["pages"][0] if info["pages"] else "/"
            href = "%s?token=%s" % (page, urllib.parse.quote(token))
            links.append(
                "<a href=\"%s\">%s</a>" % (html.escape(href), html.escape(info["label"]))
            )
        if not links:
            links.append("<p>Модули не выбраны. Включите их в Настройки → Общий доступ.</p>")
        self._send_html(
            200,
            "InfinityOS — Общий доступ",
            "<p>Выберите модуль:</p>%s" % "".join(links),
        )

    def _handle(self, method):
        state = dict(_STATE)
        parsed = urllib.parse.urlparse(self.path)
        # Decode twice and normalise before matching.  The upstream server
        # normalises the path too, so an unnormalised prefix such as
        # /wallpaper-fs/../api/config would otherwise become a full API call.
        path = urllib.parse.unquote(urllib.parse.unquote(parsed.path or "/"))
        if "\x00" in path:
            self._error_page(400, "Некорректный путь.")
            return
        path = posixpath.normpath(path)
        if not path.startswith("/") or path.startswith("//") or ".." in path.split("/"):
            self._error_page(403, "Некорректный путь.")
            return
        parsed = parsed._replace(path=path)
        query = urllib.parse.parse_qs(parsed.query, keep_blank_values=True)
        token = (
            (query.get("token", [""])[0] or "").strip()
            or (self.headers.get("X-Infinity-Sharing") or "").strip()
            or self._cookie_token().strip()
        )
        if not _token_ok(token, state.get("token", "")):
            self._login_page(path, invalid=token != "")
            return
        if path == "/favicon.ico":
            self.send_response(204)
            self.end_headers()
            return
        if path == "/" and not state.get("whole_shell"):
            self._index_page(state, token)
            return
        if not state.get("whole_shell") and not _allowed(path, state.get("modules") or []):
            self._error_page(403, "Этот модуль не открыт для общего доступа.")
            return
        self._proxy(method, parsed, state)

    def _proxy(self, method, parsed, state):
        body = b""
        length = self.headers.get("Content-Length")
        if method in ("POST", "PUT", "PATCH", "DELETE") and length:
            try:
                size = int(length)
            except ValueError:
                size = 0
            if size > 64 * 1024 * 1024:
                self._error_page(413, "Слишком большое тело запроса.")
                return
            if size > 0:
                body = self.rfile.read(size)
        headers = {}
        for key, value in self.headers.items():
            lower = key.lower()
            if lower in (
                "host", "connection", "content-length", "transfer-encoding",
                "x-infinity-token", "x-infinity-sharing", "origin", "referer",
                "cookie",
            ):
                continue
            headers[key] = value
        headers["Host"] = "127.0.0.1:8787"
        headers["X-Infinity-Token"] = core.api_token()
        if self.headers.get("Origin"):
            headers["Origin"] = "http://127.0.0.1:8787"
        if self.headers.get("Referer"):
            headers["Referer"] = "http://127.0.0.1:8787/"
        target = parsed.path or "/"
        if parsed.query:
            target += "?" + parsed.query
        conn = http.client.HTTPConnection("127.0.0.1", 8787, timeout=300)
        try:
            conn.request(method, target, body=body if body else None, headers=headers)
            response = conn.getresponse()
            self.send_response(response.status, response.reason)
            for key, value in response.getheaders():
                lower = key.lower()
                if lower in ("transfer-encoding", "connection", "content-length",
                             "set-cookie", "set-cookie2"):
                    if lower == "content-length":
                        self.send_header(key, value)
                    continue
                self.send_header(key, value)
            self.send_header(
                "Set-Cookie",
                "infinity_sharing=%s; Path=/; HttpOnly; SameSite=Lax" % state.get("token", ""),
            )
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("Connection", "close")
            self.end_headers()
            self.close_connection = True
            if method != "HEAD":
                while True:
                    chunk = response.read(65536)
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    self.wfile.flush()
        except (OSError, http.client.HTTPException):
            self._error_page(502, "Локальный API недоступен.")
        finally:
            conn.close()
