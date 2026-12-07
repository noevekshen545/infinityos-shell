"""Коллекция книг: реальные данные вместо заглушек.

Экран «Коллекция» в `apps/books.html` — основная библиотека приложения. Он
ждёт от `/api/collection/*`:

* `genres`  -> массив `{id, code, name, books_count}`;
* `authors` -> `{authors: [{id, name, books_count}]}`;
* `series`  -> `{series: [{id, name, books_count}]}`;
* `books`   -> `{books, total}` с фильтрами `author_id`/`series_id`/`genre_id`
  и страницами `page`/`page_size`.

Метаданные берутся из файлов книг (`books_compat._meta`), поэтому коллекция
сама наполняется при появлении книг в `~/Books` и других корнях. Пользователь
может создавать/переименовывать/удалять/объединять жанры — эти правки
хранятся в состоянии книг (`collection_genres`), а не переписывают EPUB.
"""
import hashlib
import io
import os
import threading
import time
import zipfile

from . import books_compat

_LOCK = threading.Lock()
_CACHE = {"books": (0.0, []), "ttl": 20.0}
_ID_MOD = 1_000_000_007
MAX_OFFLINE_BYTES = 512 * 1024 * 1024


def _sid(value):
    """Стабильный числовой id из строки (совместим с parseInt в UI)."""
    return int(hashlib.sha1(str(value).encode("utf-8")).hexdigest()[:8], 16) % _ID_MOD


def _state():
    return books_compat._state()


def _save(data):
    books_compat._save(data)


def _meta(path):
    try:
        return books_compat._meta(path) or {}
    except Exception:  # noqa: BLE001 - битый файл не должен ломать список
        return {}


def _aliases(state):
    aliases = state.get("collection_genre_aliases")
    return aliases if isinstance(aliases, dict) else {}


def _hidden(state):
    hidden = state.get("collection_genre_hidden")
    return set(hidden) if isinstance(hidden, list) else set()


def _custom(state):
    items = state.get("collection_genres")
    return items if isinstance(items, list) else []


def _images(state):
    flags = state.get("collection_has_images")
    return flags if isinstance(flags, dict) else {}


def _books(force=False):
    now = time.time()
    stamp, cached = _CACHE["books"]
    if not force and cached and now - stamp < _CACHE["ttl"]:
        return cached
    state = _state()
    aliases = _aliases(state)
    flags = _images(state)
    items = []
    for entry in books_compat.ref_books():
        path = entry["path"]
        meta = _meta(path)
        title = (meta.get("title") or os.path.splitext(entry["name"])[0]).strip()
        author = (meta.get("author") or entry.get("author") or "").strip()
        series = (meta.get("series") or "").strip()
        genres = []
        for name in meta.get("genres") or []:
            name = str(name or "").strip()
            if not name:
                continue
            name = aliases.get(name, name)
            if name not in genres:
                genres.append(name)
        book_id = _sid(path)
        items.append({
            "id": book_id,
            "path": path,
            "title": title,
            "name": entry["name"],
            "author": author,
            "series": series,
            "genres": genres,
            "format": entry.get("format") or "",
            "file_size": entry.get("size") or 0,
            "total_chapters": entry.get("total_chapters") or 0,
            "has_cover": bool(meta.get("images_meta") or meta.get("has_cover")),
            "has_images": bool(flags.get(str(book_id)) or meta.get("images_meta")),
            "rel_path": entry.get("rel_path") or "",
        })
    _CACHE["books"] = (now, items)
    return items


def _counts(books, field):
    counts = {}
    for book in books:
        values = book[field]
        if isinstance(values, str):
            values = [values] if values else []
        for value in values:
            counts[value] = counts.get(value, 0) + 1
    return counts


def _custom_id(item):
    """Стабильный id пользовательского жанра (не зависит от имени)."""
    try:
        return int(item.get("id"))
    except (TypeError, ValueError):
        return _sid(item.get("name") or "")


