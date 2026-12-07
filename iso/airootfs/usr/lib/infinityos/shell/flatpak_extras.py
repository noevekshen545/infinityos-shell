"""Installed Flatpak applications and their per-app permission overrides.

Read-only: only ``flatpak list`` and ``flatpak override --show`` are used.
No install, uninstall, update, or override mutation is performed here.
"""
from __future__ import annotations

import os
import re
import shutil
import subprocess
import time
from typing import Any, Dict, List, Optional, Sequence, Tuple

__all__ = [
    "available", "apps", "list_apps", "overrides", "app_overrides",
    "set_overrides", "reset_overrides", "permission_catalog", "status",
]

TIMEOUT = 8.0
# Only these overrides can be changed from the UI. Values are passed to
# flatpak as argv entries (never through a shell), so the list is the whole
# security boundary for writes.
PERMISSION_GROUPS: Dict[str, Tuple[str, ...]] = {
    "share": ("network", "ipc"),
    "socket": ("wayland", "x11", "pulseaudio"),
    "device": ("dri", "all"),
    "filesystem": ("home", "host", "xdg-download"),
}
_CONTEXT_KEYS = {
    "share": "shared",
    "socket": "sockets",
    "device": "devices",
    "filesystem": "filesystems",
}
_FLAG = {
    "share": ("--share", "--unshare"),
    "socket": ("--socket", "--nosocket"),
    "device": ("--device", "--nodevice"),
    "filesystem": ("--filesystem", "--nofilesystem"),
}
_APP_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,254}$")
_COLUMNS = ("application", "name", "version", "branch", "origin", "installation", "size")
_FALLBACK_COLUMNS = (
    ("application", "name", "version", "branch", "origin"),
    ("application", "name"),
)


def available() -> bool:
    """True when the flatpak CLI is installed."""
    return shutil.which("flatpak") is not None


def _env() -> Dict[str, str]:
    env = dict(os.environ)
    env["LC_ALL"] = "C"
    env["LANG"] = "C"
    return env


def _as_bool(value: Any, default: bool = True) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return bool(value)
    if isinstance(value, str):
        text = value.strip().lower()
        if text in ("1", "yes", "true", "on", "enabled"):
            return True
        if text in ("0", "no", "false", "off", "disabled"):
            return False
    return default


def _run(args: List[str], timeout: float = TIMEOUT) -> Tuple[int, str, str]:
    try:
        proc = subprocess.run(
            args, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
            stderr=subprocess.PIPE, timeout=max(1.0, float(timeout)),
            check=False, env=_env())
    except subprocess.TimeoutExpired:
        return 124, "", "flatpak timed out"
    except (OSError, ValueError) as exc:
        return 127, "", str(exc)
    return (
        proc.returncode,
        proc.stdout.decode("utf-8", "replace"),
        proc.stderr.decode("utf-8", "replace"),
    )


def _flatpak(*args: str, timeout: float = TIMEOUT) -> Tuple[int, str, str]:
    binary = shutil.which("flatpak")
    if not binary:
        return 127, "", "flatpak is not installed"
    return _run([binary, *args], timeout=timeout)


def _valid_app_id(value: Any) -> Optional[str]:
    text = str(value or "").strip()
    if not _APP_ID_RE.fullmatch(text):
        return None
    return text


def _parse_list(text: str, columns: Sequence[str]) -> List[Dict[str, Any]]:
    expected = [column.lower() for column in columns]
    rows: List[Dict[str, Any]] = []
    for raw in text.splitlines():
        if not raw.strip():
            continue
        fields = [field.strip() for field in raw.split("\t")]
        if [field.lower() for field in fields] == expected:
            continue
        if len(fields) < len(columns):
            fields += [""] * (len(columns) - len(fields))
        app_id = fields[0]
        if not _APP_ID_RE.fullmatch(app_id):
            continue
        row: Dict[str, Any] = {"id": app_id}
        for index, column in enumerate(columns[1:], start=1):
            row[column] = fields[index]
        for column in _COLUMNS:
            row.setdefault(column, "" if column != "application" else app_id)
        row["name"] = row.get("name") or app_id
        rows.append(row)
    rows.sort(key=lambda item: (str(item.get("name", "")).lower(), item["id"]))
    return rows


def _list_apps() -> Tuple[bool, List[Dict[str, Any]], str]:
    attempts = [_COLUMNS, *_FALLBACK_COLUMNS]
    last_error = ""
    for columns in attempts:
        code, out, err = _flatpak(
            "list", "--app", "--columns=" + ",".join(columns), timeout=10.0)
        if code == 0:
            return True, _parse_list(out, columns), ""
        last_error = (err or out).strip()[:500]
    return False, [], last_error or "flatpak list failed"


