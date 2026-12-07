"""Полнотекстовый индекс файлов на SQLite FTS5 (C3).

Индекс строится в фоне по домашним каталогам, не следует по симлинкам и
пропускает служебные папки. Поиск идёт по имени/пути, а при наличии FTS5 —
с ранжированием. База лежит в DATA_DIR и доступна только владельцу.
"""
from __future__ import annotations

import os
import sqlite3
import threading
import time
from pathlib import Path

from . import core

DB_PATH = core.DATA_DIR / "fileindex.db"
MAX_FILES = 60000
_SKIP_DIRS = {
    ".git", ".cache", ".local", ".config", ".npm", ".cargo", ".rustup",
    "__pycache__", "node_modules", "venv", ".venv", "dist", "build",
    ".steam", ".wine", "site-packages", "AppData", "Library",
}
_ROOTS = (
    "~", "~/Desktop", "~/Documents", "~/Downloads", "~/Pictures",
    "~/Music", "~/Videos", "~/Books", "~/Projects",
)
_TEXT_EXT = {
    ".txt", ".md", ".rst", ".py", ".js", ".ts", ".tsx", ".jsx", ".json",
    ".html", ".css", ".lua", ".sh", ".toml", ".yaml", ".yml", ".ini",
    ".conf", ".c", ".h", ".cpp", ".rs", ".go", ".java", ".sql", ".csv",
}

_LOCK = threading.Lock()
_STATE = {
    "running": False, "done": 0, "total": 0, "error": "",
    "started": 0.0, "finished": 0.0, "count": 0, "roots": [],
}
_STOP = threading.Event()
_THREAD = None


def _roots():
    result = []
    for value in _ROOTS:
        path = os.path.abspath(os.path.expanduser(value))
        if os.path.isdir(path) and path not in result:
            result.append(path)
    return result


def _connect():
    core.DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH), timeout=10)
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA synchronous=NORMAL")
    conn.execute(
        "CREATE TABLE IF NOT EXISTS files("
        "path TEXT PRIMARY KEY, name TEXT, dir TEXT, ext TEXT,"
        "size INTEGER, mtime REAL)")
    try:
        conn.execute(
            "CREATE VIRTUAL TABLE IF NOT EXISTS files_fts USING fts5("
            "name, path, dir, tokenize='unicode61')")
    except sqlite3.OperationalError:
        # Сборка SQLite без FTS5: остаётся LIKE-поиск по обычной таблице.
        pass
    try:
        os.chmod(DB_PATH, 0o600)
    except OSError:
        pass
    return conn


def _fts_available(conn):
    try:
        row = conn.execute(
            "SELECT 1 FROM sqlite_master WHERE name='files_fts'").fetchone()
        return bool(row)
    except sqlite3.Error:
        return False


def _iter_files(roots):
    for root in roots:
        for current, dirs, files in os.walk(root):
            if _STOP.is_set():
                return
            dirs[:] = [d for d in dirs
                       if d not in _SKIP_DIRS and not d.startswith(".")]
            for name in files:
                if _STOP.is_set():
                    return
                if name.startswith("."):
                    continue
                path = os.path.join(current, name)
                try:
                    stat = os.stat(path)
                except OSError:
                    continue
                yield (path, name, current,
                       os.path.splitext(name)[1].lower(),
                       int(stat.st_size), float(stat.st_mtime))


