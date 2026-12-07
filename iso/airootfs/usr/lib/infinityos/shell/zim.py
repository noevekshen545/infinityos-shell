"""Офлайн-библиотека ZIM: сканирование файлов и портативный kiwix-serve."""
import json
import os
import re
import shutil
import subprocess
import time
import urllib.parse
import urllib.request
from pathlib import Path

from . import core

ZIM_EXTENSIONS = (".zim",)
BIN_CANDIDATES = [
    "/opt/infinityos/kiwix/kiwix-serve",
    "/opt/infinityos/kiwix-tools/kiwix-serve",
    "/usr/share/infinityos/kiwix/kiwix-serve",
    "/usr/local/bin/kiwix-serve",
    # Полная сборка ставит kiwix-tools из официального extra.
    "/usr/bin/kiwix-serve",
]
_SERVER = {"proc": None, "port": 0, "started": 0.0, "log": ""}
_META_CACHE = {}

_STATE_DIR = os.environ.get("INFINITY_STATE_DIR") or os.path.join(
    os.environ.get("XDG_STATE_HOME") or os.path.expanduser("~/.local/state"), "infinityos")
PIDFILE = os.path.join(_STATE_DIR, "kiwix-serve.pid")
Kiwix_LOG = os.path.join(_STATE_DIR, "kiwix-serve.log")


