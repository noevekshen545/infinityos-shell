"""HTTP API и статика Infinity OS shell (127.0.0.1:8787)."""
import base64
import datetime
import gzip
import hashlib
import importlib
import json
import mimetypes
import os
import posixpath
import re
import secrets
import shutil
import socket
import sys
import threading
import time
import urllib.parse
import urllib.request
from collections import OrderedDict
from html import escape as _escape
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

class _LazyModule:
    """Ленивый импорт тяжёлого модуля при первом обращении (B4)."""

    def __init__(self, name, package):
        object.__setattr__(self, "_name", name)
        object.__setattr__(self, "_package", package)
        object.__setattr__(self, "_module", None)

    def _load(self):
        module = object.__getattribute__(self, "_module")
        if module is None:
            module = importlib.import_module(
                "." + object.__getattribute__(self, "_name"),
                object.__getattribute__(self, "_package"))
            object.__setattr__(self, "_module", module)
        return module

    def __getattr__(self, name):
        return getattr(self._load(), name)

    def __setattr__(self, name, value):
        setattr(self._load(), name, value)


from . import security_state
from . import fractique
from . import speech_models as speech_models_mod
from . import kb_chat
from . import agentai_compat as agentai, ai_answers, ai_bridge, apps_store, books as books_mod, books_compat, calendar_store as calendar_mod, clipboard, collection, core, custom as custom_mod, docker_ui, events, extensions as ext_mod, filemanager_compat as fm_compat, files, fm_ai_tasks, hermes_update, html_viewer, mcp_server, media as media_mod, notes, notifications, quick_notes, recording, screenshots, snapshots, security, updates, system_update, model_catalog, vault, firewall, disk_crypto, speech_global, system, tray as tray_mod, widgets as widgets_mod, workspace as workspace_mod, de_tools, logs, mpris, file_index, session, profiles, appearance_auto, monitor_extras, privacy, recent, autostart, audio_streams, oobe, labs, scanner, network_extras, colord, gamemode, flatpak_extras, osk, bluetooth_extras, udisks_extras, optimizer, service, storage, programs, protondb, vm, userwiki, lan, social, tools, translator, ytdlp
from . import education as education_mod

# B4: тяжёлые модули не импортируются на старте. Proxy загружает их при
# первом обращении к атрибуту (страницы/маршруты, которые реально нужны).
from . import sharing
from . import wallpaper_theme

agent = _LazyModule("agent", __package__)
docker_mod = _LazyModule("docker", __package__)
knowledge = _LazyModule("knowledge", __package__)
photos = _LazyModule("photos", __package__)
portproton_mod = _LazyModule("portproton", __package__)
speech_mod = _LazyModule("speech", __package__)
torrent = _LazyModule("torrent", __package__)
zim_mod = _LazyModule("zim", __package__)

PORT = int(os.environ.get("INFINITY_PORT", "8787"))

AUTH_TOKEN = core.api_token()
API_ORIGINS = {"http://127.0.0.1:%d" % PORT, "http://localhost:%d" % PORT}

# A7: байты иконок не читаются с диска на каждый запрос. Ключ включает
# путь+mtime+size, поэтому обновление файла автоматически инвалидирует запись.
_ICON_CACHE = OrderedDict()
_ICON_CACHE_LOCK = threading.Lock()
_ICON_CACHE_MAX = 192


def _icon_cache_get(key):
    with _ICON_CACHE_LOCK:
        data = _ICON_CACHE.get(key)
        if data is not None:
            _ICON_CACHE.move_to_end(key)
        return data


def _icon_cache_put(key, data):
    with _ICON_CACHE_LOCK:
        _ICON_CACHE[key] = data
        _ICON_CACHE.move_to_end(key)
        while len(_ICON_CACHE) > _ICON_CACHE_MAX:
            _ICON_CACHE.popitem(last=False)


def _bytes_etag(data):
    return '"%s"' % hashlib.sha1(data).hexdigest()[:20]


# A9: rate-limit и audit для мутирующих запросов. Ключ — хэш токена+путь,
# сам токен в память/лог не попадает.
_RATE_LOCK = threading.Lock()
_RATE_HITS = {}
_RATE_WINDOW = 60.0
_RATE_DEFAULT = 240
_RATE_SENSITIVE = 60
_SENSITIVE_MUTATIONS = (
    "/api/files", "/api/clipboard", "/api/power", "/api/agent/sudo",
    "/api/screenshots", "/api/system/",
)
# I3: на локскрине не отдаём содержимое рабочих данных даже с валидной
# cookie. Domicile рисует отдельный экран блокировки, оболочка за ним не используется.
_LOCKED_PREFIXES = (
    "/api/notifications", "/api/clipboard", "/api/screenshots",
    "/api/files", "/api/tray",
    "/api/mpris", "/api/media", "/api/notes", "/api/books", "/api/kb",
    "/api/qdrant", "/api/agent", "/api/ai", "/api/record", "/api/photos",
    "/api/speech", "/api/quick-notes", "/api/calendar", "/api/logs",
    "/api/html", "/api/wget", "/api/protondb", "/api/ask-agent",
    "/html/library", "/api/offline", "/api/collection", "/api/bookmarks",
    "/api/book-folders", "/api/book-categories", "/api/custom-mode",
    "/api/zim", "/api/stats", "/api/vault", "/api/security", "/api/storage",
    "/api/updates", "/api/system", "/api/config", "/docker/api", "/agentai/api",
    "/filemanager/",
)


def _locked_path(path):
    return any(str(path).startswith(prefix) for prefix in _LOCKED_PREFIXES)
_AUDIT_PATH = Path(os.path.expanduser(
    "~/.local/share/infinityos/audit.log"))
_AUDIT_LOCK = threading.Lock()


def _rate_ok(token, path):
    try:
        key = (hashlib.sha1((token or "").encode("utf-8")).hexdigest()[:16],
               path.split("?", 1)[0])
    except Exception:
        key = ("", path)
    limit = (_RATE_SENSITIVE if any(part in path for part in _SENSITIVE_MUTATIONS)
             else _RATE_DEFAULT)
    now = time.time()
    with _RATE_LOCK:
        hits = _RATE_HITS.get(key)
        if hits is None:
            hits = []
            _RATE_HITS[key] = hits
        cutoff = now - _RATE_WINDOW
        hits[:] = [stamp for stamp in hits if stamp >= cutoff]
        if len(hits) >= limit:
            return False
        hits.append(now)
        if len(_RATE_HITS) > 4096:
            stale = [k for k, v in _RATE_HITS.items()
                     if not v or v[-1] < cutoff]
            for k in stale[:1024]:
                _RATE_HITS.pop(k, None)
    return True


def _audit(action, path="", method="", ok=True):
    """Пишет JSONL в audit.log с ротацией; токены/тела не логируются."""
    try:
        _AUDIT_PATH.parent.mkdir(parents=True, exist_ok=True)
        line = json.dumps({
            "ts": datetime.datetime.now(datetime.timezone.utc).isoformat(),
            "action": str(action)[:80],
            "method": str(method)[:16],
            "path": str(path.split("?", 1)[0])[:300],
            "ok": bool(ok),
            "uid": os.getuid() if hasattr(os, "getuid") else None,
        }, ensure_ascii=False)
        with _AUDIT_LOCK:
            try:
                if _AUDIT_PATH.exists() and _AUDIT_PATH.stat().st_size > 5 * 1024 * 1024:
                    rotated = _AUDIT_PATH.with_suffix(".log.1")
                    try:
                        rotated.unlink()
                    except OSError:
                        pass
                    _AUDIT_PATH.replace(rotated)
            except OSError:
                pass
            with _AUDIT_PATH.open("a", encoding="utf-8") as fh:
                fh.write(line + "\n")
            try:
                os.chmod(_AUDIT_PATH, 0o600)
            except OSError:
                pass
        logs.write("audit", action=action, path=path, method=method, ok=ok)
    except Exception:
        pass

MENU_CALLBACK = None
MENU_CLOSE_CALLBACK = None
OPEN_CALLBACK = None
POWER_CALLBACK = None
RESTART_CALLBACK = None
SHELL_RELOAD_UI_CALLBACK = None
WORKSPACES_CALLBACK = None
RESUME_CALLBACK = None
THEME_SYNC_CALLBACK = None
RELOAD_CALLBACK = None
MINI_STATE_CALLBACK = None
MINI_CALLBACK = None
WINDOW_CALLBACK = None
# T1: мгновенное применение темы. Раньше док узнавал о смене темы только
# на своём опросе /api/config (раз в 15 с), поэтому меню и верхняя полоса
# перекрашивались сразу, а док — через несколько секунд.
THEME_CALLBACK = None
# Закрепление приложений меняет только переданный список (по умолчанию
# home.pinned). Отдельный лёгкий колбэк пушит новый список в док и на
# главную, не переприменяя тему целиком — иначе каждое закрепление
# вызывало лишнюю перерисовку всех поверхностей.
PIN_CALLBACK = None
# UI-1: включили/выключили расширение с вкладом в дизайн — сразу сообщаем
# оболочке, чтобы кнопки дока и токены применились без перезапуска.
DESIGN_CALLBACK = None
# Кастомизация: после сохранения custom/*.css|js|html оболочка рассылает
# страницам событие infinityCustomReload без перезапуска.
CUSTOM_CALLBACK = None
APP_RELOAD_CALLBACK = None
PALETTE_CALLBACK = None
PICK_WALLPAPER_CALLBACK = None
# Универсальный выбор файла для путей к моделям речи (TTS/STT).
PICK_FILE_CALLBACK = None
# 4.4: SUPER+V открывает поповер истории буфера из уже работающей оболочки.
CLIPBOARD_PANEL_CALLBACK = None
# N3: перед grim окно «Скриншот» прячется, иначе приложение снимало само себя.
# Колбэк возвращает функцию восстановления окна (или None).
SCREENSHOT_PREPARE_CALLBACK = None
# 4.1: OSD громкости/яркости. Значение громкости/яркости меняют либо клавиши
# (infinity-keyctl), либо поповер; показывать индикатор нужно только в первом
# случае и по явному запросу `osd: true`, иначе ползунок поповера дублировался
# бы ещё и всплывашкой.
OSD_CALLBACK = None

# Панели агента (/apps/agent) ходят на «плоские» /api/... — плагины, git,
# голос, cron. Совместимость эталона живёт в agentai_compat и обслуживает
# те же пути под префиксом /agentai. Проксируем поддерживаемые префиксы,
# чтобы панели получали честный JSON, а не 404 (раньше 06-plugins.js,
# 09-init-api.js, 02-voice.js и 07-settings.js показывали ошибки).
_AGENTAI_COMPAT_PREFIXES = (
    "/api/agentai/", "/api/plugins/", "/api/pyplugins/", "/api/intercept/",
    "/api/hermes/", "/api/git/", "/api/voice/", "/api/audio/voice",
    "/api/cron/", "/api/analytics/", "/api/providers/",
)
_AGENTAI_COMPAT_PATHS = frozenset((
    "/api/subagents", "/api/agent-config", "/api/gateway/restart",
    "/api/audio/speak",
))


def _agentai_compat_path(path):
    # Безопасное обновление Hermes — собственная реализация оболочки,
    # а не заглушка agentai_compat. Путь /api/hermes/update* обслуживается
    # ниже в _route_get/do_POST.
    if path.startswith("/api/hermes/update"):
        return False
    return (path in _AGENTAI_COMPAT_PATHS
            or path.startswith(_AGENTAI_COMPAT_PREFIXES))



def _capture_screenshot(kind):
    restore = None
    if SCREENSHOT_PREPARE_CALLBACK:
        try:
            restore = SCREENSHOT_PREPARE_CALLBACK()
        except Exception:
            restore = None
    try:
        return screenshots.capture(kind)
    finally:
        if restore:
            try:
                restore()
            except Exception:
                pass
INTERNAL_APPS = ("notes", "media", "agent", "books", "zim", "docker", "settings", "snapshots", "store", "files", "screenshots", "extensions", "widgets", "calendar", "portproton", "iplay", "htmlviewer", "kb", "wallpaper", "fractique", "fractalis")

# ── агентская кастомизация интерфейса ───────────────────────────────────
# Скил `infinity-ui-customization` меняет оформление через один вызов, а не
# через десяток точечных маршрутов. Здесь — белый список секций: агент не
# должен случайно переписать `ai`, `tts` или другие чужие настройки.
UI_THEMES = ("light", "dark", "sepia", "warm", "paper", "ocean", "forest",
             "midnight", "rose")
UI_SECTIONS = ("appearance", "display", "home", "panel", "menu", "widgets", "a11y")
_ACCENT_RE = re.compile(r"^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$")


def ui_apply(patch):
    """Применяет пачку настроек оформления и сразу перерисовывает оболочку."""
    if not isinstance(patch, dict):
        return {"ok": False, "error": "Ожидается объект настроек"}
    payload = {}
    applied = []
    errors = []

    theme = patch.get("theme")
    if theme is not None:
        theme = str(theme).strip().lower()
        if theme not in UI_THEMES:
            errors.append("неизвестная тема: %s (доступно: %s)"
                          % (theme, ", ".join(UI_THEMES)))
        else:
            payload["theme"] = theme
            applied.append("theme")

    for key in UI_SECTIONS:
        if key not in patch or patch.get(key) is None:
            continue
        value = patch.get(key)
        if not isinstance(value, dict):
            errors.append("%s: ожидается объект" % key)
            continue
        if key == "appearance":
            accent = value.get("accent")
            if accent is not None and not _ACCENT_RE.match(str(accent).strip()):
                errors.append("accent: нужен цвет вида #8a7ae0")
                value = {k: v for k, v in value.items() if k != "accent"}
                if not value:
                    continue
            if "radius" in value:
                try:
                    value["radius"] = max(0, min(32, int(value["radius"])))
                except (TypeError, ValueError):
                    value.pop("radius", None)
            if "glass" in value:
                try:
                    value["glass"] = max(0, min(100, int(value["glass"])))
                except (TypeError, ValueError):
                    value.pop("glass", None)
        payload[key] = value
        applied.append(key)

    window = patch.get("window")
    if window is not None and not isinstance(window, dict):
        errors.append("window: ожидается объект")
        window = None

    if not payload and window is None:
        return {"ok": False, "error": "; ".join(errors) or "нет допустимых полей"}

    if payload:
        core.save_config(payload)
    if window is not None:
        result = system.apply_window_config(window)
        if not isinstance(result, dict) or not result.get("ok"):
            errors.append((result or {}).get("error") or "настройки окон не применены")
        applied.append("window")
    # Тема, акцент, док и меню живут в открытых WebView: без пуша они
    # подхватят изменения только на редком опросе /api/config.
    for callback in (THEME_CALLBACK, DESIGN_CALLBACK, THEME_SYNC_CALLBACK):
        if callback:
            try:
                callback()
            except Exception:
                pass
    cfg = core.load_config()
    return {"ok": not errors, "applied": applied, "errors": errors,
            "config": {key: cfg.get(key) for key in applied if key in cfg}}

CONTENT_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".wasm": "application/wasm",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".woff2": "font/woff2",
    ".woff": "font/woff",
}
FRACTALIS_WEB_DIR = Path(os.environ.get(
    "INFINITY_FRACTALIS_WEB", "/usr/share/infinityos/fractalis-web"))
# Форматы, которые WebKit действительно умеет декодировать в <img>.
# XPM сюда не входит: раньше он отдавался как image/png и иконка оставалась
# пустой. Для неподдерживаемого формата отдаём SVG с буквой.
_SYMBOLIC_LIGHT = "#e6edf7"


def _icon_payload(path):
    """Read an icon; recolour monochrome symbolic SVGs for the dark shell.

    Adwaita's *-symbolic.svg files hard-code dark greys (``#2e3436``,
    ``#474747``).  An ``<img>`` does not inherit ``currentColor`` from the
    page, so those icons looked like empty rounded rectangles in the launcher.
    Only files in a ``symbolic`` directory or ending in ``-symbolic.svg`` are
    touched, so full-colour application icons keep their palette.
    """
    try:
        if os.path.getsize(path) > 512 * 1024:
            return None
        payload = Path(path).read_bytes()
    except OSError:
        return None
    if Path(path).suffix.lower() != ".svg":
        return payload
    low = path.replace("\\", "/").lower()
    if "/symbolic/" not in low and not Path(path).stem.lower().endswith("-symbolic"):
        return payload
    try:
        text = payload.decode("utf-8")
    except UnicodeDecodeError:
        return payload
    text = re.sub(r'(fill|stroke)="(?!none)[^"]*"',
                  lambda match: '%s="%s"' % (match.group(1), _SYMBOLIC_LIGHT),
                  text)
    text = re.sub(r'(fill|stroke)\s*:\s*(?!none)[^;"\s]+',
                  lambda match: '%s:%s' % (match.group(1), _SYMBOLIC_LIGHT),
                  text)
    text = text.replace("currentColor", _SYMBOLIC_LIGHT)
    if "fill=" not in text:
        text = text.replace("<svg ", '<svg fill="%s" ' % _SYMBOLIC_LIGHT, 1)
    return text.encode("utf-8")


def _icon_data_url(name):
    """Resolve one icon to a data URL for the Domicile shell's app grid."""
    if not name:
        return ""
    try:
        path = core.resolve_icon(str(name))
    except Exception:
        path = ""
    if not path:
        return ""
    suffix = Path(path).suffix.lower()
    mime = {".svg": "image/svg+xml", ".png": "image/png"}.get(suffix)
    if not mime:
        return ""
    payload = _icon_payload(path)
    if payload is None:
        return ""
    return "data:%s;base64,%s" % (mime, base64.b64encode(payload).decode("ascii"))


ICON_CONTENT_TYPES = {
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
}
# Что имеет смысл сжимать на лету (gzip). Растровые форматы уже сжаты.
_COMPRESSIBLE = ("text/", "application/javascript", "application/json",
                 "application/xml", "image/svg+xml")


def _json(handler, data, status=200):
    body = json.dumps(data, ensure_ascii=False).encode("utf-8")
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    handler.send_header("Content-Length", str(len(body)))
    handler.send_header("Cache-Control", "no-store")
    handler.end_headers()
    handler.wfile.write(body)


try:
    import orjson as _orjson
except Exception:
    _orjson = None

_HOT_LOCK = threading.Lock()
_HOT_CACHE = {}


def _json_bytes(data):
    if _orjson is not None:
        try:
            return _orjson.dumps(data)
        except Exception:
            pass
    return json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def _apps_payload():
    apps = core.list_apps()
    for app in apps:
        app["icon_url"] = "/api/icon?name=" + core.url_quote(
            app.get("icon") or app["id"])
    try:
        apps.extend(ext_mod.extension_apps())
    except Exception:
        pass
    apps.sort(key=lambda a: str(a.get("name") or "").lower())
    return {"apps": apps}


def _osd_push(payload):
    """Показывает OSD в оболочке. Вызывается из потока HTTP-запроса,
    поэтому колбэк сам маршалит показ в главный цикл GTK."""
    if security_state.is_locked():
        return False
    if not OSD_CALLBACK or not isinstance(payload, dict):
        return False
    try:
        return bool(OSD_CALLBACK(payload))
    except Exception:
        return False


# 5: «Глобальная речь» показывает состояния через ту же OSD-поверхность.
speech_global.OSD_PUSH = _osd_push


def _osd_volume():
    """OSD текущей громкости после изменения (одно чтение wpctl)."""
    st = system.audio_light()
    return _osd_push({"kind": "volume",
                      "value": int(st.get("volume") or 0),
                      "muted": bool(st.get("muted"))})


def _osd_brightness(result=None):
    st = result if isinstance(result, dict) and "percent" in result \
        else system.brightness_status()
    return _osd_push({"kind": "brightness",
                      "value": int(st.get("percent") or 0),
                      "available": bool(st.get("available", True))})


def _agentai_send(handler, status, payload):
    """Ответ переходника /agentai: JSON или (байты, content-type)."""
    if (isinstance(payload, tuple) and len(payload) == 2
            and isinstance(payload[0], (bytes, bytearray))):
        data, ctype = payload
        handler.send_response(status)
        handler.send_header("Content-Type", ctype or "application/octet-stream")
        handler.send_header("Content-Length", str(len(data)))
        handler.send_header("Cache-Control", "no-store")
        handler.end_headers()
        handler.wfile.write(data)
        return
    _json(handler, payload, status)


def _read_json(handler):
    length = int(handler.headers.get("Content-Length") or 0)
    raw = handler.rfile.read(length) if length else b"{}"
    handler._body_consumed = True
    try:
        return json.loads(raw or b"{}")
    except ValueError:
        return {}


def _read_body(handler):
    length = int(handler.headers.get("Content-Length") or 0)
    handler._body_consumed = True
    return handler.rfile.read(length) if length else b""


def _drain_body(handler):
    """Прочитать и отбросить тело запроса, если обработчик его не читает.

    На Windows (и в некоторых клиентах) ответ, отправленный без чтения
    тела, приводит к RST: браузер получает `TypeError: Failed to fetch`
    вместо нашего JSON. Читаем ровно Content-Length, чтобы соединение
    закрывалось штатно. Ошибки чтения намеренно игнорируем — это лишь
    гигиена соединения, а не часть бизнес-логики.

    Если тело уже прочитано `_read_json`/`_read_body`, повторно не читаем:
    иначе `rfile.read(length)` ждал бы байты, которых больше не будет, и
    запрос завис бы.
    """
    if getattr(handler, "_body_consumed", False):
        return
    try:
        length = int(handler.headers.get("Content-Length") or 0)
    except (TypeError, ValueError):
        length = 0
    if length <= 0:
        handler._body_consumed = True
        return
    if length > 64 * 1024:
        # Do not allocate an attacker-controlled body after a rejected request.
        handler.close_connection = True
        handler._body_consumed = True
        return
    try:
        handler.rfile.read(length)
    except Exception:
        pass
    handler._body_consumed = True


def _parse_multipart(handler, body):
    """Минимальный разбор multipart/form-data (одного файла достаточно)."""
    ctype = handler.headers.get("Content-Type") or ""
    match = re.search(r"boundary=([^;]+)", ctype)
    if not match:
        return None, None
    boundary = match.group(1).strip().strip('"').encode("utf-8")
    for part in body.split(b"--" + boundary):
        if part.startswith(b"\r\n"):
            part = part[2:]
        if part.startswith(b"--"):
            continue
        if b"filename=" not in part:
            continue
        head, _, data = part.partition(b"\r\n\r\n")
        if not _:
            continue
        # Отделяем служебный CRLF перед границей. Именно один, а не все
        # подряд: иначе у zip/tar срежется хвост и архив станет битым.
        if data.endswith(b"\r\n"):
            data = data[:-2]
        name_match = re.search(br'filename="([^"]*)"', head)
        filename = name_match.group(1).decode("utf-8", "replace") if name_match else "book"
        return filename, data
    return None, None


CUSTOM_EDIT_HELPER = """
<script data-inf-edit-helper="1">
(function () {
  var on = false;
  function targets() {
    return Array.prototype.slice.call(
      document.querySelectorAll('input,select,textarea,button,a[href]')
    );
  }
  function turnOn() {
    if (on) return;
    on = true;
    document.body.setAttribute('contenteditable', 'true');
    document.body.style.outline = '2px dashed rgba(138,122,224,.7)';
    document.body.style.outlineOffset = '-6px';
    targets().forEach(function (n) { n.setAttribute('contenteditable', 'false'); });
  }
  function turnOff() {
    on = false;
    document.body.removeAttribute('contenteditable');
    document.body.style.outline = '';
  }
  function collect() {
    document.querySelectorAll('[data-inf-edit-helper]').forEach(function (n) {
      n.parentNode && n.parentNode.removeChild(n);
    });
    if (on) turnOff();
    var html = '<!DOCTYPE html>\\n' + document.documentElement.outerHTML;
    parent.postMessage({ type: 'inf_edit_html', html: html }, '*');
  }
  window.addEventListener('message', function (ev) {
    var d = ev.data;
    if (!d) return;
    if (d.type === 'inf_edit_on') turnOn();
    else if (d.type === 'inf_edit_off') turnOff();
    else if (d.type === 'inf_edit_collect') collect();
  });
  parent.postMessage({ type: 'inf_edit_ready' }, '*');
}());
</script>
"""


def _parse_multipart_all(handler, body):
    """Разбор multipart с сохранением всех файлов подряд.

    Возвращает (fields, files), где files — список (field_name, filename, bytes).
    Нужен для /api/photos/upload: FormData шлёт несколько файлов с одним именем.
    """
    ctype = handler.headers.get("Content-Type") or ""
    match = re.search(r"boundary=([^;]+)", ctype)
    if not match:
        return {}, []
    boundary = match.group(1).strip().strip('"').encode("utf-8")
    fields, files = {}, []
    for part in body.split(b"--" + boundary):
        if part.startswith(b"\r\n"):
            part = part[2:]
        if part.startswith(b"--"):
            continue
        if not part:
            continue
        if part.endswith(b"\r\n"):
            part = part[:-2]
        head, sep, data = part.partition(b"\r\n\r\n")
        if not sep:
            continue
        name_match = re.search(br'name="([^"]*)"', head)
        if not name_match:
            continue
        name = name_match.group(1).decode("utf-8", "replace")
        filename_match = re.search(br'filename="([^"]*)"', head)
        if filename_match:
            filename = filename_match.group(1).decode("utf-8", "replace")
            files.append((name, filename, data))
        else:
            fields[name] = data.decode("utf-8", "replace")
    return fields, files


def _inject_edit_helper(html):
    low = html.lower()
    close = low.rfind("</body>")
    if close != -1:
        return html[:close] + CUSTOM_EDIT_HELPER + html[close:]
    close = low.rfind("</html>")
    if close != -1:
        return html[:close] + CUSTOM_EDIT_HELPER + html[close:]
    return html + CUSTOM_EDIT_HELPER


def _parse_multipart_fields(handler, body):
    """Разбор multipart с текстовыми полями: -> (fields, files).

    files: {field_name: (filename, bytes)}. Нужен для /api/notes/upload,
    где вместе с файлом приходит note_id.
    """
    ctype = handler.headers.get("Content-Type") or ""
    match = re.search(r"boundary=([^;]+)", ctype)
    if not match:
        return {}, {}
    boundary = match.group(1).strip().strip('"').encode("utf-8")
    fields, files = {}, {}
    for part in body.split(b"--" + boundary):
        if part.startswith(b"\r\n"):
            part = part[2:]
        if part.startswith(b"--"):
            continue
        if not part:
            continue
        if part.endswith(b"\r\n"):
            part = part[:-2]
        head, sep, data = part.partition(b"\r\n\r\n")
        if not sep:
            continue
        name_match = re.search(br'name="([^"]*)"', head)
        if not name_match:
            continue
        name = name_match.group(1).decode("utf-8", "replace")
        filename_match = re.search(br'filename="([^"]*)"', head)
        if filename_match:
            filename = filename_match.group(1).decode("utf-8", "replace")
            files[name] = (filename, data)
        else:
            fields[name] = data.decode("utf-8", "replace")
    return fields, files


try:
    tray_mod.manager.on_change = lambda: events.publish(
        "tray", {"count": tray_mod.manager.count()})
except Exception:
    pass


