"""Центр уведомлений Infinity OS.

Уведомления складываются в JSON рядом с остальным состоянием оболочки и
переживают перезапуск сеанса. Кнопка-колокольчик в доке читает этот список:
непрочитанные дают значок на кнопке, клик открывает панель, где уведомление
можно закрыть или очистить все.
"""
import json
import os
import threading
import time
import uuid

from . import core
from . import glibcompat as gtkc

_LOCK = threading.Lock()
_PATH = core.DATA_DIR / "notifications.json"
_LIMIT = 200

# Хук: оболочка подписывается, чтобы сразу обновить док после нового
# уведомления (иначе ждать опроса 10 с).
ON_PUSH = None


def _load():
    try:
        with open(_PATH, "r", encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, ValueError):
        data = None
    items = data.get("items") if isinstance(data, dict) else None
    if not isinstance(items, list):
        items = []
    clean = []
    for item in items:
        if not isinstance(item, dict) or not item.get("id"):
            continue
        action = item.get("action")
        clean.append({
            "id": str(item["id"]),
            "title": str(item.get("title") or ""),
            "body": str(item.get("body") or ""),
            "app": str(item.get("app") or "system"),
            "level": str(item.get("level") or "info"),
            "icon": str(item.get("icon") or ""),
            "time": float(item.get("time") or 0),
            "read": bool(item.get("read")),
            "action": action if isinstance(action, dict) else None,
            "actions": item.get("actions") if isinstance(
                item.get("actions"), list) else [],
            "silent": bool(item.get("silent")),
            "category": str(item.get("category") or ""),
            "transient": bool(item.get("transient")),
            "resident": bool(item.get("resident")),
            "has_image": bool(item.get("has_image")),
        })
    return clean


def _config():
    cfg = core.load_config()
    section = cfg.get("notifications")
    return section if isinstance(section, dict) else {}


def _muted_apps():
    values = _config().get("muted_apps")
    return {str(value) for value in values} if isinstance(values, list) else set()


def dnd_enabled():
    return bool(_config().get("dnd"))


def _save(items):
    core.DATA_DIR.mkdir(parents=True, exist_ok=True)
    tmp = _PATH.with_suffix(".tmp")
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump({"items": items[-_LIMIT:]}, fh, ensure_ascii=False)
    os.replace(tmp, _PATH)
    try:
        os.chmod(_PATH, 0o600)
    except OSError:
        pass


def push(title, body="", app="system", level="info", icon="", action=None,
         actions=None, category="", transient=False, resident=False,
         has_image=False):
    """Добавить уведомление.

    action — {app, params} для перехода к объекту; actions — список
    D-Bus-действий [{"id","label"}]. DND/мьют приложения оставляет запись
    в истории, но не поднимает бейдж и не шлёт push в открытые панели.
    """
    app_id = str(app or "system")
    silent = dnd_enabled() or app_id in _muted_apps()
    clean_actions = []
    for entry in actions or []:
        if isinstance(entry, dict) and entry.get("id"):
            clean_actions.append({
                "id": str(entry["id"])[:64],
                "label": str(entry.get("label") or entry["id"])[:80],
            })
    item = {
        "id": uuid.uuid4().hex[:12],
        "title": str(title or "").strip() or "Уведомление",
        "body": str(body or "").strip(),
        "app": str(app or "system"),
        "level": level if level in ("info", "success", "warning", "error") else "info",
        "icon": str(icon or ""),
        "time": time.time(),
        # DND/мьют: запись остаётся в истории, но не считается новой.
        "read": silent,
        "silent": silent,
        "action": action if isinstance(action, dict) else None,
        "actions": clean_actions,
        "category": str(category or "")[:80],
        "transient": bool(transient),
        "resident": bool(resident),
        "has_image": bool(has_image),
    }
    with _LOCK:
        items = _load()
        items.append(item)
        _save(items)
    if ON_PUSH is not None and not silent:
        try:
            ON_PUSH(item)
        except Exception:
            pass
    return item


