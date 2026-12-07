"""colord integration through the ``colormgr`` CLI (read-only by default).

The module lists colour-managed devices and ICC profiles and can set a
device's default profile. When colormgr or the colord daemon is missing the
helpers return an empty, available=False result instead of raising.
"""
from __future__ import annotations

import os
import re
import shutil
import subprocess
from typing import Any, Dict, List, Optional, Tuple

__all__ = [
    "available", "devices", "list_devices", "profiles", "list_profiles",
    "default_profile", "set_profile", "set_default_profile", "status",
]

TIMEOUT = 8.0
# colormgr принимает ID как argv, но метасимволы оболочки всё равно
# отсекаем: они не встречаются в легитимных device/profile id.
_ID_RE = re.compile(r"[^\x00-\x1f;|&$`<>]{1,512}")


def available() -> bool:
    """True when the colormgr command is installed."""
    return shutil.which("colormgr") is not None


def _env() -> Dict[str, str]:
    env = dict(os.environ)
    env["LC_ALL"] = "C"
    env["LANG"] = "C"
    return env


def _run(args: List[str], timeout: float = TIMEOUT) -> Tuple[int, str, str]:
    try:
        proc = subprocess.run(
            args, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
            stderr=subprocess.PIPE, timeout=max(1.0, float(timeout)),
            check=False, env=_env())
    except subprocess.TimeoutExpired:
        return 124, "", "colormgr timed out"
    except (OSError, ValueError) as exc:
        return 127, "", str(exc)
    return (
        proc.returncode,
        proc.stdout.decode("utf-8", "replace"),
        proc.stderr.decode("utf-8", "replace"),
    )


def _colormgr(*args: str, timeout: float = TIMEOUT) -> Tuple[int, str, str]:
    binary = shutil.which("colormgr")
    if not binary:
        return 127, "", "colormgr is not installed"
    return _run([binary, *args], timeout)


def _yes(value: Any) -> bool:
    return str(value or "").strip().lower() in ("yes", "true", "1", "enabled")


