"""Per-app audio: список sink-input и действия (J8)."""
from __future__ import annotations

import json
import shutil
import subprocess


def _run(args, timeout=4):
    try:
        proc = subprocess.run(args, stdout=subprocess.PIPE,
                              stderr=subprocess.DEVNULL, timeout=timeout)
        return proc.returncode, proc.stdout.decode("utf-8", "replace")
    except (OSError, subprocess.SubprocessError):
        return 1, ""


def streams():
    if not shutil.which("pactl"):
        return {"ok": True, "available": False, "items": []}
    rc, out = _run(["pactl", "-f", "json", "list", "sink-inputs"])
    rows = []
    if rc == 0:
        try:
            rows = json.loads(out or "[]")
        except ValueError:
            rows = []
    if not isinstance(rows, list):
        rows = []
    items = []
    for row in rows:
        props = row.get("properties") or {}
        volume = row.get("volume") or {}
        first = next(iter(volume.values()), {}) if isinstance(volume, dict) else {}
        try:
            percent = int(round(int(first.get("value", 0)) * 100 / 65536))
        except (TypeError, ValueError):
            percent = 0
        items.append({
            "id": row.get("index"),
            "app": props.get("application.name") or props.get("media.name") or "audio",
            "media": props.get("media.name") or "",
            "muted": bool(row.get("mute")),
            "percent": max(0, min(150, percent)),
            "sink": row.get("sink"),
        })
    return {"ok": True, "available": True, "items": items}


def action(payload):
    payload = payload or {}
    try:
        index = int(payload.get("id"))
    except (TypeError, ValueError):
        return {"ok": False, "error": "нет id потока"}
    kind = str(payload.get("action") or "")
    if kind == "mute":
        rc, _ = _run(["pactl", "set-sink-input-mute", str(index),
                      "1" if payload.get("muted") else "0"])
    elif kind == "volume":
        try:
            value = max(0, min(150, int(payload.get("value", 100))))
        except (TypeError, ValueError):
            value = 100
        rc, _ = _run(["pactl", "set-sink-input-volume", str(index), "%d%%" % value])
    else:
        return {"ok": False, "error": "неизвестное действие"}
    return {"ok": rc == 0, **streams()}
