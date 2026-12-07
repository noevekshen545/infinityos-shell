"""HTML viewer backend for InfinityOS.

The page, its CSS and JavaScript are copied unchanged from Infinity Search.
This module only adapts the storage roots and the HTTP routes to InfinityOS.
"""
from __future__ import annotations

import html as html_mod
import mimetypes
import os
import posixpath
import re
import shutil
import subprocess
import threading
import time
import urllib.parse
import uuid
from html.parser import HTMLParser

from . import core

HTML_EXTENSIONS = (".html", ".htm")
MAX_VIEW_BYTES = 32 * 1024 * 1024
MAX_SAVE_PAGE_BYTES = 20 * 1024 * 1024
LIST_TTL = 300.0
MAX_LIST_ITEMS = 5000

DEFAULT_FOLDERS = ("~/HTML", "~/Documents/HTML", "/usr/share/infinityos/html")

_BAD_NAME = re.compile(r'[<>:"|?*\x00-\x1f]')
_RESERVED_NAMES = {
    "CON", "PRN", "AUX", "NUL",
    *(f"COM{i}" for i in range(1, 10)),
    *(f"LPT{i}" for i in range(1, 10)),
}

_META_CACHE: dict[str, tuple[tuple[int, int], tuple[str, str]]] = {}
_TEXT_CACHE: dict[tuple[str, int], tuple[tuple[int, int], str]] = {}
_LIST_CACHE: dict[str, tuple[float, list[dict]]] = {}
_CACHE_LOCK = threading.RLock()

_WGET_JOBS: dict[str, dict] = {}
_WGET_LOCK = threading.RLock()

HTML_VIEW_CSP = (
    "default-src 'self' data: blob:; "
    "img-src 'self' data: blob: https: http:; "
    "media-src 'self' data: blob: https: http:; "
    "style-src 'self' 'unsafe-inline' data:; "
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:; "
    "font-src 'self' data: https: http:; connect-src 'self' data: blob:; "
    "object-src 'none'"
)


class _MetaParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.title = ""
        self.description = ""
        self._in_title = False

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag == "title":
            self._in_title = True
        elif tag == "meta":
            name = (values.get("name") or values.get("property") or "").lower()
            if name in ("description", "og:description") and not self.description:
                self.description = values.get("content") or ""

    def handle_endtag(self, tag):
        if tag == "title":
            self._in_title = False

    def handle_data(self, data):
        if self._in_title:
            self.title += data


def _signature(path: str):
    try:
        stat = os.stat(path)
        return (int(stat.st_mtime_ns), int(stat.st_size))
    except OSError:
        return None


def _meta(path: str) -> tuple[str, str]:
    signature = _signature(path)
    key = os.path.normcase(os.path.abspath(path))
    if signature is not None:
        with _CACHE_LOCK:
            cached = _META_CACHE.get(key)
        if cached is not None and cached[0] == signature:
            return cached[1]
    try:
        with open(path, "r", encoding="utf-8", errors="replace") as handle:
            content = handle.read(50000)
        parser = _MetaParser()
        parser.feed(content)
        title = html_mod.unescape(re.sub(r"\s+", " ", parser.title)).strip()
        description = html_mod.unescape(parser.description).strip()
        result = (title, description)
    except OSError:
        result = ("", "")
    if signature is not None:
        with _CACHE_LOCK:
            _META_CACHE[key] = (signature, result)
    return result


def _text(path: str, max_chars: int = 5000) -> str:
    signature = _signature(path)
    key = (os.path.normcase(os.path.abspath(path)), int(max_chars))
    if signature is not None:
        with _CACHE_LOCK:
            cached = _TEXT_CACHE.get(key)
        if cached is not None and cached[0] == signature:
            return cached[1]
    try:
        with open(path, "r", encoding="utf-8", errors="replace") as handle:
            content = handle.read()
        content = re.sub(r"<script[^>]*>.*?</script>", "", content, flags=re.DOTALL | re.IGNORECASE)
        content = re.sub(r"<style[^>]*>.*?</style>", "", content, flags=re.DOTALL | re.IGNORECASE)
        content = re.sub(r"<noscript[^>]*>.*?</noscript>", "", content, flags=re.DOTALL | re.IGNORECASE)
        text = re.sub(r"<[^>]+>", " ", content)
        text = html_mod.unescape(text).replace("\xa0", " ").replace("\u200b", "")
        result = re.sub(r"\s+", " ", text).strip()[:max_chars]
    except OSError:
        result = ""
    if signature is not None:
        with _CACHE_LOCK:
            _TEXT_CACHE[key] = (signature, result)
    return result


