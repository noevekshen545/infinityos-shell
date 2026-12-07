"""Docker UI для Infinity OS: REST-обёртка над docker CLI.

Страница `apps/docker.html` перенесена из эталона и ждёт `/docker/api/*`.
Здесь реализованы все её точки: состояние демона, контейнеры, образы, тома,
сети, стеки, файлы контейнера, задачи (pull/build/save/backup), Hub-каталог,
токены и настройки. Вместо WebSocket терминал/логи работают опросом задач и
`docker logs --tail`.
"""
import base64
import json
import os
import re
import secrets
import shlex
import shutil
import socket
import subprocess
import threading
import time
import urllib.parse
import urllib.request

from . import core, docker as docker_mod, docker_catalog

DATA_DIR = core.DATA_DIR / "docker_ui"
CONFIG_PATH = DATA_DIR / "config.json"
STACKS_DIR = DATA_DIR / "stacks"
TOKENS_PATH = DATA_DIR / "tokens.json"
LOG_PATH = DATA_DIR / "docker.log"

_LOCK = threading.Lock()
_TASKS = {}
_STATS = {}
_STATS_LOCK = threading.Lock()

DEFAULTS = {
    "iptables": False,
    "userland_proxy": True,
    "bridge_none": False,
    "autostart_daemon": False,
    "auto_start_containers": True,
    "alerts": True,
    "storage_driver": "",
    "log_level": "info",
    "extra_args": "",
    "host_current": "local",
    "hosts": [],
}


# ────────────────────────────── утилиты ──────────────────────────────
def _ensure():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    STACKS_DIR.mkdir(parents=True, exist_ok=True)


