"""GLib/Gio only: no GTK, WebKitGTK or JavaScriptCore.

Backend modules that need only GLib/Gio/D-Bus import this instead of
``gtkcompat``.  Importing ``gtkcompat`` used to load GTK3, WebKitGTK and
JavaScriptCore into a process that never used them.
"""
from __future__ import annotations

import gi

gi.require_version("GLib", "2.0")
gi.require_version("Gio", "2.0")

from gi.repository import Gio, GLib  # noqa: E402,F401

__all__ = ["Gio", "GLib"]
