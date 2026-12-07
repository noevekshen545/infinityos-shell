"""Ядро Infinity OS shell: конфиг, .desktop-приложения, иконки."""
import configparser
import hashlib
import json
import os
import platform
import re
import secrets
import shlex
import shutil
import subprocess
import tempfile
import threading
import time
import urllib.parse
from pathlib import Path

from . import events

url_quote = urllib.parse.quote
_CONFIG_LOCK = threading.RLock()

APP_DIRS = [
    "/usr/share/applications",
    "/usr/local/share/applications",
    os.path.expanduser("~/.local/share/applications"),
]

SHELL_DIR = Path(os.environ.get("INFINITY_SHELL_DIR", "/usr/share/infinityos/shell"))
DATA_DIR = Path(os.environ.get("INFINITY_DATA_DIR", os.path.expanduser("~/.local/share/infinityos")))
CONFIG_DIR = Path(os.environ.get("INFINITY_CONFIG_DIR", os.path.expanduser("~/.config/infinityos")))
CONFIG_PATH = CONFIG_DIR / "shell.json"

_TOKEN = ""
_TOKEN_LOCK = threading.Lock()


def runtime_token_path():
    """Путь файла токена API: $XDG_RUNTIME_DIR/infinityos/api.token."""
    runtime = os.environ.get("XDG_RUNTIME_DIR")
    if not runtime:
        uid = getattr(os, "getuid", lambda: None)()
        candidate = "/run/user/%s" % uid if uid is not None else ""
        runtime = candidate if candidate and os.path.isdir(candidate) else str(
            Path.home() / ".local" / "share" / "infinityos")
    return Path(runtime) / "infinityos" / "api.token"


