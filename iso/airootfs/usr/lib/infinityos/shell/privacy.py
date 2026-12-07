"""Индикаторы приватности mic/cam/screen (I6), только чтение.

Использует pw-dump (PipeWire) и состояние wf-recorder. Ничего не запускает
и не останавливает; UI показывает, какие приложения сейчас используют
устройства.
"""
from __future__ import annotations

import json
import shutil
import subprocess
import threading
import time

_LOCK = threading.Lock()
_CACHE = {"ts": 0.0, "data": {}}
_TTL = 2.0


def _pw_nodes():
    if not shutil.which("pw-dump"):
        return []
    try:
        proc = subprocess.run(["pw-dump"], stdout=subprocess.PIPE,
                              stderr=subprocess.DEVNULL, timeout=3)
        data = json.loads(proc.stdout.decode("utf-8", "replace") or "[]")
    except (OSError, subprocess.SubprocessError, ValueError):
        return []
    return data if isinstance(data, list) else []


def _label(obj):
    info = obj.get("info") or {}
    props = info.get("props") or {}
    return str(props.get("application.name") or props.get("node.name")
               or props.get("media.name") or "приложение")


def snapshot():
    now = time.monotonic()
    with _LOCK:
        if now - _CACHE["ts"] <= _TTL and _CACHE["data"]:
            return dict(_CACHE["data"])
    mic, cam, screen = [], [], []
    for obj in _pw_nodes():
        info = obj.get("info") or {}
        props = info.get("props") or {}
        media = str(props.get("media.class") or "")
        state = str(info.get("state") or "")
        if state not in ("running", "idle", ""):
            continue
        label = _label(obj)
        if "Stream/Input/Audio" in media:
            mic.append(label)
        elif "Video/Source" in media or "Stream/Input/Video" in media:
            cam.append(label)
        elif "Stream/Output/Video" in media:
            screen.append(label)
    if shutil.which("pidof"):
        try:
            if subprocess.run(["pidof", "wf-recorder"], stdout=subprocess.DEVNULL,
                              stderr=subprocess.DEVNULL, timeout=2).returncode == 0:
                screen.append("InfinityOS recording")
        except (OSError, subprocess.SubprocessError):
            pass
    result = {"ok": True, "mic": sorted(set(mic)), "camera": sorted(set(cam)),
              "screen": sorted(set(screen)),
              "active": bool(mic or cam or screen), "updated": time.time()}
    with _LOCK:
        _CACHE["ts"] = now
        _CACHE["data"] = result
    return dict(result)
