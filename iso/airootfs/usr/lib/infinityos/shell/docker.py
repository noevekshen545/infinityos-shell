"""Docker для Infinity OS: локальный демон, контейнеры, образы и журналы.

Модуль работает только с локальным Docker CLI/демоном. Сетевые профили,
реестры, хабы и совместный доступ отсутствуют: если образа нет локально,
запуск невозможен без отдельной загрузки.
"""
import json
import os
import re
import shlex
import shutil
import signal
import subprocess
import time

from . import core

DOCKER_DIR = core.DATA_DIR / "docker"
SOCKET_PATH = DOCKER_DIR / "docker.sock"
PID_PATH = DOCKER_DIR / "dockerd.pid"
LOG_PATH = DOCKER_DIR / "dockerd.log"
NAME_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$")


def _cfg():
    cfg = core.load_config().get("docker", {})
    return cfg if isinstance(cfg, dict) else {}


def _split_bin(value):
    try:
        return shlex.split(value, posix=False) if value else []
    except ValueError:
        return [value]


def _bin_argv():
    cfg = _cfg()
    configured = _split_bin(str(cfg.get("bin") or ""))
    if configured:
        return configured
    portable = "/opt/infinityos/docker/docker"
    if os.path.isfile(portable):
        return [portable]
    found = shutil.which("docker") or shutil.which("podman")
    return [found] if found else []


def _dockerd_argv():
    cfg = _cfg()
    configured = _split_bin(str(cfg.get("dockerd") or cfg.get("daemon_bin") or ""))
    if configured:
        return configured
    base = os.path.dirname(_bin_argv()[0]) if _bin_argv() else ""
    if base:
        candidate = os.path.join(base, "dockerd")
        if os.path.isfile(candidate):
            return [candidate]
    portable = "/opt/infinityos/docker/dockerd"
    if os.path.isfile(portable):
        return [portable]
    found = shutil.which("dockerd")
    return [found] if found else []


def _env():
    env = dict(os.environ)
    cfg = _cfg()
    # Podman не использует docker-сокет: DOCKER_HOST сломал бы подключение.
    argv = _bin_argv()
    if argv and "podman" in os.path.basename(argv[0]).lower():
        return env
    socket = str(cfg.get("socket") or "")
    if not socket or socket == "/var/run/docker.sock":
        socket = str(SOCKET_PATH)
    if socket:
        env["DOCKER_HOST"] = socket if "://" in socket else "unix://" + socket
    elif os.name != "nt":
        env["DOCKER_HOST"] = "unix://" + str(SOCKET_PATH)
    return env


def _privileged(argv):
    try:
        if os.geteuid() == 0:
            return argv
    except AttributeError:
        return argv
    sudo = shutil.which("sudo")
    if sudo:
        try:
            probe = subprocess.run([sudo, "-n", "true"], timeout=5,
                                   stdout=subprocess.DEVNULL,
                                   stderr=subprocess.DEVNULL)
            if probe.returncode == 0:
                return [sudo, "-n"] + argv
        except (OSError, subprocess.SubprocessError):
            pass
    # На установленной системе NOPASSWD-правила live-режима уже удалены.
    # pkexec спросит пароль через агент polkit — так docker не «умирает».
    pkexec = shutil.which("pkexec")
    return ([pkexec] + argv) if pkexec else argv


def _run(args, timeout=90):
    base = _bin_argv()
    if not base:
        return {"ok": False, "error": "Docker CLI не найден. Установите docker или укажите путь в настройках.",
                "out": "", "code": 127}
    try:
        proc = subprocess.run(base + list(args), capture_output=True, timeout=timeout,
                              env=_env(), text=True, errors="replace")
    except (OSError, subprocess.SubprocessError) as exc:
        return {"ok": False, "error": str(exc), "out": "", "code": 1}
    out = (proc.stdout or "").strip()
    err = (proc.stderr or "").strip()
    return {"ok": proc.returncode == 0, "out": out, "err": err,
            "error": "" if proc.returncode == 0 else (err or out or "Docker вернул ошибку"),
            "code": proc.returncode}