def _build():
    global _THREAD
    roots = _roots()
    with _LOCK:
        if _STATE["running"]:
            return False
        _STATE.update({"running": True, "done": 0, "total": 0, "error": "",
                       "started": time.time(), "finished": 0.0,
                       "roots": roots})
    _STOP.clear()

    def worker():
        conn = None
        try:
            conn = _connect()
            with conn:
                conn.execute("DELETE FROM files")
                try:
                    conn.execute("DELETE FROM files_fts")
                except sqlite3.Error:
                    pass
            batch = []
            count = 0
            for entry in _iter_files(roots):
                if count >= MAX_FILES:
                    break
                batch.append(entry)
                count += 1
                if len(batch) >= 400:
                    _insert(conn, batch)
                    batch = []
                    with _LOCK:
                        _STATE["done"] = count
            if batch:
                _insert(conn, batch)
            if _fts_available(conn):
                with conn:
                    try:
                        conn.execute(
                            "INSERT INTO files_fts(rowid, name, path, dir) "
                            "SELECT rowid, name, path, dir FROM files")
                    except sqlite3.Error:
                        pass
            with _LOCK:
                _STATE.update({"done": count, "total": count,
                               "finished": time.time(), "error": ""})
        except Exception as exc:  # индекс не должен ронять сервер
            with _LOCK:
                _STATE["error"] = str(exc)
                _STATE["finished"] = time.time()
        finally:
            if conn is not None:
                try:
                    conn.close()
                except sqlite3.Error:
                    pass
            with _LOCK:
                _STATE["running"] = False
                try:
                    _STATE["count"] = db_count()
                except Exception:
                    pass
            global _THREAD
            _THREAD = None

    _THREAD = threading.Thread(target=worker, daemon=True, name="file-index")
    _THREAD.start()
    return True


def _insert(conn, batch):
    with conn:
        conn.executemany(
            "INSERT OR REPLACE INTO files(path,name,dir,ext,size,mtime) "
            "VALUES(?,?,?,?,?,?)", batch)


def ensure_async(force=False):
    with _LOCK:
        running = _STATE["running"]
    if running:
        return False
    if not force and _STATE.get("finished") and not _STATE.get("error"):
        return False
    return _build()


def db_count():
    try:
        conn = sqlite3.connect(str(DB_PATH), timeout=5)
        try:
            row = conn.execute("SELECT COUNT(*) FROM files").fetchone()
        finally:
            conn.close()
        return int(row[0] if row else 0)
    except sqlite3.Error:
        return 0


def status():
    with _LOCK:
        state = dict(_STATE)
    state["count"] = db_count()
    state["db"] = str(DB_PATH)
    state["max_files"] = MAX_FILES
    return {"ok": True, **state}


def _query_terms(query):
    return [part for part in
            "".join(ch if (ch.isalnum() or ch in "-_./") else " "
                    for ch in str(query or "")).split()
            if part][:8]


def search(query, limit=100):
    query = str(query or "").strip()
    if not query:
        return {"ok": False, "error": "пустой запрос", "items": []}
    try:
        limit = max(1, min(500, int(limit)))
    except (TypeError, ValueError):
        limit = 100
    ensure_async()
    conn = None
    try:
        conn = _connect()
        rows = []
        terms = _query_terms(query)
        if terms and _fts_available(conn):
            match = " ".join('"%s"*' % term.replace('"', "") for term in terms)
            try:
                rows = conn.execute(
                    "SELECT f.path, f.name, f.dir, f.ext, f.size, f.mtime "
                    "FROM files_fts JOIN files f ON f.rowid = files_fts.rowid "
                    "WHERE files_fts MATCH ? ORDER BY rank LIMIT ?",
                    (match, limit)).fetchall()
            except sqlite3.Error:
                rows = []
        if not rows:
            like = "%" + query + "%"
            rows = conn.execute(
                "SELECT path, name, dir, ext, size, mtime FROM files "
                "WHERE name LIKE ? OR path LIKE ? ORDER BY mtime DESC LIMIT ?",
                (like, like, limit)).fetchall()
    except sqlite3.Error as exc:
        return {"ok": False, "error": str(exc), "items": []}
    finally:
        if conn is not None:
            try:
                conn.close()
            except sqlite3.Error:
                pass
    with _LOCK:
        indexing = bool(_STATE.get("running")) and not rows
    items = []
    for path, name, folder, ext, size, mtime in rows:
        items.append({
            "name": name,
            "path": path,
            "dir": folder,
            "type": "dir" if os.path.isdir(path) else "file",
            "size": int(size or 0),
            "modified": float(mtime or 0),
            "extension": ext or "",
            "is_text": (ext or "") in _TEXT_EXT,
        })
    payload = {"ok": True, "items": items, "total": len(items), "query": query}
    if indexing:
        payload["indexing"] = True
        payload["message"] = "Индекс файлов строится, попробуйте через несколько секунд"
    return payload
