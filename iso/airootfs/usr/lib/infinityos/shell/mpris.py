"""Агрегация MPRIS-плееров (C1).

Любой MPRIS-совместимый плеер (mpv, Firefox, Chromium, Elisa, Lollypop,
Spotify и т.д.) виден в центре управления без собственных интеграций.
Модуль только читает свойства и отправляет стандартные команды; при
отсутствии сессионной шины возвращает пустой список.
"""
from __future__ import annotations

import threading
import time

from . import glibcompat as gtkc

_PROPS = "org.freedesktop.DBus.Properties"
_ROOT = "org.mpris.MediaPlayer2"
_PLAYER = "org.mpris.MediaPlayer2.Player"
_PATH = "/org/mpris/MediaPlayer2"
_PREFIX = "org.mpris.MediaPlayer2."

_LOCK = threading.Lock()
_CONN = None
_CACHE = {"ts": 0.0, "items": []}
_TTL = 1.0


def _conn():
    global _CONN
    if _CONN is not None:
        return _CONN
    try:
        _CONN = gtkc.Gio.bus_get_sync(gtkc.Gio.BusType.SESSION, None)
    except Exception:
        _CONN = None
    return _CONN


def _variant(value):
    """GObject.Variant → Python-значение (рекурсивно)."""
    try:
        if hasattr(value, "unpack"):
            return value.unpack()
    except Exception:
        pass
    return value


def _string(value):
    value = _variant(value)
    if isinstance(value, (list, tuple)):
        return ", ".join(str(item) for item in value if item)
    return str(value or "")


def _int(value, default=0):
    try:
        return int(_variant(value))
    except (TypeError, ValueError):
        return default


def _float(value, default=0.0):
    try:
        return float(_variant(value))
    except (TypeError, ValueError):
        return default


def _names(conn):
    try:
        reply = conn.call_sync(
            "org.freedesktop.DBus", "/org/freedesktop/DBus",
            "org.freedesktop.DBus", "ListNames", None,
            gtkc.GLib.VariantType.new("(as)"),
            gtkc.Gio.DBusCallFlags.NONE, 800, None)
        names = reply.unpack()[0]
    except Exception:
        return []
    return sorted(name for name in names
                  if isinstance(name, str) and name.startswith(_PREFIX))


def _get_all(conn, name, iface):
    try:
        reply = conn.call_sync(
            name, _PATH, _PROPS, "GetAll",
            gtkc.GLib.Variant("(s)", (iface,)),
            gtkc.GLib.VariantType.new("(a{sv})"),
            gtkc.Gio.DBusCallFlags.NONE, 800, None)
        data = reply.unpack()[0]
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def _metadata(props):
    raw = props.get("Metadata") or {}
    try:
        raw = raw.unpack() if hasattr(raw, "unpack") else raw
    except Exception:
        raw = {}
    if not isinstance(raw, dict):
        raw = {}
    title = _string(raw.get("xesam:title"))
    artists = raw.get("xesam:artist")
    if hasattr(artists, "unpack"):
        try:
            artists = artists.unpack()
        except Exception:
            artists = None
    if isinstance(artists, (list, tuple)):
        artist = ", ".join(str(item) for item in artists if item)
    else:
        artist = _string(artists)
    album = _string(raw.get("xesam:album"))
    art = _string(raw.get("mpris:artUrl"))
    track = _string(raw.get("mpris:trackid"))
    length = _int(raw.get("mpris:length"))
    return title, artist, album, art, track, length


def _player(conn, name):
    props = _get_all(conn, name, _PLAYER)
    if not props:
        return None
    status = _string(props.get("PlaybackStatus")) or "Stopped"
    title, artist, album, art, track, length = _metadata(props)
    identity = _string(_get_all(conn, name, _ROOT).get("Identity"))
    return {
        "id": name,
        "short": name[len(_PREFIX):] if name.startswith(_PREFIX) else name,
        "identity": identity or name.rsplit(".", 1)[-1],
        "status": status,
        "playing": status == "Playing",
        "paused": status == "Paused",
        "title": title,
        "artist": artist,
        "album": album,
        "art": art,
        "track": track,
        "length": max(0, length),
        "position": max(0, _int(props.get("Position"))),
        "volume": max(0.0, min(1.5, _float(props.get("Volume"), 1.0))),
        "rate": max(0.0, min(4.0, _float(props.get("Rate"), 1.0))),
        "can_play": bool(_variant(props.get("CanPlay"))),
        "can_pause": bool(_variant(props.get("CanPause"))),
        "can_next": bool(_variant(props.get("CanGoNext"))),
        "can_prev": bool(_variant(props.get("CanGoPrevious"))),
        "can_seek": bool(_variant(props.get("CanSeek"))),
        "shuffle": bool(_variant(props.get("Shuffle"))),
        "loop": _string(props.get("LoopStatus")),
    }


