"""Системные интеграции Infinity OS: звук, раскладка, сеть, режим окон, горячие клавиши."""
import configparser
import copy
import functools
import glob
import io
import json
import os
import re
import shutil
import subprocess
import tarfile
import tempfile
import threading
import time
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path

from . import core
from .theme_palettes import is_light as _theme_is_light

HOTKEYS_PATH = core.CONFIG_DIR / "hotkeys.json"
# Клавиши, которые можно назначать в центре управления. Domicile сам
# обрабатывает сочетания; здесь остаётся только проверка пользовательского
# ввода перед сохранением в hotkeys.json.
KEYS = set("ABCDEFGHIJKLMNOPQRSTUVWXYZ") | {str(i) for i in range(0, 10)} | {
    "F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12",
    "RETURN", "SPACE", "TAB", "ESCAPE", "BACKSPACE", "DELETE", "INSERT", "HOME",
    "END", "PAGE_UP", "PAGE_DOWN", "LEFT", "RIGHT", "UP", "DOWN", "PRINT",
    "XF86AudioRaiseVolume", "XF86AudioLowerVolume", "XF86AudioMute",
    "XF86AudioPlay", "XF86AudioNext", "XF86AudioPrev",
}

AUDIO_SINK = "@DEFAULT_AUDIO_SINK@"


def _run(cmd, timeout=8, stdin=None):
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout,
                              input=stdin)
        return proc.returncode, proc.stdout, proc.stderr
    except (OSError, subprocess.SubprocessError) as exc:
        return 127, "", str(exc)


_HEX_RE = re.compile(r"^#[0-9a-fA-F]{6}$")


def _norm_hex(value):
    """Нормализует пользовательский цвет к '#rrggbb'; пусто — нет значения."""
    text = str(value or "").strip()
    if not text:
        return ""
    if not text.startswith("#"):
        text = "#" + text
    return text.lower() if _HEX_RE.match(text) else ""


def sync_theme(theme=None):
    """Синхронизирует GTK/GNOME-приложения и тему Domicile.

    Domicile управляет окнами сам, поэтому здесь остаются только настройки
    GTK-приложений и общий синхронизатор темы.
    """
    try:
        cfg = core.load_config()
    except Exception:
        cfg = {}
    if theme is None:
        raw_theme = cfg.get("theme") or "light"
        if isinstance(raw_theme, dict):
            raw_theme = raw_theme.get("mode") or "light"
        theme = str(raw_theme)
    elif isinstance(theme, dict):
        theme = str(theme.get("mode") or "light")
    win = cfg.get("window")
    win = win if isinstance(win, dict) else {}
    try:
        _write_gtk_settings(win.get("buttons_position") or "right",
                            win.get("button_order"),
                            theme,
                            bool(win.get("csd", False)))
    except Exception:
        pass
    try:
        from . import theme_sync
        theme_sync.apply(theme)
    except Exception:
        pass


@functools.lru_cache(maxsize=None)
def _has(name):
    """Есть ли команда в PATH. PATH и набор пакетов в сессии не меняются."""
    return shutil.which(name) is not None


# ---------------- звук ----------------
def _pactl_devices(kind):
    """Список устройств PipeWire/PulseAudio: [{'name', 'description'}]."""
    if not _has("pactl"):
        return []
    devices = []
    current = None
    rc, out, _ = _run(["pactl", "list", kind], timeout=5)
    if rc != 0:
        return devices
    for line in out.splitlines():
        line = line.strip()
        if line.startswith("Name:"):
            current = {"name": line.split(":", 1)[1].strip(),
                       "description": ""}
            devices.append(current)
        elif line.startswith("Description:") and current is not None:
            current["description"] = line.split(":", 1)[1].strip()
    return [d for d in devices if d["name"]]


def audio_status():
    if not _has("wpctl"):
        return {"ok": False, "reason": "wpctl недоступен", "volume": 0, "muted": False,
                "sinks": [], "sources": [], "default_sink": "", "default_source": ""}
    rc, out, _ = _run(["wpctl", "get-volume", AUDIO_SINK], timeout=3)
    volume, muted = 0, False
    if rc == 0:
        match = re.search(r"Volume:\s*([0-9.]+)", out)
        if match:
            volume = int(round(float(match.group(1)) * 100))
        muted = "MUTED" in out
    default_sink = ""
    default_source = ""
    if _has("pactl"):
        rc2, out2, _ = _run(["pactl", "get-default-sink"], timeout=3)
        default_sink = out2.strip() if rc2 == 0 else ""
        rc3, out3, _ = _run(["pactl", "get-default-source"], timeout=3)
        default_source = out3.strip() if rc3 == 0 else ""
    sinks = []
    for dev in _pactl_devices("sinks"):
        sinks.append({
            "name": dev["name"],
            "description": dev["description"] or dev["name"],
            "default": dev["name"] == default_sink,
        })
    sources = []
    for dev in _pactl_devices("sources"):
        # Мониторы — это «виртуальные входы» выхода; в списке микрофонов они
        # только путают, поэтому показываем реальные источники.
        if ".monitor" in dev["name"]:
            continue
        sources.append({
            "name": dev["name"],
            "description": dev["description"] or dev["name"],
            "default": dev["name"] == default_source,
        })
    return {"ok": rc == 0, "volume": volume, "muted": muted,
            "sinks": sinks, "sources": sources,
            "default_sink": default_sink, "default_source": default_source}


def audio_light():
    """Громкость/mute дефолтного sink — только для иконки панели.

    Полный audio_status() делает wpctl + pactl×4 (5 подпроцессов), а панель
    опрашивает его ради одной иконки. Здесь один wpctl; список устройств
    остаётся в полном endpoint'е для поповера.
    """
    if not _has("wpctl"):
        return {"ok": False, "volume": 0, "muted": False}
    rc, out, _ = _run(["wpctl", "get-volume", AUDIO_SINK], timeout=3)
    volume, muted = 0, False
    if rc == 0:
        match = re.search(r"Volume:\s*([0-9.]+)", out)
        if match:
            volume = int(round(float(match.group(1)) * 100))
        muted = "MUTED" in out
    return {"ok": rc == 0, "volume": volume, "muted": muted}


def set_volume(value):
    try:
        value = max(0, min(150, int(value)))
    except (TypeError, ValueError):
        return {"ok": False}
    rc, _, err = _run(["wpctl", "set-volume", AUDIO_SINK, f"{value}%"], timeout=3)
    return {"ok": rc == 0, "error": err.strip(), "volume": value}


def set_muted(muted):
    rc, _, err = _run(["wpctl", "set-mute", AUDIO_SINK,
                       "1" if muted else "0"], timeout=3)
    return {"ok": rc == 0, "error": err.strip()}


def set_default_sink(name):
    if not name or not _has("pactl"):
        return {"ok": False}
    rc, _, err = _run(["pactl", "set-default-sink", name], timeout=4)
    return {"ok": rc == 0, "error": err.strip()}


def set_default_source(name):
    if not name or not _has("pactl"):
        return {"ok": False}
    rc, _, err = _run(["pactl", "set-default-source", name], timeout=4)
    return {"ok": rc == 0, "error": err.strip()}


# ---------------- яркость ----------------
_BACKLIGHT_ROOT = "/sys/class/backlight"


def _read_int(path):
    try:
        with open(path, "r", encoding="utf-8") as fh:
            return int(float(fh.read().strip() or 0))
    except (OSError, ValueError):
        return -1


def _backlight_dir():
    """Каталог первого устройства подсветки в sysfs (или пустая строка)."""
    try:
        names = sorted(os.listdir(_BACKLIGHT_ROOT))
    except OSError:
        return ""
    for name in names:
        path = os.path.join(_BACKLIGHT_ROOT, name)
        if os.path.isdir(path):
            return path
    return ""


def brightness_status():
    """Яркость экрана в процентах.

    sysfs читается без подпроцессов, поэтому опрос дешёвый; brightnessctl
    нужен только для записи (он работает через logind/polkit, без root).
    На десктопе/в VM подсветки нет — `available: false`, панель прячет
    регулятор и не показывает OSD.
    """
    base = _backlight_dir()
    if base:
        raw = _read_int(os.path.join(base, "brightness"))
        top = _read_int(os.path.join(base, "max_brightness"))
        if raw >= 0 and top > 0:
            return {"ok": True, "available": True,
                    "percent": int(round(raw * 100.0 / top)),
                    "device": os.path.basename(base), "method": "sysfs"}
    if _has("brightnessctl"):
        rc, out, _ = _run(["brightnessctl", "-m"], timeout=3)
        if rc == 0:
            # intel_backlight,backlight,1200,50%,600
            parts = (out.strip().splitlines() or [""])[0].split(",")
            if len(parts) >= 4:
                try:
                    percent = int(parts[3].rstrip("%"))
                except ValueError:
                    percent = 0
                return {"ok": True, "available": True, "percent": percent,
                        "device": parts[0], "method": "brightnessctl"}
    return {"ok": False, "available": False, "percent": 0,
            "error": "подсветка не найдена"}


def set_brightness(value=None, delta=None):
    """Задаёт яркость в процентах или сдвигает её на `delta` пунктов."""
    def _num(raw, default=0):
        try:
            return int(raw)
        except (TypeError, ValueError):
            return default

    if _has("brightnessctl"):
        if delta is not None:
            step = _num(delta, 5)
            arg = ("%d%%+" % step) if step >= 0 else ("%d%%-" % abs(step))
        else:
            arg = "%d%%" % max(0, min(100, _num(value)))
        rc, _, err = _run(["brightnessctl", "set", arg], timeout=4)
        result = {"ok": rc == 0}
        if rc != 0:
            result["error"] = err.strip()
    else:
        base = _backlight_dir()
        top = _read_int(os.path.join(base, "max_brightness")) if base else -1
        if not base or top <= 0:
            return {"ok": False, "available": False,
                    "error": "подсветка не найдена"}
        current = max(0, _read_int(os.path.join(base, "brightness")))
        if delta is not None:
            target = current + int(round(top * _num(delta, 5) / 100.0))
        else:
            target = int(round(top * max(0, min(100, _num(value))) / 100.0))
        # Ноль полностью гасит экран и на некоторых панелях не будится
        # клавишами — оставляем минимум в 1% (иначе на панели с шагом
        # 0..1000 один «шаг» округлялся бы до 0%).
        minimum = max(1, int(round(top / 100.0)))
        target = max(minimum, min(top, target))
        try:
            with open(os.path.join(base, "brightness"), "w",
                      encoding="utf-8") as fh:
                fh.write(str(target))
            result = {"ok": True}
        except OSError as exc:
            result = {"ok": False, "error": str(exc)}
    result.update(brightness_status())
    return result


# ---------------- батарея ----------------
_POWER_SUPPLY = "/sys/class/power_supply"


def battery_status():
    """Состояние батареи из sysfs (без upower и подпроцессов).

    На десктопе батареи нет — панель по `present: false` прячет индикатор.
    """
    percent = None
    state = ""
    present = False
    try:
        names = sorted(os.listdir(_POWER_SUPPLY))
    except OSError:
        names = []
    for name in names:
        base = os.path.join(_POWER_SUPPLY, name)
        try:
            with open(os.path.join(base, "type"), "r", encoding="utf-8") as fh:
                kind = fh.read().strip()
        except OSError:
            continue
        if kind != "Battery":
            continue
        present = True
        capacity = _read_int(os.path.join(base, "capacity"))
        if capacity >= 0:
            percent = capacity
        try:
            with open(os.path.join(base, "status"), "r", encoding="utf-8") as fh:
                state = fh.read().strip()
        except OSError:
            pass
        break
    low = state.lower()
    return {"ok": present, "present": present, "percent": percent,
            "state": state, "charging": low == "charging",
            "full": low == "full"}


