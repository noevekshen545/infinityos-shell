"""Быстрые заметки: JSON-хранилище для панели Shift+Space и мини-окна.

Почему отдельное хранилище, а не таблица notes: быстрая заметка живёт до
момента, когда её «повышают» до настоящей заметки. Держать её в SQLite с
FTS/историей/папками дороже, чем нужно, а список должен открываться мгновенно.

Контракт (`static/js/quick_notes_ui.js`):

* `GET  /api/quick-notes`           -> `{ok, notes: [{id, text, pinned, created, updated}]}`
* `POST /api/quick-notes/save`      -> `{ok: true, note}`; `{text}` или `{id, text}`
* `POST /api/quick-notes/pin`       -> `{ok: true}`; `{id, pinned}`
* `POST /api/quick-notes/delete`    -> `{ok: true}`; `{id}`
* `POST /api/quick-notes/to-note`   -> `{ok: true, note_id}`; `{id}`

Запись атомарная (tmp + os.replace): сбой посреди сохранения не портит файл.
"""
import json
import math
import os
import threading
import time
import uuid

from . import core

MAX_TEXT = 20_000
MAX_NOTES = 500

_LOCK = threading.Lock()
_PATH = core.DATA_DIR / "quick_notes.json"


def _timestamp(value, fallback):
    try:
        number = float(value or 0)
    except (TypeError, ValueError):
        return fallback
    return number if math.isfinite(number) and number else fallback


def _read():
    try:
        data = json.loads(_PATH.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    notes = data.get("notes") if isinstance(data, dict) else data
    if not isinstance(notes, list):
        return []
    cleaned = []
    for item in notes:
        if not isinstance(item, dict):
            continue
        text = str(item.get("text") or "").strip()
        if not text:
            continue
        cleaned.append({
            "id": str(item.get("id") or uuid.uuid4().hex[:12]),
            "text": text[:MAX_TEXT],
            "pinned": bool(item.get("pinned")),
            "created": _timestamp(item.get("created"), time.time()),
            "updated": _timestamp(item.get("updated"), time.time()),
        })
    return cleaned


def _write(notes):
    core.DATA_DIR.mkdir(parents=True, exist_ok=True)
    tmp = _PATH.with_name("%s.%d.%d.tmp" % (
        _PATH.name, os.getpid(), threading.get_ident()))
    payload = json.dumps({"version": 1, "notes": notes}, ensure_ascii=False)
    try:
        tmp.write_text(payload, encoding="utf-8")
        os.replace(tmp, _PATH)
    finally:
        try:
            tmp.unlink()
        except OSError:
            pass


def _sorted(notes):
    # Закреплённые сверху, дальше — по времени изменения.
    return sorted(notes, key=lambda n: (not n["pinned"], -n["updated"]))


def list_notes():
    with _LOCK:
        return _sorted(_read())


def _find(notes, note_id):
    note_id = str(note_id or "")
    for index, note in enumerate(notes):
        if note["id"] == note_id:
            return index, note
    return None, None


def save(text, note_id=""):
    text = str(text or "").strip()
    if not text:
        return {"ok": False, "error": "Пустая заметка"}
    text = text[:MAX_TEXT]
    with _LOCK:
        notes = _read()
        index, note = _find(notes, note_id)
        if note is None:
            if len(notes) >= MAX_NOTES:
                return {"ok": False, "error": "Слишком много быстрых заметок"}
            now = time.time()
            note = {"id": uuid.uuid4().hex[:12], "text": text, "pinned": False,
                    "created": now, "updated": now}
            notes.append(note)
        else:
            note["text"] = text
            note["updated"] = time.time()
        _write(notes)
        return {"ok": True, "note": note}


def pin(note_id, pinned=True):
    with _LOCK:
        notes = _read()
        _index, note = _find(notes, note_id)
        if note is None:
            return {"ok": False, "error": "Заметка не найдена"}
        note["pinned"] = bool(pinned)
        note["updated"] = time.time()
        _write(notes)
        return {"ok": True}


def delete(note_id):
    with _LOCK:
        notes = _read()
        index, _note = _find(notes, note_id)
        if index is None:
            return {"ok": False, "error": "Заметка не найдена"}
        notes.pop(index)
        _write(notes)
        return {"ok": True}


def to_note(note_id):
    """Переносит быструю заметку в обычные заметки и убирает из списка."""
    from . import notes as notes_mod
    with _LOCK:
        items = _read()
        index, item = _find(items, note_id)
        if item is None:
            return {"ok": False, "error": "Заметка не найдена"}
        text = item["text"]
        title = text.splitlines()[0].strip()[:80] or "Быстрая заметка"
        created = notes_mod.create_note(title=title, body=text, folder="inbox")
        if not created or not created.get("id"):
            return {"ok": False, "error": "Не удалось создать заметку"}
        items.pop(index)
        _write(items)
        return {"ok": True, "note_id": created["id"]}
