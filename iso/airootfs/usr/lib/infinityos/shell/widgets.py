"""Система виджетов Infinity OS.

Виджеты — это лёгкие информационные карточки на рабочем столе: часы, погода,
загрузка CPU/RAM, диск, сеть, медиа, заметки и состояние AI. Backend собирает
метрики из /proc (на Linux), погоду — из Open-Meteo с локальным кэшем, а
состояние (какие виджеты включены, город, режим «большого» виджета) хранит в
секции `widgets` конфигурации оболочки.
"""
import json
import os
import platform
import re
import shutil
import socket
import threading
import time
import urllib.parse
import urllib.request

from . import core

_WEATHER_CACHE_TTL = 900
_weather_lock = threading.Lock()
_cpu_lock = threading.Lock()
_last_cpu = {"idle": 0, "total": 0}
_last_net = {"rx": 0, "tx": 0, "at": 0.0}

WIDGETS = [
    {"id": "clock", "name": "Время и дата", "icon": "clock", "kind": "clock"},
    {"id": "weather", "name": "Погода", "icon": "cloud", "kind": "weather"},
    {"id": "cpu", "name": "Процессор", "icon": "cpu", "kind": "metric"},
    {"id": "ram", "name": "Память", "icon": "ram", "kind": "metric"},
    {"id": "disk", "name": "Диск", "icon": "disk", "kind": "metric"},
    {"id": "network", "name": "Сеть (LAN)", "icon": "wifi", "kind": "metric"},
    {"id": "load", "name": "Загрузка системы", "icon": "activity", "kind": "metric"},
    {"id": "battery", "name": "Батарея", "icon": "battery", "kind": "metric"},
    {"id": "uptime", "name": "Время работы", "icon": "clock", "kind": "metric"},
    {"id": "calendar", "name": "Календарь", "icon": "clock", "kind": "calendar"},
    {"id": "media", "name": "Медиа", "icon": "play", "kind": "media"},
    {"id": "notes", "name": "Заметки", "icon": "notes", "kind": "notes"},
    {"id": "ai", "name": "AI и llama.cpp", "icon": "robot", "kind": "ai"},
    {"id": "big", "name": "Большой (составной)", "icon": "layers", "kind": "big"},
]
WIDGET_IDS = {item["id"] for item in WIDGETS}
# id пользовательского виджета: попадает в data-атрибуты и ключи состояния,
# поэтому только безопасные символы (как у id расширений, но короче).
_CUSTOM_ID_RE = re.compile(r"^[a-z0-9][a-z0-9._-]{0,63}$")


def _config():
    cfg = core.load_config()
    widgets = cfg.get("widgets")
    return widgets if isinstance(widgets, dict) else {}


def _coord(value, default, lo, hi):
    """Координата из конфига: 0 — валидное значение, мусор и NaN — дефолт."""
    try:
        number = float(value)
    except (TypeError, ValueError):
        return default
    if number != number:
        return default
    return max(lo, min(hi, number))


def state():
    cfg = _config()
    custom_items = _custom_list()
    custom_ids = {item["id"] for item in custom_items}
    items = cfg.get("items")
    if not isinstance(items, list):
        items = [item["id"] for item in WIDGETS if item["id"] != "big"]
    # Пользовательские виджеты — такие же элементы полотна, как системные.
    items = [str(x) for x in items
             if (str(x) in WIDGET_IDS or str(x) in custom_ids) and str(x) != "big"]
    weather = cfg.get("weather") if isinstance(cfg.get("weather"), dict) else {}
    try:
        columns = max(0, min(8, int(cfg.get("columns") or 0)))
    except (TypeError, ValueError):
        columns = 0
    try:
        gap = max(4, min(40, int(cfg.get("gap") if cfg.get("gap") is not None else 14)))
    except (TypeError, ValueError):
        gap = 14
    return {
        "enabled": cfg.get("enabled", True) is not False,
        "big": cfg.get("big", True) is not False,
        "floating": cfg.get("floating", True) is not False,
        "columns": columns,
        "gap": gap,
        "compact": cfg.get("compact", False) is True,
        "items": items,
        "weather": {
            "city": str(weather.get("city") or "Москва"),
            "lat": _coord(weather.get("lat"), 55.7558, -90.0, 90.0),
            "lon": _coord(weather.get("lon"), 37.6173, -180.0, 180.0),
            "units": "metric",
        },
        "positions": cfg.get("positions") if isinstance(cfg.get("positions"), dict) else {},
        "sizes": cfg.get("sizes") if isinstance(cfg.get("sizes"), dict) else {},
        "custom": _custom_list(),
        "catalog": WIDGETS + [
            {"id": item["id"], "name": item.get("name") or item["id"],
             "icon": item.get("icon") or "layers", "kind": "custom",
             "user": True}
            for item in _custom_list()
        ],
    }


