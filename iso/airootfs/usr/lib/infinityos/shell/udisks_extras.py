"""Removable storage extras: lsblk inventory and udisksctl actions (no GTK).

Functions return plain dicts with at least ``ok`` and ``available``.
``available`` reports the relevant executable; ``ok`` reports whether the
requested operation succeeded.  LUKS passphrases are accepted only as
arguments, handed to udisksctl through a short-lived 0600 key file, and
never included in results or logs.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import tempfile

__all__ = [
    "available", "list_removable", "list_devices", "devices", "status",
    "mount", "unmount", "eject", "power_off", "luks_unlock", "luks_lock",
    "unlock", "lock", "action",
]

_DEVICE_RE = re.compile(
    r"^/dev/[A-Za-z0-9][A-Za-z0-9._+:@-]*"
    r"(?:/[A-Za-z0-9][A-Za-z0-9._+:@-]*)*$"
)
_LSBLK_FIELDS = (
    "NAME,PATH,SIZE,TYPE,FSTYPE,MOUNTPOINT,LABEL,MODEL,RM,RO,TRAN,HOTPLUG"
)
_LSBLK_FALLBACK = (
    "NAME,PATH,SIZE,TYPE,FSTYPE,MOUNTPOINT,LABEL,MODEL,RM,RO"
)
_REMOVABLE_TRANSPORTS = {
    "usb", "mmc", "sdio", "ieee1394", "firewire", "1394",
}
_LIST_TIMEOUT = 10
_ACTION_TIMEOUT = 30
_LUKS_TIMEOUT = 45
_MAX_TEXT = 1000


def available():
    """True when both lsblk and udisksctl are installed."""
    return bool(_which("lsblk") and _which("udisksctl"))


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


def _device(device):
    value = str(device or "").strip()
    if not value:
        return "", "device is required"
    if value.startswith("/dev/"):
        path = value
    elif value.startswith("/"):
        return "", "device must be under /dev"
    elif "/" in value:
        return "", "invalid device path"
    else:
        path = "/dev/" + value
    if not _DEVICE_RE.match(path):
        return "", "invalid device path"
    return path, ""


def _as_bool(value):
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return bool(value)
    return str(value or "").strip().lower() in ("1", "true", "yes", "on")


def _text(value):
    if value is None:
        return ""
    if isinstance(value, list):
        for item in value:
            text = _text(item)
            if text:
                return text
        return ""
    return str(value).strip()


def _mountpoint(item):
    value = _text(item.get("mountpoint"))
    if value:
        return value
    return _text(item.get("mountpoints"))


def _failure_text(out, err):
    text = str(err or "").strip() or str(out or "").strip()
    return text[:_MAX_TEXT]


def _node_removable(item):
    if _as_bool(item.get("rm")) or _as_bool(item.get("hotplug")):
        return True
    transport = _text(item.get("tran")).lower()
    return transport in _REMOVABLE_TRANSPORTS


def _tree_removable(item):
    if _node_removable(item):
        return True
    for child in item.get("children") or []:
        if isinstance(child, dict) and _tree_removable(child):
            return True
    return False


def _node(item, inherited_removable=False):
    name = _text(item.get("name"))
    removable = inherited_removable or _node_removable(item)
    children = []
    for child in item.get("children") or []:
        if isinstance(child, dict):
            children.append(_node(child, removable))
    return {
        "name": name,
        "path": _text(item.get("path")) or ("/dev/" + name if name else ""),
        "size": _text(item.get("size")),
        "type": _text(item.get("type")),
        "fstype": _text(item.get("fstype")),
        "mountpoint": _mountpoint(item),
        "label": _text(item.get("label")),
        "model": _text(item.get("model")),
        "removable": removable,
        "read_only": _as_bool(item.get("ro")),
        "transport": _text(item.get("tran")),
        "children": children,
    }


def list_removable():
    """List removable block devices as reported by ``lsblk -J``.

    ``devices`` is a flat list of every node under a removable disk
    (disks, partitions, LUKS mappings); ``disks`` keeps the nested tree.
    """
    exe = _which("lsblk")
    result = {
        "ok": True,
        "available": bool(exe),
        "devices": [],
        "disks": [],
        "udisks": bool(_which("udisksctl")),
        "error": "",
    }
    if not exe:
        result["error"] = "lsblk not found"
        return result

    rc, out, err = _run([exe, "-J", "-o", _LSBLK_FIELDS], _LIST_TIMEOUT)
    if rc != 0:
        # Older util-linux builds lack TRAN/HOTPLUG; retry with basics.
        rc, out, err = _run([exe, "-J", "-o", _LSBLK_FALLBACK], _LIST_TIMEOUT)
    if rc != 0:
        result["ok"] = False
        result["error"] = _failure_text(out, err) or "lsblk failed"
        return result

    try:
        data = json.loads(out)
    except (TypeError, ValueError) as exc:
        result["ok"] = False
        result["error"] = "invalid lsblk JSON: %s" % exc
        return result

    blockdevices = data.get("blockdevices") if isinstance(data, dict) else None
    if not isinstance(blockdevices, list):
        result["ok"] = False
        result["error"] = "lsblk returned no blockdevices"
        return result

    trees = []
    for item in blockdevices:
        if isinstance(item, dict) and _tree_removable(item):
            # Mark the whole tree removable when one of its children is.
            trees.append(_node(item, True))

    devices = []

    def walk(node, parent):
        flat = {key: value for key, value in node.items() if key != "children"}
        flat["parent"] = parent
        devices.append(flat)
        for child in node["children"]:
            walk(child, node["name"])

    for tree in trees:
        walk(tree, "")

    result["devices"] = devices
    result["disks"] = trees
    return result


def _udisks(action, device, extra=(), timeout=_ACTION_TIMEOUT, label=None):
    path, error = _device(device)
    exe = _which("udisksctl")
    result = {
        "ok": False,
        "available": bool(exe),
        "action": label or action,
        "command": action,
        "device": path or str(device or "").strip(),
        "message": "",
        "error": "",
    }
    if error:
        result["error"] = error
        return result
    if not exe:
        result["error"] = "udisksctl not found"
        return result

    cmd = [exe, action, "-b", path] + [str(item) for item in extra]
    rc, out, err = _run(cmd, _bounded(timeout, _ACTION_TIMEOUT, 5, 300))
    message = str(out or "").strip()
    result["message"] = message[:_MAX_TEXT]
    if rc == 0:
        result["ok"] = True
    else:
        result["error"] = _failure_text(out, err) or (
            "udisksctl %s failed" % action)
    return result


def _parse_mountpoint(message):
    for raw in str(message or "").splitlines():
        match = re.search(r"\bat\s+(/.+)$", raw.strip())
        if match:
            path = match.group(1).strip()
            # Some udisksctl builds append a full stop to the message.
            if path.endswith(".") and not os.path.isdir(path):
                path = path[:-1].rstrip()
            return path
    return ""


def mount(device):
    """Mount a block device through udisksctl."""
    result = _udisks("mount", device)
    result["mountpoint"] = (
        _parse_mountpoint(result.get("message", ""))
        if result.get("ok") else ""
    )
    return result


def unmount(device, force=False):
    """Unmount a block device through udisksctl."""
    extra = ("--force",) if _as_bool(force) else ()
    result = _udisks("unmount", device, extra=extra)
    result["mountpoint"] = ""
    return result


def eject(device):
    """Safely power off a removable drive (udisksctl calls this power-off)."""
    result = _udisks("power-off", device, label="eject")
    if result.get("ok"):
        result["ejected"] = True
    return result


def power_off(device):
    """Power off a drive; the same primitive as :func:`eject`."""
    result = _udisks("power-off", device, label="power-off")
    if result.get("ok"):
        result["ejected"] = True
    return result


def _safe_unlink(path):
    if not path:
        return
    try:
        os.unlink(path)
    except OSError:
        pass


def _secret_file(passphrase):
    """Write a 0600 key file, preferably on tmpfs, and return its path."""
    directory = None
    if os.name == "posix" and os.path.isdir("/dev/shm"):
        if os.access("/dev/shm", os.W_OK):
            directory = "/dev/shm"
    fd, path = tempfile.mkstemp(
        prefix="infinityos-luks-", suffix=".key", dir=directory)
    try:
        if hasattr(os, "fchmod"):
            try:
                os.fchmod(fd, 0o600)
            except OSError:
                pass
        with os.fdopen(fd, "wb") as handle:
            fd = -1
            handle.write(passphrase.encode("utf-8"))
    except Exception:
        if fd >= 0:
            try:
                os.close(fd)
            except OSError:
                pass
        _safe_unlink(path)
        raise
    return path


def _scrub(text, *secrets):
    value = str(text or "")
    for secret in secrets:
        if secret:
            value = value.replace(str(secret), "***")
    return value


def _parse_cleartext(message):
    for raw in str(message or "").splitlines():
        match = re.search(r"\bas\s+(/dev/\S+)$", raw.strip())
        if match:
            path = match.group(1)
            if path.endswith(".") and not os.path.exists(path):
                path = path[:-1]
            return path
    return ""


def luks_unlock(device, passphrase, read_only=False, timeout=_LUKS_TIMEOUT):
    """Unlock a LUKS device.  The passphrase never enters argv or results."""
    read_only = _as_bool(read_only)
    path, error = _device(device)
    exe = _which("udisksctl")
    result = {
        "ok": False,
        "available": bool(exe),
        "action": "unlock",
        "device": path or str(device or "").strip(),
        "cleartext": "",
        "message": "",
        "error": "",
    }
    if error:
        result["error"] = error
        return result
    if not isinstance(passphrase, str) or not passphrase:
        result["error"] = "passphrase is required"
        return result
    if not exe:
        result["error"] = "udisksctl not found"
        return result

    key_path = ""
    try:
        key_path = _secret_file(passphrase)
    except UnicodeError:
        result["error"] = "passphrase contains unsupported characters"
        return result
    except (OSError, ValueError) as exc:
        result["error"] = _scrub(str(exc), passphrase)[:_MAX_TEXT]
        return result

    cmd = [
        exe, "unlock", "-b", path, "--no-user-interaction",
        "--key-file=" + key_path,
    ]
    if read_only:
        cmd.append("--read-only")
    try:
        rc, out, err = _run(cmd, _bounded(timeout, _LUKS_TIMEOUT, 5, 300))
    finally:
        _safe_unlink(key_path)

    message = _scrub(str(out or "").strip(), passphrase, key_path)
    result["message"] = message[:_MAX_TEXT]
    if rc == 0:
        result["ok"] = True
        result["cleartext"] = _parse_cleartext(message)
    else:
        failure = _scrub(_failure_text(out, err), passphrase, key_path)
        result["error"] = failure[:_MAX_TEXT] or "udisksctl unlock failed"
    return result


def luks_lock(device, timeout=_LUKS_TIMEOUT):
    """Lock a LUKS cleartext device through udisksctl."""
    result = _udisks(
        "lock", device, extra=("--no-user-interaction",),
        timeout=timeout, label="lock")
    if result.get("ok"):
        result["locked"] = True
    return result


def unlock(device, passphrase, read_only=False, timeout=_LUKS_TIMEOUT):
    """Alias for :func:`luks_unlock`."""
    return luks_unlock(device, passphrase, read_only=read_only,
                       timeout=timeout)


def lock(device, timeout=_LUKS_TIMEOUT):
    """Alias for :func:`luks_lock`."""
    return luks_lock(device, timeout=timeout)


def action(payload):
    """Dispatch a dict payload (device/path, action, passphrase, force)."""
    data = payload if isinstance(payload, dict) else {}
    name = str(data.get("action") or "").strip().lower()
    device = data.get("device") or data.get("path") or ""
    if name in ("", "list", "status", "devices"):
        return list_removable()
    if name == "mount":
        return mount(device)
    if name == "unmount":
        return unmount(device, _as_bool(data.get("force")))
    if name == "eject":
        return eject(device)
    if name in ("power-off", "power_off"):
        return power_off(device)
    if name in ("unlock", "luks-unlock", "luks_unlock"):
        return luks_unlock(
            device, data.get("passphrase") or "",
            _as_bool(data.get("read_only")))
    if name in ("lock", "luks-lock", "luks_lock"):
        return luks_lock(device)
    return {
        "ok": False,
        "available": bool(_which("udisksctl")),
        "action": name,
        "error": "unknown action",
    }


# Generic names used by panels and API endpoints.
list_devices = list_removable
devices = list_removable
status = list_removable
