"""Заметки: SQLite + FTS5, папки, теги, версии, комментарии и вложения.

Модуль повторяет API эталонной Infinity Search: дерево папок, карточки,
поиск, теги, редактор, история версий, комментарии к фрагментам текста и
галерея вложений. Хранилище — локальная SQLite-база образа, без сети.
"""
import hashlib
import json
import os
import re
import shutil
import sqlite3
import threading
import time
import urllib.parse
from pathlib import Path

from .core import DATA_DIR, ensure_dirs

_local = threading.local()
# Notes DB initialisation is per-thread (sqlite connections cannot be shared),
# but the schema migration is shared.  Two threads opening their first
# connection at the same time used to race on `ALTER TABLE ... ADD COLUMN ord`
# and one of them surfaced "duplicate column name: ord" to the notes app.
_DB_LOCK = threading.Lock()
# Check-then-create for the daily note is not atomic in SQLite without a
# unique index; serialize it in-process so a double click does not create two.
_DAILY_LOCK = threading.Lock()
_SCHEMA = """
CREATE TABLE IF NOT EXISTS notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    folder TEXT NOT NULL DEFAULT '',
    tags TEXT NOT NULL DEFAULT '',
    pinned INTEGER NOT NULL DEFAULT 0,
    created REAL NOT NULL,
    updated REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS notes_folder ON notes(folder);
CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(
    title, body, tags, content='notes', content_rowid='id'
);
CREATE TRIGGER IF NOT EXISTS notes_ai AFTER INSERT ON notes BEGIN
    INSERT INTO notes_fts(rowid, title, body, tags) VALUES (new.id, new.title, new.body, new.tags);
END;
CREATE TRIGGER IF NOT EXISTS notes_ad AFTER DELETE ON notes BEGIN
    INSERT INTO notes_fts(notes_fts, rowid, title, body, tags) VALUES ('delete', old.id, old.title, old.body, old.tags);
END;
CREATE TRIGGER IF NOT EXISTS notes_au AFTER UPDATE ON notes BEGIN
    INSERT INTO notes_fts(notes_fts, rowid, title, body, tags) VALUES ('delete', old.id, old.title, old.body, old.tags);
    INSERT INTO notes_fts(rowid, title, body, tags) VALUES (new.id, new.title, new.body, new.tags);
END;
CREATE TABLE IF NOT EXISTS note_folders (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    parent_id TEXT NOT NULL DEFAULT '',
    icon TEXT NOT NULL DEFAULT '',
    created REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS note_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    note_id INTEGER NOT NULL,
    num INTEGER NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL DEFAULT '',
    folder TEXT NOT NULL DEFAULT '',
    time REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS note_comments (
    id TEXT PRIMARY KEY,
    note_id INTEGER NOT NULL,
    selected_text TEXT NOT NULL DEFAULT '',
    comment TEXT NOT NULL DEFAULT '',
    anchor_id TEXT NOT NULL DEFAULT '',
    created REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS note_links (
    note_id INTEGER NOT NULL,
    target_id INTEGER NOT NULL,
    created REAL NOT NULL,
    PRIMARY KEY (note_id, target_id)
);
"""

ATTACH_DIR = Path(os.environ.get("INFINITY_NOTES_ATTACH")
                  or (DATA_DIR / "notes_attachments"))
IMAGE_EXT = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".bmp", ".avif"}
# Маркер «поле не передано»: отличаем частичное обновление от явной очистки.
_UNSET = object()


_EXTRA_COLUMNS = (
    ("favorite", "INTEGER NOT NULL DEFAULT 0"),
    ("archived", "INTEGER NOT NULL DEFAULT 0"),
    ("trashed", "INTEGER NOT NULL DEFAULT 0"),
    ("trashed_at", "REAL NOT NULL DEFAULT 0"),
    ("daily", "TEXT NOT NULL DEFAULT ''"),
    ("ord", "REAL NOT NULL DEFAULT 0"),
    ("frontmatter", "TEXT NOT NULL DEFAULT ''"),
    # Сцена Excalidraw и таблица Luckysheet живут отдельно от текста заметки:
    # раньше они приходили в /api/notes/save и молча терялись.
    ("scene", "TEXT NOT NULL DEFAULT ''"),
    ("sheet", "TEXT NOT NULL DEFAULT ''"),
)


def _db():
    conn = getattr(_local, "conn", None)
    if conn is None:
        ensure_dirs()
        # WAL + a matching busy timeout keep readers and writers from
        # surfacing "database is locked" while another thread saves a large
        # scene/sheet.  The explicit timeout is also used by migration.
        conn = sqlite3.connect(DATA_DIR / "notes.db", timeout=30)
        conn.row_factory = sqlite3.Row
        try:
            with _DB_LOCK:
                conn.execute("PRAGMA journal_mode=WAL")
                conn.execute("PRAGMA synchronous=NORMAL")
                conn.execute("PRAGMA busy_timeout=30000")
                schema_version = conn.execute(
                    "PRAGMA user_version").fetchone()[0]
                conn.executescript(_SCHEMA)
                # Мягкая миграция: базы прошлых сборок не знают про избранное,
                # архив, корзину и ручной порядок.
                have = {r["name"] for r in conn.execute("PRAGMA table_info(notes)")}
                for name, ddl in _EXTRA_COLUMNS:
                    if name not in have:
                        try:
                            conn.execute("ALTER TABLE notes ADD COLUMN %s %s" % (name, ddl))
                        except sqlite3.OperationalError as exc:
                            # Another process may have migrated the shared file
                            # between our PRAGMA and ALTER.
                            if "duplicate column name" not in str(exc).lower():
                                raise
                # External-content FTS5 tables do not index rows that existed
                # before the virtual table was created.  Rebuild once for old
                # databases and remember it in user_version.
                if schema_version < 1:
                    conn.execute(
                        "INSERT INTO notes_fts(notes_fts) VALUES('rebuild')")
                    conn.execute("PRAGMA user_version = 1")
                conn.commit()
        except Exception:
            # A persistent schema error (for example missing FTS5) must not
            # leak one connection per failed request.
            try:
                conn.close()
            except Exception:
                pass
            raise
        _local.conn = conn
    return conn


# ─────────────────────────────── базовые заметки ───────────────────────────────
def _row(row):
    data = dict(row)
    data["tags"] = [t for t in (data.get("tags") or "").split(",") if t]
    data["pinned"] = bool(data.get("pinned"))
    data["favorite"] = bool(data.get("favorite"))
    data["archived"] = bool(data.get("archived"))
    data["trashed"] = bool(data.get("trashed"))
    raw_fm = data.pop("frontmatter", "") or ""
    try:
        fm = json.loads(raw_fm) if raw_fm else {}
    except ValueError:
        fm = {}
    data["frontmatter"] = fm if isinstance(fm, dict) else {}
    data["order"] = data.pop("ord", 0) or 0
    raw_scene = data.pop("scene", "") or ""
    try:
        scene = json.loads(raw_scene) if raw_scene else None
    except ValueError:
        scene = None
    data["scene"] = scene if isinstance(scene, dict) else None
    raw_sheet = data.pop("sheet", "") or ""
    try:
        sheet = json.loads(raw_sheet) if raw_sheet else None
    except ValueError:
        sheet = None
    data["sheet"] = sheet if isinstance(sheet, (list, dict)) else None
    return data


def _fts_query(text):
    words = [w for w in "".join(c if c.isalnum() or c in " -_" else " " for c in text).split() if w]
    return " ".join('"' + w.replace('"', '""') + '"*' for w in words)


def _norm_folder(folder):
    folder = str(folder or "").strip().strip("/")
    return folder or "inbox"


def _store_folder(folder):
    folder = str(folder or "").strip().strip("/")
    return "" if folder in ("", "inbox", "all") else folder


def _like_escape(value):
    """Escape LIKE metacharacters so a folder/tag named A_B is not A?B."""
    return (str(value).replace("\\", "\\\\")
            .replace("%", "\\%").replace("_", "\\_"))


def _json_text(value):
    if value is None:
        return ""
    if isinstance(value, (dict, list)):
        try:
            return json.dumps(value, ensure_ascii=False)
        except (TypeError, ValueError):
            return ""
    return str(value)