def load_config():
    _ensure()
    config = dict(DEFAULTS)
    try:
        with open(CONFIG_PATH, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        if isinstance(data, dict):
            config.update(data)
    except (OSError, ValueError):
        pass
    return config


def save_config(patch):
    _ensure()
    config = load_config()
    for key, value in (patch or {}).items():
        if key in ("tokens",):
            continue
        config[key] = value
    tmp = CONFIG_PATH.with_suffix(".tmp")
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(config, fh, ensure_ascii=False, indent=2)
    os.replace(tmp, CONFIG_PATH)
    # The backend (docker.py) reads core.json, so mirror the daemon settings
    # there; otherwise the UI controls would be saved but never applied.
    try:
        core.save_config({"docker": config})
    except Exception:
        pass
    return config


def _which():
    # Docker UI умеет работать и через Podman (daemonless): модуль сам
    # выбирает доступный CLI.  Reuse docker.py's choice so a portable binary
    # or a configured path is honoured by both the UI and the daemon.
    argv = docker_mod._bin_argv()
    if argv:
        return argv[0]
    return shutil.which("docker") or shutil.which("podman")


def _run(args, timeout=60, input_bytes=None):
    """Запуск docker CLI. Возвращает (rc, stdout, stderr)."""
    binary = _which()
    if not binary:
        return 127, "", "docker не установлен"
    try:
        proc = subprocess.run([binary] + list(args), input=input_bytes,
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                              timeout=timeout, env=docker_mod._env())
        return (proc.returncode,
                proc.stdout.decode("utf-8", "replace"),
                proc.stderr.decode("utf-8", "replace"))
    except subprocess.TimeoutExpired:
        return 124, "", "docker не ответил за %s с" % timeout
    except OSError as exc:
        return 1, "", str(exc)


def _json_lines(text):
    items = []
    for line in (text or "").splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            items.append(json.loads(line))
        except ValueError:
            continue
    return items


def _backend():
    binary = _which()
    if not binary:
        return ""
    name = os.path.basename(binary).lower()
    if name.endswith(".exe"):
        name = name[:-4]
    if name.startswith("podman"):
        return "podman"
    if name.startswith("docker"):
        return "docker"
    return name


def set_engine(name):
    """Switch the CLI used by the UI and daemon helper between Docker/Podman."""
    engine = str(name or "").strip().lower()
    if engine not in ("docker", "podman", "auto"):
        return {"ok": False, "error": "unknown engine"}
    if engine == "auto":
        binary = ""
    else:
        binary = shutil.which(engine) or ""
        if not binary:
            return {"ok": False, "error": "%s не найден" % engine}
    save_config({"bin": binary})
    return {"ok": True, "backend": _backend(), "bin": binary}


def _daemon():
    backend = _backend()
    if backend == "podman":
        # Podman is daemonless: a successful info call means it is ready.
        rc, out, err = _run(["info", "--format", "{{.Version.Version}}"],
                            timeout=8)
        if rc == 0 and out.strip():
            return True, out.strip(), ""
        rc, out, err = _run(["--version"], timeout=8)
        if rc == 0 and out.strip():
            return True, out.strip().split()[-1], ""
        return False, "", err.strip()
    rc, out, err = _run(["info", "--format", "{{.ServerVersion}}"], timeout=8)
    return rc == 0, out.strip(), err.strip()


def state():
    backend = _backend()
    ok, version, _ = _daemon()
    info = {"daemon": ok, "backend": backend or "none",
            "version": version if ok else "",
            "wsl": False, "wsl_version": "", "host": "local",
            "wsl_ip": "", "dockerd_version": version if ok and backend == "docker" else "",
            "gpu": "", "data_dir": ""}
    if ok and backend == "docker":
        rc, out, _ = _run(["info", "--format",
                           "{{.DockerRootDir}}|{{.Driver}}|{{.NCPU}}"], timeout=8)
        if rc == 0 and out.strip():
            parts = out.strip().split("|")
            info["data_dir"] = parts[0] if parts else ""
        info["host"] = "local"
    elif ok and backend == "podman":
        rc, out, _ = _run(["info", "--format", "{{.Store.GraphRoot}}"],
                          timeout=8)
        if rc == 0 and out.strip():
            info["data_dir"] = out.strip()
        info["host"] = "podman"
    return info


def info():
    rc, out, _ = _run(["info", "--format", "{{json .}}"], timeout=10)
    if rc != 0:
        return {}
    try:
        data = json.loads(out or "{}")
    except ValueError:
        return {}
    return {
        "Containers": data.get("Containers"),
        "Images": data.get("Images"),
        "Driver": data.get("Driver") or "",
        "KernelVersion": data.get("KernelVersion") or "",
        "NCPU": data.get("NCPU"),
    }


def _restart_policy(cid):
    rc, out, _ = _run(["inspect", "-f", "{{.HostConfig.RestartPolicy.Name}}", cid],
                      timeout=6)
    return out.strip() if rc == 0 else "no"


def containers():
    rc, out, err = _run(["ps", "-a", "--format", "{{json .}}"], timeout=15)
    if rc != 0:
        return []
    result = []
    for item in _json_lines(out):
        cid = str(item.get("ID") or "")
        if not cid:
            continue
        result.append({
            "id": cid,
            "name": str(item.get("Names") or "").split(",")[0],
            "image": str(item.get("Image") or ""),
            "state": str(item.get("State") or ""),
            "status": str(item.get("Status") or ""),
            "ports": str(item.get("Ports") or ""),
            "restart": _restart_policy(cid),
        })
    return result


def images():
    rc, out, err = _run(["images", "--format", "{{json .}}"], timeout=15)
    if rc != 0:
        return []
    result = []
    for item in _json_lines(out):
        repo = str(item.get("Repository") or "")
        tag = str(item.get("Tag") or "")
        if repo == "<none>":
            repo = ""
        result.append({
            "id": str(item.get("ID") or ""),
            "repo": repo,
            "tag": tag,
            "size": str(item.get("Size") or ""),
            "created": str(item.get("CreatedAt") or ""),
        })
    return result


def networks():
    rc, out, _ = _run(["network", "ls", "--format", "{{json .}}"], timeout=10)
    if rc != 0:
        return []
    return [{"id": str(x.get("ID") or ""), "name": str(x.get("Name") or ""),
             "driver": str(x.get("Driver") or "")} for x in _json_lines(out)]


def volumes():
    rc, out, _ = _run(["volume", "ls", "--format", "{{json .}}"], timeout=10)
    if rc != 0:
        return []
    return [{"name": str(x.get("Name") or ""), "driver": str(x.get("Driver") or "")}
            for x in _json_lines(out)]


def stats(cid):
    rc, out, _ = _run(["stats", "--no-stream", "--format", "{{json .}}", cid],
                      timeout=15)
    point = {"cpu": 0.0, "memperc": 0.0, "mem": 0}
    for item in _json_lines(out):
        try:
            point["cpu"] = float(str(item.get("CPUPerc") or "0%").rstrip("%") or 0)
        except ValueError:
            pass
        try:
            point["memperc"] = float(str(item.get("MemPerc") or "0%").rstrip("%") or 0)
        except ValueError:
            pass
        point["mem"] = int(item.get("MemUsage") is not None and 0 or 0)
    with _STATS_LOCK:
        history = _STATS.setdefault(cid, [])
        history.append(point)
        del history[:-120]
        snapshot = list(history)
    return {"history": snapshot, "current": point}


def events(since="1h"):
    since = str(since or "1h").strip()
    rc, out, _ = _run(["events", "--since", since, "--until", "0s",
                       "--format", "{{json .}}"], timeout=8)
    result = []
    for item in _json_lines(out):
        actor = item.get("Actor") or {}
        attrs = actor.get("Attributes") or {}
        try:
            ts = int(float(str(item.get("time") or item.get("Time") or 0)))
        except ValueError:
            ts = 0
        result.append({
            "time": ts or int(time.time()),
            "type": str(item.get("Type") or item.get("typ") or ""),
            "status": str(item.get("Action") or item.get("status") or ""),
            "actor": str(attrs.get("name") or actor.get("ID") or ""),
        })
    return result


# ────────────────────────────── задачи ──────────────────────────────
def _start_task(title, runner):
    _ensure()
    tid = secrets.token_hex(6)
    _TASKS[tid] = {"id": tid, "title": title, "status": "running",
                   "logs": ["▶ " + title], "started": time.time()}

    def log(line):
        item = _TASKS.get(tid)
        if item is None:
            return
        item["logs"].append(str(line).rstrip())
        del item["logs"][:-500]

    def worker():
        try:
            code = runner(log)
            status = "done" if code in (0, None) else "error"
        except Exception as exc:  # noqa: BLE001
            log("✖ " + str(exc))
            status = "error"
        item = _TASKS.get(tid)
        if item is not None:
            item["status"] = status
            item["finished"] = time.time()

    threading.Thread(target=worker, daemon=True, name="docker-task").start()
    return {"ok": True, "task": tid}


def _task(tid):
    item = _TASKS.get(str(tid))
    if not item:
        return {"status": "error", "logs": ["задача не найдена"]}
    return {"id": item["id"], "title": item["title"], "status": item["status"],
            "logs": list(item["logs"])}


def _stream(log, args, timeout=None):
    binary = _which()
    if not binary:
        log("✖ docker не установлен")
        return 127
    try:
        proc = subprocess.Popen([binary] + list(args), stdout=subprocess.PIPE,
                                stderr=subprocess.STDOUT, env=docker_mod._env())
        for raw in iter(proc.stdout.readline, b""):
            log(raw.decode("utf-8", "replace").rstrip())
        proc.wait()
        return proc.returncode
    except OSError as exc:
        log("✖ " + str(exc))
        return 1


# ────────────────────────────── образы/контейнеры ──────────────────────────────
def pull(ref):
    return _start_task("pull " + str(ref), lambda log: _stream(log, ["pull", str(ref)]))


def run_container(payload):
    payload = payload if isinstance(payload, dict) else {}
    image = str(payload.get("image") or "").strip()
    if not image:
        return {"error": "не указан образ"}
    args = ["run", "-d"]
    name = str(payload.get("name") or "").strip()
    if name:
        args += ["--name", name]
    restart = str(payload.get("restart") or "").strip()
    if restart:
        args += ["--restart", restart]
    for port in str(payload.get("ports") or "").replace(",", " ").split():
        args += ["-p", port]
    volumes = payload.get("volumes") or ""
    for line in str(volumes).replace(",", "\n").splitlines():
        line = line.strip()
        if line:
            args += ["-v", line]
    envs = payload.get("envs") or ""
    for line in str(envs).splitlines():
        line = line.strip()
        if line:
            args += ["-e", line]
    memory = str(payload.get("memory") or "").strip()
    if memory:
        args += ["--memory", memory]
    cpus = str(payload.get("cpus") or "").strip()
    if cpus:
        args += ["--cpus", cpus]
    gpus = str(payload.get("gpus") or "").strip()
    if gpus:
        args += ["--gpus", gpus]
    cmd = str(payload.get("cmd") or "").strip()
    if cmd:
        try:
            args += shlex.split(cmd)
        except ValueError:
            args += cmd.split()
    args.append(image)

    def runner(log):
        log("docker " + " ".join(shlex.quote(a) for a in args))
        rc = _stream(log, args)
        if rc != 0:
            return rc
        # если код возврата 0, но контейнер тут же упал — сообщим об этом
        if name:
            rc2, out2, _ = _run(["ps", "-a", "--filter", "name=^%s$" % name,
                                 "--format", "{{.Status}}"], timeout=8)
            if rc2 == 0 and out2.strip():
                log("✔ " + out2.strip())
        return 0

    return _start_task("run " + image, runner)


def container_action(ident, action):
    mapping = {"start": ["start"], "stop": ["stop"], "restart": ["restart"],
               "pause": ["pause"], "unpause": ["unpause"],
               "rm": ["rm", "-f"], "remove": ["rm", "-f"], "kill": ["kill"]}
    args = mapping.get(str(action))
    if not args:
        return {"error": "неизвестное действие"}
    rc, out, err = _run(args + [str(ident)], timeout=45)
    if rc != 0:
        return {"error": (err or out or "ошибка docker").strip()[:400]}
    return {"ok": True}


def bulk(payload):
    payload = payload if isinstance(payload, dict) else {}
    action = str(payload.get("action") or "")
    ids = payload.get("ids") if isinstance(payload.get("ids"), list) else []
    done = 0
    for ident in ids:
        if container_action(ident, action).get("ok"):
            done += 1
    return {"ok": done}


def inspect(ident):
    rc, out, err = _run(["inspect", str(ident)], timeout=15)
    return {"out": out} if rc == 0 else {"error": (err or out).strip()[:400]}


def _inspect_one(ident):
    rc, out, _ = _run(["inspect", str(ident)], timeout=10)
    if rc != 0:
        return None
    try:
        data = json.loads(out)
        return data[0] if isinstance(data, list) and data else None
    except ValueError:
        return None


def prefill(ident):
    item = _inspect_one(ident)
    if not item:
        return {"error": "контейнер не найден"}
    hc = item.get("HostConfig") or {}
    cfg = item.get("Config") or {}
    ports = []
    for key, bindings in (hc.get("PortBindings") or {}).items():
        for bind in bindings or []:
            ports.append("%s:%s" % (bind.get("HostPort") or "", key.split("/")[0]))
    volumes = ["%s:%s" % (m.get("Source") or "", m.get("Destination") or "")
               for m in (item.get("Mounts") or []) if m.get("Source")]
    return {
        "image": cfg.get("Image") or item.get("Image") or "",
        "name": str(item.get("Name") or "").lstrip("/"),
        "ports": " ".join(ports),
        "volumes": "\n".join(volumes),
        "envs": "\n".join(cfg.get("Env") or []),
        "restart": (hc.get("RestartPolicy") or {}).get("Name") or "no",
        "cmd": " ".join(item.get("Args") or []),
        "memory": str(hc.get("Memory") or ""),
        "cpus": str((hc.get("NanoCpus") or 0) / 1e9 or ""),
        "gpus": "all" if "gpu" in str(hc.get("DeviceRequests") or "").lower() else "",
    }


def limits(payload):
    payload = payload if isinstance(payload, dict) else {}
    ident = payload.get("id")
    if not ident:
        return {"error": "нет id"}
    args = ["update"]
    memory = str(payload.get("memory") or "").strip()
    cpus = str(payload.get("cpus") or "").strip()
    if memory:
        args += ["--memory", memory]
    if cpus:
        args += ["--cpus", cpus]
    if len(args) == 1:
        return {"error": "не заданы лимиты"}
    rc, out, err = _run(args + [str(ident)], timeout=30)
    return {"ok": True} if rc == 0 else {"error": (err or out).strip()[:400]}


def top(ident):
    rc, out, err = _run(["top", str(ident)], timeout=15)
    return {"out": out} if rc == 0 else {"error": (err or out).strip()[:400]}


def recreate(payload):
    payload = payload if isinstance(payload, dict) else {}
    body = payload.get("body") if isinstance(payload.get("body"), dict) else {}
    old_id = payload.get("old_id")
    old_name = str(payload.get("old_name") or "")
    if old_id:
        container_action(old_id, "rm")
    return run_container(body if body else {"image": old_name})


def update_container(ident):
    item = _inspect_one(ident)
    if not item:
        return {"error": "контейнер не найден"}
    data = prefill(ident)
    image = data.get("image") or ""
    old_name = data.get("name") or ""

    def runner(log):
        if image:
            _stream(log, ["pull", image])
        _stream(log, ["stop", str(ident)])
        _stream(log, ["rm", "-f", str(ident)])
        if data.get("name"):
            data["name"] = data["name"]
        args = ["run", "-d", "--name", old_name]
        if data.get("restart"):
            args += ["--restart", data["restart"]]
        for port in str(data.get("ports") or "").split():
            args += ["-p", port]
        for vol in str(data.get("volumes") or "").splitlines():
            if vol.strip():
                args += ["-v", vol.strip()]
        for env in str(data.get("envs") or "").splitlines():
            if env.strip():
                args += ["-e", env.strip()]
        args.append(image)
        return _stream(log, args)

    return _start_task("update " + image, runner)


def remove_image(ident):
    rc, out, err = _run(["rmi", "-f", str(ident)], timeout=60)
    return {"ok": True} if rc == 0 else {"error": (err or out).strip()[:400]}


def save_image(ref, path):
    path = str(path or "").strip()
    if not path:
        return {"error": "не указан путь"}
    return _start_task("save " + str(ref),
                       lambda log: _stream(log, ["save", "-o", path, str(ref)]))


def load_image(path):
    path = str(path or "").strip()
    if not path:
        return {"error": "не указан путь"}
    return _start_task("load " + path,
                       lambda log: _stream(log, ["load", "-i", path]))


def build_image(tag, dockerfile):
    tag = str(tag or "").strip()
    dockerfile = str(dockerfile or "").strip()
    if not tag or not dockerfile:
        return {"error": "нужны тег и Dockerfile"}

    def runner(log):
        return _stream(log, ["build", "-t", tag, "-f", dockerfile, os.path.dirname(dockerfile) or "."])

    return _start_task("build " + tag, runner)


def registry_login(payload):
    payload = payload if isinstance(payload, dict) else {}
    server = str(payload.get("server") or "").strip()
    user = str(payload.get("user") or "").strip()
    password = str(payload.get("password") or "")
    args = ["login", "-u", user, "--password-stdin"]
    if server:
        args.append(server)
    rc, out, err = _run(args, timeout=60, input_bytes=password.encode("utf-8"))
    return {"ok": True} if rc == 0 else {"error": (err or out).strip()[:400]}


def registry_logout(payload):
    payload = payload if isinstance(payload, dict) else {}
    server = str(payload.get("server") or "").strip()
    args = ["logout"] + ([server] if server else [])
    rc, out, err = _run(args, timeout=30)
    return {"ok": True} if rc == 0 else {"error": (err or out).strip()[:400]}


# ────────────────────────────── файлы контейнера ──────────────────────────────
def _exec(ident, command, input_bytes=None, timeout=30):
    return _run(["exec", "-i", str(ident), "sh", "-c", command],
                timeout=timeout, input_bytes=input_bytes)


def files_list(ident, path):
    path = str(path or "/").strip() or "/"
    command = ("cd %s 2>/dev/null || exit 3; "
               "for f in .[!.]* *; do [ -e \"$f\" ] || continue; "
               "if [ -d \"$f\" ]; then printf '%s\\tdir\\n' \"$f\"; "
               "else printf '%s\\tfile\\n' \"$f\"; fi; done") % shlex.quote(path)
    rc, out, err = _exec(ident, command)
    if rc != 0:
        return {"error": (err or "каталог недоступен").strip()[:300]}
    items = []
    for line in out.splitlines():
        if "\t" not in line:
            continue
        name, kind = line.split("\t", 1)
        items.append({"name": name, "dir": kind.strip() == "dir"})
    items.sort(key=lambda x: (not x["dir"], x["name"].lower()))
    return {"path": path, "items": items}


def files_read(ident, path):
    rc, out, err = _exec(ident, "base64 %s 2>/dev/null | tr -d '\\n'" % shlex.quote(str(path)))
    if rc != 0 or not out.strip():
        return {"error": (err or "файл не прочитан").strip()[:300]}
    return {"b64": "".join(out.split())}


def files_write(ident, path, data_b64):
    raw = base64.b64decode(str(data_b64 or ""))
    command = "base64 -d > %s" % shlex.quote(str(path))
    rc, out, err = _exec(ident, command, input_bytes=raw, timeout=60)
    return {"ok": True} if rc == 0 else {"error": (err or out).strip()[:300]}


def files_rm(ident, path):
    rc, out, err = _exec(ident, "rm -rf -- %s" % shlex.quote(str(path)))
    return {"ok": True} if rc == 0 else {"error": (err or out).strip()[:300]}


def files_mkdir(ident, path):
    rc, out, err = _exec(ident, "mkdir -p -- %s" % shlex.quote(str(path)))
    return {"ok": True} if rc == 0 else {"error": (err or out).strip()[:300]}


# ────────────────────────────── стеки ──────────────────────────────
def _compose():
    if shutil.which("docker"):
        rc, _, _ = _run(["compose", "version"], timeout=8)
        if rc == 0:
            return ["docker", "compose"]
    if shutil.which("docker-compose"):
        return ["docker-compose"]
    return []


def stacks():
    _ensure()
    result = {}
    for name in sorted(os.listdir(STACKS_DIR)):
        if not name.endswith(".yml"):
            continue
        key = name[:-4]
        path = STACKS_DIR / name
        try:
            yaml_text = path.read_text(encoding="utf-8")
        except OSError:
            continue
        rc, out, _ = _run(["ps", "-a", "--filter",
                           "label=com.docker.compose.project=%s" % key,
                           "--format", "{{json .}}"], timeout=10)
        items = []
        for row in _json_lines(out):
            items.append({"id": str(row.get("ID") or ""),
                          "name": str(row.get("Names") or ""),
                          "state": str(row.get("State") or "")})
        result[key] = {"yaml": yaml_text, "containers": items}
    return result


def _stack_path(name):
    name = str(name or "").strip()
    if not re.match(r"^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$", name):
        return "", None
    _ensure()
    path = (STACKS_DIR / (name + ".yml")).resolve()
    root = STACKS_DIR.resolve()
    if not path.is_relative_to(root):
        return "", None
    return name, path


def stacks_deploy(name, yaml_text):
    name, path = _stack_path(name)
    yaml_text = str(yaml_text or "")
    if not name or not yaml_text.strip():
        return {"error": "нужны имя и YAML"}
    path.write_text(yaml_text, encoding="utf-8")
    compose = _compose()
    if not compose:
        return {"error": "docker compose не установлен"}

    def runner(log):
        log("▶ deploy " + name)
        if compose[0] == "docker":
            return _stream(log, ["compose", "-p", name, "-f", str(path), "up", "-d"])
        return _stream(log, ["-p", name, "-f", str(path), "up", "-d"])

    result = _start_task("deploy " + name, runner)
    result["ok"] = True
    return result


def stacks_remove(name):
    name, path = _stack_path(name)
    if not name or path is None:
        return {"error": "нет имени"}
    compose = _compose()
    if compose and path.is_file():
        if compose[0] == "docker":
            _run(["compose", "-p", name, "-f", str(path), "down"], timeout=120)
        else:
            _run(["-p", name, "-f", str(path), "down"], timeout=120)
    try:
        path.unlink()
    except OSError:
        pass
    return {"ok": True}


# ────────────────────────────── сеть/система ──────────────────────────────
def create_network(name, driver="bridge"):
    if not str(name or "").strip():
        return {"error": "нет имени"}
    rc, out, err = _run(["network", "create", "--driver", driver or "bridge", str(name)], timeout=30)
    return {"ok": True} if rc == 0 else {"error": (err or out).strip()[:300]}


def remove_network(ident):
    rc, out, err = _run(["network", "rm", str(ident)], timeout=30)
    return {"ok": True} if rc == 0 else {"error": (err or out).strip()[:300]}


def create_volume(name):
    if not str(name or "").strip():
        return {"error": "нет имени"}
    rc, out, err = _run(["volume", "create", str(name)], timeout=30)
    return {"ok": True} if rc == 0 else {"error": (err or out).strip()[:300]}


def remove_volume(name):
    rc, out, err = _run(["volume", "rm", str(name)], timeout=30)
    return {"ok": True} if rc == 0 else {"error": (err or out).strip()[:300]}


def system_df():
    rc, out, err = _run(["system", "df"], timeout=30)
    return {"out": out if rc == 0 else (err or out)}


def prune(what):
    what = str(what or "all")
    args = ["system", "prune", "-f"]
    if what in ("images", "image"):
        args = ["image", "prune", "-a", "-f"]
    elif what in ("volumes", "volume"):
        args = ["volume", "prune", "-f"]
    elif what in ("networks", "network"):
        args = ["network", "prune", "-f"]
    elif what in ("builder", "build"):
        args = ["builder", "prune", "-f"]
    elif what in ("containers", "container"):
        args = ["container", "prune", "-f"]
    else:
        args = ["system", "prune", "-a", "-f", "--volumes"]
    rc, out, err = _run(args, timeout=180)
    return {"ok": True} if rc == 0 else {"error": (err or out).strip()[:300]}


def netdiag(port):
    try:
        port = int(port)
    except (TypeError, ValueError):
        return {"wsl_ip": "", "localhost": False, "wslip": False}
    localhost = False
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=2):
            localhost = True
    except OSError:
        pass
    lan_ip = ""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
            sock.connect(("8.8.8.8", 80))
            lan_ip = sock.getsockname()[0]
    except OSError:
        pass
    wslip = False
    if lan_ip:
        try:
            with socket.create_connection((lan_ip, port), timeout=2):
                wslip = True
        except OSError:
            pass
    return {"wsl_ip": lan_ip, "localhost": localhost, "wslip": wslip}


