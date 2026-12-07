"""Локальный MCP-сервер InfinityOS (stdio, JSON-RPC 2.0).

Зачем: агент (Hermes, Claude Desktop, любой MCP-клиент) должен уметь
пользоваться модулями системы через стандартный протокол, а не через
самодельные HTTP-вызовы. Транспорт — stdio: одна JSON-строка на сообщение,
ответы только в stdout, диагностика — в stderr (иначе клиент ломается).

Права:
  * `mcp.enabled`      — выключатель сервера;
  * `mcp.allow_write`  — разрешить инструменты, меняющие данные
                         (заметки, календарь, запуск приложений, настройки);
  * `mcp.allowed_tools`— необязательный белый список имён;
  * `mcp.audit`        — писать вызовы в `DATA_DIR/mcp-audit.log`.

Инструменты без права записи работают всегда: список приложений, заметок,
событий, файлов, статус медиа, метрики.
"""
import json
import os
import re
import sys
import time
import traceback
import urllib.error
import urllib.request

from . import calendar_store, core, extensions, files, media, notes, widgets

SERVER_INFO = {"name": "infinityos", "version": "2.0.0"}
PROTOCOL_VERSION = "2024-11-05"

# Инструменты, которые меняют состояние. Без mcp.allow_write недоступны.
WRITE_TOOLS = {
    "notes_create", "notes_update", "notes_delete",
    "calendar_add", "calendar_update", "calendar_delete", "calendar_toggle",
    "media_play", "media_control", "media_play_query",
    "apps_launch", "settings_set", "notify",
    "ui_apply", "ui_custom_set", "shell_reload",
    "extensions_create", "extensions_set_enabled",
    "store_install", "store_remove", "store_update", "store_flatpak",
    "snapshots_create", "snapshots_restore", "snapshots_delete",
    "docker_action", "docker_start", "docker_stop",
    "docker_run", "docker_remove_image",
    "books_progress",
    "zim_add_folder", "zim_remove_folder", "zim_delete",
    "knowledge_index", "knowledge_clear",
    "files_write", "files_mkdir", "files_rename", "files_delete",
    "files_transfer", "files_archive", "files_extract",
    "security_scan", "security_integrity", "security_audit", "security_rules_scan",
    "widgets_save",
}


def _mcp_cfg():
    cfg = core.load_config().get("mcp")
    return cfg if isinstance(cfg, dict) else {}


def public_config():
    """Настройки MCP для центра управления (без секретов)."""
    cfg = dict(_mcp_cfg())
    cfg.setdefault("enabled", True)
    cfg.setdefault("allow_write", False)
    cfg.setdefault("allowed_tools", [])
    cfg.setdefault("audit", True)
    return cfg


def save_config(patch):
    """Меняет только известные ключи mcp; остальное игнорируется."""
    allowed = {}
    for key in ("enabled", "allow_write", "allowed_tools", "audit"):
        if key in patch:
            value = patch[key]
            if key == "allowed_tools":
                if not isinstance(value, list):
                    value = []
                value = [str(item) for item in value if str(item).strip()]
            else:
                value = bool(value)
            allowed[key] = value
    core.save_config({"mcp": allowed})
    return {"ok": True, "config": public_config()}


def audit_tail(lines=120):
    path = core.DATA_DIR / "mcp-audit.log"
    result = {"path": str(path), "lines": [], "exists": False}
    if not os.path.isfile(path):
        return result
    try:
        with open(path, encoding="utf-8", errors="replace") as fh:
            data = fh.readlines()
    except OSError as exc:
        return {"path": str(path), "lines": [], "error": str(exc)}
    try:
        count = max(1, min(int(lines), 1000))
    except (TypeError, ValueError):
        count = 120
    result["lines"] = [line.rstrip("\n") for line in data[-count:]]
    result["exists"] = True
    return result


def _audit(name, args, ok, detail=""):
    if not _mcp_cfg().get("audit", True):
        return
    try:
        path = core.DATA_DIR / "mcp-audit.log"
        line = "%s\t%s\t%s\t%s\t%s\n" % (
            time.strftime("%Y-%m-%d %H:%M:%S"), "ok" if ok else "fail",
            name, json.dumps(args, ensure_ascii=False)[:400], str(detail)[:200])
        with open(path, "a", encoding="utf-8") as fh:
            fh.write(line)
    except OSError:
        pass


def _check(name):
    cfg = _mcp_cfg()
    if not cfg.get("enabled", True):
        return "MCP отключён (mcp.enabled=false)"
    allowed = cfg.get("allowed_tools")
    if isinstance(allowed, list) and allowed and name not in allowed:
        return "инструмент %s не разрешён в mcp.allowed_tools" % name
    if name in WRITE_TOOLS and not cfg.get("allow_write", False):
        return "изменяющие инструменты выключены (mcp.allow_write=false)"
    return ""


def _jsonable(value):
    try:
        json.dumps(value)
        return value
    except (TypeError, ValueError):
        return json.loads(json.dumps(value, default=str))


def _limit(items, count):
    if not isinstance(items, list):
        return items
    try:
        count = max(0, int(count))
    except (TypeError, ValueError):
        return items
    return items[:count] if count else items


def _shell_api(path, payload=None, method="POST", timeout=25):
    """Call the running shell API so callbacks and live reloads still fire.

    Module functions can be called directly, but UI changes must go through
    the shell process: it owns the WebView refresh callbacks.
    """
    port = int(os.environ.get("INFINITY_PORT") or "8787")
    url = "http://127.0.0.1:%d%s" % (port, path)
    data = None if payload is None else json.dumps(payload, ensure_ascii=False).encode("utf-8")
    request = urllib.request.Request(url, data=data, method=method, headers={
        "Content-Type": "application/json",
        "Origin": "http://127.0.0.1:%d" % port,
        "X-Infinity-Token": core.api_token(),
    })
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            body = response.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", "replace")
    except Exception as exc:
        return {"ok": False, "error": str(exc)}
    try:
        return json.loads(body)
    except ValueError:
        return {"ok": False, "error": body[:300] or "shell API returned no JSON"}


def _module(name):
    from importlib import import_module
    return import_module("." + name, __package__)


def _trim_text(value, limit=4000):
    text = "" if value is None else str(value)
    if len(text) <= limit:
        return text
    return text[:limit] + "\n… (%d chars omitted)" % (len(text) - limit)


# ------------------------------------------------------------------ tools
def _tool_notes_list(args):
    return {"notes": notes.list_notes(
        folder=args.get("folder") or None,
        query=args.get("query") or None,
        tag=args.get("tag") or None,
        sort=args.get("sort") or None,
        view=args.get("view") or None)}


def _tool_notes_get(args):
    note = notes.get_note(args.get("id") or "")
    return {"note": note} if note else {"error": "заметка не найдена"}


def _tool_notes_create(args):
    return {"note": notes.create_note(
        title=args.get("title") or "Без названия",
        body=args.get("body") or "",
        folder=args.get("folder") or "",
        tags=args.get("tags") or [])}


