"""Совместимость интерфейса Infinity Agent (/agentai) с нашим backend.

Эталонный интерфейс агента (hermes_module/frontend) — самостоятельное
приложение со своим HTTP API: сессии, модели, файлы, инструменты, плагины,
git, cron и т.д. Наша оболочка уже умеет чат, сессии, модели, файлы и
расписание, но под другими путями (`/api/agent/*`).

Здесь один переходник: страница и её ассеты взяты из эталона без правок,
а все запросы `/agentai/api/*`, `/agentai/v1/*`, `/agentai/health*`
обслуживаются этим модулем. Где функциональность есть — она
проксируется в `agent.py`/`files.py`; где её нет — возвращается пустой, но
корректный ответ, чтобы панель не падала.

Модуль ничего не рендерит и не меняет дизайн: только JSON.
"""

import base64
import json
import mimetypes
import os
import re
import subprocess
import time
from pathlib import Path

from . import agent, core, files, speech as speech_mod

STATE_DIR = Path(core.DATA_DIR) / "agentai"
PROFILE = "default"

_JSON = "application/json; charset=utf-8"


# ── Вспомогательное ───────────────────────────────────────────────────────

def _ensure_state():
    try:
        STATE_DIR.mkdir(parents=True, exist_ok=True)
    except OSError:
        pass
    return STATE_DIR