def collection_genres():
    state = _state()
    books = _books()
    hidden = _hidden(state)
    counts = _counts(books, "genres")
    custom = _custom(state)
    custom_ids = {}
    custom_codes = {}
    for item in custom:
        name = str(item.get("name") or "").strip()
        if name:
            counts.setdefault(name, 0)
            custom_ids[name] = _custom_id(item)
            code = str(item.get("code") or "").strip()
            if code:
                custom_codes[name] = code
    result = []
    for name, count in counts.items():
        if not name:
            continue
        gid = custom_ids.get(name, _sid(name))
        if str(gid) in hidden or name in hidden:
            continue
        # code — строковый код категории (sf, det, …), по которому UI
        # раскладывает жанры по группам. У жанра из метаданных это само
        # значение жанра (FB2 хранит коды вида sf_action), у
        # пользовательского — введённый при создании код.
        code = custom_codes.get(name) or name
        result.append({"id": gid, "code": code, "name": name,
                       "books_count": count})
    result.sort(key=lambda g: (-g["books_count"], g["name"].lower()))
    return result


def collection_authors():
    books = _books()
    counts = _counts(books, "author")
    items = [{"id": _sid(name), "name": name, "books_count": count}
             for name, count in counts.items() if name]
    items.sort(key=lambda a: (-a["books_count"], a["name"].lower()))
    return {"authors": items}


def collection_series():
    books = _books()
    counts = _counts(books, "series")
    items = [{"id": _sid(name), "name": name, "books_count": count}
             for name, count in counts.items() if name]
    items.sort(key=lambda s: (-s["books_count"], s["name"].lower()))
    return {"series": items}


def _matches(book, author_id, series_id, genre_id):
    if author_id and _sid(book["author"]) != author_id:
        return False
    if series_id and _sid(book["series"]) != series_id:
        return False
    if genre_id and genre_id not in {_sid(name) for name in book["genres"]}:
        return False
    return True


def collection_books(author_id=0, series_id=0, genre_id=0, page=1,
                     page_size=100, light=False, query=""):
    try:
        author_id = int(author_id or 0)
        series_id = int(series_id or 0)
        genre_id = int(genre_id or 0)
        page = max(1, int(page or 1))
        page_size = max(1, min(500, int(page_size or 100)))
    except (TypeError, ValueError):
        page, page_size = 1, 100
        author_id = series_id = genre_id = 0
    items = [b for b in _books()
             if _matches(b, author_id, series_id, genre_id)]
    if query:
        needle = str(query).lower()
        items = [b for b in items
                 if needle in b["title"].lower() or needle in b["author"].lower()]
    total = len(items)
    start = (page - 1) * page_size
    sliced = items[start:start + page_size]
    if not light:
        for book in sliced:
            book["meta"] = _meta(book["path"])
    return {"books": sliced, "total": total, "page": page,
            "page_size": page_size}