def invalidate(path: str = "") -> None:
    with _CACHE_LOCK:
        if path:
            key = os.path.normcase(os.path.abspath(path))
            _META_CACHE.pop(key, None)
            for cache_key in [item for item in _TEXT_CACHE if item[0] == key]:
                _TEXT_CACHE.pop(cache_key, None)
        else:
            _META_CACHE.clear()
            _TEXT_CACHE.clear()
        _LIST_CACHE.clear()


def folders() -> list[str]:
    config = core.load_config()
    section = config.get("html") if isinstance(config.get("html"), dict) else {}
    items = section.get("folders") if isinstance(section.get("folders"), list) else []
    if not items:
        items = list(DEFAULT_FOLDERS)
    result: list[str] = []
    for item in items:
        try:
            path = os.path.abspath(os.path.expanduser(str(item)))
        except (OSError, ValueError):
            continue
        if path in result:
            continue
        try:
            os.makedirs(path, exist_ok=True)
        except OSError:
            pass
        result.append(path)
    return result


def _iter_files(dirs: list[str]):
    seen: set[str] = set()
    for root in dirs:
        if not root or not os.path.isdir(root):
            continue
        for current, subdirs, files in os.walk(root):
            subdirs[:] = sorted(
                item for item in subdirs
                if not item.startswith(".") and item not in ("node_modules", "__pycache__")
            )
            for name in sorted(files):
                if not name.lower().endswith(HTML_EXTENSIONS):
                    continue
                path = os.path.join(current, name)
                normalized = os.path.normcase(os.path.abspath(path))
                if normalized in seen:
                    continue
                seen.add(normalized)
                yield root, path


def _record(root: str, path: str) -> dict | None:
    try:
        stat = os.stat(path)
    except OSError:
        return None
    title, description = _meta(path)
    return {
        "path": path,
        "rel_path": os.path.relpath(path, root),
        "dir": root,
        "filename": os.path.basename(path),
        "title": title or os.path.basename(path),
        "description": description,
        "size": stat.st_size,
        "mtime": stat.st_mtime,
        "type": "html",
    }


def find_files(dirs: list[str]) -> list[dict]:
    results = []
    for root, path in _iter_files(dirs):
        item = _record(root, path)
        if item is not None:
            results.append(item)
        if len(results) >= MAX_LIST_ITEMS:
            break
    results.sort(key=lambda item: item.get("mtime", 0), reverse=True)
    return results


def list_files(force: bool = False) -> list[dict]:
    dirs = folders()
    key = "|".join(dirs)
    now = time.time()
    if not force:
        with _CACHE_LOCK:
            cached = _LIST_CACHE.get(key)
        if cached is not None and now - cached[0] < LIST_TTL:
            return cached[1]
    items = find_files(dirs)
    with _CACHE_LOCK:
        if len(_LIST_CACHE) > 16:
            _LIST_CACHE.clear()
        _LIST_CACHE[key] = (now, items)
    return items