def _store_token(path, token):
    """Записать токен с правами 0600 (best effort)."""
    try:
        parent_existed = path.parent.exists()
        path.parent.mkdir(parents=True, exist_ok=True)
        if not parent_existed:
            try:
                os.chmod(str(path.parent), 0o700)
            except OSError:
                pass
        fd = os.open(str(path),
                     os.O_WRONLY | os.O_CREAT | os.O_TRUNC
                     | getattr(os, "O_NOFOLLOW", 0), 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fh.write(token)
        os.chmod(str(path), 0o600)
    except OSError:
        pass


def fallback_token_paths():
    """Дополнительные места, которые читает Domicile shell.

    Domicile runs shell commands with its own environment; XDG_RUNTIME_DIR is
    not always inherited.  The same token is written to /tmp and the home
    fallback so icons and the companion API work in the live session.
    """
    paths = []
    home = os.environ.get("HOME")
    if home:
        paths.append(Path(home) / ".local" / "share" / "infinityos" / "api.token")
    return paths


def api_token():
    """Токен API. Создаётся один раз и переживает перезапуск shell.

    Его читают и HTTP-сервер, и внутренние клиенты (ui.py, расширения),
    поэтому файл лежит в runtime-каталоге пользователя с правами 0600.
    """
    global _TOKEN
    with _TOKEN_LOCK:
        if _TOKEN:
            return _TOKEN
        path = runtime_token_path()
        try:
            token = path.read_text(encoding="utf-8").strip()
        except OSError:
            token = ""
        if len(token) < 20:
            token = secrets.token_urlsafe(32)
            _store_token(path, token)
        for fallback in fallback_token_paths():
            try:
                if fallback != path:
                    _store_token(fallback, token)
            except OSError:
                pass
        _TOKEN = token
        return _TOKEN

DEFAULTS = {
    "config_version": 3,
    "api_socket_activation": False,
    "hotkeys_file": "",
    "theme": "light",
    "language": "ru",
    "appearance": {
        "accent": "#8a7ae0",
        "radius": 14,
        "glass": 72,
        "animations": True,
        "scale": 100,
        "icons": "color",
        "auto_theme": False,
        "accent_from_wallpaper": False,
        "light_hour": 7,
        "dark_hour": 19,
        "font_family": "Inter",
        "text_scale": 1.0,
        "qt_theme_engine": "qt6ct",
        "icon_theme": "Adwaita",
        "cursor_theme": "Adwaita",
        "cursor_size": 24,
        "wallpaper": "/usr/share/backgrounds/infinityos/space/10-black-hole-jet.jpg",
        "wallpaper_mode": "fill",
        # image | video | html — определяется по расширению выбранного файла.
        "wallpaper_kind": "image",
        # Необязательная папка с изображениями/видео/HTML для мини-приложения «Обои».
        "wallpaper_folder": "",
        "icon_theme": "",
        # Если в выбранном паке есть folder/text-x-generic/... — использовать
        # их для значков рабочего стола. Если нет, остаются встроенные SVG.
        "icon_pack_files": True,
        "cursor_theme": "",
        "cursor_size": 24,
        "slideshow": {
            "enabled": False,
            "folder": "~/Pictures/Wallpapers",
            "interval": 300,
            # fade | slide | zoom | dissolve; длительность перехода в мс.
            "transition": "fade",
            "transition_ms": 900,
            "shuffle": False,
        },
    },
    "popover": {
        # Оформление всплывающих панелей (Центр управления, уведомления,
        # Wi-Fi/Bluetooth, плеер, буфер, трей, громкость, календарь).
        "radius": 18,
        "bg": "",
        "bg2": "",
        "gradient": False,
        "gradient_angle": 135,
        "opacity": 94,
        "border": 1,
        "border_color": "",
        "shadow": True,
        "shadow_range": 30,
        "shadow_opacity": 35,
        "padding": 14,
        "gap": 10,
        "text_color": "",
        "muted_color": "",
        "accent": "",
        "blur": True,
        "blur_strength": 18,
        "scale": 100,
        "offset": 8,
        "animation": "jelly",
        "animation_ms": 180,
        "tab_style": "pills",
        "tab_icons": True,
        "show_tabs": True,
        "show_titles": True,
        "density": "comfortable",
    },
    "a11y": {
        "screen_reader": False,
        "large_targets": False,
        "high_contrast": False,
        "reduce_motion": False,
    },
    "display": {
        "outputs": {},
        "night_light": False,
        "night_light_temp": 4000,
    },
    # Этап F: режим прозрачности WebView. auto = native на GTK4 только
    # после зелёного теста; native = без GTK3-хаков; gtk3-hack = текущий
    # проверенный путь (по умолчанию).
    "webview": {
        "transparency_mode": "gtk3-hack",
        "dmabuf": "auto",
    },
    "performance": {
        "surface_idle_evict_sec": 300,
        "push_via_bridge": False,
    },
    "home": {
        "enabled": True,
        "greeting": "Infinity OS",
        "subtitle": "Рабочее пространство — запускайте приложения и работайте",
        "pinned": ["infinity-notes", "infinity-media", "infinity-books",
                   "infinity-zim", "infinity-agent", "infinity-settings",
                   "infinity-snapshots", "infinity-security", "infinity-store"],
        "hidden": [],
        # Режим «только рабочий стол»: на главной нет сетки приложений,
        # вместо неё — значки реального каталога ~/Desktop. По умолчанию
        # выключен: при старте видна обычная главная с плитками приложений,
        # а значки рабочего стола включаются в настройках (Оформление).
        "desktop_only": False,
        "desktop_wallpaper": "",
        # C11: обои на конкретном рабочем столе {"2": "/path/bg.jpg"}.
        "workspace_wallpapers": {},
        "workspace_crossfade_ms": 700,
        "desktop_icons": True,
        "show_clock": True,
        # Верхняя панель главной (поиск/меню/тема). Можно скрыть, чтобы
        # оставить только док/меню и полностью чистый рабочий стол.
        "show_toolbar": True,
        # N1: поиск на главной ищет не только по плиткам, но и по всем
        # установленным приложениям. Выключается в Настройках → Приложения.
        "search_all_apps": True,
    },
    "panel": {
        "height": 62,
        "mode": "dock",
        "position": "bottom",
        "autohide": False,
        # Вид дока: classic | islands | dynamic | minimal. Все остальные
        # настройки (размер, скругление, фон, подписи, порядок кнопок)
        # применяются к выбранному виду без отдельных дублей.
        "dock_layout": "classic",
        # Одна кнопка «Центр управления» вместо правых кнопок. Состав и
        # порядок берутся из right_order/right_hidden, поэтому отдельного
        # списка кнопок нет.
        "dock_group": True,
        "island_gap": 14,
        "dock_width": 920,
        # Показывать в доке центр «Сейчас играет». По умолчанию выключено:
        # плеер открывается из медиа или по явному действию пользователя.
        "show_now_playing": False,
        # Кастомизация дока/верхней панели: радиус, размер значков, зазор,
        # свой фон (пусто — из темы) и его прозрачность, подписи и индикатор
        # запущенных приложений.
        "dock_radius": 22,
        "icon_size": 48,
        "dock_gap": 6,
        # Фон дока: один цвет или градиент из двух цветов. Прозрачность
        # 0–100%: 0 — полностью прозрачный фон, остаются только значки.
        "dock_bg": "",
        "dock_bg2": "",
        "dock_grad": False,
        "dock_grad_angle": 135,
        "dock_opacity": 100,
        # Отдельные цвета текста и служебных иконок дока. Пусто — авто
        # (цвета темы); это важно при полностью прозрачном фоне.
        "dock_text_color": "",
        "dock_icon_color": "",
        # Зазор между доком и всплывающими панелями (уведомления, громкость,
        # мини-плеер). 20 px — значение по умолчанию.
        "panel_gap": 20,
        "show_labels": False,
        "indicator": True,
        "clock_24h": True,
        "show_seconds": False,
        # Закреплённые приложения дока. Список независим от home.pinned и
        # menu.pinned: док по умолчанию чистый, а закрепление из меню больше
        # не добавляет значок в док (и наоборот).
        "pinned": [],
        "pins_split": False,
        "widgets_button": False,
        # Полностью скрыть панель/док (не автоскрытие: край экрана не
        # реагирует). Переключатель — в настройках и по SUPER+SHIFT+B.
        "hidden": False,
        # Порядок правых кнопок дока и скрытые кнопки. Пустой right_order —
        # стандартный порядок; id, которых нет в списке, добавляются в конец.
        "right_order": [],
        "right_hidden": ["player", "kb"],
        # Полоса номеров рабочих столов в доке. По умолчанию скрыта:
        # остаётся только кнопка обзора; переключатель — в её контекстном меню.
        "workspace_switcher": False,
    },
    # N2: приложения, закреплённые в меню по правому клику. Отдельный ключ,
    # независимый от home.pinned и panel.pinned (см. menu.html и Настройки).
    "menu": {"layout": "classic", "columns": 5, "width": 900, "height": 560,
             "top": 64, "pinned": [], "pins_split": False},
    "window": {
        "mode": "tiling",
        "gaps_in": 4,
        "gaps_out": 8,
        "border": 2,
        "rounding": 12,
        "blur": True,
        # Оформление рамок: свои цвета переопределяют палитру темы. Пустая
        # строка — цвет берётся из темы. gradient=True включает плавный
        # переход между border_active и border_active2 под углом border_angle.
        "border_active": "",
        "border_active2": "",
        "border_inactive": "",
        "border_gradient": False,
        "border_angle": 45,
        # Прозрачность окон (1.0 — непрозрачно), тени и параметры размытия.
        "opacity": 1.0,
        "opacity_inactive": 1.0,
        "shadow": True,
        "shadow_range": 26,
        "blur_size": 8,
        "blur_passes": 2,
        "csd": False,
        # Расположение кнопок в плавающем режиме: right/left и порядок.
        "buttons_position": "right",
        "button_order": ["minimize", "maximize", "close"],
        # Свои PNG/SVG-иконки кнопок GTK-окон Infinity: minimize/maximize/close.
        "button_icons": {},
        # Стартовый размер плавающих окон: fit — по размеру приложения,
        # percent — доля рабочей области.
        "float_size": "fit",
        "float_scale": 0.62,
        "app_sizes": {},
        # Поведение отдельных приложений: mode (auto/floating/tiling),
        # scale (доля экрана для плавающего окна) и titlebar (своя рамка).
        # Пустой объект — все приложения ведут себя как в общих настройках.
        "app_ui": {},
    },
    "input": {"kb_layout": "us,ru", "kb_options": "grp:alt_shift_toggle"},
    "notifications": {
        "dnd": False,
        "muted_apps": [],
        "group": True,
    },
    "session": {
        "restore": False,
    },
    "labs": {
        "hdr": False, "vrr": False, "tearing": False, "gamemode": False,
        "colord": False, "flatpak_permissions": False,
        "display_manager": "sddm", "on_screen_keyboard": False,
        "remote_desktop": False, "fractional_scaling": False,
        "scan_app": False,
    },
    "system": {
        "scenario": "auto",
        "effective_scenario": "balanced",
        "hostname": "",
        "locale": "",
        "timezone": "",
        "time_format": "24h",
    },
    "power": {
        "profile": "balanced",
        "idle_minutes": 0,
        "suspend_minutes": 0,
        "lid_action": "suspend",
    },
    "clipboard": {
        "enabled": False,
        "limit": 200,
    },
    "modules": {
        "notes": True,
        "media": True,
        "books": True,
        "zim": True,
        "docker": True,
        "agent": True,
        "snapshots": True,
    },
    "media": {
        "folders": ["~/Music", "~/Videos", "~/Downloads"],
        "player": "mpv",
        "hwdec": "auto",
        "vm_compat": False,
        "video_smooth": True,
        "gsk_renderer": "",
    },
    "books": {
        "folders": ["~/Books", "~/Documents/Books", "/usr/share/infinityos/books"],
        "reader_theme": "sepia",
        "font_size": 18,
    },
    "zim": {
        "folders": ["~/ZIM", "/usr/share/infinityos/zim"],
        "port": 8092,
    },
    "html": {
        "folders": ["~/HTML", "~/Documents/HTML", "/usr/share/infinityos/html"],
    },
    "docker": {
        "bin": "",
        "socket": "/var/run/docker.sock",
    },
    "snapshots": {"backend": "auto"},
    "agent": {
        "model": "",
        "port": 8091,
        "model_dirs": ["~/Models", "~/models", "/usr/share/infinityos/models"],
        "system_prompt": "Ты — ассистент Infinity OS. Отвечай кратко и по делу, помогай с системой, файлами и работой.",
        "temperature": 0.7,
        "max_tokens": 2048,
    },
    "ai": {
        "provider": "local",
        "url": "http://127.0.0.1:8091/v1",
        "port": 8091,
        "model": "",
        "ctx": 8192,
        "gpu_layers": 99,
        "threads": 0,
        "autostart": False,
        "temperature": 0.7,
        "max_tokens": 2048,
        "base_url": "",
        "api_key": "",
        "cloud_model": "gpt-4o-mini",
        "fallback_local": True,
        # Расширенные параметры llama-server (реально попадают в argv).
        "batch": 2048,
        "ubatch": 512,
        "parallel": 1,
        "flash_attn": "auto",
        "mlock": False,
        "no_mmap": False,
        "top_p": 0.95,
        "top_k": 40,
        "repeat_penalty": 1.1,
        "seed": -1,
    },
    "mcp": {
        "enabled": True,
        # Read-only by default.  An agent may inspect the desk without being
        # able to write files, install packages or run containers; the MCP
        # page in the control centre opts into writes explicitly.
        "allow_write": False,
        "allowed_tools": [],
        "audit": True,
    },
    # A2: база знаний AI Ask. Qdrant слушает 6333, эмбеддинги считает
    # llama-server на отдельном порту (8092 занят kiwix-serve).
    "knowledge": {
        "enabled": True,
        "url": "http://127.0.0.1:6333",
        "collection": "infinityos",
        "embed_model": "multilingual-e5-small-q8_0.gguf",
        "embed_port": 8093,
        "embed_device": "cpu",
        "embed_local_only": True,
        "auto_index": True,
        # Авто-добавление заметок: true — все, false — только выбранная папка
        # (notes_folder). Пустая папка при notes_scope="folder" = «Входящие».
        "auto_notes": True,
        "notes_scope": "all",
        "notes_folder": "",
        # Когда обновлять базу: "save" — при сохранении материала,
        # "daily" — раз в сутки по расписанию.
        "refresh_mode": "save",
        "last_refresh": 0,
        "scope": "shared",
        "chunk_size": 900,
        "chunk_overlap": 150,
    },
    "tts": {
        "enabled": True,
        "engine": "auto",
        "model": "",
        "speaker": "xenia",
        "voice": "",
        "rate": 1.0,
        "pitch": 0,
        "url": "",
        "api_key": "",
        "selection_enabled": True,
        "provider": "local",
    },
    "stt": {
        "enabled": True,
        "engine": "local",
        "model": "",
        "language": "ru",
        "url": "",
        "api_key": "",
        "provider": "local",
    },
    "miniplayer": {
        "mode": "docked",
        "expanded": False,
    },
    "widgets": {
        "enabled": False,
        "big": True,
        "items": ["clock", "weather", "cpu", "ram", "disk", "network",
                  "load", "media", "notes", "ai"],
        "weather": {
            "city": "Москва",
            "lat": 55.7558,
            "lon": 37.6173,
            "units": "metric",
        },
        # Виджеты — свободное полотно: позиция и размер каждого хранятся
        # отдельно и не влияют на сетку главной страницы.
        "floating": True,
        "positions": {},
        "sizes": {},
        "custom": [],
    },
    "notes": {"folder": ""},
    # 4.4: история буфера обмена — персональные данные, поэтому по
    # умолчанию выключена. Выключение очищает сохранённые записи.
    "clipboard": {"enabled": False, "limit": 50},
    # 5: «Глобальная речь» (чтение выделенного/диктовка). По умолчанию OFF:
    # пока флаг выключен, бинды молчат и микрофон не пишется.
    "speech_global": {"enabled": False},
}

INTERNAL_MODULES = {
    "infinity-notes": "notes",
    "infinity-media": "media",
    "infinity-books": "books",
    "infinity-zim": "zim",
    "infinity-docker": "docker",
    "infinity-agent": "agent",
    "infinity-snapshots": "snapshots",
    "infinity-security": "security",
    "infinity-vault": "vault",
    "infinity-settings": "settings",
    "infinity-store": "store",
    "infinity-portproton": "portproton",
    "infinity-istart": "portproton",
    "infinity-iplay": "portproton",
    "infinity-files": "files",
    "infinity-screenshots": "screenshots",
    "infinity-extensions": "extensions",
    "infinity-widgets": "widgets",
    "infinity-calendar": "calendar",
}


def _deep_merge(base, patch):
    out = dict(base)
    for key, value in (patch or {}).items():
        if isinstance(value, dict) and isinstance(out.get(key), dict):
            out[key] = _deep_merge(out[key], value)
        else:
            out[key] = value
    return out


def load_config():
    config = json.loads(json.dumps(DEFAULTS))
    # Чистая установка: файла ещё нет. Нужно отличать её от обновления,
    # где старые закрепления дока/меню надо один раз перенести, а не
    # продублировать в новый список.
    existed = CONFIG_PATH.exists()
    try:
        with open(CONFIG_PATH, "r", encoding="utf-8") as fh:
            config = _deep_merge(config, json.load(fh))
    except (OSError, ValueError):
        pass
    return _migrate_pins(_migrate_config(config), legacy=existed)


def _migrate_config(config):
    """config_version + миграции. v3 удаляет legacy-настройки композитора."""
    try:
        version = int(config.get("config_version") or 0)
    except (TypeError, ValueError):
        version = 0
    if version < 3:
        config["config_version"] = 3
    # v3: окнами и сочетаниями управляет Domicile; старый раздел `hypr`
    # из shell.json больше не нужен (в т.ч. если версия уже поднята).
    config.pop("hypr", None)
    return config


def _migrate_pins(config, legacy=True):
    """Однократно разделяет закреплённые приложения по компонентам.

    До появления panel.pinned и menu.pinned («pins_split») док показывал
    home.pinned, а menu.html читал его же. Теперь списки независимы:

    * обновление (``legacy=True``, файл конфига уже был) — док очищается
      (пользователь просил чистый док), меню получает копию прежних
      закреплений, чтобы они не пропали;
    * чистая установка (``legacy=False``) — все три списка раздельные
      с самого начала: главная показывает стандартный набор, док пуст,
      меню пусто и наполняется пользователем отдельно.
    """
    home = config.get("home") if isinstance(config.get("home"), dict) else {}
    home_pins = home.get("pinned")
    if not isinstance(home_pins, list):
        home_pins = list(DEFAULTS["home"]["pinned"])
    home_pins = [str(x) for x in home_pins if x]
    patch = {}
    for target in ("panel", "menu"):
        section = config.get(target)
        if not isinstance(section, dict) or section.get("pins_split") is True:
            continue
        pins = list(home_pins) if (target == "menu" and legacy) else []
        section["pinned"] = pins
        section["pins_split"] = True
        patch[target] = {"pinned": pins, "pins_split": True}
    if patch:
        # Фиксируем миграцию в shell.json, чтобы очистка дока и копия меню
        # не пересчитывались на каждом чтении конфига. Ошибка записи не
        # критична: в памяти списки уже разделены.
        try:
            with _CONFIG_LOCK:
                _save_config_locked(patch)
        except OSError:
            pass
    return config


def profiles():
    """Профили пользователя. На устройстве один локальный профиль."""
    config = load_config()
    user = config.get("user") if isinstance(config.get("user"), dict) else {}
    name = (user.get("name") or config.get("user_name")
            or "Пользователь Infinity")
    return {"profiles": [{"id": "default", "name": name,
                          "is_active": True}], "active": "default"}


def save_config(patch):
    # ThreadingHTTPServer: два одновременных сохранения (например, ИИ и
    # медиа) иначе теряли одно из изменений из-за read-modify-write.
    with _CONFIG_LOCK:
        return _save_config_locked(patch)


def export_config():
    """C14: один JSON со всей конфигурацией оболочки."""
    cfg = load_config()
    return {
        "ok": True,
        "format": "infinity-shell-config",
        "config_version": int(cfg.get("config_version") or 1),
        "exported_at": int(time.time()),
        "config": cfg,
    }


def _validate_loose(value, path):
    """Проверка значения в открытом словаре (outputs/app_ui/options и т.п.)."""
    if isinstance(value, dict):
        for key, item in value.items():
            if not isinstance(key, str) or not key:
                raise ValueError("%s: ключ должен быть строкой" % path)
            _validate_loose(item, path + "." + key)
    elif isinstance(value, list):
        for index, item in enumerate(value):
            _validate_loose(item, "%s[%d]" % (path, index))
    elif value is not None and not isinstance(value, (str, int, float, bool)):
        raise ValueError("%s: недопустимый тип" % path)


def _validate_config(value, default, path="config"):
    if isinstance(default, dict):
        if not isinstance(value, dict):
            raise ValueError("%s: ожидается объект" % path)
        # Пустой словарь в DEFAULTS — открытая карта: outputs, app_ui,
        # workspace_wallpapers, button_icons. Её ключи задаёт
        # пользователь/железо, поэтому схема проверяет только типы.
        if not default:
            for key, item in value.items():
                if not isinstance(key, str) or not key:
                    raise ValueError("%s: ключ должен быть строкой" % path)
                _validate_loose(item, path + "." + key)
            return
        for key, item in value.items():
            if key not in default:
                raise ValueError("%s.%s: неизвестный ключ" % (path, key))
            _validate_config(item, default[key], path + "." + key)
    elif isinstance(default, list):
        if not isinstance(value, list):
            raise ValueError("%s: ожидается массив" % path)
    elif isinstance(default, bool):
        if not isinstance(value, bool):
            raise ValueError("%s: ожидается bool" % path)
    elif isinstance(default, (int, float)) and not isinstance(default, bool):
        if not isinstance(value, (int, float)) or isinstance(value, bool):
            raise ValueError("%s: ожидается число" % path)
    elif isinstance(default, str):
        if not isinstance(value, str):
            raise ValueError("%s: ожидается строка" % path)


def import_config(payload):
    """C14: импорт с валидацией схемы и бэкапом перед применением."""
    payload = payload or {}
    data = payload.get("config") if isinstance(payload, dict) else None
    if not isinstance(data, dict):
        return {"ok": False, "error": "нет объекта config"}
    data = dict(data)
    # Старые экспорты содержали legacy-раздел композитора: молча отбрасываем.
    data.pop("hypr", None)
    try:
        _validate_config(data, DEFAULTS)
    except ValueError as exc:
        return {"ok": False, "error": str(exc)}
    backup = ""
    try:
        if CONFIG_PATH.exists():
            backup = str(CONFIG_PATH.with_name(
                CONFIG_PATH.name + ".bak-" + time.strftime("%Y%m%d-%H%M%S")))
            shutil.copy2(CONFIG_PATH, backup)
    except OSError:
        backup = ""
    merged = _deep_merge(json.loads(json.dumps(DEFAULTS)), data)
    merged["config_version"] = DEFAULTS.get("config_version", 1)
    with _CONFIG_LOCK:
        tmp = CONFIG_PATH.with_suffix(".json.tmp")
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump(merged, fh, ensure_ascii=False, indent=2)
        os.replace(tmp, CONFIG_PATH)
    return {"ok": True, "config_version": merged["config_version"],
            "backup": backup}


def toggle_pinned(app_id, pinned=None, targets=("home",)):
    """Атомарно закрепляет/открепляет приложение в списках компонентов.

    У каждого компонента свой список: home.pinned — главная, panel.pinned —
    док, menu.pinned — меню. Раньше все три зеркалили home.pinned, из-за чего
    открепление значка в доке убирало его и с главной. Теперь правка одного
    списка не трогает остальные; ``targets`` задаёт, какие именно менять.
    По умолчанию меняется только главная: вызов без явного списка не должен
    неожиданно править два компонента сразу.
    Отсутствующий список — это «настройки ещё нет» (берём пустой), явно
    пустой сохраняется: пользователь может открепить всё, и значки не
    вернутся сами.
    """
    app_id = str(app_id or "").strip()
    if not app_id:
        return {"ok": False, "error": "не указано приложение"}
    selected = []
    for target in targets or ():
        if target in ("home", "panel", "menu") and target not in selected:
            selected.append(target)
    if not selected:
        selected = ["home"]
    with _CONFIG_LOCK:
        cfg = load_config()
        patch = {}
        lists = {}
        for target in selected:
            section = cfg.get(target) if isinstance(cfg.get(target), dict) else {}
            base = section.get("pinned")
            if not isinstance(base, list):
                base = []
            else:
                base = [str(x) for x in base if x]
            want = (app_id not in base) if pinned is None else bool(pinned)
            if want and app_id not in base:
                new = base + [app_id]
            elif not want:
                new = [x for x in base if x != app_id]
            else:
                new = list(base)
            patch[target] = {"pinned": new, "pins_split": True}
            lists[target] = new
        _save_config_locked(patch)
    primary = lists.get(selected[0], [])
    return {"ok": True, "pinned": primary, "lists": lists}


def _save_config_locked(patch):
    CONFIG_DIR.mkdir(parents=True, exist_ok=True)
    try:
        with open(CONFIG_PATH, "r", encoding="utf-8") as fh:
            current = json.load(fh)
    except (OSError, ValueError):
        current = {}
    current.pop("hypr", None)
    merged = _deep_merge(current, patch or {})
    merged.pop("hypr", None)
    tmp = CONFIG_PATH.with_suffix(".tmp")
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(merged, fh, ensure_ascii=False, indent=2)
    os.replace(tmp, CONFIG_PATH)
    return merged


_EXEC_TOKEN = re.compile(r"%[fFuUiIckKdDnNvm]")


def parse_desktop(path):
    parser = configparser.ConfigParser(interpolation=None, strict=False)
    parser.optionxform = str
    try:
        with open(path, "r", encoding="utf-8", errors="replace") as fh:
            parser.read_file(fh)
    except (OSError, configparser.Error):
        return None
    if not parser.has_section("Desktop Entry"):
        return None
    entry = parser["Desktop Entry"]
    if entry.get("Type", "Application") != "Application":
        return None
    if entry.get("Hidden", "").lower() == "true" or entry.get("NoDisplay", "").lower() == "true":
        return None
    only = entry.get("OnlyShowIn", "")
    if only and not any(x in only for x in
                        ("InfinityOS", "domicile", "wlroots", "GNOME", "KDE")):
        return None
    name = entry.get("Name", "").strip()
    command = entry.get("Exec", "").strip()
    if not name or not command:
        return None
    return {
        "name": name,
        "comment": entry.get("Comment", "").strip(),
        "icon": entry.get("Icon", "").strip(),
        "exec": command,
        "categories": [c for c in entry.get("Categories", "").split(";") if c],
        "terminal": entry.get("Terminal", "").lower() == "true",
        "wmclass": entry.get("StartupWMClass", "").strip(),
        "path": path,
    }


def _module_enabled(app_id):
    module = INTERNAL_MODULES.get(app_id)
    if not module or module == "settings":
        return True
    return bool(load_config().get("modules", {}).get(module, True))


_APPS_CACHE = None
_APPS_CACHE_TS = 0.0
_APPS_CACHE_SIG = ""
_APPS_CACHE_LOCK = threading.Lock()
# A6: single-flight. В cold-start три страницы (home/panel/menu) просят
# /api/apps одновременно; без этого замка каждая заново читает и парсит все
# .desktop-файлы, и первый кадр ждёт втрое дольше.
_APPS_BUILD_LOCK = threading.Lock()


def _apps_signature():
    parts = []
    for folder in APP_DIRS:
        try:
            parts.append("%s:%d" % (folder, os.stat(folder).st_mtime_ns))
        except OSError:
            parts.append(folder + ":-")
    return "|".join(parts)


def list_apps():
    """Список .desktop-приложений с кэшем.

    Раньше каталог перечитывался и парсился на каждый запрос /api/apps,
    /api/clients и т.п. — это сотни файлов несколько раз в секунду.
    Кэш живёт до 15 секунд и сбрасывается при изменении состава папок.
    """
    global _APPS_CACHE, _APPS_CACHE_TS, _APPS_CACHE_SIG

    def _cached(sig, when):
        return (_APPS_CACHE is not None and sig == _APPS_CACHE_SIG
                and when - _APPS_CACHE_TS < 15)

    # Быстрый путь без замка сборки.
    signature = _apps_signature()
    now = time.time()
    with _APPS_CACHE_LOCK:
        if _cached(signature, now):
            return [dict(item) for item in _APPS_CACHE]
    # A6: список строит ровно один поток, остальные ждут и забирают кэш.
    with _APPS_BUILD_LOCK:
        signature = _apps_signature()
        now = time.time()
        with _APPS_CACHE_LOCK:
            if _cached(signature, now):
                return [dict(item) for item in _APPS_CACHE]
        apps = {}
        for folder in APP_DIRS:
            if not os.path.isdir(folder):
                continue
            try:
                names = sorted(os.listdir(folder))
            except OSError:
                continue
            for filename in names:
                if not filename.endswith(".desktop"):
                    continue
                app_id = filename[:-8]
                if not _module_enabled(app_id):
                    continue
                parsed = parse_desktop(os.path.join(folder, filename))
                if parsed:
                    parsed["id"] = app_id
                    apps[app_id] = parsed
                else:
                    # Пользовательский ярлык с NoDisplay=true/Hidden=true
                    # должен скрывать приложение, а не оставлять системную
                    # копию: раньше None просто пропускался, и удалённое в
                    # магазине приложение продолжало висеть в меню и доке.
                    apps.pop(app_id, None)
        result = [apps[key] for key in sorted(apps, key=lambda k: apps[k]["name"].lower())]
        with _APPS_CACHE_LOCK:
            _APPS_CACHE = result
            _APPS_CACHE_TS = now
            _APPS_CACHE_SIG = signature
        return [dict(item) for item in result]


def invalidate_apps():
    """Сбрасывает кэш .desktop-приложений.

    Нужен после установки/удаления ярлыка: изменение содержимого уже
    существующего файла не меняет mtime каталога, а подпись кэша смотрит
    именно на каталоги.
    """
    global _APPS_CACHE, _APPS_CACHE_TS, _APPS_CACHE_SIG
    with _APPS_CACHE_LOCK:
        _APPS_CACHE = None
        _APPS_CACHE_TS = 0.0
        _APPS_CACHE_SIG = ""


def window_mode():
    try:
        return str((load_config().get("window") or {}).get("mode") or "tiling")
    except Exception:
        return "tiling"


def watch_new_floating(seconds=12.0, app=None):
    """Domicile сам управляет окнами; функция сохранена для files.py."""
    return None


def launch_app(app_id):
    if not _module_enabled(app_id):
        raise KeyError(app_id)
    app = get_app(app_id)
    if not app:
        raise KeyError(app_id)
    _spawn_app(app, "")
    return app


_FILE_TOKEN = re.compile(r"%[fFuU]")


def get_app(app_id):
    for app in list_apps():
        if app["id"] == app_id:
            return app
    return None


def _spawn_app(app, path):
    """Запускает .desktop-приложение, подставляя путь в %f/%F/%u/%U."""
    template = str(app.get("exec") or "")
    if path:
        if _FILE_TOKEN.search(template):
            quoted = shlex.quote(path)
            template = _FILE_TOKEN.sub(lambda m: quoted, template)
        else:
            template = template.rstrip() + " " + shlex.quote(path)
    command = _EXEC_TOKEN.sub("", template).strip()
    if app.get("terminal"):
        command = "foot -e " + command
    cmd = shlex.split(command)
    if not cmd:
        raise ValueError("empty Exec")
    subprocess.Popen(
        cmd,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        start_new_session=True,
        cwd=os.path.expanduser("~"),
    )


def launch_app_with(app_id, path):
    """Открывает файл в выбранном приложении («Открыть с помощью»)."""
    if not _module_enabled(app_id):
        raise KeyError(app_id)
    app = get_app(app_id)
    if not app:
        raise KeyError(app_id)
    _spawn_app(app, path)
    return app


_ICON_ROOTS = [
    "/usr/share/icons",
    "/usr/local/share/icons",
    os.path.expanduser("~/.local/share/icons"),
    os.path.expanduser("~/.icons"),
    "/usr/share/pixmaps",
    # Flatpak exports icons into its own data dir; the store resolves an
    # installed app's icon by desktop id.
    "/var/lib/flatpak/exports/share/icons",
    os.path.expanduser("~/.local/share/flatpak/exports/share/icons"),
    # Иконки приложений Infinity (lemon-studio, solidcraft, sculptforge…):
    # часть .desktop-файлов ссылается на них по короткому имени.
    "/usr/share/infinityos/shell/assets/appicons",
]
_ICON_EXTS = (".svg", ".png", ".jpg", ".jpeg", ".webp")
_ICON_INDEX = None
_ICON_INDEX_TS = 0.0
_ICON_INDEX_LOCK = threading.Lock()
# A7: отдельный замок на построение индекса. Сам обход дерева иконок идёт без
# общего замка, поэтому запросы не сериализуются на каждом файле, а повторный
# обход не запускается, пока первый ещё не закончил.
_ICON_BUILD_LOCK = threading.Lock()


def _icon_rank(path):
    low = path.replace("\\", "/").lower()
    rank = 0
    if "/scalable/" in low:
        rank -= 1000
    for size in (512, 256, 192, 128, 96, 64, 48, 32, 24, 22, 16):
        if "/%dx%d/" % (size, size) in low:
            rank -= size
            break
    if "/apps/" in low:
        rank -= 40
    if low.endswith("-symbolic.svg") or "/symbolic/" in low:
        rank += 120
    return rank


def _build_icon_index():
    found = {}
    for root in _ICON_ROOTS:
        if not os.path.isdir(root):
            continue
        for dirpath, _dirs, files in os.walk(root):
            for filename in files:
                lower = filename.lower()
                if not lower.endswith(_ICON_EXTS):
                    continue
                stem = lower.rsplit(".", 1)[0]
                full = os.path.join(dirpath, filename)
                old = found.get(stem)
                if old is None or _icon_rank(full) < _icon_rank(old):
                    found[stem] = full
    return found


def _icon_index():
    global _ICON_INDEX, _ICON_INDEX_TS
    now = time.time()
    if _ICON_INDEX is not None and now - _ICON_INDEX_TS < 600:
        return _ICON_INDEX
    with _ICON_BUILD_LOCK:
        now = time.time()
        # Пока ждали замок, индекс мог построить другой поток.
        if _ICON_INDEX is not None and now - _ICON_INDEX_TS < 600:
            return _ICON_INDEX
        built = _build_icon_index()
        with _ICON_INDEX_LOCK:
            _ICON_INDEX = built
            _ICON_INDEX_TS = time.time()
        return built


_THEME_ICON_CACHE = {}


def clear_theme_icon_cache():
    _THEME_ICON_CACHE.clear()


def resolve_theme_icon(name):
    """Иконка папки/файла только из выбранного пакета иконок.

    Нужна для рабочего стола: если пользователь поставил пак, у которого есть
    folder.svg, text-x-generic.svg и т.п., они имеют приоритет. Если нужного
    имени в паке нет — возвращаем None, и страница оставляет встроенный SVG,
    а не подставляет случайную иконку из другой темы.
    """
    if not name:
        return None
    try:
        appearance = load_config().get("appearance") or {}
        theme = str(appearance.get("icon_theme") or "").strip()
        enabled = appearance.get("icon_pack_files") is not False
    except Exception:
        theme, enabled = "", True
    if not theme or not enabled:
        return None
    raw = str(name).strip()
    base = os.path.basename(raw).lower()
    for ext in _ICON_EXTS:
        if base.endswith(ext):
            base = base[:-len(ext)]
            break
    if not base:
        return None
    key = (theme, base)
    if key in _THEME_ICON_CACHE:
        return _THEME_ICON_CACHE[key]
    best = None
    best_rank = None
    for root in _ICON_ROOTS:
        theme_dir = os.path.join(root, theme)
        if not os.path.isdir(theme_dir):
            continue
        for dirpath, _dirs, files in os.walk(theme_dir):
            for filename in files:
                lower = filename.lower()
                if not lower.endswith(_ICON_EXTS):
                    continue
                stem = lower.rsplit(".", 1)[0]
                if stem not in (base, base + "-symbolic"):
                    continue
                full = os.path.join(dirpath, filename)
                rank = _icon_rank(full)
                if best is None or best_rank is None or rank < best_rank:
                    best, best_rank = full, rank
    _THEME_ICON_CACHE[key] = best
    return best


def resolve_icon(name):
    """Найти файл иконки по имени из .desktop.

    Имена вида ``org.sculptforge.SculptForge`` или
    ``ai.storyteller.artcraft-launcher`` нельзя резать по точке: раньше
    os.path.splitext оставлял только «ai»/«org». Здесь снимается только
    известное расширение, а поиск идёт рекурсивно по всем темам и
    подкаталогам, включая symbolic-варианты и pixmaps.
    """
    if not name:
        return None
    raw = str(name).strip()
    if not raw:
        return None
    for candidate in (raw, raw + ".svg", raw + ".png",
                      raw + ".jpg", raw + ".jpeg"):
        if os.path.isabs(candidate) and os.path.isfile(candidate):
            return candidate
    base = os.path.basename(raw).lower()
    for ext in _ICON_EXTS:
        if base.endswith(ext):
            base = base[:-len(ext)]
            break
    if not base:
        return None
    index = _icon_index()
    variants = [base]
    if not base.endswith("-symbolic"):
        variants.append(base + "-symbolic")
    else:
        variants.append(base[:-9])
    # Иногда в .desktop указан путь/имя с точкой, а файл лежит без неё.
    variants.append(base.replace(".", "-"))
    for stem in variants:
        path = index.get(stem)
        if path:
            return path
    return None


def letter_icon(name):
    letter = (name.strip() or "?")[0].upper()
    safe = letter.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    hue = int(hashlib.md5(name.encode("utf-8")).hexdigest()[:4], 16) % 360
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
        f'<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">'
        f'<stop offset="0" stop-color="hsl({hue} 70% 58%)"/>'
        f'<stop offset="1" stop-color="hsl({(hue + 40) % 360} 70% 42%)"/>'
        "</linearGradient></defs>"
        '<rect width="64" height="64" rx="14" fill="url(#g)"/>'
        '<text x="32" y="41" font-family="Inter, sans-serif" font-size="30" font-weight="700" '
        f'text-anchor="middle" fill="#fff">{safe}</text></svg>'
    )