def genre_action(action, payload):
    payload = payload or {}
    name = str(payload.get("name") or "").strip()
    with _LOCK:
        state = _state()
        custom = list(_custom(state))
        hidden = set(_hidden(state))
        aliases = dict(_aliases(state))
        if action == "create":
            code = str(payload.get("code") or "").strip()
            if not name:
                return {"ok": False, "error": "Название обязательно"}
            gid = _sid(name)
            if any(_sid(item.get("name")) == gid for item in custom) \
                    or gid in {_sid(n) for n in _counts(_books(), "genres")}:
                return {"ok": False, "error": "Такой жанр уже есть"}
            custom.append({"id": gid, "code": code or str(gid), "name": name})
            state["collection_genres"] = custom
            _save(state)
            _CACHE["books"] = (0.0, [])
            return {"ok": True, "id": gid}
        if action in ("rename", "delete", "merge"):
            try:
                gid = int(payload.get("id") or payload.get("source_id") or 0)
            except (TypeError, ValueError):
                gid = 0
            # id пользовательского жанра стабилен и не зависит от имени, а у
            # жанра из метаданных id — хеш имени. Собираем оба варианта, иначе
            # после переименования «удалить»/«объединить» не находит жанр.
            by_id = {}
            for genre in collection_genres():
                by_id.setdefault(int(genre["id"]), genre["name"])
            for item in custom:
                item_id = _custom_id(item)
                if item.get("name"):
                    by_id[item_id] = str(item["name"])
            target_name = by_id.get(gid)
            if not target_name:
                return {"ok": False, "error": "Жанр не найден"}
            if action == "rename":
                if not name:
                    return {"ok": False, "error": "Название обязательно"}
                # code приходит из «переместить в другую категорию»: меняет
                # строковый код жанра, по которому UI раскладывает его по
                # группам. Для жанра из метаданных заводим пользовательскую
                # запись, иначе код негде сохранить.
                new_code = str(payload.get("code") or "").strip()
                has_custom = False
                for item in custom:
                    if _custom_id(item) == gid:
                        has_custom = True
                        if new_code:
                            item["code"] = new_code
                if new_code and not has_custom:
                    custom.append({"id": gid, "code": new_code, "name": target_name})
                if name != target_name:
                    for item in custom:
                        if _custom_id(item) == gid:
                            item["name"] = name
                    aliases[target_name] = name
            elif action == "delete":
                hidden.add(str(gid))
                hidden.add(target_name)
                custom = [c for c in custom if _custom_id(c) != gid]
            else:
                try:
                    target_id = int(payload.get("target_id") or 0)
                except (TypeError, ValueError):
                    target_id = 0
                new_name = by_id.get(target_id)
                if not new_name:
                    return {"ok": False, "error": "Целевой жанр не найден"}
                aliases[target_name] = new_name
                hidden.add(str(gid))
                custom = [c for c in custom if _custom_id(c) != gid]
            state["collection_genres"] = custom
            state["collection_genre_hidden"] = sorted(hidden)
            state["collection_genre_aliases"] = aliases
            _save(state)
            _CACHE["books"] = (0.0, [])
            return {"ok": True}
    return {"ok": False, "error": "unknown action"}


def mark_has_images(book_id):
    with _LOCK:
        state = _state()
        flags = dict(_images(state))
        flags[str(book_id)] = True
        state["collection_has_images"] = flags
        _save(state)
    return {"ok": True}


def scan_images(genre_id=0):
    try:
        genre_id = int(genre_id or 0)
    except (TypeError, ValueError):
        genre_id = 0
    scanned = 0
    with _LOCK:
        state = _state()
        flags = dict(_images(state))
        for book in _books(force=True):
            if genre_id and genre_id not in {_sid(g) for g in book["genres"]}:
                continue
            if book["has_cover"]:
                flags[str(book["id"])] = True
                scanned += 1
        state["collection_has_images"] = flags
        _save(state)
    return {"ok": True, "scanned": scanned}


def reset_images_cache():
    with _LOCK:
        state = _state()
        state["collection_has_images"] = {}
        _save(state)
    return {"ok": True}


def offline_books_zip():
    """ZIP всех книг для офлайн-чтения. None, если архив слишком велик."""
    buffer = io.BytesIO()
    total = 0
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        for book in _books(force=True):
            path = book["path"]
            try:
                size = os.path.getsize(path)
            except OSError:
                continue
            if total + size > MAX_OFFLINE_BYTES:
                return None
            try:
                archive.write(path, arcname=book.get("rel_path") or book["name"])
            except OSError:
                continue
            total += size
    return buffer.getvalue()


def resolve(path):
    """`collection://<id>` -> реальный путь книги (для читалки)."""
    text = str(path or "")
    if not text.startswith("collection://"):
        return text
    try:
        book_id = int(text[len("collection://"):])
    except (TypeError, ValueError):
        return ""
    for book in _books():
        if book["id"] == book_id:
            return book["path"]
    return ""
