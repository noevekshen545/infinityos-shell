"""Авто-тема по времени и акцент из обоев (C7).

`apply()` вызывается при старте, смене настроек/обоев и фоновым потоком,
который существует только пока включена авто-тема. По умолчанию всё
выключено, поэтому поведение оболочки не меняется.
"""
from __future__ import annotations

import datetime
import os
import threading
import time

from . import core

_LOCK = threading.Lock()
_STOP = threading.Event()
_THREAD = None


def _look():
    cfg = core.load_config()
    return cfg, (cfg.get("appearance") if isinstance(
        cfg.get("appearance"), dict) else {})


def _enabled():
    _cfg, look = _look()
    return bool(look.get("auto_theme") or look.get("accent_from_wallpaper"))


def _hour(value, default):
    try:
        return max(0, min(23, int(value)))
    except (TypeError, ValueError):
        return default


def _theme_for_now(look):
    hour = datetime.datetime.now().hour
    light = _hour(look.get("light_hour"), 7)
    dark = _hour(look.get("dark_hour"), 19)
    if light == dark:
        return "light"
    if light < dark:
        return "light" if light <= hour < dark else "dark"
    return "light" if (hour >= light or hour < dark) else "dark"


def _accent_from_image(path):
    try:
        from PIL import Image
    except Exception:
        return ""
    try:
        with Image.open(path) as image:
            image = image.convert("RGB")
            image.thumbnail((96, 96))
            pixels = list(image.getdata())
    except Exception:
        return ""
    if not pixels:
        return ""
    chosen = []
    for red, green, blue in pixels:
        high = max(red, green, blue)
        low = min(red, green, blue)
        saturation = 0.0 if high == 0 else (high - low) / high
        brightness = (red + green + blue) / 765.0
        if saturation >= 0.18 and 0.12 <= brightness <= 0.92:
            chosen.append((red, green, blue))
    if not chosen:
        chosen = pixels
    red = sum(item[0] for item in chosen) // len(chosen)
    green = sum(item[1] for item in chosen) // len(chosen)
    blue = sum(item[2] for item in chosen) // len(chosen)
    # Чуть поднимаем насыщенность, чтобы акцент не был серым.
    average = (red + green + blue) / 3.0
    boost = 1.12
    red = max(0, min(255, int(average + (red - average) * boost)))
    green = max(0, min(255, int(average + (green - average) * boost)))
    blue = max(0, min(255, int(average + (blue - average) * boost)))
    return "#%02x%02x%02x" % (red, green, blue)


def _wallpaper_path(cfg, look):
    home = cfg.get("home") if isinstance(cfg.get("home"), dict) else {}
    path = str(home.get("desktop_wallpaper") or look.get("wallpaper") or "")
    path = os.path.abspath(os.path.expanduser(path)) if path else ""
    if not path or not os.path.isfile(path):
        return ""
    if os.path.splitext(path)[1].lower() in (
            ".mp4", ".webm", ".mkv", ".html", ".htm"):
        return ""
    return path


def apply(force=False):
    cfg, look = _look()
    patch = {}
    detail = {"ok": True, "theme": cfg.get("theme") or "light",
              "accent": look.get("accent") or ""}
    if look.get("auto_theme"):
        theme = _theme_for_now(look)
        if theme != cfg.get("theme"):
            patch["theme"] = theme
            detail["theme"] = theme
    if look.get("accent_from_wallpaper"):
        path = _wallpaper_path(cfg, look)
        accent = _accent_from_image(path) if path else ""
        if accent and accent.lower() != str(look.get("accent") or "").lower():
            patch.setdefault("appearance", {})["accent"] = accent
            detail["accent"] = accent
    if patch:
        core.save_config(patch)
        detail["changed"] = True
    else:
        detail["changed"] = False
    return detail


def status():
    cfg, look = _look()
    return {
        "ok": True,
        "auto_theme": bool(look.get("auto_theme")),
        "accent_from_wallpaper": bool(look.get("accent_from_wallpaper")),
        "light_hour": _hour(look.get("light_hour"), 7),
        "dark_hour": _hour(look.get("dark_hour"), 19),
        "theme": cfg.get("theme") or "light",
        "suggested_theme": _theme_for_now(look),
        "accent": look.get("accent") or "",
        "running": bool(_THREAD and _THREAD.is_alive()),
    }


def save(payload):
    payload = payload if isinstance(payload, dict) else {}
    patch = {}
    for key in ("auto_theme", "accent_from_wallpaper"):
        if key in payload:
            patch[key] = bool(payload.get(key))
    for key in ("light_hour", "dark_hour"):
        if key in payload:
            patch[key] = _hour(payload.get(key), 7 if key == "light_hour" else 19)
    if patch:
        core.save_config({"appearance": patch})
    if _enabled():
        start()
    else:
        stop()
    if payload.get("apply", True):
        apply()
    return status()


def _loop():
    while not _STOP.wait(300):
        try:
            if not _enabled():
                break
            apply()
        except Exception:
            pass
    with _LOCK:
        globals()["_THREAD"] = None


def start():
    global _THREAD
    if not _enabled():
        return False
    with _LOCK:
        if _THREAD is not None and _THREAD.is_alive():
            return False
        _STOP.clear()
        _THREAD = threading.Thread(target=_loop, daemon=True,
                                   name="appearance-auto")
        _THREAD.start()
    return True


def stop():
    _STOP.set()