# Общие точки запуска: у всех окон оболочки Exec начинается с `infinity-open`,
# а app_id в Domicile общий. Такие команды не участвуют в сопоставлении
# окон с приложениями, иначе док запускал бы чужое приложение.
_GENERIC_COMMANDS = {"infinity-open", "python", "python3", "python3.12",
                     "sh", "bash", "env", "flatpak", "gio", "xdg-open"}

_CLIENTS_CACHE_TS = 0.0
_WS_CACHE_TS = 0.0


def list_clients():
    return []


def clients_payload():
    return {"clients": [], "active": "", "workspace": 1, "minimized": 0}


def active_workspace_id():
    return 1


def active_address():
    return ""


def minimized_count():
    return 0


def list_workspaces():
    return {"active": 1, "workspaces": []}


def window_action(app, action):
    return False


def client_action(address, action):
    return False


def activate_client(address):
    return False


def minimize_client(address):
    return False


def focus_workspace(number):
    return False


def window_shot(address, force=False):
    return None


def workspace_shot(wid, force=False, monitor=""):
    return None


def find_client(class_name):
    return None


def find_client_by_title(text):
    return []


def ensure_dirs():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    CONFIG_DIR.mkdir(parents=True, exist_ok=True)


def _read(path, default=""):
    try:
        with open(path, "r", encoding="utf-8", errors="replace") as fh:
            return fh.read()
    except OSError:
        return default