def _json_lines(text):
    items = []
    for line in (text or "").splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            value = json.loads(line)
        except ValueError:
            continue
        if isinstance(value, dict):
            items.append(value)
    return items


def _server_version():
    result = _run(["version", "--format", "{{.Server.Version}}"], timeout=12)
    if result["ok"] and result["out"] and "{{" not in result["out"]:
        return result["out"].splitlines()[0].strip()
    return ""


def _argv_exists(argv):
    if not argv:
        return False
    exe = argv[0]
    return os.path.isfile(exe) or bool(shutil.which(exe))


def _installed():
    return _argv_exists(_bin_argv())


def _daemon_installed():
    return _argv_exists(_dockerd_argv())


def _backend_name():
    argv = _bin_argv()
    if not argv:
        return ""
    name = os.path.basename(argv[0]).lower()
    if name.endswith(".exe"):
        name = name[:-4]
    if name.startswith("podman"):
        return "podman"
    if name.startswith("docker"):
        return "docker"
    return name


def _podman_version():
    result = _run(["--version"], timeout=8)
    if result["ok"] and result["out"]:
        parts = result["out"].split()
        if parts:
            return parts[-1].strip()
    result = _run(["info", "--format", "{{.Version.Version}}"], timeout=8)
    if result["ok"] and result["out"]:
        return result["out"].splitlines()[0].strip()
    return ""


def _settings():
    cfg = _cfg()
    storage = str(cfg.get("storage_driver") or "vfs").strip().lower()
    if storage not in ("vfs", "overlay2", "btrfs", "zfs", "aufs",
                       "devicemapper"):
        storage = "vfs"
    level = str(cfg.get("log_level") or "info").strip().lower()
    if level == "warning":
        level = "warn"
    if level not in ("debug", "info", "warn", "error", "fatal"):
        level = "info"
    return {
        "bridge_none": bool(cfg.get("bridge_none", False)),
        "iptables": bool(cfg.get("iptables", False)),
        "userland_proxy": bool(cfg.get("userland_proxy", True)),
        "storage_driver": storage,
        "log_level": level,
        "extra_args": str(cfg.get("extra_args") or "").strip(),
        "autostart_daemon": bool(cfg.get("autostart_daemon", False)),
        "auto_start_containers": bool(cfg.get("auto_start_containers", True)),
    }


_EXTRA_VALUE_FLAGS = {
    "--dns", "--dns-search", "--dns-opt", "--mtu", "--insecure-registry",
    "--registry-mirror", "--default-address-pool", "--log-driver",
    "--log-opt", "--features",
}
_EXTRA_BOOL_FLAGS = {"--experimental"}
_EXTRA_BLOCKED_FLAGS = {
    "--data-root", "--exec-root", "--pidfile", "--host", "--config-file",
    "--storage-driver", "--log-level", "--bridge", "--iptables",
    "--ip-forward", "--ip-masq", "--group", "--runtimes", "--add-runtime",
    "--seccomp-profile", "--authorization-plugin", "--default-runtime",
    "--tls", "--tlsverify", "--tlscacert", "--tlscert", "--tlskey",
}


def _extra_args():
    raw = _settings()["extra_args"]
    if raw == "":
        return [], ""
    if len(raw) > 2000 or "\n" in raw or "\r" in raw:
        return [], "extra_args: слишком длинная или многострочная строка"
    try:
        parts = shlex.split(raw, posix=True)
    except ValueError:
        return [], "extra_args: некорректные кавычки"
    result = []
    index = 0
    while index < len(parts):
        token = parts[index]
        if not token.startswith("--"):
            return [], "extra_args: разрешены только длинные флаги"
        name = token.split("=", 1)[0]
        if name in _EXTRA_BLOCKED_FLAGS:
            return [], "extra_args: %s управляется InfinityOS" % name
        if name in _EXTRA_BOOL_FLAGS:
            result.append(token)
            index += 1
            continue
        if name not in _EXTRA_VALUE_FLAGS:
            return [], "extra_args: неизвестный флаг %s" % name
        if "=" in token:
            result.append(token)
            index += 1
            continue
        if index + 1 >= len(parts):
            return [], "extra_args: для %s нужно значение" % name
        result.extend([token, parts[index + 1]])
        index += 2
    return result, ""