class Handler(BaseHTTPRequestHandler):
    server_version = "InfinityShell/0.1"
    # P1: keep-alive. С HTTP/1.0 каждый ответ закрывал TCP, а панель делает
    # 2–3 запроса в секунду — это десятки новых соединений и потоков в минуту.
    # Теперь WebKit переиспользует соединение; SSE-эндпоинты сами ставят
    # `Connection: close`, поэтому их поток остаётся close-delimited.
    protocol_version = "HTTP/1.1"
    # Idle keep-alive-соединение не должно держать поток бесконечно. Таймаут
    # действует на чтение запроса: после 30 с простоя поток освобождается,
    # WebKit просто откроет новое соединение.
    timeout = 30

    def log_message(self, fmt, *args):
        pass

    def handle_one_request(self):
        # Один Handler обслуживает все запросы keep-alive-соединения, поэтому
        # флаг «тело прочитано» относится к текущему запросу и сбрасывается.
        self._body_consumed = False
        super().handle_one_request()
        if self.close_connection:
            return
        # Тело запроса, которое обработчик не прочитал (ошибка валидации,
        # неизвестный путь, ранний return), осталось бы в сокете — и следующий
        # keep-alive запрос разобрался бы как мусор. Дочитываем его. Для
        # chunked/неизвестной длины безопаснее закрыть соединение.
        if getattr(self, "_body_consumed", False):
            return
        if (self.headers.get("Transfer-Encoding") or "").strip():
            self.close_connection = True
            return
        _drain_body(self)

    # ---- static ----
    def _serve_file(self, rel_path):
        root = core.SHELL_DIR.resolve()
        target = (root / rel_path).resolve()
        if not str(target).startswith(str(root)) or not target.is_file():
            self.send_error(404)
            return
        try:
            stat = target.stat()
            data = target.read_bytes()
        except OSError:
            self.send_error(404)
            return
        ctype = CONTENT_TYPES.get(target.suffix.lower()) or mimetypes.guess_type(str(target))[0] or "application/octet-stream"
        # P0: ETag + gzip. Раньше каждый переход по экрану заново тянул
        # HTML/JS/CSS с `no-cache` и без сжатия. Теперь повторный запрос
        # получает 304, а текстовые файлы идут gzip'ом.
        # Важно: HTML всегда отдаём 200 с Set-Cookie. Иначе после перезапуска
        # shell WebKit делает 304 по кэшу, session-cookie не обновляется —
        # и все /api-запросы страницы получают 401 (пустой док/панель,
        # старая тема, повторные retry и лишний CPU).
        etag = '"%x-%x"' % (int(stat.st_mtime_ns), len(data))
        is_html = ctype.startswith("text/html")
        cache = "no-cache" if is_html else "private, max-age=600"
        if (not is_html
                and (self.headers.get("If-None-Match") or "").strip() == etag):
            self.send_response(304)
            self.send_header("ETag", etag)
            self.send_header("Cache-Control", cache)
            self.end_headers()
            return
        body = data
        encoding = ""
        accept = (self.headers.get("Accept-Encoding") or "").lower()
        if (len(data) >= 512 and "gzip" in accept
                and any(ctype.startswith(prefix) for prefix in _COMPRESSIBLE)):
            try:
                compressed = gzip.compress(data, 5)
                if len(compressed) < len(data):
                    body = compressed
                    encoding = "gzip"
            except Exception:
                body = data
                encoding = ""
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("ETag", etag)
        self.send_header("Cache-Control", cache)
        self.send_header("X-Content-Type-Options", "nosniff")
        if encoding:
            self.send_header("Content-Encoding", encoding)
            self.send_header("Vary", "Accept-Encoding")
        if is_html:
            self.send_header(
                "Set-Cookie",
                "infinity_session=%s; HttpOnly; SameSite=Strict; Path=/" % AUTH_TOKEN)
        self.end_headers()
        if self.command == "HEAD":
            return
        self.wfile.write(body)

    def _serve_fractalis_web(self, rel_path):
        """Serve the original Fractique UI from this origin.

        The upstream server sends `frame-ancestors 'none'`, so embedding its
        127.0.0.1:8081 page in an iframe produces a blank canvas.  These are
        static WASM assets; serving them from the shell origin avoids the
        CSP and keeps the renderer fully local.
        """
        root = FRACTALIS_WEB_DIR.resolve()
        target = (root / str(rel_path or "index.html")).resolve()
        if not str(target).startswith(str(root)) or not target.is_file():
            self.send_error(404)
            return
        try:
            data = target.read_bytes()
        except OSError:
            self.send_error(404)
            return
        suffix = target.suffix.lower()
        ctype = ("application/wasm" if suffix == ".wasm" else
                 CONTENT_TYPES.get(suffix) or
                 mimetypes.guess_type(str(target))[0] or
                 "application/octet-stream")
        is_html = ctype.startswith("text/html")
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-cache" if is_html else "private, max-age=600")
        self.send_header("X-Content-Type-Options", "nosniff")
        if is_html:
            self.send_header(
                "Set-Cookie",
                "infinity_session=%s; HttpOnly; SameSite=Strict; Path=/" % AUTH_TOKEN)
        self.end_headers()
        if self.command == "HEAD":
            return
        self.wfile.write(data)

    # ---- custom (пользовательская кастомизация) ----
    def _serve_custom(self, rel_path):
        """Отдаёт файл из ~/.config/infinityos/custom по белому списку."""
        name = custom_mod.normalize(rel_path)
        data = custom_mod.read_bytes(name) if name else None
        if data is None:
            self.send_error(404)
            return
        ctype = CONTENT_TYPES.get(Path(name).suffix.lower()) or "text/plain; charset=utf-8"
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        # Файлы меняются пользователем: кэш только мешает live-reload.
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if self.command == "HEAD":
            return
        self.wfile.write(data)

    def _json_hot(self, name, builder, version, ttl=2.0):
        """B8: кэш сериализованных байтов горячих GET + ETag/304."""
        key = (name, version)
        now = time.monotonic()
        with _HOT_LOCK:
            item = _HOT_CACHE.get(key)
        data = etag = None
        if item and now - item[0] <= ttl:
            data, etag = item[1], item[2]
        if data is None:
            data = _json_bytes(builder())
            etag = _bytes_etag(data)
            with _HOT_LOCK:
                _HOT_CACHE[key] = (now, data, etag)
                if len(_HOT_CACHE) > 64:
                    for stale in list(_HOT_CACHE)[:16]:
                        _HOT_CACHE.pop(stale, None)
        if etag and self.headers.get("If-None-Match") == etag:
            self.send_response(304)
            self.send_header("ETag", etag)
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            return
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        if etag:
            self.send_header("ETag", etag)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(data)

    def _send_bytes(self, data, ctype="application/octet-stream", max_age=0,
                    etag=None, headers=None):
        if etag and self.headers.get("If-None-Match") == etag:
            self.send_response(304)
            self.send_header("ETag", etag)
            self.send_header("Cache-Control", "max-age=%d" % max_age)
            self.end_headers()
            return
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "max-age=%d" % max_age)
        if etag:
            self.send_header("ETag", etag)
        for name, value in (headers or {}).items():
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(data)

    def _offline_notes(self):
        """Один HTML-файл со всеми заметками — читается без сервера."""
        items = notes.list_notes(view="all", limit=0)
        parts = [
            "<!DOCTYPE html><html lang=\"ru\"><head><meta charset=\"UTF-8\">",
            "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">",
            "<title>Заметки Infinity OS</title><style>",
            "body{font-family:system-ui,sans-serif;max-width:860px;margin:0 auto;",
            "padding:24px;background:#fafbfc;color:#111827;line-height:1.6}",
            "article{border:1px solid #e5e7eb;border-radius:12px;padding:18px;",
            "margin:0 0 18px;background:#fff}h1{font-size:20px;margin:0 0 8px}",
            "pre{white-space:pre-wrap;font-family:inherit;margin:0}",
            ".meta{color:#9ca3af;font-size:12px;margin-bottom:10px}",
            "</style></head><body><h1>Заметки Infinity OS</h1>",
        ]
        for note in items:
            stamp = note.get("updated") or 0
            when = ""
            if stamp:
                when = __import__("time").strftime("%d.%m.%Y %H:%M",
                                                   __import__("time").localtime(stamp))
            parts.append("<article><h2>%s</h2><div class=\"meta\">%s · %s</div>"
                         "<pre>%s</pre></article>" % (
                             _escape(note.get("title") or "Без названия"),
                             _escape(when),
                             _escape(", ".join(note.get("tags") or []) or "без тегов"),
                             _escape(note.get("body") or "")))
        parts.append("</body></html>")
        data = "".join(parts).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Content-Disposition",
                         "attachment; filename=\"infinity-notes.html\"")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    # ── Авторизация API ─────────────────────────────────────────────────
    def _auth_token(self):
        header = (self.headers.get("X-Infinity-Token")
                  or self.headers.get("X-Token") or "").strip()
        if header:
            return header
        cookie = self.headers.get("Cookie") or ""
        for part in cookie.split(";"):
            if "=" not in part:
                continue
            name, value = part.strip().split("=", 1)
            if name == "infinity_session":
                return value.strip()
        return ""

    def _authorized(self):
        return secrets.compare_digest(self._auth_token(), AUTH_TOKEN)

    def _origin_ok(self):
        allowed = API_ORIGINS
        for value in (self.headers.get("Origin") or "",
                      self.headers.get("Referer") or ""):
            if not value:
                continue
            parts = urllib.parse.urlsplit(value)
            base = "%s://%s" % (parts.scheme, parts.netloc)
            if base in allowed:
                return True
        return False

    def _guard_write(self):
        """Проверка мутирующих запросов: токен + Origin/Referer.

        Чужой процесс на localhost без токена не сможет вызвать
        /api/files/delete, /api/power или /api/agent/sudo/password даже
        если угадает путь. Запросы без Origin/Referer тоже отклоняются:
        браузер всегда присылает хотя бы Referer для same-origin fetch.
        """
        if not self._authorized():
            _audit("write-denied", self.path, self.command, ok=False)
            _json(self, {"ok": False, "error": "unauthorized"}, 401)
            return False
        if not self._origin_ok():
            _audit("write-bad-origin", self.path, self.command, ok=False)
            _json(self, {"ok": False, "error": "forbidden origin"}, 403)
            return False
        if security_state.is_locked() and _locked_path(self.path):
            _audit("write-locked", self.path, self.command, ok=False)
            _json(self, {"ok": False, "error": "locked"}, 423)
            return False
        if not _rate_ok(self._auth_token(), self.path):
            _audit("write-rate-limited", self.path, self.command, ok=False)
            _json(self, {"ok": False, "error": "rate limited"}, 429)
            return False
        if any(part in self.path for part in _SENSITIVE_MUTATIONS):
            _audit("write", self.path, self.command, ok=True)
        return True

    # ── Календарь ───────────────────────────────────────────────────────
    def _calendar_flag(self, query, name, default):
        value = (query.get(name) or [str(default)])[0]
        return str(value).strip().lower() not in ("0", "false", "no", "")

    def _calendar_args(self, query):
        raw_type = (query.get("type") or [""])[0]
        return {
            "from_date": (query.get("from") or [None])[0],
            "to_date": (query.get("to") or [None])[0],
            "type_filter": [t for t in raw_type.split(",") if t.strip()] or None,
            "q": (query.get("q") or [""])[0],
            "include_done": self._calendar_flag(query, "include_done", True),
            "expand": self._calendar_flag(query, "expand", True),
        }

    def _calendar_guard(self, fn, *args, **kwargs):
        try:
            _json(self, fn(*args, **kwargs))
        except calendar_mod.CalendarError as exc:
            _json(self, {"ok": False, "error": str(exc)}, exc.status)
        except Exception as exc:
            _json(self, {"ok": False, "error": str(exc)}, 500)
        return True

    def _calendar_event_id(self, path):
        return urllib.parse.unquote(path.rsplit("/", 1)[1])

    def _calendar_get(self, path, query):
        if path == "/api/calendar/events":
            return self._calendar_guard(self._calendar_events_list, query)
        if path.startswith("/api/calendar/events/"):
            event_id = self._calendar_event_id(path)
            return self._calendar_guard(
                lambda: {"ok": True, "profile": calendar_mod.PROFILE,
                         "event": calendar_mod.get_event(calendar_mod.PROFILE, event_id)})
        if path == "/api/calendar/tasks":
            return self._calendar_guard(self._calendar_tasks_list, query)
        if path == "/api/calendar/agenda":
            return self._calendar_guard(self._calendar_agenda, query)
        if path == "/api/calendar/meta":
            return self._calendar_guard(
                lambda: dict({"ok": True, "profile": calendar_mod.PROFILE,
                              "types": list(calendar_mod.TYPES),
                              "type_labels": calendar_mod.TYPE_LABELS,
                              "repeats": list(calendar_mod.REPEATS),
                              "default_colors": calendar_mod.DEFAULT_COLORS},
                             **calendar_mod.stats(calendar_mod.PROFILE)))
        return None

    def _calendar_events_list(self, query):
        args = self._calendar_args(query)
        events = calendar_mod.list_events(calendar_mod.PROFILE, **args)
        return {"ok": True, "profile": calendar_mod.PROFILE, "count": len(events),
                "events": events,
                "legacy_imported": calendar_mod.legacy_imported(calendar_mod.PROFILE)}

    def _calendar_tasks_list(self, query):
        status = (query.get("status") or ["pending"])[0]
        if status not in ("pending", "done", "all"):
            raise calendar_mod.CalendarError("status: pending|done|all")
        args = self._calendar_args(query)
        args["type_filter"] = ["tasks"]
        args["include_done"] = status != "pending"
        events = calendar_mod.list_events(calendar_mod.PROFILE, **args)
        if status == "done":
            events = [e for e in events if e.get("done")]
        elif status == "pending":
            events = [e for e in events if not e.get("done")]
        return {"ok": True, "profile": calendar_mod.PROFILE,
                "count": len(events), "tasks": events}

    def _calendar_agenda(self, query):
        date_str = (query.get("date") or [None])[0]
        try:
            days = int((query.get("days") or ["7"])[0])
        except (TypeError, ValueError):
            days = 7
        res = calendar_mod.agenda(calendar_mod.PROFILE, date_str, days)
        return dict({"ok": True, "profile": calendar_mod.PROFILE}, **res)

    def _calendar_post(self, path):
        if path == "/api/calendar/events":
            payload = _read_json(self)
            return self._calendar_guard(
                lambda: {"ok": True, "profile": calendar_mod.PROFILE,
                         "event": calendar_mod.create_event(
                             calendar_mod.PROFILE, payload, "ui")})
        if path == "/api/calendar/import":
            payload = _read_json(self)
            res = calendar_mod.import_events(calendar_mod.PROFILE,
                                             payload.get("events"))
            _json(self, dict({"ok": True, "profile": calendar_mod.PROFILE}, **res))
            return True
        if path == "/api/calendar/tasks":
            payload = _read_json(self)
            data = dict(payload)
            data.setdefault("type", "tasks")
            return self._calendar_guard(
                lambda: {"ok": True, "profile": calendar_mod.PROFILE,
                         "task": calendar_mod.create_event(
                             calendar_mod.PROFILE, data, "ui")})
        if path.startswith("/api/calendar/tasks/") and path.endswith("/done"):
            event_id = urllib.parse.unquote(path[len("/api/calendar/tasks/"):-len("/done")])
            payload = _read_json(self)
            done = payload.get("done") if isinstance(payload, dict) else None
            if done is not None and not isinstance(done, bool):
                _json(self, {"ok": False, "error": "done: true/false"}, 400)
                return True
            return self._calendar_guard(
                lambda: {"ok": True, "profile": calendar_mod.PROFILE,
                         "task": calendar_mod.toggle_task(
                             calendar_mod.PROFILE, event_id, done)}) 
        return None

    def _calendar_patch(self, path):
        if path.startswith("/api/calendar/events/"):
            event_id = self._calendar_event_id(path)
            payload = _read_json(self)
            return self._calendar_guard(
                lambda: {"ok": True, "profile": calendar_mod.PROFILE,
                         "event": calendar_mod.update_event(
                             calendar_mod.PROFILE, event_id, payload)})
        return None

    def _calendar_delete(self, path):
        if path.startswith("/api/calendar/events/"):
            event_id = self._calendar_event_id(path)
            return self._calendar_guard(
                lambda: dict({"ok": True, "profile": calendar_mod.PROFILE},
                             **calendar_mod.delete_event(
                                 calendar_mod.PROFILE, event_id)))
        return None

    def _route_get(self, path, query):
        if path == "/education":
            return self._serve_file("apps/education.html")
        if path == "/api/education" or path.startswith("/api/education/"):
            return education_mod.handle_get(self, path, query)
        if path == "/api/fractique/status":
            return _json(self, fractique.status())
        if path.startswith("/api/fractique/proxy/"):
            return fractique.proxy(
                self, path[len("/api/fractique/proxy/"):], "GET")
        if path == "/decentralization":
            target = "/decentralization/"
            if query:
                target += "?" + urllib.parse.urlencode(query, doseq=True)
            self.send_response(301)
            self.send_header("Location", target)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        if path == "/decentralization/":
            return self._serve_file("decentralization/index.html")
        if path.startswith("/decentralization/"):
            rel = posixpath.normpath(path[len("/decentralization/"):])
            if rel in ("", ".") or rel.startswith(".."):
                self.send_error(404)
                return
            return self._serve_file("decentralization/" + rel)
        if path in ("/calculator", "/calculator/"):
            return self._serve_file("calculator/index.html")
        if path.startswith("/calculator/"):
            rel = posixpath.normpath(path[len("/calculator/"):])
            if rel in ("", ".") or rel.startswith(".."):
                self.send_error(404)
                return
            return self._serve_file("calculator/" + rel)
        if path in ("/pigment", "/pigment/"):
            return self._serve_file("pigment/index.html")
        if path.startswith("/pigment/"):
            rel = posixpath.normpath(path[len("/pigment/"):])
            if rel in ("", ".") or rel.startswith(".."):
                self.send_error(404)
                return
            return self._serve_file("pigment/" + rel)
        if path.startswith("/companion/"):
            return self._serve_companion(path[len("/companion/"):])
        if path.startswith("/wallpaper-fs/"):
            return self._serve_wallpaper_asset(path[len("/wallpaper-fs/"):])
        if path.startswith("/api/calendar"):
            if self._calendar_get(path, query):
                return
            return _json(self, {"ok": False, "error": "not found"}, 404)
        if path.startswith("/docker/api/"):
            return _json(self, docker_ui.handle_get(path, query))
        if path == "/api/lan/status":
            return _json(self, lan.status())
        if path == "/api/sharing/status":
            return _json(self, sharing.status())
        if path == "/api/ui/reference":
            return _json(self, core.ui_reference())
        if path == "/api/apps":
            return self._json_hot("apps", _apps_payload, core._APPS_CACHE_TS)
        if path == "/api/extensions":
            return _json(self, {
                "extensions": ext_mod.list_extensions(),
                "stats": ext_mod.stats(),
                "api": ext_mod.api_docs(),
                "languages": list(ext_mod.LANGUAGES),
                "permissions": ext_mod.PERMISSIONS,
            })
        if path == "/api/extensions/api-docs":
            docs = {"api": ext_mod.api_docs(), "languages": list(ext_mod.LANGUAGES),
                    "permissions": ext_mod.PERMISSIONS,
                    "api_version": ext_mod.API_VERSION,
                    "schema": ext_mod.manifest_schema()}
            return _json(self, docs)
        if path == "/api/extensions/schema":
            return _json(self, {"api_version": ext_mod.API_VERSION,
                                "schema": ext_mod.manifest_schema()})
        if path == "/api/extensions/templates":
            return _json(self, {"templates": ext_mod.templates()})
        if path == "/api/extensions/version":
            return _json(self, ext_mod.version())
        # Описания прав для установщика .inf и диалога согласия. Должен стоять
        # до общего /api/extensions/<name>: иначе «permissions» приняли бы за
        # имя расширения и вернули 404.
        if path == "/api/extensions/permissions/list-all":
            return _json(self, {"permissions": [
                {"id": perm, "description": desc}
                for perm, desc in ext_mod.PERMISSIONS.items()
            ]})
        # UI-1: объединённый дизайн-вклад включённых расширений. Должен
        # стоять до общего /api/extensions/<name>, иначе «ui» приняли бы за
        # имя расширения.
        if path == "/api/extensions/ui":
            try:
                return _json(self, ext_mod.ui_contributions())
            except Exception as exc:
                return _json(self, {"tokens": {}, "classes": [],
                                    "dock": {"hide": [], "items": []},
                                    "css": [], "sources": [],
                                    "error": str(exc)})
        if path.startswith("/api/extensions/"):
            tail = path[len("/api/extensions/"):]
            parts = [urllib.parse.unquote(x) for x in tail.split("/") if x != ""]
            name = parts[0] if parts else ""
            rest = parts[1:]
            if not rest:
                item = ext_mod.get_extension(name)
                if not item:
                    return _json(self, {"error": "not found"}, 404)
                return _json(self, item)
            action = rest[0]
            if action == "icon":
                data = ext_mod.icon_svg(name)
                return self._send_bytes(data, "image/svg+xml", 600)
            if action == "manifest":
                man = ext_mod._manifest(name)
                if not man:
                    return _json(self, {"error": "not found"}, 404)
                return _json(self, {"ok": True, "extension": man,
                                    "enabled": ext_mod._is_enabled(name)})
            if action == "files":
                if len(rest) >= 2 and rest[1] == "read":
                    return _json(self, ext_mod.read_file(
                        name, query.get("path", [""])[0]))
                return _json(self, ext_mod.list_files(name))
            if action == "validate":
                return _json(self, ext_mod.validate_extension(name))
            if action == "integrity":
                return _json(self, ext_mod.verify_integrity(name))
            if action == "data":
                if len(rest) >= 2 and rest[1] == "read":
                    return _json(self, ext_mod.read_data(
                        name, query.get("path", [""])[0]))
                return _json(self, ext_mod.data_files(name))
            if action == "config":
                if not ext_mod.get_extension(name):
                    return _json(self, {"error": "not found"}, 404)
                return _json(self, ext_mod.get_config(name))
            if action == "storage":
                if len(rest) >= 2:
                    return _json(self, {"value": ext_mod.storage_get(name, rest[1])})
                return _json(self, ext_mod.storage_get(name))
            if action == "logs":
                try:
                    limit = int(query.get("lines", ["200"])[0])
                except ValueError:
                    limit = 200
                return _json(self, {"lines": ext_mod.logs(name, limit)})
            if action == "export":
                payload = ext_mod.export_zip(name)
                if payload is None:
                    return _json(self, {"error": "not found"}, 404)
                self.send_response(200)
                self.send_header("Content-Type", "application/zip")
                self.send_header("Content-Length", str(len(payload)))
                self.send_header("Content-Disposition",
                                 'attachment; filename="%s.zip"' % name)
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(payload)
                return
            return _json(self, {"error": "not found"}, 404)
        if path == "/api/events":
            return self._events_stream()
        if path == "/api/ai/status":
            cfg = core.load_config()
            bridge = ai_bridge.status()
            return _json(self, {
                "config": cfg.get("ai") or {},
                "status": agent.server_status(),
                "bridge": bridge,
                "models": agent.models(),
            })
        if path == "/api/mcp":
            return _json(self, {"config": mcp_server.public_config(),
                                "audit": mcp_server.audit_tail()})
        # A2: база знаний (Qdrant + локальные эмбеддинги).
        if path == "/api/qdrant/scope":
            cfg = core.load_config().get("knowledge") or {}
            return _json(self, {
                "ok": True,
                "scope": cfg.get("scope") or "shared",
                "scopes": list(knowledge.SCOPES),
                "available": knowledge.available(),
            })
        if path == "/api/qdrant/status":
            return _json(self, {
                "ok": True,
                "available": knowledge.available(),
                "lifecycle": knowledge.lifecycle_status(),
                "backend": knowledge.backend_info(),
                "stats": knowledge.stats(),
                "source_job": knowledge.source_status(),
                "sources": knowledge.sources(),
                "config": core.load_config().get("knowledge") or {},
            })
        if path == "/api/kb/chat/info":
            return _json(self, {
                "ok": True,
                "modes": list(kb_chat.MODES),
                "scopes": list(knowledge.SCOPES),
                "scope": (core.load_config().get("knowledge") or {}).get("scope") or "shared",
                "sources": knowledge.sources(),
                "available": knowledge.available(),
                "backend": knowledge.backend_info(),
                "ai": ai_bridge.status(),
            })
        if path == "/api/qdrant/embed-info":
            try:
                return _json(self, knowledge.embed_info())
            except knowledge.KnowledgeError as exc:
                return _json(self, {"ok": False, "error": str(exc),
                                    "present": knowledge.model_path().is_file(),
                                    "model": knowledge.model_path().name,
                                    "cache_dir": str(knowledge.models_dir())})
        if path == "/api/qdrant/download-model/status":
            return _json(self, knowledge.download_status())
        if path == "/api/miniplayer/state":
            state = MINI_STATE_CALLBACK() if MINI_STATE_CALLBACK else {}
            cfg = core.load_config()
            mini = cfg.get("miniplayer") if isinstance(cfg.get("miniplayer"), dict) else {}
            return _json(self, {
                "open": bool(state.get("open")),
                "compact": bool(state.get("compact")),
                "mode": mini.get("mode") or "docked",
                "playing": bool((media_mod.media.status() or {}).get("playing")),
            })
        if path == "/api/widgets":
            return _json(self, widgets_mod.summary())
        if path == "/api/widgets/state":
            return _json(self, widgets_mod.state())
        if path == "/api/widgets/system":
            return _json(self, widgets_mod.metrics())
        if path == "/api/widgets/weather":
            force = query.get("refresh", ["0"])[0] in ("1", "true", "yes")
            return _json(self, widgets_mod.weather(force=force))
        if path == "/api/widgets/toggle":
            return _json(self, {"ok": True, "state": widgets_mod.toggle_enabled()})
        if path == "/api/desktop/list":
            return _json(self, files.desktop_list())
        if path == "/api/settings/speech":
            cfg = core.load_config()
            tts = dict(cfg.get("tts") or {})
            stt = dict(cfg.get("stt") or {})
            def _probe(section):
                path = os.path.expanduser(str(section.get("model") or ""))
                return {
                    "model_exists": bool(path and os.path.isfile(path)),
                    "model_path": path,
                }
            return _json(self, {
                "tts": tts, "stt": stt,
                "availability": {
                    "tts": _probe(tts), "stt": _probe(stt),
                    "piper": bool(shutil.which("piper") or speech_models_mod.piper_bin()),
                    "espeak": bool(shutil.which("espeak-ng") or shutil.which("espeak")),
                    "whisper": bool(shutil.which("whisper") or shutil.which("whisper-cli")),
                    "faster_whisper": bool(shutil.which("faster-whisper")),
                    "ffmpeg": bool(shutil.which("ffmpeg")),
                    "tts_cloud": str(tts.get("provider") or tts.get("engine") or "local")
                        not in ("local", "auto", ""),
                    "stt_cloud": str(stt.get("provider") or stt.get("engine") or "local")
                        not in ("local", "auto", ""),
                    "tts_engines": speech_mod.tts_engines(),
                    "stt_engines": speech_mod.stt_engines(),
                },
            })
        if path == "/api/speech/models":
            return _json(self, speech_models_mod.status())
        if path == "/api/speech/models/progress":
            return _json(self, {"progress": speech_models_mod.progress(
                query.get("id", [""])[0]), "models": speech_models_mod.status()})
        if path == "/api/file/pick":
            # Нативный диалог выбора файла: WebView не отдаёт абсолютный путь
            # из <input type="file">, а моделям речи нужен именно путь.
            if not PICK_FILE_CALLBACK:
                return _json(self, {"ok": False,
                                    "error": "shell is not running"}, 503)
            title = query.get("title", ["Выберите файл"])[0]
            start = query.get("start", [""])[0]
            return _json(self, {"ok": True,
                                "path": PICK_FILE_CALLBACK(title, start) or ""})
        if path == "/api/hermes/update":
            return _json(self, hermes_update.status())
        if path == "/api/config":
            try:
                config_version = core.CONFIG_PATH.stat().st_mtime_ns
            except OSError:
                config_version = 0
            return self._json_hot("config", core.load_config, config_version)
        if path == "/api/config/export":
            return _json(self, core.export_config())
        if path == "/api/logs":
            return _json(self, logs.tail(query.get("lines", ["200"])[0]))
        if path == "/api/config/defaults":
            return _json(self, core.DEFAULTS)
        if path == "/api/system/audio":
            return _json(self, system.audio_status())
        if path == "/api/system/audio/light":
            return _json(self, system.audio_light())
        if path == "/api/system/brightness":
            return _json(self, system.brightness_status())
        if path == "/api/system/battery":
            return _json(self, system.battery_status())
        if path == "/api/system/network":
            return _json(self, system.network_status())
        if path == "/api/system/gtk-apps":
            try:
                return _json(self, system.gtk_apps())
            except Exception as exc:
                return _json(self, {"apps": [], "count": 0, "error": str(exc)})
        if path == "/api/system/media":
            return _json(self, system.media_status())
        if path == "/api/appearance/themes":
            return _json(self, system.appearance_themes())
        if path == "/api/appearance/fonts":
            return _json(self, system.list_fonts())
        if path == "/api/appearance/auto":
            return _json(self, appearance_auto.status())
        if path == "/api/system/image":
            return _json(self, system.image_status())
        if path == "/api/system/info":
            return _json(self, core.system_info())
        if path == "/api/system/performance":
            return _json(self, system.monitor_status() or system.performance_status())
        if path == "/api/system/hardware":
            return _json(self, system.hardware_status())
        if path.startswith("/api/tools/"):
            return _json(self, tools.handle_get(path[len("/api/tools/"):]))
        if path == "/api/translator/languages":
            return _json(self, translator.handle_get("languages"))
        if path == "/api/system/monitor/extras":
            return _json(self, monitor_extras.extras())
        if path == "/api/system/privacy":
            return _json(self, privacy.snapshot())
        if path == "/api/recent":
            return _json(self, recent.list_recent(
                query.get("limit", ["50"])[0]))
        if path == "/api/autostart":
            return _json(self, autostart.list_entries())
        if path == "/api/oobe":
            return _json(self, oobe.status())
        if path == "/api/system/labs":
            return _json(self, labs.status())
        if path == "/api/system/scanner":
            return _json(self, scanner.status())
        if path == "/api/system/network/extra":
            return _json(self, network_extras.status())
        if path == "/api/system/colord":
            return _json(self, colord.status())
        if path == "/api/system/gamemode":
            return _json(self, gamemode.status())
        if path == "/api/gamemode/status":
            return _json(self, gamemode.status())
        if path == "/api/gamemode/config":
            return _json(self, gamemode.config())
        if path == "/api/gamemode/games":
            return _json(self, gamemode.games())
        if path == "/api/system/flatpak":
            return _json(self, flatpak_extras.status())
        if path == "/api/system/osk":
            return _json(self, osk.status())
        if path == "/api/system/bluetooth/extra":
            return _json(self, bluetooth_extras.status())
        if path == "/api/system/udisks":
            return _json(self, udisks_extras.status())
        if path == "/api/system/audio/streams":
            return _json(self, audio_streams.streams())
        if path == "/api/custom":
            return _json(self, custom_mod.snapshot())
        if path == "/api/system/time":
            return _json(self, system.time_status())
        if path == "/api/system/power":
            return _json(self, system.power_status())
        if path == "/api/system/profile":
            return _json(self, profiles.status())
        if path == "/api/system/a11y":
            return _json(self, system.a11y_status())
        if path == "/api/system/de":
            return _json(self, de_tools.status())
        if path == "/api/system/printers":
            return _json(self, system.printer_status())
        if path == "/api/system/bluetooth":
            return _json(self, system.bluetooth_status())
        if path == "/api/system/storage":
            return _json(self, system.storage_status())
        if path == "/api/ask-stream":
            return self._ask_stream(query)
        if path == "/api/system/updates":
            return _json(self, system.updates_status())
        if path == "/api/notifications":
            return _json(self, notifications.list_items())
        if path == "/api/mpris":
            return _json(self, mpris.status())
        if path == "/api/session":
            return _json(self, session.status())
        if path == "/api/screenshots/list":
            try:
                limit = int(query.get("limit", ["60"])[0] or 60)
            except ValueError:
                limit = 60
            show_hidden = query.get("hidden", ["0"])[0] in ("1", "true", "yes")
            return _json(self, screenshots.list_shots(limit, show_hidden))
        if path == "/api/screenshots/notes":
            return _json(self, screenshots.notes_for_pick(query.get("q", [""])[0]))
        if path == "/api/record/status":
            return _json(self, recording.status())
        if path == "/api/clipboard/status":
            return _json(self, clipboard.status())
        if path == "/api/clipboard/list":
            data = clipboard.status()
            data["items"] = clipboard.list_items(query.get("q", [""])[0])
            return _json(self, data)
        if path.startswith("/api/screenshots/file/"):
            name = path[len("/api/screenshots/file/"):]
            try:
                target = screenshots.resolve(name)
            except (ValueError, FileNotFoundError):
                return _json(self, {"error": "Снимок не найден"}, 404)
            return self._send_bytes(target.read_bytes(), "image/png", max_age=60)
        if path == "/api/system/defaults":
            return _json(self, system.default_apps_status())
        if path == "/api/files/list":
            return _json(self, files.list_dir(
                query.get("path", [""])[0],
                show_hidden=query.get("hidden", ["0"])[0] in ("1", "true"),
                sort=query.get("sort", ["name"])[0],
                order=query.get("order", ["asc"])[0],
                query=query.get("q", [""])[0]))
        if path == "/api/files/quick":
            return _json(self, {"ok": True, "items": files.quick_access()})
        if path == "/api/files/disks":
            return _json(self, files.disks())
        if path == "/api/files/search":
            return _json(self, files.search(
                query.get("path", [""])[0], query.get("q", [""])[0],
                content=query.get("content", ["0"])[0] in ("1", "true")))
        if path == "/api/files/index/status":
            return _json(self, file_index.status())
        if path == "/api/files/index/search":
            return _json(self, file_index.search(
                query.get("q", [""])[0], query.get("limit", ["100"])[0]))
        if path == "/api/files/properties":
            return _json(self, files.properties(query.get("path", [""])[0]))
        if path == "/api/files/trash":
            return _json(self, files.trash_list())
        if path == "/api/files/read":
            return _json(self, files.read_text(query.get("path", [""])[0]))
        if path == "/api/files/archive":
            return _json(self, files.archive_preview(query.get("path", [""])[0]))
        if path == "/api/files/clipboard":
            return _json(self, files.clipboard())
        if path == "/api/files/raw":
            return self._serve_files_raw(query)
        if path == "/api/snapshots":
            return _json(self, snapshots.list_snapshots())
        if path == "/api/snapshots/status":
            return _json(self, snapshots.status())
        if path == "/api/snapshots/devices":
            return _json(self, {"devices": snapshots.devices()})
        if path == "/api/snapshots/log":
            try:
                limit = int(query.get("limit", ["120"])[0])
            except ValueError:
                limit = 120
            return _json(self, {"lines": snapshots.log_tail(limit)})
        if path == "/api/snapshots/job":
            return _json(self, snapshots.job_status())
        if path == "/api/security/status":
            return _json(self, security.status())
        if path == "/api/security/job":
            return _json(self, security.job_status())
        if path == "/api/security/log":
            try:
                limit = int(query.get("limit", ["160"])[0])
            except ValueError:
                limit = 160
            return _json(self, {"lines": security.log_tail(limit)})
        if path == "/api/security/quarantine":
            return _json(self, {"items": security.quarantine_list()})
        if path == "/api/security/profiles":
            return _json(self, {"profiles": security.firejail_profiles(),
                                "apps": security.firejail_apps()})
        if path == "/api/security/sessions":
            return _json(self, {"sessions": security.firejail_sessions()})
        if path == "/api/security/rules":
            return _json(self, security.rules_status())
        if path == "/api/security/schedules":
            return _json(self, {"schedules": security.schedules()})
        if path == "/api/updates/status":
            return _json(self, updates.status())
        if path == "/api/updates/system/status":
            return _json(self, system_update.status())
        if path == "/api/updates/system/job":
            return _json(self, system_update.job_status())
        if path == "/api/updates/keyring":
            return _json(self, system_update.keyring_status())
        if path == "/api/models/status":
            return _json(self, model_catalog.status())
        if path == "/api/models/recommendations":
            return _json(self, model_catalog.recommendations())
        if path == "/api/models/progress":
            return _json(self, {"job": model_catalog._progress(query.get("id", [""])[0]),
                                "status": model_catalog.status()})
        if path == "/api/models/hf/search":
            return _json(self, model_catalog.search_hf(
                query.get("q", [""])[0], query.get("limit", ["24"])[0]))
        if path == "/api/models/hf/files":
            return _json(self, model_catalog.files_hf(query.get("repo", [""])[0]))
        if path == "/api/models/autostart":
            return _json(self, agent.autostart_status())
        if path == "/api/vault/status":
            return _json(self, vault.status())
        if path == "/api/vault/entries":
            return _json(self, vault.entries(query.get("q", [""])[0]))
        if path == "/api/vault/entry":
            return _json(self, vault.get(query.get("id", [""])[0]))
        if path == "/api/vault/totp":
            return _json(self, vault.totp(query.get("id", [""])[0]))
        if path == "/api/vault/settings":
            return _json(self, vault.settings())
        if path == "/api/optimizer/status":
            return _json(self, optimizer.status())
        if path == "/api/optimizer/cleaners":
            return _json(self, optimizer.cleaners())
        if path == "/api/optimizer/cache":
            return _json(self, optimizer.cache_status())
        if path == "/api/optimizer/job":
            return _json(self, optimizer.job_status())
        if path == "/api/optimizer/log":
            try:
                limit = int(query.get("limit", ["120"])[0])
            except ValueError:
                limit = 120
            return _json(self, optimizer.log_tail(limit))
        if path == "/api/service/status":
            return _json(self, service.status())
        if path == "/api/service/storage":
            return _json(self, system.storage_breakdown(
                query.get("force", ["0"])[0] in ("1", "true", "yes")))
        if path == "/api/service/state":
            return _json(self, {"ok": True, **service.state()})
        if path == "/api/service/smart":
            return _json(self, service.smart())
        if path == "/api/service/systemd":
            return _json(self, service.systemd_units(
                query.get("type", ["service"])[0]))
        if path == "/api/service/systemd/status":
            return _json(self, service.systemd_status(
                query.get("unit", [""])[0]))
        if path == "/api/service/journal":
            try:
                lines = int(query.get("lines", ["200"])[0])
            except ValueError:
                lines = 200
            return _json(self, service.journal(
                query.get("unit", [""])[0], lines,
                query.get("priority", [""])[0],
                query.get("since", [""])[0],
                query.get("boot", ["1"])[0] not in ("0", "false", "no")))
        if path == "/api/service/log":
            try:
                limit = int(query.get("limit", ["160"])[0])
            except ValueError:
                limit = 160
            return _json(self, service.log_tail(limit))
        if path == "/api/service/system-report":
            return _json(self, service.system_report())
        if path == "/api/storage/status":
            return _json(self, storage.status())
        if path == "/api/storage/btrfs/status":
            return _json(self, storage.btrfs_status(query.get("path", ["/"])[0]))
        if path == "/api/system/programs":
            return _json(self, programs.status())
        if path == "/api/system/programs/job":
            return _json(self, programs.job_status())
        if path == "/api/vm/status":
            return _json(self, vm.status())
        if path == "/api/vm/log":
            return _json(self, vm.logs(query.get("name", [""])[0], query.get("limit", ["200"])[0]))
        if path == "/api/security/firewall":
            return _json(self, firewall.status())
        if path == "/api/security/crypto":
            return _json(self, disk_crypto.status())
        if path == "/api/security/crypto/inventory":
            return _json(self, disk_crypto.inventory(query.get("path", [""])[0]))
        if path == "/api/security/crypto/reencrypt/status":
            return _json(self, disk_crypto.reencrypt_status())
        if path == "/api/updates/log":
            try:
                limit = int(query.get("limit", ["120"])[0])
            except ValueError:
                limit = 120
            return _json(self, {"lines": updates.log_tail(limit)})
        # ── PortProton (обёртка в стиле «Снимки системы») ──
        if path == "/api/portproton":
            return _json(self, portproton_mod.status())
        if path == "/api/portproton/job":
            return _json(self, {"job": portproton_mod.job_status()})
        if path == "/api/portproton/latest":
            return _json(self, portproton_mod.latest_release())
        if path == "/api/portproton/log":
            try:
                limit = int(query.get("limit", ["160"])[0])
            except ValueError:
                limit = 160
            return _json(self, {"lines": portproton_mod.log_tail(limit)})
        if path == "/api/docker/status":
            return _json(self, docker_mod.status())
        if path == "/api/docker/containers":
            return _json(self, docker_mod.containers())
        if path == "/api/docker/images":
            return _json(self, docker_mod.images())
        if path == "/api/docker/daemon/log":
            try:
                limit = int(query.get("limit", ["200"])[0])
            except ValueError:
                limit = 200
            return _json(self, {"lines": docker_mod.daemon_log(limit)})
        if path == "/api/docker/container/logs":
            ident = query.get("id", [""])[0]
            try:
                tail = int(query.get("tail", ["300"])[0])
            except ValueError:
                tail = 300
            return _json(self, docker_mod.container_logs(ident, tail))
        if path == "/api/store/apps":
            return _json(self, {"apps": apps_store.list_apps()})
        if path == "/api/store/summary":
            return _json(self, apps_store.summary())
        if path == "/api/store/health":
            return _json(self, apps_store.health())
        if path == "/api/store/updates":
            return _json(self, {"updates": apps_store.scan_updates(),
                                "dirs": [str(d) for d in apps_store._update_dirs()]})
        if path == "/api/store/webapp":
            return _json(self, apps_store.start_webapp(query.get("id", [""])[0]))
        if path == "/api/store/arch":
            return _json(self, apps_store.arch_search(query.get("q", [""])[0]))
        if path == "/api/store/aur":
            return _json(self, apps_store.aur_search(query.get("q", [""])[0]))
        if path == "/api/store/aur/review":
            return _json(self, apps_store.aur_preview(query.get("name", [""])[0]))
        if path == "/api/store/package/policy":
            return _json(self, apps_store.package_policy())
        if path == "/api/store/installed":
            return _json(self, apps_store.installed_packages(query.get("q", [""])[0]))
        if path == "/api/store/jobs":
            job_id = query.get("id", [""])[0]
            if job_id:
                return _json(self, apps_store.job(job_id) or {"ok": False, "error": "Задание не найдено"})
            return _json(self, apps_store.jobs())
        if path == "/api/store/pkg":
            return _json(self, apps_store.pkg_details(query.get("name", [""])[0]))
        if path == "/api/wallpapers":
            return _json(self, core.wallpaper_status())
        if path == "/api/wallpaper/palette":
            return _json(self, wallpaper_theme.palette(
                query.get("path", [""])[0]))
        if path == "/api/system/code":
            name = query.get("name", ["shell"])[0].strip().lower()
            targets = {
                "shell": Path("/usr/share/infinityos/domicile/shell.js"),
                "theme": Path("/usr/share/infinityos/shell/assets/theme.css"),
            }
            target = targets.get(name)
            if target is None or not target.is_file():
                return _json(self, {"ok": False,
                                    "error": "system code not found"}, 404)
            try:
                text = target.read_text(encoding="utf-8", errors="replace")
            except OSError as exc:
                return _json(self, {"ok": False, "error": str(exc)}, 500)
            return _json(self, {"ok": True, "name": name, "text": text})
        if path == "/api/icons":
            names = [x.strip() for x in query.get("names", [""])[0].split(",") if x.strip()]
            icons = {}
            for name in names[:120]:
                data = _icon_data_url(name)
                if data:
                    icons[name] = data
            return _json(self, {"icons": icons})
        if path == "/api/icon":
            return self._serve_icon(
                query.get("name", [""])[0],
                probe=query.get("probe", ["0"])[0] in ("1", "true", "yes"))
        if path == "/api/tray":
            return _json(self, tray_mod.manager.snapshot())
        if path == "/api/tray/icon":
            key = query.get("id", [""])[0]
            data, icon_name = tray_mod.manager.icon(key)
            if data:
                return self._send_bytes(data, "image/png", 300,
                                        _bytes_etag(data))
            resolved = core.resolve_icon(icon_name) if icon_name else None
            ctype = (ICON_CONTENT_TYPES.get(Path(resolved).suffix.lower(), "")
                     if resolved else "")
            if resolved and ctype:
                try:
                    stat = os.stat(resolved)
                    cache_key = (resolved, stat.st_mtime_ns, stat.st_size)
                    etag = '"%x-%x"' % (stat.st_mtime_ns, stat.st_size)
                except OSError:
                    cache_key = None
                    etag = None
                data = _icon_cache_get(cache_key) if cache_key else None
                if data is None:
                    try:
                        data = Path(resolved).read_bytes()
                    except OSError:
                        data = None
                    if data is not None and cache_key:
                        _icon_cache_put(cache_key, data)
                if data is not None:
                    return self._send_bytes(data, ctype, 3600, etag)
            cache_key = ("tray-letter", icon_name or "?")
            data = _icon_cache_get(cache_key)
            if data is None:
                data = core.letter_icon(icon_name or "?").encode("utf-8")
                _icon_cache_put(cache_key, data)
            return self._send_bytes(data, "image/svg+xml", 600,
                                    _bytes_etag(data))
        if path == "/api/notes/folders":
            # Список строк: и библиотека, и редактор ждут массив имён папок.
            return _json(self, {"folders": notes.folder_names()})
        if path == "/api/notes/tags":
            return _json(self, {"tags": notes.tags()})
        if path == "/api/notes/stats":
            return _json(self, notes.stats())
        if path == "/api/notes/tree":
            return _json(self, {"tree": notes.tree()})
        if path == "/api/notes/by-tag":
            return _json(self, {"articles": notes.by_tag(query.get("tag", [""])[0])})
        if path == "/api/notes/list":
            folder = query.get("folder", [None])[0]
            sort = query.get("sort", [None])[0]
            items = notes.list_articles(folder=folder, sort=sort)
            # Разные окна исторически читали список по-разному: редактор —
            # d.articles, книги — d.notes. Отдаём оба ключа и сам массив.
            return _json(self, {"articles": items, "notes": items, "items": items})
        if path == "/api/notes/search":
            return _json(self, {"results": notes.search_articles(query.get("q", [""])[0])})
        if path == "/api/notes/search-all":
            q = query.get("q", [""])[0].strip()
            try:
                limit = max(1, min(50, int(query.get("limit", ["12"])[0])))
            except (TypeError, ValueError):
                limit = 12
            items = notes.search_articles(q)[:limit] if q else []
            lowered = q.lower()
            tags = [{"tag": t["name"], "count": t.get("count", 0)}
                    for t in notes.tags() if lowered and lowered in t["name"].lower()]
            return _json(self, {"notes": items, "tags": tags[:limit]})
        if path == "/api/notes/get":
            try:
                data = notes.get_full(int(query.get("id", ["0"])[0]))
            except (TypeError, ValueError):
                data = {"error": "not found"}
            return _json(self, data, 404 if data.get("error") else 200)
        if path == "/api/notes/attachments":
            return _json(self, notes.attachments(query.get("note", [""])[0]))
        if path == "/api/notes/attachments-all":
            return _json(self, notes.attachments_all())
        if path == "/api/notes/attachment":
            target = notes.attachment_path(query.get("note", [""])[0],
                                           query.get("file", [""])[0])
            if not target:
                self.send_error(404)
                return
            ctype = (mimetypes.guess_type(str(target))[0]
                     or "application/octet-stream")
            return self._send_bytes(target.read_bytes(), ctype)
        if path == "/api/notes/version/list":
            try:
                return _json(self, notes.list_versions(int(query.get("id", ["0"])[0])))
            except (TypeError, ValueError):
                return _json(self, {"versions": []})
        if path == "/api/notes/comment/list":
            try:
                return _json(self, notes.list_comments(int(query.get("note", ["0"])[0])))
            except (TypeError, ValueError):
                return _json(self, {"comments": []})
        if path == "/api/notes/plugins":
            return _json(self, {"plugins": notes.plugins()})
        if path == "/api/notes/view":
            folder = query.get("folder", [""])[0] or None
            sort = query.get("sort", ["date"])[0]
            view = query.get("view", ["active"])[0]
            tag = query.get("tag", [""])[0] or None
            term = query.get("q", [""])[0] or None
            items = notes.list_notes(folder=folder, sort=sort, view=view,
                                     tag=tag, query=term)
            return _json(self, {"articles": [notes.article(n) for n in items],
                                "total": len(items)})
        if path == "/api/notes/daily":
            return _json(self, notes.daily_note(query.get("date", [""])[0] or None))
        if path == "/api/notes/templates":
            return _json(self, notes.list_templates())
        if path == "/api/notes/attachment-text":
            return _json(self, notes.attachment_text(
                query.get("note", [""])[0], query.get("file", [""])[0]))
        if path == "/api/notes/version/get":
            try:
                nid = int(query.get("id", ["0"])[0])
                version = int(query.get("v", ["0"])[0])
            except (TypeError, ValueError):
                return _json(self, {"error": "Версия не найдена"}, 400)
            return _json(self, notes.get_version(nid, version))
        if path == "/api/notes/graph":
            return _json(self, notes.graph_data())
        if path == "/api/notes/semantic/status":
            return _json(self, {"enabled": False, "ready": False,
                                "stale": False, "groups": 0, "generated": 0})
        if path == "/api/notes/backlinks":
            return _json(self, notes.backlinks(query.get("id", [""])[0]))
        if path == "/api/notes/unresolved":
            return _json(self, {"unresolved": notes.unresolved_links()})
        if path == "/api/notes/outline":
            return _json(self, notes.outline(query.get("id", [""])[0]))
        if path == "/api/notes/properties":
            return _json(self, notes.properties(query.get("id", [""])[0]))
        if path == "/api/offline/notes":
            return self._offline_notes()
        if path == "/api/workspace/notes":
            folder = query.get("folder", ["inbox"])[0]
            return _json(self, {"articles": notes.list_articles(folder=folder,
                                                                view="active")})
        if path == "/api/profiles":
            return _json(self, core.profiles())
        if path == "/api/offload/config":
            return _json(self, {"enabled": False, "tasks": {},
                                "device": query.get("device", [""])[0]})
        if path == "/api/collab/inbox":
            return _json(self, {"invites": []})
        if path == "/api/collab/status":
            return _json(self, {"active": False, "token": ""})
        if path == "/api/social/inbox":
            return _json(self, {"items": []})
        if path == "/api/social/profile":
            return _json(self, social.profile_get())
        if path == "/api/social/agent/status":
            return _json(self, social.agent_status())
        if path == "/api/social/health":
            return _json(self, social.health())
        if path == "/api/custom-mode/templates":
            return _json(self, {"templates": notes.custom_templates()})
        if path == "/api/custom-mode/list":
            return _json(self, notes.custom_list(query.get("id", [""])[0]))
        if path == "/api/custom-mode/template":
            return _json(self, notes.custom_template(
                query.get("key", [""])[0]))
        if path == "/api/custom-mode/artifact":
            note_id = query.get("id", [""])[0]
            slug = query.get("slug", [""])[0]
            html = notes.custom_artifact(note_id, slug)
            if html is None:
                return _json(self, {"error": "Артефакт не найден"}, 404)
            if query.get("edit", [""])[0] == "1":
                html = _inject_edit_helper(html)
            data = html.encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header(
                "Content-Security-Policy",
                "default-src 'none'; "
                "img-src 'self' data: blob: https:; "
                "font-src 'self' data: https:; "
                "media-src 'self' data: blob: https:; "
                "style-src 'self' 'unsafe-inline' https:; "
                "script-src 'self' 'unsafe-inline'; "
                "connect-src 'self'")
            self.end_headers()
            self.wfile.write(data)
            return
        if path == "/api/quick-notes":
            # Панель Shift+Space и мини-окно: отдельное хранилище, чтобы
            # быстрые заметки не засоряли основную базу заметок.
            return _json(self, {"ok": True, "notes": quick_notes.list_notes()})
        if path == "/api/notes":
            folder = query.get("folder", [None])[0]
            search = query.get("q", [None])[0]
            tag = query.get("tag", [None])[0]
            sort = query.get("sort", [None])[0]
            items = notes.list_articles(folder=folder, sort=sort)
            if search:
                items = notes.search_articles(search)
            elif tag:
                items = notes.by_tag(tag)
            return _json(self, {"notes": items, "articles": items})
        if path.startswith("/api/notes/") and path.rsplit("/", 1)[-1].isdigit():
            note = notes.get_note(int(path.rsplit("/", 1)[1]))
            if not note:
                return _json(self, {"error": "not found"}, 404)
            return _json(self, note)
        if path == "/api/media/files":
            return _json(self, {"items": media_mod.media.scan(), "folders": media_mod.media.folders()})
        if path == "/api/media/statistics":
            return _json(self, media_mod.statistics())
        if path == "/api/media/music-index":
            try:
                limit = int(query.get("limit", ["100"])[0])
                offset = int(query.get("offset", ["0"])[0])
            except (TypeError, ValueError):
                limit, offset = 100, 0
            return _json(self, media_mod.music_index(
                limit=limit, offset=offset,
                genre=query.get("genre", [None])[0],
                mood=query.get("mood", [None])[0]))
        if path == "/api/media/search":
            term = (query.get("q") or query.get("query") or [""])[0]
            try:
                limit = int((query.get("limit") or ["50"])[0])
            except (TypeError, ValueError):
                limit = 50
            return _json(self, media_mod.search(term, limit=limit))
        if path == "/api/media/video-index":
            return _json(self, media_mod.video_index())
        if path == "/api/media/settings":
            return _json(self, media_mod.get_settings())
        if path == "/api/media/recommend/state":
            return _json(self, media_mod.recommend_state())
        if path == "/api/media/recommendations":
            kind = str(query.get("kind", ["music"])[0] or "music").lower()
            if kind in ("video", "series") and not media_mod.recommend_state().get("video"):
                return _json(self, {"ok": False, "reason": "disabled",
                                    "error": "Рекомендации фильмов и сериалов выключены"}, 403)
            return _json(self, media_mod.recommendations(
                kind, query.get("limit", ["20"])[0],
                query.get("offset", ["0"])[0]))
        if path == "/api/media/playlists":
            return _json(self, media_mod.get_playlists())
        if path == "/api/media/favorites":
            return _json(self, media_mod.favorite_ids())
        if path == "/api/media/favorites/tracks":
            return _json(self, {"tracks": media_mod.favorites()["tracks"]})
        if path == "/api/media/favorites/videos":
            return _json(self, {"videos": media_mod.favorites()["videos"]})
        if path == "/api/media/collections":
            return _json(self, media_mod.get_collections())
        if path.startswith("/api/media/collections/"):
            return _json(self, media_mod.collection_one(path.rsplit("/", 1)[-1]))
        if path == "/api/media/duplicates":
            return _json(self, {"duplicates": [], "groups": [],
                                "duplicate_groups": []})
        if path == "/api/media/index-progress":
            return _json(self, media_mod.index_progress())
        if path == "/api/media/random":
            return _json(self, media_mod.random_video())
        if path == "/api/media/lyrics":
            return _json(self, media_mod.lyrics_get(query.get("track_id", [""])[0]))
        if path == "/api/media/moods":
            return _json(self, {"moods": []})
        if path == "/api/media/vlc-check":
            return _json(self, media_mod.vlc_check())
        if path == "/api/media/validate-all":
            # UI проверяет библиотеку обычным GET (media.html → «Проверка
            # файлов»), а обработчик жил только в do_POST — кнопка получала
            # 404 и показывала «not implemented».
            return _json(self, media_mod.validate_all())
        if path.startswith("/api/media/vlc-status/"):
            return _json(self, media_mod.hls_status(path.rsplit("/", 1)[-1]))
        if path.startswith("/api/media/subtitle/"):
            raw = path[len("/api/media/subtitle/"):].strip("/")
            encoded, _dot, ext = raw.rpartition(".")
            target = media_mod.subtitle_file(encoded, ext)
            if not target:
                return _json(self, {"error": "Субтитры не найдены"}, 404)
            ctype = ("text/vtt; charset=utf-8" if ext.lower() == "vtt"
                     else "text/plain; charset=utf-8")
            return self._serve_photos_raw(target, ctype)
        if path.startswith("/api/media/hls/"):
            chunks = path[len("/api/media/hls/"):].strip("/").split("/")
            if len(chunks) < 2:
                return _json(self, {"error": "Файл не найден"}, 404)
            target = media_mod.hls_file(chunks[0], chunks[1])
            if not target:
                return _json(self, {"error": "Файл не найден"}, 404)
            ctype = ("application/vnd.apple.mpegurl" if target.endswith(".m3u8")
                     else "video/mp2t")
            return self._serve_photos_raw(target, ctype, max_age=0)
        if path == "/api/media/autoclean/state":
            return _json(self, media_mod.autoclean_state())
        if path == "/api/media/autoclean/count":
            return _json(self, media_mod.autoclean_state())
        if path.startswith("/api/media/autoclean/job/"):
            return _json(self, media_mod.autoclean_job(path.rsplit("/", 1)[-1]))
        if path == "/api/media/music-discovery/state":
            return _json(self, media_mod.music_discovery_state())
        if path == "/api/media/encryption/status":
            return _json(self, media_mod.encryption_status())
        if path == "/api/media/encryption/list":
            return _json(self, media_mod.encryption_list(
                query.get("type", ["music"])[0], query.get("q", [""])[0],
                query.get("limit", ["500"])[0]))
        if path == "/api/media/playlist":
            return _json(self, media_mod.playlist_one(query.get("id", [""])[0]))
        if path.startswith("/api/media/playlist-cover/"):
            ident = path[len("/api/media/playlist-cover/"):].strip("/")
            target = media_mod.playlist_cover_path(ident)
            if not target:
                return _json(self, {"error": "Обложка не найдена"}, 404)
            return self._serve_photos_raw(target, "image/jpeg")
        if path.startswith("/api/media/poster/"):
            ident = path[len("/api/media/poster/"):].strip("/")
            target = media_mod.poster_file(ident)
            if not target:
                return _json(self, {"error": "Обложка не найдена"}, 404)
            return self._serve_photos_raw(target, "image/jpeg")
        if path.startswith("/api/media/still/"):
            target = media_mod.still_file(path.rsplit("/", 1)[-1])
            if not target:
                return _json(self, {"error": "Кадр не найден"}, 404)
            return self._serve_photos_raw(target, "image/jpeg")
        if path.startswith("/api/media/cover/"):
            ident = path[len("/api/media/cover/"):].strip("/")
            target = media_mod.track_cover_file(ident)
            if not target:
                return _json(self, {"error": "Обложка не найдена"}, 404)
            return self._serve_photos_raw(target, "image/jpeg")
        if path == "/api/media/music-download":
            target = media_mod.music_download(query.get("id", [""])[0])
            if not target:
                return _json(self, {"error": "Файл не найден"}, 404)
            return self._serve_download(target)
        if path == "/api/media/download":
            target = media_mod.video_download(query.get("id", [""])[0])
            if not target:
                return _json(self, {"error": "Файл не найден"}, 404)
            return self._serve_download(target)
        if path.startswith("/api/media/series/"):
            name = urllib.parse.unquote(path[len("/api/media/series/"):].strip("/"))
            return _json(self, media_mod.series_get(name))
        if path == "/api/media/transcode-progress/" or path.startswith("/api/media/transcode-progress/"):
            return _json(self, media_mod.transcode_progress(path.rsplit("/", 1)[-1]))
        if path == "/api/media/file-info":
            target = media_mod._find_path(query.get("id", [""])[0])
            if not target:
                return _json(self, {"error": "Файл не найден"}, 404)
            stat = os.stat(target)
            return _json(self, {"filepath": target, "filename": os.path.basename(target),
                                "size": stat.st_size, "exists": True})
        if path == "/api/photos/upload/state":
            return _json(self, photos.upload_state())
        if path == "/api/photos/index":
            return _json(self, photos.index({k: v[0] for k, v in query.items()}))
        if path == "/api/photos/search":
            return _json(self, photos.search(query.get("q", [""])[0],
                                              query.get("limit", [500])[0]))
        if path == "/api/photos/albums":
            return _json(self, photos.albums())
        if path == "/api/photos/persons":
            return _json(self, photos.persons())
        if path == "/api/photos/events":
            return _json(self, photos.events())
        if path == "/api/photos/timeline":
            return _json(self, photos.timeline())
        if path == "/api/photos/dirs":
            return _json(self, {"dirs": photos.dirs()})
        if path == "/api/photos/slideshow":
            return _json(self, photos.slideshow(query.get("album_id", [""])[0]))
        if path == "/api/photos/editor":
            return self._send_bytes(photos.editor_html().encode("utf-8"),
                                    "text/html; charset=utf-8")
        if path.startswith("/api/photos/file/"):
            ident = path[len("/api/photos/file/"):].strip("/")
            target = photos.file_path(ident)
            if not target:
                return _json(self, {"error": "Фото не найдено"}, 404)
            return self._serve_photos_raw(target, photos.mime_for(target))
        if path.startswith("/api/photos/thumb/"):
            ident = path[len("/api/photos/thumb/"):].strip("/")
            target = photos.file_path(ident)
            if not target:
                return _json(self, {"error": "Фото не найдено"}, 404)
            thumb = photos.thumb_path(ident)
            if not thumb.is_file():
                photos._make_thumb(target, ident)
            if thumb.is_file():
                return self._serve_photos_raw(str(thumb), "image/jpeg")
            return self._serve_photos_raw(target, photos.mime_for(target))
        if path.startswith("/api/photos/photo/"):
            return _json(self, photos.one(path.rsplit("/", 1)[-1]))
        if path.startswith("/api/photos/download/"):
            ident = path[len("/api/photos/download/"):].strip("/")
            target = photos.file_path(ident)
            if not target:
                return _json(self, {"error": "Фото не найдено"}, 404)
            return self._serve_download(target)
        if path.startswith("/api/photos/"):
            return _json(self, {"ok": False, "error": "not implemented",
                                "items": [], "photos": [], "albums": [],
                                "persons": [], "events": []}, 404)
        if path == "/api/torrent/list":
            return _json(self, torrent.list_torrents())
        if path == "/api/torrent/details":
            return _json(self, torrent.details(query.get("hash", [""])[0]))
        if path == "/api/torrent/files":
            return _json(self, torrent.files(query.get("scope", ["downloaded"])[0]))
        if path == "/api/torrent/settings":
            return _json(self, torrent.settings())
        if path == "/api/ytdlp/status":
            return _json(self, ytdlp.status())
        if path == "/api/torrent/create/status":
            return _json(self, torrent.create_status(query.get("taskId", [""])[0]))
        if path in ("/api/torrent/stream", "/api/torrent/stream-transcoded"):
            info_hash = query.get("hash", [""])[0]
            file_index = query.get("file", ["0"])[0]
            target, error = self._torrent_stream_target(info_hash, file_index)
            if not target:
                return _json(self, {"error": error or "Файл ещё не скачан"}, 404)
            return self._serve_files_raw({
                "path": [target],
                "growing": ["1"],
                "hash": [info_hash],
                "growing_idle": ["5"],
                "dl": query.get("dl", ["0"]),
            })
        if path == "/api/repos":
            return _json(self, torrent.repos_list())
        if path == "/api/repos/items":
            return _json(self, torrent.repos_items(query.get("id", [""])[0]))
        # ── Рабочее пространство (/workspace) ─────────────────────────────
        if path == "/api/workspace/state":
            return _json(self, workspace_mod.get_state(
                query.get("folder", ["inbox"])[0]))
        if path == "/api/workspace/notes":
            return _json(self, workspace_mod.list_notes(
                query.get("folder", ["inbox"])[0]))
        # ── AI База знаний (/ai) ──────────────────────────────────────────
        if path == "/api/ai/list":
            try:
                page = int(query.get("p", ["1"])[0] or 1)
            except (TypeError, ValueError):
                page = 1
            return _json(self, ai_answers.list_answers(page))
        if path == "/api/ai/get":
            return _json(self, ai_answers.get_answer(query.get("id", [""])[0]))
        if path == "/api/ai/search":
            return _json(self, ai_answers.search(query.get("q", [""])[0]))
        # Профили и совместное использование в этой сборке отключены
        # осознанно (ПЛАН: без сетевых профилей и совместной работы).
        if path == "/api/profiles":
            return _json(self, {"profiles": [], "ok": True,
                                "disabled": True,
                                "error": "Профили отключены в этой сборке"})
        if path.startswith("/api/media/stream/"):
            encoded = path.rsplit("/", 1)[-1]
            target = media_mod.decode_path(encoded)
            if not target or not os.path.isfile(target):
                return _json(self, {"error": "Файл не найден"}, 404)
            return self._serve_files_raw({"path": [target],
                                          "dl": query.get("dl", ["0"])})
        if path.startswith("/api/media/video-stream/"):
            ident = path.rsplit("/", 1)[-1]
            target = media_mod._find_path(ident)
            if not target or not os.path.isfile(target):
                return _json(self, {"error": "Видео не найдено"}, 404)
            return self._serve_files_raw({"path": [target]})
        if path.startswith("/api/media/cover/"):
            return self.send_error(404)
        if path.startswith("/api/media/poster/"):
            return self.send_error(404)
        if path == "/api/media/player-commands":
            return _json(self, {"seq": 0, "commands": []})
        if path == "/api/zim":
            return _json(self, {"items": zim_mod.scan(), "folders": zim_mod.folders(),
                                "status": zim_mod.status()})
        if path == "/api/zim/files":
            return _json(self, zim_mod.scan())
        if path == "/api/zim/status":
            return _json(self, zim_mod.status())
        if path == "/api/zim/search":
            book = query.get("f", [""])[0] or query.get("book", [""])[0]
            term = query.get("q", [""])[0]
            if book:
                return _json(self, zim_mod.search_entries(
                    book, term, query.get("page", ["1"])[0]))
            return _json(self, {"url": zim_mod.search_url(book, term)})
        if path == "/api/zim/entry":
            return _json(self, zim_mod.entry(
                query.get("f", [""])[0], query.get("p", [""])[0]))
        if path == "/api/zim/list":
            return _json(self, zim_mod.list_entries(
                query.get("f", [""])[0], query.get("page", ["1"])[0],
                query.get("n", ["50"])[0]))
        if path == "/api/zim/random":
            return _json(self, zim_mod.random_entry(
                query.get("f", [""])[0]))
        if path == "/api/zim/stream":
            content, ctype = zim_mod.stream_entry(
                query.get("f", [""])[0], query.get("p", [""])[0])
            if content is None:
                return _json(self, {"error": "Запись не найдена"}, 404)
            return self._send_bytes(
                content, ctype or "application/octet-stream", max_age=86400,
                headers={
                    "X-Content-Type-Options": "nosniff",
                    "Content-Security-Policy":
                        "sandbox; default-src 'none'; img-src 'self' data: blob:; "
                        "media-src 'self'; style-src 'unsafe-inline'; font-src 'self' data:",
                })
        if path == "/api/userwiki/status":
            return _json(self, userwiki.status())
        if path == "/api/userwiki/list":
            return _json(self, {"wikis": userwiki.list_wikis()})
        if path.startswith("/api/userwiki/"):
            tail = path[len("/api/userwiki/"):].strip("/")
            parts = [urllib.parse.unquote(item) for item in tail.split("/") if item]
            if not parts:
                return _json(self, {"ok": False, "error": "not found"}, 404)
            wiki_id = parts[0]
            if len(parts) == 1:
                return _json(self, userwiki.get(wiki_id))
            if len(parts) == 2 and parts[1] == "pages":
                return _json(self, {"pages": userwiki.pages(wiki_id)})
            if len(parts) == 2 and parts[1] == "entry":
                return _json(self, userwiki.entry(
                    wiki_id, query.get("p", [""])[0]))
            if len(parts) == 2 and parts[1] == "search":
                return _json(self, userwiki.search(
                    wiki_id, query.get("q", [""])[0]))
            if len(parts) == 2 and parts[1] == "export":
                payload, filename = userwiki.export_zip(wiki_id)
                if payload is None:
                    return _json(self, {"ok": False, "error": "Вики не найдена"}, 404)
                return self._send_bytes(payload, "application/zip", 60)
            return _json(self, {"ok": False, "error": "not found"}, 404)
        # Совместный доступ офлайн-сборки: UI запрашивает часть ручек через GET,
        # а обработчик жил только в do_POST. Без этих строк fetch получал
        # HTML-страницу 404 и r.json() падал, ломая панель целиком.
        if path == "/api/collab/inbox":
            return _json(self, {"invites": []})
        if path == "/api/collab/my-rooms":
            return _json(self, {"rooms": []})
        if path == "/api/collab/status":
            return _json(self, {"active": False, "token": ""})
        if path == "/api/collab/requests":
            return _json(self, {"requests": []})
        if path.startswith("/api/collab/"):
            return _json(self, {"ok": False,
                                "error": "Совместный доступ недоступен в офлайн-сборке"})
        if path == "/api/coordination/peers":
            return _json(self, {"peers": []})
        if path == "/api/html" or path.startswith("/api/html/"):
            data, status = html_viewer.handle("GET", path, query)
            return _json(self, data, status)
        if path == "/api/ask-models":
            return _json(self, html_viewer.ask_models())
        if path == "/api/wget/status":
            return _json(self, html_viewer.wget_status(
                str((query.get("job_id") or [""])[0])))
        if path == "/api/protondb/status":
            return _json(self, protondb.status())
        if path == "/api/protondb/game":
            return _json(self, protondb.game(
                str((query.get("id") or [""])[0])))
        if path == "/api/protondb/index":
            return _json(self, protondb.index())
        if path == "/api/books":
            return _json(self, books_compat.ref_books())
        if path == "/api/books/read":
            chapter = query.get("ch", [None])[0]
            try:
                chapter = int(chapter) if chapter not in (None, "") else None
            except ValueError:
                chapter = None
            target = collection.resolve(query.get("f", [""])[0])
            return _json(self, books_compat.read_book(target, chapter))
        if path == "/api/books/search":
            term = (query.get("q", [""])[0] or "").lower()
            results = []
            for item in books_compat.ref_books():
                if term and (term in item["name"].lower() or term in item.get("author", "").lower()):
                    results.append(item)
            return _json(self, {"results": results})
        if path == "/api/books/progress":
            return _json(self, books_compat.get_progress(
                collection.resolve(query.get("f", [""])[0])))
        if path == "/api/books/cover":
            target = collection.resolve(query.get("f", [""])[0])
            data = books_compat.cover_bytes(target) if target else None
            if data is None and query.get("id", [""])[0]:
                data = books_mod.cover(query.get("id", [""])[0])
            if not data:
                self.send_error(404)
                return
            # Обложки бывают PNG и JPEG: отдаём правильный Content-Type.
            mime = "image/png" if data[:8] == b"\x89PNG\r\n\x1a\n" else "image/jpeg"
            return self._send_bytes(data, mime, 600)
        if path == "/api/books/image":
            data = books_compat.image_bytes(
                collection.resolve(query.get("f", [""])[0]),
                query.get("img", [""])[0])
            if not data:
                self.send_error(404)
                return
            mime = "image/png" if data[:8] == b"\x89PNG\r\n\x1a\n" else "image/jpeg"
            return self._send_bytes(data, mime, 600)
        if path == "/api/books/raw":
            target = books_compat._allowed_path(
                collection.resolve(query.get("f", [""])[0]))
            if not target:
                self.send_error(404)
                return
            ext = os.path.splitext(target)[1].lower()
            mime = {
                ".mp3": "audio/mpeg", ".m4b": "audio/mp4", ".m4a": "audio/mp4",
                ".ogg": "audio/ogg", ".opus": "audio/ogg", ".flac": "audio/flac",
            }.get(ext, "application/octet-stream")
            try:
                size = os.path.getsize(target)
                fh = open(target, "rb")
            except OSError:
                self.send_error(404)
                return
            with fh:
                self.send_response(200)
                self.send_header("Content-Type", mime)
                self.send_header("Content-Length", str(size))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                while True:
                    chunk = fh.read(65536)
                    if not chunk:
                        break
                    self.wfile.write(chunk)
            return
        if path == "/api/books/comic":
            ident = query.get("id", [""])[0]
            item = books_mod.find_book(ident)
            if not item:
                self.send_error(404)
                return
            data, mime = books_mod.comic_page(
                item["path"], query.get("n", ["0"])[0])
            if not data:
                self.send_error(404)
                return
            return self._send_bytes(data, mime, 600)
        if path == "/api/books/cover/preview":
            target = query.get("p", [""])[0]
            resolved = os.path.realpath(os.path.expanduser(target))
            covers = os.path.realpath(str(books_compat.COVER_DIR))
            if not target or not os.path.isfile(resolved) or not resolved.startswith(covers):
                self.send_error(404)
                return
            return self._send_bytes(open(resolved, "rb").read(), "image/png", 600)
        if path == "/api/books/edit":
            return _json(self, {"error": "Редактирование книги недоступно в офлайн-сборке"})
        if path == "/api/bookmarks":
            return _json(self, books_compat.list_bookmarks(query.get("type", [None])[0]))
        if path == "/api/achievements":
            return _json(self, books_compat.achievements())
        if path == "/api/health":
            return _json(self, books_compat.health())
        if path == "/api/tts":
            text = query.get("text", [""])[0]
            data, ctype = speech_mod.synthesize(
                text,
                engine=query.get("engine", [""])[0],
                voice=query.get("voice", [""])[0],
                speaker=query.get("speaker", [""])[0],
                fmt=query.get("format", ["wav"])[0])
            if data is None:
                return _json(self, ctype if isinstance(ctype, dict) else
                             {"error": "TTS недоступен"}, 503)
            self.send_response(200)
            self.send_header("Content-Type", ctype or "audio/wav")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)
            return
        if path == "/api/tts/voices":
            return _json(self, books_compat.tts_voices())
        if path == "/api/stt/status":
            return _json(self, speech_mod.stt_status())
        if path == "/api/speech/global":
            return _json(self, speech_global.status())
        if path == "/api/book-categories":
            return _json(self, books_compat._categories())
        if path == "/api/book-folders":
            folder_id = query.get("id", [""])[0]
            if folder_id:
                return _json(self, books_compat.folders_get(folder_id))
            return _json(self, books_compat._folders())
        if path == "/api/collection/genres":
            return _json(self, collection.collection_genres())
        if path == "/api/collection/authors":
            return _json(self, collection.collection_authors())
        if path == "/api/collection/series":
            return _json(self, collection.collection_series())
        if path == "/api/collection/books":
            return _json(self, collection.collection_books(
                author_id=query.get("author_id", ["0"])[0],
                series_id=query.get("series_id", ["0"])[0],
                genre_id=query.get("genre_id", ["0"])[0],
                page=query.get("page", ["1"])[0],
                page_size=query.get("page_size", ["100"])[0],
                light=query.get("light", ["0"])[0] in ("1", "true", "yes"),
                query=query.get("q", [""])[0]))
        if path == "/api/offline/books":
            payload = collection.offline_books_zip()
            if payload is None:
                return _json(self, {"ok": False,
                                    "error": "Библиотека слишком велика для одного архива"}, 413)
            self.send_response(200)
            self.send_header("Content-Type", "application/zip")
            self.send_header("Content-Disposition",
                             'attachment; filename="infinityos-books.zip"')
            self.send_header("Content-Length", str(len(payload)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(payload)
            return
        if path == "/api/stats/recommendations/books":
            try:
                days = int(query.get("days", ["30"])[0])
            except ValueError:
                days = 30
            return _json(self, books_compat.recommendations_books(days))
        if path == "/api/stats/recommendations/concrete":
            try:
                limit = int(query.get("limit", ["15"])[0])
            except ValueError:
                limit = 15
            return _json(self, books_compat.recommendations_concrete(limit))
        if path == "/api/stats/recommendations/ai":
            return _json(self, {"items": []})
        if path.startswith("/api/stats/recommendations/"):
            return _json(self, {"items": [], "recommendations": []})
        if path == "/api/config/language":
            return _json(self, {"lang": "ru"})
        if path == "/api/books/open":
            data = books_mod.open_book(query.get("id", [""])[0])
            if not data:
                return _json(self, {"error": "not found"}, 404)
            return _json(self, data)
        if path == "/api/books/file":
            return self._serve_book_file(query.get("id", [""])[0])
        if path == "/api/media/status":
            return _json(self, media_mod.media.status())
        if path == "/api/media/tracks":
            return _json(self, media_mod.media.tracks())
        # Общий «мягкий» ответ для неизвестных GET /api/media/*. ВАЖНО: он должен
        # стоять ПОСЛЕ /api/media/status, иначе mini-плеер и панель получали
        # пустой статус (ok:true, без текущего трека) и не показывали воспроизведение.
        if path.startswith("/api/media/"):
            # Честный 404 вместо «ok: true»: раньше любая незнакомая ручка
            # (скачивание, загрузка, плейлисты) отвечала успехом с пустыми
            # массивами, и интерфейс делал вид, что действие выполнено.
            return _json(self, {"ok": False, "error": "not implemented",
                                "items": [], "tracks": [],
                                "videos": [], "playlists": []}, 404)
        if path == "/api/agent/models":
            # Открытие выбора модели — момент, когда список должен быть
            # точным (пользователь мог только что добавить .gguf).
            discovered = agent.models(force=True)
            names = [item.get("name") for item in discovered if item.get("name")]
            default = names[0] if names else "local-model"
            return _json(self, {"models": names or ["local-model"],
                                "defaultModel": default,
                                "items": discovered,
                                "config": core.load_config().get("agent", {})})
        if path == "/api/models":
            # Совместимость с ZIM-читалкой эталона: она ждёт плоский список
            # имён для выбора модели перевода/ассистента.
            discovered = agent.models(force=True)
            names = [item.get("name") for item in discovered if item.get("name")]
            return _json(self, {"models": names or ["local-model"],
                                "defaultModel": names[0] if names else "local-model"})
        if path == "/api/fm-ai-tasks":
            include = query.get("include_disabled", ["0"])[0] in ("1", "true", "yes")
            return _json(self, fm_ai_tasks.list_jobs(include))
        if path.startswith("/api/fm-ai-tasks/"):
            parts = [urllib.parse.unquote(p) for p in path[len("/api/fm-ai-tasks/"):].split("/")
                     if p]
            if len(parts) >= 2 and parts[1] == "runs":
                return _json(self, fm_ai_tasks.get_runs(parts[0]))
            if len(parts) >= 2 and parts[1] == "output":
                return _json(self, fm_ai_tasks.get_output(
                    parts[0], query.get("session_id", [""])[0]))
            return _json(self, {"ok": False, "error": "not found"}, 404)
        if path == "/api/agent/status":
            return _json(self, agent.server_status())
        if path == "/api/agent/folders":
            return _json(self, {"folders": agent.folders()})
        if path == "/api/agent/files":
            return _json(self, agent.files_list(query.get("folder", [""])[0]))
        if path == "/api/agent/files/read":
            return _json(self, agent.file_read(query.get("path", [""])[0]))
        if path == "/api/agent/tools":
            return _json(self, {"tools": agent.tools_list()})
        if path.startswith("/api/agent/tools/"):
            tail = path.rsplit("/", 1)[1]
            index = path.rsplit("/", 2)[-2] if path.count("/") >= 5 else ""
            if tail in ("code", "export"):
                return _json(self, agent.tool_code(index))
            return _json(self, {"error": "not found"}, 404)
        if path == "/api/agent/memory":
            return _json(self, agent.memory_all())
        if path == "/api/agent/memory/global":
            return _json(self, agent.global_memory(query.get("q", [""])[0]))
        if path == "/api/agent/todos":
            return _json(self, {"todos": agent.list_todos()})
        if path == "/api/agent/todos/stats":
            return _json(self, agent.todo_stats())
        if path == "/api/agent/scheduled-tasks":
            return _json(self, {"tasks": agent.scheduled_tasks(),
                                "summary": agent.scheduled_summary()})
        if path == "/api/agent/sudo/status":
            return _json(self, agent.sudo_status())
        if path == "/api/agent/engine/status":
            return _json(self, agent.engine_status())
        if path == "/api/agent/plugins/cordis":
            # Cordis-плагины в нашей сборке не подключаются: отдаём то же,
            # что и engine/status (сейчас — пустой список), чтобы панель
            # движка в агенте не показывала ошибку 404.
            return _json(self, {"plugins": agent.engine_status().get("plugins") or []})
        if path == "/api/agent/dreams/history":
            return _json(self, agent.dreams_history(query.get("limit", ["10"])[0]))
        if path == "/api/agent/dreams/settings":
            return _json(self, agent.dreams_settings())
        if path == "/api/agent/memory-graph":
            data = agent.memory_graph_html().encode("utf-8")
            return self._send_bytes(data, "text/html; charset=utf-8")
        if path == "/api/agent/agent-designer":
            data = agent.agent_designer_html().encode("utf-8")
            return self._send_bytes(data, "text/html; charset=utf-8")
        if path == "/api/agent/sessions":
            return _json(self, {"sessions": agent.list_sessions()})
        if path.startswith("/api/agent/sessions/"):
            session_id = path.rsplit("/", 1)[1]
            if session_id.endswith(".json"):
                session_id = session_id[:-5]
            agent_session = agent.get_session(session_id)
            if not agent_session:
                return _json(self, {"error": "not found"}, 404)
            return _json(self, agent_session)
        if path in ("", "/"):
            return self._serve_file("home.html")
        if path == "/panel":
            return self._serve_file("panel.html")
        if path == "/dockpop":
            return self._serve_file("dockpop.html")
        if path == "/workspaces":
            return self._serve_file("workspaces.html")
        if path == "/palette":
            return self._serve_file("palette.html")
        if path == "/menu":
            return self._serve_file("menu.html")
        if path == "/popover":
            return self._serve_file("popover.html")
        if path == "/power":
            return self._serve_file("power.html")
        if path == "/osd":
            return self._serve_file("osd.html")
        if path == "/widgets":
            return self._serve_file("apps/widgets.html")
        if path == "/miniplayer":
            return self._serve_file("apps/miniplayer.html")
        if path == "/agent-mini":
            return self._serve_file("apps/agent_mini.html")
        if path == "/quick-notes":
            return self._serve_file("apps/quick_notes.html")
        # Интерфейс Infinity Agent: страница и ассеты взяты из эталона,
        # запросы идут на /agentai/* (см. static/agentai/adapter.js).
        if path == "/agentai":
            return self._serve_file("apps/agent.html")
        if path == "/agentai/adapter.js":
            return self._serve_file("static/agentai/adapter.js")
        if path.startswith("/agentai/assets/"):
            rel = posixpath.normpath(path[len("/agentai/assets/"):])
            if rel in ("", ".") or rel.startswith(".."):
                self.send_error(404)
                return
            return self._serve_file("static/agentai/" + rel)
        if path.startswith("/vendor/"):
            rel = posixpath.normpath(path[len("/vendor/"):])
            if rel in ("", ".") or rel.startswith(".."):
                self.send_error(404)
                return
            return self._serve_file("static/vendor/" + rel)
        if path.startswith("/agentai/"):
            return self._agentai_get(path[len("/agentai"):], query)
        if path == "/fractalis-web" or path == "/fractalis-web/":
            return self._serve_fractalis_web("index.html")
        if path.startswith("/fractalis-web/"):
            rel = posixpath.normpath(path[len("/fractalis-web/"):])
            if rel in ("", ".") or rel.startswith(".."):
                self.send_error(404)
                return
            return self._serve_fractalis_web(rel)
        if path.startswith("/custom/"):
            return self._serve_custom(path[len("/custom/"):])
        if path.startswith("/assets/"):
            return self._serve_file(path.lstrip("/"))
        if path.startswith("/html/library/"):
            asset = html_viewer.library_file(path)
            if asset is None:
                self.send_error(404)
                return
            data, ctype, headers = asset
            self.send_response(200)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(data)))
            for name, value in headers.items():
                self.send_header(name, value)
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(data)
            return
        if path.startswith("/static/"):
            referer = self.headers.get("Referer") or ""
            if "/html/viewer" in referer or "/html_viewer" in referer:
                rel = path[len("/static/"):]
                if rel in (
                    "css/module_rail.css", "js/module_rail.js", "js/dialogs.js",
                    "js/i18n.js", "js/qdrant_add.js",
                ):
                    return self._serve_file("static/html_viewer/" + rel)
            return self._serve_file(path.lstrip("/"))
        if path == "/notes":
            if query.get("open"):
                return self._serve_file("apps/notes_edit.html")
            return self._serve_file("apps/notes.html")
        if path == "/books":
            return self._serve_file("apps/books.html")
        if path == "/settings":
            return self._serve_file("apps/settings.html")
        if path in ("/html/viewer", "/html_viewer"):
            return self._serve_file("apps/html_viewer.html")
        if path == "/notes/edit":
            return self._serve_file("apps/notes_edit.html")
        if path == "/notes/graph":
            return self._serve_file("apps/notes_graph.html")
        if path == "/notes/custom":
            return self._serve_file("apps/notes_custom.html")
        # Страницы, портированные из эталона: страницы «Загрузки»,
        # «Медиастор», «Рабочее пространство» и «AI База знаний».
        if path in ("/media", "/media/"):
            return self._serve_file("apps/media.html")
        if path == "/downloads":
            return self._serve_file("apps/downloads.html")
        if path == "/mediastore":
            return self._serve_file("apps/mediastore.html")
        if path == "/workspace":
            return self._serve_file("apps/workspace.html")
        if path == "/ai":
            return self._serve_file("apps/ai_answers.html")
        if path == "/memory":
            # Полноценная 3D-страница эталона требует отдельного графа
            # (/api/brain/*). В этой сборке «Память» показывает реальное
            # содержимое памяти агента — без выдуманных данных.
            data = agent.memory_graph_html().encode("utf-8")
            return self._send_bytes(data, "text/html; charset=utf-8")
        if path in ("/excalidraw", "/excalidraw/"):
            return self._serve_file("static/excalidraw/index.html")
        if path.startswith("/excalidraw/assets/"):
            rel = posixpath.normpath(path[len("/excalidraw/"):])
            if rel in ("", ".") or rel.startswith(".."):
                self.send_error(404)
                return
            return self._serve_file("static/excalidraw/" + rel)
        if path == "/zim":
            return self._serve_file("apps/zim.html")
        if path == "/zim/view":
            return self._serve_file("apps/zim_view.html")
        if path == "/screenshots":
            return self._serve_file("apps/screenshots.html")
        if path == "/docker":
            return self._serve_file("apps/docker.html")
        if path == "/extensions":
            return self._serve_file("apps/extensions.html")
        if path.startswith("/extensions/"):
            # The isolated :8788 origin is the permission boundary.  If it
            # could not bind, fail closed instead of serving extension UI on
            # the shell origin with the session cookie.
            if getattr(self.server, "ext_server", None) is None:
                return _json(self, {"ok": False, "error": "extension origin unavailable"}, 503)
            tail = path[len("/extensions/"):]
            name, _, rel = tail.partition("/")
            if name and not name.startswith("_"):
                return self._serve_extension_asset(name, rel)
            self.send_error(404)
            return
        if path == "/apps/notes" and query.get("open"):
            return self._serve_file("apps/notes_edit.html")
        if path.startswith("/apps/"):
            rel = path.lstrip("/")
            if "." not in rel.rsplit("/", 1)[-1]:
                rel += ".html"
            return self._serve_file(rel)
        # Эталонный файловый менеджер: страница и его API (/filemanager/*).
        # Отдаём ту же страницу, что и приложение «Файлы» (/apps/files), чтобы
        # путь из эталона работал как есть.
        if path in ("/filemanager", "/filemanager/"):
            return self._serve_file("apps/files.html")
        if path.startswith("/filemanager/"):
            return self._filemanager_get(path, query)
        # Свой VCS выключен в этой сборке. Страница агента (agentai_bots.js)
        # опрашивает /api/vcs/log|status|diff|show и ждёт JSON: раньше здесь
        # отдавался HTML-404, парсер падал и чип показывал «ошибка» вместо
        # понятного «VCS выключен». Отвечаем 403 так, как ждёт UI.
        if path.startswith("/api/vcs"):
            return _json(self, {"ok": False, "code": "vcs_disabled",
                                "error": "Свой VCS выключен — включите модуль "
                                         "«Свой VCS» в админке"}, 403)
        # Панели агента: см. _AGENTAI_COMPAT_PREFIXES. Отдаём то же, что
        # отдал бы /agentai/api/..., но по «плоскому» пути.
        if _agentai_compat_path(path):
            return self._agentai_get(path, query)
        if path.startswith("/api/"):
            # Неизвестный API-путь: отдаём JSON, а не HTML-404. Иначе
            # клиенты, которые сразу вызывают r.json(), падают с
            # «Unexpected token '<'» вместо понятного «не найдено».
            return _json(self, {"ok": False, "error": "not found",
                                "code": "not_found"}, 404)
        self.send_error(404)

    # ── API интерфейса Infinity Agent (/agentai) ──────────────────────────
    def _agentai_get(self, sub, query):
        sub = sub or "/"
        # Наблюдатели эталона (плагины, файловая панель) держат EventSource.
        # Держим соединение открытым редкими keepalive: короткий ответ браузер
        # принял бы за обрыв и запустил опрос каждые 3 секунды.
        if sub in ("/api/plugins/watch", "/api/fs/watch"):
            return self._agentai_watch()
        status, data = agentai.handle("GET", sub, query=query)
        return _agentai_send(self, status, data)

    def _events_stream(self):
        """SSE-канал оболочки: тема/окна/столы вместо частого опроса.

        Клиент (панель) получает `hello` сразу после подписки и делает
        первичный снимок обычным GET. Дальше сервер пушит события
        `clients`/`workspaces`, а HTTP-опрос остаётся редким fallback.
        Соединение close-delimited: keep-alive здесь не нужен.
        """
        sub = events.subscribe()
        self.close_connection = True
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Connection", "close")
        self.send_header("X-Accel-Buffering", "no")
        self.end_headers()
        try:
            self.wfile.write(b": connected\n\n")
            self.wfile.flush()
            while True:
                item = sub.get(10.0)
                if item is None:
                    # Таймаут/закрытие: heartbeat. Если клиент ушёл,
                    # запись бросит исключение и мы отпишемся.
                    self.wfile.write(b": ping\n\n")
                else:
                    kind, payload = item
                    self.wfile.write(("event: %s\ndata: %s\n\n"
                                      % (kind, payload)).encode("utf-8"))
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass
        finally:
            events.unsubscribe(sub)

    def _agentai_watch(self):
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Connection", "close")
        self.end_headers()
        try:
            self.wfile.write(b": connected\n\n")
            self.wfile.flush()
            while True:
                time.sleep(15)
                self.wfile.write(b": ping\n\n")
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass

    def _agentai_chat_stream(self, sub):
        match = re.match(r"^/api/sessions/([^/]+)/chat/stream$", sub)
        session_id = urllib.parse.unquote(match.group(1)) if match else ""
        body = _read_body(self)
        try:
            payload = json.loads(body or b"{}")
        except ValueError:
            payload = {}
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Connection", "close")
        self.send_header("X-Accel-Buffering", "no")
        self.end_headers()
        try:
            for chunk in agentai.stream_chat(session_id, payload):
                self.wfile.write(chunk)
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError):
            pass

    def _agentai_ask_stream(self):
        body = _read_body(self)
        try:
            payload = json.loads(body or b"{}")
        except ValueError:
            payload = {}
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Connection", "close")
        self.send_header("X-Accel-Buffering", "no")
        self.end_headers()
        try:
            for chunk in agentai.stream_persona(payload):
                self.wfile.write(chunk)
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError):
            pass

    def _agentai_write(self, method, sub, query):
        body = _read_body(self)
        ctype = self.headers.get("Content-Type") or ""
        payload = {}
        if "json" in ctype or not ctype:
            try:
                payload = json.loads(body or b"{}")
            except ValueError:
                payload = {}
        status, data = agentai.handle(
            method, sub, query=query,
            payload=payload if isinstance(payload, dict) else {},
            raw=body, content_type=ctype)
        return _agentai_send(self, status, data)

    # ── Совместимость с API эталонного файлового менеджера ────────────────
    def _filemanager_get(self, path, query):
        endpoint = path[len("/filemanager/"):]
        if endpoint == "profile-root":
            return _json(self, fm_compat.profile_root())
        if endpoint == "platform":
            return _json(self, fm_compat.platform_info())
        if endpoint == "list":
            data, error = fm_compat.listing(query.get("path", [""])[0])
            if error:
                return _json(self, {"detail": error}, 400)
            return _json(self, data)
        if endpoint == "info":
            data = fm_compat.info(query.get("path", [""])[0])
            if not data:
                return _json(self, {"detail": "Файл не найден"}, 404)
            return _json(self, data)
        if endpoint == "properties":
            data = fm_compat.properties(query.get("path", [""])[0])
            if not data:
                return _json(self, {"detail": "Файл не найден"}, 404)
            return _json(self, data)
        if endpoint == "disks":
            return _json(self, fm_compat.disks())
        if endpoint == "search":
            return _json(self, fm_compat.search(
                query.get("path", [""])[0], query.get("query", [""])[0],
                query.get("max_results", ["200"])[0]))
        if endpoint == "read":
            data, error = fm_compat.read(query.get("path", [""])[0])
            if error:
                return _json(self, {"detail": error}, 400)
            return _json(self, data)
        if endpoint == "associations":
            return _json(self, fm_compat.association_map())
        if endpoint == "encryption/status":
            return _json(self, {"enabled": False, "available": False})
        if endpoint == "clipboard/get":
            return _json(self, fm_compat.clipboard_get())
        if endpoint == "trash/list":
            return _json(self, {"items": [], "total": 0})
        if endpoint in ("share/incoming",):
            return _json(self, {"grants": []})
        if endpoint in ("shares",):
            return _json(self, {"shares": []})
        if endpoint in ("share-profiles",):
            return _json(self, {"profiles": []})
        if endpoint in ("mobile-templates",):
            return _json(self, {"enabled": False, "available": False})
        if endpoint == "windows-apps":
            return _json(self, {"apps": []})
        if endpoint == "download":
            return self._serve_files_raw({"path": [query.get("path", [""])[0]],
                                          "dl": ["1"]})
        if endpoint == "thumbnail":
            target = files.thumbnail(query.get("path", [""])[0])
            if not target:
                self.send_error(404)
                return
            return self._serve_files_raw({"path": [target]})
        # Потоковые превью: /preview/image/<путь>, /preview/video/<путь>,
        # /preview/audio/<путь>. Путь приходит URL-кодированным целиком.
        for kind in ("image", "video", "audio"):
            prefix = "preview/%s/" % kind
            if endpoint.startswith(prefix):
                raw = urllib.parse.unquote(endpoint[len(prefix):])
                if raw and not os.path.isabs(raw):
                    raw = "/" + raw
                if not files._ok(raw) or not os.path.isfile(raw):
                    self.send_error(404)
                    return
                return self._serve_files_raw({"path": [raw]})
        return _json(self, {"detail": "Не найдено"}, 404)

    def _filemanager_post(self, path):
        endpoint = path[len("/filemanager/"):]
        data = _read_json(self)
        if endpoint == "associations":
            result, error = fm_compat.set_association(
                data.get("ext") or "", data.get("target") or "",
                data.get("method") or "auto", data.get("label") or "",
                bool(data.get("delete")))
            if error:
                return _json(self, {"detail": error}, 400)
            return _json(self, result)
        if endpoint == "clipboard/set":
            result, error = fm_compat.clipboard_set(
                data.get("items") or [], data.get("action") or "copy")
            if error:
                return _json(self, {"detail": error}, 403)
            return _json(self, result)
        if endpoint == "clipboard/paste-item":
            result, error = fm_compat.paste_item(
                data.get("src") or "", data.get("dest_dir") or "",
                data.get("action") or "copy", bool(data.get("force")))
            if error:
                status = 409 if "exists" in error.lower() else 400
                return _json(self, {"detail": error}, status)
            return _json(self, result)
        if endpoint == "copy":
            result, error = fm_compat.copy(
                data.get("source") or "", data.get("destination") or "")
            if error:
                status = 409 if "exists" in error.lower() else 400
                return _json(self, {"detail": error}, status)
            return _json(self, result)
        if endpoint == "search-content":
            return _json(self, fm_compat.search_content(
                data.get("path") or "", data.get("query") or "",
                data.get("max_results") or 100))
        # N4: съёмные носители. Монтирование/размонтирование/извлечение —
        # действия пользователя, а не скрытая запись в ФС, поэтому они
        # разрешены и идут через udisks2 (polkit), а не напрямую mount(8).
        if endpoint in ("disks/mount", "disks/unmount", "disks/eject"):
            action = {
                "disks/mount": fm_compat.mount_disk,
                "disks/unmount": fm_compat.unmount_disk,
                "disks/eject": fm_compat.eject_disk,
            }[endpoint]
            result, error = action(data.get("device") or "")
            if error:
                return _json(self, {"detail": error}, 400)
            return _json(self, result)
        if endpoint == "open-external":
            return _json(self, files.open_target(data.get("path") or ""))
        if endpoint == "show-in-folder":
            return _json(self, {"ok": True})
        if endpoint == "terminal":
            return _json(self, files.open_terminal(
                data.get("cwd") or str(files.HOME)))
        if endpoint == "open-with":
            app_id = data.get("app_id") or data.get("app")
            if app_id:
                return _json(self, files.open_with(
                    data.get("path") or "", app_id))
            return _json(self, {"ok": False,
                                "error": "Выбор программы не поддерживается"}, 400)
        # Всё остальное меняет файлы: удаление, переименование, перемещение,
        # создание, запись, архивы, загрузка, шифрование, публикация.
        return _json(self, {"detail": fm_compat.READONLY_ERROR}, 403)

    def _upload_file(self, query):
        dest = files._abs(query.get("dest", [""])[0])
        name = os.path.basename(query.get("name", ["upload.bin"])[0]) or "upload.bin"
        if not files._ok(dest) or not os.path.isdir(dest):
            return _json(self, {"ok": False, "error": "каталог недоступен"}, 400)
        target = files._unique(os.path.join(dest, name))
        if not files._writable(target):
            return _json(self, {"ok": False, "error": "Запись в этот каталог запрещена"}, 403)
        try:
            length = int(self.headers.get("Content-Length", "0") or 0)
        except ValueError:
            length = 0
        self._body_consumed = True
        if length > 2 * 1024 * 1024 * 1024:
            return _json(self, {"ok": False, "error": "Загрузка слишком большая"}, 413)
        try:
            with open(target, "wb") as fh:
                remaining = length
                while remaining > 0:
                    chunk = self.rfile.read(min(262144, remaining))
                    if not chunk:
                        break
                    fh.write(chunk)
                    remaining -= len(chunk)
        except OSError as exc:
            return _json(self, {"ok": False, "error": str(exc)}, 500)
        return _json(self, {"ok": True, "path": target})

    def _torrent_stream_target(self, info_hash, index):
        """Resolve a torrent file path even before aria2 has created the file.

        ``torrent.stream()`` only returns an existing file, so a player opened
        right after "Play" used to get a 404.  The detail list names the
        destination before the first byte arrives; the growing reader below
        waits for it.
        """
        if not info_hash:
            return "", "Не указан infoHash"
        deadline = time.time() + 10.0
        last_error = "Файл ещё не скачан"
        while True:
            try:
                target = torrent.stream(info_hash, index)
            except Exception as exc:  # noqa: BLE001 - report a useful error
                target = ""
                last_error = str(exc) or last_error
            if target:
                return target, ""
            try:
                details = torrent.details(info_hash)
            except Exception as exc:  # noqa: BLE001 - report a useful error
                details = {"error": str(exc)}
            if isinstance(details, dict):
                error = str(details.get("error") or "").strip()
                if error:
                    return "", error
                item = details.get("torrent")
                if isinstance(item, dict):
                    file_list = item.get("files")
                    try:
                        ordinal = int(index)
                    except (TypeError, ValueError):
                        ordinal = 0
                    if isinstance(file_list, list) and 0 <= ordinal < len(file_list):
                        selected = file_list[ordinal]
                        if isinstance(selected, dict):
                            path = str(selected.get("path") or "").strip()
                            if path and files._ok(path):
                                # The file itself may still be zero bytes or
                                # absent; _serve_growing_file waits for it.
                                return path, ""
                    if item.get("complete") is True:
                        last_error = "Файл ещё не скачан"
                    elif str(item.get("status") or "").lower() in ("removed", "error"):
                        last_error = str(item.get("error") or "Торрент остановлен")
            if time.time() >= deadline:
                return "", last_error
            time.sleep(0.35)

    def _torrent_stream_state(self, info_hash):
        """'active' | 'complete' | 'error' for the growing reader."""
        if not info_hash:
            return "unknown", ""
        try:
            details = torrent.details(info_hash)
        except Exception as exc:  # noqa: BLE001 - report a useful error
            return "error", str(exc)
        if not isinstance(details, dict):
            return "unknown", ""
        error = str(details.get("error") or "").strip()
        if error:
            return "error", error
        item = details.get("torrent")
        if not isinstance(item, dict):
            return "unknown", ""
        error = str(item.get("error") or "").strip()
        if error:
            return "error", error
        if item.get("complete") is True:
            return "complete", ""
        if str(item.get("status") or "").lower() in ("removed", "error"):
            return "error", "Торрент остановлен"
        return "active", ""

    @staticmethod
    def _file_size(path):
        try:
            return os.path.getsize(path)
        except OSError:
            return 0

    def _file_content_type(self, target):
        ext = os.path.splitext(target)[1].lower()
        ctype = mimetypes.guess_type(target)[0] or "application/octet-stream"
        if ext in (".mp4", ".m4v"):
            return "video/mp4"
        if ext == ".mkv":
            return "video/x-matroska"
        if ext == ".webm":
            return "video/webm"
        if ext == ".mp3":
            return "audio/mpeg"
        if ext == ".flac":
            return "audio/flac"
        if ext == ".ogg":
            return "audio/ogg"
        if ext == ".wav":
            return "audio/wav"
        return ctype

    def _serve_growing_file(self, target, query):
        """Stream a file while another process is appending to it.

        Unlike a normal file answer this response has no Content-Length unless
        the client asked for a closed range.  HTTP/1.1 then uses the mandatory
        ``Connection: close`` as the body delimiter.  aria2's ``inorder``
        download makes the prefix playable while the rest arrives.
        """
        info_hash = query.get("hash", [""])[0]
        try:
            idle_timeout = max(0.5, float(query.get("growing_idle", ["5"])[0]))
        except (TypeError, ValueError):
            idle_timeout = 5.0
        ctype = self._file_content_type(target)
        range_header = self.headers.get("Range", "")
        match = re.match(r"bytes=(\d*)-(\d*)", range_header or "")
        start = 0
        wanted_end = None
        suffix_len = 0
        if match:
            if match.group(1) == "" and match.group(2) != "":
                suffix_len = int(match.group(2))
            else:
                start = int(match.group(1) or 0)
                if match.group(2):
                    wanted_end = int(match.group(2))
        if start < 0 or (wanted_end is not None and wanted_end < start):
            self.send_response(416)
            self.send_header("Content-Range", f"bytes */{self._file_size(target)}")
            self.send_header("Content-Length", "0")
            self.send_header("Connection", "close")
            self.end_headers()
            self.close_connection = True
            return

        # Wait for the first requested byte (or metadata) instead of sending a
        # zero-length 200/206 that players treat as a damaged file.
        deadline = time.time() + 30.0
        size = self._file_size(target)
        while size <= start and suffix_len == 0:
            state, error = self._torrent_stream_state(info_hash)
            if state == "error":
                return _json(self, {"error": error or "Торрент недоступен"}, 404)
            if state == "complete" and size <= start:
                return _json(self, {"error": "Файл ещё не скачан"}, 404)
            if time.time() >= deadline:
                return _json(self, {"error": "Файл ещё не скачан"}, 404)
            time.sleep(0.35)
            size = self._file_size(target)

        if suffix_len:
            while size <= 0:
                state, error = self._torrent_stream_state(info_hash)
                if state == "error":
                    return _json(self, {"error": error or "Торрент недоступен"}, 404)
                if state == "complete":
                    return _json(self, {"error": "Файл ещё не скачан"}, 404)
                if time.time() >= deadline:
                    return _json(self, {"error": "Файл ещё не скачан"}, 404)
                time.sleep(0.35)
                size = self._file_size(target)
            start = max(0, size - suffix_len)
            wanted_end = size - 1

        # A closed range gets a fixed 206.  Open-ended/no-range requests stay
        # close-delimited so the body can grow.
        fixed_length = wanted_end is not None
        if fixed_length:
            while size <= wanted_end:
                state, error = self._torrent_stream_state(info_hash)
                if state == "error":
                    return _json(self, {"error": error or "Торрент недоступен"}, 404)
                if state == "complete":
                    break
                if time.time() >= deadline:
                    break
                time.sleep(0.35)
                size = self._file_size(target)
            wanted_end = min(wanted_end, size - 1)
            if wanted_end < start:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{size}")
                self.send_header("Content-Length", "0")
                self.send_header("Connection", "close")
                self.end_headers()
                self.close_connection = True
                return
            length = wanted_end - start + 1
            status = 206
        else:
            length = None
            status = 200

        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Connection", "close")
        self.send_header("Cache-Control", "no-cache")
        if fixed_length:
            self.send_header("Content-Range", f"bytes {start}-{wanted_end}/{size}")
            self.send_header("Content-Length", str(length))
        if query.get("dl", ["0"])[0] in ("1", "true"):
            name = os.path.basename(target)
            self.send_header("Content-Disposition", "attachment; filename*=UTF-8''" +
                             urllib.parse.quote(name))
        self.end_headers()
        self.close_connection = True

        pos = start
        remaining = length
        idle_since = time.time()
        try:
            with open(target, "rb", buffering=0) as fh:
                fh.seek(pos)
                while remaining is None or remaining > 0:
                    current = self._file_size(target)
                    if pos < current:
                        to_read = min(65536, current - pos)
                        if remaining is not None:
                            to_read = min(to_read, remaining)
                        chunk = fh.read(to_read)
                        if chunk:
                            self.wfile.write(chunk)
                            self.wfile.flush()
                            pos += len(chunk)
                            if remaining is not None:
                                remaining -= len(chunk)
                            idle_since = time.time()
                            continue
                    # EOF for now.  A completed/errored torrent ends the
                    # stream; without a hash (a test/local writer) an idle
                    # timeout prevents a stuck connection.
                    state, _error = self._torrent_stream_state(info_hash)
                    if state in ("complete", "error"):
                        break
                    if state == "unknown" and time.time() - idle_since >= idle_timeout:
                        break
                    time.sleep(0.3)
        except (BrokenPipeError, ConnectionResetError, OSError):
            # The player closed the range, the browser navigated away, or the
            # file disappeared.  Nothing useful can be sent after the headers.
            pass

    def _serve_files_raw(self, query):
        target = files._abs(query.get("path", [""])[0])
        growing = str(query.get("growing", ["0"])[0]).lower() in ("1", "true", "yes")
        if not files._ok(target):
            self.send_error(404)
            return
        if growing:
            return self._serve_growing_file(target, query)
        if not os.path.isfile(target):
            self.send_error(404)
            return
        size = os.path.getsize(target)
        ext = os.path.splitext(target)[1].lower()
        ctype = mimetypes.guess_type(target)[0] or "application/octet-stream"
        if ext in (".mp4", ".m4v"): ctype = "video/mp4"
        elif ext == ".mkv": ctype = "video/x-matroska"
        elif ext == ".webm": ctype = "video/webm"
        elif ext == ".mp3": ctype = "audio/mpeg"
        elif ext == ".flac": ctype = "audio/flac"
        elif ext == ".ogg": ctype = "audio/ogg"
        elif ext == ".wav": ctype = "audio/wav"
        start, end = 0, size - 1
        status = 200
        range_header = self.headers.get("Range", "")
        match = re.match(r"bytes=(\d*)-(\d*)", range_header or "")
        if match and size:
            if match.group(1):
                start = int(match.group(1))
            if match.group(2):
                end = min(int(match.group(2)), size - 1)
            if start > end or start >= size:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{size}")
                # HTTP/1.1: тело нулевой длины надо объявить явно, иначе
                # keep-alive-клиент ждёт байты до таймаута.
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            status = 206
        length = max(0, end - start + 1)
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(length))
        if status == 206:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        if query.get("dl", ["0"])[0] in ("1", "true"):
            name = os.path.basename(target)
            self.send_header("Content-Disposition", "attachment; filename*=UTF-8''" +
                             urllib.parse.quote(name))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        remaining = length
        try:
            with open(target, "rb") as fh:
                fh.seek(start)
                while remaining > 0:
                    chunk = fh.read(min(65536, remaining))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    remaining -= len(chunk)
        except OSError:
            pass

    def _serve_photos_raw(self, target, ctype, download=False, max_age=300):
        """Отдаёт файл фото/миниатюры с Range и кэшем."""
        if not target or not os.path.isfile(target):
            self.send_error(404)
            return
        size = os.path.getsize(target)
        start, end = 0, size - 1
        status = 200
        match = re.match(r"bytes=(\d*)-(\d*)", self.headers.get("Range", "") or "")
        if match and size:
            if match.group(1):
                start = int(match.group(1))
            if match.group(2):
                end = min(int(match.group(2)), size - 1)
            if start > end or start >= size:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{size}")
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            status = 206
        length = max(0, end - start + 1)
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(length))
        if status == 206:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        if download:
            self.send_header(
                "Content-Disposition",
                "attachment; filename*=UTF-8''" +
                urllib.parse.quote(os.path.basename(target)))
        self.send_header("Cache-Control",
                         "no-store" if download else "private, max-age=%d" % max_age)
        self.end_headers()
        remaining = length
        try:
            with open(target, "rb") as fh:
                fh.seek(start)
                while remaining > 0:
                    chunk = fh.read(min(65536, remaining))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    remaining -= len(chunk)
        except OSError:
            pass

    def _serve_download(self, target):
        """Отдаёт файл вложением с поддержкой Range (докачка)."""
        if not target or not os.path.isfile(target):
            self.send_error(404)
            return
        ctype = mimetypes.guess_type(str(target))[0] or "application/octet-stream"
        self._serve_photos_raw(target, ctype, download=True)

    def _serve_book_file(self, book_id):
        item = books_mod.find_book(book_id)
        if not item or not os.path.isfile(item["path"]):
            self.send_error(404)
            return
        ext = os.path.splitext(item["path"])[1].lower()
        mime = {
            ".pdf": "application/pdf",
            ".epub": "application/epub+zip",
            ".fb2": "application/x-fictionbook+xml",
            ".mobi": "application/x-mobipocket-ebook",
            ".azw3": "application/vnd.amazon.ebook",
            ".azw": "application/vnd.amazon.ebook",
        }.get(ext, "application/octet-stream")
        size = os.path.getsize(item["path"])
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(size))
        self.send_header("Content-Disposition", 'inline; filename="book' + ext + '"')
        self.send_header("Cache-Control", "max-age=600")
        self.end_headers()
        with open(item["path"], "rb") as fh:
            while True:
                chunk = fh.read(65536)
                if not chunk:
                    break
                self.wfile.write(chunk)

    def _serve_media(self, path, cache=600, allow_any=False):
        """Отдаёт фон с Range: видео в WebKit без этого не проигрывается."""
        target = os.path.abspath(os.path.expanduser(
            urllib.parse.unquote(path or "")))
        if not target or not os.path.isfile(target):
            self.send_error(404)
            return
        ext = os.path.splitext(target)[1].lower()
        media = (core.WALLPAPER_IMAGE_EXTS | core.WALLPAPER_VIDEO_EXTS
                 | core.WALLPAPER_HTML_EXTS)
        if not allow_any and ext not in media:
            self.send_error(404)
            return
        size = os.path.getsize(target)
        ctype = (CONTENT_TYPES.get(ext) or mimetypes.guess_type(target)[0]
                 or "application/octet-stream")
        if ext in (".mp4", ".m4v"):
            ctype = "video/mp4"
        elif ext == ".mkv":
            ctype = "video/x-matroska"
        elif ext == ".webm":
            ctype = "video/webm"
        elif ext in (".ogv", ".ogg"):
            ctype = "video/ogg"
        elif ext in (".html", ".htm"):
            ctype = "text/html; charset=utf-8"
        start, end = 0, size - 1
        status = 200
        match = re.match(r"bytes=(\d*)-(\d*)", self.headers.get("Range", "") or "")
        if match and size:
            if match.group(1):
                start = int(match.group(1))
            if match.group(2):
                end = min(int(match.group(2)), size - 1)
            if start > end or start >= size:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{size}")
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            status = 206
        length = max(0, end - start + 1)
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(length))
        if status == 206:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        no_cache = ext in (".html", ".htm", ".css", ".js", ".json")
        self.send_header("Cache-Control",
                         "no-cache" if no_cache else "max-age=%d" % int(cache))
        self.send_header("X-Content-Type-Options", "nosniff")
        if ext in (".html", ".htm", ".svg"):
            # A directly opened HTML/SVG wallpaper must not inherit the shell
            # API origin.  The sandbox gives it an opaque origin while still
            # allowing its own scripts and relative assets inside the iframe.
            self.send_header("Content-Security-Policy", "sandbox allow-scripts")
        self.end_headers()
        remaining = length
        try:
            with open(target, "rb") as fh:
                fh.seek(start)
                while remaining > 0:
                    chunk = fh.read(min(65536, remaining))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    remaining -= len(chunk)
        except OSError:
            pass

    def _serve_companion(self, rel):
        """Static LUMEN companion page and scripts."""
        base = Path("/usr/share/infinityos/companion").resolve()
        try:
            target = (base / urllib.parse.unquote(rel or "companions.html")).resolve()
            target.relative_to(base)
        except (OSError, ValueError):
            self.send_error(404)
            return
        if not target.is_file():
            self.send_error(404)
            return
        try:
            data = target.read_bytes()
        except OSError:
            self.send_error(404)
            return
        ctype = mimetypes.guess_type(str(target))[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript", "application/json"):
            ctype += "; charset=utf-8"
        self._send_bytes(data, ctype, 300, _bytes_etag(data))

    def _serve_any(self, path):
        self._serve_media(path, cache=600)

    def _serve_bootsplash_preview(self, path):
        """Public, allowlisted boot-splash preview image for `<img>` tags."""
        name = path[len("/bootsplash-preview/"):]
        if not name.endswith(".png"):
            self.send_response(404)
            self.end_headers()
            return
        theme_id = name[:-4]
        if not re.fullmatch(r"[a-z0-9][a-z0-9-]{1,48}", theme_id):
            self.send_response(404)
            self.end_headers()
            return
        target = Path("/usr/share/infinityos/bootsplash/preview") / f"{theme_id}.png"
        if not target.is_file():
            self.send_response(404)
            self.end_headers()
            return
        data = target.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", "image/png")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(data)

    def _serve_wallpaper_file(self, path):
        """Public read-only wallpaper image/video route for the shell.

        CSS `background-image` and `<img>` requests cannot send the
        `X-Infinity-Token` header, and a shell page on a file:// or custom
        origin does not send the HttpOnly session cookie either.  Restrict
        the route to the wallpaper roots so it cannot read arbitrary files.
        """
        target = Path(os.path.abspath(os.path.expanduser(
            urllib.parse.unquote(path or ""))))
        if not target.is_file():
            self.send_error(404)
            return
        try:
            resolved = target.resolve()
        except OSError:
            self.send_error(404)
            return
        # Resolve before checking the suffix: evil.png -> evil.html must not
        # pass the raster-only filter and then be served as text/html.
        ext = resolved.suffix.lower()
        if ext in core.WALLPAPER_HTML_EXTS or ext == ".svg":
            self.send_error(404)
            return
        if ext not in (core.WALLPAPER_IMAGE_EXTS | core.WALLPAPER_VIDEO_EXTS):
            self.send_error(404)
            return
        for root in self._wallpaper_asset_roots():
            if resolved == root or root in resolved.parents:
                self._serve_media(str(resolved), cache=600)
                return
        self.send_error(403)

    def _wallpaper_asset_roots(self):
        roots = []
        try:
            cfg = core.load_config()
            app = cfg.get("appearance") if isinstance(cfg.get("appearance"), dict) else {}
            show = app.get("slideshow") if isinstance(app.get("slideshow"), dict) else {}
            for value in (app.get("wallpaper_folder"), show.get("folder")):
                if value:
                    roots.append(Path(os.path.expanduser(str(value))))
            wallpaper = ((cfg.get("home") or {}).get("desktop_wallpaper")
                         or app.get("wallpaper"))
            if wallpaper:
                candidate = os.path.expanduser(str(wallpaper))
                if os.path.isabs(candidate):
                    roots.append(Path(candidate).parent)
        except Exception:
            pass
        # Personal wallpapers are listed by /api/wallpapers from these
        # directories, so the public image route must allow them too.
        home = Path(os.path.expanduser("~"))
        roots.extend([
            home / "Pictures",
            home / "Pictures" / "Wallpapers",
            home / "Wallpapers",
            Path("/usr/share/backgrounds"),
            Path("/usr/share/wallpapers"),
        ])
        resolved = []
        for root in roots:
            try:
                resolved.append(Path(root).resolve())
            except OSError:
                pass
        return resolved

    def _serve_wallpaper_asset(self, rel):
        """Relative CSS/JS/images for HTML wallpapers through /wallpaper-fs/."""
        target = Path("/" + (rel or "").lstrip("/")).resolve()
        if not target.is_file():
            self.send_error(404)
            return
        ext = target.suffix.lower()
        allowed = (core.WALLPAPER_IMAGE_EXTS | core.WALLPAPER_VIDEO_EXTS
                   | {".css", ".js", ".mjs", ".json", ".woff", ".woff2",
                      ".ttf", ".otf", ".html", ".htm", ".svg"})
        if ext not in allowed:
            self.send_error(404)
            return
        for root in self._wallpaper_asset_roots():
            if target == root or root in target.parents:
                self._serve_media(str(target), cache=60, allow_any=True)
                return
        self.send_error(403)

    def _serve_icon(self, name, probe=False):
        path = core.resolve_theme_icon(name) if probe else core.resolve_icon(name)
        # /api/icon is public.  An absolute name must stay inside an icon root,
        # otherwise /tmp/evil.svg would be served as same-origin script.
        if path and os.path.isabs(str(name)):
            home = Path.home()
            roots = [
                Path("/usr/share/icons"),
                Path("/usr/share/pixmaps"),
                home / ".local/share/icons",
                home / ".icons",
            ]
            try:
                resolved = Path(path).resolve()
            except OSError:
                resolved = None
            if resolved is None or not any(
                resolved == root or root in resolved.parents
                for root in (Path(root).resolve() for root in roots)
            ):
                path = None
        ctype = ICON_CONTENT_TYPES.get(Path(path).suffix.lower(), "") if path else ""
        if probe and (not path or not ctype):
            self.send_response(404)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        if path and ctype:
            try:
                stat = os.stat(path)
                key = (path, stat.st_mtime_ns, stat.st_size)
                etag = '"%x-%x"' % (stat.st_mtime_ns, stat.st_size)
            except OSError:
                key = None
                etag = None
            data = _icon_cache_get(key) if key else None
            if data is None:
                data = _icon_payload(path)
                if data is not None and key:
                    _icon_cache_put(key, data)
            if data is not None:
                headers = {"X-Content-Type-Options": "nosniff"}
                if ctype == "image/svg+xml":
                    headers["Content-Security-Policy"] = "default-src 'none'; style-src 'unsafe-inline'"
                return self._send_bytes(data, ctype, 3600, etag, headers)
        key = ("letter", name or "?")
        data = _icon_cache_get(key)
        if data is None:
            data = core.letter_icon(name or "?").encode("utf-8")
            _icon_cache_put(key, data)
        self._send_bytes(
            data,
            "image/svg+xml",
            600,
            _bytes_etag(data),
            {
                "X-Content-Type-Options": "nosniff",
                "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
            },
        )

    def _serve_extension_asset(self, name, rel):
        """Статика расширения: HTML/CSS/JS/картинки внутри его папки."""
        manifest = ext_mod._manifest(name)
        if not manifest:
            self.send_error(404)
            return
        rel = (rel or "").strip("/")
        if not rel:
            rel = (manifest.get("entry") or {}).get("ui") or "index.html"
        try:
            target = ext_mod._safe_join(ext_mod.EXT_ROOT / name, rel)
        except (ValueError, OSError):
            self.send_error(404)
            return
        if target.is_dir():
            rel = (manifest.get("entry") or {}).get("ui") or "index.html"
            try:
                target = ext_mod._safe_join(ext_mod.EXT_ROOT / name, rel)
            except (ValueError, OSError):
                self.send_error(404)
                return
        if not target.is_file():
            self.send_error(404)
            return
        data = target.read_bytes()
        ctype = CONTENT_TYPES.get(target.suffix.lower()) or mimetypes.guess_type(str(target))[0] or "application/octet-stream"
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")
        # P4-4: даже при просмотре из редактора расширение не должно тянуть
        # внешние скрипты и ходить в сеть. connect-src 'self' оставляет только
        # мост оболочки; полноценная изоляция — на отдельном origin (:8788).
        self.send_header("Content-Security-Policy", EXT_CSP)
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        raw_path = urllib.parse.unquote(parsed.path)
        path = posixpath.normpath(raw_path)
        # normpath strips a trailing slash, but directory routes such as
        # /decentralization/ rely on it. Keep it so they do not redirect to
        # themselves in a loop.
        if raw_path.endswith("/") and path != "/":
            path += "/"
        if path.startswith("//"):
            path = path[1:]
        query = urllib.parse.parse_qs(parsed.query, keep_blank_values=True)
        # Wallpaper images are loaded as CSS/img subresources.  The shell page
        # may live on a file:// or custom origin, where the HttpOnly session
        # cookie is not sent; the route is read-only and restricted to the
        # wallpaper roots below.
        if path == "/api/wallpaper/file":
            return self._serve_wallpaper_file(query.get("path", [""])[0])
        if path.startswith("/bootsplash-preview/"):
            return self._serve_bootsplash_preview(path)
        # A1: все API-GET чувствительны (файлы, заметки, книги, KB, qdrant,
        # скриншоты, буфер, уведомления, иконки трея, медиа, фото и т.д.).
        # Cookie выставляется на HTML-страницах, внешние клиенты передают
        # X-Infinity-Token; без них — 401. Статические страницы/ассеты
        # остаются публичными, иначе не загрузится сам интерфейс.
        # /api/icon is a read-only resolver for <img> tags: the shell may be
        # on file://, where the HttpOnly cookie is not sent for images.
        if (path.startswith("/api/") or path.startswith("/html/library/")
                or path.startswith("/docker/api/") or path.startswith("/agentai/api/")
                or path.startswith("/filemanager/")) \
                and path != "/api/icon" and not self._authorized():
            return _json(self, {"ok": False, "error": "unauthorized"}, 401)
        if security_state.is_locked() and _locked_path(path):
            return _json(self, {"ok": False, "error": "locked"}, 423)
        try:
            self._route_get(path, query)
        except Exception as exc:
            _json(self, {"error": str(exc)}, 500)

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        raw_path = urllib.parse.unquote(parsed.path)
        path = posixpath.normpath(raw_path)
        if raw_path.endswith("/") and path != "/":
            path += "/"
        query = urllib.parse.parse_qs(parsed.query)
        try:
            if not self._guard_write():
                return
            if security_state.is_locked() and _locked_path(path):
                return _json(self, {"ok": False, "error": "locked"}, 423)
            if path == "/api/education" or path.startswith("/api/education/"):
                return education_mod.handle_post(self, path)
            if path == "/api/fractique/ensure":
                return _json(self, fractique.ensure())
            if path.startswith("/api/fractique/proxy/"):
                return fractique.proxy(
                    self, path[len("/api/fractique/proxy/"):], "POST",
                    _read_body(self))
            if path == "/api/fractique/set-wallpaper":
                return _json(self, fractique.set_wallpaper(_read_json(self)))
            if path == "/api/fractique/stop":
                return _json(self, fractique.stop())
            if path.startswith("/api/html/"):
                data, status = html_viewer.handle("POST", path, query, _read_json(self))
                return _json(self, data, status)
            if path == "/api/protondb/unpack":
                return _json(self, protondb.unpack())
            if path == "/api/wget/download":
                return _json(self, html_viewer.wget_start(_read_json(self)))
            if path == "/api/wget/cancel":
                return _json(self, html_viewer.wget_cancel(
                    str(_read_json(self).get("job_id") or "")))
            if path == "/api/ask-agent":
                return _json(self, html_viewer.ask_agent(_read_json(self)))
            if path == "/api/lan/start":
                return _json(self, lan.start(_read_json(self)))
            if path == "/api/lan/stop":
                return _json(self, lan.stop())
            if path == "/api/social/profile":
                try:
                    return _json(self, social.profile_save(_read_json(self)))
                except Exception as exc:
                    return _json(self, {"ok": False, "error": str(exc)}, 500)
            if path == "/api/social/agent/chat":
                try:
                    return _json(self, social.agent_chat(_read_json(self)))
                except Exception as exc:
                    return _json(self, {"ok": False, "error": str(exc)}, 500)
            if path == "/api/social/health":
                return _json(self, social.health())
            if path.startswith("/agentai/"):
                sub = path[len("/agentai"):]
                if re.match(r"^/api/sessions/[^/]+/chat/stream$", sub):
                    return self._agentai_chat_stream(sub)
                if sub == "/api/agentai/ask":
                    return self._agentai_ask_stream()
                return self._agentai_write("POST", sub, query)
            if path == "/api/agentai/ask":
                return self._agentai_ask_stream()
            if _agentai_compat_path(path):
                return self._agentai_write("POST", path, query)
            if path.startswith("/api/calendar"):
                if self._calendar_post(path):
                    return
                return _json(self, {"ok": False, "error": "not found"}, 404)
            if path.startswith("/filemanager/"):
                return self._filemanager_post(path)
            if path.startswith("/docker/api/"):
                if path == "/docker/api/images/upload":
                    body = _read_body(self)
                    fields, uploaded = _parse_multipart_fields(self, body)
                    filename, payload = uploaded.get("file") or (None, None)
                    if not payload:
                        return _json(self, {"ok": False, "error": "Файл не передан"}, 400)
                    return _json(self, docker_ui.upload_image(filename, payload))
                return _json(self, docker_ui.handle_post(path, _read_json(self)))
            if path == "/api/tray/activate":
                data = _read_json(self)
                return _json(self, tray_mod.manager.activate(
                    str(data.get("id") or "")))
            if path == "/api/tray/secondary":
                data = _read_json(self)
                return _json(self, tray_mod.manager.secondary_activate(
                    str(data.get("id") or "")))
            if path == "/api/tray/menu":
                data = _read_json(self)
                return _json(self, tray_mod.manager.menu(
                    str(data.get("id") or "")))
            if path == "/api/tray/event":
                data = _read_json(self)
                return _json(self, tray_mod.manager.menu_event(
                    str(data.get("id") or ""), data.get("item") or 0))
            if path == "/api/extensions/create":
                result = ext_mod.create_extension(_read_json(self))
                # Созданное расширение может сразу содержать ui-вклад —
                # оболочка должна увидеть его без перезапуска.
                if result.get("ok") and DESIGN_CALLBACK:
                    try:
                        DESIGN_CALLBACK()
                    except Exception:
                        pass
                return _json(self, result)
            if path == "/api/extensions/validate":
                data = _read_json(self)
                ext_id = str(data.get("id") or data.get("name") or "")
                if data.get("staging") or not data.get("live"):
                    return _json(self, ext_mod.validate_staging(ext_id))
                return _json(self, ext_mod.validate_extension(ext_id))
            if path == "/api/extensions/publish":
                data = _read_json(self)
                return _json(self, ext_mod.publish_staging(
                    str(data.get("id") or "")))
            if path == "/api/extensions/rollback":
                data = _read_json(self)
                return _json(self, ext_mod.rollback_extension(
                    str(data.get("id") or "")))
            if path == "/api/extensions/revoke":
                data = _read_json(self)
                return _json(self, ext_mod.revoke_extension(
                    data.get("id", ""), data.get("key", ""), data.get("reason", "")))
            if path in ("/api/extensions/install", "/api/extensions/upload"):
                body = _read_body(self)
                fields, uploaded = _parse_multipart_fields(self, body)
                filename, payload = uploaded.get("file") or (None, None)
                overwrite = str(fields.get("overwrite", "")).lower() in ("1", "true", "yes")
                if not payload and body[:2] == b"PK":
                    payload = body
                if not payload:
                    return _json(self, {"ok": False, "error": "Архив не передан"}, 400)
                signature = uploaded.get("signature", (None, None))[1]
                if not signature:
                    raw_sig = fields.get("signature") or ""
                    signature = raw_sig.encode("utf-8") if raw_sig else None
                confirm = str(fields.get("confirm", "")).lower() in ("1", "true", "yes")
                result = ext_mod.install_zip(payload, overwrite,
                                             signature=signature,
                                             confirm=confirm)
                # install_zip включает расширение сразу. Если в нём есть
                # ui-вклад (док/меню/токены), применяем его без перезапуска
                # оболочки — иначе кнопки появятся только после таймера.
                if result.get("ok") and DESIGN_CALLBACK:
                    try:
                        DESIGN_CALLBACK()
                    except Exception:
                        pass
                return _json(self, result)
            if path.startswith("/api/extensions/"):
                tail = path[len("/api/extensions/"):]
                parts = [urllib.parse.unquote(x) for x in tail.split("/") if x != ""]
                name = parts[0] if parts else ""
                rest = parts[1:]
                action = rest[0] if rest else ""
                if action in ("enable", "disable"):
                    result = ext_mod.set_enabled(name, action == "enable")
                    if DESIGN_CALLBACK:
                        try:
                            DESIGN_CALLBACK()
                        except Exception:
                            pass
                    return _json(self, result)
                if action == "delete":
                    result = ext_mod.delete_extension(name)
                    if DESIGN_CALLBACK:
                        try:
                            DESIGN_CALLBACK()
                        except Exception:
                            pass
                    return _json(self, result)
                if action == "reload":
                    return _json(self, {"ok": bool(ext_mod.get_extension(name))})
                if action == "seal":
                    return _json(self, ext_mod.seal_integrity(name))
                if action == "files" and len(rest) >= 2:
                    data = _read_json(self)
                    if rest[1] == "save":
                        return _json(self, ext_mod.write_file(
                            name, data.get("path", ""), data.get("content", "")))
                    if rest[1] == "delete":
                        return _json(self, ext_mod.delete_file(name, data.get("path", "")))
                    if rest[1] == "mkdir":
                        return _json(self, ext_mod.create_folder(name, data.get("path", "")))
                    return _json(self, {"error": "not found"}, 404)
                if action == "config":
                    return _json(self, ext_mod.set_config(name, _read_json(self)))
                if action == "manifest":
                    result = ext_mod.update_manifest(name, _read_json(self))
                    if DESIGN_CALLBACK:
                        try:
                            DESIGN_CALLBACK()
                        except Exception:
                            pass
                    return _json(self, result)
                if action == "duplicate":
                    data = _read_json(self)
                    return _json(self, ext_mod.duplicate_extension(
                        name, str(data.get("name") or "")))
                if action == "logs" and len(rest) >= 2 and rest[1] == "clear":
                    return _json(self, ext_mod.clear_logs(name))
                if action == "storage":
                    data = _read_json(self)
                    if data.get("clear"):
                        path_file = ext_mod.ASSET_DIR / name / "storage.json"
                        try:
                            path_file.unlink()
                        except OSError:
                            pass
                        return _json(self, {"ok": True})
                    return _json(self, ext_mod.storage_set(
                        name, data.get("key", ""), data.get("value")))
                if action == "call":
                    data = _read_json(self)
                    result = ext_mod.run_python(name, data.get("method") or "run",
                                                data.get("payload") or {})
                    return _json(self, result)
                if action == "log":
                    text = _read_json(self).get("text", "")
                    ext_mod._log(name, text)
                    return _json(self, {"ok": True})
                return _json(self, {"error": "not found"}, 404)
            if path == "/api/launch":
                data = _read_json(self)
                app = core.launch_app(data.get("id", ""))
                return _json(self, {"ok": True, "app": app["name"]})
            if path == "/api/mpris":
                data = _read_json(self)
                return _json(self, mpris.control(
                    data.get("action") or "", data.get("player") or "",
                    data.get("value")))
            if path == "/api/session/snapshot":
                return _json(self, session.snapshot())
            if path == "/api/session/lock-state":
                data = _read_json(self)
                locked = bool(data.get("locked"))
                security_state.set_locked(locked)
                if locked:
                    try:
                        vault.lock()
                    except Exception:
                        pass
                return _json(self, {"ok": True, "locked": locked})
            if path == "/api/session/restore":
                return _json(self, session.restore())
            if path == "/api/notifications":
                data = _read_json(self)
                action = str(data.get("action") or "")
                if action == "add":
                    notifications.push(data.get("title") or "Уведомление",
                                       data.get("body") or "", data.get("app") or "system",
                                       data.get("level") or "info", data.get("icon") or "")
                    return _json(self, notifications.list_items())
                if action == "dismiss":
                    return _json(self, notifications.dismiss(data.get("id") or ""))
                if action == "clear":
                    return _json(self, notifications.clear())
                if action == "read":
                    ids = data.get("ids") if isinstance(data.get("ids"), list) else None
                    return _json(self, notifications.mark_read(ids))
                if action == "dnd":
                    return _json(self, notifications.set_dnd(
                        bool(data.get("enabled"))))
                if action == "mute":
                    return _json(self, notifications.set_muted(
                        data.get("app") or "", bool(data.get("muted", True))))
                if action == "invoke":
                    return _json(self, notifications.invoke_action(
                        data.get("id") or "", data.get("action_id") or ""))
                return _json(self, notifications.list_items())
            if path == "/api/screenshots/capture":
                data = _read_json(self)
                return _json(self, _capture_screenshot(data.get("kind") or "full"))
            if path == "/api/record/start":
                data = _read_json(self)
                result = recording.start(
                    data.get("kind") or "full", bool(data.get("audio")))
                return _json(self, result, 200 if result.get("ok") else 500)
            if path == "/api/record/stop":
                result = recording.stop()
                return _json(self, result, 200 if result.get("ok") else 500)
            if path == "/api/record/pause":
                result = recording.pause()
                return _json(self, result, 200 if result.get("ok") else 500)
            if path == "/api/record/resume":
                result = recording.resume()
                return _json(self, result, 200 if result.get("ok") else 500)
            if path == "/api/record/toggle-pause":
                result = recording.toggle_pause()
                return _json(self, result, 200 if result.get("ok") else 500)
            if path == "/api/clipboard/toggle":
                return _json(self, clipboard.set_enabled(
                    bool(_read_json(self).get("enabled"))))
            if path == "/api/clipboard/clear":
                return _json(self, clipboard.clear())
            if path == "/api/clipboard/delete":
                return _json(self, clipboard.remove(_read_json(self).get("id", "")))
            if path == "/api/clipboard/copy":
                return _json(self, clipboard.copy(_read_json(self).get("id", "")))
            if path == "/api/clipboard/pin":
                data = _read_json(self)
                return _json(self, clipboard.pin(
                    data.get("id", ""), bool(data.get("pinned", True))))
            if path == "/api/clipboard/panel":
                if not CLIPBOARD_PANEL_CALLBACK:
                    return _json(self, {"ok": False, "error": "shell is not running"}, 503)
                return _json(self, {"ok": bool(CLIPBOARD_PANEL_CALLBACK())})
            # A2: запись в базу знаний. Ошибки — понятным текстом, 200 + ok=false,
            # чтобы фронтенд (qdrant_add.js) показал их тостом, а не «Failed to fetch».
            if path == "/api/qdrant/add":
                data = _read_json(self)
                try:
                    return _json(self, knowledge.add(
                        data.get("source") or "", data.get("id") or "",
                        data.get("title") or "", data.get("scope") or None))
                except knowledge.KnowledgeError as exc:
                    return _json(self, {"ok": False, "error": str(exc)})
            if path == "/api/qdrant/add-source":
                data = _read_json(self)
                try:
                    return _json(self, knowledge.add_source(
                        data.get("source") or "", data.get("id") or "",
                        data.get("title") or "", data.get("scope") or None))
                except knowledge.KnowledgeError as exc:
                    return _json(self, {"ok": False, "error": str(exc)})
            if path == "/api/qdrant/added":
                data = _read_json(self)
                try:
                    return _json(self, knowledge.added(
                        data.get("source") or "", data.get("ids") or []))
                except knowledge.KnowledgeError as exc:
                    return _json(self, {"ok": False, "error": str(exc), "added": []})
            if path == "/api/qdrant/embed-config":
                data = _read_json(self)
                try:
                    return _json(self, knowledge.embed_config(data))
                except knowledge.KnowledgeError as exc:
                    return _json(self, {"ok": False, "error": str(exc)})
            if path == "/api/qdrant/download-model":
                try:
                    return _json(self, knowledge.download_model())
                except knowledge.KnowledgeError as exc:
                    return _json(self, {"ok": False, "error": str(exc)})
            if path == "/api/qdrant/scope":
                data = _read_json(self)
                scope = data.get("scope") if data.get("scope") in knowledge.SCOPES else "shared"
                core.save_config({"knowledge": {"scope": scope}})
                return _json(self, {"ok": True, "scope": scope})
            if path == "/api/kb/chat/ask":
                data = _read_json(self)
                return _json(self, kb_chat.ask(
                    data.get("question") or data.get("q") or "",
                    data.get("mode") or "hybrid",
                    data.get("scope") or "",
                    data.get("sources") or None,
                    data.get("history") or None,
                    data.get("limit") or 5))
            if path == "/api/kb/chat/add":
                data = _read_json(self)
                return _json(self, kb_chat.add_answer(
                    data.get("title") or "", data.get("text") or "",
                    data.get("scope") or "", data.get("question") or ""))
            if path == "/api/qdrant/config":
                data = _read_json(self)
                return _json(self, knowledge.save_options(data))
            if path == "/api/qdrant/test":
                data = _read_json(self)
                return _json(self, knowledge.test_backend(data or {}))
            if path == "/api/qdrant/sources":
                return _json(self, {"ok": True, "sources": knowledge.sources(),
                                    "job": knowledge.source_status()})
            if path == "/api/qdrant/index":
                data = _read_json(self)
                try:
                    return _json(self, knowledge.index_library(
                        data.get("source") or "all",
                        data.get("mode") or "partial",
                        data.get("scope") or None,
                        str(data.get("id") or ""),
                        str(data.get("title") or "")))
                except knowledge.KnowledgeError as exc:
                    return _json(self, {"ok": False, "error": str(exc)})
            if path == "/api/qdrant/index/stop":
                return _json(self, knowledge.stop_index())
            if path == "/api/qdrant/index-note":
                data = _read_json(self)
                note_id = data.get("id")
                if note_id in (None, ""):
                    return _json(self, {"ok": False, "error": "не указана заметка"}, 400)
                return _json(self, knowledge.index_note(str(note_id)))
            if path == "/api/qdrant/refresh":
                started = knowledge.refresh_async()
                return _json(self, {"ok": True, "started": started,
                                    "running": bool(started) or knowledge._REFRESH_RUNNING})
            if path == "/api/qdrant/clear":
                data = _read_json(self)
                scope = data.get("scope") if data.get("scope") in knowledge.SCOPES else "shared"
                try:
                    return _json(self, knowledge.clear(scope))
                except knowledge.KnowledgeError as exc:
                    return _json(self, {"ok": False, "error": str(exc)})
            if path == "/api/qdrant/search":
                data = _read_json(self)
                try:
                    hits = knowledge.search(data.get("query") or "",
                                            data.get("scope") or None,
                                            int(data.get("limit") or 6))
                    return _json(self, {"ok": True, "hits": hits})
                except knowledge.KnowledgeError as exc:
                    return _json(self, {"ok": False, "error": str(exc), "hits": []})
            if path == "/api/screenshots/save":
                data = _read_json(self)
                return _json(self, screenshots.save_data_url(data.get("data") or "",
                                                             data.get("name") or ""))
            if path == "/api/screenshots/delete":
                data = _read_json(self)
                try:
                    return _json(self, screenshots.delete(data.get("name") or ""))
                except (ValueError, FileNotFoundError) as exc:
                    return _json(self, {"ok": False, "error": str(exc)}, 400)
            if path == "/api/screenshots/hide":
                data = _read_json(self)
                try:
                    return _json(self, screenshots.set_hidden(data.get("name") or "",
                                                              bool(data.get("hidden", True))))
                except (ValueError, FileNotFoundError) as exc:
                    return _json(self, {"ok": False, "error": str(exc)}, 400)
            if path == "/api/screenshots/clipboard":
                data = _read_json(self)
                try:
                    return _json(self, screenshots.clipboard(data.get("name") or ""))
                except (ValueError, FileNotFoundError) as exc:
                    return _json(self, {"ok": False, "error": str(exc)}, 400)
            if path == "/api/screenshots/to-filemanager":
                data = _read_json(self)
                try:
                    return _json(self, screenshots.to_filemanager(data.get("name") or ""))
                except (ValueError, FileNotFoundError) as exc:
                    return _json(self, {"ok": False, "error": str(exc)}, 400)
            if path == "/api/screenshots/to-note":
                data = _read_json(self)
                try:
                    return _json(self, screenshots.to_note(data.get("name") or "",
                                                           data.get("note_id") or ""))
                except (ValueError, FileNotFoundError) as exc:
                    return _json(self, {"ok": False, "error": str(exc)}, 400)
            if path == "/api/settings/speech":
                data = _read_json(self)
                payload = {}
                if isinstance(data.get("tts"), dict):
                    payload["tts"] = data["tts"]
                if isinstance(data.get("stt"), dict):
                    payload["stt"] = data["stt"]
                core.save_config(payload)
                return _json(self, {"ok": True})
            if path == "/api/file/pick":
                if not PICK_FILE_CALLBACK:
                    return _json(self, {"ok": False,
                                        "error": "shell is not running"}, 503)
                data = _read_json(self)
                return _json(self, {"ok": True, "path": PICK_FILE_CALLBACK(
                    str(data.get("title") or "Выберите файл"),
                    str(data.get("start") or "")) or ""})
            if path == "/api/speech/models/download":
                data = _read_json(self)
                result = speech_models_mod.download(str(data.get("id") or ""))
                return _json(self, result, 200 if result.get("ok") else 400)
            if path == "/api/speech/models/apply":
                data = _read_json(self)
                result = speech_models_mod.apply_model(str(data.get("id") or ""))
                return _json(self, result, 200 if result.get("ok") else 400)
            if path == "/api/speech/models/path":
                data = _read_json(self)
                result = speech_models_mod.set_path(
                    str(data.get("kind") or ""), str(data.get("path") or ""))
                return _json(self, result, 200 if result.get("ok") else 400)
            if path == "/api/tts/install-piper":
                result = speech_models_mod.install_piper(
                    query.get("voice", [""])[0])
                return _json(self, result, 200 if result.get("ok") else 400)
            if path in ("/api/tts/install-silero", "/api/tts/install-melo"):
                engine = "Silero" if path.endswith("silero") else "MeloTTS"
                return _json(self, {
                    "ok": False,
                    "engine": engine.lower(),
                    "error": (f"{engine} TTS не входит в эту сборку. "
                              "Доступен Piper TTS: установите его в том же окне."),
                }, 501)
            if path == "/api/ai":
                data = _read_json(self)
                current = core.load_config().get("ai") or {}
                allowed = ("url", "port", "model", "model_dir", "ctx", "gpu_layers", "threads",
                           "autostart", "temperature", "max_tokens", "provider",
                           "base_url", "api_key", "cloud_model", "fallback_local",
                           "batch", "ubatch", "parallel", "flash_attn", "mlock",
                           "no_mmap", "top_p", "top_k", "repeat_penalty", "seed",
                           "min_p", "typical_p", "repeat_last_n", "threads_batch",
                           "threads_http", "cache_type_k", "cache_type_v",
                           "cont_batching", "jinja", "custom_cmd",
                           "mmproj", "warmup", "no_kv_offload", "kv_unified",
                           "cache_reuse", "load_mode", "no_context_shift",
                           "swa_full", "n_predict", "keep", "alias",
                           "server_api_key", "server_timeout", "metrics",
                           "slots", "no_webui", "numa", "tensor_split",
                           "main_gpu", "split_mode", "prio", "prio_batch",
                           "rope_scaling", "rope_freq_base", "rope_freq_scale",
                           "reasoning_budget", "dynatemp_range", "dynatemp_exp",
                           "xtc_probability", "xtc_threshold", "ignore_eos")
                ai = dict(current)
                for key in allowed:
                    if key in data:
                        ai[key] = data[key]
                try:
                    ai["port"] = int(ai.get("port") or 8091)
                    ai["model_dir"] = str(ai.get("model_dir") or "").strip()
                    ai["ctx"] = max(512, int(ai.get("ctx") or 8192))
                    ai["gpu_layers"] = max(0, int(ai.get("gpu_layers") or 0))
                    ai["threads"] = max(0, int(ai.get("threads") or 0))
                    ai["batch"] = max(32, int(ai.get("batch") or 2048))
                    ai["ubatch"] = max(32, int(ai.get("ubatch") or 512))
                    ai["parallel"] = max(1, min(64, int(ai.get("parallel") or 1)))
                    ai["top_k"] = max(0, int(ai.get("top_k") if ai.get("top_k") is not None else 40))
                    ai["seed"] = int(ai.get("seed") if ai.get("seed") is not None else -1)
                    ai["top_p"] = min(1.0, max(0.0, float(ai.get("top_p") if ai.get("top_p") is not None else 0.95)))
                    ai["repeat_penalty"] = min(4.0, max(0.0, float(ai.get("repeat_penalty") if ai.get("repeat_penalty") is not None else 1.1)))
                    ai["flash_attn"] = str(ai.get("flash_attn") or "auto").lower()
                    ai["mlock"] = bool(ai.get("mlock"))
                    ai["no_mmap"] = bool(ai.get("no_mmap"))
                    ai["load_mode"] = str(ai.get("load_mode") or "").strip().lower()
                    if ai["load_mode"] not in ("", "auto", "mmap", "mlock",
                                               "mmap+mlock", "none"):
                        ai["load_mode"] = ""
                    ai["min_p"] = min(1.0, max(0.0, float(
                        ai.get("min_p") if ai.get("min_p") is not None else 0.05)))
                    ai["typical_p"] = min(1.0, max(0.0, float(
                        ai.get("typical_p") if ai.get("typical_p") is not None else 1.0)))
                    ai["repeat_last_n"] = int(
                        ai.get("repeat_last_n") if ai.get("repeat_last_n") is not None else 64)
                    ai["threads_batch"] = int(
                        ai.get("threads_batch") if ai.get("threads_batch") is not None else -1)
                    ai["threads_http"] = max(0, int(ai.get("threads_http") or 0))
                    ai["cache_type_k"] = str(ai.get("cache_type_k") or "").strip()
                    ai["cache_type_v"] = str(ai.get("cache_type_v") or "").strip()
                    ai["cont_batching"] = bool(ai.get("cont_batching", True))
                    ai["jinja"] = bool(ai.get("jinja", True))
                    ai["custom_cmd"] = str(ai.get("custom_cmd") or "").strip()
                    # Дополнительные флаги llama.cpp. Все значения приводятся
                    # к типам здесь же, чтобы в argv не попали строки с мусором.
                    ai["mmproj"] = str(ai.get("mmproj") or "").strip()
                    for flag in ("warmup", "no_kv_offload", "kv_unified",
                                 "no_context_shift", "swa_full", "metrics",
                                 "slots", "no_webui", "ignore_eos"):
                        ai[flag] = bool(ai.get(flag, True if flag in ("warmup", "slots") else False))
                    ai["cache_reuse"] = max(0, int(ai.get("cache_reuse") or 0))
                    ai["n_predict"] = int(
                        ai.get("n_predict") if ai.get("n_predict") is not None else -1)
                    ai["keep"] = max(0, int(ai.get("keep") or 0))
                    ai["alias"] = str(ai.get("alias") or "").strip()
                    ai["server_api_key"] = str(ai.get("server_api_key") or "").strip()
                    ai["server_timeout"] = max(1, int(ai.get("server_timeout") or 600))
                    ai["numa"] = str(ai.get("numa") or "").strip().lower()
                    ai["tensor_split"] = str(ai.get("tensor_split") or "").strip()
                    ai["main_gpu"] = max(0, int(ai.get("main_gpu") or 0))
                    ai["split_mode"] = str(ai.get("split_mode") or "").strip().lower()
                    ai["prio"] = max(0, min(3, int(ai.get("prio") or 0)))
                    ai["prio_batch"] = max(0, min(3, int(ai.get("prio_batch") or 0)))
                    ai["rope_scaling"] = str(ai.get("rope_scaling") or "").strip().lower()
                    ai["rope_freq_base"] = max(0.0, float(ai.get("rope_freq_base") or 0.0))
                    ai["rope_freq_scale"] = max(0.0, float(ai.get("rope_freq_scale") or 0.0))
                    ai["reasoning_budget"] = int(
                        ai.get("reasoning_budget") if ai.get("reasoning_budget") is not None else -1)
                    ai["dynatemp_range"] = max(0.0, float(ai.get("dynatemp_range") or 0.0))
                    ai["dynatemp_exp"] = float(
                        ai.get("dynatemp_exp") if ai.get("dynatemp_exp") is not None else 1.0)
                    ai["xtc_probability"] = min(1.0, max(0.0, float(ai.get("xtc_probability") or 0.0)))
                    ai["xtc_threshold"] = min(1.0, max(0.0, float(
                        ai.get("xtc_threshold") if ai.get("xtc_threshold") is not None else 0.1)))
                except (TypeError, ValueError):
                    return _json(self, {"ok": False, "error": "некорректные числа"}, 400)
                core.save_config({"ai": ai})
                try:
                    agent.invalidate_status()
                    agent.invalidate_models()
                    threading.Thread(
                        target=agent.sync_hermes_config,
                        kwargs={"restart": True},
                        daemon=True,
                    ).start()
                except Exception:
                    pass
                return _json(self, {"ok": True, "config": ai})
            if path == "/api/ai/test":
                data = _read_json(self)
                ai = core.load_config().get("ai") or {}
                url = str(data.get("url") or ai.get("url") or "").strip().rstrip("/")
                if data.get("provider") and data.get("provider") != "local":
                    cfg = ai_bridge.config()
                    provider = str(data["provider"])
                    if data.get("base_url"):
                        url = str(data["base_url"]).strip().rstrip("/")
                    elif provider in ai_bridge.CLOUD_PROVIDERS and ai_bridge.CLOUD_PROVIDERS[provider]:
                        url = ai_bridge.CLOUD_PROVIDERS[provider]
                    key = data.get("api_key") if data.get("api_key") is not None else cfg.get("api_key")
                    try:
                        req = urllib.request.Request(
                            url + "/models", headers={"Accept": "application/json",
                                                      "Authorization": "Bearer " + str(key or "")})
                        with urllib.request.urlopen(req, timeout=8) as resp:
                            body = resp.read(600).decode("utf-8", "replace")
                        return _json(self, {"ok": resp.status == 200, "detail": body[:300]})
                    except urllib.error.HTTPError as exc:
                        return _json(self, {"ok": False, "error": "HTTP %s" % exc.code})
                    except Exception as exc:
                        return _json(self, {"ok": False, "error": str(exc)})
                if not url:
                    return _json(self, {"ok": False, "error": "URL не задан"}, 400)
                try:
                    with urllib.request.urlopen(url + "/models", timeout=3) as resp:
                        body = resp.read(600).decode("utf-8", "replace")
                    return _json(self, {"ok": resp.status == 200, "detail": body[:300]})
                except Exception as exc:
                    return _json(self, {"ok": False, "error": str(exc)})
            if path == "/api/ai/start":
                data = _read_json(self)
                result = agent.start_server(data.get("model") or None)
                if result.get("ok"):
                    notifications.push("Локальный AI запущен",
                                       "llama.cpp слушает порт %s" % result.get("port", ""),
                                       app="ai", level="success", icon="robot")
                else:
                    notifications.push("AI не запустился",
                                       result.get("error") or "неизвестная ошибка",
                                       app="ai", level="error", icon="robot")
                return _json(self, result)
            if path == "/api/ai/stop":
                ok = agent.stop_server()
                notifications.push("Локальный AI остановлен", "",
                                   app="ai", level="info", icon="robot")
                return _json(self, {"ok": ok})
            if path == "/api/ai/log":
                data = _read_json(self)
                try:
                    lines = int(data.get("lines") or 160)
                except (TypeError, ValueError):
                    lines = 160
                return _json(self, agent.engine_log(lines))
            if path == "/api/ai/help":
                data = _read_json(self)
                return _json(self, agent.engine_help(bool(data.get("refresh"))))
            if path == "/api/ai/command-preview":
                data = _read_json(self)
                source = data.get("config") if isinstance(data.get("config"), dict) else data
                return _json(self, {"command": agent.command_preview(source)})
            if path == "/api/mcp":
                data = _read_json(self)
                if not data:
                    return _json(self, {"ok": True,
                                        "config": mcp_server.public_config()})
                return _json(self, mcp_server.save_config(data))
            if path == "/api/mcp/log":
                data = _read_json(self)
                try:
                    lines = int(data.get("lines") or 160)
                except (TypeError, ValueError):
                    lines = 160
                return _json(self, mcp_server.audit_tail(lines))
            if path == "/api/menu/toggle":
                if MENU_CALLBACK:
                    MENU_CALLBACK()
                return _json(self, {"ok": bool(MENU_CALLBACK)})
            if path == "/api/menu/close":
                if MENU_CLOSE_CALLBACK:
                    MENU_CLOSE_CALLBACK()
                return _json(self, {"ok": bool(MENU_CLOSE_CALLBACK)})
            if path == "/api/panel/toggle":
                # Скрыть/показать верхнюю панель или док целиком.
                data = _read_json(self)
                panel = core.load_config().get("panel") or {}
                hidden = data.get("hidden")
                hidden = (not bool(panel.get("hidden", False))) if hidden is None else bool(hidden)
                core.save_config({"panel": {"hidden": hidden}})
                if RELOAD_CALLBACK:
                    RELOAD_CALLBACK()
                return _json(self, {"ok": True, "hidden": hidden})
            if path == "/api/custom/save":
                data = _read_json(self)
                result = custom_mod.save(data.get("file"), data.get("content"))
                if result.get("ok") and CUSTOM_CALLBACK:
                    try:
                        CUSTOM_CALLBACK()
                    except Exception:
                        pass
                return _json(self, result)
            if path == "/api/custom/reload":
                _read_json(self)
                if CUSTOM_CALLBACK:
                    CUSTOM_CALLBACK()
                return _json(self, {"ok": bool(CUSTOM_CALLBACK)})
            if path == "/api/palette":
                data = _read_json(self)
                action = str(data.get("action") or "toggle")
                if not PALETTE_CALLBACK:
                    return _json(self, {"ok": False, "error": "shell is not running"}, 503)
                return _json(self, {"ok": bool(PALETTE_CALLBACK(action))})
            if path == "/api/system/audio":
                data = _read_json(self)
                if "sink" in data:
                    return _json(self, system.set_default_sink(data.get("sink", "")))
                if "source" in data:
                    return _json(self, system.set_default_source(data.get("source", "")))
                action = str(data.get("action") or "")
                if action in ("up", "down", "mute-toggle"):
                    # Клавиши громкости: значение меняет сервер (одно чтение
                    # wpctl + одно действие), чтобы OSD показывал реальную
                    # громкость, а не результат удержания клавиши.
                    current = system.audio_light()
                    if action == "mute-toggle":
                        result = system.set_muted(not current.get("muted"))
                    else:
                        try:
                            step = int(data.get("step") or 5)
                        except (TypeError, ValueError):
                            step = 5
                        base = int(current.get("volume") or 0)
                        result = system.set_volume(
                            base + (step if action == "up" else -step))
                    if data.get("osd"):
                        _osd_volume()
                    return _json(self, result)
                if "muted" in data:
                    result = system.set_muted(bool(data["muted"]))
                    if data.get("osd"):
                        _osd_volume()
                    return _json(self, result)
                result = system.set_volume(data.get("volume"))
                if data.get("osd"):
                    _osd_volume()
                return _json(self, result)
            if path == "/api/osd":
                data = _read_json(self)
                return _json(self, {"ok": _osd_push(data)})
            if path == "/api/system/brightness":
                data = _read_json(self)
                action = str(data.get("action") or "set")
                try:
                    step = int(data.get("step") or 5)
                except (TypeError, ValueError):
                    step = 5
                if action == "up":
                    result = system.set_brightness(delta=step)
                elif action == "down":
                    result = system.set_brightness(delta=-step)
                else:
                    result = system.set_brightness(value=data.get("value"))
                if data.get("osd") and result.get("ok"):
                    _osd_brightness(result)
                return _json(self, result)
            if path == "/api/system/network":
                data = _read_json(self)
                action = data.get("action", "")
                if action == "wifi":
                    return _json(self, system.wifi_toggle(bool(data.get("enabled"))))
                if action == "connect":
                    return _json(self, system.wifi_connect(
                        data.get("ssid", ""), data.get("password", ""),
                        data.get("device", "")))
                if action == "disconnect":
                    return _json(self, system.network_disconnect(data.get("device", "")))
                if action == "hostname":
                    return _json(self, system.set_hostname(data.get("name", "")))
                if action == "scan":
                    return _json(self, system.wifi_scan(data.get("device", "")))
                return _json(self, {"ok": False, "error": "unknown action"}, 400)
            if path == "/api/system/media":
                return _json(self, system.apply_media_config(_read_json(self)))
            if path == "/api/appearance/theme":
                data = _read_json(self)
                return _json(self, system.set_theme_pack(
                    data.get("kind", "icon"), data.get("name", ""), data.get("size")))
            if path == "/api/appearance/font":
                data = _read_json(self)
                return _json(self, system.set_font_family(data.get("name", "")))
            if path == "/api/appearance/theme/upload":
                body = _read_body(self)
                fields, uploaded = _parse_multipart_fields(self, body)
                kind = fields.get("kind") or "icon"
                filename, payload = uploaded.get("file") or uploaded.get("archive") or (None, None)
                if not payload:
                    return _json(self, {"ok": False, "error": "Архив не передан"}, 400)
                return _json(self, system.install_theme_archive(kind, filename, payload))
            if path == "/api/appearance/theme/download":
                data = _read_json(self)
                return _json(self, system.download_theme_archive(
                    data.get("kind", "icon"), data.get("url", "")))
            if path == "/api/system/image":
                return _json(self, system.set_image_config(_read_json(self)))
            if path == "/api/system/time":
                data = _read_json(self)
                if data.get("timezone"):
                    return _json(self, system.set_timezone(data["timezone"]))
                return _json(self, system.set_locale(data.get("locale", ""),
                                                     data.get("time_format")))
            if path == "/api/system/power":
                return _json(self, system.set_power(_read_json(self)))
            if path == "/api/system/profile":
                return _json(self, profiles.apply(
                    _read_json(self).get("scenario") or "auto"))
            if path == "/api/autostart":
                data = _read_json(self)
                return _json(self, autostart.set_enabled(
                    data.get("name") or "", bool(data.get("enabled", True))))
            if path.startswith("/api/tools/"):
                return _json(self, tools.handle_post(
                    path[len("/api/tools/"):], _read_json(self)))
            if path == "/api/sharing/settings/save":
                return _json(self, sharing.save_settings(_read_json(self)))
            if path == "/api/sharing/regenerate":
                return _json(self, sharing.regenerate_token())
            if path == "/api/translator/run":
                return _json(self, translator.handle_post("run", _read_json(self)))
            if path == "/api/translator/translate":
                return _json(self, translator.handle_post("translate", _read_json(self)))
            if path == "/api/oobe":
                data = _read_json(self)
                if data.get("reset"):
                    return _json(self, oobe.reset())
                return _json(self, oobe.complete(data))
            if path == "/api/system/defaults/reset":
                return _json(self, system.reset_default_apps())
            if path == "/api/system/labs":
                return _json(self, labs.save(_read_json(self)))
            if path == "/api/system/scanner":
                data = _read_json(self)
                return _json(self, scanner.scan(
                    data.get("device") or "", data.get("format") or "png",
                    data.get("dpi") or 300))
            if path == "/api/system/network/extra":
                data = _read_json(self)
                action = data.get("action") or ""
                if action == "vpn":
                    return _json(self, network_extras.connect_vpn(
                        data.get("name") or "", bool(data.get("up", True))))
                if action == "vpn-import":
                    return _json(self, network_extras.import_vpn(
                        data.get("path") or "", data.get("name") or "",
                        data.get("kind") or ""))
                if action == "modem":
                    return _json(self, network_extras.modem_action(
                        data.get("id") or "", data.get("modem_action") or "connect",
                        data.get("apn") or ""))
                if action == "proxy":
                    return _json(self, network_extras.set_proxy(
                        data.get("mode") or "none", data.get("host") or "",
                        data.get("port") or 0))
                return _json(self, network_extras.status())
            if path == "/api/system/audio/streams":
                return _json(self, audio_streams.action(_read_json(self)))
            if path == "/api/recent/clean":
                return _json(self, recent.clear_missing())
            if path == "/api/system/a11y":
                return _json(self, system.set_a11y(_read_json(self)))
            if path == "/api/system/de":
                return _json(self, de_tools.action(_read_json(self)))
            if path == "/api/system/printers":
                return _json(self, system.set_default_printer(_read_json(self).get("name", "")))
            if path == "/api/system/bluetooth":
                data = _read_json(self)
                # Обратная совместимость: {"enabled": bool} включает адаптер.
                # Новые клиенты передают action/mac в том же endpoint'е.
                if data.get("action"):
                    return _json(self, system.bluetooth_action(
                        data.get("mac", ""), data.get("action", "")))
                return _json(self, system.set_bluetooth(bool(data.get("enabled"))))
            if path == "/api/system/bluetooth/action":
                data = _read_json(self)
                return _json(self, system.bluetooth_action(
                    data.get("mac", ""), data.get("action", "")))
            if path == "/api/system/bluetooth/scan":
                data = _read_json(self)
                try:
                    seconds = int(data.get("seconds") or 15)
                except (TypeError, ValueError):
                    seconds = 15
                return _json(self, system.bluetooth_scan(seconds))
            if path == "/api/system/bluetooth/extra":
                return _json(self, bluetooth_extras.action(_read_json(self)))
            if path == "/api/system/udisks":
                return _json(self, udisks_extras.action(_read_json(self)))
            if path == "/api/system/colord":
                data = _read_json(self)
                if data.get("action") == "set_profile":
                    return _json(self, colord.set_profile(
                        data.get("device", ""), data.get("profile", "")))
                return _json(self, colord.status())
            if path == "/api/system/osk":
                data = _read_json(self)
                action = str(data.get("action") or "")
                if action == "start":
                    return _json(self, osk.start(data.get("backend"),
                                                 data.get("arguments")))
                if action == "stop":
                    return _json(self, osk.stop(data.get("backend")))
                return _json(self, osk.status())
            if path == "/api/system/gamemode":
                data = _read_json(self)
                return _json(self, gamemode.wrap_command_info(
                    data.get("command"), data.get("enabled", True)))
            if path == "/api/gamemode/action":
                data = _read_json(self)
                action = str(data.get("action") or "")
                handlers = {
                    "start": gamemode.start,
                    "stop": gamemode.stop,
                    "enable": gamemode.enable,
                    "disable": gamemode.disable,
                    "reload": gamemode.reload,
                    "test": gamemode.test,
                    "status": gamemode.status,
                }
                handler = handlers.get(action)
                if handler is None:
                    return _json(self, {"ok": False, "error": "unknown GameMode action"}, 400)
                return _json(self, handler())
            if path == "/api/gamemode/config":
                data = _read_json(self)
                action = str(data.get("action") or "save")
                if action == "reset":
                    return _json(self, gamemode.reset_config())
                return _json(self, gamemode.save_config(data.get("content") or ""))
            if path == "/api/gamemode/game":
                data = _read_json(self)
                return _json(self, gamemode.set_game(
                    data.get("id") or "", data.get("enabled", True)))
            if path == "/api/system/flatpak":
                data = _read_json(self)
                action = str(data.get("action") or "")
                if action == "overrides":
                    return _json(self, flatpak_extras.overrides(
                        data.get("app", "")))
                if action == "set_overrides":
                    return _json(self, flatpak_extras.set_overrides(
                        data.get("app", ""), data.get("permissions")))
                if action == "reset_overrides":
                    return _json(self, flatpak_extras.reset_overrides(
                        data.get("app", "")))
                return _json(self, flatpak_extras.status())
            if path == "/api/system/storage/clean":
                return _json(self, system.clean_caches())
            if path == "/api/system/updates/sync":
                return _json(self, system.sync_updates())
            if path == "/api/system/defaults":
                data = _read_json(self)
                return _json(self, system.set_default_app(data.get("kind", ""),
                                                          data.get("app", "")))
            if path == "/api/files/mkdir":
                data = _read_json(self)
                return _json(self, files.mkdir(data.get("path", ""), data.get("name", "")))
            if path == "/api/files/newfile":
                data = _read_json(self)
                return _json(self, files.create_file(data.get("path", ""), data.get("name", "")))
            if path == "/api/files/rename":
                data = _read_json(self)
                return _json(self, files.rename(data.get("path", ""), data.get("name", "")))
            if path == "/api/files/transfer":
                data = _read_json(self)
                return _json(self, files.transfer(data.get("paths", []), data.get("dest", ""),
                                                  move=bool(data.get("move")),
                                                  overwrite=bool(data.get("overwrite"))))
            if path == "/api/files/delete":
                return _json(self, files.delete(_read_json(self).get("paths", [])))
            if path == "/api/files/trash/restore":
                return _json(self, files.trash_restore(_read_json(self).get("names")))
            if path == "/api/files/trash/empty":
                return _json(self, files.trash_empty())
            if path == "/api/files/batch-rename":
                data = _read_json(self)
                return _json(self, files.batch_rename(
                    data.get("paths", []), data.get("find", ""), data.get("replace", ""),
                    data.get("prefix", ""), data.get("suffix", ""),
                    bool(data.get("numbering"))))
            if path == "/api/files/write":
                data = _read_json(self)
                return _json(self, files.write_text(data.get("path", ""),
                                                    data.get("content", "")))
            if path == "/api/files/extract":
                data = _read_json(self)
                return _json(self, files.extract(data.get("path", ""), data.get("dest", "")))
            if path == "/api/files/compress":
                data = _read_json(self)
                return _json(self, files.compress(data.get("paths", []),
                                                  data.get("dest", ""), data.get("name", "")))
            if path == "/api/files/index/rebuild":
                started = file_index.ensure_async(force=True)
                return _json(self, {"ok": True, "started": started,
                                    **file_index.status()})
            if path == "/api/files/clipboard":
                data = _read_json(self)
                if "mode" in data:
                    return _json(self, files.clipboard(data.get("mode", ""),
                                                       data.get("paths", [])))
                return _json(self, files.paste(data.get("dest", "")))
            if path == "/api/files/open":
                return _json(self, files.open_target(_read_json(self).get("path", "")))
            if path == "/api/files/openwith":
                data = _read_json(self)
                return _json(self, files.open_with(data.get("path", ""),
                                                   data.get("app", "")))
            if path == "/api/files/terminal":
                return _json(self, files.open_terminal(_read_json(self).get("path", "")))
            if path == "/api/files/upload":
                return self._upload_file(query)
            if path == "/api/custom":
                return _json(self, custom_mod.snapshot())
            if path == "/api/settings/reload":
                # Тело дочитываем до ответа: иначе Windows-сокет уходит в RST
                # и клиент видит «Failed to fetch» вместо {ok:...}.
                _read_json(self)
                if RELOAD_CALLBACK:
                    RELOAD_CALLBACK()
                return _json(self, {"ok": bool(RELOAD_CALLBACK)})
            if path == "/api/wallpaper":
                data = _read_json(self)
                try:
                    kind = core.set_wallpaper(data.get("path", ""),
                                              data.get("mode"))
                except (OSError, ValueError) as exc:
                    return _json(self, {"ok": False, "error": str(exc)}, 400)
                return _json(self, {"ok": True, "kind": kind,
                                    "mode": core.wallpaper_status()["mode"]})
            if path == "/api/wallpaper/pick":
                # Нативный диалог выбора файла: в WebView <input type="file">
                # не отдаёт путь на диске, а настройкам нужен именно путь.
                if not PICK_WALLPAPER_CALLBACK:
                    return _json(self, {"ok": False,
                                        "error": "shell is not running"}, 503)
                kind = query.get("kind", ["image"])[0]
                return _json(self, {"ok": True,
                                    "path": PICK_WALLPAPER_CALLBACK(kind) or ""})
            if path == "/api/open":
                data = _read_json(self)
                app = data.get("app", "")
                if (app not in INTERNAL_APPS and not str(app).startswith("web:")
                        and not str(app).startswith("ext:")):
                    return _json(self, {"ok": False, "error": "unknown app"}, 400)
                if not OPEN_CALLBACK:
                    return _json(self, {"ok": False, "fallback": True})
                return _json(self, {"ok": bool(OPEN_CALLBACK(
                    app, str(data.get("params") or "")))})
            if path == "/api/power":
                data = _read_json(self)
                action = data.get("action", "")
                if action not in ("logout", "reboot", "poweroff", "suspend", "lock", "quit-shell"):
                    return _json(self, {"ok": False, "error": "unknown action"}, 400)
                if not POWER_CALLBACK:
                    return _json(self, {"ok": False, "error": "shell is not running"}, 503)
                return _json(self, {"ok": bool(POWER_CALLBACK(action))})
            if path == "/api/shell/restart":
                if not RESTART_CALLBACK:
                    return _json(self, {"ok": False, "error": "shell is not running"}, 503)
                return _json(self, {"ok": bool(RESTART_CALLBACK())})
            if path == "/api/shell/reload-ui":
                if not SHELL_RELOAD_UI_CALLBACK:
                    return _json(self, {"ok": False, "error": "shell is not running"}, 503)
                return _json(self, {"ok": bool(SHELL_RELOAD_UI_CALLBACK())})
            if path == "/api/shell/workspaces":
                if not WORKSPACES_CALLBACK:
                    return _json(self, {"ok": False, "error": "shell is not running"}, 503)
                return _json(self, {"ok": bool(WORKSPACES_CALLBACK())})
            if path == "/api/shell/resume":
                if not RESUME_CALLBACK:
                    return _json(self, {"ok": False, "error": "shell is not running"}, 503)
                return _json(self, {"ok": bool(RESUME_CALLBACK())})
            if path == "/api/system/theme-sync":
                sync = getattr(system, "sync_theme", None)
                if sync is None:
                    return _json(self, {"ok": False,
                                        "error": "theme sync unavailable"}, 503)
                try:
                    sync()
                except Exception as exc:
                    return _json(self, {"ok": False, "error": str(exc)}, 500)
                return _json(self, {"ok": True})
            if path == "/api/ui/apply":
                data = _read_json(self)
                patch = data.get("patch") if isinstance(data.get("patch"), dict) else data
                result = ui_apply(patch)
                return _json(self, result, 200 if result.get("ok") else 400)
            if path == "/api/system/process/kill":
                data = _read_json(self)
                return _json(self, system.kill_process(data.get("pid")))
            if path == "/api/hermes/update/check":
                data = _read_json(self)
                return _json(self, hermes_update.check(str(data.get("url") or "")))
            if path == "/api/hermes/update/apply":
                data = _read_json(self)
                return _json(self, hermes_update.apply(data))
            if path == "/api/hermes/update/rollback":
                data = _read_json(self)
                return _json(self, hermes_update.rollback(data))
            if path == "/api/config":
                data = _read_json(self)
                result = core.save_config(data)
                # 2.1: настройки AI/моделей меняют и статус, и список .gguf.
                # Без сброса кэша индикатор панели и выбор модели в настройках
                # до 4–20 с показывали бы прежнее состояние.
                if isinstance(data, dict) and ("ai" in data or "agent" in data):
                    try:
                        agent.invalidate_status()
                        agent.invalidate_models()
                        # Hermes caches model/base_url/api_key at process start.
                        # Rewrite its managed config and restart the gateway in
                        # the background so a save in the AI tab applies live.
                        threading.Thread(
                            target=agent.sync_hermes_config,
                            kwargs={"restart": True},
                            daemon=True,
                        ).start()
                    except Exception:
                        pass
                # T1: тему применяем сразу во всех окнах оболочки. Колбэк
                # перекрашивает поверхности и открытые WebView; Domicile
                # обновляет собственные окна через theme_sync.
                # Кастомизация дока/меню меняется на той же вкладке настроек:
                # без пуша панель подхватывала бы её только на редком опросе
                # /api/config (раз в 2 минуты).
                if THEME_CALLBACK and isinstance(data, dict) and (
                        "theme" in data or "appearance" in data or "accent" in data
                        or "panel" in data or "menu" in data):
                    try:
                        THEME_CALLBACK()
                    except Exception:
                        pass
                return _json(self, result)
            if path == "/api/appearance/auto":
                return _json(self, appearance_auto.save(_read_json(self)))
            if path == "/api/config/import":
                result = core.import_config(_read_json(self))
                if result.get("ok") and RELOAD_CALLBACK:
                    RELOAD_CALLBACK()
                return _json(self, result, 200 if result.get("ok") else 400)
            if path == "/api/config/pin":
                data = _read_json(self)
                targets = data.get("targets")
                if not isinstance(targets, list):
                    # Без явного targets меняем только главную. Компоненты
                    # независимы: док и меню передают свои списки сами.
                    targets = ["home"]
                result = core.toggle_pinned(
                    data.get("id"), data.get("pinned"), targets)
                # У каждого компонента свой список закреплённых, поэтому
                # шлём лёгкий пуш в док и на главную, а не полную перекраску:
                # THEME_CALLBACK на каждое закрепление перерисовывал все
                # поверхности и давал заметное моргание.
                push = PIN_CALLBACK or THEME_CALLBACK
                if push:
                    try:
                        push()
                    except Exception:
                        pass
                return _json(self, result)
            if path == "/api/widgets":
                return _json(self, widgets_mod.save_state(_read_json(self)))
            # Кнопка виджетов в доке шлёт POST: раньше маршрут был только
            # в GET-обработчике, поэтому нажатие молча получало 400.
            if path == "/api/widgets/toggle":
                return _json(self, {"ok": True, "state": widgets_mod.toggle_enabled()})
            if path == "/api/widgets/custom":
                return _json(self, widgets_mod.save_custom(_read_json(self)))
            if path == "/api/widgets/custom/delete":
                return _json(self, widgets_mod.delete_custom(
                    _read_json(self).get("id", "")))
            if path == "/api/desktop/mkdir":
                data = _read_json(self)
                return _json(self, files.desktop_create(data.get("name", ""), True))
            if path == "/api/desktop/newfile":
                data = _read_json(self)
                return _json(self, files.desktop_create(data.get("name", ""), False))
            if path == "/api/desktop/rename":
                data = _read_json(self)
                return _json(self, files.rename(data.get("path", ""), data.get("name", "")))
            if path == "/api/desktop/delete":
                data = _read_json(self)
                return _json(self, files.delete(data.get("paths", [])))
            if path == "/api/desktop/transfer":
                data = _read_json(self)
                return _json(self, files.desktop_transfer(data.get("paths", []),
                                                           move=bool(data.get("move"))))
            if path == "/api/miniplayer":
                data = _read_json(self)
                action = str(data.get("action") or "toggle")
                if not MINI_CALLBACK:
                    return _json(self, {"ok": False, "error": "shell is not running"}, 503)
                return _json(self, {"ok": bool(MINI_CALLBACK(action, bool(data.get("compact"))))})
            if path.startswith("/api/collection/genre/"):
                action = path.rsplit("/", 1)[-1]
                data = _read_json(self)
                if action == "scan-images":
                    return _json(self, collection.scan_images(data.get("genre_id") or 0))
                return _json(self, collection.genre_action(action, data))
            if path == "/api/collection/book/mark-has-images":
                data = _read_json(self)
                return _json(self, collection.mark_has_images(
                    data.get("book_id") or data.get("id") or ""))
            if path == "/api/collection/reset-images-cache":
                return _json(self, collection.reset_images_cache())
            if path == "/api/torrent/add":
                return _json(self, torrent.add(_read_json(self)))
            if path == "/api/torrent/pause":
                return _json(self, torrent.pause(
                    _read_json(self).get("infoHash", "")))
            if path == "/api/torrent/resume":
                return _json(self, torrent.resume(
                    _read_json(self).get("infoHash", "")))
            if path == "/api/torrent/remove":
                data = _read_json(self)
                return _json(self, torrent.remove(
                    data.get("infoHash", ""),
                    bool(data.get("delete_files"))))
            if path == "/api/torrent/create":
                return _json(self, torrent.create(_read_json(self)))
            if path == "/api/torrent/seed":
                return _json(self, torrent.seed_created(
                    _read_json(self).get("infoHash", "")))
            if path == "/api/torrent/fix-names":
                return _json(self, torrent.fix_names(_read_json(self)))
            if path == "/api/torrent/open-folder":
                return _json(self, torrent.open_folder(
                    _read_json(self).get("path", "")))
            if path == "/api/torrent/settings/save":
                return _json(self, torrent.save_settings(_read_json(self)))
            if path == "/api/ytdlp/start":
                return _json(self, ytdlp.start(_read_json(self)))
            if path == "/api/ytdlp/cancel":
                return _json(self, ytdlp.cancel(
                    _read_json(self).get("id", "")))
            if path == "/api/ytdlp/open":
                return _json(self, ytdlp.open_path(
                    _read_json(self).get("id", "")))
            if path == "/api/ytdlp/settings/save":
                return _json(self, ytdlp.save_settings(_read_json(self)))
            if path == "/api/repos/add":
                return _json(self, torrent.repos_add(_read_json(self)))
            if path == "/api/repos/remove":
                return _json(self, torrent.repos_remove(
                    _read_json(self).get("id", "")))
            if path == "/api/repos/download":
                return _json(self, torrent.repos_download(_read_json(self)))
            # ── Рабочее пространство (/workspace) ─────────────────────────
            if path == "/api/workspace/save":
                return _json(self, workspace_mod.save_state(_read_json(self)))
            if path == "/api/workspace/ai-query":
                data = _read_json(self)
                return _json(self, workspace_mod.ai_query(
                    data.get("folder") or "inbox", data.get("query") or ""))
            # ── AI База знаний (/ai) ──────────────────────────────────────
            if path == "/api/ai/add":
                data = _read_json(self)
                return _json(self, ai_answers.add(
                    data.get("question"), data.get("answer")))
            if path == "/api/ai/update":
                data = _read_json(self)
                return _json(self, ai_answers.update(
                    data.get("id"), data.get("question"), data.get("answer")))
            if path == "/api/ai/delete":
                return _json(self, ai_answers.delete(
                    _read_json(self).get("id", "")))
            # Публикация и «поделиться ссылкой» требуют сетевых профилей,
            # которых в этой сборке нет. Отвечаем честной ошибкой, чтобы
            # страница показала понятное сообщение, а не молчала.
            if path in ("/api/share/publish", "/api/share/link"):
                return _json(self, {"ok": False,
                                    "error": "Совместный доступ отключён в этой сборке"})
            if path == "/api/fm-ai-tasks":
                return _json(self, fm_ai_tasks.create(_read_json(self)))
            if path.startswith("/api/fm-ai-tasks/"):
                parts = [urllib.parse.unquote(p) for p in
                         path[len("/api/fm-ai-tasks/"):].split("/") if p]
                if len(parts) >= 2:
                    job_id, action = parts[0], parts[1]
                    if action == "run":
                        return _json(self, fm_ai_tasks.run(job_id))
                    if action == "pause":
                        return _json(self, fm_ai_tasks.set_enabled(job_id, False))
                    if action == "resume":
                        return _json(self, fm_ai_tasks.set_enabled(job_id, True))
                    if action == "chat":
                        data = _read_json(self)
                        return _json(self, fm_ai_tasks.chat(
                            job_id, data.get("session_id", ""), data.get("message", "")))
                return _json(self, {"ok": False, "error": "not found"}, 404)
            if path == "/api/quick-notes/save":
                data = _read_json(self)
                return _json(self, quick_notes.save(
                    data.get("text", ""), data.get("id", "")))
            if path == "/api/quick-notes/pin":
                data = _read_json(self)
                return _json(self, quick_notes.pin(
                    data.get("id", ""), data.get("pinned", True)))
            if path == "/api/quick-notes/delete":
                return _json(self, quick_notes.delete(
                    _read_json(self).get("id", "")))
            if path == "/api/quick-notes/to-note":
                return _json(self, quick_notes.to_note(
                    _read_json(self).get("id", "")))
            if path == "/api/notes":
                data = _read_json(self)
                return _json(self, notes.create_note(
                    data.get("title", ""), data.get("body", ""),
                    data.get("folder", ""), data.get("tags")))
            if path == "/api/books/save-progress":
                data = _read_json(self)
                return _json(self, books_compat.save_progress(
                    data.get("path") or data.get("f") or "", data.get("chapter", 0),
                    data.get("scroll", 0), data.get("percent")))
            if path == "/api/books/upload":
                body = _read_body(self)
                filename, payload = _parse_multipart(self, body)
                if not filename:
                    return _json(self, {"error": "Файл не передан"}, 400)
                return _json(self, books_compat.upload_book(filename, payload))
            if path == "/api/bookmarks/add":
                return _json(self, books_compat.add_bookmark(_read_json(self)))
            if path == "/api/bookmarks/read":
                # zim_view сохраняет «прочитано» этим маршрутом; раньше он
                # отвечал 404 и отметка терялась.
                data = _read_json(self)
                data["type"] = "read"
                return _json(self, books_compat.add_bookmark(data))
            if path == "/api/bookmarks/remove":
                data = _read_json(self)
                return _json(self, books_compat.remove_bookmark(
                    data.get("doc_id") or data.get("path") or "", data.get("type")))
            if path == "/api/notes/save":
                return _json(self, notes.save_note(_read_json(self)))
            if path in ("/api/notes/tree/create", "/api/notes/create-folder"):
                data = _read_json(self)
                return _json(self, notes.tree_create(
                    data.get("name") or "", data.get("parent_id") or ""))
            if path == "/api/notes/tree/rename":
                data = _read_json(self)
                return _json(self, notes.tree_rename(
                    data.get("id") or "", data.get("name") or ""))
            if path == "/api/notes/tree/delete":
                return _json(self, notes.tree_delete(_read_json(self).get("id") or ""))
            if path == "/api/notes/move":
                data = _read_json(self)
                return _json(self, notes.move_note(
                    data.get("id"), data.get("folder") or "inbox"))
            if path == "/api/notes/delete":
                return _json(self, notes.delete_note_api(_read_json(self).get("id")))
            if path == "/api/notes/upload":
                body = _read_body(self)
                fields, uploaded = _parse_multipart_fields(self, body)
                note_id = fields.get("note_id") or fields.get("id") or ""
                filename, payload = uploaded.get("file") or (None, None)
                if not filename:
                    return _json(self, {"ok": False, "error": "Файл не передан"}, 400)
                if not note_id:
                    row = notes.create_note("Без названия", "", "inbox")
                    note_id = row["id"] if row else ""
                return _json(self, notes.save_attachment(note_id, filename, payload))
            if path == "/api/notes/delete-attachment":
                data = _read_json(self)
                return _json(self, notes.delete_attachment(
                    data.get("note_id") or data.get("note") or "",
                    data.get("filename") or ""))
            if path == "/api/notes/version/save":
                data = _read_json(self)
                try:
                    return _json(self, notes.save_version(
                        int(data.get("id")), data.get("title") or "",
                        data.get("content") or "", data.get("folder") or ""))
                except (TypeError, ValueError):
                    return _json(self, {"ok": False}, 400)
            if path == "/api/notes/version/restore":
                data = _read_json(self)
                try:
                    return _json(self, notes.restore_version(
                        int(data.get("id")), data.get("version")))
                except (TypeError, ValueError):
                    return _json(self, {"ok": False,
                                        "error": "Версия не найдена"}, 400)
            if path == "/api/notes/comment/save":
                data = _read_json(self)
                try:
                    return _json(self, notes.save_comment(
                        int(data.get("note_id")), data.get("selected_text") or "",
                        data.get("comment") or "", data.get("anchor_id") or ""))
                except (TypeError, ValueError):
                    return _json(self, {"ok": False}, 400)
            if path == "/api/notes/comment/update":
                data = _read_json(self)
                try:
                    return _json(self, notes.update_comment(
                        int(data.get("note_id")), data.get("comment_id") or "",
                        data.get("comment") or ""))
                except (TypeError, ValueError):
                    return _json(self, {"ok": False}, 400)
            if path == "/api/notes/comment/delete":
                data = _read_json(self)
                try:
                    return _json(self, notes.delete_comment(
                        int(data.get("note_id")), data.get("comment_id") or ""))
                except (TypeError, ValueError):
                    return _json(self, {"ok": False}, 400)
            if path == "/api/notes/auto-links":
                data = _read_json(self)
                return _json(self, notes.auto_links(bool(data.get("use_ai"))))
            if path == "/api/notes/plugin/execute":
                data = _read_json(self)
                return _json(self, {"ok": True,
                                    "result": data.get("content") or ""})
            if path == "/api/notes/patch":
                data = _read_json(self)
                return _json(self, notes.patch_note(data.get("id"), data))
            if path == "/api/notes/property":
                data = _read_json(self)
                return _json(self, notes.set_property(
                    data.get("id"), data.get("key") or "", data.get("value")))
            if path == "/api/notes/reorder":
                return _json(self, notes.reorder_notes(_read_json(self).get("ids")))
            if path == "/api/notes/merge":
                data = _read_json(self)
                return _json(self, notes.merge_notes(
                    data.get("source"), data.get("target"),
                    data.get("separator") or "\n\n---\n\n",
                    bool(data.get("trash_source", True))))
            if path == "/api/notes/trash":
                return _json(self, notes.trash_note(_read_json(self).get("id")))
            if path == "/api/notes/trash/empty":
                return _json(self, notes.empty_trash())
            if path == "/api/notes/restore":
                return _json(self, notes.restore_note(_read_json(self).get("id")))
            if path == "/api/notes/tree/move":
                data = _read_json(self)
                return _json(self, notes.tree_move(
                    data.get("id") or "", data.get("new_parent_id") or ""))
            if path == "/api/notes/templates":
                data = _read_json(self)
                if isinstance(data.get("templates"), list):
                    return _json(self, notes.save_templates(data["templates"]))
                return _json(self, notes.save_templates(data if isinstance(data, list) else []))
            if path == "/api/notes/templates/delete":
                return _json(self, notes.delete_template(_read_json(self).get("id") or ""))
            if path == "/api/notes/from-template":
                data = _read_json(self)
                return _json(self, notes.from_template(
                    data.get("template") or "", data.get("folder") or "inbox",
                    data.get("title")))
            if path == "/api/notes/semantic/rebuild":
                return _json(self, {"ok": False,
                                    "error": "Смысловая группировка недоступна в офлайн-сборке"})
            if path == "/api/notes/export-all":
                data = _read_json(self)
                return _json(self, notes.export_all(
                    data.get("format") or "markdown", data.get("path")))
            if path == "/api/notes/import":
                data = _read_json(self)
                return _json(self, notes.import_note(
                    data.get("filename") or "import.txt",
                    data.get("content") or "", data.get("folder") or "inbox",
                    bool(data.get("is_binary"))))
            if path == "/api/notes/ai-tags":
                # Раньше ручка жила только в do_PUT, а редактор заметок шлёт
                # POST — подсказка тегов молча получала 404.
                data = _read_json(self)
                tags = notes.suggest_tags(data.get("text") or "", 6)
                return _json(self, {"ok": True, "tags": tags,
                                    "hint": "" if tags else "Добавьте больше текста"})
            if path.startswith("/api/collab/"):
                _drain_body(self)
                action = path.rsplit("/", 1)[-1]
                if action == "inbox":
                    return _json(self, {"invites": []})
                if action == "my-rooms":
                    return _json(self, {"rooms": []})
                if action == "status":
                    return _json(self, {"active": False, "token": ""})
                if action == "start":
                    return _json(self, {"ok": False,
                                        "error": "Совместный доступ недоступен в офлайн-сборке"})
                return _json(self, {"ok": False,
                                    "error": "Совместный доступ недоступен"})
            # Пользовательские вики (ZIM/InfinitySearch): локальное
            # Markdown-хранилище, чтобы кнопка «Создать свою Wiki» и карточки
            # работали и в offline-сборке.
            if path == "/api/userwiki/create":
                data = _read_json(self)
                return _json(self, userwiki.create(
                    data.get("title") or "", data.get("description") or "",
                    data.get("visibility") or "private",
                    bool(data.get("search_index")),
                    bool(data.get("vector_index"))))
            if path == "/api/userwiki/import":
                _drain_body(self)
                return _json(self, {"ok": False,
                                    "error": "Импорт ZIP пока не поддерживается"}, 501)
            if path.startswith("/api/userwiki/"):
                tail = path[len("/api/userwiki/"):].strip("/")
                parts = [urllib.parse.unquote(item) for item in tail.split("/") if item]
                if not parts:
                    return _json(self, {"ok": False, "error": "not found"}, 404)
                wiki_id = parts[0]
                if len(parts) == 2 and parts[1] == "pages":
                    data = _read_json(self)
                    return _json(self, userwiki.page_create(
                        wiki_id, data.get("title") or "",
                        data.get("content") or ""))
                if len(parts) == 3 and parts[1] == "pages":
                    data = _read_json(self)
                    return _json(self, userwiki.page_save(
                        wiki_id, parts[2], data.get("content") or ""))
                return _json(self, {"ok": False, "error": "not found"}, 404)
            if path == "/api/coordination/peers":
                return _json(self, {"peers": []})
            if path == "/api/speech/global":
                data = _read_json(self)
                action = str(data.get("action") or "").strip().lower()
                if action == "read":
                    return _json(self, speech_global.read_selection(
                        data.get("text") or ""))
                if action == "dictate":
                    return _json(self, speech_global.dictate())
                if action == "stop":
                    return _json(self, speech_global.stop())
                return _json(self, {"ok": False, "error": "неизвестное действие"}, 400)
            if path == "/api/speech/global/enabled":
                return _json(self, speech_global.set_enabled(
                    bool(_read_json(self).get("enabled"))))
            if path == "/api/stt/transcribe":
                body = _read_body(self)
                fields, uploaded = _parse_multipart_fields(self, body)
                pick = uploaded.get("file") or (next(iter(uploaded.values())) if uploaded else None)
                if not pick:
                    return _json(self, {"ok": False, "error": "Аудиофайл не передан"}, 400)
                filename, payload = pick
                return _json(self, speech_mod.transcribe(
                    payload, filename,
                    fields.get("language") or "",
                    fields.get("model") or ""))
            if path == "/api/audio/transcribe":
                # Мини-плеер и панель агента шлют «сырой» WAV
                # (Content-Type: audio/wav) и ждут {ok,text}. Раньше пути не
                # было — fetch получал 404, и голосовой ввод молча выключался.
                body = _read_body(self)
                lang = (query.get("lang") or query.get("language")
                        or [""])[0]
                model = (query.get("model") or [""])[0]
                ctype = self.headers.get("Content-Type") or ""
                filename = "audio.wav"
                if "webm" in ctype:
                    filename = "audio.webm"
                elif "ogg" in ctype:
                    filename = "audio.ogg"
                elif "mpeg" in ctype or "mp3" in ctype:
                    filename = "audio.mp3"
                return _json(self, speech_mod.transcribe(
                    body, filename, lang, model))
            if path == "/api/custom-mode/save":
                data = _read_json(self)
                return _json(self, notes.custom_save(
                    data.get("id") or "", data.get("slug") or "",
                    data.get("title") or "", data.get("html") or ""))
            if path == "/api/custom-mode/template/save":
                data = _read_json(self)
                return _json(self, notes.custom_template_save(
                    data.get("key") or "", data.get("html") or ""))
            if path == "/api/custom-mode/delete":
                data = _read_json(self)
                return _json(self, notes.custom_delete(
                    data.get("id") or "", data.get("slug") or ""))
            if path == "/api/custom-mode/build":
                data = _read_json(self)
                tpl = data.get("template_html") or ""
                if tpl:
                    return _json(self, {
                        "ok": True, "title": data.get("name") or "Приложение",
                        "slug": "app", "html": tpl, "blocked": [],
                        "offline": True,
                        "note": "Шаблон возвращён без изменений: ИИ недоступен "
                                "в офлайн-сборке"})
                prompt = str(data.get("prompt") or "")
                scaffold = (
                    "<!DOCTYPE html><html lang=\"ru\"><head><meta charset=\"utf-8\">"
                    "<title>%s</title><style>body{font-family:system-ui,sans-serif;"
                    "padding:24px}</style></head><body><h1>%s</h1>"
                    "<p>%s</p></body></html>" % (
                        _escape(str(data.get("name") or "Приложение")),
                        _escape(str(data.get("name") or "Приложение")),
                        _escape(prompt[:400])))
                return _json(self, {
                    "error": "Генерация ИИ недоступна в офлайн-сборке. "
                             "Поправьте HTML вручную и сохраните.",
                    "raw": scaffold}, 503)
            if path == "/api/custom-mode/edit":
                return _json(self, {
                    "error": "Правка через ИИ недоступна в офлайн-сборке",
                    "raw": ""}, 503)
            if path == "/api/custom-mode/text":
                return _json(self, {
                    "error": "Текстовый режим ИИ недоступен в офлайн-сборке"},
                    503)
            if path in ("/api/share/publish", "/api/share/link"):
                return _json(self, {"ok": False,
                                    "error": "Публикация и общий доступ отключены в офлайн-сборке"})
            if path == "/api/achievements/check":
                return _json(self, books_compat.achievements_check())
            if path == "/api/stats/track":
                return _json(self, books_compat.stats_track(_read_json(self)))
            if path.startswith("/api/book-categories/"):
                action = path.rsplit("/", 1)[1]
                return _json(self, books_compat.categories_action(action, _read_json(self)))
            if path.startswith("/api/book-folders/"):
                action = path.rsplit("/", 1)[1]
                return _json(self, books_compat.folders_action(action, _read_json(self)))
            if path == "/api/ask":
                data = _read_json(self)
                result = ai_bridge.ask(
                    data.get("question") or data.get("q") or "",
                    data.get("article") or data.get("context") or "",
                    data.get("mode") or "free",
                    use_knowledge=bool(data.get("knowledge")))
                if not result.get("ok"):
                    return _json(self, {"answer": "", "error": result.get("error") or "AI недоступен",
                                        "ok": False}, 200)
                return _json(self, {"answer": result.get("text") or "",
                                    "model": result.get("model") or "",
                                    "sources": result.get("sources_detail") or [],
                                    "ok": True})
            if path == "/api/translate":
                data = _read_json(self)
                result = ai_bridge.translate(
                    data.get("text") or data.get("article") or "",
                    data.get("from") or data.get("src") or "en",
                    data.get("to") or data.get("dst") or "ru")
                if not result.get("ok"):
                    return _json(self, {"answer": "", "error": result.get("error") or "AI недоступен",
                                        "ok": False}, 200)
                return _json(self, {"answer": result.get("text") or "",
                                    "translation": result.get("text") or "",
                                    "ok": True})
            if path == "/api/ask-database":
                data = _read_json(self)
                result = ai_bridge.ask_database(data.get("question") or data.get("q") or "")
                if not result.get("ok"):
                    return _json(self, {"answer": "", "error": result.get("error") or "AI недоступен",
                                        "ok": False}, 200)
                return _json(self, {"answer": result.get("text") or "",
                                    "sources": result.get("sources") or 0, "ok": True})
            if path == "/api/books/ask":
                data = _read_json(self)
                result = ai_bridge.ask_book(
                    data.get("book_path") or data.get("path") or "",
                    data.get("question") or data.get("q") or "",
                    data.get("mode") or "free",
                    data.get("current_chapter"),
                    data.get("chapters_window"))
                if not result.get("ok"):
                    return _json(self, {"answer": "", "error": result.get("error") or "AI недоступен",
                                        "ok": False}, 200)
                return _json(self, {"answer": result.get("text") or "",
                                    "title": result.get("title") or "",
                                    "mode": result.get("mode") or "free",
                                    "session_id": data.get("session_id") or "",
                                    "ok": True})
            if path == "/api/books/convert":
                return _json(self, {"error": "Конвертация требует Calibre (ebook-convert)"})
            if path == "/api/books/polish":
                return _json(self, {"error": "Полировка требует Calibre (ebook-polish)"})
            if path == "/api/books/edit":
                return _json(self, {"error": "Редактирование книги недоступно в офлайн-сборке"})
            if path == "/api/books/fetch-metadata":
                return _json(self, {"error": "Сетевое получение метаданных отключено"})
            if path == "/api/books/metadata/get":
                data = _read_json(self)
                return _json(self, books_compat.metadata_get(data.get("path") or data.get("f") or ""))
            if path == "/api/books/metadata/set":
                data = _read_json(self)
                return _json(self, books_compat.metadata_set(
                    data.get("path") or data.get("f") or "", data.get("fields") or data))
            if path == "/api/books/cover/create":
                data = _read_json(self)
                return _json(self, books_compat.generate_cover(
                    data.get("title") or "", data.get("author") or "",
                    data.get("theme") or "blue", data.get("fmt") or ""))
            if path == "/api/books/cover/preview":
                data = _read_json(self) if self.headers.get("Content-Type", "").startswith("application/json") else {}
                target = data.get("p") or ""
                resolved = os.path.realpath(os.path.expanduser(target))
                covers = os.path.realpath(str(books_compat.COVER_DIR))
                if not target or not os.path.isfile(resolved) or not resolved.startswith(covers):
                    return _json(self, {"error": "not found"}, 404)
                return self._send_bytes(open(resolved, "rb").read(), "image/png", 600)
            if path == "/api/books/cover/set":
                data = _read_json(self)
                return _json(self, books_compat.set_cover(
                    data.get("path") or "", data.get("png_path") or ""))
            if path == "/api/books/cover/remove":
                data = _read_json(self)
                return _json(self, books_compat.remove_cover(data.get("path") or ""))
            if path == "/api/profiles":
                return _json(self, core.profiles())
            if path == "/api/zim/start":
                return _json(self, zim_mod.start())
            if path == "/api/zim/stop":
                return _json(self, zim_mod.stop())
            if path == "/api/zim/upload":
                name = query.get("name", [""])[0]
                if name:
                    try:
                        length = int(self.headers.get("Content-Length") or 0)
                    except ValueError:
                        length = 0
                    return _json(self, zim_mod.upload_stream(name, self.rfile, length))
                body = _read_body(self)
                filename, payload = _parse_multipart(self, body)
                if not filename:
                    return _json(self, {"ok": False, "error": "Файл не передан"}, 400)
                return _json(self, zim_mod.upload(filename, payload))
            if path == "/api/zim/folders/add":
                data = _read_json(self)
                return _json(self, zim_mod.add_folder(data.get("path") or ""))
            if path == "/api/zim/folders/remove":
                data = _read_json(self)
                return _json(self, zim_mod.remove_folder(data.get("path") or ""))
            if path == "/api/zim/delete":
                data = _read_json(self)
                return _json(self, zim_mod.delete_file(data.get("path") or ""))
            if path == "/api/books/progress":
                data = _read_json(self)
                if data.get("path") or data.get("f"):
                    return _json(self, books_compat.save_progress(
                        data.get("path") or data.get("f"), data.get("chapter", 0),
                        data.get("scroll", 0), data.get("percent")))
                return _json(self, books_mod.save_progress(
                    data.get("id", ""), data.get("position", 0), data.get("percent", 0)))
            if path == "/api/snapshots/create":
                data = _read_json(self)
                if data.get("async"):
                    return _json(self, snapshots.start_create(
                        data.get("comment") or "", data.get("backend"),
                        data.get("tag") or "O"))
                return _json(self, snapshots.create(
                    data.get("comment") or "", data.get("backend"),
                    data.get("tag") or "O"))
            if path == "/api/snapshots/configure":
                data = _read_json(self)
                return _json(self, snapshots.configure(data))
            if path == "/api/snapshots/check":
                data = _read_json(self)
                return _json(self, snapshots.check(
                    data.get("id") or data.get("name") or ""))
            if path == "/api/snapshots/restore":
                data = _read_json(self)
                if data.get("async") and not data.get("dry_run"):
                    return _json(self, snapshots.start_restore(
                        data.get("id") or data.get("name") or ""))
                return _json(self, snapshots.restore(
                    data.get("id") or data.get("name") or "",
                    bool(data.get("dry_run"))))
            if path == "/api/snapshots/delete":
                data = _read_json(self)
                return _json(self, snapshots.delete(
                    data.get("id") or data.get("name") or ""))
            # ── PortProton ──
            if path == "/api/security/scan":
                data = _read_json(self)
                return _json(self, security.start_antivirus(
                    data.get("targets") or [], data.get("options") or {}))
            if path == "/api/security/update":
                return _json(self, security.start_update())
            if path == "/api/security/job/stop":
                return _json(self, security.job_stop())
            if path == "/api/security/job/pause":
                data = _read_json(self)
                return _json(self, security.job_pause(bool(data.get("paused", True))))
            if path == "/api/security/quarantine/restore":
                data = _read_json(self)
                return _json(self, security.quarantine_restore(data.get("id") or ""))
            if path == "/api/security/quarantine/delete":
                data = _read_json(self)
                return _json(self, security.quarantine_delete(data.get("id") or ""))
            if path == "/api/security/quarantine/clear":
                return _json(self, security.quarantine_clear())
            if path == "/api/security/integrity/baseline":
                data = _read_json(self)
                return _json(self, security.integrity_baseline(
                    data.get("roots") or None, data.get("excludes") or None,
                    data.get("algorithm") or "sha256"))
            if path == "/api/security/integrity/scan":
                data = _read_json(self)
                return _json(self, security.integrity_scan(
                    data.get("roots") or None, data.get("excludes") or None))
            if path == "/api/security/audit":
                return _json(self, security.start_audit())
            if path == "/api/security/rules/scan":
                data = _read_json(self)
                return _json(self, security.start_rules_scan(data.get("target") or None))
            if path == "/api/security/rules/save":
                data = _read_json(self)
                return _json(self, security.rules_save(
                    data.get("name") or "", data.get("content") or ""))
            if path == "/api/security/rules/delete":
                data = _read_json(self)
                return _json(self, security.rules_delete(data.get("name") or ""))
            if path == "/api/security/default":
                data = _read_json(self)
                return _json(self, security.firejail_default(data.get("name") or ""))
            if path == "/api/security/profile/save":
                data = _read_json(self)
                return _json(self, security.firejail_profile_save(
                    data.get("name") or "", data.get("content") or ""))
            if path == "/api/security/profile/delete":
                data = _read_json(self)
                return _json(self, security.firejail_profile_delete(data.get("name") or ""))
            if path == "/api/security/profile/test":
                data = _read_json(self)
                return _json(self, security.firejail_test(data.get("name") or ""))
            if path == "/api/security/profile":
                data = _read_json(self)
                return _json(self, security.firejail_profile_get(data.get("name") or ""))
            if path == "/api/security/launch":
                data = _read_json(self)
                return _json(self, security.firejail_launch(
                    data.get("app") or "", data.get("profile") or ""))
            if path == "/api/security/session/stop":
                data = _read_json(self)
                return _json(self, security.firejail_stop(data.get("pid") or 0))
            if path == "/api/security/access/mode":
                data = _read_json(self)
                return _json(self, security.access_mode(
                    data.get("profile") or "", data.get("mode") or ""))
            if path == "/api/security/access/reload":
                return _json(self, security.access_reload())
            if path == "/api/security/rootkits/scan":
                return _json(self, security.start_rootkits_scan())
            if path == "/api/security/rootkits/update":
                return _json(self, security.start_rootkits_update())
            if path == "/api/security/usbguard/generate":
                return _json(self, security.usbguard_generate())
            if path == "/api/security/usbguard/service":
                data = _read_json(self)
                return _json(self, security.usbguard_service(data.get("action") or ""))
            if path == "/api/security/usbguard/device":
                data = _read_json(self)
                return _json(self, security.usbguard_device(
                    data.get("id") or 0, data.get("action") or ""))
            if path == "/api/security/onaccess":
                data = _read_json(self)
                return _json(self, security.onaccess_action(data.get("action") or ""))
            if path == "/api/security/onaccess/config":
                data = _read_json(self)
                return _json(self, security.onaccess_config(
                    data.get("key") or "", data.get("enabled", False)))
            if path == "/api/security/vulnerabilities":
                return _json(self, security.start_vulnerabilities())
            if path == "/api/security/schedule/save":
                data = _read_json(self)
                return _json(self, security.schedule_save(data))
            if path == "/api/security/schedule/delete":
                data = _read_json(self)
                return _json(self, security.schedule_delete(data.get("id") or ""))
            if path == "/api/security/log/clear":
                try:
                    security.LOG_FILE.write_text("", encoding="utf-8")
                except OSError:
                    pass
                return _json(self, {"ok": True})
            if path == "/api/vault/create":
                data = _read_json(self)
                return _json(self, vault.create(data.get("password") or ""))
            if path == "/api/vault/unlock":
                data = _read_json(self)
                return _json(self, vault.unlock(data.get("password") or ""))
            if path == "/api/vault/lock":
                return _json(self, vault.lock())
            if path == "/api/vault/save":
                data = _read_json(self)
                return _json(self, vault.save(data))
            if path == "/api/vault/delete":
                data = _read_json(self)
                return _json(self, vault.delete(data.get("id") or ""))
            if path == "/api/vault/password":
                data = _read_json(self)
                return _json(self, vault.generate(
                    int(data.get("length") or 20),
                    bool(data.get("symbols", True)),
                    bool(data.get("digits", True)),
                    bool(data.get("uppercase", True)),
                    bool(data.get("lowercase", True)),
                    bool(data.get("exclude_ambiguous", False))))
            if path == "/api/vault/settings":
                data = _read_json(self)
                return _json(self, vault.save_settings(data))
            if path == "/api/vault/change-password":
                data = _read_json(self)
                return _json(self, vault.change_password(
                    data.get("old") or "", data.get("new") or ""))
            if path == "/api/vault/export":
                data = _read_json(self)
                return _json(self, vault.export_backup(data.get("path") or ""))
            if path == "/api/vault/import":
                data = _read_json(self)
                return _json(self, vault.import_backup(data.get("path") or ""))
            if path == "/api/optimizer/clean/preview":
                data = _read_json(self)
                return _json(self, optimizer.preview(data.get("cleaners") or []))
            if path == "/api/optimizer/clean":
                data = _read_json(self)
                return _json(self, optimizer.start_clean(data.get("cleaners") or []))
            if path == "/api/optimizer/cache/clean":
                data = _read_json(self)
                return _json(self, optimizer.start_cache_clean(data.get("keep", 3)))
            if path == "/api/optimizer/disk/scan":
                data = _read_json(self)
                return _json(self, optimizer.start_disk_scan(data.get("path") or "/home"))
            if path == "/api/optimizer/duplicates/scan":
                data = _read_json(self)
                return _json(self, optimizer.start_duplicates_scan(data))
            if path == "/api/optimizer/duplicates/remove":
                data = _read_json(self)
                return _json(self, optimizer.start_duplicates_remove(
                    data.get("id") or "", data.get("priority") or "newest"))
            if path == "/api/optimizer/zram":
                data = _read_json(self)
                return _json(self, optimizer.zram_apply(
                    data.get("size_mb", 0), data.get("algorithm") or "zstd"))
            if path == "/api/optimizer/service":
                data = _read_json(self)
                return _json(self, optimizer.service_action(
                    data.get("unit") or "", data.get("action") or ""))
            if path == "/api/optimizer/preset":
                data = _read_json(self)
                return _json(self, optimizer.preset_services(
                    data.get("mode") or "", data.get("preset")))
            if path == "/api/optimizer/profile":
                data = _read_json(self)
                return _json(self, optimizer.sysctl_profile(data.get("profile") or ""))
            if path == "/api/optimizer/power":
                data = _read_json(self)
                return _json(self, optimizer.power_profile(data.get("profile") or ""))
            if path == "/api/optimizer/fstrim":
                return _json(self, optimizer.fstrim_now())
            if path == "/api/service/write":
                data = _read_json(self)
                return _json(self, service.start_write(
                    data.get("image") or "", data.get("device") or "",
                    data.get("mode") or "raw"))
            if path == "/api/service/recover":
                data = _read_json(self)
                return _json(self, service.start_recover(
                    data.get("device") or "", data.get("destination") or ""))
            if path == "/api/service/cancel":
                return _json(self, service.cancel())
            if path == "/api/service/checksum":
                data = _read_json(self)
                return _json(self, service.start_checksum(data.get("image") or ""))
            if path == "/api/service/systemd":
                data = _read_json(self)
                return _json(self, service.systemd_action(
                    data.get("unit") or "", data.get("action") or ""))
            if path == "/api/service/journal/export":
                data = _read_json(self)
                return _json(self, service.journal_export(
                    data.get("unit") or "", data.get("lines") or 2000,
                    data.get("priority") or "", data.get("since") or ""))
            if path == "/api/service/smart-test":
                data = _read_json(self)
                return _json(self, service.smart_test(data.get("device") or ""))
            if path == "/api/service/cleanup":
                data = _read_json(self)
                action = str(data.get("action") or "")
                if action == "journal":
                    return _json(self, service.cleanup_journal())
                if action == "pacman":
                    return _json(self, service.cleanup_pacman())
                return _json(self, {"ok": False, "error": "unknown cleanup action"}, 400)
            if path == "/api/service/eject":
                data = _read_json(self)
                return _json(self, service.eject(data.get("device") or ""))
            if path == "/api/storage/info":
                data = _read_json(self)
                return _json(self, storage.info(data.get("path") or ""))
            if path == "/api/storage/compress/enable":
                data = _read_json(self)
                return _json(self, storage.compress_enable(
                    data.get("path") or "", data.get("algorithm") or "zstd"))
            if path == "/api/storage/compress/existing":
                data = _read_json(self)
                return _json(self, storage.start_compress(
                    data.get("path") or "", data.get("algorithm") or "zstd"))
            if path == "/api/storage/scrub/start":
                data = _read_json(self)
                return _json(self, storage.scrub_start(data.get("path") or "/"))
            if path == "/api/storage/scrub/cancel":
                data = _read_json(self)
                return _json(self, storage.scrub_cancel(data.get("path") or "/"))
            if path == "/api/storage/balance/start":
                data = _read_json(self)
                return _json(self, storage.balance_start(
                    data.get("path") or "/", data.get("usage") or 5))
            if path == "/api/storage/balance/cancel":
                data = _read_json(self)
                return _json(self, storage.balance_cancel(data.get("path") or "/"))
            if path == "/api/storage/vault/init":
                data = _read_json(self)
                return _json(self, storage.vault_init(
                    data.get("name") or "", data.get("cipher") or "",
                    data.get("mount") or "", data.get("password") or ""))
            if path == "/api/storage/vault/mount":
                data = _read_json(self)
                return _json(self, storage.vault_mount(
                    data.get("cipher") or "", data.get("mount") or "",
                    data.get("password") or ""))
            if path == "/api/storage/vault/unmount":
                data = _read_json(self)
                return _json(self, storage.vault_unmount(data.get("mount") or ""))
            if path == "/api/storage/vault/passwd":
                data = _read_json(self)
                return _json(self, storage.vault_passwd(
                    data.get("cipher") or "", data.get("old") or "",
                    data.get("new") or ""))
            if path == "/api/system/programs/remove":
                data = _read_json(self)
                return _json(self, programs.start_remove(
                    data.get("packages") or [], data.get("apps") or []))
            if path == "/api/vm/create":
                data = _read_json(self)
                kind = data.get("type") or "qemu"
                if kind == "firecracker":
                    return _json(self, vm.create_firecracker(
                        data.get("name") or "", data.get("kernel") or "",
                        data.get("rootfs") or "", data.get("ram_mb", 2048),
                        data.get("cpus", 2)))
                if kind == "systemd":
                    return _json(self, vm.create_systemd(
                        data.get("name") or "", data.get("image") or "",
                        data.get("ram_mb", 2048), data.get("cpus", 2)))
                return _json(self, vm.create_qemu(
                    data.get("name") or "", data.get("iso") or "",
                    data.get("disk_gb", 32), data.get("ram_mb", 4096),
                    data.get("cpus", 2), bool(data.get("uefi", True)),
                    bool(data.get("tpm", False)), data.get("display") or "gtk"))
            if path == "/api/vm/snapshot":
                data = _read_json(self)
                return _json(self, vm.snapshot(
                    data.get("name") or "", data.get("action") or "list",
                    data.get("snapshot") or ""))
            if path == "/api/vm/clone":
                data = _read_json(self)
                return _json(self, vm.clone(
                    data.get("name") or "", data.get("new_name") or ""))
            if path == "/api/vm/forwards":
                data = _read_json(self)
                return _json(self, vm.set_forwards(
                    data.get("name") or "", data.get("forwards") or []))
            if path == "/api/vm/update":
                data = _read_json(self)
                name = data.pop("name", "")
                return _json(self, vm.update(name or "", data))
            if path == "/api/vm/start":
                data = _read_json(self)
                return _json(self, vm.start(data.get("name") or ""))
            if path == "/api/vm/stop":
                data = _read_json(self)
                return _json(self, vm.stop(data.get("name") or ""))
            if path == "/api/vm/delete":
                data = _read_json(self)
                return _json(self, vm.delete(data.get("name") or ""))
            if path == "/api/service/disk/wipe":
                data = _read_json(self)
                return _json(self, service.disk_wipe(
                    data.get("device") or "", data.get("table") or "gpt"))
            if path == "/api/service/disk/partition":
                data = _read_json(self)
                return _json(self, service.disk_partition(
                    data.get("device") or "", data.get("table") or "",
                    data.get("fstype") or "", data.get("label") or ""))
            if path == "/api/service/disk/delete":
                data = _read_json(self)
                return _json(self, service.disk_delete(data.get("partition") or ""))
            if path == "/api/service/disk/format":
                data = _read_json(self)
                return _json(self, service.disk_format(
                    data.get("partition") or "", data.get("fstype") or "ext4",
                    data.get("label") or ""))
            if path == "/api/service/disk/fsck":
                data = _read_json(self)
                return _json(self, service.disk_fsck(
                    data.get("partition") or "", data.get("mode") or "check"))
            if path == "/api/security/firewall/apply":
                data = _read_json(self)
                return _json(self, firewall.apply(data.get("preset") or "",
                                                  data.get("rules") or []))
            if path == "/api/security/firewall/disable":
                return _json(self, firewall.disable())
            if path == "/api/security/crypto/open":
                data = _read_json(self)
                return _json(self, disk_crypto.open_volume(
                    data.get("path") or "", data.get("password") or "",
                    data.get("mapper") or ""))
            if path == "/api/security/crypto/close":
                data = _read_json(self)
                return _json(self, disk_crypto.close_volume(data.get("mapper") or ""))
            if path == "/api/security/crypto/mount":
                data = _read_json(self)
                return _json(self, disk_crypto.mount_volume(data.get("mapper") or ""))
            if path == "/api/security/crypto/header":
                data = _read_json(self)
                return _json(self, disk_crypto.backup_header(
                    data.get("path") or "", data.get("target") or ""))
            if path == "/api/security/crypto/key":
                data = _read_json(self)
                action = str(data.get("action") or "change")
                if action == "add":
                    return _json(self, disk_crypto.add_key(
                        data.get("path") or "", data.get("password") or "",
                        data.get("new_password") or ""))
                return _json(self, disk_crypto.change_key(
                    data.get("path") or "", data.get("password") or "",
                    data.get("new_password") or ""))
            if path == "/api/security/crypto/tpm":
                data = _read_json(self)
                action = str(data.get("action") or "enroll")
                if action == "wipe":
                    return _json(self, disk_crypto.wipe_tpm(
                        data.get("path") or "", data.get("password") or ""))
                return _json(self, disk_crypto.enroll_tpm(
                    data.get("path") or "", data.get("password") or ""))
            if path == "/api/security/crypto/fido2":
                data = _read_json(self)
                action = str(data.get("action") or "enroll")
                if action == "wipe":
                    return _json(self, disk_crypto.wipe_fido2(
                        data.get("path") or "", data.get("password") or ""))
                return _json(self, disk_crypto.enroll_fido2(
                    data.get("path") or "", data.get("password") or ""))
            if path == "/api/security/crypto/slot/remove":
                data = _read_json(self)
                return _json(self, disk_crypto.remove_slot(
                    data.get("path") or "", data.get("password") or "",
                    data.get("slot") or 0))
            if path == "/api/security/crypto/convert":
                data = _read_json(self)
                return _json(self, disk_crypto.convert_luks2(data.get("path") or ""))
            if path == "/api/security/crypto/reencrypt":
                data = _read_json(self)
                return _json(self, disk_crypto.reencrypt_start(
                    data.get("path") or "", data.get("password") or "",
                    data.get("slot") or 0))
            if path == "/api/security/crypto/reencrypt/cancel":
                return _json(self, disk_crypto.reencrypt_cancel())
            if path == "/api/security/crypto/create":
                data = _read_json(self)
                return _json(self, disk_crypto.create_container(
                    data.get("path") or "", data.get("size_gb") or 10,
                    data.get("password") or "", data.get("filesystem") or "ext4"))
            if path == "/api/security/crypto/delete":
                data = _read_json(self)
                return _json(self, disk_crypto.delete_container(data.get("id") or ""))
            if path == "/api/models/download":
                data = _read_json(self)
                return _json(self, model_catalog.download(data.get("id") or ""))
            if path == "/api/models/apply":
                data = _read_json(self)
                return _json(self, model_catalog.apply(data.get("id") or ""))
            if path == "/api/models/delete":
                data = _read_json(self)
                return _json(self, model_catalog.delete(data.get("id") or ""))
            if path == "/api/models/select":
                data = _read_json(self)
                return _json(self, model_catalog.set_selected_path(data.get("path") or ""))
            if path == "/api/models/delete-local":
                data = _read_json(self)
                return _json(self, model_catalog.delete_local(data.get("path") or ""))
            if path == "/api/models/dir":
                data = _read_json(self)
                return _json(self, model_catalog.set_dir(data.get("path") or ""))
            if path == "/api/models/hf/download":
                data = _read_json(self)
                return _json(self, model_catalog.download_hf(
                    str(data.get("repo") or ""), str(data.get("file") or ""),
                    str(data.get("sha256") or ""), str(data.get("title") or "")))
            if path == "/api/models/autostart":
                data = _read_json(self)
                return _json(self, agent.set_autostart(bool(data.get("enabled"))))
            if path == "/api/updates/system/check":
                return _json(self, system_update.check())
            if path == "/api/updates/system/apply":
                return _json(self, system_update.start_apply())
            if path == "/api/updates/system/cancel":
                return _json(self, system_update.cancel())
            if path == "/api/updates/keyring":
                data = _read_json(self)
                if str(data.get("action") or "") == "repair":
                    return _json(self, system_update.keyring_repair())
                return _json(self, system_update.keyring_status())
            if path == "/api/updates/system/rollback":
                return _json(self, system_update.rollback())
            if path == "/api/updates/check":
                data = _read_json(self)
                return _json(self, updates.check(data.get("component") or "",
                                                  data.get("url") or ""))
            if path == "/api/updates/apply":
                data = _read_json(self)
                return _json(self, updates.apply(data.get("component") or "",
                                                 data.get("url") or ""))
            if path == "/api/updates/rollback":
                data = _read_json(self)
                return _json(self, updates.rollback(data.get("component") or ""))
            if path == "/api/portproton/launch":
                return _json(self, portproton_mod.launch())
            if path == "/api/portproton/open":
                data = _read_json(self)
                return _json(self, portproton_mod.open_folder(data.get("which") or "home"))
            if path == "/api/portproton/download":
                return _json(self, portproton_mod.download_latest())
            if path == "/api/portproton/remove":
                data = _read_json(self)
                return _json(self, portproton_mod.remove_version(data.get("id") or ""))
            if path == "/api/docker/daemon/start":
                return _json(self, docker_mod.start_daemon())
            if path == "/api/docker/daemon/stop":
                return _json(self, docker_mod.stop_daemon())
            if path == "/api/docker/container/action":
                data = _read_json(self)
                return _json(self, docker_mod.container_action(
                    data.get("id") or data.get("name") or "", data.get("action") or ""))
            if path == "/api/docker/container/run":
                data = _read_json(self)
                return _json(self, docker_mod.run_container(data or {}))
            if path == "/api/docker/image/remove":
                data = _read_json(self)
                return _json(self, docker_mod.remove_image(
                    data.get("id") or data.get("ref") or ""))
            if path == "/api/store/update":
                data = _read_json(self)
                return _json(self, apps_store.install_update(data.get("file") or ""))
            if path == "/api/store/reset":
                data = _read_json(self)
                return _json(self, apps_store.reset_app(data.get("id") or ""))
            if path == "/api/store/remove":
                data = _read_json(self)
                return _json(self, apps_store.remove_app(
                    data.get("id") or "", bool(data.get("force"))))
            if path == "/api/store/hide":
                data = _read_json(self)
                return _json(self, apps_store.hide_app(data.get("id") or ""))
            if path == "/api/store/unhide":
                data = _read_json(self)
                return _json(self, apps_store.unhide_app(data.get("id") or ""))
            if path == "/api/store/pkg/install":
                data = _read_json(self)
                return _json(self, apps_store.install_package(
                    data.get("name") or "", data.get("source") or "arch",
                    data.get("review_token") or ""))
            if path == "/api/store/package/policy/set":
                data = _read_json(self)
                return _json(self, apps_store.set_package_policy(
                    data.get("name") or "", data.get("mode") or "hold"))
            if path == "/api/store/package/policy/clear":
                data = _read_json(self)
                return _json(self, apps_store.clear_package_policy(
                    data.get("name") or ""))
            if path == "/api/store/pkg/remove":
                data = _read_json(self)
                return _json(self, apps_store.remove_package(
                    data.get("name") or "", data.get("source") or "arch"))
            if path == "/api/store/flatpak/install":
                data = _read_json(self)
                return _json(self, apps_store.install_flatpak(data.get("id") or ""))
            if path == "/api/store/flatpak/remove":
                data = _read_json(self)
                return _json(self, apps_store.remove_flatpak(data.get("id") or ""))
            if path == "/api/store/flatpak/launch":
                data = _read_json(self)
                return _json(self, apps_store.launch_flatpak(data.get("id") or ""))
            if path == "/api/media/settings/save":
                return _json(self, media_mod.save_settings(_read_json(self)))
            if path == "/api/media/favorites/add":
                data = _read_json(self)
                kind = "video" if str(data.get("type") or data.get("kind") or "").startswith("video") else "track"
                return _json(self, media_mod.favorite_add(
                    kind, data.get("id") or data.get("track_id") or ""))
            if path == "/api/media/favorites/remove":
                data = _read_json(self)
                kind = "video" if str(data.get("type") or data.get("kind") or "").startswith("video") else "track"
                return _json(self, media_mod.favorite_remove(
                    kind, data.get("id") or data.get("track_id") or ""))
            if path == "/api/media/recommend/flag":
                return _json(self, media_mod.recommend_flag(
                    bool(_read_json(self).get("enabled"))))
            if path == "/api/media/play-log" or path == "/api/media/watch-log":
                # Тело нужно дочитать до ответа: иначе Windows-сокет
                # закрывается с RST, и браузер показывает «Failed to fetch»
                # (страница шлёт сюда JSON при каждом прослушивании).
                _read_json(self)
                return _json(self, {"ok": True})
            if path == "/api/media/player-command":
                data = _read_json(self)
                action = str(data.get("action") or "").lower()
                if action == "play":
                    target = media_mod.decode_path(data.get("path") or "") or data.get("path") or media_mod._find_path(data.get("id") or "")
                    try:
                        ok = bool(target) and media_mod.media.play(target, data.get("playlist"))
                    except (OSError, FileNotFoundError):
                        ok = False
                    return _json(self, {"ok": ok})
                if action in ("pause", "resume", "toggle"):
                    media_mod.media.toggle()
                    return _json(self, {"ok": True})
                if action == "stop":
                    media_mod.media.stop()
                    return _json(self, {"ok": True})
                if action == "next":
                    return _json(self, {"ok": bool(media_mod.media.next(1))})
                if action == "prev":
                    return _json(self, {"ok": bool(media_mod.media.next(-1))})
                if action == "seek":
                    media_mod.media.seek(float(data.get("value") or data.get("seconds") or 0))
                    return _json(self, {"ok": True})
                if action == "volume":
                    media_mod.media.volume(float(data.get("value") or 0))
                    return _json(self, {"ok": True})
                if action == "speed":
                    reply = media_mod.media.speed(float(data.get("value") or 1))
                    return _json(self, {"ok": reply is not None,
                                        "speed": media_mod.media.speed() if reply is not None else None})
                if action in ("audio-track", "audio_track"):
                    reply = media_mod.media.set_audio_track(data.get("value"))
                    return _json(self, {"ok": reply is not None})
                if action in ("subtitle-track", "subtitle_track"):
                    reply = media_mod.media.set_subtitle_track(data.get("value"))
                    return _json(self, {"ok": reply is not None})
                if action in ("subtitles", "subtitle-visibility"):
                    reply = media_mod.media.set_subtitles_visible(bool(data.get("value")))
                    return _json(self, {"ok": reply is not None})
                return _json(self, {"ok": False, "error": "unknown action"})
            if path == "/api/photos/upload/config":
                data = _read_json(self)
                return _json(self, photos.upload_config(bool(data.get("enabled"))))
            if path == "/api/photos/scan":
                return _json(self, photos.scan())
            if path == "/api/photos/albums/create":
                data = _read_json(self)
                return _json(self, photos.album_create(
                    data.get("name") or "", data.get("description") or ""))
            if path == "/api/photos/albums/add":
                data = _read_json(self)
                return _json(self, photos.album_add(
                    data.get("album_id") or "", data.get("photo_id") or ""))
            if path == "/api/photos/toggle-fav":
                data = _read_json(self)
                return _json(self, photos.toggle_favorite(data.get("id") or ""))
            if path == "/api/photos/update-meta":
                data = _read_json(self)
                return _json(self, photos.update_meta(
                    data.get("id") or "", data.get("title"),
                    data.get("description"), data.get("tags")))
            if path == "/api/photos/tag-person":
                data = _read_json(self)
                return _json(self, photos.tag_person(
                    data.get("photo_id") or data.get("id") or "",
                    data.get("name") or ""))
            if path == "/api/photos/dirs":
                data = _read_json(self)
                return _json(self, photos.save_dirs(data.get("dirs") or []))
            if path == "/api/photos/uploads/purge":
                return _json(self, photos.purge_uploads())
            if path == "/api/photos/identify-face":
                data = _read_json(self)
                return _json(self, photos.identify_face(
                    data.get("face_id"), data.get("name")))
            if path == "/api/photos/save-image":
                data = _read_json(self)
                return _json(self, photos.save_image(
                    data.get("photo_id") or "", data.get("image_data") or ""))
            if path == "/api/photos/upload":
                body = _read_body(self)
                _fields, upload_files = _parse_multipart_all(self, body)
                payload = [(name, data) for field, name, data in upload_files
                           if field == "files"]
                if not payload:
                    return _json(self, {"ok": False, "error": "Файлы не переданы"}, 400)
                return _json(self, photos.save_images(payload))
            if path == "/api/photos/delete-index":
                return _json(self, photos.delete_index())
            if path == "/api/media/collections/create":
                data = _read_json(self)
                return _json(self, media_mod.collection_create(
                    data.get("name") or "", data.get("description") or "",
                    data.get("items") or []))
            if path == "/api/media/collections/delete":
                data = _read_json(self)
                return _json(self, media_mod.collection_delete(
                    data.get("id") or data.get("collection_id") or ""))
            if path == "/api/media/collections/add":
                data = _read_json(self)
                return _json(self, media_mod.collection_add(
                    data.get("collection_id") or data.get("id") or "",
                    data.get("video_id") or ""))
            if path == "/api/media/collections/remove":
                data = _read_json(self)
                return _json(self, media_mod.collection_remove(
                    data.get("collection_id") or data.get("id") or "",
                    data.get("video_id") or ""))
            if path.startswith("/api/media/vlc-stream/"):
                return _json(self, media_mod.hls_start(path.rsplit("/", 1)[-1]))
            if path.startswith("/api/media/vlc-stop/"):
                return _json(self, media_mod.hls_stop(path.rsplit("/", 1)[-1]))
            if path == "/api/media/playlist/create":
                data = _read_json(self)
                return _json(self, media_mod.playlist_create(
                    data.get("name") or "", data.get("tracks") or []))
            if path == "/api/media/playlist/update":
                data = _read_json(self)
                return _json(self, media_mod.playlist_update(
                    data.get("id") or "", data.get("name"),
                    data.get("description")))
            if path == "/api/media/playlist/delete":
                data = _read_json(self)
                return _json(self, media_mod.playlist_delete(data.get("id") or ""))
            if path == "/api/media/playlist/add-track":
                data = _read_json(self)
                return _json(self, media_mod.playlist_add_track(
                    data.get("playlist_id") or "", data.get("track_id") or ""))
            if path == "/api/media/playlist/remove-track":
                data = _read_json(self)
                return _json(self, media_mod.playlist_remove_track(
                    data.get("playlist_id") or "", data.get("track_id") or ""))
            if path == "/api/media/playlist/cover":
                data = _read_json(self)
                return _json(self, media_mod.playlist_cover_set(
                    data.get("playlist_id") or "", data.get("image_data") or ""))
            if path == "/api/media/playlist/cover/clear":
                data = _read_json(self)
                return _json(self, media_mod.playlist_cover_clear(
                    data.get("playlist_id") or ""))
            if path == "/api/media/track-lyrics/save":
                data = _read_json(self)
                return _json(self, media_mod.lyrics_save(
                    data.get("track_id") or "", data.get("lyrics") or ""))
            if path == "/api/media/lyrics/save":
                data = _read_json(self)
                payload = data.get("lyrics_data") if isinstance(data.get("lyrics_data"), dict) else data
                return _json(self, media_mod.lyrics_save(
                    data.get("track_id") or payload.get("track_id") or "",
                    data.get("lyrics") or payload.get("lyrics") or "", payload))
            if path == "/api/media/lyrics/fetch":
                data = _read_json(self)
                return _json(self, media_mod.lyrics_fetch(
                    data.get("artist") or "", data.get("title") or ""))
            if path == "/api/media/lyrics/recognize":
                return _json(self, {"ok": False,
                                    "error": "Распознавание текста с аудио не поддерживается"})
            if path == "/api/media/track-cover/upload":
                data = _read_json(self)
                return _json(self, media_mod.track_cover_set(
                    data.get("track_id") or "", data.get("image_data") or ""))
            if path == "/api/media/video-poster/upload":
                data = _read_json(self)
                return _json(self, media_mod.video_poster_set(
                    data.get("video_id") or "", data.get("image_data") or "",
                    data.get("image_type") or "poster"))
            if path == "/api/media/movie-metadata/save":
                data = _read_json(self)
                return _json(self, media_mod.video_meta_save(
                    data.get("video_id") or "", data))
            if path == "/api/media/series/save":
                return _json(self, media_mod.series_save(_read_json(self)))
            if path == "/api/media/track/delete":
                data = _read_json(self)
                return _json(self, media_mod.track_delete(
                    data.get("id") or "", bool(data.get("remove_file"))))
            if path == "/api/media/delete-music":
                return _json(self, media_mod.delete_music_index())
            if path == "/api/media/delete-video":
                return _json(self, media_mod.delete_video_index())
            if path == "/api/media/rebuild-music":
                return _json(self, media_mod.rebuild_music(_read_json(self).get("dirs")))
            if path == "/api/media/rebuild-video":
                return _json(self, media_mod.rebuild_video(_read_json(self).get("dirs")))
            if path == "/api/media/convert-avi":
                return _json(self, media_mod.convert_avi())
            if path == "/api/media/validate-all":
                return _json(self, media_mod.validate_all())
            if path == "/api/media/music-discovery/start":
                return _json(self, media_mod.music_discovery_start())
            if path == "/api/media/music-discovery/index":
                return _json(self, media_mod.music_discovery_index(
                    _read_json(self).get("dirs") or []))
            if path == "/api/media/autoclean/flag":
                return _json(self, media_mod.autoclean_flag(
                    bool(_read_json(self).get("enabled"))))
            if path == "/api/media/autoclean/forget":
                return _json(self, media_mod.autoclean_forget())
            if path == "/api/media/autoclean/run":
                data = _read_json(self)
                return _json(self, media_mod.autoclean_start(
                    True, bool(data.get("deep", True))))
            if path == "/api/media/autoclean/count":
                data = _read_json(self)
                return _json(self, media_mod.autoclean_start(
                    False, bool(data.get("deep", True))))
            if path == "/api/media/encryption/settings":
                return _json(self, media_mod.encryption_settings(
                    bool(_read_json(self).get("enabled"))))
            if path in ("/api/media/encryption/encrypt", "/api/media/encryption/decrypt"):
                data = _read_json(self)
                return _json(self, media_mod.encryption_apply(
                    path.rsplit("/", 1)[-1], data.get("path") or ""))
            if path == "/api/media/download-zip":
                body = _read_body(self)
                form = urllib.parse.parse_qs(body.decode("utf-8", "replace"))
                archive, error = media_mod.build_zip(
                    (form.get("kind") or ["music"])[0],
                    (form.get("ids") or [""])[0],
                    (form.get("name") or [""])[0])
                if not archive:
                    return _json(self, {"ok": False, "error": error}, 400)
                try:
                    return self._serve_download(archive)
                finally:
                    try:
                        os.unlink(archive)
                    except OSError:
                        pass
            if path == "/api/media/upload/begin":
                data = _read_json(self)
                return _json(self, media_mod.upload_begin(
                    data.get("category") or "", data.get("filename") or "",
                    data.get("relpath") or "", data.get("size") or 0))
            if path.startswith("/api/media/upload/") and path.endswith("/finish"):
                session_id = path[len("/api/media/upload/"):-len("/finish")].strip("/")
                return _json(self, media_mod.upload_finish(session_id))
            if path.startswith("/api/media/upload/") and path.endswith("/abort"):
                session_id = path[len("/api/media/upload/"):-len("/abort")].strip("/")
                return _json(self, media_mod.upload_abort(session_id))
            if path.startswith("/api/media/transcode/"):
                return _json(self, media_mod.transcode_start(path.rsplit("/", 1)[-1]))
            if path == "/api/media/play":
                data = _read_json(self)
                ok = media_mod.media.play(data.get("path", ""), data.get("playlist"))
                return _json(self, {"ok": ok})
            if path == "/api/media/toggle":
                media_mod.media.toggle()
                return _json(self, {"ok": True})
            if path == "/api/media/stop":
                media_mod.media.stop()
                return _json(self, {"ok": True})
            if path == "/api/media/shutdown":
                media_mod.media.shutdown()
                return _json(self, {"ok": True})
            if path == "/api/media/next":
                data = _read_json(self)
                media_mod.media.next(int(data.get("step", 1)))
                return _json(self, {"ok": True})
            if path == "/api/media/seek":
                data = _read_json(self)
                media_mod.media.seek(float(data.get("seconds", 5)))
                return _json(self, {"ok": True})
            if path == "/api/media/volume":
                data = _read_json(self)
                media_mod.media.volume(data.get("value"))
                return _json(self, {"ok": True})
            # Неизвестные POST /api/media/* и /api/photos/* — честный 404.
            # Раньше здесь возвращалось {"ok": true}, из-за чего загрузка
            # файлов «начиналась» без session_id и молча ничего не делала.
            if path.startswith("/api/media/") or path.startswith("/api/photos/"):
                return _json(self, {"ok": False, "error": "not implemented"}, 404)
            if path == "/api/agent/server/start":
                data = _read_json(self)
                if data.get("model"):
                    core.save_config({"agent": {"model": data["model"]}})
                return _json(self, agent.start_server(data.get("model")))
            if path == "/api/agent/server/stop":
                return _json(self, {"ok": agent.stop_server()})
            if path == "/api/agent/sessions":
                data = _read_json(self)
                return _json(self, agent.create_session(data.get("title") or "Новый чат"))
            if path == "/api/agent/chat":
                return self._agent_chat()
            if path == "/api/agent/chat-stream":
                return self._agent_chat_stream()
            if path == "/api/agent/chat/queue":
                return _json(self, {"ok": True, "queued": False})
            if path == "/api/agent/cancel":
                return _json(self, {"ok": True})
            if path == "/api/agent/memory":
                return _json(self, agent.memory_action(_read_json(self)))
            if path == "/api/agent/memory/delete":
                return _json(self, agent.global_memory_delete(
                    _read_json(self).get("ts")))
            if path == "/api/agent/tools/import":
                data = _read_json(self)
                return _json(self, agent.tool_import(data.get("name"), data.get("code")))
            if path == "/api/agent/todos":
                data = _read_json(self)
                return _json(self, agent.todo_add(
                    data.get("title") or "", data.get("priority") or "normal"))
            if path == "/api/agent/scheduled-tasks":
                data = _read_json(self)
                return _json(self, agent.scheduled_add(
                    data.get("prompt") or "", data.get("when") or "",
                    data.get("model") or ""))
            if path == "/api/agent/sudo/password":
                return _json(self, agent.sudo_set(_read_json(self).get("password")))
            if path == "/api/agent/engine/set":
                return _json(self, agent.engine_set(_read_json(self).get("engine")))
            if path == "/api/agent/engine/plugins/reload":
                return _json(self, {"ok": True, "plugins": []})
            if path == "/api/agent/dreams/toggle":
                data = _read_json(self)
                result = agent.dreams_set({"dreams_enabled": bool(data.get("enabled"))})
                return _json(self, {"success": True,
                                    "message": "Режим снов включён" if data.get("enabled")
                                    else "Режим снов выключен", **result})
            if path == "/api/agent/dreams/model":
                return _json(self, agent.dreams_set(
                    {"dreams_model": _read_json(self).get("model") or ""}))
            if path == "/api/agent/dreams/enter":
                return _json(self, agent.dreams_enter())
            if path == "/api/agent/reason":
                data = _read_json(self)
                messages = [{"role": m.get("role", "user"), "content": m.get("content", "")}
                            for m in agent._session_messages(data.get("session"))]
                if not messages:
                    return _json(self, {"success": False,
                                        "error": "Сессия пуста"})
                if not agent.server_status().get("running"):
                    return _json(self, {"success": False,
                                        "error": "Локальный движок не запущен"})
                try:
                    text = agent._llm_complete(
                        messages + [{"role": "user", "content":
                                     "Проанализируй диалог и выдели ключевые выводы кратко."}])
                except Exception as exc:
                    return _json(self, {"success": False, "error": str(exc)})
                return _json(self, {"success": True, "reasoning": text,
                                    "nodes_added": 0})
            if path == "/api/agent/prompt-engineer/improve":
                data = _read_json(self)
                prompt = str(data.get("prompt") or "")
                if not agent.server_status().get("running"):
                    return _json(self, {"success": False, "enabled": False,
                                        "error": "Локальный движок не запущен"})
                try:
                    improved = agent._llm_complete([
                        {"role": "system", "content":
                         "Ты — Prompt Engineer. Улучши запрос пользователя, сохрани смысл, ответь только улучшенным текстом."},
                        {"role": "user", "content": prompt}])
                except Exception as exc:
                    return _json(self, {"success": False, "error": str(exc)})
                return _json(self, {"success": True, "improved_prompt": improved})
            if path == "/api/agent/code/execute":
                return _json(self, {"ok": False,
                                    "error": "Выполнение кода недоступно в этой сборке"})
            if path == "/api/agent/code/skip":
                return _json(self, {"ok": True})
            if path.startswith("/api/vcs"):
                return _json(self, {"ok": False, "code": "vcs_disabled",
                                    "error": "Свой VCS выключен — включите модуль "
                                             "«Свой VCS» в админке"}, 403)
            _drain_body(self)
            if path.startswith("/api/"):
                return _json(self, {"ok": False, "error": "not found",
                                    "code": "not_found"}, 404)
            self.send_error(404)
        except Exception as exc:
            _json(self, {"error": str(exc)}, 500)

    def do_PUT(self):
        parsed = urllib.parse.urlparse(self.path)
        path = posixpath.normpath(urllib.parse.unquote(parsed.path))
        query = urllib.parse.parse_qs(parsed.query, keep_blank_values=True)
        try:
            if not self._guard_write():
                return
            if path.startswith("/agentai/"):
                return self._agentai_write("PUT", path[len("/agentai"):], query)
            if _agentai_compat_path(path):
                return self._agentai_write("PUT", path, query)
            if path.startswith("/api/fm-ai-tasks/"):
                job_id = urllib.parse.unquote(path[len("/api/fm-ai-tasks/"):].strip("/"))
                if job_id:
                    return _json(self, fm_ai_tasks.update(job_id, _read_json(self)))
                return _json(self, {"ok": False, "error": "not found"}, 404)
            if path.startswith("/api/media/upload/"):
                session_id = path[len("/api/media/upload/"):].strip("/")
                body = _read_body(self)
                return _json(self, media_mod.upload_chunk(session_id, body))
            if path == "/api/notes/ai-tags":
                data = _read_json(self)
                tags = notes.suggest_tags(data.get("text") or "", 6)
                return _json(self, {"ok": True, "tags": tags,
                                    "hint": "" if tags else "Добавьте больше текста"})
            if path.startswith("/api/notes/"):
                try:
                    note_id = int(path.rsplit("/", 1)[1])
                except (TypeError, ValueError):
                    return _json(self, {"error": "not found"}, 404)
                note = notes.update_note(note_id, **{
                    k: v for k, v in _read_json(self).items()
                    if k in ("title", "body", "folder", "tags", "pinned")
                })
                return _json(self, note or {"error": "not found"}, 200 if note else 404)
            if path.startswith("/api/agent/todos/"):
                todo_id = path.rsplit("/", 1)[1]
                return _json(self, agent.todo_update(todo_id, _read_json(self)))
            if path.startswith("/api/agent/sessions/"):
                data = _read_json(self)
                session_id = path.rsplit("/", 1)[1]
                if session_id.endswith(".json"):
                    session_id = session_id[:-5]
                session = agent.save_session(session_id,
                                             data.get("messages", []), data.get("title"))
                return _json(self, session or {"error": "not found"})
            if path.startswith("/api/vcs"):
                return _json(self, {"ok": False, "code": "vcs_disabled",
                                    "error": "Свой VCS выключен — включите модуль "
                                             "«Свой VCS» в админке"}, 403)
        except Exception as exc:
            return _json(self, {"error": str(exc)}, 500)
        _drain_body(self)
        if path.startswith("/api/"):
            return _json(self, {"ok": False, "error": "not found",
                                "code": "not_found"}, 404)
        self.send_error(404)

    def do_PATCH(self):
        parsed = urllib.parse.urlparse(self.path)
        path = posixpath.normpath(urllib.parse.unquote(parsed.path))
        query = urllib.parse.parse_qs(parsed.query, keep_blank_values=True)
        try:
            if not self._guard_write():
                return
            if path.startswith("/agentai/"):
                return self._agentai_write("PATCH", path[len("/agentai"):], query)
            if _agentai_compat_path(path):
                return self._agentai_write("PATCH", path, query)
            if path.startswith("/api/calendar"):
                if self._calendar_patch(path):
                    return
                return _json(self, {"ok": False, "error": "not found"}, 404)
            if path.startswith("/api/userwiki/"):
                tail = path[len("/api/userwiki/"):].strip("/")
                parts = [urllib.parse.unquote(item) for item in tail.split("/") if item]
                if not parts:
                    return _json(self, {"ok": False, "error": "not found"}, 404)
                if len(parts) == 1:
                    data = _read_json(self)
                    return _json(self, userwiki.update(parts[0], data))
                if len(parts) == 3 and parts[1] == "pages":
                    data = _read_json(self)
                    return _json(self, userwiki.page_save(
                        parts[0], parts[2], data.get("content") or ""))
                return _json(self, {"ok": False, "error": "not found"}, 404)
            if path.startswith("/api/vcs"):
                return _json(self, {"ok": False, "code": "vcs_disabled",
                                    "error": "Свой VCS выключен — включите модуль "
                                             "«Свой VCS» в админке"}, 403)
        except Exception as exc:
            return _json(self, {"error": str(exc)}, 500)
        _drain_body(self)
        if path.startswith("/api/"):
            return _json(self, {"ok": False, "error": "not found",
                                "code": "not_found"}, 404)
        self.send_error(404)

    def do_DELETE(self):
        parsed = urllib.parse.urlparse(self.path)
        path = posixpath.normpath(urllib.parse.unquote(parsed.path))
        query = urllib.parse.parse_qs(parsed.query, keep_blank_values=True)
        try:
            if not self._guard_write():
                return
            if path == "/api/education" or path.startswith("/api/education/"):
                return education_mod.handle_delete(self, path)
            if path.startswith("/agentai/"):
                return self._agentai_write("DELETE", path[len("/agentai"):], query)
            if _agentai_compat_path(path):
                return self._agentai_write("DELETE", path, query)
            if path.startswith("/api/fm-ai-tasks/"):
                job_id = urllib.parse.unquote(path[len("/api/fm-ai-tasks/"):].strip("/"))
                if job_id:
                    return _json(self, fm_ai_tasks.delete(job_id))
                return _json(self, {"ok": False, "error": "not found"}, 404)
            if path.startswith("/api/calendar"):
                if self._calendar_delete(path):
                    return
                return _json(self, {"ok": False, "error": "not found"}, 404)
            if path.startswith("/api/userwiki/"):
                tail = path[len("/api/userwiki/"):].strip("/")
                parts = [urllib.parse.unquote(item) for item in tail.split("/") if item]
                if not parts:
                    return _json(self, {"ok": False, "error": "not found"}, 404)
                if len(parts) == 1:
                    return _json(self, userwiki.delete(parts[0]))
                if len(parts) == 3 and parts[1] == "pages":
                    return _json(self, userwiki.page_delete(parts[0], parts[2]))
                return _json(self, {"ok": False, "error": "not found"}, 404)
            # Удаление хранилища и файлов расширений. Раньше этот блок жил в
            # первом (перекрытом) do_DELETE и никогда не выполнялся.
            if path.startswith("/api/extensions/"):
                tail = path[len("/api/extensions/"):]
                parts = [urllib.parse.unquote(x) for x in tail.split("/") if x != ""]
                name = parts[0] if parts else ""
                rest = parts[1:]
                if rest and rest[0] == "storage" and len(rest) >= 2:
                    return _json(self, ext_mod.storage_delete(name, rest[1]))
                if rest and rest[0] == "files" and len(rest) >= 2 and rest[1] == "delete":
                    data = _read_json(self)
                    return _json(self, ext_mod.delete_file(name, data.get("path", "")))
            if path.startswith("/api/notes/"):
                try:
                    note_id = int(path.rsplit("/", 1)[1])
                except (TypeError, ValueError):
                    return _json(self, {"error": "not found"}, 404)
                notes.delete_note(note_id)
                return _json(self, {"ok": True})
            if path.startswith("/api/agent/sessions/"):
                session_id = path.rsplit("/", 1)[1]
                if session_id == "clear":
                    return _json(self, agent.clear_sessions())
                agent.delete_session(session_id)
                return _json(self, {"ok": True})
            if path.startswith("/api/agent/todos/"):
                return _json(self, agent.todo_delete(path.rsplit("/", 1)[1]))
            if path.startswith("/api/agent/scheduled-tasks/"):
                return _json(self, agent.scheduled_delete(path.rsplit("/", 1)[1]))
            if path.startswith("/api/agent/tools/"):
                return _json(self, agent.tool_delete(path.rsplit("/", 1)[1]))
            if path == "/api/agent/sudo/password":
                return _json(self, agent.sudo_clear())
            if path.startswith("/api/vcs"):
                return _json(self, {"ok": False, "code": "vcs_disabled",
                                    "error": "Свой VCS выключен — включите модуль "
                                             "«Свой VCS» в админке"}, 403)
        except Exception as exc:
            return _json(self, {"error": str(exc)}, 500)
        _drain_body(self)
        if path.startswith("/api/"):
            return _json(self, {"ok": False, "error": "not found",
                                "code": "not_found"}, 404)
        self.send_error(404)

    def _ask_stream(self, query):
        """SSE-ответ для ZIM/заметок: data:{"delta"} … data:{"done":true}.

        kb=1 добавляет в контекст выдачу базы знаний (Qdrant + эмбеддинги).
        Если база знаний недоступна, ответ строится как обычно — падать
        из-за необязательного источника контекста нельзя.
        """
        question = (query.get("question") or query.get("q") or [""])[0]
        article = (query.get("article") or query.get("context") or [""])[0]
        use_kb = (query.get("kb") or ["0"])[0].lower() in ("1", "true", "yes", "on")
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Connection", "close")
        self.send_header("X-Accel-Buffering", "no")
        self.end_headers()

        def emit(payload):
            self.wfile.write(("data: " + json.dumps(payload, ensure_ascii=False) + "\n\n").encode("utf-8"))
            self.wfile.flush()

        kb_context, kb_hits = "", []
        if use_kb and question.strip():
            try:
                kb_context, kb_hits = knowledge.context_for(
                    question, sources=knowledge.selected_sources())
            except Exception:
                kb_context, kb_hits = "", []
            if kb_hits:
                try:
                    emit({"sources": [{"n": number,
                                       "title": hit.get("title") or "",
                                       "source": hit.get("source") or "",
                                       "label": hit.get("label") or "",
                                       "doc": hit.get("doc") or "",
                                       "scope": hit.get("scope") or "",
                                       "score": round(float(hit.get("score") or 0), 3)}
                                      for number, hit in enumerate(kb_hits, 1)]})
                except (BrokenPipeError, ConnectionResetError):
                    return

        messages = [{"role": "system", "content": ai_bridge.SYSTEM_RU}]
        if kb_context:
            messages.append({"role": "user", "content":
                             "Материалы из базы знаний пользователя. Опирайся на них, "
                             "если они по теме; если ответа там нет — скажи прямо:\n\n"
                             + kb_context[:10000]})
        if article.strip():
            messages.append({"role": "user", "content": "Текст для контекста:\n" + article[:12000]})
        messages.append({"role": "user", "content": question})
        try:
            for chunk in ai_bridge.stream(messages):
                if chunk.get("error"):
                    emit({"error": chunk["error"]})
                elif chunk.get("delta"):
                    emit({"delta": chunk["delta"]})
        except (BrokenPipeError, ConnectionResetError):
            return
        try:
            emit({"done": True})
        except (BrokenPipeError, ConnectionResetError):
            pass

    def _agent_chat_stream(self):
        data = _read_json(self)
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Connection", "close")
        self.end_headers()
        try:
            for chunk in agent.chat_stream_sse(data):
                self.wfile.write(chunk.encode("utf-8"))
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError):
            pass

    def _agent_chat(self):
        data = _read_json(self)
        messages = data.get("messages") or []
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Connection", "close")
        self.end_headers()
        try:
            for chunk in agent.chat_stream(
                messages,
                temperature=float(data.get("temperature", 0.7)),
                max_tokens=int(data.get("max_tokens", 2048)),
            ):
                self.wfile.write(chunk.encode("utf-8"))
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError):
            pass
        try:
            self.wfile.write(b"data: [DONE]\n\n")
            self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError):
            pass


