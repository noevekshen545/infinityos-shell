"""Fractique HTTP API bridge for the InfinityOS shell.

Fractique ships a small HTTP server that renders scenes and wallpapers to
PNG.  It is started on demand, bound to loopback, and stopped after a few
idle minutes so it costs nothing while the settings stay closed.
"""
import hashlib
import json
import os
import shutil
import subprocess
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

BIND = "127.0.0.1:8081"
BASE = "http://" + BIND
WEB_DIR = os.environ.get("INFINITY_FRACTIQUE_WEB") or (
    "/usr/share/infinityos/fractalis-web")
BINARY_CANDIDATES = (
    "/usr/local/bin/fractique-server",
    "/usr/bin/fractique-server",
)
LOG_PATH = "/tmp/fractique-server.log"
IDLE_SECONDS = 300
_STATE_DIR = os.environ.get("INFINITY_STATE_DIR") or os.path.join(
    os.environ.get("XDG_STATE_HOME") or os.path.expanduser("~/.local/state"),
    "infinityos")
PIDFILE = os.path.join(_STATE_DIR, "fractique-server.pid")

_lock = threading.Lock()
_proc = None
_adopted_pid = 0
_last_used = 0.0
_idle_started = False

_ALLOWED_GET = ("health", "limits", "presets", "fractals")
_ALLOWED_POST = ("random", "wallpaper", "render")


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
        with open("/proc/%d/cmdline" % int(pid), "rb") as fh:
            return fh.read().replace(b"\x00", b" ").decode("utf-8", "replace")
    except (OSError, ValueError):
        return ""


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


def _binary():
    for candidate in BINARY_CANDIDATES:
        if os.access(candidate, os.X_OK):
            return candidate
    found = shutil.which("fractique-server")
    return found or ""


def _healthy(timeout=0.6):
    try:
        with urllib.request.urlopen(BASE + "/health", timeout=timeout) as answer:
            return answer.status == 200
    except Exception:
        return False


def _busy():
    try:
        with urllib.request.urlopen(BASE + "/health", timeout=0.8) as answer:
            data = json.loads(answer.read().decode("utf-8", "replace"))
        return int(data.get("busy") or 0)
    except Exception:
        return 0


def _idle_loop():
    global _proc, _adopted_pid
    while True:
        time.sleep(30)
        with _lock:
            if _proc is not None and _proc.poll() is not None:
                _proc = None
                _drop_pidfile()
            if _adopted_pid and not _pid_alive(_adopted_pid):
                _adopted_pid = 0
                _drop_pidfile()
            if _proc is None and _adopted_pid == 0:
                continue
            if time.time() - _last_used < IDLE_SECONDS:
                continue
            if _busy() > 0:
                continue
            if _proc is not None:
                try:
                    _proc.terminate()
                    _proc.wait(timeout=5)
                except Exception:
                    try:
                        _proc.kill()
                    except Exception:
                        pass
                _proc = None
            if _adopted_pid:
                _kill_pid(_adopted_pid)
                _adopted_pid = 0
            _drop_pidfile()


def _start_locked():
    global _proc, _adopted_pid, _idle_started
    if _healthy():
        if _proc is None:
            pid, owner = _read_pidfile()
            if (
                pid
                and pid != os.getpid()
                and (not owner or owner == os.getpid() or not _pid_alive(owner))
                and _pid_alive(pid)
                and "fractique-server" in _cmdline(pid)
            ):
                # The shell backend restarted while the server stayed up.
                _adopted_pid = pid
                if not _idle_started:
                    _idle_started = True
                    threading.Thread(
                        target=_idle_loop, daemon=True, name="fractique-idle"
                    ).start()
        return True
    if _proc is not None and _proc.poll() is None:
        for _ in range(30):
            if _healthy(0.2):
                return True
            time.sleep(0.1)
        try:
            _proc.terminate()
        except Exception:
            pass
        _proc = None
    binary = _binary()
    if binary == "":
        return False
    os.makedirs(os.path.dirname(LOG_PATH), exist_ok=True)
    log = open(LOG_PATH, "ab", buffering=0)
    args = [
        binary,
        "--bind", BIND,
        "--jobs", "1",
        "--queue", "2",
        "--max-side", "3840",
        "--max-pixels", "8294400",
        "--timeout", "300",
        "--mcp", "off",
        "--docs", "off",
    ]
    if os.path.isdir(WEB_DIR):
        # The original Fractique web app: layers, custom colors, palettes,
        # tone/view and the full inspector.  Without this flag the server
        # exposes only the HTTP API.
        args[1:1] = ["--web", WEB_DIR]
    try:
        _proc = subprocess.Popen(
            args,
            stdin=subprocess.DEVNULL,
            stdout=log,
            stderr=log,
            start_new_session=True,
            close_fds=True,
        )
    finally:
        log.close()
    _write_pidfile(_proc.pid)
    _adopted_pid = 0
    for _ in range(80):
        if _healthy(0.25):
            break
        if _proc.poll() is not None:
            _proc = None
            _drop_pidfile()
            return False
        time.sleep(0.1)
    if _proc is None or _proc.poll() is not None:
        _proc = None
        _drop_pidfile()
        return False
    if not _idle_started:
        _idle_started = True
        threading.Thread(target=_idle_loop, daemon=True, name="fractique-idle").start()
    return True