def search(query: str, limit: int = 50) -> list[dict]:
    items = list_files()
    limit = max(1, min(int(limit or 50), 200))
    term = (query or "").strip().lower()
    if not term:
        return items[:limit]
    terms = [part for part in re.split(r"\s+", term) if part]
    scored = []
    for item in items:
        title = (item.get("title") or "").lower()
        name = (item.get("filename") or "").lower()
        description = (item.get("description") or "").lower()
        rel = (item.get("rel_path") or "").lower()
        score = 0
        hits = 0
        for part in terms:
            part_score = 0
            if part in title:
                part_score += 100
            if part in name:
                part_score += 80
            if part in description:
                part_score += 50
            if part in rel:
                part_score += 20
            if part_score:
                hits += 1
                score += part_score
        if hits == 0:
            body = _text(item["path"], 10000).lower()
            for part in terms:
                if part in body:
                    hits += 1
                    score += 10
        if score <= 0:
            continue
        body = _text(item["path"], 10000)
        start = body.lower().find(terms[0])
        if start >= 0:
            preview = body[max(0, start - 100):start + len(terms[0]) + 200]
        else:
            preview = body[:300]
        scored.append({
            **item,
            "score": score,
            "hits": hits,
            "preview": preview + ("..." if len(body) > 300 else ""),
            "full_text": body[:5000],
        })
    scored.sort(key=lambda item: (item["score"], item.get("mtime", 0)), reverse=True)
    return scored[:limit]


def build_tree(dirs: list[str]) -> dict:
    tree = {"name": "HTML", "children": [], "files": []}
    for root in dirs:
        if not root or not os.path.isdir(root):
            continue
        name = os.path.basename(os.path.abspath(root).rstrip(os.sep)) or root
        dir_node = {"name": name, "path": root, "children": [], "files": []}
        nodes = {".": dir_node}
        for current, subdirs, files in os.walk(root):
            subdirs[:] = sorted(
                item for item in subdirs
                if not item.startswith(".") and item not in ("node_modules", "__pycache__")
            )
            rel_root = os.path.relpath(current, root)
            parent = nodes.get(rel_root)
            if parent is None:
                parent = dir_node
                current_rel = "."
                for part in rel_root.split(os.sep):
                    current_rel = part if current_rel == "." else current_rel + os.sep + part
                    node = nodes.get(current_rel)
                    if node is None:
                        node = {
                            "name": part,
                            "children": [],
                            "files": [],
                            "path": os.path.join(root, current_rel),
                        }
                        parent["children"].append(node)
                        nodes[current_rel] = node
                    parent = node
            for filename in sorted(files):
                if not filename.lower().endswith(HTML_EXTENSIONS):
                    continue
                path = os.path.join(current, filename)
                item = _record(root, path)
                if item is not None:
                    parent["files"].append(item)
        tree["children"].append(dir_node)
    return tree


def tree() -> dict:
    return build_tree(folders())


def _safe_component(name: str) -> str:
    name = (name or "").strip().strip(". ")
    if not name:
        raise ValueError("Пустое имя файла или папки")
    if _BAD_NAME.search(name):
        raise ValueError("Недопустимые символы: < > : \" | ? *")
    base = name.split(".")[0].upper()
    if base in _RESERVED_NAMES:
        raise ValueError(f"Имя «{name}» зарезервировано системой")
    return name


def _resolve(raw: str, is_folder: bool = False, add_ext: bool = True) -> str:
    roots = folders()
    if not roots:
        raise PermissionError("Не настроены папки HTML-библиотеки")
    raw = (raw or "").strip()
    if not raw:
        raise ValueError("Пустой путь")
    raw = raw.replace("\\", "/")
    if not os.path.isabs(raw) and not re.match(r"^[A-Za-z]:/", raw):
        raw = os.path.join(roots[0], raw)
    path = os.path.abspath(os.path.expanduser(raw))
    matched = ""
    for root in roots:
        try:
            if path == root or path.startswith(root + os.sep):
                if len(root) > len(matched):
                    matched = root
        except (OSError, ValueError):
            continue
    if not matched:
        raise PermissionError("Путь вне HTML-библиотеки")
    rel = os.path.relpath(path, matched)
    if rel == "." and not is_folder:
        raise ValueError("Нельзя использовать корень библиотеки как файл")
    for part in rel.split(os.sep):
        if part and part != ".":
            _safe_component(part)
    if add_ext and not path.lower().endswith(HTML_EXTENSIONS):
        path += ".html"
    _guard_real(path)
    return path