def _tool_calendar_list(args):
    return {"events": calendar_store.list_events(
        calendar_store.PROFILE,
        from_date=args.get("from") or None,
        to_date=args.get("to") or None,
        type_filter=args.get("type") or None,
        q=args.get("query") or None)}


def _tool_calendar_add(args):
    payload = {
        "title": args.get("title") or "",
        "date": args.get("date") or "",
        "time": args.get("time") or "",
        "type": args.get("type") or "event",
        "notes": args.get("notes") or "",
    }
    if args.get("duration"):
        payload["duration"] = args["duration"]
    return {"event": calendar_store.create_event(
        calendar_store.PROFILE, payload, source="mcp")}


def _tool_media_status(_args):
    return media.media.status()


def _tool_media_play(args):
    path = os.path.expanduser(str(args.get("path") or ""))
    if not path or not os.path.isfile(path):
        return {"error": "файл не найден"}
    if files._denied(path) or not files._ok(path):
        return {"error": "путь недоступен"}
    return {"ok": bool(media.media.play(path)), "path": path}


def _tool_media_control(args):
    action = str(args.get("action") or "").lower()
    if action in ("pause", "toggle", "play"):
        media.media.toggle()
    elif action == "next":
        media.media.next(1)
    elif action == "prev":
        media.media.next(-1)
    elif action == "seek":
        media.media.seek(float(args.get("value") or 0))
    elif action == "volume":
        media.media.volume(args.get("value"))
    else:
        return {"error": "неизвестное действие: %s" % action}
    return {"ok": True, "status": media.media.status()}


def _tool_files_list(args):
    data = files.list_dir(
        args.get("path") or str(files.HOME),
        show_hidden=bool(args.get("hidden")),
        sort=str(args.get("sort") or "name"),
        order=str(args.get("order") or "asc"),
        query=str(args.get("query") or ""))
    if isinstance(data, dict) and isinstance(data.get("items"), list):
        data["items"] = _limit(data["items"], args.get("limit") or 200)
    return data


def _tool_files_search(args):
    if not args.get("query"):
        return {"error": "нужен query"}
    return files.search(
        args.get("root") or str(files.HOME), str(args["query"]),
        content=bool(args.get("content")),
        max_results=args.get("limit") or 100)


def _tool_apps_list(_args):
    apps = []
    for app in core.list_apps():
        apps.append({key: app.get(key) for key in
                     ("id", "name", "comment", "icon", "module", "hidden")
                     if key in app})
    return {"apps": apps}


def _tool_apps_launch(args):
    app_id = str(args.get("id") or "")
    try:
        core.launch_app(app_id)
    except KeyError:
        return {"error": "приложение не найдено: %s" % app_id}
    return {"ok": True, "id": app_id}


def _mask_config(value):
    if isinstance(value, dict):
        out = {}
        for key, item in value.items():
            if any(word in key.lower() for word in ("key", "token", "secret", "password")):
                out[key] = "***" if item else ""
            else:
                out[key] = _mask_config(item)
        return out
    if isinstance(value, list):
        return [_mask_config(item) for item in value]
    return value


def _tool_settings_get(args):
    cfg = core.load_config()
    section = args.get("section")
    if section:
        return {str(section): _mask_config(cfg.get(section))}
    return {"settings": _mask_config(cfg)}


def _tool_settings_set(args):
    section = str(args.get("section") or "")
    values = args.get("values")
    if not section or not isinstance(values, dict):
        return {"error": "нужны section и values (объект)"}
    if section == "security":
        return {"error": "раздел security через MCP не меняется"}
    result = core.save_config({section: values})
    if section in ("ai", "agent"):
        try:
            from . import agent as agent_mod
            agent_mod.sync_hermes_config(restart=True)
        except Exception:
            pass
    return {"ok": True, "settings": _mask_config(result)}


def _tool_extensions_list(_args):
    return {"extensions": extensions.list_extensions()}


def _tool_widgets_state(_args):
    return {"state": widgets.state()}


def _tool_metrics(_args):
    return widgets.metrics()


def _tool_notify(args):
    from . import notifications
    notifications.push(str(args.get("title") or "InfinityOS"),
                       str(args.get("body") or ""),
                       app="mcp", level=str(args.get("level") or "info"),
                       icon=str(args.get("icon") or "robot"))
    return {"ok": True}


# --------------------------------------------------------- shell and editing
def _tool_ui_status(_args):
    cfg = core.load_config()
    return {
        "theme": cfg.get("theme"),
        "language": cfg.get("language"),
        "appearance": _mask_config(cfg.get("appearance") or {}),
        "panel": _mask_config(cfg.get("panel") or {}),
        "menu": _mask_config(cfg.get("menu") or {}),
        "window": _mask_config(cfg.get("window") or {}),
        "knowledge": _mask_config(cfg.get("knowledge") or {}),
        "mcp": _mask_config(cfg.get("mcp") or {}),
    }


def _tool_ui_apply(args):
    patch = args.get("patch")
    if not isinstance(patch, dict):
        patch = {key: value for key, value in args.items() if key != "patch"}
    return _shell_api("/api/ui/apply", {"patch": patch})


def _tool_ui_custom_get(args):
    from . import custom as custom_mod
    name = custom_mod.normalize(args.get("file") or "custom.css")
    if not name:
        return {"error": "неизвестный файл; доступны custom.css, custom.js, dock.html, menu.html, home.html"}
    return {"file": name, "content": custom_mod.read(name)}


def _tool_ui_custom_set(args):
    name = str(args.get("file") or "custom.css")
    content = str(args.get("content") or "")
    return _shell_api("/api/custom/save", {"file": name, "content": content})


def _tool_shell_reload(_args):
    return _shell_api("/api/settings/reload", {})


def _tool_extensions_create(args):
    data = args.get("extension")
    if not isinstance(data, dict):
        data = {key: value for key, value in args.items() if key != "extension"}
    return extensions.create_extension(data)


def _tool_extensions_set_enabled(args):
    name = str(args.get("name") or "")
    if not name:
        return {"error": "нужно имя расширения"}
    return extensions.set_enabled(name, bool(args.get("enabled", True)))


def _tool_widgets_save(args):
    state = args.get("state")
    if not isinstance(state, dict):
        state = {key: value for key, value in args.items() if key != "state"}
    return widgets.save_state(state)


# ---------------------------------------------------------------------- store
def _tool_store_status(_args):
    store = _module("apps_store")
    data = store.summary()
    return {
        "installed": data.get("installed"),
        "available": data.get("available"),
        "update_count": data.get("update_count"),
        "updates": _limit(data.get("updates") or [], 30),
        "apps": _limit(data.get("apps") or [], 20),
        "backend": data.get("backend"),
    }


def _tool_store_catalog(args):
    store = _module("apps_store")
    return {"apps": _limit(store.catalog(), args.get("limit") or 200)}


def _tool_store_search(args):
    store = _module("apps_store")
    query = str(args.get("query") or "").strip()
    if not query:
        return {"error": "нужен query"}
    source = str(args.get("source") or "arch").lower()
    limit = args.get("limit") or 40
    if source == "aur":
        return store.aur_search(query, limit=limit)
    return store.arch_search(query, limit=limit)


