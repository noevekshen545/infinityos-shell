"""Совместимость с шаблоном библиотеки Infinity Search (page_books.html).

Слой повторяет контракты /api/books* и смежных ручек, но работает только с
локальными файлами: без сети, профилей, Qdrant и внешнего AI. Все данные
(закладки, категории, папки, прогресс, статистика) хранятся в одном JSON рядом
с остальными данными оболочки.
"""
import base64
import html as html_mod
import json
import os
import re
import shutil
import subprocess
import tempfile
import threading
import time
import urllib.parse
import zipfile
import xml.etree.ElementTree as ET

from . import books as B
from . import core, notes

STATE_PATH = core.DATA_DIR / "books_compat.json"
MAX_TEXT = 2_000_000
MAX_CHAPTERS = 800

STATE_TEMPLATE = {
    "progress": {},
    "bookmarks": [],
    "categories": [],
    "folders": [],
    "stats": [],
    "achievements": [],
    "meta": {},
}

_LOCK = threading.RLock()
_META_CACHE = {}
_STATE_CACHE = {"mtime": None, "data": None}


# ─────────────────────────── состояние ───────────────────────────
def _blank_state():
    return json.loads(json.dumps(STATE_TEMPLATE))


def _state():
    try:
        mtime = STATE_PATH.stat().st_mtime
    except OSError:
        mtime = None
    cached = _STATE_CACHE
    if cached["data"] is not None and cached["mtime"] == mtime:
        return cached["data"]
    data = _blank_state()
    if mtime is not None:
        try:
            with open(STATE_PATH, "r", encoding="utf-8") as fh:
                loaded = json.load(fh)
            if isinstance(loaded, dict):
                for key, value in loaded.items():
                    if key in data and isinstance(value, type(data[key])):
                        data[key] = value
        except (OSError, ValueError):
            pass
    cached["data"] = data
    cached["mtime"] = mtime
    return data


def _save(data):
    STATE_PATH.parent.mkdir(parents=True, exist_ok=True)
    tmp = STATE_PATH.with_suffix(".tmp")
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
    os.replace(tmp, STATE_PATH)
    try:
        _STATE_CACHE["mtime"] = STATE_PATH.stat().st_mtime
    except OSError:
        _STATE_CACHE["mtime"] = None
    _STATE_CACHE["data"] = data


def _book_roots():
    roots = []
    for folder in B._folders():
        path = os.path.abspath(os.path.expanduser(str(folder)))
        if path not in roots:
            roots.append(path)
    return roots


def _allowed_path(path):
    """Книга внутри настроенных каталогов либо открыта ассоциацией файлов."""
    if not path:
        return ""
    target = os.path.abspath(os.path.expanduser(str(path)))
    if not os.path.isfile(target):
        return ""
    real = os.path.realpath(target)
    for root in _book_roots():
        base = os.path.realpath(root)
        try:
            if os.path.commonpath([real, base]) == base:
                return target
        except ValueError:
            continue
    # Файл открыт извне (двойной щелчок/ассоциация): пускаем только
    # поддерживаемые расширения книг, остальное по-прежнему запрещено.
    if os.path.splitext(real)[1].lower() in BOOK_EXTENSIONS:
        return target
    return ""


def _cache_key(path):
    try:
        stat = os.stat(path)
        return (stat.st_size, stat.st_mtime)
    except OSError:
        return None


# ─────────────────────────── разбор книг ───────────────────────────
def _html_text(markup):
    parser = B._HtmlText()
    try:
        parser.feed(markup or "")
        lines = parser.result()
    except Exception:
        lines = [re.sub(r"<[^>]+>", " ", markup or "")]
    text = "\n\n".join(line for line in lines if line.strip())
    return text


def _chapter(title, markup):
    text = _html_text(markup)
    return {"title": title or "", "text": text}


class _MarkupParser(B._HtmlText):
    """Как B._HtmlText, но сохраняет ссылки на картинки маркерами."""

    def handle_starttag(self, tag, attrs):
        if tag == "img":
            values = dict(attrs)
            src = values.get("src") or ""
            if src:
                self.parts.append("\n{%%img:%s%%}\n" % src)
            return
        super().handle_starttag(tag, attrs)


def _markup_text(markup):
    parser = _MarkupParser()
    try:
        parser.feed(markup or "")
        lines = parser.result()
    except Exception:
        lines = [re.sub(r"<[^>]+>", " ", markup or "")]
    # Маркеры картинок — отдельные строки, пустые строки вокруг них убираем.
    cleaned = []
    for line in lines:
        if line.startswith("{%img:") and cleaned and not cleaned[-1]:
            cleaned.pop()
        cleaned.append(line)
    return "\n\n".join(line for line in cleaned if line.strip())


def _epub_compat(path):
    try:
        with zipfile.ZipFile(path) as archive:
            meta, manifest, spine, base = B._epub_package(archive)
            names = set(archive.namelist())
            annotation, language, genres = "", "", []
            try:
                container = ET.fromstring(archive.read("META-INF/container.xml"))
                rootfile = container.find(".//{*}rootfile")
                opf_path = rootfile.get("full-path") if rootfile is not None else ""
                if opf_path in names:
                    opf = ET.fromstring(archive.read(opf_path))
                    metadata = opf.find("{*}metadata")
                    if metadata is not None:
                        annotation = B._text_of(metadata.find("{*}description"))
                        language = B._text_of(metadata.find("{*}language"))
                        genres = [B._text_of(node) for node in metadata.findall("{*}subject")
                                  if B._text_of(node)]
            except (KeyError, ET.ParseError, AttributeError):
                pass
            chapters = []
            for href in spine:
                key = href.replace("\\", "/")
                if key not in names:
                    continue
                try:
                    chapter = _markup_text(archive.read(key).decode("utf-8", "replace"))
                except (KeyError, OSError, zipfile.BadZipFile):
                    continue
                if not chapter.strip():
                    continue
                first = chapter.splitlines()[0][:120]
                title = first if len(first) < 120 else "Глава %d" % (len(chapters) + 1)
                body = chapter
                if body.startswith(first):
                    body = body[len(first):].lstrip("\n")
                chapters.append({"title": title, "text": body or chapter})
                if len(chapters) >= MAX_CHAPTERS:
                    break
            info = dict(meta or {})
            info.update({"annotation": annotation, "language": language, "genres": genres,
                         "images_meta": {}})
            return info, chapters
    except (OSError, zipfile.BadZipFile, ET.ParseError):
        return {}, []


