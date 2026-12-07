"""Структурированный JSONL-лог Infinity OS (C19).

Пишет события оболочки/API в ~/.local/share/infinityos/logs/infinityos.jsonl
с ротацией. Токены, cookie и тела запросов сюда не попадают.
"""
from __future__ import annotations

import json
import os
import threading
import time
from pathlib import Path

from . import core

LOG_DIR = core.DATA_DIR / "logs"
LOG_PATH = LOG_DIR / "infinityos.jsonl"
_LOCK = threading.Lock()
_MAX_BYTES = 8 * 1024 * 1024


def write(event, **fields):
    entry = {"ts": time.time(), "event": str(event)[:80]}
    for key, value in fields.items():
        if key.lower() in ("token", "cookie", "authorization", "password"):
            continue
        entry[str(key)[:60]] = value
    try:
        line = json.dumps(entry, ensure_ascii=False, default=str)
    except (TypeError, ValueError):
        return
    try:
        with _LOCK:
            LOG_DIR.mkdir(parents=True, exist_ok=True)
            try:
                if LOG_PATH.exists() and LOG_PATH.stat().st_size > _MAX_BYTES:
                    rotated = LOG_PATH.with_suffix(".jsonl.1")
                    try:
                        rotated.unlink()
                    except OSError:
                        pass
                    LOG_PATH.replace(rotated)
            except OSError:
                pass
            with LOG_PATH.open("a", encoding="utf-8") as fh:
                fh.write(line + "\n")
            try:
                os.chmod(LOG_PATH, 0o600)
            except OSError:
                pass
    except OSError:
        pass


def tail(lines=200):
    try:
        count = max(1, min(2000, int(lines)))
    except (TypeError, ValueError):
        count = 200
    rows = []
    try:
        with LOG_PATH.open("r", encoding="utf-8", errors="replace") as fh:
            rows = fh.readlines()[-count:]
    except OSError:
        rows = []
    return {
        "path": str(LOG_PATH),
        "lines": [row.rstrip("\n") for row in rows],
        "count": len(rows),
    }
