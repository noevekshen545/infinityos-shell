"""Storage backend for the InfinityOS Security Center.

Transparent compression uses Btrfs inode properties (`compression=zstd`);
existing data can be recompressed with `btrfs filesystem defragment`.
Encrypted folders use gocryptfs and are mounted through the privileged helper
as the desktop user.  Passwords travel only over stdin.
"""
from __future__ import annotations

import json
import os
import subprocess
import threading
import time
from pathlib import Path

from . import core

HELPER = "/usr/local/bin/infinityos-storage"
VAULTS_FILE = core.CONFIG_DIR / "security" / "vaults.json"
LAST_FILE = core.DATA_DIR / "storage.json"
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


def _helper(args, input_text=None, timeout=120):
    if not os.path.isfile(HELPER):
        return {"ok": False, "error": "Storage helper не установлен"}
    argv = ([HELPER] if os.geteuid() == 0 else ["sudo", "-n", HELPER]) + list(args)
    try:
        proc = subprocess.run(
            argv, input=input_text, capture_output=True,
            timeout=max(5, int(timeout)), text=True, errors="replace",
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


def _vaults_data():
    data = _read_json(VAULTS_FILE, [])
    return data if isinstance(data, list) else []


def _save_vaults(items):
    _write_json(VAULTS_FILE, items)


def vaults():
    result = []
    for item in _vaults_data():
        if not isinstance(item, dict):
            continue
        cipher = str(item.get("cipher") or "")
        mount = str(item.get("mount") or "")
        result.append({
            "name": str(item.get("name") or Path(cipher).name),
            "cipher": cipher,
            "mount": mount,
            "created": float(item.get("created") or 0),
            "exists": bool(cipher) and os.path.isfile(
                os.path.join(cipher, "gocryptfs.conf")),
            "mounted": bool(mount) and os.path.ismount(mount),
        })
    return result


def info(path):
    if not str(path or "").strip():
        return {"ok": False, "error": "не указана папка"}
    return _helper(["compress-info", str(path)], timeout=60)


def compress_enable(path, algorithm="zstd"):
    result = _helper(["compress-enable", str(path), str(algorithm)], timeout=120)
    if result.get("ok"):
        _write_json(LAST_FILE, {"time": time.time(), "action": "compress-enable",
                                "path": str(path), "result": result})
    return result


def _compress_job(path, algorithm):
    _job_set(phase="Сжатие существующих файлов", percent=10)
    result = _helper(["compress-existing", str(path), str(algorithm)],
                     timeout=7200)
    if result.get("ok"):
        _write_json(LAST_FILE, {"time": time.time(), "action": "compress-existing",
                                "path": str(path), "result": result})
    return result


def start_compress(path, algorithm="zstd"):
    if _job_busy():
        return {"ok": False, "error": "Операция уже выполняется"}
    if not str(path or "").strip():
        return {"ok": False, "error": "не указана папка"}
    _job_set(active=True, action="compress", phase="Сжатие существующих файлов",
             percent=2, started=time.time(), finished=0.0, result=None, error="")

    def runner():
        try:
            result = _compress_job(path, algorithm)
            if result.get("ok"):
                _job_set(phase="Готово", percent=100, result=result)
            else:
                _job_set(error=result.get("error") or "сжатие не выполнено",
                         result=result)
        except Exception as exc:  # noqa: BLE001
            _job_set(error=str(exc), result={"ok": False, "error": str(exc)})
        finally:
            _job_set(active=False, finished=time.time())

    threading.Thread(target=runner, daemon=True).start()
    return {"ok": True, "job": job_status()}


def _validate_password(password, name="пароль"):
    value = str(password or "")
    if "\n" in value or "\r" in value:
        return None, "%s не должен содержать перевод строки" % name
    if len(value) < 6:
        return None, "%s должен быть не короче 6 символов" % name
    return value, ""


def vault_init(name, cipher, mount, password):
    cipher = str(cipher or "").strip()
    mount = str(mount or "").strip()
    password, error = _validate_password(password)
    if error:
        return {"ok": False, "error": error}
    if not cipher or not mount:
        return {"ok": False, "error": "укажите папку хранилища и точку монтирования"}
    existing = [item for item in _vaults_data()
                if isinstance(item, dict) and item.get("cipher") == cipher]
    if existing:
        return {"ok": False, "error": "это хранилище уже зарегистрировано"}
    result = _helper(["vault-init", cipher, mount], input_text=password + "\n",
                     timeout=180)
    if not result.get("ok"):
        return result
    items = [item for item in _vaults_data() if isinstance(item, dict)]
    items.append({
        "name": str(name or Path(cipher).name).strip() or Path(cipher).name,
        "cipher": cipher,
        "mount": mount,
        "created": time.time(),
    })
    _save_vaults(items)
    return {"ok": True, "cipher": cipher, "mount": mount}


def vault_mount(cipher, mount, password):
    password, error = _validate_password(password)
    if error:
        return {"ok": False, "error": error}
    return _helper(["vault-mount", str(cipher), str(mount)],
                   input_text=password + "\n", timeout=180)


def vault_unmount(mount):
    return _helper(["vault-unmount", str(mount)], timeout=60)


def vault_passwd(cipher, old, new):
    old, error = _validate_password(old, "старый пароль")
    if error:
        return {"ok": False, "error": error}
    new, error = _validate_password(new, "новый пароль")
    if error:
        return {"ok": False, "error": error}
    return _helper(["vault-passwd", str(cipher)],
                   input_text="%s\n%s\n%s\n" % (old, new, new), timeout=180)


def btrfs_status(path="/"):
    return _helper(["btrfs-scrub-status", str(path or "/")], timeout=40)


def scrub_start(path="/"):
    return _helper(["btrfs-scrub-start", str(path or "/")], timeout=86400)


def scrub_cancel(path="/"):
    return _helper(["btrfs-scrub-cancel", str(path or "/")], timeout=60)


def balance_start(path="/", usage=5):
    try:
        value = int(usage)
    except (TypeError, ValueError):
        return {"ok": False, "error": "порог должен быть 0–100"}
    return _helper(["btrfs-balance-start", str(path or "/"), str(value)], timeout=86400)


def balance_cancel(path="/"):
    return _helper(["btrfs-balance-cancel", str(path or "/")], timeout=60)


def status():
    return {
        "ok": True,
        "job": job_status(),
        "vaults": vaults(),
        "last": _read_json(LAST_FILE, {}),
        "helper": os.path.isfile(HELPER),
    }
