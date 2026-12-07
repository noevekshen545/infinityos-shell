"""Системный трей Infinity OS.

Реализует хост KDE/AppIndicator (StatusNotifierWatcher): приложения
(NetworkManager, Blueman, Telegram, Steam и т.п.) регистрируют пункты
через D-Bus, оболочка показывает их иконки в доке и открывает их меню
(com.canonical.dbusmenu) в панели.

Всё держится на GIO D-Bus — отдельные пакеты не нужны.
"""
import hashlib
import os
import struct
import threading
import time
import urllib.parse
import zlib

# GIO нужен для D-Bus. В редких средах (контейнер без python-gobject, Live
# без шины) его может не быть — тогда трей просто выключается, а оболочка
# продолжает работать. Импорт сервера не должен падать из-за трея.
try:
    from . import glibcompat as gtkc
    Gio, GLib = gtkc.Gio, gtkc.GLib
    _HAVE_GIO = True
except Exception:  # без GTK/gi модуль остаётся импортируемым для тестов
    Gio = None  # type: ignore[assignment]
    GLib = None  # type: ignore[assignment]
    _HAVE_GIO = False

WATCHER_NAME = "org.kde.StatusNotifierWatcher"
WATCHER_PATH = "/StatusNotifierWatcher"
ITEM_IFACE = "org.kde.StatusNotifierItem"
MENU_IFACE = "com.canonical.dbusmenu"
PROPS_IFACE = "org.freedesktop.DBus.Properties"

WATCHER_XML = """
<node>
  <interface name="org.kde.StatusNotifierWatcher">
    <method name="RegisterStatusNotifierItem">
      <arg type="s" direction="in"/>
    </method>
    <method name="RegisterStatusNotifierHost">
      <arg type="s" direction="in"/>
    </method>
    <method name="RegisterStatusNotifierItemAsync"/>
    <property name="RegisteredStatusNotifierItems" type="as" access="read"/>
    <property name="IsStatusNotifierHostRegistered" type="b" access="read"/>
    <property name="ProtocolVersion" type="i" access="read"/>
    <signal name="StatusNotifierItemRegistered">
      <arg type="s"/>
    </signal>
    <signal name="StatusNotifierItemUnregistered">
      <arg type="s"/>
    </signal>
  </interface>
</node>
"""

_MENU_PROPS = ["label", "enabled", "visible", "type", "children-display",
               "icon-name", "toggle-type", "toggle-state"]

# Свойства, которые имеет смысл перечитывать: приложения меняют иконку и
# статус уже после регистрации (Telegram/Steam подгружают значок позже,
# менеджеры сети переключают NeedsAttention).
_ITEM_PROPS = ("Id", "Title", "IconName", "IconPixmap", "IconThemePath",
               "AttentionIconName", "AttentionIconPixmap", "Status", "Menu",
               "ItemIsMenu", "Category", "ToolTip")


def _variant_value(props, name, default=None):
    value = props.get(name)
    if value is None:
        return default
    try:
        return value.unpack()
    except Exception:
        # GetAll (в отличие от кэша GDBusProxy) отдаёт уже распакованные
        # Python-значения — возвращаем их как есть.
        return value


def _argb_png(pixmaps):
    """PNG из IconPixmap: a(iiay) — ARGB32 в сетевом порядке байт."""
    best = None
    for item in pixmaps or []:
        try:
            width, height, data = item
            width, height = int(width), int(height)
        except (TypeError, ValueError):
            continue
        if width <= 0 or height <= 0:
            continue
        if best is None or width * height > best[0] * best[1]:
            best = (width, height, bytes(data))
    if best is None:
        return None
    width, height, data = best
    need = width * height * 4
    if len(data) < need:
        return None
    raw = bytearray()
    for y in range(height):
        raw.append(0)  # фильтр None
        base = y * width * 4
        for x in range(width):
            i = base + x * 4
            a, r, g, b = data[i], data[i + 1], data[i + 2], data[i + 3]
            raw += bytes((r, g, b, a))

    def chunk(tag, payload):
        return (struct.pack(">I", len(payload)) + tag + payload
                + struct.pack(">I", zlib.crc32(tag + payload) & 0xFFFFFFFF))

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr)
            + chunk(b"IDAT", zlib.compress(bytes(raw), 6))
            + chunk(b"IEND", b""))


