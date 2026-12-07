"""ProtonDB offline database for IPlay.

The compact index ships with the shell.  The full report database is shipped
gzipped and unpacked into the user's data directory on first use, with
progress reported through /api/protondb/status.
"""
from __future__ import annotations

import gzip
import json
import os
import threading
import time

from . import core

DB_DIR = core.SHELL_DIR / "static" / "db"
CACHE_DIR = core.DATA_DIR / "protondb"
FULL_GZ = DB_DIR / "protondb-full.json.gz"
FULL_JSON = CACHE_DIR / "protondb-full.json"
MANIFEST = DB_DIR / "manifest.json"
INDEX = DB_DIR / "protondb-index.json"

_LOCK = threading.RLock()
_STATE = {
    "running": False,
    "bytes": 0,
    "total": 0,
    "error": "",
    "started": 0.0,
    "finished": 0.0,
}

_FULL_LOCK = threading.RLock()
_FULL_GAMES: dict[str, dict] | None = None
_FULL_STAMP: tuple[int, int] | None = None
_FULL_ERROR_STAMP: tuple[int, int] | None = None

_INDEX_LOCK = threading.RLock()
_INDEX_DATA: dict | None = None
_INDEX_STAMP: tuple[int, int] | None = None


def _stamp(path) -> tuple[int, int] | None:
    try:
        stat = path.stat()
        return (int(stat.st_mtime_ns), int(stat.st_size))
    except OSError:
        return None


def _manifest() -> dict:
    try:
        return json.loads(MANIFEST.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def _total() -> int:
    data = _manifest()
    files = data.get("files") if isinstance(data.get("files"), dict) else {}
    entry = files.get("protondb-full.json") if isinstance(files, dict) else {}
    try:
        return int((entry or {}).get("bytes") or 0)
    except (TypeError, ValueError):
        return 0


def _size(path) -> int:
    try:
        return int(path.stat().st_size)
    except OSError:
        return 0


def status() -> dict:
    with _LOCK:
        state = dict(_STATE)
    total = int(state.get("total") or _total())
    ready = _size(FULL_JSON) > 0
    bytes_done = _size(FULL_JSON) if ready else int(state.get("bytes") or 0)
    progress = 1.0 if ready else (bytes_done / total if total > 0 else 0.0)
    return {
        "ready": ready,
        "unpacking": bool(state.get("running")),
        "progress": round(min(1.0, max(0.0, progress)), 4),
        "bytes": bytes_done,
        "total": total,
        "error": str(state.get("error") or ""),
        "index": _size(INDEX) > 0,
        "compressed": _size(FULL_GZ) > 0,
        "started": float(state.get("started") or 0),
        "finished": float(state.get("finished") or 0),
    }


def unpack() -> dict:
    with _LOCK:
        if _STATE["running"]:
            return {"ok": True, "started": False, "status": status()}
        if _size(FULL_JSON) > 0:
            return {"ok": True, "ready": True, "status": status()}
        if _size(FULL_GZ) == 0:
            return {"ok": False, "error": "Файл базы не найден", "status": status()}
        _STATE.update({
            "running": True,
            "bytes": 0,
            "total": _total(),
            "error": "",
            "started": time.time(),
            "finished": 0.0,
        })
    threading.Thread(target=_unpack_worker, daemon=True, name="protondb-unpack").start()
    return {"ok": True, "started": True, "status": status()}


def _unpack_worker() -> None:
    tmp = FULL_JSON.with_suffix(".json.tmp")
    try:
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        with gzip.open(FULL_GZ, "rb") as source, open(tmp, "wb") as target:
            while True:
                chunk = source.read(1024 * 1024)
                if not chunk:
                    break
                target.write(chunk)
                with _LOCK:
                    _STATE["bytes"] += len(chunk)
        os.replace(tmp, FULL_JSON)
        with _LOCK:
            _STATE["running"] = False
            _STATE["bytes"] = _size(FULL_JSON)
            _STATE["finished"] = time.time()
        _invalidate_full()
    except Exception as exc:  # noqa: BLE001 - report the reason to the UI
        try:
            tmp.unlink(missing_ok=True)
        except OSError:
            pass
        with _LOCK:
            _STATE["running"] = False
            _STATE["error"] = str(exc)
            _STATE["finished"] = time.time()


def _invalidate_full() -> None:
    global _FULL_GAMES, _FULL_STAMP, _FULL_ERROR_STAMP
    with _FULL_LOCK:
        _FULL_GAMES = None
        _FULL_STAMP = None
        _FULL_ERROR_STAMP = None


def _load_full() -> dict[str, dict] | None:
    global _FULL_GAMES, _FULL_STAMP, _FULL_ERROR_STAMP
    stamp = _stamp(FULL_JSON)
    if stamp is None:
        return None
    with _FULL_LOCK:
        if _FULL_GAMES is not None and _FULL_STAMP == stamp:
            return _FULL_GAMES
        if _FULL_ERROR_STAMP == stamp:
            return None
        try:
            data = json.loads(FULL_JSON.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            _FULL_GAMES = None
            _FULL_STAMP = None
            _FULL_ERROR_STAMP = stamp
            return None
        games: dict[str, dict] = {}
        for item in data.get("games") or []:
            if isinstance(item, dict) and item.get("id"):
                games[str(item["id"])] = item
        _FULL_GAMES = games
        _FULL_STAMP = stamp
        _FULL_ERROR_STAMP = None
        return games


def game(appid: str) -> dict:
    appid = str(appid or "").strip()
    if not appid:
        return {"ok": False, "error": "Не указан appid", "status": status()}
    if _size(FULL_JSON) == 0:
        return {"ok": False, "error": "База ещё не распакована", "status": status()}
    games = _load_full()
    if games is None:
        return {"ok": False, "error": "Не удалось прочитать базу", "status": status()}
    item = games.get(appid)
    if item is None:
        return {"ok": False, "error": "Игра не найдена", "status": status()}
    return {"ok": True, "game": item, "status": status()}


def index() -> dict:
    global _INDEX_DATA, _INDEX_STAMP
    stamp = _stamp(INDEX)
    if stamp is None:
        return {"ok": False, "error": "Индекс базы не найден"}
    with _INDEX_LOCK:
        if _INDEX_DATA is not None and _INDEX_STAMP == stamp:
            return {"ok": True, "data": _INDEX_DATA}
        try:
            data = json.loads(INDEX.read_text(encoding="utf-8"))
        except (OSError, ValueError) as exc:
            return {"ok": False, "error": str(exc)}
        _INDEX_DATA = data
        _INDEX_STAMP = stamp
        return {"ok": True, "data": data}