# ---------------- раскладка ----------------
def keyboard_status():
    """Сохранённая раскладка. Domicile применяет её сам при старте."""
    cfg = core.load_config().get("input") or {}
    return {
        "layouts": str(cfg.get("kb_layout") or "us,ru"),
        "options": str(cfg.get("kb_options") or "grp:alt_shift_toggle"),
        "keyboards": [],
        "gestures": cfg.get("gestures", True) is not False,
        "available": ["us", "ru", "de", "fr", "es", "ua", "pl", "cz", "tr", "cn"],
        "compositor": "domicile",
    }


SWITCH_OPTIONS = [
    {"id": "grp:alt_shift_toggle", "label": "Alt+Shift"},
    {"id": "grp:win_space_toggle", "label": "Super+Space"},
    {"id": "grp:ctrl_shift_toggle", "label": "Ctrl+Shift"},
    {"id": "grp:caps_toggle", "label": "Caps Lock"},
    {"id": "grp:alt_caps_toggle", "label": "Alt+Caps Lock"},
]


def keyboard_switch(direction="next"):
    """Переключает сохранённый порядок раскладок для Domicile.

    У движка нет runtime IPC смены раскладки: оболочка хранит порядок
    языков в shell.json, и Domicile читает его сам.
    """
    direction = "prev" if str(direction).lower() in ("prev", "previous") else "next"
    cfg = core.load_config().get("input") or {}
    layouts = [part.strip() for part in
               str(cfg.get("kb_layout") or "us,ru").split(",") if part.strip()]
    if not layouts:
        return {"ok": False, "error": "раскладки не настроены",
                "compositor": "domicile"}
    if direction == "prev":
        layouts = layouts[-1:] + layouts[:-1]
    else:
        layouts = layouts[1:] + layouts[:1]
    core.save_config({"input": {"kb_layout": ",".join(layouts)}})
    return {"ok": True, "direction": direction,
            "layouts": ",".join(layouts), "compositor": "domicile"}


def set_keyboard(layouts, options, gestures=None):
    if not isinstance(layouts, str):
        return {"ok": False, "error": "layouts must be a string"}
    clean = ",".join(part.strip() for part in layouts.split(",") if part.strip())
    if not clean or not re.fullmatch(r"[a-zA-Z0-9_,-]+", clean):
        return {"ok": False, "error": "некорректная раскладка"}
    if options and not re.fullmatch(r"[a-zA-Z0-9_:,-]+", options):
        return {"ok": False, "error": "некорректные параметры переключения"}
    patch = {"kb_layout": clean, "kb_options": options or ""}
    if gestures is not None:
        patch["gestures"] = bool(gestures)
    core.save_config({"input": patch})
    return {"ok": True, "layouts": clean, "options": options or "",
            "compositor": "domicile"}


# ---------------- сеть ----------------
def _split_nm(line):
    parts, buf, escape = [], [], False
    for char in line:
        if escape:
            buf.append(char)
            escape = False
        elif char == "\\":
            escape = True
        elif char == ":":
            parts.append("".join(buf))
            buf = []
        else:
            buf.append(char)
    parts.append("".join(buf))
    return parts


# 2.2: панель опрашивает сеть каждые 15 с, поповер Wi-Fi — каждые 6 с, а
# network_status() — это 3–5 запусков nmcli (device status, radio, wifi list,
# device show, hostname). Кэш на 10 с убирает лишние форки; любое действие
# (переключение radio, подключение, скан, отключение) сбрасывает кэш, чтобы
# интерфейс не показывал старое состояние.
_NET_LOCK = threading.Lock()
_NET_CACHE = None
_NET_TS = 0.0
_NET_TTL = 10.0


def invalidate_network():
    global _NET_CACHE, _NET_TS
    with _NET_LOCK:
        _NET_CACHE = None
        _NET_TS = 0.0


def network_status(force=False):
    global _NET_CACHE, _NET_TS
    now = time.time()
    if not force:
        with _NET_LOCK:
            if _NET_CACHE is not None and now - _NET_TS < _NET_TTL:
                return copy.deepcopy(_NET_CACHE)
    if not _has("nmcli"):
        return {"ok": False, "reason": "NetworkManager не установлен", "devices": [],
                "wifi": [], "wifi_enabled": False, "wifi_available": False}
    devices = []
    rc, out, _ = _run(["nmcli", "-t", "-f", "DEVICE,TYPE,STATE,CONNECTION",
                       "device", "status"], timeout=6)
    if rc == 0:
        for line in out.splitlines():
            fields = _split_nm(line)
            while len(fields) < 4:
                fields.append("")
            if fields[1] in ("loopback",):
                continue
            devices.append({
                "device": fields[0], "type": fields[1], "state": fields[2],
                "connection": fields[3],
            })
    wifi = []
    wifi_dev = next((d["device"] for d in devices
                     if d["type"] == "wifi" and d["state"] != "unmanaged"), "")
    radio = _run(["nmcli", "radio", "wifi"], timeout=4)
    wifi_enabled = radio[1].strip().startswith("enabled")
    if wifi_dev:
        rc2, out2, _ = _run(["nmcli", "-t", "-f", "IN-USE,SSID,SIGNAL,SECURITY",
                             "device", "wifi", "list", "--rescan", "no"], timeout=10)
        if rc2 == 0:
            seen = set()
            for line in out2.splitlines():
                fields = _split_nm(line)
                if len(fields) < 4 or not fields[1] or fields[1] in seen:
                    continue
                seen.add(fields[1])
                try:
                    signal = int(fields[2])
                except ValueError:
                    signal = 0
                wifi.append({
                    "ssid": fields[1], "signal": signal, "security": fields[3],
                    "active": fields[0] == "*",
                })
            wifi.sort(key=lambda item: (-item["active"], -item["signal"]))
    for dev in devices:
        if dev["state"] != "connected":
            continue
        rc3, out3, _ = _run(["nmcli", "-t", "-f", "IP4.ADDRESS,IP4.GATEWAY",
                             "device", "show", dev["device"]], timeout=5)
        if rc3 == 0:
            for line in out3.splitlines():
                key, _, value = line.partition(":")
                if key == "IP4.ADDRESS":
                    dev["ip"] = value.split("/")[0]
                elif key == "IP4.GATEWAY":
                    dev["gateway"] = value
    hostname = _run(["hostname"], timeout=2)[1].strip()
    result = {
        "ok": True, "devices": devices, "wifi": wifi,
        "wifi_enabled": wifi_enabled, "wifi_available": bool(wifi_dev),
        "wifi_device": wifi_dev, "hostname": hostname,
    }
    with _NET_LOCK:
        _NET_CACHE = copy.deepcopy(result)
        _NET_TS = now
    return result


def wifi_toggle(enabled):
    if not _has("nmcli"):
        return {"ok": False}
    rc, _, err = _run(["nmcli", "radio", "wifi", "on" if enabled else "off"], timeout=8)
    invalidate_network()
    return {"ok": rc == 0, "error": err.strip()}


def wifi_connect(ssid, password="", device=""):
    if not ssid:
        return {"ok": False, "error": "не указана сеть"}
    cmd = ["nmcli", "device", "wifi", "connect", ssid]
    if password:
        cmd += ["password", password]
    if device:
        cmd += ["ifname", device]
    rc, out, err = _run(cmd, timeout=45)
    invalidate_network()
    return {"ok": rc == 0, "message": (out or err).strip()[:400]}


def wifi_scan(device=""):
    """Обновить список сетей: NetworkManager пересканирует эфир."""
    if not _has("nmcli"):
        return {"ok": False, "error": "NetworkManager не установлен"}
    cmd = ["nmcli", "device", "wifi", "list", "--rescan", "yes"]
    if device:
        cmd += ["ifname", device]
    _run(cmd, timeout=25)
    # Свежий скан должен попасть и в закэшированный статус.
    invalidate_network()
    return network_status(force=True)


def network_disconnect(device):
    if not device:
        return {"ok": False}
    rc, _, err = _run(["nmcli", "device", "disconnect", device], timeout=15)
    invalidate_network()
    return {"ok": rc == 0, "error": err.strip()}


def set_hostname(name):
    name = (name or "").strip()
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9-]{0,62}", name):
        return {"ok": False, "error": "некорректное имя"}
    rc, _, err = _root_run(["hostnamectl", "set-hostname", name], timeout=8)
    if rc != 0:
        return {"ok": False, "error": err.strip()}
    core.save_config({"system": {"hostname": name}})
    invalidate_network()
    return {"ok": True}


# ---------------- окна ----------------
def window_status():
    cfg = core.load_config().get("window", {})
    # Domicile owns its windows inside the engine: the backend has no client
    # list or minimize state to report.
    return {
        "config": cfg,
        "minimized": 0,
        "clients": 0,
        "gaps_in": cfg.get("gaps_in") if isinstance(cfg, dict) else None,
        "compositor": "domicile",
    }


def _gtk_decoration_layout(position, order, csd=True):
    """Строка gtk-decoration-layout для GTK-приложений (GNOME, Nautilus и др.).

    Формат: «[сторона:]кнопки». GTK рисует кнопки в собственных заголовках
    (CSD) — без этой настройки у каждого приложения свой набор и порядок,
    из-за чего окна выглядят разнобойно. Приводим их к настройкам оболочки.
    Если `csd` выключен, кнопки в заголовках GTK-приложений скрываются:
    управление окном остаётся за оболочкой Domicile (док, горячие клавиши).
    """
    if not csd:
        return ":"
    names = [n for n in (order or []) if n in ("minimize", "maximize", "close")]
    if not names:
        names = ["minimize", "maximize", "close"]
    return ":" + ",".join(names)