def _groups(items):
    """Группировка по приложению и заголовку: 20 «Загрузка» — одна строка."""
    result = []
    index = {}
    for item in items:
        key = (item["app"], item["title"])
        group = index.get(key)
        if group is None:
            group = dict(item)
            group["ids"] = [item["id"]]
            group["count"] = 1
            index[key] = group
            result.append(group)
        else:
            group["ids"].append(item["id"])
            group["count"] += 1
            # В группе показываем самое свежее тело, но сохраняем id/action.
            if item["time"] >= group["time"]:
                for field in ("body", "time", "level", "icon", "action",
                              "actions", "silent"):
                    group[field] = item[field]
    return result


def list_items():
    with _LOCK:
        items = _load()
    items.sort(key=lambda x: x["time"], reverse=True)
    config = _config()
    return {
        "items": items,
        "groups": _groups(items),
        "unread": sum(1 for item in items if not item["read"]),
        "total": len(items),
        "push": _DBUS.get("conn") is not None,
        "dnd": bool(config.get("dnd")),
        "muted_apps": sorted(_muted_apps()),
        "grouping": config.get("group", True) is not False,
    }


def set_dnd(enabled):
    core.save_config({"notifications": {"dnd": bool(enabled)}})
    return list_items()


def set_muted(app, muted=True):
    app = str(app or "").strip()
    if not app:
        return list_items()
    apps = _muted_apps()
    if muted:
        apps.add(app)
    else:
        apps.discard(app)
    core.save_config({"notifications": {"muted_apps": sorted(apps)}})
    return list_items()


def invoke_action(item_id, action_id):
    """D-Bus ActionInvoked для кнопки уведомления + закрыть запись."""
    item_id = str(item_id or "")
    action_id = str(action_id or "")
    nid = 0
    for key, value in list(_DBUS.get("map", {}).items()):
        if value == item_id:
            nid = int(key)
            break
    conn = _DBUS.get("conn")
    if conn is not None and nid:
        try:
            conn.emit_signal(
                None, "/org/freedesktop/Notifications",
                "org.freedesktop.Notifications", "ActionInvoked",
                gtkc.GLib.Variant("(us)", (nid, action_id)))
        except Exception:
            pass
    if nid:
        _DBUS["map"].pop(nid, None)
    dismiss(item_id)
    return list_items()


def mark_read(ids=None):
    with _LOCK:
        items = _load()
        wanted = set(ids) if ids else None
        for item in items:
            if wanted is None or item["id"] in wanted:
                item["read"] = True
        _save(items)
    return list_items()


def dismiss(item_id):
    with _LOCK:
        items = [item for item in _load() if item["id"] != str(item_id)]
        _save(items)
    return list_items()


def clear():
    with _LOCK:
        _save([])
    return list_items()


# ── D-Bus: стандартный сервис уведомлений ───────────────────────────────
# Приложения (браузер, почта, система) шлют уведомления через
# org.freedesktop.Notifications. Раньше в ISO не было демона, поэтому они
# пропадали. Владеем этим именем сами и складываем всё в тот же список, что
# показывает колокольчик в доке.

_DBUS_XML = """
<node>
  <interface name="org.freedesktop.Notifications">
    <method name="Notify">
      <arg type="s" direction="in" name="app_name"/>
      <arg type="u" direction="in" name="replaces_id"/>
      <arg type="s" direction="in" name="app_icon"/>
      <arg type="s" direction="in" name="summary"/>
      <arg type="s" direction="in" name="body"/>
      <arg type="as" direction="in" name="actions"/>
      <arg type="a{sv}" direction="in" name="hints"/>
      <arg type="i" direction="in" name="expire_timeout"/>
      <arg type="u" direction="out" name="id"/>
    </method>
    <method name="CloseNotification">
      <arg type="u" direction="in" name="id"/>
    </method>
    <method name="GetCapabilities">
      <arg type="as" direction="out" name="capabilities"/>
    </method>
    <method name="GetServerInformation">
      <arg type="s" direction="out" name="name"/>
      <arg type="s" direction="out" name="vendor"/>
      <arg type="s" direction="out" name="version"/>
      <arg type="s" direction="out" name="spec_version"/>
    </method>
    <signal name="NotificationClosed">
      <arg type="u" name="id"/>
      <arg type="u" name="reason"/>
    </signal>
    <signal name="ActionInvoked">
      <arg type="u" name="id"/>
      <arg type="s" name="action_key"/>
    </signal>
  </interface>
</node>
"""