def _tool_store_install(args):
    store = _module("apps_store")
    name = str(args.get("name") or "").strip()
    if not name:
        return {"error": "нужно имя пакета"}
    return store.install_package(name, source=str(args.get("source") or "arch"))


def _tool_store_remove(args):
    store = _module("apps_store")
    name = str(args.get("name") or "").strip()
    if not name:
        return {"error": "нужно имя пакета"}
    return store.remove_package(name, source=str(args.get("source") or "arch"))


def _tool_store_update(args):
    store = _module("apps_store")
    file_path = str(args.get("file") or "").strip()
    if file_path:
        return store.install_update(file_path)
    return {"updates": _limit(store.scan_updates(), args.get("limit") or 40)}


def _tool_store_jobs(args):
    store = _module("apps_store")
    job_id = str(args.get("id") or "").strip()
    if job_id:
        return {"job": store.job(job_id)}
    return {"jobs": _limit(store.jobs(), args.get("limit") or 20)}


def _tool_store_flatpak(args):
    store = _module("apps_store")
    action = str(args.get("action") or "list").lower()
    ident = str(args.get("id") or "").strip()
    if action == "install" and ident:
        return store.install_flatpak(ident, kind=str(args.get("kind") or "app"))
    if action == "remove" and ident:
        return store.remove_flatpak(ident)
    if action == "launch" and ident:
        return store.launch_flatpak(ident)
    return {"installed": sorted(store._flatpak_ids(force=True))}


# ------------------------------------------------------------------ snapshots
def _tool_snapshots_status(_args):
    snapshots = _module("snapshots")
    data = snapshots.list_snapshots()
    data["snapshots"] = _limit(data.get("snapshots") or [], 80)
    return {"status": snapshots.status(), "list": data, "job": snapshots.job_status()}


def _tool_snapshots_create(args):
    snapshots = _module("snapshots")
    return snapshots.start_create(str(args.get("comment") or ""),
                                  args.get("backend") or None)


def _tool_snapshots_restore(args):
    snapshots = _module("snapshots")
    ident = str(args.get("id") or args.get("name") or "").strip()
    if not ident:
        return {"error": "нужен id снимка"}
    if bool(args.get("dry_run")):
        return snapshots.restore(ident, dry_run=True)
    return snapshots.start_restore(ident)


def _tool_snapshots_delete(args):
    snapshots = _module("snapshots")
    ident = str(args.get("id") or args.get("name") or "").strip()
    if not ident:
        return {"error": "нужен id снимка"}
    return snapshots.delete(ident)


def _tool_snapshots_log(args):
    snapshots = _module("snapshots")
    return {"lines": snapshots.log_tail(args.get("limit") or 160)}


# --------------------------------------------------------------------- docker
def _tool_docker_status(_args):
    docker = _module("docker")
    state = docker.status()
    state["containers"] = len(docker.containers().get("items") or [])
    state["images"] = len(docker.images().get("items") or [])
    return state


def _tool_docker_containers(_args):
    return _module("docker").containers()


def _tool_docker_images(_args):
    return _module("docker").images()


def _tool_docker_action(args):
    docker = _module("docker")
    ident = str(args.get("id") or "").strip()
    action = str(args.get("action") or "").lower()
    if not ident or not action:
        return {"error": "нужны id и action"}
    return docker.container_action(ident, action)


def _tool_docker_logs(args):
    docker = _module("docker")
    ident = str(args.get("id") or "").strip()
    if not ident:
        return {"error": "нужен id контейнера"}
    return docker.container_logs(ident, tail=args.get("tail") or 300)


def _tool_docker_start(_args):
    return _module("docker").start_daemon()


def _tool_docker_stop(_args):
    return _module("docker").stop_daemon()


def _tool_docker_run(args):
    return _module("docker").run_container(args)


def _tool_docker_remove_image(args):
    return _module("docker").remove_image(str(args.get("id") or ""))


# ---------------------------------------------------------------------- media
def _tool_media_search(args):
    query = str(args.get("query") or "").strip()
    if not query:
        return {"error": "нужен query"}
    data = media.search(query, limit=args.get("limit") or 30)
    return {
        "query": data.get("query"),
        "total": data.get("total"),
        "tracks": _limit(data.get("tracks") or [], args.get("limit") or 30),
        "videos": _limit(data.get("videos") or [], 20),
        "playlists": _limit(data.get("playlists") or [], 20),
    }


def _tool_media_playlists(_args):
    return {"playlists": media.get_playlists()}


def _tool_media_play_query(args):
    query = str(args.get("query") or "").strip()
    if not query:
        return {"error": "нужен query"}
    data = media.search(query, limit=20)
    results = data.get("tracks") or data.get("results") or []
    if not results:
        return {"error": "ничего не найдено"}
    item = results[0]
    path = item.get("path") or item.get("filepath") or item.get("file") or ""
    if not path:
        return {"error": "у результата нет пути", "item": item}
    return {"ok": bool(media.media.play(path)), "item": item,
            "status": media.media.status()}


# ---------------------------------------------------------------------- books
def _book_row(item):
    return {
        "id": item.get("id"),
        "title": item.get("title") or item.get("name"),
        "author": item.get("author") or "",
        "format": item.get("format") or "",
        "size": item.get("size") or 0,
        "path": item.get("path") or "",
        "folder": item.get("folder") or "",
        "progress": item.get("progress") or {},
    }


def _tool_books_list(args):
    books = _module("books")
    query = str(args.get("query") or "").strip().lower()
    items = books.scan()
    if query:
        items = [item for item in items
                 if query in ("%s %s %s" % (item.get("title") or "", item.get("author") or "",
                                            item.get("name") or "")).lower()]
    return {"books": [_book_row(item) for item in _limit(items, args.get("limit") or 100)],
            "total": len(items)}


def _tool_books_open(args):
    books = _module("books")
    ident = str(args.get("id") or "").strip()
    if not ident:
        return {"error": "нужен id книги"}
    data = books.open_book(ident)
    if data is None:
        return {"error": "книга не найдена"}
    chapters = []
    for chapter in _limit(data.get("chapters") or [], args.get("chapters") or 8):
        text = chapter.get("text") or chapter.get("html") or chapter.get("content") or ""
        text = re.sub(r"<[^>]+>", " ", str(text))
        text = re.sub(r"\s+", " ", text).strip()
        chapters.append({"title": chapter.get("title") or "",
                         "text": _trim_text(text, args.get("chars") or 6000)})
    return {"book": _book_row(data.get("book") or {}), "chapters": chapters,
            "error": data.get("error") or ""}


def _tool_books_progress(args):
    books = _module("books")
    return books.save_progress(str(args.get("id") or ""),
                               args.get("position") or 0,
                               args.get("percent") or 0)


# ------------------------------------------------------------------------ zim
def _tool_zim_status(_args):
    zim = _module("zim")
    items = zim.scan()
    return {"files": len(items), "size": sum(item.get("size") or 0 for item in items),
            "server": zim.status(), "folders": zim.folders()}