def _parse_override(text: str) -> Dict[str, Dict[str, List[str]]]:
    sections: Dict[str, Dict[str, List[str]]] = {}
    current = ""
    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            continue
        if line.startswith("[") and line.endswith("]"):
            current = line[1:-1].strip()
            sections.setdefault(current, {})
            continue
        if not current or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip()
        if not key:
            continue
        bucket = sections[current].setdefault(key, [])
        if value not in bucket:
            bucket.append(value)
    return sections


def _merge_overrides(
        layers: Sequence[Tuple[str, str]]) -> Dict[str, Dict[str, List[str]]]:
    merged: Dict[str, Dict[str, List[str]]] = {}
    for _label, text in layers:
        for section, values in _parse_override(text).items():
            target = merged.setdefault(section, {})
            for key, items in values.items():
                bucket = target.setdefault(key, [])
                for value in items:
                    if value not in bucket:
                        bucket.append(value)
    return merged


def permission_catalog() -> Dict[str, List[str]]:
    """Return the editable permission values exposed to the settings UI."""
    return {group: list(values) for group, values in PERMISSION_GROUPS.items()}


def _context_sets(
        sections: Dict[str, Dict[str, List[str]]]) -> Dict[str, Any]:
    """Split ``[Context]`` values into enabled and explicitly disabled sets."""
    context = sections.get("Context") or {}
    enabled: Dict[str, List[str]] = {}
    disabled: Dict[str, List[str]] = {}
    for group, key in _CONTEXT_KEYS.items():
        allowed = set(PERMISSION_GROUPS[group])
        on: set = set()
        off: set = set()
        for raw in context.get(key) or []:
            for item in str(raw).split(";"):
                item = item.strip()
                if not item:
                    continue
                if item.startswith("!"):
                    off.add(item[1:].strip())
                else:
                    on.add(item)
        enabled[group] = sorted(on & allowed)
        disabled[group] = sorted(off & allowed)
    return {"enabled": enabled, "disabled": disabled}


def overrides(app_id: Any) -> Dict[str, Any]:
    """Show system and user overrides for one application."""
    ident = _valid_app_id(app_id)
    if ident is None:
        return {
            "ok": False, "available": available(), "id": "", "sections": {},
            "has_overrides": False, "layers": [], "raw": "", "errors": [],
            "permissions": {"enabled": {}, "disabled": {}},
            "catalog": permission_catalog(),
            "error": "invalid flatpak application id",
        }
    if not available():
        return {
            "ok": True, "available": False, "id": ident, "sections": {},
            "has_overrides": False, "layers": [], "raw": "", "errors": [],
            "permissions": {"enabled": {}, "disabled": {}},
            "catalog": permission_catalog(),
            "error": "flatpak is not installed",
        }
    layers: List[Tuple[str, str]] = []
    errors: List[str] = []
    successes = 0
    for label, extra in (("system", []), ("user", ["--user"])):
        code, out, err = _flatpak(
            "override", "--show", *extra, ident, timeout=6.0)
        if code == 0:
            successes += 1
            if out.strip():
                layers.append((label, out.strip()))
        elif err.strip():
            errors.append("%s: %s" % (label, err.strip()[:300]))
    sections = _merge_overrides(layers)
    raw = "\n\n".join("# %s\n%s" % (label, text) for label, text in layers)
    return {
        "ok": successes > 0,
        "available": True,
        "id": ident,
        "sections": sections,
        "has_overrides": bool(sections),
        "layers": [label for label, _text in layers],
        "raw": raw[:20000],
        "errors": errors,
        "permissions": _context_sets(sections),
        "catalog": permission_catalog(),
        "error": "" if successes else "; ".join(errors)[:500] or "flatpak override failed",
    }


