"""Рабочее пространство: раскладка окон заметок и данные холста.

Страница `/workspace` (портирована из эталона) хранит на сервере:
  * `note_windows` — позиции карточек заметок на бесконечном холсте;
  * `canvas_data`  — снимок холста (JSON-строка из localStorage);
  * `updated`      — время последнего сохранения (unix, секунды).

Каждая рабочая область (папка заметок) лежит в отдельном JSON-файле
`DATA_DIR/workspace/<folder>.json`. Запись атомарная, под общим замком:
автосохранение страницы идёт раз в 30 секунд и не должно рвать файл.
"""
import json
import os
import re
import threading

from . import notes
from .core import DATA_DIR, ensure_dirs

_LOCK = threading.RLock()
# Ограничение на снимок холста: страница кладёт туда JSON из localStorage,
# защищаемся от случайной гигантской строки в запросе.
MAX_CANVAS = 8 * 1024 * 1024


def _safe_folder(folder):
    """Имя папки → безопасное имя файла (без обхода каталога)."""
    value = str(folder or "inbox").strip().strip("/\\")
    value = value.replace("..", "_")
    value = re.sub(r"[^0-9A-Za-zА-Яа-яЁё_.\- ]+", "_", value)
    value = value.strip(" .") or "inbox"
    return value[:120]


def _dir():
    ensure_dirs()
    path = DATA_DIR / "workspace"
    path.mkdir(parents=True, exist_ok=True)
    return path


def _path(folder):
    return _dir() / (_safe_folder(folder) + ".json")


def _empty(folder):
    return {"folder": str(folder or "inbox"), "updated": 0,
            "note_windows": {}, "canvas_data": None}


def get_state(folder):
    """Состояние рабочей области; для отсутствующего файла — пустое."""
    with _LOCK:
        path = _path(folder)
        if not path.is_file():
            return _empty(folder)
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return _empty(folder)
    if not isinstance(data, dict):
        return _empty(folder)
    state = _empty(folder)
    state["updated"] = data.get("updated") or 0
    windows = data.get("note_windows")
    if isinstance(windows, dict):
        state["note_windows"] = windows
    canvas = data.get("canvas_data")
    if canvas is None or isinstance(canvas, str):
        state["canvas_data"] = canvas
    return state


def save_state(payload):
    """Сохранить состояние рабочей области. Возвращает {ok, folder, updated}."""
    payload = payload if isinstance(payload, dict) else {}
    folder = payload.get("folder") or "inbox"
    windows = payload.get("note_windows")
    if not isinstance(windows, dict):
        windows = {}
    # Нормализуем позиции: только числа/строки, чтобы страница не падала на
    # неожиданных типах после ручного запроса.
    clean_windows = {}
    for key, value in windows.items():
        if isinstance(value, dict):
            clean_windows[str(key)] = value
    canvas = payload.get("canvas_data")
    if canvas is not None and not isinstance(canvas, str):
        canvas = None
    if isinstance(canvas, str) and len(canvas.encode("utf-8", "replace")) > MAX_CANVAS:
        return {"ok": False, "error": "canvas_data слишком большой"}
    updated = payload.get("updated")
    try:
        updated = float(updated)
    except (TypeError, ValueError):
        import time
        updated = time.time()
    data = {"folder": str(folder), "updated": updated,
            "note_windows": clean_windows, "canvas_data": canvas}
    text = json.dumps(data, ensure_ascii=False)
    with _LOCK:
        path = _path(folder)
        tmp = path.with_suffix(".json.tmp")
        try:
            tmp.write_text(text, encoding="utf-8")
            os.replace(tmp, path)
        except OSError as exc:
            try:
                tmp.unlink()
            except OSError:
                pass
            return {"ok": False, "error": str(exc)}
    return {"ok": True, "folder": data["folder"], "updated": updated}


def list_notes(folder):
    """Заметки рабочей области в том же формате, что и `/api/notes/list`."""
    return {"folder": str(folder or "inbox"),
            "articles": notes.list_articles(folder=folder)}


def ai_query(folder, query):
    """Спросить локальный движок по содержимому заметок рабочей области."""
    query = str(query or "").strip()
    if not query:
        return {"error": "Пустой запрос"}
    # Контекст: заголовки и тексты заметок этой папки (обрезаем, чтобы не
    # переполнить окно модели на больших рабочих областях).
    context_parts = []
    try:
        for note in notes.list_articles(folder=folder)[:20]:
            body = str(note.get("content") or "")[:1500]
            context_parts.append("Заметка: %s\n%s" % (note.get("title") or "", body))
    except Exception:
        context_parts = []
    system = ("Ты — помощник рабочего пространства Infinity OS. "
              "Отвечай по-русски кратко и по делу.")
    messages = [{"role": "system", "content": system}]
    if context_parts:
        messages.append({"role": "system",
                         "content": "Заметки рабочей области:\n\n" + "\n\n".join(context_parts)})
    messages.append({"role": "user", "content": query})
    try:
        from . import agent
        if not agent.server_status().get("running"):
            return {"error": "Локальный движок AI не запущен. "
                             "Откройте «Модели» и запустите движок."}
        answer = agent._llm_complete(messages, temperature=0.4, max_tokens=900)
        return {"response": answer or ""}
    except Exception as exc:
        return {"error": "Не удалось получить ответ: %s" % (str(exc)[:200])}
