"""Фотографии: индекс, миниатюры, альбомы, избранное, личные загрузки.

Модуль закрывает разрывы эталонного интерфейса «Медиа»: раньше раздел «Фото»
показывал пустые состояния, потому что все /api/photos/* отвечали заглушкой.
Индекс хранится в DATA_DIR/photos.json, миниатюры — в DATA_DIR/photos/thumbs.

Pillow (python-pillow) есть в образе, но импортируется лениво: без него
сканирование и миниатюры работают в ограниченном режиме (без размеров,
EXIF и доминирующего цвета), а сервер не падает.
"""
import base64
import hashlib
import io
import json
import os
import re
import time
from datetime import datetime
from pathlib import Path

from .core import DATA_DIR, load_config

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp", ".tiff",
              ".tif", ".heic", ".avif"}
MIME = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
        ".gif": "image/gif", ".webp": "image/webp", ".bmp": "image/bmp",
        ".tiff": "image/tiff", ".tif": "image/tiff", ".avif": "image/avif",
        ".heic": "image/heic"}
MAX_THUMB = 480


def _root():
    return Path(DATA_DIR) / "photos"


def _state_path():
    return _root() / "index.json"


def _thumb_dir():
    return _root() / "thumbs"


def _upload_dir():
    return _root() / "uploads"


def _now_iso():
    return datetime.now().isoformat(timespec="seconds")


def _photo_id(path):
    return hashlib.sha1(str(path).encode("utf-8", "replace")).hexdigest()[:16]


def _album_id(name):
    raw = "%s|%s" % (name, time.time())
    return hashlib.sha1(raw.encode("utf-8", "replace")).hexdigest()[:12]


def _person_id(name):
    return hashlib.sha1(str(name or "").strip().encode("utf-8", "replace")).hexdigest()[:12]


def _load():
    try:
        with open(_state_path(), "r", encoding="utf-8") as fh:
            data = json.load(fh)
            if isinstance(data, dict):
                data.setdefault("photos", {})
                data.setdefault("albums", {})
                data.setdefault("persons", {})
                data.setdefault("upload", {})
                return data
    except (OSError, ValueError):
        pass
    return {"photos": {}, "albums": {}, "persons": {}, "upload": {}}


def _save(state):
    try:
        path = _state_path()
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".tmp")
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump(state, fh, ensure_ascii=False, indent=1)
        os.replace(tmp, path)
    except OSError:
        pass


def _config():
    cfg = load_config().get("photos")
    return cfg if isinstance(cfg, dict) else {}


def dirs():
    """Каталоги с фото. По умолчанию — стандартные папки пользователя."""
    configured = _config().get("dirs")
    if isinstance(configured, list) and configured:
        raw = [str(x) for x in configured]
    else:
        raw = ["~/Изображения", "~/Pictures", "~/Downloads"]
    result = []
    for item in raw:
        path = os.path.expanduser(item)
        if path and path not in result:
            result.append(path)
    return result


def save_dirs(items):
    if not isinstance(items, list):
        return {"ok": False, "error": "Нужен список папок"}
    cleaned = []
    for item in items:
        text = str(item or "").strip()
        if not text:
            continue
        path = os.path.expanduser(text)
        if not os.path.isabs(path):
            return {"ok": False, "error": "Путь должен быть абсолютным: %s" % text}
        if path not in cleaned:
            cleaned.append(path)
    from . import core
    core.save_config({"photos": {"dirs": cleaned}})
    return {"ok": True, "dirs": cleaned}


def _pillow():
    try:
        from PIL import Image  # type: ignore
        return Image
    except Exception:
        return None


def _exif_date(image):
    try:
        exif = image.getexif()
        if not exif:
            return ""
        raw = exif.get(36867) or exif.get(306)  # DateTimeOriginal / DateTime
        if not raw:
            return ""
        text = str(raw).strip().replace(":", "-", 2)
        parsed = datetime.strptime(text[:19], "%Y-%m-%d %H-%M-%S")
        return parsed.isoformat(timespec="seconds")
    except (ValueError, TypeError, AttributeError):
        return ""


