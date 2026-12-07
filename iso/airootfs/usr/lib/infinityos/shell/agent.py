"""Агент: сессии в SQLite, llama-server и полноценный Hermes Agent."""
import html
import http.client
import json
import os
import secrets
import shlex
import shutil
import socket
import sqlite3
import subprocess
import threading
import time
import urllib.parse
import urllib.request
import uuid

from .core import DATA_DIR, ensure_dirs, load_config, save_config

# ---------------------------------------------------------------- Hermes Agent
# Полный перенос из эталонной сборки. Код живёт в /usr/lib (только чтение),
# профиль и состояние — в домашнем каталоге пользователя. Обновлённый
# backend ставится в ~/.local/share/infinityos/hermes/releases и
# подхватывается через symlink current, поэтому системный каталог не
# изменяется, а откат сводится к переключению symlink.
_HERMES_DATA = os.path.join(
    os.environ.get("XDG_DATA_HOME") or os.path.expanduser("~/.local/share"),
    "infinityos", "hermes")
HERMES_DATA_ROOT = _HERMES_DATA
HERMES_CURRENT = os.path.join(_HERMES_DATA, "current")
HERMES_SYSTEM_MODULE = "/usr/lib/infinityos/hermes"
HERMES_SYSTEM_VENV = "/opt/infinityos/hermes-venv/bin/python"


def _resolve_hermes_module():
    explicit = os.environ.get("INFINITY_HERMES_DIR")
    if explicit:
        return explicit
    if os.path.isdir(os.path.join(HERMES_CURRENT, "integration")):
        return HERMES_CURRENT
    return HERMES_SYSTEM_MODULE


def _resolve_hermes_venv(module):
    explicit = os.environ.get("INFINITY_HERMES_PYTHON")
    if explicit:
        return explicit
    local = os.path.join(module, "venv", "bin", "python")
    if os.path.isfile(local):
        return local
    return HERMES_SYSTEM_VENV


HERMES_MODULE = _resolve_hermes_module()
HERMES_BACKEND = os.path.join(HERMES_MODULE, "backend")
HERMES_SEED = os.environ.get("INFINITY_HERMES_SEED") or "/usr/share/infinityos/hermes/profile"
HERMES_VENV_PY = _resolve_hermes_venv(HERMES_MODULE)
HERMES_UI_PORT = int(os.environ.get("INFINITY_HERMES_UI_PORT", "9120"))
HERMES_GW_PORT = int(os.environ.get("INFINITY_HERMES_GW_PORT", "8642"))
HERMES_HOME = os.path.join(_HERMES_DATA, "profile")
_HERMES_STATE = os.path.join(
    os.environ.get("XDG_STATE_HOME") or os.path.expanduser("~/.local/state"),
    "infinityos", "hermes")
HERMES_LOG_DIR = os.path.join(_HERMES_STATE, "logs")
HERMES_STATE_FILE = os.path.join(_HERMES_STATE, "state.json")

_hermes_lock = threading.Lock()
_hermes_procs = {}


def reload_hermes_paths():
    """Перечитывает active-релиз после обновления/отката.

    Константы модуля вычисляются при импорте; апдейтер вызывает эту
    функцию, чтобы новый Hermes запускался из current без перезапуска
    всей оболочки. Профиль (HERMES_HOME) не меняется.
    """
    global HERMES_MODULE, HERMES_BACKEND, HERMES_VENV_PY
    HERMES_MODULE = _resolve_hermes_module()
    HERMES_BACKEND = os.path.join(HERMES_MODULE, "backend")
    HERMES_VENV_PY = _resolve_hermes_venv(HERMES_MODULE)
    return HERMES_MODULE

_local = threading.local()
_SCHEMA = """
CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL DEFAULT 'Новый чат',
    created REAL NOT NULL,
    updated REAL NOT NULL,
    messages TEXT NOT NULL DEFAULT '[]'
);
"""

_process = None
_lock = threading.Lock()

_STATE_DIR = os.environ.get("INFINITY_STATE_DIR") or os.path.join(
    os.environ.get("XDG_STATE_HOME") or os.path.expanduser("~/.local/state"), "infinityos")
PIDFILE = os.path.join(_STATE_DIR, "llama-server.pid")