def _tool_zim_list(args):
    zim = _module("zim")
    query = str(args.get("query") or "").strip().lower()
    items = zim.scan()
    if query:
        items = [item for item in items
                 if query in ("%s %s" % (item.get("name") or "", item.get("file") or "")).lower()]
    return {"archives": _limit(items, args.get("limit") or 100)}


def _tool_zim_search(args):
    zim = _module("zim")
    file_value = str(args.get("file") or args.get("id") or "").strip()
    query = str(args.get("query") or "").strip()
    if not file_value or not query:
        return {"error": "нужны file и query"}
    return zim.search_entries(file_value, query,
                              page=args.get("page") or 1,
                              per_page=args.get("limit") or 20)


def _tool_zim_entry(args):
    zim = _module("zim")
    file_value = str(args.get("file") or args.get("id") or "").strip()
    entry = str(args.get("path") or "").strip()
    if not file_value or not entry:
        return {"error": "нужны file и path"}
    data = zim.entry(file_value, entry)
    if isinstance(data, dict) and data.get("content"):
        data["content"] = _trim_text(data["content"], args.get("chars") or 16000)
    return data


def _tool_zim_add_folder(args):
    return _module("zim").add_folder(str(args.get("path") or ""))


def _tool_zim_remove_folder(args):
    return _module("zim").remove_folder(str(args.get("path") or ""))


def _tool_zim_delete(args):
    zim = _module("zim")
    path = str(args.get("path") or "")
    if not path:
        items = zim.scan()
        ident = str(args.get("id") or args.get("file") or "")
        match = next((item for item in items
                      if ident in (item.get("id"), item.get("file"), item.get("path"))), None)
        path = (match or {}).get("path") or ""
    if not path:
        return {"error": "ZIM-файл не найден"}
    return zim.delete_file(path)


# ------------------------------------------------------------------ knowledge
def _tool_knowledge_search(args):
    knowledge = _module("knowledge")
    query = str(args.get("query") or "").strip()
    if not query:
        return {"error": "нужен query"}
    context, hits = knowledge.context_for(query, limit=args.get("limit") or 6)
    return {"context": _trim_text(context, 12000),
            "hits": [{key: hit.get(key) for key in
                      ("title", "source", "label", "score", "text") if key in hit}
                     for hit in hits]}


def _tool_knowledge_status(_args):
    knowledge = _module("knowledge")
    return {"available": knowledge.available(timeout=1.0),
            "backend": knowledge.backend_info(),
            "stats": knowledge.stats(),
            "embed": knowledge.embed_info(),
            "sources": knowledge.source_status()}


def _tool_knowledge_index(args):
    knowledge = _module("knowledge")
    return knowledge.index_library(
        source=str(args.get("source") or "all"),
        mode=str(args.get("mode") or "partial"),
        ident=str(args.get("id") or ""),
        title=str(args.get("title") or ""),
    )


def _tool_knowledge_clear(args):
    return _module("knowledge").clear(args.get("scope"))


# ---------------------------------------------------------------------- files
def _tool_files_read(args):
    path = str(args.get("path") or "")
    # settings_get masks API keys; files_read must not expose the same secrets
    # by reading shell.json/domicile.json verbatim.
    target = os.path.realpath(os.path.expanduser(path))
    for root in (os.path.expanduser("~/.config/infinityos"), "/etc/infinityos"):
        real_root = os.path.realpath(root)
        if target == real_root or target.startswith(real_root + os.sep):
            return {"ok": False, "error": "Config files are not readable through files_read; use settings_get."}
    data = files.read_text(path, limit=args.get("limit") or 512 * 1024)
    if isinstance(data, dict) and data.get("content"):
        data["content"] = _trim_text(data["content"], args.get("chars") or 16000)
    return data


def _tool_files_write(args):
    return files.write_text(str(args.get("path") or ""), str(args.get("content") or ""))


def _tool_files_mkdir(args):
    parent = str(args.get("parent") or "")
    name = str(args.get("name") or "")
    if not name:
        return {"error": "нужно имя папки"}
    return files.mkdir(parent, name)


def _tool_files_rename(args):
    return files.rename(str(args.get("path") or ""), str(args.get("name") or ""))


def _tool_files_delete(args):
    paths = args.get("paths")
    if not isinstance(paths, list):
        path = str(args.get("path") or "")
        paths = [path] if path else []
    if not paths:
        return {"error": "нужны paths"}
    return files.delete(paths)


def _tool_files_transfer(args):
    paths = args.get("paths")
    if not isinstance(paths, list):
        paths = []
    return files.transfer(paths, str(args.get("dest") or ""),
                          move=bool(args.get("move")),
                          overwrite=bool(args.get("overwrite")))


def _tool_files_archive(args):
    paths = args.get("paths")
    if not isinstance(paths, list):
        paths = []
    return files.compress(paths, str(args.get("dest") or ""),
                          name=str(args.get("name") or "archive.zip"))


def _tool_files_extract(args):
    return files.extract(str(args.get("path") or ""), str(args.get("dest") or ""))


# ------------------------------------------------------------ notes / calendar
def _tool_notes_update(args):
    note_id = str(args.get("id") or "")
    if not note_id:
        return {"error": "нужен id заметки"}
    return {"note": notes.update_note(
        note_id,
        title=args.get("title"),
        body=args.get("body"),
        folder=args.get("folder"),
        tags=args.get("tags"),
        pinned=args.get("pinned"),
    )}


def _tool_notes_delete(args):
    return notes.delete_note(str(args.get("id") or ""))


def _tool_calendar_update(args):
    event_id = str(args.get("id") or "")
    if not event_id:
        return {"error": "нужен id события"}
    payload = {key: args[key] for key in
               ("title", "date", "time", "duration", "type", "notes", "repeat")
               if key in args}
    return {"event": calendar_store.update_event(
        calendar_store.PROFILE, event_id, payload)}


def _tool_calendar_delete(args):
    return calendar_store.delete_event(calendar_store.PROFILE,
                                       str(args.get("id") or ""))


def _tool_calendar_toggle(args):
    return calendar_store.toggle_task(calendar_store.PROFILE,
                                      str(args.get("id") or ""),
                                      args.get("done"))


def _tool_security_status(_args):
    return _shell_api("/api/security/status", None, "GET")


def _tool_security_scan(args):
    targets = [str(item) for item in (args.get("targets") or []) if str(item).strip()]
    options = {
        "quarantine": bool(args.get("quarantine", True)),
        "archives": bool(args.get("archives", True)),
        "pua": bool(args.get("pua", True)),
    }
    return _shell_api("/api/security/scan",
                      {"targets": targets, "options": options})


def _tool_security_integrity(args):
    return _shell_api("/api/security/integrity/scan", {
        "roots": [str(item) for item in (args.get("roots") or []) if str(item).strip()],
        "excludes": [str(item) for item in (args.get("excludes") or []) if str(item).strip()],
    })


def _tool_security_audit(_args):
    return _shell_api("/api/security/audit", {})