def _dominant_color(image):
    try:
        small = image.convert("RGB").copy()
        small.thumbnail((24, 24))
        pixels = list(small.getdata())
        if not pixels:
            return "#333333"
        count = len(pixels)
        red = sum(p[0] for p in pixels) // count
        green = sum(p[1] for p in pixels) // count
        blue = sum(p[2] for p in pixels) // count
        return "#%02x%02x%02x" % (red, green, blue)
    except Exception:
        return "#333333"


def _make_thumb(source, photo_id):
    Image = _pillow()
    if Image is None:
        return False
    try:
        _thumb_dir().mkdir(parents=True, exist_ok=True)
        target = _thumb_dir() / (photo_id + ".jpg")
        with Image.open(source) as image:
            image.draft("RGB", (MAX_THUMB, MAX_THUMB))
            image.thumbnail((MAX_THUMB, MAX_THUMB))
            if image.mode not in ("RGB", "L"):
                image = image.convert("RGB")
            image.save(target, "JPEG", quality=82, optimize=True)
        return True
    except Exception:
        return False


def thumb_path(photo_id):
    return _thumb_dir() / (str(photo_id) + ".jpg")


def _probe(path):
    """Размер, EXIF-дата и доминирующий цвет. Без Pillow — значения по файлу."""
    info = {"width": 0, "height": 0, "date_taken": "", "camera": "",
            "dominant_color": "#333333"}
    Image = _pillow()
    if Image is None:
        return info
    try:
        with Image.open(path) as image:
            info["width"], info["height"] = image.size
            info["date_taken"] = _exif_date(image)
            try:
                exif = image.getexif()
                make = exif.get(271) or ""
                model = exif.get(272) or ""
                info["camera"] = ("%s %s" % (make, model)).strip()
            except Exception:
                pass
            info["dominant_color"] = _dominant_color(image)
    except Exception:
        pass
    return info


def _scan_dir(root, state, found, personal=False):
    root = os.path.abspath(os.path.expanduser(root))
    if not os.path.isdir(root):
        return
    for current, subdirs, files in os.walk(root):
        subdirs[:] = [d for d in subdirs if not d.startswith(".")]
        for name in sorted(files):
            if name.startswith("."):
                continue
            ext = os.path.splitext(name)[1].lower()
            if ext not in IMAGE_EXTS:
                continue
            path = os.path.join(current, name)
            try:
                stat = os.stat(path)
            except OSError:
                continue
            if stat.st_size <= 0:
                continue
            ident = _photo_id(path)
            previous = state["photos"].get(ident)
            if previous and previous.get("mtime") == stat.st_mtime:
                found[ident] = previous
                continue
            info = _probe(path)
            entry = {
                "id": ident,
                "path": path,
                "filename": name,
                "title": (previous or {}).get("title") or "",
                "description": (previous or {}).get("description") or "",
                "tags": (previous or {}).get("tags") or [],
                "date_taken": info["date_taken"] or datetime.fromtimestamp(
                    stat.st_mtime).isoformat(timespec="seconds"),
                "camera": info["camera"],
                "width": info["width"],
                "height": info["height"],
                "file_size": stat.st_size,
                "mtime": stat.st_mtime,
                "is_favorite": bool((previous or {}).get("is_favorite")),
                "dominant_color": info["dominant_color"],
                "album_ids": list((previous or {}).get("album_ids") or []),
                "uploaded": bool(personal or (previous or {}).get("uploaded")),
                "has_thumbnail": thumb_path(ident).is_file(),
            }
            _make_thumb(path, ident)
            entry["has_thumbnail"] = thumb_path(ident).is_file()
            found[ident] = entry


def scan():
    """Индексирует каталоги. Возвращает число новых файлов."""
    state = _load()
    found = {}
    for folder in dirs():
        _scan_dir(folder, state, found)
    # Личные загрузки живут в DATA_DIR и не зависят от внешних каталогов.
    _scan_dir(str(_upload_dir()), state, found, personal=True)
    previous_ids = set(state.get("photos") or {})
    state["photos"] = found
    _save(state)
    new_ids = set(found) - previous_ids
    return {"ok": True, "scanned": len(new_ids), "total": len(found)}


def _public(entry, state):
    item = dict(entry)
    item["has_thumbnail"] = thumb_path(entry.get("id", "")).is_file()
    item["is_favorite"] = bool(entry.get("is_favorite"))
    item["face_count"] = 0
    albums = []
    for album_id, album in (state.get("albums") or {}).items():
        if entry.get("id") in (album.get("photo_ids") or []):
            albums.append(album_id)
    item["album_ids"] = albums
    return item