def _write_gtk_settings(position="right", order=None, theme=None, csd=True,
                        icon=None, cursor=None, cursor_size=None, font=None):
    """Пишет gtk-3.0/gtk-4.0 settings.ini: кнопки, тёмная тема, шрифты.

    Значения не перетирают чужие ключи — файл читается, обновляются только
    нужные строки. Ошибки ввода-вывода не критичны: приложение просто
    останется с оформлением по умолчанию.

    BUILTIN-GTK: раньше в модуле было две функции с этим именем. Вторая
    (иконки/курсор) перекрывала первую, поэтому вызов из
    `apply_window_config` попадал в чужую сигнатуру: `order` уходил в
    `gtk-cursor-theme-name`, `theme` — в `int(cursor_size)`, и запись
    падала. Из-за этого `gtk-application-prefer-dark-theme` и
    `gtk-theme-name` не обновлялись, а CSD-рамки сторонних приложений
    оставались чёрными на светлых темах. Теперь одна функция умеет и то,
    и другое.
    """
    if theme is None:
        try:
            theme = core.load_config().get("theme")
        except Exception:
            theme = None
    if isinstance(theme, dict):
        theme = theme.get("mode")
    layout = _gtk_decoration_layout(position, order, csd)
    dark = not _theme_is_light(theme)
    values = {
        "gtk-decoration-layout": layout,
        "gtk-application-prefer-dark-theme": "true" if dark else "false",
        # Adwaita есть в базовой поставке GTK3/GTK4. Имя темы задаём явно,
        # иначе на светлой теме приложение могло остаться на тёмном дефолте.
        "gtk-theme-name": "Adwaita-dark" if dark else "Adwaita",
    }
    if icon:
        values["gtk-icon-theme-name"] = str(icon)
    if cursor:
        values["gtk-cursor-theme-name"] = str(cursor)
    if cursor_size:
        try:
            values["gtk-cursor-theme-size"] = str(int(cursor_size))
        except (TypeError, ValueError):
            pass
    if font:
        values["gtk-font-name"] = "%s 11" % str(font)
    for rel in (".config/gtk-3.0/settings.ini", ".config/gtk-4.0/settings.ini"):
        path = Path(os.path.expanduser("~")) / rel
        parser = configparser.ConfigParser(interpolation=None, strict=False)
        parser.optionxform = str
        try:
            if path.is_file():
                parser.read(path, encoding="utf-8")
        except (OSError, configparser.Error):
            parser = configparser.ConfigParser(interpolation=None, strict=False)
            parser.optionxform = str
        if not parser.has_section("Settings"):
            parser.add_section("Settings")
        for key, value in values.items():
            parser.set("Settings", key, value)
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            tmp = path.with_suffix(".tmp")
            with open(tmp, "w", encoding="utf-8") as fh:
                parser.write(fh)
            os.replace(tmp, path)
        except OSError:
            pass
    # Уже запущенные GTK/GNOME-приложения слушают GSettings, а не файл.
    if _has("gsettings"):
        _run(["gsettings", "set", "org.gnome.desktop.interface",
              "color-scheme", "prefer-dark" if dark else "default"], timeout=5)
        _run(["gsettings", "set", "org.gnome.desktop.interface",
              "gtk-theme", "Adwaita-dark" if dark else "Adwaita"], timeout=5)


def apply_window_config(patch):
    cfg = core.load_config()
    window = cfg.get("window", {}) if isinstance(cfg.get("window"), dict) else {}
    merged = dict(window)
    for key in ("mode", "gaps_in", "gaps_out", "border", "rounding", "csd", "blur",
                "buttons_position", "button_order", "button_icons",
                "float_size", "float_scale",
                "app_sizes", "app_ui", "border_active", "border_active2", "border_inactive",
                "border_gradient", "border_angle", "opacity",
                "opacity_inactive", "shadow", "shadow_range", "blur_size",
                "blur_passes"):
        if key in patch:
            merged[key] = patch[key]
    mode = merged.get("mode", "tiling")
    if mode not in ("tiling", "canvas", "floating"):
        return {"ok": False, "error": "неизвестный режим окон"}
    # «Полотно» — режим Domicile: окна живут на бесконечно растущей ленте,
    # по которой можно прокручиваться.
    try:
        merged["gaps_in"] = max(0, min(60, int(merged.get("gaps_in", 4))))
        merged["gaps_out"] = max(0, min(120, int(merged.get("gaps_out", 8))))
        merged["border"] = max(0, min(12, int(merged.get("border", 2))))
        merged["rounding"] = max(0, min(40, int(merged.get("rounding", 12))))
        merged["border_angle"] = max(0, min(360, int(merged.get("border_angle", 45))))
        merged["shadow_range"] = max(0, min(80, int(merged.get("shadow_range", 26))))
        merged["blur_size"] = max(0, min(32, int(merged.get("blur_size", 8))))
        merged["blur_passes"] = max(0, min(5, int(merged.get("blur_passes", 2))))
    except (TypeError, ValueError):
        return {"ok": False, "error": "некорректные числовые значения"}
    # Цвета рамок: пустая строка = цвет темы. Принимаем только #rrggbb.
    for key in ("border_active", "border_active2", "border_inactive"):
        raw = merged.get(key)
        merged[key] = _norm_hex(raw) if raw not in (None, "") else ""
    merged["border_gradient"] = bool(merged.get("border_gradient", False))
    merged["shadow"] = bool(merged.get("shadow", True))
    try:
        merged["opacity"] = max(0.1, min(1.0, float(merged.get("opacity", 1.0))))
        merged["opacity_inactive"] = max(
            0.1, min(1.0, float(merged.get("opacity_inactive", 1.0))))
    except (TypeError, ValueError):
        merged["opacity"] = 1.0
        merged["opacity_inactive"] = 1.0
    # Расположение кнопок и порядок — только для CSD-заголовков приложений.
    position = str(merged.get("buttons_position") or "right").lower()
    merged["buttons_position"] = "left" if position == "left" else "right"
    order = merged.get("button_order")
    if not isinstance(order, list):
        order = ["minimize", "maximize", "close"]
    known = [str(x) for x in order if str(x) in ("minimize", "maximize", "close")]
    for name in ("minimize", "maximize", "close"):
        if name not in known:
            known.append(name)
    merged["button_order"] = known
    raw_icons = merged.get("button_icons") if isinstance(merged.get("button_icons"), dict) else {}
    clean_icons = {}
    for name in ("minimize", "maximize", "close"):
        value = str(raw_icons.get(name) or "").strip()
        if value:
            clean_icons[name] = value
    merged["button_icons"] = clean_icons
    size_mode = str(merged.get("float_size") or "fit").lower()
    merged["float_size"] = "percent" if size_mode == "percent" else "fit"
    try:
        merged["float_scale"] = max(0.25, min(0.98, float(merged.get("float_scale", 0.62))))
    except (TypeError, ValueError):
        merged["float_scale"] = 0.62
    if not isinstance(merged.get("app_sizes"), dict):
        merged["app_sizes"] = {}
    # Поведение отдельных приложений. Ключ — id .desktop-файла, значение:
    # mode=auto|floating|tiling, scale=доля экрана, titlebar=своя GTK-рамка.
    raw_ui = merged.get("app_ui") if isinstance(merged.get("app_ui"), dict) else {}
    clean_ui = {}
    for app_id, item in list(raw_ui.items())[:300]:
        if not isinstance(app_id, str) or not re.fullmatch(r"[A-Za-z0-9._+-]+", app_id):
            continue
        if not isinstance(item, dict):
            continue
        ui_mode = str(item.get("mode") or "auto").lower()
        if ui_mode not in ("auto", "floating", "tiling"):
            ui_mode = "auto"
        try:
            ui_scale = max(0.25, min(0.98, float(item.get("scale", 0.62))))
        except (TypeError, ValueError):
            ui_scale = 0.62
        clean_ui[app_id] = {
            "mode": ui_mode,
            "scale": ui_scale,
            "titlebar": bool(item.get("titlebar", True)),
        }
    merged["app_ui"] = clean_ui
    core.save_config({"window": merged})
    # Кнопки и тёмное оформление для GTK/GNOME-приложений: у них собственные
    # заголовки (CSD), и без этой записи порядок кнопок расходится с оболочкой.
    try:
        _write_gtk_settings(merged.get("buttons_position"),
                            merged.get("button_order"),
                            core.load_config().get("theme"),
                            bool(merged.get("csd", False)))
    except Exception:
        pass
    return {"ok": True, "window": merged, "compositor": "domicile"}