def _parse_frontmatter_header(body):
    """Return YAML frontmatter as a dict, or None when there is no header.

    This intentionally implements the simple ``key: value`` subset used by the
    editor.  It returns None for text without a leading header so an unrelated
    save does not clear an existing frontmatter column.
    """
    lines = str(body or "").splitlines()
    if not lines or lines[0].strip() != "---":
        return None
    end = next((i for i in range(1, len(lines))
                if lines[i].strip() in ("---", "...")), None)
    if end is None:
        return None
    props = {}
    for line in lines[1:end]:
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        key, sep, value = line.partition(":")
        if not sep or not key.strip():
            continue
        value = value.strip()
        if (len(value) >= 2 and value[0] == value[-1]
                and value[0] in ("'", '"')):
            value = value[1:-1]
        props[key.strip()] = value
    return props


def _replace_frontmatter_header(body, props, remove_empty=False):
    """Keep the visible YAML header in sync with the frontmatter column."""
    original = str(body or "")
    lines = original.splitlines()
    if lines and lines[0].strip() == "---":
        end = next((i for i in range(1, len(lines))
                    if lines[i].strip() in ("---", "...")), None)
        if end is not None:
            lines = lines[end + 1:]
    props = props or {}
    if not props:
        # A plain merge with no properties must not erase a manually written
        # header.  set_property() passes remove_empty=True when the last
        # property is deliberately deleted.
        return "\n".join(lines) if remove_empty else original
    header = ["---"]
    for key, value in (props or {}).items():
        if isinstance(value, (dict, list)):
            value = json.dumps(value, ensure_ascii=False)
        else:
            value = str(value if value is not None else "").replace("\n", " ")
        header.append("%s: %s" % (key, value))
    header.append("---")
    return "\n".join(header + lines)


def _folder_exists(db, path):
    if not path:
        return False
    if db.execute("SELECT 1 FROM note_folders WHERE id = ? LIMIT 1",
                  (path,)).fetchone():
        return True
    return bool(db.execute("SELECT 1 FROM notes WHERE folder = ? LIMIT 1",
                           (path,)).fetchone())


def _page(limit, offset):
    try:
        limit = int(limit)
    except (TypeError, ValueError):
        limit = 500
    if limit <= 0:
        return "", []
    try:
        offset = max(0, int(offset))
    except (TypeError, ValueError):
        offset = 0
    return " LIMIT ? OFFSET ?", [limit, offset]


def list_notes(folder=None, query=None, tag=None, sort=None, view=None,
               limit=500, offset=0):
    db = _db()
    order = {
        "created": "n.created DESC",
        "title": "n.title COLLATE NOCASE ASC",
        "folder": "n.folder COLLATE NOCASE ASC, n.title COLLATE NOCASE ASC",
        "updated": "n.updated DESC",
        "size": "LENGTH(n.body) DESC",
        "manual": "n.ord ASC, n.updated DESC",
    }.get(sort or "", "n.pinned DESC, n.updated DESC")
    view = view or "active"
    if view not in ("active", "favorites", "pinned", "archived",
                    "trashed", "all"):
        view = "active"
    where, params = [], []
    if view == "active":
        where.append("n.archived = 0 AND n.trashed = 0")
    elif view == "favorites":
        where.append("n.favorite = 1 AND n.trashed = 0")
    elif view == "pinned":
        where.append("n.pinned = 1 AND n.trashed = 0")
    elif view == "archived":
        where.append("n.archived = 1 AND n.trashed = 0")
    elif view == "trashed":
        where.append("n.trashed = 1")
    elif view == "all":
        pass
    if query:
        match = _fts_query(query)
        if not match:
            return []
        sql = ("SELECT n.* FROM notes_fts f JOIN notes n ON n.id = f.rowid "
               "WHERE notes_fts MATCH ?")
        params = [match]
        if where:
            sql += " AND " + " AND ".join(where)
        page_sql, page_params = _page(limit, offset)
        rows = db.execute(sql + f" ORDER BY {order}" + page_sql,
                          list(params) + page_params).fetchall()
    elif tag:
        sql = ("SELECT n.* FROM notes n "
               "WHERE ',' || n.tags || ',' LIKE ? ESCAPE '\\'")
        params = ["%," + _like_escape(tag) + ",%"]
        if where:
            sql += " AND " + " AND ".join(where)
        page_sql, page_params = _page(limit, offset)
        rows = db.execute(sql + f" ORDER BY {order}" + page_sql,
                          list(params) + page_params).fetchall()
    elif folder is not None and str(folder) not in ("all", ""):
        stored = _store_folder(folder)
        if stored:
            sql = ("SELECT * FROM notes n WHERE (n.folder = ? "
                   "OR n.folder LIKE ? ESCAPE '\\')")
            params = [stored, _like_escape(stored) + "/%"]
        else:
            sql = ("SELECT * FROM notes n WHERE (n.folder = '' "
                   "OR n.folder = 'inbox')")
            params = []
        if where:
            sql += " AND " + " AND ".join(where)
        page_sql, page_params = _page(limit, offset)
        rows = db.execute(sql + f" ORDER BY {order}" + page_sql,
                          list(params) + page_params).fetchall()
    else:
        sql = "SELECT * FROM notes n"
        if where:
            sql += " WHERE " + " AND ".join(where)
        page_sql, page_params = _page(limit, offset)
        rows = db.execute(sql + f" ORDER BY {order}" + page_sql,
                          page_params).fetchall()
    return [_row(r) for r in rows]


def get_note(note_id):
    row = _db().execute("SELECT * FROM notes WHERE id = ?", (note_id,)).fetchone()
    return _row(row) if row else None


def create_note(title="", body="", folder="", tags=None, created=None):
    now = time.time()
    tags_text = ",".join(t or "" for t in (tags or []))
    stored = _store_folder(folder)
    db = _db()
    cur = db.execute(
        "INSERT INTO notes(title, body, folder, tags, created, updated) VALUES (?,?,?,?,?,?)",
        (title, body, stored, tags_text, float(created or now), now),
    )
    db.commit()
    if stored:
        _register_folder(stored)
    return get_note(cur.lastrowid)


def update_note(note_id, title=None, body=None, folder=None, tags=None, pinned=None,
                scene=_UNSET, sheet=_UNSET, frontmatter=_UNSET):
    """Update only the fields that were passed.

    The previous implementation read the whole row and wrote all fields back.
    A text autosave and a scene/sheet autosave running at the same time could
    therefore overwrite each other with stale values.
    """
    if get_note(note_id) is None:
        return None
    sets = ["updated = ?"]
    params = [time.time()]
    if title is not None:
        sets.append("title = ?")
        params.append(title)
    if body is not None:
        sets.append("body = ?")
        params.append(body)
    stored = None
    if folder is not None:
        stored = _store_folder(folder)
        sets.append("folder = ?")
        params.append(stored)
    if tags is not None:
        if isinstance(tags, str) or not isinstance(tags, (list, tuple)):
            tags = [tags]
        sets.append("tags = ?")
        params.append(",".join(str(t or "") for t in tags))
    if pinned is not None:
        sets.append("pinned = ?")
        params.append(int(bool(pinned)))
    if scene is not _UNSET:
        sets.append("scene = ?")
        params.append(_json_text(scene))
    if sheet is not _UNSET:
        sets.append("sheet = ?")
        params.append(_json_text(sheet))
    if frontmatter is not _UNSET:
        sets.append("frontmatter = ?")
        if isinstance(frontmatter, dict):
            params.append(json.dumps(frontmatter, ensure_ascii=False))
        elif frontmatter is None:
            params.append("{}")
        else:
            params.append(str(frontmatter))
    db = _db()
    db.execute("UPDATE notes SET " + ", ".join(sets) + " WHERE id = ?",
               params + [note_id])
    db.commit()
    if stored:
        _register_folder(stored)
    return get_note(note_id)


def delete_note(note_id):
    db = _db()
    db.execute("DELETE FROM notes WHERE id = ?", (note_id,))
    db.execute("DELETE FROM note_versions WHERE note_id = ?", (note_id,))
    db.execute("DELETE FROM note_comments WHERE note_id = ?", (note_id,))
    db.execute("DELETE FROM note_links WHERE note_id = ? OR target_id = ?",
               (note_id, note_id))
    db.commit()
    try:
        shutil.rmtree(_note_dir(note_id), ignore_errors=True)
    except (OSError, ValueError):
        pass
    return True


# ─────────────────────────────── папки ───────────────────────────────
def _register_folder(path):
    path = str(path or "").strip().strip("/")
    if not path:
        return
    parent, _, name = path.rpartition("/")
    db = _db()
    db.execute(
        "INSERT OR IGNORE INTO note_folders(id, name, parent_id, icon, created) "
        "VALUES (?,?,?,?,?)", (path, name or path, parent, "", time.time()))
    db.commit()


