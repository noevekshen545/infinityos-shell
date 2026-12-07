"""Idle/lock timers for the Domicile compositor.

Domicile owns blanking and locking through `idle.blank_after_seconds` and
`idle.lock_after_seconds` in its own config.  The shell backend only mirrors
the power settings there; no compositor-specific files are generated.
"""
from __future__ import annotations

import json
import os
from pathlib import Path

from . import core

DOMICILE_CONFIG = Path(os.path.expanduser(
    "~/.config/infinityos/domicile/config.json"))
SYSTEM_CONFIG = Path("/etc/infinityos/domicile.json")


def _power():
    cfg = core.load_config()
    power = cfg.get("power") if isinstance(cfg.get("power"), dict) else {}
    try:
        idle = max(0, int(power.get("idle_minutes", 0)))
    except (TypeError, ValueError):
        idle = 0
    try:
        suspend = max(0, int(power.get("suspend_minutes", 0)))
    except (TypeError, ValueError):
        suspend = 0
    return idle, suspend


def write_config():
    """Merge the shell power timers into Domicile's compositor config."""
    idle, suspend = _power()
    source = DOMICILE_CONFIG if DOMICILE_CONFIG.is_file() else SYSTEM_CONFIG
    data = {}
    if source.is_file():
        try:
            data = json.loads(source.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            data = {}
    if not isinstance(data, dict):
        data = {}
    section = data.get("idle")
    if not isinstance(section, dict):
        section = {}
    # Domicile rejects 0 for either key; "never" is the key's absence.  Writing
    # 0 made a config reload fail and could leave the session without a working
    # idle/lock timer.
    for key, minutes in (("blank_after_seconds", idle),
                         ("lock_after_seconds", suspend)):
        if minutes > 0:
            section[key] = minutes * 60
        else:
            section.pop(key, None)
    data["idle"] = section
    try:
        DOMICILE_CONFIG.parent.mkdir(parents=True, exist_ok=True)
        tmp = DOMICILE_CONFIG.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n",
                       encoding="utf-8")
        os.replace(tmp, DOMICILE_CONFIG)
        return True
    except (OSError, TypeError, ValueError):
        return False
