"""Bluetooth extras: BlueZ inventory and OBEX file transfer (no GTK).

The module is an import-safe wrapper around ``bluetoothctl`` and
``bluetooth-sendto``.  It never opens an interactive prompt and every
external command is bounded by a timeout.  Functions return plain dicts
with at least ``ok`` and ``available``:

* ``ok`` -- the requested operation succeeded;
* ``available`` -- the required executable is installed.

Every device entry exposes ``paired``, ``trusted``, ``connected`` and
``battery`` (integer percentage or ``None``).
"""
from __future__ import annotations

import os
import re
import shutil
import subprocess
import time

__all__ = [
    "available", "list_devices", "status", "devices", "device_info",
    "info", "set_trusted", "trust", "untrust", "pair", "connect",
    "disconnect", "send_file", "obex_send", "action",
]

_MAC_RE = re.compile(r"^[0-9A-Fa-f]{2}(?::[0-9A-Fa-f]{2}){5}$")
_LIST_TIMEOUT = 8
_INFO_TIMEOUT = 6
_ACTION_TIMEOUT = 30
_SEND_TIMEOUT = 120
_LIST_BUDGET = 20
_MAX_DEVICES = 128
_MAX_TEXT = 500


def available():
    """True when the required BlueZ CLI is installed."""
    return _which("bluetoothctl") is not None


def _which(name):
    return shutil.which(name)


def _output(value):
    if value is None:
        return ""
    if isinstance(value, bytes):
        return value.decode("utf-8", "replace")
    return str(value)