def folder_names():
    """Список папок для выпадающего меню редактора (как в эталоне)."""
    names = set()
    db = _db()
    for row in db.execute("SELECT folder FROM notes").fetchall():
        if row["folder"]:
            names.add(row["folder"])
    for row in db.execute("SELECT id FROM note_folders").fetchall():
        if row["id"]:
            names.add(row["id"])
    return ["all", "inbox"] + sorted(names, key=lambda s: s.lower())


def folders():
    counts = {}
    for row in _db().execute("SELECT folder, COUNT(*) AS count FROM notes GROUP BY folder"):
        counts[_norm_folder(row["folder"])] = row["count"]
    return [{"name": name, "count": count} for name, count in counts.items()]


def tree():
    """Дерево папок: id — полный путь («Работа/Планы»)."""
    db = _db()
    counts = {}
    for row in db.execute("SELECT folder, COUNT(*) AS count FROM notes GROUP BY folder"):
        counts[_norm_folder(row["folder"])] = row["count"]
    paths = set()
    for row in db.execute("SELECT id FROM note_folders").fetchall():
        if row["id"]:
            paths.add(row["id"])
    for name in counts:
        if name != "inbox":
            paths.add(name)

    root = {}
    for path in sorted(paths):
        node = root
        parts = [p for p in path.split("/") if p]
        for part in parts:
            entry = node.setdefault(part, {"children": {}})
            node = entry["children"]
    total = sum(counts.values())

    def build(node, prefix):
        out = []
        for name in sorted(node, key=lambda s: s.lower()):
            full = prefix + "/" + name if prefix else name
            children = build(node[name]["children"], full)
            own = counts.get(full, 0)
            out.append({
                "id": full,
                "name": name,
                "icon": "",
                "count": own + sum(c["count"] for c in children),
                "children": children,
            })
        return out

    result = [{
        "id": "inbox",
        "name": "Входящие",
        "icon": "📥",
        "count": counts.get("inbox", 0),
        "children": [],
    }]
    result.extend(build(root, ""))
    # «Все заметки» считается отдельно в интерфейсе; total оставляем для полноты.
    _ = total
    return result


def tree_create(name, parent_id=""):
    name = str(name or "").strip().strip("/")
    if not name:
        return {"ok": False, "error": "Название обязательно"}
    parent_id = str(parent_id or "").strip().strip("/")
    if parent_id == "all":
        parent_id = ""
    full = parent_id + "/" + name if parent_id else name
    _register_folder(full)
    return {"ok": True, "id": full}


def _replace_prefix(value, old, new):
    if value == old:
        return new
    if old and value.startswith(old + "/"):
        return new + value[len(old):]
    return value


def tree_rename(folder_id, name):
    folder_id = str(folder_id or "").strip().strip("/")
    name = str(name or "").strip().strip("/")
    if not folder_id or not name:
        return {"ok": False, "error": "Нужны id и название"}
    parent = folder_id.rpartition("/")[0]
    new_id = parent + "/" + name if parent else name
    if new_id == folder_id:
        return {"ok": True, "id": new_id}
    db = _db()
    if _folder_exists(db, new_id):
        return {"ok": False, "error": "Папка уже существует"}
    try:
        rows = db.execute("SELECT id, folder FROM notes").fetchall()
        for row in rows:
            folder = _replace_prefix(row["folder"], folder_id, new_id)
            if folder != row["folder"]:
                db.execute("UPDATE notes SET folder = ? WHERE id = ?", (folder, row["id"]))
        for row in db.execute("SELECT id FROM note_folders").fetchall():
            old = row["id"]
            new = _replace_prefix(old, folder_id, new_id)
            if new != old:
                parent2, _, base = new.rpartition("/")
                db.execute("UPDATE note_folders SET id=?, name=?, parent_id=? WHERE id=?",
                           (new, base, parent2, old))
        db.commit()
    except Exception:
        db.rollback()
        raise
    return {"ok": True, "id": new_id}


def tree_delete(folder_id):
    folder_id = str(folder_id or "").strip().strip("/")
    if not folder_id:
        return {"ok": False, "error": "Нужен id"}
    db = _db()
    try:
        rows = db.execute("SELECT id, folder FROM notes").fetchall()
        for row in rows:
            folder = row["folder"]
            if folder == folder_id or folder.startswith(folder_id + "/"):
                db.execute("UPDATE notes SET folder = '' WHERE id = ?", (row["id"],))
        db.execute("DELETE FROM note_folders WHERE id = ? OR id LIKE ? ESCAPE '\\'",
                   (folder_id, _like_escape(folder_id) + "/%"))
        db.commit()
    except Exception:
        db.rollback()
        raise
    return {"ok": True}


# ─────────────────────────────── выдача для интерфейса ───────────────────────────────
def _preview(text, limit=400):
    text = re.sub(r"```[\s\S]*?```", " ", text or "")
    text = re.sub(r"[#>*_`~\[\]|]", " ", text)
    return re.sub(r"\s+", " ", text).strip()[:limit]


def _image_url(note_id):
    try:
        base = _note_dir(note_id)
        if base.is_dir():
            for item in base.iterdir():
                if item.is_file() and item.suffix.lower() in IMAGE_EXT:
                    return "/api/notes/attachment?note=%s&file=%s" % (
                        urllib.parse.quote(str(note_id)), urllib.parse.quote(item.name))
    except OSError:
        pass
    return ""


def article(note):
    folder = _norm_folder(note.get("folder"))
    content = note.get("body") or ""
    words = len(content.split())
    updated = note.get("updated") or 0
    return {
        "id": str(note.get("id")),
        "title": note.get("title") or "",
        "preview": _preview(content),
        "description": _preview(content, 240),
        "folder": folder,
        "tags": note.get("tags") or [],
        "order": note.get("order") or 0,
        "created": note.get("created") or 0,
        "updated": updated,
        "modified": time.strftime("%Y-%m-%d", time.localtime(updated)) if updated else "",
        "word_count": words,
        "favorite": bool(note.get("favorite")),
        "pinned": bool(note.get("pinned")),
        "archived": bool(note.get("archived")),
        "trashed": bool(note.get("trashed")),
        "trashed_at": note.get("trashed_at") or 0,
        "frontmatter": note.get("frontmatter") or {},
        "links": [],
        "daily": note.get("daily") or "",
        "image_url": _image_url(note.get("id")),
        # Совместимость с «Книгами»: те же данные в их формате.
        "content": content,
        "updated_at": int(updated),
        "created_at": int(note.get("created") or 0),
    }


def list_articles(folder=None, sort=None, view=None):
    return [article(n) for n in list_notes(folder=folder, sort=sort, view=view)]


def search_articles(query):
    return [article(n) for n in list_notes(query=query)]


def by_tag(tag):
    return [article(n) for n in list_notes(tag=tag)]


def get_full(note_id):
    note = get_note(note_id)
    if not note:
        return {"error": "not found"}
    data = article(note)
    # Сцену и таблицу отдаём только при открытии конкретной заметки: в списках
    # они не нужны и весят мегабайты.
    data["scene"] = note.get("scene")
    data["sheet"] = note.get("sheet")
    return data


