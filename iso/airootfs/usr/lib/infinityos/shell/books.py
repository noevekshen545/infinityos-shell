"""Библиотека и читалка Infinity OS: EPUB, FB2, PDF, MOBI/AZW3."""
import hashlib
import html
import json
import os
import re
import shutil
import subprocess
import tempfile
import zipfile
import xml.etree.ElementTree as ET
from html.parser import HTMLParser

from . import core

BOOK_EXTENSIONS = (".epub", ".fb2", ".pdf", ".mobi", ".azw3", ".azw",
                   ".mp3", ".m4b", ".m4a", ".ogg", ".opus", ".flac",
                   ".cbz", ".cbr")
PROGRESS_PATH = core.DATA_DIR / "books_progress.json"
COVER_CACHE = core.DATA_DIR / "covers"
MAX_CHAPTERS = 400
MAX_TEXT = 900_000


def _folders():
    cfg = core.load_config().get("books", {})
    folders = cfg.get("folders") if isinstance(cfg.get("folders"), list) else []
    return [os.path.expanduser(str(item)) for item in folders if item]


def _book_id(path):
    return hashlib.sha1(os.path.abspath(path).encode("utf-8")).hexdigest()[:16]


def _text_of(element):
    return " ".join("".join(element.itertext()).split()) if element is not None else ""