# conn — соединение D-Bus, counter — следующий номер уведомления,
# map — {номер D-Bus: id в нашем списке}, на случай replaces_id/закрытия.
_DBUS = {"conn": None, "counter": 1, "map": {}}

# Иконки, которые умеет рисовать icons.js.
_ICON_NAMES = {
    "infinity", "robot", "sparkles", "note", "book", "bookOpen", "music",
    "wand", "news", "users", "globe", "gear", "cap", "folder", "database",
    "search", "play", "pause", "stop", "next", "prev", "volume", "mute",
    "terminal", "power", "restart", "logout", "grid", "palette", "plus",
    "trash", "edit", "check", "x", "chevronUp", "chevronDown",
    "chevronLeft", "chevronRight", "send", "cpu", "film", "image",
    "headphones", "refresh", "home", "clock", "monitor", "wifi", "battery",
    "sun", "moon", "menu", "info", "playCircle", "layers", "link",
    "keyboard", "sliders", "minimize", "maximize", "pin2", "star",
    "starOff", "checkCircle", "pin", "bell", "eye", "notes", "ram", "disk",
    "activity", "cloud", "rain", "snow", "storm", "camera", "mic", "expand",
    "lightning", "arrowDown", "arrowUp", "external", "code", "lock",
    "download",
}


def _strip_markup(text):
    """Уведомления часто приходят с HTML (body-markup) — оставляем текст."""
    import html
    import re
    text = re.sub(r"<br\s*/?>", "\n", str(text or ""), flags=re.I)
    text = re.sub(r"</p\s*>", "\n", text, flags=re.I)
    text = re.sub(r"<[^>]+>", "", text)
    return html.unescape(text).strip()


def _guess_icon(app_name, icon_name):
    """Подбираем иконку из icons.js по имени приложения/иконке D-Bus."""
    raw = str(icon_name or "").strip()
    if raw in _ICON_NAMES:
        return raw
    blob = (str(app_name or "") + " " + raw).lower()
    table = (
        ("music", "music"), ("audio", "headphones"), ("player", "music"),
        ("spotify", "music"), ("mpv", "play"), ("vlc", "play"),
        ("chromium", "globe"), ("browser", "globe"),
        ("zen", "globe"), ("mail", "news"), ("thunderbird", "news"),
        ("message", "news"), ("chat", "news"), ("telegram", "news"),
        ("download", "download"), ("update", "download"),
        ("network", "wifi"), ("wifi", "wifi"), ("battery", "battery"),
        ("power", "battery"), ("volume", "volume"), ("sound", "volume"),
        ("camera", "camera"), ("photo", "image"), ("screenshot", "camera"),
        ("terminal", "terminal"), ("code", "code"), ("error", "info"),
        ("fail", "info"), ("disk", "disk"), ("storage", "disk"),
        ("file", "folder"), ("folder", "folder"), ("clock", "clock"),
    )
    for needle, icon in table:
        if needle in blob:
            return icon
    return "bell"


def _urgency_level(value):
    try:
        urgency = int(value)
    except (TypeError, ValueError):
        return "info"
    # 0 — низкая, 1 — обычная, 2 — критическая.
    return "warning" if urgency >= 2 else "info"


def _variant_str(value):
    if value is None:
        return ""
    try:
        return str(value.get_string())
    except Exception:
        pass
    try:
        return str(value)
    except Exception:
        return ""