def _norm_key(key: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", key.strip().lower()).strip("_")


def _parse_objects(text: str) -> List[Dict[str, str]]:
    rows: List[Dict[str, str]] = []
    current: Dict[str, str] = {}
    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            if current:
                rows.append(current)
                current = {}
            continue
        key, separator, value = line.partition(":")
        if not separator:
            continue
        current[_norm_key(key)] = value.strip()
    if current:
        rows.append(current)
    return rows


def _split_ids(value: str) -> List[str]:
    return [item for item in re.split(r"[,;\s]+", value or "") if item]


def _valid_id(value: Any) -> Optional[str]:
    text = str(value or "").strip()
    if not text or text.startswith("-") or not _ID_RE.fullmatch(text):
        return None
    return text


def _device_row(item: Dict[str, str]) -> Dict[str, Any]:
    return {
        "id": item.get("device_id") or item.get("object_path") or "",
        "object_path": item.get("object_path", ""),
        "model": item.get("model", ""),
        "vendor": item.get("vendor", ""),
        "serial": item.get("serial", ""),
        "kind": item.get("device_type") or item.get("kind", ""),
        "scope": item.get("scope", ""),
        "color_space": item.get("color_space") or item.get("colorspace", ""),
        "enabled": _yes(item.get("enabled")),
        "profiles": _split_ids(item.get("profiles", "")),
        "properties": dict(item),
    }


def _profile_row(item: Dict[str, str]) -> Dict[str, Any]:
    return {
        "id": item.get("profile_id") or item.get("object_path") or "",
        "object_path": item.get("object_path", ""),
        "kind": item.get("profile_kind") or item.get("kind", ""),
        "color_space": item.get("colorspace") or item.get("color_space", ""),
        "device": item.get("device", ""),
        "filename": item.get("filename", ""),
        "format": item.get("format", ""),
        "scope": item.get("scope", ""),
        "properties": dict(item),
    }


def devices() -> Dict[str, Any]:
    """List colour-managed devices reported by colord."""
    if not available():
        return {
            "ok": True, "available": False, "devices": [], "count": 0,
            "error": "colormgr is not installed",
        }
    code, out, err = _colormgr("get-devices")
    rows = [_device_row(item) for item in _parse_objects(out)]
    rows.sort(key=lambda row: (row["vendor"], row["model"], row["id"]))
    return {
        "ok": code == 0,
        "available": True,
        "devices": rows if code == 0 else [],
        "count": len(rows) if code == 0 else 0,
        "error": err.strip()[:500] if code != 0 else "",
    }


def profiles() -> Dict[str, Any]:
    """List ICC profiles reported by colord."""
    if not available():
        return {
            "ok": True, "available": False, "profiles": [], "count": 0,
            "error": "colormgr is not installed",
        }
    code, out, err = _colormgr("get-profiles")
    rows = [_profile_row(item) for item in _parse_objects(out)]
    rows.sort(key=lambda row: (row["filename"], row["id"]))
    return {
        "ok": code == 0,
        "available": True,
        "profiles": rows if code == 0 else [],
        "count": len(rows) if code == 0 else 0,
        "error": err.strip()[:500] if code != 0 else "",
    }


def default_profile(device_id: Any) -> Dict[str, Any]:
    """Return the default profile ID for one device."""
    ident = _valid_id(device_id)
    if ident is None:
        return {
            "ok": False, "available": available(), "device": "", "profile": "",
            "error": "invalid device id",
        }
    if not available():
        return {
            "ok": False, "available": False, "device": ident, "profile": "",
            "error": "colormgr is not installed",
        }
    code, out, err = _colormgr("device-get-default-profile", ident)
    profile = ""
    for item in _parse_objects(out):
        profile = item.get("profile_id") or item.get("object_path") or ""
        if profile:
            break
    if not profile and code == 0:
        match = re.search(r"Profile ID:\s*(\S+)", out)
        profile = match.group(1) if match else ""
    return {
        "ok": code == 0 and bool(profile),
        "available": True,
        "device": ident,
        "profile": profile,
        "error": (err or ("" if profile else "no default profile")).strip()[:500],
    }


def set_profile(device_id: Any, profile_id: Any) -> Dict[str, Any]:
    """Make an existing profile the default for a device.

    Both IDs are passed as argv (never through a shell) and must not start
    with ``-``, so they cannot be interpreted as colormgr options.
    """
    device = _valid_id(device_id)
    profile = _valid_id(profile_id)
    if device is None or profile is None:
        return {
            "ok": False, "available": available(), "device": device or "",
            "profile": profile or "", "message": "", "error": "invalid id",
        }
    if not available():
        return {
            "ok": False, "available": False, "device": device, "profile": profile,
            "message": "", "error": "colormgr is not installed",
        }
    code, out, err = _colormgr(
        "device-make-profile-default", device, profile, timeout=12.0)
    message = (out or err).strip()[:500]
    return {
        "ok": code == 0,
        "available": True,
        "device": device,
        "profile": profile,
        "message": message,
        "error": err.strip()[:500] if code != 0 else "",
    }


def status() -> Dict[str, Any]:
    """Aggregate device/profile state with a single ok/available pair."""
    tool = available()
    if not tool:
        return {
            "ok": True,
            "available": False,
            "devices": [],
            "profiles": [],
            "counts": {"devices": 0, "profiles": 0},
            "error": "colormgr is not installed",
        }
    device_result = devices()
    profile_result = profiles()
    errors = [
        result["error"] for result in (device_result, profile_result)
        if result.get("error")
    ]
    return {
        "ok": bool(device_result["ok"] and profile_result["ok"]),
        "available": True,
        "devices": device_result["devices"],
        "profiles": profile_result["profiles"],
        "counts": {
            "devices": device_result["count"],
            "profiles": profile_result["count"],
        },
        "error": "; ".join(errors)[:1000],
    }


# Generic names used by panels and API endpoints.
list_devices = devices
list_profiles = profiles
set_default_profile = set_profile
