"""XDG autostart editor с валидацией .desktop (J12).

Читает /etc/xdg/autostart и ~/.config/autostart, не выполняет Exec;
переключение пишет пользовательский override (X-GNOME-Autostart-enabled).
"""
from __future__ import annotations

import configparser
import os
import re
from pathlib import Path

HOME = Path(os.path.expanduser("~"))
SYSTEM = Path("/etc/xdg/autostart")
USER = HOME / ".config" / "autostart"
_UNSAFE = re.compile(r"[;&|`$<>]|\$\(")


def _parse(path):
    parser = configparser.ConfigParser(interpolation=None, strict=False)
    parser.optionxform = str
    try:
        parser.read(path, encoding="utf-8")
    except (OSError, configparser.Error):
        return None
    if not parser.has_section("Desktop Entry"):
        return None
    return parser


def _value(parser, key, default=""):
    try:
        return parser.get("Desktop Entry", key, fallback=default)
    except configparser.Error:
        return default


def _show(parser, desktop="InfinityOS"):
    only = _value(parser, "OnlyShowIn")
    notin = _value(parser, "NotShowIn")
    if only and desktop not in [x.strip() for x in only.split(";") if x.strip()]:
        return False
    if notin and desktop in [x.strip() for x in notin.split(";") if x.strip()]:
        return False
    return True


def list_entries():
    entries = {}
    for root in (SYSTEM, USER):
        if not root.is_dir():
            continue
        for path in sorted(root.glob("*.desktop")):
            parser = _parse(path)
            if parser is None:
                continue
            name = path.name
            exec_line = _value(parser, "Exec")
            enabled = _value(parser, "X-GNOME-Autostart-enabled", "true").lower() != "false"
            hidden = _value(parser, "Hidden", "false").lower() == "true"
            item = entries.get(name) or {"name": name, "system": str(path)}
            item.update({
                "title": _value(parser, "Name", name),
                "exec": exec_line,
                "enabled": enabled and not hidden,
                "hidden": hidden,
                "show": _show(parser),
                "user_override": root == USER,
                "valid": bool(exec_line) and not _UNSAFE.search(exec_line),
            })
            entries[name] = item
    return {"ok": True, "items": sorted(entries.values(), key=lambda x: x["title"].lower())}


def set_enabled(name, enabled):
    name = os.path.basename(str(name or ""))
    if not name.endswith(".desktop"):
        return {"ok": False, "error": "неверное имя .desktop"}
    source = None
    for root in (USER, SYSTEM):
        path = root / name
        if path.is_file():
            source = path
            break
    if source is None:
        return {"ok": False, "error": "autostart-файл не найден"}
    parser = _parse(source)
    if parser is None:
        return {"ok": False, "error": "некорректный .desktop"}
    exec_line = _value(parser, "Exec")
    if exec_line and _UNSAFE.search(exec_line):
        return {"ok": False, "error": "Exec содержит недопустимые shell-символы"}
    USER.mkdir(parents=True, exist_ok=True)
    target = USER / name
    if not parser.has_section("Desktop Entry"):
        parser.add_section("Desktop Entry")
    parser.set("Desktop Entry", "X-GNOME-Autostart-enabled",
               "true" if enabled else "false")
    if enabled:
        parser.remove_option("Desktop Entry", "Hidden")
    buf = ["[Desktop Entry]"]
    for key, value in parser.items("Desktop Entry"):
        buf.append("%s=%s" % (key, value))
    try:
        tmp = target.with_suffix(".tmp")
        tmp.write_text("\n".join(buf) + "\n", encoding="utf-8")
        os.chmod(tmp, 0o600)
        tmp.replace(target)
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": True, "name": name, "enabled": bool(enabled)}