def _custom_list():
    cfg = _config().get("custom")
    if not isinstance(cfg, list):
        return []
    items = []
    for raw in cfg:
        if not isinstance(raw, dict):
            continue
        ident = str(raw.get("id") or "").strip()
        if not ident:
            continue
        items.append({
            "id": ident,
            "name": str(raw.get("name") or "Мой виджет")[:60],
            "icon": str(raw.get("icon") or "layers")[:40],
            "kind": "custom",
            "text": str(raw.get("text") or "")[:2000],
            "link": str(raw.get("link") or "")[:800],
            "accent": str(raw.get("accent") or "")[:40],
            "value": str(raw.get("value") or "")[:200],
        })
    return items


def save_state(patch):
    if not isinstance(patch, dict):
        return state()
    payload = {}
    if "enabled" in patch:
        payload["enabled"] = bool(patch.get("enabled"))
    if "big" in patch:
        payload["big"] = bool(patch.get("big"))
    if "floating" in patch:
        payload["floating"] = bool(patch.get("floating"))
    if "compact" in patch:
        payload["compact"] = bool(patch.get("compact"))
    if "columns" in patch:
        try:
            payload["columns"] = max(0, min(8, int(patch.get("columns") or 0)))
        except (TypeError, ValueError):
            payload["columns"] = 0
    if "gap" in patch:
        try:
            payload["gap"] = max(4, min(40, int(patch.get("gap") or 14)))
        except (TypeError, ValueError):
            payload["gap"] = 14
    if isinstance(patch.get("items"), list):
        allowed = set(WIDGET_IDS) | {w["id"] for w in _custom_list()}
        payload["items"] = [str(x) for x in patch["items"]
                            if str(x) in allowed and str(x) != "big"]
    if isinstance(patch.get("weather"), dict):
        current = state()["weather"]
        w = dict(current)
        for key in ("city", "units"):
            if patch["weather"].get(key):
                w[key] = str(patch["weather"][key])
        for key in ("lat", "lon"):
            if patch["weather"].get(key) is not None:
                try:
                    w[key] = float(patch["weather"][key])
                except (TypeError, ValueError):
                    pass
        payload["weather"] = w
    if isinstance(patch.get("positions"), dict):
        payload["positions"] = patch["positions"]
    if isinstance(patch.get("sizes"), dict):
        payload["sizes"] = patch["sizes"]
    if payload:
        core.save_config({"widgets": payload})
    return state()


def toggle_enabled():
    current = state()
    return save_state({"enabled": not current.get("enabled", True)})


def save_custom(data):
    """Создать или изменить пользовательский виджет."""
    if not isinstance(data, dict):
        return {"ok": False, "error": "Нужен объект виджета"}
    cfg = _config()
    custom = _custom_list()
    ident = str(data.get("id") or "").strip()
    if not ident:
        ident = "u" + str(int(time.time() * 1000))
    # id попадает в data-атрибуты, ключи items и позиции полотна. Не даём
    # занять имя системного виджета (иначе в каталоге будет два «cpu») и
    # пропускаем только безопасные символы.
    if ident in WIDGET_IDS:
        return {"ok": False, "error": "id занят системным виджетом"}
    if not _CUSTOM_ID_RE.match(ident):
        return {"ok": False, "error": "в id допустимы латиница, цифры, . _ -"}
    # accent подставляется в style="border-color:…" карточки. Принимаем
    # только #rrggbb, иначе значение могло бы добавить произвольные CSS-свойства.
    accent = str(data.get("accent") or "").strip()
    accent = accent.lower() if re.match(r"^#[0-9a-fA-F]{6}$", accent) else ""
    item = {
        "id": ident,
        "name": str(data.get("name") or "Мой виджет")[:60],
        "icon": str(data.get("icon") or "layers")[:40],
        "text": str(data.get("text") or "")[:2000],
        "link": str(data.get("link") or "")[:800],
        "accent": accent,
        "value": str(data.get("value") or "")[:200],
    }
    replaced = False
    for idx, old in enumerate(custom):
        if old["id"] == ident:
            custom[idx] = item
            replaced = True
            break
    if not replaced:
        custom.append(item)
    items = list(cfg.get("items") if isinstance(cfg.get("items"), list) else [])
    if ident not in items:
        items.append(ident)
    core.save_config({"widgets": {"custom": custom, "items": items}})
    return {"ok": True, "widget": item, "state": state()}


