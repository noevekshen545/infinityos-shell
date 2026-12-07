"""Чат с базой знаний Infinity OS.

Зачем отдельный модуль: обычный `/api/ask` умеет «подмешать базу», но не
даёт выбрать режим и не показывает источники так, как это нужно чату.
Здесь три честных режима:

* ``base``   — отвечает только база: находим фрагменты и показываем их с
  номерами, без модели. Работает даже без запущенного llama.cpp;
* ``hybrid`` — база + модель: фрагменты уходят в контекст, модель обязана
  ссылаться на них номерами ``[n]``;
* ``model``  — только модель, база не используется.

Ответ всегда содержит ``sources`` — тот же список, что видит пользователь,
поэтому цитаты не расходятся с текстом. История чата передаётся клиентом
(последние несколько сообщений), сервер её не хранит: чат должен работать и
после перезапуска оболочки, и без записи лишнего на диск.
"""
from . import ai_bridge, knowledge

MODES = ("base", "hybrid", "model")
_MAX_HISTORY = 8
_SYSTEM = ("Ты — помощник по базе знаний Infinity OS. Отвечай по-русски, кратко "
           "и по делу. Если ниже даны фрагменты базы, опирайся только на них: "
           "ссылайся на источники номерами в квадратных скобках, например [1], "
           "и прямо говори, если ответа в базе нет.")


def _public_sources(hits):
    rows = []
    for number, hit in enumerate(hits, 1):
        rows.append({
            "n": number,
            "title": hit.get("title") or "",
            "source": hit.get("source") or "",
            "label": hit.get("label") or hit.get("source") or "материал",
            "doc": hit.get("doc") or "",
            "scope": hit.get("scope") or "",
            "score": round(float(hit.get("score") or 0), 3),
            "snippet": str(hit.get("text") or "")[:320],
        })
    return rows


def _history_messages(history):
    messages = []
    for item in (history or [])[-_MAX_HISTORY:]:
        if not isinstance(item, dict):
            continue
        role = str(item.get("role") or "").strip().lower()
        text = str(item.get("text") or item.get("content") or "").strip()
        if role in ("user", "assistant") and text:
            messages.append({"role": role, "content": text[:4000]})
    return messages


def _base_answer(hits):
    """Ответ без модели: сами фрагменты, аккуратно подписанные."""
    if not hits:
        return ("В базе ничего не нашлось. Проверьте область (общая/личная), "
                "источники и что материалы проиндексированы.")
    parts = []
    for number, hit in enumerate(hits, 1):
        label = hit.get("label") or hit.get("source") or "материал"
        title = hit.get("title") or "Без названия"
        text = str(hit.get("text") or "").strip()
        parts.append("[%d] %s «%s»\n%s" % (number, label, title, text[:900]))
    return "Нашёл в базе:\n\n" + "\n\n".join(parts)


def ask(question, mode="hybrid", scope="", sources=None, history=None, limit=5):
    """Ответ чата. Возвращает {ok, answer, mode, sources, model, error}."""
    question = str(question or "").strip()
    if not question:
        return {"ok": False, "error": "Пустой вопрос"}
    mode = mode if mode in MODES else "hybrid"
    scope = scope if scope in knowledge.SCOPES else ""
    hits = []
    if mode in ("base", "hybrid"):
        try:
            hits = knowledge.search(question, scope=scope or None,
                                    limit=max(1, min(12, int(limit or 5))),
                                    sources=sources)
        except knowledge.KnowledgeError as exc:
            if mode == "base":
                return {"ok": False, "error": str(exc), "mode": mode}
            hits = []
        except Exception:
            hits = []
    public = _public_sources(hits)

    if mode == "base":
        return {"ok": True, "answer": _base_answer(hits), "mode": mode,
                "sources": public, "model": ""}

    messages = [{"role": "system", "content": _SYSTEM}]
    messages.extend(_history_messages(history))
    if mode == "hybrid":
        if hits:
            context = knowledge.context_for(question, limit=max(1, min(12, int(limit or 5))),
                                            sources=sources, scope=scope or None)[0]
            messages.append({"role": "system",
                             "content": "Фрагменты базы знаний:\n\n" + context[:12000]})
        else:
            messages.append({"role": "system",
                             "content": "В базе ничего не нашлось. Скажи об этом "
                                        "и ответь по общим знаниям, явно помечая, "
                                        "что это не из базы."})
    messages.append({"role": "user", "content": question})
    result = ai_bridge.chat(messages, timeout=120)
    if not result.get("ok"):
        return {"ok": False, "error": result.get("error") or "AI недоступен",
                "mode": mode, "sources": public}
    return {"ok": True, "answer": result.get("text") or "", "mode": mode,
            "sources": public, "model": result.get("model") or ""}


def add_answer(title, text, scope="", question=""):
    """Кнопка «В базу знаний» в чате."""
    head = str(title or "").strip()
    if not head:
        head = (str(question or "").strip()[:80] or "Ответ чата")
    return knowledge.add_text(head, text, scope=scope or "personal", source="chat")