# ---------------- горячие клавиши ----------------
def _load_hotkeys():
    try:
        with open(HOTKEYS_PATH, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        return data if isinstance(data, list) else []
    except (OSError, ValueError):
        return []


def _validate_combo(combo):
    parts = [part.strip().upper() for part in (combo or "").split("+")]
    if len(parts) < 2 or len(parts) > 4:
        return None
    key = parts[-1]
    mods = parts[:-1]
    if key not in KEYS and not key.startswith("XF86"):
        return None
    modifiers = {"SUPER", "SHIFT", "CTRL", "ALT", "MOD"}
    for mod in mods:
        if mod not in modifiers:
            return None
    return " + ".join(parts)


def hotkeys_status():
    # Список установленных приложений нужен для привязки «запустить
    # приложение» к сочетанию клавиш. Ошибка чтения .desktop-файлов не
    # должна ломать редактор горячих клавиш.
    try:
        apps = [{"id": app["id"], "name": app["name"]}
                for app in core.list_apps()]
    except Exception:
        apps = []
    # Domicile применяет сочетания сам; backend только хранит hotkeys.json.
    return {
        "actions": [],
        "apps": apps,
        "custom": _load_hotkeys(),
        "switch_options": SWITCH_OPTIONS,
        "compositor": "domicile",
    }


def save_hotkeys(items):
    """Сохраняет пользовательские сочетания; применяет их Domicile."""
    saved = []
    for item in items or []:
        if not isinstance(item, dict):
            continue
        combo = _validate_combo(item.get("combo", ""))
        if not combo:
            return {"ok": False, "error": "некорректное сочетание клавиш"}
        action = str(item.get("action") or "").strip()
        if not action or len(action) > 120 or not re.fullmatch(
                r"[A-Za-z0-9_:.+-]+", action):
            return {"ok": False, "error": "неизвестное действие"}
        if action.startswith("launch:"):
            # Запуск установленного приложения. id проверяем по реальному
            # списку .desktop, чтобы в hotkeys.json не попала произвольная
            # строка.
            app_id = action[len("launch:"):]
            if not re.fullmatch(r"[A-Za-z0-9._+-]+", app_id or ""):
                return {"ok": False, "error": "некорректное приложение"}
            if not core.get_app(app_id):
                return {"ok": False, "error": "приложение не найдено"}
        saved.append({"combo": combo, "action": action})
    if len(saved) > 80:
        return {"ok": False, "error": "слишком много сочетаний"}
    HOTKEYS_PATH.parent.mkdir(parents=True, exist_ok=True)
    with open(HOTKEYS_PATH, "w", encoding="utf-8") as fh:
        json.dump(saved, fh, ensure_ascii=False, indent=2)
    return {"ok": True, "custom": saved, "compositor": "domicile"}


_GTK_CATEGORY_HINTS = ("gtk", "gnome", "xfce", "mate", "cinnamon", "lxde", "budgie")
_APP_DIRS_GTK = (
    "/usr/share/applications",
    "/usr/local/share/applications",
    os.path.expanduser("~/.local/share/applications"),
)


def gtk_apps():
    """Список установленных GTK/GNOME-приложений (у них свои заголовки).

    Пользователь жаловался, что у таких программ кнопки «нарисованы» внутри
    окна и выглядят иначе, чем у оболочки. Возвращаем перечень, чтобы Центр
    управления мог показать его и объяснить, что кнопки приведены к общему
    виду через gtk-decoration-layout.
    """
    import configparser
    seen = {}
    for folder in _APP_DIRS_GTK:
        if not os.path.isdir(folder):
            continue
        try:
            names = sorted(os.listdir(folder))
        except OSError:
            continue
        for filename in names:
            if not filename.endswith(".desktop"):
                continue
            path = os.path.join(folder, filename)
            parser = configparser.ConfigParser(interpolation=None, strict=False)
            parser.optionxform = str
            try:
                with open(path, "r", encoding="utf-8", errors="replace") as fh:
                    parser.read_file(fh)
            except (OSError, configparser.Error):
                continue
            if not parser.has_section("Desktop Entry"):
                continue
            entry = parser["Desktop Entry"]
            if entry.get("Hidden", "").lower() == "true" or \
                    entry.get("NoDisplay", "").lower() == "true":
                continue
            if entry.get("Type", "Application") != "Application":
                continue
            cats = (entry.get("Categories") or "").lower()
            gnome_keys = any(key.startswith("X-GNOME-") for key in entry.keys())
            # GTK-приложения: явные категории или ключи GNOME.
            is_gtk = any(hint in cats for hint in _GTK_CATEGORY_HINTS) or gnome_keys
            # Расширения, которые точно не GTK (Qt/KDE).
            if "qt" in cats or "kde" in cats:
                is_gtk = False
            if not is_gtk:
                continue
            desktop = filename[:-8]
            if desktop in seen:
                continue
            seen[desktop] = {
                "id": desktop,
                "name": entry.get("Name", "").strip() or desktop,
                "icon": entry.get("Icon", "").strip(),
                "comment": entry.get("Comment", "").strip(),
                "categories": [c for c in (entry.get("Categories") or "").split(";") if c],
            }
    items = sorted(seen.values(), key=lambda x: x["name"].lower())
    return {
        "apps": items,
        "count": len(items),
        "csd": bool(core.load_config().get("window", {}).get("csd", False)),
        "layout": _gtk_decoration_layout(
            core.load_config().get("window", {}).get("buttons_position"),
            core.load_config().get("window", {}).get("button_order"),
            bool(core.load_config().get("window", {}).get("csd", False))),
    }


def apply_input_defaults():
    """Domicile читает сохранённую раскладку сам; runtime-вызовов нет."""
    return None


def apply_theme_defaults():
    """Применяет сохранённую тему к GTK-приложениям и Domicile."""
    try:
        sync_theme()
    except Exception:
        pass


# ---------------- расширенные настройки Linux ----------------

def _root_run(cmd, timeout=12):
    """Сначала обычный запуск, потом sudo -n (live-сессия без пароля)."""
    rc, out, err = _run(cmd, timeout=timeout)
    if rc == 0:
        return rc, out, err
    return _run(["sudo", "-n"] + list(cmd), timeout=timeout)


def _dir_size(path):
    total = 0
    try:
        for root, _dirs, files in os.walk(path):
            for name in files:
                try:
                    total += os.path.getsize(os.path.join(root, name))
                except OSError:
                    pass
    except OSError:
        pass
    return total


LANGUAGES = [
    ("ru_RU.UTF-8", "Русский"),
    ("en_US.UTF-8", "English (US)"),
    ("en_GB.UTF-8", "English (UK)"),
    ("de_DE.UTF-8", "Deutsch"),
    ("fr_FR.UTF-8", "Français"),
    ("es_ES.UTF-8", "Español"),
    ("it_IT.UTF-8", "Italiano"),
    ("pt_BR.UTF-8", "Português (BR)"),
    ("pl_PL.UTF-8", "Polski"),
    ("uk_UA.UTF-8", "Українська"),
    ("tr_TR.UTF-8", "Türkçe"),
    ("zh_CN.UTF-8", "中文"),
    ("ja_JP.UTF-8", "日本語"),
]

TIME_FORMATS = [
    ("24h", "24 часа"),
    ("12h", "12 часов"),
]


def _current_timezone():
    try:
        target = os.path.realpath("/etc/localtime")
        marker = "zoneinfo/"
        if marker in target:
            return target.split(marker, 1)[1]
    except OSError:
        pass
    return "UTC"


def _timezones():
    rc, out, _ = _run(["timedatectl", "list-timezones"], timeout=10)
    zones = [line.strip() for line in out.splitlines() if line.strip()]
    if not zones:
        zones = ["UTC", "Europe/Moscow", "Europe/London", "Europe/Berlin",
                 "Asia/Almaty", "Asia/Tokyo", "America/New_York"]
    return zones


def time_status():
    cfg = core.load_config().get("system", {})
    try:
        current = Path("/etc/localtime").resolve()
    except OSError:
        current = Path("")
    return {
        "ok": True,
        "timezone": _current_timezone(),
        "timezones": _timezones(),
        "locale": os.environ.get("LANG") or cfg.get("locale") or "ru_RU.UTF-8",
        "languages": [{"id": code, "label": label} for code, label in LANGUAGES],
        "time_format": cfg.get("time_format") or "24h",
        "time_formats": [{"id": key, "label": label} for key, label in TIME_FORMATS],
        "local_time": _run(["date", "+%H:%M"], timeout=2)[1].strip(),
        "local_date": _run(["date", "+%d.%m.%Y"], timeout=2)[1].strip(),
        "localtime": str(current),
    }


def set_timezone(zone):
    zone = (zone or "").strip()
    if zone not in _timezones():
        return {"ok": False, "error": "неизвестный часовой пояс"}
    rc, _, err = _root_run(["timedatectl", "set-timezone", zone])
    if rc != 0:
        return {"ok": False, "error": err.strip() or "нет прав на смену пояса"}
    return {"ok": True, "timezone": zone}


def set_locale(locale_code, time_format=None):
    locale_code = (locale_code or "").strip()
    if locale_code not in [code for code, _ in LANGUAGES]:
        return {"ok": False, "error": "неизвестная локаль"}
    rc, _, err = _root_run(["localectl", "set-locale", "LANG=" + locale_code])
    if rc != 0:
        return {"ok": False, "error": err.strip() or "нет прав на смену языка"}
    patch = {"locale": locale_code}
    if time_format in ("24h", "12h"):
        patch["time_format"] = time_format
    core.save_config({"system": patch})
    return {"ok": True, "locale": locale_code, "time_format": patch.get("time_format")}


# ---------------- питание ----------------

def _power_profiles():
    if not _has("powerprofilesctl"):
        return []
    rc, out, _ = _run(["powerprofilesctl", "list"], timeout=6)
    profiles = []
    if rc == 0:
        for line in out.splitlines():
            match = re.match(r"^\s*\*?\s*(balanced|performance|power-saver)\s*:", line)
            if match and match.group(1) not in profiles:
                profiles.append(match.group(1))
    return profiles


def power_status():
    cfg = core.load_config().get("power", {})
    profiles = _power_profiles()
    current = ""
    if profiles:
        current = profiles[0] if profiles else ""
        rc, out, _ = _run(["powerprofilesctl", "get"], timeout=4)
        if rc == 0 and out.strip():
            current = out.strip()
    inhibitors = []
    try:
        from . import logind
        inhibitors = logind.inhibitors()
    except Exception:
        pass
    return {
        "ok": True,
        "available": _has("powerprofilesctl"),
        "profiles": profiles,
        "profile": current,
        "idle_minutes": int(cfg.get("idle_minutes") or 0),
        "suspend_minutes": int(cfg.get("suspend_minutes") or 0),
        "lid_action": cfg.get("lid_action") or "suspend",
        "lid_actions": ["suspend", "lock", "ignore", "poweroff"],
        "idle_backend": "domicile",
        "inhibitors": inhibitors,
    }


def set_power(data):
    cfg = core.load_config()
    power = dict(cfg.get("power") or {})
    profile = (data.get("profile") or "").strip()
    if profile:
        if profile not in _power_profiles():
            return {"ok": False, "error": "профиль недоступен"}
        rc, _, err = _root_run(["powerprofilesctl", "set", profile])
        if rc != 0:
            return {"ok": False, "error": err.strip() or "не удалось включить профиль"}
        power["profile"] = profile
    for key in ("idle_minutes", "suspend_minutes"):
        if key in data:
            try:
                power[key] = max(0, int(data[key]))
            except (TypeError, ValueError):
                pass
    if data.get("lid_action") in ("suspend", "lock", "ignore", "poweroff"):
        power["lid_action"] = data["lid_action"]
    core.save_config({"power": power})
    try:
        from . import idle
        idle.write_config()
    except Exception:
        pass
    return {"ok": True, **power}


# ---------------- принтеры и Bluetooth ----------------

def printer_status():
    if not _has("lpstat"):
        return {"ok": True, "available": False, "printers": [], "default": "",
                "reason": "CUPS не установлен"}
    printers = []
    rc, out, _ = _run(["lpstat", "-p"], timeout=6)
    if rc == 0:
        for line in out.splitlines():
            match = re.match(r"printer\s+(\S+)\s+(.*)", line)
            if match:
                printers.append({"name": match.group(1), "state": match.group(2)})
    rc2, out2, _ = _run(["lpstat", "-d"], timeout=4)
    default = ""
    if rc2 == 0 and ":" in out2:
        default = out2.split(":", 1)[1].strip()
    return {"ok": True, "available": True, "printers": printers, "default": default}


def set_default_printer(name):
    if not _has("lpoptions"):
        return {"ok": False, "error": "CUPS не установлен"}
    rc, _, err = _run(["lpoptions", "-d", name], timeout=6)
    return {"ok": rc == 0, "error": err.strip()}


_BT_LOCK = threading.Lock()
_BT_SCAN = {"proc": None, "until": 0.0}
_MAC_RE = re.compile(r"^[0-9A-Fa-f]{2}(?::[0-9A-Fa-f]{2}){5}$")


def _bt_parse_devices(text):
    """Разбирает вывод `bluetoothctl devices` в список (mac, name)."""
    items = []
    for line in text.splitlines():
        fields = line.strip().split(" ", 2)
        if len(fields) == 3 and fields[0] == "Device":
            items.append((fields[1], fields[2]))
    return items


def _bt_scan_alive():
    """True, пока фоновый `bluetoothctl scan on` ещё работает."""
    with _BT_LOCK:
        proc = _BT_SCAN["proc"]
        if proc is None:
            return False
        if proc.poll() is not None or time.time() >= _BT_SCAN["until"]:
            _BT_SCAN["proc"] = None
            return False
        return True


def bluetooth_status():
    if not _has("bluetoothctl"):
        return {"ok": True, "available": False, "enabled": False, "devices": [],
                "scanning": False, "reason": "BlueZ не установлен"}
    powered = False
    rc, out, _ = _run(["bluetoothctl", "show"], timeout=6)
    if rc == 0:
        for line in out.splitlines():
            if line.strip().lower().startswith("powered:"):
                powered = line.split(":", 1)[1].strip().lower() == "yes"
    # Подключённые устройства узнаём отдельным запросом: `devices` отдаёт
    # весь список, а в поповере важно, кто прямо сейчас на связи.
    connected = set()
    rc3, out3, _ = _run(["bluetoothctl", "devices", "Connected"], timeout=6)
    if rc3 == 0:
        connected = {mac for mac, _name in _bt_parse_devices(out3)}
    devices = []
    rc2, out2, _ = _run(["bluetoothctl", "devices"], timeout=6)
    if rc2 == 0:
        for mac, name in _bt_parse_devices(out2):
            devices.append({"mac": mac, "name": name,
                            "connected": mac in connected})
    # Сначала активные: они нужны в панели чаще остальных.
    devices.sort(key=lambda d: (not d["connected"], d["name"].lower()))
    return {"ok": True, "available": True, "enabled": powered,
            "scanning": _bt_scan_alive(), "devices": devices}


def bluetooth_scan(seconds=15):
    """Запускает фоновое сканирование BlueZ и сразу возвращает управление."""
    if not _has("bluetoothctl"):
        return {"ok": False, "error": "BlueZ не установлен"}
    try:
        seconds = max(3, min(60, int(seconds)))
    except (TypeError, ValueError):
        seconds = 15
    with _BT_LOCK:
        proc = _BT_SCAN["proc"]
        if proc is not None and proc.poll() is None:
            return {"ok": True, "scanning": True, "until": _BT_SCAN["until"]}
    cmd = ["bluetoothctl", "--timeout", str(seconds), "scan", "on"]
    try:
        proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL,
                                stderr=subprocess.DEVNULL)
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    with _BT_LOCK:
        _BT_SCAN["proc"] = proc
        _BT_SCAN["until"] = time.time() + seconds + 1
    return {"ok": True, "scanning": True, "until": _BT_SCAN["until"]}