def _fb2_compat(path):
    try:
        tree = ET.parse(path)
        root = tree.getroot()
    except (OSError, ET.ParseError):
        return {}, []
    ns_uri = root.tag.split("}")[0].strip("{") if "}" in root.tag else ""

    def tag(name):
        return "{%s}%s" % (ns_uri, name) if ns_uri else name

    info_el = root.find(".//" + tag("title-info"))
    title = B._text_of(info_el.find(tag("book-title"))) if info_el is not None else ""
    authors = []
    if info_el is not None:
        for author in info_el.findall(tag("author")):
            name = " ".join(filter(None, [
                B._text_of(author.find(tag("first-name"))),
                B._text_of(author.find(tag("middle-name"))),
                B._text_of(author.find(tag("last-name"))),
            ]))
            if name:
                authors.append(name)
    annotation = B._text_of(info_el.find(tag("annotation"))) if info_el is not None else ""
    language = B._text_of(info_el.find(tag("lang"))) if info_el is not None else ""
    genres = []
    if info_el is not None:
        for node in info_el.findall(tag("genre")):
            value = B._text_of(node)
            if value:
                genres.append(value)
    images_meta = {}
    for binary in root.findall(".//" + tag("binary")):
        ident = binary.get("id") or ""
        if ident:
            images_meta[ident] = {"content_type": binary.get("content-type") or "image/jpeg"}
    chapters = []

    def walk(section):
        lines = []
        title_text = ""
        title_node = section.find(tag("title"))
        if title_node is not None:
            title_text = B._text_of(title_node)
        for child in list(section):
            if child.tag == tag("title"):
                continue
            if child.tag == tag("p") or child.tag == tag("subtitle"):
                text = B._text_of(child)
                if text:
                    lines.append(text)
            elif child.tag == tag("image"):
                href = (child.get("{http://www.w3.org/1999/xlink}href") or "").lstrip("#")
                if href:
                    lines.append("{%%img:%s%%}" % href)
            elif child.tag == tag("empty-line"):
                continue
        if lines:
            chapters.append({"title": title_text or "Раздел %d" % (len(chapters) + 1),
                             "text": "\n\n".join(lines)})
        for nested in section.findall(tag("section")):
            walk(nested)

    body = root.find(tag("body"))
    if body is not None:
        for section in body.findall(tag("section")):
            walk(section)
            if len(chapters) >= MAX_CHAPTERS:
                break
    info = {"title": title, "author": ", ".join(authors), "annotation": annotation,
            "language": language, "genres": genres, "images_meta": images_meta}
    return info, chapters



def _read_docx(path):
    try:
        with zipfile.ZipFile(path) as archive:
            raw = archive.read("word/document.xml")
        root = ET.fromstring(raw)
    except (OSError, KeyError, zipfile.BadZipFile, ET.ParseError):
        return {}, []
    paragraphs = []
    for para in root.iter("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}p"):
        text = "".join(node.text or "" for node in para.iter(
            "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}t"))
        if text.strip():
            paragraphs.append(text.strip())
    name = os.path.splitext(os.path.basename(path))[0]
    return {"title": name, "author": ""}, [{
        "title": name, "html": "".join("<p>%s</p>" % html_mod.escape(p) for p in paragraphs)
    }] if paragraphs else []


def _read_rtf(path):
    try:
        with open(path, "r", encoding="utf-8", errors="replace") as fh:
            raw = fh.read(MAX_TEXT)
    except OSError:
        return {}, []
    raw = re.sub(r"\\'([0-9a-fA-F]{2})", lambda m: bytes([int(m.group(1), 16)]).decode("cp1251", "ignore"), raw)
    raw = re.sub(r"\\u(-?\d+)\??", lambda m: chr(int(m.group(1)) % 65536), raw)
    raw = re.sub(r"\\par[d]?", "\n", raw)
    raw = re.sub(r"\\[a-zA-Z]+-?\d* ?", "", raw)
    raw = raw.replace("{", "").replace("}", "")
    lines = [line.strip() for line in raw.splitlines() if line.strip()]
    name = os.path.splitext(os.path.basename(path))[0]
    return {"title": name, "author": ""}, [{"title": name, "html": B._paragraphs(lines)}] if lines else []


def _read_txt(path):
    try:
        with open(path, "r", encoding="utf-8", errors="replace") as fh:
            raw = fh.read(MAX_TEXT)
    except OSError:
        return {}, []
    lines = [line.strip() for line in raw.splitlines() if line.strip()]
    name = os.path.splitext(os.path.basename(path))[0]
    return {"title": name, "author": ""}, [{"title": name, "html": B._paragraphs(lines)}] if lines else []


def _read_pdf(path):
    exe = shutil.which("pdftotext")
    if not exe:
        return None, []
    tmp = tempfile.mkdtemp(prefix="infinity-pdf-")
    try:
        target = os.path.join(tmp, "book.txt")
        proc = subprocess.run([exe, "-layout", path, target],
                              capture_output=True, timeout=180)
        if proc.returncode != 0 or not os.path.isfile(target):
            return None, []
        with open(target, "r", encoding="utf-8", errors="replace") as fh:
            raw = fh.read(MAX_TEXT)
    except (OSError, subprocess.SubprocessError):
        return None, []
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    lines = [line.strip() for line in raw.splitlines() if line.strip()]
    name = os.path.splitext(os.path.basename(path))[0]
    return {"title": name, "author": ""}, [{"title": name, "html": B._paragraphs(lines)}] if lines else []