def _ensure():
    with _lock:
        return _start_locked()


def ensure():
    global _last_used
    _last_used = time.time()
    running = _ensure()
    return {
        "ok": running,
        "running": running,
        "binary": _binary(),
        "bind": BIND,
        "pid": _proc.pid if _proc is not None and _proc.poll() is None else 0,
    }


def status():
    return {
        "ok": _healthy(),
        "running": _healthy(),
        "bind": BIND,
        "binary": _binary(),
    }


def stop():
    global _proc, _adopted_pid
    stopped = False
    with _lock:
        if _proc is not None and _proc.poll() is None:
            try:
                _proc.terminate()
                _proc.wait(timeout=5)
            except Exception:
                try:
                    _proc.kill()
                except Exception:
                    pass
            stopped = True
        _proc = None
        if _adopted_pid:
            _kill_pid(_adopted_pid)
            _adopted_pid = 0
            stopped = True
        pid, owner = _read_pidfile()
        if (
            pid
            and pid != os.getpid()
            and (not owner or owner == os.getpid() or not _pid_alive(owner))
            and "fractique-server" in _cmdline(pid)
        ):
            _kill_pid(pid)
            stopped = True
        if not owner or owner == os.getpid() or not _pid_alive(owner):
            _drop_pidfile()
    return {"ok": True, "stopped": stopped}


def cleanup_orphans():
    """Kill a fractique-server left behind by a previous shell backend."""
    global _proc, _adopted_pid
    with _lock:
        if _proc is not None and _proc.poll() is None:
            return {"ok": True, "stopped": 0}
        _proc = None
        pid, owner = _read_pidfile()
        if owner and owner != os.getpid() and _pid_alive(owner):
            return {"ok": True, "stopped": 0}
        stopped = 0
        if pid and pid != os.getpid() and "fractique-server" in _cmdline(pid):
            _kill_pid(pid)
            stopped = 1
        _adopted_pid = 0
        _drop_pidfile()
        return {"ok": True, "stopped": stopped}


def _send(handler, status_code, content_type, data, extra=None):
    handler.send_response(status_code)
    handler.send_header("Content-Type", content_type or "application/octet-stream")
    handler.send_header("Content-Length", str(len(data)))
    handler.send_header("Cache-Control", "no-store")
    for name, value in (extra or {}).items():
        handler.send_header(name, str(value))
    handler.end_headers()
    try:
        handler.wfile.write(data)
    except (BrokenPipeError, ConnectionResetError):
        pass


def proxy(handler, sub, method, body=None):
    global _last_used
    sub = str(sub or "").split("?", 1)[0].strip("/")
    if method == "GET" and sub not in _ALLOWED_GET and not sub.startswith("presets/"):
        return _send(handler, 404, "application/json",
                     b'{"error":"not found"}')
    if method == "POST" and sub not in _ALLOWED_POST:
        return _send(handler, 404, "application/json",
                     b'{"error":"not found"}')
    if not _ensure():
        return _send(
            handler, 503, "application/json",
            json.dumps({"error": "fractique-server is not available"}).encode())
    _last_used = time.time()
    request = urllib.request.Request(
        BASE + "/" + sub,
        data=body if method == "POST" else None,
        method=method,
    )
    if method == "POST":
        request.add_header(
            "Content-Type",
            handler.headers.get("Content-Type") or "application/json",
        )
    try:
        with urllib.request.urlopen(request, timeout=310) as answer:
            data = answer.read()
            extra = {}
            digest = answer.headers.get("x-fractique-hash")
            if digest:
                extra["X-Fractique-Hash"] = digest
            return _send(
                handler, answer.status,
                answer.headers.get("Content-Type", "application/octet-stream"),
                data, extra)
    except urllib.error.HTTPError as exc:
        data = exc.read()
        return _send(
            handler, exc.code,
            exc.headers.get("Content-Type", "application/json"), data)
    except Exception as exc:  # noqa: BLE001
        return _send(
            handler, 503, "application/json",
            json.dumps({"error": str(exc)}).encode())


