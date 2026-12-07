"""Backend org.freedesktop.impl.portal.Settings (H2).

Отдаёт приложениям color-scheme, accent-color и contrast из shell.json и
шлёт SettingChanged при изменении файла. Запускается как user-сервис
infinityos-portal-settings.service; не создаёт WebProcess и не трогает GTK.
"""
from __future__ import annotations

import os
import signal
import sys

from . import core
from . import glibcompat as gtkc

BUS_NAME = "org.freedesktop.impl.portal.InfinityOS"
# xdg-desktop-portal frontend ищет impl-Settings по стандартному пути.
OBJECT = "/org/freedesktop/portal/desktop"
LEGACY_OBJECT = "/org/freedesktop/impl/portal/InfinityOS"
IFACE = "org.freedesktop.impl.portal.Settings"
XML = """
<node>
  <interface name="org.freedesktop.impl.portal.Settings">
    <method name="Read">
      <arg type="s" direction="in" name="namespace"/>
      <arg type="s" direction="in" name="key"/>
      <arg type="v" direction="out" name="value"/>
    </method>
    <method name="ReadAll">
      <arg type="as" direction="in" name="namespaces"/>
      <arg type="a{sa{sv}}" direction="out" name="value"/>
    </method>
    <signal name="SettingChanged">
      <arg type="s" name="namespace"/>
      <arg type="s" name="key"/>
      <arg type="v" name="value"/>
    </signal>
  </interface>
</node>
"""


def _color_scheme(cfg):
    theme = str(cfg.get("theme") or "light")
    if theme in ("light", "paper", "sepia", "warm"):
        return 2  # prefer light
    return 1      # prefer dark


def _accent(cfg):
    acc = ((cfg.get("appearance") or {}).get("accent") or "#8a7ae0")
    text = str(acc).lstrip("#")
    if len(text) == 3:
        text = "".join(ch * 2 for ch in text)
    try:
        return tuple(int(text[i:i + 2], 16) / 255.0 for i in (0, 2, 4))
    except (ValueError, IndexError):
        return (0.54, 0.48, 0.88)


def _values(cfg):
    contrast = 1 if (cfg.get("a11y") or {}).get("high_contrast") else 0
    return {
        "org.freedesktop.appearance": {
            "color-scheme": gtkc.GLib.Variant("u", _color_scheme(cfg)),
            "accent-color": gtkc.GLib.Variant("(ddd)", _accent(cfg)),
            "contrast": gtkc.GLib.Variant("u", contrast),
        }
    }


def _read(cfg, namespace, key):
    table = _values(cfg)
    section = table.get(namespace)
    if not section or key not in section:
        return None
    return section[key]


def _handle(conn, sender, path, iface, method, params, invocation):
    try:
        cfg = core.load_config()
    except Exception:
        cfg = {}
    if method == "Read":
        namespace, key = params.unpack()
        value = _read(cfg, namespace, key)
        if value is None:
            invocation.return_value(gtkc.GLib.Variant(
                "(v)", (gtkc.GLib.Variant("s", ""),)))
        else:
            invocation.return_value(gtkc.GLib.Variant("(v)", (value,)))
        return
    if method == "ReadAll":
        namespaces = params.unpack()[0]
        table = _values(cfg)
        selected = {ns: table[ns] for ns in namespaces if ns in table}
        invocation.return_value(gtkc.GLib.Variant("(a{sa{sv}})", (selected,)))
        return
    invocation.return_value(None)


class Service:
    def __init__(self):
        self.conn = None
        self.monitor = None
        self.last = None
        self.loop = gtkc.GLib.MainLoop()

    def emit(self, cfg):
        values = _values(cfg)
        for namespace, section in values.items():
            for key, value in section.items():
                try:
                    self.conn.emit_signal(
                        None, OBJECT, IFACE, "SettingChanged",
                        gtkc.GLib.Variant("(ssv)", (namespace, key, value)))
                except Exception:
                    pass

    def on_file(self, *_args):
        try:
            cfg = core.load_config()
            stamp = (cfg.get("theme"), (cfg.get("appearance") or {}).get("accent"),
                     bool((cfg.get("a11y") or {}).get("high_contrast")))
        except Exception:
            return
        if stamp != self.last:
            self.last = stamp
            self.emit(cfg)

    def start(self):
        node = gtkc.Gio.DBusNodeInfo.new_for_xml(XML)
        iface_info = node.interfaces[0]

        def on_bus(connection, _name):
            try:
                for path in (OBJECT, LEGACY_OBJECT):
                    connection.register_object(
                        path, iface_info, _handle, None, None)
                self.conn = connection
            except Exception as exc:
                print("portal-settings: register failed: %s" % exc, file=sys.stderr)

        gtkc.Gio.bus_own_name(gtkc.Gio.BusType.SESSION, BUS_NAME,
                              gtkc.Gio.BusNameOwnerFlags.NONE,
                              on_bus, None, None)
        try:
            core.CONFIG_DIR.mkdir(parents=True, exist_ok=True)
            self.monitor = gtkc.Gio.File.new_for_path(
                str(core.CONFIG_DIR)).monitor_directory(
                    gtkc.Gio.FileMonitorFlags.NONE, None)
            self.monitor.connect("changed", self.on_file)
        except Exception:
            self.monitor = None
        # Первый SettingChanged после старта — чтобы порталы не ждали темы.
        gtkc.GLib.timeout_add(500, lambda: (self.on_file(), False)[1])
        for sig in (signal.SIGTERM, signal.SIGINT):
            try:
                gtkc.GLib.unix_signal_add(gtkc.GLib.PRIORITY_DEFAULT, sig,
                                          self.quit)
            except Exception:
                pass
        self.loop.run()

    def quit(self):
        self.loop.quit()
        return False


def main():
    Service().start()
    return 0


if __name__ == "__main__":
    sys.exit(main())