def _read_djvu(path):
    exe = shutil.which("djvutxt") or shutil.which("djvused")
    if not exe:
        return None, []
    try:
        proc = subprocess.run([exe, path], capture_output=True, timeout=180)
        if proc.returncode != 0:
            return None, []
        raw = proc.stdout.decode("utf-8", "replace")[:MAX_TEXT]
    except (OSError, subprocess.SubprocessError):
        return None, []
    lines = [line.strip() for line in raw.splitlines() if line.strip()]
    name = os.path.splitext(os.path.basename(path))[0]
    return {"title": name, "author": ""}, [{"title": name, "html": B._paragraphs(lines)}] if lines else []


def _read_zip(path):
    try:
        with zipfile.ZipFile(path) as archive:
            names = archive.namelist()
            inner = next((n for n in names if n.lower().endswith(".fb2")), None)
            if not inner:
                return None, []
            data = archive.read(inner)
    except (OSError, zipfile.BadZipFile, KeyError):
        return None, []
    tmp = tempfile.mkdtemp(prefix="infinity-zipbook-")
    try:
        target = os.path.join(tmp, "book.fb2")
        with open(target, "wb") as fh:
            fh.write(data)
        return B._fb2_content(target)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def _read_comic(path):
    ext = os.path.splitext(path)[1].lower()
    names = []
    if ext in (".cbz", ".cb7", ".cbc", ".zip"):
        try:
            with zipfile.ZipFile(path) as archive:
                names = [n for n in archive.namelist()
                         if n.lower().endswith(COMIC_IMAGE_EXT)]
        except (OSError, zipfile.BadZipFile):
            return {}, []
    else:
        exe = shutil.which("bsdtar")
        if not exe:
            return {}, []
        try:
            proc = subprocess.run([exe, "-tf", path], stdin=subprocess.DEVNULL,
                                  stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                  timeout=120)
            names = [line.strip() for line in
                     (proc.stdout or b"").decode("utf-8", "replace").splitlines()
                     if line.strip().lower().endswith(COMIC_IMAGE_EXT)]
        except (OSError, subprocess.SubprocessError):
            return {}, []

    def natural(name):
        return [int(p) if p.isdigit() else p.lower()
                for p in re.split(r"(\d+)", name)]

    names.sort(key=natural)
    quoted = urllib.parse.quote(path)
    chapters = []
    for index, name in enumerate(names[:MAX_CHAPTERS]):
        chapters.append({
            "title": "Страница %d" % (index + 1),
            "html": ('<p class="comic-page"><img loading="lazy" alt="%d" '
                     'src="/api/books/image?f=%s&img=%s"></p>'
                     % (index + 1, quoted, urllib.parse.quote(name))),
        })
    return {"title": os.path.splitext(os.path.basename(path))[0]}, chapters


def _audio_chapter(path):
    quoted = urllib.parse.quote(path)
    return {"title": os.path.splitext(os.path.basename(path))[0]}, [{
        "title": "Аудиокнига",
        "html": ('<audio controls preload="metadata" style="width:100%%" '
                 'src="/api/books/raw?f=%s"></audio>'
                 '<p style="opacity:.7">Позиция сохраняется в прогрессе книги.</p>'
                 % quoted),
    }]


def _chapters_for(path):
    ext = os.path.splitext(path)[1].lower()
    meta, chapters = {}, []
    try:
        if ext == ".epub":
            meta, chapters = _epub_compat(path)
        elif ext == ".fb2":
            meta, chapters = _fb2_compat(path)
        elif ext in (".mobi", ".azw3", ".azw", ".azw1", ".azw4"):
            meta, chapters = B._mobi_content(path)
        elif ext == ".docx":
            meta, chapters = _read_docx(path)
        elif ext == ".rtf":
            meta, chapters = _read_rtf(path)
        elif ext == ".txt":
            meta, chapters = _read_txt(path)
        elif ext == ".pdf":
            meta, chapters = _read_pdf(path)
        elif ext in (".djvu",):
            meta, chapters = _read_djvu(path)
        elif ext == ".zip":
            meta, chapters = _read_zip(path)
        elif ext in COMIC_EXT:
            meta, chapters = _read_comic(path)
        elif ext in AUDIO_EXT:
            meta, chapters = _audio_chapter(path)
    except (OSError, zipfile.BadZipFile, ET.ParseError, ValueError):
        meta, chapters = {}, []
    named = []
    for index, chapter in enumerate(chapters or []):
        if isinstance(chapter, dict):
            named.append({
                "title": chapter.get("title") or "Глава %d" % (index + 1),
                "html": chapter.get("html") or "",
                "text": chapter.get("text") or "",
            })
    return meta or {}, named


def _meta(path):
    key = _cache_key(path)
    cached = _META_CACHE.get(path)
    if cached and cached[0] == key:
        return cached[1]
    info = {"title": os.path.splitext(os.path.basename(path))[0], "author": "",
            "annotation": "", "language": "", "genres": [], "series": "",
            "seq_number": 0, "chapters": 0, "has_cover": False}
    ext = os.path.splitext(path)[1].lower()
    meta = {}
    try:
        if ext == ".epub":
            with zipfile.ZipFile(path) as archive:
                meta, manifest, spine, _base = B._epub_package(archive)
            meta = meta or {}
            info["title"] = meta.get("title") or info["title"]
            info["author"] = meta.get("author") or ""
            info["chapters"] = len(spine)
            info["has_cover"] = any(
                "cover-image" in str(item.get("properties") or "")
                for item in (manifest or {}).values())
        elif ext == ".fb2":
            meta, chapters = B._fb2_content(path)
            meta = meta or {}
            info["title"] = meta.get("title") or info["title"]
            info["author"] = meta.get("author") or ""
            info["chapters"] = len(chapters)
            info["has_cover"] = B._fb2_cover(path) is not None
        for key in ("annotation", "language", "genres", "series", "seq_number"):
            value = (meta or {}).get(key)
            if value not in (None, "", [], 0):
                info[key] = value
    except (OSError, zipfile.BadZipFile, ET.ParseError):
        pass
    try:
        stored = _state().get("meta", {}).get(path) or {}
        if isinstance(stored, dict):
            for key, value in stored.items():
                if value not in (None, "", [], 0):
                    info[key] = value
    except (OSError, ValueError):
        pass
    _META_CACHE[path] = (key, info)
    return info


