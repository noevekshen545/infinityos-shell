"""Недостающие инструменты рабочего стола: печать, сканеры, сеансы,
диски и разделы, журналы, проводная сеть/VPN, профили питания и службы.

Модуль не хранит состояние: все данные читаются из systemd, NetworkManager,
CUPS, SANE, udisks2 и journald. Действия валидируют имена и не принимают
произвольные shell-команды.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import time
from pathlib import Path

from . import system

TIMEOUT = 8
_UNIT_RE = re.compile(r"^[A-Za-z0-9@_.:-]+$")
_DEVICE_RE = re.compile(r"^/dev/[A-Za-z0-9._/+:-]+$")


def _run(cmd, timeout=TIMEOUT):
    try:
        proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                              timeout=timeout, text=True)
        return proc.returncode, proc.stdout, proc.stderr
    except (OSError, subprocess.TimeoutExpired) as exc:
        return 1, "", str(exc)


def _has(name):
    return shutil.which(name) is not None


def _printers():
    base = system.printer_status()
    scanners = []
    if _has("scanimage"):
        rc, out, _ = _run(["scanimage", "-L"], timeout=10)
        if rc == 0:
            for line in out.splitlines():
                line = line.strip()
                if not line.startswith("device "):
                    continue
                match = re.match(r"device [`']([^'`]+)[`'] is a (.*)", line)
                if match:
                    scanners.append({"id": match.group(1), "name": match.group(2)})
    return {
        "printers": base.get("printers", []),
        "default": base.get("default", ""),
        "printers_available": base.get("available", False),
        "scanners": scanners,
        "scanner_available": _has("simple-scan") or _has("scanimage"),
    }


def _sessions():
    current = os.environ.get("XDG_SESSION_ID") or ""
    rows = []
    if _has("loginctl"):
        rc, out, _ = _run(["loginctl", "list-sessions", "--no-legend"])
        if rc == 0:
            for line in out.splitlines():
                fields = line.split()
                if len(fields) < 3:
                    continue
                rows.append({
                    "id": fields[0], "uid": fields[1], "user": fields[2],
                    "seat": fields[3] if len(fields) > 3 else "",
                    "tty": fields[4] if len(fields) > 4 else "",
                    "current": fields[0] == current,
                })
    return {"sessions": rows, "current": current,
            "switch_supported": _has("loginctl")}


def _disks():
    rows = []
    if _has("lsblk"):
        rc, out, _ = _run(["lsblk", "-J", "-o",
                           "NAME,SIZE,TYPE,FSTYPE,MOUNTPOINT,LABEL,MODEL,RM"])
        if rc == 0:
            try:
                data = json.loads(out)
            except ValueError:
                data = {}
            def walk(items):
                for item in items or []:
                    rows.append({
                        "name": item.get("name") or "",
                        "size": item.get("size") or "",
                        "type": item.get("type") or "",
                        "fstype": item.get("fstype") or "",
                        "mountpoint": item.get("mountpoint") or "",
                        "label": item.get("label") or "",
                        "model": item.get("model") or "",
                        "removable": bool(item.get("rm")),
                        "path": "/dev/" + (item.get("name") or ""),
                    })
                    walk(item.get("children"))
            walk(data.get("blockdevices"))
    return {"devices": rows, "available": _has("lsblk"),
            "udisks": _has("udisksctl"), "gnome_disks": _has("gnome-disks")}


def _network_extra():
    rows = []
    active = set()
    if _has("nmcli"):
        rc, out, _ = _run(["nmcli", "-t", "-f", "NAME", "connection", "show", "--active"])
        if rc == 0:
            active = {line.strip() for line in out.splitlines() if line.strip()}
        rc, out, _ = _run(["nmcli", "-t", "-f", "NAME,TYPE,DEVICE", "connection", "show"])
        if rc == 0:
            for line in out.splitlines():
                fields = system._split_nm(line)
                while len(fields) < 3:
                    fields.append("")
                if fields[1] not in ("ethernet", "vpn", "wireguard", "bridge", "bond", "vlan"):
                    continue
                rows.append({"name": fields[0], "type": fields[1],
                             "device": fields[2], "active": fields[0] in active})
    return {"connections": rows, "available": _has("nmcli"),
            "editor": _has("nm-connection-editor")}


def _services():
    rows = []
    if _has("systemctl"):
        rc, out, _ = _run(["systemctl", "--user", "list-unit-files",
                           "--type=service", "--no-legend", "--no-pager"])
        if rc == 0:
            for line in out.splitlines():
                fields = line.split()
                if len(fields) < 2:
                    continue
                rows.append({"unit": fields[0], "state": fields[1],
                             "enabled": fields[1] in ("enabled", "enabled-runtime")})
    return {"services": rows, "available": _has("systemctl")}


def _logs(lines=140):
    lines = max(20, min(400, int(lines or 140)))
    last = ""
    for args in (["journalctl", "--user", "-n", str(lines), "--no-pager", "-o", "short-iso"],
                 ["journalctl", "-n", str(lines), "--no-pager", "-o", "short-iso"]):
        if not _has(args[0]):
            continue
        rc, out, err = _run(args, timeout=12)
        if rc == 0:
            return {"lines": out.splitlines(), "available": True, "error": ""}
        last = err
    return {"lines": [], "available": _has("journalctl"),
            "error": last.strip() or "journalctl недоступен"}


def status():
    return {
        "ok": True,
        "printers": _printers(),
        "sessions": _sessions(),
        "disks": _disks(),
        "network": _network_extra(),
        "power": system.power_status(),
        "services": _services(),
        "logs": _logs(),
        "tools": {
            "printers": _has("system-config-printer"),
            "scanner": _has("simple-scan"),
            "disks": _has("gnome-disks"),
            "network": _has("nm-connection-editor"),
            "journal": _has("journalctl"),
        },
    }


def _launch(name):
    allowed = {
        "printers": "system-config-printer",
        "scanner": "simple-scan",
        "disks": "gnome-disks",
        "network": "nm-connection-editor",
        "monitor": "gnome-system-monitor",
    }
    binary = allowed.get(str(name or ""))
    if not binary or not _has(binary):
        return {"ok": False, "error": "инструмент не установлен"}
    try:
        subprocess.Popen([binary], stdout=subprocess.DEVNULL,
                         stderr=subprocess.DEVNULL, start_new_session=True)
        return {"ok": True, "tool": binary}
    except OSError as exc:
        return {"ok": False, "error": str(exc)}


def action(payload):
    data = payload or {}
    kind = str(data.get("action") or "")
    if kind == "launch":
        return _launch(data.get("tool"))
    if kind in ("mount", "unmount"):
        dev = str(data.get("device") or "").strip()
        if not _DEVICE_RE.match(dev):
            return {"ok": False, "error": "некорректное устройство"}
        if not _has("udisksctl"):
            return {"ok": False, "error": "udisksctl недоступен"}
        cmd = ["udisksctl", "mount" if kind == "mount" else "unmount", "-b", dev]
        rc, out, err = _run(cmd, timeout=20)
        return {"ok": rc == 0, "message": (out or err).strip()[:500]}
    if kind == "service":
        unit = str(data.get("unit") or "").strip()
        enabled = bool(data.get("enabled"))
        if not _UNIT_RE.match(unit) or not unit.endswith(".service"):
            return {"ok": False, "error": "некорректная служба"}
        rc, out, err = _run(["systemctl", "--user", "enable" if enabled else "disable",
                             "--now", unit], timeout=12)
        return {"ok": rc == 0, "error": err.strip()[:500]}
    if kind == "session":
        sid = str(data.get("id") or "").strip()
        if not re.fullmatch(r"[0-9]+", sid):
            return {"ok": False, "error": "некорректный сеанс"}
        mode = "activate" if str(data.get("mode") or "") == "activate" else "terminate"
        verb = "activate" if mode == "activate" else "terminate-session"
        rc, out, err = _run(["loginctl", verb, sid], timeout=8)
        return {"ok": rc == 0, "mode": mode, "error": err.strip()[:500]}
    if kind == "network":
        name = str(data.get("name") or "").strip()
        up = bool(data.get("up"))
        if not name or len(name) > 200:
            return {"ok": False, "error": "некорректное соединение"}
        rc, out, err = _run(["nmcli", "connection", "up" if up else "down", name],
                            timeout=25)
        return {"ok": rc == 0, "message": (out or err).strip()[:500]}
    if kind == "printer_default":
        return system.set_default_printer(str(data.get("name") or ""))
    if kind == "logs":
        return {"ok": True, "logs": _logs(data.get("lines", 140))}
    return {"ok": False, "error": "неизвестное действие"}


def refresh():
    return status()
