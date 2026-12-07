"""Система расширений Infinity OS.

Расширение — обычная папка в ~/.local/share/infinityos/extensions/<id>
с манифестом extension.json. Внутри могут быть HTML/CSS/JS (интерфейс
расширения) и Python (обработчики вызовов и фоновые сценарии). Интерфейс
открывается как отдельное окно ОС и получает доступ к API Infinity через
/assets/extension-api.js. Python-часть запускается в отдельном процессе
и общается с оболочкой через JSON-запросы.
"""
import base64
import html as _html
import hashlib
import io
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import zipfile
from html.parser import HTMLParser
from pathlib import Path

DATA_DIR = Path(os.environ.get("INFINITY_DATA_DIR",
                               os.path.expanduser("~/.local/share/infinityos")))
EXT_ROOT = Path(os.environ.get("INFINITY_EXTENSIONS_DIR", str(DATA_DIR / "extensions")))
STATE_PATH = DATA_DIR / "extensions_state.json"
ASSET_DIR = DATA_DIR / "extension-data"
SDK_DIR = EXT_ROOT / ".sdk"
PORT = int(os.environ.get("INFINITY_PORT", "8787"))
API_URL = "http://127.0.0.1:%d" % PORT

# P4-3: отдельный origin для интерфейса расширений. Расширение не должно
# делиться origin с API оболочки, иначе его JS может вызвать /api/files/delete
# или /api/power. Порт +1 к основному; общение — только через /bridge.
EXT_PORT = int(os.environ.get("INFINITY_EXT_PORT", str(PORT + 1)))
EXT_ORIGIN = "http://127.0.0.1:%d" % EXT_PORT

# P4-2: агент и импорт пишут в staging, публикация — атомарный rename.
STAGING_ROOT = EXT_ROOT / ".staging"
BACKUP_ROOT = EXT_ROOT / ".backup"

# P4-6: формат подписи зафиксирован сейчас, проверка — когда есть minisign.
KEYS_DIR = Path(os.environ.get("INFINITY_KEYS_DIR",
                               "/usr/share/infinityos/keys"))
REVOKED_PATH = DATA_DIR / "extensions_revoked.json"
SIDELOAD = os.environ.get("INFINITY_EXT_SIDELOAD", "1") == "1"

MAX_PACK = 64 * 1024 * 1024
MAX_FILE = 4 * 1024 * 1024
LANGUAGES = ("html", "css", "js", "python")
PERMISSIONS = {
    "storage": "Личное хранилище расширения",
    "notifications": "Показ уведомлений",
    "apps": "Запуск приложений и окон",
    "settings": "Чтение и запись настроек ОС",
    "files": "Доступ к файлам пользователя",
    "network": "Сетевые запросы",
    "ai": "Обращения к локальному AI",
    # SYS-1: системные данные только на чтение (CPU, память, диск, сеть,
    # батарея, загрузка). Запись сюда не входит: для неё есть settings.
    "system": "Чтение системных метрик (CPU, память, диск, сеть)",
    # UI-1: вклад в дизайн оболочки. Токены и кнопки дока безопасны и
    # проверяются по белому списку; сырой CSS включается только вместе с
    # этим разрешением и считается «опасным режимом».
    "ui": "Настройка дизайна оболочки (токены, кнопки дока)",
    "ui.raw-css": "Сырой CSS поверх оболочки (опасный режим)",
    # UI-2: правка существующих элементов оболочки и вставка новых.
    # HTML проходит санитайзер, селекторы — белый список символов, поэтому
    # расширение не может исполнить скрипт или выйти за пределы страницы.
    "ui.dom": "Правка и создание элементов интерфейса (DOM)",
}
_ID_RE = re.compile(r"^[a-z0-9][a-z0-9._-]{1,63}$")
_LOCK = threading.RLock()

# P4-1: контракт манифеста. api_version — версия API расширений, которую
# понимает оболочка. Расширение с большей версией не валидируем как рабочее:
# оно может ожидать полей, которых здесь ещё нет.
API_VERSION = 1
SEMVER_RE = re.compile(r"^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$")
SETTING_TYPES = ("text", "number", "bool", "select", "color", "password")
MAX_SCAN_BYTES = 256 * 1024

# P4-4: статический скан. Это не песочница, а раннее предупреждение:
# установка расширения с eval/exec — осознанное решение пользователя.
_JS_PATTERNS = (
    (re.compile(r"\beval\s*\("), "eval()"),
    (re.compile(r"\bnew\s+Function\s*\("), "new Function()"),
    (re.compile(r"\bdocument\.write\s*\("), "document.write()"),
    (re.compile(r"\bwindow\.open\s*\("), "window.open()"),
)
_PY_PATTERNS = (
    (re.compile(r"\bos\.system\s*\("), "os.system()"),
    (re.compile(r"\bshell\s*=\s*True"), "subprocess(shell=True)"),
    (re.compile(r"\bpickle\.loads?\s*\("), "pickle"),
    (re.compile(r"\b__import__\s*\("), "__import__()"),
    (re.compile(r"(?<![.\w])(exec|eval)\s*\("), "exec()/eval()"),
    (re.compile(r"\bsocket\.socket\s*\("), "socket.socket()"),
)
# P4-4: inline-скрипты и внешние загрузки запрещены CSP и валидатором.
_HTML_PATTERNS = (
    (re.compile(r"<script(?![^>]*\bsrc\s*=)[^>]*>\s*[^<\s]", re.I), "inline <script>"),
    (re.compile(r"\bsrc\s*=\s*[\"']https?://", re.I), "внешний script/img src"),
)
_JS_PATTERNS = _JS_PATTERNS + (
    (re.compile(r"\b(?:fetch|XMLHttpRequest|WebSocket|EventSource)\s*\(\s*[\"'](?:https?|wss?)://", re.I),
     "запрос на внешний URL"),
    (re.compile(r"\bnew\s+WebSocket\s*\(\s*[\"'](?:ws|wss)://", re.I), "внешний WebSocket"),
)

_INDEX = 0
_TRANSLIT = {
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e", "ё": "e",
    "ж": "zh", "з": "z", "и": "i", "й": "y", "к": "k", "л": "l", "м": "m",
    "н": "n", "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "у": "u",
    "ф": "f", "х": "h", "ц": "c", "ч": "ch", "ш": "sh", "щ": "sch", "ъ": "",
    "ы": "y", "ь": "", "э": "e", "ю": "yu", "я": "ya",
}


# ── служебные пути ──────────────────────────────────────────────────────
def _slug(text):
    text = (text or "").strip().lower()
    out = []
    for ch in text:
        if ch in _TRANSLIT:
            out.append(_TRANSLIT[ch])
        elif ch.isalnum() and ord(ch) < 128:
            out.append(ch)
        else:
            out.append("-")
    slug = re.sub(r"[^a-z0-9]+", "-", "".join(out)).strip("-")
    if not slug:
        slug = "extension"
    if len(slug) > 60:
        slug = slug[:60].rstrip("-")
    if not _ID_RE.match(slug):
        slug = "ext-" + slug
    return slug


def _ensure():
    EXT_ROOT.mkdir(parents=True, exist_ok=True)
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    ASSET_DIR.mkdir(parents=True, exist_ok=True)
    SDK_DIR.mkdir(parents=True, exist_ok=True)
    sdk = SDK_DIR / "infinity_ext.py"
    if not sdk.is_file():
        sdk.write_text(_SDK_PY, encoding="utf-8")


def _safe_join(base, rel):
    base = Path(base).resolve()
    rel = (rel or "").replace("\\", "/").strip("/")
    parts = [p for p in rel.split("/") if p not in ("", ".", "..")]
    target = (base.joinpath(*parts) if parts else base).resolve()
    if target != base and base not in target.parents:
        raise ValueError("путь вне расширения")
    return target