def _rel(path):
    for root in _book_roots():
        try:
            rel = os.path.relpath(path, root)
            if not rel.startswith(".."):
                return rel, root
        except ValueError:
            continue
    return os.path.basename(path), os.path.dirname(path)


def ref_books():
    """Список книг в формате /api/books исходной библиотеки."""
    items, seen = [], set()
    for root in _book_roots():
        if not os.path.isdir(root):
            continue
        for current, dirs, files in os.walk(root):
            dirs[:] = sorted(d for d in dirs if not d.startswith("."))
            for name in sorted(files):
                ext = os.path.splitext(name)[1].lower()
                if ext not in BOOK_EXTENSIONS:
                    continue
                path = os.path.abspath(os.path.join(current, name))
                real = os.path.realpath(path)
                if real in seen:
                    continue
                seen.add(real)
                try:
                    size = os.path.getsize(path)
                except OSError:
                    size = 0
                rel, base = _rel(path)
                info = _meta(path)
                kind = "audiobook" if ext in AUDIO_EXT else (
                    "comic" if ext in COMIC_EXT else "book")
                if kind == "comic" and ("manga" in path.lower() or "манг" in path.lower()):
                    kind = "manga"
                items.append({
                    "name": name,
                    "path": path,
                    "rel_path": rel,
                    "folder": os.path.dirname(rel) or "",
                    "size": size,
                    "format": ext.lstrip("."),
                    "kind": kind,
                    "type": "book",
                    "author": info.get("author") or "",
                    "total_chapters": info.get("chapters") or 0,
                })
    items.sort(key=lambda item: (item["rel_path"].lower(), item["name"].lower()))
    return items


BOOK_EXTENSIONS = {
    ".epub", ".fb2", ".mobi", ".azw3", ".azw", ".azw1", ".azw4",
    ".pdf", ".djvu", ".docx", ".doc", ".rtf", ".txt", ".zip", ".cb7", ".cbc",
    ".cbz", ".cbr", ".mp3", ".m4b", ".m4a", ".ogg", ".opus", ".flac",
}
AUDIO_EXT = {".mp3", ".m4b", ".m4a", ".ogg", ".opus", ".flac"}
COMIC_EXT = {".cbz", ".cbr", ".cb7", ".cbc"}
COMIC_IMAGE_EXT = (".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif")


def read_book(path, chapter_idx=None):
    path = _allowed_path(path)
    if not path:
        return {"error": "Файл книги не найден или лежит вне книжных каталогов"}
    meta, chapters = _chapters_for(path)
    if not chapters:
        ext = os.path.splitext(path)[1].lower()
        if ext in (".pdf", ".djvu") and not shutil.which("pdftotext" if ext == ".pdf" else "djvutxt"):
            return {"error": "Для формата %s нужен конвертер (pdftotext/djvutxt)." % ext.lstrip(".")}
        if ext in (".mobi", ".azw3", ".azw", ".azw1", ".azw4") and not shutil.which("ebook-convert"):
            return {"error": "Для MOBI/AZW3 нужен Calibre (ebook-convert)."}
        return {"error": "Не удалось извлечь текст книги"}
    base = _meta(path)
    title = (meta or {}).get("title") or base.get("title") or os.path.splitext(os.path.basename(path))[0]
    author = (meta or {}).get("author") or base.get("author") or ""
    prepared = []
    for chapter in chapters:
        text = chapter.get("text") or ""
        if not text:
            text = _markup_text(chapter.get("html") or "")
        prepared.append({
            "title": chapter.get("title") or "",
            "text": text,
            "text_preview": text[:200],
        })
    total = len(prepared)
    common = {
        "title": title,
        "author": author,
        "format": os.path.splitext(path)[1].lstrip(".").lower(),
        "total_chapters": total,
        "annotation": (meta or {}).get("annotation") or "",
        "language": (meta or {}).get("language") or "",
        "genres": (meta or {}).get("genres") or [],
        "images_meta": (meta or {}).get("images_meta") or {},
        "doc_id": path,
        "file_size": os.path.getsize(path) if os.path.isfile(path) else 0,
        "chapters": prepared,
    }
    if chapter_idx is not None and 0 <= chapter_idx < total:
        common["chapter"] = prepared[chapter_idx]
        common["chapter_idx"] = chapter_idx
        return common
    common["full_text"] = "\n\n".join(chapter["text"] for chapter in prepared)
    return common


# ─────────────────────────── обложки и картинки ───────────────────────────
def cover_bytes(path):
    path = _allowed_path(path)
    if not path:
        return None
    ext = os.path.splitext(path)[1].lower()
    try:
        if ext == ".epub":
            return B._epub_cover(path)
        if ext == ".fb2":
            return B._fb2_cover(path)
    except (OSError, zipfile.BadZipFile):
        return None
    return None


def image_bytes(path, name):
    path = _allowed_path(path)
    if not path or not name:
        return None
    ext = os.path.splitext(path)[1].lower()
    if ext == ".epub":
        try:
            with zipfile.ZipFile(path) as archive:
                names = set(archive.namelist())
                clean = name.replace("\\", "/").lstrip("/")
                if clean in names:
                    return archive.read(clean)
                base = os.path.basename(clean)
                match = next((n for n in names if os.path.basename(n) == base), None)
                return archive.read(match) if match else None
        except (OSError, zipfile.BadZipFile, KeyError):
            return None
    if ext == ".fb2":
        try:
            root = ET.parse(path).getroot()
            key = name.lstrip("#")
            for binary in root.findall(".//{*}binary"):
                if binary.get("id") == key:
                    return base64.b64decode("".join(binary.itertext()))
        except (ET.ParseError, OSError, ValueError, TypeError):
            return None
    if ext in COMIC_EXT:
        clean = name.replace("\\", "/").lstrip("/")
        if ext == ".cbr":
            exe = shutil.which("bsdtar")
            if not exe:
                return None
            try:
                proc = subprocess.run([exe, "-xOf", path, clean],
                                      stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                      stderr=subprocess.DEVNULL, timeout=60)
                return (proc.stdout or None) if proc.returncode == 0 else None
            except (OSError, subprocess.SubprocessError):
                return None
        try:
            with zipfile.ZipFile(path) as archive:
                names = set(archive.namelist())
                if clean in names:
                    return archive.read(clean)
                base = os.path.basename(clean)
                match = next((n for n in names if os.path.basename(n) == base), None)
                return archive.read(match) if match else None
        except (OSError, zipfile.BadZipFile, KeyError):
            return None
    return None


