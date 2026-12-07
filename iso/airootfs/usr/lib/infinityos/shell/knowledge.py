"""База знаний InfinityOS: Qdrant + локальные эмбеддинги llama.cpp.

Зачем это нужно: AI Ask должен отвечать по своим заметкам, книгам и ZIM,
а не только по тексту, который открыт в окне. Здесь три части:

1. Qdrant — векторная база на 127.0.0.1:6333 (локальный сервис образа).
2. llama-server --embeddings — считает векторы моделью
   multilingual-e5-small (384 измерения, понимает русский).
3. Извлечение текста из заметок/книг/ZIM/файлов и нарезка на чанки.

Все сетевые вызовы короткие и с таймаутом: оболочка не должна зависать,
если сервис не запущен. Недоступность возвращается как понятная ошибка
(KnowledgeError), а не как необработанное исключение.

Две области хранения:
    shared   — общая база (книги, ZIM, энциклопедии);
    personal — личная (заметки пользователя).
Разделение сделано коллекциями Qdrant, а не фильтром: так личную базу
можно удалить целиком, не боясь задеть общую.
"""

import hashlib
import html as _html
import json
import os
import re
import shutil
import subprocess
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

from . import books as books_mod
from . import core
from . import notes
from . import zim as zim_mod

# multilingual-e5-small: 384 измерения, 512 токенов контекста.
VECTOR_SIZE = 384
DEFAULT_MODEL = "multilingual-e5-small-q8_0.gguf"
MODEL_URL = ("https://huggingface.co/cstr/multilingual-e5-small-GGUF/"
             "resolve/main/multilingual-e5-small-q8_0.gguf?download=true")
MODEL_SHA256 = "0a34067a40f25d3149b36885faa62bee0e5284d0f9edc102acfc00e115d953e8"

SCOPES = ("shared", "personal")
# Защита от параллельных суточных переиндексаций: таймер в ui.py тикает
# чаще, чем успевает завершиться полный проход.
_REFRESH_RUNNING = False
SOURCE_LABELS = {
    "note": "заметка",
    "book": "книга",
    "article": "книга",
    "zim": "статья ZIM",
    "file": "файл",
    "text": "текст",
    "chat": "ответ чата",
    "settings": "настройки",
}

_LOCK = threading.RLock()
# Кэш проверки живости бэкенда (см. available()).
_AVAIL = {"key": "", "ts": 0.0, "ok": False}
_AVAIL_LOCK = threading.Lock()
_EMBED = {
    "proc": None,
    "pid": 0,
    "last_error": "",
    "busy": False,
    "last_op": "",
    "current_text": "",
    "total": 0,
    "processed": 0,
    "last_duration": 0,
}
_DOWNLOAD = {
    "running": False,
    "stage": "",
    "downloaded": 0,
    "total": 0,
    "progress": None,
    "error": "",
}
_SOURCE_JOB = {"running": False, "source": "", "id": "", "processed": 0,
               "total": 0, "done": 0, "error": ""}

# ── ленивый жизненный цикл Qdrant ───────────────────────────────────────
# Qdrant больше не стартует вместе с системой. Первый реальный запрос к
# базе знаний запускает его через узкий helper оптимизатора, а сторож
# останавливает сервис после 15 минут без обращений. Проверки статуса
# (карточка настроек) никогда не запускают сервис.
QDRANT_UNIT = "qdrant.service"
QDRANT_IDLE_SECONDS = max(
    60, int(os.environ.get("INFINITY_QDRANT_IDLE_SECONDS", "900")))
QDRANT_START_TIMEOUT = max(
    3.0, float(os.environ.get("INFINITY_QDRANT_START_TIMEOUT", "12")))
_QDRANT = {
    "lock": threading.Lock(),
    "last_used": 0.0,
    "watchdog": False,
    "starting": False,
    "last_error": "",
}


def _is_local_qdrant(conn=None):
    """Управляем только локальным qdrant.service, не чужим сервером."""
    conn = conn or _conn()
    if str(conn.get("backend") or "") == "custom":
        return False
    try:
        parts = urllib.parse.urlsplit(str(conn.get("url") or ""))
    except ValueError:
        return False
    host = (parts.hostname or "").lower()
    port = parts.port or (443 if parts.scheme == "https" else 80)
    return host in ("127.0.0.1", "localhost", "::1") and port == 6333


def _qdrant_service_active():
    try:
        proc = subprocess.run(
            ["systemctl", "is-active", "--quiet", QDRANT_UNIT],
            capture_output=True, timeout=3, text=True, errors="replace",
        )
    except (OSError, subprocess.SubprocessError):
        return False
    return proc.returncode == 0


def _invalidate_availability():
    with _AVAIL_LOCK:
        _AVAIL["ts"] = 0.0


def _qdrant_service(action):
    """Выполняет разрешённое действие через infinityos-optimizer."""
    from . import optimizer
    result = optimizer.service_action(QDRANT_UNIT, action)
    if not result.get("ok"):
        _QDRANT["last_error"] = str(result.get("error") or "systemctl failed")
        return False
    _QDRANT["last_error"] = ""
    _invalidate_availability()
    return True


def _qdrant_touch():
    _QDRANT["last_used"] = time.monotonic()
    _start_qdrant_watchdog()


def _start_qdrant_watchdog():
    with _QDRANT["lock"]:
        if _QDRANT["watchdog"]:
            return
        _QDRANT["watchdog"] = True
    threading.Thread(
        target=_qdrant_idle_worker,
        name="infinity-qdrant-idle",
        daemon=True,
    ).start()


def _qdrant_idle_worker():
    interval = max(15.0, min(60.0, QDRANT_IDLE_SECONDS / 4.0))
    while True:
        time.sleep(interval)
        try:
            if not _is_local_qdrant():
                continue
            if (_SOURCE_JOB.get("running") or _REFRESH_RUNNING
                    or _EMBED.get("busy")):
                continue
            idle = time.monotonic() - float(_QDRANT.get("last_used") or 0.0)
            if idle < QDRANT_IDLE_SECONDS:
                continue
            if not _qdrant_service_active():
                continue
            _qdrant_service("stop")
        except Exception:
            # A background stop must never take the shell down.
            continue


def start_lifecycle():
    """Запускает сторож простоя; вызывается из server.main()."""
    if _is_local_qdrant():
        _QDRANT["last_used"] = time.monotonic()
    _start_qdrant_watchdog()


def ensure_running(timeout=None, conn=None, require_enabled=True):
    """Гарантирует живой локальный Qdrant для реальной операции.

    Возвращает False, если knowledge выключен, сервер внешний и недоступен,
    либо systemd не смог запустить qdrant.service. Статус-проверки этот
    метод не вызывают, поэтому открытая карточка настроек не будит сервис.
    """
    if require_enabled and not bool(_cfg().get("enabled", True)):
        return False
    conn = conn or _conn()
    if not _is_local_qdrant(conn):
        return available(timeout=min(2.0, float(timeout or 2.0)))
    if available(timeout=0.4):
        _qdrant_touch()
        return True
    owner = False
    with _QDRANT["lock"]:
        if not _QDRANT["starting"]:
            _QDRANT["starting"] = True
            owner = True
    started = True
    if owner:
        try:
            started = _qdrant_service("start")
        finally:
            with _QDRANT["lock"]:
                _QDRANT["starting"] = False
    if owner and not started:
        return False
    _invalidate_availability()
    deadline = time.monotonic() + max(
        3.0, float(timeout or QDRANT_START_TIMEOUT))
    while time.monotonic() < deadline:
        if available(timeout=0.5):
            _qdrant_touch()
            return True
        time.sleep(0.25)
    return False


