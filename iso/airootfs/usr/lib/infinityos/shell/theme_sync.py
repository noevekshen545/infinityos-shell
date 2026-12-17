"""Сквозное темизирование GTK/Qt/X11 (H3–H7).

Пишет gsettings, GTK settings.ini (через system._write_gtk_settings),
kdeglobals, qt6ct/qt5ct, xsettingsd и environment.d. Все файлы аддитивные:
чужие ключи сохраняются, значения обновляются точечно. Вызывается из
system.sync_theme() в главном потоке/по событию темы.
"""
from __future__ import annotations

import configparser
import json
import os
from pathlib import Path

from . import core
from .theme_palettes import PALETTES, is_light

HOME = Path(os.path.expanduser("~"))
CONFIG = HOME / ".config"
CACHE = HOME / ".cache"
QT6 = CONFIG / "qt6ct"
QT6_COLORS = QT6 / "colors"
KDE = CONFIG / "kdeglobals"
XSETTINGS = CONFIG / "xsettingsd" / "xsettingsd.conf"
ENVD = CONFIG / "environment.d" / "90-infinityos.conf"
FONTCONF = CONFIG / "fontconfig" / "conf.d" / "60-infinityos.conf"
_LAST_SIG = None


def _rgb(value, default="#000000"):
    text = str(value or default).strip().lstrip("#")
    if len(text) == 3:
        text = "".join(ch * 2 for ch in text)
    if len(text) != 6:
        return (0, 0, 0)
    try:
        return tuple(int(text[i:i + 2], 16) for i in (0, 2, 4))
    except ValueError:
        return (0, 0, 0)


def _hex(value, default="#000000"):
    return "#%02x%02x%02x" % _rgb(value, default)


def _look(cfg):
    return cfg.get("appearance") if isinstance(cfg.get("appearance"), dict) else {}


def _write(path, text):
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(path.suffix + ".tmp")
        tmp.write_text(text, encoding="utf-8", newline="\n")
        os.replace(tmp, path)
        try:
            os.chmod(path, 0o600)
        except OSError:
            pass
    except OSError:
        pass


def _merge_ini(path, sections, values):
    parser = configparser.ConfigParser(interpolation=None, strict=False)
    parser.optionxform = str
    try:
        if path.is_file():
            parser.read(path, encoding="utf-8")
    except (OSError, configparser.Error):
        parser = configparser.ConfigParser(interpolation=None, strict=False)
        parser.optionxform = str
    for section in sections:
        if not parser.has_section(section):
            parser.add_section(section)
        for key, value in values.get(section, {}).items():
            parser.set(section, key, str(value))
    buf = []
    for section in parser.sections():
        if not buf:
            # configparser не пишет D-Bus-подобный заголовок; KDE читает.
            pass
        buf.append("[%s]" % section)
        for key, value in parser.items(section):
            buf.append("%s=%s" % (key, value))
        buf.append("")
    _write(path, "\n".join(buf))


def _gsettings(key, value):
    try:
        import subprocess
        subprocess.run(["gsettings", "set", "org.gnome.desktop.interface",
                        key, str(value)], stdout=subprocess.DEVNULL,
                       stderr=subprocess.DEVNULL, timeout=4,
                       check=False)
    except (OSError, subprocess.SubprocessError):
        pass


def engine_cursor_name(name):
    """The cursor theme the Domicile engine must load.

    Domicile's DRM cursor factory uses XCursor hotspots in image pixels,
    like ordinary XCursor clients, so the engine and apps share the base
    theme.  Older configs may still carry a -Domicile alias; fold it back.
    """
    value = str(name or "").strip()
    if value.startswith("InfinityOS") and value.endswith("-Domicile"):
        return value[:-len("-Domicile")]
    return value


