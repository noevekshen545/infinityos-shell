"""Индикаторы приватности mic/cam/screen (I6), только чтение.

Использует pw-dump (PipeWire) и состояние wf-recorder. Ничего не запускает
и не останавливает; UI показывает, какие приложения сейчас используют
устройства.
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
import threading
import time

from . import autostart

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


def _run(argv, timeout=10):
    try:
        proc = subprocess.run(argv, capture_output=True, text=True,
                              timeout=timeout, errors="replace")
        return proc.returncode, ((proc.stdout or "") + (proc.stderr or "")).strip()
    except (OSError, subprocess.SubprocessError) as exc:
        return 127, str(exc)


def _parse_flatpak_permissions(text):
    permissions = []
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("[") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        for part in value.split(";"):
            part = part.strip()
            if part:
                permissions.append("%s:%s" % (key, part))
    return permissions


def _wide_permissions(permissions):
    wide = set()
    for item in permissions:
        key, _, value = item.partition(":")
        if key == "filesystems" and value in ("host", "host-os", "home", "/", "/home"):
            wide.add(item)
        elif key == "devices" and value == "all":
            wide.add(item)
        elif key == "sockets" and value in ("system-bus", "session-bus", "pulseaudio"):
            wide.add(item)
        elif key == "shared" and value == "network":
            wide.add(item)
    return sorted(wide)


_FLATPAK_CACHE = {"ts": 0.0, "data": None}


def flatpak_permissions():
    """Effective Flatpak [Context] permissions for user applications."""
    cached = _FLATPAK_CACHE
    now = time.monotonic()
    if cached.get("data") is not None and now - cached.get("ts", 0.0) < 120:
        return dict(cached["data"])
    flatpak = shutil.which("flatpak")
    if not flatpak:
        result = {"ok": True, "available": False, "apps": [],
                  "note": "Flatpak не установлен"}
        cached.update(ts=now, data=result)
        return dict(result)
    code, out = _run([flatpak, "list", "--app",
                      "--columns=application,name"], timeout=30)
    if code != 0:
        return {"ok": False, "available": True, "apps": [],
                "error": out[-800:] or "flatpak list не выполнен"}
    apps = []
    for line in out.splitlines():
        parts = [item.strip() for item in line.split("\t")]
        if not parts or not parts[0]:
            continue
        app_id = parts[0]
        name = parts[1] if len(parts) > 1 and parts[1] else app_id
        code, text = _run([flatpak, "info", "--show-permissions", app_id],
                          timeout=15)
        permissions = _parse_flatpak_permissions(text) if code == 0 else []
        wide = _wide_permissions(permissions)
        risk = "high" if any(item.startswith(("filesystems:host",
                                                "devices:all"))
                              for item in wide) else ("medium" if wide else "low")
        apps.append({"id": app_id, "name": name,
                     "permissions": permissions, "wide": wide, "risk": risk})
    apps.sort(key=lambda item: item["name"].lower())
    result = {"ok": True, "available": True, "apps": apps, "error": ""}
    cached.update(ts=now, data=result)
    return dict(result)


def secure_boot():
    if shutil.which("mokutil"):
        code, out = _run(["mokutil", "--sb-state"], timeout=5)
        if code == 0:
            text = out.lower()
            if "secureboot enabled" in text:
                return {"supported": True, "enabled": True, "detail": out.strip()}
            if "secureboot disabled" in text:
                return {"supported": True, "enabled": False, "detail": out.strip()}
    if shutil.which("bootctl"):
        code, out = _run(["bootctl", "status"], timeout=5)
        if code == 0:
            match = re.search(r"(?im)^\s*Secure Boot:\s*(enabled|disabled)", out)
            if match:
                return {"supported": True, "enabled": match.group(1).lower() == "enabled",
                        "detail": out.strip()[:400]}
    return {"supported": False, "enabled": None,
            "detail": "mokutil/bootctl недоступны"}


def root_encryption():
    code, out = _run(["findmnt", "-n", "-o", "SOURCE", "/"], timeout=5)
    source = out.splitlines()[0].strip() if code == 0 and out.strip() else ""
    if not source:
        return {"encrypted": None, "source": "", "detail": "не удалось определить корневой раздел"}
    encrypted = source.startswith("/dev/mapper/")
    if not encrypted:
        code, types = _run(["lsblk", "-no", "TYPE", source], timeout=5)
        encrypted = code == 0 and "crypt" in types.split()
    return {"encrypted": bool(encrypted), "source": source,
            "detail": "корневой раздел зашифрован" if encrypted
            else "корневой раздел не зашифрован"}


def location_status():
    active = False
    if shutil.which("systemctl"):
        code, out = _run(["systemctl", "is-active", "geoclue.service"], timeout=5)
        active = code == 0 and out.strip() == "active"
    available = bool(active or shutil.which("geoclue"))
    return {"available": available, "active": active, "apps": [],
            "detail": "GeoClue активен" if active else
                      ("GeoClue доступен" if available else "GeoClue не найден")}


def telemetry_services():
    if not shutil.which("systemctl"):
        return {"available": False, "services": []}
    code, out = _run(["systemctl", "list-unit-files", "--no-legend",
                      "--no-pager"], timeout=10)
    if code != 0:
        return {"available": False, "services": [], "error": out[-400:]}
    services = set()
    for line in out.splitlines():
        fields = line.split()
        if not fields:
            continue
        name = fields[0]
        if re.search(r"(telemetry|metrics|analytics|tracking|whoopsie|"
                     r"apport|abrt|report)", name, re.IGNORECASE):
            services.add(name)
    return {"available": True, "services": sorted(services)}


def status():
    snap = snapshot()
    return {
        "ok": True,
        "mic": snap.get("mic", []),
        "camera": snap.get("camera", []),
        "screen": snap.get("screen", []),
        "location": location_status(),
        "secure_boot": secure_boot(),
        "encryption": root_encryption(),
        "flatpak": flatpak_permissions(),
        "autostart": autostart.list_entries(),
        "tracking": telemetry_services(),
        "updated": time.time(),
    }