# ── P4-3: отдельный origin для страниц расширений ───────────────────────
# Интерфейс расширения не должен быть same-origin с API оболочки: иначе его
# JS может вызвать /api/files/delete или /api/power. Второй сервер отдаёт
# только файлы расширения, /assets, /static, /vendor и мост /bridge/<id>/<op>,
# где токен привязан к id и permissions манифеста.
EXT_CSP = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
           "img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob:; "
           "connect-src 'self'; object-src 'none'; base-uri 'none'; "
           "form-action 'none'; frame-ancestors 'none'")


class ExtensionHandler(BaseHTTPRequestHandler):
    server_version = "InfinityExt/0.1"
    # P1: тот же keep-alive, что и у основной оболочки. Мост расширений
    # принимает только JSON-запросы, поэтому тело всегда с Content-Length.
    protocol_version = "HTTP/1.1"
    # A10: keep-alive не должен висеть 30 с; SSE пишет сам, ему read-timeout
    # не мешает. 10 с — компромисс для обычных запросов.
    timeout = 10

    def log_message(self, fmt, *args):
        pass

    def handle_one_request(self):
        self._body_consumed = False
        super().handle_one_request()
        if self.close_connection:
            return
        if getattr(self, "_body_consumed", False):
            return
        if (self.headers.get("Transfer-Encoding") or "").strip():
            self.close_connection = True
            return
        _drain_body(self)

    # ---- helpers ----
    def _cookie(self, name):
        raw = self.headers.get("Cookie") or ""
        for part in raw.split(";"):
            key, _, value = part.strip().partition("=")
            if key == name:
                return value
        return ""

    def _origin_ok(self):
        """Мост принимает только запросы со страницы того же origin.

        Sec-Fetch-Site выставляет сам браузер; если его нет (старый WebKit),
        проверяем Origin, затем Referer. Referrer-Policy ниже — same-origin,
        иначе браузер не пришлёт Referer и мост отклонит свой же запрос.
        """
        site = (self.headers.get("Sec-Fetch-Site") or "").lower()
        if site:
            return site in ("same-origin", "none")
        origin = self.headers.get("Origin") or ""
        if origin:
            return origin == ext_mod.EXT_ORIGIN
        referer = self.headers.get("Referer") or ""
        return referer.startswith(ext_mod.EXT_ORIGIN + "/")

    def _send(self, data, ctype, status=200, cookie=None):
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Security-Policy", EXT_CSP)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "same-origin")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("X-Frame-Options", "DENY")
        if cookie:
            self.send_header("Set-Cookie", cookie)
        self.end_headers()
        self.wfile.write(data)

    def _file(self, target, cookie=None):
        try:
            data = target.read_bytes()
        except OSError:
            return self._json({"ok": False, "error": "not found"}, 404)
        ctype = (CONTENT_TYPES.get(target.suffix.lower())
                 or mimetypes.guess_type(str(target))[0]
                 or "application/octet-stream")
        self._send(data, ctype, 200, cookie)

    def _json(self, payload, status=200):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self._send(body, "application/json; charset=utf-8", status)

    def _bridge(self, ext_id, op, rest, query):
        if not self._origin_ok() and op != "manifest":
            return self._json({"ok": False, "code": "bad_origin",
                               "error": "чужой Origin"}, 403)
        token = self._cookie("infinity_ext_token_%s" % ext_id)
        auth = ext_mod.bridge_authorize(ext_id, op, token)
        if not auth.get("ok"):
            return self._json({"ok": False, "code": auth.get("code"),
                               "error": auth.get("error")},
                              auth.get("status", 403))
        method = self.command
        try:
            if op == "manifest":
                return self._json({"ok": True, "extension": auth["manifest"],
                                   "permissions": auth["permissions"]})
            if op == "storage":
                if method == "GET":
                    return self._json(ext_mod.storage_get(ext_id) or {})
                if method == "DELETE":
                    return self._json(ext_mod.storage_delete(
                        ext_id, rest[0] if rest else ""))
                data = _read_json(self)
                if data.get("clear"):
                    path_file = ext_mod.ASSET_DIR / ext_id / "storage.json"
                    try:
                        path_file.unlink()
                    except OSError:
                        pass
                    return self._json({"ok": True})
                return self._json(ext_mod.storage_set(
                    ext_id, data.get("key", ""), data.get("value")))
            if op == "config":
                if method == "GET":
                    return self._json(ext_mod.get_config(ext_id) or {})
                return self._json(ext_mod.set_config(ext_id, _read_json(self)))
            if op == "log":
                text = _read_json(self).get("text", "")
                ext_mod._log(ext_id, text)
                return self._json({"ok": True})
            if op == "call":
                data = _read_json(self)
                return self._json(ext_mod.run_python(
                    ext_id, data.get("method") or "run",
                    data.get("payload") or {}))
            if op == "notify":
                data = _read_json(self)
                item = notifications.push(
                    data.get("title") or "Расширение", data.get("body") or "",
                    app=ext_id, level=data.get("level") or "info")
                return self._json({"ok": True, "notification": item})
            if op == "open":
                data = _read_json(self)
                app_id = str(data.get("app") or "")
                if not app_id:
                    return self._json({"ok": False, "error": "не указано приложение"}, 400)
                if OPEN_CALLBACK is None:
                    return self._json({"ok": False, "error": "оболочка не готова"}, 503)
                return self._json({"ok": bool(OPEN_CALLBACK(app_id))})
            if op == "settings":
                if method == "GET":
                    return self._json(core.load_config())
                return self._json({"ok": True,
                                   "config": core.save_config(_read_json(self))})
            if op == "system":
                # Только чтение: метрики из /proc и системные статусы.
                # Страница расширения живёт на отдельном origin и не может
                # сама обратиться к /api/system/* или /api/widgets/system.
                data = widgets_mod.metrics()
                data["display"] = system.display_status()
                data["power"] = system.power_status()
                return self._json(data)
            if op == "ask":
                data = _read_json(self)
                answer = ai_bridge.ask(str(data.get("question") or ""),
                                       str(data.get("context") or ""))
                return self._json({"ok": True, "answer": answer})
        except Exception as exc:  # недоверенный код не должен ронять сервер
            return self._json({"ok": False, "error": str(exc)}, 500)
        return self._json({"ok": False, "error": "not found"}, 404)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = posixpath.normpath(urllib.parse.unquote(parsed.path))
        query = urllib.parse.parse_qs(parsed.query, keep_blank_values=True)
        if path in ("/health", "/healthz"):
            return self._json({"ok": True, "service": "infinity-ext",
                               "origin": ext_mod.EXT_ORIGIN})
        if path == "/":
            return self._json({"ok": True, "service": "infinity-ext"})
        if path == "/favicon.ico":
            self.send_response(204)
            self.end_headers()
            return
        if path.startswith("/ext/"):
            tail = path[len("/ext/"):]
            ext_id, _, rel = tail.partition("/")
            ext_id = urllib.parse.unquote(ext_id)
            if not ext_id:
                return self._json({"ok": False, "error": "not found"}, 404)
            manifest = ext_mod._manifest(ext_id)
            if not manifest:
                return self._json({"ok": False, "error": "not found"}, 404)
            rel = rel.strip("/") or (manifest.get("entry") or {}).get("ui") or "index.html"
            try:
                target = ext_mod._safe_join(ext_mod.EXT_ROOT / ext_id, rel)
            except (ValueError, OSError):
                return self._json({"ok": False, "error": "not found"}, 404)
            cookie = None
            if target.suffix.lower() == ".html":
                token = ext_mod.ext_token(ext_id)
                cookie = ("infinity_ext_token_%s=%s; HttpOnly; SameSite=Strict; Path=/"
                          % (ext_id, token))
            return self._file(target, cookie)
        if path.startswith(("/assets/", "/static/", "/vendor/")):
            rel = path.lstrip("/")
            root = core.SHELL_DIR.resolve()
            try:
                target = (root / rel).resolve()
            except OSError:
                target = root
            if root not in target.parents and target != root:
                return self._json({"ok": False, "error": "not found"}, 404)
            if not target.is_file():
                return self._json({"ok": False, "error": "not found"}, 404)
            return self._file(target)
        if path.startswith("/bridge/"):
            tail = path[len("/bridge/"):]
            ext_id, _, rest = tail.partition("/")
            parts = [x for x in rest.split("/") if x]
            op = parts[0] if parts else ""
            return self._bridge(urllib.parse.unquote(ext_id), op,
                                [urllib.parse.unquote(x) for x in parts[1:]], query)
        return self._json({"ok": False, "error": "not found"}, 404)

    def do_POST(self):
        return self.do_GET()

    def do_DELETE(self):
        return self.do_GET()