def delete_custom(ident):
    ident = str(ident or "").strip()
    if not ident:
        return {"ok": False, "error": "Не указан виджет"}
    cfg = _config()
    custom = [w for w in _custom_list() if w["id"] != ident]
    items = [x for x in (cfg.get("items") or []) if str(x) != ident]
    core.save_config({"widgets": {"custom": custom, "items": items}})
    return {"ok": True, "state": state()}


# ───────────────────────────── системные метрики ─────────────────────────────
def _read(path):
    try:
        with open(path, "r", encoding="utf-8", errors="replace") as fh:
            return fh.read()
    except OSError:
        return ""


def _cpu_times():
    data = _read("/proc/stat")
    for line in data.splitlines():
        if line.startswith("cpu "):
            parts = [int(x) for x in line.split()[1:] if x.isdigit()]
            if len(parts) >= 4:
                idle = parts[3] + (parts[4] if len(parts) > 4 else 0)
                return idle, sum(parts)
    return None, None


def cpu_percent():
    """Загрузка CPU между вызовами. Первый вызов — по loadavg."""
    with _cpu_lock:
        idle, total = _cpu_times()
        if idle is None:
            try:
                load = os.getloadavg()[0]
                cores = os.cpu_count() or 1
                return max(0.0, min(100.0, load / cores * 100.0))
            except (OSError, AttributeError):
                return 0.0
        prev = dict(_last_cpu)
        _last_cpu.update({"idle": idle, "total": total})
        d_total = total - prev["total"]
        d_idle = idle - prev["idle"]
        if d_total <= 0:
            return 0.0
        return max(0.0, min(100.0, (1.0 - d_idle / d_total) * 100.0))


def _meminfo():
    info = {}
    for line in _read("/proc/meminfo").splitlines():
        key, _, rest = line.partition(":")
        parts = rest.strip().split()
        if parts and parts[0].isdigit():
            info[key] = int(parts[0]) * 1024
    total = info.get("MemTotal") or 0
    available = info.get("MemAvailable") or info.get("MemFree") or 0
    used = max(0, total - available)
    swap_total = info.get("SwapTotal") or 0
    swap_used = max(0, swap_total - (info.get("SwapFree") or 0))
    return {
        "total": total, "used": used, "available": available,
        "percent": round(used / total * 100.0, 1) if total else 0.0,
        "swap_total": swap_total, "swap_used": swap_used,
        "swap_percent": round(swap_used / swap_total * 100.0, 1) if swap_total else 0.0,
    }


def _disk(path):
    try:
        usage = shutil.disk_usage(path or "/")
        return {
            "total": usage.total, "used": usage.used, "free": usage.free,
            "percent": round(usage.used / usage.total * 100.0, 1) if usage.total else 0.0,
            "path": path or "/",
        }
    except OSError:
        return {"total": 0, "used": 0, "free": 0, "percent": 0.0, "path": path or "/"}


def _net_totals():
    rx = tx = 0
    for line in _read("/proc/net/dev").splitlines():
        if ":" not in line:
            continue
        name, _, rest = line.partition(":")
        if name.strip() == "lo":
            continue
        parts = rest.split()
        if len(parts) >= 9:
            try:
                rx += int(parts[0])
                tx += int(parts[8])
            except ValueError:
                pass
    return rx, tx