def system_info():
    mem = {}
    for line in _read("/proc/meminfo").splitlines():
        key, _, rest = line.partition(":")
        if key in ("MemTotal", "MemAvailable", "MemFree", "SwapTotal", "SwapFree"):
            try:
                mem[key] = int(rest.strip().split()[0]) * 1024
            except (ValueError, IndexError):
                mem[key] = 0
    total = mem.get("MemTotal", 0)
    available = mem.get("MemAvailable", mem.get("MemFree", 0))
    cpu = ""
    for line in _read("/proc/cpuinfo").splitlines():
        if line.lower().startswith("model name"):
            cpu = line.split(":", 1)[1].strip()
            break
    try:
        load = os.getloadavg()
    except (OSError, AttributeError):
        load = (0.0, 0.0, 0.0)
    try:
        uptime = float(_read("/proc/uptime").split()[0])
    except (ValueError, IndexError):
        uptime = 0.0
    try:
        disk = shutil.disk_usage("/")
        disk_info = {"total": disk.total, "used": disk.used, "free": disk.free}
    except OSError:
        disk_info = {"total": 0, "used": 0, "free": 0}
    name = ""
    for line in _read("/etc/os-release").splitlines():
        if line.startswith("PRETTY_NAME="):
            name = line.split("=", 1)[1].strip().strip('"')
            break
    return {
        "hostname": platform.node(),
        "kernel": platform.release(),
        "arch": platform.machine(),
        "os": name or "Infinity OS",
        "cpu": cpu,
        "cpus": os.cpu_count() or 1,
        "load": list(load),
        "uptime": uptime,
        "memory": {
            "total": total,
            "available": available,
            "used": max(0, total - available),
            "swap_total": mem.get("SwapTotal", 0),
            "swap_free": mem.get("SwapFree", 0),
        },
        "disk": disk_info,
    }