def lifecycle_status():
    """Состояние ленивого сервиса для карточки настроек."""
    local = _is_local_qdrant()
    return {
        "lazy": local,
        "unit": QDRANT_UNIT if local else "",
        "active": _qdrant_service_active() if local else None,
        "starting": bool(_QDRANT.get("starting")),
        "idle_seconds": round(max(
            0.0, time.monotonic() - float(_QDRANT.get("last_used") or 0.0)
        ), 1) if local else 0,
        "idle_timeout": QDRANT_IDLE_SECONDS if local else 0,
        "last_error": str(_QDRANT.get("last_error") or ""),
    }


class KnowledgeError(Exception):
    """Ожидаемая ошибка базы знаний (показывается пользователю как есть)."""


# ── настройки и пути ────────────────────────────────────────────────────
def _cfg():
    config = core.load_config() or {}
    data = config.get("knowledge")
    if not isinstance(data, dict):
        data = {}
    base = {
        "enabled": True,
        # backend: "qdrant" — локальный Qdrant (по умолчанию) или
        # "custom" — любой сервер, реализующий тот же REST-контракт
        # (/healthz, /collections/{name}/points/*). Так пользователь может
        # подключить свой сервис, указав адрес, ключ и заголовок авторизации.
        "backend": "qdrant",
        "url": "http://127.0.0.1:6333",
        "api_key": "",
        "auth_header": "api-key",
        "auth_prefix": "",
        "path_prefix": "",
        "collection": "infinityos",
        "embed_model": DEFAULT_MODEL,
        "embed_port": 8093,
        "embed_device": "cpu",
        "embed_local_only": True,
        "auto_index": True,
        "auto_notes": True,
        "notes_scope": "all",
        "notes_folder": "",
        # Какие источники включать в общую индексацию. Раньше база знаний
        # умела только заметки (авто) и ручное добавление книг/ZIM.
        "index_notes": True,
        "index_books": False,
        "index_zim": False,
        "index_settings": True,
        "full_index": False,
        "refresh_mode": "save",
        "last_refresh": 0,
        "scope": "shared",
        "chunk_size": 900,
        "chunk_overlap": 150,
    }
    for key, value in data.items():
        if value is not None:
            base[key] = value
    return base


def save_options(patch):
    """Сохраняет настройки индексации: источники, авто-заметки, расписание."""
    patch = patch or {}
    data = {}
    if "auto_index" in patch:
        data["auto_index"] = bool(patch.get("auto_index"))
    if "auto_notes" in patch:
        data["auto_notes"] = bool(patch.get("auto_notes"))
    if "notes_scope" in patch:
        data["notes_scope"] = "folder" if str(patch.get("notes_scope")) == "folder" else "all"
    if "notes_folder" in patch:
        data["notes_folder"] = str(patch.get("notes_folder") or "").strip().strip("/")
    for key in ("index_notes", "index_books", "index_zim", "index_settings",
                "full_index"):
        if key in patch:
            data[key] = bool(patch.get(key))
    if "refresh_mode" in patch:
        data["refresh_mode"] = "daily" if str(patch.get("refresh_mode")) == "daily" else "save"
    # Подключение к векторному серверу: Qdrant или произвольный совместимый.
    if "backend" in patch:
        data["backend"] = "custom" if str(patch.get("backend")).lower() == "custom" else "qdrant"
    if "url" in patch:
        url = str(patch.get("url") or "").strip().rstrip("/")
        if url and "://" not in url:
            url = "http://" + url
        parts = urllib.parse.urlsplit(url)
        if url and parts.scheme not in ("http", "https"):
            return {"ok": False, "error": "Адрес должен начинаться с http:// или https://"}
        data["url"] = url
    for key in ("api_key", "auth_header", "auth_prefix", "path_prefix", "collection"):
        if key in patch:
            data[key] = str(patch.get(key) or "").strip()
    if "collection" in data:
        data["collection"] = re.sub(r"[^a-zA-Z0-9_-]+", "_",
                                    data["collection"] or "infinityos").strip("_") or "infinityos"
    if data:
        core.save_config({"knowledge": data})
    return {"ok": True, "config": _cfg(), "sources": sources()}


SOURCE_DEFS = (
    ("notes", "Заметки", "index_notes"),
    ("books", "Книги", "index_books"),
    ("zim", "ZIM-архивы", "index_zim"),
    ("settings", "Настройки оболочки", "index_settings"),
)

# Соответствие переключателей источников (SOURCE_DEFS) значениям payload.source,
# которые реально пишутся в Qdrant. У книг два вида чанков («book» — сам файл,
# «article» — глава/статья из epub/pdf). «file» и «text» не входят в
# переключатели: это материалы, добавленные вручную, и они ищутся всегда.
SOURCE_PAYLOAD = {
    "notes": ("note",),
    "books": ("book", "article"),
    "zim": ("zim",),
    "settings": ("settings",),
}
SOURCE_PAYLOAD_ALWAYS = ("file", "text", "chat")


def sources():
    """Список источников с текущим выбором — для центра управления."""
    cfg = _cfg()
    return [
        {"id": source, "label": label,
         "enabled": bool(cfg.get(key, source == "notes"))}
        for source, label, key in SOURCE_DEFS
    ]


def selected_sources():
    return [item["id"] for item in sources() if item["enabled"]]


def _norm_folder(value):
    """Канонизирует имя папки: пустая/«inbox» = «Входящие»."""
    v = str(value or "").strip().strip("/")
    if v.lower() in ("", "inbox", "входящие"):
        return ""
    return v


def note_allowed(note):
    """Нужно ли автоиндексировать заметку по текущим настройкам."""
    cfg = _cfg()
    if not bool(cfg.get("auto_index", True)) or not bool(cfg.get("auto_notes", True)):
        return False
    scope = str(cfg.get("notes_scope") or "all")
    if scope != "folder":
        return True
    folder = _norm_folder(cfg.get("notes_folder"))
    note_folder = _norm_folder((note or {}).get("folder"))
    if not folder:
        # Пустая папка — это «Входящие», а не «всё подряд». Раньше здесь
        # возвращалось True, и режим «только папка» индексировал весь архив.
        return note_folder == ""
    return note_folder == folder or note_folder.startswith(folder + "/")


def refresh_on_save():
    """Нужно ли переиндексировать заметку сразу при сохранении."""
    return str(_cfg().get("refresh_mode") or "save") != "daily"


def index_note(note_id, note=None):
    """Индексирует заметку (best-effort; ошибки не ломают сохранение)."""
    try:
        if note is None:
            note = notes.get_full(str(note_id)) or {}
        if note.get("error") or not note:
            return {"ok": False, "skipped": True}
        if not note_allowed(note):
            return {"ok": False, "skipped": True, "reason": "not-allowed"}
        if not ensure_running(timeout=8.0):
            return {"ok": False, "skipped": True, "reason": "qdrant-down"}
        return add("note", str(note.get("id") or note_id),
                   note.get("title") or "", _cfg().get("scope"))
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


def refresh_due():
    """Пора ли обновлять базу по расписанию (раз в сутки)."""
    cfg = _cfg()
    if str(cfg.get("refresh_mode") or "save") != "daily":
        return False
    try:
        last = float(cfg.get("last_refresh") or 0)
    except (TypeError, ValueError):
        last = 0
    return (time.time() - last) >= 86400


def _daily_refresh_worker():
    """Переиндексирует заметки по расписанию (раз в сутки)."""
    global _REFRESH_RUNNING
    try:
        rows = notes.list_notes(limit=0) or []
        done = 0
        for row in rows:
            if not note_allowed(row):
                continue
            try:
                add("note", str(row.get("id")), row.get("title") or "",
                    _cfg().get("scope"))
                done += 1
            except Exception:
                continue
        core.save_config({"knowledge": {"last_refresh": int(time.time())}})
        return done
    finally:
        _REFRESH_RUNNING = False


def mark_refreshed():
    core.save_config({"knowledge": {"last_refresh": int(time.time())}})


def daily_refresh():
    """Запускает фоновое суточное обновление, если оно назрело."""
    if not refresh_due():
        return False
    return refresh_async()