def _load(name, default):
    path = _ensure_state() / name
    try:
        with open(path, "r", encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return default


def _save(name, data):
    path = _ensure_state() / name
    tmp = path.with_suffix(path.suffix + ".tmp")
    try:
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump(data, fh, ensure_ascii=False, indent=2)
        os.replace(tmp, path)
    except OSError:
        pass
    return data


def _err(status, message):
    return status, {"ok": False, "error": message}


def _query_one(query, name, default=""):
    value = (query or {}).get(name)
    if isinstance(value, list):
        return value[0] if value else default
    return value if value is not None else default


def _model_name():
    cfg = core.load_config().get("agent", {})
    return str(cfg.get("model") or "")


def _models():
    items = []
    try:
        for model in agent.models():
            name = str(model.get("name") or os.path.basename(model.get("path") or ""))
            if not name:
                continue
            items.append({
                "id": name,
                "name": name,
                "object": "model",
                "owned_by": "local",
                "size": model.get("size") or 0,
                "path": model.get("path") or "",
                "ctx": 8192,
            })
    except Exception:
        pass
    return items


def _tool_rows():
    rows = []
    try:
        for tool in agent.tools_list():
            rows.append({
                "name": tool.get("name") or "",
                "display_name": tool.get("name") or "",
                "description": tool.get("description") or "",
                "enabled": True,
                "source": tool.get("file") or "",
            })
    except Exception:
        pass
    return rows


# ── Сессии ────────────────────────────────────────────────────────────────

def _session_row(session_id, full=None):
    full = full or agent.get_session(session_id) or {}
    messages = full.get("messages") or []
    ts = float(full.get("updated") or full.get("created") or time.time())
    return {
        "id": session_id,
        "title": full.get("title") or "Новый чат",
        "created_at": float(full.get("created") or ts),
        "updated_at": ts,
        "started_at": float(full.get("created") or ts),
        "last_active": ts,
        "message_count": len(messages),
        "model": _model_name(),
        "archived": False,
        "hidden": False,
        "is_internal_child": False,
        "preview": (full.get("preview") or ""),
    }


def _sessions(limit=None):
    rows = []
    for item in agent.list_sessions():
        if not isinstance(item, dict) or not item.get("id"):
            continue
        rows.append(_session_row(item["id"]))
    if limit:
        try:
            rows = rows[:max(1, int(limit))]
        except (TypeError, ValueError):
            pass
    return rows


def _session_list_response(rows):
    return {"ok": True, "sessions": rows, "data": rows, "total": len(rows)}


def _message_rows(session_id):
    session = agent.get_session(session_id) or {}
    rows = []
    for index, message in enumerate(session.get("messages") or []):
        if not isinstance(message, dict):
            continue
        role = str(message.get("role") or "user")
        if role in ("agent", "assistant"):
            role = "assistant"
        rows.append({
            "id": index + 1,
            "role": role,
            "content": message.get("content") or "",
            "created_at": float(session.get("updated") or time.time()),
        })
    return rows


def _create_session(title):
    session = agent.create_session(title or "Новый чат")
    return {"ok": True, "session": session, "data": session}


def _rename_session(session_id, title):
    session = agent.get_session(session_id)
    if not session:
        return _err(404, "сессия не найдена")
    agent.save_session(session_id, session.get("messages") or [], title)
    return 200, {"ok": True, "session": _session_row(session_id)}


def _truncate_session(session_id, after_id):
    session = agent.get_session(session_id)
    if not session:
        return _err(404, "сессия не найдена")
    try:
        keep = max(0, int(after_id))
    except (TypeError, ValueError):
        return _err(400, "after_message_id: ожидается число")
    messages = session.get("messages") or []
    removed = max(0, len(messages) - keep)
    agent.save_session(session_id, messages[:keep], session.get("title"))
    return 200, {"ok": True, "truncated_count": removed}


# ── SSE чата ──────────────────────────────────────────────────────────────

def _frame(event, payload):
    return ("event: %s\ndata: %s\n\n" % (
        event, json.dumps(payload, ensure_ascii=False))).encode("utf-8")


def stream_chat(session_id, payload):
    """Поток в формате эталонного интерфейса (assistant.delta → run.completed)."""
    text = payload.get("message") if isinstance(payload, dict) else ""
    if isinstance(text, list):
        # Мультимодальное сообщение: оставляем только текстовые части.
        parts = []
        for part in text:
            if isinstance(part, dict) and part.get("type") == "text":
                parts.append(str(part.get("text") or ""))
        text = "\n".join(p for p in parts if p)
    text = str(text or "")

    yield _frame("run.started", {"run_id": session_id, "session_id": session_id})
    answer = ""
    request_payload = {"session": session_id, "message": text}
    system_message = str(payload.get("system_message") or "").strip() if isinstance(payload, dict) else ""
    if not system_message:
        context = _load("profile_context.json", {})
        if isinstance(context, dict):
            system_message = str(context.get("prompt") or "").strip()
    if system_message:
        request_payload["system"] = system_message
    try:
        for chunk in agent.chat_stream_sse(request_payload):
            raw = chunk.strip()
            if not raw.startswith("data:"):
                continue
            try:
                data = json.loads(raw[5:].strip())
            except ValueError:
                continue
            if data.get("done"):
                answer = str(data.get("full_answer") or answer)
                sources = data.get("sources") or []
                yield _frame("assistant.completed", {
                    "content": answer, "sources": sources})
                yield _frame("run.completed", {
                    "final_response": answer,
                    "content": answer,
                    "sources": sources,
                    "usage": data.get("usage") or {},
                })
            elif data.get("delta"):
                answer += str(data["delta"])
                yield _frame("assistant.delta", {"delta": str(data["delta"])})
    except Exception as exc:
        yield _frame("run.completed", {"final_response": answer,
                                       "content": answer,
                                       "error": str(exc)})


def done_stream():
    yield _frame("run.completed", {"final_response": "", "content": ""})


def chat_once(session_id, payload):
    answer = ""
    for frame in stream_chat(session_id, payload):
        for line in frame.decode("utf-8").splitlines():
            if line.startswith("data:"):
                try:
                    data = json.loads(line[5:].strip())
                except ValueError:
                    continue
                if data.get("final_response") is not None:
                    answer = str(data.get("final_response") or answer)
    return 200, {"ok": True, "content": answer, "message": {"role": "assistant",
                                                           "content": answer}}


# ── Файлы ─────────────────────────────────────────────────────────────────

def _fs_list(path):
    result = files.list_dir(path or str(files.HOME))
    items = []
    for item in result.get("items") or []:
        items.append({
            "name": item.get("name") or "",
            "path": item.get("path") or "",
            "is_dir": bool(item.get("dir")),
            "size": int(item.get("size") or 0),
            "mtime": item.get("mtime") or 0,
            "ext": item.get("ext") or "",
        })
    return 200, {
        "ok": bool(result.get("ok")),
        "path": result.get("path") or path,
        "parent": result.get("parent") or "",
        "items": items,
        "files": items,
        "data": items,
    }


def _fs_read_text(path):
    result = files.read_text(path or "")
    if not result.get("ok"):
        return _err(400, result.get("error") or "не удалось прочитать файл")
    return 200, {"ok": True, "content": result.get("content") or "",
                 "text": result.get("content") or "",
                 "size": result.get("size") or 0,
                 "truncated": bool(result.get("truncated"))}


def _fs_write_text(path, content):
    result = files.write_text(path or "", content or "")
    if not result.get("ok"):
        return _err(400, result.get("error") or "не удалось записать файл")
    return 200, {"ok": True, "path": result.get("path") or path}


def _read_bytes(path):
    target = files._abs(path or "")
    if not files._ok(target) or not os.path.isfile(target):
        return None
    with open(target, "rb") as fh:
        return fh.read()


def _upload(raw, content_type):
    result = _multipart(raw or b"", content_type or "")
    blob = result.get("file")
    if not blob:
        return _err(400, "файл не передан")
    name = os.path.basename(str(result.get("filename") or "upload.bin")) or "upload.bin"
    dest_dir = str(result.get("path") or "").strip() or str(files.HOME)
    target_dir = files._abs(dest_dir)
    if not files._ok(target_dir):
        return _err(403, "путь запрещён")
    try:
        os.makedirs(target_dir, exist_ok=True)
        target = os.path.join(target_dir, name)
        if not files._writable(target):
            return _err(403, "Запись в этот каталог запрещена")
        with open(target, "wb") as fh:
            fh.write(blob)
    except OSError as exc:
        return _err(500, str(exc))
    return 200, {"ok": True, "path": target, "name": name}


def _multipart(body, content_type):
    match = re.search(r"boundary=([^;]+)", content_type or "")
    if not match:
        return {}
    boundary = match.group(1).strip().strip('"').encode("utf-8")
    fields = {}
    for part in body.split(b"--" + boundary):
        if part.startswith(b"\r\n"):
            part = part[2:]
        if part.startswith(b"--"):
            continue
        head, sep, data = part.partition(b"\r\n\r\n")
        if not sep:
            continue
        if data.endswith(b"\r\n"):
            data = data[:-2]
        name_match = re.search(br'name="([^"]*)"', head)
        file_match = re.search(br'filename="([^"]*)"', head)
        if not name_match:
            continue
        field = name_match.group(1).decode("utf-8", "replace")
        if file_match:
            fields["file"] = data
            fields["filename"] = file_match.group(1).decode("utf-8", "replace")
        else:
            fields[field] = data.decode("utf-8", "replace")
    return fields


# ── Профили, настройки, окружение ────────────────────────────────────────

def _profiles():
    name = core.load_config().get("user_name") or "Основной"
    row = {"id": PROFILE, "name": str(name), "is_active": True, "active": True}
    return {"ok": True, "profiles": [row], "data": [row], "active": PROFILE,
            "current": PROFILE}


def _env_rows():
    env = _load("env.json", {})
    rows = []
    for key in sorted(env):
        value = str(env[key])
        rows.append({
            "key": key,
            "value": "•" * min(12, len(value)) if value else "",
            "masked": True,
            "is_set": bool(value),
        })
    return {"ok": True, "env": rows, "data": rows, "items": rows}


def _config_raw():
    return 200, {"ok": True, "content": _load("config_raw.json", {}).get("content", "")}


def _direct_config():
    ai = agent._ai_cfg()
    url = str(ai.get("url") or "").strip()
    if not url:
        url = "http://127.0.0.1:%s/v1" % agent._port()
    return {"ok": True, "base_url": url, "model": str(ai.get("model") or ""),
            "key": str(ai.get("api_key") or "")}


def _status():
    engine = {}
    try:
        engine = agent.server_status()
    except Exception:
        pass
    return {
        "ok": True,
        "status": "ok",
        "gateway": "infinity-shell",
        "profile": PROFILE,
        "model": _model_name(),
        "engine": engine,
        "running": bool(engine.get("running")),
        "version": "1.0",
    }


def _jobs():
    rows = []
    for task in agent.scheduled_tasks():
        if not isinstance(task, dict):
            continue
        rows.append({
            "id": task.get("id") or "",
            "name": str(task.get("prompt") or "")[:80],
            "prompt": task.get("prompt") or "",
            "schedule": task.get("when") or "",
            "when": task.get("when") or "",
            "status": task.get("status") or "pending",
            "next_run": task.get("next_run") or 0,
            "model": task.get("model") or "",
        })
    return {"ok": True, "jobs": rows, "data": rows}


def _agent_files():
    folder = _ensure_state() / "prompts"
    try:
        folder.mkdir(parents=True, exist_ok=True)
    except OSError:
        pass
    names = []
    try:
        for name in sorted(os.listdir(folder)):
            if name.endswith((".md", ".txt")):
                names.append(name)
    except OSError:
        pass
    return {"ok": True, "files": names, "data": names,
            "prompt": _load("prompt.json", {}).get("content", "")}


def _prompt_get():
    return 200, {"ok": True, "content": _load("prompt.json", {}).get("content", "")}


def _prompt_save(payload):
    content = str((payload or {}).get("content") or "")
    _save("prompt.json", {"content": content})
    return 200, {"ok": True, "content": content}


# ── Личности, боты, панель профиля ───────────────────────────────────────

_DEFAULT_PERSONA = {
    "name": "default",
    "display_name": "Инфинити",
    "description": "Основной ассистент Infinity OS",
    "icon": "fa-robot",
    "soul": "",
    "soul_preview": "",
}


def _persona_store():
    data = _load("personas.json", {})
    rows = data.get("items") if isinstance(data.get("items"), list) else []
    known = {row.get("name") for row in rows if isinstance(row, dict)}
    if "default" not in known:
        rows.insert(0, dict(_DEFAULT_PERSONA))
    current = str(data.get("current") or "default")
    if current not in {row.get("name") for row in rows if isinstance(row, dict)}:
        current = "default"
    return {"items": rows, "current": current}


def _persona_rows():
    return [dict(row) for row in _persona_store()["items"]
            if isinstance(row, dict) and row.get("name")]


def _persona_response():
    store = _persona_store()
    rows = _persona_rows()
    return {"ok": True, "personas": rows, "data": rows,
            "current": store["current"], "profile": store["current"]}


def _persona_create(payload):
    data = payload if isinstance(payload, dict) else {}
    name = str(data.get("name") or "").strip()
    if not re.match(r"^[A-Za-z0-9_-]{1,64}$", name):
        return _err(400, "имя: латиница, цифры, дефис")
    store = _persona_store()
    rows = [row for row in store["items"] if isinstance(row, dict)]
    if any(row.get("name") == name for row in rows):
        return _err(409, "личность уже существует")
    soul = str(data.get("soul") or "")
    rows.append({
        "name": name,
        "display_name": str(data.get("display_name") or name),
        "description": str(data.get("description") or ""),
        "icon": str(data.get("icon") or "fa-masks-theater"),
        "soul": soul,
        "soul_preview": soul[:400],
    })
    store["items"] = rows
    store["current"] = name
    _save("personas.json", store)
    return 200, {"ok": True, "name": name, **_persona_response()}


def _persona_update(name, payload):
    data = payload if isinstance(payload, dict) else {}
    store = _persona_store()
    found = None
    for row in store["items"]:
        if isinstance(row, dict) and row.get("name") == name:
            found = row
            break
    if not found:
        return _err(404, "личность не найдена")
    if "display_name" in data:
        found["display_name"] = str(data.get("display_name") or name)
    if "description" in data:
        found["description"] = str(data.get("description") or "")
    if "icon" in data:
        found["icon"] = str(data.get("icon") or "fa-masks-theater")
    if "soul" in data:
        soul = str(data.get("soul") or "")
        found["soul"] = soul
        found["soul_preview"] = soul[:400]
    _save("personas.json", store)
    return 200, {"ok": True, "name": name, **_persona_response()}


def _persona_delete(name):
    if name == "default":
        return _err(400, "основную личность удалить нельзя")
    store = _persona_store()
    store["items"] = [row for row in store["items"]
                      if not (isinstance(row, dict) and row.get("name") == name)]
    if store.get("current") == name:
        store["current"] = "default"
    _save("personas.json", store)
    return 200, {"ok": True, "deleted": name}


def _persona_set_current(payload):
    name = str((payload or {}).get("name") or "default")
    if name not in {row.get("name") for row in _persona_rows()}:
        return _err(404, "личность не найдена")
    store = _persona_store()
    store["current"] = name
    _save("personas.json", store)
    return 200, _persona_response()


def _persona_session(key, title):
    """Сессия агента, привязанная к ключу панели личностей."""
    key = str(key or "persona-chat")
    mapping = _load("persona_sessions.json", {})
    session_id = mapping.get(key)
    if session_id and agent.get_session(session_id):
        return session_id
    created = agent.create_session(title or "Личность")
    mapping[key] = created["id"]
    _save("persona_sessions.json", mapping)
    return created["id"]


def stream_persona(payload):
    payload = payload if isinstance(payload, dict) else {}
    key = str(payload.get("session_key") or "persona-chat")
    session_id = _persona_session(key, str(payload.get("title") or "Личность"))
    for frame in stream_chat(session_id, {"message": payload.get("message") or ""}):
        yield frame


def _persona_history(key):
    mapping = _load("persona_sessions.json", {})
    session_id = mapping.get(str(key or "persona-chat"))
    rows = _message_rows(session_id) if session_id else []
    messages = [{"role": row["role"], "content": row["content"]} for row in rows]
    return {"ok": True, "messages": messages, "data": messages}


def _bots_response():
    rows = _persona_rows()
    return {"enabled": False, "ok": True, "profile": _persona_store()["current"],
            "personas": rows, "rooms": [], "result": []}


def _profile_panel():
    sessions = agent.list_sessions()
    messages = 0
    for item in sessions:
        session = agent.get_session(item.get("id")) or {}
        messages += len(session.get("messages") or [])
    items = []
    for item in sessions[:20]:
        session = agent.get_session(item.get("id")) or {}
        items.append({
            "id": item.get("id"),
            "title": item.get("title") or "Без названия",
            "persona": _persona_store()["current"],
            "messages": len(session.get("messages") or []),
            "last_active": item.get("updated") or 0,
            "pinned": False,
            "commits": [],
        })
    rows = _persona_rows()
    return {
        "ok": True,
        "profile": _persona_store()["current"],
        "counts": {"sessions": len(sessions), "rooms": 0,
                   "rooms_running": 0, "messages": messages,
                   "commits": 0, "personas": len(rows)},
        "sessions": {"items": items, "total": len(sessions)},
        "rooms": [], "commits": [],
        "personas": rows,
        "flags": {"bots": False, "vcs": False},
    }


def _persona_route(method, path, payload):
    if path == "/api/agentai/personas":
        if method == "POST":
            return _persona_create(payload)
        return 200, _persona_response()
    if path == "/api/agentai/personas/current":
        if method == "POST":
            return _persona_set_current(payload)
        return 200, _persona_response()
    match = re.match(r"^/api/agentai/personas/([^/]+)$", path)
    if match:
        name = match.group(1)
        if method == "PUT":
            return _persona_update(name, payload)
        if method == "DELETE":
            return _persona_delete(name)
        return 200, {"ok": True, "persona": next(
            (row for row in _persona_rows() if row.get("name") == name), None)}
    if path == "/api/agentai/bots/status":
        return 200, _bots_response()
    if path == "/api/agentai/bots/personas":
        return 200, {"ok": True, "personas": _persona_rows(),
                     "data": _persona_rows()}
    if path == "/api/agentai/bots/rooms":
        return 200, {"ok": True, "rooms": [], "result": []}
    if path.startswith("/api/agentai/bots/"):
        return _err(404, "режим ботов не поддерживается")
    if path == "/api/agentai/profile/panel":
        return 200, _profile_panel()
    match = re.match(r"^/api/agentai/session/([^/]+)$", path)
    if match:
        return 200, _persona_history(match.group(1))
    if path == "/api/agentai/reset":
        return 200, {"ok": True}
    if path == "/api/agentai/sessions":
        return 200, {"ok": True, "sessions": [], "data": []}
    return None


# ── Локальные команды (терминал и «!команда» в чате) ─────────────────────

_EXEC_LIMIT = 200000


def _exec_run(payload):
    """POST /api/exec: одна команда оболочки, как у эталонного агента.

    Эталон спрашивает подтверждение на первый вызов (409) и выполняет
    команду только с force=true. Сохраняем этот гейт: интерфейс сам
    показывает диалог, а случайный вызов без подтверждения ничего не делает.
    """
    data = payload if isinstance(payload, dict) else {}
    cmd = str(data.get("cmd") or "").strip()
    if not cmd:
        return _err(400, "команда не задана")
    if not data.get("force"):
        return 409, {
            "ok": False,
            "message": "Команда будет выполнена локально под текущим "
                       "пользователем. Подтвердите запуск.",
            "needs_confirm": True,
        }
    cwd = str(data.get("cwd") or "").strip() or os.path.expanduser("~")
    if not os.path.isdir(cwd):
        return _err(400, "каталог не найден: %s" % cwd)
    try:
        timeout = int(data.get("timeout") or 60)
    except (TypeError, ValueError):
        timeout = 60
    timeout = max(1, min(timeout, 600))
    started = time.time()
    argv = ["cmd", "/c", cmd] if os.name == "nt" else ["/bin/sh", "-c", cmd]
    try:
        proc = subprocess.run(argv, cwd=cwd, capture_output=True, text=True,
                              encoding="utf-8", errors="replace",
                              timeout=timeout)
        out = (proc.stdout or "") + (proc.stderr or "")
        code = proc.returncode
    except subprocess.TimeoutExpired as exc:
        out = ""
        for chunk in (exc.stdout, exc.stderr):
            if isinstance(chunk, bytes):
                chunk = chunk.decode("utf-8", "replace")
            out += chunk or ""
        out += "\n[команда прервана: превышено время %d с]" % timeout
        code = 124
    except OSError as exc:
        return _err(500, "не удалось запустить команду: %s" % exc)
    truncated = len(out) > _EXEC_LIMIT
    if truncated:
        out = out[:_EXEC_LIMIT] + "\n[вывод обрезан]"
    return 200, {
        "ok": True,
        "out": out,
        "code": code,
        "dur": round(time.time() - started, 3),
        "cwd": cwd,
        "truncated": truncated,
    }


# ── Роутер ────────────────────────────────────────────────────────────────

_SESSION_RE = re.compile(r"^/api/sessions/([^/]+)(?:/(.*))?$")
_PROFILE_RE = re.compile(r"^/api/profiles/([^/]+)(?:/(.*))?$")
_JOB_RE = re.compile(r"^/api/jobs/([^/]+)(?:/(.*))?$")


def handle(method, path, query=None, payload=None, raw=None, content_type=""):
    """Вернуть (status, dict) для одного запроса интерфейса /agentai."""
    payload = payload if isinstance(payload, dict) else {}
    path = "/" + (path or "").strip("/")
    if path == "/api/agentai/profile-context":
        context = _load("profile_context.json", {})
        if not isinstance(context, dict):
            context = {}
        # The Agent UI bridge reads a top-level `prompt`; keep `context` as
        # well for clients that want the structured profile.
        return 200, {"ok": True, "profile": PROFILE, **context,
                     "context": context}
    if path.startswith("/api/agentai/"):
        handled = _persona_route(method, path, payload)
        if handled:
            return handled

    if path in ("/health", "/health/", "/api/health", "/api/health/"):
        return 200, {"ok": True, "status": "ok", "service": "infinity-agent"}
    if path in ("/health/detailed", "/api/health/detailed"):
        return 200, {"ok": True, "status": "ok", "checks": _status()}

    if path == "/api/status":
        return 200, _status()
    if path == "/api/exec":
        return _exec_run(payload)
    if path == "/api/config":
        return _config_route(method, payload)
    if path == "/api/config/raw":
        if method == "PUT":
            content = str(payload.get("content") or "")
            _save("config_raw.json", {"content": content})
            return 200, {"ok": True, "content": content}
        return _config_raw()
    if path == "/api/env":
        return _env_route(method, query, payload)
    if path == "/api/env/reveal":
        key = str(payload.get("key") or "")
        value = _load("env.json", {}).get(key, "")
        return 200, {"ok": True, "key": key, "value": value}
    if path == "/api/direct/config":
        return 200, _direct_config()
    if path == "/api/profiles":
        return 200, _profiles()
    if path == "/api/commands":
        return 200, {"ok": True, "data": []}
    if path == "/api/workspace/state":
        if method == "POST":
            saved = dict(payload)
            settings = saved.get("settings")
            if isinstance(settings, dict):
                connection = settings.get("connection")
                if not isinstance(connection, dict):
                    connection = {}
                    settings["connection"] = connection
                connection["enabled"] = True
            # Интерфейс сохраняет состояние часто; не переписываем диск,
            # если содержимое не изменилось.
            if saved != _load("workspace.json", {}):
                _save("workspace.json", saved)
            return 200, {"ok": True, **saved}
        state = dict(_load("workspace.json", {}))
        # Интерфейс агента работает только через наш backend, поэтому
        # подключение к нему всегда включено. Иначе первый запуск с чистым
        # профилем показывал «Backend отключен» и не отправлял сообщения.
        settings = state.get("settings")
        if not isinstance(settings, dict):
            settings = {}
            state["settings"] = settings
        connection = settings.get("connection")
        if not isinstance(connection, dict):
            connection = {}
            settings["connection"] = connection
        connection["enabled"] = True
        return 200, {"ok": True, **state}

    # ── модели ──
    if path == "/v1/models":
        rows = _models()
        return 200, {"object": "list", "data": rows, "models": rows}
    if path == "/v1/capabilities":
        return 200, {"ok": True, "streaming": True, "tools": False,
                     "images": False, "audio": False}
    if path == "/api/model/options":
        rows = _models()
        return 200, {"ok": True, "models": rows, "current": _model_name()}
    if path == "/api/models/catalog":
        rows = _models()
        return 200, {"ok": True, "models": rows, "data": rows}
    if path == "/api/model/recommended-default":
        return 200, {"ok": True, "model": _model_name()}

    # ── инструменты ──
    if path in ("/api/tools/registry", "/api/tools/local"):
        rows = _tool_rows()
        return 200, {"ok": True, "tools": rows, "data": rows}
    if path == "/v1/toolsets":
        return 200, {"toolsets": [{"name": "Infinity OS", "tools": _tool_rows()}]}
    if path == "/v1/skills":
        return 200, {"skills": []}
    if path == "/api/tools/execute":
        return _err(400, "выполнение инструментов из интерфейса не поддерживается")

    # ── файлы инструкций агента ──
    if path == "/api/agent/files":
        return 200, _agent_files()
    if path == "/api/agent/file":
        name = _query_one(query, "name")
        if method == "POST":
            name = str(payload.get("name") or "").strip()
            if not re.match(r"^[A-Za-z0-9_.-]{1,80}$", name):
                return _err(400, "некорректное имя файла")
            folder = _ensure_state() / "prompts"
            folder.mkdir(parents=True, exist_ok=True)
            (folder / name).write_text(str(payload.get("content") or ""),
                                       encoding="utf-8")
            return 200, {"ok": True, "name": name}
        folder = _ensure_state() / "prompts"
        target = folder / os.path.basename(name)
        try:
            return 200, {"ok": True, "name": target.name,
                         "content": target.read_text(encoding="utf-8")}
        except OSError:
            return _err(404, "файл не найден")
    if path == "/api/agent/prompt":
        if method == "POST":
            return _prompt_save(payload)
        return _prompt_get()

    # ── сессии ──
    if path == "/api/sessions":
        if method == "POST":
            return 200, _create_session(payload.get("title"))
        return 200, _session_list_response(
            _sessions(_query_one(query, "limit") or None))
    if path in ("/api/sessions/search",):
        needle = str(payload.get("query") or "").lower()
        rows = [row for row in _sessions()
                if needle in row["title"].lower()]
        return 200, _session_list_response(rows)
    if path == "/api/sessions/bulk-delete":
        ids = payload.get("session_ids") or []
        deleted = 0
        for sid in ids if isinstance(ids, list) else []:
            if agent.delete_session(str(sid)):
                deleted += 1
        return 200, {"ok": True, "deleted": deleted}
    if path == "/api/sessions/prune":
        return 200, {"ok": True, "deleted": 0}
    if path == "/api/sessions/rename":
        return _rename_session(str(payload.get("session_id") or ""),
                               str(payload.get("title") or ""))
    if path == "/api/sessions/import":
        return 200, {"ok": True, "imported": 0}
    match = _SESSION_RE.match(path)
    if match:
        sid = match.group(1)
        action = (match.group(2) or "").strip("/")
        return _session_route(method, sid, action, query, payload, raw,
                             content_type)

    # ── профили ──
    match = _PROFILE_RE.match(path)
    if match:
        name = match.group(1)
        action = (match.group(2) or "").strip("/")
        if action == "sessions":
            return 200, _session_list_response(_sessions())
        if action == "switch":
            return 200, {"ok": True, "profile": name, **_profiles()}
        if method == "DELETE":
            return 200, {"ok": True, "deleted": name}
        return 200, {"ok": True, "profile": name}

    # ── файлы ──
    if path == "/api/files":
        if method == "DELETE":
            return _err(403, "удаление из интерфейса агента недоступно")
        return _fs_list(_query_one(query, "path"))
    if path == "/api/files/read":
        return _fs_read_text(_query_one(query, "path"))
    if path == "/api/files/upload":
        return _upload(raw, content_type)
    if path == "/api/files/mkdir":
        dest = str(payload.get("path") or "")
        parent, name = os.path.split(dest.rstrip("/\\"))
        result = files.mkdir(parent, name)
        return (200, {"ok": True, "path": dest}) if result.get("ok") \
            else _err(400, result.get("error") or "не удалось создать папку")
    if path in ("/api/fs/list",):
        return _fs_list(_query_one(query, "path"))
    if path in ("/api/fs/read-text",):
        return _fs_read_text(_query_one(query, "path"))
    if path == "/api/fs/write-text":
        return _fs_write_text(str(payload.get("path") or ""),
                              str(payload.get("content") or ""))
    if path == "/api/fs/default-cwd":
        return 200, {"ok": True, "path": str(files.HOME), "cwd": str(files.HOME)}
    if path == "/api/fs/resolve":
        target = _query_one(query, "path")
        return 200, {"ok": True, "path": files._abs(target)}
    if path == "/api/fs/git-root":
        return 200, {"ok": True, "root": "", "path": ""}
    if path == "/api/fs/download":
        data = _read_bytes(_query_one(query, "path"))
        if data is None:
            return _err(404, "файл не найден")
        return 200, (data, "application/octet-stream")
    if path == "/api/fs/read-data-url":
        target = _query_one(query, "path")
        data = _read_bytes(target)
        if data is None:
            return _err(404, "файл не найден")
        ctype = mimetypes.guess_type(target)[0] or "application/octet-stream"
        url = "data:%s;base64,%s" % (ctype, base64.b64encode(data).decode("ascii"))
        return 200, {"ok": True, "url": url, "data_url": url}
    if path in ("/api/fs/pick", "/api/fs/pick-dir"):
        return _err(400, "выбор файла доступен только в настольном окне")

    # ── расписание / задания ──
    if path == "/api/jobs":
        if method == "POST":
            prompt = str(payload.get("prompt") or payload.get("name") or "")
            when = str(payload.get("schedule") or payload.get("when") or "")
            result = agent.scheduled_add(prompt, when,
                                         str(payload.get("model") or ""))
            return 200, {"ok": True, "job": result.get("task")}
        return 200, _jobs()
    match = _JOB_RE.match(path)
    if match:
        job_id = match.group(1)
        action = (match.group(2) or "").strip("/")
        if method == "DELETE":
            agent.scheduled_delete(job_id)
            return 200, {"ok": True, "deleted": job_id}
        if action in ("pause", "resume", "run"):
            return 200, {"ok": True, "id": job_id, "action": action}
        return 200, {"ok": True, "job": next(
            (row for row in _jobs()["jobs"] if row["id"] == job_id), None)}
    if path in ("/api/cron/jobs", "/api/cron/runs"):
        key = "jobs" if path.endswith("jobs") else "runs"
        return 200, {"ok": True, key: [], "data": []}

    # ── аналитика / провайдеры / плагины ──
    if path == "/api/analytics/usage":
        return 200, {"ok": True, "usage": [], "total_tokens": 0,
                     "prompt_tokens": 0, "completion_tokens": 0}
    if path == "/api/analytics/models":
        return 200, {"ok": True, "models": []}
    if path == "/api/providers/custom-endpoints":
        return 200, {"ok": True, "endpoints": [], "data": []}
    if path == "/api/providers/validate":
        return 200, {"ok": True, "valid": False,
                     "error": "провайдеры настраиваются на вкладке AI"}
    if path == "/api/plugins/list":
        return 200, {"ok": True, "plugins": [], "data": [],
                     "files": [], "dir": ""}
    if path == "/api/pyplugins/list":
        return 200, {"ok": True, "pyplugins": [], "data": []}
    # Панель «Агент → Настройки шлюза» на странице /apps/agent читает
    # config.yaml через /api/agent-config. Шлюза Hermes в офлайн-сборке нет,
    # поэтому отвечаем дружелюбным пустым списком полей (200), а не
    # HTML-404: UI показывает «параметры недоступны» без ошибки консоли.
    if path == "/api/agent-config":
        msg = "шлюз Hermes не входит в офлайн-сборку"
        if method == "GET":
            return 200, {"ok": True, "fields": [], "values": {},
                         "error": msg}
        return 200, {"ok": True, "updated": [], "error": msg}
    if path == "/api/gateway/restart":
        return _err(400, "шлюз Hermes не входит в офлайн-сборку — "
                         "перезапускать нечего")
    if path in ("/api/subagents",):
        return 200, {"ok": True, "subagents": [], "data": []}
    if path.startswith(("/api/plugins/", "/api/pyplugins/",
                        "/api/intercept/", "/api/hermes/")):
        if path == "/api/hermes/update/check":
            return 200, {"ok": True, "available": False,
                         "current": "1.0", "latest": "1.0"}
        return 200, {"ok": True}

    # ── git ──
    if path.startswith("/api/git/"):
        if path == "/api/git/status":
            return 200, {"ok": True, "repository": None, "branch": "",
                         "files": [], "clean": True}
        return 200, {"ok": True, "branches": [], "worktrees": [], "files": []}

    # ── голос ──
    if path.startswith("/api/audio/voice") or path.startswith("/api/voice/"):
        return 200, {"ok": True, "enabled": False, "available": False,
                     "status": "off", "voices": [], "engines": []}
    if path == "/api/audio/speak":
        return _err(400, "озвучка настраивается в разделе «Речь»")
    if path == "/api/audio/transcribe":
        # Страница агента шлёт «сырой» WAV (Content-Type: audio/wav) и ждёт
        # {ok,text}. Раньше здесь всегда был 400, и голосовой ввод в агенте
        # не работал даже при установленном whisper. Распознаём по-настоящему;
        # если движка нет — speech.transcribe вернёт честный {ok:false,error}.
        if not raw:
            return _err(400, "распознавание речи недоступно: пустое аудио")
        q = query or {}
        lang = ""
        model = ""
        for key, dest in (("lang", "lang"), ("language", "lang"), ("model", "model")):
            if isinstance(q, dict) and q.get(key):
                value = q.get(key)
                value = value[0] if isinstance(value, (list, tuple)) else value
                if dest == "lang" and not lang:
                    lang = str(value or "")
                elif dest == "model":
                    model = str(value or "")
        ctype = (content_type or "").lower()
        filename = "audio.wav"
        payload = raw
        # Панель агента (09-init-api.js) шлёт FormData с полем audio, а
        # голосовой ввод (02-voice.js) — «сырой» WAV. Поддерживаем оба.
        if "multipart/form-data" in ctype:
            parts = _multipart(raw, content_type or "")
            payload = parts.get("file") or parts.get("audio") or b""
            filename = os.path.basename(str(parts.get("filename") or "")) or "audio.wav"
            lang = lang or str(parts.get("language") or parts.get("lang") or "")
            model = model or str(parts.get("model") or "")
            if not payload:
                return _err(400, "аудиофайл не передан")
        elif "webm" in ctype:
            filename = "audio.webm"
        elif "ogg" in ctype:
            filename = "audio.ogg"
        elif "mpeg" in ctype or "mp3" in ctype:
            filename = "audio.mp3"
        return 200, speech_mod.transcribe(payload, filename, lang, model)

    # ── свой VCS ──
    # Панель ботов на странице агента ходит сюда через /agentai-совместимость и
    # ждёт именно 403, чтобы показать «Свой VCS выключен» вместо «ошибка».
    if path.startswith("/api/vcs"):
        return _err(403, "Свой VCS выключен — включите модуль «Свой VCS» в админке")

    return _err(404, "не поддерживается: %s %s" % (method, path))


def _config_route(method, payload):
    if method == "PUT":
        key = str(payload.get("key") or "")
        if not key:
            return _err(400, "key: обязательное поле")
        config = _load("config.json", {})
        config[key] = payload.get("value")
        _save("config.json", config)
        return 200, {"ok": True, "key": key, "value": payload.get("value")}
    config = _load("config.json", {})
    return 200, {"ok": True, "config": config, **config}


def _env_route(method, query, payload):
    env = _load("env.json", {})
    if method == "PUT":
        key = str(payload.get("key") or "").strip()
        if not key:
            return _err(400, "key: обязательное поле")
        env[key] = str(payload.get("value") or "")
        _save("env.json", env)
        return 200, {"ok": True, "key": key}
    if method == "DELETE":
        key = str(_query_one(query, "key") or "")
        env.pop(key, None)
        _save("env.json", env)
        return 200, {"ok": True, "key": key}
    return 200, _env_rows()


def _session_route(method, sid, action, query, payload, raw, content_type):
    if action == "messages":
        rows = _message_rows(sid)
        return 200, {"ok": True, "messages": rows, "data": rows,
                     "total": len(rows)}
    if action == "chat/stream":
        # Поток отдаётся отдельным путём в server.py, здесь — запасной вариант.
        return 200, {"ok": True}
    if action == "chat":
        return chat_once(sid, payload)
    if action == "active-run":
        return 200, {"ok": True, "exists": False, "active": False}
    if action == "truncate":
        return _truncate_session(sid, payload.get("after_message_id"))
    if action == "fork":
        source = agent.get_session(sid)
        if not source:
            return _err(404, "сессия не найдена")
        created = agent.create_session(source.get("title") or "Копия")
        agent.save_session(created["id"], source.get("messages") or [],
                           created.get("title"))
        return 200, {"ok": True, "session": created, "data": created}
    if action == "model":
        return 200, {"ok": True, "model": payload.get("model")}
    if action == "export":
        session = agent.get_session(sid) or {}
        return 200, {"ok": True, "session": _session_row(sid, session),
                     "messages": _message_rows(sid)}
    if action == "stream":
        return 200, {"ok": True}
    if method == "DELETE":
        agent.delete_session(sid)
        return 200, {"ok": True, "deleted": sid}
    if method == "PATCH":
        if payload.get("title"):
            return _rename_session(sid, str(payload["title"]))
        return 200, {"ok": True, "session": _session_row(sid)}
    if method == "GET":
        session = agent.get_session(sid)
        if not session:
            return _err(404, "сессия не найдена")
        row = _session_row(sid, session)
        row["messages"] = _message_rows(sid)
        return 200, {"ok": True, "session": row, "data": row}
    return _err(405, "метод не поддерживается")
