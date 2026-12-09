"""Скриншоты Infinity OS: съёмка через grim, история и редактор.

Wayland не даёт обычному процессу прочитать экран, поэтому съёмку делает
`grim` (крошечная утилита wlroots). Если её нет в системе, модуль честно
сообщает об этом, а не падает. Снимки лежат в `$XDG_PICTURES_DIR/Screenshots`;
история/скрытые имена и `.trash` — в состоянии оболочки, удаление переносит
файл в `.trash` — политика проекта «карантин вместо стирания».
"""
import base64
import datetime as _dt
import json
import os
import shutil
import subprocess
import time
from pathlib import Path

from . import core

KINDS = ("full", "window", "region")


def _xdg_dir(env_name, xdg_name, fallback):
    """$XDG_PICTURES_DIR (or the xdg-user-dir helper), with a home fallback."""
    value = os.environ.get(env_name, "").strip()
    if value:
        return Path(os.path.abspath(os.path.expanduser(value)))
    tool = shutil.which("xdg-user-dir")
    if tool:
        try:
            out = subprocess.run([tool, xdg_name], stdout=subprocess.PIPE,
                                 stderr=subprocess.DEVNULL, timeout=5)
            target = out.stdout.decode("utf-8", "replace").strip()
            if target and os.path.isabs(target):
                return Path(target)
        except (OSError, subprocess.SubprocessError):
            pass
    return Path(os.path.expanduser(fallback))


# The visible screenshot library is the XDG Pictures folder the rest of the
# desktop uses.  Hidden state/trash stays in the shell's data directory so it
# never appears in the user's album.
SHOT_DIR = _xdg_dir("XDG_PICTURES_DIR", "PICTURES", "~/Pictures") / "Screenshots"
STATE_DIR = core.DATA_DIR / "screenshots"
TRASH_DIR = STATE_DIR / ".trash"
HIDDEN_FILE = STATE_DIR / "hidden.json"
EXTS = (".png", ".jpg", ".jpeg", ".webp")


def _ensure_dir():
    SHOT_DIR.mkdir(parents=True, exist_ok=True)
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    return SHOT_DIR


def _stamp():
    now = _dt.datetime.now()
    return now.strftime("shot_%Y-%m-%d_%H-%M-%S_") + "%03d" % (now.microsecond // 1000)


def _new_path(suffix="png"):
    return _ensure_dir() / ("%s.%s" % (_stamp(), suffix))


def available():
    return bool(shutil.which("grim"))


def _run(cmd, timeout=20):
    return subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                          timeout=timeout)


def _delegate(kind):
    """Ask the Domicile shell to hide its editor, capture and reopen it."""
    domicile = shutil.which("domicile")
    if domicile is None:
        return False, "domicile is not on PATH"
    env = os.environ.copy()
    if not env.get("DOMICILE_SOCK"):
        candidates = []
        for folder in (env.get("XDG_RUNTIME_DIR"),
                       "/run/user/%d" % os.getuid(),
                       "/tmp"):
            if not folder or not os.path.isdir(folder):
                continue
            try:
                for name in os.listdir(folder):
                    if name.startswith("domicile-ipc.") and name.endswith(".sock"):
                        full = os.path.join(folder, name)
                        candidates.append((os.path.getmtime(full), full))
            except OSError:
                pass
        if candidates:
            candidates.sort(reverse=True)
            env["DOMICILE_SOCK"] = candidates[0][1]
    try:
        done = subprocess.run(
            [domicile, "send-shell", "screenshot-app", kind],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            timeout=10,
            text=True,
            env=env,
        )
        return done.returncode == 0, (done.stdout or "").strip()[:200]
    except Exception as exc:  # noqa: BLE001
        return False, str(exc)[:200]


def _active_geometry():
    """Геометрия активного окна в формате grim: 'x,y WxH'.

    The backend has no compositor window IPC under Domicile, so window
    capture is unsupported and the caller reports it instead of guessing.
    """
    return ""