def refresh_async():
    """Запустить переиндексацию в фоне (не блокируя HTTP-запрос)."""
    global _REFRESH_RUNNING
    if _REFRESH_RUNNING:
        return False
    _REFRESH_RUNNING = True
    try:
        thread = threading.Thread(target=_daily_refresh_worker,
                                  name="kb-daily-refresh", daemon=True)
        thread.start()
    except Exception:
        _REFRESH_RUNNING = False
        return False
    return True


def models_dir():
    override = os.environ.get("INFINITYOS_MODELS_DIR")
    if override:
        return Path(override)
    return Path("/usr/share/infinityos/models")


def model_path():
    """Ищет модель сначала в образе, затем в кэше пользователя.

    В образе модель лежит в /usr/share/infinityos/models (только чтение).
    Если её там нет (сборка без модели или ручная замена), скачивание идёт
    в ~/.cache/infinityos/knowledge — туда пользователь писать может.
    """
    name = str(_cfg().get("embed_model") or DEFAULT_MODEL)
    candidate = Path(name)
    if candidate.is_absolute():
        return candidate
    packaged = models_dir() / name
    if packaged.is_file():
        return packaged
    cached = Path(os.path.expanduser("~/.cache/infinityos/knowledge")) / name
    if cached.is_file():
        return cached
    return packaged


def download_target():
    """Куда качать модель: в образ, если он writable, иначе в кэш пользователя."""
    name = str(_cfg().get("embed_model") or DEFAULT_MODEL)
    candidate = Path(name)
    if candidate.is_absolute():
        return candidate
    packaged = models_dir()
    try:
        if packaged.is_dir() and os.access(str(packaged), os.W_OK):
            return packaged / name
    except OSError:
        pass
    return Path(os.path.expanduser("~/.cache/infinityos/knowledge")) / name


def cache_dir():
    path = Path(os.path.expanduser("~/.cache/infinityos/knowledge"))
    path.mkdir(parents=True, exist_ok=True)
    return path


LOCAL_HOSTS = ("127.0.0.1", "localhost", "::1")


def _conn(overrides=None):
    """Параметры подключения: backend, адрес, ключ, префикс пути.

    `overrides` нужен кнопке «Проверить подключение»: она проверяет ещё не
    сохранённые значения, не записывая их в конфиг.
    """
    cfg = _cfg()
    data = {
        "backend": "custom" if str(cfg.get("backend") or "").lower() == "custom" else "qdrant",
        "url": str(cfg.get("url") or "").strip(),
        "api_key": str(cfg.get("api_key") or "").strip(),
        "auth_header": str(cfg.get("auth_header") or "api-key").strip() or "api-key",
        "auth_prefix": str(cfg.get("auth_prefix") or ""),
        "path_prefix": str(cfg.get("path_prefix") or "").strip(),
    }
    for key, value in (overrides or {}).items():
        if key in data and value is not None:
            data[key] = str(value).strip()
    if str(data["backend"]).lower() == "custom":
        data["backend"] = "custom"
    else:
        data["backend"] = "qdrant"
    data["auth_header"] = data["auth_header"] or "api-key"
    return data


def _qurl(conn=None):
    """Базовый адрес REST-API с учётом префикса пути.

    Для `backend: qdrant` разрешён только локальный адрес: это сервис образа,
    и обращаться по чужому URL от его имени нельзя. Для `backend: custom`
    адрес произвольный — пользователь сам подключил свой сервер.
    """
    conn = conn or _conn()
    url = str(conn.get("url") or "").strip().rstrip("/")
    if url and "://" not in url:
        url = "http://" + url
    parts = urllib.parse.urlsplit(url)
    if parts.scheme not in ("http", "https"):
        raise KnowledgeError("Адрес базы знаний должен начинаться с http:// или https://")
    if not parts.hostname:
        raise KnowledgeError("В адресе базы знаний нет имени хоста")
    if conn.get("backend") != "custom" and parts.hostname not in LOCAL_HOSTS:
        raise KnowledgeError(
            "Для встроенного Qdrant разрешён только локальный адрес. "
            "Внешний сервер подключите как «Свой сервер».")
    prefix = str(conn.get("path_prefix") or "").strip()
    if prefix and prefix != "/":
        prefix = "/" + prefix.strip("/")
        url += prefix
    return url


def _auth_headers(conn=None):
    """Заголовок авторизации: пустой ключ — без заголовка.

    Qdrant ждёт `api-key: <ключ>`, но многие шлюзы используют
    `Authorization: Bearer <ключ>` — поэтому имя и префикс настраиваются.
    """
    conn = conn or _conn()
    key = str(conn.get("api_key") or "")
    if not key:
        return {}
    name = str(conn.get("auth_header") or "api-key")
    prefix = str(conn.get("auth_prefix") or "")
    return {name: (prefix + key) if prefix else key}


def _collection(scope):
    scope = scope if scope in SCOPES else "shared"
    base = re.sub(r"[^a-zA-Z0-9_-]+", "_", str(_cfg().get("collection") or "infinityos"))
    return "%s_%s" % (base.strip("_") or "infinityos", scope)


# ── HTTP ────────────────────────────────────────────────────────────────
def _http(method, url, payload=None, timeout=4.0, headers=None):
    data = None
    extra = dict(headers or {})
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        extra["Content-Type"] = "application/json"
    request = urllib.request.Request(url, data=data, method=method)
    for key, value in extra.items():
        request.add_header(key, value)
    with urllib.request.urlopen(request, timeout=timeout) as response:
        raw = response.read()
    if not raw:
        return {}
    try:
        return json.loads(raw.decode("utf-8", "replace"))
    except ValueError:
        return {"raw": raw.decode("utf-8", "replace")[:400]}


def _q(method, path, payload=None, timeout=4.0, conn=None):
    conn = conn or _conn()
    try:
        return _http(method, _qurl(conn) + path, payload, timeout,
                     headers=_auth_headers(conn))
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", "replace")
        try:
            parsed = json.loads(body)
            message = ((parsed.get("status") or {}).get("error")
                       or parsed.get("error") or parsed.get("detail") or body[:200])
        except (ValueError, AttributeError):
            message = body[:200]
        label = "Qdrant" if conn.get("backend") != "custom" else "Сервер базы знаний"
        raise KnowledgeError(str(message or "%s вернул ошибку %s" % (label, exc.code)))
    except (urllib.error.URLError, OSError) as exc:
        reason = getattr(exc, "reason", exc)
        if conn.get("backend") == "custom":
            raise KnowledgeError("Сервер базы знаний недоступен (%s)" % reason)
        raise KnowledgeError("Qdrant недоступен (%s). Запустите qdrant.service" % reason)


def available(timeout=1.5):
    """Проверка живости бэкенда.

    Классический Qdrant отвечает на `/healthz`, но кастомный сервер может
    реализовывать только REST-контракт. Поэтому пробуем три адреса подряд —
    это дешевле, чем требовать от пользователя «правильный» health-эндпоинт.

    Результат кэшируется на 3 секунды: карточка настроек, чат и мини-виджет
    агента спрашивают статус почти одновременно, и без кэша недоступный
    внешний сервер заставлял бы каждого ждать полный таймаут.
    """
    conn = _conn()
    material = "|".join(str(conn.get(key) or "") for key in
                        ("backend", "url", "path_prefix", "api_key",
                         "auth_header", "auth_prefix"))
    cache_key = hashlib.sha1(material.encode("utf-8")).hexdigest()
    now = time.monotonic()
    with _AVAIL_LOCK:
        if _AVAIL["key"] == cache_key and now - _AVAIL["ts"] < 3.0:
            return _AVAIL["ok"]
    # Do not pay three HTTP timeouts when the local unit is simply stopped:
    # settings and the AI card probe this method while Qdrant is asleep.
    if _is_local_qdrant(conn) and not _qdrant_service_active():
        with _AVAIL_LOCK:
            _AVAIL.update(key=cache_key, ts=time.monotonic(), ok=False)
        return False
    ok = False
    for path in ("/healthz", "/collections", "/"):
        try:
            _q("GET", path, None, timeout, conn=conn)
            ok = True
            break
        except KnowledgeError:
            continue
    with _AVAIL_LOCK:
        _AVAIL.update(key=cache_key, ts=time.monotonic(), ok=ok)
    return ok