# ─────────────────────────── прогресс ───────────────────────────
def get_progress(path):
    data = _state()
    row = data["progress"].get(path) or {}
    return {"chapter": int(row.get("chapter") or 0), "scroll": int(row.get("scroll") or 0),
            "percent": float(row.get("percent") or 0)}


def save_progress(path, chapter=0, scroll=0, percent=None):
    path = _allowed_path(path)
    if not path:
        return {"ok": False, "error": "Книга не найдена"}
    try:
        chapter = max(0, int(chapter or 0))
        scroll = max(0, int(scroll or 0))
    except (TypeError, ValueError):
        return {"ok": False}
    with _LOCK:
        data = _state()
        row = data["progress"].setdefault(path, {})
        row.update({"chapter": chapter, "scroll": scroll, "updated": time.time()})
        if percent is not None:
            try:
                row["percent"] = max(0.0, min(100.0, float(percent)))
            except (TypeError, ValueError):
                pass
        _save(data)
    return {"ok": True, "chapter": chapter, "scroll": scroll}


# ─────────────────────────── закладки ───────────────────────────
def list_bookmarks(kind=None):
    data = _state()
    items = data["bookmarks"]
    if kind:
        items = [item for item in items if item.get("type") == kind]
    return {"bookmarks": sorted(items, key=lambda item: item.get("time") or 0, reverse=True)}


def add_bookmark(payload):
    doc_id = str(payload.get("doc_id") or payload.get("path") or "")
    if not doc_id:
        return {"error": "doc_id обязателен"}
    kind = payload.get("type") or "bookmark"
    with _LOCK:
        data = _state()
        items = data["bookmarks"]
        for item in items:
            if item.get("doc_id") == doc_id and item.get("type") == kind:
                item.update({
                    "title": payload.get("title") or item.get("title") or "",
                    "preview": payload.get("preview") or item.get("preview") or "",
                    "url": payload.get("url") or item.get("url") or "",
                    "time": time.time(),
                })
                _save(data)
                return {"ok": True, "id": item.get("id")}
        item = {
            "id": "%s-%d" % (kind, int(time.time() * 1000)),
            "doc_id": doc_id,
            "title": payload.get("title") or "",
            "source": payload.get("source") or "book",
            "type": kind,
            "preview": payload.get("preview") or "",
            "url": payload.get("url") or "",
            "time": time.time(),
        }
        items.append(item)
        _save(data)
    return {"ok": True, "id": item["id"]}


def remove_bookmark(doc_id, kind=None):
    with _LOCK:
        data = _state()
        before = len(data["bookmarks"])
        data["bookmarks"] = [item for item in data["bookmarks"]
                             if not (item.get("doc_id") == doc_id and (kind is None or item.get("type") == kind))]
        _save(data)
    return {"ok": len(data["bookmarks"]) != before}


# ─────────────────────────── заметки ───────────────────────────
def _note_out(row):
    return {
        "id": str(row.get("id")),
        "title": row.get("title") or "",
        "content": row.get("body") or "",
        "folder": row.get("folder") or "",
        "tags": row.get("tags") or [],
        "updated_at": int(row.get("updated") or 0),
    }


def notes_list():
    return {"notes": [_note_out(row) for row in notes.list_notes()]}


def notes_get(note_id):
    try:
        row = notes.get_note(int(note_id))
    except (TypeError, ValueError):
        row = None
    return _note_out(row) if row else {"error": "not found"}


def notes_save(payload):
    title = str(payload.get("title") or "")
    content = str(payload.get("content") or payload.get("body") or "")
    folder = str(payload.get("folder") or "")
    tags = payload.get("tags") or []
    if not isinstance(tags, list):
        tags = [str(tags)]
    note_id = payload.get("id")
    if note_id not in (None, ""):
        try:
            row = notes.update_note(int(note_id), title=title, body=content,
                                    folder=folder, tags=tags)
        except (TypeError, ValueError):
            row = None
    else:
        row = notes.create_note(title, content, folder, tags)
    return {"ok": bool(row), "note": _note_out(row) if row else None}


# ─────────────────────────── категории и папки ───────────────────────────
def _categories():
    data = _state()
    if not data["categories"]:
        books = ref_books()
        return {"categories": [], "uncategorized": [item["path"] for item in books]}
    used = set()
    categories = []
    for category in data["categories"]:
        books = [path for path in category.get("books", []) if os.path.isfile(path)]
        used.update(books)
        categories.append({
            "id": category.get("id"),
            "name": category.get("name") or "Категория",
            "icon": category.get("icon") or "📚",
            "books": books,
        })
    known = [item["path"] for item in ref_books()]
    return {"categories": categories, "uncategorized": [p for p in known if p not in used]}


def categories_action(action, payload):
    with _LOCK:
        data = _state()
        cats = data["categories"]
        cid = str(payload.get("id") or payload.get("cat_id") or "")
        if action == "create":
            name = str(payload.get("name") or "").strip()
            if not name:
                return {"error": "Название обязательно"}
            item = {"id": "cat-%d" % int(time.time() * 1000), "name": name,
                    "icon": payload.get("icon") or "📚", "books": []}
            cats.append(item)
            _save(data)
            return {"ok": True, "id": item["id"]}
        if action == "rename":
            for item in cats:
                if item.get("id") == cid:
                    item["name"] = str(payload.get("name") or item.get("name") or "")
                    _save(data)
                    return {"ok": True}
            return {"error": "Категория не найдена"}
        if action == "delete":
            data["categories"] = [item for item in cats if item.get("id") != cid]
            _save(data)
            return {"ok": True}
        if action in ("add-book", "remove-book", "reorder"):
            path = str(payload.get("book_path") or payload.get("path") or "")
            for item in cats:
                if item.get("id") != cid:
                    continue
                books = item.setdefault("books", [])
                if action == "add-book":
                    if path and path not in books:
                        books.append(path)
                elif action == "remove-book":
                    item["books"] = [entry for entry in books if entry != path]
                else:
                    if path in books:
                        books.remove(path)
                    position = payload.get("new_position")
                    try:
                        position = max(0, min(len(books), int(position)))
                    except (TypeError, ValueError):
                        position = len(books)
                    books.insert(position, path)
                _save(data)
                return {"ok": True}
            return {"error": "Категория не найдена"}
    return {"error": "unknown action"}