def bluetooth_action(mac, action):
    """Сопряжение/подключение/отключение/удаление устройства по MAC."""
    if not _has("bluetoothctl"):
        return {"ok": False, "error": "BlueZ не установлен"}
    mac = (mac or "").strip().upper()
    if not _MAC_RE.match(mac):
        return {"ok": False, "error": "неверный MAC-адрес"}
    action = (action or "").strip().lower()
    steps = {
        "pair": ("pair", "trust", "connect"),
        "connect": ("connect",),
        "disconnect": ("disconnect",),
        "remove": ("remove",),
        "trust": ("trust",),
    }.get(action)
    if not steps:
        return {"ok": False, "error": "неизвестное действие"}
    ok = True
    errors = []
    for step in steps:
        rc, out, err = _root_run(["bluetoothctl", step, mac], timeout=25)
        if rc != 0:
            # После успешного `pair` trust/connect — best effort: устройство
            # уже сопряжено, даже если автоподключение не удалось.
            if step == "pair":
                ok = False
            errors.append((err or out).strip())
    return {"ok": ok, "action": action, "mac": mac,
            "error": "; ".join(e for e in errors if e)}


def set_bluetooth(enabled):
    if not _has("bluetoothctl"):
        return {"ok": False, "error": "BlueZ не установлен"}
    rc, _, err = _root_run(["bluetoothctl", "power", "on" if enabled else "off"])
    return {"ok": rc == 0, "error": err.strip()}


# ---------------- хранилище ----------------

def _du_bytes(path, timeout=30):
    expanded = os.path.expanduser(str(path))
    if not os.path.exists(expanded):
        return 0
    try:
        rc, out, _ = _run(["du", "-sbx", expanded], timeout=timeout)
        if rc == 0 and out.strip():
            return int(out.split()[0])
    except (OSError, ValueError, subprocess.SubprocessError):
        pass
    return _dir_size(expanded)


def _storage_items(path, limit=80):
    base = Path(os.path.expanduser(str(path)))
    if not base.is_dir():
        return []
    items = []
    try:
        with os.scandir(base) as entries:
            for entry in entries:
                try:
                    if entry.is_dir(follow_symlinks=False):
                        size = _du_bytes(entry.path, timeout=25)
                    elif entry.is_file(follow_symlinks=False):
                        size = entry.stat().st_size
                    else:
                        continue
                except OSError:
                    continue
                if size <= 0:
                    continue
                items.append({"name": entry.name, "path": entry.path,
                              "bytes": size})
    except OSError:
        return []
    items.sort(key=lambda item: item["bytes"], reverse=True)
    return items[:limit]


def _game_items(root, limit=120):
    base = Path(os.path.expanduser(str(root)))
    if not base.is_dir():
        return []
    launcher_names = {"heroic", "epic", "epicgames", "lutris", "gog",
                      "gog galaxy", "itch", "itch.io", "battle.net",
                      "battlenet", "portproton", "ubisoft", "ea games"}
    items = []
    try:
        with os.scandir(base) as entries:
            for entry in entries:
                if not entry.is_dir(follow_symlinks=False):
                    continue
                if entry.name.lower() in launcher_names:
                    try:
                        with os.scandir(entry.path) as games:
                            for game in games:
                                if not game.is_dir(follow_symlinks=False):
                                    continue
                                items.append({
                                    "name": "%s / %s" % (entry.name, game.name),
                                    "path": game.path,
                                    "bytes": _du_bytes(game.path, timeout=30),
                                })
                    except OSError:
                        pass
                    continue
                items.append({"name": entry.name, "path": entry.path,
                              "bytes": _du_bytes(entry.path, timeout=30)})
    except OSError:
        return []
    items = [item for item in items if item["bytes"] > 0]
    items.sort(key=lambda item: item["bytes"], reverse=True)
    return items[:limit]


def _steam_libraries(home):
    libraries = []
    candidates = [
        home / ".local/share/Steam/steamapps/libraryfolders.vdf",
        home / ".steam/steam/steamapps/libraryfolders.vdf",
        home / ".var/app/com.valvesoftware.Steam/.local/share/Steam/steamapps/libraryfolders.vdf",
    ]
    for path in candidates:
        try:
            text = path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        for match in re.finditer(r'"path"\s+"([^"]+)"', text):
            library = Path(match.group(1))
            common = library / "steamapps" / "common"
            if common.is_dir() and common not in libraries:
                libraries.append(common)
    for common in (
        home / ".local/share/Steam/steamapps/common",
        home / ".steam/steam/steamapps/common",
        home / ".var/app/com.valvesoftware.Steam/.local/share/Steam/steamapps/common",
    ):
        if common.is_dir() and common not in libraries:
            libraries.append(common)
    return libraries


def storage_breakdown(force=False):
    """Windows-style storage view: used space split into categories.

    Categories are derived from the user's real folders plus common game /
    Flatpak roots.  ``system`` is the remainder of the filesystem so the
    category total never exceeds ``used``.
    """
    now = time.monotonic()
    global _STORAGE_BREAKDOWN_CACHE
    cached = _STORAGE_BREAKDOWN_CACHE
    if not force and cached and now - cached.get("at", 0) < 45:
        return cached["data"]

    home = Path.home()
    usage = shutil.disk_usage("/")
    categories = []

    def add(category_id, name, roots, expand_games=False):
        items = []
        for root in roots:
            if expand_games:
                items.extend(_game_items(root))
            else:
                root_items = _storage_items(root)
                if root_items:
                    items.extend(root_items)
                else:
                    size = _du_bytes(root, timeout=30)
                    if size > 0:
                        items.append({"name": Path(root).name,
                                      "path": str(root), "bytes": size})
        seen = set()
        unique = []
        for item in sorted(items, key=lambda item: item["bytes"], reverse=True):
            path = str(item["path"])
            if path in seen:
                continue
            seen.add(path)
            unique.append(item)
        total = sum(item["bytes"] for item in unique)
        if total > 0:
            categories.append({"id": category_id, "name": name,
                               "bytes": total, "items": unique[:120]})

    steam = _steam_libraries(home)
    games_roots = list(steam)
    for root in (home / "Games", home / "PortProton",
                 home / ".wine/drive_c/Games"):
        if root.is_dir() and not any(
                root == existing or existing in root.parents
                for existing in games_roots):
            games_roots.append(root)
    add("games", "Игры", games_roots, expand_games=True)

    app_roots = []
    for flatpak_root in (home / ".local/share/flatpak", Path("/var/lib/flatpak")):
        app_dir = flatpak_root / "app"
        if app_dir.is_dir():
            app_roots.append(app_dir)
        elif flatpak_root.is_dir():
            app_roots.append(flatpak_root)
    app_roots.extend([home / "Applications", home / ".local/share/AppImage"])
    add("apps", "Приложения", [p for p in app_roots if p.exists()])

    add("documents", "Документы", [home / "Documents"])
    add("pictures", "Изображения", [home / "Pictures"])
    add("videos", "Видео", [home / "Videos"])
    add("music", "Музыка", [home / "Music"])
    add("downloads", "Загрузки", [home / "Downloads"])
    add("desktop", "Рабочий стол", [home / "Desktop"])

    cache_roots = [home / ".cache", home / ".local/share/Trash/files",
                   Path("/var/cache/pacman/pkg")]
    add("cache", "Кэш и корзина", [p for p in cache_roots if p.exists()])

    model_roots = [
        home / ".local/share/infinityos/models",
        home / ".local/share/infinityos/hermes/models",
        home / "Models",
        Path("/opt/infinityos/models"),
    ]
    add("models", "Модели ИИ", [p for p in model_roots if p.exists()])

    known = sum(item["bytes"] for item in categories)
    system_bytes = max(0, usage.used - known)
    if system_bytes > 0:
        system_items = []
        for path in (Path("/usr"), Path("/var/lib"), Path("/etc"),
                     Path("/opt"), Path("/srv")):
            size = _du_bytes(path, timeout=35)
            if size > 0:
                system_items.append({"name": str(path), "path": str(path),
                                     "bytes": size})
        system_items.sort(key=lambda item: item["bytes"], reverse=True)
        listed = sum(item["bytes"] for item in system_items)
        if system_bytes > listed:
            system_items.append({"name": "Системные файлы", "path": "/",
                                 "bytes": system_bytes - listed})
        categories.append({"id": "system", "name": "Система",
                           "bytes": system_bytes, "items": system_items})

    data = {
        "ok": True,
        "path": "/",
        "total": usage.total,
        "used": usage.used,
        "free": usage.free,
        "percent": round(usage.used * 100 / usage.total) if usage.total else 0,
        "categories": categories,
    }
    _STORAGE_BREAKDOWN_CACHE = {"at": now, "data": data}
    return data


_STORAGE_BREAKDOWN_CACHE = {}


def storage_status():
    mounts = []
    rc, out, _ = _run(["df", "-kP"], timeout=8)
    if rc == 0:
        for line in out.splitlines()[1:]:
            fields = line.split()
            if len(fields) < 6:
                continue
            target = fields[-1]
            if not (target == "/" or target.startswith("/home") or
                    target.startswith("/run/media") or target.startswith("/mnt")):
                continue
            try:
                total = int(fields[1]) * 1024
                used = int(fields[2]) * 1024
                free = int(fields[3]) * 1024
            except ValueError:
                continue
            mounts.append({"target": target, "total": total, "used": used,
                           "free": free, "percent": round(used * 100 / total) if total else 0})
    cache = os.path.expanduser("~/.cache")
    trash = os.path.expanduser("~/.local/share/Trash/files")
    thumb = os.path.expanduser("~/.cache/thumbnails")
    pkgcache = "/var/cache/pacman/pkg"
    return {
        "ok": True, "mounts": mounts,
        "caches": {
            "user_cache": _dir_size(cache),
            "thumbnails": _dir_size(thumb),
            "trash": _dir_size(trash),
            "packages": _dir_size(pkgcache),
        },
        "paths": {"cache": cache, "trash": trash, "packages": pkgcache},
    }


def clean_caches():
    removed = 0
    for path in (os.path.expanduser("~/.cache/thumbnails"),
                 os.path.expanduser("~/.cache/fontconfig")):
        if not os.path.isdir(path):
            continue
        for name in os.listdir(path):
            target = os.path.join(path, name)
            try:
                if os.path.isdir(target) and not os.path.islink(target):
                    shutil.rmtree(target, ignore_errors=True)
                else:
                    os.unlink(target)
                removed += 1
            except OSError:
                pass
    return {"ok": True, "removed": removed}


# ---------------- обновления системы ----------------