def _tool_security_rules_scan(args):
    return _shell_api("/api/security/rules/scan",
                      {"target": str(args.get("target") or "~")})


def _tool_security_quarantine(_args):
    return _shell_api("/api/security/quarantine", None, "GET")


TOOLS = [
    {
        "name": "infinity_status",
        "description": "Краткий статус InfinityOS: приложения, заметки, "
                       "события календаря, медиа и настройки MCP.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "notes_list",
        "description": "Список заметок с фильтрами по папке, тегу и поиску.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "folder": {"type": "string"},
                "query": {"type": "string"},
                "tag": {"type": "string"},
                "sort": {"type": "string"},
                "view": {"type": "string"},
            },
        },
    },
    {
        "name": "notes_get",
        "description": "Полная заметка по id.",
        "inputSchema": {
            "type": "object", "required": ["id"],
            "properties": {"id": {"type": "string"}},
        },
    },
    {
        "name": "notes_create",
        "description": "Создать заметку (нужно mcp.allow_write).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "title": {"type": "string"},
                "body": {"type": "string"},
                "folder": {"type": "string"},
                "tags": {"type": "array", "items": {"type": "string"}},
            },
        },
    },
    {
        "name": "calendar_list",
        "description": "События календаря за диапазон дат (YYYY-MM-DD).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "from": {"type": "string"},
                "to": {"type": "string"},
                "type": {"type": "string"},
                "query": {"type": "string"},
            },
        },
    },
    {
        "name": "calendar_add",
        "description": "Добавить событие или задачу (mcp.allow_write).",
        "inputSchema": {
            "type": "object", "required": ["title", "date"],
            "properties": {
                "title": {"type": "string"},
                "date": {"type": "string"},
                "time": {"type": "string"},
                "duration": {"type": "integer"},
                "type": {"type": "string"},
                "notes": {"type": "string"},
            },
        },
    },
    {
        "name": "media_status",
        "description": "Текущий трек, позиция, громкость и состояние плеера.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "media_play",
        "description": "Воспроизвести аудио/видео по пути (mcp.allow_write).",
        "inputSchema": {
            "type": "object", "required": ["path"],
            "properties": {"path": {"type": "string"}},
        },
    },
    {
        "name": "media_control",
        "description": "Управление плеером: play/pause/toggle/next/prev/"
                       "seek/volume (mcp.allow_write).",
        "inputSchema": {
            "type": "object", "required": ["action"],
            "properties": {
                "action": {"type": "string"},
                "value": {"type": "number"},
            },
        },
    },
    {
        "name": "files_list",
        "description": "Содержимое каталога (по умолчанию домашний).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "path": {"type": "string"},
                "hidden": {"type": "boolean"},
                "sort": {"type": "string"},
                "order": {"type": "string"},
                "query": {"type": "string"},
                "limit": {"type": "integer"},
            },
        },
    },
    {
        "name": "files_search",
        "description": "Поиск файлов по имени или содержимому.",
        "inputSchema": {
            "type": "object", "required": ["query"],
            "properties": {
                "root": {"type": "string"},
                "query": {"type": "string"},
                "content": {"type": "boolean"},
                "limit": {"type": "integer"},
            },
        },
    },
    {
        "name": "apps_list",
        "description": "Установленные приложения InfinityOS и .desktop.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "apps_launch",
        "description": "Запустить приложение по id (mcp.allow_write).",
        "inputSchema": {
            "type": "object", "required": ["id"],
            "properties": {"id": {"type": "string"}},
        },
    },
    {
        "name": "settings_get",
        "description": "Настройки оболочки; ключи и токены маскируются.",
        "inputSchema": {
            "type": "object",
            "properties": {"section": {"type": "string"}},
        },
    },
    {
        "name": "settings_set",
        "description": "Изменить раздел настроек (mcp.allow_write).",
        "inputSchema": {
            "type": "object", "required": ["section", "values"],
            "properties": {
                "section": {"type": "string"},
                "values": {"type": "object"},
            },
        },
    },
    {
        "name": "extensions_list",
        "description": "Установленные расширения и их состояние.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "widgets_state",
        "description": "Состояние виджетов рабочего стола.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "system_metrics",
        "description": "CPU, память, диск, сеть и uptime.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "notify",
        "description": "Показать системное уведомление (mcp.allow_write).",
        "inputSchema": {
            "type": "object", "required": ["title"],
            "properties": {
                "title": {"type": "string"},
                "body": {"type": "string"},
                "level": {"type": "string"},
                "icon": {"type": "string"},
            },
        },
    },
    {
        "name": "ui_status",
        "description": "Текущая тема, акцент, язык, панель, меню, окна, знания и MCP.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "ui_apply",
        "description": "Применить настройки оформления Domicile: theme, appearance, "
                       "panel, menu, home, window, display (mcp.allow_write).",
        "inputSchema": {
            "type": "object", "required": ["patch"],
            "properties": {"patch": {"type": "object"}},
        },
    },
    {
        "name": "ui_custom_get",
        "description": "Прочитать пользовательский файл оболочки: custom.css, custom.js, "
                       "dock.html, menu.html или home.html.",
        "inputSchema": {
            "type": "object",
            "properties": {"file": {"type": "string"}},
        },
    },
    {
        "name": "ui_custom_set",
        "description": "Записать custom.css/custom.js/HTML и сразу перезагрузить оболочку "
                       "(mcp.allow_write).",
        "inputSchema": {
            "type": "object", "required": ["file", "content"],
            "properties": {
                "file": {"type": "string"},
                "content": {"type": "string"},
            },
        },
    },
    {
        "name": "shell_reload",
        "description": "Перечитать конфигурацию и перерисовать открытые окна Domicile "
                       "(mcp.allow_write).",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "extensions_create",
        "description": "Создать расширение Domicile из манифеста (mcp.allow_write).",
        "inputSchema": {
            "type": "object", "required": ["extension"],
            "properties": {"extension": {"type": "object"}},
        },
    },
    {
        "name": "extensions_set_enabled",
        "description": "Включить или выключить расширение (mcp.allow_write).",
        "inputSchema": {
            "type": "object", "required": ["name"],
            "properties": {
                "name": {"type": "string"},
                "enabled": {"type": "boolean"},
            },
        },
    },
    {
        "name": "widgets_save",
        "description": "Изменить состояние виджетов рабочего стола (mcp.allow_write).",
        "inputSchema": {
            "type": "object", "required": ["state"],
            "properties": {"state": {"type": "object"}},
        },
    },
    {
        "name": "store_status",
        "description": "Сводка магазина: установлено, доступно, обновления.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "store_catalog",
        "description": "Каталог приложений InfinityOS/Flatpak.",
        "inputSchema": {
            "type": "object",
            "properties": {"limit": {"type": "integer"}},
        },
    },
    {
        "name": "store_search",
        "description": "Поиск пакета в Arch или AUR.",
        "inputSchema": {
            "type": "object", "required": ["query"],
            "properties": {
                "query": {"type": "string"},
                "source": {"type": "string", "enum": ["arch", "aur"]},
                "limit": {"type": "integer"},
            },
        },
    },
    {
        "name": "store_install",
        "description": "Установить пакет Arch/AUR в фоне (mcp.allow_write).",
        "inputSchema": {
            "type": "object", "required": ["name"],
            "properties": {
                "name": {"type": "string"},
                "source": {"type": "string", "enum": ["arch", "aur"]},
            },
        },
    },
    {
        "name": "store_remove",
        "description": "Удалить пакет (mcp.allow_write).",
        "inputSchema": {
            "type": "object", "required": ["name"],
            "properties": {
                "name": {"type": "string"},
                "source": {"type": "string", "enum": ["arch", "aur"]},
            },
        },
    },
    {
        "name": "store_update",
        "description": "Проверить обновления каталога или установить обновление по file "
                       "(mcp.allow_write).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "file": {"type": "string"},
                "limit": {"type": "integer"},
            },
        },
    },
    {
        "name": "store_jobs",
        "description": "Очередь и журнал заданий магазина.",
        "inputSchema": {
            "type": "object",
            "properties": {"id": {"type": "string"}},
        },
    },
    {
        "name": "store_flatpak",
        "description": "Flatpak: list/install/remove/launch (изменения требуют mcp.allow_write).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "action": {"type": "string", "enum": ["list", "install", "remove", "launch"]},
                "id": {"type": "string"},
                "kind": {"type": "string"},
            },
        },
    },
    {
        "name": "snapshots_status",
        "description": "Снимки: backend, список, источники и текущая задача.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "snapshots_create",
        "description": "Создать снимок Timeshift или локальный архив (mcp.allow_write).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "comment": {"type": "string"},
                "backend": {"type": "string", "enum": ["", "timeshift", "local"]},
            },
        },
    },
    {
        "name": "snapshots_restore",
        "description": "Восстановить снимок; dry_run проверяет локальный архив "
                       "(mcp.allow_write).",
        "inputSchema": {
            "type": "object", "required": ["id"],
            "properties": {
                "id": {"type": "string"},
                "dry_run": {"type": "boolean"},
            },
        },
    },
    {
        "name": "snapshots_delete",
        "description": "Удалить снимок (mcp.allow_write).",
        "inputSchema": {
            "type": "object", "required": ["id"],
            "properties": {"id": {"type": "string"}},
        },
    },
    {
        "name": "snapshots_log",
        "description": "Хвост журнала снимков.",
        "inputSchema": {
            "type": "object",
            "properties": {"limit": {"type": "integer"}},
        },
    },
    {
        "name": "docker_status",
        "description": "Состояние Docker/Podman, число контейнеров и образов.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "docker_containers",
        "description": "Список контейнеров.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "docker_images",
        "description": "Список образов.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "docker_action",
        "description": "start/stop/restart/pause/unpause/remove контейнера "
                       "(mcp.allow_write).",
        "inputSchema": {
            "type": "object", "required": ["id", "action"],
            "properties": {
                "id": {"type": "string"},
                "action": {"type": "string"},
            },
        },
    },
    {
        "name": "docker_logs",
        "description": "Логи контейнера.",
        "inputSchema": {
            "type": "object", "required": ["id"],
            "properties": {
                "id": {"type": "string"},
                "tail": {"type": "integer"},
            },
        },
    },
    {
        "name": "docker_start",
        "description": "Запустить Docker-демон (mcp.allow_write).",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "docker_stop",
        "description": "Остановить Docker-демон (mcp.allow_write).",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "docker_run",
        "description": "Запустить контейнер из образа (mcp.allow_write).",
        "inputSchema": {
            "type": "object", "required": ["image"],
            "properties": {
                "image": {"type": "string"},
                "name": {"type": "string"},
                "ports": {"type": "array", "items": {"type": "string"}},
                "volumes": {"type": "array", "items": {"type": "string"}},
                "env": {"type": "object"},
                "command": {"type": "string"},
            },
        },
    },
    {
        "name": "docker_remove_image",
        "description": "Удалить образ (mcp.allow_write).",
        "inputSchema": {
            "type": "object", "required": ["id"],
            "properties": {"id": {"type": "string"}},
        },
    },
    {
        "name": "media_search",
        "description": "Поиск музыки и видео в медиатеке.",
        "inputSchema": {
            "type": "object", "required": ["query"],
            "properties": {
                "query": {"type": "string"},
                "limit": {"type": "integer"},
            },
        },
    },
    {
        "name": "media_playlists",
        "description": "Плейлисты медиатеки.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "media_play_query",
        "description": "Найти трек по запросу и включить его (mcp.allow_write).",
        "inputSchema": {
            "type": "object", "required": ["query"],
            "properties": {"query": {"type": "string"}},
        },
    },
    {
        "name": "books_list",
        "description": "Книги в библиотеке с фильтром по названию/автору.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "query": {"type": "string"},
                "limit": {"type": "integer"},
            },
        },
    },
    {
        "name": "books_open",
        "description": "Открыть книгу и вернуть главы с текстом.",
        "inputSchema": {
            "type": "object", "required": ["id"],
            "properties": {
                "id": {"type": "string"},
                "chapters": {"type": "integer"},
                "chars": {"type": "integer"},
            },
        },
    },
    {
        "name": "books_progress",
        "description": "Сохранить позицию чтения (mcp.allow_write).",
        "inputSchema": {
            "type": "object", "required": ["id"],
            "properties": {
                "id": {"type": "string"},
                "position": {"type": "integer"},
                "percent": {"type": "number"},
            },
        },
    },
    {
        "name": "zim_status",
        "description": "ZIM-библиотека: файлы, размер, сервер и папки.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "zim_list",
        "description": "Список ZIM-архивов.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "query": {"type": "string"},
                "limit": {"type": "integer"},
            },
        },
    },
    {
        "name": "zim_search",
        "description": "Поиск внутри ZIM-архива.",
        "inputSchema": {
            "type": "object", "required": ["file", "query"],
            "properties": {
                "file": {"type": "string"},
                "query": {"type": "string"},
                "page": {"type": "integer"},
                "limit": {"type": "integer"},
            },
        },
    },
    {
        "name": "zim_entry",
        "description": "Прочитать статью ZIM по пути.",
        "inputSchema": {
            "type": "object", "required": ["file", "path"],
            "properties": {
                "file": {"type": "string"},
                "path": {"type": "string"},
                "chars": {"type": "integer"},
            },
        },
    },
    {
        "name": "zim_add_folder",
        "description": "Добавить папку ZIM (mcp.allow_write).",
        "inputSchema": {
            "type": "object", "required": ["path"],
            "properties": {"path": {"type": "string"}},
        },
    },
    {
        "name": "zim_remove_folder",
        "description": "Убрать папку ZIM из списка (mcp.allow_write).",
        "inputSchema": {
            "type": "object", "required": ["path"],
            "properties": {"path": {"type": "string"}},
        },
    },
    {
        "name": "zim_delete",
        "description": "Удалить ZIM-файл (mcp.allow_write).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "id": {"type": "string"},
                "file": {"type": "string"},
                "path": {"type": "string"},
            },
        },
    },
    {
        "name": "knowledge_search",
        "description": "Поиск по локальной базе знаний Qdrant.",
        "inputSchema": {
            "type": "object", "required": ["query"],
            "properties": {
                "query": {"type": "string"},
                "limit": {"type": "integer"},
            },
        },
    },
    {
        "name": "knowledge_status",
        "description": "Состояние Qdrant, модели эмбеддингов и источников.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "knowledge_index",
        "description": "Индексировать заметки/книги/ZIM/настройки в Qdrant "
                       "(mcp.allow_write).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "source": {"type": "string"},
                "mode": {"type": "string", "enum": ["partial", "full"]},
                "id": {"type": "string"},
                "title": {"type": "string"},
            },
        },
    },
    {
        "name": "knowledge_clear",
        "description": "Очистить коллекцию базы знаний (mcp.allow_write).",
        "inputSchema": {
            "type": "object",
            "properties": {"scope": {"type": "string"}},
        },
    },
    {
        "name": "files_read",
        "description": "Прочитать текстовый файл.",
        "inputSchema": {
            "type": "object", "required": ["path"],
            "properties": {
                "path": {"type": "string"},
                "chars": {"type": "integer"},
            },
        },
    },
    {
        "name": "files_write",
        "description": "Записать текстовый файл (mcp.allow_write).",
        "inputSchema": {
            "type": "object", "required": ["path", "content"],
            "properties": {
                "path": {"type": "string"},
                "content": {"type": "string"},
            },
        },
    },
    {
        "name": "files_mkdir",
        "description": "Создать папку (mcp.allow_write).",
        "inputSchema": {
            "type": "object", "required": ["parent", "name"],
            "properties": {
                "parent": {"type": "string"},
                "name": {"type": "string"},
            },
        },
    },
    {
        "name": "files_rename",
        "description": "Переименовать файл или папку (mcp.allow_write).",
        "inputSchema": {
            "type": "object", "required": ["path", "name"],
            "properties": {
                "path": {"type": "string"},
                "name": {"type": "string"},
            },
        },
    },
    {
        "name": "files_delete",
        "description": "Переместить файлы в корзину (mcp.allow_write).",
        "inputSchema": {
            "type": "object", "required": ["paths"],
            "properties": {"paths": {"type": "array", "items": {"type": "string"}}},
        },
    },
    {
        "name": "files_transfer",
        "description": "Копировать или переместить файлы (mcp.allow_write).",
        "inputSchema": {
            "type": "object", "required": ["paths", "dest"],
            "properties": {
                "paths": {"type": "array", "items": {"type": "string"}},
                "dest": {"type": "string"},
                "move": {"type": "boolean"},
                "overwrite": {"type": "boolean"},
            },
        },
    },
    {
        "name": "files_archive",
        "description": "Создать архив ZIP (mcp.allow_write).",
        "inputSchema": {
            "type": "object", "required": ["paths", "dest"],
            "properties": {
                "paths": {"type": "array", "items": {"type": "string"}},
                "dest": {"type": "string"},
                "name": {"type": "string"},
            },
        },
    },
    {
        "name": "files_extract",
        "description": "Распаковать архив (mcp.allow_write).",
        "inputSchema": {
            "type": "object", "required": ["path"],
            "properties": {
                "path": {"type": "string"},
                "dest": {"type": "string"},
            },
        },
    },
    {
        "name": "notes_update",
        "description": "Изменить заметку (mcp.allow_write).",
        "inputSchema": {
            "type": "object", "required": ["id"],
            "properties": {
                "id": {"type": "string"},
                "title": {"type": "string"},
                "body": {"type": "string"},
                "folder": {"type": "string"},
                "tags": {"type": "array", "items": {"type": "string"}},
                "pinned": {"type": "boolean"},
            },
        },
    },
    {
        "name": "notes_delete",
        "description": "Удалить заметку (mcp.allow_write).",
        "inputSchema": {
            "type": "object", "required": ["id"],
            "properties": {"id": {"type": "string"}},
        },
    },
    {
        "name": "calendar_update",
        "description": "Изменить событие календаря (mcp.allow_write).",
        "inputSchema": {
            "type": "object", "required": ["id"],
            "properties": {
                "id": {"type": "string"},
                "title": {"type": "string"},
                "date": {"type": "string"},
                "time": {"type": "string"},
                "duration": {"type": "integer"},
                "type": {"type": "string"},
                "notes": {"type": "string"},
                "repeat": {"type": "string"},
            },
        },
    },
    {
        "name": "calendar_delete",
        "description": "Удалить событие (mcp.allow_write).",
        "inputSchema": {
            "type": "object", "required": ["id"],
            "properties": {"id": {"type": "string"}},
        },
    },
    {
        "name": "calendar_toggle",
        "description": "Отметить задачу выполненной или вернуть в работу "
                       "(mcp.allow_write).",
        "inputSchema": {
            "type": "object", "required": ["id"],
            "properties": {
                "id": {"type": "string"},
                "done": {"type": "boolean"},
            },
        },
    },
    {
        "name": "security_status",
        "description": "Состояние центра безопасности: антивирус, песочница, "
                       "целостность, аудит, правила и контроль доступа.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "security_scan",
        "description": "Запустить антивирусную проверку путей "
                       "(mcp.allow_write, долгая операция).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "targets": {"type": "array", "items": {"type": "string"}},
                "quarantine": {"type": "boolean"},
                "archives": {"type": "boolean"},
                "pua": {"type": "boolean"},
            },
        },
    },
    {
        "name": "security_integrity",
        "description": "Запустить проверку целостности по эталону "
                       "(mcp.allow_write).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "roots": {"type": "array", "items": {"type": "string"}},
                "excludes": {"type": "array", "items": {"type": "string"}},
            },
        },
    },
    {
        "name": "security_audit",
        "description": "Запустить аудит системы и получить индекс hardening "
                       "(mcp.allow_write).",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "security_rules_scan",
        "description": "Проверить путь набором правил безопасности "
                       "(mcp.allow_write).",
        "inputSchema": {
            "type": "object",
            "properties": {"target": {"type": "string"}},
        },
    },
    {
        "name": "security_quarantine",
        "description": "Список файлов в карантине.",
        "inputSchema": {"type": "object", "properties": {}},
    },
]