def _real_roots() -> list[str]:
    result: list[str] = []
    for root in folders():
        try:
            result.append(os.path.realpath(os.path.abspath(root)))
        except OSError:
            continue
    return result


def _within_real_roots(path: str) -> bool:
    roots = _real_roots()
    if not roots:
        return False
    try:
        real = os.path.realpath(os.path.abspath(path))
    except OSError:
        return False
    return any(real == root or real.startswith(root + os.sep) for root in roots)


def _guard_real(path: str) -> None:
    """Не даём симлинкам внутри библиотеки вывести запись/чтение наружу."""
    probe = os.path.abspath(path)
    while not os.path.lexists(probe):
        parent = os.path.dirname(probe)
        if parent == probe:
            break
        probe = parent
    if not _within_real_roots(probe):
        raise PermissionError("Путь вне HTML-библиотеки (символическая ссылка)")


def _existing(raw: str) -> str | None:
    try:
        path = _resolve(raw, is_folder=False, add_ext=False)
    except (ValueError, PermissionError):
        return None
    if os.path.isfile(path) or os.path.isdir(path):
        return path
    alternative = path + ".html"
    if os.path.isfile(alternative):
        return alternative
    return None


def serve_info(raw: str) -> dict | None:
    target = _existing(raw)
    if not target:
        return None
    if os.path.isdir(target):
        for name in ("index.html", "index.htm"):
            candidate = os.path.join(target, name)
            if os.path.isfile(candidate):
                target = candidate
                break
        else:
            return None
    if not os.path.isfile(target):
        return None
    roots = folders()
    target_abs = os.path.abspath(target)
    matched = None
    for index, root in enumerate(roots):
        root_abs = os.path.abspath(root)
        if target_abs == root_abs or target_abs.startswith(root_abs + os.sep):
            if matched is None or len(root_abs) > len(matched[1]):
                matched = (index, root_abs)
    if matched is None:
        return None
    index, root_abs = matched
    if not _within_real_roots(target_abs):
        return None
    rel = os.path.relpath(target_abs, root_abs).replace(os.sep, "/")
    title, description = _meta(target_abs)
    try:
        stat = os.stat(target_abs)
        size, mtime = stat.st_size, stat.st_mtime
    except OSError:
        size, mtime = 0, 0
    return {
        "url": "/html/library/%d/%s" % (index, urllib.parse.quote(rel, safe="/")),
        "path": target_abs,
        "rel_path": rel,
        "title": title or os.path.basename(target_abs),
        "description": description,
        "size": size,
        "mtime": mtime,
    }


def view(raw: str) -> dict:
    target = _resolve(raw, is_folder=False, add_ext=True)
    if not os.path.isfile(target):
        return {"ok": False, "error": "File not found"}
    try:
        size = os.path.getsize(target)
        if size > MAX_VIEW_BYTES:
            return {"ok": False, "error": "Файл слишком большой для просмотра"}
        with open(target, "r", encoding="utf-8", errors="replace") as handle:
            content = handle.read()
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    title, description = _meta(target)
    info = serve_info(target) or {}
    return {
        "ok": True,
        "content": content,
        "path": target,
        "title": title or target,
        "description": description,
        "serve_url": info.get("url", ""),
        "rel_path": info.get("rel_path", ""),
    }