def _folders():
    data = _state()
    by_folder = {}
    folders = []
    for item in data["folders"]:
        paths = [p for p in item.get("books", []) if os.path.isfile(p)]
        folders.append({"id": item["id"], "name": item.get("name") or "Папка",
                        "parent_id": item.get("parent_id"), "icon": item.get("icon") or "📁",
                        "book_count": len(paths)})
        for path in paths:
            by_folder.setdefault(item["id"], []).append(path)
    return {"folders": folders, "books_in_folders": by_folder}


def folders_get(folder_id):
    data = _state()
    for item in data["folders"]:
        if item.get("id") == folder_id:
            books = ref_books()
            wanted = set(item.get("books") or [])
            return {"books": [book for book in books if book["path"] in wanted]}
    return {"books": []}


def folders_action(action, payload):
    with _LOCK:
        data = _state()
        folders = data["folders"]
        fid = str(payload.get("id") or "")
        if action == "create":
            name = str(payload.get("name") or "").strip()
            if not name:
                return {"error": "Название обязательно"}
            item = {"id": "folder-%d" % int(time.time() * 1000), "name": name,
                    "parent_id": payload.get("parent_id"), "icon": payload.get("icon") or "📁",
                    "books": []}
            folders.append(item)
            _save(data)
            return {"ok": True, "id": item["id"]}
        if action == "rename":
            for item in folders:
                if item.get("id") == fid:
                    item["name"] = str(payload.get("name") or item.get("name") or "")
                    _save(data)
                    return {"ok": True}
            return {"error": "Папка не найдена"}
        if action == "delete":
            data["folders"] = [item for item in folders if item.get("id") != fid]
            _save(data)
            return {"ok": True}
        if action in ("add-book", "remove-book"):
            path = str(payload.get("book_path") or payload.get("path") or "")
            for item in folders:
                if item.get("id") != fid:
                    continue
                books = item.setdefault("books", [])
                if action == "add-book":
                    if path and path not in books:
                        books.append(path)
                else:
                    item["books"] = [entry for entry in books if entry != path]
                _save(data)
                return {"ok": True}
            return {"error": "Папка не найдена"}
    return {"error": "unknown action"}


# ─────────────────────────── достижения ───────────────────────────
def _achievement_defs():
    return [
        ("first_book", "Первая книга", "Прочитать первую книгу", "fa-book", "books", 1),
        ("books_5", "Книголюб", "Прочитать 5 книг", "fa-book-open", "books", 5),
        ("books_25", "Библиофил", "Прочитать 25 книг", "fa-bookmark", "books", 25),
        ("pages_100", "Сотня страниц", "Прочитать 100 глав", "fa-file-lines", "pages", 100),
        ("pages_1000", "Тысяча страниц", "Прочитать 1000 глав", "fa-scroll", "pages", 1000),
        ("favorite_1", "В избранном", "Добавить первую книгу в избранное", "fa-star", "favorites", 1),
        ("favorite_5", "Коллекционер", "5 книг в избранном", "fa-heart", "favorites", 5),
        ("finish_1", "Дочитано", "Дочитать книгу до конца", "fa-circle-check", "completion", 1),
        ("finish_5", "Настойчивость", "Дочитать 5 книг", "fa-trophy", "completion", 5),
    ]


def achievements():
    data = _state()
    read = {item.get("doc_id") for item in data["bookmarks"] if item.get("type") == "read"}
    favs = {item.get("doc_id") for item in data["bookmarks"] if item.get("type") == "favorite"}
    progress = data["progress"]
    chapters = sum(int(row.get("chapter") or 0) for row in progress.values())
    finished = sum(1 for row in progress.values() if float(row.get("percent") or 0) >= 95)
    values = {
        "books": len(read), "pages": chapters, "favorites": len(favs),
        "completion": finished,
    }
    result = []
    for ident, name, desc, icon, category, threshold in _achievement_defs():
        current = values.get(category, 0)
        result.append({"id": ident, "name": name, "desc": desc, "icon": icon,
                       "category": category, "threshold": threshold,
                       "current_value": current, "unlocked": current >= threshold})
    return {"achievements": result}


def achievements_check():
    state = _state()
    current = achievements()["achievements"]
    unlocked_now = [item for item in current if item["unlocked"]]
    known = set(state.get("achievements") or [])
    fresh = [item for item in unlocked_now if item["id"] not in known]
    if fresh:
        with _LOCK:
            data = _state()
            data["achievements"] = sorted(known | {item["id"] for item in fresh})
            _save(data)
    return {"unlocked": fresh, "achievements": current}


# ─────────────────────────── статистика ───────────────────────────
def stats_track(payload):
    with _LOCK:
        data = _state()
        event = {"time": time.time()}
        for key in ("module", "action", "title", "path", "seconds", "words", "chapter"):
            if key in payload:
                event[key] = payload[key]
        data["stats"].append(event)
        data["stats"] = data["stats"][-5000:]
        _save(data)
    return {"ok": True}


def recommendations_books(days=30):
    data = _state()
    cutoff = time.time() - max(1, int(days)) * 86400
    counts = {}
    for event in data["stats"]:
        if event.get("time", 0) < cutoff:
            continue
        path = event.get("path")
        if path:
            counts[path] = counts.get(path, 0) + float(event.get("seconds") or 60)
    genres, authors = {}, {}
    for path in counts:
        info = _meta(path) if os.path.isfile(path) else {}
        for genre in info.get("genres") or []:
            genres[genre] = genres.get(genre, 0) + counts[path]
        author = info.get("author")
        if author:
            authors[author] = authors.get(author, 0) + counts[path]
    return {
        "based_on": "Ваша история чтения за последние %d дней" % int(days),
        "genres": [[name, {"time": value}] for name, value in
                   sorted(genres.items(), key=lambda pair: pair[1], reverse=True)],
        "authors": [[name, {"time": value}] for name, value in
                    sorted(authors.items(), key=lambda pair: pair[1], reverse=True)],
    }