def backend_info():
    """Что реально используется — для карточки настроек (без секретов)."""
    conn = _conn()
    try:
        url = _qurl(conn)
        error = ""
    except KnowledgeError as exc:
        url = str(conn.get("url") or "")
        error = str(exc)
    return {
        "backend": conn["backend"],
        "url": url,
        "configured_url": conn["url"],
        "auth": bool(conn["api_key"]),
        "auth_header": conn["auth_header"],
        "auth_prefix": conn["auth_prefix"],
        "path_prefix": conn["path_prefix"],
        "collection": _collection("shared"),
        "local_only": conn["backend"] != "custom",
        "error": error,
    }


def test_backend(overrides=None):
    """Проверка подключения без сохранения настроек.

    Возвращает `ok` и то, какой адрес ответил первым, — так пользователь
    видит, что именно подключено, а не абстрактное «не работает».
    """
    conn = _conn(overrides)
    try:
        base = _qurl(conn)
    except KnowledgeError as exc:
        return {"ok": False, "backend": conn["backend"],
                "url": str(conn.get("url") or ""), "error": str(exc), "tried": []}
    if _is_local_qdrant(conn) and not ensure_running(
            timeout=10.0, conn=conn, require_enabled=False):
        return {"ok": False, "backend": conn["backend"], "url": base,
                "error": "Qdrant не запустился. Проверьте qdrant.service",
                "tried": []}
    headers = _auth_headers(conn)
    tried = []
    last_error = ""
    for path in ("/healthz", "/collections", "/"):
        try:
            data = _http("GET", base + path, None, 4.0, headers=headers)
        except urllib.error.HTTPError as exc:
            tried.append(path)
            last_error = "HTTP %s на %s" % (exc.code, path)
            if exc.code in (401, 403):
                last_error = ("HTTP %s — сервер требует авторизацию; "
                              "проверьте ключ и заголовок" % exc.code)
                break
            continue
        except (urllib.error.URLError, OSError) as exc:
            tried.append(path)
            reason = getattr(exc, "reason", exc)
            last_error = "нет соединения с %s (%s)" % (base, reason)
            continue
        tried.append(path)
        version = ""
        if isinstance(data, dict):
            version = str(data.get("version") or "")
            result = data.get("result")
            if not version and isinstance(result, dict):
                version = str(result.get("version") or "")
        return {"ok": True, "backend": conn["backend"], "url": base,
                "auth": bool(conn["api_key"]), "path": path,
                "version": version, "tried": tried}
    return {"ok": False, "backend": conn["backend"], "url": base,
            "auth": bool(conn["api_key"]),
            "error": last_error or "сервер не ответил ни на один адрес",
            "tried": tried}


# ── коллекции ───────────────────────────────────────────────────────────
def ensure_collection(scope):
    name = _collection(scope)
    try:
        _q("GET", "/collections/" + name)
        return name
    except KnowledgeError:
        pass
    try:
        _q("PUT", "/collections/" + name, {
            "vectors": {"size": VECTOR_SIZE, "distance": "Cosine"},
            "optimizers_config": {"default_segment_number": 2},
        }, timeout=15)
    except KnowledgeError as exc:
        if "already exists" not in str(exc).lower():
            raise
    return name


def stats(scope=None):
    """Сколько точек в коллекциях — для карточки настроек."""
    result = {}
    scopes = [scope] if scope in SCOPES else list(SCOPES)
    if not available():
        return {item: None for item in scopes}
    for item in scopes:
        name = _collection(item)
        try:
            data = _q("GET", "/collections/" + name, None, 2.0)
            result[item] = int((data.get("result") or {}).get("points_count") or 0)
        except KnowledgeError:
            result[item] = None
    return result


def clear(scope):
    """Полностью очищает область: удаляем коллекцию и создаём заново.

    Удаление всех точек пустым фильтром поддерживается не во всех версиях
    Qdrant, а пересоздание коллекции работает всегда и заодно сбрасывает
    индексы. Данные локальные, так что это безопасно.
    """
    if not ensure_running(timeout=10.0):
        return {"ok": False, "error": "Qdrant не запустился. Проверьте qdrant.service"}
    _qdrant_touch()
    name = _collection(scope)
    try:
        _q("DELETE", "/collections/" + name, None, timeout=30)
    except KnowledgeError as exc:
        message = str(exc).lower()
        if "not found" in message or "doesn't exist" in message or "does not exist" in message:
            return {"ok": True, "scope": scope, "cleared": False}
        raise
    ensure_collection(scope)
    return {"ok": True, "scope": scope, "cleared": True}


# ── эмбеддинги ──────────────────────────────────────────────────────────
def _find_llama_server():
    for name in ("llama-server", "llama-server.exe"):
        found = shutil.which(name)
        if found:
            return found
    for candidate in ("/usr/bin/llama-server", "/usr/local/bin/llama-server"):
        if os.path.isfile(candidate) and os.access(candidate, os.X_OK):
            return candidate
    return ""


def _embed_url():
    port = int(_cfg().get("embed_port") or 8093)
    return "http://127.0.0.1:%d" % port


def _embed_alive(timeout=1.0):
    try:
        _http("GET", _embed_url() + "/health", None, timeout)
        return True
    except Exception:
        return False


def _embed_log_path():
    return cache_dir() / "llama-embed.log"


def _embed_pid_path():
    return cache_dir() / "llama-embed.pid"


def _embed_stop():
    with _LOCK:
        proc = _EMBED.get("proc")
        if proc is not None and proc.poll() is None:
            try:
                proc.terminate()
                proc.wait(timeout=5)
            except Exception:
                try:
                    proc.kill()
                except Exception:
                    pass
        _EMBED["proc"] = None
        _EMBED["pid"] = 0
        try:
            _embed_pid_path().unlink()
        except OSError:
            pass