WALLPAPER_MODES = {
    "fill": "Заполнить экран",
    "fit": "Вписать целиком",
    "stretch": "Растянуть",
    "center": "По центру",
    "repeat": "Мозаикой",
    "repeat-x": "Мозаикой по горизонтали",
    "repeat-y": "Мозаикой по вертикали",
}
WALLPAPER_IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".avif", ".bmp", ".gif"}
WALLPAPER_VIDEO_EXTS = {".mp4", ".m4v", ".webm", ".mkv", ".mov", ".ogv"}
WALLPAPER_HTML_EXTS = {".html", ".htm"}
WALLPAPER_TRANSITIONS = ("fade", "slide", "zoom", "dissolve")


def wallpaper_kind(path):
    ext = os.path.splitext(str(path or ""))[1].lower()
    if ext in WALLPAPER_VIDEO_EXTS:
        return "video"
    if ext in WALLPAPER_HTML_EXTS:
        return "html"
    return "image"


def wallpaper_mode_value(mode):
    mode = str(mode or "").strip()
    return mode if mode in WALLPAPER_MODES else "fill"


def wallpaper_mode_list():
    return [{"id": key, "label": value} for key, value in WALLPAPER_MODES.items()]


def _wallpaper_files(root, depth=2):
    found = []
    root = str(root or "").strip()
    if not root:
        return found
    root = os.path.abspath(os.path.expanduser(root))
    if not os.path.isdir(root):
        return found
    for current, dirs, files in os.walk(root):
        dirs[:] = [d for d in dirs if not d.startswith(".")]
        if current[len(root):].count(os.sep) >= depth:
            dirs[:] = []
        for name in sorted(files):
            ext = os.path.splitext(name)[1].lower()
            if ext in WALLPAPER_IMAGE_EXTS:
                kind = "image"
            elif ext in WALLPAPER_VIDEO_EXTS:
                kind = "video"
            elif ext in WALLPAPER_HTML_EXTS:
                kind = "html"
            else:
                continue
            display = os.path.splitext(name)[0].replace("_", " ").replace("-", " ").strip()
            if display:
                display = display[:1].upper() + display[1:]
            found.append({
                "path": os.path.join(current, name),
                "name": display or name,
                "dir": os.path.basename(current),
                "kind": kind,
            })
    return found