def index(query=None):
    query = query or {}
    state = _load()
    photos = [_public(p, state) for p in state["photos"].values()]
    album_id = str(query.get("album_id") or "").strip()
    if album_id:
        album = state["albums"].get(album_id) or {}
        allowed = set(album.get("photo_ids") or [])
        photos = [p for p in photos if p["id"] in allowed]
    if str(query.get("favorites") or "") in ("1", "true", "yes"):
        photos = [p for p in photos if p.get("is_favorite")]
    year = str(query.get("year") or "").strip()
    if year.isdigit():
        photos = [p for p in photos
                  if str(p.get("date_taken") or "")[:4] == year]
    event_id = str(query.get("event_id") or "").strip()
    if event_id:
        photos = [p for p in photos
                  if (p.get("date_taken") or "")[:10] == event_id]
    person_id = str(query.get("person_id") or "").strip()
    if person_id:
        people = state.get("persons")
        if not isinstance(people, dict):
            people = {}
        person = people.get(person_id) or {}
        allowed = set(person.get("photo_ids") or [])
        photos = [p for p in photos if p["id"] in allowed]
    photos.sort(key=lambda p: (p.get("date_taken") or "", p.get("filename") or ""),
                reverse=True)
    total = len(photos)
    try:
        offset = max(0, int(query.get("offset") or 0))
    except (TypeError, ValueError):
        offset = 0
    try:
        limit = max(0, min(2000, int(query.get("limit") or 0)))
    except (TypeError, ValueError):
        limit = 0
    if limit:
        photos = photos[offset:offset + limit]
    return {"photos": photos, "total": total}


def search(term, limit=500):
    """Поиск по названию, описанию, тегам, имени файла и дате."""
    term = str(term or "").strip().lower()
    if not term:
        return {"results": [], "total": 0}
    state = _load()
    words = [w for w in term.split() if w]
    found = []
    for entry in state["photos"].values():
        item = _public(entry, state)
        haystack = " ".join(str(item.get(key) or "") for key in (
            "title", "description", "filename", "path", "date_taken"))
        tags = item.get("tags")
        if isinstance(tags, (list, tuple)):
            haystack += " " + " ".join(str(t) for t in tags)
        elif tags:
            haystack += " " + str(tags)
        haystack = haystack.lower()
        if all(word in haystack for word in words):
            found.append(item)
    found.sort(key=lambda p: (p.get("date_taken") or "", p.get("filename") or ""),
               reverse=True)
    try:
        limit = max(0, min(2000, int(limit or 0)))
    except (TypeError, ValueError):
        limit = 500
    total = len(found)
    if limit:
        found = found[:limit]
    return {"results": found, "photos": found, "total": total}


def one(photo_id):
    state = _load()
    entry = state["photos"].get(str(photo_id))
    if not entry:
        return {"error": "not found"}
    return _public(entry, state)


def file_path(photo_id):
    entry = _load()["photos"].get(str(photo_id))
    if not entry:
        return ""
    path = entry.get("path") or ""
    return path if os.path.isfile(path) else ""


def mime_for(path):
    return MIME.get(os.path.splitext(str(path))[1].lower(), "application/octet-stream")


def toggle_favorite(photo_id):
    state = _load()
    entry = state["photos"].get(str(photo_id))
    if not entry:
        return {"ok": False, "error": "not found"}
    entry["is_favorite"] = not bool(entry.get("is_favorite"))
    _save(state)
    return {"ok": True, "is_favorite": entry["is_favorite"]}


def update_meta(photo_id, title=None, description=None, tags=None):
    state = _load()
    entry = state["photos"].get(str(photo_id))
    if not entry:
        return {"ok": False, "error": "not found"}
    if title is not None:
        entry["title"] = str(title)
    if description is not None:
        entry["description"] = str(description)
    if tags is not None:
        if isinstance(tags, str):
            tags = [t.strip() for t in tags.split(",") if t.strip()]
        entry["tags"] = [str(t) for t in (tags or [])][:50]
    _save(state)
    return {"ok": True, "photo": _public(entry, state)}


# ─────────────────────────────── альбомы ───────────────────────────────