def capture(kind="full"):
    """Снять экран. Возвращает {ok, shot} либо {ok: False, error}."""
    kind = str(kind or "full").strip().lower()
    if kind not in KINDS:
        kind = "full"
    if not available():
        return {"ok": False, "error": "В системе нет grim — установите пакет grim"}
    requested = kind
    if kind in ("full", "region"):
        delegated, note = _delegate(kind)
        if delegated:
            return {"ok": True, "kind": kind, "delegated": True,
                    "note": note}
        # No Domicile shell (or it refused): take a full frame and let the
        # editor crop it.  This is better than failing on compositors where
        # slurp cannot get pointer input.
        if kind == "region":
            kind = "full"
    try:
        path = _new_path()
    except OSError as exc:
        return {"ok": False, "error": "Не удалось создать папку снимков %s: %s" % (
            SHOT_DIR, exc)}
    if kind == "window":
        geometry = _active_geometry()
        if not geometry:
            return {"ok": False, "error": "Не удалось определить активное окно"}
        cmd = ["grim", "-g", geometry, str(path)]
    else:
        cmd = ["grim", str(path)]
    try:
        proc = _run(cmd, timeout=25)
    except subprocess.TimeoutExpired:
        try:
            path.unlink()
        except OSError:
            pass
        return {"ok": False, "error": "grim не ответил за 25 секунд"}
    if proc.returncode != 0 or not path.is_file():
        detail = proc.stderr.decode("utf-8", "replace").strip()
        try:
            path.unlink()
        except OSError:
            pass
        return {"ok": False, "error": "grim: " + (detail or "съёмка не удалась")}
    result = {"ok": True, "shot": _meta(path), "kind": requested}
    if requested == "region":
        result["fallback"] = "full"
        result["note"] = "slurp недоступен; снят весь экран, обрежьте в редакторе"
    return result


def _meta(path):
    path = str(path)
    return {
        "name": os.path.basename(path),
        "path": path,
        "bytes": os.path.getsize(path) if os.path.isfile(path) else 0,
        "created": os.path.getmtime(path) if os.path.isfile(path) else time.time(),
    }


def resolve(name):
    base = os.path.basename(str(name or "").strip())
    if not base or base.startswith(".") or not base.lower().endswith(EXTS):
        raise ValueError("Некорректное имя снимка")
    path = _ensure_dir() / base
    if not path.is_file():
        raise FileNotFoundError(base)
    return path


