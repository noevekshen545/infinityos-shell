"""Сканер SANE (J11): список устройств и простое сканирование."""
from __future__ import annotations

import shutil
import subprocess
import time
from pathlib import Path

from . import core


def status():
    if not shutil.which("scanimage"):
        return {"ok": True, "available": False, "devices": []}
    try:
        proc = subprocess.run(["scanimage", "-L"], stdout=subprocess.PIPE,
                              stderr=subprocess.PIPE, timeout=5)
    except (OSError, subprocess.SubprocessError):
        return {"ok": True, "available": True, "devices": []}
    devices = []
    for line in proc.stdout.decode("utf-8", "replace").splitlines():
        if "`" in line and "'" in line:
            name = line.split("`", 1)[1].split("'", 1)[0]
            devices.append({"name": name, "description": line.strip()})
    return {"ok": True, "available": True, "devices": devices}


def scan(device="", fmt="png", dpi=300):
    if not shutil.which("scanimage"):
        return {"ok": False, "error": "sane не установлен"}
    out_dir = core.DATA_DIR / "scans"
    out_dir.mkdir(parents=True, exist_ok=True)
    target = out_dir / ("scan_%s.%s" % (time.strftime("%Y%m%d-%H%M%S"), fmt))
    cmd = ["scanimage"]
    if device:
        cmd += ["-d", str(device)]
    cmd += ["--format=" + ("png" if fmt == "png" else "jpeg"),
            "--resolution", str(max(75, min(1200, int(dpi)))),
            "--output-file", str(target)]
    try:
        proc = subprocess.run(cmd, stdout=subprocess.PIPE,
                              stderr=subprocess.PIPE, timeout=90)
    except (OSError, subprocess.SubprocessError) as exc:
        return {"ok": False, "error": str(exc)}
    if proc.returncode != 0 or not target.is_file():
        return {"ok": False,
                "error": proc.stderr.decode("utf-8", "replace").strip()
                or "сканирование не удалось"}
    return {"ok": True, "path": str(target), "name": target.name}
