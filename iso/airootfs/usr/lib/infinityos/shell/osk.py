"""On-screen keyboard control for wvkbd and squeekboard.

Only keyboards started by this module are stopped; an externally started
instance is reported but never killed. Processes are launched with
``start_new_session=True`` so they are detached from the shell's session.
"""
from __future__ import annotations

import os
import shlex
import shutil
import signal
import subprocess
import sys
import threading
from typing import Any, Dict, List, Optional

__all__ = ["available", "binaries", "status", "start", "stop"]

BACKENDS = ("wvkbd-mobintl", "squeekboard")
_ALIASES = {
    "wvkbd": "wvkbd-mobintl",
    "mobintl": "wvkbd-mobintl",
    "squeek": "squeekboard",
}
_LOCK = threading.RLock()
_PROCESS: Optional[subprocess.Popen] = None
_BACKEND = ""


def _linux() -> bool:
    return sys.platform.startswith("linux")


def _wayland() -> bool:
    return bool(os.environ.get("WAYLAND_DISPLAY")) or \
        os.environ.get("XDG_SESSION_TYPE", "").lower() == "wayland"


def _normalise(value: Any) -> str:
    text = str(value or "").strip().lower()
    if not text:
        return ""
    return _ALIASES.get(text, text)


def available() -> bool:
    """True when at least one supported on-screen keyboard is installed."""
    return any(shutil.which(name) for name in BACKENDS)


def binaries() -> List[Dict[str, Any]]:
    """Detect supported keyboard executables."""
    rows: List[Dict[str, Any]] = []
    for name in BACKENDS:
        path = shutil.which(name) or ""
        rows.append({"name": name, "path": path, "available": bool(path)})
    return rows


def _read_comm(pid: int) -> str:
    if not _linux():
        return ""
    try:
        with open("/proc/%d/comm" % pid, "r", encoding="utf-8") as handle:
            return handle.read().strip()
    except OSError:
        return ""


def _instances() -> List[Dict[str, Any]]:
    if not _linux():
        return []
    try:
        names = os.listdir("/proc")
    except OSError:
        return []
    rows: List[Dict[str, Any]] = []
    for name in names:
        if not name.isdigit():
            continue
        comm = _read_comm(int(name))
        if comm in BACKENDS:
            rows.append({"pid": int(name), "backend": comm})
    rows.sort(key=lambda item: item["pid"])
    return rows


def _arguments(value: Any) -> List[str]:
    if value is None:
        return []
    if isinstance(value, str):
        return shlex.split(value)
    if isinstance(value, (list, tuple)):
        result: List[str] = []
        for item in value:
            if not isinstance(item, str):
                raise TypeError("keyboard arguments must be strings")
            result.append(item)
        return result
    raise TypeError("arguments must be a string or a sequence of strings")


def _terminate(proc: subprocess.Popen) -> None:
    pid = proc.pid
    try:
        if hasattr(os, "killpg") and hasattr(os, "getpgid"):
            os.killpg(os.getpgid(pid), signal.SIGTERM)
        else:
            proc.terminate()
    except (OSError, ProcessLookupError):
        try:
            proc.terminate()
        except OSError:
            pass
    try:
        proc.wait(timeout=2.0)
        return
    except subprocess.TimeoutExpired:
        pass
    try:
        if hasattr(os, "killpg") and hasattr(os, "getpgid"):
            os.killpg(os.getpgid(pid), getattr(signal, "SIGKILL", signal.SIGTERM))
        else:
            proc.kill()
    except (OSError, ProcessLookupError):
        try:
            proc.kill()
        except OSError:
            pass
    try:
        proc.wait(timeout=1.0)
    except subprocess.TimeoutExpired:
        pass


def status() -> Dict[str, Any]:
    """Report detected backends and whether a keyboard is running."""
    if not _linux():
        return {
            "ok": True, "available": False, "running": False, "backend": "",
            "pid": None, "managed": False, "pids": [], "unmanaged": [],
            "backends": binaries(), "wayland": False,
            "error": "on-screen keyboards are only supported on Linux",
        }
    with _LOCK:
        global _PROCESS, _BACKEND
        proc = _PROCESS
        managed = proc is not None and proc.poll() is None
        managed_pid = proc.pid if managed else None
        if proc is not None and not managed:
            _PROCESS = None
            _BACKEND = ""
        instances = _instances()
        unmanaged = [
            item for item in instances if item["pid"] != managed_pid
        ]
        running = managed or bool(instances)
        if managed:
            backend = _BACKEND
        elif instances:
            backend = instances[0]["backend"]
        else:
            backend = ""
        pids = sorted(set(
            ([managed_pid] if managed_pid else []) +
            [item["pid"] for item in instances]
        ))
        return {
            "ok": True, "available": available(), "running": running,
            "backend": backend, "pid": managed_pid or (pids[0] if pids else None),
            "managed": managed, "pids": pids, "unmanaged": unmanaged,
            "backends": binaries(), "wayland": _wayland(), "error": "",
        }