def save_domicile_theme(theme, accent, a11y, icon, cursor, cursor_size, font):
    """Publish the same look to Domicile's settings portal.

    GTK/Qt read their own files; browser windows, Chromium clients and the
    Domicile portal read `theme` in the compositor config.  Merge instead of
    replacing so cursor-hide, force-dark and future keys survive.
    """
    try:
        dest = HOME / ".config" / "infinityos" / "domicile" / "config.json"
        source = dest if dest.is_file() else Path("/etc/infinityos/domicile.json")
        data = {}
        if source.is_file():
            data = json.loads(source.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            data = {}
        current = data.get("theme")
        if not isinstance(current, dict):
            current = {}
        current.update({
            "mode": "light" if is_light(theme) else "dark",
            "accent_color": accent,
            "contrast": "high" if bool(a11y.get("high_contrast")) else "normal",
            "reduced_motion": bool(a11y.get("reduce_motion")),
            "icon_theme": icon,
            "cursor_theme": engine_cursor_name(cursor),
            "cursor_size": max(1, int(cursor_size)),
            "font_name": "%s 11" % font,
        })
        data["theme"] = current
        dest.parent.mkdir(parents=True, exist_ok=True)
        tmp = dest.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n",
                       encoding="utf-8")
        os.replace(tmp, dest)
    except (OSError, ValueError, TypeError):
        # A read-only or malformed config must not stop the GTK/Qt sync.
        pass