def set_overrides(app_id: Any, permissions: Any) -> Dict[str, Any]:
    """Apply user overrides for whitelisted permissions.

    ``permissions`` maps a group (share/socket/device/filesystem) to the list
    of values that must be enabled. Values that are currently enabled but
    absent from the list are explicitly disabled. Nothing is executed through
    a shell: every value is validated against the fixed catalog.
    """
    ident = _valid_app_id(app_id)
    if ident is None:
        return {"ok": False, "saved": False,
                "error": "invalid flatpak application id"}
    if not available():
        return {"ok": False, "saved": False,
                "error": "flatpak is not installed"}
    if not isinstance(permissions, dict):
        return {"ok": False, "saved": False,
                "error": "permissions must be an object"}
    current = overrides(ident)
    if not current.get("ok"):
        return {
            "ok": False, "saved": False, "id": ident,
            "error": current.get("error") or "cannot read current overrides",
        }
    enabled = (current.get("permissions") or {}).get("enabled") or {}
    flags: List[str] = []
    for group, values in permissions.items():
        if group not in PERMISSION_GROUPS:
            return {"ok": False, "saved": False,
                    "error": "unknown permission group: %s" % group}
        if not isinstance(values, (list, tuple)):
            return {"ok": False, "saved": False,
                    "error": "permissions for %s must be a list" % group}
        allowed = set(PERMISSION_GROUPS[group])
        wanted: set = set()
        for value in values:
            text = str(value or "").strip()
            if text not in allowed:
                return {"ok": False, "saved": False,
                        "error": "unsupported %s permission: %s" % (group, text)}
            wanted.add(text)
        on_flag, off_flag = _FLAG[group]
        current_on = set(enabled.get(group) or [])
        for value in sorted(allowed):
            if value in wanted and value not in current_on:
                flags.append("%s=%s" % (on_flag, value))
            elif value not in wanted and value in current_on:
                flags.append("%s=%s" % (off_flag, value))
    if not flags:
        result = dict(current)
        result["saved"] = False
        result["applied"] = []
        return result
    code, _out, err = _flatpak(
        "override", "--user", *flags, ident, timeout=15.0)
    if code != 0:
        return {
            "ok": False, "saved": False, "id": ident, "applied": flags,
            "error": (err or "flatpak override failed").strip()[:500],
        }
    result = overrides(ident)
    result["saved"] = True
    result["applied"] = flags
    return result


def reset_overrides(app_id: Any) -> Dict[str, Any]:
    """Remove all user overrides for one application."""
    ident = _valid_app_id(app_id)
    if ident is None:
        return {"ok": False, "reset": False,
                "error": "invalid flatpak application id"}
    if not available():
        return {"ok": False, "reset": False,
                "error": "flatpak is not installed"}
    code, _out, err = _flatpak(
        "override", "--user", "--reset", ident, timeout=15.0)
    if code != 0:
        return {"ok": False, "reset": False, "id": ident,
                "error": (err or "flatpak override failed").strip()[:500]}
    result = overrides(ident)
    result["reset"] = True
    return result


def apps(
        include_overrides: bool = True,
        max_override_apps: int = 64,
        budget_seconds: float = 15.0) -> Dict[str, Any]:
    """List installed apps, optionally enriching each with its overrides.

    Override collection is capped by app count and wall-clock budget so a
    status request cannot block indefinitely.
    """
    if not available():
        return {
            "ok": True, "available": False, "apps": [], "count": 0,
            "overrides_included": False, "overrides_complete": True,
            "error": "flatpak is not installed",
        }
    ok, rows, error = _list_apps()
    if not ok:
        return {
            "ok": False, "available": True, "apps": [], "count": 0,
            "overrides_included": False, "overrides_complete": False,
            "error": error,
        }
    include = _as_bool(include_overrides, True)
    try:
        limit = max(0, min(int(max_override_apps), 500))
    except (TypeError, ValueError):
        limit = 64
    try:
        budget = max(1.0, min(float(budget_seconds), 120.0))
    except (TypeError, ValueError):
        budget = 15.0
    deadline = time.monotonic() + budget
    complete = True
    checked = 0
    for row in rows:
        if not include:
            row["overrides"] = None
            continue
        if checked >= limit or time.monotonic() >= deadline:
            row["overrides"] = None
            row["overrides_truncated"] = True
            complete = False
            continue
        row["overrides"] = overrides(row["id"])
        checked += 1
    return {
        "ok": True,
        "available": True,
        "apps": rows,
        "count": len(rows),
        "overrides_included": include,
        "overrides_complete": complete,
        "error": "",
    }


_STATUS_CACHE: Dict[str, Any] = {"ts": 0.0, "data": None}


def status() -> Dict[str, Any]:
    """Cheap status endpoint: app list without per-app override fan-out.

    Overrides are available via ``overrides(app_id)`` / the explicit POST
    action; polling status must not spawn up to 64 ``flatpak override`` calls.
    """
    global _STATUS_CACHE
    now = time.monotonic()
    cached = _STATUS_CACHE.get("data")
    if cached is not None and now - float(_STATUS_CACHE.get("ts") or 0) < 10.0:
        result = dict(cached)
        result["cached"] = True
        return result
    result = apps(include_overrides=False)
    result["flatpak"] = shutil.which("flatpak") or ""
    result["cached"] = False
    _STATUS_CACHE = {"ts": now, "data": result}
    return result


# Generic names used by panels and API endpoints.
list_apps = apps
app_overrides = overrides
