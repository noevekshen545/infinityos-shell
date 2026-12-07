"""Дополнительные вкладки монитора: GPU и процессы оболочки (C13)."""
from __future__ import annotations

import glob
import os
import shutil
import subprocess
import time

from . import core

_VENDORS = {"0x1002": "AMD", "0x10de": "NVIDIA", "0x8086": "Intel",
            "0x1af4": "virtio", "0x15ad": "VMware", "0x1234": "QEMU"}


def _read(path, default=""):
    try:
        with open(path, "r", encoding="utf-8") as fh:
            return fh.read().strip()
    except OSError:
        return default


def _gpu_cards():
    cards = []
    for path in sorted(glob.glob("/sys/class/drm/card[0-9]*/device")):
        vendor = _read(os.path.join(path, "vendor")).lower()
        device = _read(os.path.join(path, "device")).lower()
        if not vendor:
            continue
        name = _VENDORS.get(vendor, vendor)
        try:
            driver = os.path.basename(os.readlink(os.path.join(path, "driver")))
        except OSError:
            driver = ""
        busy = _read(os.path.join(path, "gpu_busy_percent"), "")
        cards.append({
            "name": name,
            "vendor": vendor,
            "device": device,
            "driver": driver,
            "busy": int(busy) if busy.isdigit() else None,
            "path": path,
        })
    return cards


def _nvidia():
    if not shutil.which("nvidia-smi"):
        return None
    try:
        proc = subprocess.run(
            ["nvidia-smi", "--query-gpu=name,utilization.gpu,memory.used,"
             "memory.total,temperature.gpu", "--format=csv,noheader,nounits"],
            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=3)
    except (OSError, subprocess.SubprocessError):
        return None
    def number(value):
        try:
            return int(float(str(value).strip()))
        except (TypeError, ValueError):
            return 0

    rows = []
    for line in proc.stdout.decode("utf-8", "replace").splitlines():
        parts = [item.strip() for item in line.split(",")]
        if len(parts) >= 5:
            rows.append({"name": parts[0], "busy": number(parts[1]),
                         "memory_used": number(parts[2]) * 1024 * 1024,
                         "memory_total": number(parts[3]) * 1024 * 1024,
                         "temperature": number(parts[4])})
    return rows or None


def _proc_rows():
    rows = []
    try:
        names = os.listdir("/proc")
    except OSError:
        return rows
    for name in names:
        if not name.isdigit():
            continue
        pid = int(name)
        comm = _read("/proc/%d/comm" % pid)
        if not comm:
            continue
        cmdline = _read("/proc/%d/cmdline" % pid).replace("\0", " ")
        if not ("domicile" in cmdline or "infinityos.shell" in cmdline
                or "python" in comm and "infinity" in cmdline):
            continue
        rss = 0
        for line in _read("/proc/%d/status" % pid).splitlines():
            if line.startswith("VmRSS:"):
                try:
                    rss = int(line.split()[1]) * 1024
                except (ValueError, IndexError):
                    rss = 0
                break
        rows.append({"pid": pid, "name": comm, "rss": rss,
                     "cmdline": cmdline[:240]})
    rows.sort(key=lambda item: item["rss"], reverse=True)
    return rows


def extras():
    nvidia = _nvidia()
    cards = _gpu_cards()
    if nvidia:
        for index, item in enumerate(nvidia):
            if index < len(cards):
                cards[index].update({
                    "name": item["name"], "busy": item["busy"],
                    "memory_used": item["memory_used"],
                    "memory_total": item["memory_total"],
                    "temperature": item["temperature"],
                })
            else:
                cards.append(item)
    rows = _proc_rows()
    shell = [item for item in rows if "WebKit" not in item["name"]]
    webkit = [item for item in rows if "WebKit" in item["name"]]
    return {
        "ok": True,
        "gpu": {"cards": cards, "available": bool(cards),
                "nvidia_smi": bool(nvidia)},
        "shell": {
            "processes": rows,
            "shell_rss": sum(item["rss"] for item in shell),
            "webkit_rss": sum(item["rss"] for item in webkit),
            "webkit_count": len(webkit),
            "updated": time.time(),
        },
    }