def save_note(payload):
    note_id = payload.get("id")
    has_title = "title" in payload and payload.get("title") is not None
    has_content = "content" in payload or "body" in payload
    content = payload.get("content")
    if content is None:
        content = payload.get("body")
    scene = payload["scene"] if "scene" in payload else _UNSET
    sheet = payload["sheet"] if "sheet" in payload else _UNSET
    frontmatter = (payload["frontmatter"] if "frontmatter" in payload
                   else _UNSET)
    folder = payload.get("folder")
    tags = payload.get("tags")
    if tags is not None and not isinstance(tags, list):
        tags = [str(tags)]
    if frontmatter is _UNSET and has_content:
        parsed_frontmatter = _parse_frontmatter_header(
            content if content is not None else payload.get("body") or "")
        if parsed_frontmatter is not None:
            frontmatter = parsed_frontmatter
    deduplicated = False
    if note_id not in (None, ""):
        # Частичное обновление: страница сохраняет только сцену
        # ({id, scene}) или только текст, не передавая остальные поля.
        fields = {"folder": folder}
        if has_title:
            fields["title"] = str(payload.get("title") or "").strip() or "Без названия"
        if has_content:
            fields["body"] = "" if content is None else str(content)
        if tags is not None:
            fields["tags"] = tags
        if scene is not _UNSET:
            fields["scene"] = scene
        if sheet is not _UNSET:
            fields["sheet"] = sheet
        if frontmatter is not _UNSET:
            fields["frontmatter"] = frontmatter
        try:
            note = update_note(int(note_id), **fields)
        except (TypeError, ValueError):
            note = None
    else:
        title = (str(payload.get("title") or "").strip() or "Без названия")
        body_text = "" if content is None else str(content)
        stored_folder = _store_folder(folder or "inbox")
        # Повторная отправка того же фрагмента (двойной клик, повторное
        # нажатие «В заметки») не должна плодить копии: ищем такую же
        # заметку в той же папке за последние две минуты.
        try:
            row = _db().execute(
                "SELECT * FROM notes WHERE title = ? AND body = ? AND folder = ?"
                " AND created >= ? ORDER BY id DESC LIMIT 1",
                (title, body_text, stored_folder, time.time() - 120),
            ).fetchone()
        except sqlite3.Error:
            row = None
        if row:
            note = get_note(row["id"])
            deduplicated = True
        else:
            note = create_note(title, body_text, folder or "inbox", tags or [],
                               created=payload.get("created"))
            extra = {}
            if scene is not _UNSET:
                extra["scene"] = scene
            if sheet is not _UNSET:
                extra["sheet"] = sheet
            if frontmatter is not _UNSET:
                extra["frontmatter"] = frontmatter
            if note and extra:
                note = update_note(int(note["id"]), **extra)
    if not note:
        return {"ok": False, "error": "not found"}
    if not deduplicated and note_id in (None, "") and any(t in ("book", "zim") for t in (tags or [])):
        try:
            from . import notifications
            source = "ZIM" if "zim" in (tags or []) else "книги"
            notifications.push(
                "Заметка из " + source, title, app="notes", level="success",
                icon="notebook",
                action={"app": "notes", "params": "?open=" + str(note["id"])})
        except Exception:
            pass
    # Автоиндексация в базу знаний: только если включена в настройках и
    # заметка попадает в выбранную папку. Делаем best-effort в фоне, чтобы
    # сохранение не ждало эмбеддингов.
    try:
        from . import knowledge as knowledge_mod
        if knowledge_mod.note_allowed(note) and knowledge_mod.refresh_on_save():
            threading.Thread(
                target=knowledge_mod.index_note,
                args=(str(note["id"]), note), daemon=True,
                name="kb-note-index").start()
    except Exception:
        pass
    return {"ok": True, "id": str(note["id"]), "note": article(note),
            "deduplicated": deduplicated}


def move_note(note_id, folder):
    try:
        note = update_note(int(note_id), folder=folder)
    except (TypeError, ValueError):
        note = None
    return {"ok": bool(note)}


def delete_note_api(note_id):
    try:
        delete_note(int(note_id))
    except (TypeError, ValueError):
        return {"ok": False}
    return {"ok": True}


# ─────────────────────── частичное обновление / корзина ───────────────────────
def _note_id(value):
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def patch_note(note_id, patch):
    """Частично обновить заметку: звезда, пин, архив, порядок, свойства."""
    nid = _note_id(note_id)
    if nid is None:
        return {"ok": False, "error": "Заметка не найдена"}
    patch = patch or {}
    note = get_note(nid)
    if not note:
        return {"ok": False, "error": "Заметка не найдена"}

    known = {"title", "content", "folder", "tags", "favorite", "pinned",
             "archived", "trashed", "daily", "order", "frontmatter"}
    data = {k: v for k, v in patch.items() if k in known}
    if not data:
        return {"ok": True, "id": str(nid), "note": article(note)}

    sets, params = [], []
    folder = None
    if "title" in data:
        sets.append("title = ?")
        params.append(str(data["title"] or "Без названия"))
    if "content" in data:
        sets.append("body = ?")
        params.append(str(data["content"] or ""))
    if "folder" in data:
        folder = _store_folder(data["folder"])
        sets.append("folder = ?")
        params.append(folder)
    if "tags" in data and isinstance(data["tags"], list):
        sets.append("tags = ?")
        params.append(",".join(str(t) for t in data["tags"]))
    for flag in ("pinned", "favorite", "archived"):
        if flag in data:
            sets.append("%s = ?" % flag)
            params.append(int(bool(data[flag])))
    if "trashed" in data:
        sets.append("trashed = ?")
        params.append(int(bool(data["trashed"])))
        sets.append("trashed_at = ?")
        params.append(time.time() if data["trashed"] else 0)
    if "daily" in data:
        sets.append("daily = ?")
        params.append(str(data["daily"] or ""))
    if "order" in data:
        try:
            order = float(data["order"] or 0)
        except (TypeError, ValueError):
            order = 0
        sets.append("ord = ?")
        params.append(order)
    if "frontmatter" in data and isinstance(data["frontmatter"], dict):
        sets.append("frontmatter = ?")
        params.append(json.dumps(data["frontmatter"], ensure_ascii=False))
    sets.append("updated = ?")
    params.append(time.time())

    db = _db()
    db.execute("UPDATE notes SET " + ", ".join(sets) + " WHERE id = ?",
               params + [nid])
    db.commit()
    updated = get_note(nid)
    if not updated:
        return {"ok": False, "error": "Заметка не найдена"}
    if folder:
        _register_folder(folder)
    return {"ok": True, "id": str(nid), "note": article(updated)}


def trash_note(note_id):
    return patch_note(note_id, {"trashed": True, "archived": False})


def restore_note(note_id):
    return patch_note(note_id, {"trashed": False})


def empty_trash():
    db = _db()
    rows = db.execute("SELECT id FROM notes WHERE trashed = 1").fetchall()
    for row in rows:
        delete_note(row["id"])
    return {"ok": True, "removed": len(rows)}


def reorder_notes(ids):
    if not isinstance(ids, list):
        return {"ok": False, "error": "Нужен список ids"}
    db = _db()
    changed = 0
    for index, value in enumerate(ids):
        nid = _note_id(value)
        if nid is None:
            continue
        cur = db.execute("UPDATE notes SET ord = ? WHERE id = ? AND ord != ?",
                         (index + 1, nid, index + 1))
        changed += cur.rowcount
    db.commit()
    return {"ok": True, "changed": changed}


def merge_notes(source_id, target_id, separator="\n\n---\n\n", trash_source=True):
    src_id, dst_id = _note_id(source_id), _note_id(target_id)
    if src_id is None or dst_id is None:
        return {"ok": False, "error": "Заметка не найдена"}
    if src_id == dst_id:
        return {"ok": False, "error": "Нельзя слить заметку саму с собой"}
    src, dst = get_note(src_id), get_note(dst_id)
    if not src or not dst:
        return {"ok": False, "error": "Заметка не найдена"}
    sep = separator if isinstance(separator, str) else "\n\n---\n\n"
    body = (dst["body"] or "").rstrip()
    extra = (src["body"] or "").strip()
    content = body + sep + extra if body and extra else (body or extra)
    tags, seen = [], set()
    for tag in list(dst["tags"]) + list(src["tags"]):
        key = str(tag).lower()
        if key and key not in seen:
            seen.add(key)
            tags.append(str(tag))
    props = dict(src.get("frontmatter") or {})
    props.update(dst.get("frontmatter") or {})
    # One column-scoped write for body/tags/frontmatter; keep the visible YAML
    # header consistent with the merged properties.
    update_note(dst_id, body=_replace_frontmatter_header(content, props),
                tags=tags, frontmatter=props)
    if trash_source:
        trash_note(src_id)
    return {"ok": True, "id": str(dst_id), "words": len(content.split()),
            "trashed_source": bool(trash_source)}


def set_property(note_id, key, value):
    nid = _note_id(note_id)
    if nid is None or not key:
        return {"ok": False, "error": "Заметка или свойство не найдены"}
    note = get_note(nid)
    if not note:
        return {"ok": False, "error": "Заметка не найдена"}
    props = dict(note.get("frontmatter") or {})
    if value is None:
        props.pop(key, None)
    else:
        props[key] = value
    # Keep the YAML header in the visible body in sync with the JSON column.
    # The editor reads the header from the body and save_note() parses it back,
    # so both directions now use the same source text.
    body = _replace_frontmatter_header(
        note.get("body") or "", props, remove_empty=True)
    patch_note(nid, {"frontmatter": props, "content": body})
    return {"ok": True, "id": str(nid), "properties": props,
            "headings": outline(nid)["headings"]}


