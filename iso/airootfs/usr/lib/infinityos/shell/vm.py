"""Virtual machine manager for the InfinityOS Service Center.

QEMU/KVM is the universal backend (Windows/Linux/BSD, UEFI/TPM, ISO installs).
systemd-vmspawn handles existing Linux disk images.  Firecracker provides very
lightweight Linux microVMs.  VM definitions live in the user's config; QEMU and
Firecracker run as the desktop user with KVM.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import signal
import subprocess
import time
from pathlib import Path

from . import core

VM_DIR = Path(os.path.expanduser("~/VMs"))
CONFIG_FILE = core.CONFIG_DIR / "vms.json"
LOG_DIR = core.DATA_DIR / "vm-logs"
NAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.-]{0,48}$")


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


def _vms():
    items = _read_json(CONFIG_FILE, [])
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def _save_vms(items):
    _write_json(CONFIG_FILE, items)


def _find(name):
    for item in _vms():
        if item.get("name") == name:
            return item
    return None


def _pid_alive(pid):
    try:
        pid = int(pid)
    except (TypeError, ValueError):
        return False
    if pid <= 0:
        return False
    try:
        os.kill(pid, 0)
        return True
    except OSError:
        return False


def _log_path(name):
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    return LOG_DIR / (name + ".log")


def _append_log(name, text):
    try:
        with open(_log_path(name), "a", encoding="utf-8") as handle:
            handle.write(text.rstrip() + "\n")
    except OSError:
        pass


def _read_log(name, limit=200):
    try:
        lines = _log_path(name).read_text(encoding="utf-8", errors="replace").splitlines()
        return lines[-max(1, int(limit)):]
    except OSError:
        return []


def _tool(name):
    found = shutil.which(name)
    if found:
        return found
    for base in ("/usr/sbin", "/usr/bin", "/usr/local/sbin", "/usr/local/bin"):
        path = os.path.join(base, name)
        if os.path.exists(path):
            return path
    return ""


def _kvm():
    return os.path.exists("/dev/kvm") and os.access("/dev/kvm", os.R_OK | os.W_OK)


def _validate_name(name):
    value = str(name or "").strip()
    if not NAME_RE.match(value):
        return None, "имя: 1–48 символов, буквы/цифры/._-"
    return value, ""


def _validate_path(value, must_exist=True):
    path = os.path.abspath(os.path.expanduser(str(value or "")))
    if must_exist and not os.path.isfile(path):
        return None, "файл не найден: %s" % path
    return path, ""


def _validate_dir(value):
    path = os.path.realpath(os.path.abspath(os.path.expanduser(str(value or ""))))
    if not os.path.isdir(path):
        return None, "каталог не найден: %s" % path
    if "," in path:
        return None, "путь с запятой нельзя передать в QEMU 9p"
    if path in ("/", "/proc", "/sys", "/dev", "/run", "/boot", "/etc"):
        return None, "этот каталог нельзя отдавать виртуальной машине"
    return path, ""


def _validate_shares(shares):
    if shares is None:
        return [], ""
    if not isinstance(shares, list):
        return None, "общие папки должны быть списком"
    clean = []
    tags = set()
    for row in shares[:16]:
        if not isinstance(row, dict):
            continue
        path, error = _validate_dir(row.get("path"))
        if error:
            return None, error
        tag = str(row.get("tag") or Path(path).name or "share").strip()
        tag = re.sub(r"[^A-Za-z0-9_.-]+", "-", tag)[:32] or "share"
        base = tag
        suffix = 2
        while tag in tags:
            tag = "%s-%d" % (base, suffix)
            suffix += 1
        tags.add(tag)
        clean.append({"path": path, "tag": tag,
                      "readonly": row.get("readonly") is not False})
    return clean, ""


def status():
    items = []
    for item in _vms():
        pid = int(item.get("pid") or 0)
        running = _pid_alive(pid)
        items.append({
            "name": item.get("name"),
            "type": item.get("type"),
            "running": running,
            "pid": pid if running else 0,
            "iso": item.get("iso") or "",
            "image": item.get("image") or "",
            "kernel": item.get("kernel") or "",
            "rootfs": item.get("rootfs") or "",
            "disk": item.get("disk") or "",
            "ram_mb": int(item.get("ram_mb") or 2048),
            "cpus": int(item.get("cpus") or 2),
            "uefi": item.get("uefi") is True,
            "tpm": item.get("tpm") is True,
            "display": item.get("display") or "gtk",
            "shared_folders": item.get("shared_folders") if isinstance(item.get("shared_folders"), list) else [],
            "created": float(item.get("created") or 0),
            "port_forwards": item.get("port_forwards") if isinstance(item.get("port_forwards"), list) else [],
        })
    return {
        "ok": True,
        "vms": items,
        "kvm": _kvm(),
        "tools": {
            "qemu": bool(_tool("qemu-system-x86_64")),
            "qemu-img": bool(_tool("qemu-img")),
            "firecracker": bool(_tool("firecracker")),
            "systemd-vmspawn": bool(_tool("systemd-vmspawn")),
            "swtpm": bool(_tool("swtpm")),
            "ovmf": os.path.isdir("/usr/share/edk2"),
        },
    }


def create_qemu(name, iso, disk_gb, ram_mb, cpus, uefi=True, tpm=False, display="gtk"):
    name, error = _validate_name(name)
    if error:
        return {"ok": False, "error": error}
    if _find(name):
        return {"ok": False, "error": "ВМ с таким именем уже есть"}
    iso_path = ""
    if str(iso or "").strip():
        iso_path, error = _validate_path(iso, True)
        if error:
            return {"ok": False, "error": error}
    if not _tool("qemu-system-x86_64"):
        return {"ok": False, "error": "qemu-system-x86 не установлен"}
    try:
        ram = max(512, min(65536, int(ram_mb)))
        cpu_count = max(1, min(32, int(cpus)))
        disk_size = max(0, min(4096, int(disk_gb)))
    except (TypeError, ValueError):
        return {"ok": False, "error": "некорректные параметры"}
    directory = VM_DIR / name
    directory.mkdir(parents=True, exist_ok=True)
    disk_path = directory / "disk.qcow2"
    if not disk_path.exists() and disk_size > 0:
        result = subprocess.run(
            [_tool("qemu-img"), "create", "-f", "qcow2", str(disk_path),
             "%dG" % disk_size],
            capture_output=True, text=True, errors="replace", timeout=120,
        )
        if result.returncode != 0:
            return {"ok": False, "error": (result.stderr or result.stdout or "qemu-img").strip()}
    item = {
        "name": name, "type": "qemu", "dir": str(directory),
        "disk": str(disk_path) if disk_path.exists() else "",
        "iso": iso_path, "ram_mb": ram, "cpus": cpu_count,
        "uefi": bool(uefi), "tpm": bool(tpm), "display": display or "gtk",
        "shared_folders": [],
        "created": time.time(), "pid": 0,
    }
    items = _vms()
    items.append(item)
    _save_vms(items)
    return {"ok": True, "vm": item}


def create_systemd(name, image, ram_mb, cpus):
    name, error = _validate_name(name)
    if error:
        return {"ok": False, "error": error}
    if _find(name):
        return {"ok": False, "error": "ВМ с таким именем уже есть"}
    image, error = _validate_path(image, True)
    if error:
        return {"ok": False, "error": error}
    if not _tool("systemd-vmspawn"):
        return {"ok": False, "error": "systemd-vmspawn не найден"}
    item = {
        "name": name, "type": "systemd", "image": image,
        "ram_mb": max(512, min(65536, int(ram_mb))),
        "cpus": max(1, min(32, int(cpus))),
        "created": time.time(), "pid": 0,
    }
    items = _vms()
    items.append(item)
    _save_vms(items)
    return {"ok": True, "vm": item}


def create_firecracker(name, kernel, rootfs, ram_mb, cpus):
    name, error = _validate_name(name)
    if error:
        return {"ok": False, "error": error}
    if _find(name):
        return {"ok": False, "error": "ВМ с таким именем уже есть"}
    kernel, error = _validate_path(kernel, True)
    if error:
        return {"ok": False, "error": error}
    rootfs, error = _validate_path(rootfs, True)
    if error:
        return {"ok": False, "error": error}
    if not _tool("firecracker"):
        return {"ok": False, "error": "firecracker не установлен"}
    directory = VM_DIR / name
    directory.mkdir(parents=True, exist_ok=True)
    item = {
        "name": name, "type": "firecracker", "dir": str(directory),
        "kernel": kernel, "rootfs": rootfs,
        "ram_mb": max(128, min(65536, int(ram_mb))),
        "cpus": max(1, min(32, int(cpus))),
        "created": time.time(), "pid": 0,
    }
    items = _vms()
    items.append(item)
    _save_vms(items)
    return {"ok": True, "vm": item}


def _popen(name, argv, cwd=None):
    log = _log_path(name)
    try:
        handle = open(log, "ab")
        proc = subprocess.Popen(
            argv, cwd=cwd, stdout=handle, stderr=subprocess.STDOUT,
            stdin=subprocess.DEVNULL, start_new_session=True,
        )
    except OSError as exc:
        return None, str(exc)
    return proc, ""


def _save_pid(name, pid):
    items = _vms()
    for item in items:
        if item.get("name") == name:
            item["pid"] = pid
            break
    _save_vms(items)


def _qemu_args(item):
    qemu = _tool("qemu-system-x86_64")
    args = [
        qemu, "-name", item["name"], "-m", str(item.get("ram_mb") or 2048),
        "-smp", str(item.get("cpus") or 2),
        "-rtc", "base=localtime",
    ]
    if _kvm():
        args += ["-enable-kvm", "-cpu", "host"]
    else:
        args += ["-accel", "tcg"]
    disk = item.get("disk") or ""
    if disk:
        # IDE + std VGA + e1000 keep the Windows installer usable without
        # virtio guest drivers. Linux guests support the same devices.
        args += ["-drive", "file=%s,if=ide,format=qcow2" % disk]
    iso = item.get("iso") or ""
    if iso:
        args += ["-cdrom", iso, "-boot", "d"]
    if item.get("uefi"):
        code = "/usr/share/edk2/x64/OVMF_CODE.4m.fd"
        template = "/usr/share/edk2/x64/OVMF_VARS.4m.fd"
        if os.path.isfile(code) and os.path.isfile(template):
            vars_path = os.path.join(item.get("dir") or str(VM_DIR / item["name"]),
                                     "OVMF_VARS.fd")
            if not os.path.isfile(vars_path):
                shutil.copy2(template, vars_path)
            args += [
                "-drive", "if=pflash,format=raw,readonly=on,file=" + code,
                "-drive", "if=pflash,format=raw,file=" + vars_path,
            ]
    if item.get("tpm") and _tool("swtpm"):
        state = os.path.join(item.get("dir") or str(VM_DIR / item["name"]), "tpm")
        os.makedirs(state, exist_ok=True)
        socket = os.path.join(state, "swtpm.sock")
        subprocess.Popen(
            [_tool("swtpm"), "socket", "--tpm2", "--tpmstate",
             "dir=" + state, "--ctrl", "type=unixio,path=" + socket, "--daemon"],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        time.sleep(0.4)
        args += [
            "-chardev", "socket,id=chrtpm,path=" + socket,
            "-tpmdev", "emulator,id=tpm0,chardev=chrtpm",
            "-device", "tpm-tis,tpmdev=tpm0",
        ]
    display = item.get("display") or "gtk"
    if display == "none":
        args += ["-display", "none", "-serial", "file:" + str(_log_path(item["name"]))]
    else:
        args += ["-display", display, "-vga", "std", "-device", "usb-tablet"]
    shares = item.get("shared_folders")
    if isinstance(shares, list):
        for share in shares[:16]:
            if not isinstance(share, dict):
                continue
            path = str(share.get("path") or "")
            tag = str(share.get("tag") or "")
            if not path or not tag or "," in path or "," in tag:
                continue
            opts = ["local", "path=" + path, "mount_tag=" + tag,
                    "security_model=none"]
            if share.get("readonly") is not False:
                opts.append("readonly=on")
            args += ["-virtfs", ",".join(opts)]
    netdev = "user,id=n0"
    forwards = item.get("port_forwards")
    if isinstance(forwards, list):
        for row in forwards[:16]:
            if not isinstance(row, dict):
                continue
            try:
                host = int(row.get("host") or 0)
                guest = int(row.get("guest") or 0)
            except (TypeError, ValueError):
                continue
            protocol = str(row.get("protocol") or "tcp").lower()
            if protocol not in ("tcp", "udp"):
                protocol = "tcp"
            if 0 < host < 65536 and 0 < guest < 65536:
                netdev += ",hostfwd=%s::%d-:%d" % (protocol, host, guest)
    args += ["-netdev", netdev, "-device", "e1000,netdev=n0"]
    return args


def start(name):
    item = _find(str(name or ""))
    if item is None:
        return {"ok": False, "error": "ВМ не найдена"}
    if _pid_alive(item.get("pid")):
        return {"ok": True, "vm": status_item(item)}
    if item.get("type") == "qemu":
        proc, error = _popen(item["name"], _qemu_args(item))
    elif item.get("type") == "systemd":
        proc, error = _popen(item["name"], [
            _tool("systemd-vmspawn"), "--machine=" + item["name"],
            "--image=" + item["image"], "--image-format=raw",
            "--cpus=" + str(item.get("cpus") or 2),
            "--ram=" + str(item.get("ram_mb") or 2048) + "M",
            "--network-user-mode", "--no-ask-password",
        ])
    elif item.get("type") == "firecracker":
        directory = Path(item.get("dir") or (VM_DIR / item["name"]))
        directory.mkdir(parents=True, exist_ok=True)
        config_path = directory / "firecracker.json"
        config = {
            "boot-source": {
                "kernel_image_path": item["kernel"],
                "boot_args": "console=ttyS0 reboot=k panic=1 pci=off",
            },
            "drives": [{
                "drive_id": "rootfs", "path_on_host": item["rootfs"],
                "is_root_device": True, "is_read_only": False,
            }],
            "machine-config": {
                "vcpu_count": int(item.get("cpus") or 1),
                "mem_size_mib": int(item.get("ram_mb") or 512),
                "smt": False,
            },
            "logger": {"log_path": str(_log_path(item["name"])), "level": "Info"},
            "metrics": {"metrics_path": str(directory / "metrics.json")},
        }
        try:
            config_path.write_text(json.dumps(config, ensure_ascii=False, indent=2),
                                   encoding="utf-8")
        except OSError as exc:
            return {"ok": False, "error": str(exc)}
        proc, error = _popen(item["name"], [
            _tool("firecracker"), "--no-api", "--config-file", str(config_path),
        ])
    else:
        return {"ok": False, "error": "неизвестный тип ВМ"}
    if proc is None:
        return {"ok": False, "error": error}
    _save_pid(item["name"], proc.pid)
    time.sleep(0.8)
    if proc.poll() is not None and proc.returncode != 0:
        return {"ok": False, "error": "ВМ завершилась при запуске; смотрите журнал",
                "log": _read_log(item["name"])}
    item = _find(item["name"]) or item
    item["pid"] = proc.pid
    return {"ok": True, "vm": status_item(item),
            "kvm": _kvm(), "log": _read_log(item["name"])}


def status_item(item):
    pid = int(item.get("pid") or 0)
    return {
        "name": item.get("name"), "type": item.get("type"),
        "running": _pid_alive(pid), "pid": pid if _pid_alive(pid) else 0,
        "ram_mb": item.get("ram_mb"), "cpus": item.get("cpus"),
        "display": item.get("display") or "gtk",
        "iso": item.get("iso") or "",
        "uefi": bool(item.get("uefi")), "tpm": bool(item.get("tpm")),
        "shared_folders": item.get("shared_folders") or [],
        "port_forwards": item.get("port_forwards") or [],
    }


def stop(name):
    item = _find(str(name or ""))
    if item is None:
        return {"ok": False, "error": "ВМ не найдена"}
    pid = int(item.get("pid") or 0)
    if pid > 0 and _pid_alive(pid):
        try:
            os.killpg(pid, signal.SIGTERM)
        except OSError:
            try:
                os.kill(pid, signal.SIGTERM)
            except OSError:
                pass
        time.sleep(0.5)
        try:
            os.killpg(pid, signal.SIGKILL)
        except OSError:
            pass
    _save_pid(item["name"], 0)
    return {"ok": True}


def delete(name):
    item = _find(str(name or ""))
    if item is None:
        return {"ok": False, "error": "ВМ не найдена"}
    if _pid_alive(item.get("pid")):
        return {"ok": False, "error": "Сначала остановите ВМ"}
    items = [entry for entry in _vms() if entry.get("name") != name]
    _save_vms(items)
    directory = item.get("dir")
    if directory and os.path.isdir(directory):
        try:
            shutil.rmtree(directory)
        except OSError:
            pass
    return {"ok": True}


def logs(name, limit=200):
    if _find(name) is None:
        return {"ok": False, "error": "ВМ не найдена"}
    return {"ok": True, "lines": _read_log(name, limit)}


def set_forwards(name, forwards):
    item = _find(str(name or ""))
    if item is None:
        return {"ok": False, "error": "ВМ не найдена"}
    if not isinstance(forwards, list):
        return {"ok": False, "error": "некорректный список портов"}
    clean = []
    for row in forwards[:16]:
        if not isinstance(row, dict):
            continue
        try:
            host = int(row.get("host") or 0)
            guest = int(row.get("guest") or 0)
        except (TypeError, ValueError):
            continue
        protocol = str(row.get("protocol") or "tcp").lower()
        if protocol not in ("tcp", "udp"):
            protocol = "tcp"
        if 0 < host < 65536 and 0 < guest < 65536:
            clean.append({"host": host, "guest": guest, "protocol": protocol})
    item["port_forwards"] = clean
    _save_vms([entry for entry in _vms() if entry.get("name") != name] + [item])
    running = _pid_alive(item.get("pid"))
    return {"ok": True, "forwards": clean, "restart_required": running}


def update(name, fields):
    item = _find(str(name or ""))
    if item is None:
        return {"ok": False, "error": "ВМ не найдена"}
    if not isinstance(fields, dict):
        return {"ok": False, "error": "неверные параметры ВМ"}
    running = _pid_alive(item.get("pid"))
    hardware = False
    if "ram_mb" in fields:
        try:
            value = int(fields.get("ram_mb"))
        except (TypeError, ValueError):
            return {"ok": False, "error": "неверный объём RAM"}
        if not 512 <= value <= 65536:
            return {"ok": False, "error": "RAM: 512–65536 МБ"}
        if value != item.get("ram_mb"):
            item["ram_mb"] = value
            hardware = True
    if "cpus" in fields:
        try:
            value = int(fields.get("cpus"))
        except (TypeError, ValueError):
            return {"ok": False, "error": "неверное число CPU"}
        if not 1 <= value <= 32:
            return {"ok": False, "error": "CPU: 1–32"}
        if value != item.get("cpus"):
            item["cpus"] = value
            hardware = True
    if "iso" in fields:
        value = str(fields.get("iso") or "").strip()
        if value:
            path, error = _validate_path(value, True)
            if error:
                return {"ok": False, "error": error}
            value = path
        if value != item.get("iso"):
            item["iso"] = value
            hardware = True
    if "display" in fields:
        value = str(fields.get("display") or "gtk")
        if value not in ("gtk", "none"):
            return {"ok": False, "error": "дисплей: gtk или none"}
        if value != item.get("display"):
            item["display"] = value
            hardware = True
    for key in ("uefi", "tpm"):
        if key in fields:
            value = fields.get(key) is True
            if value != (item.get(key) is True):
                item[key] = value
                hardware = True
    if "shared_folders" in fields:
        shares, error = _validate_shares(fields.get("shared_folders"))
        if error:
            return {"ok": False, "error": error}
        if shares != item.get("shared_folders"):
            item["shared_folders"] = shares
            hardware = True
    if hardware and running:
        return {"ok": False, "error": "остановите ВМ перед изменением оборудования"}
    _save_vms([entry for entry in _vms() if entry.get("name") != name] + [item])
    return {"ok": True, "vm": status_item(item), "restart_required": hardware}


def snapshot(name, action="list", snapshot_name=""):
    item = _find(str(name or ""))
    if item is None:
        return {"ok": False, "error": "ВМ не найдена"}
    if item.get("type") != "qemu":
        return {"ok": False, "error": "снимки доступны только для QEMU/KVM"}
    disk = str(item.get("disk") or "")
    if not disk or not os.path.isfile(disk):
        return {"ok": False, "error": "диск ВМ не найден"}
    binary = _tool("qemu-img")
    if not binary:
        return {"ok": False, "error": "qemu-img не установлен"}
    action = str(action or "list")
    if action in ("create", "apply", "delete") and _pid_alive(item.get("pid")):
        return {"ok": False, "error": "сначала остановите ВМ"}
    tag = str(snapshot_name or "").strip()
    if action in ("create", "apply", "delete"):
        if not re.fullmatch(r"[A-Za-z0-9._-]{1,64}", tag):
            return {"ok": False, "error": "имя снимка: 1–64 символа, буквы/цифры/._-"}
    if action == "create":
        args = [binary, "snapshot", "-c", tag, disk]
    elif action == "apply":
        args = [binary, "snapshot", "-a", tag, disk]
    elif action == "delete":
        args = [binary, "snapshot", "-d", tag, disk]
    elif action == "list":
        args = [binary, "snapshot", "-l", disk]
    else:
        return {"ok": False, "error": "неизвестное действие со снимком"}
    try:
        proc = subprocess.run(args, capture_output=True, text=True,
                              errors="replace", timeout=120)
    except (OSError, subprocess.SubprocessError) as exc:
        return {"ok": False, "error": str(exc)}
    output = ((proc.stdout or "") + "\n" + (proc.stderr or "")).strip()
    if proc.returncode != 0:
        return {"ok": False, "error": output[-1200:] or "qemu-img failed"}
    if action == "list":
        rows = []
        for line in output.splitlines()[1:]:
            parts = line.split()
            if len(parts) >= 4 and parts[0].isdigit():
                rows.append({"id": parts[0], "tag": parts[1], "vm_size": parts[2],
                             "date": " ".join(parts[3:])})
        return {"ok": True, "snapshots": rows, "output": output}
    return {"ok": True, "action": action, "tag": tag, "output": output}


def clone(name, new_name):
    item = _find(str(name or ""))
    if item is None:
        return {"ok": False, "error": "ВМ не найдена"}
    if _pid_alive(item.get("pid")):
        return {"ok": False, "error": "сначала остановите ВМ"}
    new_name, error = _validate_name(new_name)
    if error:
        return {"ok": False, "error": error}
    if _find(new_name):
        return {"ok": False, "error": "ВМ с таким именем уже есть"}
    source_dir = Path(item.get("dir") or (VM_DIR / item["name"]))
    target_dir = VM_DIR / new_name
    if not source_dir.is_dir():
        return {"ok": False, "error": "папка ВМ не найдена"}
    try:
        shutil.copytree(source_dir, target_dir)
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    clone_item = dict(item)
    clone_item["name"] = new_name
    clone_item["dir"] = str(target_dir)
    clone_item["pid"] = 0
    clone_item["created"] = time.time()
    disk = str(item.get("disk") or "")
    if disk:
        clone_item["disk"] = str(target_dir / os.path.basename(disk))
    _save_vms([entry for entry in _vms() if entry.get("name") != new_name] + [clone_item])
    return {"ok": True, "vm": status_item(clone_item)}