def updates_status():
    rc, out, _ = _run(["pacman", "-Qu"], timeout=20)
    updates = []
    if rc == 0:
        for line in out.splitlines():
            fields = line.split()
            if len(fields) >= 4:
                updates.append({"name": fields[0], "old": fields[1], "new": fields[3]})
    local_repo = os.path.isdir("/repo") or os.path.isfile("/etc/pacman.d/infinityos-local.conf")
    try:
        last_sync = os.path.getmtime("/var/lib/pacman/sync")
    except OSError:
        last_sync = 0
    return {"ok": True, "updates": updates, "count": len(updates),
            "local_repo": local_repo, "last_sync": last_sync,
            "offline_hint": "Обновления берутся из локального репозитория образа."}


def sync_updates():
    # -Syu, а не -Sy: частичное обновление баз без апгрейда пакетов приводит
    # к «partial upgrade» и ломает зависимости. В live-сессии синхронизация
    # безопасна: слой squashfs только для чтения, пакеты не меняются.
    rc, out, err = _root_run(["pacman", "-Syu", "--noconfirm"], timeout=900)
    if rc != 0:
        return {"ok": False, "error": (err or out).strip()[-400:] or "не удалось обновить систему"}
    return {"ok": True, "log": out.strip()[-800:]}


# ---------------- приложения по умолчанию ----------------

DEFAULT_KINDS = [
    {"id": "browser", "label": "Браузер", "mime": "x-scheme-handler/http"},
    {"id": "filemanager", "label": "Файловый менеджер", "mime": "inode/directory"},
    {"id": "media", "label": "Аудио и видео", "mime": "video/mp4"},
    {"id": "books", "label": "Книги", "mime": "application/epub+zip"},
    {"id": "image", "label": "Изображения", "mime": "image/png"},
    {"id": "terminal", "label": "Терминал", "mime": "application/x-terminal-emulator"},
]


def default_apps_status():
    apps = []
    for app in core.list_apps():
        if app.get("no_display") or app.get("hidden"):
            continue
        apps.append({"id": app.get("id", ""), "name": app.get("name", "")})
    kinds = []
    for kind in DEFAULT_KINDS:
        rc, out, _ = _run(["xdg-mime", "query", "default", kind["mime"]], timeout=4)
        current = out.strip() if rc == 0 else ""
        kinds.append({**kind, "current": current})
    return {"ok": True, "kinds": kinds, "apps": apps}


def reset_default_apps():
    """J4: снять пользовательские переопределения mimeapps.list."""
    path = Path(os.path.expanduser("~/.config/mimeapps.list"))
    backup = ""
    try:
        if path.is_file():
            backup = str(path.with_name("mimeapps.list.bak"))
            shutil.copy2(path, backup)
            path.unlink()
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": True, "backup": backup, **default_apps_status()}


def set_default_app(kind, desktop_id):
    known = {item["id"]: item for item in DEFAULT_KINDS}
    if kind not in known:
        return {"ok": False, "error": "неизвестный тип"}
    desktop_id = (desktop_id or "").strip()
    if desktop_id and not desktop_id.endswith(".desktop"):
        desktop_id += ".desktop"
    if desktop_id:
        valid = {app.get("id", "") + ".desktop" for app in core.list_apps()}
        if desktop_id not in valid:
            return {"ok": False, "error": "приложение не найдено"}
    rc, _, err = _run(["xdg-mime", "default", desktop_id, known[kind]["mime"]], timeout=6)
    return {"ok": rc == 0, "error": err.strip()}


# ---------------- мультимедиа и графика ----------------
@functools.lru_cache(maxsize=None)
def _dmi(*parts):
    try:
        with open(os.path.join("/sys/class/dmi/id", *parts), "r", encoding="utf-8") as fh:
            return fh.read().strip()
    except OSError:
        return ""


@functools.lru_cache(maxsize=1)
def is_vm():
    """True, если сессия запущена в VM (DMI vendor/product)."""
    vendor = (_dmi("sys_vendor") + " " + _dmi("product_name")).lower()
    return any(tag in vendor for tag in
               ("microsoft", "innotek", "vmware", "qemu", "kvm", "xen",
                "bochs", "hyper-v"))


def media_status():
    cfg = core.load_config().get("media", {})
    is_vm_session = is_vm()
    return {
        "config": cfg,
        "detected": {
            "vm": is_vm_session,
            "vendor": _dmi("sys_vendor"),
            "product": _dmi("product_name"),
            "gpu": _gpu_name(),
            "vaapi": _has("vainfo"),
            "mpv": _has("mpv"),
            "ffmpeg": _has("ffmpeg"),
        },
    }


@functools.lru_cache(maxsize=1)
def _gpu_name():
    try:
        out = subprocess.run(["sh", "-c", "lspci 2>/dev/null | grep -iE 'vga|3d|display' | head -1"],
                             capture_output=True, text=True, timeout=4)
        text = out.stdout.strip()
        return text.split(": ", 1)[-1] if text else ""
    except (OSError, subprocess.SubprocessError):
        return ""


def apply_media_config(patch):
    cfg = core.load_config()
    media = dict(cfg.get("media") or {})
    if "hwdec" in patch:
        value = str(patch.get("hwdec") or "auto").lower()
        if value not in ("auto", "off"):
            return {"ok": False, "error": "неизвестный режим декодирования"}
        media["hwdec"] = value
    if "vm_compat" in patch:
        media["vm_compat"] = bool(patch.get("vm_compat"))
    if "video_smooth" in patch:
        media["video_smooth"] = bool(patch.get("video_smooth"))
    if "gsk_renderer" in patch:
        value = str(patch.get("gsk_renderer") or "").lower()
        if value not in ("", "auto", "gl", "ngl", "vulkan", "cairo"):
            return {"ok": False, "error": "неизвестный GSK-рендерер"}
        media["gsk_renderer"] = "" if value == "auto" else value
    core.save_config({"media": media})
    return {"ok": True, "config": media, "note": "Изменения применятся после перезапуска оболочки"}


# ---------------- темы иконок и курсоров ----------------
THEME_ROOTS = [
    Path(os.path.expanduser("~/.local/share/icons")),
    Path(os.path.expanduser("~/.icons")),
    Path("/usr/local/share/icons"),
    Path("/usr/share/icons"),
]
CURSOR_FALLBACKS = ("InfinityOS", "Adwaita", "breeze_cursors", "default")


def _read_theme_index(path):
    parser = configparser.ConfigParser(interpolation=None, strict=False)
    parser.optionxform = str
    try:
        with open(path, "r", encoding="utf-8", errors="replace") as fh:
            parser.read_file(fh)
    except (OSError, configparser.Error):
        return {}
    for section in ("Icon Theme", "X-GNOME-Metatheme", "Cursor Theme"):
        if parser.has_section(section):
            return {
                "name": parser.get(section, "Name", fallback=""),
                "comment": parser.get(section, "Comment", fallback=""),
                "inherits": parser.get(section, "Inherits", fallback=""),
            }
    return {}


def _has_icon_dirs(path):
    for name in ("16x16", "22x22", "24x24", "32x32", "48x48", "64x64",
                 "128x128", "256x256", "scalable", "symbolic", "apps", "places"):
        if (path / name).is_dir():
            return True
    return False


def _theme_packs(kind):
    kind = "cursor" if kind == "cursor" else "icon"
    items, seen = [], set()
    for root in THEME_ROOTS:
        if not root.is_dir():
            continue
        try:
            children = sorted(root.iterdir(), key=lambda p: p.name.lower())
        except OSError:
            continue
        for child in children:
            if not child.is_dir() or child.name.startswith("."):
                continue
            if child.name in seen:
                continue
            has_cursors = (child / "cursors").is_dir()
            index = child / "index.theme"
            if kind == "cursor":
                if not has_cursors:
                    continue
            else:
                if not index.is_file():
                    continue
                # Тема только с курсорами — не тема иконок.
                if has_cursors and not _has_icon_dirs(child):
                    continue
            info = _read_theme_index(index) if index.is_file() else {}
            seen.add(child.name)
            items.append({
                "id": child.name,
                "name": info.get("name") or child.name,
                "comment": info.get("comment") or "",
                "user": str(root).startswith(os.path.expanduser("~")),
                "cursors": has_cursors,
                "path": str(child),
            })
    items.sort(key=lambda x: (not x["user"], x["name"].lower()))
    return items


def _engine_cursor_theme(name):
    """The cursor theme name Domicile should read from config.

    Domicile's DrmCursorFactory consumes XCursor hotspots in image pixels,
    just like ordinary XCursor clients, so the engine and apps share one
    theme.  Older configs may still name a generated -Domicile alias; fold it
    back to its base theme.
    """
    value = str(name or "").strip()
    if value.startswith("InfinityOS") and value.endswith("-Domicile"):
        return value[:-len("-Domicile")]
    return value


def appearance_themes():
    cfg = core.load_config().get("appearance", {})
    icons = _theme_packs("icon")
    # The -Domicile directories are compatibility aliases for older configs;
    # the picker offers the base themes.
    cursors = [x for x in _theme_packs("cursor")
               if not x["id"].endswith("-Domicile")]
    icon_current = cfg.get("icon_theme") or ""
    cursor_current = _engine_cursor_theme(cfg.get("cursor_theme") or "")
    if not icon_current and icons:
        icon_current = icons[0]["id"]
    if not cursor_current:
        cursor_current = next((x["id"] for x in cursors if x["id"] in CURSOR_FALLBACKS),
                              cursors[0]["id"] if cursors else "")
    return {
        "icons": icons,
        "cursors": cursors,
        "current": {
            "icon": icon_current,
            "cursor": cursor_current,
            "cursor_size": int(cfg.get("cursor_size") or 24),
        },
    }


def set_theme_pack(kind, name, cursor_size=None):
    kind = "cursor" if kind == "cursor" else "icon"
    packs = _theme_packs(kind)
    item = next((x for x in packs if x["id"] == name), None)
    if not item:
        return {"ok": False, "error": "тема не найдена"}
    appearance = {}
    if kind == "icon":
        appearance["icon_theme"] = name
    else:
        appearance["cursor_theme"] = name
        if cursor_size is not None:
            try:
                size = max(12, min(96, int(cursor_size)))
            except (TypeError, ValueError):
                size = 24
            appearance["cursor_size"] = size
            cursor_size = size
    core.save_config({"appearance": appearance})
    try:
        core.clear_theme_icon_cache()
    except Exception:
        pass
    _write_gtk_settings(
        icon=name if kind == "icon" else None,
        cursor=name if kind == "cursor" else None,
        cursor_size=cursor_size,
    )
    if kind == "icon" and _has("gsettings"):
        _run(["gsettings", "set", "org.gnome.desktop.interface", "icon-theme", name], timeout=5)
    size = None
    if kind == "cursor":
        cfg = core.load_config().get("appearance", {})
        size = cursor_size or int(cfg.get("cursor_size") or 24)
        if _has("gsettings"):
            _run(["gsettings", "set", "org.gnome.desktop.interface", "cursor-theme", name], timeout=5)
            _run(["gsettings", "set", "org.gnome.desktop.interface", "cursor-size", str(size)], timeout=5)
    try:
        from . import theme_sync
        theme_sync.apply(force=True)
    except Exception:
        pass
    if kind == "icon":
        _save_domicile_theme({"icon_theme": name})
    else:
        _save_domicile_theme({
            "cursor_theme": _engine_cursor_theme(name),
            "cursor_size": int(size or 24),
        })
    return {"ok": True, "themes": appearance_themes()}


