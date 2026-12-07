"""Local Markdown user wikis for the Domicile ZIM page.

The reference InfinitySearch build stores user wikis through its profile
database.  The live ISO does not ship that database, so this module keeps the
same UI contract with a small, portable Markdown store under
``~/.local/share/infinityos/userwiki``.
"""
from __future__ import annotations

import io
import json
import os
import re
import shutil
import time
import uuid
import zipfile
from html import escape
from pathlib import Path

from . import core

ROOT = Path(core.DATA_DIR) / "userwiki"
TRASH = Path(core.DATA_DIR) / "userwiki-trash"
ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,63}$")
SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,63}$")


def _now() -> float:
    return time.time()


def _read_json(path: Path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def _write_json(path: Path, value) -> None:
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(path.suffix + ".tmp")
        tmp.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding="utf-8")
        os.replace(tmp, path)
    except OSError:
        pass


def _slug(value: str) -> str:
    text = re.sub(r"[^a-z0-9]+", "-", str(value or "").lower()).strip("-")
    return (text or "wiki")[:40]


def _wiki_dir(wiki_id: str) -> Path:
    return ROOT / wiki_id


def _meta(wiki_id: str) -> dict:
    data = _read_json(_wiki_dir(wiki_id) / "wiki.json", {})
    return data if isinstance(data, dict) else {}


def _pages(wiki_id: str) -> list:
    data = _read_json(_wiki_dir(wiki_id) / "pages.json", [])
    return data if isinstance(data, list) else []


def _public(meta: dict, pages: list) -> dict:
    return {
        "id": meta.get("id", ""),
        "title": meta.get("title", ""),
        "description": meta.get("description", ""),
        "visibility": meta.get("visibility", "private"),
        "search_index": bool(meta.get("search_index")),
        "vector_index": bool(meta.get("vector_index")),
        "owner": meta.get("owner", "infinity"),
        "can_edit": True,
        "pages_count": len(pages),
        "created": meta.get("created", 0),
        "updated": meta.get("updated", 0),
    }


def _find(wiki_id: str) -> dict | None:
    if not ID_RE.match(str(wiki_id or "")):
        return None
    meta = _meta(wiki_id)
    return meta if meta else None


def _page_path(wiki_id: str, slug: str) -> Path:
    if not SLUG_RE.match(str(slug or "")):
        raise ValueError("invalid page slug")
    return _wiki_dir(wiki_id) / "pages" / (slug + ".md")


def _inline(text: str) -> str:
    out = escape(text, quote=False)
    out = re.sub(r"`([^`]+)`", r"<code>\1</code>", out)
    out = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", out)
    out = re.sub(r"\*([^*]+)\*", r"<em>\1</em>", out)
    out = re.sub(
        r"\[([^\]]+)\]\(([^)]+)\)",
        lambda m: '<a href="%s">%s</a>' % (escape(m.group(2), quote=True), m.group(1)),
        out,
    )
    out = re.sub(
        r"\[\[([^\]]+)\]\]",
        lambda m: '<a href="#">%s</a>' % m.group(1),
        out,
    )
    return out


def render_markdown(text: str) -> str:
    """Small, dependency-free Markdown renderer for wiki pages."""
    lines = str(text or "").replace("\r\n", "\n").split("\n")
    out: list[str] = []
    in_code = False
    in_list = False
    for line in lines:
        if line.startswith("```"):
            if in_code:
                out.append("</code></pre>")
            else:
                out.append("<pre><code>")
            in_code = not in_code
            continue
        if in_code:
            out.append(escape(line, quote=False) + "\n")
            continue
        stripped = line.strip()
        if stripped == "":
            if in_list:
                out.append("</ul>")
                in_list = False
            continue
        heading = re.match(r"^(#{1,6})\s+(.*)$", stripped)
        if heading is not None:
            if in_list:
                out.append("</ul>")
                in_list = False
            level = len(heading.group(1))
            out.append("<h%d>%s</h%d>" % (level, _inline(heading.group(2)), level))
            continue
        item = re.match(r"^[-*]\s+(.*)$", stripped)
        if item is not None:
            if not in_list:
                out.append("<ul>")
                in_list = True
            out.append("<li>%s</li>" % _inline(item.group(1)))
            continue
        if in_list:
            out.append("</ul>")
            in_list = False
        out.append("<p>%s</p>" % _inline(stripped))
    if in_list:
        out.append("</ul>")
    if in_code:
        out.append("</code></pre>")
    return "\n".join(out)