def _live_wallpaper(path):
    domicile = shutil.which("domicile")
    if domicile is None:
        return False, "domicile is not on PATH"
    payload = json.dumps({
        "wallpaperMode": "image",
        "wallpaperImage": path,
    }, ensure_ascii=False)
    env = os.environ.copy()
    if not env.get("DOMICILE_SOCK"):
        # The shell server starts before the compositor, so it cannot inherit
        # the per-instance socket path.  Pick the newest one in the runtime
        # directory; a session runs a single desktop, and a stale socket from
        # a crashed run is older.
        candidates = []
        for folder in (env.get("XDG_RUNTIME_DIR"),
                       "/run/user/%d" % os.getuid(),
                       "/tmp"):
            if not folder or not os.path.isdir(folder):
                continue
            try:
                for name in os.listdir(folder):
                    if name.startswith("domicile-ipc.") and name.endswith(".sock"):
                        full = os.path.join(folder, name)
                        candidates.append((os.path.getmtime(full), full))
            except OSError:
                pass
        if candidates:
            candidates.sort(reverse=True)
            env["DOMICILE_SOCK"] = candidates[0][1]
    try:
        done = subprocess.run(
            [domicile, "send-shell", "set", payload],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            timeout=10,
            text=True,
            env=env,
        )
        output = (done.stdout or "").strip()
        return done.returncode == 0, output[:200]
    except Exception as exc:  # noqa: BLE001
        return False, str(exc)[:200]


def set_wallpaper(payload):
    global _last_used
    source = payload.get("source")
    if not isinstance(source, dict):
        return {"ok": False, "error": "source is required"}
    keys = [key for key in ("scene", "preset", "random", "wallpaper")
            if key in source]
    if len(keys) != 1:
        return {"ok": False, "error": "one of scene, preset, random or wallpaper is required"}
    try:
        width = int(payload.get("width") or 1920)
        height = int(payload.get("height") or 1080)
    except (TypeError, ValueError):
        return {"ok": False, "error": "bad size"}
    if not (16 <= width <= 3840 and 16 <= height <= 3840):
        return {"ok": False, "error": "size is outside 16..3840"}
    if width * height > 8294400:
        return {"ok": False, "error": "picture is larger than 3840x2160"}
    quality = str(payload.get("quality") or "standard")
    if quality not in ("draft", "mobile", "standard", "high", "ultra"):
        return {"ok": False, "error": "bad quality"}
    if not _ensure():
        return {"ok": False, "error": "fractique-server is not available"}
    _last_used = time.time()
    body = dict(source)
    body.update({"width": width, "height": height, "quality": quality})
    request = urllib.request.Request(
        BASE + "/render",
        data=json.dumps(body).encode("utf-8"),
        method="POST",
    )
    request.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(request, timeout=310) as answer:
            image = answer.read()
            digest = answer.headers.get("x-fractique-hash", "")
    except urllib.error.HTTPError as exc:
        return {"ok": False, "error": exc.read().decode("utf-8", "replace")[:500]}
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, "error": str(exc)}
    folder = Path.home() / "Pictures" / "Fractique"
    folder.mkdir(parents=True, exist_ok=True)
    stamp = time.strftime("%Y%m%d-%H%M%S")
    seed = source.get("random")
    if seed is None and isinstance(source.get("wallpaper"), dict):
        seed = source["wallpaper"].get("seed")
    label = "wallpaper" if "wallpaper" in source else "fractique"
    name = f"{label}-{seed if seed is not None else stamp}-{width}x{height}.png"
    path = folder / name
    path.write_bytes(image)
    live, note = _live_wallpaper(str(path))
    legacy = False
    if not live:
        try:
            from . import core
            core.set_wallpaper(str(path), "image")
            legacy = True
        except Exception:
            legacy = False
    return {
        "ok": True,
        "path": str(path),
        "hash": digest or hashlib.sha256(image).hexdigest()[:32],
        "bytes": len(image),
        "legacy": legacy,
        "live": live,
        "note": note,
    }