def network(dt=None, rx=None, tx=None):
    now = time.time()
    if rx is None:
        rx, tx = _net_totals()
    prev = dict(_last_net)
    _last_net.update({"rx": rx, "tx": tx, "at": now})
    elapsed = now - (prev.get("at") or now)
    if elapsed <= 0 or not prev.get("at"):
        elapsed = 1.0
    down = max(0, rx - prev["rx"]) / elapsed
    up = max(0, tx - prev["tx"]) / elapsed
    return {
        "down": down, "up": up, "rx_total": rx, "tx_total": tx,
        "hostname": socket.gethostname(),
        "lan": _lan_ip(),
    }


def _lan_ip():
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            sock.connect(("8.8.8.8", 80))
            return sock.getsockname()[0]
        finally:
            sock.close()
    except OSError:
        return ""


def _loadavg():
    try:
        one, five, fifteen = os.getloadavg()
    except (OSError, AttributeError):
        return {"1": 0.0, "5": 0.0, "15": 0.0}
    return {"1": round(one, 2), "5": round(five, 2), "15": round(fifteen, 2)}


def _uptime():
    try:
        with open("/proc/uptime", "r", encoding="utf-8") as fh:
            return float(fh.read().split()[0])
    except (OSError, ValueError, IndexError):
        return 0.0


def _battery():
    """Читает первую батарею из /sys/class/power_supply (без внешних команд)."""
    root = "/sys/class/power_supply"
    try:
        names = sorted(os.listdir(root))
    except OSError:
        return {"present": False, "percent": 0, "status": "", "plugged": False}
    for name in names:
        folder = os.path.join(root, name)
        if _read(os.path.join(folder, "type")).strip() != "Battery":
            continue
        raw = _read(os.path.join(folder, "capacity")).strip()
        try:
            percent = max(0, min(100, int(float(raw))))
        except (TypeError, ValueError):
            percent = 0
        status = _read(os.path.join(folder, "status")).strip()
        return {
            "present": True,
            "percent": percent,
            "status": status,
            "plugged": status in ("Charging", "Full"),
        }
    return {"present": False, "percent": 0, "status": "", "plugged": False}


def metrics():
    rx, tx = _net_totals()
    net = network(rx=rx, tx=tx)
    home = os.path.expanduser("~")
    return {
        "ok": True,
        "at": time.time(),
        "platform": platform.system(),
        "hostname": socket.gethostname(),
        "cpu": {
            "percent": round(cpu_percent(), 1),
            "count": os.cpu_count() or 1,
        },
        "ram": _meminfo(),
        "disk": _disk("/"),
        "home": _disk(home),
        "network": net,
        "load": _loadavg(),
        "uptime": _uptime(),
        "battery": _battery(),
    }


# ─────────────────────────────── погода ───────────────────────────────
_WEATHER_CODES = {
    0: ("Ясно", "sun"), 1: ("Малооблачно", "sun"), 2: ("Переменная облачность", "cloud"),
    3: ("Пасмурно", "cloud"), 45: ("Туман", "cloud"), 48: ("Изморозь", "cloud"),
    51: ("Морось", "rain"), 53: ("Морось", "rain"), 55: ("Морось", "rain"),
    56: ("Ледяная морось", "rain"), 57: ("Ледяная морось", "rain"),
    61: ("Небольшой дождь", "rain"), 63: ("Дождь", "rain"), 65: ("Сильный дождь", "rain"),
    66: ("Ледяной дождь", "rain"), 67: ("Ледяной дождь", "rain"),
    71: ("Небольшой снег", "snow"), 73: ("Снег", "snow"), 75: ("Сильный снег", "snow"),
    77: ("Снежная крупа", "snow"), 80: ("Ливень", "rain"), 81: ("Ливень", "rain"),
    82: ("Сильный ливень", "rain"), 85: ("Снегопад", "snow"), 86: ("Снегопад", "snow"),
    95: ("Гроза", "storm"), 96: ("Гроза с градом", "storm"), 99: ("Гроза с градом", "storm"),
}


def _weather_cache_path():
    return core.DATA_DIR / "widgets_weather.json"