def _dockerd_args():
    settings = _settings()
    extra, error = _extra_args()
    if error:
        return None, error
    args = [
        "--data-root", str(DOCKER_DIR / "data"),
        "--exec-root", str(DOCKER_DIR / "exec"),
        "--pidfile", str(PID_PATH),
        "--host", "unix://" + str(SOCKET_PATH),
        "--storage-driver", settings["storage_driver"],
        "--log-level", settings["log_level"],
        "--userland-proxy=%s" % ("true" if settings["userland_proxy"] else "false"),
    ]
    if settings["bridge_none"]:
        args += ["--bridge=none", "--iptables=false"]
    else:
        args += ["--iptables=%s" % ("true" if settings["iptables"] else "false")]
    args += extra
    return args, ""


def status():
    backend = _backend_name()
    installed = _installed()
    if backend == "podman":
        version = _podman_version()
        running = bool(version)
        daemon_installed = False
    else:
        version = _server_version() if installed else ""
        running = bool(version)
        daemon_installed = _daemon_installed()
    settings = _settings()
    return {
        "installed": installed,
        "daemon_installed": daemon_installed,
        "backend": backend or "none",
        "running": running,
        "version": version,
        "bin": " ".join(_bin_argv()),
        "dockerd": " ".join(_dockerd_argv()),
        "socket": _env().get("DOCKER_HOST", ""),
        "storage": settings["storage_driver"] if backend == "docker" else "",
        "data_dir": str(DOCKER_DIR),
        "settings": settings,
        "error": "" if installed else "Docker/Podman CLI не найден",
    }


# ─────────────────────────── демон ───────────────────────────
def start_daemon():
    backend = _backend_name()
    if backend == "podman":
        version = _podman_version()
        return {
            "ok": bool(version),
            "already": True,
            "backend": "podman",
            "version": version,
            "error": "" if version else "Podman CLI не отвечает",
        }
    state = status()
    if state["running"]:
        return {"ok": True, "already": True, "version": state["version"],
                "backend": backend}
    if not _daemon_installed():
        return {"ok": False, "error": "dockerd не найден. Установите пакет docker или добавьте портативный Docker в /opt/infinityos/docker."}
    args, error = _dockerd_args()
    if error:
        return {"ok": False, "error": error}
    DOCKER_DIR.mkdir(parents=True, exist_ok=True)
    socket = str(SOCKET_PATH)
    try:
        if os.path.exists(socket):
            os.remove(socket)
    except OSError:
        pass
    try:
        log = open(LOG_PATH, "ab")
        proc = subprocess.Popen(_privileged(_dockerd_argv() + args),
                                stdout=log, stderr=subprocess.STDOUT,
                                stdin=subprocess.DEVNULL, env=_env(),
                                start_new_session=True)
        log.close()
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    # ждём готовности сокета
    deadline = time.time() + 12
    while time.time() < deadline:
        if _server_version():
            break
        if proc.poll() is not None and proc.returncode:
            return {"ok": False, "error": "dockerd завершился. Смотрите журнал: %s" % LOG_PATH}
        time.sleep(0.4)
    if os.name != "nt":
        _privileged(["chmod", "0666", socket])
    version = _server_version()
    if version:
        result = {"ok": True, "version": version, "started": True,
                  "backend": "docker"}
        if _settings()["auto_start_containers"]:
            started = _start_auto_containers()
            if started:
                result["started_containers"] = started
        return result
    return {"ok": False, "error": "Демон не ответил за 12 секунд. Журнал: %s" % LOG_PATH}


