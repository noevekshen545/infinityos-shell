"""AI База знаний: хранение пар «вопрос → ответ» для страницы `/ai`.

Данные лежат в `DATA_DIR/ai_answers.json` — простой список записей. Формат
намеренно совпадает с тем, что ожидает портированная страница эталона:
`{id, question, answer, answer_preview, created, updated}`.

Все операции сериализованы общим замком, запись атомарная (tmp + replace):
страница шлёт несколько запросов подряд, и файл не должен оставаться
полузаписанным.
"""
import json
import os
import threading
import time
import uuid

from .core import DATA_DIR, ensure_dirs

_LOCK = threading.RLock()
PAGE_SIZE = 12


def _path():
    ensure_dirs()
    return DATA_DIR / "ai_answers.json"


def _load():
    path = _path()
    if not path.is_file():
        return {"answers": []}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {"answers": []}
    if not isinstance(data, dict) or not isinstance(data.get("answers"), list):
        return {"answers": []}
    answers = [item for item in data["answers"] if isinstance(item, dict)]
    return {"answers": answers}


def _save(data):
    path = _path()
    tmp = path.with_suffix(".json.tmp")
    text = json.dumps(data, ensure_ascii=False)
    with _LOCK:
        try:
            tmp.write_text(text, encoding="utf-8")
            os.replace(tmp, path)
        except OSError:
            try:
                tmp.unlink()
            except OSError:
                pass
            raise


def _preview(text, limit=220):
    text = " ".join(str(text or "").split())
    return text[:limit]


def _public(item):
    created = item.get("created") or 0
    try:
        created = float(created)
    except (TypeError, ValueError):
        created = 0
    return {
        "id": str(item.get("id") or ""),
        "question": str(item.get("question") or ""),
        "answer": str(item.get("answer") or ""),
        "answer_preview": _preview(item.get("answer")),
        "created": created,
        "updated": item.get("updated") or created,
    }


def _sort(items):
    # Новые записи сверху; при равном времени — по id для стабильности.
    return sorted(items, key=lambda it: (float(it.get("created") or 0),
                                         str(it.get("id") or "")), reverse=True)


def list_answers(page=1):
    page = max(1, int(page or 1))
    with _LOCK:
        items = _sort(_load()["answers"])
    total = len(items)
    pages = max(1, (total + PAGE_SIZE - 1) // PAGE_SIZE)
    page = min(page, pages)
    start = (page - 1) * PAGE_SIZE
    chunk = [_public(it) for it in items[start:start + PAGE_SIZE]]
    return {"answers": chunk, "total": total, "pages": pages, "page": page}


def get_answer(answer_id):
    answer_id = str(answer_id or "")
    with _LOCK:
        for item in _load()["answers"]:
            if str(item.get("id")) == answer_id:
                return _public(item)
    return {"error": "not found"}


def search(query):
    words = [w for w in str(query or "").lower().split() if w]
    if not words:
        return {"results": []}
    found = []
    with _LOCK:
        for item in _sort(_load()["answers"]):
            haystack = ("%s\n%s" % (item.get("question") or "",
                                    item.get("answer") or "")).lower()
            if all(word in haystack for word in words):
                found.append(_public(item))
    return {"results": found}


def add(question, answer):
    question = str(question or "").strip()
    answer = str(answer or "").strip()
    if not question or not answer:
        return {"ok": False, "error": "Заполните вопрос и ответ"}
    now = time.time()
    item = {"id": uuid.uuid4().hex, "question": question, "answer": answer,
            "created": now, "updated": now}
    with _LOCK:
        data = _load()
        data["answers"].append(item)
        _save(data)
    return {"ok": True, "id": item["id"], "answer": _public(item)}


def update(answer_id, question=None, answer=None):
    answer_id = str(answer_id or "")
    with _LOCK:
        data = _load()
        for item in data["answers"]:
            if str(item.get("id")) != answer_id:
                continue
            if question is not None:
                question = str(question).strip()
                if not question:
                    return {"ok": False, "error": "Пустой вопрос"}
                item["question"] = question
            if answer is not None:
                answer = str(answer).strip()
                if not answer:
                    return {"ok": False, "error": "Пустой ответ"}
                item["answer"] = answer
            item["updated"] = time.time()
            _save(data)
            return {"ok": True, "answer": _public(item)}
    return {"ok": False, "error": "not found"}


def delete(answer_id):
    answer_id = str(answer_id or "")
    with _LOCK:
        data = _load()
        before = len(data["answers"])
        data["answers"] = [it for it in data["answers"]
                           if str(it.get("id")) != answer_id]
        if len(data["answers"]) == before:
            return {"ok": False, "error": "not found"}
        _save(data)
    return {"ok": True}
