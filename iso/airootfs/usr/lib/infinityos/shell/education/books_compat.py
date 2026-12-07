"""Books adapter for the vendored Education module.

Education needs plain text from local books and from the Books collection
(``collection://<id>``).  InfinityOS's ``shell.books`` exposes EPUB/FB2/PDF
chapters as HTML, so this adapter converts them to text and adds a small DOCX
reader (no extra Python dependency).
"""
from __future__ import annotations

import html
import os
import re
import zipfile
from pathlib import Path

from .. import books as shell_books

_TAG = re.compile(r"<[^>]+>")
_BLOCK = re.compile(r"(?is)<(?:br\s*/?|/p|/div|/li|/tr|/h[1-6]|/blockquote)\s*>")


def _plain(value):
    text = str(value or "")
    if not text:
        return ""
    text = re.sub(r"(?is)<(script|style)[^>]*>.*?</\1>", " ", text)
    text = _BLOCK.sub("\n", text)
    text = _TAG.sub("", text)
    text = html.unescape(text)
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[ \t]+\n", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _chapters(payload):
    out = []
    for chapter in (payload or {}).get("chapters") or []:
        title = str(chapter.get("title") or "").strip()
        body = _plain(chapter.get("html") or chapter.get("text") or "")
        if body:
            out.append({"title": title, "text": body})
    return out


def _decode(raw):
    for encoding in ("utf-8-sig", "utf-8", "cp1251"):
        try:
            return raw.decode(encoding)
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", "replace")


def _read_txt(fp):
    return {"full_text": _decode(Path(fp).read_bytes())}


def _read_epub(fp):
    meta, chapters = shell_books._epub_chapters(fp)
    return {"title": (meta or {}).get("title", ""),
            "author": (meta or {}).get("author", ""),
            "chapters": _chapters({"chapters": chapters})}


def _read_fb2(fp):
    meta, chapters = shell_books._fb2_content(fp)
    return {"title": (meta or {}).get("title", ""),
            "author": (meta or {}).get("author", ""),
            "chapters": _chapters({"chapters": chapters})}


def _read_pdf(fp):
    meta, chapters = shell_books._pdf_content(fp)
    return {"title": (meta or {}).get("title", ""),
            "chapters": _chapters({"chapters": chapters})}


def _read_docx(fp):
    with zipfile.ZipFile(fp) as archive:
        try:
            xml = archive.read("word/document.xml").decode("utf-8", "replace")
        except KeyError:
            return {"error": "В DOCX нет word/document.xml"}
    xml = re.sub(r"(?is)<w:tab[^>]*/>", "\t", xml)
    xml = re.sub(r"(?is)</w:p>", "\n", xml)
    xml = re.sub(r"(?is)<w:br[^>]*/>", "\n", xml)
    text = _plain(xml)
    return {"chapters": [{"title": Path(fp).stem, "text": text}]} if text else {"full_text": ""}


def _read_book_file(fp, ext=""):
    suffix = (ext or os.path.splitext(str(fp))[1]).lower()
    if suffix == ".epub":
        return _read_epub(fp)
    if suffix == ".fb2":
        return _read_fb2(fp)
    if suffix == ".pdf":
        return _read_pdf(fp)
    if suffix == ".docx":
        return _read_docx(fp)
    return _read_txt(fp)


def get_book_content(fp):
    """Return text for a Books collection id (``collection://<id>``)."""
    value = str(fp or "")
    if not value.startswith("collection://"):
        return {"error": "Неизвестный формат книги"}
    book_id = value[len("collection://"):]
    item = shell_books.find_book(book_id)
    if not item:
        return {"error": "Книга не найдена в коллекции"}
    result = shell_books.open_book(book_id)
    if not result:
        return {"error": "Не удалось открыть книгу"}
    chapters = _chapters(result)
    if chapters:
        return {"title": item.get("title") or result.get("book", {}).get("title") or "",
                "author": item.get("author") or "",
                "chapters": chapters}
    if result.get("error"):
        return {"error": str(result["error"])}
    # Some formats (audio/comics) have no extractable text.
    return {"title": item.get("title") or "", "chapters": []}