# ── Напоминания календаря ─────────────────────────────────────────────────
# Календарь — отдельная страница: пока её окно закрыто, никакой JS не тикает.
# Напоминания поэтому планирует сама оболочка: раз в 20 секунд проверяем
# события на сегодня и отправляем системное уведомление в назначенную минуту.
# Состояние (что уже отправлено) лежит в core.DATA_DIR, чтобы перезапуск
# оболочки не приводил к повторной рассылке.

_REMINDER_STATE = "calendar-reminders.json"
_REMINDER_GRACE = 15 * 60  # секунд: «догоняем» событие после старта сеанса
_REMINDER_KEEP = 30 * 24 * 3600
_REMINDER_LOCK = threading.Lock()
_REMINDER_STARTED = False

_REMINDER_LABELS = {
    "tasks": "Задача",
    "reminders": "Напоминание",
    "shopping": "Покупка",
    "notes": "Заметка",
}


def _reminder_path():
    return core.DATA_DIR / _REMINDER_STATE


def _reminder_load():
    try:
        with open(_reminder_path(), "r", encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, ValueError):
        return {}
    if not isinstance(data, dict):
        return {}
    return {str(k): float(v) for k, v in data.items()
            if isinstance(v, (int, float))}


def _reminder_save(state):
    path = _reminder_path()
    try:
        os.makedirs(os.path.dirname(str(path)), exist_ok=True)
        tmp = str(path) + ".tmp"
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump(state, fh, ensure_ascii=False, separators=(",", ":"))
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp, str(path))
    except OSError:
        pass


