"""logind: lock/unlock/suspend и питание без raw systemctl (I1/I4).

Слушает org.freedesktop.login1: PrepareForSleep, PrepareForShutdown и
Lock/Unlock сессии. Колбэки вызываются из D-Bus-потока; UI обязан
маршалить их через GLib.idle_add.
"""
from __future__ import annotations

import subprocess
import sys
import threading

from . import glibcompat as gtkc

MANAGER = "org.freedesktop.login1"
MANAGER_PATH = "/org/freedesktop/login1"
MANAGER_IFACE = "org.freedesktop.login1.Manager"
SESSION_IFACE = "org.freedesktop.login1.Session"

_LOCK = threading.Lock()
_STARTED = False
_CONN = None
_SESSION_PATH = ""
_LISTENERS = []


def _bus():
    global _CONN
    if _CONN is not None:
        return _CONN
    try:
        _CONN = gtkc.Gio.bus_get_sync(gtkc.Gio.BusType.SYSTEM, None)
    except Exception:
        _CONN = None
    return _CONN


def _call(iface, method, params=None, path=MANAGER_PATH, timeout=12000):
    conn = _bus()
    if conn is None:
        return None
    try:
        reply = conn.call_sync(
            MANAGER, path, iface, method, params,
            None, gtkc.Gio.DBusCallFlags.NONE, timeout, None)
        return reply
    except Exception as exc:
        print("infinityos-logind: %s failed: %s" % (method, exc),
              file=sys.stderr)
        return None


def session_path():
    global _SESSION_PATH
    if _SESSION_PATH:
        return _SESSION_PATH
    reply = _call(MANAGER_IFACE, "GetSession",
                  gtkc.GLib.Variant("(s)", ("auto",)))
    if reply is None:
        return ""
    try:
        _SESSION_PATH = str(reply.unpack()[0])
    except Exception:
        _SESSION_PATH = ""
    return _SESSION_PATH


def _notify(kind, value=None):
    with _LOCK:
        listeners = list(_LISTENERS)
    for callback in listeners:
        try:
            callback(kind, value)
        except Exception:
            pass


def _on_prepare_sleep(_conn, _sender, _path, _iface, _signal, params):
    try:
        sleeping = bool(params.unpack()[0])
    except Exception:
        sleeping = False
    _notify("sleep", sleeping)


def _on_prepare_shutdown(_conn, _sender, _path, _iface, _signal, params):
    try:
        shutting = bool(params.unpack()[0])
    except Exception:
        shutting = False
    _notify("shutdown", shutting)


def _on_lock(_conn, _sender, _path, _iface, _signal, _params):
    _notify("lock", True)


def _on_unlock(_conn, _sender, _path, _iface, _signal, _params):
    _notify("unlock", True)


def add_listener(callback):
    if callable(callback):
        with _LOCK:
            if callback not in _LISTENERS:
                _LISTENERS.append(callback)


def start():
    """Подписаться на login1; идемпотентно."""
    global _STARTED
    with _LOCK:
        if _STARTED:
            return True
        _STARTED = True
    conn = _bus()
    if conn is None:
        return False
    try:
        conn.signal_subscribe(
            MANAGER, MANAGER_IFACE, "PrepareForSleep", MANAGER_PATH, None,
            gtkc.Gio.DBusSignalFlags.NONE, _on_prepare_sleep)
        conn.signal_subscribe(
            MANAGER, MANAGER_IFACE, "PrepareForShutdown", MANAGER_PATH, None,
            gtkc.Gio.DBusSignalFlags.NONE, _on_prepare_shutdown)
    except Exception:
        pass
    path = session_path()
    if path:
        try:
            conn.signal_subscribe(
                MANAGER, SESSION_IFACE, "Lock", path, None,
                gtkc.Gio.DBusSignalFlags.NONE, _on_lock)
            conn.signal_subscribe(
                MANAGER, SESSION_IFACE, "Unlock", path, None,
                gtkc.Gio.DBusSignalFlags.NONE, _on_unlock)
        except Exception:
            pass
    return True


def _run_quiet(command, timeout=8):
    try:
        done = subprocess.run(command, stdin=subprocess.DEVNULL,
                              stdout=subprocess.DEVNULL,
                              stderr=subprocess.DEVNULL, timeout=timeout)
        return done.returncode == 0
    except (OSError, subprocess.SubprocessError):
        return False


def lock():
    """Lock through the Domicile shell; fall back to logind."""
    if _run_quiet(["domicile", "send-shell", "lock"], timeout=5):
        return True
    return _run_quiet(["loginctl", "lock-session"], timeout=10)


def power(action):
    """Suspend/Reboot/PowerOff/Hibernate через login1 (polkit)."""
    action = str(action or "").lower()
    methods = {
        "suspend": "Suspend", "sleep": "Suspend",
        "reboot": "Reboot", "poweroff": "PowerOff", "shutdown": "PowerOff",
        "hibernate": "Hibernate", "hybrid-sleep": "HybridSleep",
    }
    method = methods.get(action)
    if not method:
        return False
    reply = _call(MANAGER_IFACE, method, gtkc.GLib.Variant("(b)", (False,)))
    return reply is not None


def lock_session():
    return _call(MANAGER_IFACE, "LockSession", gtkc.GLib.Variant("(s)", ("auto",))) is not None


def inhibitors():
    reply = _call(MANAGER_IFACE, "ListInhibitors")
    if reply is None:
        return []
    try:
        rows = reply.unpack()[0]
    except Exception:
        return []
    result = []
    for row in rows or []:
        try:
            what, who, why, mode, uid, pid = row
            result.append({"what": what, "who": who, "why": why,
                           "mode": mode, "uid": int(uid), "pid": int(pid)})
        except (TypeError, ValueError):
            continue
    return result