def players(refresh=False):
    """Список плееров, сначала Playing, затем Paused/Stopped."""
    now = time.monotonic()
    with _LOCK:
        if not refresh and now - _CACHE["ts"] <= _TTL:
            return list(_CACHE["items"])
    conn = _conn()
    if conn is None:
        return []
    items = []
    for name in _names(conn):
        try:
            item = _player(conn, name)
        except Exception:
            item = None
        if item and (item["title"] or item["playing"] or item["paused"]):
            items.append(item)
    order = {"Playing": 0, "Paused": 1, "Stopped": 2}
    items.sort(key=lambda item: (order.get(item["status"], 3),
                                 item["identity"].lower()))
    with _LOCK:
        _CACHE["ts"] = now
        _CACHE["items"] = list(items)
    return items


def _pick(name=""):
    items = players()
    if name:
        for item in items:
            if name in (item["id"], item["short"], item["identity"]):
                return item
        return None
    for item in items:
        if item["playing"]:
            return item
    return items[0] if items else None


def _call(item, method, params=None):
    conn = _conn()
    if conn is None:
        return False, "нет сессионной шины"
    try:
        conn.call_sync(
            item["id"], _PATH, _PLAYER, method, params,
            gtkc.GLib.VariantType.new("()"),
            gtkc.Gio.DBusCallFlags.NONE, 1200, None)
        return True, ""
    except Exception as exc:
        return False, str(exc)


def control(action, player="", value=None):
    """Команда плееру: play/pause/playpause/next/prev/stop/seek/volume."""
    action = str(action or "").strip().lower()
    item = _pick(player)
    if item is None:
        return {"ok": False, "error": "MPRIS-плеер не найден"}
    method = {
        "play": "Play",
        "pause": "Pause",
        "playpause": "PlayPause",
        "next": "Next",
        "prev": "Previous",
        "previous": "Previous",
        "stop": "Stop",
    }.get(action)
    if method:
        ok, error = _call(item, method)
    elif action in ("seek", "position"):
        if not item.get("can_seek"):
            return {"ok": False, "error": "плеер не умеет перемотку"}
        try:
            offset = int(value or 0)
        except (TypeError, ValueError):
            offset = 0
        ok, error = _call(item, "Seek", gtkc.GLib.Variant("(x)", (offset,)))
    elif action == "volume":
        try:
            level = max(0.0, min(1.5, float(value)))
        except (TypeError, ValueError):
            level = 1.0
        conn = _conn()
        try:
            conn.call_sync(
                item["id"], _PATH, _PROPS, "Set",
                gtkc.GLib.Variant("(ssv)", (_PLAYER, "Volume",
                                            gtkc.GLib.Variant("d", (level,)))),
                gtkc.GLib.VariantType.new("()"),
                gtkc.Gio.DBusCallFlags.NONE, 1200, None)
            ok, error = True, ""
        except Exception as exc:
            ok, error = False, str(exc)
    elif action == "rate":
        try:
            level = max(0.25, min(4.0, float(value)))
        except (TypeError, ValueError):
            level = 1.0
        conn = _conn()
        try:
            conn.call_sync(
                item["id"], _PATH, _PROPS, "Set",
                gtkc.GLib.Variant("(ssv)", (_PLAYER, "Rate",
                                            gtkc.GLib.Variant("d", (level,)))),
                gtkc.GLib.VariantType.new("()"),
                gtkc.Gio.DBusCallFlags.NONE, 1200, None)
            ok, error = True, ""
        except Exception as exc:
            ok, error = False, str(exc)
    else:
        return {"ok": False, "error": "неизвестное действие"}
    with _LOCK:
        _CACHE["ts"] = 0.0
    if not ok:
        return {"ok": False, "error": error or "команда отклонена"}
    return {"ok": True, "player": item["id"], "action": action}


def status():
    items = players()
    active = next((item for item in items if item["playing"]),
                  items[0] if items else None)
    return {
        "ok": True,
        "available": _conn() is not None,
        "players": items,
        "active": active,
        "count": len(items),
    }
