"""System package updates with a Timeshift snapshot in front of them.

Component updates live in :mod:`updates`; this module is only for the
distribution's own packages.  It refuses to run on the live ISO and refuses
to start when Timeshift cannot make a snapshot, because "update first, hope
later" is not a safe default.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import signal
import subprocess
import threading
import time
from pathlib import Path

from . import core

DATA_DIR = core.DATA_DIR / "updates"
STATE_FILE = DATA_DIR / "system.json"
LOCK = threading.Lock()
_JOB_LOCK = threading.Lock()
_BUSY = False
_JOB = {
    "active": False, "action": "", "phase": "", "percent": 0,
    "started": 0.0, "finished": 0.0, "result": None, "error": "",
    "pid": 0, "cancelled": False,
}


def _job_set(**fields):
    with _JOB_LOCK:
        _JOB.update(fields)
        return dict(_JOB)


def job_status():
    with _JOB_LOCK:
        return dict(_JOB)


def _read_json(path: Path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def _write_json(path: Path, value) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp, path)


def _which(name: str) -> str:
    return shutil.which(name) or ""


def _run(argv, timeout=120):
    try:
        proc = subprocess.run(argv, capture_output=True, text=True,
                              timeout=timeout, errors="replace")
        return proc.returncode, ((proc.stdout or "") + (proc.stderr or "")).strip()
    except (OSError, subprocess.SubprocessError) as exc:
        return 127, str(exc)


def _pkexec(argv, timeout=1800):
    command = list(argv) if os.geteuid() == 0 else ["pkexec", *argv]
    try:
        proc = subprocess.Popen(
            command, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT, text=True, errors="replace",
            start_new_session=True,
        )
    except (OSError, ValueError) as exc:
        return 127, str(exc)
    _job_set(pid=proc.pid)
    try:
        output, _ = proc.communicate(timeout=timeout)
        return proc.returncode, (output or "").strip()
    except subprocess.TimeoutExpired:
        try:
            os.killpg(proc.pid, signal.SIGTERM)
        except OSError:
            pass
        try:
            output, _ = proc.communicate(timeout=15)
        except subprocess.TimeoutExpired:
            try:
                os.killpg(proc.pid, signal.SIGKILL)
            except OSError:
                pass
            output = ""
        return 124, (output or "operation timed out").strip()
    finally:
        _job_set(pid=0)


def _live() -> bool:
    return os.path.exists("/run/archiso") or os.path.exists("/run/archiso/bootmnt")


def _pending() -> list[dict]:
    code, text = _run(["pacman", "-Qu"], timeout=30)
    if code != 0:
        return []
    rows = []
    for line in text.splitlines():
        line = line.strip()
        if not line or " " not in line:
            continue
        name, rest = line.split(" ", 1)
        rows.append({"name": name, "detail": rest})
    return rows


def _versions(names: list[str]) -> dict:
    result = {}
    for name in names:
        code, text = _run(["pacman", "-Q", name], timeout=10)
        if code == 0:
            parts = text.split()
            result[name] = parts[1] if len(parts) > 1 else ""
    return result


def _snapshot_id(output: str) -> str:
    match = re.search(r"\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}", output or "")
    return match.group(0) if match else ""


def keyring_status() -> dict:
    code, out = _run(["pacman-key", "--list-keys"], timeout=30)
    keys = sum(1 for line in out.splitlines() if line.startswith("pub"))
    return {"ok": code == 0, "keys": keys,
            "output": out[-1200:] if code != 0 else "",
            "error": "" if code == 0 else (out[-800:] or "pacman-key failed")}


def keyring_repair() -> dict:
    steps = [
        ("init", ["pacman-key", "--init"]),
        ("populate", ["pacman-key", "--populate", "archlinux"]),
        ("refresh", ["pacman-key", "--refresh-keys"]),
    ]
    output = []
    for label, argv in steps:
        code, text = _pkexec(argv, timeout=900)
        output.append("%s: %s" % (label, text[-600:]))
        if code != 0 and label != "refresh":
            return {"ok": False, "error": text[-1200:] or label + " failed",
                    "output": "\n".join(output)}
    return {"ok": True, "output": "\n".join(output), "status": keyring_status()}


def status() -> dict:
    state = _read_json(STATE_FILE, {}) or {}
    pending = _pending()
    return {
        "ok": True,
        "live": _live(),
        "busy": _BUSY,
        "pending": pending,
        "pending_count": len(pending),
        "timeshift": bool(_which("timeshift")),
        "last": state.get("last") or {},
        "snapshot": state.get("snapshot") or "",
        "needs_reboot": bool(state.get("needs_reboot")),
        "error": state.get("error") or "",
    }


def check() -> dict:
    global _BUSY
    with LOCK:
        if _BUSY:
            return {"ok": False, "error": "операция уже выполняется"}
        if _live():
            return {"ok": False, "error": "в live-сеансе системные обновления отключены"}
        if not _which("timeshift"):
            return {"ok": False, "error": "Timeshift не установлен — безопасное обновление невозможно"}
        if Path("/var/lib/pacman/db.lck").exists():
            return {"ok": False, "error": "pacman уже работает (db.lck)."}
        _BUSY = True
        try:
            code, output = _pkexec(["pacman", "-Sy"], timeout=300)
            if code != 0:
                return {"ok": False, "error": output[-1000:] or "pacman -Sy завершился с ошибкой"}
            pending = _pending()
            return {"ok": True, "pending": pending, "count": len(pending)}
        finally:
            _BUSY = False


def start_apply() -> dict:
    """Start the system update in the background and return its job."""
    with _JOB_LOCK:
        if _JOB["active"] or _BUSY:
            return {"ok": False, "error": "операция уже выполняется"}
        _JOB.update(active=True, action="system-update", phase="Подготовка",
                    percent=2, started=time.time(), finished=0.0,
                    result=None, error="", pid=0, cancelled=False)

    def runner():
        try:
            result = apply()
            _job_set(result=result,
                     error="" if result.get("ok") else str(result.get("error") or ""),
                     phase="Готово" if result.get("ok") else "Ошибка",
                     percent=100, active=False, finished=time.time())
        except Exception as exc:  # noqa: BLE001
            _job_set(result={"ok": False, "error": str(exc)}, error=str(exc),
                     phase="Ошибка", percent=100, active=False, finished=time.time())

    threading.Thread(target=runner, daemon=True).start()
    return {"ok": True, "job": job_status()}


def cancel() -> dict:
    with _JOB_LOCK:
        pid = int(_JOB.get("pid") or 0)
        _JOB["cancelled"] = True
    if pid <= 0:
        return {"ok": False, "error": "нет активной операции"}
    try:
        os.killpg(pid, signal.SIGTERM)
    except OSError:
        try:
            os.kill(pid, signal.SIGTERM)
        except OSError as exc:
            return {"ok": False, "error": str(exc)}
    return {"ok": True, "pid": pid}


def apply() -> dict:
    global _BUSY
    with LOCK:
        if _BUSY:
            return {"ok": False, "error": "операция уже выполняется"}
        if _live():
            return {"ok": False, "error": "в live-сеансе системные обновления отключены"}
        if not _which("timeshift"):
            return {"ok": False, "error": "Timeshift не установлен — обновление отменено"}
        if Path("/var/lib/pacman/db.lck").exists():
            return {"ok": False, "error": "pacman уже работает (db.lck)."}
        _BUSY = True
        state = _read_json(STATE_FILE, {}) or {}
        _job_set(phase="Чтение версий", percent=8)
        try:
            before = _versions([
                "linux", "linux-lts", "linux-zen", "linux-firmware",
                "nvidia-utils", "nvidia-open-dkms",
                "systemd", "glibc", "mesa", "dbus",
            ])
            _job_set(phase="Создание снимка Timeshift", percent=15)
            code, out = _pkexec([
                "timeshift", "--create", "--comments",
                "InfinityOS: перед обновлением системы", "--scripted",
            ], timeout=1800)
            if code != 0:
                state.update({"error": out[-1200:] or "Timeshift не создал снапшот"})
                _write_json(STATE_FILE, state)
                return {"ok": False, "error": "Снапшот не создан, обновление отменено: %s"
                        % (out[-900:] or "unknown error")}
            snapshot = _snapshot_id(out)
            _job_set(phase="Обновление пакетов: pacman -Syu", percent=35)
            code, out = _pkexec(["pacman", "-Syu", "--noconfirm"], timeout=3600)
            _job_set(phase="Проверка версий после обновления", percent=88)
            after = _versions([
                "linux", "linux-lts", "linux-zen", "linux-firmware",
                "nvidia-utils", "nvidia-open-dkms",
                "systemd", "glibc", "mesa", "dbus",
            ])
            pending = _pending()
            needs_reboot = any(before.get(k) != after.get(k) for k in before)
            state.update({
                "last": {
                    "time": time.time(),
                    "returncode": code,
                    "snapshot": snapshot,
                    "packages": len(pending),
                },
                "snapshot": snapshot,
                "needs_reboot": needs_reboot,
                "error": "" if code == 0 else out[-2000:],
            })
            _write_json(STATE_FILE, state)
            if code != 0:
                return {"ok": False, "error": out[-1600:] or "pacman -Syu завершился с ошибкой",
                        "snapshot": snapshot, "rollback": bool(snapshot)}
            return {"ok": True, "snapshot": snapshot, "pending": pending,
                    "needs_reboot": needs_reboot, "output": out[-2000:]}
        finally:
            _BUSY = False


def rollback() -> dict:
    global _BUSY
    with LOCK:
        if _BUSY:
            return {"ok": False, "error": "операция уже выполняется"}
        state = _read_json(STATE_FILE, {}) or {}
        snapshot = str(state.get("snapshot") or "")
        if not snapshot:
            return {"ok": False, "error": "нет снапшота для отката"}
        if not _which("timeshift"):
            return {"ok": False, "error": "Timeshift не установлен"}
        _BUSY = True
        try:
            code, out = _pkexec([
                "timeshift", "--restore", "--snapshot", snapshot,
                "--scripted", "--yes",
            ], timeout=3600)
            if code != 0:
                return {"ok": False, "error": out[-1200:] or "Timeshift не выполнил откат"}
            state.update({"needs_reboot": True, "error": "", "last_rollback": time.time()})
            _write_json(STATE_FILE, state)
            return {"ok": True, "snapshot": snapshot, "needs_reboot": True,
                    "output": out[-1200:]}
        finally:
            _BUSY = False
