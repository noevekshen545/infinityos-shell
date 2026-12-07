"""Disk encryption for InfinityOS.

This module deliberately does not touch the running root filesystem.  It
lists LUKS volumes, opens/closes them, mounts them through udisks, and can
create a standalone encrypted container.  System-disk encryption belongs to
the installer; the UI says so instead of pretending otherwise.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import tempfile
import threading
import time
from pathlib import Path

from . import core

DATA_DIR = core.DATA_DIR / "crypto"
CONFIG_FILE = DATA_DIR / "containers.json"
MAPPER_PREFIX = "infinity-vault-"
REENCRYPT_LOCK = threading.Lock()
REENCRYPT = {
    "active": False, "phase": "", "percent": 0, "output": "",
    "error": "", "started": 0.0, "finished": 0.0, "device": "",
}
_REENCRYPT_PROCESS = None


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


def _quote(value: str) -> str:
    return "'" + str(value).replace("'", "'\\''") + "'"


def _containers() -> list[dict]:
    data = _read_json(CONFIG_FILE, [])
    return data if isinstance(data, list) else []


def _save_containers(items: list[dict]) -> None:
    _write_json(CONFIG_FILE, items)


def _lsblk() -> list[dict]:
    code, text = _run(["lsblk", "-J", "-o",
                       "NAME,PATH,TYPE,FSTYPE,SIZE,MOUNTPOINTS,LABEL,MODEL"], timeout=20)
    if code != 0:
        return []
    try:
        data = json.loads(text)
    except ValueError:
        return []
    result = []

    def walk(nodes):
        for item in nodes or []:
            if not isinstance(item, dict):
                continue
            if item.get("type") in ("disk", "part", "crypt", "loop"):
                mounts = item.get("mountpoints") or []
                if isinstance(mounts, str):
                    mounts = [mounts]
                result.append({
                    "name": item.get("name") or "",
                    "path": item.get("path") or "",
                    "type": item.get("type") or "",
                    "fstype": item.get("fstype") or "",
                    "size": item.get("size") or "",
                    "mounts": [m for m in mounts if m],
                    "label": (item.get("label") or "").strip(),
                    "model": (item.get("model") or "").strip(),
                })
            walk(item.get("children"))

    walk(data.get("blockdevices"))
    return result


def _root_source() -> str:
    code, text = _run(["findmnt", "-n", "-o", "SOURCE", "/"], timeout=10)
    return text.strip() if code == 0 else ""


def _mounts_for(mapper: str) -> list[str]:
    return [item["path"] for item in _lsblk()
            if item["type"] == "crypt" and item["name"] == mapper]


def _is_mounted(path: str) -> bool:
    return any(path in item["mounts"] for item in _lsblk()) or (
        path and any(path in m for m in _mounts_for(path.rsplit("/", 1)[-1])))


def _find_mount(mapper: str) -> str:
    target = "/dev/mapper/" + mapper
    for item in _lsblk():
        if item["path"] == target or item["name"] == mapper:
            if item["mounts"]:
                return item["mounts"][0]
    return ""


def _key_file(password: str) -> Path:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    fd, path = tempfile.mkstemp(prefix="key-", dir=str(DATA_DIR))
    os.close(fd)
    key = Path(path)
    key.write_text(str(password), encoding="utf-8")
    os.chmod(key, 0o600)
    return key


def _pkexec(argv, timeout=600):
    if os.geteuid() == 0:
        return _run(argv, timeout=timeout)
    return _run(["pkexec"] + argv, timeout=timeout)


def status() -> dict:
    devices = []
    root = _root_source()
    for item in _lsblk():
        if item["type"] == "crypt":
            devices.append({**item, "role": "mapper", "open": True,
                            "mount": _find_mount(item["name"])})
        elif item["fstype"] == "crypto_LUKS":
            devices.append({**item, "role": "luks", "open": False, "mount": ""})
    containers = _containers()
    for container in containers:
        path = str(container.get("path") or "")
        mapper = str(container.get("mapper") or "")
        container["exists"] = bool(path and os.path.isfile(path))
        container["open"] = bool(mapper and _find_mount(mapper) or (
            mapper and any(x["name"] == mapper for x in _lsblk())))
        container["mount"] = _find_mount(mapper) if mapper else ""
    return {
        "ok": True,
        "installed": bool(_which("cryptsetup")),
        "tools": {
            "cryptsetup": _which("cryptsetup"),
            "udisksctl": _which("udisksctl"),
            "systemd_cryptenroll": _which("systemd-cryptenroll"),
            "fido2_token": _which("fido2-token"),
        },
        "fido2": bool(_which("systemd-cryptenroll")),
        "root_source": root,
        "root_encrypted": root.startswith("/dev/mapper/"),
        "tpm": os.path.exists("/dev/tpm0") or os.path.exists("/dev/tpmrm0"),
        "devices": devices,
        "containers": containers,
        "can_create": bool(_which("cryptsetup") and _which("mkfs.ext4")),
    }


def open_volume(path: str, password: str, mapper: str = "") -> dict:
    if not _which("cryptsetup"):
        return {"ok": False, "error": "cryptsetup не установлен"}
    raw = str(path or "").strip()
    if not raw or not os.path.exists(raw):
        return {"ok": False, "error": "устройство не найдено"}
    mapper = re.sub(r"[^A-Za-z0-9_.-]+", "-", mapper or (MAPPER_PREFIX + time.strftime("%H%M%S")))
    if not mapper.startswith(MAPPER_PREFIX):
        mapper = MAPPER_PREFIX + mapper
    key = _key_file(password)
    try:
        code, output = _pkexec(["cryptsetup", "open", "--key-file", str(key), raw, mapper])
    finally:
        try:
            key.unlink()
        except OSError:
            pass
    if code != 0:
        return {"ok": False, "error": output[-1000:] or "не удалось открыть том"}
    code, output = _run(["udisksctl", "mount", "-b", "/dev/mapper/" + mapper], timeout=60)
    if code != 0:
        return {"ok": False, "error": output[-1000:] or "том открыт, но не смонтирован",
                "mapper": mapper}
    return {"ok": True, "mapper": mapper, "mount": _find_mount(mapper),
            "mount_output": output[-500:]}


def close_volume(mapper: str) -> dict:
    name = str(mapper or "").replace("/dev/mapper/", "").strip()
    if not name:
        return {"ok": False, "error": "не указан том"}
    mount = _find_mount(name)
    if mount:
        _run(["udisksctl", "unmount", "-b", "/dev/mapper/" + name], timeout=60)
    code, output = _pkexec(["cryptsetup", "close", name])
    if code != 0:
        return {"ok": False, "error": output[-1000:] or "не удалось закрыть том"}
    return {"ok": True, "mapper": name}


def mount_volume(mapper: str) -> dict:
    name = str(mapper or "").replace("/dev/mapper/", "").strip()
    if not name:
        return {"ok": False, "error": "не указан том"}
    code, output = _run(["udisksctl", "mount", "-b", "/dev/mapper/" + name], timeout=60)
    if code != 0:
        return {"ok": False, "error": output[-1000:] or "не удалось смонтировать"}
    return {"ok": True, "mapper": name, "mount": _find_mount(name), "output": output[-500:]}


def _luks_device(path: str) -> tuple[Path | None, str]:
    raw = os.path.realpath(os.path.expanduser(str(path or "")))
    if not raw or not os.path.exists(raw):
        return None, "устройство не найдено"
    try:
        if not Path(raw).is_block_device():
            return None, "это не блочное устройство"
    except OSError as exc:
        return None, str(exc)
    return Path(raw), ""


def backup_header(path: str, target: str = "") -> dict:
    device, error = _luks_device(path)
    if device is None:
        return {"ok": False, "error": error}
    if not _which("cryptsetup"):
        return {"ok": False, "error": "cryptsetup не установлен"}
    if not str(target or "").strip():
        documents = Path.home() / "Documents"
        documents.mkdir(parents=True, exist_ok=True)
        target = str(documents / ("luks-header-%s-%s.img" % (
            device.name, time.strftime("%Y%m%d-%H%M%S"))))
    destination = Path(str(target)).expanduser()
    if destination.is_dir():
        destination = destination / ("luks-header-%s.img" % time.strftime("%Y%m%d-%H%M%S"))
    fd, temporary_name = tempfile.mkstemp(prefix="infinityos-luks-header-", suffix=".img")
    os.close(fd)
    temporary = Path(temporary_name)
    try:
        try:
            temporary.unlink()
        except OSError:
            pass
        code, output = _pkexec(["cryptsetup", "luksHeaderBackup", str(device),
                                "--header-backup-file", str(temporary)], timeout=300)
        if code != 0:
            return {"ok": False, "error": output[-1200:] or "cryptsetup failed"}
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(temporary, destination)
        os.chmod(destination, 0o600)
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    finally:
        try:
            temporary.unlink(missing_ok=True)
        except OSError:
            pass
    return {"ok": True, "path": str(destination), "bytes": destination.stat().st_size}


def change_key(path: str, old: str, new: str) -> dict:
    device, error = _luks_device(path)
    if device is None:
        return {"ok": False, "error": error}
    if not str(old or "") or not str(new or ""):
        return {"ok": False, "error": "нужны текущий и новый пароль"}
    old_key = _key_file(str(old))
    new_key = _key_file(str(new))
    try:
        code, output = _pkexec(["cryptsetup", "luksChangeKey", str(device),
                                str(new_key), "--key-file", str(old_key)], timeout=300)
    finally:
        for key in (old_key, new_key):
            try:
                key.unlink(missing_ok=True)
            except OSError:
                pass
    return {"ok": code == 0, "output": output[-1200:],
            "error": "" if code == 0 else (output[-1200:] or "cryptsetup failed")}


def add_key(path: str, existing: str, new: str) -> dict:
    device, error = _luks_device(path)
    if device is None:
        return {"ok": False, "error": error}
    if not str(existing or "") or not str(new or ""):
        return {"ok": False, "error": "нужны текущий и новый пароль"}
    old_key = _key_file(str(existing))
    new_key = _key_file(str(new))
    try:
        code, output = _pkexec(["cryptsetup", "luksAddKey", str(device),
                                str(new_key), "--key-file", str(old_key)], timeout=300)
    finally:
        for key in (old_key, new_key):
            try:
                key.unlink(missing_ok=True)
            except OSError:
                pass
    return {"ok": code == 0, "output": output[-1200:],
            "error": "" if code == 0 else (output[-1200:] or "cryptsetup failed")}


def enroll_tpm(path: str, password: str) -> dict:
    device, error = _luks_device(path)
    if device is None:
        return {"ok": False, "error": error}
    binary = _which("systemd-cryptenroll")
    if not binary:
        return {"ok": False, "error": "systemd-cryptenroll не установлен"}
    key = _key_file(str(password or ""))
    try:
        code, output = _pkexec([binary, "--tpm2-device=auto", "--tpm2-pcrs=0+7",
                                "--unlock-key-file", str(key), str(device)], timeout=300)
    finally:
        try:
            key.unlink(missing_ok=True)
        except OSError:
            pass
    return {"ok": code == 0, "output": output[-1200:],
            "error": "" if code == 0 else (output[-1200:] or "TPM enrollment failed")}


def wipe_tpm(path: str, password: str) -> dict:
    device, error = _luks_device(path)
    if device is None:
        return {"ok": False, "error": error}
    binary = _which("systemd-cryptenroll")
    if not binary:
        return {"ok": False, "error": "systemd-cryptenroll не установлен"}
    key = _key_file(str(password or ""))
    try:
        code, output = _pkexec([binary, "--wipe-slot=tpm2",
                                "--unlock-key-file", str(key), str(device)], timeout=300)
    finally:
        try:
            key.unlink(missing_ok=True)
        except OSError:
            pass
    return {"ok": code == 0, "output": output[-1200:],
            "error": "" if code == 0 else (output[-1200:] or "TPM wipe failed")}


def _crypt_env(argv):
    return ["env", "LC_ALL=C", "LANG=C"] + list(argv)


def _parse_luks_text(text):
    version = 2 if re.search(r"Version:\s*2\b", text) else 1
    keyslots = []
    tokens = []
    for match in re.finditer(r"Key Slot (\d+): ENABLED", text):
        keyslots.append({"id": match.group(1), "type": "luks1",
                         "key_size": None, "pbkdf": "pbkdf2", "hash": ""})
    section = ""
    for line in text.splitlines():
        stripped = line.strip()
        header = re.match(r"^(Keyslots|Tokens|Digests|Segments):\s*$", stripped)
        if header:
            section = header.group(1).lower()
            continue
        if stripped == "":
            continue
        if not line.startswith((" ", "\t")):
            section = ""
            continue
        item = re.match(r"^(\d+):\s*(\S+)", stripped)
        if not item:
            continue
        ident, kind = item.group(1), item.group(2)
        if section == "keyslots":
            block = text.split(line, 1)[1][:600]
            key_size = re.search(r"Key:\s*(\d+)\s*bits", block)
            pbkdf = re.search(r"PBKDF:\s*(\S+)", block)
            keyslots.append({
                "id": ident,
                "type": kind,
                "key_size": int(key_size.group(1)) if key_size else None,
                "pbkdf": pbkdf.group(1) if pbkdf else "",
                "hash": "",
            })
        elif section == "tokens":
            block = text.split(line, 1)[1][:400]
            slots = re.findall(r"Keyslot:\s*(\d+)", block)
            tokens.append({"id": ident, "type": kind, "keyslots": slots})
    return {"ok": True, "version": version, "cipher": "",
            "keyslots": keyslots, "tokens": tokens}


def _luks_dump(path):
    device, error = _luks_device(path)
    if device is None:
        return {"ok": False, "error": error}
    binary = _which("cryptsetup")
    if not binary:
        return {"ok": False, "error": "cryptsetup не установлен"}
    code, output = _pkexec(_crypt_env([
        binary, "luksDump", "--dump-json-metadata", str(device)]), timeout=60)
    if code == 0:
        start = output.find("{")
        if start >= 0:
            try:
                data = json.loads(output[start:])
            except ValueError:
                data = None
            if isinstance(data, dict):
                keyslots = []
                for ident, info in (data.get("keyslots") or {}).items():
                    if not isinstance(info, dict):
                        continue
                    af = info.get("af") if isinstance(info.get("af"), dict) else {}
                    keyslots.append({
                        "id": str(ident),
                        "type": str(info.get("type") or "luks2"),
                        "key_size": info.get("key_size"),
                        "pbkdf": str(af.get("pbkdf") or ""),
                        "hash": str(af.get("hash") or ""),
                    })
                tokens = []
                for ident, info in (data.get("tokens") or {}).items():
                    if not isinstance(info, dict):
                        continue
                    tokens.append({
                        "id": str(ident),
                        "type": str(info.get("type") or ""),
                        "keyslots": [str(x) for x in (info.get("keyslots") or [])],
                    })
                cipher = ""
                segments = data.get("segments")
                if isinstance(segments, dict):
                    for segment in segments.values():
                        if isinstance(segment, dict) and segment.get("encryption"):
                            cipher = str(segment["encryption"])
                            break
                return {"ok": True, "version": int(data.get("version") or 2),
                        "cipher": cipher, "keyslots": keyslots, "tokens": tokens}
    code, output = _pkexec(_crypt_env([binary, "luksDump", str(device)]), timeout=60)
    if code != 0:
        return {"ok": False, "error": (output[-1000:] or "cryptsetup luksDump failed")}
    return _parse_luks_text(output)


def inventory(path):
    info = _luks_dump(path)
    if not info.get("ok"):
        return info
    info["fido2"] = any(str(token.get("type") or "").startswith("systemd-fido2")
                        for token in info.get("tokens") or [])
    info["tpm2"] = any(str(token.get("type") or "").startswith("systemd-tpm2")
                       for token in info.get("tokens") or [])
    info["fido2_available"] = bool(_which("systemd-cryptenroll"))
    return info


def _require_luks2(path):
    info = _luks_dump(path)
    if not info.get("ok"):
        return info
    if int(info.get("version") or 1) != 2:
        return {"ok": False, "error": "нужен LUKS2: сначала сконвертируйте заголовок",
                "version": info.get("version")}
    return info


def _device_in_use(device):
    code, text = _run(["lsblk", "-n", "-o", "TYPE,MOUNTPOINTS", str(device)],
                      timeout=15)
    if code != 0:
        return False
    for line in text.splitlines():
        fields = line.split(None, 1)
        if not fields:
            continue
        if fields[0] == "crypt":
            return True
        if len(fields) > 1 and "/" in fields[1]:
            return True
    return False


def enroll_fido2(path, password):
    device, error = _luks_device(path)
    if device is None:
        return {"ok": False, "error": error}
    info = _require_luks2(str(device))
    if not info.get("ok"):
        return info
    binary = _which("systemd-cryptenroll")
    if not binary:
        return {"ok": False, "error": "systemd-cryptenroll не установлен"}
    key = _key_file(str(password or ""))
    try:
        code, output = _pkexec([
            binary, "--fido2-device=auto",
            "--fido2-with-client-pin=no",
            "--fido2-with-user-presence=yes",
            "--fido2-with-user-verification=no",
            "--unlock-key-file", str(key), str(device),
        ], timeout=300)
    finally:
        try:
            key.unlink(missing_ok=True)
        except OSError:
            pass
    return {"ok": code == 0, "output": output[-1600:],
            "error": "" if code == 0 else (
                output[-1600:] or "не удалось записать FIDO2-токен")}


def wipe_fido2(path, password):
    device, error = _luks_device(path)
    if device is None:
        return {"ok": False, "error": error}
    info = _require_luks2(str(device))
    if not info.get("ok"):
        return info
    binary = _which("systemd-cryptenroll")
    if not binary:
        return {"ok": False, "error": "systemd-cryptenroll не установлен"}
    key = _key_file(str(password or ""))
    try:
        code, output = _pkexec([binary, "--wipe-slot=fido2",
                                "--unlock-key-file", str(key), str(device)],
                               timeout=120)
    finally:
        try:
            key.unlink(missing_ok=True)
        except OSError:
            pass
    return {"ok": code == 0, "output": output[-1200:],
            "error": "" if code == 0 else (output[-1200:] or "FIDO2 не удалён")}


def remove_slot(path, password, slot):
    device, error = _luks_device(path)
    if device is None:
        return {"ok": False, "error": error}
    info = _require_luks2(str(device))
    if not info.get("ok"):
        return info
    try:
        ident = int(slot)
    except (TypeError, ValueError):
        return {"ok": False, "error": "неверный номер слота"}
    slots = [int(item["id"]) for item in info.get("keyslots") or []
             if str(item.get("id", "")).isdigit()]
    if ident not in slots and not any(
            str(ident) in (token.get("keyslots") or []) for token in info.get("tokens") or []):
        return {"ok": False, "error": "слот не найден"}
    if len(slots) <= 1 and ident in slots:
        return {"ok": False, "error": "нельзя удалить последний ключ доступа"}
    key = _key_file(str(password or ""))
    try:
        binary = _which("systemd-cryptenroll")
        if binary:
            code, output = _pkexec([binary, "--wipe-slot=%d" % ident,
                                    "--unlock-key-file", str(key), str(device)],
                                   timeout=120)
        else:
            code, output = _pkexec(_crypt_env([
                "cryptsetup", "luksKillSlot", "--batch-mode",
                "--key-file", str(key), str(device), str(ident)]), timeout=120)
    finally:
        try:
            key.unlink(missing_ok=True)
        except OSError:
            pass
    return {"ok": code == 0, "output": output[-1200:],
            "error": "" if code == 0 else (output[-1200:] or "слот не удалён")}


def convert_luks2(path):
    device, error = _luks_device(path)
    if device is None:
        return {"ok": False, "error": error}
    info = _luks_dump(str(device))
    if not info.get("ok"):
        return info
    if int(info.get("version") or 1) == 2:
        return {"ok": True, "version": 2, "output": "заголовок уже LUKS2"}
    if _device_in_use(str(device)):
        return {"ok": False, "error": "устройство используется: отмонтируйте и закройте LUKS"}
    code, output = _pkexec(_crypt_env([
        "cryptsetup", "convert", "--type", "luks2", "--batch-mode", str(device)]),
        timeout=300)
    return {"ok": code == 0, "version": 2, "output": output[-1600:],
            "error": "" if code == 0 else (output[-1600:] or "конвертация не удалась")}


def _job_update(**fields):
    with REENCRYPT_LOCK:
        REENCRYPT.update(fields)
        return dict(REENCRYPT)


def reencrypt_status():
    with REENCRYPT_LOCK:
        return dict(REENCRYPT)


def _reencrypt_worker(device, key, slot):
    global _REENCRYPT_PROCESS
    binary = _which("cryptsetup")
    argv = [binary, "reencrypt", "--batch-mode", "--key-file", str(key),
            "--progress-json", "--progress-frequency", "2"]
    if slot:
        argv += ["--key-slot", str(slot)]
    argv.append(str(device))
    if os.geteuid() != 0:
        argv = ["pkexec"] + _crypt_env(argv)
    else:
        argv = _crypt_env(argv)
    lines = []
    code = 127
    try:
        process = subprocess.Popen(argv, stdout=subprocess.PIPE,
                                   stderr=subprocess.STDOUT, text=True,
                                   bufsize=1, errors="replace")
        _REENCRYPT_PROCESS = process
        for line in process.stdout or []:
            line = line.strip()
            if not line:
                continue
            lines.append(line)
            lines = lines[-80:]
            if line.startswith("{"):
                try:
                    progress = json.loads(line)
                except ValueError:
                    progress = None
                if isinstance(progress, dict):
                    total = float(progress.get("device_size") or 0)
                    done = float(progress.get("device_bytes") or 0)
                    percent = int(done * 100 / total) if total > 0 else 0
                    _job_update(percent=max(0, min(99, percent)),
                                phase="перешифрование")
                    continue
            _job_update(output="\n".join(lines)[-4000:])
        code = process.wait()
    except (OSError, subprocess.SubprocessError) as exc:
        lines.append(str(exc))
    finally:
        _REENCRYPT_PROCESS = None
        try:
            key.unlink(missing_ok=True)
        except OSError:
            pass
    if code == 0:
        _job_update(active=False, percent=100, phase="готово",
                    finished=time.time(), output="\n".join(lines)[-4000:],
                    error="")
    else:
        _job_update(active=False, phase="ошибка", finished=time.time(),
                    output="\n".join(lines)[-4000:],
                    error=("reencrypt завершился с кодом %d" % code))


def reencrypt_start(path, password, slot=0):
    device, error = _luks_device(path)
    if device is None:
        return {"ok": False, "error": error}
    info = _require_luks2(str(device))
    if not info.get("ok"):
        return info
    if _device_in_use(str(device)):
        return {"ok": False, "error": "устройство используется: нужен offline-режим"}
    with REENCRYPT_LOCK:
        if REENCRYPT["active"]:
            return {"ok": False, "error": "перешифрование уже выполняется"}
    try:
        ident = int(slot or 0)
    except (TypeError, ValueError):
        return {"ok": False, "error": "неверный номер слота"}
    key = _key_file(str(password or ""))
    _job_update(active=True, phase="запуск", percent=0, output="",
                error="", started=time.time(), finished=0.0,
                device=str(device))
    thread = threading.Thread(target=_reencrypt_worker,
                              args=(str(device), key, ident), daemon=True)
    thread.start()
    return {"ok": True, "started": True, "device": str(device)}


def reencrypt_cancel():
    with REENCRYPT_LOCK:
        process = _REENCRYPT_PROCESS
        if not REENCRYPT["active"] or process is None:
            return {"ok": False, "error": "перешифрование не выполняется"}
        REENCRYPT["phase"] = "остановка"
    try:
        process.terminate()
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": True}


def create_container(path: str, size_gb: int, password: str,
                     filesystem: str = "ext4") -> dict:
    if not _which("cryptsetup"):
        return {"ok": False, "error": "cryptsetup не установлен"}
    raw_target = Path(os.path.expanduser(str(path or "")))
    if raw_target.is_symlink():
        return {"ok": False, "error": "символические ссылки запрещены"}
    target = raw_target.resolve()
    if target.exists():
        return {"ok": False, "error": "файл уже существует"}
    try:
        size_gb = max(1, min(1024, int(size_gb)))
    except (TypeError, ValueError):
        return {"ok": False, "error": "некорректный размер"}
    if filesystem not in ("ext4", "btrfs", "xfs"):
        filesystem = "ext4"
    if not target.parent.is_dir():
        return {"ok": False, "error": "каталог не существует"}
    try:
        if target.parent.stat().st_uid != os.getuid():
            return {"ok": False, "error": "каталог должен принадлежать текущему пользователю"}
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    key = _key_file(password)
    mapper = MAPPER_PREFIX + "%.0f" % (time.time() * 1000)
    uid, gid = os.getuid(), os.getgid()
    script = (
        "set -e\n"
        "truncate -s %dG %s\n"
        "chown %d:%d %s\n"
        "trap 'cryptsetup close %s 2>/dev/null || true' EXIT\n"
        "cryptsetup luksFormat --type luks2 --batch-mode --key-file %s %s\n"
        "cryptsetup open --key-file %s %s %s\n"
        "mkfs.%s -L InfinityVault /dev/mapper/%s\n"
        "cryptsetup close %s\n"
        "trap - EXIT\n"
    ) % (size_gb, _quote(str(target)), uid, gid, _quote(str(target)),
         mapper, _quote(str(key)), _quote(str(target)),
         _quote(str(key)), _quote(str(target)), mapper, filesystem, mapper, mapper)
    try:
        code, output = _pkexec(["sh", "-c", script], timeout=900)
    finally:
        try:
            key.unlink()
        except OSError:
            pass
    if code != 0:
        return {"ok": False, "error": output[-1200:] or "не удалось создать контейнер"}
    items = _containers()
    entry = {
        "id": mapper,
        "path": str(target),
        "mapper": mapper,
        "size_gb": size_gb,
        "filesystem": filesystem,
        "created": time.time(),
    }
    items.append(entry)
    _save_containers(items)
    return {"ok": True, "container": entry, "output": output[-1000:]}


def delete_container(container_id: str) -> dict:
    items = _containers()
    entry = next((x for x in items if x.get("id") == container_id), None)
    if not entry:
        return {"ok": False, "error": "контейнер не найден"}
    mapper = str(entry.get("mapper") or "")
    if mapper and os.path.exists("/dev/mapper/" + mapper):
        closed = close_volume(mapper)
        if not closed.get("ok"):
            return {"ok": False, "error": closed.get("error") or "том занят; удаление отменено"}
    try:
        os.remove(str(entry.get("path") or ""))
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    _save_containers([x for x in items if x.get("id") != container_id])
    return {"ok": True}