def albums():
    state = _load()
    result = []
    for album_id, album in state["albums"].items():
        ids = album.get("photo_ids") or []
        cover = ""
        for photo_id in ids:
            if state["photos"].get(photo_id):
                cover = photo_id
                break
        result.append({
            "id": album_id,
            "name": album.get("name") or "Без названия",
            "description": album.get("description") or "",
            "photo_count": len(ids),
            "cover_photo_id": cover,
            "cover_thumb": bool(cover and thumb_path(cover).is_file()),
            "created": album.get("created") or "",
        })
    result.sort(key=lambda a: (a.get("name") or "").lower())
    return result


def album_create(name, description=""):
    name = str(name or "").strip()
    if not name:
        return {"ok": False, "error": "Укажите название альбома"}
    if len(name) > 200:
        return {"ok": False, "error": "Слишком длинное название"}
    state = _load()
    album_id = _album_id(name)
    state["albums"][album_id] = {
        "name": name,
        "description": str(description or ""),
        "photo_ids": [],
        "created": _now_iso(),
    }
    _save(state)
    return {"ok": True, "album": {"id": album_id, "name": name}}


def album_add(album_id, photo_id):
    state = _load()
    album = state["albums"].get(str(album_id))
    if not album:
        return {"ok": False, "error": "Альбом не найден"}
    if str(photo_id) not in state["photos"]:
        return {"ok": False, "error": "Фото не найдено"}
    ids = album.setdefault("photo_ids", [])
    if str(photo_id) not in ids:
        ids.append(str(photo_id))
    _save(state)
    return {"ok": True, "id": str(album_id)}


def persons():
    """Люди из ручных отметок: имя + фотографии, где оно отмечено."""
    state = _load()
    people = state.get("persons")
    if not isinstance(people, dict):
        people = {}
    rows = []
    for person_id, person in people.items():
        if not isinstance(person, dict):
            continue
        photo_ids = [str(item) for item in person.get("photo_ids") or []
                     if str(item) in state["photos"]]
        if not photo_ids:
            continue
        rows.append({
            "id": person_id,
            "name": person.get("name") or "Без имени",
            "photo_count": len(photo_ids),
            "sample_photo": photo_ids[0],
        })
    rows.sort(key=lambda item: (-item["photo_count"], item["name"].lower()))
    return rows


def tag_person(photo_id, name):
    photo_id = str(photo_id or "").strip()
    name = str(name or "").strip()[:80]
    if not photo_id or not name:
        return {"ok": False, "error": "Нужны фотография и имя"}
    state = _load()
    photo = state["photos"].get(photo_id)
    if not photo:
        return {"ok": False, "error": "Фотография не найдена"}
    people = state.get("persons")
    if not isinstance(people, dict):
        people = {}
        state["persons"] = people
    person_id = _person_id(name)
    person = people.get(person_id)
    if not isinstance(person, dict):
        person = {"id": person_id, "name": name, "photo_ids": []}
        people[person_id] = person
    person["name"] = name
    ids = person.setdefault("photo_ids", [])
    if photo_id not in ids:
        ids.append(photo_id)
    tags = photo.setdefault("tags", [])
    if name not in tags:
        tags.append(name)
    _save(state)
    return {"ok": True, "person": {"id": person_id, "name": name,
                                  "photo_count": len(ids)}}


def identify_face(face_id, name):
    # Локального распознавания лиц нет: честно сообщаем, а не делаем вид.
    return {"ok": False, "error": "Распознавание лиц не поддерживается"}


def events():
    state = _load()
    groups = {}
    for entry in state["photos"].values():
        day = (entry.get("date_taken") or "")[:10]
        if not day:
            continue
        groups.setdefault(day, []).append(entry)
    result = []
    for day, items in groups.items():
        if len(items) < 2:
            continue
        items.sort(key=lambda p: p.get("filename") or "")
        cover = items[0]
        result.append({
            "id": day,
            "name": day,
            "date_start": day,
            "photo_count": len(items),
            "cover_photo_id": cover.get("id"),
            "cover_thumb": thumb_path(cover.get("id", "")).is_file(),
        })
    result.sort(key=lambda e: e["date_start"], reverse=True)
    return result