def _read_weather_cache():
    try:
        with open(_weather_cache_path(), "r", encoding="utf-8") as fh:
            data = json.load(fh)
            if isinstance(data, dict):
                return data
    except (OSError, ValueError):
        pass
    return {}


def _write_weather_cache(data):
    try:
        path = _weather_cache_path()
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".tmp")
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump(data, fh, ensure_ascii=False)
        os.replace(tmp, path)
    except OSError:
        pass


def _fetch_json(url, timeout=6.0):
    req = urllib.request.Request(url, headers={
        "User-Agent": "InfinityOS/1.0 (widgets)",
        "Accept": "application/json",
    })
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8", "replace") or "{}")


def weather(force=False):
    cfg = state()["weather"]
    cache = _read_weather_cache()
    now = time.time()
    cached = cache.get("data") if isinstance(cache.get("data"), dict) else None
    if cached and not force and now - float(cache.get("at") or 0) < _WEATHER_CACHE_TTL:
        cached["cached"] = True
        return cached
    lat, lon = cfg["lat"], cfg["lon"]
    url = ("https://api.open-meteo.com/v1/forecast?latitude=%s&longitude=%s"
           "&current=temperature_2m,relative_humidity_2m,apparent_temperature,"
           "is_day,precipitation,weather_code,wind_speed_10m"
           "&daily=temperature_2m_max,temperature_2m_min,weather_code"
           "&timezone=auto&forecast_days=4") % (lat, lon)
    try:
        data = _fetch_json(url)
        current = data.get("current") or {}
        daily = data.get("daily") or {}
        code = int(current.get("weather_code") or 0)
        label, icon = _WEATHER_CODES.get(code, ("Погода", "cloud"))
        days = []
        times = daily.get("time") or []
        for idx, day in enumerate(times[:4]):
            dcode = 0
            try:
                dcode = int((daily.get("weather_code") or [0])[idx] or 0)
            except (IndexError, ValueError):
                pass
            dlabel, dicon = _WEATHER_CODES.get(dcode, ("", "cloud"))
            days.append({
                "date": day,
                "max": (daily.get("temperature_2m_max") or [None])[idx]
                if idx < len(daily.get("temperature_2m_max") or []) else None,
                "min": (daily.get("temperature_2m_min") or [None])[idx]
                if idx < len(daily.get("temperature_2m_min") or []) else None,
                "label": dlabel, "icon": dicon,
            })
        payload = {
            "ok": True,
            "city": cfg["city"],
            "temperature": current.get("temperature_2m"),
            "feels": current.get("apparent_temperature"),
            "humidity": current.get("relative_humidity_2m"),
            "wind": current.get("wind_speed_10m"),
            "precipitation": current.get("precipitation"),
            "is_day": bool(current.get("is_day", 1)),
            "code": code, "label": label, "icon": icon,
            "days": days,
            "updated": now,
            "cached": False,
        }
        with _weather_lock:
            _write_weather_cache({"at": now, "data": payload})
        return payload
    except Exception as exc:
        if cached:
            cached["cached"] = True
            cached["stale"] = True
            cached["error"] = str(exc)
            return cached
        return {"ok": False, "error": str(exc), "city": cfg["city"],
                "label": "Нет данных", "temperature": None, "days": []}


def summary():
    """Всё, что нужно виджетам за один запрос."""
    from . import ai_bridge, media as media_mod, notes as notes_mod

    try:
        media_state = media_mod.media.status()
    except Exception:
        media_state = {}
    try:
        ai_state = ai_bridge.status()
    except Exception:
        ai_state = {"running": False}
    try:
        notes_count = len(notes_mod.list_notes())
    except Exception:
        notes_count = 0
    try:
        weather_state = weather()
    except Exception as exc:
        weather_state = {"ok": False, "error": str(exc)}
    return {
        "state": state(),
        "metrics": metrics(),
        "weather": weather_state,
        "media": media_state,
        "ai": {
            "running": bool(ai_state.get("running")),
            "provider": ai_state.get("provider") or "local",
            "model": ai_state.get("model") or "",
            "port": ai_state.get("port") or 0,
        },
        "notes": {"count": notes_count},
    }