def _read_pidfile():
    try:
        with open(PIDFILE, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        if isinstance(data, dict):
            return int(data.get("pid") or 0), int(data.get("owner") or 0)
        return int(data), 0
    except (OSError, ValueError, TypeError):
        return 0, 0


def _write_pidfile(pid):
    try:
        os.makedirs(_STATE_DIR, exist_ok=True)
        with open(PIDFILE, "w", encoding="utf-8") as fh:
            json.dump({"pid": pid, "owner": os.getpid()}, fh)
    except OSError:
        pass


def _drop_pidfile():
    try:
        os.unlink(PIDFILE)
    except OSError:
        pass


def _pid_alive(pid):
    if not pid:
        return False
    try:
        os.kill(int(pid), 0)
        return True
    except (OSError, ValueError):
        return False


def _cmdline(pid):
    try:
        with open(f"/proc/{int(pid)}/cmdline", "rb") as fh:
            return fh.read().replace(b"\x00", b" ").decode("utf-8", "replace")
    except (OSError, ValueError):
        return ""


def _kill_pid(pid):
    import signal
    try:
        os.kill(int(pid), signal.SIGTERM)
    except OSError:
        return False
    for _ in range(20):
        if not _pid_alive(pid):
            return True
        time.sleep(0.1)
    try:
        os.kill(int(pid), signal.SIGKILL)
    except OSError:
        pass
    return True


def cleanup_orphans():
    """Гасит llama-server, оставшийся от прошлой сессии оболочки."""
    if _process is not None and _process.poll() is None:
        return {"ok": True, "stopped": 0}
    pid, owner = _read_pidfile()
    stopped = 0
    if owner and owner != os.getpid() and _pid_alive(owner):
        return {"ok": True, "stopped": 0}
    if pid and pid != os.getpid() and "llama-server" in _cmdline(pid):
        _kill_pid(pid)
        stopped = 1
        invalidate_status()
    _drop_pidfile()
    return {"ok": True, "stopped": stopped}


# ---------------------------------------------------------------- Hermes Agent
def _port_open(port, host="127.0.0.1", timeout=0.4):
    try:
        with socket.create_connection((host, int(port)), timeout=timeout):
            return True
    except OSError:
        return False


def _write_hermes_state(data):
    try:
        os.makedirs(_HERMES_STATE, exist_ok=True)
        with open(HERMES_STATE_FILE, "w", encoding="utf-8") as fh:
            json.dump(data, fh)
    except OSError:
        pass


def _read_hermes_state():
    try:
        with open(HERMES_STATE_FILE, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def _hermes_key():
    try:
        with open(os.path.join(HERMES_HOME, ".env"), "r", encoding="utf-8") as fh:
            for line in fh:
                if line.startswith("API_SERVER_KEY="):
                    return line.split("=", 1)[1].strip().strip('"').strip("'")
    except OSError:
        pass
    return ""


def _ensure_hermes_key():
    """Ключ локального API Hermes: создаётся при первом запуске (0600).

    В образе профиля больше нет `.env`: ключ был в git и в ISO, его нужно
    считать скомпрометированным. Новый ключ генерируется на машине
    пользователя и передаётся шлюзу через окружение (`INFINITY_GW_KEY`).
    """
    key = _hermes_key()
    if key:
        return key
    key = secrets.token_urlsafe(32)
    try:
        os.makedirs(HERMES_HOME, exist_ok=True)
        path = os.path.join(HERMES_HOME, ".env")
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fh.write("API_SERVER_KEY=%s\n" % key)
        try:
            os.chmod(path, 0o600)
        except OSError:
            pass
    except OSError:
        return ""
    return key


# Что не копируем из эталонного профиля: чужие пути, PID, ключи, БД и locks.
_SEED_IGNORE = (
    "logs", "cache", "audio_cache", "image_cache", "backups",
    ".curator_backups", "sandboxes", "__pycache__",
    ".env", "gateway_state.json", "gateway.pid", "processes.json",
    "spawn-ledger.json", "install_id", ".update_check",
    "*.db", "*.db-shm", "*.db-wal", "*.sqlite", "*.sqlite3",
    "*.lock", "*.tmp", "*.pyc",
)


def _seed_hermes_profile():
    """Копирует статические файлы эталонного профиля (без состояния)."""
    if os.path.exists(os.path.join(HERMES_HOME, "config.yaml")):
        return False
    if not os.path.isdir(HERMES_SEED):
        return False
    os.makedirs(HERMES_HOME, exist_ok=True)
    ignore = shutil.ignore_patterns(*_SEED_IGNORE)
    for name in os.listdir(HERMES_SEED):
        if name in _SEED_IGNORE:
            continue
        src = os.path.join(HERMES_SEED, name)
        dst = os.path.join(HERMES_HOME, name)
        if os.path.exists(dst):
            continue
        try:
            if os.path.isdir(src):
                shutil.copytree(src, dst, dirs_exist_ok=True, ignore=ignore)
            elif not ignore(HERMES_SEED, [name]):
                shutil.copy2(src, dst)
        except OSError:
            continue
    _ensure_hermes_key()
    return True


def _llama_model_id(port=None):
    base = _base_url() if port is None else f"http://127.0.0.1:{port}/v1"
    try:
        with urllib.request.urlopen(base.rstrip("/") + "/models", timeout=3) as resp:
            data = json.loads(resp.read().decode("utf-8", "replace"))
        items = data.get("data") or []
        if items and items[0].get("id"):
            return str(items[0]["id"])
    except Exception:
        pass
    return "local-model"


def _hermes_env(model):
    os.makedirs(HERMES_LOG_DIR, exist_ok=True)
    os.makedirs(_HERMES_STATE, exist_ok=True)
    _ensure_hermes_key()
    env = dict(os.environ)
    env.update({
        "HERMES_HOME": HERMES_HOME,
        "HERMES_INT_HOME": HERMES_HOME,
        "HERMES_INT_SEED": HERMES_SEED,
        "HERMES_INT_PYTHON": HERMES_VENV_PY,
        "HERMES_INT_ENGINE_BASE": _base_url(),
        "HERMES_INT_MODEL": model,
        "HERMES_INT_CONTEXT": str(_ai_cfg().get("ctx") or 8192),
        "HERMES_INT_LOG_DIR": HERMES_LOG_DIR,
        "HERMES_INT_STATE_FILE": HERMES_STATE_FILE,
        "HERMES_GATEWAY_LOCK_DIR": os.path.join(_HERMES_STATE, "locks"),
        "INFINITY_GW_HOST": "127.0.0.1",
        "INFINITY_GW_PORT": str(HERMES_GW_PORT),
        "INFINITY_PORT": str(HERMES_UI_PORT),
        # integration/config.py читает порты из HERMES_INT_*, а не из
        # INFINITY_*: без этих переменных gateway и UI брали значения по
        # умолчанию и расходились с тем, что проверяет оболочка.
        "HERMES_INT_GW_HOST": "127.0.0.1",
        "HERMES_INT_GW_PORT": str(HERMES_GW_PORT),
        "HERMES_INT_UI_PORT": str(HERMES_UI_PORT),
        "INFINITY_MAIN_PORT": str(_port()),
        "INFINITY_LLAMA_PORT": str(_port()),
        "INFINITY_MODELS_DIR": os.path.expanduser("~/Models"),
        "INFINITY_HTML": os.path.join(HERMES_MODULE, "frontend", "infinity.html"),
        "PYTHONIOENCODING": "utf-8",
        "PYTHONUNBUFFERED": "1",
    })
    env.pop("PYTHONPATH", None)
    ai = _ai_cfg()
    provider = str(ai.get("provider") or "local").strip().lower()
    api_key = str(ai.get("api_key") or "").strip()
    if provider not in ("", "local"):
        env["HERMES_INT_PROVIDER"] = provider
        if api_key:
            env["HERMES_INT_API_KEY"] = api_key
            env.setdefault("OPENAI_API_KEY", api_key)
    return env


def _sync_hermes_skills():
    """Refresh InfinityOS-authored skills in the user's Hermes profile.

    The profile is seeded once, so a new ISO would otherwise keep the old
    `infinity-*` skills forever. Only our own namespaces are overwritten;
    user-created skills are never touched.
    """
    source = os.path.join(HERMES_SEED, "skills")
    target_root = os.path.join(HERMES_HOME, "skills")
    if not os.path.isdir(source):
        return 0
    updated = 0
    try:
        os.makedirs(target_root, exist_ok=True)
    except OSError:
        return 0
    for name in sorted(os.listdir(source)):
        if not name.startswith("infinity-"):
            continue
        src = os.path.join(source, name)
        if not os.path.isdir(src):
            continue
        dst = os.path.join(target_root, name)
        try:
            shutil.copytree(src, dst, dirs_exist_ok=True)
            updated += 1
        except OSError:
            continue
    return updated


def _prepare_hermes(model):
    """Профиль, api_server и модель провайдера — до старта процессов."""
    env = _hermes_env(model)
    env["PYTHONPATH"] = os.pathsep.join([HERMES_MODULE, HERMES_BACKEND])
    script = (
        "import sys\n"
        f"sys.path.insert(0, {HERMES_MODULE!r})\n"
        "from integration import config, provider, launch\n"
        "config.ensure_dirs()\n"
        "config.seed_profile()\n"
        "provider.ensure_provider()\n"
        "launch.ensure_profile()\n"
        "print('HERMES_PREPARED')\n"
    )
    try:
        res = subprocess.run(
            [HERMES_VENV_PY, "-c", script], cwd=HERMES_MODULE, env=env,
            capture_output=True, text=True, timeout=120)
    except (OSError, subprocess.TimeoutExpired) as exc:
        return f"не удалось подготовить Hermes: {exc}"
    if res.returncode != 0:
        detail = (res.stderr or res.stdout or "").strip().splitlines()[-3:]
        return "не удалось подготовить Hermes: " + " / ".join(detail)
    return ""


def sync_hermes_config(restart=False):
    """Push the current AI tab settings into the Hermes profile.

    Modules read shell.json on every request, but Hermes caches model and MCP
    configuration at process start. This rewrites its managed config and,
    when asked, restarts the gateway so local/cloud changes apply live.
    """
    ai = _ai_cfg()
    provider = str(ai.get("provider") or "local").strip().lower()
    if provider not in ("", "local"):
        model = str(ai.get("cloud_model") or ai.get("model") or "gpt-4o-mini").strip()
    else:
        model = _llama_model_id()
    error = _prepare_hermes(model)
    if error:
        return {"ok": False, "error": error, "model": model}
    restarted = False
    if restart:
        status = hermes_status()
        if status.get("running") or status.get("gateway"):
            stop_hermes()
            # The UI and gateway ports can outlive the killed children for a
            # moment; start_hermes() would otherwise see "already running"
            # and keep the old model/base_url.
            for _ in range(30):
                status = hermes_status()
                if not status.get("running") and not status.get("gateway"):
                    break
                time.sleep(0.2)
        started = start_hermes(model)
        restarted = bool(started.get("ok"))
        if not restarted:
            return {"ok": False, "error": started.get("error") or "Hermes не запустился",
                    "model": model, "restarted": False}
    return {"ok": True, "model": model, "provider": provider or "local",
            "base_url": _base_url(), "restarted": restarted}


def _start_hermes_proc(name, args, cwd, env):
    log_path = os.path.join(HERMES_LOG_DIR, name + ".log")
    try:
        log = open(log_path, "ab", buffering=0)
    except OSError:
        log = subprocess.DEVNULL
    try:
        proc = subprocess.Popen(
            args, cwd=cwd, env=env, stdin=subprocess.DEVNULL,
            stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
    finally:
        if log is not subprocess.DEVNULL:
            try:
                log.close()
            except OSError:
                pass
    _hermes_procs[name] = proc
    return proc


# 2.1: /api/ai/status опрашивается панелью каждые 5 с и поповером каждые 4 с.
# Один такой вызов = HTTP /health + hermes_status (2 connect + HTTP) +
# models() (os.walk каталогов моделей). Кэш на 4 с склеивает опросы панели и
# поповера в один замер, не делая индикатор заметно «залипшим».
_STATUS_LOCK = threading.Lock()
_STATUS_CACHE = None
_STATUS_TS = 0.0
_STATUS_TTL = 4.0

# models(): os.walk по каталогам моделей — дорого на большой библиотеке, а
# список меняется только когда пользователь кладёт новый .gguf. Отдельный
# TTL; /api/agent/models и резолв модели перед запуском запрашивают force.
_MODELS_LOCK = threading.Lock()
_MODELS_CACHE = None
_MODELS_TS = 0.0
_MODELS_TTL = 20.0


def invalidate_status():
    global _STATUS_CACHE, _STATUS_TS
    with _STATUS_LOCK:
        _STATUS_CACHE = None
        _STATUS_TS = 0.0


def invalidate_models():
    global _MODELS_CACHE, _MODELS_TS
    with _MODELS_LOCK:
        _MODELS_CACHE = None
        _MODELS_TS = 0.0


# One user unit owns the login-time llama.cpp process.  The AI tab toggles the
# same unit, so a manual start and the autostart cannot run two servers on the
# same port.
LLAMA_UNIT = "infinity-llama.service"


def _systemctl(action, *args, timeout=20):
    command = ["systemctl", "--user", action, *args]
    try:
        proc = subprocess.run(
            command, capture_output=True, text=True, timeout=timeout,
            errors="replace",
        )
    except (OSError, subprocess.SubprocessError) as exc:
        return 1, str(exc)
    output = (proc.stdout or "").strip()
    if not output:
        output = (proc.stderr or "").strip()
    return proc.returncode, output


def _unit_state(action, timeout=4):
    code, output = _systemctl(action, LLAMA_UNIT, timeout=timeout)
    return code == 0 and output.splitlines()[0].strip() if output else False


def _unit_active():
    return bool(_unit_state("is-active"))


def _unit_enabled():
    return bool(_unit_state("is-enabled"))


def autostart_status():
    ai = _ai_cfg()
    provider = str(ai.get("provider") or "local").strip().lower()
    model = ""
    if provider in ("", "local"):
        model = os.path.expanduser(str(ai.get("model") or ""))
    return {
        "ok": True,
        "unit": LLAMA_UNIT,
        "enabled": bool(ai.get("autostart")),
        "unit_enabled": _unit_enabled(),
        "unit_active": _unit_active(),
        "model": model,
        "model_exists": bool(model and os.path.isfile(model)),
        "port": _port(),
    }


def set_autostart(enabled):
    enabled = bool(enabled)
    ai = dict(_ai_cfg())
    ai["autostart"] = enabled
    save_config({"ai": ai})
    _systemctl("daemon-reload", timeout=15)
    action = "enable" if enabled else "disable"
    if enabled and _port_open(_port()) and not _unit_active():
        # A manually started server already owns the port.  Enable the unit for
        # the next login without launching a second process now.
        code, output = _systemctl("enable", LLAMA_UNIT, timeout=20)
    else:
        code, output = _systemctl(action, "--now", LLAMA_UNIT, timeout=40)
    invalidate_status()
    return {
        "ok": True,
        "enabled": enabled,
        "systemctl_ok": code == 0,
        "detail": output,
        **autostart_status(),
    }


def start_autostart_if_enabled():
    """Start the unit after a model was selected, without touching a manual run."""
    ai = _ai_cfg()
    if not bool(ai.get("autostart")):
        return False
    if str(ai.get("provider") or "local").strip().lower() not in ("", "local"):
        return False
    if server_status(force=True).get("running"):
        return True
    code, _output = _systemctl("start", LLAMA_UNIT, timeout=20)
    if code != 0:
        return False
    return _wait_health(_port(), timeout=45)


def run_engine_foreground():
    """ExecStart helper for ``infinity-llama.service``.

    The unit is enabled by the AI tab.  A fresh profile may not have a model
    yet: exiting cleanly keeps the unit inactive instead of failed, and the
    next model selection starts it again.
    """
    ai = _ai_cfg()
    model = os.path.expanduser(str(_resolve_model(ai) or ""))
    if not model or not os.path.isfile(model):
        print("infinity-llama: модель .gguf не выбрана; выберите её на вкладке AI",
              flush=True)
        return 0
    if ai.get("model") != model:
        ai = dict(ai)
        ai["model"] = model
    command = engine_command(ai)
    ensure_dirs()
    # Keep the unit's output in the same file the AI tab reads, so a login
    # start can be diagnosed without opening journalctl.
    try:
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        fd = os.open(str(DATA_DIR / "llama-server.log"),
                     os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o644)
        os.dup2(fd, 1)
        os.dup2(fd, 2)
        os.close(fd)
    except OSError:
        pass
    try:
        os.execvp(command[0], command)
    except OSError as exc:
        print(f"infinity-llama: не удалось запустить llama-server: {exc}",
              flush=True)
        return 1


def hermes_status():
    ui_http = False
    if _port_open(HERMES_UI_PORT):
        try:
            with urllib.request.urlopen(
                    f"http://127.0.0.1:{HERMES_UI_PORT}/api/health", timeout=1.5) as resp:
                ui_http = resp.status == 200
        except Exception:
            ui_http = False
    return {
        "running": _port_open(HERMES_UI_PORT),
        "webui_http": ui_http,
        "gateway": _port_open(HERMES_GW_PORT),
        "ui_port": HERMES_UI_PORT,
        "gateway_port": HERMES_GW_PORT,
        "url": f"http://127.0.0.1:{HERMES_UI_PORT}/",
        "venv": HERMES_VENV_PY,
        "venv_ok": os.access(HERMES_VENV_PY, os.X_OK),
    }


def start_hermes(model=None):
    """Поднимает gateway + web UI Hermes. Возвращается сразу, не ждёт прогрева."""
    with _hermes_lock:
        status = hermes_status()
        if status["running"] and status["gateway"]:
            return {"ok": True, "already": True, **status}
        if not os.access(HERMES_VENV_PY, os.X_OK):
            return {"ok": False, "error": (
                "Hermes не собран: нет venv /opt/infinityos/hermes-venv. "
                "Пересоберите ISO (шаг сборки venv) или запустите подготовку.")}
        if not os.path.isdir(HERMES_BACKEND):
            return {"ok": False, "error": "исходники Hermes не найдены в образе"}
        model_id = str(model or "").strip() or _llama_model_id()
        error = _prepare_hermes(model_id)
        if error:
            return {"ok": False, "error": error}
        env = _hermes_env(model_id)
        env["INFINITY_GW_KEY"] = _hermes_key()
        args_ui = [HERMES_VENV_PY, "-m", "integration.webui"]
        args_gw = [HERMES_VENV_PY, "-m", "hermes_cli.main", "gateway", "run"]
        try:
            ui = _start_hermes_proc("webui", args_ui, HERMES_MODULE, env)
            gw = _start_hermes_proc("gateway", args_gw, HERMES_BACKEND, env)
        except OSError as exc:
            return {"ok": False, "error": f"не удалось запустить Hermes: {exc}"}
        _write_hermes_state({
            "webui_pid": ui.pid,
            "gateway_pid": gw.pid,
            "home": HERMES_HOME,
            "model": model_id,
            "started_at": time.time(),
        })
        invalidate_status()
        return {"ok": True, "starting": True, "model": model_id,
                "url": f"http://127.0.0.1:{HERMES_UI_PORT}/"}


def _kill_hermes_pid(pid, marker):
    if not pid or not _pid_alive(pid):
        return False
    cmd = _cmdline(pid)
    if marker in cmd:
        _kill_pid(pid)
        return True
    return False


def stop_hermes():
    with _hermes_lock:
        for name in ("webui", "gateway"):
            proc = _hermes_procs.pop(name, None)
            if proc is not None and proc.poll() is None:
                try:
                    proc.terminate()
                    proc.wait(timeout=8)
                except Exception:
                    try:
                        proc.kill()
                    except OSError:
                        pass
        state = _read_hermes_state()
        _kill_hermes_pid(state.get("webui_pid"), "integration.webui")
        _kill_hermes_pid(state.get("gateway_pid"), "hermes_cli")
        try:
            os.unlink(HERMES_STATE_FILE)
        except OSError:
            pass
        invalidate_status()
        return True


def _db():
    conn = getattr(_local, "conn", None)
    if conn is None:
        ensure_dirs()
        conn = sqlite3.connect(DATA_DIR / "agent.db")
        conn.row_factory = sqlite3.Row
        conn.executescript(_SCHEMA)
        _local.conn = conn
    return conn


def list_sessions():
    rows = _db().execute("SELECT id, title, updated, messages FROM sessions ORDER BY updated DESC").fetchall()
    result = []
    for row in rows:
        item = dict(row)
        preview = ""
        try:
            messages = json.loads(item.pop("messages", "[]") or "[]")
            for message in messages:
                if isinstance(message, dict) and message.get("role") == "user":
                    preview = str(message.get("content") or "")
                    break
        except ValueError:
            item.pop("messages", None)
        item["preview"] = preview[:120]
        result.append(item)
    return result


def clear_sessions():
    _db().execute("DELETE FROM sessions")
    _db().commit()
    return {"ok": True}


def create_session(title="Новый чат"):
    now = time.time()
    session_id = uuid.uuid4().hex
    db = _db()
    db.execute(
        "INSERT INTO sessions(id, title, created, updated, messages) VALUES (?,?,?,?,?)",
        (session_id, title, now, now, "[]"),
    )
    db.commit()
    return {"id": session_id, "title": title, "updated": now, "messages": []}


def get_session(session_id):
    row = _db().execute("SELECT * FROM sessions WHERE id = ?", (session_id,)).fetchone()
    if not row:
        return None
    data = dict(row)
    data["messages"] = json.loads(data.get("messages") or "[]")
    return data


def save_session(session_id, messages, title=None):
    db = _db()
    if title:
        db.execute(
            "UPDATE sessions SET messages=?, title=?, updated=? WHERE id=?",
            (json.dumps(messages, ensure_ascii=False), title, time.time(), session_id),
        )
    else:
        db.execute(
            "UPDATE sessions SET messages=?, updated=? WHERE id=?",
            (json.dumps(messages, ensure_ascii=False), time.time(), session_id),
        )
    db.commit()
    return get_session(session_id)


def delete_session(session_id):
    db = _db()
    db.execute("DELETE FROM sessions WHERE id = ?", (session_id,))
    db.commit()
    return True


def models(force=False):
    global _MODELS_CACHE, _MODELS_TS
    now = time.time()
    if not force:
        with _MODELS_LOCK:
            if _MODELS_CACHE is not None and now - _MODELS_TS < _MODELS_TTL:
                # Возвращаем копию: вызывающие могут фильтровать список.
                return [dict(item) for item in _MODELS_CACHE]
    config = load_config()
    ai_config = config.get("ai") if isinstance(config.get("ai"), dict) else {}
    agent_config = config.get("agent") if isinstance(config.get("agent"), dict) else {}
    found = []
    seen = set()
    dirs = []
    if ai_config.get("model_dir"):
        dirs.append(str(ai_config["model_dir"]))
    for raw in list(agent_config.get("model_dirs") or []):
        if str(raw) not in dirs:
            dirs.append(str(raw))
    if not dirs:
        dirs.append("~/Models")
    for raw in dirs:
        root = os.path.expanduser(raw)
        if not os.path.isdir(root):
            continue
        for current, subdirs, files in os.walk(root):
            subdirs[:] = [d for d in subdirs if not d.startswith(".")]
            if current[len(root):].count(os.sep) >= 3:
                subdirs[:] = []
            for name in files:
                if not name.lower().endswith(".gguf"):
                    continue
                path = os.path.join(current, name)
                if path in seen:
                    continue
                seen.add(path)
                try:
                    size = os.path.getsize(path)
                except OSError:
                    size = 0
                found.append({"path": path, "name": name, "size": size})
    current = str(ai_config.get("model") or agent_config.get("model") or "")
    if current and os.path.isfile(os.path.expanduser(current)) and os.path.expanduser(current) not in seen:
        found.insert(0, {"path": os.path.expanduser(current), "name": os.path.basename(current),
                         "size": os.path.getsize(os.path.expanduser(current))})
    found.sort(key=lambda m: m["name"].lower())
    with _MODELS_LOCK:
        _MODELS_CACHE = [dict(item) for item in found]
        _MODELS_TS = now
    return found


def _ai_cfg():
    cfg = load_config()
    ai = dict(cfg.get("ai") or {})
    agent = dict(cfg.get("agent") or {})
    # AI-вкладка центра настроек главнее старых полей agent.*
    for key in ("model", "port", "temperature", "max_tokens"):
        if not ai.get(key) and agent.get(key):
            ai[key] = agent[key]
    return ai


def _port():
    try:
        return int(_ai_cfg().get("port") or 8091)
    except (TypeError, ValueError):
        return 8091


def _base_url():
    ai = _ai_cfg()
    provider = str(ai.get("provider") or "local").strip().lower()
    if provider not in ("", "local"):
        cloud = str(ai.get("base_url") or "").strip().rstrip("/")
        if cloud:
            return cloud
    url = str(ai.get("url") or "").strip().rstrip("/")
    if not url:
        url = f"http://127.0.0.1:{_port()}/v1"
    return url


def _resolve_model(ai=None):
    """Model id: local .gguf path or the cloud model name."""
    ai = ai if isinstance(ai, dict) else _ai_cfg()
    provider = str(ai.get("provider") or "local").strip().lower()
    if provider not in ("", "local"):
        return str(ai.get("cloud_model") or ai.get("model") or "gpt-4o-mini").strip()
    model = os.path.expanduser(str(ai.get("model") or ""))
    if not model or not os.path.isfile(model):
        # Запуск — редкая операция, здесь кэш моделей не нужен: пользователь
        # мог только что скопировать .gguf и сразу нажать «Запустить».
        found = models(force=True)
        if found:
            model = found[0]["path"]
    return model if model and os.path.isfile(model) else ""


def engine_command(ai=None):
    """argv будущего llama-server — тот же, что собирает start_server()."""
    ai = dict(ai if isinstance(ai, dict) else _ai_cfg())
    try:
        port = int(ai.get("port") or 8091)
    except (TypeError, ValueError):
        port = 8091

    def _int(key, dflt, low=None, high=None):
        try:
            value = int(float(ai.get(key) if ai.get(key) is not None else dflt))
        except (TypeError, ValueError):
            value = dflt
        if low is not None:
            value = max(low, value)
        if high is not None:
            value = min(high, value)
        return value

    def _float(key, dflt, low=None, high=None):
        try:
            value = float(ai.get(key) if ai.get(key) is not None else dflt)
        except (TypeError, ValueError):
            value = dflt
        if low is not None:
            value = max(low, value)
        if high is not None:
            value = min(high, value)
        return value

    ctx = _int("ctx", 8192, 512)
    gpu = _int("gpu_layers", 99, 0)
    threads = _int("threads", 0, 0)
    batch = _int("batch", 2048, 32)
    ubatch = _int("ubatch", 512, 32)
    parallel = _int("parallel", 1, 1, 64)
    top_k = _int("top_k", 40, 0)
    seed = _int("seed", -1)
    top_p = _float("top_p", 0.95, 0.0, 1.0)
    repeat_penalty = _float("repeat_penalty", 1.1, 0.0, 4.0)
    # Дополнительные параметры сэмплинга и движка (перенесены из эталона):
    # раньше панель показывала их, но в argv они не попадали.
    temperature = _float("temperature", 0.8, 0.0, 2.0)
    min_p = _float("min_p", 0.05, 0.0, 1.0)
    typical_p = _float("typical_p", 1.0, 0.0, 1.0)
    repeat_last_n = _int("repeat_last_n", 64, -1)
    threads_batch = _int("threads_batch", -1, -1)
    threads_http = _int("threads_http", 0, 0)
    cache_k = str(ai.get("cache_type_k") or "").strip()
    cache_v = str(ai.get("cache_type_v") or "").strip()
    flash = str(ai.get("flash_attn") or "auto").lower()
    # b12678 replaced --mlock/--no-mmap with --load-mode.  Map the old
    # booleans so existing profiles keep working after the package update.
    load_mode = str(ai.get("load_mode") or "").strip().lower()
    if load_mode not in ("auto", "mmap", "mlock", "mmap+mlock", "none"):
        if ai.get("mlock") and ai.get("no_mmap"):
            load_mode = "mlock"
        elif ai.get("mlock"):
            load_mode = "mmap+mlock"
        elif ai.get("no_mmap"):
            load_mode = "none"
        else:
            load_mode = "auto"
    # Дополнительные флаги llama.cpp b12678 (сверено с `llama-server --help`
    # из пакета llama.cpp-vulkan-bin). Всё, что не вынесено в отдельные поля,
    # можно дописать в «Любые другие флаги» (custom_cmd).
    mmproj = str(ai.get("mmproj") or "").strip()
    warmup = bool(ai.get("warmup", True))
    no_kv_offload = bool(ai.get("no_kv_offload"))
    kv_unified = bool(ai.get("kv_unified"))
    cache_reuse = _int("cache_reuse", 0, 0)
    no_context_shift = bool(ai.get("no_context_shift"))
    swa_full = bool(ai.get("swa_full"))
    n_predict = _int("n_predict", -1)
    keep = _int("keep", 0, 0)
    alias = str(ai.get("alias") or "").strip()
    server_key = str(ai.get("server_api_key") or "").strip()
    server_timeout = _int("server_timeout", 600, 1)
    metrics = bool(ai.get("metrics"))
    slots = bool(ai.get("slots", True))
    no_webui = bool(ai.get("no_webui"))
    numa = str(ai.get("numa") or "").strip().lower()
    tensor_split = str(ai.get("tensor_split") or "").strip()
    main_gpu = _int("main_gpu", 0, 0)
    split_mode = str(ai.get("split_mode") or "").strip().lower()
    prio = _int("prio", 0, 0)
    prio_batch = _int("prio_batch", 0, 0)
    rope_scaling = str(ai.get("rope_scaling") or "").strip().lower()
    rope_freq_base = _float("rope_freq_base", 0.0, 0.0)
    rope_freq_scale = _float("rope_freq_scale", 0.0, 0.0)
    reasoning_budget = _int("reasoning_budget", -1)
    dynatemp_range = _float("dynatemp_range", 0.0, 0.0)
    dynatemp_exp = _float("dynatemp_exp", 1.0, 0.0)
    xtc_probability = _float("xtc_probability", 0.0, 0.0, 1.0)
    xtc_threshold = _float("xtc_threshold", 0.1, 0.0, 1.0)
    ignore_eos = bool(ai.get("ignore_eos"))
    model = _resolve_model(ai) or "<модель не выбрана>"
    cmd = [
        "llama-server", "-m", model, "--host", "127.0.0.1", "--port", str(port),
        "-ngl", str(gpu), "--ctx-size", str(ctx), "--parallel", str(parallel),
        "--batch-size", str(batch), "--ubatch-size", str(ubatch),
        "--top-k", str(top_k), "--top-p", "%g" % top_p,
        "--repeat-penalty", "%g" % repeat_penalty,
        "--temp", "%g" % temperature,
    ]
    # Как в эталоне: значения по умолчанию не передаём, чтобы не перебивать
    # собственные дефолты llama-server. Флаг «typical» называется
    # --typical-p (не --typical), иначе сервер падает с «invalid argument».
    if min_p != 0.05:
        cmd += ["--min-p", "%g" % min_p]
    if typical_p != 1.0:
        cmd += ["--typical-p", "%g" % typical_p]
    if repeat_last_n != 64:
        cmd += ["--repeat-last-n", str(repeat_last_n)]
    if seed >= 0:
        cmd += ["--seed", str(seed)]
    if threads:
        cmd += ["-t", str(threads)]
    if threads_batch > 0:
        cmd += ["-tb", str(threads_batch)]
    if threads_http > 0:
        cmd += ["--threads-http", str(threads_http)]
    if cache_k:
        cmd += ["--cache-type-k", cache_k]
    if cache_v:
        cmd += ["--cache-type-v", cache_v]
    if not bool(ai.get("cont_batching", True)):
        cmd += ["--no-cont-batching"]
    if bool(ai.get("jinja", True)):
        cmd += ["--jinja"]
    if flash in ("on", "true", "1"):
        cmd += ["--flash-attn", "on"]
    elif flash in ("off", "false", "0"):
        cmd += ["--flash-attn", "off"]
    else:
        cmd += ["--flash-attn", "auto"]
    if load_mode != "auto":
        cmd += ["--load-mode", load_mode]
    if mmproj:
        cmd += ["--mmproj", mmproj]
    if not warmup:
        cmd += ["--no-warmup"]
    if no_kv_offload:
        cmd += ["--no-kv-offload"]
    if kv_unified:
        cmd += ["--kv-unified"]
    if cache_reuse > 0:
        cmd += ["--cache-reuse", str(cache_reuse)]
    if no_context_shift:
        cmd += ["--no-context-shift"]
    if swa_full:
        cmd += ["--swa-full"]
    if n_predict >= 0:
        cmd += ["--n-predict", str(n_predict)]
    if keep > 0:
        cmd += ["--keep", str(keep)]
    if alias:
        cmd += ["--alias", alias]
    if server_key:
        cmd += ["--api-key", server_key]
    if server_timeout != 600:
        cmd += ["--timeout", str(server_timeout)]
    if metrics:
        cmd += ["--metrics"]
    if not slots:
        cmd += ["--no-slots"]
    if no_webui:
        cmd += ["--no-webui"]
    if numa in ("distribute", "isolate", "numactl"):
        cmd += ["--numa", numa]
    if tensor_split:
        cmd += ["--tensor-split", tensor_split]
    if main_gpu > 0:
        cmd += ["--main-gpu", str(main_gpu)]
    if split_mode in ("none", "layer", "row"):
        cmd += ["--split-mode", split_mode]
    if prio > 0:
        cmd += ["--prio", str(prio)]
    if prio_batch > 0:
        cmd += ["--prio-batch", str(prio_batch)]
    if rope_scaling in ("none", "linear", "yarn"):
        cmd += ["--rope-scaling", rope_scaling]
    if rope_freq_base > 0:
        cmd += ["--rope-freq-base", "%g" % rope_freq_base]
    if rope_freq_scale > 0:
        cmd += ["--rope-freq-scale", "%g" % rope_freq_scale]
    if reasoning_budget >= 0:
        cmd += ["--reasoning-budget", str(reasoning_budget)]
    if dynatemp_range > 0:
        cmd += ["--dynatemp-range", "%g" % dynatemp_range]
    if dynatemp_exp != 1.0:
        cmd += ["--dynatemp-exp", "%g" % dynatemp_exp]
    if xtc_probability > 0:
        cmd += ["--xtc-probability", "%g" % xtc_probability]
    if xtc_threshold != 0.1:
        cmd += ["--xtc-threshold", "%g" % xtc_threshold]
    if ignore_eos:
        cmd += ["--ignore-eos"]
    # Произвольные флаги llama.cpp из поля «Любые другие флаги». Это настоящий
    # passthrough в argv (как cfgCustomCmd в эталоне), а не заглушка: любую
    # опору llama-server можно задать, даже если её нет отдельным полем.
    custom = str(ai.get("custom_cmd") or "").strip()
    if custom:
        try:
            cmd += shlex.split(custom)
        except ValueError:
            pass
    return cmd


def command_preview(overrides=None):
    """Команда запуска одной строкой для центра настроек."""
    import shlex
    ai = _ai_cfg()
    if isinstance(overrides, dict):
        for key in ("model", "port", "ctx", "gpu_layers", "threads", "batch",
                    "ubatch", "parallel", "flash_attn", "mlock", "no_mmap",
                    "top_p", "top_k", "repeat_penalty", "seed", "temperature",
                    "min_p", "typical_p", "repeat_last_n", "threads_batch",
                    "threads_http", "cache_type_k", "cache_type_v",
                    "cont_batching", "jinja", "custom_cmd",
                    "mmproj", "warmup", "no_kv_offload", "kv_unified",
                    "cache_reuse", "load_mode", "no_context_shift",
                    "swa_full", "n_predict", "keep", "alias", "server_api_key",
                    "server_timeout", "metrics", "slots", "no_webui", "numa",
                    "tensor_split", "main_gpu", "split_mode", "prio",
                    "prio_batch", "rope_scaling", "rope_freq_base",
                    "rope_freq_scale", "reasoning_budget", "dynatemp_range",
                    "dynatemp_exp", "xtc_probability", "xtc_threshold",
                    "ignore_eos"):
            value = overrides.get(key)
            if value not in (None, ""):
                ai[key] = value
    return " ".join(shlex.quote(part) for part in engine_command(ai))


def engine_log(lines=120):
    """Хвост DATA_DIR/llama-server.log (без чтения всего файла)."""
    path = DATA_DIR / "llama-server.log"
    result = {"ok": True, "path": str(path), "lines": [], "exists": False}
    if not os.path.isfile(path):
        return result
    try:
        size = os.path.getsize(path)
        with open(path, "rb") as fh:
            if size > 65536:
                fh.seek(-65536, os.SEEK_END)
            raw = fh.read()
    except OSError as exc:
        return {"ok": False, "error": str(exc), "path": str(path), "lines": []}
    try:
        lines = max(1, int(lines))
    except (TypeError, ValueError):
        lines = 120
    result["lines"] = raw.decode("utf-8", "replace").splitlines()[-lines:]
    result["exists"] = True
    return result


_HELP_CACHE = {"text": "", "at": 0.0, "binary": ""}


def engine_help(refresh=False):
    """Полный `llama-server --help` — для вкладки «Все флаги».

    Список флагов зависит от версии llama.cpp, поэтому не хардкодим его в
    интерфейсе: показываем то, что реально поддерживает установленный бинарь.
    Результат кэшируется на час; `refresh=True` перечитывает.
    """
    binary = shutil.which("llama-server") or ""
    now = time.time()
    if (not refresh and _HELP_CACHE["text"]
            and now - _HELP_CACHE["at"] < 3600
            and _HELP_CACHE["binary"] == binary):
        return {"ok": True, "text": _HELP_CACHE["text"],
                "binary": _HELP_CACHE["binary"], "cached": True}
    if not binary:
        return {"ok": False, "text": "", "binary": "",
                "error": "llama-server не найден в PATH"}
    try:
        proc = subprocess.run([binary, "--help"], capture_output=True,
                              text=True, timeout=15)
        text = (proc.stdout or "") + (proc.stderr or "")
    except Exception as exc:
        return {"ok": False, "text": "", "binary": binary,
                "error": "не удалось получить --help: %s" % exc}
    _HELP_CACHE.update({"text": text, "at": now, "binary": binary})
    return {"ok": True, "text": text, "binary": binary, "cached": False}


def server_status(force=False):
    global _STATUS_CACHE, _STATUS_TS
    now = time.time()
    if not force:
        with _STATUS_LOCK:
            if _STATUS_CACHE is not None and now - _STATUS_TS < _STATUS_TTL:
                return dict(_STATUS_CACHE)
    port = _port()
    status = {"running": False, "port": port}
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/health", timeout=1.2) as resp:
            body = resp.read(400).decode("utf-8", "replace")
            status = {"running": resp.status == 200, "port": port, "health": body}
    except Exception:
        pass
    status["hermes"] = hermes_status()
    with _STATUS_LOCK:
        _STATUS_CACHE = status
        _STATUS_TS = now
    return dict(status)


def _wait_health(port, timeout=90):
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/health", timeout=1.0) as resp:
                if resp.status == 200:
                    return True
        except Exception:
            time.sleep(0.5)
    return False


def start_server(model_path=None):
    global _process
    with _lock:
        invalidate_status()
        status = server_status()
        if status.get("running"):
            return {"ok": True, "already": True, "port": status["port"]}
        ai = _ai_cfg()
        port = _port()
        model = os.path.expanduser(str(model_path or _resolve_model(ai) or ""))
        if not model or not os.path.isfile(model):
            # Настройка может быть пустой (свежий профиль), хотя модели уже
            # лежат в ~/Models. Берём первую найденную, чтобы агент запускался
            # из коробки, а не требовал ручного выбора в центре управления.
            return {"ok": False, "error": "Модель .gguf не найдена. Укажите путь на вкладке AI в центре настроек."}
        # An enabled login unit owns the port.  Start that unit instead of
        # spawning a second llama-server behind systemd's back.
        if model_path is None and _unit_enabled():
            code, output = _systemctl("start", LLAMA_UNIT, timeout=20)
            if code == 0 and _wait_health(port, timeout=45):
                hermes = sync_hermes_config(restart=True)
                return {"ok": True, "port": port, "model": model,
                        "hermes": hermes, "unit": LLAMA_UNIT,
                        **({"hermes_error": hermes["error"]}
                           if not hermes.get("ok") else {})}
            # Fall through to the foreground spawn when the unit could not
            # start (for example, no systemd user session in a test VM).
        ensure_dirs()
        log_path = DATA_DIR / "llama-server.log"
        log = open(log_path, "ab")
        if model_path:
            ai = dict(ai)
            ai["model"] = model
        cmd = engine_command(ai)
        _process = subprocess.Popen(
            cmd,
            stdin=subprocess.DEVNULL, stdout=log, stderr=log,
            start_new_session=True,
        )
        _write_pidfile(_process.pid)
        if _wait_health(port):
            # Restart Hermes so the gateway picks up the model that just
            # became available, even if it had been started earlier by the
            # AI app's lazy gateway bootstrap.
            hermes = sync_hermes_config(restart=True)
            return {"ok": True, "port": port, "model": model,
                    "hermes": hermes, **({"hermes_error": hermes["error"]}
                                         if not hermes.get("ok") else {})}
        return {"ok": False, "error": f"llama-server не поднялся за 90 с. Лог: {log_path}"}


def stop_server():
    global _process
    with _lock:
        stop_hermes()
        if _unit_active():
            _systemctl("stop", LLAMA_UNIT, timeout=20)
        if _process and _process.poll() is None:
            _process.terminate()
            try:
                _process.wait(timeout=8)
            except subprocess.TimeoutExpired:
                _process.kill()
        else:
            # Сервер мог быть запущен другим экземпляром оболочки. Закрываем
            # только свой процесс по pid-файлу, не трогая чужие llama-server.
            pid, owner = _read_pidfile()
            if pid and owner == os.getpid() and pid != os.getpid() and \
                    "llama-server" in _cmdline(pid):
                _kill_pid(pid)
        _process = None
        _drop_pidfile()
        # Индикатор панели должен погаснуть сразу, а не через TTL кэша.
        invalidate_status()
        return True


def chat_stream(messages, temperature=0.7, max_tokens=2048, knowledge_query=""):
    """Генератор SSE-строк от llama-server (URL берётся из вкладки AI).

    ``knowledge_query`` lets callers keep a profile/system prefix while still
    searching the knowledge base by the actual user message.
    """
    messages = list(messages or [])
    # Последний вопрос пользователя — по нему ищем контекст в базе знаний.
    question = str(knowledge_query or "").strip()
    if not question:
        for msg in reversed(messages):
            if isinstance(msg, dict) and msg.get("role") == "user":
                question = str(msg.get("content") or "")
                break
    if question:
        try:
            _hint, context_msgs, _sources = _system_with_knowledge(question)
            if context_msgs:
                system_index = next(
                    (index for index, message in enumerate(messages)
                     if isinstance(message, dict) and message.get("role") == "system"),
                    -1,
                )
                if system_index >= 0:
                    extra = "\n\n".join(
                        str(message.get("content") or "")
                        for message in context_msgs
                        if isinstance(message, dict) and message.get("role") == "system"
                    ).strip()
                    if extra:
                        messages[system_index] = {
                            **messages[system_index],
                            "content": (
                                str(messages[system_index].get("content") or "")
                                + "\n\n" + extra
                            ).strip(),
                        }
                else:
                    messages = context_msgs + messages
        except Exception:
            pass
    parsed = urllib.parse.urlparse(_base_url())
    host = parsed.hostname or "127.0.0.1"
    port = parsed.port or (443 if parsed.scheme == "https" else 8091)
    path = (parsed.path or "/v1").rstrip("/") + "/chat/completions"
    ai = _ai_cfg()
    model = _resolve_model(ai)
    headers = {"Content-Type": "application/json"}
    api_key = str(ai.get("api_key") or "").strip()
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    payload = json.dumps({
        "messages": messages,
        "stream": True,
        **({"model": model} if model else {}),
        "temperature": temperature,
        "max_tokens": max_tokens,
    }).encode("utf-8")
    if parsed.scheme == "https":
        conn = http.client.HTTPSConnection(host, port, timeout=600)
    else:
        conn = http.client.HTTPConnection(host, port, timeout=600)
    try:
        conn.request("POST", path, body=payload, headers=headers)
        response = conn.getresponse()
        if response.status != 200:
            detail = response.read(500).decode("utf-8", "replace")
            yield f"data: {json.dumps({'error': detail}, ensure_ascii=False)}\n\n"
            return
        while True:
            line = response.readline()
            if not line:
                break
            text = line.decode("utf-8", "replace").strip()
            if not text:
                continue
            if text.startswith("data:"):
                yield text + "\n\n"
            else:
                yield f"data: {text}\n\n"
        yield "data: [DONE]\n\n"
    except Exception as exc:
        yield f"data: {json.dumps({'error': str(exc)}, ensure_ascii=False)}\n\n"
    finally:
        try:
            conn.close()
        except Exception:
            pass

# ─────────────────── API эталонного интерфейса агента ───────────────────
import hashlib


def _state_path(name):
    ensure_dirs()
    return os.path.join(str(DATA_DIR), name)


def _read_state(name, default):
    try:
        with open(_state_path(name), "r", encoding="utf-8") as fh:
            data = json.load(fh)
            if isinstance(data, dict):
                return data
    except (OSError, ValueError):
        pass
    return dict(default)


def _write_state(name, data):
    try:
        path = _state_path(name)
        tmp = path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump(data, fh, ensure_ascii=False, indent=2)
        os.replace(tmp, path)
    except OSError:
        pass


_MEMORY_KEYS = ("facts", "preferences", "lessons_learned", "created_tools")


def memory_all():
    data = _read_state("agent_memory.json", {})
    return {key: list(data.get(key) or []) for key in _MEMORY_KEYS}


def memory_action(payload):
    payload = payload if isinstance(payload, dict) else {}
    action = str(payload.get("action") or "").lower()
    data = memory_all()
    if action == "clear":
        data = {key: [] for key in _MEMORY_KEYS}
    else:
        key = payload.get("key") or "facts"
        if key not in data:
            return {"ok": False, "error": "Неизвестный раздел памяти"}
        items = data[key]
        if action == "add":
            text = str(payload.get("value") or "").strip()
            if text:
                items.append({"text": text, "timestamp": time.time(),
                              "priority": payload.get("priority") or "normal"})
        elif action == "update":
            try:
                idx = int(payload.get("idx"))
            except (TypeError, ValueError):
                idx = -1
            if 0 <= idx < len(items):
                items[idx] = {"text": str(payload.get("value") or ""),
                              "timestamp": time.time(),
                              "priority": payload.get("priority") or "normal"}
        elif action == "delete":
            try:
                idx = int(payload.get("idx"))
                if 0 <= idx < len(items):
                    items.pop(idx)
            except (TypeError, ValueError):
                pass
        data[key] = items
    _write_state("agent_memory.json", data)
    return {"ok": True, **data}


def global_memory(query=""):
    data = _read_state("agent_global_memory.json", {"records": []})
    records = [r for r in (data.get("records") or []) if isinstance(r, dict)]
    term = str(query or "").strip().lower()
    if term:
        records = [r for r in records if term in str(r.get("text") or "").lower()]
    records.sort(key=lambda r: r.get("time") or 0, reverse=True)
    return {"records": records[:200],
            "stats": {"l2_backend": "json", "l2_collection": "infinity_memory",
                      "l2_records_file": len(data.get("records") or [])}}


def global_memory_delete(ts):
    data = _read_state("agent_global_memory.json", {"records": []})
    try:
        ts = float(ts)
    except (TypeError, ValueError):
        return {"ok": False}
    data["records"] = [r for r in (data.get("records") or [])
                       if float(r.get("time") or 0) != ts]
    _write_state("agent_global_memory.json", data)
    return {"ok": True}


def list_todos():
    return _read_state("agent_todos.json", {"todos": []}).get("todos") or []


def todo_stats():
    todos = list_todos()
    return {
        "pending": len([t for t in todos if t.get("status") == "pending"]),
        "in_progress": len([t for t in todos if t.get("status") == "in_progress"]),
        "completed": len([t for t in todos if t.get("status") == "completed"]),
        "total": len(todos),
    }


def todo_add(title, priority="normal"):
    data = _read_state("agent_todos.json", {"todos": []})
    item = {"id": uuid.uuid4().hex[:10], "title": str(title),
            "priority": priority or "normal", "status": "pending",
            "created": time.time()}
    data.setdefault("todos", []).append(item)
    _write_state("agent_todos.json", data)
    return {"ok": True, "todo": item}


def todo_update(todo_id, patch):
    data = _read_state("agent_todos.json", {"todos": []})
    for todo in data.get("todos") or []:
        if todo.get("id") == todo_id:
            for key in ("status", "title", "priority"):
                if key in (patch or {}):
                    todo[key] = patch[key]
            _write_state("agent_todos.json", data)
            return {"ok": True, "todo": todo}
    return {"ok": False, "error": "Задача не найдена"}


def todo_delete(todo_id):
    data = _read_state("agent_todos.json", {"todos": []})
    data["todos"] = [t for t in (data.get("todos") or [])
                     if t.get("id") != todo_id]
    _write_state("agent_todos.json", data)
    return {"ok": True}


def _parse_when(when, now=None):
    """Разобрать «через 5 минут», «каждые 2 часа», «каждый день в 10:00»."""
    import re as _re
    now = now or time.time()
    text = str(when or "").strip().lower()
    if not text:
        return "once", 0, now + 300
    m = _re.search(r"через\s+(\d+)\s*(минут|мин|час|ч|день|дн)", text)
    if m:
        amount = int(m.group(1))
        unit = m.group(2)
        seconds = amount * (3600 if unit.startswith(("час", "ч")) else 86400 if unit.startswith(("ден", "дн")) else 60)
        return "once", 0, now + seconds
    m = _re.search(r"каждые\s+(\d+)\s*(минут|мин|час|ч|день|дн)", text)
    if m:
        amount = int(m.group(1))
        unit = m.group(2)
        minutes = amount * (60 if unit.startswith(("час", "ч")) else 1440 if unit.startswith(("ден", "дн")) else 1)
        return "interval", minutes, now + minutes * 60
    m = _re.search(r"каждый\s+день\s+(?:в\s+)?(\d{1,2}):(\d{2})", text)
    if m:
        import datetime as _dt
        today = _dt.datetime.now()
        target = today.replace(hour=int(m.group(1)) % 24, minute=int(m.group(2)) % 60,
                               second=0, microsecond=0)
        ts = target.timestamp()
        if ts <= now:
            ts += 86400
        return "interval", 1440, ts
    return "once", 0, now + 300


def scheduled_tasks():
    return _read_state("agent_scheduled.json", {"tasks": []}).get("tasks") or []


def scheduled_summary():
    tasks = scheduled_tasks()
    return {
        "pending": len([t for t in tasks if t.get("status") in ("pending", "running")]),
        "completed": len([t for t in tasks if t.get("status") == "completed"]),
        "failed": len([t for t in tasks if t.get("status") == "failed"]),
    }


def scheduled_add(prompt, when, model=""):
    data = _read_state("agent_scheduled.json", {"tasks": []})
    run_type, interval, next_run = _parse_when(when)
    item = {"id": uuid.uuid4().hex[:10], "prompt": str(prompt), "when": str(when or ""),
            "run_type": run_type, "interval_minutes": interval,
            "run_at": next_run, "next_run": next_run, "status": "pending",
            "last_result": "", "model": model or "", "created": time.time()}
    data.setdefault("tasks", []).append(item)
    _write_state("agent_scheduled.json", data)
    return {"ok": True, "task": item}


def scheduled_delete(task_id):
    data = _read_state("agent_scheduled.json", {"tasks": []})
    data["tasks"] = [t for t in (data.get("tasks") or [])
                     if t.get("id") != task_id]
    _write_state("agent_scheduled.json", data)
    return {"ok": True}


# Legacy descriptive placeholders. Real executable tools now come from
# shell/mcp_server.py (Store, Snapshots, Docker, Media, Books, ZIM, Calendar,
# Knowledge, files and shell customisation); this map is intentionally empty
# so the control centre cannot advertise a tool that does nothing.
_TOOLS_DEFAULT = {}


# ─────────────────────── поиск по базе знаний (Qdrant) ───────────────────────
def knowledge_context(question, limit=5, sources=None):
    """Возвращает (контекст, источники) из локальной базы знаний.

    Используется и полноценным чатом агента, и мини-виджетом: если Qdrant
    установлен и в нём есть материалы, ответ модели опирается на них.
    По умолчанию ищем только в источниках, включённых в центре управления
    (Qdrant → «Источники индексации»); ``sources`` позволяет задать список
    явно. Любые ошибки здесь не должны ломать чат — тихо возвращаем пусто.
    """
    text = str(question or "").strip()
    if not text:
        return "", []
    try:
        from . import knowledge
        if not knowledge.ensure_running(timeout=10.0):
            return "", []
        if sources is None:
            try:
                sources = knowledge.selected_sources()
            except Exception:
                sources = None
        context, hits = knowledge.context_for(text, limit=limit,
                                              sources=sources)
        items = []
        for number, hit in enumerate(hits, 1):
            items.append({
                "n": number,
                "title": hit.get("title") or "",
                "source": hit.get("source") or "",
                "label": hit.get("label") or "",
                "doc": hit.get("doc") or "",
                "chunk": hit.get("chunk"),
                "score": round(float(hit.get("score") or 0), 3),
                "snippet": str(hit.get("text") or "")[:220],
            })
        return context or "", items
    except Exception:
        return "", []


def _system_with_knowledge(question):
    """Системная подсказка с извлечённым контекстом и правилами ответа."""
    context, sources = knowledge_context(question)
    base = ("Ты — Infinity Agent, локальный ассистент в Infinity OS. "
            "Отвечай по-русски, кратко и по делу. Если используешь материалы "
            "из базы знаний, ссылайся на их номера в квадратных скобках.")
    if not context:
        return base, [], sources
    hint = ("\n\nНиже — фрагменты из локальной базы знаний пользователя. "
            "Опирайся на них, если они относятся к вопросу; не выдумывай факты, "
            "которых там нет. Ссылайся на использованные фрагменты номерами "
            "в квадратных скобках, например [1].\n\n" + context)
    return base + hint, [{"role": "system", "content": base + hint}], sources



def _tools_dir():
    path = os.path.join(str(DATA_DIR), "agent_tools")
    try:
        os.makedirs(path, exist_ok=True)
    except OSError:
        pass
    return path


def tools_list():
    items = []
    seen = set()
    # Real executable tools exposed to Hermes/custom MCP clients. Keeping them
    # in the same list as user tools makes the control centre honest: these
    # entries can actually be called, unlike the old descriptive placeholders.
    try:
        from . import mcp_server
        for tool in mcp_server.TOOLS:
            name = str(tool.get("name") or "")
            if not name:
                continue
            seen.add(name)
            items.append({"name": name,
                          "description": str(tool.get("description") or ""),
                          "file": "MCP:" + name})
    except Exception:
        pass
    for name, desc in _TOOLS_DEFAULT.items():
        if name in seen:
            continue
        items.append({"name": name, "description": desc, "file": "встроенный"})
    try:
        for name in sorted(os.listdir(_tools_dir())):
            if not name.endswith(".py"):
                continue
            path = os.path.join(_tools_dir(), name)
            desc = ""
            try:
                with open(path, "r", encoding="utf-8", errors="replace") as fh:
                    first = fh.readline().strip()
                if first.startswith(('"""', "'''")):
                    desc = first.strip("\"'")
            except OSError:
                pass
            items.append({"name": name[:-3], "description": desc or "Пользовательский инструмент",
                          "file": path})
    except OSError:
        pass
    return items


def tool_code(index):
    try:
        tool = tools_list()[int(index)]
    except (ValueError, TypeError, IndexError):
        return {"error": "Инструмент не найден"}
    path = tool.get("file")
    if isinstance(path, str) and path.startswith("MCP:"):
        try:
            from . import mcp_server
            name = path[4:]
            spec = next((item for item in mcp_server.TOOLS
                         if item.get("name") == name), None)
            if spec:
                return {"name": name + ".json",
                        "code": json.dumps(spec, ensure_ascii=False, indent=2)}
        except Exception:
            pass
        return {"name": tool["name"] + ".json",
                "code": json.dumps({"name": tool["name"],
                                    "description": tool.get("description", "")},
                                   ensure_ascii=False, indent=2)}
    if path == "встроенный" or not os.path.isfile(path):
        return {"name": tool["name"] + ".py",
                "code": "\"\"\"%s\"\"\"\n# Встроенный инструмент Infinity OS\n" % tool.get("description", "")}
    with open(path, "r", encoding="utf-8", errors="replace") as fh:
        return {"name": os.path.basename(path), "code": fh.read()}


def tool_import(name, code):
    name = os.path.basename(str(name or "tool.py"))
    if not name.endswith(".py"):
        name += ".py"
    try:
        with open(os.path.join(_tools_dir(), name), "w", encoding="utf-8") as fh:
            fh.write(str(code or ""))
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": True, "name": name}


def tool_delete(index):
    try:
        tool = tools_list()[int(index)]
    except (ValueError, TypeError, IndexError):
        return {"ok": False}
    path = tool.get("file")
    if isinstance(path, str) and path.startswith("MCP:"):
        return {"ok": False, "error": "MCP-инструмент управляется оболочкой"}
    if path and path != "встроенный" and os.path.isfile(path):
        try:
            os.unlink(path)
        except OSError:
            return {"ok": False}
    return {"ok": True}


def sudo_status():
    data = _read_state("agent_sudo.json", {})
    return {"has_password": bool(data.get("hash"))}


def sudo_set(password):
    password = str(password or "")
    if not password:
        return {"ok": False, "error": "Пустой пароль"}
    _write_state("agent_sudo.json",
                 {"hash": hashlib.sha256(password.encode("utf-8")).hexdigest()})
    return {"ok": True}


def sudo_clear():
    _write_state("agent_sudo.json", {})
    return {"ok": True}


def folders():
    home = os.path.expanduser("~")
    names = ("", "Документы", "Загрузки", "Рабочий стол", "Изображения",
             "Музыка", "Видео", "Downloads", "Documents", "Desktop", "Pictures")
    result, seen = [], set()
    for name in names:
        path = os.path.join(home, name) if name else home
        if not os.path.isdir(path) or path in seen:
            continue
        seen.add(path)
        result.append({"name": name or "Домашняя папка", "path": path})
    return result


def files_list(folder):
    folder = os.path.abspath(os.path.expanduser(str(folder or "")))
    if not folder or not os.path.isdir(folder):
        return {"files": [], "error": "Каталог не найден"}
    items = []
    try:
        for name in sorted(os.listdir(folder), key=lambda n: (not os.path.isdir(os.path.join(folder, n)), n.lower()))[:300]:
            path = os.path.join(folder, name)
            try:
                is_dir = os.path.isdir(path)
                size = 0 if is_dir else os.path.getsize(path)
            except OSError:
                continue
            items.append({"name": name, "path": path, "is_dir": is_dir,
                          "size": size, "ext": os.path.splitext(name)[1].lower()})
    except OSError as exc:
        return {"files": [], "error": str(exc)}
    return {"files": items, "folder": folder}


def file_read(path):
    path = os.path.abspath(os.path.expanduser(str(path or "")))
    home = os.path.expanduser("~")
    if not (path == home or path.startswith(home + os.sep) or path.startswith("/tmp")):
        return {"error": "Доступ ограничен домашним каталогом"}
    if not os.path.isfile(path):
        return {"error": "Файл не найден"}
    try:
        if os.path.getsize(path) > 2 * 1024 * 1024:
            return {"error": "Файл слишком большой для просмотра"}
        with open(path, "r", encoding="utf-8", errors="replace") as fh:
            return {"content": fh.read(), "path": path}
    except OSError as exc:
        return {"error": str(exc)}


_DREAMS_DEFAULT = {"dreams": [], "settings": {
    "dreams_enabled": True, "dreams_model": "gemma-3-4b-it"}}


def dreams_state():
    data = _read_state("agent_dreams.json", _DREAMS_DEFAULT)
    data.setdefault("settings", dict(_DREAMS_DEFAULT["settings"]))
    data.setdefault("dreams", [])
    return data


def dreams_history(limit=10):
    data = dreams_state()
    dreams = list(data.get("dreams") or [])
    dreams.sort(key=lambda d: d.get("time") or 0, reverse=True)
    dreams = dreams[:int(limit or 10)]
    insights = sum(len(d.get("insights") or []) for d in dreams)
    return {"success": True, "dreams": dreams, "total_dreams": len(dreams),
            "total_insights": insights, "total_evolutions": 0}


def dreams_settings():
    data = dreams_state()
    return {"success": True, **data.get("settings", {})}


def dreams_set(patch):
    data = dreams_state()
    data["settings"].update({k: v for k, v in (patch or {}).items()
                             if k in ("dreams_enabled", "dreams_model")})
    _write_state("agent_dreams.json", data)
    return {"success": True, **data["settings"]}


def dreams_enter():
    data = dreams_state()
    data["dreams"].append({"time": time.time(), "results": [], "insights": []})
    _write_state("agent_dreams.json", data)
    return {"status": "dreaming_started"}


def engine_status():
    return {"engine": load_config().get("agent", {}).get("engine", "legacy"),
            "plugins": [], "engine_error": ""}


def engine_set(engine):
    engine = str(engine or "legacy")
    if engine not in ("legacy", "cordis"):
        return {"ok": False, "error": "Неизвестный движок"}
    core_config = load_config()
    agent_cfg = dict(core_config.get("agent") or {})
    agent_cfg["engine"] = engine
    from . import core as _core
    _core.save_config({"agent": agent_cfg})
    return {"ok": True, "engine": engine}


def _session_messages(session_id):
    session = get_session(session_id) if session_id else None
    return (session or {}).get("messages") or []


def _llm_complete(messages, temperature=0.4, max_tokens=1200):
    port = _port()
    payload = json.dumps({"messages": messages, "stream": False,
                          "temperature": temperature,
                          "max_tokens": max_tokens}).encode("utf-8")
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=600)
    try:
        conn.request("POST", "/v1/chat/completions", body=payload,
                     headers={"Content-Type": "application/json"})
        response = conn.getresponse()
        body = response.read().decode("utf-8", "replace")
        if response.status != 200:
            raise RuntimeError(body[:300])
        data = json.loads(body)
        return (data.get("choices") or [{}])[0].get("message", {}).get("content", "")
    finally:
        try:
            conn.close()
        except Exception:
            pass


def chat_stream_sse(data):
    """SSE в формате эталонного интерфейса: delta → done."""
    data = data if isinstance(data, dict) else {}
    session_id = str(data.get("session") or "").strip()
    text = str(data.get("message") or "")
    system_text = str(data.get("system") or "").strip()
    messages = []
    if session_id:
        messages = [{"role": m.get("role", "user"), "content": m.get("content", "")}
                    for m in _session_messages(session_id) if isinstance(m, dict)]
    messages.append({"role": "user", "content": text})
    if system_text:
        messages.insert(0, {"role": "system", "content": system_text})
    # Поиск по локальной базе знаний: если Qdrant доступен и в нём есть
    # материалы, добавляем системную подсказку с найденным контекстом.
    knowledge_sources = []
    if text.strip():
        try:
            _hint, context_msgs, knowledge_sources = _system_with_knowledge(text)
            if context_msgs:
                system_index = next(
                    (index for index, message in enumerate(messages)
                     if isinstance(message, dict) and message.get("role") == "system"),
                    -1,
                )
                if system_index >= 0:
                    extra = "\n\n".join(
                        str(message.get("content") or "")
                        for message in context_msgs
                        if isinstance(message, dict) and message.get("role") == "system"
                    ).strip()
                    if extra:
                        messages[system_index] = {
                            **messages[system_index],
                            "content": (
                                str(messages[system_index].get("content") or "")
                                + "\n\n" + extra
                            ).strip(),
                        }
                else:
                    messages = context_msgs + messages
        except Exception:
            knowledge_sources = []

    def emit(payload):
        return "data: " + json.dumps(payload, ensure_ascii=False) + "\n\n"

    full = []
    usage = {"tokens": 0, "tps": 0}
    if not server_status().get("running"):
        note = ("Локальный движок ещё не запущен. Откройте «Модели» и запустите "
                "llama-server или Hermes, затем повторите запрос.")
        yield emit({"delta": note})
        full.append(note)
    else:
        port = _port()
        payload = json.dumps({"messages": messages, "stream": True,
                              "temperature": float(data.get("temperature", 0.7)),
                              "max_tokens": int(data.get("max_tokens", 2048))}).encode("utf-8")
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=600)
        try:
            conn.request("POST", "/v1/chat/completions", body=payload,
                         headers={"Content-Type": "application/json"})
            response = conn.getresponse()
            if response.status != 200:
                detail = response.read(300).decode("utf-8", "replace")
                yield emit({"delta": "Ошибка движка: " + detail})
                full.append("Ошибка движка: " + detail)
            else:
                started = time.time()
                while True:
                    line = response.readline()
                    if not line:
                        break
                    raw = line.decode("utf-8", "replace").strip()
                    if not raw.startswith("data:"):
                        continue
                    chunk = raw[5:].strip()
                    if not chunk or chunk == "[DONE]":
                        continue
                    try:
                        parsed = json.loads(chunk)
                    except ValueError:
                        continue
                    if parsed.get("usage"):
                        usage["tokens"] = int(parsed["usage"].get("total_tokens") or 0)
                    delta = ((parsed.get("choices") or [{}])[0].get("delta") or {}).get("content")
                    if delta:
                        full.append(delta)
                        yield emit({"delta": delta})
                elapsed = max(0.001, time.time() - started)
                if usage["tokens"]:
                    usage["tps"] = round(usage["tokens"] / elapsed, 1)
        except Exception as exc:
            note = "Ошибка движка: " + str(exc)
            full.append(note)
            yield emit({"delta": note})
        finally:
            try:
                conn.close()
            except Exception:
                pass
    answer = "".join(full)
    if session_id and text:
        try:
            session = get_session(session_id)
            stored = (session or {}).get("messages") or []
            stored.append({"role": "user", "content": text})
            if answer:
                stored.append({"role": "assistant", "content": answer})
            title = (session or {}).get("title")
            if not title or title == "Новый чат":
                title = text.strip().splitlines()[0][:48] or title
            save_session(session_id, stored, title)
        except Exception:
            pass
    yield emit({"done": True, "full_answer": answer, "usage": usage,
                "actions_executed": [], "reasoning_iterations": 0,
                "sources": knowledge_sources})


def memory_graph_html():
    memory = memory_all()
    records = []
    for key, items in memory.items():
        for item in items:
            text = item.get("text") if isinstance(item, dict) else str(item)
            records.append({"group": key, "text": text})
    nodes = "".join(
        "<li><b>%s</b>: %s</li>" % (html.escape(str(key)), len(memory.get(key) or []))
        for key in _MEMORY_KEYS)
    items = "".join(
        "<li>%s</li>" % html.escape(str(r["text"] or "")) for r in records[:300]
    )
    return ("<!doctype html><html lang='ru'><meta charset='utf-8'>"
            "<title>Граф памяти</title>"
            "<style>body{font-family:system-ui,sans-serif;background:#14121c;color:#e7e2f5;"
            "padding:32px}h1{font-size:20px}ul{line-height:1.7}</style>"
            "<h1>Граф памяти агента</h1><ul>%s</ul><h2>Записи</h2><ul>%s</ul></html>"
            % (nodes, items))


def agent_designer_html():
    return ("<!doctype html><html lang='ru'><meta charset='utf-8'>"
            "<title>Конструктор агента</title>"
            "<style>body{font-family:system-ui,sans-serif;background:#14121c;color:#e7e2f5;"
            "padding:32px;line-height:1.6}h1{font-size:20px}</style>"
            "<h1>Конструктор агента</h1>"
            "<p>Визуальный конструктор доступен в полной сборке Hermes. "
            "Текущий агент использует локальный llama-server.</p></html>")
