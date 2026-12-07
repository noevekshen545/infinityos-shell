"""Общий мост к локальному AI (llama.cpp) для всех модулей Infinity OS.

Модули «Заметки», «Книги» и «ZIM» используют один и тот же OpenAI-совместимый
эндпоинт, который поднимает llama.cpp. Настройки берутся из секции `ai`
конфигурации оболочки — той же, что использует агент, поэтому при запуске
llama.cpp из центра управления все модули начинают работать автоматически,
без отдельной настройки.
"""
import html as _html
import json
import re
import threading
import time
import urllib.error
import urllib.request

from . import core

DEFAULT_PORT = 8091
DEFAULT_TIMEOUT = 180

# 2.1: /api/ai/status зовётся панелью раз в 5 с. status() делает до трёх
# HTTP-запросов к локальному/облачному API (/health, /models). Кэш на 4 с
# склеивает опрос панели и поповера, не мешая смене настроек: ключ включает
# провайдера, URL, порт, модель и наличие ключа.
_STATUS_LOCK = threading.Lock()
_STATUS_CACHE = (None, 0.0, None)
_STATUS_TTL = 4.0


CLOUD_PROVIDERS = {
    "openai": "https://api.openai.com/v1",
    "deepseek": "https://api.deepseek.com/v1",
    "openrouter": "https://openrouter.ai/api/v1",
    "groq": "https://api.groq.com/openai/v1",
    "mistral": "https://api.mistral.ai/v1",
    "together": "https://api.together.xyz/v1",
    "custom": "",
}


def config():
    cfg = core.load_config()
    ai = cfg.get("ai") if isinstance(cfg.get("ai"), dict) else {}
    provider = str(ai.get("provider") or "local").strip().lower()
    if provider not in CLOUD_PROVIDERS and provider != "local":
        provider = "local"
    url = str(ai.get("url") or "").strip().rstrip("/")
    try:
        port = int(ai.get("port") or DEFAULT_PORT)
    except (TypeError, ValueError):
        port = DEFAULT_PORT
    if not url:
        url = "http://127.0.0.1:%d/v1" % port
    base_url = str(ai.get("base_url") or "").strip().rstrip("/")
    if provider != "local":
        # Облачный провайдер: адрес берём из base_url, затем из url,
        # затем — официальный адрес провайдера.
        cloud_url = base_url or (url if url and "127.0.0.1" not in url and "localhost" not in url else "")
        if not cloud_url:
            cloud_url = CLOUD_PROVIDERS.get(provider) or CLOUD_PROVIDERS["openai"]
        url = cloud_url
    try:
        temperature = float(ai.get("temperature") if ai.get("temperature") is not None else 0.7)
    except (TypeError, ValueError):
        temperature = 0.7
    try:
        max_tokens = int(ai.get("max_tokens") or 2048)
    except (TypeError, ValueError):
        max_tokens = 2048
    model = str(ai.get("model") or "")
    if provider != "local":
        model = str(ai.get("cloud_model") or model or "gpt-4o-mini")
    return {
        "provider": provider,
        "url": url,
        "port": port,
        "model": model,
        "api_key": str(ai.get("api_key") or "").strip(),
        "fallback_local": ai.get("fallback_local", True) is not False,
        "temperature": max(0.0, min(2.0, temperature)),
        "max_tokens": max(64, min(32768, max_tokens)),
    }


def _headers(cfg, accept="application/json"):
    headers = {"Content-Type": "application/json", "Accept": accept}
    if cfg.get("api_key"):
        headers["Authorization"] = "Bearer " + cfg["api_key"]
        if cfg.get("provider") == "openrouter":
            headers.setdefault("HTTP-Referer", "https://infinityos.local")
            headers.setdefault("X-Title", "Infinity OS")
    return headers


def _origin(url):
    return url[:-3].rstrip("/") if url.endswith("/v1") else url.rstrip("/")


def _get_json(url, timeout, cfg=None):
    headers = _headers(cfg or config())
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8", "replace") or "{}")