def stop_daemon():
    if _backend_name() == "podman":
        return {"ok": True, "already": True, "backend": "podman"}
    if not status()["running"]:
        return {"ok": True, "already": True}
    pid = ""
    try:
        pid = PID_PATH.read_text(encoding="utf-8").strip()
    except OSError:
        pass
    def privileged_run(argv):
        try:
            return subprocess.run(_privileged(argv), capture_output=True,
                                  timeout=15).returncode == 0
        except (OSError, subprocess.SubprocessError):
            return False

    if pid and pid.isdigit():
        # dockerd запущен через sudo — сигнал отправляем и через sudo, и напрямую
        privileged_run(["kill", "-TERM", pid])
        try:
            os.kill(int(pid), signal.SIGTERM)
        except (OSError, ValueError):
            pass
    else:
        privileged_run(["pkill", "-TERM", "-f", "dockerd"])
    deadline = time.time() + 10
    while time.time() < deadline:
        if not _server_version():
            return {"ok": True, "stopped": True}
        time.sleep(0.4)
    return {"ok": False, "error": "Демон не остановился за 10 секунд"}


def _start_auto_containers():
    result = _run(["ps", "-a", "--filter", "status=exited",
                   "--format", "{{.Names}}"], timeout=20)
    if not result["ok"]:
        return []
    started = []
    for name in [line.strip() for line in result["out"].splitlines()]:
        if not name or not NAME_RE.match(name):
            continue
        if _run(["start", name], timeout=30)["ok"]:
            started.append(name)
    return started


def autostart():
    settings = _settings()
    result = {"ok": True, "skipped": True}
    if settings["autostart_daemon"]:
        result = start_daemon()
        if not result.get("ok"):
            return result
    if settings["auto_start_containers"] and status().get("running"):
        started = _start_auto_containers()
        if started:
            result = dict(result)
            result["started_containers"] = started
    return result


def daemon_log(limit=200):
    if _backend_name() == "podman":
        return ["Podman работает без демона; отдельного журнала dockerd нет."]
    try:
        lines = LOG_PATH.read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return []
    return lines[-max(1, int(limit)):]


# ─────────────────────────── контейнеры и образы ───────────────────────────
def _stats():
    result = _run(["stats", "--no-stream", "--format", "{{json .}}"], timeout=25)
    stats = {}
    if not result["ok"]:
        return stats
    for row in _json_lines(result["out"]):
        ident = str(row.get("ID") or row.get("Container") or "")[:12]
        if ident:
            stats[ident] = {
                "cpu": row.get("CPUPerc") or "",
                "mem": row.get("MemUsage") or "",
                "mem_perc": row.get("MemPerc") or "",
                "net": row.get("NetIO") or "",
                "block": row.get("BlockIO") or "",
                "pids": row.get("PIDs") or "",
            }
    return stats


def containers():
    result = _run(["ps", "-a", "--no-trunc", "--format", "{{json .}}"], timeout=25)
    if not result["ok"]:
        return {"ok": False, "error": result["error"], "containers": []}
    rows = _json_lines(result["out"])
    stats = _stats()
    items = []
    for row in rows:
        ident = str(row.get("ID") or "")
        item = {
            "id": ident,
            "name": (row.get("Names") or "").split(",")[0],
            "image": row.get("Image") or "",
            "state": (row.get("State") or "").lower(),
            "status": row.get("Status") or "",
            "ports": row.get("Ports") or "",
            "created": row.get("CreatedAt") or row.get("RunningFor") or "",
            "command": row.get("Command") or "",
            "networks": row.get("Networks") or "",
            "mounts": row.get("Mounts") or "",
            "stats": stats.get(ident[:12]) or {},
        }
        items.append(item)
    items.sort(key=lambda item: (item["state"] != "running", item["name"].lower()))
    return {"ok": True, "containers": items}