def calendar_reminder_tick(now=None):
    """Одна проверка напоминаний. Возвращает число отправленных уведомлений."""
    if now is None:
        now = datetime.datetime.now()
    today = now.date()
    try:
        events = calendar_mod.list_events(
            calendar_mod.PROFILE, today.isoformat(), today.isoformat())
    except Exception:
        return 0
    with _REMINDER_LOCK:
        state = _reminder_load()
        sent = 0
        for ev in events:
            if ev.get("done"):
                continue
            time_raw = str(ev.get("time") or "").strip()
            if not re.match(r"^([01]\d|2[0-3]):[0-5]\d$", time_raw):
                continue  # событие на весь день не будильник
            key = str(ev.get("occurrence_key") or ev.get("id") or "")
            if not key or key in state:
                continue
            try:
                hour, minute = (int(x) for x in time_raw.split(":"))
                due = datetime.datetime.combine(
                    today, datetime.time(hour, minute))
            except ValueError:
                continue
            if now < due:
                continue
            state[key] = due.timestamp()
            # Старше окна догона — не будим пользователя задним числом.
            if (now - due).total_seconds() > _REMINDER_GRACE:
                continue
            title = str(ev.get("title") or "").strip() or "Событие"
            label = _REMINDER_LABELS.get(str(ev.get("type") or ""), "Событие")
            body = "%s, %s" % (label, time_raw)
            desc = str(ev.get("description") or "").strip()
            if desc:
                body += " · " + desc
            try:
                notifications.push(title, body, app="calendar",
                                   level="warning",
                                   icon="x-office-calendar",
                                   action={"app": "calendar", "params": ""})
                sent += 1
            except Exception:
                pass
        # Чистим старые отметки, чтобы файл не рос бесконечно.
        keep_after = now.timestamp() - _REMINDER_KEEP
        state = {k: v for k, v in state.items() if v >= keep_after}
        _reminder_save(state)
    return sent


