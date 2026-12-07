"""llama.cpp adapter for the vendored Education module.

The original module imports ``modules.llm_service`` and calls
``lm_studio_request(...)``.  InfinityOS keeps its single local OpenAI-compatible
llama-server in ``shell.agent``; this adapter maps the call onto it.
"""
from __future__ import annotations

import http.client
import json
import threading
import time
import urllib.parse

from .. import agent

_LOCK = threading.Lock()
_LAST_START = 0.0


def _base_parts():
    parsed = urllib.parse.urlparse(agent._base_url())
    host = parsed.hostname or "127.0.0.1"
    port = parsed.port or (443 if parsed.scheme == "https" else 8091)
    path = (parsed.path or "/v1").rstrip("/") + "/chat/completions"
    return parsed.scheme, host, port, path


def _headers():
    ai = agent._ai_cfg()
    headers = {"Content-Type": "application/json"}
    key = str(ai.get("api_key") or "").strip()
    if key:
        headers["Authorization"] = "Bearer " + key
    return headers


def _model():
    ai = agent._ai_cfg()
    return agent._resolve_model(ai) or str(ai.get("cloud_model") or ai.get("model") or "").strip()


def ensure_ready(timeout=120):
    """Start llama-server when needed. Returns ``(ok, error)``."""
    global _LAST_START
    status = agent.server_status(force=True)
    if status.get("running"):
        return True, ""
    with _LOCK:
        status = agent.server_status(force=True)
        if status.get("running"):
            return True, ""
        # Do not hammer a missing/broken engine on every retry of _call_ai().
        if time.time() - _LAST_START < 15:
            return False, "Локальный ИИ ещё запускается"
        _LAST_START = time.time()
        ai = agent._ai_cfg()
        provider = str(ai.get("provider") or "local").strip().lower()
        if provider not in ("", "local"):
            # The AI tab is configured for an OpenAI-compatible cloud endpoint;
            # there is no local llama-server to start.
            return True, ""
        if not agent._resolve_model(ai):
            return False, ("Модель llama.cpp не найдена. Выберите .gguf на вкладке AI "
                           "в настройках или положите модель в ~/Models.")
        try:
            result = agent.start_server()
        except Exception as exc:  # pragma: no cover - subprocess errors
            return False, str(exc)
        if result.get("ok"):
            return True, ""
        return False, str(result.get("error") or "llama-server не запустился")


def _request(messages, max_tokens, temperature, model, stream):
    scheme, host, port, path = _base_parts()
    payload = {
        "messages": list(messages or []),
        "stream": bool(stream),
        "temperature": float(temperature if temperature is not None else 0.7),
        "max_tokens": int(max_tokens or 2048),
    }
    chosen = model or _model()
    if chosen:
        payload["model"] = chosen
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    if scheme == "https":
        conn = http.client.HTTPSConnection(host, port, timeout=900)
    else:
        conn = http.client.HTTPConnection(host, port, timeout=900)
    try:
        conn.request("POST", path, body=body, headers=_headers())
        response = conn.getresponse()
        if response.status != 200:
            detail = response.read(600).decode("utf-8", "replace")
            return None, "HTTP %d: %s" % (response.status, detail[:400])
        if not stream:
            raw = response.read()
            try:
                data = json.loads(raw.decode("utf-8", "replace") or "{}")
            except ValueError:
                return None, "Некорректный ответ llama-server"
            choice = (data.get("choices") or [{}])[0]
            message = choice.get("message") or {}
            content = (message.get("content")
                       or message.get("reasoning_content")
                       or choice.get("text") or "")
            return {"content": content,
                    "reasoning": message.get("reasoning_content") or "",
                    "raw": data}, ""

        parts = []
        reasoning = []
        while True:
            line = response.readline()
            if not line:
                break
            text = line.decode("utf-8", "replace").strip()
            if not text.startswith("data:"):
                continue
            payload_text = text[5:].strip()
            if payload_text in ("", "[DONE]"):
                continue
            try:
                item = json.loads(payload_text)
            except ValueError:
                continue
            choice = (item.get("choices") or [{}])[0]
            delta = choice.get("delta") or {}
            if delta.get("content"):
                parts.append(str(delta["content"]))
            if delta.get("reasoning_content"):
                reasoning.append(str(delta["reasoning_content"]))
        return {"content": "".join(parts), "reasoning": "".join(reasoning)}, ""
    finally:
        try:
            conn.close()
        except Exception:
            pass


def lm_studio_request(messages, max_tokens=2048, temperature=0.7,
                      stream=False, model=None, **_kwargs):
    """InfinitySearch-compatible non-streaming/streaming chat call."""
    ok, error = ensure_ready()
    if not ok:
        return {"content": "Ошибка: " + error}
    try:
        result, error = _request(messages, max_tokens, temperature, model, stream)
    except Exception as exc:  # noqa: BLE001 - returned to the caller as text
        return {"content": "Ошибка: " + str(exc)}
    if result is None:
        return {"content": "Ошибка: " + (error or "llama-server недоступен")}
    return result