def models(timeout=2.0):
    cfg = config()
    try:
        data = _get_json(cfg["url"] + "/models", timeout, cfg)
        items = data.get("data") or []
        ids = [str(item.get("id")) for item in items if item.get("id")]
        return {"ok": True, "models": ids, "provider": cfg["provider"]}
    except Exception as exc:
        return {"ok": False, "models": [], "provider": cfg["provider"], "error": str(exc)}


def available(timeout=1.5):
    cfg = config()
    if cfg["provider"] != "local":
        # Облачный провайдер не поднимает локальный сервер: он доступен,
        # если задан ключ и адрес API.
        return bool(cfg.get("api_key") and cfg.get("url"))
    try:
        _get_json(_origin(cfg["url"]) + "/health", timeout)
        return True
    except Exception:
        pass
    try:
        data = _get_json(cfg["url"] + "/models", timeout)
        return bool(data)
    except Exception:
        return False


def status(force=False):
    global _STATUS_CACHE
    cfg = config()
    key = (cfg["provider"], cfg["url"], cfg["port"], cfg["model"],
           bool(cfg.get("api_key")))
    now = time.time()
    if not force:
        with _STATUS_LOCK:
            cached_key, cached_ts, cached = _STATUS_CACHE
            if cached_key == key and cached is not None and now - cached_ts < _STATUS_TTL:
                return dict(cached)
    if cfg["provider"] != "local":
        # Облачный провайдер не требует локального сервера и не должен
        # дёргать сеть на каждый опрос панели/виджетов.
        result = {
            "running": bool(cfg.get("api_key") and cfg.get("url")),
            "url": cfg["url"],
            "port": cfg["port"],
            "model": cfg["model"] or "gpt-4o-mini",
            "models": [cfg["model"]] if cfg["model"] else [],
            "provider": cfg["provider"],
            "cloud": True,
        }
    else:
        running = available()
        model = cfg["model"]
        models_list = []
        if running:
            info = models()
            models_list = info.get("models") or []
            if not model and models_list:
                model = models_list[0]
        result = {
            "running": running,
            "url": cfg["url"],
            "port": cfg["port"],
            "model": model,
            "models": models_list,
            "provider": cfg["provider"],
            "cloud": False,
        }
    with _STATUS_LOCK:
        _STATUS_CACHE = (key, now, dict(result))
    return dict(result)


def _model_id(cfg):
    if cfg.get("model"):
        return cfg["model"]
    if cfg.get("provider") != "local":
        return "gpt-4o-mini"
    info = models(timeout=2.0)
    items = info.get("models") or []
    return items[0] if items else "local-model"


def _payload(messages, cfg, stream=False, temperature=None, max_tokens=None):
    return {
        "model": _model_id(cfg),
        "messages": messages,
        "temperature": cfg["temperature"] if temperature is None else temperature,
        "max_tokens": cfg["max_tokens"] if max_tokens is None else max_tokens,
        "stream": bool(stream),
    }


def _local_cfg():
    """Настройки локального llama.cpp — для отказоустойчивости облака."""
    raw = core.load_config().get("ai")
    ai = raw if isinstance(raw, dict) else {}
    try:
        port = int(ai.get("port") or DEFAULT_PORT)
    except (TypeError, ValueError):
        port = DEFAULT_PORT
    base = str(ai.get("url") or "").strip().rstrip("/")
    if not base or ("127.0.0.1" not in base and "localhost" not in base):
        base = "http://127.0.0.1:%d/v1" % port
    try:
        temperature = float(ai.get("temperature") if ai.get("temperature") is not None else 0.7)
    except (TypeError, ValueError):
        temperature = 0.7
    try:
        max_tokens = int(ai.get("max_tokens") or 2048)
    except (TypeError, ValueError):
        max_tokens = 2048
    return {
        "provider": "local", "url": base, "port": port,
        "model": str(ai.get("model") or ""), "api_key": "",
        "fallback_local": True,
        "temperature": max(0.0, min(2.0, temperature)),
        "max_tokens": max(64, min(32768, max_tokens)),
    }