def embed_start(wait=45):
    """Поднимает llama-server в режиме эмбеддингов. Возвращает порт."""
    binary = _find_llama_server()
    if not binary:
        raise KnowledgeError("llama-server не найден в системе")
    model = model_path()
    if not model.is_file():
        raise KnowledgeError(
            "Модель эмбеддингов не найдена: %s. Скачайте её в Настройках → База знаний"
            % model)
    if _embed_alive():
        return _embed_url()

    with _LOCK:
        # Повторная проверка под замком: два параллельных запроса не должны
        # поднять два llama-server на одном порту.
        if _embed_alive():
            return _embed_url()
        log = open(_embed_log_path(), "ab")
        cmd = [
            binary, "-m", str(model),
            "--embeddings", "--pooling", "mean",
            "--host", "127.0.0.1", "--port", str(int(_cfg().get("embed_port") or 8093)),
            "-c", "2048", "--threads", str(max(1, (os.cpu_count() or 4) // 2)),
            # GGUF multilingual-e5-small не содержит token_type_count; без этого
            # llama.cpp падает с «bert model needs to define token type count»
            # и модель не загружается вообще. Для BERT-эмбеддеров значение 2.
            "--override-kv", "tokenizer.ggml.token_type_count=int:2",
        ]
        if str(_cfg().get("embed_device") or "cpu") == "gpu":
            cmd += ["-ngl", "99"]
        env = dict(os.environ)
        env.setdefault("LLAMA_LOG_LEVEL", "error")
        try:
            proc = subprocess.Popen(cmd, stdout=log, stderr=log, stdin=subprocess.DEVNULL,
                                    env=env, start_new_session=True)
        except OSError as exc:
            log.close()
            raise KnowledgeError("Не удалось запустить llama-server: %s" % exc)
        _EMBED["proc"] = proc
        _EMBED["pid"] = proc.pid
        _EMBED["last_error"] = ""
        try:
            _embed_pid_path().write_text(str(proc.pid), encoding="utf-8")
        except OSError:
            pass

    deadline = time.time() + max(5, int(wait))
    while time.time() < deadline:
        if _embed_alive():
            return _embed_url()
        proc = _EMBED.get("proc")
        if proc is not None and proc.poll() is not None:
            tail = _tail_log()
            _EMBED["last_error"] = tail or "llama-server завершился при запуске"
            _EMBED["proc"] = None
            raise KnowledgeError("Модель эмбеддингов не запустилась: " + _EMBED["last_error"])
        time.sleep(0.4)
    raise KnowledgeError("Модель эмбеддингов не ответила за %d с" % int(wait))


def _tail_log(limit=400):
    try:
        data = _embed_log_path().read_bytes()[-4096:]
        text = data.decode("utf-8", "replace").strip()
        return text[-limit:]
    except OSError:
        return ""


def _normalize(vector):
    total = sum(value * value for value in vector) ** 0.5
    if total <= 0:
        return vector
    return [value / total for value in vector]


def embed_texts(texts, kind="passage"):
    """Считает векторы для списка текстов. kind: passage|query."""
    texts = [str(item or "")[:4000] for item in texts]
    if not texts:
        return []
    prefix = "query: " if kind == "query" else "passage: "
    embed_start()
    vectors = []
    batch = 8
    started = time.time()
    with _LOCK:
        _EMBED["busy"] = True
        _EMBED["last_op"] = "эмбеддинги"
        _EMBED["total"] = len(texts)
        _EMBED["processed"] = 0
    try:
        for start in range(0, len(texts), batch):
            part = texts[start:start + batch]
            payload = {"input": [prefix + text for text in part], "model": "e5"}
            try:
                data = _http("POST", _embed_url() + "/v1/embeddings", payload, timeout=180)
                got = [row.get("embedding") for row in (data.get("data") or [])]
            except Exception:
                # Старый формат llama.cpp: по одному тексту на запрос.
                got = []
                for text in part:
                    data = _http("POST", _embed_url() + "/embedding",
                                 {"content": prefix + text}, timeout=180)
                    vector = data.get("embedding")
                    if not vector and isinstance(data.get("data"), list):
                        first = data["data"][0] if data["data"] else {}
                        vector = first.get("embedding") if isinstance(first, dict) else None
                    got.append(vector)
            if len(got) != len(part):
                raise KnowledgeError("Модель вернула %d векторов вместо %d"
                                     % (len(got), len(part)))
            for vector in got:
                if not vector:
                    raise KnowledgeError("Модель вернула пустой вектор")
                elif len(vector) != VECTOR_SIZE:
                    raise KnowledgeError(
                        "Модель вернула вектор размерности %d, ожидалось %d"
                        % (len(vector), VECTOR_SIZE))
                vectors.append(_normalize([float(x) for x in vector]))
            with _LOCK:
                _EMBED["processed"] = start + len(part)
                _EMBED["current_text"] = part[-1][:60]
        return vectors
    finally:
        with _LOCK:
            _EMBED["busy"] = False
            _EMBED["last_duration"] = round(time.time() - started, 2)
            _EMBED["processed"] = len(texts)


def embed_info():
    cfg = _cfg()
    model = model_path()
    present = model.is_file()
    loaded = _embed_alive()
    return {
        "ok": True,
        "engine": "llama.cpp",
        "model": model.name,
        "model_path": str(model),
        "present": present,
        "loaded": loaded,
        "cache_dir": str(model.parent if present else download_target().parent),
        "local_only": bool(cfg.get("embed_local_only", True)),
        "device": "gpu" if str(cfg.get("embed_device")) == "gpu" else "cpu",
        "cuda_available": _cuda_available(),
        "fastembed_available": None,
        "last_error": _EMBED.get("last_error") or "",
        "busy": bool(_EMBED.get("busy")),
        "last_op": _EMBED.get("last_op") or "",
        "current_text": _EMBED.get("current_text") or "",
        "total": int(_EMBED.get("total") or 0),
        "processed": int(_EMBED.get("processed") or 0),
        "last_duration": _EMBED.get("last_duration") or 0,
        "scope": cfg.get("scope") or "shared",
        "stats": stats(),
        "qdrant": available(),
    }


def _cuda_available():
    try:
        return bool(shutil.which("nvidia-smi"))
    except Exception:
        return False


def embed_config(patch):
    patch = patch or {}
    data = {}
    if "embed_local_only" in patch:
        data["embed_local_only"] = bool(patch.get("embed_local_only"))
    if "embed_device" in patch:
        device = "gpu" if str(patch.get("embed_device")) == "gpu" else "cpu"
        if device != _cfg().get("embed_device"):
            _embed_stop()
        data["embed_device"] = device
    if data:
        core.save_config({"knowledge": data})
    return {"ok": True, "embed": embed_info()}


def download_status():
    with _LOCK:
        return dict(_DOWNLOAD)


def download_model():
    cfg = _cfg()
    model = model_path()
    if model.is_file():
        return {"ok": True, "already": True, "path": str(model)}
    if not bool(cfg.get("embed_local_only", True)):
        raise KnowledgeError("Скачивание выключено: разрешён только локальный режим")
    with _LOCK:
        if _DOWNLOAD.get("running"):
            return {"ok": True, "started": True}
        _DOWNLOAD.update({"running": True, "stage": "Подготовка…", "downloaded": 0,
                          "total": 0, "progress": 0, "error": ""})
    thread = threading.Thread(target=_download_worker, name="embed-download", daemon=True)
    thread.start()
    return {"ok": True, "started": True, "path": str(download_target())}


def _download_worker():
    target = download_target()
    try:
        target.parent.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        with _LOCK:
            _DOWNLOAD.update({"running": False, "stage": "Ошибка",
                              "error": "Нет доступа к папке модели: %s" % exc,
                              "progress": None})
        return
    part = target.with_suffix(target.suffix + ".part")

    def report(stage, downloaded=0, total=0, progress=None):
        with _LOCK:
            _DOWNLOAD["stage"] = stage
            _DOWNLOAD["downloaded"] = downloaded
            _DOWNLOAD["total"] = total
            _DOWNLOAD["progress"] = progress

    try:
        report("Скачивание модели…", 0, 0, 0)
        request = urllib.request.Request(MODEL_URL, headers={"User-Agent": "InfinityOS"})
        with urllib.request.urlopen(request, timeout=60) as response, open(part, "wb") as fh:
            total = int(response.headers.get("Content-Length") or 0)
            downloaded = 0
            while True:
                chunk = response.read(262144)
                if not chunk:
                    break
                fh.write(chunk)
                downloaded += len(chunk)
                pct = int(downloaded * 100 / total) if total else None
                report("Скачивание модели…", downloaded, total, pct)
        report("Проверка SHA256…", downloaded, total, 100)
        digest = hashlib.sha256(part.read_bytes()).hexdigest()
        if MODEL_SHA256 and digest != MODEL_SHA256:
            part.unlink(missing_ok=True)
            raise KnowledgeError("Контрольная сумма модели не совпала")
        os.replace(part, target)
        with _LOCK:
            _DOWNLOAD.update({"running": False, "stage": "Готово", "progress": 100,
                              "error": ""})
    except Exception as exc:
        try:
            part.unlink(missing_ok=True)
        except OSError:
            pass
        with _LOCK:
            _DOWNLOAD.update({"running": False, "stage": "Ошибка",
                              "error": str(exc), "progress": None})


# ── извлечение текста ───────────────────────────────────────────────────
_TAG_RE = re.compile(r"<[^>]+>")
_SCRIPT_RE = re.compile(r"<(script|style)[^>]*>.*?</\1>", re.I | re.S)
_BLOCK_RE = re.compile(r"<\s*(br|/p|/div|/li|/h[1-6]|/tr|/section|/article)\s*/?\s*>", re.I)


def html_to_text(value):
    text = str(value or "")
    if not text:
        return ""
    text = _SCRIPT_RE.sub(" ", text)
    text = _BLOCK_RE.sub("\n", text)
    text = _TAG_RE.sub(" ", text)
    text = _html.unescape(text)
    text = text.replace("\xa0", " ")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n\s*\n+", "\n\n", text)
    return text.strip()


def chunk_text(text, size=None, overlap=None):
    cfg = _cfg()
    size = int(size or cfg.get("chunk_size") or 900)
    overlap = int(overlap if overlap is not None else (cfg.get("chunk_overlap") or 150))
    size = max(200, size)
    overlap = max(0, min(overlap, size // 2))
    text = re.sub(r"[ \t]+", " ", str(text or "")).strip()
    if not text:
        return []
    chunks = []
    start = 0
    length = len(text)
    while start < length:
        end = min(length, start + size)
        if end < length:
            window_start = start + size // 2
            cut = -1
            for mark in ("\n\n", "\n", ". ", "! ", "? ", "; "):
                found = text.rfind(mark, window_start, end)
                if found > cut:
                    cut = found
            if cut > window_start:
                end = cut + 1
        piece = text[start:end].strip()
        if piece:
            chunks.append(piece)
        if end >= length:
            break
        start = max(start + 1, end - overlap)
    return chunks


def _zim_article(ident):
    """Понимает и /zim/view?file=…&path=…, и id=файл:путь."""
    raw = str(ident or "")
    if raw.startswith("/zim/view"):
        parts = urllib.parse.parse_qs(urllib.parse.urlsplit(raw).query)
        file_value = (parts.get("file") or parts.get("wiki") or [""])[0]
        path = (parts.get("path") or [""])[0]
        return file_value, path
    if ":" in raw:
        head, tail = raw.split(":", 1)
        if head.lower().endswith(".zim") or os.path.sep in head:
            return head, tail
    return "", raw


_SECRET_KEYS = ("api_key", "token", "password", "secret", "passphrase")


def _redact(value):
    """Убирает секреты из конфигурации перед индексацией.

    Настройки содержат ключи AI-провайдеров. Даже локальная база не должна
    хранить их в открытом виде, поэтому значения таких полей заменяются.
    """
    if isinstance(value, dict):
        out = {}
        for key, item in value.items():
            if any(part in str(key).lower() for part in _SECRET_KEYS):
                out[key] = "***"
            else:
                out[key] = _redact(item)
        return out
    if isinstance(value, list):
        return [_redact(item) for item in value]
    return value


def _settings_docs():
    """Документы из настроек: оболочка + пользовательские JSON-конфиги."""
    docs = []
    try:
        cfg = core.load_config() or {}
    except Exception:
        cfg = {}
    if cfg:
        usable = {key: cfg.get(key) for key in (
            "theme", "appearance", "window", "panel", "menu", "hotkeys",
            "agent", "ai", "knowledge", "media", "miniplayer", "widgets",
        ) if key in cfg}
        docs.append(("Настройки InfinityOS",
                     json.dumps(_redact(usable), ensure_ascii=False, indent=2)))
    try:
        paths = sorted(core.CONFIG_DIR.glob("*.json"))
    except OSError:
        paths = []
    for path in paths:
        if path == core.CONFIG_PATH:
            continue
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        text = json.dumps(_redact(payload), ensure_ascii=False, indent=2)
        if text.strip() in ("{}", "[]", "null", '""'):
            continue
        docs.append(("Настройки: %s" % path.stem, text))
    return docs or [("Настройки InfinityOS", "")]


def _extract(source, ident, title):
    """Возвращает список (заголовок, текст) для индексации."""
    source = str(source or "").strip().lower()
    ident = str(ident or "").strip()
    title = str(title or "").strip()
    if not ident:
        raise KnowledgeError("Не указан идентификатор материала")

    if source == "note":
        note = notes.get_full(ident) or {}
        if note.get("error"):
            raise KnowledgeError("Заметка не найдена")
        body = note.get("content")
        if body is None:
            body = note.get("body") or ""
        text = "%s\n\n%s" % (note.get("title") or "", html_to_text(body))
        return [(note.get("title") or title or "Заметка", text)]

    if source in ("book", "article"):
        data = books_mod.open_book(ident)
        if not data:
            path = Path(os.path.expanduser(ident))
            if path.is_file():
                data = books_mod.open_book(books_mod._book_id(str(path)))
        if not data:
            raise KnowledgeError("Книга не найдена — обновите список в «Книгах»")
        if data.get("error"):
            raise KnowledgeError(data["error"])
        docs = []
        for chapter in data.get("chapters") or []:
            body = html_to_text(chapter.get("html") or "")
            if body:
                docs.append((chapter.get("title") or title or "Глава", body))
        if not docs:
            book = data.get("book") or {}
            return [(title or book.get("title") or ident, "")]
        book_title = title or (data.get("book") or {}).get("title") or ""
        if book_title:
            docs = [("%s — %s" % (book_title, head) if head else book_title, body)
                    for head, body in docs]
        return docs

    if source == "zim":
        file_value, path = _zim_article(ident)
        if not file_value:
            raise KnowledgeError("Не удалось разобрать ссылку на статью ZIM")
        data = zim_mod.entry(file_value, path) or {}
        if data.get("error"):
            raise KnowledgeError(data["error"])
        return [(data.get("title") or title or path,
                 html_to_text(data.get("content") or ""))]

    if source == "html":
        path = Path(os.path.expanduser(ident))
        if not path.is_file():
            raise KnowledgeError("Файл не найден: %s" % path)
        if path.stat().st_size > 32 * 1024 * 1024:
            raise KnowledgeError("Файл больше 32 МБ - проиндексируйте часть текста")
        raw = path.read_bytes()[:4 * 1024 * 1024].decode("utf-8", "replace")
        return [(title or path.name, html_to_text(raw))]

    if source == "settings":
        return _settings_docs()

    if source in ("file", "text"):
        path = Path(os.path.expanduser(ident))
        if not path.is_file():
            raise KnowledgeError("Файл не найден: %s" % path)
        if path.stat().st_size > 32 * 1024 * 1024:
            raise KnowledgeError("Файл больше 32 МБ — проиндексируйте книгу или заметку")
        raw = path.read_bytes()[:4 * 1024 * 1024].decode("utf-8", "replace")
        return [(title or path.name, html_to_text(raw))]

    if source in ("wiki", "userwiki"):
        raise KnowledgeError("Личные вики пока не индексируются — используйте ZIM, книги или заметки")

    raise KnowledgeError("Неизвестный тип материала: %s" % (source or "—"))


# ── запись в Qdrant ─────────────────────────────────────────────────────
def _point_id(scope, source, ident, index):
    key = "infinityos:%s:%s:%s:%s" % (scope, source, ident, index)
    return str(uuid.uuid5(uuid.NAMESPACE_URL, key))


def _delete_doc(scope, source, ident):
    name = _collection(scope)
    _q("POST", "/collections/%s/points/delete?wait=true" % name, {
        "filter": {"must": [
            {"key": "source", "match": {"value": source}},
            {"key": "doc", "match": {"value": ident}},
        ]}
    }, timeout=20)


def _upsert(scope, source, ident, title, chunks, offset=0, total_chunks=None, titles=None):
    """Пишет чанки одного документа. offset — глобальный номер первого чанка.

    offset обязателен при батчевой записи: иначе каждый батч начинал бы
    нумерацию с нуля и перезаписывал точки предыдущего. titles позволяет
    хранить у главы книги свой заголовок, а не общий заголовок документа.
    """
    name = _collection(scope)
    vectors = embed_texts(chunks, kind="passage")
    total_chunks = int(total_chunks if total_chunks is not None else offset + len(chunks))
    titles = list(titles) if titles else []
    points = []
    for step, (chunk, vector) in enumerate(zip(chunks, vectors)):
        index = offset + step
        points.append({
            "id": _point_id(scope, source, ident, index),
            "vector": vector,
            "payload": {
                "source": source,
                "doc": ident,
                "title": (titles[step] if step < len(titles) and titles[step] else title),
                "chunk": index,
                "chunks": total_chunks,
                "text": chunk,
                "added": int(time.time()),
            },
        })
    for start in range(0, len(points), 64):
        _q("PUT", "/collections/%s/points?wait=true" % name,
           {"points": points[start:start + 64]}, timeout=60)
    return len(chunks)


def add(source, ident, title="", scope=None):
    scope = scope if scope in SCOPES else (_cfg().get("scope") or "shared")
    if not ensure_running(timeout=10.0):
        return {"ok": False, "error": "Qdrant не запустился. Проверьте qdrant.service"}
    _qdrant_touch()
    docs = _extract(source, ident, title)
    chunks = []
    for head, body in docs:
        for piece in chunk_text(body):
            chunks.append((head, piece))
    if not chunks:
        return {"ok": True, "scope": scope,
                "result": {"empty": True, "indexed_items": 0, "chunks": 0}}
    ensure_collection(scope)
    _delete_doc(scope, source, ident)
    name = _collection(scope)
    total = 0
    batch = 32
    grand_total = len(chunks)
    for start in range(0, grand_total, batch):
        part = chunks[start:start + batch]
        total += _upsert(scope, source, ident, title,
                         [piece for _head, piece in part],
                         offset=start, total_chunks=grand_total,
                         titles=[head for head, _piece in part])
    return {"ok": True, "scope": scope,
            "result": {"empty": False, "indexed_items": len(docs), "chunks": total,
                       "collection": name}}


def add_text(title, text, scope=None, source="chat"):
    """Добавляет произвольный текст в базу (например, ответ чата).

    Идентификатор документа считается из заголовка и текста, поэтому
    повторное добавление того же материала не плодит дубликаты, а заменяет
    старые чанки.
    """
    body = str(text or "").strip()
    if not body:
        return {"ok": False, "error": "Пустой текст"}
    scope = scope if scope in SCOPES else (_cfg().get("scope") or "personal")
    if scope not in SCOPES:
        scope = "personal"
    if not ensure_running(timeout=10.0):
        return {"ok": False, "error": "Qdrant не запустился. Проверьте qdrant.service"}
    _qdrant_touch()
    name_title = str(title or "").strip()[:200] or "Из чата"
    ident = "text-" + hashlib.sha1(
        (name_title + "\n" + body).encode("utf-8")).hexdigest()[:16]
    chunks = chunk_text(body)
    if not chunks:
        return {"ok": False, "error": "После нарезки не осталось текста"}
    ensure_collection(scope)
    _delete_doc(scope, source, ident)
    total = 0
    for start in range(0, len(chunks), 32):
        part = chunks[start:start + 32]
        total += _upsert(scope, source, ident, name_title, part,
                         offset=start, total_chunks=len(chunks))
    return {"ok": True, "scope": scope, "doc": ident,
            "result": {"chunks": total, "collection": _collection(scope)}}


def added(source, ids):
    scope_ids = {}
    wanted = [str(item) for item in (ids or []) if str(item).strip()]
    if not wanted:
        return {"ok": True, "added": []}
    for scope in SCOPES:
        name = _collection(scope)
        try:
            data = _q("POST", "/collections/%s/points/scroll" % name, {
                "filter": {"must": [
                    {"key": "source", "match": {"value": str(source or "")}},
                    {"key": "doc", "match": {"any": wanted}},
                ]},
                "limit": 2000,
                "with_payload": ["doc"],
                "with_vector": False,
            }, timeout=10)
        except KnowledgeError:
            continue
        for point in (data.get("result") or {}).get("points") or []:
            doc = (point.get("payload") or {}).get("doc")
            if doc:
                scope_ids.setdefault(scope, set()).add(doc)
    found = set()
    for values in scope_ids.values():
        found.update(values)
    return {"ok": True, "added": sorted(found)}


# ── индексация библиотеки: заметки, книги, ZIM, настройки ──────────────
# Частичный режим — быстрый старт: по несколько сотен объектов на источник.
# Полный — вся библиотека; может идти долго, поэтому всегда в фоне.
PARTIAL_LIMITS = {"notes": 500, "books": 10, "zim": 2, "settings": 1}
PARTIAL_ZIM_ARTICLES = 400


def _job_running():
    with _LOCK:
        return bool(_SOURCE_JOB.get("running"))


def _job_set(**fields):
    with _LOCK:
        _SOURCE_JOB.update(fields)


def _partial(kind, mode):
    if str(mode) == "full":
        return None
    return PARTIAL_LIMITS.get(kind, 10)


def index_library(source="all", mode="partial", scope=None, ident="", title="",
                  article_limit=None):
    """Запускает фоновую индексацию выбранных источников.

    `source="all"` берёт источники из настроек (галочки в центре управления).
    `mode="full"` индексирует библиотеку целиком, `"partial"` — быстрый срез.
    """
    scope = scope if scope in SCOPES else (_cfg().get("scope") or "shared")
    source = str(source or "all").lower()
    mode = "full" if str(mode) == "full" else "partial"
    if source not in ("all", "notes", "books", "zim", "settings"):
        raise KnowledgeError("Неизвестный источник: %s" % source)
    if not ensure_running(timeout=12.0):
        raise KnowledgeError("Qdrant не запустился — нечего индексировать")
    _qdrant_touch()
    with _LOCK:
        if _SOURCE_JOB.get("running"):
            raise KnowledgeError("Индексация уже идёт: %s"
                                 % (_SOURCE_JOB.get("id") or _SOURCE_JOB.get("source")))
        _SOURCE_JOB.update({"running": True, "source": source,
                            "id": ident or source, "processed": 0,
                            "total": 0, "done": 0, "error": "", "mode": mode})
    thread = threading.Thread(
        target=_index_library_worker,
        args=(source, scope, mode, str(ident or ""), str(title or ""),
              article_limit),
        name="kb-index-%s" % source, daemon=True)
    thread.start()
    return {"ok": True, "scope": scope, "started": True, "mode": mode,
            "source": source,
            "result": {"empty": False, "indexed_items": 0, "chunks": 0}}


def add_source(source, ident, title="", scope=None, limit=1500):
    """Совместимость со старым API кнопок «В базу знаний» в книгах/ZIM."""
    source = str(source or "").lower()
    if source == "zim":
        if not ident:
            return index_library("zim", "partial", scope)
        try:
            article_limit = int(limit) if limit else PARTIAL_ZIM_ARTICLES
        except (TypeError, ValueError):
            article_limit = PARTIAL_ZIM_ARTICLES
        return index_library("zim", "partial", scope, ident, title,
                             article_limit=article_limit)
    result = add(source, ident, title, scope)
    result["started"] = False
    return result


def source_status():
    with _LOCK:
        return dict(_SOURCE_JOB)


def stop_index():
    """Останавливает текущую фоновую индексацию после текущего документа."""
    with _LOCK:
        running = bool(_SOURCE_JOB.get("running"))
        _SOURCE_JOB.update({"running": False})
    return {"ok": True, "stopped": running}


def _chunks_of(result):
    return int(((result or {}).get("result") or {}).get("chunks") or 0)


def _index_notes(scope, limit):
    rows = notes.list_notes(view="active", limit=0) or []
    rows = [row for row in rows if note_allowed(row)]
    if limit is not None:
        rows = rows[:int(limit)]
    processed = chunks = 0
    for row in rows:
        if not _job_running():
            break
        try:
            result = add("note", str(row.get("id")),
                         row.get("title") or "", scope)
            processed += 1
            chunks += _chunks_of(result)
        except Exception:
            continue
        _job_set(processed=processed, done=chunks,
                 total=max(processed, len(rows)))
    return processed, chunks, len(rows)


def _index_books(scope, limit):
    items = books_mod.scan() or []
    if limit is not None:
        items = items[:int(limit)]
    processed = chunks = 0
    for book in items:
        if not _job_running():
            break
        ident = str(book.get("id") or "")
        if not ident:
            continue
        try:
            result = add("book", ident,
                         book.get("title") or book.get("name") or "", scope)
            processed += 1
            chunks += _chunks_of(result)
        except Exception:
            continue
        _job_set(processed=processed, done=chunks,
                 total=max(processed, len(items)))
    return processed, chunks, len(items)


def _index_zim_archive(file_value, scope, max_articles):
    archive = zim_mod._get_archive(zim_mod._resolve_file(file_value))
    if archive is None:
        raise KnowledgeError("libzim недоступен или файл ZIM не найден")
    processed = chunks = 0
    for entry in archive.iter_by_path():
        if max_articles is not None and processed >= int(max_articles):
            break
        if not _job_running():
            break
        try:
            item = entry.get_item()
            mimetype = getattr(item, "mimetype", "") or ""
            if "html" not in mimetype and not mimetype.startswith("text/"):
                continue
            body = html_to_text(bytes(item.content).decode("utf-8", "replace"))
            if len(body) < 200:
                continue
            entry_path = getattr(entry, "path", "") or ""
            entry_title = getattr(entry, "title", "") or entry_path
            pieces = chunk_text(body)
            if not pieces:
                continue
            doc_id = "%s:%s" % (file_value, entry_path)
            _delete_doc(scope, "zim", doc_id)
            _upsert(scope, "zim", doc_id, entry_title, pieces)
            processed += 1
            chunks += len(pieces)
        except KnowledgeError:
            raise
        except Exception:
            continue
        _job_set(processed=processed, done=chunks,
                 total=max(processed, processed))
    return processed, chunks


def _index_zim(scope, max_archives, max_articles, ident="", title=""):
    items = zim_mod.scan() or []
    if ident:
        resolved = zim_mod._resolve_file(ident)
        items = [item for item in items if item.get("path") == resolved]
        if not items:
            items = [{"id": ident, "file": ident, "name": title or ident}]
    if max_archives is not None:
        items = items[:int(max_archives)]
    processed = chunks = 0
    for item in items:
        if not _job_running():
            break
        value = item.get("file") or item.get("id") or item.get("path") or ""
        try:
            done, added = _index_zim_archive(value, scope, max_articles)
            processed += done
            chunks += added
        except Exception:
            continue
        _job_set(processed=processed, done=chunks,
                 total=max(processed, processed))
    return processed, chunks, processed


def _index_settings(scope):
    try:
        result = add("settings", "shell", "Настройки InfinityOS", scope)
    except Exception:
        return 0, 0, 1
    processed = 1
    chunks = _chunks_of(result)
    _job_set(processed=processed, done=chunks, total=1)
    return processed, chunks, 1


def _index_library_worker(source, scope, mode, ident="", title="",
                          article_limit=None):
    processed = chunks = total = 0
    try:
        if not ensure_running(timeout=12.0):
            _job_set(running=False, error="Qdrant не запустился")
            return
        _qdrant_touch()
        ensure_collection(scope)
        wanted = selected_sources() if source == "all" else [source]
        for item in wanted:
            if not _job_running():
                return
            limit = _partial(item, mode)
            if item == "notes":
                done, added, count = _index_notes(scope, limit)
            elif item == "books":
                done, added, count = _index_books(scope, limit)
            elif item == "zim":
                articles = article_limit if ident else (
                    None if limit is None else PARTIAL_ZIM_ARTICLES)
                done, added, count = _index_zim(
                    scope, limit, articles, ident, title)
            elif item == "settings":
                done, added, count = _index_settings(scope)
            else:
                continue
            processed += done
            chunks += added
            total += count
            _job_set(processed=processed, done=chunks,
                     total=max(total, processed))
        _job_set(running=False, processed=processed, done=chunks,
                 total=max(total, processed), error="")
    except Exception as exc:
        _job_set(running=False, error=str(exc))


# ── поиск для AI Ask ────────────────────────────────────────────────────
def allowed_payload_sources(sources=None):
    """Какие payload.source участвуют в поиске.

    ``sources`` — список id из ``SOURCE_DEFS`` («notes», «books», «zim»,
    «settings»). ``None``/пустой список означает «без фильтра», то есть
    искать во всём, что проиндексировано. Вручную добавленные «file»/«text»
    ищутся всегда: для них нет переключателя в центре управления.
    """
    if sources is None:
        return None
    wanted = set(SOURCE_PAYLOAD_ALWAYS)
    for item in sources:
        wanted.update(SOURCE_PAYLOAD.get(str(item), ()))
    return wanted


def search(query, scope=None, limit=6, threshold=0.15, sources=None):
    text = str(query or "").strip()
    if not text:
        return []
    # Пользователь один и база знаний одна: если область не задана явно,
    # ищем только в коллекции из настроек, а не в обеих.
    if scope not in SCOPES:
        scope = _cfg().get("scope")
    scopes = [scope] if scope in SCOPES else ["shared"]
    allowed = allowed_payload_sources(sources)
    if allowed is not None and not allowed:
        return []
    if not ensure_running(timeout=10.0):
        return []
    _qdrant_touch()
    vector = embed_texts([text], kind="query")[0]
    hits = []
    for item in scopes:
        name = _collection(item)
        body = {
            "vector": vector,
            "limit": max(1, int(limit)),
            "with_payload": True,
            "score_threshold": float(threshold),
        }
        # Фильтр на стороне Qdrant: иначе limit выбирал бы чужие источники,
        # а после отбрасывания в Python могло остаться меньше нужного.
        if allowed is not None:
            body["filter"] = {"must": [
                {"key": "source", "match": {"any": sorted(allowed)}},
            ]}
        try:
            data = _q("POST", "/collections/%s/points/search" % name, body,
                      timeout=15)
        except KnowledgeError:
            continue
        for point in data.get("result") or []:
            payload = point.get("payload") or {}
            source = payload.get("source") or ""
            if allowed is not None and source not in allowed:
                continue
            hits.append({
                "score": float(point.get("score") or 0),
                "title": payload.get("title") or "",
                "text": payload.get("text") or "",
                "source": source,
                "label": SOURCE_LABELS.get(source, source or "материал"),
                "doc": str(payload.get("doc") or ""),
                "chunk": payload.get("chunk"),
                "chunks": payload.get("chunks"),
                "scope": item,
            })
    hits.sort(key=lambda row: row["score"], reverse=True)
    return hits[:max(1, int(limit))]


def context_for(question, limit=5, max_chars=6000, sources=None, scope=None):
    """Склеивает найденные куски в блок контекста для модели.

    Каждый фрагмент помечается номером ``[n]`` — модель ссылается на него
    в ответе, а интерфейс показывает те же номера в списке источников.
    """
    try:
        hits = search(question, scope=scope, limit=limit, sources=sources)
    except (KnowledgeError, Exception):
        return "", []
    if not hits:
        return "", []
    parts = []
    used = 0
    for number, hit in enumerate(hits, 1):
        label = hit.get("label") or SOURCE_LABELS.get(
            hit["source"], hit["source"] or "материал")
        piece = "[%d] %s — %s\n%s" % (
            number, label, hit.get("title") or "", hit.get("text") or "")
        if used + len(piece) > max_chars:
            break
        parts.append(piece)
        used += len(piece)
    return "\n\n---\n\n".join(parts), hits