def _image_files(root, depth=2):
    found = []
    root = os.path.expanduser(root)
    if not os.path.isdir(root):
        return found
    for current, dirs, files in os.walk(root):
        dirs[:] = [d for d in dirs if not d.startswith(".")]
        if current[len(root):].count(os.sep) >= depth:
            dirs[:] = []
        for name in sorted(files):
            if os.path.splitext(name)[1].lower() in (".png", ".jpg", ".jpeg", ".webp"):
                path = os.path.join(current, name)
                found.append({"path": path, "name": name, "dir": os.path.basename(current)})
    return found


def wallpapers():
    roots = [
        "/usr/share/backgrounds/infinityos",
        os.path.expanduser("~/Pictures/Wallpapers"),
        os.path.expanduser("~/Wallpapers"),
        os.path.expanduser("~/Pictures"),
    ]
    # Папка, выбранная в мини-приложении «Обои». Добавляем её первой,
    # чтобы пользовательские изображения были в начале списка.
    try:
        app = load_config().get("appearance") or {}
        custom = str(app.get("wallpaper_folder") or "").strip()
        if custom:
            roots.insert(0, os.path.expanduser(custom))
    except Exception:
        pass
    items, seen = [], set()
    for root in roots:
        for item in _wallpaper_files(root):
            if item["path"] in seen:
                continue
            seen.add(item["path"])
            item["url"] = "/api/wallpaper/file?path=" + url_quote(item["path"])
            items.append(item)
    return items