class _HtmlText(HTMLParser):
    BLOCKS = {"p", "div", "br", "li", "h1", "h2", "h3", "h4", "h5", "h6", "tr", "section", "blockquote"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts = []

    def handle_starttag(self, tag, attrs):
        if tag in self.BLOCKS:
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if tag in self.BLOCKS:
            self.parts.append("\n")

    def handle_data(self, data):
        self.parts.append(data)

    def result(self):
        raw = "".join(self.parts)
        lines = [re.sub(r"\s+", " ", line).strip() for line in raw.splitlines()]
        return [line for line in lines if line]


def _paragraphs(lines):
    return "".join(f"<p>{html.escape(line)}</p>" for line in lines)


# ---------------- EPUB ----------------
def _epub_package(archive):
    try:
        container = ET.fromstring(archive.read("META-INF/container.xml"))
        rootfile = container.find(".//{*}rootfile")
        opf_path = rootfile.get("full-path") if rootfile is not None else ""
    except (KeyError, ET.ParseError, AttributeError):
        opf_path = ""
    if not opf_path:
        opf_path = next((name for name in archive.namelist() if name.lower().endswith(".opf")), "")
    if not opf_path:
        return None, {}, [], ""
    try:
        opf = ET.fromstring(archive.read(opf_path))
    except (KeyError, ET.ParseError):
        return None, {}, [], os.path.dirname(opf_path)
    base = os.path.dirname(opf_path)
    metadata = opf.find("{*}metadata")
    title = _text_of(metadata.find("{*}title")) if metadata is not None else ""
    author = _text_of(metadata.find("{*}creator")) if metadata is not None else ""
    genres = []
    series = ""
    seq_number = 0
    annotation = ""
    language = ""
    if metadata is not None:
        genres = [_text_of(node) for node in metadata.findall("{*}subject")
                  if _text_of(node)]
        annotation = _text_of(metadata.find("{*}description"))
        language = _text_of(metadata.find("{*}language"))
        for node in metadata.findall("{*}meta"):
            prop = str(node.get("property") or "")
            if prop == "belongs-to-collection" and not series:
                series = _text_of(node)
            elif prop == "group-position" and not seq_number:
                try:
                    seq_number = int(_text_of(node) or 0)
                except ValueError:
                    seq_number = 0
    manifest = {}
    for item in opf.findall(".//{*}manifest/{*}item"):
        manifest[item.get("id", "")] = item
    spine = []
    for ref in opf.findall(".//{*}spine/{*}itemref"):
        item = manifest.get(ref.get("idref", ""))
        if item is not None and item.get("href"):
            spine.append(os.path.normpath(os.path.join(base, item.get("href"))))
    return {"title": title, "author": author, "genres": genres,
            "series": series, "seq_number": seq_number,
            "annotation": annotation, "language": language}, manifest, spine, base


def _epub_chapters(path):
    chapters = []
    with zipfile.ZipFile(path) as archive:
        meta, manifest, spine, _base = _epub_package(archive)
        names = set(archive.namelist())
        counter = 0
        for href in spine:
            key = href.replace("\\", "/")
            if key not in names:
                continue
            try:
                parser = _HtmlText()
                parser.feed(archive.read(key).decode("utf-8", "replace"))
                lines = parser.result()
            except (KeyError, OSError, zipfile.BadZipFile):
                continue
            if not lines:
                continue
            counter += 1
            title = lines[0][:120] if len(lines[0]) < 120 else f"Глава {counter}"
            body_lines = lines[1:] if title == lines[0] else lines
            chapters.append({"title": title, "html": _paragraphs(body_lines or lines)})
            if len(chapters) >= MAX_CHAPTERS:
                break
    return meta or {}, chapters


def _epub_cover(path):
    try:
        with zipfile.ZipFile(path) as archive:
            _meta, manifest, _spine, base = _epub_package(archive)
            for item in manifest.values():
                if "cover-image" in (item.get("properties") or ""):
                    key = os.path.normpath(os.path.join(base, item.get("href", ""))).replace("\\", "/")
                    if key in archive.namelist():
                        return archive.read(key)
    except (OSError, KeyError, zipfile.BadZipFile, ValueError):
        pass
    return None


# ---------------- PDF ----------------
def _pdf_content(path):
    """Текст PDF через poppler-utils (pdftotext). Без нативных Python-зависимостей."""
    exe = shutil.which("pdftotext")
    if not exe:
        return {}, [{"title": "PDF", "html": "<p>Для PDF нужен пакет poppler (pdftotext).</p>"}]
    try:
        proc = subprocess.run(
            [exe, "-layout", "-enc", "UTF-8", path, "-"],
            stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL, timeout=120)
    except (OSError, subprocess.SubprocessError):
        return {}, []
    if proc.returncode != 0:
        return {}, []
    raw = (proc.stdout or b"").decode("utf-8", "replace")
    pages = raw.split("\f")
    chapters = []
    total = 0
    for number, page in enumerate(pages, 1):
        text = page.strip("\n")
        if not text.strip():
            continue
        if total + len(text) > MAX_TEXT:
            break
        total += len(text)
        body = html.escape(text)
        chapters.append({
            "title": "Страница %d" % number,
            "html": "<pre class=\"pdf-page\">%s</pre>" % body,
        })
        if len(chapters) >= MAX_CHAPTERS:
            break
    return {"title": os.path.splitext(os.path.basename(path))[0]}, chapters


def _pdf_cover(path):
    exe = shutil.which("pdftoppm")
    if not exe:
        return None
    try:
        with tempfile.TemporaryDirectory(prefix="infinity-pdf-") as tmp:
            prefix = os.path.join(tmp, "cover")
            proc = subprocess.run(
                [exe, "-f", "1", "-l", "1", "-r", "90", "-png", "-singlefile",
                 path, prefix],
                stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL, timeout=60)
            if proc.returncode == 0 and os.path.isfile(prefix + ".png"):
                with open(prefix + ".png", "rb") as fh:
                    return fh.read()
    except (OSError, subprocess.SubprocessError):
        pass
    return None


# ---------------- Комиксы / манга ----------------
_COMIC_IMAGE_EXT = (".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif")


def _comic_entries(path):
    """Список страниц CBZ/CBR в естественном порядке (page2 < page10)."""
    fmt = os.path.splitext(path)[1].lower()
    names = []
    if fmt == ".cbz":
        try:
            with zipfile.ZipFile(path) as archive:
                names = [n for n in archive.namelist()
                         if n.lower().endswith(_COMIC_IMAGE_EXT)]
        except (OSError, zipfile.BadZipFile):
            return []
    else:
        exe = shutil.which("bsdtar")
        if not exe:
            return []
        try:
            proc = subprocess.run([exe, "-tf", path], stdin=subprocess.DEVNULL,
                                  stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                  timeout=60)
            names = [line.strip() for line in
                     (proc.stdout or b"").decode("utf-8", "replace").splitlines()
                     if line.lower().strip().endswith(_COMIC_IMAGE_EXT)]
        except (OSError, subprocess.SubprocessError):
            return []

    def natural(name):
        return [int(part) if part.isdigit() else part.lower()
                for part in re.split(r"(\d+)", name)]
    return sorted(names, key=natural)


def comic_page(path, number):
    """Байты страницы number (0-based) комикса и MIME-тип."""
    entries = _comic_entries(path)
    try:
        number = int(number)
    except (TypeError, ValueError):
        number = 0
    if not entries:
        return None, "image/jpeg"
    entry = entries[max(0, min(number, len(entries) - 1))]
    ext = os.path.splitext(entry)[1].lower()
    mime = ("image/png" if ext == ".png" else
            "image/webp" if ext == ".webp" else
            "image/gif" if ext == ".gif" else
            "image/avif" if ext == ".avif" else "image/jpeg")
    if os.path.splitext(path)[1].lower() == ".cbz":
        try:
            with zipfile.ZipFile(path) as archive:
                return archive.read(entry), mime
        except (OSError, KeyError, zipfile.BadZipFile):
            return None, mime
    exe = shutil.which("bsdtar")
    if not exe:
        return None, mime
    try:
        proc = subprocess.run([exe, "-xOf", path, entry], stdin=subprocess.DEVNULL,
                              stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                              timeout=60)
        return (proc.stdout or None) if proc.returncode == 0 else (None, mime)
    except (OSError, subprocess.SubprocessError):
        return None, mime


def _comic_content(book_id, path):
    entries = _comic_entries(path)
    pages = []
    for number in range(min(len(entries), MAX_CHAPTERS)):
        pages.append({
            "title": "Страница %d" % (number + 1),
            "html": ('<p class="comic-page"><img loading="lazy" alt="Страница %d" '
                     'src="/api/books/comic?id=%s&n=%d"></p>'
                     % (number + 1, book_id, number)),
        })
    return pages


# ---------------- FB2 ----------------
def _fb2_content(path):
    try:
        root = ET.parse(path).getroot()
    except (ET.ParseError, OSError):
        return {}, []
    info = root.find(".//{*}title-info")
    title = _text_of(info.find("{*}book-title")) if info is not None else ""
    author_parts = []
    genres = []
    series = ""
    seq_number = 0
    if info is not None:
        for author in info.findall("{*}author"):
            name = " ".join(filter(None, [_text_of(author.find("{*}first-name")),
                                          _text_of(author.find("{*}last-name"))]))
            if name:
                author_parts.append(name)
        genres = [_text_of(node) for node in info.findall("{*}genre")
                  if _text_of(node)]
        sequence = info.find("{*}sequence")
        if sequence is not None:
            series = str(sequence.get("name") or "")
            try:
                seq_number = int(sequence.get("number") or 0)
            except ValueError:
                seq_number = 0
    chapters = []
    body = root.find("{*}body")
    if body is not None:
        for section in body.findall("{*}section"):
            title_text = _text_of(section.find("{*}title"))
            lines = []
            for elem in section.iter():
                if elem.tag.endswith("}p"):
                    text = _text_of(elem)
                    if text:
                        lines.append(text)
                elif elem.tag.endswith("}subtitle"):
                    text = _text_of(elem)
                    if text:
                        lines.append(text)
            if lines:
                if title_text and lines[0] == title_text:
                    lines = lines[1:]
                if lines:
                    chapters.append({"title": title_text or f"Раздел {len(chapters) + 1}",
                                     "html": _paragraphs(lines[:4000])})
            if len(chapters) >= MAX_CHAPTERS:
                break
    return {"title": title, "author": ", ".join(author_parts),
            "genres": genres, "series": series, "seq_number": seq_number}, chapters


def _fb2_cover(path):
    try:
        root = ET.parse(path).getroot()
    except (ET.ParseError, OSError):
        return None
    cover = root.find(".//{*}coverpage/{*}image")
    if cover is None:
        return None
    href = (cover.get("{http://www.w3.org/1999/xlink}href") or "").lstrip("#")
    if not href:
        return None
    for binary in root.findall(".//{*}binary"):
        if binary.get("id") == href:
            import base64
            try:
                return base64.b64decode("".join(binary.itertext()))
            except (ValueError, TypeError):
                return None
    return None


# ---------------- общее ----------------
def _converter():
    return shutil.which("ebook-convert") or shutil.which("calibre")


def _mobi_content(path):
    converter = shutil.which("ebook-convert")
    if not converter:
        return None, []
    tmp = tempfile.mkdtemp(prefix="infinity-book-")
    try:
        target = os.path.join(tmp, "book.txt")
        proc = subprocess.run([converter, path, target], capture_output=True, timeout=120)
        if proc.returncode != 0 or not os.path.isfile(target):
            return None, []
        with open(target, "r", encoding="utf-8", errors="replace") as fh:
            raw = fh.read(MAX_TEXT)
        lines = [line.strip() for line in raw.splitlines() if line.strip()]
        if not lines:
            return None, []
        title = lines[0][:160]
        return {"title": title, "author": ""}, [{"title": title, "html": _paragraphs(lines)}]
    except (OSError, subprocess.SubprocessError):
        return None, []
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def _read_progress():
    try:
        with open(PROGRESS_PATH, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def _write_progress(data):
    PROGRESS_PATH.parent.mkdir(parents=True, exist_ok=True)
    tmp = PROGRESS_PATH.with_suffix(".tmp")
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
    os.replace(tmp, PROGRESS_PATH)


def _meta_for(path):
    fmt = os.path.splitext(path)[1].lower().lstrip(".")
    meta, _chapters = {}, []
    try:
        if fmt == "epub":
            with zipfile.ZipFile(path) as archive:
                meta, _manifest, _spine, _base = _epub_package(archive)
        elif fmt == "fb2":
            meta, _chapters = _fb2_content(path)
    except (OSError, zipfile.BadZipFile, ET.ParseError):
        meta = {}
    name = os.path.splitext(os.path.basename(path))[0]
    return {
        "title": (meta or {}).get("title") or name,
        "author": (meta or {}).get("author") or "",
        "format": fmt,
    }


def scan():
    progress = _read_progress()
    items, seen = [], set()
    for folder in _folders():
        if not os.path.isdir(folder):
            continue
        for current, dirs, files in os.walk(folder):
            dirs[:] = [d for d in dirs if not d.startswith(".")]
            for name in files:
                if os.path.splitext(name)[1].lower() not in BOOK_EXTENSIONS:
                    continue
                path = os.path.abspath(os.path.join(current, name))
                if path in seen:
                    continue
                seen.add(path)
                ident = _book_id(path)
                try:
                    size = os.path.getsize(path)
                except OSError:
                    size = 0
                info = _meta_for(path)
                info.update({
                    "id": ident,
                    "path": path,
                    "name": name,
                    "size": size,
                    "folder": os.path.basename(current) or folder,
                    "progress": progress.get(ident, {}),
                    "cover": "/api/books/cover?id=" + ident if info["format"] in ("epub", "fb2", "pdf") else "",
                })
                items.append(info)
    items.sort(key=lambda item: (item["title"].lower(), item["name"].lower()))
    return items


def find_book(book_id):
    for item in scan():
        if item["id"] == book_id:
            return item
    return None


def folders():
    result = []
    for folder in _folders():
        count = 0
        if os.path.isdir(folder):
            for current, _dirs, files in os.walk(folder):
                count += sum(1 for name in files
                             if os.path.splitext(name)[1].lower() in BOOK_EXTENSIONS)
        result.append({"path": folder, "name": os.path.basename(folder.rstrip("/")) or folder,
                       "count": count, "exists": os.path.isdir(folder)})
    return result


def _audio_content(book_id):
    """Аудиокнига: один трек с нативным audio-плеером (m4b/mp3/flac/ogg)."""
    return [{
        "title": "Аудиокнига",
        "html": ('<audio controls preload="metadata" style="width:100%" '
                 'src="/api/books/file?id=%s"></audio>'
                 '<p class="muted">Позиция сохраняется кнопкой «Запомнить» в читалке.</p>'
                 % book_id),
    }]


def open_book(book_id):
    item = find_book(book_id)
    if not item:
        return None
    fmt = item["format"]
    result = {"book": item, "chapters": [], "progress": _read_progress().get(book_id, {})}
    if fmt == "epub":
        meta, chapters = _epub_chapters(item["path"])
        result["book"]["title"] = item["title"] or meta.get("title")
        result["book"]["author"] = item["author"] or meta.get("author")
        result["chapters"] = chapters
    elif fmt == "fb2":
        meta, chapters = _fb2_content(item["path"])
        result["book"]["title"] = item["title"] or meta.get("title")
        result["book"]["author"] = item["author"] or meta.get("author")
        result["chapters"] = chapters
    elif fmt in ("mobi", "azw3", "azw"):
        meta, chapters = _mobi_content(item["path"])
        if meta:
            result["book"]["title"] = item["title"] or meta.get("title")
            result["chapters"] = chapters
        else:
            result["error"] = ("Для MOBI/AZW3 нужен конвертер Calibre (ebook-convert). "
                               "Установите его или откройте файл внешней программой.")
    elif fmt == "pdf":
        meta, chapters = _pdf_content(item["path"])
        result["book"]["title"] = item["title"] or meta.get("title")
        result["chapters"] = chapters
        if not chapters:
            result["error"] = ("Не удалось извлечь текст PDF. Нужен poppler "
                               "(pdftotext) или PDF состоит из сканов.")
    elif fmt in ("mp3", "m4b", "m4a", "ogg", "opus", "flac"):
        result["chapters"] = _audio_content(book_id)
    elif fmt in ("cbz", "cbr"):
        result["chapters"] = _comic_content(book_id, item["path"])
        if not result["chapters"]:
            result["error"] = "Не удалось прочитать архив комикса (нужен zip или bsdtar)."
    return result


def cover(book_id):
    item = find_book(book_id)
    if not item:
        return None
    fmt = item["format"]
    if fmt == "epub":
        return _epub_cover(item["path"])
    if fmt == "fb2":
        return _fb2_cover(item["path"])
    if fmt == "pdf":
        return _pdf_cover(item["path"])
    if fmt in ("cbz", "cbr"):
        data, _mime = comic_page(item["path"], 0)
        return data
    return None


def save_progress(book_id, position, percent):
    if not book_id:
        return {"ok": False}
    try:
        position = max(0, int(position))
        percent = max(0.0, min(100.0, float(percent)))
    except (TypeError, ValueError):
        return {"ok": False}
    data = _read_progress()
    data[book_id] = {"position": position, "percent": round(percent, 1)}
    _write_progress(data)
    return {"ok": True, "progress": data[book_id]}