def recommendations_concrete(limit=15):
    data = _state()
    seen = {item.get("doc_id") for item in data["bookmarks"]}
    progress = data["progress"]
    items = []
    for book in ref_books():
        if book["path"] in seen:
            continue
        row = progress.get(book["path"]) or {}
        if float(row.get("percent") or 0) >= 95:
            continue
        info = _meta(book["path"])
        reason = "Продолжите чтение" if row else "Ещё не открывали"
        items.append({"title": book["name"], "path": book["path"], "format": book["format"],
                      "author": info.get("author") or "", "reason": reason})
        if len(items) >= limit:
            break
    return {"items": items}


# ─────────────────────────── загрузка файлов ───────────────────────────
def upload_book(filename, data):
    name = os.path.basename(str(filename or "book"))
    ext = os.path.splitext(name)[1].lower()
    if ext not in BOOK_EXTENSIONS:
        return {"error": "Неподдерживаемый формат: %s" % ext}
    roots = [root for root in _book_roots() if os.path.isdir(root)]
    if not roots:
        target_dir = os.path.expanduser("~/Books")
        os.makedirs(target_dir, exist_ok=True)
        roots = [target_dir]
    target = os.path.join(roots[0], name)
    stem, suffix = os.path.splitext(target)
    counter = 1
    while os.path.exists(target):
        target = "%s (%d)%s" % (stem, counter, suffix)
        counter += 1
    try:
        with open(target, "wb") as fh:
            fh.write(data)
    except OSError as exc:
        return {"error": str(exc)}
    return {"ok": True, "path": target, "name": os.path.basename(target)}


# ─────────────────────────── TTS and collection bridge ───────────────────────────
def health():
    from . import speech_models

    piper = speech_models.piper_ready()
    return {
        "ok": True,
        "silero_tts": False,
        "piper_tts": piper,
        "melo_tts": False,
        "kokoro_tts": False,
        "xtts_tts": False,
        "qwen3_tts": False,
        "silero_version": "",
        "piper_voices": len(speech_models.piper_voices()),
        "server": "Infinity OS",
        "offline": True,
    }


def tts_voices():
    from . import speech_models

    return {
        "silero": {"speakers": [], "version": ""},
        "piper": {"voices": speech_models.piper_voices()},
        "qwen3": {"speakers": []},
    }


def collection_genres():
    from . import collection

    return collection.collection_genres()


def collection_authors():
    from . import collection

    return collection.collection_authors()


def collection_series():
    from . import collection

    return collection.collection_series()


def collection_books():
    from . import collection

    return collection.collection_books()


def ask_offline(payload=None):
    return {"answer": "Внешний AI отключён: Infinity OS работает офлайн.",
            "offline": True, "error": "AI недоступен в офлайн-режиме"}


# ─────────────────────────── метаданные и обложки ───────────────────────────
def metadata_get(path):
    data = _state()
    info = _meta(path) if os.path.isfile(path) else {}
    stored = data.get("meta", {}).get(path) or {}
    result = dict(info)
    result.update(stored)
    result["path"] = path
    result["ok"] = bool(info or stored)
    return result


def metadata_set(path, fields):
    if not path:
        return {"error": "path обязателен"}
    with _LOCK:
        data = _state()
        target = data.setdefault("meta", {}).setdefault(path, {})
        for key in ("title", "author", "annotation", "language", "genres",
                    "series", "seq_number", "pub_date", "pub_year", "publisher",
                    "city", "isbn", "keywords"):
            if key in fields:
                target[key] = fields[key]
        _save(data)
    return {"ok": True, "metadata": metadata_get(path)}


COVER_DIR = core.DATA_DIR / "book_covers"


def generate_cover(title, author="", theme="blue", fmt="EPUB"):
    """Локальная генерация обложки (Pillow, если установлен)."""
    try:
        from PIL import Image, ImageDraw, ImageFont
    except ImportError:
        return {"error": "Для генерации обложек нужен Pillow"}
    palettes = {
        "blue": ((24, 42, 88), (58, 110, 196)),
        "green": ((18, 58, 40), (52, 140, 92)),
        "purple": ((44, 24, 76), (112, 64, 180)),
        "red": ((72, 20, 26), (184, 56, 64)),
        "dark": ((16, 18, 24), (72, 78, 96)),
    }
    start, end = palettes.get(theme) or palettes["blue"]
    width, height = 600, 900
    image = Image.new("RGB", (width, height), start)
    draw = ImageDraw.Draw(image)
    for y in range(height):
        ratio = y / max(1, height - 1)
        color = tuple(int(start[i] + (end[i] - start[i]) * ratio) for i in range(3))
        draw.line([(0, y), (width, y)], fill=color)
    try:
        title_font = ImageFont.truetype("DejaVuSerif-Bold.ttf", 46)
        author_font = ImageFont.truetype("DejaVuSerif.ttf", 28)
    except OSError:
        title_font = ImageFont.load_default()
        author_font = ImageFont.load_default()

    def wrap(text, font, limit):
        words, lines, line = str(text or "").split(), [], ""
        for word in words:
            candidate = (line + " " + word).strip()
            if draw.textlength(candidate, font=font) <= limit or not line:
                line = candidate
            else:
                lines.append(line)
                line = word
        if line:
            lines.append(line)
        return lines

    lines = wrap(title or "Без названия", title_font, width - 90)[:7]
    y = 250
    for line in lines:
        draw.text((45, y), line, font=title_font, fill=(255, 255, 255))
        y += 58
    if author:
        draw.text((45, height - 130), author[:48], font=author_font,
                  fill=(230, 230, 240))
    draw.text((45, height - 70), (fmt or "").upper(), font=author_font,
              fill=(200, 200, 215))
    draw.rectangle([28, 28, width - 28, height - 28], outline=(255, 255, 255, 60), width=2)
    COVER_DIR.mkdir(parents=True, exist_ok=True)
    name = "cover-%d.png" % int(time.time() * 1000)
    target = COVER_DIR / name
    image.save(target, "PNG")
    return {"ok": True, "out_path": str(target), "path": str(target)}