def status() -> dict:
    try:
        ROOT.mkdir(parents=True, exist_ok=True)
        writable = os.access(ROOT, os.W_OK)
    except OSError:
        writable = False
    return {"ok": True, "enabled": writable, "qdrant": False,
            "store": str(ROOT)}


def list_wikis() -> list:
    try:
        ROOT.mkdir(parents=True, exist_ok=True)
        items = []
        for child in ROOT.iterdir():
            if not child.is_dir() or not ID_RE.match(child.name):
                continue
            meta = _meta(child.name)
            if not meta:
                continue
            items.append(_public(meta, _pages(child.name)))
        items.sort(key=lambda item: float(item.get("updated") or 0), reverse=True)
        return items
    except OSError:
        return []


def get(wiki_id: str) -> dict:
    meta = _find(wiki_id)
    if meta is None:
        return {"ok": False, "error": "Вики не найдена"}
    return {"ok": True, **_public(meta, _pages(wiki_id))}


def create(title: str, description: str = "", visibility: str = "private",
           search_index: bool = False, vector_index: bool = False) -> dict:
    name = str(title or "").strip()
    if not name:
        return {"ok": False, "error": "Введите название вики"}
    if len(name) > 200:
        return {"ok": False, "error": "Слишком длинное название"}
    wiki_id = _slug(name)
    if (ROOT / wiki_id / "wiki.json").exists():
        wiki_id = "%s-%s" % (wiki_id, uuid.uuid4().hex[:6])
    directory = ROOT / wiki_id
    try:
        (directory / "pages").mkdir(parents=True, exist_ok=True)
        (directory / "versions").mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    now = _now()
    meta = {
        "id": wiki_id,
        "title": name[:200],
        "description": str(description or "")[:2000],
        "visibility": "public" if visibility == "public" else "private",
        "search_index": bool(search_index),
        "vector_index": bool(vector_index),
        "owner": "infinity",
        "created": now,
        "updated": now,
    }
    _write_json(directory / "wiki.json", meta)
    home = {"slug": "home", "title": "Главная", "tags": [], "updated": now}
    _write_json(directory / "pages.json", [home])
    body = (meta["description"] + "\n\n" if meta["description"] else "") + (
        "# %s\n\nДобро пожаловать в вашу вики.\n\n"
        "Нажмите «Настройки», чтобы изменить описание, или добавьте страницы "
        "через API/приложение.\n" % name)
    try:
        (directory / "pages" / "home.md").write_text(body, encoding="utf-8")
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": True, "wiki": _public(meta, [home])}


def update(wiki_id: str, patch: dict) -> dict:
    meta = _find(wiki_id)
    if meta is None:
        return {"ok": False, "error": "Вики не найдена"}
    patch = patch if isinstance(patch, dict) else {}
    if "title" in patch:
        title = str(patch.get("title") or "").strip()
        if not title:
            return {"ok": False, "error": "Введите название вики"}
        meta["title"] = title[:200]
    if "description" in patch:
        meta["description"] = str(patch.get("description") or "")[:2000]
    if "visibility" in patch:
        meta["visibility"] = "public" if patch.get("visibility") == "public" else "private"
    for key in ("search_index", "vector_index"):
        if key in patch:
            meta[key] = bool(patch.get(key))
    meta["updated"] = _now()
    _write_json(_wiki_dir(wiki_id) / "wiki.json", meta)
    return {"ok": True, "wiki": _public(meta, _pages(wiki_id))}


def delete(wiki_id: str) -> dict:
    meta = _find(wiki_id)
    if meta is None:
        return {"ok": False, "error": "Вики не найдена"}
    try:
        TRASH.mkdir(parents=True, exist_ok=True)
        destination = TRASH / ("%s-%s" % (wiki_id, uuid.uuid4().hex[:6]))
        shutil.move(str(_wiki_dir(wiki_id)), str(destination))
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": True}


