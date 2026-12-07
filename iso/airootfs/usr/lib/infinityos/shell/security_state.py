"""Глобальное состояние блокировки (I3).

Минимальный модуль без GTK: его читают server.py, notifications.py и
OSD-колбэк, чтобы не отдавать чувствительные данные на локскрине.
"""
from __future__ import annotations

import threading
import time

_LOCK = threading.Lock()
_STATE = {"locked": False, "since": 0.0, "sleeping": False}


def set_locked(value):
    with _LOCK:
        value = bool(value)
        if value != _STATE["locked"]:
            _STATE["since"] = time.time() if value else 0.0
        _STATE["locked"] = value
        return _STATE["locked"]


def is_locked():
    with _LOCK:
        return bool(_STATE["locked"])


def set_sleeping(value):
    with _LOCK:
        _STATE["sleeping"] = bool(value)


def snapshot():
    with _LOCK:
        return dict(_STATE)