def slideshow_items():
    """Картинки для слайд-шоу: папка из настроек или все обои."""
    cfg = load_config()
    app = cfg.get("appearance") if isinstance(cfg.get("appearance"), dict) else {}
    show = app.get("slideshow") if isinstance(app.get("slideshow"), dict) else {}
    folder = str(show.get("folder") or "").strip()
    if not folder:
        folder = str(app.get("wallpaper_folder") or "").strip()
    items = []
    if folder:
        items = [x for x in _wallpaper_files(folder, depth=2)
                 if x["kind"] == "image"]
    if not items:
        items = [x for x in wallpapers() if x["kind"] == "image"]
    for item in items:
        item["url"] = "/api/wallpaper/file?path=" + url_quote(item["path"])
    return items[:500]


def wallpaper_status():
    cfg = load_config()
    app = cfg.get("appearance") if isinstance(cfg.get("appearance"), dict) else {}
    home = cfg.get("home") if isinstance(cfg.get("home"), dict) else {}
    show = app.get("slideshow") if isinstance(app.get("slideshow"), dict) else {}
    current = str(home.get("desktop_wallpaper") or app.get("wallpaper") or "")
    transition = str(show.get("transition") or "fade")
    if transition not in WALLPAPER_TRANSITIONS:
        transition = "fade"
    try:
        interval = int(show.get("interval") or 300)
    except (TypeError, ValueError):
        interval = 300
    try:
        transition_ms = int(show.get("transition_ms") or 900)
    except (TypeError, ValueError):
        transition_ms = 900
    return {
        "items": wallpapers(),
        "current": current,
        "mode": wallpaper_mode_value(app.get("wallpaper_mode")),
        "kind": wallpaper_kind(current),
        "modes": wallpaper_mode_list(),
        "slideshow": {
            "enabled": bool(show.get("enabled")),
            "folder": str(show.get("folder") or ""),
            "interval": max(5, min(86400, interval)),
            "transition": transition,
            "transition_ms": max(0, min(5000, transition_ms)),
            "shuffle": bool(show.get("shuffle")),
        },
        "slideshow_items": slideshow_items(),
    }