def _calendar_reminder_loop():
    while True:
        try:
            calendar_reminder_tick()
        except Exception:
            pass
        time.sleep(20)


def start_calendar_reminders():
    """Идемпотентно поднять фоновый планировщик напоминаний."""
    global _REMINDER_STARTED
    if _REMINDER_STARTED:
        return False
    _REMINDER_STARTED = True
    threading.Thread(target=_calendar_reminder_loop, daemon=True,
                     name="infinity-calendar-reminders").start()
    return True


def serve_in_thread():
    # H1: bind не должен ронять сеанс. Если порт занят (второй экземпляр
    # оболочки или зависший прошлый процесс), возвращаем None — вызывающий код
    # пишет строку в лог и продолжает: окна всё равно появятся, а страницы
    # покажут понятную ошибку вместо чёрного экрана с курсором.
    # Кастомизация должна существовать до первого запроса /custom/*.css:
    # недостающие файлы создаются с примерами и комментариями.
    try:
        custom_mod.ensure()
    except Exception:
        pass
    # Domicile runs this server directly, not through the old GTK shell's
    # start_backend(), so page-owned helpers left by a crashed/restarted
    # backend were never reaped.  Match ui.py's startup cleanup.
    for module in (apps_store, zim_mod, agent, media_mod, fractique):
        try:
            module.cleanup_orphans()
        except Exception:
            pass
    try:
        # G6: optional socket activation. systemd передаёт уже слушающий fd;
        # по умолчанию флаг выключен и поведение прежнее.
        activated = None
        try:
            flag = bool(core.load_config().get("api_socket_activation"))
        except Exception:
            flag = False
        if (flag and os.environ.get("LISTEN_FDS") == "1"
                and os.environ.get("LISTEN_PID") == str(os.getpid())):
            try:
                activated = socket.fromfd(3, socket.AF_INET, socket.SOCK_STREAM)
            except OSError:
                activated = None
        if activated is not None:
            server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler,
                                         bind_and_activate=False)
            try:
                server.socket.close()
            except OSError:
                pass
            server.socket = activated
            server.server_address = activated.getsockname()
        else:
            server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    except OSError as exc:
        print("infinityos-shell: cannot bind 127.0.0.1:%d: %s" % (PORT, exc),
              file=sys.stderr, flush=True)
        return None
    server.daemon_threads = True
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    # P4-3: изолированный origin расширений. Если порт занят (второй экземпляр
    # оболочки), не роняем сеанс — расширения просто откроются на основном
    # origin, где их API-вызовы всё равно требуют session-cookie.
    ext_server = None
    try:
        ext_server = ThreadingHTTPServer(("127.0.0.1", ext_mod.EXT_PORT),
                                         ExtensionHandler)
        ext_server.daemon_threads = True
        threading.Thread(target=ext_server.serve_forever, daemon=True,
                         name="infinity-ext").start()
    except OSError:
        ext_server = None
    server.ext_server = ext_server
    # Напоминания календаря работают независимо от открытых окон.
    start_calendar_reminders()
    # Docker UI: если пользователь включил автостарт демона, поднимаем его
    # после запуска API. Podman демона не требует и сразу считается готовым.
    try:
        from . import docker as docker_mod
        threading.Thread(target=docker_mod.autostart, daemon=True,
                         name="docker-autostart").start()
    except Exception:
        pass
    return server


def main():
    """Run the InfinityOS API without the legacy GTK shell.

    Domicile only draws the shell; every native app talks to this process on
    127.0.0.1:8787.  Keeping it separate means snapshots, the store, notes,
    security and media have one backend on real hardware and in a VM.
    """
    try:
        core.ensure_dirs()
    except Exception:
        pass
    server = serve_in_thread()
    if server is None:
        return 1
    try:
        knowledge.start_lifecycle()
    except Exception:  # noqa: BLE001 - knowledge is optional
        pass
    try:
        sharing.start_if_enabled()
    except Exception:  # noqa: BLE001 - sharing is optional
        pass
    try:
        while True:
            time.sleep(3600)
    except KeyboardInterrupt:
        return 0


if __name__ == "__main__":
    sys.exit(main())
