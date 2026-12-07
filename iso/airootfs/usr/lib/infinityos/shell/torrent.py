"""Торренты и медиа-репозитории для раздела «Торренты» в `apps/media.html`.

Бэкенд — aria2c в режиме JSON-RPC. Демон поднимается лениво при первом
обращении и живёт до конца сессии; RPC-пароль генерируется один раз и
хранится в state-каталоге (не в git, не в профиле).

Создание `.torrent` не требует aria2: bencode и SHA-1 по чанкам реализованы
здесь, поэтому кнопка «Создать .torrent» работает даже без демона.

Репозитории — JSON-каталоги с элементами `{title, magnet|torrent_url, ...}`.
Файл каталога можно загрузить с диска, по URL или из интерфейса (JSON).
"""
import base64
import hashlib
import json
import os
import re
import secrets
import shutil
import socket
import subprocess
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

from . import core, files as files_mod

_ROOT = core.DATA_DIR / "torrent"
_SETTINGS = _ROOT / "settings.json"
_REPOS = _ROOT / "repos.json"
_SECRET = _ROOT / "rpc.secret"
_PORT_FILE = _ROOT / "rpc.port"
_LOG = _ROOT / "aria2.log"
_CREATED = _ROOT / "created.json"

DEFAULT_TRACKER = "udp://tracker.opentrackr.org:1337/announce"

_LOCK = threading.Lock()
_TASKS = {}
_TASK_ORDER = []

DEFAULT_PORT = 6800

DEFAULT_SETTINGS = {
    "download_dir": os.path.join(os.path.expanduser("~"), "Downloads", "Torrents"),
    "auto_sort": False,
    "max_down_kbs": 0,
    "max_up_kbs": 0,
    # aria2 seeds completed torrents until this share ratio is reached.
    # 0 means seed indefinitely; the old daemon hard-coded --seed-time=0,
    # which silently disabled seeding for every download.
    "seed_ratio": 1.0,
    # Ask before deleting downloaded data when a torrent is removed.
    "remove_data": False,
}

_AUDIO = {"mp3", "flac", "wav", "ogg", "m4a", "aac", "wma", "opus", "alac", "ape"}
_VIDEO = {"mp4", "mkv", "avi", "mov", "webm", "m4v", "wmv", "flv", "ts", "m2ts", "ogv", "mpg", "mpeg"}
_IMAGE = {"jpg", "jpeg", "png", "gif", "webp", "bmp", "svg", "heic", "avif"}
_BOOK = {"epub", "fb2", "pdf", "mobi", "azw3", "djvu", "cbz", "cbr", "txt"}
_ARCHIVE = {"zip", "rar", "7z", "tar", "gz", "bz2", "xz", "zst", "iso"}
_DOC = {"doc", "docx", "xls", "xlsx", "ppt", "pptx", "odt", "ods", "odp", "rtf", "csv"}
_SOFTWARE = {"exe", "msi", "appimage", "deb", "rpm", "pkg", "zst2"}

STATUS_KEYS = [
    "gid", "status", "totalLength", "completedLength", "uploadLength",
    "downloadSpeed", "uploadSpeed", "connections", "numSeeders", "infoHash",
    "files", "bittorrent", "errorCode", "errorMessage", "dir", "seeder",
    "pieceLength", "numPieces", "verifiedLength", "verifyIntegrityPending",
]


# ───────────────────────── настройки и служебное ─────────────────────────

def _ensure_root():
    try:
        _ROOT.mkdir(parents=True, exist_ok=True)
    except OSError:
        pass


def _load_created():
    """Created .torrent files, keyed by info hash."""
    _ensure_root()
    try:
        data = json.loads(_CREATED.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def _save_created(data):
    _ensure_root()
    try:
        tmp = _CREATED.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2),
                       encoding="utf-8")
        os.replace(tmp, _CREATED)
    except OSError:
        pass


def settings():
    _ensure_root()
    data = dict(DEFAULT_SETTINGS)
    try:
        raw = json.loads(_SETTINGS.read_text(encoding="utf-8"))
        if isinstance(raw, dict):
            data.update({k: raw[k] for k in DEFAULT_SETTINGS if k in raw})
    except (OSError, ValueError):
        pass
    if not data.get("download_dir"):
        data["download_dir"] = DEFAULT_SETTINGS["download_dir"]
    return data


def _writable_dir(path):
    target = os.path.abspath(os.path.expanduser(str(path or "")))
    return target, files_mod._writable(target)