# ─────────────────────────────── теги / статистика ───────────────────────────────
def tags():
    counts = {}
    for row in _db().execute("SELECT tags FROM notes").fetchall():
        for tag in (row["tags"] or "").split(","):
            tag = tag.strip()
            if tag:
                counts[tag] = counts.get(tag, 0) + 1
    return [{"name": name, "count": count}
            for name, count in sorted(counts.items(), key=lambda kv: (-kv[1], kv[0].lower()))]


def stats():
    db = _db()
    total = db.execute("SELECT COUNT(*) AS c FROM notes").fetchone()["c"]
    pinned = db.execute("SELECT COUNT(*) AS c FROM notes WHERE pinned = 1").fetchone()["c"]
    return {"total": total, "pinned": pinned}


_TAG_STOP = {
    "это", "как", "что", "для", "или", "при", "если", "так", "все", "его",
    "она", "они", "оно", "был", "была", "были", "быть", "есть", "уже", "ещё",
    "еще", "только", "можно", "нужно", "очень", "если", "чем", "без", "над",
    "the", "and", "for", "with", "that", "this", "from", "have", "has", "not",
    "are", "was", "were", "will", "would", "you", "your", "can", "but", "all",
}


def suggest_tags(text, limit=6):
    """Подобрать теги для заметки: известные теги + частые содержательные слова.

    Работает офлайн и мгновенно, без обращения к модели: не выдаёт себя за
    LLM, но и не возвращает пустоту, если заметка непустая.
    """
    text = str(text or "")
    lowered = text.lower()
    if not lowered.strip():
        return []
    known = [t["name"] for t in tags()]
    picked = [t for t in known if t and t.lower() in lowered]
    if len(picked) >= limit:
        return picked[:limit]
    counts = {}
    for word in re.findall(r"[A-Za-zА-Яа-яЁё][\w\-]{3,}", lowered):
        if word in _TAG_STOP or len(word) > 24:
            continue
        counts[word] = counts.get(word, 0) + 1
    for word, _ in sorted(counts.items(), key=lambda kv: (-kv[1], kv[0])):
        if word not in picked:
            picked.append(word)
        if len(picked) >= limit:
            break
    return picked


# ─────────────────────────────── версии ───────────────────────────────
def save_version(note_id, title, content, folder=""):
    db = _db()
    try:
        if db.in_transaction:
            db.rollback()
        # The read of MAX(num) and the insert must be one write transaction,
        # otherwise two autosaves can both allocate the same number.
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT MAX(num) AS n FROM note_versions WHERE note_id = ?",
                         (note_id,)).fetchone()
        num = int(row["n"] or 0) + 1
        db.execute(
            "INSERT INTO note_versions(note_id, num, title, content, folder, time) "
            "VALUES (?,?,?,?,?,?)",
            (note_id, num, title or "", content or "", folder or "", time.time()))
        # Держим разумную историю: последние 60 версий на заметку.
        db.execute(
            "DELETE FROM note_versions WHERE note_id = ? AND num <= ?",
            (note_id, num - 60))
        db.commit()
    except Exception:
        db.rollback()
        raise
    return {"ok": True, "num": num}


def list_versions(note_id):
    rows = _db().execute(
        "SELECT num, title, content, time FROM note_versions "
        "WHERE note_id = ? ORDER BY num ASC", (note_id,)).fetchall()
    return {"versions": [{
        "num": r["num"],
        "title": r["title"],
        "content_len": len(r["content"] or ""),
        "time": r["time"],
    } for r in rows]}


def get_version(note_id, num):
    row = _db().execute(
        "SELECT * FROM note_versions WHERE note_id = ? AND num = ?",
        (note_id, int(num))).fetchone()
    if not row:
        return {"ok": False, "error": "Версия не найдена"}
    return {"ok": True, "num": row["num"], "title": row["title"],
            "content": row["content"], "folder": row["folder"],
            "time": row["time"]}


def restore_version(note_id, num):
    row = _db().execute(
        "SELECT * FROM note_versions WHERE note_id = ? AND num = ?",
        (note_id, int(num))).fetchone()
    if not row:
        return {"ok": False, "error": "Версия не найдена"}
    save_version(note_id, row["title"], row["content"], row["folder"])
    update_note(note_id, title=row["title"], body=row["content"],
                folder=row["folder"] or "inbox")
    return {"ok": True}


# ─────────────────────────────── комментарии ───────────────────────────────
def save_comment(note_id, selected_text, comment, anchor_id=""):
    cid = "c-" + hashlib.sha1(
        ("%s|%s|%s" % (note_id, time.time(), comment)).encode("utf-8")).hexdigest()[:16]
    db = _db()
    db.execute(
        "INSERT INTO note_comments(id, note_id, selected_text, comment, anchor_id, created) "
        "VALUES (?,?,?,?,?,?)",
        (cid, int(note_id), selected_text or "", comment or "", anchor_id or "", time.time()))
    db.commit()
    return {"ok": True, "id": cid}


def list_comments(note_id):
    rows = _db().execute(
        "SELECT * FROM note_comments WHERE note_id = ? ORDER BY created ASC",
        (note_id,)).fetchall()
    return {"comments": [{
        "id": r["id"], "selected_text": r["selected_text"],
        "comment": r["comment"], "anchor_id": r["anchor_id"],
        "created": r["created"],
    } for r in rows]}


def update_comment(note_id, comment_id, comment):
    db = _db()
    db.execute("UPDATE note_comments SET comment = ? WHERE id = ? AND note_id = ?",
               (comment or "", comment_id, note_id))
    db.commit()
    return {"ok": True}


def delete_comment(note_id, comment_id):
    db = _db()
    db.execute("DELETE FROM note_comments WHERE id = ? AND note_id = ?",
               (comment_id, note_id))
    db.commit()
    return {"ok": True}


# ─────────────────────────────── вложения ───────────────────────────────
def _safe_name(name):
    name = os.path.basename(str(name or "file"))
    name = re.sub(r"[^\w.\- ()\[\]]+", "_", name, flags=re.UNICODE).strip()
    return name or "file"


def _safe_note_id(note_id):
    try:
        value = int(str(note_id).strip())
    except (TypeError, ValueError):
        raise ValueError("Некорректный id заметки")
    if value < 0:
        raise ValueError("Некорректный id заметки")
    return value


def _note_dir(note_id):
    return ATTACH_DIR / str(_safe_note_id(note_id))


def save_attachment(note_id, filename, data):
    name = _safe_name(filename)
    try:
        folder = _note_dir(note_id)
    except ValueError as exc:
        return {"ok": False, "error": str(exc)}
    try:
        folder.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    target = folder / name
    stem, ext = os.path.splitext(name)
    idx = 0
    # Exclusive create closes the exists()-then-write TOCTOU window: two
    # simultaneous uploads of the same filename must not overwrite each other.
    while True:
        try:
            with open(target, "xb") as handle:
                handle.write(data)
            break
        except FileExistsError:
            idx += 1
            target = folder / f"{stem}_{idx}{ext}"
        except (OSError, TypeError) as exc:
            return {"ok": False, "error": str(exc)}
    name = target.name
    ext = os.path.splitext(name)[1].lower()
    return {
        "ok": True,
        "filename": name,
        "url": "/api/notes/attachment?note=%s&file=%s" % (
            urllib.parse.quote(str(note_id)), urllib.parse.quote(name)),
        "is_image": ext in IMAGE_EXT,
        "ext": ext,
        "size": len(data),
    }


def attachment_path(note_id, filename):
    name = _safe_name(filename)
    try:
        root = _note_dir(note_id).resolve()
        target = (root / name).resolve()
    except (OSError, ValueError):
        return None
    if not target.is_relative_to(root) or not target.is_file():
        return None
    return target


def attachments(note_id):
    try:
        folder = _note_dir(note_id)
    except ValueError:
        return {"attachments": []}
    items = []
    if folder.is_dir():
        for item in sorted(folder.iterdir(), key=lambda p: p.name.lower()):
            if not item.is_file():
                continue
            ext = item.suffix.lower()
            items.append({
                "filename": item.name,
                "note_id": str(note_id),
                "url": "/api/notes/attachment?note=%s&file=%s" % (
                    urllib.parse.quote(str(note_id)), urllib.parse.quote(item.name)),
                "is_image": ext in IMAGE_EXT,
                "ext": ext,
                "size": item.stat().st_size,
            })
    return {"attachments": items}