def apply(theme=None, force=False):
    global _LAST_SIG
    cfg = core.load_config()
    look = _look(cfg)
    # `theme` in domicile.json is an object ({"mode": "dark", ...}); older
    # shell configs used a string. Unwrap it instead of stringifying the dict,
    # which used to select the light palette for every dark session.
    raw_theme = theme or cfg.get("theme") or "light"
    if isinstance(raw_theme, dict):
        raw_theme = raw_theme.get("mode") or "light"
    theme = str(raw_theme)
    if theme not in PALETTES:
        theme = "light"
    pal = PALETTES.get(theme) or PALETTES.get("light") or {}
    dark = not is_light(theme)
    accent = _hex(look.get("accent") or pal.get("accent"))
    bg = _hex(pal.get("bg2"))
    bg2 = _hex(pal.get("bg3"))
    text = _hex(pal.get("text"))
    text2 = _hex(pal.get("text2") or pal.get("text"))
    border = _hex(pal.get("border") or pal.get("bg4"))
    font = str(look.get("font_family") or "Inter")
    try:
        text_scale = max(0.8, min(2.0, float(look.get("text_scale", 1.0))))
    except (TypeError, ValueError):
        text_scale = 1.0
    try:
        cursor_size = max(12, min(96, int(look.get("cursor_size", 24))))
    except (TypeError, ValueError):
        cursor_size = 24
    icon = str(look.get("icon_theme") or cfg.get("icon_theme") or "Adwaita")
    cursor = str(look.get("cursor_theme") or cfg.get("cursor_theme") or "InfinityOS")
    engine = str(look.get("qt_theme_engine") or "qt6ct")
    if engine not in ("qt6ct", "qt5ct", "kvantum", "kde"):
        engine = "qt6ct"
    signature = (theme, accent, bg, bg2, text, text2, border, font,
                 text_scale, cursor_size, icon, cursor, engine)
    if not force and signature == _LAST_SIG:
        return {"ok": True, "cached": True, "theme": theme}
    _LAST_SIG = signature

    # H3: GTK/GNOME, включая libadwaita/GTK4.
    _gsettings("color-scheme", "prefer-dark" if dark else "default")
    _gsettings("gtk-theme", "Adwaita-dark" if dark else "Adwaita")
    _gsettings("icon-theme", icon)
    _gsettings("cursor-theme", cursor)
    _gsettings("cursor-size", cursor_size)
    _gsettings("font-name", "%s 11" % font)
    _gsettings("text-scaling-factor", ("%.2f" % text_scale).rstrip("0").rstrip("."))

    # H4: KDE/Qt.
    r, g, b = _rgb(accent)
    _merge_ini(KDE, ["Colors:Window", "Colors:View", "Colors:Button",
                     "Colors:Selection", "Colors:Tooltip", "General", "Icons"], {
        "Colors:Window": {"BackgroundNormal": "%d,%d,%d" % _rgb(bg),
                          "ForegroundNormal": "%d,%d,%d" % _rgb(text),
                          "BackgroundInactive": "%d,%d,%d" % _rgb(bg2),
                          "ForegroundInactive": "%d,%d,%d" % _rgb(text2),
                          "DecorationFocus": "%d,%d,%d" % (r, g, b)},
        "Colors:View": {"BackgroundNormal": "%d,%d,%d" % _rgb(bg2),
                        "ForegroundNormal": "%d,%d,%d" % _rgb(text)},
        "Colors:Button": {"BackgroundNormal": "%d,%d,%d" % _rgb(bg2),
                          "ForegroundNormal": "%d,%d,%d" % _rgb(text)},
        "Colors:Selection": {"BackgroundNormal": "%d,%d,%d" % (r, g, b),
                             "ForegroundNormal": "255,255,255"},
        "Colors:Tooltip": {"BackgroundNormal": "%d,%d,%d" % _rgb(bg2),
                           "ForegroundNormal": "%d,%d,%d" % _rgb(text)},
        "General": {"ColorScheme": "InfinityOS", "accentColor": accent},
        "Icons": {"Theme": icon},
    })
    scheme = [
        "[ColorScheme]",
        "Name=InfinityOS",
        "Colors:Window=%s" % accent,
        "Colors:View=%s" % bg2,
        "Colors:Button=%s" % bg2,
        "Colors:Selection=%s" % accent,
        "Colors:Tooltip=%s" % bg2,
        "Colors:Complementary=%s" % bg,
        "",
    ]
    _write(QT6_COLORS / "infinityos.conf", "\n".join(scheme))
    _merge_ini(QT6 / "qt6ct.conf", ["Appearance", "Interface"], {
        "Appearance": {
            "style": "Fusion",
            "custom_palette": "true",
            "color_scheme_path": str(QT6_COLORS / "infinityos.conf"),
            "icon_theme": icon,
        },
        "Interface": {"font": "%s,11,-1,5,50,0,0,0,0,0" % font},
    })
    # qt5ct оставлен для старых приложений; путь тот же по смыслу.
    _write(CONFIG / "qt5ct" / "qt5ct.conf",
           "[Appearance]\nstyle=Fusion\ncustom_palette=true\n"
           "color_scheme_path=%s\n" % (QT6_COLORS / "infinityos.conf"))

    # H5: XSETTINGS для X11 (xeyes/xfontsel/старые GTK).
    _write(XSETTINGS, "\n".join([
        "Net/ThemeName \"%s\"" % ("Adwaita-dark" if dark else "Adwaita"),
        "Net/IconThemeName \"%s\"" % icon,
        "Gtk/CursorThemeName \"%s\"" % cursor,
        "Gtk/CursorThemeSize %d" % cursor_size,
        "Gtk/FontName \"%s 11\"" % font,
        "Gtk/ApplicationPreferDarkTheme %s" % ("true" if dark else "false"),
        "Xft/Antialias 1",
        "Xft/DPI %d" % int(96 * text_scale),
        "",
    ]))
    try:
        import subprocess
        subprocess.run(["pkill", "-HUP", "-x", "xsettingsd"],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                       timeout=2, check=False)
    except (OSError, subprocess.SubprocessError):
        pass

    # H7: окружение для systemd/dbus-activated приложений.
    _write(ENVD, "\n".join([
        "XCURSOR_THEME=%s" % cursor,
        "XCURSOR_SIZE=%d" % cursor_size,
        "QT_QPA_PLATFORMTHEME=%s" % ("qt6ct" if engine in ("qt6ct", "qt5ct") else engine),
        "QT_STYLE_OVERRIDE=Fusion",
        "GTK_THEME=%s" % ("Adwaita-dark" if dark else "Adwaita"),
        "XDG_CURRENT_DESKTOP=InfinityOS:domicile",
        "",
    ]))

    # H7: fontconfig — только дефолтный family, без перезаписи чужих правил.
    _write(FONTCONF, "\n".join([
        '<?xml version="1.0"?>',
        '<!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd">',
        "<fontconfig>",
        "  <match target=\"pattern\">",
        "    <test qual=\"first\" name=\"family\"><string>sans-serif</string></test>",
        "    <edit name=\"family\" mode=\"prepend\" binding=\"same\">",
        "      <string>%s</string>" % font,
        "    </edit>",
        "  </match>",
        "</fontconfig>",
        "",
    ]))
    # H7: Domicile's own portal.  Keep it in step with GTK/Qt so Chromium and
    # native clients see the same mode, accent and fonts.
    a11y = cfg.get("a11y") if isinstance(cfg.get("a11y"), dict) else {}
    save_domicile_theme(theme, accent, a11y, icon, cursor, cursor_size, font)
    return {"ok": True, "theme": theme, "dark": dark, "accent": accent,
            "font": font, "text_scale": text_scale, "qt_engine": engine}