def _read_json(path, default):
    try:
        with open(path, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        return data
    except (OSError, ValueError):
        return default


def _write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


# ── состояние ───────────────────────────────────────────────────────────
def _state():
    if not STATE_PATH.is_file():
        return {}
    data = _read_json(STATE_PATH, {})
    return data if isinstance(data, dict) else {}


def _save_state(state):
    _write_json(STATE_PATH, state)


def _is_enabled(name):
    row = _state().get(name)
    if isinstance(row, dict):
        return bool(row.get("enabled", True))
    return True


def set_enabled(name, enabled):
    with _LOCK:
        _ensure()
        if not (EXT_ROOT / name).is_dir():
            return {"ok": False, "error": "расширение не найдено"}
        state = _state()
        row = state.get(name) if isinstance(state.get(name), dict) else {}
        row["enabled"] = bool(enabled)
        row["updated"] = time.time()
        state[name] = row
        _save_state(state)
        _log(name, "Включено" if enabled else "Отключено")
        return {"ok": True, "enabled": bool(enabled)}


def _bump(name, **values):
    """Обновляет счётчики активности расширения в состоянии."""
    with _LOCK:
        state = _state()
        row = state.get(name) if isinstance(state.get(name), dict) else {}
        for key, value in values.items():
            if key == "last_run":
                row[key] = float(value)
            else:
                try:
                    row[key] = int(row.get(key) or 0) + int(value)
                except (TypeError, ValueError):
                    pass
        state[name] = row
        _save_state(state)


# ── манифест ────────────────────────────────────────────────────────────
def _defaults(ext_id):
    return {
        "id": ext_id,
        "name": ext_id,
        "version": "1.0.0",
        "api_version": API_VERSION,
        "min_shell": "1.0.0",
        "description": "",
        "author": "",
        "icon": "sparkles",
        "languages": ["html"],
        "permissions": ["storage", "notifications"],
        "entry": {"ui": "index.html", "python": ""},
        "settings": [],
        # UI-1: декларативный вклад в дизайн оболочки. Пустой объект —
        # расширение ничего не меняет.
        "ui": {},
        "created": time.time(),
    }


def manifest_schema():
    """JSON Schema манифеста extension.json (P4-1).

    Схема — публичный контракт: по ней сторонний автор расширения может
    проверить файл до установки, а `validate_extension()` использует те же
    правила в рантайме.
    """
    return {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "title": "Infinity OS extension manifest",
        "type": "object",
        "required": ["id", "name", "version", "api_version", "entry"],
        "additionalProperties": True,
        "properties": {
            "id": {"type": "string",
                   "pattern": "^[a-z0-9][a-z0-9._-]{1,63}$",
                   "description": "Совпадает с именем папки расширения"},
            "name": {"type": "string", "minLength": 1, "maxLength": 120},
            "version": {"type": "string",
                        "pattern": "^\\d+\\.\\d+\\.\\d+([-+][0-9A-Za-z.-]+)?$"},
            "api_version": {"type": "integer", "minimum": 1,
                            "maximum": API_VERSION,
                            "description": "Версия API расширений Infinity OS"},
            "min_shell": {"type": "string",
                          "description": "Минимальная версия оболочки"},
            "description": {"type": "string", "maxLength": 420},
            "author": {"type": "string", "maxLength": 120},
            "icon": {"type": "string", "maxLength": 64},
            "languages": {"type": "array",
                          "items": {"type": "string", "enum": list(LANGUAGES)}},
            "permissions": {"type": "array",
                            "items": {"type": "string",
                                      "enum": list(PERMISSIONS)}},
            "entry": {
                "type": "object",
                "properties": {
                    "ui": {"type": "string"},
                    "python": {"type": "string"},
                },
                "additionalProperties": False,
            },
            "settings": {
                "type": "array",
                "items": {
                    "type": "object",
                    "required": ["key", "type"],
                    "properties": {
                        "key": {"type": "string", "pattern": "^[A-Za-z0-9_.-]{1,64}$"},
                        "label": {"type": "string"},
                        "type": {"type": "string", "enum": list(SETTING_TYPES)},
                        "default": {},
                        "options": {"type": "array"},
                    },
                },
            },
            # UI-1: вклад в дизайн. Токены — CSS-переменные с проверенным
            # значением; dock.items добавляют кнопки, dock.hide убирает
            # встроенные. Сырой CSS допускается только с разрешением
            # ui.raw-css и явно помечается в интерфейсе как опасный.
            "ui": {
                "type": "object",
                "additionalProperties": False,
                "properties": {
                    "tokens": {
                        "type": "object",
                        "description": "CSS-переменные оболочки, например --dock-bg, --dock-radius",
                        "additionalProperties": {"type": "string",
                                                 "maxLength": 120},
                    },
                    "classes": {"type": "array",
                                "items": {"type": "string",
                                          "pattern": "^[a-z][a-z0-9-]{1,40}$"}},
                    "dock": {
                        "type": "object",
                        "additionalProperties": False,
                        "properties": {
                            "hide": {"type": "array",
                                     "items": {"type": "string"}},
                            "items": {
                                "type": "array",
                                "items": {
                                    "type": "object",
                                    "required": ["id", "icon"],
                                    "properties": {
                                        "id": {"type": "string",
                                               "pattern": "^[a-z0-9][a-z0-9._-]{0,63}$"},
                                        "label": {"type": "string", "maxLength": 80},
                                        "icon": {"type": "string", "maxLength": 64},
                                        "slot": {"type": "string",
                                                 "enum": ["apps", "right", "start"]},
                                        "action": {"type": "object"},
                                    },
                                },
                            },
                        },
                    },
                    # Кнопки в меню приложений и в верхней панели. Формат
                    # элемента тот же, что у dock.items; действие ограничено
                    # launch/open/bridge (см. _safe_action).
                    "menu": {
                        "type": "array",
                        "maxItems": 24,
                        "description": "Пункты меню приложений",
                        "items": {
                            "type": "object",
                            "required": ["id", "icon", "action"],
                            "properties": {
                                "id": {"type": "string",
                                       "pattern": "^[a-z0-9][a-z0-9._-]{0,63}$"},
                                "label": {"type": "string", "maxLength": 80},
                                "icon": {"type": "string", "maxLength": 64},
                                "action": {"type": "object"},
                            },
                        },
                    },
                    "panel": {
                        "type": "array",
                        "maxItems": 24,
                        "description": "Кнопки верхней панели (left/center/right)",
                        "items": {
                            "type": "object",
                            "required": ["id", "icon", "action"],
                            "properties": {
                                "id": {"type": "string",
                                       "pattern": "^[a-z0-9][a-z0-9._-]{0,63}$"},
                                "label": {"type": "string", "maxLength": 80},
                                "icon": {"type": "string", "maxLength": 64},
                                "slot": {"type": "string",
                                         "enum": ["left", "center", "right"]},
                                "action": {"type": "object"},
                            },
                        },
                    },
                    "css": {"type": "string", "maxLength": 20000},
                    # UI-2: точечная правка DOM. Требует разрешения ui.dom.
                    # selector — CSS-селектор, op — действие; html проходит
                    # санитайзер на бэкенде (см. _sanitize_dom_html).
                    "dom": {
                        "type": "array",
                        "maxItems": 40,
                        "description": "Правка существующих элементов (replace/insert/remove/text/attrs/html), нужно разрешение ui.dom",
                        "items": {
                            "type": "object",
                            "required": ["selector", "op"],
                            "additionalProperties": False,
                            "properties": {
                                "selector": {"type": "string", "maxLength": 200},
                                "op": {"type": "string",
                                       "enum": ["replace", "insert", "remove",
                                                "text", "attrs", "html"]},
                                "html": {"type": "string", "maxLength": 4000},
                                "text": {"type": "string", "maxLength": 1000},
                                "position": {"type": "string",
                                             "enum": ["beforebegin", "afterbegin",
                                                      "beforeend", "afterend"]},
                                "attrs": {"type": "object"},
                                "all": {"type": "boolean"},
                            },
                        },
                    },
                },
            },
        },
    }


def _manifest(name):
    path = EXT_ROOT / name / "extension.json"
    data = _read_json(path, None)
    if not isinstance(data, dict):
        return None
    base = _defaults(name)
    base.update(data)
    base["id"] = name
    if not isinstance(base.get("languages"), list):
        base["languages"] = [x for x in LANGUAGES if x in str(base.get("languages"))]
    if not isinstance(base.get("entry"), dict):
        base["entry"] = {"ui": "index.html", "python": ""}
    if not isinstance(base.get("settings"), list):
        base["settings"] = []
    return base


def _summary(ext_id, manifest=None):
    manifest = manifest or _manifest(ext_id)
    if not manifest:
        return None
    folder = EXT_ROOT / ext_id
    config = _read_json(ASSET_DIR / ext_id / "config.json", {})
    size = 0
    count = 0
    try:
        for root, dirs, names in os.walk(folder):
            dirs[:] = [d for d in dirs if d != "__pycache__"]
            for item in names:
                count += 1
                try:
                    size += os.path.getsize(os.path.join(root, item))
                except OSError:
                    pass
    except OSError:
        pass
    entry = manifest.get("entry") or {}
    row = _state().get(ext_id)
    row = row if isinstance(row, dict) else {}
    has_data = (ASSET_DIR / ext_id).is_dir()
    return {
        "id": ext_id,
        "name": manifest.get("name") or ext_id,
        "version": manifest.get("version") or "1.0.0",
        "description": manifest.get("description") or "",
        "author": manifest.get("author") or "",
        "icon": manifest.get("icon") or "sparkles",
        "languages": manifest.get("languages") or [],
        "permissions": manifest.get("permissions") or [],
        "settings": manifest.get("settings") or [],
        "entry": entry,
        "ui": manifest.get("ui") if isinstance(manifest.get("ui"), dict) else {},
        "has_design": bool(_ui_block(manifest)),
        "enabled": _is_enabled(ext_id),
        "has_ui": bool(entry.get("ui")),
        "has_python": bool(entry.get("python")),
        "config": config if isinstance(config, dict) else {},
        "files": count,
        "size": size,
        "updated": os.path.getmtime(folder) if folder.exists() else 0,
        "has_data": has_data,
        "stats": {
            "calls": int(row.get("calls") or 0),
            "errors": int(row.get("errors") or 0),
            "opens": int(row.get("opens") or 0),
            "last_run": float(row.get("last_run") or 0),
            "installed_at": float(row.get("installed_at") or 0),
        },
    }


def list_extensions():
    with _LOCK:
        _ensure()
        items = []
        try:
            names = sorted(os.listdir(EXT_ROOT))
        except OSError:
            return []
        for name in names:
            if name.startswith(".") or not (EXT_ROOT / name).is_dir():
                continue
            if not _ID_RE.match(name):
                continue
            row = _summary(name)
            if row:
                items.append(row)
        items.sort(key=lambda x: x["name"].lower())
        return items


# ── UI-1: вклад расширений в дизайн оболочки ────────────────────────────
# Расширение описывает вклад декларативно в extension.json → ui. Мы не
# исполняем его CSS/JS в оболочке без разрешения: токены и кнопки дока
# проверяются по белому списку, сырой CSS — только с ui.raw-css.

_TOKEN_KEY_RE = re.compile(r"^--[a-z0-9][a-z0-9-]{0,48}$")
_TOKEN_VALUE_RE = re.compile(
    r"^(?:"
    r"#[0-9a-fA-F]{3,8}"
    r"|(?:rgb|rgba|hsl|hsla)\(\s*[0-9.%,\s/]+\)"
    r"|-?\d+(?:\.\d+)?(?:px|rem|em|%|vh|vw)?"
    r"|none|transparent|inherit|initial|unset|currentColor"
    r")$")
_UI_DOCK_SLOTS = ("apps", "right", "start")
# Топ-панель (panel.html): свои кнопки можно ставить слева, по центру и
# справа. Меню приложений (menu.html) — отдельный список пунктов.
_UI_PANEL_SLOTS = ("left", "center", "right")
# Какие встроенные элементы дока можно скрыть. Имена совпадают с id кнопок
# в panel.html; произвольные селекторы не принимаются.
_DOCK_HIDE_IDS = (
    "apps", "workspaces", "player", "restore", "widgets", "ai", "tray",
    "wifi", "bell", "vol", "power", "clock",
)
_UI_ACTION_TYPES = ("launch", "open", "bridge")


def _safe_token_value(value):
    text = str(value or "").strip()
    if not text or len(text) > 120:
        return ""
    return text if _TOKEN_VALUE_RE.match(text) else ""


def _safe_action(action):
    """Проверяет действие кнопки дока, не давая исполнить произвольный код."""
    if not isinstance(action, dict):
        return None
    kind = str(action.get("type") or "").strip().lower()
    if kind not in _UI_ACTION_TYPES:
        return None
    if kind in ("launch", "open"):
        app = str(action.get("app") or "").strip()
        if not app or len(app) > 120:
            return None
        return {"type": kind, "app": app}
    payload = action.get("payload")
    if not isinstance(payload, dict):
        return None
    try:
        encoded = json.dumps(payload, ensure_ascii=False)
    except (TypeError, ValueError):
        return None
    if len(encoded) > 4000:
        return None
    return {"type": "bridge", "payload": payload}


# ── UI-2: правка DOM ────────────────────────────────────────────────────
# Расширение может заменить/вставить/удалить элемент, поменять его текст или
# атрибуты. HTML не исполняется: теги и атрибуты проверяются по белому
# списку, script/iframe/object/embed и inline-обработчики вырезаются,
# javascript:-URL не пропускаются. Селектор — только безопасные символы;
# html/body/:root трогать нельзя, иначе расширение ломает всю страницу.
_DOM_OPS = ("replace", "insert", "remove", "text", "attrs", "html")
_DOM_POSITIONS = ("beforebegin", "afterbegin", "beforeend", "afterend")
_DOM_MAX_OPS = 40
_DOM_MAX_HTML = 4000
_DOM_MAX_TEXT = 1000
_DOM_MAX_ATTRS = 24
_DOM_SELECTOR_RE = re.compile(r"^[A-Za-z0-9_\-.#>+~\[\]=\"':()\s,]{1,200}$")
_DOM_ATTR_RE = re.compile(r"^[A-Za-z][A-Za-z0-9:._-]{0,39}$")
_DOM_URL_RE = re.compile(
    r"^(?:https?://|data:image/(?:png|jpe?g|gif|webp|svg\+xml);base64,|/(?!/)|[#.]{1,2}/?)",
    re.I)
_DOM_TAGS = {
    "div", "span", "p", "a", "button", "img", "ul", "ol", "li", "b",
    "strong", "i", "em", "small", "kbd", "code", "pre", "br", "hr",
    "section", "article", "header", "footer", "nav", "label", "input",
    "select", "option", "textarea",
    # SVG-иконки: оболочка рисует их инлайном.
    "svg", "path", "circle", "rect", "line", "polyline", "polygon", "g",
    "title", "use",
}
_DOM_VOID = {"br", "hr", "img", "input"}
_DOM_DROP_CONTENT = {
    "script", "style", "iframe", "object", "embed", "template", "noscript",
    "form", "link", "meta", "base", "frame", "frameset",
}


class _DomSanitizer(HTMLParser):
    """Пересобирает HTML из разрешённых тегов/атрибутов, без скриптов."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out = []
        self.stack = []
        self.skip = 0

    def _attrs(self, attrs):
        clean = []
        for name, value in attrs:
            name = str(name or "").strip().lower()
            if not _DOM_ATTR_RE.match(name) or name.startswith("on"):
                continue
            if name in ("srcdoc", "formaction", "xlink:href", "action",
                        "style"):
                continue
            value = str(value or "")[:240]
            if name in ("href", "src") and not _DOM_URL_RE.match(
                    value.strip()):
                continue
            if "javascript:" in value.lower():
                continue
            clean.append((name, value))
        return clean

    def handle_starttag(self, tag, attrs):
        tag = str(tag or "").lower()
        if tag in _DOM_DROP_CONTENT:
            self.skip += 1
            return
        if self.skip or tag not in _DOM_TAGS:
            return
        rendered = "".join(
            ' %s="%s"' % (name, _html.escape(value, quote=True))
            for name, value in self._attrs(attrs))
        self.out.append("<%s%s%s>" % (
            tag, rendered, " /" if tag in _DOM_VOID else ""))
        if tag not in _DOM_VOID:
            self.stack.append(tag)

    def handle_startendtag(self, tag, attrs):
        tag = str(tag or "").lower()
        self.handle_starttag(tag, attrs)
        if tag in _DOM_DROP_CONTENT:
            self.skip = max(0, self.skip - 1)
        elif tag not in _DOM_VOID and self.stack and self.stack[-1] == tag:
            self.stack.pop()

    def handle_endtag(self, tag):
        tag = str(tag or "").lower()
        if tag in _DOM_DROP_CONTENT:
            if self.skip:
                self.skip -= 1
            return
        if self.skip or tag not in _DOM_TAGS or tag in _DOM_VOID:
            return
        if tag not in self.stack:
            return
        while self.stack:
            top = self.stack.pop()
            self.out.append("</%s>" % top)
            if top == tag:
                break

    def handle_data(self, data):
        if self.skip or not data:
            return
        self.out.append(_html.escape(data, quote=False))


def _safe_selector(value):
    """Проверяет CSS-селектор: без html/body/:root и опасных конструкций."""
    text = str(value or "").strip()
    if not text or not _DOM_SELECTOR_RE.match(text):
        return ""
    if re.match(r"^(?:html|body|head|:root|:scope)\b", text, re.I):
        return ""
    return text


def _sanitize_dom_html(value):
    text = str(value or "")
    if not text or len(text) > _DOM_MAX_HTML:
        return ""
    parser = _DomSanitizer()
    try:
        parser.feed(text)
        parser.close()
    except Exception:
        return ""
    while parser.stack:
        parser.out.append("</%s>" % parser.stack.pop())
    out = "".join(parser.out).strip()
    if not out or len(out) > _DOM_MAX_HTML:
        return ""
    return out


def _dom_attrs(raw):
    if not isinstance(raw, dict):
        return {}
    clean = {}
    for name, value in list(raw.items())[:_DOM_MAX_ATTRS]:
        name = str(name or "").strip().lower()
        if not _DOM_ATTR_RE.match(name) or name.startswith("on"):
            continue
        if name in ("srcdoc", "formaction", "action", "style"):
            continue
        text = str(value if value is not None else "")[:240]
        if name in ("href", "src") and not _DOM_URL_RE.match(text.strip()):
            continue
        if "javascript:" in text.lower():
            continue
        clean[name] = text
    return clean


def _dom_op(raw):
    if not isinstance(raw, dict):
        return None
    selector = _safe_selector(raw.get("selector"))
    kind = str(raw.get("op") or "").strip().lower()
    if not selector or kind not in _DOM_OPS:
        return None
    op = {"selector": selector, "op": kind, "all": raw.get("all") is True}
    if kind in ("replace", "insert", "html"):
        html = _sanitize_dom_html(raw.get("html"))
        if not html:
            return None
        op["html"] = html
    if kind == "insert":
        position = str(raw.get("position") or "beforeend").strip().lower()
        op["position"] = (position if position in _DOM_POSITIONS
                          else "beforeend")
    elif kind == "text":
        op["text"] = str(raw.get("text") or "")[:_DOM_MAX_TEXT]
    elif kind == "attrs":
        attrs = _dom_attrs(raw.get("attrs"))
        if not attrs:
            return None
        op["attrs"] = attrs
    return op


def _dom_ops(ui):
    raw = ui.get("dom")
    if not isinstance(raw, list):
        return []
    ops = []
    for row in raw[:_DOM_MAX_OPS]:
        op = _dom_op(row)
        if op:
            ops.append(op)
    return ops


def _ui_items(raw, default_slot="apps", slots=_UI_DOCK_SLOTS):
    """Нормализует список кнопок (док/панель/меню) из манифеста.

    Кнопка обязана иметь id и icon; действие проверяется по белому списку
    (`launch`/`open`/`bridge`), поэтому расширение не может подсунуть
    произвольный JS. Возвращает только валидные и уникальные элементы.
    """
    items = []
    seen = set()
    if not isinstance(raw, list):
        return items
    for row in raw:
        if not isinstance(row, dict):
            continue
        ident = str(row.get("id") or "").strip()
        icon = str(row.get("icon") or "").strip()[:64]
        if not _ID_RE.match(ident) or not icon or ident in seen:
            continue
        slot = str(row.get("slot") or default_slot).strip().lower()
        if slot not in slots:
            slot = default_slot
        action = _safe_action(row.get("action") or {})
        if not action:
            continue
        seen.add(ident)
        items.append({
            "id": ident,
            "label": str(row.get("label") or "")[:80],
            "icon": icon,
            "slot": slot,
            "action": action,
        })
    return items


def _ui_block(manifest):
    """Нормализует ui-секцию манифеста; None, если вклада нет."""
    ui = manifest.get("ui")
    if not isinstance(ui, dict):
        return None
    tokens = {}
    raw_tokens = ui.get("tokens")
    if isinstance(raw_tokens, dict):
        for key, value in raw_tokens.items():
            key = str(key or "").strip()
            if not _TOKEN_KEY_RE.match(key):
                continue
            clean = _safe_token_value(value)
            if clean:
                tokens[key] = clean
    classes = [str(item) for item in (ui.get("classes") or [])
               if re.match(r"^[a-z][a-z0-9-]{1,40}$", str(item or ""))]
    dock = ui.get("dock") if isinstance(ui.get("dock"), dict) else {}
    hide = [str(item) for item in (dock.get("hide") or [])
            if str(item) in _DOCK_HIDE_IDS]
    dock_items = _ui_items(dock.get("items"), "apps", _UI_DOCK_SLOTS)
    menu_items = _ui_items(ui.get("menu"), "apps", ("apps",))
    panel_items = _ui_items(ui.get("panel"), "right", _UI_PANEL_SLOTS)
    if not (tokens or classes or hide or dock_items or menu_items
            or panel_items or ui.get("css") or _dom_ops(ui)):
        return None
    return {"tokens": tokens, "classes": classes,
            "dock": {"hide": hide, "items": dock_items},
            "menu": menu_items,
            "panel": panel_items,
            "css": str(ui.get("css") or ""),
            "dom": _dom_ops(ui)}


def ui_contributions():
    """Собирает дизайн-вклады включённых расширений для оболочки.

    Порядок детерминирован (по имени расширения), поэтому конфликтующие
    токены решаются предсказуемо: побеждает то, что применилось последним.
    Возвращаем ещё и `sources`, чтобы UI показал, кто что изменил.
    """
    tokens, classes, hide, items, styles, sources, dom = (
        {}, [], [], [], [], [], [])
    menu_items, panel_items = [], []
    raw_css_allowed = False
    seen_items = set()
    seen_menu = set()
    seen_panel = set()
    for row in list_extensions():
        if not row.get("enabled"):
            continue
        manifest = _manifest(row["id"]) or {}
        block = _ui_block(manifest)
        if not block:
            continue
        perms = manifest.get("permissions") or []
        change = {"id": row["id"], "tokens": sorted(block["tokens"]),
                  "dock_items": [item["id"] for item in block["dock"]["items"]],
                  "menu_items": [item["id"] for item in block["menu"]],
                  "panel_items": [item["id"] for item in block["panel"]],
                  "dock_hide": block["dock"]["hide"]}
        tokens.update(block["tokens"])
        for name in block["classes"]:
            if name not in classes:
                classes.append(name)
        for name in block["dock"]["hide"]:
            if name not in hide:
                hide.append(name)
        for item in block["dock"]["items"]:
            if item["id"] in seen_items:
                continue
            seen_items.add(item["id"])
            items.append(item)
        # Меню и топ-панель: те же безопасные действия, что и у дока.
        for item in block["menu"]:
            if item["id"] in seen_menu:
                continue
            seen_menu.add(item["id"])
            menu_items.append(item)
        for item in block["panel"]:
            if item["id"] in seen_panel:
                continue
            seen_panel.add(item["id"])
            panel_items.append(item)
        if block["css"] and "ui.raw-css" in perms:
            raw_css_allowed = True
            styles.append({"id": row["id"], "css": block["css"]})
            change["raw_css"] = True
        # UI-2: DOM-операции применяются только с разрешением ui.dom.
        # Лимит общий на все расширения, чтобы страница не зависла на
        # тысячах вставок.
        if block["dom"] and "ui.dom" in perms:
            applied = 0
            for op in block["dom"]:
                if len(dom) >= 200:
                    break
                item = dict(op)
                item["ext"] = row["id"]
                dom.append(item)
                applied += 1
            if applied:
                change["dom"] = applied
        if isinstance(manifest.get("ui"), dict):
            sources.append(change)
    return {
        "tokens": tokens,
        "classes": classes,
        "dock": {"hide": hide, "items": items},
        "menu": menu_items,
        "panel": panel_items,
        "css": styles,
        "dom": dom,
        "raw_css_allowed": raw_css_allowed,
        "sources": sources,
    }



def get_extension(name):
    _ensure()
    if not _ID_RE.match(str(name or "")):
        return None
    return _summary(name)


def version():
    """Отпечаток каталога расширений — для горячей перезагрузки фронтенда.

    Меняется, когда установлено/удалено расширение или изменён любой файл
    внутри него. UI опрашивает это значение и перерисовывает список без
    перезагрузки страницы.
    """
    _ensure()
    stamp = 0.0
    count = 0
    try:
        names = sorted(os.listdir(EXT_ROOT))
    except OSError:
        return {"version": "0", "count": 0}
    for name in names:
        if name.startswith(".") or not _ID_RE.match(name):
            continue
        folder = EXT_ROOT / name
        if not folder.is_dir():
            continue
        count += 1
        try:
            stamp = max(stamp, folder.stat().st_mtime)
        except OSError:
            continue
        for root, _dirs, files in os.walk(folder):
            for fname in files:
                try:
                    stamp = max(stamp, (Path(root) / fname).stat().st_mtime)
                except OSError:
                    continue
    try:
        stamp = max(stamp, STATE_PATH.stat().st_mtime)
    except OSError:
        pass
    return {"version": "%.3f" % stamp, "count": count}


def extension_apps():
    apps = []
    for item in list_extensions():
        if not item["enabled"] or not item["has_ui"]:
            continue
        apps.append({
            "id": "ext:" + item["id"],
            "name": item["name"],
            "comment": item["description"] or "Расширение Infinity OS",
            "icon": item["icon"] or "sparkles",
            "icon_url": "/api/extensions/%s/icon" % item["id"],
            "extension": True,
            "ext_id": item["id"],
        })
    return apps


def icon_svg(name):
    manifest = _manifest(name) or {}
    letters = (manifest.get("name") or name or "?")[:2].upper()
    hue = (sum(ord(c) for c in name) * 37) % 360
    safe = letters.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
        f'<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">'
        f'<stop offset="0" stop-color="hsl({hue} 72% 60%)"/>'
        f'<stop offset="1" stop-color="hsl({(hue + 46) % 360} 72% 44%)"/>'
        "</linearGradient></defs>"
        '<rect width="64" height="64" rx="15" fill="url(#g)"/>'
        '<text x="32" y="41" font-family="Inter, sans-serif" font-size="24" '
        f'font-weight="700" text-anchor="middle" fill="#fff">{safe}</text></svg>'
    ).encode("utf-8")


# ── создание ────────────────────────────────────────────────────────────
TEMPLATES = [
    {
        "id": "blank",
        "name": "Пустое расширение",
        "description": "Полный каркас HTML + CSS + JS + Python с демо-вызовами API.",
        "icon": "sparkles",
        "languages": ["html", "css", "js", "python"],
    },
    {
        "id": "panel",
        "name": "Панель управления",
        "description": "Карточки со статусами и кнопками действий.",
        "icon": "grid",
        "languages": ["html", "css", "js"],
        "permissions": ["storage", "notifications", "apps"],
    },
    {
        "id": "timer",
        "name": "Таймер и счётчики",
        "description": "Обратный отсчёт с уведомлением и сохранением состояния.",
        "icon": "clock",
        "languages": ["html", "js"],
        "permissions": ["storage", "notifications"],
    },
    {
        "id": "notes",
        "name": "Мини-заметки",
        "description": "Быстрый список задач с локальным хранилищем.",
        "icon": "note",
        "languages": ["html", "css", "js"],
        "permissions": ["storage"],
    },
    {
        "id": "ai",
        "name": "AI-инструмент",
        "description": "Запросы к локальному llama.cpp из собственного окна.",
        "icon": "robot",
        "languages": ["html", "css", "js"],
        "permissions": ["ai", "storage", "notifications"],
    },
]


def templates():
    return [dict(item) for item in TEMPLATES]


def _template_files(template, manifest, languages):
    name = manifest.get("name") or manifest.get("id")
    files = {}
    if template == "timer":
        files["index.html"] = """<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><title>%s</title>
<link rel="stylesheet" href="/assets/fonts.css"><link rel="stylesheet" href="/assets/theme.css">
<style>body{display:grid;place-items:center;height:100vh;margin:0;font-family:'Inter',sans-serif}
.card{background:var(--bg2);border:1px solid var(--border);border-radius:18px;padding:26px 34px;text-align:center}
.time{font-size:64px;font-weight:800;letter-spacing:-2px;color:var(--accent);font-variant-numeric:tabular-nums}
button{padding:10px 16px;margin:6px 4px;border-radius:10px;border:1px solid var(--border);background:var(--bg3);color:var(--text);cursor:pointer;font-weight:600}
button.primary{background:var(--accent);border-color:var(--accent);color:#fff}</style></head>
<body><div class="card"><div class="time" id="t">00:00</div>
<p style="color:var(--text3)">Обратный отсчёт</p>
<div><button id="start" class="primary">Старт</button><button id="reset">Сброс</button></div></div>
<script src="/assets/extension-api.js" data-ext="%s"></script><script src="app.js"></script></body></html>
""" % (name, manifest.get("id"))
        files["app.js"] = """(function(){
  let left = 300, timer = null;
  const out = document.getElementById('t');
  const paint = () => out.textContent = String(Math.floor(left/60)).padStart(2,'0') + ':' + String(left%%60).padStart(2,'0');
  function tick(){ if(left<=0){clearInterval(timer);timer=null;infinity.notify('%s','Время вышло!','success');return;} left--; paint(); infinity.storage.set('left', left);} 
  document.getElementById('start').onclick = () => { if(!timer){timer=setInterval(tick,1000);}
    else {clearInterval(timer);timer=null;} };
  document.getElementById('reset').onclick = () => { clearInterval(timer);timer=null;left=300;paint(); };
  infinity.storage.get('left').then(v=>{ if(typeof v==='number'&&v>0){left=v;paint();} });
  paint();
})();
""" % (name,)
        return files
    if template == "notes":
        files["index.html"] = """<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><title>%s</title>
<link rel="stylesheet" href="/assets/fonts.css"><link rel="stylesheet" href="/assets/theme.css">
<style>body{margin:0;padding:24px;font-family:'Inter',sans-serif;background:var(--bg);color:var(--text)}
.wrap{max-width:640px;margin:0 auto}h1{font-size:20px}
.row{display:flex;gap:8px;margin-bottom:12px}input{flex:1;padding:10px 12px;border-radius:10px;border:1px solid var(--border);background:var(--bg3);color:var(--text)}
button{padding:10px 14px;border-radius:10px;border:1px solid var(--accent);background:var(--accent);color:#fff;font-weight:600;cursor:pointer}
ul{list-style:none;padding:0;display:flex;flex-direction:column;gap:8px}
li{display:flex;align-items:center;gap:10px;padding:11px 14px;border:1px solid var(--border);border-radius:12px;background:var(--bg2)}
li span{flex:1}li.done span{opacity:.45;text-decoration:line-through}
li button{background:transparent;border-color:var(--border);color:var(--text3);padding:4px 8px}</style></head>
<body><div class="wrap"><h1>Мини-заметки</h1>
<div class="row"><input id="text" placeholder="Что нужно сделать?"><button id="add">Добавить</button></div>
<ul id="list"></ul></div>
<script src="/assets/extension-api.js" data-ext="%s"></script><script src="app.js"></script></body></html>
""" % (name, manifest.get("id"))
        files["app.js"] = """(function(){
  let items = [];
  const list = document.getElementById('list');
  const paint = () => {
    list.innerHTML = items.map((it,i)=>`<li class="${it.done?'done':''}"><span>${it.text.replace(/[<>&]/g,'')}</span>
      <button data-done="${i}">✓</button><button data-del="${i}">✕</button></li>`).join('');
    list.querySelectorAll('[data-done]').forEach(b=>b.onclick=()=>{items[b.dataset.done].done=!items[b.dataset.done].done;save();});
    list.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>{items.splice(Number(b.dataset.del),1);save();});
  };
  const save = () => { paint(); infinity.storage.set('items', items); };
  document.getElementById('add').onclick = () => {
    const el = document.getElementById('text');
    if(!el.value.trim())return; items.push({text:el.value.trim(),done:false}); el.value=''; save();
  };
  infinity.storage.get('items').then(v=>{ if(Array.isArray(v)){items=v;paint();} });
})();
"""
        return files
    return files

def create_extension(data):
    with _LOCK:
        _ensure()
        data = data or {}
        name = str(data.get("name") or "").strip()
        if not name:
            return {"ok": False, "error": "укажите название расширения"}
        ext_id = _slug(data.get("id") or name)
        if (EXT_ROOT / ext_id).exists():
            return {"ok": False, "error": "расширение с таким идентификатором уже существует"}
        # P4-2: всё, что создаёт агент/UI, пишется в staging и публикуется
        # атомарно только после успешной валидации.
        folder = staging_dir(ext_id)
        if folder.exists():
            shutil.rmtree(folder, ignore_errors=True)
        languages = [x for x in (data.get("languages") or []) if x in LANGUAGES]
        if not languages:
            languages = ["html"]
        template = str(data.get("template") or "blank")
        preset = next((t for t in TEMPLATES if t["id"] == template), None) or {}
        if not data.get("icon") and preset.get("icon"):
            data["icon"] = preset["icon"]
        permissions = [x for x in (data.get("permissions") or preset.get("permissions")
                                   or ["storage", "notifications"])
                       if x in PERMISSIONS]
        settings = data.get("settings") if isinstance(data.get("settings"), list) else []
        manifest = _defaults(ext_id)
        manifest.update({
            "name": name,
            "version": str(data.get("version") or "1.0.0"),
            "description": str(data.get("description") or ""),
            "author": str(data.get("author") or ""),
            "icon": str(data.get("icon") or "sparkles"),
            "languages": languages,
            "permissions": permissions,
            "settings": settings,
            "entry": {"ui": "index.html" if "html" in languages else "",
                      "python": "main.py" if "python" in languages else ""},
            "created": time.time(),
        })
        folder.mkdir(parents=True, exist_ok=True)
        _write_json(folder / "extension.json", manifest)
        if "html" in languages:
            (folder / "index.html").write_text(_template_html(manifest, languages), encoding="utf-8")
        if "css" in languages:
            (folder / "style.css").write_text(_template_css(), encoding="utf-8")
        if "js" in languages:
            (folder / "app.js").write_text(_template_js(manifest), encoding="utf-8")
        if "python" in languages:
            (folder / "main.py").write_text(_template_python(manifest), encoding="utf-8")
        for rel, content in _template_files(template, manifest, languages).items():
            target = folder / rel
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(content, encoding="utf-8")
        (folder / "README.md").write_text(_template_readme(manifest), encoding="utf-8")
        published = publish_staging(ext_id)
        if not published.get("ok"):
            published.setdefault("errors", [])
            return published
        state = _state()
        row = state.get(ext_id) if isinstance(state.get(ext_id), dict) else {}
        row.update({"enabled": True, "installed_at": time.time()})
        row.pop("token", None)
        state[ext_id] = row
        _save_state(state)
        _log(ext_id, "Расширение создано (%s)" % ", ".join(languages))
        return {"ok": True, "extension": _summary(ext_id),
                "warnings": published.get("warnings", [])}


# ── импорт / экспорт ────────────────────────────────────────────────────
def _zip_safe(name):
    return not (name.startswith("/") or ".." in Path(name).parts or "\\" in name
                or re.match(r"^[a-zA-Z]:", name))


def _version_tuple(text):
    """Версия для сравнения: 1.2.3 → (1, 2, 3). Хвост prerelease отбрасываем."""
    parts = re.split(r"[.+-]", str(text or "0"))
    nums = []
    for item in parts[:3]:
        try:
            nums.append(int(item))
        except ValueError:
            nums.append(0)
    while len(nums) < 3:
        nums.append(0)
    return tuple(nums)


def revoked_extensions():
    data = _read_json(REVOKED_PATH, [])
    return data if isinstance(data, list) else []


def revoke_extension(ext_id="", public_key="", reason=""):
    """Локальный revocation-список (P4-6): id и/или отпечаток ключа."""
    entry = {"id": str(ext_id or ""), "key": str(public_key or ""),
             "reason": str(reason or ""), "at": time.time()}
    rows = revoked_extensions()
    rows.append(entry)
    _write_json(REVOKED_PATH, rows)
    return {"ok": True, "revoked": entry, "total": len(rows)}


def verify_zip_signature(ext_id, payload, signature):
    """Offline-проверка detached-подписи minisign (P4-6).

    Формат: zip-архив + отдельный `<id>.minisig`; публичный ключ —
    `/usr/share/infinityos/keys/<id>.pub` или `infinityos.pub`.
    Пока магазина нет, работает режим sideload: без подписи установка
    разрешена, но возвращается предупреждение и requires_confirm.
    """
    revoked = revoked_extensions()
    for row in revoked:
        if isinstance(row, dict) and row.get("id") == ext_id:
            return {"ok": False, "code": "revoked",
                    "error": "расширение «%s» отозвано" % ext_id}
    if not signature:
        if SIDELOAD:
            return {"ok": True, "code": "unsigned_sideload",
                    "requires_confirm": True,
                    "warning": "архив без подписи: установка в режиме sideload"}
        return {"ok": False, "code": "unsigned",
                "error": "архив не подписан, а sideload запрещён"}
    key = KEYS_DIR / ("%s.pub" % ext_id)
    if not key.is_file():
        key = KEYS_DIR / "infinityos.pub"
    if not key.is_file():
        return {"ok": False, "code": "no_key",
                "error": "нет публичного ключа в %s" % KEYS_DIR}
    binary = shutil.which("minisign")
    if not binary:
        return {"ok": False, "code": "no_tool",
                "error": "minisign не установлен: подпись проверить нельзя"}
    tmpdir = Path(tempfile.mkdtemp(prefix="infinity-sign-"))
    try:
        archive = tmpdir / "archive.zip"
        sig = tmpdir / "archive.minisig"
        archive.write_bytes(payload)
        sig.write_bytes(signature)
        proc = subprocess.run(
            [binary, "-Vm", str(archive), "-x", str(sig), "-p", str(key)],
            capture_output=True, text=True, timeout=20)
        if proc.returncode != 0:
            return {"ok": False, "code": "bad_signature",
                    "error": "подпись не совпала",
                    "detail": (proc.stderr or proc.stdout or "").strip()[-400:]}
        return {"ok": True, "code": "signed", "requires_confirm": False}
    except (OSError, subprocess.SubprocessError) as exc:
        return {"ok": False, "code": "signature_error", "error": str(exc)}
    finally:
        shutil.rmtree(tmpdir, ignore_errors=True)


def install_zip(payload, overwrite=False, signature=None, confirm=False):
    with _LOCK:
        _ensure()
        if not payload:
            return {"ok": False, "error": "архив пуст"}
        if len(payload) > MAX_PACK:
            return {"ok": False, "error": "архив больше %d МБ" % (MAX_PACK // 1048576)}
        try:
            zf = zipfile.ZipFile(io.BytesIO(payload))
        except zipfile.BadZipFile:
            return {"ok": False, "error": "это не zip-архив"}
        names = zf.namelist()
        if len(names) > 2000:
            return {"ok": False, "error": "слишком много файлов в архиве"}
        total = sum(max(0, info.file_size) for info in zf.infolist())
        if total > MAX_PACK:
            return {"ok": False, "error": "распакованный размер больше %d МБ" % (MAX_PACK // 1048576)}
        manifest_entry = ""
        for name in sorted(names, key=len):
            if name.replace("\\", "/").endswith("extension.json"):
                manifest_entry = name
                break
        if not manifest_entry:
            return {"ok": False, "error": "в архиве нет extension.json"}
        base = manifest_entry.rsplit("/", 1)[0] + "/" if "/" in manifest_entry else ""
        try:
            manifest = json.loads(zf.read(manifest_entry).decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            return {"ok": False, "error": "extension.json повреждён"}
        ext_id = _slug(manifest.get("id") or (base.strip("/") or manifest.get("name") or "extension"))
        folder = EXT_ROOT / ext_id
        if folder.exists() and not overwrite:
            return {"ok": False, "error": "расширение «%s» уже установлено" % ext_id, "exists": True}
        # P4-6: запрет отката версии и offline-проверка подписи.
        if folder.exists():
            try:
                old = _read_json(folder / "extension.json", {}) or {}
            except (OSError, ValueError):
                old = {}
            if _version_tuple(manifest.get("version")) < _version_tuple(old.get("version")):
                return {"ok": False, "error": "downgrade запрещён: "
                        "установлена %s, в архиве %s"
                        % (old.get("version"), manifest.get("version"))}
        sig = verify_zip_signature(ext_id, payload, signature)
        if not sig.get("ok"):
            return {"ok": False, "error": sig.get("error"),
                    "code": sig.get("code")}
        if sig.get("requires_confirm") and not confirm:
            return {"ok": False, "code": sig.get("code"),
                    "requires_confirm": True,
                    "warning": sig.get("warning") or sig.get("error"),
                    "error": sig.get("warning") or sig.get("error")}
        # P4-2: распаковываем в staging и публикуем атомарно.
        tmp = staging_dir(ext_id)
        if tmp.exists():
            shutil.rmtree(tmp, ignore_errors=True)
        tmp.mkdir(parents=True)
        try:
            for info in zf.infolist():
                if info.is_dir():
                    continue
                rel = info.filename.replace("\\", "/")
                if not _zip_safe(rel):
                    continue
                if base and not rel.startswith(base):
                    continue
                rel = rel[len(base):]
                if not rel:
                    continue
                target = _safe_join(tmp, rel)
                target.parent.mkdir(parents=True, exist_ok=True)
                with open(target, "wb") as fh:
                    fh.write(zf.read(info))
            manifest = _read_json(tmp / "extension.json", None)
            if not isinstance(manifest, dict):
                return {"ok": False, "error": "extension.json повреждён"}
            manifest["id"] = ext_id
            manifest.setdefault("name", ext_id)
            manifest.setdefault("version", "1.0.0")
            manifest.setdefault("languages", [])
            manifest.setdefault("entry", {"ui": "index.html", "python": ""})
            if not isinstance(manifest.get("entry"), dict):
                manifest["entry"] = {"ui": "index.html", "python": ""}
            _write_json(tmp / "extension.json", manifest)
        except (OSError, ValueError) as exc:
            shutil.rmtree(tmp, ignore_errors=True)
            return {"ok": False, "error": "не удалось распаковать архив: %s" % exc}
        published = publish_staging(ext_id)
        if not published.get("ok"):
            return published
        state = _state()
        row = state.get(ext_id) if isinstance(state.get(ext_id), dict) else {}
        row.update({"enabled": True, "installed_at": time.time()})
        row.pop("token", None)
        state[ext_id] = row
        _save_state(state)
        _log(ext_id, "Установлено из архива (%s)" % sig.get("code"))
        return {"ok": True, "extension": _summary(ext_id),
                "warnings": published.get("warnings", []),
                "signature": sig.get("code")}


def export_zip(name):
    folder = EXT_ROOT / name
    if not folder.is_dir():
        return None
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for root, dirs, files in os.walk(folder):
            dirs[:] = [d for d in dirs if d not in ("__pycache__", ".git")]
            for item in files:
                path = Path(root) / item
                rel = path.relative_to(folder).as_posix()
                zf.write(path, name + "/" + rel)
    return buf.getvalue()


def delete_extension(name):
    with _LOCK:
        folder = EXT_ROOT / name
        if not folder.is_dir():
            return {"ok": False, "error": "расширение не найдено"}
        shutil.rmtree(folder, ignore_errors=True)
        state = _state()
        state.pop(name, None)
        _save_state(state)
        shutil.rmtree(ASSET_DIR / name, ignore_errors=True)
        return {"ok": True}


def update_manifest(name, patch):
    """Обновляет метаданные расширения без правки extension.json руками."""
    with _LOCK:
        manifest = _manifest(name)
        if not manifest:
            return {"ok": False, "error": "расширение не найдено"}
        patch = patch if isinstance(patch, dict) else {}
        allowed = ("name", "version", "description", "author", "icon",
                   "permissions", "settings", "entry", "ui")
        for key in allowed:
            if key not in patch:
                continue
            if key == "permissions":
                manifest[key] = [x for x in (patch[key] or []) if x in PERMISSIONS]
            elif key == "settings":
                manifest[key] = patch[key] if isinstance(patch[key], list) else []
            elif key == "ui":
                # UI-1: проверяем форму через тот же нормализатор, что и
                # рантайм, но сохраняем исходный объект — автор расширения
                # должен видеть свои поля, а не урезанную копию.
                if isinstance(patch[key], dict):
                    _ui_block({"ui": patch[key]})
                    manifest[key] = patch[key]
                else:
                    manifest[key] = {}
            elif key == "entry":
                entry = manifest.get("entry") if isinstance(manifest.get("entry"), dict) else {}
                if isinstance(patch[key], dict):
                    entry.update(patch[key])
                manifest[key] = entry
            elif key == "name":
                value = str(patch[key] or "").strip()
                if value:
                    manifest[key] = value
            else:
                manifest[key] = str(patch[key] or "")
        manifest["id"] = name
        _write_json(EXT_ROOT / name / "extension.json", manifest)
        _log(name, "Обновлены метаданные")
        return {"ok": True, "extension": _summary(name, manifest)}


def duplicate_extension(name, new_name=""):
    with _LOCK:
        source = EXT_ROOT / name
        manifest = _manifest(name)
        if not manifest or not source.is_dir():
            return {"ok": False, "error": "расширение не найдено"}
        base_id = _slug(new_name or (name + "-copy"))
        ext_id = base_id
        counter = 2
        while (EXT_ROOT / ext_id).exists():
            ext_id = "%s-%d" % (base_id, counter)
            counter += 1
        target = EXT_ROOT / ext_id
        shutil.copytree(source, target,
                        ignore=shutil.ignore_patterns("__pycache__", "*.pyc", ".git"))
        manifest = _read_json(target / "extension.json", {}) or {}
        manifest["id"] = ext_id
        if new_name:
            manifest["name"] = new_name
        else:
            manifest["name"] = (manifest.get("name") or name) + " (копия)"
        manifest["created"] = time.time()
        _write_json(target / "extension.json", manifest)
        state = _state()
        state[ext_id] = {"enabled": True, "installed_at": time.time()}
        _save_state(state)
        _log(ext_id, "Создана копия расширения %s" % name)
        return {"ok": True, "extension": _summary(ext_id)}


def _issue(code, path, message):
    """P4-1: машинная ошибка/предупреждение вместо свободного текста."""
    return {"code": code, "path": path or "", "message": message}


def _scan_file(folder, rel, patterns, warnings):
    """Ищет опасные конструкции в одном файле. True — файл прочитан."""
    target = folder / rel
    try:
        if target.stat().st_size > MAX_SCAN_BYTES:
            return False
        text = target.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return False
    for rx, label in patterns:
        match = rx.search(text)
        if match:
            line = text.count("\n", 0, match.start()) + 1
            warnings.append(_issue(
                "unsafe_construct", "%s:%d" % (rel, line),
                "небезопасная конструкция «%s»" % label))
    return True


def _walk_sources(folder, suffix, limit=200):
    """Список файлов расширения с нужным расширением (без служебных папок)."""
    found = []
    try:
        for root, dirs, names in os.walk(folder):
            dirs[:] = [d for d in dirs
                       if d not in ("__pycache__", ".git", "node_modules")]
            for item in names:
                if item.lower().endswith(suffix):
                    rel = os.path.relpath(os.path.join(root, item), folder)
                    found.append(rel.replace("\\", "/"))
                    if len(found) >= limit:
                        return found
    except OSError:
        pass
    return found


def _validate_folder(ext_id, folder):
    """Проверяет манифест и исходники в конкретной папке (live или staging).

    Возвращает `{ok, errors: [{code,path,message}], warnings: [...]}` (P4-1).
    Структурные ошибки манифеста делают расширение невалидным: неизвестная
    версия API, неверные поля, путь за пределами папки. Опасные конструкции
    в JS/Python (P4-4) — предупреждения, а не запрет.
    """
    raw = _read_json(folder / "extension.json", None)
    if not isinstance(raw, dict):
        return {"ok": False,
                "errors": [_issue("manifest_missing", "extension.json",
                                  "extension.json не найден или повреждён")],
                "warnings": [], "api_version": API_VERSION, "scanned": 0}

    manifest = _defaults(ext_id)
    manifest.update(raw)
    manifest["id"] = ext_id
    errors, warnings = [], []

    if not _ID_RE.match(str(ext_id)):
        errors.append(_issue("invalid_id", "id",
                             "допустимы строчные латинские буквы, цифры, "
                             "точка, дефис и подчёркивание"))
    version = str(raw.get("version") or manifest.get("version") or "")
    if not SEMVER_RE.match(version):
        errors.append(_issue("invalid_version", "version",
                             "ожидается semver вида 1.2.3"))
    try:
        api_version = int(raw.get("api_version"))
    except (TypeError, ValueError):
        api_version = 0
    if api_version < 1:
        errors.append(_issue("missing_api_version", "api_version",
                             "обязательное целое ≥ 1"))
    elif api_version > API_VERSION:
        errors.append(_issue("unsupported_api_version", "api_version",
                             "api_version %d новее поддерживаемой оболочкой (%d)"
                             % (api_version, API_VERSION)))

    for lang in manifest.get("languages") or []:
        if lang not in LANGUAGES:
            errors.append(_issue("invalid_language", "languages",
                                 "неизвестный язык «%s»" % lang))
    for perm in manifest.get("permissions") or []:
        if perm not in PERMISSIONS:
            errors.append(_issue("invalid_permission", "permissions",
                                 "неизвестное разрешение «%s»" % perm))

    # UI-1: вклад в дизайн. Некорректные токены просто игнорируются в
    # рантайме, но автору полезно узнать об этом до включения.
    raw_ui = raw.get("ui")
    if raw_ui is not None:
        if not isinstance(raw_ui, dict):
            errors.append(_issue("invalid_ui", "ui",
                                 "секция ui должна быть объектом"))
        else:
            if not _ui_block({"ui": raw_ui}):
                warnings.append(_issue("empty_ui", "ui",
                                       "секция ui не содержит применимых полей"))
            if (raw_ui.get("css") and
                    "ui.raw-css" not in (manifest.get("permissions") or [])):
                warnings.append(_issue(
                    "ui_css_permission", "permissions",
                    "для поля ui.css нужно разрешение ui.raw-css"))
            if (raw_ui.get("dom") and
                    "ui.dom" not in (manifest.get("permissions") or [])):
                warnings.append(_issue(
                    "ui_dom_permission", "permissions",
                    "для поля ui.dom нужно разрешение ui.dom"))
            if "ui" not in (manifest.get("permissions") or []):
                warnings.append(_issue(
                    "ui_permission", "permissions",
                    "для вклада в дизайн рекомендуется разрешение ui"))

    entry = manifest.get("entry") or {}
    ui = entry.get("ui")
    py = entry.get("python")
    if ui and not (folder / ui).is_file():
        errors.append(_issue("missing_entry", "entry.ui",
                             "файл интерфейса «%s» не найден" % ui))
    if not ui and not py:
        warnings.append(_issue("no_entry", "entry",
                               "не указан ни интерфейс, ни Python-обработчик"))
    if py and not (folder / py).is_file():
        errors.append(_issue("missing_entry", "entry.python",
                             "Python-файл «%s» не найден" % py))

    # Пути entry не должны выходить за папку расширения.
    for label, rel in (("entry.ui", ui), ("entry.python", py)):
        if not rel:
            continue
        if ".." in str(rel).replace("\\", "/").split("/"):
            errors.append(_issue("path_escape", label,
                                 "путь не должен содержать .."))
            continue
        try:
            _safe_join(folder, rel)
        except ValueError:
            errors.append(_issue("path_escape", label,
                                 "путь выходит за папку расширения"))

    seen = set()
    for item in manifest.get("settings") or []:
        if not isinstance(item, dict):
            errors.append(_issue("invalid_setting", "settings",
                                 "элемент должен быть объектом"))
            continue
        key = str(item.get("key") or "")
        if not re.match(r"^[A-Za-z0-9_.-]{1,64}$", key):
            errors.append(_issue("invalid_setting", "settings",
                                 "некорректный key «%s»" % key))
            continue
        if key in seen:
            errors.append(_issue("duplicate_setting", "settings[%s]" % key,
                                 "повторяется key «%s»" % key))
        seen.add(key)
        if item.get("type") not in SETTING_TYPES:
            errors.append(_issue("invalid_setting_type", "settings[%s]" % key,
                                 "тип «%s» не поддерживается" % item.get("type")))

    if py and (folder / py).is_file():
        try:
            code = (folder / py).read_text(encoding="utf-8", errors="replace")
            if "handle" not in code and "on_message" not in code:
                warnings.append(_issue("no_handler", py,
                                       "нет функции handle(req)"))
        except OSError:
            pass

    if (folder / "index.html").is_file():
        try:
            text = (folder / "index.html").read_text(encoding="utf-8",
                                                     errors="replace")
            if "extension-api.js" not in text:
                warnings.append(_issue("no_api_script", "index.html",
                                       "не подключает /assets/extension-api.js"))
        except OSError:
            pass

    scanned = 0
    skipped = 0
    for suffix, patterns in ((".js", _JS_PATTERNS), (".py", _PY_PATTERNS),
                             (".html", _HTML_PATTERNS)):
        for rel in _walk_sources(folder, suffix):
            if _scan_file(folder, rel, patterns, errors):
                scanned += 1
            else:
                skipped += 1
    if skipped:
        warnings.append(_issue("unscanned", "",
                               "%d файл(ов) не проверено: больше %d КБ"
                               % (skipped, MAX_SCAN_BYTES // 1024)))

    return {"ok": not errors, "errors": errors, "warnings": warnings,
            "api_version": API_VERSION, "scanned": scanned}


def validate_extension(name):
    """Проверки установленного расширения (live-каталог)."""
    manifest = _manifest(name)
    if not manifest:
        return {"ok": False,
                "errors": [_issue("not_found", "", "Расширение не найдено")],
                "warnings": [], "api_version": API_VERSION, "scanned": 0}
    return _validate_folder(name, EXT_ROOT / name)


def _integrity_map(folder):
    """SHA256 всех файлов расширения, кроме изменяемого extension.json."""
    result = {}
    for root, dirs, files in os.walk(folder):
        dirs[:] = [d for d in dirs if d not in (
            "__pycache__", ".git", ".staging", "node_modules")]
        for name in files:
            if name == "extension.json" or name.endswith(".pyc"):
                continue
            path = Path(root) / name
            try:
                rel = path.relative_to(folder).as_posix()
                digest = hashlib.sha256(path.read_bytes()).hexdigest()
            except (OSError, ValueError):
                continue
            result[rel] = digest
    return result


def seal_integrity(name):
    """Зафиксировать хэши файлов; используется после установки/публикации."""
    folder = EXT_ROOT / name
    if not folder.is_dir():
        return {"ok": False, "error": "расширение не найдено"}
    files = _integrity_map(folder)
    with _LOCK:
        state = _state()
        row = state.get(name) if isinstance(state.get(name), dict) else {}
        row["integrity"] = files
        row["sealed_at"] = time.time()
        state[name] = row
        _save_state(state)
    return {"ok": True, "sealed_at": row["sealed_at"],
            "files": len(files)}


def verify_integrity(name):
    """Сверить файлы с зафиксированными хэшами (C16)."""
    folder = EXT_ROOT / name
    if not folder.is_dir():
        return {"ok": False, "error": "расширение не найдено"}
    with _LOCK:
        state = _state()
        row = state.get(name) if isinstance(state.get(name), dict) else {}
        sealed = row.get("integrity")
        sealed_at = float(row.get("sealed_at") or 0)
    current = _integrity_map(folder)
    if not isinstance(sealed, dict) or not sealed:
        return {"ok": True, "sealed": False, "files": len(current),
                "changed": [], "added": [], "removed": [],
                "message": "хэши ещё не зафиксированы"}
    changed = sorted(rel for rel, digest in current.items()
                     if rel in sealed and sealed[rel] != digest)
    added = sorted(rel for rel in current if rel not in sealed)
    removed = sorted(rel for rel in sealed if rel not in current)
    return {
        "ok": not (changed or added or removed),
        "sealed": True,
        "sealed_at": sealed_at,
        "files": len(current),
        "changed": changed,
        "added": added,
        "removed": removed,
    }


# ── staging и атомарная публикация (P4-2) ───────────────────────────────
def staging_dir(ext_id):
    return STAGING_ROOT / ext_id


def validate_staging(ext_id):
    """Проверка staging-каталога до публикации (P4-2)."""
    folder = staging_dir(ext_id)
    if not folder.is_dir():
        return {"ok": False,
                "errors": [_issue("staging_missing", ".staging/%s" % ext_id,
                                  "Нет staging-каталога для «%s»" % ext_id)],
                "warnings": [], "api_version": API_VERSION, "scanned": 0}
    return _validate_folder(ext_id, folder)


def publish_staging(ext_id):
    """staging → validate → backup → os.replace (P4-2).

    При ошибке валидации staging удаляется, а живая версия не трогается.
    Если rename не удался, предыдущая версия возвращается из backup.
    """
    with _LOCK:
        _ensure()
        staging = staging_dir(ext_id)
        if not staging.is_dir():
            return {"ok": False,
                    "errors": [_issue("staging_missing", ".staging/%s" % ext_id,
                                      "Нет staging-каталога")],
                    "warnings": []}
        result = _validate_folder(ext_id, staging)
        if not result["ok"]:
            shutil.rmtree(staging, ignore_errors=True)
            _log(ext_id, "Публикация отклонена: ошибка валидации")
            return result
        live = EXT_ROOT / ext_id
        BACKUP_ROOT.mkdir(parents=True, exist_ok=True)
        backup = None
        if live.exists():
            backup = BACKUP_ROOT / ("%s-%d" % (ext_id, int(time.time())))
            try:
                if backup.exists():
                    shutil.rmtree(backup, ignore_errors=True)
                os.replace(live, backup)
            except OSError as exc:
                shutil.rmtree(staging, ignore_errors=True)
                return {"ok": False,
                        "errors": [_issue("publish_failed", ext_id, str(exc))],
                        "warnings": []}
        try:
            os.replace(staging, live)
        except OSError as exc:
            if backup is not None and not live.exists():
                try:
                    os.replace(backup, live)
                except OSError:
                    pass
            shutil.rmtree(staging, ignore_errors=True)
            return {"ok": False,
                    "errors": [_issue("publish_failed", ext_id, str(exc))],
                    "warnings": []}
        # Держим один предыдущий бэкап на расширение.
        if backup is not None:
            for item in BACKUP_ROOT.glob(ext_id + "-*"):
                if item != backup:
                    shutil.rmtree(item, ignore_errors=True)
        state = _state()
        row = state.get(ext_id) if isinstance(state.get(ext_id), dict) else {}
        row.update({"enabled": True, "installed_at": time.time()})
        row.pop("token", None)  # токен моста перевыпускается под новый manifest
        state[ext_id] = row
        _save_state(state)
        # C16: фиксируем хэши сразу после атомарной публикации.
        seal_integrity(ext_id)
        _log(ext_id, "Опубликовано из staging")
        return {"ok": True, "errors": [], "warnings": result.get("warnings", []),
                "extension": _summary(ext_id)}


def rollback_extension(ext_id):
    """Откат на предыдущий бэкап (если публикация вышла неудачной)."""
    with _LOCK:
        rows = sorted(BACKUP_ROOT.glob(ext_id + "-*"))
        if not rows:
            return {"ok": False, "error": "нет резервной копии"}
        backup = rows[-1]
        live = EXT_ROOT / ext_id
        try:
            if live.exists():
                shutil.rmtree(live, ignore_errors=True)
            os.replace(backup, live)
        except OSError as exc:
            return {"ok": False, "error": str(exc)}
        _log(ext_id, "Откат на резервную копию %s" % backup.name)
        return {"ok": True, "extension": _summary(ext_id)}


# ── мост для страниц расширений (P4-3) ─────────────────────────────────
# Страница расширения живёт на отдельном origin (:EXT_PORT) и не имеет
# cookie сессии оболочки. Все операции идут через /bridge/<id>/<op>, где
# токен привязан к id и проверяется вместе с permissions из манифеста.
_BRIDGE_PERMISSIONS = {
    "storage": "storage",
    "config": "storage",
    "log": "storage",
    "notify": "notifications",
    "open": "apps",
    "settings": "settings",
    "ask": "ai",
    "system": "system",
    "call": None,  # Python-код самого расширения
    "manifest": None,
}


def ext_token(name):
    """Токен моста расширения. Живёт в состоянии, перевыпускается при publish."""
    with _LOCK:
        state = _state()
        row = state.get(name) if isinstance(state.get(name), dict) else {}
        token = row.get("token")
        if not token:
            token = secrets.token_urlsafe(32)
            row["token"] = token
            state[name] = row
            _save_state(state)
        return token


def bridge_authorize(name, op, token):
    """Проверяет токен моста и разрешение на операцию (P4-3)."""
    manifest = _manifest(name)
    if not manifest:
        return {"ok": False, "status": 404, "code": "not_found",
                "error": "расширение не найдено"}
    expected = ext_token(name)
    if not token or not secrets.compare_digest(str(token), str(expected)):
        return {"ok": False, "status": 403, "code": "bad_token",
                "error": "неверный токен моста"}
    needed = _BRIDGE_PERMISSIONS.get(op, "__unknown__")
    if needed == "__unknown__":
        return {"ok": False, "status": 403, "code": "unknown_op",
                "error": "операция «%s» не поддерживается" % op}
    if needed and needed not in (manifest.get("permissions") or []):
        return {"ok": False, "status": 403, "code": "permission_denied",
                "error": "нужно разрешение «%s»" % needed}
    return {"ok": True, "manifest": manifest,
            "permissions": list(manifest.get("permissions") or [])}


def clear_logs(name):
    path = ASSET_DIR / name / "extension.log"
    try:
        path.unlink()
        return {"ok": True}
    except FileNotFoundError:
        return {"ok": True}
    except OSError as exc:
        return {"ok": False, "error": str(exc)}


def data_files(name):
    folder = ASSET_DIR / name
    if not folder.is_dir():
        return {"ok": True, "files": []}
    items = []
    for root, dirs, files in os.walk(folder):
        dirs[:] = [d for d in dirs if d != "__pycache__"]
        for item in sorted(files):
            if item == "extension.log":
                continue
            path = Path(root) / item
            try:
                size = path.stat().st_size
            except OSError:
                size = 0
            items.append({"path": path.relative_to(folder).as_posix(),
                          "name": item, "size": size})
    items.sort(key=lambda x: x["path"].lower())
    return {"ok": True, "files": items}


def read_data(name, rel):
    try:
        target = _safe_join(ASSET_DIR / name, rel)
    except ValueError as exc:
        return {"ok": False, "error": str(exc)}
    if not target.is_file():
        return {"ok": False, "error": "файл не найден"}
    if target.stat().st_size > MAX_FILE:
        return {"ok": False, "error": "файл слишком большой для просмотра"}
    raw = target.read_bytes()
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError:
        return {"ok": True, "binary": True, "content": "", "size": len(raw)}
    return {"ok": True, "binary": False, "content": text, "size": len(raw)}


# ── файлы ───────────────────────────────────────────────────────────────
def list_files(name):
    folder = EXT_ROOT / name
    if not folder.is_dir():
        return {"ok": False, "error": "расширение не найдено"}
    items = []
    for root, dirs, files in os.walk(folder):
        dirs[:] = sorted(d for d in dirs if d not in ("__pycache__", ".git"))
        rel_root = Path(root).relative_to(folder).as_posix()
        prefix = "" if rel_root == "." else rel_root + "/"
        for d in dirs:
            items.append({"path": prefix + d, "name": d, "dir": True, "size": 0})
        for f in sorted(files):
            if f.endswith(".pyc"):
                continue
            path = Path(root) / f
            try:
                size = path.stat().st_size
            except OSError:
                size = 0
            items.append({"path": prefix + f, "name": f, "dir": False, "size": size})
    items.sort(key=lambda x: (not x["dir"], x["path"].lower()))
    return {"ok": True, "files": items}


def read_file(name, rel):
    try:
        target = _safe_join(EXT_ROOT / name, rel)
    except ValueError as exc:
        return {"ok": False, "error": str(exc)}
    if not target.is_file():
        return {"ok": False, "error": "файл не найден"}
    if target.stat().st_size > MAX_FILE:
        return {"ok": False, "error": "файл слишком большой для редактора"}
    raw = target.read_bytes()
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError:
        return {"ok": True, "binary": True,
                "content": base64.b64encode(raw).decode("ascii"), "size": len(raw)}
    return {"ok": True, "binary": False, "content": text, "size": len(raw)}


def write_file(name, rel, content):
    with _LOCK:
        folder = EXT_ROOT / name
        if not folder.is_dir():
            return {"ok": False, "error": "расширение не найдено"}
        try:
            target = _safe_join(folder, rel)
        except ValueError as exc:
            return {"ok": False, "error": str(exc)}
        if not rel or target == folder.resolve():
            return {"ok": False, "error": "не указан файл"}
        try:
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(content if isinstance(content, str) else str(content),
                              encoding="utf-8")
        except OSError as exc:
            return {"ok": False, "error": str(exc)}
        _log(name, "Изменён файл %s" % rel)
        return {"ok": True, "file": os.path.relpath(target, folder)}


def delete_file(name, rel):
    with _LOCK:
        folder = EXT_ROOT / name
        try:
            target = _safe_join(folder, rel)
        except ValueError as exc:
            return {"ok": False, "error": str(exc)}
        if target == folder.resolve():
            return {"ok": False, "error": "нельзя удалить корень расширения"}
        if target.is_dir():
            shutil.rmtree(target, ignore_errors=True)
        elif target.is_file():
            target.unlink()
        else:
            return {"ok": False, "error": "файл не найден"}
        return {"ok": True}


def create_folder(name, rel):
    with _LOCK:
        folder = EXT_ROOT / name
        try:
            target = _safe_join(folder, rel)
        except ValueError as exc:
            return {"ok": False, "error": str(exc)}
        target.mkdir(parents=True, exist_ok=True)
        return {"ok": True, "path": rel}


# ── настройки и хранилище расширения ────────────────────────────────────
def get_config(name):
    manifest = _manifest(name) or {}
    stored = _read_json(ASSET_DIR / name / "config.json", {})
    values = {}
    for field in manifest.get("settings") or []:
        if isinstance(field, dict) and field.get("key"):
            values[field["key"]] = field.get("default")
    if isinstance(stored, dict):
        values.update(stored)
    return values


def set_config(name, values):
    if not isinstance(values, dict):
        return {"ok": False, "error": "ожидается объект настроек"}
    path = ASSET_DIR / name / "config.json"
    current = _read_json(path, {})
    if not isinstance(current, dict):
        current = {}
    current.update(values)
    _write_json(path, current)
    return {"ok": True, "config": current}


def storage_get(name, key=None):
    path = ASSET_DIR / name / "storage.json"
    data = _read_json(path, {})
    if not isinstance(data, dict):
        data = {}
    if key is None:
        return data
    return data.get(key)


def storage_set(name, key, value):
    if not key:
        return {"ok": False, "error": "не указан ключ"}
    path = ASSET_DIR / name / "storage.json"
    data = _read_json(path, {})
    if not isinstance(data, dict):
        data = {}
    data[str(key)] = value
    _write_json(path, data)
    return {"ok": True, "value": value}


def storage_delete(name, key):
    path = ASSET_DIR / name / "storage.json"
    data = _read_json(path, {})
    if isinstance(data, dict):
        data.pop(str(key), None)
        _write_json(path, data)
    return {"ok": True}


# ── журнал ──────────────────────────────────────────────────────────────
def _log(name, text):
    try:
        folder = ASSET_DIR / name
        folder.mkdir(parents=True, exist_ok=True)
        stamp = time.strftime("%Y-%m-%d %H:%M:%S")
        with open(folder / "extension.log", "a", encoding="utf-8") as fh:
            fh.write("[%s] %s\n" % (stamp, str(text)[:4000]))
    except OSError:
        pass


def logs(name, max_lines=200):
    path = ASSET_DIR / name / "extension.log"
    if not path.is_file():
        return []
    try:
        lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return []
    return lines[-max(1, min(2000, int(max_lines))):]


# ── Python-рантайм ──────────────────────────────────────────────────────
def run_python(name, method, payload=None, hook="handle"):
    manifest = _manifest(name)
    if not manifest:
        return {"ok": False, "error": "расширение не найдено"}
    entry = (manifest.get("entry") or {}).get("python") or "main.py"
    if not isinstance(entry, str) or not entry.strip():
        return {"ok": False, "error": "некорректный entry.python"}
    folder = EXT_ROOT / name
    try:
        target = (folder / entry).resolve()
        target.relative_to(folder.resolve())
    except (OSError, ValueError):
        return {"ok": False, "error": "entry.python выходит за пределы расширения"}
    if not target.is_file():
        return {"ok": False, "error": "нет Python-файла %s" % entry}
    permissions = manifest.get("permissions") or []
    if not isinstance(permissions, list):
        return {"ok": False, "error": "некорректный список прав"}
    unknown = [p for p in permissions if p not in PERMISSIONS]
    if unknown:
        # Права проверяются ДО запуска недоверенного кода: неизвестное
        # разрешение — ошибка манифеста, а не молчаливое игнорирование.
        _log(name, "Python: неизвестные права: " + ", ".join(map(str, unknown)))
        return {"ok": False, "error": "неизвестные права расширения"}
    request = {"method": method or "run", "payload": payload if payload is not None else {},
               "hook": hook, "extension": name}
    data_dir = ASSET_DIR / name
    data_dir.mkdir(parents=True, exist_ok=True)
    permissions = manifest.get("permissions") or []
    env = {
        "INFINITY_EXT_ID": name,
        "INFINITY_EXT_DIR": str(folder),
        "INFINITY_EXT_ENTRY": entry,
        "INFINITY_EXT_DATA": str(data_dir),
        "PYTHONPATH": str(SDK_DIR) + os.pathsep + str(folder),
        "PYTHONIOENCODING": "utf-8",
        "PATH": os.environ.get("PATH", "/usr/bin:/bin"),
        "LANG": os.environ.get("LANG", "C.UTF-8"),
        "HOME": "/tmp",
        "TMPDIR": "/tmp",
    }
    # P4-5: Python-часть — недоверенный код. Запускаем в bubblewrap:
    # сеть выключена (если нет разрешения network), домашний каталог не виден,
    # единственный rw-каталог — extension-data/<id>.
    bwrap = shutil.which("bwrap")
    cmd = [sys.executable, "-c", _HARNESS]
    if bwrap and sys.platform.startswith("linux"):
        cmd = [bwrap, "--die-with-parent", "--proc", "/proc", "--dev", "/dev",
               "--tmpfs", "/tmp", "--ro-bind", "/usr", "/usr",
               "--symlink", "usr/lib", "/lib", "--symlink", "usr/lib64", "/lib64",
               "--symlink", "usr/bin", "/bin",
               "--ro-bind", "/etc", "/etc",
               "--ro-bind", str(folder), str(folder),
               "--bind", str(data_dir), str(data_dir),
               "--chdir", str(folder)]
        if "network" not in permissions:
            cmd.append("--unshare-net")
        for key, value in env.items():
            cmd += ["--setenv", key, value]
        cmd += [sys.executable, "-c", _HARNESS]
    else:
        # Без bubblewrap прямое обращение к API оболочки не выдаём: только
        # через мост/Cookie, чтобы не раздавать токен недоверенному коду.
        env["INFINITY_API_URL"] = API_URL
        env["PYTHONIOENCODING"] = "utf-8"

    def _limits():  # выполняется в дочернем процессе до exec
        try:
            import resource
            resource.setrlimit(resource.RLIMIT_AS, (512 << 20, 512 << 20))
            resource.setrlimit(resource.RLIMIT_CPU, (30, 30))
            resource.setrlimit(resource.RLIMIT_NOFILE, (256, 256))
        except (ImportError, ValueError, OSError):
            pass

    try:
        proc = subprocess.run(
            cmd,
            input=json.dumps(request, ensure_ascii=False),
            capture_output=True, text=True, cwd=str(folder), env=env, timeout=30,
            preexec_fn=_limits if sys.platform.startswith("linux") else None,
        )
    except subprocess.TimeoutExpired:
        _log(name, "Python: превышено время выполнения")
        return {"ok": False, "error": "превышено время выполнения (30 с)"}
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    stdout = proc.stdout or ""
    stderr = proc.stderr or ""
    result = None
    for line in stdout.splitlines():
        if line.startswith("__INFINITY_RESULT__"):
            try:
                result = json.loads(line[len("__INFINITY_RESULT__"):])
            except ValueError:
                result = None
    if stdout.strip():
        _log(name, "stdout: " + stdout.strip()[:2000])
    if stderr.strip():
        _log(name, "stderr: " + stderr.strip()[:2000])
    if result is None:
        _bump(name, calls=1, errors=1, last_run=time.time())
        return {"ok": False, "error": "Python-обработчик не вернул результат",
                "stderr": stderr[-4000:]}
    ok = not (isinstance(result, dict) and result.get("ok") is False)
    _bump(name, calls=1, errors=0 if ok else 1, last_run=time.time())
    return result


# ── справка для интерфейса ──────────────────────────────────────────────
def api_docs():
    return [
        {"name": "infinity.ext", "desc": "id, name, version текущего расширения"},
        {"name": "infinity.storage.get(key)", "desc": "личное JSON-хранилище расширения"},
        {"name": "infinity.storage.set(key, value)", "desc": "сохранить значение"},
        {"name": "infinity.storage.remove(key)", "desc": "удалить значение"},
        {"name": "infinity.config.get()/set(obj)", "desc": "настройки расширения"},
        {"name": "infinity.notify(title, body, level)", "desc": "уведомление ОС"},
        {"name": "infinity.openApp(id)", "desc": "открыть приложение ОС"},
        {"name": "infinity.openExtension(id)", "desc": "открыть другое расширение"},
        {"name": "infinity.settings.get()/patch(obj)", "desc": "настройки Infinity OS"},
        {"name": "infinity.system()", "desc": "системные метрики (CPU, RAM, диск, сеть, батарея), только чтение"},
        {"name": "infinity.theme()", "desc": "текущая тема и акцент"},
        {"name": "infinity.ai(prompt)", "desc": "запрос к локальному llama.cpp"},
        {"name": "infinity.call(method, payload)", "desc": "вызвать Python-обработчик"},
        {"name": "infinity.log(text)", "desc": "запись в журнал расширения"},
        {"name": "infinity.openUrl(url)", "desc": "открыть ссылку в браузере"},
        {"name": "infinity.emit(event, data)", "desc": "событие для других частей расширения"},
        {"name": "Python: infinity_ext.notify/open_app/config/storage/ai", "desc": "то же из Python"},
        {"name": "Манифест: update", "desc": "название, версия, иконка, права и настройки правятся во вкладке «Метаданные»"},
    ]


def stats():
    items = list_extensions()
    return {
        "total": len(items),
        "enabled": sum(1 for x in items if x["enabled"]),
        "with_ui": sum(1 for x in items if x["has_ui"]),
        "with_python": sum(1 for x in items if x["has_python"]),
        "languages": list(LANGUAGES),
        "permissions": PERMISSIONS,
        "calls": sum(int((x.get("stats") or {}).get("calls") or 0) for x in items),
        "errors": sum(int((x.get("stats") or {}).get("errors") or 0) for x in items),
    }


# ── шаблоны ─────────────────────────────────────────────────────────────
def _template_html(manifest, languages):
    name = manifest.get("name") or manifest.get("id")
    ext_id = manifest.get("id")
    css = '<link rel="stylesheet" href="style.css">\n' if "css" in languages else ""
    js = '<script src="app.js"></script>\n' if "js" in languages else ""
    py = ("<p class=\"hint\">Python-часть подключена: нажмите «Проверить Python» "
          "в редакторе расширений.</p>") if "python" in languages else ""
    return """<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>%s</title>
<link rel="stylesheet" href="/assets/fonts.css">
<link rel="stylesheet" href="/assets/theme.css">
%s<style>
  body { padding: 24px; }
  .wrap { max-width: 880px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
  .hero { display: flex; align-items: center; gap: 16px; }
  .hero .ico { width: 56px; height: 56px; border-radius: 16px; display: flex;
    align-items: center; justify-content: center; font-size: 26px;
    background: linear-gradient(135deg, var(--accent), var(--accent2)); color: #fff; }
  .card { background: var(--bg2); border: 1px solid var(--border); border-radius: 16px; padding: 18px; }
  h1 { margin: 0; font-size: 22px; }
  p { color: var(--text2); }
  .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  button { padding: 9px 14px; border-radius: 10px; border: 1px solid var(--border);
    background: var(--bg3); color: var(--text); cursor: pointer; font-weight: 600; }
  button.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
  input { padding: 9px 12px; border-radius: 10px; border: 1px solid var(--border);
    background: var(--bg3); color: var(--text); min-width: 220px; }
  pre { background: var(--bg3); border: 1px solid var(--border); border-radius: 12px;
    padding: 12px; overflow: auto; color: var(--text2); font-size: 12px; }
  .hint { color: var(--text3); font-size: 12px; }
</style>
</head>
<body>
<div class="wrap">
  <div class="hero">
    <div class="ico">∞</div>
    <div><h1>%s</h1><p>%s</p></div>
  </div>
  <div class="card">
    <h3>Это ваше расширение</h3>
    <p>Меняйте index.html, style.css, app.js и main.py в редакторе расширений.
       Интерфейс получает доступ к API ОС через <code>window.infinity</code>.</p>
    <div class="row">
      <input id="echo" placeholder="Текст для Python">
      <button class="primary" id="run">Вызвать Python</button>
      <button id="notify">Уведомление</button>
    </div>
    <pre id="out">Готово к работе.</pre>
    %s
  </div>
  <div class="card">
    <h3>Хранилище</h3>
    <div class="row">
      <input id="store" placeholder="Значение">
      <button id="save">Сохранить</button>
      <button id="load">Загрузить</button>
    </div>
    <pre id="storeOut">—</pre>
  </div>
</div>
<script src="/assets/extension-api.js" data-ext="%s"></script>
%s%s</body>
</html>
""" % (name, css, name, manifest.get("description") or "Расширение Infinity OS",
       py, ext_id, js, "")


def _template_css():
    return """/* Стили расширения. Общие переменные темы доступны как var(--accent) и т.д. */
.demo-list { display: flex; flex-direction: column; gap: 6px; }
.demo-list button { text-align: left; }
"""


def _template_js(manifest):
    return """/* Логика интерфейса расширения. window.infinity появляется после
   загрузки /assets/extension-api.js. */
(function () {
  const out = document.getElementById('out');
  const echo = document.getElementById('echo');
  const print = value => { if (out) out.textContent = JSON.stringify(value, null, 2); };

  const run = document.getElementById('run');
  if (run) run.addEventListener('click', async () => {
    try {
      const res = await infinity.call('echo', { text: (echo && echo.value) || '' });
      print(res);
    } catch (err) { print({ error: String(err) }); }
  });

  const notify = document.getElementById('notify');
  if (notify) notify.addEventListener('click', () => {
    infinity.notify('%s', 'Расширение работает!', 'success');
  });

  const save = document.getElementById('save');
  if (save) save.addEventListener('click', async () => {
    const value = (document.getElementById('store') || {}).value || '';
    await infinity.storage.set('demo', value);
    print({ saved: value });
  });
  const load = document.getElementById('load');
  if (load) load.addEventListener('click', async () => {
    const value = await infinity.storage.get('demo');
    const el = document.getElementById('storeOut');
    if (el) el.textContent = value == null ? '—' : String(value);
  });
})();
""" % (manifest.get("name") or manifest.get("id"))


def _template_python(manifest):
    return '''"""Python-часть расширения «%s».

Обработчик handle(req) вызывается из интерфейса через infinity.call().
req = {"method": "...", "payload": {...}, "extension": "..."}.

Доступные помощники из infinity_ext:
  storage_get/storage_set, config, notify, open_app, ai, request
"""
import infinity_ext


def handle(req):
    method = req.get("method") or "run"
    payload = req.get("payload") or {}
    if method == "echo":
        return {"ok": True, "echo": payload.get("text", ""),
                "extension": infinity_ext.EXT_ID}
    if method == "status":
        return {"ok": True, "storage": infinity_ext.storage_get("last")}
    return {"ok": True, "method": method, "payload": payload}
''' % (manifest.get("name") or manifest.get("id"))


def _template_readme(manifest):
    return """# %s

%s

## Файлы
- `extension.json` — манифест расширения (языки, права, настройки).
- `index.html` / `style.css` / `app.js` — интерфейс.
- `main.py` — Python-обработчик `handle(req)`.

## API интерфейса
```js
await infinity.call('echo', { text: 'привет' });
await infinity.notify('Заголовок', 'Текст');
await infinity.storage.set('ключ', 'значение');
```

## API Python
```python
import infinity_ext
infinity_ext.notify('Заголовок', 'Текст')
infinity_ext.storage_set('ключ', 'значение')
```
""" % (manifest.get("name") or manifest.get("id"),
       manifest.get("description") or "")


# ── SDK и раннер (тексты) ───────────────────────────────────────────────
_SDK_PY = '''"""SDK Infinity OS для Python-расширений."""
import json
import os
import urllib.parse
import urllib.request

API = os.environ.get("INFINITY_API_URL", "http://127.0.0.1:8787").rstrip("/")
EXT_ID = os.environ.get("INFINITY_EXT_ID", "")
DATA_DIR = os.environ.get("INFINITY_EXT_DATA", "")


def _request(method, path, body=None, timeout=30):
    data = json.dumps(body, ensure_ascii=False).encode("utf-8") if body is not None else None
    # Токен и Origin обязательны для мутирующих запросов: чужой процесс
    # на localhost не должен дергать /api/* от имени пользователя.
    headers = {"Content-Type": "application/json", "Origin": API}
    token = os.environ.get("INFINITY_API_TOKEN") or ""
    if token:
        headers["X-Infinity-Token"] = token
    req = urllib.request.Request(API + path, data=data, method=method,
                                 headers=headers)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read().decode("utf-8") or "{}"
    try:
        return json.loads(raw)
    except ValueError:
        return raw


def request(path, method="GET", body=None):
    return _request(method, path, body)


def storage_get(key, default=None):
    data = _request("GET", "/api/extensions/%s/storage" % EXT_ID)
    if isinstance(data, dict):
        return data.get(key, default)
    return default


def storage_set(key, value):
    return _request("POST", "/api/extensions/%s/storage" % EXT_ID,
                    {"key": key, "value": value})


def storage_delete(key):
    return _request("DELETE", "/api/extensions/%s/storage/%s"
                    % (EXT_ID, urllib.parse.quote(str(key), safe="")))


def config():
    return _request("GET", "/api/extensions/%s/config" % EXT_ID)


def notify(title, body="", level="info"):
    return _request("POST", "/api/notifications",
                    {"action": "add", "title": title, "body": body,
                     "app": EXT_ID, "level": level})


def open_app(app_id):
    return _request("POST", "/api/open", {"app": app_id})


def settings():
    return _request("GET", "/api/config")


def ai(prompt, system=""):
    return _request("POST", "/api/ask", {"prompt": prompt, "system": system}, timeout=120)


def log(text):
    return _request("POST", "/api/extensions/%s/log" % EXT_ID, {"text": str(text)})
'''

_HARNESS = r'''
import importlib.util
import json
import os
import sys
import traceback

def _load(path):
    spec = importlib.util.spec_from_file_location("infinity_ext_main", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

def main():
    raw = sys.stdin.read() or "{}"
    req = json.loads(raw)
    entry = os.environ.get("INFINITY_EXT_ENTRY") or "main.py"
    try:
        module = _load(os.path.join(os.getcwd(), entry))
        fn = getattr(module, "handle", None) or getattr(module, "on_message", None)
        if fn is None:
            result = {"ok": True, "result": None}
        else:
            result = fn(req)
        if not isinstance(result, dict):
            result = {"ok": True, "result": result}
        else:
            result.setdefault("ok", True)
    except Exception:
        result = {"ok": False, "error": traceback.format_exc()[-4000:]}
    sys.stdout.write("__INFINITY_RESULT__" + json.dumps(result, ensure_ascii=False, default=str) + "\n")

main()
'''