def attachments_all():
    db = _db()
    items = []
    if not ATTACH_DIR.is_dir():
        return {"attachments": []}
    for folder in ATTACH_DIR.iterdir():
        if not folder.is_dir() or folder.name == "_plugins":
            continue
        title = ""
        try:
            row = db.execute("SELECT title FROM notes WHERE id = ?",
                             (int(folder.name),)).fetchone()
            title = row["title"] if row else ""
        except (TypeError, ValueError):
            pass
        for item in folder.iterdir():
            if not item.is_file():
                continue
            ext = item.suffix.lower()
            items.append({
                "filename": item.name,
                "note_id": folder.name,
                "url": "/api/notes/attachment?note=%s&file=%s" % (
                    urllib.parse.quote(folder.name), urllib.parse.quote(item.name)),
                "is_image": ext in IMAGE_EXT,
                "ext": ext,
                "size": item.stat().st_size,
                "note_title": title,
            })
    items.sort(key=lambda a: a["filename"].lower())
    return {"attachments": items}


def delete_attachment(note_id, filename):
    target = attachment_path(note_id, filename)
    if not target:
        return {"ok": False, "error": "Файл не найден"}
    try:
        target.unlink()
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": True}


# ─────────────────────────────── автосвязи ───────────────────────────────
def auto_links(use_ai=False):
    db = _db()
    notes = list_notes()
    added = 0
    now = time.time()
    ai_used = False
    ai_error = ""
    if use_ai:
        # Локальная модель (llama.cpp) сама находит смысловые связи между
        # заметками. Если AI ещё не запущен — молча откатываемся к поиску
        # по вхождениям заголовков.
        try:
            from . import ai_bridge
            result = ai_bridge.suggest_links(notes)
            if result.get("ok"):
                ai_used = True
                for left, right in result.get("pairs") or []:
                    cur = db.execute(
                        "INSERT OR IGNORE INTO note_links(note_id, target_id, created) "
                        "VALUES (?,?,?)", (left, right, now))
                    added += cur.rowcount
            else:
                ai_error = result.get("error") or ""
        except Exception as exc:
            ai_error = str(exc)
    titles = [(n["id"], n["title"].strip()) for n in notes if len(n["title"].strip()) >= 4]
    for note in notes:
        body = note.get("body") or ""
        for target_id, title in titles:
            if target_id == note["id"]:
                continue
            if title.lower() in body.lower():
                cur = db.execute(
                    "INSERT OR IGNORE INTO note_links(note_id, target_id, created) "
                    "VALUES (?,?,?)", (note["id"], target_id, now))
                added += cur.rowcount
    db.commit()
    total = db.execute("SELECT COUNT(*) AS c FROM note_links").fetchone()["c"]
    return {"ok": True, "links_added": added, "total_links": total,
            "ai": ai_used, "ai_error": ai_error}


# ─────────────────────────── папки: перемещение ───────────────────────────
def tree_move(folder_id, new_parent_id):
    folder_id = str(folder_id or "").strip().strip("/")
    new_parent_id = str(new_parent_id or "").strip().strip("/")
    if not folder_id:
        return {"ok": False, "error": "Нужен id папки"}
    if folder_id in ("inbox", "all"):
        return {"ok": False, "error": "Нельзя переместить системную папку"}
    if new_parent_id == folder_id or new_parent_id.startswith(folder_id + "/"):
        return {"ok": False, "error": "Нельзя переместить папку в саму себя"}
    base = folder_id.rpartition("/")[2]
    new_id = (new_parent_id + "/" + base) if new_parent_id else base
    if new_id == folder_id:
        return {"ok": True, "id": new_id}
    db = _db()
    if _folder_exists(db, new_id):
        return {"ok": False, "error": "Папка уже существует"}
    try:
        for row in db.execute("SELECT id, folder FROM notes").fetchall():
            folder = _replace_prefix(row["folder"], folder_id, new_id)
            if folder != row["folder"]:
                db.execute("UPDATE notes SET folder = ? WHERE id = ?",
                           (folder, row["id"]))
        for row in db.execute("SELECT id FROM note_folders ORDER BY LENGTH(id)").fetchall():
            old = row["id"]
            new = _replace_prefix(old, folder_id, new_id)
            if new != old:
                parent, _, name = new.rpartition("/")
                db.execute("UPDATE note_folders SET id=?, name=?, parent_id=? WHERE id=?",
                           (new, name, parent, old))
        db.commit()
    except Exception:
        db.rollback()
        raise
    return {"ok": True, "id": new_id}


# ─────────────────────────── ежедневные заметки ───────────────────────────
def daily_note(date=None, folder="inbox"):
    date = str(date or time.strftime("%Y-%m-%d"))
    title = "Ежедневная — %s" % date
    with _DAILY_LOCK:
        db = _db()
        row = db.execute("SELECT id FROM notes WHERE daily = ? AND trashed = 0",
                         (date,)).fetchone()
        if row:
            return {"ok": True, "id": str(row["id"]), "created": False,
                    "title": title}
        row = db.execute("SELECT id FROM notes WHERE title = ? AND trashed = 0",
                         (title,)).fetchone()
        if row:
            return {"ok": True, "id": str(row["id"]), "created": False,
                    "title": title}
        text = ("# {date}\n\n## Сделано\n\n\n## В процессе\n\n\n"
                "## Заметки и мысли\n\n\n## Планы на завтра\n").replace("{date}", date)
        note = create_note(title, text, folder or "inbox", ["daily"])
        patch_note(note["id"], {"daily": date})
        return {"ok": True, "id": str(note["id"]), "created": True,
                "title": title}


# ─────────────────────────── библиотека шаблонов ───────────────────────────
DEFAULT_TEMPLATES = [
    {"id": "meeting", "name": "📋 Совещание", "icon": "📋",
     "content": "# Совещание\n\n**Дата:** {{date}}\n**Участники:** \n\n"
                "## Повестка\n\n\n## Решения\n\n\n## Задачи\n- [ ] \n"},
    {"id": "daily", "name": "📅 Ежедневный отчёт", "icon": "📅",
     "content": "# {{title}}\n\n**Дата:** {{date}}\n\n## Сделано\n\n\n"
                "## В процессе\n\n\n## Планы на завтра\n"},
    {"id": "research", "name": "🔬 Исследование", "icon": "🔬",
     "content": "# Исследование: \n\n**Дата:** {{date}}\n**Тема:** \n\n"
                "## Вопрос\n\n\n## Методология\n\n\n## Результаты\n\n\n## Выводы\n"},
    {"id": "idea", "name": "💡 Идея", "icon": "💡",
     "content": "---\nstatus: idea\n---\n\n# Идея\n\n**Дата:** {{date}}\n\n"
                "## Суть\n\n\n## Почему это важно\n\n\n## Что дальше\n"},
    {"id": "project", "name": "🛠 Проект", "icon": "🛠",
     "content": "---\nstatus: active\n---\n\n# Проект\n\n**Дата:** {{date}}\n"
                "**Дедлайн:** \n\n## Цель\n\n\n## Задачи\n- [ ] \n\n## Заметки\n"},
    {"id": "literature", "name": "📚 Литература", "icon": "📚",
     "content": "---\nstatus: reading\n---\n\n# {{title}}\n\n**Автор:** \n"
                "**Год:** \n\n## О чём\n\n\n## Цитаты\n> \n\n## Выводы\n"},
]

TEMPLATES_FILE = DATA_DIR / "notes_templates.json"


def _atomic_write_text(path, text):
    tmp = path.with_name("%s.%d.%d.tmp" % (
        path.name, os.getpid(), threading.get_ident()))
    try:
        tmp.write_text(text, encoding="utf-8")
        os.replace(tmp, path)
    finally:
        try:
            tmp.unlink()
        except OSError:
            pass