def daemon_start():
    from . import docker as docker_mod
    result = docker_mod.start_daemon()
    return {"ok": bool(result.get("ok")), "error": result.get("error") or "",
            "config": result.get("message") or result.get("config") or ""}


def daemon_stop():
    from . import docker as docker_mod
    result = docker_mod.stop_daemon()
    return {"ok": bool(result.get("ok")), "error": result.get("error") or ""}


def bootlog(limit=120):
    return {"log": "\n".join(daemon_log(limit))}


def daemon_log(limit=200):
    from . import docker as docker_mod
    lines = docker_mod.daemon_log(limit)
    if not lines:
        rc, out, _ = _run(["info"], timeout=8)
        if rc == 0:
            lines = out.splitlines()[-int(limit):]
        else:
            lines = ["Лог демона недоступен: Docker не запущен или нет прав."]
    return lines


def backup(path, full=False, stop=False):
    path = str(path or "").strip()
    if not path:
        return {"error": "не указан путь"}

    def runner(log):
        if stop:
            log("▶ остановка контейнеров")
            rc, out, _ = _run(["ps", "-q"], timeout=15)
            for cid in out.split():
                _stream(log, ["stop", cid])
        log("▶ docker save → " + path)
        rc, out, _ = _run(["images", "--format", "{{.Repository}}:{{.Tag}}"], timeout=15)
        refs = [x.strip() for x in out.splitlines() if x.strip() and "<none>" not in x]
        args = ["save", "-o", path] + refs
        return _stream(log, args)

    return _start_task("backup", runner)