HANDLERS = {
    "infinity_status": lambda _a: {
        "apps": len(core.list_apps()),
        "notes": len(notes.list_notes()),
        "events": len(calendar_store.list_events(calendar_store.PROFILE)),
        "media": media.media.status(),
        "mcp": _mcp_cfg(),
    },
    "notes_list": _tool_notes_list,
    "notes_get": _tool_notes_get,
    "notes_create": _tool_notes_create,
    "calendar_list": _tool_calendar_list,
    "calendar_add": _tool_calendar_add,
    "media_status": _tool_media_status,
    "media_play": _tool_media_play,
    "media_control": _tool_media_control,
    "files_list": _tool_files_list,
    "files_search": _tool_files_search,
    "apps_list": _tool_apps_list,
    "apps_launch": _tool_apps_launch,
    "settings_get": _tool_settings_get,
    "settings_set": _tool_settings_set,
    "extensions_list": _tool_extensions_list,
    "widgets_state": _tool_widgets_state,
    "system_metrics": _tool_metrics,
    "notify": _tool_notify,
    "ui_status": _tool_ui_status,
    "ui_apply": _tool_ui_apply,
    "ui_custom_get": _tool_ui_custom_get,
    "ui_custom_set": _tool_ui_custom_set,
    "shell_reload": _tool_shell_reload,
    "extensions_create": _tool_extensions_create,
    "extensions_set_enabled": _tool_extensions_set_enabled,
    "widgets_save": _tool_widgets_save,
    "store_status": _tool_store_status,
    "store_catalog": _tool_store_catalog,
    "store_search": _tool_store_search,
    "store_install": _tool_store_install,
    "store_remove": _tool_store_remove,
    "store_update": _tool_store_update,
    "store_jobs": _tool_store_jobs,
    "store_flatpak": _tool_store_flatpak,
    "snapshots_status": _tool_snapshots_status,
    "snapshots_create": _tool_snapshots_create,
    "snapshots_restore": _tool_snapshots_restore,
    "snapshots_delete": _tool_snapshots_delete,
    "snapshots_log": _tool_snapshots_log,
    "docker_status": _tool_docker_status,
    "docker_containers": _tool_docker_containers,
    "docker_images": _tool_docker_images,
    "docker_action": _tool_docker_action,
    "docker_logs": _tool_docker_logs,
    "docker_start": _tool_docker_start,
    "docker_stop": _tool_docker_stop,
    "docker_run": _tool_docker_run,
    "docker_remove_image": _tool_docker_remove_image,
    "media_search": _tool_media_search,
    "media_playlists": _tool_media_playlists,
    "media_play_query": _tool_media_play_query,
    "books_list": _tool_books_list,
    "books_open": _tool_books_open,
    "books_progress": _tool_books_progress,
    "zim_status": _tool_zim_status,
    "zim_list": _tool_zim_list,
    "zim_search": _tool_zim_search,
    "zim_entry": _tool_zim_entry,
    "zim_add_folder": _tool_zim_add_folder,
    "zim_remove_folder": _tool_zim_remove_folder,
    "zim_delete": _tool_zim_delete,
    "knowledge_search": _tool_knowledge_search,
    "knowledge_status": _tool_knowledge_status,
    "knowledge_index": _tool_knowledge_index,
    "knowledge_clear": _tool_knowledge_clear,
    "files_read": _tool_files_read,
    "files_write": _tool_files_write,
    "files_mkdir": _tool_files_mkdir,
    "files_rename": _tool_files_rename,
    "files_delete": _tool_files_delete,
    "files_transfer": _tool_files_transfer,
    "files_archive": _tool_files_archive,
    "files_extract": _tool_files_extract,
    "notes_update": _tool_notes_update,
    "notes_delete": _tool_notes_delete,
    "calendar_update": _tool_calendar_update,
    "calendar_delete": _tool_calendar_delete,
    "calendar_toggle": _tool_calendar_toggle,
    "security_status": _tool_security_status,
    "security_scan": _tool_security_scan,
    "security_integrity": _tool_security_integrity,
    "security_audit": _tool_security_audit,
    "security_rules_scan": _tool_security_rules_scan,
    "security_quarantine": _tool_security_quarantine,
}