def images():
    result = _run(["images", "--format", "{{json .}}"], timeout=25)
    if not result["ok"]:
        return {"ok": False, "error": result["error"], "images": []}
    items = []
    for row in _json_lines(result["out"]):
        repo = row.get("Repository") or "<none>"
        tag = row.get("Tag") or "<none>"
        items.append({
            "id": row.get("ID") or "",
            "repository": repo,
            "tag": tag,
            "ref": repo if repo == "<none>" else repo + ":" + tag,
            "size": row.get("Size") or "",
            "created": row.get("CreatedSince") or row.get("CreatedAt") or "",
            "digest": row.get("Digest") or "",
        })
    items.sort(key=lambda item: item["ref"].lower())
    return {"ok": True, "images": items}


def _valid_ref(value):
    value = str(value or "").strip()
    if not value or value.startswith("-"):
        return ""
    if not re.match(r"^[a-zA-Z0-9][a-zA-Z0-9_./:@-]*$", value):
        return ""
    return value


def container_action(ident, action):
    ident = str(ident or "").strip()
    if not ident or ident.startswith("-") or not re.match(r"^[a-zA-Z0-9][a-zA-Z0-9_.-]*$", ident):
        return {"ok": False, "error": "Некорректный идентификатор контейнера"}
    mapping = {
        "start": ["start", ident],
        "stop": ["stop", ident],
        "restart": ["restart", ident],
        "pause": ["pause", ident],
        "unpause": ["unpause", ident],
        "remove": ["rm", "-f", ident],
    }
    args = mapping.get(action)
    if not args:
        return {"ok": False, "error": "Неизвестное действие"}
    result = _run(args, timeout=60)
    return {"ok": result["ok"], "error": result["error"], "output": result["out"] or result["err"]}


def container_logs(ident, tail=300):
    ident = str(ident or "").strip()
    if not ident or not re.match(r"^[a-zA-Z0-9][a-zA-Z0-9_.-]*$", ident):
        return {"ok": False, "error": "Некорректный идентификатор"}
    try:
        tail = max(1, min(5000, int(tail)))
    except (TypeError, ValueError):
        tail = 300
    result = _run(["logs", "--tail", str(tail), ident], timeout=45)
    # docker logs может писать в stderr даже при успехе
    return {"ok": result["ok"], "error": result["error"] if not result["ok"] else "",
            "lines": (result["out"] or result["err"] or "").splitlines()}


def run_container(payload):
    image = _valid_ref(payload.get("image"))
    if not image:
        return {"ok": False, "error": "Укажите локальный образ"}
    args = ["run", "-d"]
    name = str(payload.get("name") or "").strip()
    if name:
        if not NAME_RE.match(name):
            return {"ok": False, "error": "Имя контейнера содержит недопустимые символы"}
        args += ["--name", name]
    for port in re.split(r"[,\s]+", str(payload.get("ports") or "")):
        if port and re.match(r"^[0-9.:-]+$", port):
            args += ["-p", port]
    for key, flag in (("env", "-e"), ("volumes", "-v")):
        for line in str(payload.get(key) or "").splitlines():
            line = line.strip()
            if line:
                args += [flag, line]
    restart = str(payload.get("restart") or "").strip()
    if restart in ("no", "always", "unless-stopped", "on-failure"):
        args += ["--restart", restart]
    command = str(payload.get("command") or "").strip()
    args.append(image)
    if command:
        try:
            args += shlex.split(command)
        except ValueError as exc:
            return {"ok": False, "error": "Команда: %s" % exc}
    result = _run(args, timeout=120)
    ident = result["out"].splitlines()[-1].strip() if result["ok"] and result["out"] else ""
    return {"ok": result["ok"], "error": result["error"], "id": ident,
            "output": result["out"] or result["err"]}


def remove_image(image_id):
    target = _valid_ref(image_id)
    if not target or target.startswith("-"):
        return {"ok": False, "error": "Некорректный образ"}
    result = _run(["rmi", target], timeout=120)
    return {"ok": result["ok"], "error": result["error"], "output": result["out"] or result["err"]}