def timeline():
    state = _load()
    counts = {}
    for entry in state["photos"].values():
        stamp = str(entry.get("date_taken") or "")
        if len(stamp) < 7:
            continue
        year, month = stamp[:4], stamp[5:7]
        if not year.isdigit() or not month.isdigit():
            continue
        counts.setdefault(int(year), {})
        counts[int(year)][int(month)] = counts[int(year)].get(int(month), 0) + 1
    result = []
    for year in sorted(counts, reverse=True):
        months = [{"month": m, "count": c}
                  for m, c in sorted(counts[year].items())]
        result.append({"year": year, "months": months})
    return result


def slideshow(album_id=""):
    state = _load()
    if album_id:
        album = state["albums"].get(str(album_id)) or {}
        ids = set(album.get("photo_ids") or [])
        photos = [p for p in state["photos"].values() if p.get("id") in ids]
    else:
        photos = list(state["photos"].values())
    photos.sort(key=lambda p: (p.get("date_taken") or ""), reverse=True)
    return [{"id": p.get("id"), "filename": p.get("filename")} for p in photos]


# ──────────────────────────────── загрузки ────────────────────────────────

def upload_state():
    state = _load()
    upload = state.get("upload") if isinstance(state.get("upload"), dict) else {}
    items = [p for p in state["photos"].values() if p.get("uploaded")]
    total = 0
    for item in items:
        try:
            total += int(item.get("file_size") or 0)
        except (TypeError, ValueError):
            pass
    return {
        "enabled": bool(upload.get("enabled")),
        "profile_id": "default",
        "dir": str(_upload_dir()),
        "count": len(items),
        "bytes": total,
    }


def upload_config(enabled):
    state = _load()
    state.setdefault("upload", {})["enabled"] = bool(enabled)
    _save(state)
    return upload_state()


def _data_url_bytes(data_url):
    text = str(data_url or "")
    if text.startswith("data:"):
        head, _, payload = text.partition(",")
        if ";base64" not in head:
            return b"", ""
        try:
            return base64.b64decode(payload, validate=False), "base64"
        except (ValueError, TypeError):
            return b"", ""
    try:
        return base64.b64decode(text, validate=False), "raw"
    except (ValueError, TypeError):
        return b"", ""


def save_images(files):
    """Сохраняет загруженные фото. files: [(filename, bytes)]."""
    if not (upload_state().get("enabled")):
        return {"ok": False, "error": "Загрузка личных фото выключена"}
    results = []
    uploaded = 0
    target = _upload_dir()
    try:
        target.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    for filename, payload in files:
        name = os.path.basename(str(filename or "photo")).strip() or "photo"
        ext = os.path.splitext(name)[1].lower()
        if ext not in IMAGE_EXTS:
            results.append({"ok": False, "error": "Не изображение: " + name})
            continue
        if not payload:
            results.append({"ok": False, "error": "Пустой файл: " + name})
            continue
        safe = re.sub(r"[^\w.\- ()]+", "_", name)[:120]
        destination = target / safe
        counter = 1
        while destination.exists():
            stem, suffix = os.path.splitext(safe)
            destination = target / ("%s-%d%s" % (stem, counter, suffix))
            counter += 1
        try:
            destination.write_bytes(payload)
        except OSError as exc:
            results.append({"ok": False, "error": str(exc)})
            continue
        results.append({"ok": True, "name": destination.name})
        uploaded += 1
    scan()
    return {"ok": True, "uploaded": uploaded, "results": results}


def purge_uploads():
    if not upload_state().get("enabled"):
        return {"ok": False, "error": "Загрузка личных фото выключена"}
    state = _load()
    deleted = 0
    for photo_id, entry in list(state["photos"].items()):
        if not entry.get("uploaded"):
            continue
        path = entry.get("path") or ""
        try:
            if path and os.path.isfile(path):
                os.unlink(path)
                deleted += 1
        except OSError:
            continue
        try:
            thumb = thumb_path(photo_id)
            if thumb.is_file():
                os.unlink(thumb)
        except OSError:
            pass
        state["photos"].pop(photo_id, None)
    _save(state)
    return {"ok": True, "deleted": deleted}


# ──────────────────── редактор (лёгкий, без внешних библиотек) ────────────────────