# ------------------------------------------------------------- JSON-RPC
class RPCError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code
        self.message = message


def _result(rid, result):
    return {"jsonrpc": "2.0", "id": rid, "result": result}


def _error(rid, code, message):
    return {"jsonrpc": "2.0", "id": rid,
            "error": {"code": code, "message": message}}


def _call_tool(params):
    name = str((params or {}).get("name") or "")
    args = (params or {}).get("arguments")
    if not isinstance(args, dict):
        args = {}
    handler = HANDLERS.get(name)
    if not handler:
        _audit(name, args, False, "unknown tool")
        return {"content": [{"type": "text", "text": "Неизвестный инструмент: %s" % name}],
                "isError": True}
    denied = _check(name)
    if denied:
        _audit(name, args, False, denied)
        return {"content": [{"type": "text", "text": denied}], "isError": True}
    try:
        data = handler(args)
        ok = not (isinstance(data, dict) and data.get("error"))
        _audit(name, args, ok, data.get("error") if isinstance(data, dict) else "")
        text = json.dumps(_jsonable(data), ensure_ascii=False, indent=2)
    except Exception as exc:  # инструмент не должен ронять сервер
        traceback.print_exc(file=sys.stderr)
        _audit(name, args, False, exc)
        return {"content": [{"type": "text", "text": "Ошибка: %s" % exc}],
                "isError": True}
    return {"content": [{"type": "text", "text": text}], "isError": False}