def library_file(path: str):
    prefix = "/html/library/"
    if not path.startswith(prefix):
        return None
    tail = path[len(prefix):]
    root_text, _, rel_text = tail.partition("/")
    try:
        index = int(root_text)
    except ValueError:
        return None
    roots = folders()
    if index < 0 or index >= len(roots):
        return None
    root = os.path.abspath(roots[index])
    rel = urllib.parse.unquote(rel_text).replace("\\", "/")
    target = os.path.abspath(os.path.join(root, rel.replace("/", os.sep)))
    try:
        root_real = os.path.realpath(root)
        target_real = os.path.realpath(target)
        if target_real != root_real and not target_real.startswith(root_real + os.sep):
            return None
    except OSError:
        return None
    if os.path.isdir(target):
        for name in ("index.html", "index.htm"):
            candidate = os.path.join(target, name)
            if os.path.isfile(candidate):
                target = candidate
                break
    if not os.path.isfile(target) or not _within_real_roots(target):
        return None
    try:
        with open(target, "rb") as handle:
            data = handle.read()
    except OSError:
        return None
    mime = mimetypes.guess_type(target)[0] or "application/octet-stream"
    headers = {
        "Cache-Control": "no-cache, no-store, must-revalidate",
        "X-Content-Type-Options": "nosniff",
    }
    if mime == "text/html":
        mime = "text/html; charset=utf-8"
        headers["Content-Security-Policy"] = HTML_VIEW_CSP
    elif mime in ("text/css", "text/javascript", "application/javascript"):
        mime += "; charset=utf-8"
    return data, mime, headers


def create_file(raw: str, content: str) -> dict:
    path = _resolve(raw, is_folder=False, add_ext=True)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as handle:
        handle.write(content if isinstance(content, str) else str(content))
    invalidate(path)
    return {"ok": True, "path": path}


def delete(raw: str) -> dict:
    target = _existing(raw)
    if not target:
        return {"ok": False, "error": "File not found"}
    if os.path.isfile(target):
        os.remove(target)
        invalidate(target)
        return {"ok": True}
    if os.path.isdir(target):
        roots = [os.path.abspath(item) for item in folders()]
        if os.path.abspath(target) in roots:
            return {"ok": False, "error": "Нельзя удалить корневую папку библиотеки"}
        shutil.rmtree(target)
        invalidate(target)
        return {"ok": True}
    return {"ok": False, "error": "File not found"}


def rename(raw: str, new_name: str) -> dict:
    old_path = _existing(raw)
    if not old_path:
        return {"ok": False, "error": "File not found"}
    is_folder = os.path.isdir(old_path)
    new_name = (new_name or "").strip()
    if not new_name:
        return {"ok": False, "error": "Пустое имя"}
    if "/" in new_name or "\\" in new_name:
        return {"ok": False, "error": "Имя не может содержать разделители пути"}
    new_path = _resolve(
        os.path.join(os.path.dirname(old_path), new_name),
        is_folder=is_folder,
        add_ext=not is_folder,
    )
    if os.path.exists(new_path):
        return {"ok": False, "error": "Файл или папка уже существует"}
    shutil.move(old_path, new_path)
    invalidate(old_path)
    invalidate(new_path)
    return {"ok": True, "new_path": new_path}


def create_folder(raw: str) -> dict:
    path = _resolve(raw, is_folder=True, add_ext=False)
    os.makedirs(path, exist_ok=True)
    invalidate()
    return {"ok": True, "path": path}


def _safe_slug(text: str, limit: int = 60) -> str:
    value = re.sub(r'[<>:"/\\|?*\x00-\x1f]', " ", str(text or ""))
    value = re.sub(r"\s+", " ", value).strip(" .")
    return value[:limit].strip(" .") or "page"


def save_page(url: str, title: str, content: str) -> dict:
    if not content:
        return {"ok": False, "error": "Пустая страница"}
    if len(content.encode("utf-8", errors="ignore")) > MAX_SAVE_PAGE_BYTES:
        return {"ok": False, "error": "Страница слишком большая"}
    roots = folders()
    if not roots:
        return {"ok": False, "error": "Не настроены папки HTML-библиотеки"}
    target_dir = os.path.join(roots[0], "saved")
    os.makedirs(target_dir, exist_ok=True)
    stamp = time.strftime("%Y-%m-%d_%H-%M")
    try:
        host = urllib.parse.urlparse(url).hostname or ""
    except ValueError:
        host = ""
    host = re.sub(r"[^A-Za-z0-9.-]", "_", host)[:60]
    name = f"{stamp}_{_safe_slug(title)}" + (f"_{host}" if host else "") + ".html"
    path = os.path.join(target_dir, name)
    counter = 2
    while os.path.exists(path):
        path = os.path.join(target_dir, name[:-5] + f" ({counter}).html")
        counter += 1
    header = (
        f"<!-- Сохранено из Infinity HTML Viewer\n"
        f"     Адрес: {url}\n"
        f"     Заголовок: {title}\n"
        f"     Дата: {time.strftime('%Y-%m-%d %H:%M:%S')} -->\n"
    )
    with open(path, "w", encoding="utf-8") as handle:
        handle.write(header + content)
    invalidate(path)
    return {"ok": True, "path": path, "name": os.path.basename(path), "dir": target_dir}