def _chat_with(cfg, messages, temperature=None, max_tokens=None,
               timeout=DEFAULT_TIMEOUT):
    body = json.dumps(_payload(messages, cfg, False, temperature, max_tokens)).encode("utf-8")
    req = urllib.request.Request(
        cfg["url"] + "/chat/completions", data=body,
        headers=_headers(cfg),
        method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            data = json.loads(resp.read().decode("utf-8", "replace") or "{}")
    except urllib.error.HTTPError as exc:
        detail = ""
        try:
            detail = exc.read().decode("utf-8", "replace")[:400]
        except Exception:
            pass
        return {"ok": False, "error": "AI вернул HTTP %s %s" % (exc.code, detail)}
    except (urllib.error.URLError, OSError) as exc:
        label = "Облачный AI" if cfg.get("provider") != "local" else "Локальный AI"
        return {"ok": False, "error": "%s недоступен: %s" % (label, exc)}
    except ValueError:
        return {"ok": False, "error": "AI вернул некорректный ответ"}
    choices = data.get("choices") or []
    if not choices:
        return {"ok": False, "error": "AI не вернул ответ"}
    message = choices[0].get("message") or {}
    text = message.get("content")
    if text is None:
        text = choices[0].get("text") or ""
    return {"ok": True, "text": str(text).strip(), "model": data.get("model") or ""}


def chat(messages, temperature=None, max_tokens=None, timeout=DEFAULT_TIMEOUT):
    """Один запрос без потоковой передачи. Возвращает {ok, text} или {ok:False,error}."""
    cfg = config()
    result = _chat_with(cfg, messages, temperature, max_tokens, timeout)
    if (not result.get("ok") and cfg.get("provider") != "local"
            and cfg.get("fallback_local", True)):
        fallback = _chat_with(_local_cfg(), messages, temperature, max_tokens, timeout)
        if fallback.get("ok"):
            fallback["fallback"] = True
            return fallback
    return result


def _stream_with(cfg, messages, temperature=None, max_tokens=None,
                 timeout=DEFAULT_TIMEOUT):
    body = json.dumps(_payload(messages, cfg, True, temperature, max_tokens)).encode("utf-8")
    req = urllib.request.Request(
        cfg["url"] + "/chat/completions", data=body,
        headers=_headers(cfg, "text/event-stream"),
        method="POST")
    resp = urllib.request.urlopen(req, timeout=timeout)
    try:
        for raw in resp:
            line = raw.decode("utf-8", "replace").strip()
            if not line or not line.startswith("data:"):
                continue
            chunk = line[5:].strip()
            if chunk == "[DONE]":
                break
            try:
                data = json.loads(chunk)
            except ValueError:
                continue
            if data.get("error"):
                yield {"error": str(data["error"])}
                return
            for choice in data.get("choices") or []:
                delta = choice.get("delta") or {}
                piece = delta.get("content")
                if piece:
                    yield {"delta": piece}
    finally:
        try:
            resp.close()
        except Exception:
            pass


def _friendly_error(exc, cfg):
    """Понятный текст вместо «<urlopen error [Errno 111] Connection refused>».

    Сообщение видит пользователь в чате, поэтому оно должно объяснять, что
    именно сделать, а не показывать питоновский трейс.
    """
    text = str(exc or "").strip()
    low = text.lower()
    if "refused" in low or "errno 111" in low or "timed out" in low or "urlopen error" in low:
        if cfg.get("provider") == "local":
            return ("Локальный AI не запущен. Откройте Настройки → AI и включите "
                    "локальную модель (llama.cpp).")
        return "Облачный AI недоступен: проверьте адрес и ключ в Настройках → AI."
    return text or "Не удалось получить ответ от AI"


def stream(messages, temperature=None, max_tokens=None, timeout=DEFAULT_TIMEOUT):
    """Генератор кусков текста для SSE, с откатом на локальную модель."""
    cfg = config()
    try:
        yield from _stream_with(cfg, messages, temperature, max_tokens, timeout)
        return
    except Exception as exc:
        if cfg.get("provider") == "local" or not cfg.get("fallback_local", True):
            yield {"error": _friendly_error(exc, cfg)}
            return
    try:
        yield from _stream_with(_local_cfg(), messages, temperature, max_tokens, timeout)
    except Exception as exc:
        yield {"error": _friendly_error(exc, _local_cfg())}


# ─────────────────────────── высокоуровневые сценарии ───────────────────────────
SYSTEM_RU = ("Ты — встроенный помощник Infinity OS. Отвечай по-русски, кратко и по делу. "
             "Если дан текст статьи или книги, опирайся на него и не выдумывай факты.")
SYSTEM_BOOK = ("Ты — помощник по чтению в Infinity OS. Отвечай по-русски. "
               "Используй предоставленный текст книги; если ответа в нём нет, скажи об этом.")
SYSTEM_TRANSLATE = ("Ты — профессиональный переводчик. Переведи текст пользователя. "
                    "Верни только перевод, без пояснений, кавычек и markdown.")


def ask(question, article="", mode="free", timeout=DEFAULT_TIMEOUT,
        use_knowledge=False):
    question = str(question or "").strip()
    if not question:
        return {"ok": False, "error": "Пустой вопрос"}
    context = str(article or "").strip()
    sources = []
    # Мини-виджет агента просит подмешать локальную базу знаний (Qdrant).
    # Явный текст статьи имеет приоритет: если он передан, не разбавляем
    # его результатами поиска по всей библиотеке.
    if use_knowledge and not context:
        try:
            from . import knowledge
            if knowledge.ensure_running(timeout=10.0):
                kctx, hits = knowledge.context_for(
                    question, sources=knowledge.selected_sources())
                if kctx:
                    context = kctx
                    sources = [{
                        "n": number,
                        "title": hit.get("title") or "",
                        "source": hit.get("source") or "",
                        "label": hit.get("label") or "",
                        "doc": hit.get("doc") or "",
                        "score": round(float(hit.get("score") or 0), 3),
                        "snippet": str(hit.get("text") or "")[:220],
                    } for number, hit in enumerate(hits, 1)]
        except Exception:
            sources = []
    system = SYSTEM_RU
    if mode == "eli5":
        system += " Объясняй максимально просто, как ребёнку."
    if sources:
        system += (" Ниже — фрагменты из локальной базы знаний. Ссылайся на них "
                   "номерами в квадратных скобках, например [1]; не выдумывай "
                   "фактов, которых там нет.")
    messages = [{"role": "system", "content": system}]
    if context:
        messages.append({"role": "user", "content": "Текст для контекста:\n" + context[:16000]})
    messages.append({"role": "user", "content": question})
    result = chat(messages, timeout=timeout)
    if sources:
        result["sources_detail"] = sources
        result["sources"] = len(sources)
    return result


def ask_book(book_path, question, mode="free", current_chapter=None,
             chapters_window=None, timeout=DEFAULT_TIMEOUT):
    from . import books_compat  # локальный импорт: избегаем цикла при старте

    question = str(question or "").strip()
    if not question:
        return {"ok": False, "error": "Пустой вопрос"}
    if current_chapter is not None:
        data = books_compat.read_book(book_path, int(current_chapter))
    else:
        data = books_compat.read_book(book_path)
    if not data or data.get("error"):
        return {"ok": False, "error": (data or {}).get("error") or "Не удалось прочитать книгу"}
    title = data.get("title") or ""
    author = data.get("author") or ""
    if data.get("chapter"):
        text = data["chapter"].get("text") or ""
    else:
        text = data.get("full_text") or ""
    try:
        window = int(chapters_window or 0)
    except (TypeError, ValueError):
        window = 0
    if window and data.get("chapters"):
        idx = int(current_chapter or 0)
        parts = [c.get("text") or "" for c in data["chapters"][idx:idx + window]]
        text = "\n\n".join(parts)
    if not text:
        return {"ok": False, "error": "В книге не найден текст"}
    messages = [
        {"role": "system", "content": SYSTEM_BOOK + (" Книга: %s — %s." % (title, author) if title else "")},
        {"role": "user", "content": "Фрагмент книги:\n" + text[:16000]},
        {"role": "user", "content": question},
    ]
    result = chat(messages, timeout=timeout)
    result["mode"] = mode
    result["title"] = title
    return result


def _plain_text(markup, limit=6000):
    text = re.sub(r"(?is)<(script|style)[^>]*>.*?</\1>", " ", str(markup or ""))
    text = re.sub(r"(?s)<[^>]+>", " ", text)
    text = _html.unescape(text)
    text = re.sub(r"\s+", " ", text).strip()
    return text[:limit]


def ask_database(question, limit=3, timeout=DEFAULT_TIMEOUT):
    """Ответ по содержимому ZIM-библиотеки: ищем статьи и даём их модели.

    Полнотекстового индекса у нас нет, поэтому берём лучшие совпадения
    Searcher'а libzim и передаём выжимку как контекст. Если библиотека пуста
    или вопрос не находится, модель отвечает из общих знаний — это лучше,
    чем ошибка.
    """
    from . import zim as zim_mod

    question = str(question or "").strip()
    if not question:
        return {"ok": False, "error": "Пустой вопрос"}
    context = []
    try:
        for archive in zim_mod.scan()[:12]:
            found = zim_mod.search_entries(archive.get("path") or archive.get("file") or "",
                                           question, page=1, per_page=int(limit))
            for item in (found.get("items") or [])[:limit]:
                entry = zim_mod.entry(archive.get("path") or archive.get("file") or "",
                                      item.get("path") or "")
                body = _plain_text(entry.get("content") or "")
                if len(body) < 120:
                    continue
                context.append("%s — %s\n%s" % (
                    archive.get("name") or "", item.get("title") or "", body[:3500]))
                if len(context) >= int(limit):
                    break
            if len(context) >= int(limit):
                break
    except Exception:
        context = []
    text = "\n\n".join(context)
    system = SYSTEM_RU
    messages = [{"role": "system", "content": system}]
    if text:
        messages.append({"role": "user", "content": "Статьи из библиотеки:\n" + text[:16000]})
    else:
        messages.append({"role": "user", "content": "В локальной библиотеке ничего не нашлось по вопросу. Ответь из общих знаний и уточни это."})
    messages.append({"role": "user", "content": question})
    result = chat(messages, timeout=timeout)
    result["sources"] = len(context)
    return result


def translate(text, src="en", dst="ru", timeout=DEFAULT_TIMEOUT):
    text = str(text or "").strip()
    if not text:
        return {"ok": False, "error": "Пустой текст"}
    messages = [
        {"role": "system", "content": SYSTEM_TRANSLATE},
        {"role": "user", "content": "Переведи с %s на %s:\n\n%s" % (src or "auto", dst or "ru", text)},
    ]
    return chat(messages, temperature=0.2, timeout=timeout)


def suggest_links(notes, limit=80):
    """Просит модель найти семантически связанные заметки.

    notes — список словарей с id/title/body. Возвращает список пар id.
    """
    items = []
    for note in notes[:limit]:
        body = str(note.get("body") or "").replace("\n", " ")[:240]
        items.append({"id": str(note.get("id")), "title": str(note.get("title") or ""), "body": body})
    if len(items) < 2:
        return {"ok": True, "pairs": []}
    prompt = (
        "Ниже список заметок в формате JSON. Найди пары заметок, которые "
        "связаны по смыслу (общая тема, упоминание, продолжение мысли). "
        "Верни только JSON-массив пар id, например [[\"id1\",\"id2\"]]. "
        "Не добавляй пояснений. Максимум 40 пар.\n\n" + json.dumps(items, ensure_ascii=False))
    result = chat([
        {"role": "system", "content": "Ты анализируешь заметки и возвращаешь только JSON."},
        {"role": "user", "content": prompt},
    ], temperature=0.1, max_tokens=1200, timeout=120)
    if not result.get("ok"):
        return {"ok": False, "pairs": [], "error": result.get("error")}
    text = result.get("text") or ""
    start, end = text.find("["), text.rfind("]")
    if start < 0 or end <= start:
        return {"ok": True, "pairs": []}
    try:
        raw = json.loads(text[start:end + 1])
    except ValueError:
        return {"ok": True, "pairs": []}
    valid = {item["id"] for item in items}
    pairs = []
    for pair in raw:
        if not isinstance(pair, (list, tuple)) or len(pair) < 2:
            continue
        left, right = str(pair[0]), str(pair[1])
        if left in valid and right in valid and left != right:
            pairs.append((left, right))
    return {"ok": True, "pairs": pairs}
