"""L: экспериментальные флаги (все по умолчанию off).

Флаги не меняют поведение, пока пользователь явно не включит их в
Настройках/API. Это страховка для HDR/VRR, greeter, OSK и Flatpak UI.
"""
from __future__ import annotations

import shutil
import subprocess

from . import core

DEFAULTS = {
    "hdr": False,
    "vrr": False,
    "tearing": False,
    "gamemode": False,
    "colord": False,
    "flatpak_permissions": False,
    "display_manager": "sddm",
    "on_screen_keyboard": False,
    "remote_desktop": False,
    "fractional_scaling": False,
    "scan_app": False,
}


def active_display_manager():
    """Report the display manager that is actually enabled on disk."""
    binary = shutil.which("systemctl")
    if not binary:
        return "sddm"
    try:
        proc = subprocess.run(
            [binary, "is-enabled", "greetd.service"],
            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL, timeout=3.0, check=False)
    except (OSError, subprocess.TimeoutExpired):
        return "sddm"
    return "infinity-greeter" if proc.returncode == 0 else "sddm"


def status():
    cfg = core.load_config().get("labs")
    values = dict(DEFAULTS)
    if isinstance(cfg, dict):
        for key in DEFAULTS:
            if key in cfg:
                values[key] = cfg[key]
    if values.get("display_manager") not in ("sddm", "infinity-greeter"):
        values["display_manager"] = "sddm"
    return {
        "ok": True,
        "labs": values,
        "active_display_manager": active_display_manager(),
    }


def save(payload):
    payload = payload if isinstance(payload, dict) else {}
    values = status()["labs"]
    for key, default in DEFAULTS.items():
        if key not in payload:
            continue
        value = payload[key]
        if isinstance(default, bool):
            values[key] = bool(value)
        elif key == "display_manager" and value in ("sddm", "infinity-greeter"):
            values[key] = value
    core.save_config({"labs": values})
    result = status()
    chosen = values.get("display_manager", "sddm")
    if chosen != result["active_display_manager"]:
        action = "enable" if chosen == "infinity-greeter" else "disable"
        result["apply_hint"] = "sudo infinity-greeter %s" % action
    return result