EDITOR_HTML = """<!DOCTYPE html>
<html lang="ru"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Редактор фото</title>
<style>
  html,body{margin:0;height:100%;background:#14121c;color:#e8e6f0;
    font-family:system-ui,sans-serif;display:flex;flex-direction:column}
  .bar{display:flex;gap:8px;padding:10px;border-bottom:1px solid #2b2838;
    flex-wrap:wrap;align-items:center}
  .bar button{background:#2b2838;color:#e8e6f0;border:0;border-radius:8px;
    padding:8px 12px;cursor:pointer;font-size:13px}
  .bar button:hover{background:#3a3550}
  .bar .save{background:#7b68ee;color:#fff;margin-left:auto}
  .stage{flex:1;display:flex;align-items:center;justify-content:center;
    overflow:hidden;padding:12px}
  canvas{max-width:100%;max-height:100%;box-shadow:0 10px 30px #0008;
    background:#000;border-radius:6px}
  .hint{padding:0 12px 10px;color:#8f8aa6;font-size:12px}
  .ov{position:fixed;inset:0;background:#000a;display:none;
    align-items:center;justify-content:center;z-index:50}
  .ov.show{display:flex}
  .dlg{background:#221f30;border:1px solid #3a3550;border-radius:14px;
    padding:22px 24px;max-width:420px;width:calc(100% - 40px);
    box-shadow:0 24px 60px #0008}
  .dlg h3{margin:0 0 10px;font-size:16px}
  .dlg p{margin:0 0 18px;color:#c6c1d8;font-size:13px;line-height:1.45;
    white-space:pre-wrap;word-break:break-word}
  .dlg button{background:#7b68ee;color:#fff;border:0;border-radius:8px;
    padding:9px 18px;cursor:pointer;font-size:13px;margin-left:auto;
    display:block}
</style></head><body>
<div class="ov" id="dlgOv"><div class="dlg" role="alertdialog" aria-modal="true">
  <h3 id="dlgTitle">Ошибка</h3><p id="dlgText"></p>
  <button id="dlgOk" onclick="hideDialog()">OK</button>
</div></div>
<div class="bar">
  <button onclick="rotate(-90)">⟲ Влево</button>
  <button onclick="rotate(90)">⟳ Вправо</button>
  <button onclick="flip()">⇄ Отразить</button>
  <button onclick="resetImg()">↺ Сброс</button>
  <button class="save" onclick="save()">💾 Сохранить</button>
</div>
<div class="stage"><canvas id="canvas"></canvas></div>
<div class="hint">Изменения применяются к оригиналу после «Сохранить».</div>
<script>
var photoId = new URLSearchParams(location.search).get('photo_id') || '';
var img = new Image();
var angle = 0, flipped = false, loaded = false;
function showDialog(text, title){
  document.getElementById('dlgTitle').textContent = title || 'Ошибка';
  document.getElementById('dlgText').textContent = text;
  document.getElementById('dlgOv').classList.add('show');
}
function hideDialog(){ document.getElementById('dlgOv').classList.remove('show'); }
document.getElementById('dlgOv').addEventListener('mousedown', function(e){
  if(e.target === this) hideDialog();
});
document.addEventListener('keydown', function(e){
  if(e.key === 'Escape' && document.getElementById('dlgOv').classList.contains('show')){
    e.preventDefault(); hideDialog();
  }
});
function draw(){
  if(!loaded) return;
  var c = document.getElementById('canvas');
  var swap = Math.abs(angle) % 180 === 90;
  c.width = swap ? img.naturalHeight : img.naturalWidth;
  c.height = swap ? img.naturalWidth : img.naturalHeight;
  var ctx = c.getContext('2d');
  ctx.clearRect(0,0,c.width,c.height);
  ctx.save();
  ctx.translate(c.width/2, c.height/2);
  ctx.rotate(angle * Math.PI/180);
  if(flipped) ctx.scale(-1,1);
  ctx.drawImage(img, -img.naturalWidth/2, -img.naturalHeight/2);
  ctx.restore();
}
function rotate(deg){ angle = (angle + deg) % 360; draw(); }
function flip(){ flipped = !flipped; draw(); }
function resetImg(){ angle = 0; flipped = false; draw(); }
function save(){
  var c = document.getElementById('canvas');
  var data = c.toDataURL('image/jpeg', 0.92);
  fetch('/api/photos/save-image', {method:'POST',
    headers:{'Content-Type':'application/json'},
    body: JSON.stringify({photo_id: photoId, image_data: data})})
    .then(function(r){ return r.json(); })
    .then(function(d){
      if(d && d.ok){
        try{ parent.postMessage({type:'photo-saved', photo_id: photoId}, '*'); }catch(e){}
        location.reload();
      } else {
        showDialog('Не удалось сохранить: ' + ((d && d.error) || 'ошибка'));
      }
    })
    .catch(function(e){ showDialog('Ошибка сети: ' + e.message); });
}
img.onload = function(){ loaded = true; draw(); };
img.onerror = function(){ document.querySelector('.hint').textContent =
  'Не удалось открыть изображение'; };
img.src = '/api/photos/file/' + encodeURIComponent(photoId) + '?t=' + Date.now();
</script></body></html>"""