def _run(args, timeout):
    """Run a command without a shell and with a hard timeout."""
    try:
        proc = subprocess.run(
            args,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=max(1, int(timeout)),
            check=False,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        return 1, "", str(exc)
    return proc.returncode, _output(proc.stdout), _output(proc.stderr)


def _bounded(value, default, low, high):
    try:
        seconds = int(value)
    except (TypeError, ValueError, OverflowError):
        return default
    return max(low, min(high, seconds))


def _mac(mac):
    value = str(mac or "").strip().upper()
    if not _MAC_RE.fullmatch(value):
        return "", "invalid MAC address"
    return value, ""


def _as_bool(value):
    return str(value or "").strip().lower() in ("yes", "true", "1", "on")


def _battery(value):
    text = str(value or "").strip()
    match = re.search(r"\(\s*(\d{1,3})\s*\)", text)
    if match is not None:
        try:
            level = int(match.group(1))
        except ValueError:
            return None
        return level if 0 <= level <= 100 else None
    # BlueZ may print hex only, e.g. "0x64" for 100%.
    match = re.search(r"\b0x([0-9A-Fa-f]+)\b", text)
    if match is not None:
        try:
            level = int(match.group(1), 16)
        except ValueError:
            return None
        return level if 0 <= level <= 100 else None
    match = re.search(r"(\d{1,3})", text)
    if match is None:
        return None
    try:
        level = int(match.group(1))
    except ValueError:
        return None
    return level if 0 <= level <= 100 else None


def _looks_failed(text):
    """Detect command failures that bluetoothctl reports on stdout."""
    for raw in str(text or "").splitlines():
        line = raw.strip().lower()
        if not line:
            continue
        if line.startswith(("failed", "error", "invalid", "unknown",
                            "too many", "usage")):
            return True
        if "not available" in line or "no default controller" in line:
            return True
        if "org.bluez.error" in line or "org.freedesktop.dbus.error" in line:
            return True
        if line.startswith("device ") and "not found" in line:
            return True
    return False


def _failure_text(out, err):
    for text in (err, out):
        for raw in str(text or "").splitlines():
            line = raw.strip()
            if line and _looks_failed(line):
                return line[:_MAX_TEXT]
    text = str(err or "").strip() or str(out or "").strip()
    return text[:_MAX_TEXT]


def _parse_info(text):
    """Parse ``bluetoothctl info MAC`` output into a device dict."""
    item = {
        "mac": "",
        "name": "",
        "alias": "",
        "icon": "",
        "paired": False,
        "trusted": False,
        "connected": False,
        "blocked": False,
        "battery": None,
    }
    for raw in str(text or "").splitlines():
        line = raw.strip()
        if line.startswith("Device "):
            fields = line.split(None, 2)
            if len(fields) >= 2 and _MAC_RE.fullmatch(fields[1]):
                item["mac"] = fields[1].upper()
            continue
        if ":" not in line:
            continue
        key, value = line.split(":", 1)
        key = key.strip().lower()
        value = value.strip()
        if key == "name":
            item["name"] = value
        elif key == "alias":
            item["alias"] = value
        elif key == "icon":
            item["icon"] = value
        elif key == "paired":
            item["paired"] = _as_bool(value)
        elif key == "trusted":
            item["trusted"] = _as_bool(value)
        elif key == "connected":
            item["connected"] = _as_bool(value)
        elif key == "blocked":
            item["blocked"] = _as_bool(value)
        elif key in ("battery percentage", "battery"):
            item["battery"] = _battery(value)
    if not item["name"]:
        item["name"] = item["alias"]
    return item


def _info_for(exe, mac, timeout=_INFO_TIMEOUT):
    """Return (ok, device_dict, error, raw_stdout) for one MAC."""
    rc, out, err = _run([exe, "info", mac], timeout)
    item = _parse_info(out)
    item["mac"] = mac
    if not item["name"]:
        item["name"] = item["alias"]
    ok = rc == 0 and not _looks_failed(out)
    error = ""
    if not ok:
        error = _failure_text(out, err) or "bluetoothctl info failed"
    return ok, item, error, out


def list_devices():
    """List known BlueZ devices with paired/trusted/connected/battery state.

    Device names and MAC addresses come from ``bluetoothctl devices``;
    every entry is enriched with a single ``bluetoothctl info MAC`` call.
    """
    exe = _which("bluetoothctl")
    result = {
        "ok": True,
        "available": bool(exe),
        "devices": [],
        "truncated": False,
        "error": "",
    }
    if not exe:
        result["error"] = "bluetoothctl not found"
        return result

    rc, out, err = _run([exe, "devices"], _LIST_TIMEOUT)
    if rc != 0:
        result["ok"] = False
        result["error"] = _failure_text(out, err) or "bluetoothctl devices failed"
        return result

    entries = []
    seen = set()
    for raw in out.splitlines():
        fields = raw.strip().split(None, 2)
        if len(fields) < 2 or fields[0] != "Device":
            continue
        if not _MAC_RE.fullmatch(fields[1]):
            continue
        mac = fields[1].upper()
        if mac in seen:
            continue
        seen.add(mac)
        name = fields[2].strip() if len(fields) > 2 else ""
        entries.append((mac, name))

    if not entries and _looks_failed(out + "\n" + err):
        result["ok"] = False
        result["error"] = _failure_text(out, err) or "bluetoothctl devices failed"
        return result

    deadline = time.monotonic() + _LIST_BUDGET
    for mac, fallback_name in entries[:_MAX_DEVICES]:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            # Keep the name list usable even if bluetoothd stops answering.
            item = _parse_info("")
            item["mac"] = mac
            item["name"] = fallback_name or mac
            item["info_ok"] = False
            item["error"] = "bluetoothctl info skipped: time budget exhausted"
            result["devices"].append(item)
            continue
        ok, item, info_error, _raw = _info_for(
            exe, mac, max(1, min(_INFO_TIMEOUT, int(remaining))))
        item["name"] = item["name"] or fallback_name or mac
        item["info_ok"] = ok
        item["error"] = info_error if not ok else ""
        result["devices"].append(item)

    result["devices"].sort(key=lambda item: (
        not item["connected"],
        not item["trusted"],
        item["name"].lower(),
        item["mac"],
    ))
    result["truncated"] = len(entries) > _MAX_DEVICES
    return result


def device_info(mac):
    """Return parsed information for one device."""
    normalized, error = _mac(mac)
    exe = _which("bluetoothctl")
    result = {
        "ok": False,
        "available": bool(exe),
        "action": "info",
        "mac": normalized or str(mac or "").strip().upper(),
        "name": "",
        "alias": "",
        "icon": "",
        "paired": False,
        "trusted": False,
        "connected": False,
        "blocked": False,
        "battery": None,
        "message": "",
        "error": "",
    }
    if error:
        result["error"] = error
        return result
    if not exe:
        result["error"] = "bluetoothctl not found"
        return result

    ok, item, info_error, out = _info_for(exe, normalized)
    result.update(item)
    result["mac"] = normalized
    if not result["name"]:
        result["name"] = result["alias"] or normalized
    result["message"] = str(out or "").strip()[:_MAX_TEXT]
    result["ok"] = ok
    result["error"] = info_error
    return result


def _bt_action(mac, command, action, args=(), timeout=_ACTION_TIMEOUT):
    """Run a non-interactive bluetoothctl action for one device."""
    normalized, error = _mac(mac)
    exe = _which("bluetoothctl")
    result = {
        "ok": False,
        "available": bool(exe),
        "action": action,
        "mac": normalized or str(mac or "").strip().upper(),
        "message": "",
        "error": "",
    }
    if error:
        result["error"] = error
        return result
    if not exe:
        result["error"] = "bluetoothctl not found"
        return result

    cmd = [exe, command, normalized] + [str(item) for item in args]
    rc, out, err = _run(cmd, _bounded(timeout, _ACTION_TIMEOUT, 5, 120))
    message = str(out or "").strip()
    result["message"] = message[:_MAX_TEXT]
    if rc == 0 and not _looks_failed(out):
        result["ok"] = True
    else:
        result["error"] = _failure_text(out, err) or (
            "bluetoothctl %s failed" % action)
    return result


def set_trusted(mac, trusted=True):
    """Set the BlueZ Trusted property.

    Some BlueZ builds accept ``trust MAC on|off``, while others only have
    ``trust``/``untrust``.  The requested syntax is tried first, then the
    legacy one, so both generations work.
    """
    value = _as_bool(trusted)
    normalized, error = _mac(mac)
    if error:
        return {
            "ok": False,
            "available": bool(_which("bluetoothctl")),
            "action": "trust" if value else "untrust",
            "mac": str(mac or "").strip().upper(),
            "error": error,
        }

    result = _bt_action(normalized, "trust", "trust",
                        args=("on" if value else "off",))
    if not result["ok"]:
        fallback = _bt_action(normalized, "trust" if value else "untrust",
                              "trust" if value else "untrust")
        if fallback["ok"]:
            fallback["trusted"] = value
            fallback["syntax"] = "legacy"
        return fallback
    result["trusted"] = value
    return result


def untrust(mac):
    """Remove trust from a device."""
    return set_trusted(mac, False)


def pair(mac, timeout=_ACTION_TIMEOUT):
    """Pair with a device (non-interactive; an external agent handles PIN)."""
    result = _bt_action(mac, "pair", "pair", timeout=timeout)
    if result["ok"]:
        result["paired"] = True
    return result


def connect(mac, timeout=_ACTION_TIMEOUT):
    """Connect a known device."""
    result = _bt_action(mac, "connect", "connect", timeout=timeout)
    if result["ok"]:
        result["connected"] = True
    return result


def disconnect(mac, timeout=_ACTION_TIMEOUT):
    """Disconnect a device."""
    result = _bt_action(mac, "disconnect", "disconnect", timeout=timeout)
    if result["ok"]:
        result["connected"] = False
    return result


def send_file(mac, path, timeout=_SEND_TIMEOUT):
    """Send one file over OBEX using ``bluetooth-sendto`` (if installed)."""
    normalized, error = _mac(mac)
    exe = _which("bluetooth-sendto")
    file_path = str(path or "").strip()
    result = {
        "ok": False,
        "available": bool(exe),
        "action": "send",
        "mac": normalized or str(mac or "").strip().upper(),
        "path": file_path,
        "message": "",
        "error": "",
    }
    if error:
        result["error"] = error
        return result
    if not exe:
        result["error"] = "bluetooth-sendto not found"
        return result
    if not file_path or "\x00" in file_path:
        result["error"] = "invalid file path"
        return result
    if not os.path.isfile(file_path):
        result["error"] = "file not found"
        return result

    seconds = _bounded(timeout, _SEND_TIMEOUT, 10, 600)
    rc, out, err = _run([exe, "--device=" + normalized, file_path], seconds)
    result["message"] = str(out or "").strip()[:_MAX_TEXT]
    if rc == 0:
        result["ok"] = True
    else:
        result["error"] = _failure_text(out, err) or "bluetooth-sendto failed"
    return result


def obex_send(mac, path, timeout=_SEND_TIMEOUT):
    """Alias for :func:`send_file` with the same argument order."""
    return send_file(mac, path, timeout=timeout)


def action(payload):
    """Dispatch a dict payload (mac/device, action, path, timeout)."""
    data = payload if isinstance(payload, dict) else {}
    name = str(data.get("action") or "").strip().lower()
    mac = data.get("mac") or data.get("device") or ""
    if name in ("", "list", "status", "devices"):
        return list_devices()
    if name == "info":
        return device_info(mac)
    if name == "pair":
        return pair(mac)
    if name == "connect":
        return connect(mac)
    if name == "disconnect":
        return disconnect(mac)
    if name == "trust":
        return set_trusted(mac, True)
    if name == "untrust":
        return set_trusted(mac, False)
    if name in ("send", "send_file", "obex"):
        path = data.get("path") or data.get("file") or ""
        return send_file(mac, path, data.get("timeout") or _SEND_TIMEOUT)
    return {
        "ok": False,
        "available": bool(_which("bluetoothctl")),
        "action": name,
        "error": "unknown action",
    }


_STATUS_CACHE = {"ts": 0.0, "data": None}


def status():
    """Cheap cached device list for panel/status polling."""
    global _STATUS_CACHE
    now = time.monotonic()
    cached = _STATUS_CACHE.get("data")
    if cached is not None and now - float(_STATUS_CACHE.get("ts") or 0) < 5.0:
        result = dict(cached)
        result["cached"] = True
        return result
    result = list_devices()
    result["cached"] = False
    _STATUS_CACHE = {"ts": now, "data": result}
    return result


# Generic names used by panels and API endpoints.
devices = list_devices
info = device_info
trust = set_trusted
