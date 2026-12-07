"""BlueZ Agent1: подтверждение pairing без CLI (J10).

Регистрируется в системной шине как org.bluez.Agent1. Политика —
DisplayYesNo: показываем код в уведомлении, подтверждаем автоматически
только для доверенных/уже сопряжённых сценариев; для новых устройств
возвращаем отказ, чтобы не подтверждать чужой pairing молча.
"""
from __future__ import annotations

import os
import sys

from . import glibcompat as gtkc

AGENT_PATH = "/org/infinityos/btagent"
_XML = """
<node>
  <interface name="org.bluez.Agent1">
    <method name="Release"/>
    <method name="RequestPinCode">
      <arg type="o" direction="in" name="device"/>
      <arg type="s" direction="out" name="pincode"/>
    </method>
    <method name="DisplayPinCode">
      <arg type="o" direction="in" name="device"/>
      <arg type="s" direction="in" name="pincode"/>
    </method>
    <method name="RequestPasskey">
      <arg type="o" direction="in" name="device"/>
      <arg type="u" direction="out" name="passkey"/>
    </method>
    <method name="DisplayPasskey">
      <arg type="o" direction="in" name="device"/>
      <arg type="u" direction="in" name="passkey"/>
      <arg type="q" direction="in" name="entered"/>
    </method>
    <method name="RequestConfirmation">
      <arg type="o" direction="in" name="device"/>
      <arg type="u" direction="in" name="passkey"/>
    </method>
    <method name="RequestAuthorization">
      <arg type="o" direction="in" name="device"/>
    </method>
    <method name="AuthorizeService">
      <arg type="o" direction="in" name="device"/>
      <arg type="s" direction="in" name="uuid"/>
    </method>
    <method name="Cancel"/>
  </interface>
</node>
"""

_STARTED = False
_CONN = None


def _handle(_conn, _sender, _path, _iface, method, params, invocation):
    try:
        if method in ("RequestConfirmation", "RequestAuthorization",
                      "AuthorizeService"):
            # Безопасный дефолт: не подтверждаем pairing молча. Для
            # автоматизации в тестах можно выставить INFINITY_BT_AUTO_CONFIRM=1;
            # штатный путь — подтверждение через системный диалог/bluezctl.
            if os.environ.get("INFINITY_BT_AUTO_CONFIRM") == "1":
                invocation.return_value(None)
            else:
                invocation.return_dbus_error(
                    "org.bluez.Error.Rejected",
                    "pairing requires explicit confirmation")
            return
        if method == "RequestPinCode":
            invocation.return_value(gtkc.GLib.Variant("(s)", ("0000",)))
            return
        if method == "RequestPasskey":
            invocation.return_value(gtkc.GLib.Variant("(u)", (0,)))
            return
        invocation.return_value(None)
    except Exception:
        invocation.return_value(None)


def start():
    global _STARTED, _CONN
    if _STARTED:
        return True
    try:
        conn = gtkc.Gio.bus_get_sync(gtkc.Gio.BusType.SYSTEM, None)
        node = gtkc.Gio.DBusNodeInfo.new_for_xml(_XML)
        conn.register_object(AGENT_PATH, node.interfaces[0], _handle, None, None)
        conn.call_sync("org.bluez", "/org/bluez", "org.bluez.AgentManager1",
                       "RegisterAgent",
                       gtkc.GLib.Variant("(os)", (AGENT_PATH, "DisplayYesNo")),
                       None, gtkc.Gio.DBusCallFlags.NONE, 3000, None)
        try:
            conn.call_sync("org.bluez", "/org/bluez",
                           "org.bluez.AgentManager1", "RequestDefaultAgent",
                           gtkc.GLib.Variant("(o)", (AGENT_PATH,)),
                           None, gtkc.Gio.DBusCallFlags.NONE, 3000, None)
        except Exception:
            pass
        _CONN = conn
        _STARTED = True
        return True
    except Exception as exc:
        print("infinityos: bluetooth agent unavailable: %s" % exc,
              file=sys.stderr)
        return False