def list_templates():
    try:
        data = json.loads(TEMPLATES_FILE.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            data = data.get("templates", [])
        if isinstance(data, list):
            return {"templates": data}
    except (OSError, ValueError):
        pass
    try:
        ensure_dirs()
        _atomic_write_text(TEMPLATES_FILE, json.dumps(
            DEFAULT_TEMPLATES, ensure_ascii=False, indent=2))
    except OSError:
        pass
    return {"templates": list(DEFAULT_TEMPLATES)}


def save_templates(templates):
    if not isinstance(templates, list):
        return {"ok": False, "error": "Нужен список шаблонов"}
    try:
        ensure_dirs()
        _atomic_write_text(TEMPLATES_FILE, json.dumps(
            templates, ensure_ascii=False, indent=2))
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": True, "count": len(templates)}


def delete_template(tpl_id):
    items = list_templates()["templates"]
    rest = [t for t in items if str(t.get("id")) != str(tpl_id)]
    if len(rest) == len(items):
        return {"ok": False, "error": "Шаблон не найден"}
    save_templates(rest)
    return {"ok": True, "count": len(rest)}


def _render_template(content, title=None):
    now = time.localtime()
    subs = {
        "{{date}}": time.strftime("%Y-%m-%d", now),
        "{{time}}": time.strftime("%H:%M", now),
        "{{datetime}}": time.strftime("%Y-%m-%d %H:%M", now),
        "{{title}}": title or "Без названия",
    }
    for key, value in subs.items():
        content = content.replace(key, value)
    return content


def from_template(tpl_id, folder="inbox", title=None):
    tpl = next((t for t in list_templates()["templates"]
                if str(t.get("id")) == str(tpl_id)), None)
    if not tpl:
        return {"ok": False, "error": "Шаблон не найден"}
    note_title = title or tpl.get("name") or "Без названия"
    body = _render_template(tpl.get("content", ""), note_title)
    note = create_note(note_title, body, folder or "inbox",
                       ["template:%s" % tpl_id])
    return {"ok": True, "id": str(note["id"]), "title": note_title}


# ─────────────────────────── экспорт / импорт ───────────────────────────
def _safe_export_name(title):
    name = re.sub(r'[\\/*?:"<>|]', "_", str(title or "export"))
    return name[:60] or "export"


def export_all(fmt="markdown", path=None):
    export_dir = Path(os.path.expanduser(str(path))).resolve() if path else (
        DATA_DIR / "notes_exports")
    # P1-7: экспорт не должен быть способом записи куда угодно (например,
    # в /etc или чужой home). Разрешены HOME, /tmp и съёмные носители — та же
    # политика, что у файлового API.
    if path:
        from . import files as _files
        if not _files._writable(str(export_dir)):
            return {"ok": False, "error": (
                "экспорт разрешён только в домашний каталог, /tmp и на "
                "съёмные носители")}
    try:
        export_dir.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    count, errors = 0, 0
    stamp = int(time.time())
    for index, note in enumerate(list_notes(view="all", limit=0)):
        title = note.get("title") or "export"
        content = note.get("body") or ""
        safe = _safe_export_name(title)
        try:
            if fmt == "markdown":
                target = export_dir / ("%s_%s_%s.md" % (safe, stamp, index))
                target.write_text("# %s\n\n%s" % (title, content),
                                  encoding="utf-8")
            elif fmt == "html":
                target = export_dir / ("%s_%s_%s.html" % (safe, stamp, index))
                target.write_text(
                    "<!DOCTYPE html><html><head><meta charset=\"UTF-8\">"
                    "<title>%s</title></head><body><h1>%s</h1><div>%s</div>"
                    "</body></html>" % (title, title,
                                        content.replace("\n", "<br>")),
                    encoding="utf-8")
            elif fmt == "json":
                target = export_dir / ("%s_%s_%s.json" % (safe, stamp, index))
                target.write_text(json.dumps(article(note), ensure_ascii=False,
                                             indent=2), encoding="utf-8")
            else:
                return {"ok": False,
                        "error": "Формат «%s» пока не поддерживается" % fmt}
            count += 1
        except OSError:
            errors += 1
    if count == 0:
        return {"ok": True, "count": 0, "path": str(export_dir),
                "warning": "Не найдено заметок для экспорта"}
    return {"ok": True, "count": count, "errors": errors,
            "path": str(export_dir)}


def import_note(filename, content, folder=None, is_binary=False):
    import base64
    title = os.path.splitext(os.path.basename(str(filename)))[0] or "Импорт"
    folder = folder or "inbox"
    raw = b""
    if is_binary:
        try:
            raw = base64.b64decode(content or "")
        except (ValueError, TypeError):
            raw = b""
        text = "[Импортирован файл: %s]" % filename
    else:
        text = str(content or "")
        if str(filename).lower().endswith(".html"):
            text = re.sub(r"<[^>]+>", " ", text).strip()
        if str(filename).lower().endswith((".md", ".markdown")):
            first, _, rest = text.partition("\n")
            if first.startswith("# "):
                title = first[2:].strip() or title
                text = rest
    note = create_note(title, text.strip(), folder, [])
    if is_binary and raw:
        save_attachment(note["id"], filename, raw)
    return {"ok": True, "id": str(note["id"]), "title": title}


def attachment_text(note_id, filename):
    target = attachment_path(note_id, filename)
    if not target:
        return {"ok": False, "error": "Файл не найден"}
    ext = target.suffix.lower()
    text_ext = {".txt", ".md", ".csv", ".json", ".xml", ".log", ".ini",
                ".cfg", ".yaml", ".yml", ".toml", ".py", ".js", ".css"}
    if ext not in text_ext:
        return {"ok": False, "error": "Файл не является текстовым"}
    raw = target.read_bytes()
    for encoding in ("utf-8", "utf-8-sig", "cp1251", "latin-1"):
        try:
            return {"ok": True, "content": raw.decode(encoding),
                    "encoding": encoding, "filename": target.name}
        except UnicodeDecodeError:
            continue
    return {"ok": False, "error": "Не удалось определить кодировку"}


# ─────────────────────────── граф знаний ───────────────────────────
_WIKI_RE = re.compile(r"\[\[([^\]]+?)\]\]")


def _headings(content):
    out = []
    used = {}
    pos = 0
    for line in (content or "").split("\n"):
        match = re.match(r"^(#{1,6})\s+(.+?)\s*$", line)
        pos += 1
        if not match:
            continue
        level = len(match.group(1))
        text = match.group(2).strip()
        slug = re.sub(r"[^\w\- ]+", "", text.lower()).strip().replace(" ", "-")
        slug = re.sub(r"-{2,}", "-", slug) or "section"
        n = used.get(slug, 0)
        used[slug] = n + 1
        if n:
            slug = "%s-%d" % (slug, n)
        out.append({"level": level, "text": text, "slug": slug, "line": pos})
    return out


def outline(note_id):
    nid = _note_id(note_id)
    note = get_note(nid) if nid is not None else None
    return {"headings": _headings(note["body"] if note else "")}


def _link_targets(note):
    targets = []
    for match in _WIKI_RE.finditer(note.get("body") or ""):
        target = match.group(1).split("|")[0].split("#")[0].strip()
        if target:
            targets.append(target)
    return targets


def _resolve_target(target, by_title, by_id):
    key = str(target or "").strip()
    if key in by_id:
        return by_id[key]
    return by_title.get(key.lower())


def graph_data():
    notes = list_notes(view="all", limit=0)
    by_title = {n["title"].lower(): str(n["id"]) for n in notes if n["title"]}
    by_id = {str(n["id"]): str(n["id"]) for n in notes}
    nodes, links = [], []
    seen = set()

    def add_edge(src, dst, ltype, weight):
        key = (src, dst) if src <= dst else (dst, src)
        if key in seen:
            return
        seen.add(key)
        links.append({"source": src, "target": dst, "type": ltype,
                      "linkType": ltype, "weight": weight})

    palette = ["#8a7ae0", "#4aa3df", "#4aa878", "#e06a8a", "#d4a574",
               "#a855f7", "#f59e0b", "#3b82f6"]
    folder_color = {}

    def color_for(folder):
        if folder not in folder_color:
            folder_color[folder] = palette[len(folder_color) % len(palette)]
        return folder_color[folder]

    for note in notes:
        color = color_for(_norm_folder(note.get("folder")))
        nodes.append({
            "id": str(note["id"]),
            "kind": "note",
            "title": note["title"],
            "section": _norm_folder(note.get("folder")),
            "color": color,
            "emoji": "",
            "size": 1 + min(4, len((note.get("body") or "").split()) // 200),
            "word_count": len((note.get("body") or "").split()),
            "description": _preview(note.get("body") or "", 240),
            "content": note.get("body") or "",
            "tags": note["tags"],
            "updated": note["updated"],
            "modified": time.strftime("%Y-%m-%d",
                                      time.localtime(note["updated"] or 0)),
            "favorite": note["favorite"],
            "pinned": note["pinned"],
        })

    folders = {}
    for note in notes:
        folders.setdefault(_norm_folder(note.get("folder")), []).append(note)
    for folder, members in sorted(folders.items()):
        gid = "folder:%s" % folder
        nodes.append({
            "id": gid, "kind": "group", "group_kind": "folder",
            "title": folder, "section": folder,
            "color": color_for(folder), "emoji": "",
            "size": max(2, min(6, len(members) // 3 + 1)),
            "count": len(members),
            "description": "Папка: %d заметок" % len(members),
            "members": [str(m["id"]) for m in members],
        })
        for member in members:
            add_edge(gid, str(member["id"]), "folder", 0.8)

    tag_groups = {}
    for note in notes:
        for tag in note["tags"]:
            tag_groups.setdefault(tag, []).append(note)
    for tag, members in sorted(tag_groups.items()):
        if len(members) < 2:
            continue
        gid = "tag:%s" % tag
        nodes.append({
            "id": gid, "kind": "group", "group_kind": "tag",
            "title": "#" + tag, "section": "Теги",
            "color": "#34d399", "emoji": "#",
            "size": max(2, min(6, len(members) // 3 + 1)),
            "count": len(members),
            "description": "Тег: %d заметок" % len(members),
            "members": [str(m["id"]) for m in members],
        })
        for member in members:
            add_edge(gid, str(member["id"]), "tag", 1.0)

    unresolved = {}
    for note in notes:
        for target in _link_targets(note):
            cid = _resolve_target(target, by_title, by_id)
            if cid is None:
                unresolved.setdefault(target, []).append(str(note["id"]))
            elif cid != str(note["id"]):
                add_edge(str(note["id"]), cid, "link", 1.2)

    return {
        "nodes": nodes,
        "links": links,
        "unresolved": [{"target": k, "count": len(v), "sources": v}
                       for k, v in sorted(unresolved.items())],
        "stats": {"notes": len(notes), "groups": len(nodes) - len(notes),
                  "links": len(links)},
    }


def backlinks(note_id):
    nid = _note_id(note_id)
    note = get_note(nid) if nid is not None else None
    notes = list_notes(view="all", limit=0)
    by_title = {n["title"].lower(): str(n["id"]) for n in notes if n["title"]}
    by_id = {str(n["id"]): str(n["id"]) for n in notes}
    incoming = []
    for other in notes:
        if str(other["id"]) == str(note_id):
            continue
        for target in _link_targets(other):
            if _resolve_target(target, by_title, by_id) != str(note_id):
                continue
            body = other.get("body") or ""
            idx = body.lower().find(target.lower())
            start = max(0, (idx if idx >= 0 else 0) - 80)
            end = min(len(body), (idx if idx >= 0 else 0) + len(target) + 80)
            incoming.append({
                "from_id": str(other["id"]),
                "title": other["title"],
                "folder": _norm_folder(other.get("folder")),
                "context": re.sub(r"\s+", " ", body[start:end]).strip(),
            })
            break
    return {"note": article(note) if note else {},
            "incoming": incoming, "count": len(incoming)}


def unresolved_links():
    return graph_data()["unresolved"]


def properties(note_id):
    nid = _note_id(note_id)
    note = get_note(nid) if nid is not None else None
    if not note:
        return {"properties": {}, "headings": []}
    return {"properties": note.get("frontmatter") or {},
            "headings": _headings(note["body"])}


# ─────────────────────── пользовательские режимы ───────────────────────
CUSTOM_DIR = DATA_DIR / "custom_mode"


def _custom_dir(note_id):
    return CUSTOM_DIR / str(_safe_note_id(note_id))


def custom_list(note_id):
    try:
        folder = _custom_dir(note_id)
    except ValueError:
        return {"artifacts": []}
    items = []
    if folder.is_dir():
        for item in sorted(folder.glob("*.json"), key=lambda p: p.stat().st_mtime):
            try:
                data = json.loads(item.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                continue
            items.append({"slug": data.get("slug") or item.stem,
                          "title": data.get("title") or item.stem,
                          "updated": data.get("updated") or 0})
    return {"artifacts": items}


def custom_save(note_id, slug, title, html):
    slug = re.sub(r"[^\w.\-]+", "-", str(slug or "app")).strip("-") or "app"
    try:
        folder = _custom_dir(note_id)
    except ValueError as exc:
        return {"ok": False, "error": str(exc)}
    try:
        folder.mkdir(parents=True, exist_ok=True)
        payload = {"slug": slug, "title": title or slug, "html": html or "",
                   "updated": time.time()}
        (folder / (slug + ".json")).write_text(
            json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": True, "slug": slug, "title": title or slug}


def custom_artifact(note_id, slug):
    try:
        path = _custom_dir(note_id) / (re.sub(r"[^\w.\-]+", "-", str(slug or "app")) + ".json")
    except ValueError:
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return data.get("html") or ""


def custom_delete(note_id, slug):
    slug = re.sub(r"[^\w.\-]+", "-", str(slug or ""))
    if not slug:
        return {"ok": False, "error": "Не указан артефакт"}
    try:
        path = _custom_dir(note_id) / (slug + ".json")
    except ValueError as exc:
        return {"ok": False, "error": str(exc)}
    try:
        path.unlink()
    except FileNotFoundError:
        return {"ok": False, "error": "Артефакт не найден"}
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": True}


CUSTOM_TEMPLATES = {
    "table": "<!DOCTYPE html><html><head><meta charset=\"utf-8\">"
             "<style>body{font-family:system-ui;padding:16px}"
             "table{border-collapse:collapse;width:100%}"
             "td,th{border:1px solid #ddd;padding:8px}</style></head>"
             "<body><table><thead><tr><th>Колонка</th><th>Значение</th>"
             "</tr></thead><tbody><tr><td>—</td><td>—</td></tr></tbody>"
             "</table></body></html>",
}
CUSTOM_TEMPLATES_FILE = DATA_DIR / "custom_mode" / "templates.json"
try:
    _stored_templates = json.loads(
        CUSTOM_TEMPLATES_FILE.read_text(encoding="utf-8"))
    if isinstance(_stored_templates, dict):
        CUSTOM_TEMPLATES.update(
            {str(key): str(value) for key, value in _stored_templates.items()
             if str(key).strip() and isinstance(value, str)})
except (OSError, ValueError):
    pass


# Метаданные для галереи готовых режимов (notes_custom.html): ключ должен
# совпадать с ключом CUSTOM_TEMPLATES, иначе выбранный пресет не найдёт HTML.
CUSTOM_TEMPLATE_META = {
    "table": {
        "name": "Таблица",
        "icon": "fa-table",
        "prompt": "Оформи данные заметки как аккуратную таблицу: "
                  "столбцы по смыслу, короткие заголовки, без лишних украшений.",
    },
}


def custom_templates():
    """Список готовых режимов для галереи настроек.

    Раньше /api/custom-mode/templates всегда отдавал пустой список, и окно
    «Режимы» показывало пустую галерею, хотя шаблон «Таблица» уже был в
    CUSTOM_TEMPLATES.
    """
    items = []
    for key in sorted(CUSTOM_TEMPLATES):
        if not CUSTOM_TEMPLATES[key]:
            continue
        meta = CUSTOM_TEMPLATE_META.get(key, {})
        items.append({
            "key": key,
            "name": meta.get("name") or key,
            "icon": meta.get("icon") or "fa-wand-magic-sparkles",
            "prompt": meta.get("prompt") or "",
        })
    return items


def custom_template(key):
    return {"html": CUSTOM_TEMPLATES.get(str(key or ""), "")}


def custom_template_save(key, html):
    key = re.sub(r"[^\w.\-]+", "-", str(key or "")).strip("-")
    if not key:
        return {"ok": False, "error": "Нужен ключ шаблона"}
    CUSTOM_TEMPLATES[key] = html or ""
    try:
        CUSTOM_TEMPLATES_FILE.parent.mkdir(parents=True, exist_ok=True)
        tmp = CUSTOM_TEMPLATES_FILE.with_suffix(".tmp")
        tmp.write_text(json.dumps(CUSTOM_TEMPLATES, ensure_ascii=False),
                       encoding="utf-8")
        os.replace(tmp, CUSTOM_TEMPLATES_FILE)
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": True, "key": key, "html": html or ""}


# ─────────────────────────────── плагины ───────────────────────────────
def plugins():
    """Плагины заметок из notes_attachments/_plugins (py/js)."""
    folder = ATTACH_DIR / "_plugins"
    items = []
    if folder.is_dir():
        for item in sorted(folder.iterdir(), key=lambda p: p.name.lower()):
            if not item.is_file() or item.suffix.lower() not in (".py", ".js"):
                continue
            items.append({
                "name": item.stem,
                "file": item.name,
                "type": "py" if item.suffix.lower() == ".py" else "js",
                "description": "",
            })
    return items