def _save_domicile_theme(patch):
    """Persist a theme choice for the Domicile compositor's next start.

    The session reads the user config when it exists, otherwise the system
    one.  Merge into a copy of the system config so a fresh user config does
    not lose the compositor's other settings.
    """
    try:
        home = Path(os.path.expanduser("~"))
        dest = home / ".config" / "infinityos" / "domicile" / "config.json"
        source = dest
        if not source.is_file():
            source = Path("/etc/infinityos/domicile.json")
        data = {}
        if source.is_file():
            data = json.loads(source.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            data = {}
        theme = data.get("theme")
        if not isinstance(theme, dict):
            theme = {}
        for key, value in patch.items():
            if value is not None:
                theme[key] = value
        data["theme"] = theme
        dest.parent.mkdir(parents=True, exist_ok=True)
        tmp = dest.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n",
                       encoding="utf-8")
        os.replace(tmp, dest)
    except Exception:
        pass


def list_fonts():
    """Installed font families, sorted for the appearance picker."""
    families = set()
    if _has("fc-list"):
        code, out, _err = _run(["fc-list", ":", "family"], timeout=12)
        if code == 0:
            for line in out.splitlines():
                for family in line.split(","):
                    name = family.strip()
                    if name and len(name) <= 120:
                        families.add(name)
    if not families:
        families.update(("Inter", "Noto Sans", "DejaVu Sans", "Liberation Sans"))
    return {"ok": True, "fonts": sorted(families, key=str.lower)}


def set_font_family(name):
    value = str(name or "").strip()
    if value == "":
        return {"ok": False, "error": "шрифт не указан"}
    value = value[:120]
    core.save_config({"appearance": {"font_family": value}})
    _write_gtk_settings(font=value)
    if _has("gsettings"):
        _run(["gsettings", "set", "org.gnome.desktop.interface",
              "font-name", "%s 11" % value], timeout=5)
    try:
        from . import theme_sync
        theme_sync.apply(force=True)
    except Exception:
        pass
    _save_domicile_theme({"font_name": "%s 11" % value})
    return {"ok": True, "font": value}


def _theme_dest(kind, root, index_info):
    base = Path(os.path.expanduser("~/.local/share/icons"))
    label = (index_info.get("name") or root.name or ("cursor" if kind == "cursor" else "icons"))
    slug = re.sub(r"[^A-Za-z0-9._-]+", "-", label).strip("-").lower() or "theme"
    dest = base / slug
    if dest.exists():
        backup = base / (".backup-" + slug + "-" + str(int(time.time())))
        try:
            os.replace(dest, backup)
        except OSError:
            shutil.rmtree(dest, ignore_errors=True)
    return dest


def install_theme_archive(kind, filename, payload):
    kind = "cursor" if kind == "cursor" else "icon"
    if not payload:
        return {"ok": False, "error": "архив пуст"}
    if len(payload) > 64 * 1024 * 1024:
        return {"ok": False, "error": "архив больше 64 МБ"}
    lower = (filename or "").lower()
    tmp = Path(tempfile.mkdtemp(prefix="infinity-theme-"))
    try:
        if lower.endswith(".zip") or payload[:2] == b"PK":
            try:
                zf = zipfile.ZipFile(io.BytesIO(payload))
            except zipfile.BadZipFile:
                return {"ok": False, "error": "повреждённый zip-архив"}
            if sum(max(0, i.file_size) for i in zf.infolist()) > 64 * 1024 * 1024:
                return {"ok": False, "error": "распакованный архив больше 64 МБ"}
            for info in zf.infolist():
                if info.is_dir():
                    continue
                rel = info.filename.replace("\\", "/")
                if rel.startswith("/") or ".." in Path(rel).parts:
                    continue
                target = tmp.joinpath(*[p for p in rel.split("/") if p not in ("", ".")])
                target.parent.mkdir(parents=True, exist_ok=True)
                with open(target, "wb") as fh:
                    fh.write(zf.read(info))
        elif lower.endswith((".tar", ".tar.gz", ".tgz", ".tar.xz", ".txz", ".tar.bz2")):
            try:
                with tarfile.open(fileobj=io.BytesIO(payload), mode="r:*") as tf:
                    for member in tf.getmembers():
                        if not member.isfile():
                            continue
                        rel = member.name.replace("\\", "/")
                        if rel.startswith("/") or ".." in Path(rel).parts:
                            continue
                        target = tmp.joinpath(*[p for p in rel.split("/") if p not in ("", ".")])
                        target.parent.mkdir(parents=True, exist_ok=True)
                        src = tf.extractfile(member)
                        if src:
                            with open(target, "wb") as fh:
                                fh.write(src.read())
            except (tarfile.TarError, OSError):
                return {"ok": False, "error": "повреждённый tar-архив"}
        else:
            return {"ok": False, "error": "поддерживаются zip, tar.gz, tar.xz и tar.bz2"}

        candidates = []
        for current, dirs, files in os.walk(tmp):
            here = Path(current)
            if "index.theme" in files:
                candidates.append(here)
            elif kind == "cursor" and "cursors" in dirs:
                candidates.append(here)
        if not candidates:
            return {"ok": False, "error": "в архиве нет темы (index.theme или cursors/)"}
        root = min(candidates, key=lambda p: len(p.relative_to(tmp).parts))
        index_info = _read_theme_index(root / "index.theme")
        dest = _theme_dest(kind, root, index_info)
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copytree(str(root), str(dest))
        result = set_theme_pack(kind, dest.name)
        result["installed"] = dest.name
        return result
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def download_theme_archive(kind, url):
    url = str(url or "").strip()
    if not re.match(r"^https?://", url, re.I):
        return {"ok": False, "error": "укажите ссылку http(s) на архив темы"}
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "InfinityOS/1.0"})
        with urllib.request.urlopen(req, timeout=60) as resp:
            data = resp.read(64 * 1024 * 1024 + 1)
    except Exception as exc:
        return {"ok": False, "error": "не удалось скачать: %s" % exc}
    if len(data) > 64 * 1024 * 1024:
        return {"ok": False, "error": "архив больше 64 МБ"}
    name = os.path.basename(urllib.parse.urlparse(url).path)
    if not name:
        name = "theme.zip" if data[:2] == b"PK" else "theme.tar.gz"
    return install_theme_archive(kind, name, data)


# ---------------- оформление изображений ----------------
WALLPAPER_MODES = core.wallpaper_mode_list()
WALLPAPER_MODES_IDS = {x["id"] for x in WALLPAPER_MODES}


def image_status():
    status = core.wallpaper_status()
    return {
        "wallpaper": status["current"],
        "mode": status["mode"],
        "modes": status["modes"],
        "slideshow": status["slideshow"],
        # В настройках оформления — только картинки; видео/HTML выбираются
        # в мини-приложении «Обои».
        "wallpapers": [w for w in status["items"]
                       if w.get("kind", "image") == "image"],
    }


def set_image_config(patch):
    patch = patch or {}
    cfg = core.load_config()
    current_show = (cfg.get("appearance") or {}).get("slideshow") or {}
    appearance = {}
    if "mode" in patch:
        mode = str(patch.get("mode") or "")
        if mode not in WALLPAPER_MODES_IDS:
            return {"ok": False, "error": "неизвестный режим отображения"}
        appearance["wallpaper_mode"] = mode
    if "slideshow" in patch and isinstance(patch.get("slideshow"), dict):
        show = patch["slideshow"]
        try:
            interval = int(show.get("interval") if show.get("interval") is not None
                           else current_show.get("interval") or 300)
        except (TypeError, ValueError):
            interval = 300
        transition = str(show.get("transition")
                         if show.get("transition") is not None
                         else current_show.get("transition") or "fade")
        if transition not in core.WALLPAPER_TRANSITIONS:
            transition = "fade"
        try:
            transition_ms = int(show.get("transition_ms")
                                if show.get("transition_ms") is not None
                                else current_show.get("transition_ms") or 900)
        except (TypeError, ValueError):
            transition_ms = 900
        folder_value = (show.get("folder") if "folder" in show
                        else current_show.get("folder"))
        appearance["slideshow"] = {
            "enabled": bool(show.get("enabled")),
            "folder": str(folder_value or ""),
            "interval": max(5, min(86400, interval)),
            "transition": transition,
            "transition_ms": max(0, min(5000, transition_ms)),
            "shuffle": bool(show.get("shuffle") if "shuffle" in show
                            else current_show.get("shuffle")),
        }
    if "wallpaper" in patch:
        path = str(patch.get("wallpaper") or "").strip()
        appearance["wallpaper"] = path
        appearance["wallpaper_kind"] = core.wallpaper_kind(path)
        core.save_config({"appearance": appearance,
                          "home": {"desktop_wallpaper": path}})
    else:
        core.save_config({"appearance": appearance})
    return {"ok": True, "image": image_status()}


# ---------------- мониторы и экран ----------------
ROTATION_TRANSFORM = {0: 0, 90: 1, 180: 2, 270: 3}


def display_status():
    """Сохранённая конфигурация экранов.

    Domicile сам применяет outputs при старте; backend не опрашивает
    композитор и не держит список мониторов.
    """
    cfg = core.load_config()
    return {
        "ok": True,
        "monitors": [],
        "outputs": (cfg.get("display") or {}).get("outputs") or {},
        "window_mode": (cfg.get("window") or {}).get("mode") or "tiling",
        "compositor": "domicile",
    }


def set_display(patch):
    patch = patch or {}
    name = str(patch.get("output") or "").strip()
    if not name:
        return {"ok": False, "error": "не указан монитор"}
    saved = dict(core.load_config().get("display") or {})
    outputs = dict(saved.get("outputs") or {})
    if patch.get("disabled"):
        outputs[name] = {"disabled": True}
    else:
        try:
            width = int(patch.get("width") or 1920)
            height = int(patch.get("height") or 1080)
        except (TypeError, ValueError):
            return {"ok": False, "error": "некорректное разрешение"}
        if width <= 0 or height <= 0:
            return {"ok": False, "error": "некорректное разрешение"}
        try:
            refresh = float(patch.get("refresh") or 60)
        except (TypeError, ValueError):
            refresh = 60.0
        try:
            scale = float(patch.get("scale") or 1)
        except (TypeError, ValueError):
            scale = 1.0
        if not 0.5 <= scale <= 4:
            return {"ok": False, "error": "масштаб должен быть от 0.5 до 4"}
        transform = patch.get("transform")
        if transform is None:
            try:
                rotation = int(patch.get("rotation") or 0)
            except (TypeError, ValueError):
                rotation = 0
            transform = ROTATION_TRANSFORM.get(rotation, 0)
        try:
            transform = int(transform) % 4
        except (TypeError, ValueError):
            transform = 0
        try:
            x = int(patch.get("x") if patch.get("x") is not None else 0)
            y = int(patch.get("y") if patch.get("y") is not None else 0)
        except (TypeError, ValueError):
            x, y = 0, 0
        pos = patch.get("position")
        if isinstance(pos, str) and re.match(r"^-?\d+x-?\d+$", pos):
            pos_value = pos
        else:
            pos_value = "%dx%d" % (x, y)
        ref = "%g" % refresh
        outputs[name] = {"width": width, "height": height, "refresh": refresh,
                         "scale": scale, "transform": transform, "x": x, "y": y,
                         "mode": "%dx%d@%s" % (width, height, ref),
                         "position": pos_value}
    saved["outputs"] = outputs
    core.save_config({"display": saved})
    return {"ok": True, "display": display_status(), "compositor": "domicile"}