def pages(wiki_id: str) -> list:
    if _find(wiki_id) is None:
        return []
    return _pages(wiki_id)


def page(wiki_id: str, slug: str) -> dict:
    meta = _find(wiki_id)
    if meta is None:
        return {"ok": False, "error": "Вики не найдена"}
    slug = str(slug or "home").strip() or "home"
    if not SLUG_RE.match(slug):
        return {"ok": False, "error": "Некорректная страница"}
    entry = next((item for item in _pages(wiki_id) if item.get("slug") == slug), None)
    if entry is None:
        return {"ok": False, "error": "Страница не найдена"}
    try:
        content = _page_path(wiki_id, slug).read_text(encoding="utf-8")
    except OSError:
        content = ""
    return {
        "ok": True,
        "wiki_id": wiki_id,
        "wiki_title": meta.get("title", ""),
        "slug": slug,
        "title": entry.get("title", slug),
        "content": content,
        "html": render_markdown(content),
    }


def entry(wiki_id: str, path: str = "") -> dict:
    return page(wiki_id, path or "home")


def page_create(wiki_id: str, title: str, content: str = "") -> dict:
    if _find(wiki_id) is None:
        return {"ok": False, "error": "Вики не найдена"}
    name = str(title or "").strip()
    if not name:
        return {"ok": False, "error": "Введите название страницы"}
    base = _slug(name)
    existing = {item.get("slug") for item in _pages(wiki_id)}
    slug = base
    index = 2
    while slug in existing:
        slug = "%s-%d" % (base, index)
        index += 1
    now = _now()
    items = _pages(wiki_id)
    items.append({"slug": slug, "title": name[:200], "tags": [], "updated": now})
    _write_json(_wiki_dir(wiki_id) / "pages.json", items)
    try:
        _page_path(wiki_id, slug).write_text(str(content or ""), encoding="utf-8")
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": True, "slug": slug}


def page_save(wiki_id: str, slug: str, content: str) -> dict:
    if _find(wiki_id) is None:
        return {"ok": False, "error": "Вики не найдена"}
    if not any(item.get("slug") == slug for item in _pages(wiki_id)):
        return {"ok": False, "error": "Страница не найдена"}
    try:
        _page_path(wiki_id, slug).write_text(str(content or ""), encoding="utf-8")
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": True}


def page_delete(wiki_id: str, slug: str) -> dict:
    if _find(wiki_id) is None:
        return {"ok": False, "error": "Вики не найдена"}
    if slug == "home":
        return {"ok": False, "error": "Нельзя удалить главную страницу"}
    items = [item for item in _pages(wiki_id) if item.get("slug") != slug]
    _write_json(_wiki_dir(wiki_id) / "pages.json", items)
    try:
        _page_path(wiki_id, slug).unlink()
    except OSError:
        pass
    return {"ok": True}


def search(wiki_id: str, query: str = "") -> dict:
    if _find(wiki_id) is None:
        return {"ok": False, "error": "Вики не найдена"}
    needle = str(query or "").strip().lower()
    hits = []
    for item in _pages(wiki_id):
        slug = str(item.get("slug") or "")
        title = str(item.get("title") or slug)
        try:
            content = _page_path(wiki_id, slug).read_text(encoding="utf-8")
        except OSError:
            content = ""
        if needle and needle not in (title + "\n" + content).lower():
            continue
        hits.append({"slug": slug, "title": title, "snippet": content[:240]})
    return {"ok": True, "results": hits}


def export_zip(wiki_id: str):
    meta = _find(wiki_id)
    if meta is None:
        return None, ""
    buffer = io.BytesIO()
    try:
        with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
            for path in sorted(_wiki_dir(wiki_id).rglob("*")):
                if path.is_file():
                    archive.write(path, path.relative_to(_wiki_dir(wiki_id)))
    except OSError:
        return None, ""
    return buffer.getvalue(), "%s.zip" % wiki_id