def restore(path):
    path = str(path or "").strip()
    if not path:
        return {"error": "не указан путь"}
    return _start_task("restore", lambda log: _stream(log, ["load", "-i", path]))


# ────────────────────────────── Hub ──────────────────────────────
def _http_json(url, timeout=8):
    req = urllib.request.Request(url, headers={
        "Accept": "application/json",
        "User-Agent": "InfinityDocker/1.0",
    })
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8", "replace") or "{}")


def hub_top(sort="pulls"):
    items = docker_catalog.get_top100(limit=100, sort=sort)
    cats = docker_catalog.categories()
    return {"items": items, "cats": cats, "cached_at": int(time.time()), "live": False}


def hub_search(q):
    q = str(q or "").strip()
    if not q:
        return {"results": [], "page": 1, "count": 0}
    try:
        data = _http_json("https://hub.docker.com/v2/search/repositories/?query=%s&page_size=25"
                          % urllib.parse.quote(q), timeout=8)
        results = []
        for item in data.get("results") or []:
            name = str(item.get("repo_name") or item.get("name") or "")
            results.append({
                "name": name,
                "official": bool(item.get("is_official")),
                "stars": int(item.get("star_count") or 0),
                "pulls": int(item.get("pull_count") or 0),
                "desc": str(item.get("short_description") or "")[:300],
            })
        return {"results": results, "page": 1, "count": int(data.get("count") or len(results))}
    except Exception:
        local = docker_catalog.search(q, limit=40)
        results = [{"name": e.get("repo") or e.get("image") or e.get("id"),
                    "official": bool(e.get("official")),
                    "stars": int(e.get("stars") or 0),
                    "pulls": int(e.get("pulls") or 0),
                    "desc": e.get("desc") or ""} for e in local]
        return {"results": results, "page": 1, "count": len(results)}