def _dbus_notify(conn, sender, path, iface, method, params, invocation):
    GLib = gtkc.GLib

    try:
        (app_name, replaces_id, app_icon, summary, body, actions,
         hints, _expire) = params.unpack()
    except Exception:
        invocation.return_value(GLib.Variant("(u)", (0,)))
        return

    level = "info"
    image = str(app_icon or "")
    if isinstance(hints, dict):
        urgency = hints.get("urgency")
        if urgency is not None:
            try:
                value = (urgency.get_byte()
                         if hasattr(urgency, "get_byte") else urgency)
                level = _urgency_level(value)
            except Exception:
                pass
        for key in ("image-path", "image_path"):
            value = _variant_str(hints.get(key))
            if value:
                image = value
                break

    title = _strip_markup(summary)
    text = _strip_markup(body)
    app = str(app_name or "system").strip() or "system"

    # replaces_id — приложение обновляет уже показанное уведомление.
    if replaces_id:
        old = _DBUS["map"].get(int(replaces_id))
        if old:
            dismiss(old)

    action_list = []
    try:
        raw_actions = actions.unpack() if hasattr(actions, "unpack") else actions
        if isinstance(raw_actions, (list, tuple)):
            for index in range(0, len(raw_actions) - 1, 2):
                key = str(raw_actions[index] or "")
                label = _strip_markup(raw_actions[index + 1])
                if key and not key.startswith("__"):
                    action_list.append({"id": key, "label": label or key})
    except Exception:
        action_list = []

    category = ""
    transient = False
    resident = False
    has_image = False
    if isinstance(hints, dict):
        category = _variant_str(hints.get("category"))
        transient = bool(hints.get("transient"))
        resident = bool(hints.get("resident"))
        has_image = bool(hints.get("image-data") or hints.get("image_data")
                         or hints.get("icon_data"))
    item = push(title or "Уведомление", text, app=app, level=level,
                icon=_guess_icon(app, image), actions=action_list,
                category=category, transient=transient, resident=resident,
                has_image=has_image)

    nid = _DBUS["counter"]
    _DBUS["counter"] = (nid + 1) & 0xFFFFFFFF or 1
    _DBUS["map"][nid] = item["id"]
    if len(_DBUS["map"]) > 300:
        for key in sorted(_DBUS["map"])[:100]:
            _DBUS["map"].pop(key, None)
    invocation.return_value(GLib.Variant("(u)", (nid,)))


def _dbus_close(_conn, _sender, _path, _iface, _method, params, invocation):
    GLib = gtkc.GLib

    try:
        nid = int(params.unpack()[0])
    except Exception:
        nid = 0
    item_id = _DBUS["map"].pop(nid, None)
    if item_id:
        dismiss(item_id)
    invocation.return_value(None)
    conn = _DBUS.get("conn")
    if conn is not None:
        conn.emit_signal(
            None, "/org/freedesktop/Notifications",
            "org.freedesktop.Notifications", "NotificationClosed",
            GLib.Variant("(uu)", (int(nid), 3)))


def _dbus_dispatch(conn, sender, path, iface, method, params, invocation):
    GLib = gtkc.GLib

    if method == "Notify":
        return _dbus_notify(conn, sender, path, iface, method, params,
                            invocation)
    if method == "CloseNotification":
        return _dbus_close(conn, sender, path, iface, method, params,
                           invocation)
    if method == "GetCapabilities":
        invocation.return_value(GLib.Variant(
            "(as)", (["body", "body-markup", "icon-static", "persistence",
                      "actions", "body-images"],)))
        return
    if method == "GetServerInformation":
        invocation.return_value(GLib.Variant(
            "(ssss)", ("Infinity OS", "InfinityOS", "1.0", "1.2")))
        return
    invocation.return_value(None)


def start_dbus(log=None):
    """Захватить org.freedesktop.Notifications. Идемпотентно."""
    if _DBUS.get("conn") is not None:
        return True
    try:
        Gio = gtkc.Gio
    except Exception as exc:
        if log:
            log("notifications: D-Bus недоступен: %s" % exc)
        return False
    try:
        node = Gio.DBusNodeInfo.new_for_xml(_DBUS_XML)
        iface = node.interfaces[0]

        def on_bus(connection, _name):
            try:
                connection.register_object(
                    "/org/freedesktop/Notifications", iface,
                    _dbus_dispatch, None, None)
                _DBUS["conn"] = connection
            except Exception as exc:
                if log:
                    log("notifications: не удалось зарегистрировать объект: %s"
                        % exc)

        def on_name(_connection, name):
            if log:
                log("notifications: сервис %s запущен" % name)

        def on_lost(_connection, name):
            _DBUS["conn"] = None
            if log:
                log("notifications: имя %s занято другим демоном" % name)

        Gio.bus_own_name(Gio.BusType.SESSION,
                         "org.freedesktop.Notifications",
                         Gio.BusNameOwnerFlags.NONE,
                         on_bus, on_name, on_lost)
        return True
    except Exception as exc:
        if log:
            log("notifications: ошибка запуска D-Bus: %s" % exc)
        return False