def editor_html():
    return EDITOR_HTML


def delete_index():
    """Удаляет индекс и миниатюры. Сами файлы на диске остаются."""
    state = _load()
    count = len(state.get("photos") or {})
    state["photos"] = {}
    for album in (state.get("albums") or {}).values():
        if isinstance(album, dict):
            album["photo_ids"] = []
    _save(state)
    try:
        import shutil as _shutil
        _shutil.rmtree(_thumb_dir(), ignore_errors=True)
    except OSError:
        pass
    return {"ok": True, "removed": count}


def autoclean(apply=False, deep=True, ignored=None):
    """Проверяет строки индекса фото; при apply убирает битые строки.

    Файлы на диске не трогаются: чистится только индекс и миниатюры.
    """
    report = {"rows": 0, "found": 0, "missing": 0, "empty": 0,
              "unreadable": 0, "deleted_rows": 0}
    state = _load()
    dropped = []
    for photo_id, entry in list((state.get("photos") or {}).items()):
        report["rows"] += 1
        path = entry.get("path") or ""
        problem = ""
        if not path or not os.path.exists(path):
            problem = "missing"
        else:
            try:
                if os.path.getsize(path) <= 0:
                    problem = "empty"
            except OSError:
                problem = "unreadable"
        if not problem and deep:
            try:
                with open(path, "rb") as fh:
                    fh.read(4096)
            except OSError:
                problem = "unreadable"
        if not problem:
            continue
        report["found"] += 1
        report[problem] = report.get(problem, 0) + 1
        if isinstance(ignored, dict):
            ignored[photo_id] = {"path": path, "problem": problem,
                                  "stamp": int(time.time())}
        if apply:
            dropped.append(photo_id)
    if apply and dropped:
        for photo_id in dropped:
            state["photos"].pop(photo_id, None)
            try:
                thumb = thumb_path(photo_id)
                if thumb.is_file():
                    os.unlink(thumb)
            except OSError:
                pass
            for album in (state.get("albums") or {}).values():
                if isinstance(album, dict) and photo_id in (album.get("photo_ids") or []):
                    album["photo_ids"] = [p for p in album["photo_ids"] if p != photo_id]
        report["deleted_rows"] = len(dropped)
        _save(state)
    return report


def save_image(photo_id, data_url):
    payload, _ = _data_url_bytes(data_url)
    if not payload:
        return {"ok": False, "error": "Пустое изображение"}
    path = file_path(photo_id)
    if not path:
        return {"ok": False, "error": "Фото не найдено"}
    Image = _pillow()
    if Image is None:
        return {"ok": False, "error": "Pillow не установлен"}
    try:
        with Image.open(io.BytesIO(payload)) as image:
            if image.mode not in ("RGB", "L"):
                image = image.convert("RGB")
            fmt = "JPEG" if os.path.splitext(path)[1].lower() in (".jpg", ".jpeg") else None
            if fmt:
                image.save(path, fmt, quality=92)
            else:
                image.save(path)
    except Exception as exc:
        return {"ok": False, "error": str(exc)}
    _make_thumb(path, str(photo_id))
    state = _load()
    entry = state["photos"].get(str(photo_id))
    if entry:
        info = _probe(path)
        entry.update({"width": info["width"], "height": info["height"],
                      "dominant_color": info["dominant_color"],
                      "mtime": os.path.getmtime(path),
                      "file_size": os.path.getsize(path),
                      "has_thumbnail": thumb_path(str(photo_id)).is_file()})
        _save(state)
    return {"ok": True}