def _read_pidfile():
    try:
        with open(PIDFILE, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        if isinstance(data, dict):
            return int(data.get("pid") or 0), int(data.get("owner") or 0)
        return int(data), 0
    except (OSError, ValueError, TypeError):
        return 0, 0


def _write_pidfile(pid):
    try:
        os.makedirs(_STATE_DIR, exist_ok=True)
        with open(PIDFILE, "w", encoding="utf-8") as fh:
            json.dump({"pid": pid, "owner": os.getpid()}, fh)
    except OSError:
        pass


def _drop_pidfile():
    try:
        os.unlink(PIDFILE)
    except OSError:
        pass


def _cmdline(pid):
    try:
        with open(f"/proc/{int(pid)}/cmdline", "rb") as fh:
            return fh.read().replace(b"\x00", b" ").decode("utf-8", "replace")
    except (OSError, ValueError):
        return ""


def _kill_pid(pid):
    import signal
    try:
        os.kill(int(pid), signal.SIGTERM)
    except OSError:
        return False
    for _ in range(20):
        if not _pid_alive(pid):
            return True
        time.sleep(0.1)
    try:
        os.kill(int(pid), signal.SIGKILL)
    except OSError:
        pass
    return True


def _pid_alive(pid):
    if not pid:
        return False
    try:
        os.kill(int(pid), 0)
        return True
    except (OSError, ValueError):
        return False


def cleanup_orphans():
    """Завершает kiwix-serve, оставшийся от прошлой сессии.

    Убиваем только процесс, в командной строке которого есть kiwix-serve:
    pid-файл мог достаться другому процессу после перезагрузки.
    """
    proc = _SERVER.get("proc")
    if proc is not None and proc.poll() is None:
        return {"ok": True, "stopped": 0}
    pid, owner = _read_pidfile()
    stopped = 0
    if owner and owner != os.getpid() and _pid_alive(owner):
        return {"ok": True, "stopped": 0}
    if pid and pid != os.getpid():
        cmd = _cmdline(pid)
        if "kiwix-serve" in cmd:
            _kill_pid(pid)
            stopped = 1
    _drop_pidfile()
    _SERVER.update({"proc": None, "port": 0, "started": 0.0, "log": ""})
    return {"ok": True, "stopped": stopped}


def _folders():
    cfg = core.load_config().get("zim", {})
    folders = cfg.get("folders") if isinstance(cfg.get("folders"), list) else []
    return [os.path.expanduser(str(item)) for item in folders if item]


def _port():
    try:
        return int(core.load_config().get("zim", {}).get("port", 8092))
    except (TypeError, ValueError):
        return 8092


def binary():
    for candidate in BIN_CANDIDATES:
        if os.path.isfile(candidate) and os.access(candidate, os.X_OK):
            return candidate
    return shutil.which("kiwix-serve") or ""


def _clean_name(name):
    base = os.path.splitext(os.path.basename(name))[0]
    base = re.sub(r"_(all|maxi|mini|nopic|simple)$", "", base)
    base = base.replace("_", " ")
    return base.strip() or os.path.basename(name)


def _article_count(path, stat):
    """Число статей берётся из заголовка ZIM (articleCount, смещение 24).

    Kiwix-архивы многогигабайтные, поэтому результат кэшируется по (size, mtime):
    повторный обход папок не переоткрывает файлы.
    """
    key = (stat.st_size, stat.st_mtime)
    cached = _META_CACHE.get(path)
    if cached and cached[0] == key:
        return cached[1]
    count = 0
    try:
        with open(path, "rb") as fh:
            head = fh.read(28)
        if len(head) >= 28 and head[:4] == b"ZIM\x04":
            count = int.from_bytes(head[24:28], "little")
    except OSError:
        count = 0
    _META_CACHE[path] = (key, count)
    return count


def scan():
    items, seen = [], set()
    for folder in _folders():
        if not os.path.isdir(folder):
            continue
        for name in sorted(os.listdir(folder)):
            if not name.lower().endswith(ZIM_EXTENSIONS):
                continue
            path = os.path.abspath(os.path.join(folder, name))
            if path in seen:
                continue
            seen.add(path)
            try:
                stat = os.stat(path)
                size = stat.st_size
            except OSError:
                stat = None
                size = 0
            items.append({
                "id": os.path.splitext(name)[0],
                "name": _clean_name(name),
                "file": name,
                "path": path,
                "dir": folder,
                "size": size,
                "count": _article_count(path, stat) if stat else 0,
                "folder": folder,
            })
    items.sort(key=lambda item: item["name"].lower())
    return items


def folders():
    result = []
    for folder in _folders():
        count = 0
        if os.path.isdir(folder):
            count = sum(1 for name in os.listdir(folder)
                        if name.lower().endswith(ZIM_EXTENSIONS))
        result.append({"path": folder, "name": folder,
                       "count": count, "exists": os.path.isdir(folder)})
    return result


def _save_folders(items):
    cfg = core.load_config()
    zim = dict(cfg.get("zim") or {})
    zim["folders"] = items
    core.save_config({"zim": zim})
    return items


def add_folder(path):
    """Добавляет папку с ZIM-базами и создаёт её при необходимости."""
    raw = str(path or "").strip()
    if not raw:
        return {"ok": False, "error": "Укажите путь к папке"}
    expanded = os.path.abspath(os.path.expanduser(raw))
    try:
        os.makedirs(expanded, exist_ok=True)
    except OSError as exc:
        return {"ok": False, "error": "Не удалось создать папку: %s" % exc}
    if not os.path.isdir(expanded):
        return {"ok": False, "error": "Это не папка: %s" % expanded}
    items = _folders()
    if expanded not in items:
        items.append(expanded)
    _save_folders(items)
    return {"ok": True, "folders": folders(), "added": expanded}


def remove_folder(path):
    """Убирает папку из списка (файлы на диске не удаляются)."""
    target = os.path.abspath(os.path.expanduser(str(path or "").strip()))
    items = [item for item in _folders() if os.path.abspath(item) != target]
    _save_folders(items)
    return {"ok": True, "folders": folders()}


def _upload_dest(filename):
    base = os.path.basename(str(filename or "")).strip()
    if not base.lower().endswith(ZIM_EXTENSIONS):
        raise ValueError("Нужен файл с расширением .zim")
    safe = re.sub(r"[^\w.\- ()\[\]]+", "_", base, flags=re.UNICODE)
    if not safe.lower().endswith(".zim"):
        safe += ".zim"
    folders_list = _folders()
    target_dir = next((f for f in folders_list if os.path.isdir(f) and
                       os.access(f, os.W_OK)), "")
    if not target_dir:
        target_dir = os.path.expanduser("~/ZIM")
        try:
            os.makedirs(target_dir, exist_ok=True)
        except OSError as exc:
            raise ValueError("Нет папки для сохранения: %s" % exc)
        if target_dir not in folders_list:
            folders_list.append(target_dir)
            _save_folders(folders_list)
    dest = os.path.join(target_dir, safe)
    if os.path.exists(dest):
        stem, ext = os.path.splitext(safe)
        dest = os.path.join(target_dir, "%s-%d%s" % (stem, int(time.time()), ext))
    return dest


def upload(filename, payload):
    """Сохраняет загруженный .zim в первую доступную папку (по умолчанию ~/ZIM)."""
    try:
        dest = _upload_dest(filename)
    except ValueError as exc:
        return {"ok": False, "error": str(exc)}
    try:
        with open(dest, "wb") as fh:
            fh.write(payload)
    except OSError as exc:
        return {"ok": False, "error": "Не удалось записать файл: %s" % exc}
    _META_CACHE.pop(dest, None)
    return {"ok": True, "path": dest, "name": os.path.basename(dest),
            "size": len(payload), "items": scan(), "folders": folders()}


def upload_stream(filename, stream, length):
    """Потоковая загрузка большого .zim: пишем на диск порциями, без памяти."""
    try:
        dest = _upload_dest(filename)
    except ValueError as exc:
        return {"ok": False, "error": str(exc)}
    tmp = dest + ".part"
    written = 0
    try:
        with open(tmp, "wb") as fh:
            while True:
                chunk = stream.read(1024 * 1024)
                if not chunk:
                    break
                fh.write(chunk)
                written += len(chunk)
                if length and written >= length:
                    break
        os.replace(tmp, dest)
    except OSError as exc:
        try:
            os.remove(tmp)
        except OSError:
            pass
        return {"ok": False, "error": "Не удалось записать файл: %s" % exc}
    _META_CACHE.pop(dest, None)
    return {"ok": True, "path": dest, "name": os.path.basename(dest),
            "size": written, "items": scan(), "folders": folders()}


def delete_file(path):
    """Удаляет ZIM-файл из папки библиотеки в карантин оболочки."""
    target = os.path.abspath(os.path.expanduser(str(path or "").strip()))
    allowed = [os.path.abspath(item) for item in _folders()]
    if not any(target.startswith(item + os.sep) for item in allowed):
        return {"ok": False, "error": "Файл вне папок ZIM"}
    if not os.path.isfile(target):
        return {"ok": False, "error": "Файл не найден"}
    trash = os.path.expanduser("~/.local/share/infinityos/trash")
    try:
        os.makedirs(trash, exist_ok=True)
        dest = os.path.join(trash, "zim-%d-%s" % (int(time.time()), os.path.basename(target)))
        shutil.move(target, dest)
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    _META_CACHE.pop(target, None)
    return {"ok": True, "trash": dest, "items": scan()}


def _alive(port=None):
    port = port or _port()
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/", timeout=1.2) as resp:
            return resp.status < 500
    except Exception:
        return False


def status():
    proc = _SERVER.get("proc")
    running = proc is not None and proc.poll() is None
    port = _SERVER.get("port") or _port()
    if not running and _alive(port):
        running = True
    try:
        log_text = Path(Kiwix_LOG).read_text(encoding="utf-8", errors="replace")[-4000:]
    except OSError:
        log_text = _SERVER.get("log", "")
    return {
        "ok": True,
        "binary": binary(),
        "running": running,
        "port": port,
        "url": f"http://127.0.0.1:{port}/" if running else "",
        "started": _SERVER.get("started", 0.0),
        "log": log_text,
        "count": len(scan()),
    }


def start():
    status_now = status()
    if status_now["running"]:
        return status_now
    exe = binary()
    if not exe:
        return {"ok": False, "error": "kiwix-serve не найден. Ожидается /opt/infinityos/kiwix/kiwix-serve.",
                "binary": ""}
    files = [item["path"] for item in scan()]
    if not files:
        return {"ok": False, "error": "Файлы .zim не найдены в папках ~/ZIM и /usr/share/infinityos/zim."}
    port = _port()
    cmd = [exe, f"--port={port}", "--address=127.0.0.1"] + files
    try:
        os.makedirs(_STATE_DIR, exist_ok=True)
        log = open(Kiwix_LOG, "ab")
    except OSError:
        log = None
    try:
        proc = subprocess.Popen(
            cmd, stdin=subprocess.DEVNULL,
            stdout=log if log is not None else subprocess.DEVNULL,
            stderr=subprocess.STDOUT if log is not None else subprocess.DEVNULL,
            start_new_session=True)
    except OSError as exc:
        if log is not None:
            log.close()
        return {"ok": False, "error": str(exc)}
    finally:
        if log is not None:
            log.close()
    _SERVER.update({"proc": proc, "port": port, "started": time.time(), "log": ""})
    _write_pidfile(proc.pid)
    for _ in range(40):
        if proc.poll() is not None:
            _SERVER["log"] = f"kiwix-serve завершился с кодом {proc.returncode}"
            return {"ok": False, "error": _SERVER["log"]}
        if _alive(port):
            return status()
        time.sleep(0.1)
    return {"ok": False, "error": "kiwix-serve не ответил за отведённое время."}


def stop():
    proc = _SERVER.get("proc")
    if proc is not None and proc.poll() is None:
        try:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()
        except OSError:
            pass
    else:
        # Процесс мог быть запущен другим экземпляром оболочки: закрываем
        # его через pid-файл, только если владелец — наш процесс.
        pid, owner = _read_pidfile()
        if pid and owner == os.getpid() and pid != os.getpid() and "kiwix-serve" in _cmdline(pid):
            _kill_pid(pid)
    _drop_pidfile()
    _SERVER.update({"proc": None, "port": 0, "started": 0.0, "log": ""})
    return {"ok": True, "running": False}


# ─────────────────── совместимость с эталонным читалкой ZIM ───────────────────
_ZIM_CACHE = {}
_ZIM_LOCK = None


def _libzim():
    """Загрузить libzim, если он установлен."""
    try:
        from libzim.reader import Archive  # type: ignore
        from libzim.search import Query, Searcher  # type: ignore
        return Archive, Searcher, Query
    except Exception:
        return None, None, None


def _resolve_file(value):
    """Принять путь, имя файла или id и вернуть путь к .zim."""
    value = str(value or "").strip()
    if not value:
        return ""
    if os.path.isabs(value) and os.path.isfile(value):
        return value
    for item in scan():
        if value in (item["file"], item["id"], item["path"], item["name"]):
            return item["path"]
    candidate = os.path.basename(value)
    for item in scan():
        if os.path.basename(item["path"]) == candidate:
            return item["path"]
    return ""


def _get_archive(path):
    global _ZIM_LOCK
    # Пустой или несуществующий путь раньше доходил до Archive(path) и libzim
    # бросал RuntimeError; ручки /api/zim/list|search|random отвечали 500
    # вместо честного «файл не найден».
    path = str(path or "")
    if not path or not os.path.isfile(path):
        return None
    if path in _ZIM_CACHE:
        return _ZIM_CACHE[path]
    Archive, _, _ = _libzim()
    if Archive is None:
        return None
    import threading
    if _ZIM_LOCK is None:
        _ZIM_LOCK = threading.Lock()
    with _ZIM_LOCK:
        if path not in _ZIM_CACHE:
            try:
                _ZIM_CACHE[path] = Archive(path)
            except Exception:
                return None
        return _ZIM_CACHE[path]


def entry(file_value, path):
    archive = _get_archive(_resolve_file(file_value))
    if archive is None:
        return {"error": "ZIM-файл не найден или libzim не установлен"}
    try:
        item = archive.get_entry_by_path(path)
        data = item.get_item()
        content = bytes(data.content)
        return {
            "path": getattr(item, "path", path),
            "title": getattr(item, "title", path) or path,
            "content": content.decode("utf-8", errors="replace"),
            "mimetype": getattr(data, "mimetype", "text/html"),
            "is_redirect": getattr(item, "is_redirect", False),
        }
    except Exception as exc:
        return {"error": str(exc)}


def list_entries(file_value, page=1, per_page=50):
    archive = _get_archive(_resolve_file(file_value))
    if archive is None:
        return {"error": "ZIM-файл не найден или libzim не установлен", "items": [], "total": 0,
                "pages": 0, "page": 1}
    try:
        if not getattr(archive, "has_title_index", False):
            return {"error": "ZIM файл не имеет индекса заголовков",
                    "items": [], "total": 0, "pages": 0, "page": 1}
        _, Searcher, Query = _libzim()
        search = Searcher(archive).search(Query().set_query("a"))
        total = int(search.getEstimatedMatches())
        start = max(0, (int(page) - 1) * int(per_page))
        items = []
        for index, path in enumerate(search.getResults(start, int(per_page))):
            try:
                found = archive.get_entry_by_path(path)
                items.append({"path": found.path,
                              "title": found.title or found.path,
                              "index": start + index + 1})
            except Exception:
                items.append({"path": path, "title": path,
                              "index": start + index + 1})
        pages = max(1, (total + int(per_page) - 1) // int(per_page))
        return {"items": items, "page": int(page), "per_page": int(per_page),
                "total": total, "pages": pages}
    except Exception as exc:
        return {"error": str(exc), "items": [], "total": 0, "pages": 0,
                "page": 1}


def search_entries(file_value, query, page=1, per_page=20):
    archive = _get_archive(_resolve_file(file_value))
    if archive is None:
        return {"error": "ZIM-файл не найден или libzim не установлен", "items": [], "total": 0,
                "pages": 0, "page": 1}
    try:
        _, Searcher, Query = _libzim()
        found = Searcher(archive).search(Query().set_query(str(query or "")))
        total = int(found.getEstimatedMatches())
        start = max(0, (int(page) - 1) * int(per_page))
        items = []
        for path in found.getResults(start, int(per_page)):
            try:
                item = archive.get_entry_by_path(path)
                items.append({"path": item.path,
                              "title": item.title or item.path})
            except Exception:
                items.append({"path": path, "title": path})
        pages = max(1, (total + int(per_page) - 1) // int(per_page))
        return {"items": items, "page": int(page), "per_page": int(per_page),
                "total": total, "pages": pages}
    except Exception as exc:
        return {"error": str(exc), "items": [], "total": 0, "pages": 0,
                "page": 1}


def random_entry(file_value):
    archive = _get_archive(_resolve_file(file_value))
    if archive is None:
        return {"error": "ZIM-файл не найден или libzim не установлен"}
    try:
        item = archive.get_random_entry()
        return {"path": item.path, "title": item.title or item.path}
    except Exception as exc:
        return {"error": str(exc)}


def stream_entry(file_value, path):
    archive = _get_archive(_resolve_file(file_value))
    if archive is None:
        return None, None
    try:
        item = archive.get_entry_by_path(path).get_item()
        return bytes(item.content), getattr(item, "mimetype", "application/octet-stream")
    except Exception:
        return None, None


def files_for_page():
    items = []
    for item in scan():
        items.append({
            "id": item["id"], "name": item["name"], "file": item["file"],
            "path": item["path"], "zim_file": item["path"],
            "size": item["size"], "count": item["count"],
            "articles": item["count"], "folder": item["folder"],
        })
    return items


def search_url(book_id, query):
    base = f"http://127.0.0.1:{_SERVER.get('port') or _port()}/"
    if not query:
        return base
    params = urllib.parse.urlencode({"content": book_id, "pattern": query})
    return base + "search?" + params


def view_url(book_id):
    base = f"http://127.0.0.1:{_SERVER.get('port') or _port()}/"
    return base + "viewer#" + book_id
