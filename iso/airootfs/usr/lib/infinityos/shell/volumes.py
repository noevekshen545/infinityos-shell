"""Hotplug съёмных носителей через Gio.VolumeMonitor (J6).

События приходят из GIO в main loop; UI показывает уведомление и может
открыть файловый менеджер. Монтирование/извлечение остаётся за udisks2.
"""
from __future__ import annotations

from . import glibcompat as gtkc

_STARTED = False
_MONITOR = None
_CALLBACK = None


def _emit(kind, volume=None, mount=None):
    if _CALLBACK is None:
        return
    name = ""
    path = ""
    try:
        if mount is not None:
            name = mount.get_name() or ""
            root = mount.get_root()
            path = root.get_path() if root is not None else ""
        elif volume is not None:
            name = volume.get_name() or ""
    except Exception:
        pass
    try:
        _CALLBACK(kind, {"name": name, "path": path})
    except Exception:
        pass


def start(callback=None):
    global _STARTED, _MONITOR, _CALLBACK
    _CALLBACK = callback
    if _STARTED:
        return True
    try:
        monitor = gtkc.Gio.VolumeMonitor.get()
    except Exception:
        return False
    _MONITOR = monitor
    _STARTED = True
    try:
        monitor.connect("volume-added", lambda _m, v: _emit("volume-added", volume=v))
        monitor.connect("volume-removed", lambda _m, v: _emit("volume-removed", volume=v))
        monitor.connect("mount-added", lambda _m, m: _emit("mount-added", mount=m))
        monitor.connect("mount-removed", lambda _m, m: _emit("mount-removed", mount=m))
    except Exception:
        pass
    return True