def start(backend: Any = None, arguments: Any = None) -> Dict[str, Any]:
    """Start the preferred (or requested) keyboard and return its state."""
    if not _linux():
        return {
            "ok": False, "available": False, "running": False, "backend": "",
            "pid": None, "managed": False, "already": False,
            "error": "on-screen keyboards are only supported on Linux",
        }
    requested = _normalise(backend)
    if requested and requested not in BACKENDS:
        return {
            "ok": False, "available": available(), "running": False,
            "backend": requested, "pid": None, "managed": False,
            "already": False, "error": "unsupported keyboard backend",
        }
    try:
        extra = _arguments(arguments)
    except TypeError as exc:
        return {
            "ok": False, "available": available(), "running": False,
            "backend": requested, "pid": None, "managed": False,
            "already": False, "error": str(exc),
        }
    with _LOCK:
        global _PROCESS, _BACKEND
        proc = _PROCESS
        if proc is not None:
            if proc.poll() is None:
                return {
                    "ok": True, "available": True, "running": True,
                    "backend": _BACKEND, "pid": proc.pid, "managed": True,
                    "already": True, "error": "",
                }
            _PROCESS = None
            _BACKEND = ""
        instances = _instances()
        if instances:
            first = instances[0]
            return {
                "ok": True, "available": True, "running": True,
                "backend": first["backend"], "pid": first["pid"],
                "managed": False, "already": True, "error": "",
            }
        paths = {name: shutil.which(name) or "" for name in BACKENDS}
        if requested:
            name = requested
        else:
            name = next((item for item in BACKENDS if paths[item]), "")
        if not name or not paths[name]:
            return {
                "ok": False, "available": available(), "running": False,
                "backend": name, "pid": None, "managed": False,
                "already": False, "error": "keyboard binary not found",
            }
        command = [paths[name], *extra]
        try:
            proc = subprocess.Popen(
                command, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL, start_new_session=True,
                close_fds=True)
        except (OSError, ValueError) as exc:
            return {
                "ok": False, "available": True, "running": False,
                "backend": name, "pid": None, "managed": False,
                "already": False, "error": str(exc),
            }
        _PROCESS = proc
        _BACKEND = name
        return {
            "ok": True, "available": True, "running": True, "backend": name,
            "pid": proc.pid, "managed": True, "already": False,
            "command": command, "error": "",
        }


def stop(backend: Any = None) -> Dict[str, Any]:
    """Stop the keyboard started by this module without touching others."""
    if not _linux():
        return {
            "ok": False, "available": False, "running": False, "stopped": False,
            "backend": "", "pid": None, "managed": False,
            "error": "on-screen keyboards are only supported on Linux",
        }
    requested = _normalise(backend)
    if requested and requested not in BACKENDS:
        return {
            "ok": False, "available": available(), "running": False,
            "stopped": False, "backend": requested, "pid": None,
            "managed": False, "error": "unsupported keyboard backend",
        }
    with _LOCK:
        global _PROCESS, _BACKEND
        proc = _PROCESS
        name = _BACKEND
        if proc is not None and proc.poll() is None:
            if requested and requested != name:
                return {
                    "ok": False, "available": True, "running": True,
                    "stopped": False, "backend": name, "pid": proc.pid,
                    "managed": True,
                    "error": "a different keyboard backend is running",
                }
            pid = proc.pid
            _terminate(proc)
            _PROCESS = None
            _BACKEND = ""
            instances = _instances()
            return {
                "ok": True, "available": True, "running": bool(instances),
                "stopped": True, "backend": name, "pid": pid, "managed": True,
                "unmanaged": instances, "error": "",
            }
        _PROCESS = None
        _BACKEND = ""
        instances = _instances()
        return {
            "ok": True, "available": available(), "running": bool(instances),
            "stopped": False,
            "backend": instances[0]["backend"] if instances else "",
            "pid": instances[0]["pid"] if instances else None,
            "managed": False,
            "unmanaged": instances,
            "message": "keyboard was not started by this module" if instances else "",
            "error": "",
        }
