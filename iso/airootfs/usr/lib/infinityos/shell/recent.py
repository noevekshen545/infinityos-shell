"""Recent files по XDG recently-used.xbel (J3)."""
from __future__ import annotations

import os
import xml.etree.ElementTree as ET
from pathlib import Path

from . import core

XBEL = Path(os.path.expanduser("~/.local/share/recently-used.xbel"))
NS = {"x": "http://www.freedesktop.org/standards/desktop-bookmark-1.0"}


def list_recent(limit=50):
    try:
        limit = max(1, min(200, int(limit)))
    except (TypeError, ValueError):
        limit = 50
    try:
        root = ET.parse(XBEL).getroot()
    except (OSError, ET.ParseError):
        return {"ok": True, "items": [], "path": str(XBEL)}
    items = []
    for node in root.findall("x:bookmark", NS):
        href = node.get("href") or ""
        if href.startswith("file://"):
            path = href[7:]
        else:
            path = href
        meta = {}
        for info in node.findall("x:info", NS):
            meta[(info.get("name") or "").split(":")[-1]] = (info.text or "").strip()
        title = meta.get("title") or os.path.basename(path) or path
        items.append({
            "title": title,
            "path": path,
            "mime": meta.get("mime_type") or "",
            "modified": node.get("modified") or meta.get("modified") or "",
            "exists": bool(path and os.path.exists(path)),
        })
    items.sort(key=lambda item: item["modified"], reverse=True)
    return {"ok": True, "items": items[:limit], "path": str(XBEL)}


def clear_missing():
    """Убирает из xbel записи, которых больше нет на диске."""
    try:
        tree = ET.parse(XBEL)
        root = tree.getroot()
    except (OSError, ET.ParseError):
        return {"ok": False, "error": "recently-used.xbel не найден"}
    removed = 0
    for node in list(root.findall("x:bookmark", NS)):
        href = node.get("href") or ""
        path = href[7:] if href.startswith("file://") else href
        if path and not os.path.exists(path):
            root.remove(node)
            removed += 1
    if removed:
        tree.write(XBEL, encoding="utf-8", xml_declaration=True)
    return {"ok": True, "removed": removed}