def hidden_list():
    try:
        with open(HIDDEN_FILE, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        return [str(n) for n in (data.get("hidden") or [])]
    except (OSError, ValueError):
        return []


def _save_hidden(items):
    _ensure_dir()
    tmp = HIDDEN_FILE.with_suffix(".tmp")
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump({"hidden": sorted(set(items))}, fh, ensure_ascii=False)
    os.replace(tmp, HIDDEN_FILE)


def set_hidden(name, hidden=True):
    path = resolve(name)
    items = [n for n in hidden_list() if n != path.name]
    if hidden:
        items.append(path.name)
    _save_hidden(items)
    return {"ok": True, "name": path.name, "hidden": bool(hidden),
            "closed": len(items)}


def list_shots(limit=60, show_hidden=False):
    try:
        _ensure_dir()
        hidden = set() if show_hidden else set(hidden_list())
        items = []
        for entry in os.listdir(SHOT_DIR):
            path = SHOT_DIR / entry
            if not path.is_file() or entry in hidden or entry.startswith("."):
                continue
            if not entry.lower().endswith(EXTS):
                continue
            items.append(_meta(path))
    except OSError as exc:
        return {"ok": False, "error": "Не удалось прочитать папку снимков %s: %s" % (
            SHOT_DIR, exc), "shots": [], "items": [], "closed": 0, "hidden": 0}
    items.sort(key=lambda item: item["created"], reverse=True)
    # N3: страница ждёт `shots`/`closed`, а агентские инструменты исторически
    # читали `items`/`hidden`. Отдаём оба имени: одна модель данных, два
    # потребителя, без рассинхронизации «в истории пусто при живых файлах».
    limited = items[:max(1, int(limit or 60))]
    closed = len(hidden_list())
    return {"ok": True, "shots": limited, "items": limited,
            "closed": closed, "hidden": closed}


def save_data_url(data, name=""):
    """Сохранить PNG из редактора (data:image/png;base64,...)."""
    text = str(data or "")
    if "," in text and text.lstrip().startswith("data:"):
        text = text.split(",", 1)[1]
    try:
        raw = base64.b64decode(text)
    except Exception as exc:
        return {"ok": False, "error": "Некорректные данные изображения: %s" % exc}
    if not raw.startswith(b"\x89PNG"):
        return {"ok": False, "error": "Редактор сохраняет только PNG"}
    try:
        if name:
            base = os.path.basename(str(name))
            if base.lower().endswith(".png") and not base.startswith("."):
                path = _ensure_dir() / base
            else:
                path = _new_path()
        else:
            path = _new_path()
        with open(path, "wb") as fh:
            fh.write(raw)
    except OSError as exc:
        return {"ok": False, "error": "Не удалось сохранить снимок в %s: %s" % (
            SHOT_DIR, exc)}
    return {"ok": True, "shot": _meta(path)}


def delete(name):
    path = resolve(name)
    TRASH_DIR.mkdir(parents=True, exist_ok=True)
    target = TRASH_DIR / path.name
    if target.exists():
        target = TRASH_DIR / ("%s_%d%s" % (path.stem, int(time.time()), path.suffix))
    os.replace(path, target)
    return {"ok": True, "name": path.name, "trash": str(target)}


def filemanager_dir():
    _ensure_dir()
    return str(SHOT_DIR)


def to_filemanager(name):
    path = resolve(name)
    try:
        target_dir = filemanager_dir()
    except OSError as exc:
        return {"ok": False, "error": "Не удалось открыть папку снимков %s: %s" % (
            SHOT_DIR, exc)}
    # The history now lives in Pictures/Screenshots itself.  An explicit
    # "send to file manager" must not make a confusing "_1" duplicate.
    try:
        if os.path.realpath(str(path.parent)) == os.path.realpath(target_dir):
            return {"ok": True, "name": path.name, "path": str(path),
                    "dir": target_dir, "source": path.name, "same": True}
    except OSError:
        pass
    target = os.path.join(target_dir, path.name)
    counter = 1
    while os.path.exists(target):
        target = os.path.join(target_dir, "%s_%d%s" % (path.stem, counter, path.suffix))
        counter += 1
    shutil.copy2(path, target)
    return {"ok": True, "name": os.path.basename(target), "path": target,
            "dir": target_dir, "source": path.name}


def clipboard(name):
    path = resolve(name)
    tool = shutil.which("wl-copy")
    if not tool:
        return {"ok": False, "error": "Для буфера обмена нужен пакет wl-clipboard"}
    try:
        with open(path, "rb") as fh:
            proc = subprocess.run([tool, "--type", "image/png"], stdin=fh,
                                  timeout=8, stdout=subprocess.DEVNULL,
                                  stderr=subprocess.PIPE)
    except Exception as exc:
        return {"ok": False, "error": str(exc)}
    if proc.returncode != 0:
        return {"ok": False, "error": proc.stderr.decode("utf-8", "replace").strip()}
    return {"ok": True, "name": path.name}


def notes_for_pick(query="", limit=300):
    from . import notes
    q = str(query or "").strip().lower()
    out = []
    for item in notes.list_notes():
        if item.get("trashed") or item.get("archived"):
            continue
        folder = str(item.get("folder") or "")
        if folder.startswith("_"):
            continue
        title = str(item.get("title") or "Без названия")
        preview = str(item.get("preview") or "")
        if q and q not in (title + " " + preview).lower():
            continue
        out.append({"id": item.get("id"), "title": title, "folder": folder or "inbox",
                    "updated": item.get("updated") or 0, "preview": preview[:120]})
        if len(out) >= int(limit or 300):
            break
    return {"ok": True, "notes": out}


def to_note(name, note_id):
    from . import notes
    path = resolve(name)
    note_id = str(note_id or "").strip()
    if not note_id:
        return {"ok": False, "error": "Заметка не выбрана"}
    note = notes.get_note(note_id)
    if not note or note.get("error"):
        return {"ok": False, "error": "Заметка не найдена"}
    with open(path, "rb") as fh:
        raw = fh.read()
    saved = notes.save_attachment(note_id, path.name, raw)
    if not saved or saved.get("error"):
        return {"ok": False, "error": (saved or {}).get("error") or "Вложение не принято"}
    url = saved.get("url") or ("/api/notes/attachment?note=%s&file=%s"
                               % (note_id, path.name))
    body = str(note.get("body") or "")
    marker = "![%s](%s)" % (path.name, url)
    if url not in body:
        body = (body.rstrip() + "\n\n" + marker + "\n") if body.strip() else marker + "\n"
        notes.update_note(note_id, body=body)
    return {"ok": True, "name": path.name, "note_id": note_id,
            "note_title": note.get("title") or "Без названия",
            "url": url, "embedded": True}