def handle(message):
    """Обрабатывает одно сообщение. Возвращает dict или None (уведомление)."""
    if not isinstance(message, dict) or message.get("jsonrpc") != "2.0":
        return _error(message.get("id") if isinstance(message, dict) else None,
                      -32600, "Invalid Request")
    method = message.get("method")
    rid = message.get("id")
    params = message.get("params") or {}
    is_notification = "id" not in message

    if method == "initialize":
        requested = str(params.get("protocolVersion") or PROTOCOL_VERSION)
        version = requested if requested in (
            "2024-11-05", "2025-03-26", "2025-06-18") else PROTOCOL_VERSION
        return _result(rid, {
            "protocolVersion": version,
            "capabilities": {"tools": {"listChanged": False},
                             "resources": {"listChanged": False}},
            "serverInfo": SERVER_INFO,
            "instructions": "Инструменты InfinityOS. Изменяющие вызовы требуют "
                            "mcp.allow_write=true в настройках оболочки.",
        })
    if method in ("notifications/initialized", "notifications/cancelled"):
        return None
    if method == "ping":
        return _result(rid, {})
    if method == "tools/list":
        return _result(rid, {"tools": TOOLS})
    if method == "tools/call":
        return _result(rid, _call_tool(params))
    if method == "resources/list":
        return _result(rid, {"resources": []})
    if method == "prompts/list":
        return _result(rid, {"prompts": []})
    if is_notification:
        return None
    return _error(rid, -32601, "Method not found: %s" % method)


def main(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)
    if "--version" in argv:
        print("%s %s" % (SERVER_INFO["name"], SERVER_INFO["version"]))
        return 0
    core.ensure_dirs()
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            message = json.loads(line)
        except ValueError as exc:
            print(json.dumps(_error(None, -32700, "Parse error: %s" % exc)),
                  flush=True)
            continue
        if isinstance(message, list):
            replies = [r for r in (handle(item) for item in message) if r]
            if replies:
                print(json.dumps(replies, ensure_ascii=False), flush=True)
            continue
        reply = handle(message)
        if reply is not None:
            print(json.dumps(reply, ensure_ascii=False), flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
