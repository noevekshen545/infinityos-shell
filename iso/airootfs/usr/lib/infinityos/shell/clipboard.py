"""История буфера обмена Infinity OS (флаг по умолчанию OFF).

Демон `wl-paste --watch` присылает новый текст при каждом изменении
буфера. История хранится локально в `$INFINITY_DATA_DIR/clipboard.json`,
ограничена по размеру и не покидает машину. Пароли и прочие секреты,
помеченные `x-kde-passwordManagerHint`, не сохраняются.

Выключение флага останавливает демон и **очищает историю**: это
персональные данные, и «выключено» не должно означать «лежит на диске».
"""
import base64
import json
import os
import secrets
import shutil
import subprocess
import threading
import time

from . import core

CLIP_FILE = core.DATA_DIR / "clipboard.json"
DEFAULT_LIMIT = 50
MAX_BYTES = 256 * 1024

_lock = threading.RLock()
_entries = None
_watcher_proc = None
_watcher_thread = None
_watcher_stop = False


_CLIP_TOOLS = ("wl-paste", "wl-copy")


def _which(name):
    """Путь к утилите wl-clipboard.

    `shutil.which` зависит от PATH процесса оболочки. Если оболочку запустили
    из сеанса с урезанным PATH (или из systemd-юнита без /usr/bin), утилиты
    есть в системе, но `which` их не видит — и настройки показывали «wl-clipboard
    не установлен», хотя пакет в ISO есть. Поэтому после PATH проверяем
    стандартные каталоги явно.
    """
    found = shutil.which(name)
    if found:
        return found
    for base in ("/usr/bin", "/usr/local/bin", "/bin", "/usr/sbin"):
        candidate = os.path.join(base, name)
        try:
            if os.path.isfile(candidate) and os.access(candidate, os.X_OK):
                return candidate
        except OSError:
            continue
    return None


def _available():
    return all(_which(name) for name in _CLIP_TOOLS)


def _config():
    cfg = core.load_config()
    section = cfg.get("clipboard") if isinstance(cfg.get("clipboard"), dict) else {}
    return section


def enabled():
    return bool(_config().get("enabled"))


def _limit():
    try:
        value = int(_config().get("limit", DEFAULT_LIMIT))
    except (TypeError, ValueError):
        value = DEFAULT_LIMIT
    return max(5, min(500, value))


def _load():
    global _entries
    with _lock:
        if _entries is not None:
            return _entries
        try:
            with open(CLIP_FILE, "r", encoding="utf-8") as fh:
                data = json.load(fh)
        except (OSError, ValueError):
            data = {}
        items = data.get("items") if isinstance(data, dict) else None
        _entries = []
        for item in items or []:
            if not isinstance(item, dict) or not isinstance(item.get("text"), str):
                continue
            item["pinned"] = bool(item.get("pinned"))
            _entries.append(item)
        return _entries


def _save_locked():
    try:
        CLIP_FILE.parent.mkdir(parents=True, exist_ok=True)
        tmp = CLIP_FILE.with_suffix(".tmp")
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump({"items": _entries or []}, fh, ensure_ascii=False)
        os.replace(tmp, CLIP_FILE)
        try:
            os.chmod(CLIP_FILE, 0o600)
        except OSError:
            pass
    except OSError:
        pass


def _preview(text):
    line = " ".join(str(text).split())
    return line[:120] + ("…" if len(line) > 120 else "")


def list_items(query="", limit=200):
    """Свежие записи, при необходимости — с поиском по тексту."""
    items = _load()
    needle = str(query or "").strip().lower()
    with _lock:
        result = []
        for item in items:
            text = item.get("text") or ""
            if needle and needle not in text.lower():
                continue
            result.append({"id": item.get("id"), "preview": _preview(text),
                           "time": item.get("time") or 0,
                           "pinned": bool(item.get("pinned")),
                           "length": len(text)})
    # Закреплённые записи всегда сверху; внутри групп — свежие первыми.
    result.sort(key=lambda x: (not x["pinned"], -x["time"]))
    return result[:max(1, min(500, int(limit or 200)))]


def _add(text):
    """Добавляет непустой текст; повтор поднимает существующую запись."""
    text = str(text or "")
    if not text.strip() or len(text.encode("utf-8", "replace")) > MAX_BYTES:
        return False
    if _is_secret():
        return False
    with _lock:
        items = _load()
        for item in items:
            if item.get("text") == text:
                item["time"] = time.time()
                _save_locked()
                return True
        items.append({"id": secrets.token_hex(6), "text": text,
                      "time": time.time(), "pinned": False})
        # Лимит не должен вытеснять закреплённые записи.
        overflow = len(items) - _limit()
        if overflow > 0:
            for index in range(len(items)):
                if overflow <= 0:
                    break
                if not items[index].get("pinned"):
                    del items[index]
                    overflow -= 1
            if overflow > 0:
                del items[:overflow]
        _save_locked()
    return True