def save_settings(payload):
    payload = payload or {}
    data = settings()
    if "download_dir" in payload:
        target, ok = _writable_dir(payload.get("download_dir"))
        if not ok:
            return {"error": "Нельзя писать в эту папку — выберите домашний каталог"}
        try:
            os.makedirs(target, exist_ok=True)
        except OSError as exc:
            return {"error": "Не удалось создать папку: %s" % exc}
        data["download_dir"] = target
    for key in ("auto_sort",):
        if key in payload:
            data[key] = bool(payload.get(key))
    for key in ("max_down_kbs", "max_up_kbs"):
        if key in payload:
            try:
                data[key] = max(0, int(payload.get(key) or 0))
            except (TypeError, ValueError):
                data[key] = 0
    if "seed_ratio" in payload:
        try:
            data["seed_ratio"] = max(0.0, min(100.0, float(payload.get("seed_ratio") or 0)))
        except (TypeError, ValueError):
            data["seed_ratio"] = 1.0
    if "remove_data" in payload:
        data["remove_data"] = bool(payload.get("remove_data"))
    _ensure_root()
    tmp = _SETTINGS.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, _SETTINGS)
    try:
        _rpc("aria2.changeGlobalOption", [{
            "max-overall-download-limit": "%dk" % data["max_down_kbs"] if data["max_down_kbs"] else "0",
            "max-overall-upload-limit": "%dk" % data["max_up_kbs"] if data["max_up_kbs"] else "0",
        }])
    except Exception:  # noqa: BLE001 - демон может быть не запущен
        pass
    return {"ok": True, "settings": data}


def _secret():
    _ensure_root()
    try:
        value = _SECRET.read_text(encoding="utf-8").strip()
        if value:
            return value
    except OSError:
        pass
    value = secrets.token_hex(16)
    try:
        _SECRET.write_text(value, encoding="utf-8")
        os.chmod(_SECRET, 0o600)
    except OSError:
        pass
    return value


def _port():
    """Порт RPC. Хранится в state-каталоге: 6800 может быть занят чужим aria2."""
    _ensure_root()
    try:
        value = int(_PORT_FILE.read_text(encoding="utf-8").strip())
        if 1024 < value < 65536:
            return value
    except (OSError, ValueError):
        pass
    return DEFAULT_PORT


def _save_port(port):
    try:
        _ensure_root()
        tmp = _PORT_FILE.with_suffix(".tmp")
        tmp.write_text(str(int(port)), encoding="utf-8")
        os.replace(tmp, _PORT_FILE)
    except OSError:
        pass


def _rpc_url(port=None):
    return "http://127.0.0.1:%d/jsonrpc" % int(port or _port())