def ask_models() -> dict:
    try:
        from . import agent, ai_bridge
        models: list[str] = []
        for item in agent.models():
            if isinstance(item, dict):
                name = item.get("id") or item.get("name") or item.get("file")
                if name:
                    models.append(str(name))
        if not models:
            model = ai_bridge.config().get("model")
            if model:
                models.append(str(model))
        return {"models": models}
    except Exception as exc:
        return {"models": [], "error": str(exc)}


def ask_agent(payload: dict) -> dict:
    try:
        from . import ai_bridge
        code = str(payload.get("code") or "")
        request = str(payload.get("request") or payload.get("question") or "").strip()
        language = str(payload.get("lang") or "html")
        question = (
            "Ты помогаешь редактировать HTML/CSS/JS в HTML-просмотрщике InfinityOS. "
            "Верни готовый код или краткое объяснение. Не используй внешние ссылки.\n\n"
            f"Запрос: {request or 'Улучши код'}\n\n"
            f"Код ({language}):\n```{language}\n{code[:120000]}\n```"
        )
        result = ai_bridge.ask(question, mode="free")
        if result.get("ok"):
            return {"answer": result.get("text") or ""}
        return {"answer": "", "error": result.get("error") or "AI недоступен"}
    except Exception as exc:
        return {"answer": "", "error": str(exc)}


def _wget_dir() -> str:
    path = os.path.expanduser("~/Downloads/InfinityHTML")
    os.makedirs(path, exist_ok=True)
    return path


def _wget_counts(directory: str) -> tuple[int, int]:
    files = 0
    total = 0
    try:
        for current, _subdirs, names in os.walk(directory):
            for name in names:
                try:
                    total += os.path.getsize(os.path.join(current, name))
                    files += 1
                except OSError:
                    pass
    except OSError:
        pass
    return files, total