def _is_secret():
    """Не сохраняем содержимое, помеченное менеджером паролей."""
    paste = _which("wl-paste")
    if not paste:
        return False
    try:
        res = subprocess.run([paste, "--list-types"],
                             stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                             timeout=2)
        return "x-kde-passwordManagerHint" in res.stdout.decode("utf-8", "replace")
    except (OSError, subprocess.SubprocessError):
        return False


def _watch_loop():
    """Держит `wl-paste --watch`, перезапуская его при сбое."""
    global _watcher_proc
    while not _watcher_stop:
        if not enabled() or not _available():
            time.sleep(1)
            continue
        # Каждое событие — base64 одной строкой. base64 нужен потому, что
        # текст может содержать переводы строк, а кадры надо разделять.
        cmd = [_which("wl-paste") or "wl-paste",
               "--watch", "sh", "-c", "base64 -w0; echo"]
        try:
            proc = subprocess.Popen(cmd, stdout=subprocess.PIPE,
                                    stderr=subprocess.DEVNULL, text=True)
        except OSError:
            time.sleep(2)
            continue
        with _lock:
            _watcher_proc = proc
        try:
            for line in proc.stdout:
                if _watcher_stop:
                    break
                if not enabled():
                    break
                try:
                    text = base64.b64decode(line.strip()).decode("utf-8", "replace")
                except (ValueError, TypeError):
                    continue
                _add(text)
        finally:
            try:
                proc.terminate()
            except OSError:
                pass
            try:
                proc.wait(timeout=3)
            except subprocess.TimeoutExpired:
                try:
                    proc.kill()
                except OSError:
                    pass
            with _lock:
                if _watcher_proc is proc:
                    _watcher_proc = None
        time.sleep(0.5)


def _ensure_watcher():
    global _watcher_thread, _watcher_stop
    if not enabled() or not _available():
        return
    with _lock:
        thread = _watcher_thread
        stop = _watcher_stop
    if thread is not None and thread.is_alive():
        if not stop:
            return
        # Предыдущий демон уже получил команду остановки: дождёмся его,
        # иначе новый поток не запустится, а старый вот-вот завершится.
        thread.join(timeout=2)
    with _lock:
        if _watcher_thread is not None and _watcher_thread.is_alive():
            return
        _watcher_stop = False
        _watcher_thread = threading.Thread(target=_watch_loop,
                                           name="infinity-clipboard",
                                           daemon=True)
        _watcher_thread.start()


def _stop_watcher():
    global _watcher_stop
    with _lock:
        _watcher_stop = True
        proc = _watcher_proc
    if proc is not None:
        try:
            proc.terminate()
        except OSError:
            pass


def ensure_running():
    """Вызывается при старте оболочки: поднимает демон, если флаг включён."""
    _ensure_watcher()


def status():
    with _lock:
        proc = _watcher_proc
        watching = bool(proc is not None and proc.poll() is None)
        count = len(_load())
    return {"ok": True, "available": _available(), "enabled": enabled(),
            "watching": watching, "count": count, "limit": _limit(),
            "pinned": sum(1 for item in (_load() or []) if item.get("pinned"))}


def set_enabled(value):
    value = bool(value)
    if value and not _available():
        return {"ok": False, "error": "В системе нет wl-clipboard"}
    core.save_config({"clipboard": {"enabled": value}})
    if value:
        _ensure_watcher()
    else:
        _stop_watcher()
        clear()
    return status()


def clear():
    global _entries
    with _lock:
        _entries = []
        try:
            if CLIP_FILE.exists():
                CLIP_FILE.unlink()
        except OSError:
            pass
    return {"ok": True, "count": 0}


def remove(item_id):
    with _lock:
        items = _load()
        _entries[:] = [item for item in items if item.get("id") != item_id]
        _save_locked()
    return {"ok": True, "count": len(_entries or [])}


def pin(item_id, pinned=True):
    with _lock:
        items = _load()
        found = None
        for entry in items:
            if entry.get("id") == item_id:
                entry["pinned"] = bool(pinned)
                found = entry
                break
        if found is None:
            return {"ok": False, "error": "запись не найдена"}
        _save_locked()
    return {"ok": True, "pinned": bool(found.get("pinned"))}


def copy(item_id):
    """Кладёт запись обратно в буфер и поднимает её в начало истории."""
    item = None
    with _lock:
        for entry in _load():
            if entry.get("id") == item_id:
                item = entry
                break
    if item is None:
        return {"ok": False, "error": "запись не найдена"}
    copy_tool = _which("wl-copy")
    if not copy_tool:
        return {"ok": False, "error": "В системе нет wl-copy"}
    try:
        proc = subprocess.run([copy_tool], input=item["text"].encode("utf-8"),
                              stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
                              timeout=5)
    except (OSError, subprocess.SubprocessError) as exc:
        return {"ok": False, "error": str(exc)}
    if proc.returncode != 0:
        detail = (proc.stderr or b"").decode("utf-8", "replace").strip()
        return {"ok": False, "error": detail or "wl-copy завершился с ошибкой"}
    with _lock:
        item["time"] = time.time()
        _save_locked()
    return {"ok": True}