def apply_input_config():
    return {"ok": True, "compositor": "domicile"}


def apply_display_config():
    return {"ok": True, "compositor": "domicile"}


# ------------------------------------------------------- производительность

_PERF_HISTORY = []


def _cpu_sample():
    try:
        with open("/proc/stat", "r", encoding="utf-8") as fh:
            first = fh.readline().split()
        values = [int(v) for v in first[1:]]
        idle = values[3] + (values[4] if len(values) > 4 else 0)
        total = sum(values)
        return total, idle
    except (OSError, ValueError, IndexError):
        return 0, 0


def _meminfo():
    data = {}
    try:
        with open("/proc/meminfo", "r", encoding="utf-8") as fh:
            for line in fh:
                key, _, rest = line.partition(":")
                parts = rest.split()
                if parts:
                    data[key.strip()] = int(parts[0]) * 1024
    except (OSError, ValueError):
        pass
    return data


def _top_processes(limit=12):
    code, out = _run(["ps", "-eo", "pid,comm,%cpu,%mem,rss", "--sort=-%cpu"], timeout=6)
    items = []
    if code == 0:
        for line in out.splitlines()[1:]:
            parts = line.split(None, 4)
            if len(parts) < 5:
                continue
            try:
                items.append({
                    "pid": int(parts[0]),
                    "name": parts[1],
                    "cpu": round(float(parts[2]), 1),
                    "mem": round(float(parts[3]), 1),
                    "rss": int(parts[4]) * 1024,
                })
            except ValueError:
                continue
            if len(items) >= limit:
                break
    return items


def kill_process(pid):
    """Завершить процесс по PID (SIGTERM), не трогая init и саму оболочку."""
    try:
        pid = int(pid)
    except (TypeError, ValueError):
        return {"ok": False, "error": "некорректный PID"}
    if pid <= 1 or pid == os.getpid():
        return {"ok": False, "error": "этот процесс защищён"}
    try:
        os.kill(pid, 15)
    except ProcessLookupError:
        return {"ok": False, "error": "процесс не найден"}
    except PermissionError:
        return {"ok": False, "error": "нет прав"}
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": True, "pid": pid}


def hardware_status():
    """Факты о ПК для разовой проверки первого запуска.

    Ничего не меняет и не требует root: только /proc, /sys, DMI и
    systemd-detect-virt. Решение «лёгкий/полный» принимает оболочка.
    """
    info = core.system_info()
    gpus = []
    for card in sorted(glob.glob("/sys/class/drm/card[0-9]")):
        device = os.path.join(card, "device")
        uevent = {}
        try:
            with open(os.path.join(device, "uevent"), "r", encoding="utf-8") as fh:
                for line in fh:
                    key, _, value = line.partition("=")
                    if key and value:
                        uevent[key.strip()] = value.strip()
        except OSError:
            pass
        pci = uevent.get("PCI_ID", "")
        vendor, _, model = pci.partition(":")
        gpus.append({
            "card": os.path.basename(card),
            "vendor": vendor.lower(),
            "device": model.lower(),
            "driver": uevent.get("DRIVER", "").lower(),
        })
    virt = ""
    try:
        proc = subprocess.run(["systemd-detect-virt"], capture_output=True,
                              timeout=3, text=True, errors="replace")
        if proc.returncode == 0:
            virt = (proc.stdout or "").strip()
    except (OSError, subprocess.SubprocessError):
        pass
    cmdline = ""
    try:
        cmdline = Path("/proc/cmdline").read_text(encoding="utf-8", errors="replace")
    except OSError:
        pass
    software = (
        "domicile.software=1" in cmdline
        or os.environ.get("DOMICILE_SOFTWARE_COMPOSITING") == "yes"
        or os.environ.get("LIBGL_ALWAYS_SOFTWARE") == "1"
        or not gpus
        # Hyper-V, 2D virtio-gpu and simpledrm expose a card but no render
        # node; Domicile's launcher composites those on the CPU.
        or not glob.glob("/dev/dri/renderD*")
    )
    if gpus and not software:
        simple = {
            "simpledrm", "vesa", "efifb", "simple-framebuffer", "ofdrm",
            "hyperv_drm", "bochs", "qxl",
        }
        software = all(
            (gpu.get("driver") or "") in simple for gpu in gpus
        )
    live = os.path.isdir("/run/archiso") or os.path.exists("/run/archiso/bootmnt")
    return {
        "ok": True,
        "memory": info.get("memory") or {},
        "cpus": info.get("cpus") or 0,
        "cpu": info.get("cpu") or "",
        "virt": virt,
        "gpus": gpus,
        "software": bool(software),
        "live": bool(live),
    }


def performance_status(store=True):
    """Замер CPU/RAM/свопа, нагрузки и топ процессов."""
    import time as _time
    total1, idle1 = _cpu_sample()
    _time.sleep(0.25)
    total2, idle2 = _cpu_sample()
    dt = max(1, total2 - total1)
    di = max(0, idle2 - idle1)
    cpu = max(0.0, min(100.0, 100.0 * (dt - di) / dt))
    per_core = []
    try:
        with open("/proc/stat", "r", encoding="utf-8") as fh:
            for line in fh:
                if not line.startswith("cpu") or line.startswith("cpu "):
                    continue
                parts = line.split()
                if len(parts) < 5:
                    continue
                vals = [int(v) for v in parts[1:]]
                core_idle = vals[3] + (vals[4] if len(vals) > 4 else 0)
                core_total = sum(vals)
                per_core.append({"name": parts[0], "total": core_total, "idle": core_idle})
    except (OSError, ValueError):
        per_core = []
    mem = _meminfo()
    mem_total = mem.get("MemTotal", 0)
    mem_available = mem.get("MemAvailable", mem.get("MemFree", 0))
    mem_used = max(0, mem_total - mem_available)
    swap_total = mem.get("SwapTotal", 0)
    swap_free = mem.get("SwapFree", 0)
    swap_used = max(0, swap_total - swap_free)
    try:
        load1, load5, load15 = os.getloadavg()
    except (OSError, AttributeError):
        load1 = load5 = load15 = 0.0
    uptime = 0.0
    try:
        with open("/proc/uptime", "r", encoding="utf-8") as fh:
            uptime = float(fh.read().split()[0])
    except (OSError, ValueError, IndexError):
        pass
    result = {
        "ok": True,
        "cpu": {
            "percent": round(cpu, 1),
            "cores": len(per_core) or (os.cpu_count() or 0),
            "load": [round(load1, 2), round(load5, 2), round(load15, 2)],
        },
        "memory": {
            "total": mem_total,
            "used": mem_used,
            "available": mem_available,
            "free": mem.get("MemFree", 0),
            "cached": mem.get("Cached", 0),
            "buffers": mem.get("Buffers", 0),
            "percent": round(100.0 * mem_used / mem_total, 1) if mem_total else 0.0,
        },
        "swap": {
            "total": swap_total,
            "used": swap_used,
            "percent": round(100.0 * swap_used / swap_total, 1) if swap_total else 0.0,
        },
        "processes": _top_processes(),
        "uptime": int(uptime),
        "timestamp": int(_time.time()),
    }
    if store:
        _PERF_HISTORY.append({"t": int(_time.time()), "cpu": result["cpu"]["percent"],
                              "mem": result["memory"]["percent"]})
        del _PERF_HISTORY[:-120]
        result["history"] = list(_PERF_HISTORY)
    return result


def monitor_status(store=True):
    """Снимок Rust-демона `infinity-monitor`, если он свежий.

    Демон пишет JSON в $XDG_RUNTIME_DIR/infinity-monitor.json раз в секунду.
    Если файла нет, он устарел или демон не запущен — возвращаем None, и
    вызывающий код падает обратно на performance_status().
    """
    runtime = os.environ.get("XDG_RUNTIME_DIR") or "/run/user/%d" % os.getuid()
    path = Path(runtime) / "infinity-monitor.json"
    try:
        age = time.time() - path.stat().st_mtime
        if age > 5:
            return None
        with open(path, "r", encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, ValueError):
        return None
    if not isinstance(data, dict) or not data.get("ok"):
        return None
    if store:
        try:
            cpu = float(data.get("cpu", {}).get("percent") or 0)
            mem = float(data.get("memory", {}).get("percent") or 0)
            _PERF_HISTORY.append({"t": int(time.time()), "cpu": cpu, "mem": mem})
            del _PERF_HISTORY[:-120]
        except (TypeError, ValueError):
            pass
    data["history"] = list(_PERF_HISTORY)
    return data




# ---------------- доступность ----------------

def _orca_autostart_path():
    return Path(os.path.expanduser("~/.config/autostart/orca.desktop"))


def _orca_running():
    if not _has("pgrep"):
        return False
    rc, _out, _err = _run(["pgrep", "-x", "orca"], timeout=3)
    return rc == 0


def _atspi_running():
    if not _has("pgrep"):
        return False
    rc, _out, _err = _run(["pgrep", "-f", "at-spi-bus-launcher"], timeout=3)
    return rc == 0


def a11y_status():
    cfg = core.load_config().get("a11y", {}) or {}
    autostart = _orca_autostart_path().is_file()
    return {
        "ok": True,
        "orca_available": _has("orca"),
        "orca_running": _orca_running(),
        "atspi": _atspi_running(),
        "autostart": autostart,
        "screen_reader": bool(cfg.get("screen_reader") or autostart),
        "large_targets": bool(cfg.get("large_targets")),
        "high_contrast": bool(cfg.get("high_contrast")),
        "reduce_motion": bool(cfg.get("reduce_motion")),
    }


def set_a11y(data):
    data = data or {}
    cfg = core.load_config()
    a11y = dict(cfg.get("a11y") or {})
    for key in ("screen_reader", "large_targets", "high_contrast", "reduce_motion"):
        if key in data:
            a11y[key] = bool(data.get(key))

    path = _orca_autostart_path()
    if a11y.get("screen_reader"):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(
            "[Desktop Entry]\n"
            "Type=Application\n"
            "Name=Orca\n"
            "Comment=Screen reader\n"
            "Exec=orca --replace\n"
            "X-GNOME-Autostart-enabled=true\n"
            "Terminal=false\n",
            encoding="utf-8",
        )
        if not _orca_running() and _has("orca"):
            try:
                subprocess.Popen(["orca", "--replace"],
                                 stdout=subprocess.DEVNULL,
                                 stderr=subprocess.DEVNULL,
                                 start_new_session=True)
            except OSError:
                pass
    else:
        try:
            path.unlink()
        except OSError:
            pass
        if _orca_running() and _has("pkill"):
            _run(["pkill", "-x", "orca"], timeout=4)

    if "high_contrast" in data:
        _run(["gsettings", "set", "org.gnome.desktop.a11y.interface",
              "high-contrast", "true" if a11y["high_contrast"] else "false"], timeout=5)
    if "reduce_motion" in data:
        _run(["gsettings", "set", "org.gnome.desktop.interface",
              "enable-animations", "false" if a11y["reduce_motion"] else "true"], timeout=5)

    core.save_config({"a11y": a11y})
    return a11y_status()