def ui_reference():
    """Все id/class HTML-страниц оболочки — для ручной кастомизации."""
    pages = []
    base = Path(SHELL_DIR)
    files = []
    if base.is_dir():
        files.extend(sorted(base.glob("*.html")))
        apps = base / "apps"
        if apps.is_dir():
            files.extend(sorted(apps.glob("*.html")))
    for path in files:
        try:
            text = path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        match = re.search(r"<title[^>]*>(.*?)</title>", text, re.I | re.S)
        title = ""
        if match:
            title = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", match.group(1))).strip()
        ids = sorted({value for value in re.findall(
            r'(?:\s|^)id=["\']([^"\']+)["\']', text) if value})
        classes = set()
        for attr in re.findall(r'(?:\s|^)class=["\']([^"\']+)["\']', text):
            for token in attr.split():
                if token and not re.search(r"[<>{}$]", token):
                    classes.add(token)
        rel = path.name if path.parent == base else "apps/" + path.name
        pages.append({
            "file": rel,
            "title": title or rel,
            "ids": ids,
            "classes": sorted(classes),
        })
    return {"pages": pages}


def set_wallpaper(path, mode=None):
    path = os.path.abspath(os.path.expanduser(str(path or "")))
    if not path or not os.path.isfile(path):
        raise FileNotFoundError(path)
    kind = wallpaper_kind(path)
    appearance = {"wallpaper": path, "wallpaper_kind": kind}
    if mode is not None:
        appearance["wallpaper_mode"] = wallpaper_mode_value(mode)
    if kind != "image":
        cfg = load_config()
        show = dict((cfg.get("appearance") or {}).get("slideshow") or {})
        show["enabled"] = False
        appearance["slideshow"] = show
    save_config({"appearance": appearance,
                 "home": {"desktop_wallpaper": path}})
    return kind