def _rpc(method, params=None, timeout=8, port=None):
    body = json.dumps({
        "jsonrpc": "2.0", "id": "infinity", "method": method,
        "params": ["token:" + _secret()] + (params or []),
    }).encode("utf-8")
    req = urllib.request.Request(
        _rpc_url(port), data=body,
        headers={"Content-Type": "application/json"}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read()
    except urllib.error.HTTPError as exc:
        # aria2 отвечает HTTP 400 и JSON-RPC ошибкой внутри тела (например
        # «GID ... cannot be unpaused now»). Без разбора тела причина теряется.
        raw = exc.read() or b""
        message = ""
        try:
            parsed = json.loads(raw.decode("utf-8", "replace"))
            error = parsed.get("error")
            message = (str(error.get("message") or "")
                       if isinstance(error, dict) else str(error or ""))
        except ValueError:
            message = raw.decode("utf-8", "replace").strip()
        raise RuntimeError(message or ("aria2 HTTP %s" % exc.code)) from None

    data = json.loads(raw.decode("utf-8", "replace"))
    if data.get("error"):
        msg = data["error"].get("message") if isinstance(data["error"], dict) else data["error"]
        raise RuntimeError(str(msg))
    return data


_DAEMON = {"proc": None}
_START_LOCK = threading.Lock()


def _aria2_path():
    return shutil.which("aria2c") or shutil.which("aria2") or ""


def _port_free(port):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        try:
            sock.bind(("127.0.0.1", int(port)))
            return True
        except OSError:
            return False


def _probe(port):
    """ours — наш демон; foreign — чужой aria2 (другой secret); down — нет ответа."""
    try:
        _rpc("aria2.getVersion", timeout=1.5, port=port)
        return "ours"
    except RuntimeError as exc:
        return "foreign" if "unauthorized" in str(exc).lower() else "down"
    except Exception:  # noqa: BLE001
        return "down"


def _daemon_args(binary, port, cfg):
    args = [
        binary,
        "--enable-rpc",
        "--rpc-listen-all=false",
        "--rpc-listen-port=%d" % int(port),
        "--rpc-secret=" + _secret(),
        "--dir=" + cfg["download_dir"],
        "--continue=true",
        "--auto-file-renaming=false",
        "--bt-save-metadata=true",
        "--seed-ratio=%g" % float(cfg.get("seed_ratio", 1.0)),
        "--summary-interval=0",
        "--quiet=true",
        "--log=" + str(_LOG),
    ]
    if cfg["max_down_kbs"]:
        args.append("--max-overall-download-limit=%dk" % cfg["max_down_kbs"])
    if cfg["max_up_kbs"]:
        args.append("--max-overall-upload-limit=%dk" % cfg["max_up_kbs"])
    return args


def _ensure(timeout=5.0):
    """Возвращает True, если наш RPC-демон доступен (при необходимости поднимает)."""
    with _START_LOCK:
        port = _port()
        state = _probe(port)
        if state == "ours":
            return True
        binary = _aria2_path()
        if not binary:
            return False
        cfg = settings()
        try:
            os.makedirs(cfg["download_dir"], exist_ok=True)
        except OSError:
            pass
        _ensure_root()

        candidates = []
        if state == "down" and _port_free(port):
            candidates.append(port)
        for extra in range(DEFAULT_PORT, DEFAULT_PORT + 21):
            if extra not in candidates and _port_free(extra):
                candidates.append(extra)

        for candidate in candidates:
            try:
                proc = subprocess.Popen(
                    _daemon_args(binary, candidate, cfg),
                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                    start_new_session=True)
            except OSError:
                return False
            _DAEMON["proc"] = proc
            deadline = time.time() + timeout
            while time.time() < deadline:
                if _probe(candidate) == "ours":
                    _save_port(candidate)
                    return True
                if proc.poll() is not None:
                    break
                time.sleep(0.2)
            if proc.poll() is None:
                try:
                    proc.terminate()
                except OSError:
                    pass
        return False


# ───────────────────────── торренты: список и операции ─────────────────────────

def _classify(name):
    ext = os.path.splitext(str(name or ""))[1].lower().lstrip(".")
    if ext in _AUDIO:
        return "music"
    if ext in _VIDEO:
        return "video"
    if ext in _IMAGE:
        return "photos"
    if ext in _BOOK:
        return "books"
    if ext in _ARCHIVE:
        return "archives"
    if ext in _DOC:
        return "documents"
    if ext in _SOFTWARE:
        return "software"
    return "other"


def _items():
    result = []
    for method, params in (
            ("aria2.tellActive", [STATUS_KEYS]),
            ("aria2.tellWaiting", [0, 200, STATUS_KEYS]),
            ("aria2.tellStopped", [0, 200, STATUS_KEYS])):
        result.extend(_rpc(method, params).get("result") or [])
    return result


def _ui_item(item, created=None):
    info_hash = item.get("infoHash") or ""
    torrent = item.get("bittorrent") or {}
    created = created or {}
    names = [os.path.basename((f or {}).get("path") or "")
             for f in item.get("files") or []]
    name = ((torrent.get("info") or {}).get("name")
            or next((n for n in names if n), "")
            or item.get("gid") or "")
    total = int(item.get("totalLength") or 0)
    completed = int(item.get("completedLength") or 0)
    uploaded = int(item.get("uploadLength") or 0)
    down_speed = int(item.get("downloadSpeed") or 0)
    up_speed = int(item.get("uploadSpeed") or 0)
    connections = int(item.get("connections") or 0)
    seeds = int(item.get("numSeeders") or 0)
    progress = (completed / total) if total else 0.0
    status = item.get("status") or ""
    complete = status == "complete" or (progress >= 0.999 and total > 0)
    eta = int((total - completed) / down_speed) if (down_speed and total > completed) else 0
    file_list = []
    for f in item.get("files") or []:
        path = f.get("path") or ""
        length = int(f.get("length") or 0)
        file_done = int(f.get("completedLength") or 0)
        file_list.append({
            "index": int(f.get("index") or 0),
            "name": os.path.basename(path) or path,
            "path": path,
            "length": length,
            "completedLength": file_done,
            "progress": (file_done / length) if length else 0.0,
            "selected": str(f.get("selected", "true")).lower() != "false",
            "media": _classify(os.path.basename(path) or path),
        })
    meta = created.get(info_hash) or {}
    return {
        "infoHash": info_hash,
        "gid": item.get("gid"),
        "name": name,
        "status": status,
        "progress": progress,
        "downloadSpeed": down_speed,
        "uploadSpeed": up_speed,
        "downloaded": completed,
        "uploaded": uploaded,
        "ratio": (uploaded / completed) if completed else 0.0,
        "totalLength": total,
        "numPeers": max(connections, seeds),
        "numSeeders": seeds,
        "connections": connections,
        "seeder": str(item.get("seeder") or "").lower() == "true",
        "timeRemaining": eta,
        "pieceLength": int(item.get("pieceLength") or 0),
        "numPieces": int(item.get("numPieces") or 0),
        "verifiedLength": int(item.get("verifiedLength") or 0),
        "dir": item.get("dir") or "",
        "complete": complete,
        "paused": status == "paused",
        "error": item.get("errorMessage") or "",
        "type": _classify(name) if _classify(name) != "other" else "video",
        "created": bool(meta),
        "createdAt": int(meta.get("created") or 0),
        "torrentPath": meta.get("path") or "",
        "magnetUri": meta.get("magnet") or "",
        "announceList": torrent.get("announceList") or [],
        "comment": torrent.get("comment") or "",
        "creationDate": int(torrent.get("creationDate") or 0),
        "files": file_list,
    }


def _created_item(info_hash, meta):
    """A created torrent that is not currently in aria2."""
    return {
        "infoHash": info_hash,
        "gid": "",
        "name": meta.get("name") or info_hash[:12],
        "status": "created",
        "progress": 1.0,
        "downloadSpeed": 0,
        "uploadSpeed": 0,
        "downloaded": 0,
        "uploaded": 0,
        "ratio": 0.0,
        "totalLength": 0,
        "numPeers": 0,
        "numSeeders": 0,
        "connections": 0,
        "seeder": False,
        "timeRemaining": 0,
        "pieceLength": 0,
        "numPieces": 0,
        "verifiedLength": 0,
        "dir": meta.get("seedDir") or "",
        "complete": True,
        "paused": True,
        "error": "",
        "type": _classify(meta.get("name") or "") or "other",
        "created": True,
        "createdAt": int(meta.get("created") or 0),
        "torrentPath": meta.get("path") or "",
        "magnetUri": meta.get("magnet") or "",
        "announceList": [],
        "comment": "",
        "creationDate": int(meta.get("created") or 0),
        "files": [],
    }


def list_torrents():
    if not _ensure():
        return {"torrents": [], "error": "aria2 не установлен. Установите пакет aria2."}
    try:
        created = _load_created()
        items = [_ui_item(i, created) for i in _items() if i.get("infoHash")]
        known = {item["infoHash"] for item in items}
        for info_hash, meta in created.items():
            if info_hash not in known:
                items.append(_created_item(info_hash, meta))
    except Exception as exc:  # noqa: BLE001
        return {"torrents": [], "error": str(exc)}
    items.sort(key=lambda t: (t["complete"], -(t["downloaded"] or 0)))
    return {"torrents": items}


def details(info_hash):
    """Full statistics for one torrent: peers, seeds, trackers and files."""
    if not info_hash or not _ensure(2.0):
        return {"error": "aria2 недоступен. Установите пакет aria2."}
    gid = _gid_for(info_hash)
    if not gid:
        meta = _load_created().get(info_hash)
        if meta:
            return {"ok": True, "torrent": _created_item(info_hash, meta),
                    "peers": [], "servers": [], "trackers": []}
        return {"error": "Торрент не найден"}
    keys = list(dict.fromkeys(STATUS_KEYS + ["bitfield"]))
    try:
        status = _rpc("aria2.tellStatus", [gid, keys]).get("result") or {}
    except Exception as exc:  # noqa: BLE001
        return {"error": str(exc)}
    item = _ui_item(status, _load_created())
    try:
        raw_peers = _rpc("aria2.getPeers", [gid]).get("result") or []
    except Exception:  # noqa: BLE001
        raw_peers = []
    peers = []
    for peer in raw_peers:
        peers.append({
            "ip": peer.get("ip") or "",
            "port": int(peer.get("port") or 0),
            "downloadSpeed": int(peer.get("downloadSpeed") or 0),
            "uploadSpeed": int(peer.get("uploadSpeed") or 0),
            "seeder": str(peer.get("seeder") or "").lower() == "true",
            "amChoking": str(peer.get("amChoking") or "").lower() == "true",
            "peerChoking": str(peer.get("peerChoking") or "").lower() == "true",
        })
    try:
        servers = _rpc("aria2.getServers", [gid]).get("result") or []
    except Exception:  # noqa: BLE001
        servers = []
    trackers = (status.get("bittorrent") or {}).get("announceList") or []
    return {"ok": True, "torrent": item, "peers": peers,
            "servers": servers, "trackers": trackers}


def seed_created(info_hash):
    """Add a previously created .torrent back to aria2 for seeding."""
    meta = _load_created().get(info_hash)
    if not meta:
        return {"error": "Созданный торрент не найден"}
    target = meta.get("path") or ""
    try:
        with open(target, "rb") as handle:
            data = base64.b64encode(handle.read()).decode("ascii")
    except OSError as exc:
        return {"error": "Не удалось прочитать .torrent: %s" % exc}
    if not _ensure(5.0):
        return {"error": "aria2 недоступен"}
    try:
        gid = _rpc("aria2.addTorrent", [
            data, [], {
                "dir": meta.get("seedDir") or "",
                "bt-seed-unverified": "true",
                "seed-ratio": "%g" % float(settings().get("seed_ratio", 1.0)),
                "stream-piece-selector": "inorder",
                "bt-prioritize-piece": "head",
            },
        ], timeout=30).get("result") or ""
    except Exception as exc:  # noqa: BLE001
        return {"error": str(exc)}
    meta["gid"] = gid
    with _LOCK:
        created = _load_created()
        created[info_hash] = meta
        _save_created(created)
    return {"ok": True, "gid": gid}


def _gid_for(info_hash):
    # aria2 может быть не установлен или ещё не поднят: _items() тогда
    # выбрасывает исключение. Для действий над торрентом это не 500, а
    # обычная «не найдено» — страница покажет сообщение.
    try:
        for item in _items():
            if item.get("infoHash") == info_hash:
                return item.get("gid")
    except Exception:  # noqa: BLE001
        return None
    return None


def add(payload):
    payload = payload or {}
    if not _ensure():
        return {"error": "aria2 не установлен. Установите пакет aria2."}
    cfg = settings()
    options = {
        "dir": cfg["download_dir"],
        "seed-ratio": "%g" % float(cfg.get("seed_ratio", 1.0)),
        # Sequential download lets the app stream the growing file, and the
        # head priority makes the first pieces available first.
        "stream-piece-selector": "inorder",
        "bt-prioritize-piece": "head",
        "bt-save-metadata": "true",
    }
    try:
        if payload.get("file_base64"):
            gid = _rpc("aria2.addTorrent", [payload["file_base64"], [], options]).get("result")
            return {"gid": gid, "name": payload.get("name") or ""}
        source = (payload.get("magnet") or payload.get("source")
                  or payload.get("torrent_url") or payload.get("url") or "").strip()
        if not source:
            return {"error": "Нужна magnet-ссылка или .torrent файл"}
        gid = _rpc("aria2.addUri", [[source], options]).get("result")
        return {"gid": gid, "name": ""}
    except Exception as exc:  # noqa: BLE001
        return {"error": str(exc)}


def _gid_status(gid):
    try:
        result = _rpc("aria2.tellStatus", [gid, ["gid", "status"]]).get("result") or {}
        return str(result.get("status") or "")
    except Exception:  # noqa: BLE001
        return ""


def pause(info_hash):
    if not _ensure():
        return {"error": "aria2 не установлен. Установите пакет aria2."}
    gid = _gid_for(info_hash)
    if not gid:
        return {"error": "Торрент не найден"}
    try:
        # aria2.pause в 1.37 возвращает gid, но торрент остаётся active;
        # forcePause действительно переводит загрузку в paused.
        _rpc("aria2.forcePause", [gid])
        return {"ok": True}
    except Exception as exc:  # noqa: BLE001
        return {"error": str(exc)}


def resume(info_hash):
    if not _ensure():
        return {"error": "aria2 не установлен. Установите пакет aria2."}
    gid = _gid_for(info_hash)
    if not gid:
        return {"error": "Торрент не найден"}
    if _gid_status(gid) == "active":
        return {"ok": True}
    try:
        _rpc("aria2.unpause", [gid])
        return {"ok": True}
    except Exception as exc:  # noqa: BLE001
        # Повторный клик «Продолжить» не должен показывать ошибку.
        if "cannot be unpaused" in str(exc):
            return {"ok": True}
        return {"error": str(exc)}


def _torrent_file_paths(gid):
    """Return files belonging to *gid* under the configured download dir."""
    try:
        status = _rpc("aria2.tellStatus", [gid, ["files", "dir"]]).get("result") or {}
    except Exception:  # noqa: BLE001
        return []
    root = os.path.abspath(settings()["download_dir"])
    paths = []
    for item in status.get("files") or []:
        raw = str((item or {}).get("path") or "")
        if not raw:
            continue
        target = os.path.abspath(raw)
        if target == root or not target.startswith(root + os.sep):
            continue
        paths.append(target)
    return paths


def _delete_torrent_paths(paths):
    root = os.path.abspath(settings()["download_dir"])
    deleted = 0
    errors = []
    for target in paths:
        try:
            if os.path.isfile(target) or os.path.islink(target):
                os.remove(target)
                deleted += 1
        except OSError as exc:
            errors.append(str(exc))
            continue
        parent = os.path.dirname(target)
        while parent.startswith(root + os.sep) and parent != root:
            try:
                os.rmdir(parent)
            except OSError:
                break
            parent = os.path.dirname(parent)
    return deleted, errors


def remove(info_hash, delete_files=False):
    if not _ensure():
        return {"error": "aria2 не установлен. Установите пакет aria2."}
    gid = _gid_for(info_hash)
    if not gid:
        with _LOCK:
            created = _load_created()
            if info_hash in created:
                created.pop(info_hash, None)
                _save_created(created)
                return {"ok": True}
        return {"error": "Торрент не найден"}
    paths = _torrent_file_paths(gid) if delete_files else []
    try:
        _rpc("aria2.remove", [gid])
        try:
            _rpc("aria2.removeDownloadResult", [gid])
        except Exception:  # noqa: BLE001
            pass
        with _LOCK:
            created = _load_created()
            if info_hash in created:
                created.pop(info_hash, None)
                _save_created(created)
    except Exception as exc:  # noqa: BLE001
        return {"error": str(exc)}
    deleted, errors = _delete_torrent_paths(paths) if paths else (0, [])
    return {"ok": True, "deleted_files": deleted, "delete_errors": errors}


def _library_roots():
    cfg = settings()
    home = os.path.expanduser("~")
    roots = [cfg["download_dir"]]
    if not cfg.get("auto_sort"):
        for sub in ("Music", "Videos", "Pictures", "Books", "Documents", "Downloads"):
            roots.append(os.path.join(home, sub))
        return roots
    return roots


def _walk_files(roots, limit=5000):
    seen, out = set(), []
    for root in roots:
        if not os.path.isdir(root):
            continue
        for current, dirs, names in os.walk(root):
            dirs[:] = [d for d in dirs if not d.startswith(".")]
            for name in names:
                if name.startswith("."):
                    continue
                path = os.path.abspath(os.path.join(current, name))
                real = os.path.realpath(path)
                if real in seen:
                    continue
                seen.add(real)
                try:
                    size = os.path.getsize(path)
                except OSError:
                    continue
                out.append({"name": name, "path": path, "size": size,
                            "kind": _classify(name)})
                if len(out) >= limit:
                    return out
    return out


def files(scope="downloaded"):
    cfg = settings()
    roots = [cfg["download_dir"]]
    if str(scope) == "all":
        roots = _library_roots() + roots
    return {"files": _walk_files(roots)}


def open_folder(path):
    target = os.path.abspath(os.path.expanduser(str(path or "")))
    if os.path.isfile(target):
        target = os.path.dirname(target)
    if not os.path.isdir(target):
        return {"error": "Папка не найдена"}
    try:
        subprocess.Popen(["xdg-open", target], stdout=subprocess.DEVNULL,
                         stderr=subprocess.DEVNULL, start_new_session=True)
    except OSError as exc:
        return {"error": str(exc)}
    return {"ok": True}


def stream(info_hash, index):
    """Путь к локальному файлу торрента (для /api/torrent/stream)."""
    if not info_hash or not _ensure(2.0):
        return ""
    try:
        gid = _gid_for(info_hash)
        if not gid:
            return ""
        status = _rpc("aria2.tellStatus", [gid, ["files"]]).get("result") or {}
        items = status.get("files") or []
        try:
            idx = int(index or 0)
        except (TypeError, ValueError):
            idx = 0
        if idx < 0 or idx >= len(items):
            idx = 0
        if not items:
            return ""
        path = items[idx].get("path") or ""
        return path if path and os.path.isfile(path) else ""
    except Exception:  # noqa: BLE001
        return ""


# ───────────────────────── починка «кракозябр» ─────────────────────────

def _fixed_name(name):
    if not name or "\ufffd" in name:
        return None
    try:
        fixed = name.encode("latin-1").decode("utf-8")
    except (UnicodeEncodeError, UnicodeDecodeError):
        return None
    if fixed and fixed != name and "\ufffd" not in fixed and "/" not in fixed:
        return fixed
    return None


def fix_names(payload=None):
    root = settings()["download_dir"]
    if not os.path.isdir(root):
        return {"renamed": 0}
    renamed = 0
    for current, dirs, names in os.walk(root, topdown=False):
        for name in names + dirs:
            fixed = _fixed_name(name)
            if not fixed:
                continue
            src = os.path.join(current, name)
            dst = os.path.join(current, fixed)
            if os.path.exists(dst):
                continue
            try:
                os.rename(src, dst)
                renamed += 1
            except OSError:
                continue
    return {"ok": True, "renamed": renamed}


# ───────────────────────── создание .torrent ─────────────────────────

def _bencode(value):
    if isinstance(value, bool):
        value = int(value)
    if isinstance(value, int):
        return b"i%de" % value
    if isinstance(value, str):
        value = value.encode("utf-8")
    if isinstance(value, bytes):
        return b"%d:%s" % (len(value), value)
    if isinstance(value, (list, tuple)):
        return b"l" + b"".join(_bencode(v) for v in value) + b"e"
    if isinstance(value, dict):
        # Бенкод требует сортировки ключей по СЫРЫМ байтам ключа, а не по
        # закодированному виду `len:key` — иначе infoHash не совпадёт с тем,
        # что насчитает любой клиент (aria2, qBittorrent).
        items = []
        for key, item in value.items():
            raw = key.encode("utf-8") if isinstance(key, str) else key
            items.append((raw, item))
        items.sort(key=lambda pair: pair[0])
        out = bytearray(b"d")
        for raw, item in items:
            out += _bencode(raw)
            out += _bencode(item)
        out += b"e"
        return bytes(out)
    raise TypeError("bencode: неподдерживаемый тип %r" % type(value))


def _safe_filename(name):
    text = re.sub(r"[\\/:*?\"<>|\x00-\x1f]", "_", str(name or "")).strip(" .")
    return text[:120] or "torrent"


def _task_update(task_id, **fields):
    with _LOCK:
        task = _TASKS.get(task_id)
        if task is not None:
            task.update(fields)


def _build_torrent(task_id, paths, name, tracker, seed, root_hint=""):
    try:
        sizes = []
        for path in paths:
            sizes.append(os.path.getsize(path))
        total = sum(sizes)
        piece = 1 << 18 if total <= (1 << 30) else 1 << 20
        if root_hint and os.path.isdir(root_hint):
            # The user selected a folder: keep it as the torrent root even if
            # it currently contains a single file.
            root = root_hint
            base = os.path.basename(root) or (
                "torrent-" + time.strftime("%Y%m%d-%H%M%S"))
            single_file = False
        else:
            single_file = len(paths) == 1 and os.path.isfile(paths[0])
            # The torrent root must match the real data path for seeding:
            #   single file -> info.name = file name, dir = its parent;
            #   folder/many -> info.name = common folder name, dir = its parent.
            common = paths[0]
            try:
                common = os.path.commonpath(paths)
            except ValueError:
                common = os.path.dirname(paths[0])
            if single_file:
                root = paths[0]
                base = os.path.basename(root)
            else:
                root = common if os.path.isdir(common) else os.path.dirname(common)
                base = os.path.basename(root) or (
                    "torrent-" + time.strftime("%Y%m%d-%H%M%S"))
        seed_dir = os.path.dirname(root) or os.path.dirname(paths[0])
        display = name or base
        info = {"name": base, "piece length": piece}
        if single_file:
            info["length"] = total
        else:
            entries = []
            for path, size in zip(paths, sizes):
                rel = os.path.relpath(path, root)
                if rel.startswith("..") or os.path.isabs(rel):
                    rel = os.path.basename(path)
                entries.append({"length": size, "path": rel.split(os.sep)})
            info["files"] = entries
        pieces = bytearray()
        buffer = b""
        done = 0
        for path in paths:
            with open(path, "rb") as handle:
                while True:
                    chunk = handle.read(1 << 20)
                    if not chunk:
                        break
                    buffer += chunk
                    done += len(chunk)
                    while len(buffer) >= piece:
                        pieces += hashlib.sha1(buffer[:piece]).digest()
                        buffer = buffer[piece:]
                    if total:
                        _task_update(task_id, percent=min(99, int(done * 100 / total)))
        if buffer:
            pieces += hashlib.sha1(buffer).digest()
        info["pieces"] = bytes(pieces)
        bencoded_info = _bencode(info)
        info_hash = hashlib.sha1(bencoded_info).hexdigest()
        torrent = {
            "announce": tracker or DEFAULT_TRACKER,
            "created by": "Infinity OS",
            "creation date": int(time.time()),
            "info": info,
        }
        data = _bencode(torrent)
        out_dir = settings()["download_dir"]
        try:
            os.makedirs(out_dir, exist_ok=True)
        except OSError:
            out_dir = core.DATA_DIR
        target = os.path.join(out_dir, _safe_filename(display) + ".torrent")
        with open(target, "wb") as handle:
            handle.write(data)
        magnet = "magnet:?xt=urn:btih:%s&dn=%s" % (
            info_hash, urllib.parse.quote(base))
        seeded = False
        seed_error = ""
        gid = ""
        if seed:
            try:
                if not _ensure(5.0):
                    raise RuntimeError("aria2 недоступен")
                gid = _rpc("aria2.addTorrent", [
                    base64.b64encode(data).decode("ascii"), [], {
                        "dir": seed_dir,
                        "bt-seed-unverified": "true",
                        "stream-piece-selector": "inorder",
                        "bt-prioritize-piece": "head",
                    },
                ], timeout=30).get("result") or ""
                seeded = bool(gid)
            except Exception as exc:  # noqa: BLE001
                seed_error = str(exc)
        with _LOCK:
            created = _load_created()
            created[info_hash] = {
                "name": base,
                "displayName": display,
                "path": target,
                "magnet": magnet,
                "tracker": tracker or DEFAULT_TRACKER,
                "seedDir": seed_dir,
                "created": int(time.time()),
                "gid": gid,
            }
            _save_created(created)
        _task_update(
            task_id, done=True, percent=100, name=base, displayName=display,
            infoHash=info_hash, magnetUri=magnet, path=target,
            seeded=seeded, seedError=seed_error, seedDir=seed_dir,
            torrentFileBase64=base64.b64encode(data).decode("ascii"))
    except Exception as exc:  # noqa: BLE001
        _task_update(task_id, done=True, percent=0, error=str(exc))


def create(payload):
    payload = payload or {}
    raw = payload.get("files") or []
    if isinstance(raw, str):
        raw = [raw]
    paths = []
    roots = []
    for item in raw:
        path = os.path.abspath(os.path.expanduser(str(item)))
        if os.path.isdir(path):
            roots.append(path)
            for current, _dirs, names in os.walk(path):
                for name in names:
                    file_path = os.path.join(current, name)
                    if os.path.isfile(file_path) and not files_mod._denied(file_path):
                        paths.append(file_path)
        elif os.path.isfile(path) and not files_mod._denied(path):
            paths.append(path)
            roots.append(path)
    if not paths:
        return {"error": "Не выбраны существующие файлы"}
    root_hint = roots[0] if len(roots) == 1 and os.path.isdir(roots[0]) else ""
    tracker = str(payload.get("tracker") or "").strip() or DEFAULT_TRACKER
    seed = payload.get("seed", True) is not False
    task_id = uuid.uuid4().hex[:12]
    with _LOCK:
        _TASKS[task_id] = {"taskId": task_id, "percent": 0, "done": False}
        _TASK_ORDER.append(task_id)
        while len(_TASK_ORDER) > 20:
            _TASKS.pop(_TASK_ORDER.pop(0), None)
    threading.Thread(target=_build_torrent,
                     args=(task_id, paths, str(payload.get("name") or "").strip(),
                           tracker, seed, root_hint),
                     daemon=True).start()
    return {"taskId": task_id}


def create_status(task_id):
    with _LOCK:
        task = _TASKS.get(task_id)
        if task is None:
            return {"error": "Задача не найдена"}
        return dict(task)


# ───────────────────────── медиа-репозитории ─────────────────────────

def _load_repos():
    _ensure_root()
    try:
        data = json.loads(_REPOS.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    repos = data.get("repos") if isinstance(data, dict) else data
    return repos if isinstance(repos, list) else []


def _save_repos(repos):
    _ensure_root()
    tmp = _REPOS.with_suffix(".json.tmp")
    tmp.write_text(json.dumps({"version": 1, "repos": repos},
                              ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, _REPOS)


def _clean_items(items):
    cleaned = []
    for item in items or []:
        if not isinstance(item, dict):
            continue
        title = str(item.get("title") or "").strip()
        if not title:
            continue
        cleaned.append({
            "title": title,
            "type": str(item.get("type") or "other"),
            "description": str(item.get("description") or ""),
            "size": str(item.get("size") or ""),
            "year": item.get("year") or "",
            "magnet": str(item.get("magnet") or ""),
            "torrent_url": str(item.get("torrent_url") or ""),
        })
    return cleaned


def repos_list():
    return {"repos": [{
        "id": repo.get("id"),
        "name": repo.get("name") or "Репозиторий",
        "description": repo.get("description") or "",
        "itemCount": len(repo.get("items") or []),
        "addedAt": repo.get("addedAt") or 0,
    } for repo in _load_repos()]}


def _read_source(source):
    """Возвращает (name, description, items) или бросает ValueError."""
    text = ""
    if source == "builtin:test":
        return ("Демо-каталог",
                "Пустой демо-каталог. Загрузите JSON с magnet-ссылками или "
                ".torrent-ссылками (кнопка «Загрузить JSON»).", [])
    if source.startswith("http://") or source.startswith("https://"):
        req = urllib.request.Request(source, headers={"User-Agent": "InfinityOS"})
        with urllib.request.urlopen(req, timeout=10) as resp:
            raw = resp.read(4 * 1024 * 1024)
        text = raw.decode("utf-8", "replace")
    elif os.path.isfile(os.path.expanduser(source)):
        with open(os.path.expanduser(source), encoding="utf-8", errors="replace") as handle:
            text = handle.read()
    else:
        raise ValueError("Источник не найден: нужен URL или путь к JSON")
    try:
        data = json.loads(text)
    except ValueError as exc:
        raise ValueError("Невалидный JSON: %s" % exc)
    if not isinstance(data, dict) or not isinstance(data.get("items"), list):
        raise ValueError("В JSON нет поля items (массив)")
    return (str(data.get("name") or "Импортированный каталог"),
            str(data.get("description") or ""),
            _clean_items(data.get("items")))


def repos_add(payload):
    payload = payload or {}
    try:
        if isinstance(payload.get("repo"), dict):
            repo = payload["repo"]
            items = _clean_items(repo.get("items"))
            name = str(repo.get("name") or "Импортированный каталог")
            description = str(repo.get("description") or "")
        else:
            source = str(payload.get("source") or "").strip()
            if not source:
                return {"error": "Укажите URL, путь к JSON или magnet"}
            if source.startswith("magnet:"):
                return add({"magnet": source})
            name, description, items = _read_source(source)
    except (ValueError, OSError) as exc:
        return {"error": str(exc)}
    repo = {
        "id": uuid.uuid4().hex[:12],
        "name": name,
        "description": description,
        "addedAt": time.time(),
        "items": items,
    }
    repos = _load_repos()
    repos.append(repo)
    _save_repos(repos)
    return {"repo": {"id": repo["id"], "name": repo["name"],
                     "itemCount": len(items), "addedAt": repo["addedAt"]}}


def repos_remove(repo_id):
    repos = _load_repos()
    kept = [repo for repo in repos if repo.get("id") != repo_id]
    if len(kept) == len(repos):
        return {"error": "Репозиторий не найден"}
    _save_repos(kept)
    return {"ok": True}


def repos_items(repo_id):
    for repo in _load_repos():
        if repo.get("id") == repo_id:
            return {"id": repo.get("id"), "name": repo.get("name") or "",
                    "items": repo.get("items") or []}
    return {"error": "Репозиторий не найден"}


def repos_download(payload):
    payload = payload or {}
    repo_id = str(payload.get("repoId") or "")
    item = payload.get("item") or {}
    if not isinstance(item, dict) or not item:
        for repo in _load_repos():
            if repo.get("id") == repo_id:
                items = repo.get("items") or []
                if items:
                    item = items[0]
                break
    if not isinstance(item, dict):
        return {"error": "Элемент не найден"}
    magnet = str(item.get("magnet") or "").strip()
    torrent_url = str(item.get("torrent_url") or "").strip()
    title = str(item.get("title") or "")
    if magnet:
        result = add({"magnet": magnet})
        result.setdefault("name", title)
        return result
    if torrent_url:
        try:
            req = urllib.request.Request(torrent_url,
                                         headers={"User-Agent": "InfinityOS"})
            with urllib.request.urlopen(req, timeout=15) as resp:
                raw = resp.read(16 * 1024 * 1024)
            encoded = base64.b64encode(raw).decode("ascii")
            result = add({"file_base64": encoded, "name": title})
            result.setdefault("name", title)
            return result
        except OSError as exc:
            return {"error": "Не удалось скачать .torrent: %s" % exc}
    return {"error": "У элемента нет magnet или torrent_url"}