def wget_start(payload: dict) -> dict:
    url = str(payload.get("url") or "").strip()
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return {"ok": False, "error": "Укажите корректный http(s) URL"}
    binary = shutil.which("wget")
    if not binary:
        return {"ok": False, "error": "wget не установлен"}
    options = payload.get("options") if isinstance(payload.get("options"), dict) else {}
    output_dir = _wget_dir()
    command = [binary, "--no-verbose", "--directory-prefix=" + output_dir]
    try:
        depth = int(options.get("depth") or 0)
    except (TypeError, ValueError):
        depth = 0
    if depth > 0:
        command += ["--recursive", "--level=%d" % min(depth, 20)]
        if options.get("no_parent"):
            command.append("--no-parent")
        if options.get("convert_links"):
            command.append("--convert-links")
        if options.get("page_requisites"):
            command.append("--page-requisites")
    wait = str(options.get("wait") or "").strip()
    if wait and wait != "0":
        command.append("--wait=" + wait)
    rate = str(options.get("limit_rate") or "").strip()
    if rate:
        command.append("--limit-rate=" + rate)
    timeout = str(options.get("timeout") or "").strip()
    if timeout:
        command.append("--timeout=" + timeout)
    domains = str(options.get("domains") or "").strip()
    if domains:
        command.append("--domains=" + domains)
    extensions = str(options.get("extensions") or "").strip()
    if extensions:
        command.append("--accept=" + extensions)
    command.append(url)
    try:
        process = subprocess.Popen(
            command,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    job_id = uuid.uuid4().hex[:16]
    job = {
        "id": job_id,
        "proc": process,
        "status": "running",
        "started": time.time(),
        "output_dir": output_dir,
        "log": [],
        "url": url,
    }
    with _WGET_LOCK:
        _WGET_JOBS[job_id] = job

    def reader():
        try:
            if process.stdout is not None:
                for line in process.stdout:
                    job["log"].append(line.rstrip())
                    if len(job["log"]) > 200:
                        del job["log"][:100]
        finally:
            code = process.wait()
            with _WGET_LOCK:
                if job["status"] == "running":
                    job["status"] = "completed" if code == 0 else "failed"

    threading.Thread(target=reader, daemon=True, name="html-wget-" + job_id).start()
    return {"ok": True, "job_id": job_id, "output_dir": output_dir}


def wget_status(job_id: str) -> dict:
    with _WGET_LOCK:
        job = _WGET_JOBS.get(job_id)
    if not job:
        return {"status": "unknown", "error": "Задача не найдена"}
    process = job.get("proc")
    if process is not None and process.poll() is not None:
        with _WGET_LOCK:
            if job["status"] == "running":
                job["status"] = "completed" if process.returncode == 0 else "failed"
    files, total = _wget_counts(job["output_dir"])
    return {
        "status": job["status"],
        "files_downloaded": files,
        "total_size": total,
        "output_dir": job["output_dir"],
        "log": job["log"][-20:],
    }


def wget_cancel(job_id: str) -> dict:
    with _WGET_LOCK:
        job = _WGET_JOBS.get(job_id)
    if not job:
        return {"ok": False, "error": "Задача не найдена"}
    process = job.get("proc")
    if process is not None and process.poll() is None:
        process.terminate()
    with _WGET_LOCK:
        job["status"] = "cancelled"
    return {"ok": True}


def handle(method: str, path: str, query: dict, payload: dict | None = None):
    try:
        if method == "GET":
            if path == "/api/html/dirs":
                return {"dirs": folders()}, 200
            if path == "/api/html":
                force = str((query.get("force") or ["0"])[0]).lower() in ("1", "true", "yes")
                return {"results": list_files(force)}, 200
            if path == "/api/html/tree":
                return {"tree": tree()}, 200
            if path == "/api/html/folders":
                return {"tree": tree()}, 200
            if path == "/api/html/search":
                term = str((query.get("q") or [""])[0])
                try:
                    limit = int((query.get("limit") or ["50"])[0])
                except (TypeError, ValueError):
                    limit = 50
                return {"results": search(term, limit)}, 200
            if path == "/api/html/view":
                target = str((query.get("f") or [""])[0])
                if not target:
                    return {"error": "File not found"}, 404
                result = view(target)
                return result, (200 if result.get("ok") else 404)
            if path == "/api/html/serve-url":
                target = str((query.get("f") or [""])[0])
                if not target:
                    return {"error": "Пустой путь"}, 400
                info = serve_info(target)
                if not info:
                    return {"error": "Файл не найден"}, 404
                return info, 200
            return {"error": "not found"}, 404

        if method == "POST":
            data = payload if isinstance(payload, dict) else {}
            if path == "/api/html/file/create":
                return create_file(str(data.get("path") or ""), data.get("content") or ""), 200
            if path == "/api/html/file/delete":
                result = delete(str(data.get("path") or ""))
                return result, (200 if result.get("ok") else 404)
            if path == "/api/html/file/rename":
                result = rename(str(data.get("old_path") or ""), str(data.get("new_name") or ""))
                return result, (200 if result.get("ok") else 400)
            if path == "/api/html/folder/create":
                return create_folder(str(data.get("path") or "")), 200
            if path == "/api/html/save-page":
                result = save_page(
                    str(data.get("url") or ""),
                    str(data.get("title") or ""),
                    data.get("html") or "",
                )
                return result, (200 if result.get("ok") else 400)
            return {"error": "not found"}, 404
        return {"error": "method not allowed"}, 405
    except PermissionError as exc:
        return {"error": str(exc)}, 403
    except ValueError as exc:
        return {"error": str(exc)}, 400
    except Exception as exc:
        return {"error": str(exc)}, 500