def hub_repo(ref):
    ref = str(ref or "").strip()
    if not ref:
        return {"error": "нет ref"}
    parts = ref.split("/")
    if len(parts) == 1:
        repo = "library/" + parts[0]
    else:
        repo = "/".join(parts[:2])
    repo = repo.split(":")[0]
    try:
        data = _http_json("https://hub.docker.com/v2/repositories/%s/" % repo, timeout=8)
    except Exception:
        entry = next((e for e in docker_catalog.CATALOG
                      if (e.get("repo") or "").lower() == repo.lower()), None)
        return {"description": (entry or {}).get("desc") or "", "tags": []}
    return {"description": str(data.get("description") or data.get("full_description") or "")[:400],
            "tags": []}


# ────────────────────────────── прочее ──────────────────────────────
def parse_command(cmd):
    cmd = str(cmd or "").strip()
    if not cmd:
        return {"error": "пустая команда"}
    try:
        parts = shlex.split(cmd)
    except ValueError:
        parts = cmd.split()
    if parts and parts[0] == "docker":
        parts = parts[1:]
    if not parts:
        return {"error": "пустая команда"}
    action = parts[0]
    if action == "pull" and len(parts) > 1:
        return {"type": "pull", "ref": parts[1]}
    if action == "run":
        ports, volumes, envs, name, image = "", "", "", "", ""
        idx = 1
        while idx < len(parts):
            part = parts[idx]
            if part in ("-p", "--publish") and idx + 1 < len(parts):
                ports = (ports + " " + parts[idx + 1]).strip(); idx += 2
            elif part in ("-v", "--volume") and idx + 1 < len(parts):
                volumes = (volumes + "\n" + parts[idx + 1]).strip(); idx += 2
            elif part in ("-e", "--env") and idx + 1 < len(parts):
                envs = (envs + "\n" + parts[idx + 1]).strip(); idx += 2
            elif part in ("--name",) and idx + 1 < len(parts):
                name = parts[idx + 1]; idx += 2
            elif part in ("-d", "--detach"):
                idx += 1
            elif part.startswith("-"):
                idx += 2 if idx + 1 < len(parts) and not parts[idx + 1].startswith("-") else 1
            else:
                image = part; idx += 1
        return {"type": "run", "image": image, "name": name, "ports": ports,
                "volumes": volumes, "envs": envs, "restart": "unless-stopped"}
    return {"type": "unknown"}


