"""Системные D-Bus-сигналы → SSE-события панели (B3).

NetworkManager/UPower/BlueZ шлют PropertiesChanged/StateChanged. Вместо
периодического `nmcli`/`upower`/`bluetoothctl` панель получает событие
`system` и обновляет только нужный блок. Таймеры остаются fallback'ом.
"""
from __future__ import annotations

import threading
import time

from . import events
from . import glibcompat as gtkc

_LOCK = threading.Lock()
_STARTED = False
_CONN = None
_LAST = {}
_THROTTLE = 1.0


def _on_signal(_conn, _sender, _path, _iface, _signal, _params, *, source):
    now = time.monotonic()
    with _LOCK:
        if now - _LAST.get(source, 0.0) < _THROTTLE:
            return
        _LAST[source] = now
    events.publish("system", {"source": source})


def start():
    global _STARTED, _CONN
    with _LOCK:
        if _STARTED:
            return True
        _STARTED = True
    try:
        conn = gtkc.Gio.bus_get_sync(gtkc.Gio.BusType.SYSTEM, None)
    except Exception:
        return False
    if conn is None:
        return False
    _CONN = conn
    for name, source in (
            ("org.freedesktop.NetworkManager", "network"),
            ("org.freedesktop.UPower", "battery"),
            ("org.bluez", "bluetooth")):
        try:
            conn.signal_subscribe(
                name, None, None, None, None,
                gtkc.Gio.DBusSignalFlags.NONE,
                lambda *args, s=source: _on_signal(*args, source=s))
        except Exception:
            pass
    return True
