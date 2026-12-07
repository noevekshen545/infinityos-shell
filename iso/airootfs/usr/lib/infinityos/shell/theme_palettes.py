#!/usr/bin/env python3
"""Палитры тем Infinity OS — общий источник для оболочки.

Модуль не рисует ничего сам: он хранит цвета 9 тем (канон — `THEME_VARS`
в `static/js/theme.js`) и отвечает на вопрос «тема светлая или тёмная».

Раньше палитры жили в `falkon_theme.py`, потому что оттуда же генерировался
QSS для Falkon. Браузер Falkon из образа убран (заменён на Zen, который
читает системную тему GTK сам), а палитры нужны `ui.py` и `system.py` для
заголовков окон, hyprbars, GTK-настроек и акцента. Поэтому палитры вынесены
в отдельный модуль без какой-либо привязки к браузеру.
"""

# Палитры повторяют assets/theme.css (id -> цвета).
PALETTES = {
    "dark": {
        "bg": "#0f1419", "bg2": "#151b23", "bg3": "#1c242f", "bg4": "#232d3a",
        "text": "#e4e8ef", "text2": "#a0aec0", "text3": "#6b7280",
        "accent": "#6366f1", "accent2": "#4f46e5", "link": "#818cf8",
        "red": "#ef4444", "border": (255, 255, 255),
    },
    "light": {
        "bg": "#fafbfc", "bg2": "#ffffff", "bg3": "#f3f4f6", "bg4": "#e5e7eb",
        "text": "#111827", "text2": "#333333", "text3": "#333333",
        "accent": "#4f46e5", "accent2": "#4338ca", "link": "#4338ca",
        "red": "#dc2626", "border": (0, 0, 0),
    },
    "midnight": {
        # W2: единая нейтральная палитра с assets/theme.css и theme.js.
        "bg": "#08090f", "bg2": "#0e1018", "bg3": "#141824", "bg4": "#1c2130",
        "text": "#dfe3f0", "text2": "#9aa3bf", "text3": "#767e97",
        "accent": "#7c8cff", "accent2": "#5b6bdd", "link": "#a8b4ff",
        "red": "#e06a8a", "border": (140, 160, 255),
    },
    "ocean": {
        "bg": "#0a1628", "bg2": "#102038", "bg3": "#182840", "bg4": "#203050",
        "text": "#c8dcf0", "text2": "#8aa8c8", "text3": "#5a7898",
        "accent": "#4aa3df", "accent2": "#2a83bf", "link": "#7cc0ee",
        "red": "#e06a6a", "border": (100, 180, 255),
    },
    "forest": {
        "bg": "#0f1a14", "bg2": "#16241c", "bg3": "#1e3028", "bg4": "#263c32",
        "text": "#c8e0d0", "text2": "#88b098", "text3": "#588068",
        "accent": "#4aa878", "accent2": "#2a8858", "link": "#7cc89c",
        "red": "#e06a6a", "border": (80, 200, 120),
    },
    "rose": {
        # W2: «Роза» — светлая тема (как в theme.js/theme.css).
        "bg": "#fdf2f5", "bg2": "#fff7f9", "bg3": "#f8e6ec", "bg4": "#efd3dd",
        "text": "#3a1f2b", "text2": "#6b4353", "text3": "#8c6774",
        "accent": "#d6397a", "accent2": "#b02463", "link": "#b02463",
        "red": "#c81e5b", "border": (150, 60, 90),
    },
    "warm": {
        "bg": "#1a1410", "bg2": "#2a1f18", "bg3": "#3a2f28", "bg4": "#4a3f38",
        "text": "#e8d8c8", "text2": "#a89888", "text3": "#7a6a5a",
        "accent": "#d4a574", "accent2": "#b08554", "link": "#e0b98f",
        "red": "#e0705a", "border": (212, 165, 116),
    },
    "sepia": {
        "bg": "#f4ecd8", "bg2": "#efe6d1", "bg3": "#e8dcc7", "bg4": "#ddd0bb",
        "text": "#5b4636", "text2": "#7d6b5d", "text3": "#a08b78",
        "accent": "#8b6914", "accent2": "#6b5010", "link": "#6b5010",
        "red": "#b85c1f", "border": (91, 70, 54),
    },
    "paper": {
        "bg": "#fdfcf8", "bg2": "#faf7f0", "bg3": "#f0ebe0", "bg4": "#e0d9c8",
        "text": "#2c2418", "text2": "#5a4a38", "text3": "#8a7a68",
        "accent": "#a0522d", "accent2": "#803818", "link": "#803818",
        "red": "#b04a30", "border": (80, 60, 40),
    },
}

DEFAULT_THEME = "light"


def hex_to_rgb(value):
    value = str(value or "").strip().lstrip("#")
    if len(value) != 6:
        return None
    try:
        return tuple(int(value[i:i + 2], 16) for i in (0, 2, 4))
    except ValueError:
        return None


def rgb_to_hex(rgb):
    return "#" + "".join("%02x" % max(0, min(255, int(round(c)))) for c in rgb)


def mix(a, b, amount):
    ra, rb = hex_to_rgb(a), hex_to_rgb(b)
    if not ra or not rb:
        return a
    return rgb_to_hex(tuple(ra[i] + (rb[i] - ra[i]) * amount for i in range(3)))


def luma(hex_color):
    rgb = hex_to_rgb(hex_color) or (0, 0, 0)
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]


def palette(theme):
    """Палитра темы; неизвестная тема — «Полночь»."""
    return PALETTES.get(str(theme or "").strip()) or PALETTES[DEFAULT_THEME]


def is_light(theme):
    """Светлая ли тема — по яркости фона, а не по списку id.

    Так «Роза» и любая будущая светлая палитра автоматически получают
    светлые заголовки/GTK-настройки, без правки нескольких списков.
    """
    pal = palette(theme)
    return luma(pal.get("bg2") or pal["bg"]) >= 140