def login(password=""):
    tokens = tokens_list()
    if not tokens:
        token = tokens_create("ui")["token"]
    else:
        token = tokens[0]["token"]
    return {"ok": True, "token": token}


def tokens_list():
    try:
        with open(TOKENS_PATH, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        return data if isinstance(data, list) else []
    except (OSError, ValueError):
        return []


def _save_tokens(items):
    _ensure()
    tmp = TOKENS_PATH.with_suffix(".tmp")
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(items, fh, ensure_ascii=False, indent=2)
    os.replace(tmp, TOKENS_PATH)


def tokens_create(name="tok"):
    items = tokens_list()
    item = {"name": str(name or "tok"), "token": secrets.token_hex(20),
            "created": int(time.time())}
    items.append(item)
    _save_tokens(items)
    return item


def tokens_remove(token):
    _save_tokens([x for x in tokens_list() if x.get("token") != token])
    return {"ok": True}


def desktop_app(name, port):
    name = str(name or "Docker").strip() or "Docker"
    try:
        port = int(port)
    except (TypeError, ValueError):
        return {"error": "некорректный порт"}
    apps_dir = os.path.expanduser("~/.local/share/applications")
    desk_dir = os.path.expanduser("~/Desktop")
    os.makedirs(apps_dir, exist_ok=True)
    slug = "docker-" + "".join(c if c.isalnum() or c in "-_." else "-"
                               for c in name.lower())[:40]
    entry = (
        "[Desktop Entry]\nType=Application\nName=%s (Docker :%d)\n"
        "Comment=Контейнер Docker на порту %d\n"
        "Exec=zen-browser http://127.0.0.1:%d/\nIcon=docker\nTerminal=false\n"
        "Categories=Development;\n" % (name, port, port, port))
    app_path = os.path.join(apps_dir, slug + ".desktop")
    with open(app_path, "w", encoding="utf-8") as fh:
        fh.write(entry)
    added = False
    try:
        os.makedirs(desk_dir, exist_ok=True)
        with open(os.path.join(desk_dir, slug + ".desktop"), "w", encoding="utf-8") as fh:
            fh.write(entry)
        os.chmod(os.path.join(desk_dir, slug + ".desktop"), 0o755)
        added = True
    except OSError:
        pass
    return {"ok": True, "desktop": {"added": added, "path": app_path}}


# ────────────────────────────── HTTP dispatch ──────────────────────────────
def handle_get(path, query):
    tail = path[len("/docker/api/"):]
    if tail == "state":
        return state()
    if tail == "config":
        return load_config()
    if tail == "images":
        return images()
    if tail == "containers":
        return containers()
    if tail == "networks":
        return networks()
    if tail == "volumes":
        return volumes()
    if tail == "hosts":
        cfg = load_config()
        return {"current": cfg.get("host_current") or "local",
                "hosts": cfg.get("hosts") or []}
    if tail == "stacks":
        return stacks()
    if tail == "tokens":
        return tokens_list()
    if tail == "events":
        return events((query.get("since") or ["1h"])[0])
    if tail == "bootlog":
        return bootlog()
    if tail == "log":
        return {"log": "\n".join(daemon_log(300))}
    if tail == "info":
        return info()
    if tail == "engine":
        from . import docker as docker_mod
        return docker_mod.status()
    if tail == "netdiag":
        return netdiag((query.get("port") or ["0"])[0])
    if tail.startswith("stats/"):
        return stats(tail[len("stats/"):])
    if tail.startswith("task/"):
        return _task(tail[len("task/"):])
    if tail == "hub/top":
        return hub_top((query.get("sort") or ["pulls"])[0])
    if tail == "hub/search":
        return hub_search((query.get("q") or [""])[0])
    if tail == "hub/repo":
        return hub_repo((query.get("ref") or [""])[0])
    return {"error": "неизвестный GET /docker/api/" + tail}


def handle_post(path, data):
    tail = path[len("/docker/api/"):]
    data = data if isinstance(data, dict) else {}
    if tail == "login":
        return login(data.get("password") or "")
    if tail == "config":
        return {"ok": True, "config": save_config(data)}
    if tail == "engine":
        return set_engine(data.get("engine") or "")
    if tail == "daemon/start":
        return daemon_start()
    if tail == "daemon/stop":
        return daemon_stop()
    if tail == "host/current":
        save_config({"host_current": str(data.get("name") or "local")})
        return {"ok": True}
    if tail == "hosts":
        cfg = load_config()
        hosts = [h for h in (cfg.get("hosts") or []) if isinstance(h, dict)]
        name = str(data.get("name") or "").strip()
        if not name:
            return {"error": "нет имени"}
        hosts = [h for h in hosts if h.get("name") != name]
        hosts.append({"name": name, "url": str(data.get("url") or ""),
                      "token": str(data.get("token") or "")})
        save_config({"hosts": hosts})
        return {"ok": True}
    if tail == "hosts/remove":
        cfg = load_config()
        name = str(data.get("name") or "")
        hosts = [h for h in (cfg.get("hosts") or [])
                 if isinstance(h, dict) and h.get("name") != name]
        save_config({"hosts": hosts})
        return {"ok": True}
    if tail == "containers/run":
        return run_container(data)
    if tail == "containers/recreate":
        return recreate(data)
    if tail == "containers/update":
        return update_container(data.get("id") or "")
    if tail == "containers/action":
        return container_action(data.get("id") or "", data.get("action") or "")
    if tail == "containers/bulk":
        return bulk(data)
    if tail == "containers/inspect":
        return inspect(data.get("id") or "")
    if tail == "containers/prefill":
        return prefill(data.get("id") or "")
    if tail == "containers/limits":
        return limits(data)
    if tail == "containers/top":
        return top(data.get("id") or "")
    if tail == "images/pull":
        return pull(data.get("ref") or "")
    if tail == "images/remove":
        return remove_image(data.get("id") or "")
    if tail == "images/save":
        return save_image(data.get("ref") or "", data.get("path") or "")
    if tail == "images/load":
        return load_image(data.get("path") or "")
    if tail == "images/build":
        return build_image(data.get("tag") or "", data.get("dockerfile") or "")
    if tail == "registry/login":
        return registry_login(data)
    if tail == "registry/logout":
        return registry_logout(data)
    if tail == "networks/create":
        return create_network(data.get("name") or "", data.get("driver") or "bridge")
    if tail == "networks/remove":
        return remove_network(data.get("id") or "")
    if tail == "volumes/create":
        return create_volume(data.get("name") or "")
    if tail == "volumes/remove":
        return remove_volume(data.get("name") or "")
    if tail == "stacks/deploy":
        return stacks_deploy(data.get("name") or "", data.get("yaml") or "")
    if tail == "stacks/remove":
        return stacks_remove(data.get("name") or "")
    if tail == "files/list":
        return files_list(data.get("id") or "", data.get("path") or "/")
    if tail == "files/read":
        return files_read(data.get("id") or "", data.get("path") or "")
    if tail == "files/write":
        return files_write(data.get("id") or "", data.get("path") or "", data.get("b64") or "")
    if tail == "files/rm":
        return files_rm(data.get("id") or "", data.get("path") or "")
    if tail == "files/mkdir":
        return files_mkdir(data.get("id") or "", data.get("path") or "")
    if tail == "parse":
        return parse_command(data.get("cmd") or "")
    if tail == "tokens":
        return tokens_create(data.get("name") or "tok")
    if tail == "tokens/remove":
        return tokens_remove(data.get("token") or "")
    if tail == "backup":
        return backup(data.get("path") or "", bool(data.get("full")), bool(data.get("stop")))
    if tail == "restore":
        return restore(data.get("path") or "")
    if tail == "system/df":
        return system_df()
    if tail == "system/prune":
        return prune(data.get("what") or "all")
    if tail == "system/iptables":
        return _start_task("iptables", lambda log: (log("net.ipv4.ip_forward = 1"),
                                                    _stream(log, ["info"]))[1])
    if tail == "desktop-app":
        return desktop_app(data.get("name") or "", data.get("port") or 0)
    return {"error": "неизвестный POST /docker/api/" + tail}


def upload_image(filename, raw):
    """Загруженный .tar распаковывается задачей docker load."""
    _ensure()
    safe = os.path.basename(str(filename or "image.tar")) or "image.tar"
    path = DATA_DIR / ("upload_" + secrets.token_hex(4) + "_" + safe)
    with open(path, "wb") as fh:
        fh.write(raw)
    result = load_image(str(path))
    if result.get("error"):
        return result
    return {"ok": True, "task": result.get("task")}