def set_cover(path, png_path):
    path = _allowed_path(path)
    if not path or not png_path or not os.path.isfile(png_path):
        return {"error": "Книга или обложка не найдены"}
    ext = os.path.splitext(path)[1].lower()
    if ext == ".epub":
        return _set_epub_cover(path, png_path)
    if ext == ".fb2":
        return _set_fb2_cover(path, png_path)
    return {"error": "Запись обложки поддерживается для EPUB и FB2"}


def _set_epub_cover(path, png_path):
    try:
        with zipfile.ZipFile(path) as archive:
            names = archive.namelist()
            payload = {name: archive.read(name) for name in names}
        container = ET.fromstring(payload["META-INF/container.xml"])
        rootfile = container.find(".//{*}rootfile")
        opf_name = rootfile.get("full-path") if rootfile is not None else ""
        if not opf_name or opf_name not in payload:
            return {"error": "Не найден OPF в EPUB"}
        opf = ET.fromstring(payload[opf_name])
        base = os.path.dirname(opf_name)
        cover_name = "cover-generated.png"
        cover_path = os.path.join(base, cover_name).replace("\\", "/")
        payload[cover_path] = open(png_path, "rb").read()
        ns = {"opf": "http://www.idpf.org/2007/opf"}
        metadata = opf.find("opf:metadata", ns)
        manifest = opf.find("opf:manifest", ns)
        if manifest is None:
            return {"error": "Некорректный OPF"}
        for item in list(manifest.findall("opf:item", ns)):
            if "cover-image" in (item.get("properties") or ""):
                manifest.remove(item)
        if metadata is not None:
            for meta in list(metadata.findall("opf:meta", ns)):
                if meta.get("name") == "cover":
                    metadata.remove(meta)
            meta = ET.SubElement(metadata, "{http://www.idpf.org/2007/opf}meta")
            meta.set("name", "cover")
            meta.set("content", "cover-image")
        item = ET.SubElement(manifest, "{http://www.idpf.org/2007/opf}item")
        item.set("id", "cover-image")
        item.set("href", cover_name)
        item.set("media-type", "image/png")
        item.set("properties", "cover-image")
        payload[opf_name] = ET.tostring(opf, encoding="utf-8", xml_declaration=True)
        tmp = path + ".tmp"
        with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as archive:
            for name, data in payload.items():
                archive.writestr(name, data)
        os.replace(tmp, path)
        return {"ok": True}
    except (OSError, KeyError, zipfile.BadZipFile, ET.ParseError) as exc:
        return {"error": str(exc)}


def _set_fb2_cover(path, png_path):
    try:
        tree = ET.parse(path)
        root = tree.getroot()
        ns = root.tag.split("}")[0].strip("{") if "}" in root.tag else ""
        def tag(name):
            return "{%s}%s" % (ns, name) if ns else name
        title_info = root.find(".//" + tag("title-info"))
        if title_info is None:
            return {"error": "В FB2 нет title-info"}
        for cover in list(title_info.findall(tag("coverpage"))):
            title_info.remove(cover)
        cover = ET.SubElement(title_info, tag("coverpage"))
        image = ET.SubElement(cover, tag("image"))
        image.set("{http://www.w3.org/1999/xlink}href", "#cover-generated")
        for binary in list(root.findall(tag("binary"))):
            if binary.get("id") == "cover-generated":
                root.remove(binary)
        binary = ET.SubElement(root, tag("binary"))
        binary.set("id", "cover-generated")
        binary.set("content-type", "image/png")
        binary.text = base64.b64encode(open(png_path, "rb").read()).decode("ascii")
        tree.write(path, encoding="utf-8", xml_declaration=True)
        return {"ok": True}
    except (OSError, ET.ParseError) as exc:
        return {"error": str(exc)}


def remove_cover(path):
    path = _allowed_path(path)
    if not path:
        return {"error": "Книга не найдена"}
    ext = os.path.splitext(path)[1].lower()
    if ext == ".fb2":
        try:
            tree = ET.parse(path)
            root = tree.getroot()
            ns = root.tag.split("}")[0].strip("{") if "}" in root.tag else ""
            def tag(name):
                return "{%s}%s" % (ns, name) if ns else name
            title_info = root.find(".//" + tag("title-info"))
            if title_info is not None:
                for cover in list(title_info.findall(tag("coverpage"))):
                    title_info.remove(cover)
            for binary in list(root.findall(tag("binary"))):
                if binary.get("id") == "cover-generated":
                    root.remove(binary)
            tree.write(path, encoding="utf-8", xml_declaration=True)
            return {"ok": True}
        except (OSError, ET.ParseError) as exc:
            return {"error": str(exc)}
    if ext == ".epub":
        try:
            with zipfile.ZipFile(path) as archive:
                payload = {name: archive.read(name) for name in archive.namelist()}
            container = ET.fromstring(payload["META-INF/container.xml"])
            rootfile = container.find(".//{*}rootfile")
            opf_name = rootfile.get("full-path") if rootfile is not None else ""
            if opf_name in payload:
                opf = ET.fromstring(payload[opf_name])
                ns = {"opf": "http://www.idpf.org/2007/opf"}
                manifest = opf.find("opf:manifest", ns)
                if manifest is not None:
                    for item in list(manifest.findall("opf:item", ns)):
                        if "cover-image" in (item.get("properties") or ""):
                            manifest.remove(item)
                payload[opf_name] = ET.tostring(opf, encoding="utf-8", xml_declaration=True)
            payload.pop(os.path.join(os.path.dirname(opf_name), "cover-generated.png").replace("\\", "/"), None)
            tmp = path + ".tmp"
            with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as archive:
                for name, data in payload.items():
                    archive.writestr(name, data)
            os.replace(tmp, path)
            return {"ok": True}
        except (OSError, KeyError, zipfile.BadZipFile, ET.ParseError) as exc:
            return {"error": str(exc)}
    return {"error": "Удаление обложки поддерживается для EPUB и FB2"}

