"""Service Center backend for InfinityOS.

The privileged work is delegated to ``/usr/local/bin/infinityos-service``:

  * dd / wimlib-imagex  — write Linux or Windows ISO images to USB
  * foremost            — recover deleted files by signature
  * smartctl            — disk health and temperature
  * sha256sum           — image checksums
  * udisksctl           — safe ejection

The backend only starts jobs and reads the helper's state file.  It never
constructs privileged command lines from user input.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import threading
import time
from pathlib import Path

from . import core

HELPER = "/usr/local/bin/infinityos-service"
DIAGNOSE = "/usr/local/bin/infinityos-diagnose"
DIAGNOSE_REPORT = Path("/tmp/infinityos-diagnose.txt")
STATE_FILE = Path("/run/infinityos-service/state.json")
LOG_FILE = core.DATA_DIR / "service.log"
LAST_FILE = core.DATA_DIR / "service.json"
JOB_LOCK = threading.Lock()
JOB = {
    "active": False, "action": "", "phase": "", "percent": 0,
    "started": 0.0, "finished": 0.0, "result": None, "error": "",
}


def _job_set(**fields):
    with JOB_LOCK:
        JOB.update(fields)
        return dict(JOB)


def job_status():
    with JOB_LOCK:
        return dict(JOB)


def _job_busy():
    with JOB_LOCK:
        return bool(JOB["active"])


def _log(line):
    try:
        LOG_FILE.parent.mkdir(parents=True, exist_ok=True)
        stamp = time.strftime("%Y-%m-%d %H:%M:%S")
        with open(LOG_FILE, "a", encoding="utf-8") as handle:
            handle.write("[%s] %s\n" % (stamp, line))
    except OSError:
        pass


def _read_json(path, fallback):
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return fallback
    return data if isinstance(data, type(fallback)) else fallback


def _write_json(path, data):
    path = Path(path)
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(path.suffix + ".tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2),
                       encoding="utf-8")
        os.replace(tmp, path)
    except OSError:
        pass


def _last():
    return _read_json(LAST_FILE, {})


def _helper(args, timeout=120):
    if not os.path.isfile(HELPER):
        return {"ok": False, "error": "Service helper не установлен"}
    argv = ([HELPER] if os.geteuid() == 0 else ["sudo", "-n", HELPER]) + list(args)
    try:
        proc = subprocess.run(
            argv, capture_output=True, timeout=max(5, int(timeout)),
            text=True, errors="replace",
        )
    except (OSError, subprocess.SubprocessError) as exc:
        return {"ok": False, "error": str(exc)}
    output = ((proc.stdout or "") + "\n" + (proc.stderr or "")).strip()
    for line in reversed(output.splitlines()):
        line = line.strip()
        if not line.startswith("{"):
            continue
        try:
            data = json.loads(line)
        except ValueError:
            continue
        if isinstance(data, dict):
            return data
    return {"ok": False, "error": output[-800:] or "helper не ответил"}


def state():
    data = _read_json(STATE_FILE, {})
    return data if isinstance(data, dict) else {}


def devices():
    data = _helper(["devices"], timeout=25)
    if not data.get("ok"):
        return {"ok": False, "error": data.get("error") or "не удалось прочитать устройства",
                "disks": [], "root_disk": ""}
    return data


def smart():
    return _helper(["smart"], timeout=180)


def system_report():
    """Run the compact InfinityOS diagnostics and return its report."""
    if not os.path.isfile(DIAGNOSE):
        return {"ok": False, "error": "infinityos-diagnose не установлен",
                "report": "", "path": str(DIAGNOSE_REPORT)}
    try:
        DIAGNOSE_REPORT.unlink()
    except OSError:
        pass
    try:
        proc = subprocess.run(
            [DIAGNOSE], capture_output=True, timeout=90, text=True,
            errors="replace",
        )
    except (OSError, subprocess.SubprocessError) as exc:
        return {"ok": False, "error": str(exc), "report": "",
                "path": str(DIAGNOSE_REPORT)}
    report = ""
    try:
        report = DIAGNOSE_REPORT.read_text(encoding="utf-8", errors="replace")
    except OSError:
        report = ((proc.stdout or "") + "\n" + (proc.stderr or "")).strip()
    _log("Системная диагностика: exit %d" % proc.returncode)
    return {
        "ok": bool(report.strip()),
        "report": report.strip(),
        "path": str(DIAGNOSE_REPORT),
        "exit": proc.returncode,
    }


def _start_job(action, title, fn):
    with JOB_LOCK:
        if JOB["active"]:
            return {"ok": False, "error": "Операция уже выполняется"}
        JOB.update(active=True, action=action, phase=title, percent=2,
                   started=time.time(), finished=0.0, result=None, error="")
    _log("Задача: " + title)

    def runner():
        try:
            result = fn()
            ok = bool(result.get("ok")) if isinstance(result, dict) else False
            if ok:
                _job_set(phase="Готово", percent=100, result=result)
            else:
                _job_set(error=(result or {}).get("error") or "Операция не выполнена",
                         result=result)
        except Exception as exc:  # noqa: BLE001
            _job_set(error=str(exc), result={"ok": False, "error": str(exc)})
        finally:
            _job_set(active=False, finished=time.time())

    threading.Thread(target=runner, daemon=True).start()
    return {"ok": True, "job": job_status()}


def _save_last(kind, result):
    data = _last()
    data[kind] = {"time": time.time(), "result": result}
    _write_json(LAST_FILE, data)


def start_write(image, device, mode="raw"):
    mode = str(mode or "raw")
    if mode not in ("raw", "windows"):
        return {"ok": False, "error": "неизвестный режим записи"}
    if not str(image or "").strip() or not str(device or "").strip():
        return {"ok": False, "error": "выберите образ и USB-устройство"}

    def run_write():
        result = _helper(["write", str(image), str(device), mode], timeout=21600)
        _save_last("write", result)
        return result

    return _start_job("write", "Запись образа" if mode == "raw" else "Запись Windows ISO",
                      run_write)


def start_recover(device, destination):
    if not str(device or "").strip() or not str(destination or "").strip():
        return {"ok": False, "error": "выберите устройство и папку назначения"}

    def run_recover():
        result = _helper(["recover", str(device), str(destination)], timeout=21600)
        _save_last("recover", result)
        return result

    return _start_job("recover", "Восстановление файлов", run_recover)


def cancel():
    result = _helper(["cancel"], timeout=30)
    if result.get("ok"):
        _log("Операция отменена")
    return result


def start_checksum(image):
    if not str(image or "").strip():
        return {"ok": False, "error": "выберите образ"}

    def run_checksum():
        result = _helper(["checksum", str(image)], timeout=3600)
        _save_last("checksum", result)
        return result

    return _start_job("checksum", "Проверка SHA256", run_checksum)


def eject(device):
    if not str(device or "").strip():
        return {"ok": False, "error": "выберите устройство"}
    result = _helper(["eject", str(device)], timeout=90)
    if result.get("ok"):
        _log("Извлечение: " + str(device))
    return result


def disk_wipe(device, table="gpt"):
    if not str(device or "").strip():
        return {"ok": False, "error": "выберите диск"}
    return _helper(["disk-wipe", str(device), str(table or "gpt")], timeout=180)


def disk_partition(device, table, fstype, label):
    if not str(device or "").strip():
        return {"ok": False, "error": "выберите диск"}
    return _helper(["disk-partition", str(device), str(table or ""),
                    str(fstype or ""), str(label or "")], timeout=600)


def disk_delete(partition):
    if not str(partition or "").strip():
        return {"ok": False, "error": "выберите раздел"}
    return _helper(["disk-delete", str(partition)], timeout=120)


def disk_format(partition, fstype, label):
    if not str(partition or "").strip():
        return {"ok": False, "error": "выберите раздел"}
    return _helper(["disk-format", str(partition), str(fstype or "ext4"),
                    str(label or "")], timeout=1800)


def disk_fsck(partition, mode="check"):
    if not str(partition or "").strip():
        return {"ok": False, "error": "выберите раздел"}
    if mode not in ("check", "repair"):
        return {"ok": False, "error": "режим: check или repair"}
    result = _helper(["disk-fsck", str(partition), mode], timeout=7200)
    if result.get("ok"):
        _log("fsck: %s (%s)" % (partition, mode))
    return result


def log_tail(limit=160):
    lines = []
    for path in ("/var/log/infinityos-service.log", str(LOG_FILE)):
        try:
            lines.extend(Path(path).read_text(
                encoding="utf-8", errors="replace").splitlines())
        except OSError:
            pass
    return {"ok": True, "lines": lines[-max(1, min(500, int(limit))):]}


def _run(args, timeout=30):
    try:
        proc = subprocess.run(
            list(args), stdin=subprocess.DEVNULL, capture_output=True,
            timeout=max(2, int(timeout)), text=True, errors="replace",
        )
    except (OSError, subprocess.SubprocessError) as exc:
        return 127, "", str(exc)
    return (
        proc.returncode,
        proc.stdout or "",
        proc.stderr or "",
    )


def _privileged(args):
    if os.geteuid() == 0:
        return list(args)
    for binary in ("pkexec", "sudo"):
        path = shutil.which(binary)
        if path:
            return [path, *args]
    return list(args)


def _unit_ok(unit):
    return bool(re.fullmatch(r"[A-Za-z0-9@._:\\-]+", str(unit or "")))


SYSTEMD_ACTIONS = {
    "start", "stop", "restart", "reload", "enable", "disable",
    "mask", "unmask", "kill", "reset-failed",
}
SYSTEMD_KINDS = {
    "service", "socket", "timer", "mount", "automount", "target",
    "path", "slice", "scope", "device", "swap",
}


def systemd_units(kind="service"):
    """Return systemd units and their unit-file enable state."""
    kind = str(kind or "service")
    if kind not in SYSTEMD_KINDS:
        return {"ok": False, "error": "unsupported unit type", "units": []}
    code, out, err = _run(
        ["systemctl", "list-units", "--type=" + kind, "--all",
         "--no-pager", "--no-legend", "--plain"], timeout=20)
    if code != 0:
        return {"ok": False, "error": (err or out or "systemctl failed")[-800:],
                "units": []}
    enabled = {}
    fcode, fout, _ferr = _run(
        ["systemctl", "list-unit-files", "--type=" + kind,
         "--no-pager", "--no-legend", "--plain"], timeout=20)
    if fcode == 0:
        for line in fout.splitlines():
            parts = line.split()
            if len(parts) >= 2:
                enabled[parts[0]] = parts[1]
    rows = []
    for line in out.splitlines():
        parts = line.split(None, 4)
        if len(parts) < 4 or not parts[0].endswith("." + kind):
            continue
        rows.append({
            "unit": parts[0],
            "load": parts[1],
            "active": parts[2],
            "sub": parts[3],
            "description": parts[4] if len(parts) > 4 else "",
            "enabled": enabled.get(parts[0], ""),
        })
    return {"ok": True, "kind": kind, "units": rows}


def systemd_status(unit):
    unit = str(unit or "")
    if not _unit_ok(unit):
        return {"ok": False, "error": "invalid unit name"}
    code, out, err = _run(
        ["systemctl", "status", unit, "--no-pager", "--full", "-l"], timeout=20)
    props = {}
    pcode, pout, _perr = _run(
        ["systemctl", "show", unit, "-p",
         "Id,Description,LoadState,ActiveState,SubState,UnitFileState,"
         "FragmentPath,MainPID,MemoryCurrent,TasksCurrent"], timeout=15)
    if pcode == 0:
        for line in pout.splitlines():
            if "=" in line:
                key, value = line.split("=", 1)
                props[key] = value
    return {
        "ok": code == 0 or bool(out.strip()),
        "unit": unit,
        "output": ((out or "") + "\n" + (err or "")).strip()[-12000:],
        "properties": props,
    }


def systemd_action(unit, action):
    action = str(action or "")
    if action == "daemon-reload":
        code, out, err = _run(_privileged(["systemctl", "daemon-reload"]), timeout=30)
        return {"ok": code == 0, "output": ((out or "") + "\n" + (err or "")).strip()[-4000:],
                "error": "" if code == 0 else (err or out or "daemon-reload failed")[-800:]}
    if action not in SYSTEMD_ACTIONS:
        return {"ok": False, "error": "unsupported systemd action"}
    unit = str(unit or "")
    if not _unit_ok(unit):
        return {"ok": False, "error": "invalid unit name"}
    code, out, err = _run(_privileged(["systemctl", action, unit]), timeout=60)
    text = ((out or "") + "\n" + (err or "")).strip()
    _log("systemctl %s %s: exit %d" % (action, unit, code))
    return {
        "ok": code == 0,
        "unit": unit,
        "action": action,
        "output": text[-6000:],
        "error": "" if code == 0 else (text[-1000:] or "systemctl failed"),
    }


def journal(unit="", lines=200, priority="", since="", boot=True):
    """Read the journal without a shell; fall back to pkexec for system logs."""
    try:
        count = max(10, min(2000, int(lines or 200)))
    except (TypeError, ValueError):
        count = 200
    args = ["journalctl", "--no-pager", "--output=short-iso", "-n", str(count)]
    unit = str(unit or "").strip()
    if unit:
        if not _unit_ok(unit):
            return {"ok": False, "error": "invalid unit name", "lines": []}
        args.extend(["-u", unit])
    priority = str(priority or "").strip()
    if priority in ("emerg", "alert", "crit", "err", "warning", "notice", "info", "debug"):
        args.extend(["-p", priority])
    since = str(since or "").strip()
    if since:
        args.append("--since=" + since[:64])
    if boot:
        args.append("-b")
    code, out, err = _run(args, timeout=30)
    text = out or ""
    if code != 0 or not text.strip():
        pcode, pout, perr = _run(_privileged(args), timeout=45)
        if pout.strip():
            code, text, err = pcode, pout, perr
    return {
        "ok": code == 0 or bool(text.strip()),
        "unit": unit,
        "lines": text.splitlines()[-count:],
        "output": text[-200000:],
        "error": "" if (code == 0 or text.strip()) else (err or "journalctl failed")[-800:],
    }


def journal_export(unit="", lines=2000, priority="", since=""):
    data = journal(unit, lines, priority, since, True)
    if not data.get("ok"):
        return data
    target = Path.home() / ("infinityos-journal-%s.txt" % time.strftime("%Y%m%d-%H%M%S"))
    try:
        target.write_text(data.get("output") or "\n".join(data.get("lines") or []),
                          encoding="utf-8")
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": True, "path": str(target), "lines": len(data.get("lines") or [])}


def smart_test(device):
    device = str(device or "")
    if not re.fullmatch(r"/dev/(sd[a-z]|nvme\d+n\d+|vd[a-z]|mmcblk\d+)", device):
        return {"ok": False, "error": "invalid disk device"}
    result = _helper(["smart-test", device], timeout=90)
    _log("SMART short test: " + device)
    return result


def cleanup_journal():
    result = _helper(["cleanup-journal"], timeout=180)
    _log("journal vacuum")
    return result


def cleanup_pacman():
    result = _helper(["cleanup-pacman"], timeout=300)
    _log("pacman cache cleanup")
    return result


def status():
    dev = devices()
    data = _last()
    return {
        "ok": True,
        "devices": dev,
        "state": state(),
        "job": job_status(),
        "last": data,
        "helper": os.path.isfile(HELPER),
    }