def _flatten_menu(node, depth=0, out=None):
    """DBusMenu-дерево → плоский список строк."""
    out = out if out is not None else []
    if not isinstance(node, (list, tuple)) or len(node) < 3:
        return out
    item_id, props, children = node[0], node[1] or {}, node[2] or []
    visible = props.get("visible", True)
    if item_id and visible is not False:
        kind = str(props.get("type") or "standard")
        label = str(props.get("label") or "").replace("_", "")
        if kind == "separator":
            out.append({"id": int(item_id), "separator": True, "depth": depth})
        elif label or kind in ("standard", "check", "radio"):
            out.append({
                "id": int(item_id),
                "label": label,
                "depth": depth,
                "enabled": props.get("enabled", True) is not False,
                "check": props.get("toggle-type") in ("checkmark", "radio"),
                "checked": props.get("toggle-state", 0) == 1,
                "icon": str(props.get("icon-name") or ""),
                "submenu": props.get("children-display") == "submenu",
            })
    for child in children:
        _flatten_menu(child, depth + 1, out)
    return out


class Tray:
    def __init__(self):
        self.conn = None
        self.items = {}
        self.order = []
        self.lock = threading.RLock()
        self.owner_id = 0
        self._registration = None
        self._started = False
        # По одному GDBusProxy на пункт: прокси кэширует свойства и сам
        # подписывается на PropertiesChanged, поэтому не нужно создавать
        # новый объект при каждом опросе панели.
        self._proxies = {}
        self._refreshed = {}
        self._icon_cache = {}
        self.on_change = None

    # ---------------------------------------------------------- запуск
    def start(self):
        if self._started:
            return True
        try:
            self.conn = Gio.bus_get_sync(Gio.BusType.SESSION, None)
        except Exception:
            self.conn = None
            return False
        if self.conn is None:
            return False
        try:
            node = Gio.DBusNodeInfo.new_for_xml(WATCHER_XML)
            self._registration = self.conn.register_object(
                WATCHER_PATH, node.interfaces[0], self._on_method,
                self._on_property, None)
            self.owner_id = Gio.bus_own_name_on_connection(
                self.conn, WATCHER_NAME, Gio.BusNameOwnerFlags.NONE, None, None)
            self.conn.signal_subscribe(
                "org.freedesktop.DBus", "org.freedesktop.DBus",
                "NameOwnerChanged", "/org/freedesktop/DBus", None,
                Gio.DBusSignalFlags.NONE, self._on_name_owner_changed)
        except Exception:
            self.conn = None
            return False
        self._started = True
        return True

    # ------------------------------------------------------ D-Bus сервер
    def _on_method(self, conn, sender, path, iface, method, params, invocation):
        try:
            if method in ("RegisterStatusNotifierItem", "RegisterStatusNotifierItemAsync"):
                name = params.unpack()[0] if params is not None else ""
                self._register(sender, name)
            elif method == "RegisterStatusNotifierHost":
                pass
        except Exception:
            pass
        try:
            invocation.return_value(None)
        except Exception:
            pass

    def _on_property(self, conn, sender, path, iface, name):
        if name == "RegisteredStatusNotifierItems":
            with self.lock:
                return GLib.Variant("as", list(self.order))
        if name == "IsStatusNotifierHostRegistered":
            return GLib.Variant("b", True)
        if name == "ProtocolVersion":
            return GLib.Variant("i", 0)
        return None

    # --------------------------------------------------------- регистрация
    def _register(self, sender, value):
        value = str(value or "").strip()
        if not value:
            return
        if value.startswith("/"):
            service, path = sender, value
        else:
            service, path = value, "/StatusNotifierItem"
        key = service + "|" + path
        item = self._read_item(service, path)
        item["key"] = key
        with self.lock:
            self.items[key] = item
            if key not in self.order:
                self.order.append(key)
            self._refreshed[key] = time.time()
        try:
            self.conn.emit_signal(None, WATCHER_PATH, WATCHER_NAME,
                                  "StatusNotifierItemRegistered",
                                  GLib.Variant("(s)", (key,)))
        except Exception:
            pass

    def _read_item(self, service, path, fresh=False):
        item = {
            "service": service, "path": path, "title": "", "icon_name": "",
            "icon_pixmap": None, "icon_theme_path": "", "status": "Active",
            "menu": "", "item_is_menu": False, "tooltip": "", "category": "",
            "attention_icon_name": "", "attention_icon_pixmap": None,
        }
        proxy = self._proxies.get(service + "|" + path)
        try:
            if proxy is None:
                proxy = Gio.DBusProxy.new_sync(
                    self.conn, Gio.DBusProxyFlags.NONE, None, service, path,
                    ITEM_IFACE, None)
                if proxy is not None:
                    self._proxies[service + "|" + path] = proxy
                    try:
                        proxy.connect("g-properties-changed",
                                      lambda *_a: self._notify_change())
                    except Exception:
                        pass
        except Exception:
            return item
        props = None
        if fresh:
            # Часть приложений не рассылает PropertiesChanged (только NewIcon),
            # поэтому при периодическом обновлении запрашиваем GetAll явно.
            try:
                reply = self.conn.call_sync(
                    service, path, PROPS_IFACE, "GetAll",
                    GLib.Variant("(s)", (ITEM_IFACE,)),
                    GLib.VariantType.new("(a{sv})"), Gio.DBusCallFlags.NONE,
                    1200, None)
                props = reply.unpack()[0]
            except Exception:
                props = None
        if not isinstance(props, dict):
            props = {}
            for name in _ITEM_PROPS:
                try:
                    value = proxy.get_cached_property(name)
                except Exception:
                    value = None
                if value is not None:
                    props[name] = value
        item["title"] = str(_variant_value(props, "Title", "") or "").strip()
        if not item["title"]:
            item["title"] = str(_variant_value(props, "Id", "") or "").strip()
        item["icon_name"] = str(_variant_value(props, "IconName", "") or "").strip()
        item["icon_pixmap"] = _variant_value(props, "IconPixmap", None)
        item["icon_theme_path"] = str(
            _variant_value(props, "IconThemePath", "") or "").strip()
        item["attention_icon_name"] = str(
            _variant_value(props, "AttentionIconName", "") or "").strip()
        item["attention_icon_pixmap"] = _variant_value(
            props, "AttentionIconPixmap", None)
        item["status"] = str(_variant_value(props, "Status", "Active") or "Active")
        item["menu"] = str(_variant_value(props, "Menu", "") or "").strip()
        item["item_is_menu"] = bool(_variant_value(props, "ItemIsMenu", False))
        item["category"] = str(_variant_value(props, "Category", "") or "")
        tooltip = _variant_value(props, "ToolTip", None)
        if isinstance(tooltip, (list, tuple)) and len(tooltip) >= 4:
            item["tooltip"] = str(tooltip[2] or tooltip[3] or "")
        return item

    def _refresh_item(self, key):
        """Перечитывает свойства пункта; вызывается из snapshot() по TTL."""
        with self.lock:
            current = dict(self.items.get(key) or {})
        service = current.get("service") or ""
        path = current.get("path") or "/StatusNotifierItem"
        if not service:
            return current
        fresh = self._read_item(service, path, fresh=True)
        fresh["key"] = key
        fresh["service"] = service
        fresh["path"] = path
        with self.lock:
            if key in self.items:
                self.items[key] = fresh
                self._refreshed[key] = time.time()
        return fresh

    def _notify_change(self):
        callback = self.on_change
        if callable(callback):
            try:
                callback()
            except Exception:
                pass

    def count(self):
        with self.lock:
            return len(self.items)

    def _on_name_owner_changed(self, conn, sender, path, iface, signal, params):
        try:
            name, _old, new = params.unpack()
        except Exception:
            return
        if new:
            return
        removed = []
        with self.lock:
            for key in list(self.items):
                service = self.items[key].get("service") or ""
                if service == name or service.split(".")[0] == name:
                    self.items.pop(key, None)
                    removed.append(key)
            for key in removed:
                try:
                    self.order.remove(key)
                except ValueError:
                    pass
        for key in removed:
            self._proxies.pop(key, None)
            self._refreshed.pop(key, None)
            try:
                self.conn.emit_signal(None, WATCHER_PATH, WATCHER_NAME,
                                      "StatusNotifierItemUnregistered",
                                      GLib.Variant("(s)", (key,)))
            except Exception:
                pass
        if removed:
            self._notify_change()

    # ------------------------------------------------------------- запросы
    def _get(self, key):
        with self.lock:
            return dict(self.items.get(key) or {})

    def snapshot(self):
        with self.lock:
            keys = [k for k in self.order if k in self.items]
            due = [k for k in keys
                   if time.time() - self._refreshed.get(k, 0) >= 3.0]
        # Обновляем только «просроченные» пункты: панель опрашивает трей раз
        # в 4 секунды, а статус/иконка у приложений могут появиться позже
        # регистрации. Ошибки D-Bus не должны ломать выдачу списка.
        for key in due:
            try:
                self._refresh_item(key)
            except Exception:
                pass
        with self.lock:
            items = [dict(self.items[k]) for k in keys if k in self.items]
        out = []
        for item in items:
            key = item.get("key") or (item.get("service", "") + "|" + item.get("path", ""))
            title = item.get("title") or item.get("icon_name") or "Трей"
            out.append({
                "id": key,
                "title": title,
                "urt": item.get("tooltip") or title,
                "status": item.get("status") or "Active",
                "attention": (item.get("status") or "") == "NeedsAttention",
                "has_menu": bool(item.get("menu")),
                "icon": "/api/tray/icon?id=" + _quote(key),
            })
        return {"items": out, "count": len(out)}

    def _icon_file(self, name, theme_path=""):
        """Ищет иконку в IconThemePath пункта, затем в системной теме."""
        name = str(name or "").strip()
        if not name:
            return None
        if theme_path and not os.path.isabs(name) and "/" not in name:
            base = os.path.join(theme_path, name)
            for ext in (".png", ".svg", ".xpm", ".jpg", ".jpeg", ".webp"):
                candidate = base + ext
                if os.path.isfile(candidate):
                    return candidate
        return None

    def icon(self, key):
        item = self._get(key)
        if not item:
            return None, ""
        attention = (item.get("status") or "") == "NeedsAttention"
        pixmaps = item.get("attention_icon_pixmap") if attention else None
        if not pixmaps:
            pixmaps = item.get("icon_pixmap")
        if pixmaps:
            try:
                digest = hashlib.sha1(repr(pixmaps).encode("utf-8")).hexdigest()
            except Exception:
                digest = ""
            if digest:
                with self.lock:
                    cached = self._icon_cache.get(digest)
                if cached is not None:
                    return cached, "image/png"
            data = _argb_png(pixmaps)
            if data:
                if digest:
                    with self.lock:
                        if len(self._icon_cache) > 64:
                            self._icon_cache.clear()
                        self._icon_cache[digest] = data
                return data, "image/png"
        name = item.get("icon_name") or ""
        if attention and item.get("attention_icon_name"):
            name = item.get("attention_icon_name")
        # IconThemePath — устаревший, но всё ещё используемый способ отдать
        # собственную иконку (Steam, некоторые AppIndicator-приложения).
        themed = self._icon_file(name, item.get("icon_theme_path") or "")
        if themed:
            return None, themed
        return None, name

    def activate(self, key):
        item = self._get(key)
        service = item.get("service") or ""
        path = item.get("path") or "/StatusNotifierItem"
        if not service:
            return {"ok": False, "error": "нет пункта"}
        # У пунктов с меню (nm-applet, blueman) клик открывает меню.
        if item.get("menu") or item.get("item_is_menu"):
            return {"ok": True, "menu": True}
        try:
            self.conn.call_sync(service, path, ITEM_IFACE, "Activate",
                                GLib.Variant("(ii)", (0, 0)), None,
                                Gio.DBusCallFlags.NONE, 3000, None)
            return {"ok": True}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def secondary_activate(self, key):
        item = self._get(key)
        service = item.get("service") or ""
        path = item.get("path") or "/StatusNotifierItem"
        if not service:
            return {"ok": False}
        try:
            self.conn.call_sync(service, path, ITEM_IFACE, "SecondaryActivate",
                                GLib.Variant("(ii)", (0, 0)), None,
                                Gio.DBusCallFlags.NONE, 2000, None)
            return {"ok": True}
        except Exception:
            return {"ok": False}

    def menu(self, key):
        item = self._get(key)
        service = item.get("service") or ""
        path = item.get("menu") or ""
        if not (service and path):
            return {"ok": False, "items": []}
        try:
            self.conn.call_sync(service, path, MENU_IFACE, "AboutToShow",
                                GLib.Variant("(i)", (0,)), None,
                                Gio.DBusCallFlags.NONE, 2000, None)
        except Exception:
            pass
        try:
            reply = self.conn.call_sync(
                service, path, MENU_IFACE, "GetLayout",
                GLib.Variant("(iias)", (0, -1, _MENU_PROPS)),
                GLib.VariantType.new("(u(ia{sv}av))"),
                Gio.DBusCallFlags.NONE, 3000, None)
            _revision, node = reply.unpack()
        except Exception as exc:
            return {"ok": False, "items": [], "error": str(exc)}
        return {"ok": True, "items": _flatten_menu(node)}

    def menu_event(self, key, item_id):
        item = self._get(key)
        service = item.get("service") or ""
        path = item.get("menu") or ""
        if not (service and path):
            return {"ok": False}
        try:
            self.conn.call_sync(
                service, path, MENU_IFACE, "Event",
                GLib.Variant("(isvu)", (int(item_id), "clicked",
                                        GLib.Variant("i", 0), int(time.time()))),
                None, Gio.DBusCallFlags.NONE, 3000, None)
            return {"ok": True}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}


def _quote(value):
    return urllib.parse.quote(str(value or ""), safe="")


manager = Tray()
