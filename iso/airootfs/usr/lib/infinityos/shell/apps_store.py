"""Каталог приложений Infinity OS: веб-приложения, обновления, запуск.

Всё работает офлайн: приложения лежат в системе или в пользовательском
каталоге, обновления берутся из локальных папок (флешка, ~/InfinityOS/Updates).
"""
import json
import hashlib
import mimetypes
import os
import re
import shutil
import subprocess
import tarfile
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from . import core

HOME = Path(os.environ.get("INFINITY_APPS_HOME") or Path.home())
USER_APPS = Path(os.environ.get("INFINITY_USER_APPS") or (HOME / ".local/share/infinityos/apps"))
TRASH_DIR = Path(os.environ.get("INFINITY_APPS_TRASH") or (HOME / ".local/share/infinityos/trash"))
SYSTEM_WEBAPPS = Path(os.environ.get("INFINITY_WEBAPPS_DIR") or "/usr/share/infinityos/webapps")
CATALOG_PATH = Path(os.environ.get("INFINITY_CATALOG") or "/usr/share/infinityos/catalog.json")

UPDATE_DIRS = [
    HOME / "InfinityOS/Updates",
    Path("/usr/share/infinityos/store/updates"),
]
ARCHIVE_EXT = (".zip", ".tar.gz", ".tgz", ".tar.zst", ".tar.xz")

# Скрытые приложения: «Удалить» для предустановленной программы не стирает
# файлы из образа (это сломало бы систему после обновления), а прячет ярлык
# через NoDisplay=true в пользовательском .desktop-файле. Список скрытых
# храним отдельно, чтобы магазин мог показать их в «Доступных» и вернуть.
HIDDEN_PATH = Path(os.environ.get("INFINITY_HIDDEN_APPS") or
                   (core.DATA_DIR / "hidden_apps.json"))
PACKAGE_POLICY_PATH = Path(os.environ.get("INFINITY_PACKAGE_POLICY") or
                           (core.CONFIG_DIR / "store" / "package-policy.json"))
PACKAGE_POLICY_HELPER = "/usr/local/bin/infinityos-package-policy"

# Системные компоненты оболочки и критичные для загрузки пакеты: их нельзя
# удалять и прятать — иначе пропадёт док, настройки или сам вход в систему.
PROTECTED_IDS = {
    "infinity-settings", "infinity-store", "infinity-files", "infinity-agent",
    "infinity-snapshots", "infinity-security", "infinity-vault", "infinity-extensions",
}

_SERVERS = {}
_LOCK = threading.Lock()

# Общий реестр для нескольких процессов оболочки: один и тот же веб-апп
# не должен поднимать второй сервер, если он уже запущен в другом процессе.
STATE_DIR = Path(os.environ.get("INFINITY_STATE_DIR") or
                 (Path(os.environ.get("XDG_STATE_HOME") or (HOME / ".local/state")) / "infinityos"))
REGISTRY_DIR = Path(os.environ.get("INFINITY_WEBAPP_STATE") or (STATE_DIR / "webapps"))

MIME = {
    ".wasm": "application/wasm",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".svg": "image/svg+xml",
    ".woff2": "font/woff2",
    ".woff": "font/woff",
    ".ttf": "font/ttf",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".ico": "image/x-icon",
    ".map": "application/json",
    ".glb": "model/gltf-binary",
    ".gltf": "model/gltf+json",
    ".stl": "model/stl",
    ".pdf": "application/pdf",
}


# ---------------------------------------------------------------- каталог

def _read_json(path, default=None):
    try:
        with open(path, "r", encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return default if default is not None else {}


def _write_json(path, value):
    path = Path(path)
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        temporary = path.with_suffix(path.suffix + ".tmp")
        temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2),
                             encoding="utf-8")
        os.replace(temporary, path)
        return True
    except OSError:
        return False


def _catalog_candidates():
    names = [CATALOG_PATH]
    # dev: shell/assets/../.. = usr/share/infinityos
    base = Path(core.SHELL_DIR).resolve().parent
    names += [base / "catalog.json", base / "share" / "infinityos" / "catalog.json"]
    return names


def _flatpak_catalog_candidates():
    names = [Path(os.environ.get("INFINITY_FLATPAK_CATALOG") or
                  "/usr/share/infinityos/catalog_flatpak.json")]
    base = Path(core.SHELL_DIR).resolve().parent
    names += [base / "catalog_flatpak.json",
              base / "share" / "infinityos" / "catalog_flatpak.json"]
    return names


_FOREIGN_SCRIPT = re.compile(
    "[\u0590-\u05FF\u0600-\u06FF\u0700-\u074F\u0900-\u097F"
    "\u0E00-\u0E7F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]")


def _readable_app(app):
    """В магазине не показываем карточки с иероглифами/арабицей в названии."""
    text = " ".join(str(app.get(key) or "") for key in ("name", "vendor"))
    return not _FOREIGN_SCRIPT.search(text)


def catalog():
    merged = None
    for path in _catalog_candidates():
        data = _read_json(path, None)
        if data and isinstance(data.get("apps"), list):
            merged = dict(data)
            merged["apps"] = [a for a in data["apps"] if isinstance(a, dict)]
            break
    if merged is None:
        merged = {"apps": []}
    # Flathub top-500: отдельный каталог, чтобы не раздувать ручной
    # catalog.json. Приложения с одинаковым id не дублируются.
    seen = {a.get("id") for a in merged["apps"]}
    for path in _flatpak_catalog_candidates():
        extra = _read_json(path, None)
        if not (extra and isinstance(extra.get("apps"), list)):
            continue
        for app in extra["apps"]:
            if not isinstance(app, dict) or not app.get("id"):
                continue
            if app["id"] in seen:
                continue
            seen.add(app["id"])
            merged["apps"].append(app)
        break
    merged["apps"] = [a for a in merged["apps"] if _readable_app(a)]
    return merged


def _manifest(root):
    for name in ("infinity-app.json", "release.json", "manifest.json"):
        data = _read_json(Path(root) / name, None)
        if data:
            return data
    return {}


def _version_tuple(value):
    parts = re.findall(r"\d+", str(value or ""))
    return tuple(int(p) for p in parts[:6]) if parts else (0,)


def _user_app_dir(app_id):
    return USER_APPS / app_id


def _system_app_dir(app_id):
    return SYSTEM_WEBAPPS / app_id


def _installed_dir(app, kind=None):
    app_id = app.get("id") or ""
    user = _user_app_dir(app_id)
    if user.is_dir():
        return user, "user"
    if kind == "flatpak":
        return (Path("/var/lib/flatpak"), "flatpak") if flatpak_installed(app.get("flatpak_id") or "") else (None, "")
    if kind == "native":
        exe = app.get("exec")
        if exe and Path(exe).is_file():
            return Path(exe), "system"
        return None, ""
    system = _system_app_dir(app_id)
    if system.is_dir():
        return system, "system"
    return None, ""


def _app_version(app, root, source):
    if source == "user":
        meta = _manifest(root)
        if meta.get("version") or meta.get("semver") or meta.get("release"):
            return str(meta.get("version") or meta.get("semver") or meta.get("release"))
    return str(app.get("version") or "")


def _desktop_exists(app):
    desktop = app.get("desktop")
    if not desktop:
        return False
    for folder in (HOME / ".local/share/applications", Path("/usr/share/applications"),
                   Path("/usr/local/share/applications")):
        if (folder / (desktop + ".desktop")).is_file():
            return True
    return False


def _hidden_set():
    data = _read_json(HIDDEN_PATH, {})
    ids = data.get("ids") if isinstance(data, dict) else None
    return set(ids) if isinstance(ids, list) else set()


def _hidden_write(ids):
    try:
        HIDDEN_PATH.parent.mkdir(parents=True, exist_ok=True)
        tmp = HIDDEN_PATH.with_suffix(".tmp")
        tmp.write_text(json.dumps({"ids": sorted(set(ids))}, ensure_ascii=False, indent=2),
                       encoding="utf-8")
        os.replace(tmp, HIDDEN_PATH)
        return True
    except OSError:
        return False


def _desktop_paths(app):
    """Все .desktop-файлы приложения: в пользователе и в системе."""
    desktop = str(app.get("desktop") or "").strip()
    if not desktop:
        return []
    out = []
    for folder in (HOME / ".local/share/applications", Path("/usr/share/applications"),
                   Path("/usr/local/share/applications")):
        path = folder / (desktop + ".desktop")
        if path.is_file():
            out.append(path)
    return out


def _app_desktop_name(app):
    """Имя .desktop-файла приложения (для web — infinity-web-<id>)."""
    desktop = str(app.get("desktop") or "").strip()
    if desktop:
        return desktop
    kind = app.get("kind") or "web"
    if kind == "native":
        return "infinity-app-" + str(app.get("id") or "")
    # Web-приложения упаковка ставит как infinity-web-<id>.desktop
    # (см. build/package-apps-inner.sh). Раньше здесь было infinity-app-<id>,
    # поэтому NoDisplay писался в другой файл и ярлык оставался видимым.
    app_id = str(app.get("id") or "")
    return "infinity-web-" + (app_id[4:] if app_id.startswith("web:") else app_id)


def _write_minimal_desktop(app):
    """Создаёт пользовательский .desktop, если своего ярлыка у приложения нет.

    Нужно для web-приложений каталога: у них может не быть системного
    ярлыка, а «Удалить» (скрыть) должен работать для любого приложения.
    """
    name = _app_desktop_name(app)
    folder = HOME / ".local/share/applications"
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / (name + ".desktop")
    kind = app.get("kind") or "web"
    if kind == "web":
        app_id = str(app.get("id") or "")
        if app_id.startswith("web:"):
            app_id = app_id[4:]
        command = "infinity-open --webapp " + app_id
    else:
        command = str(app.get("exec") or "")
    if not command:
        return None
    icon = _install_desktop_icon(app, name) or "application-x-executable"
    # Окно web-приложения создаётся с классом `infinity-web-<id>` (см.
    # ui.open_app_window), поэтому StartupWMClass должен совпадать с ним.
    # Раньше здесь всегда писался `infinity-app-<id>`: наш док ещё находил
    # приложение по имени файла, но сторонние лаунчеры и переключатели
    # окон не связывали ярлык с окном и показывали заглушку.
    app_id = str(app.get("id") or "")
    if app_id.startswith("web:"):
        app_id = app_id[4:]
    wmclass = str(app.get("wmclass") or "").strip()
    if not wmclass:
        wmclass = (("infinity-web-" + app_id) if kind == "web"
                   else ("infinity-app-" + app_id))
    text = (
        "[Desktop Entry]\n"
        "Type=Application\n"
        "Name=" + str(app.get("name") or app.get("id") or "") + "\n"
        "Comment=" + str(app.get("description") or "") + "\n"
        # Exec — не одна «команда в кавычках»: кавычки вокруг всей строки
        # заставляли DE искать бинарник с именем "infinity-open --webapp id".
        "Exec=" + command + "\n"
        "Icon=" + icon + "\n"
        "Terminal=false\n"
        "StartupWMClass=" + wmclass + "\n"
        "Categories=Utility;\n"
    )
    path.write_text(text, encoding="utf-8")
    return path


def _set_nodisplay(app, hidden):
    """Ставит/убирает NoDisplay=true в пользовательском ярлыке.

    Системный .desktop в /usr/share менять нельзя (только чтение, и правка
    пропадёт при обновлении пакета). Поэтому создаём/обновляем копию в
    ~/.local/share/applications — она имеет приоритет и живёт в профиле.
    """
    desktop = str(app.get("desktop") or "").strip()
    folder = HOME / ".local/share/applications"
    try:
        folder.mkdir(parents=True, exist_ok=True)
        if not desktop:
            # У приложения нет своего ярлыка — создаём пользовательский.
            created = _write_minimal_desktop(app)
            if created is None:
                return False
            desktop = created.stem
        user_path = folder / (desktop + ".desktop")
        if hidden:
            if not user_path.is_file():
                # Копируем системный ярлык, чтобы было что переопределять.
                source = None
                for path in _desktop_paths(app):
                    source = path
                    break
                if source is not None:
                    shutil.copyfile(source, user_path)
                else:
                    created = _write_minimal_desktop(app)
                    if created is None:
                        return False
                    user_path = created
            text = user_path.read_text(encoding="utf-8", errors="replace")
            lines = [ln for ln in text.splitlines() if not ln.strip().startswith("NoDisplay=")]
            # Вставляем NoDisplay в секцию [Desktop Entry] (первую строку-заголовок).
            out, done = [], False
            for ln in lines:
                out.append(ln)
                if not done and ln.strip() == "[Desktop Entry]":
                    out.append("NoDisplay=true")
                    done = True
            if not done:
                out = ["[Desktop Entry]", "NoDisplay=true"] + lines
            user_path.write_text("\n".join(out) + "\n", encoding="utf-8")
        else:
            # Возврат: убираем NoDisplay из пользовательской копии, а если она
            # стала пустой (только заголовок) — удаляем, чтобы работал системный.
            if user_path.is_file():
                text = user_path.read_text(encoding="utf-8", errors="replace")
                kept = [ln for ln in text.splitlines()
                        if not ln.strip().startswith("NoDisplay=")]
                meaningful = [ln for ln in kept
                              if ln.strip() and not ln.strip().startswith("#")
                              and not ln.strip().startswith("[")]
                if meaningful:
                    user_path.write_text("\n".join(kept) + "\n", encoding="utf-8")
                else:
                    try:
                        user_path.unlink()
                    except OSError:
                        pass
        try:
            core.invalidate_apps()
        except Exception:
            pass
        return True
    except OSError:
        return False


def hide_app(app_id):
    """«Удалить» предустановленное приложение: скрыть ярлык (NoDisplay)."""
    app = app_by_id(app_id)
    if not app:
        return {"ok": False, "error": "Приложение не найдено"}
    if app_id in PROTECTED_IDS:
        return {"ok": False, "error": "Это системный компонент Infinity OS — скрывать нельзя"}
    if not _set_nodisplay(app, True):
        return {"ok": False, "error": "У приложения нет ярлыка — скрыть не удалось"}
    ids = _hidden_set()
    ids.add(app_id)
    _hidden_write(ids)
    return {"ok": True, "id": app_id, "hidden": True}


def unhide_app(app_id):
    app = app_by_id(app_id)
    if not app:
        return {"ok": False, "error": "Приложение не найдено"}
    if not _set_nodisplay(app, False):
        return {"ok": False, "error": "Не удалось вернуть ярлык"}
    ids = _hidden_set()
    ids.discard(app_id)
    _hidden_write(ids)
    return {"ok": True, "id": app_id, "hidden": False}


def list_apps():
    data = catalog()
    hidden = _hidden_set()
    out = []
    for app in data.get("apps", []):
        if not isinstance(app, dict) or not app.get("id"):
            continue
        kind = app.get("kind") or "web"
        root, source = _installed_dir(app, kind)
        installed = bool(root)
        if kind == "native" and not installed:
            installed = _desktop_exists(app)
        item = dict(app)
        item["installed"] = installed
        item["available"] = bool(app.get("available", True))
        item["source"] = source
        item["hidden"] = app["id"] in hidden
        item["protected"] = app["id"] in PROTECTED_IDS
        item["installed_version"] = _app_version(app, root, source) if source else ""
        item["effective_version"] = item["installed_version"] or str(app.get("version") or "")
        item["update"] = None
        out.append(item)
    return out


def app_by_id(app_id):
    for app in list_apps():
        if app.get("id") == app_id:
            return app
    return None


# ---------------------------------------------------------------- статика

class _Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def guess_type(self, path):
        ext = os.path.splitext(str(path))[1].lower()
        if ext in MIME:
            return MIME[ext]
        return mimetypes.guess_type(str(path))[0] or "application/octet-stream"


def _registry_path(app_id):
    return REGISTRY_DIR / (re.sub(r"[^a-zA-Z0-9_.-]", "_", app_id) + ".json")


def _pid_alive(pid):
    if not pid:
        return False
    try:
        os.kill(int(pid), 0)
        return True
    except (OSError, ValueError):
        return False


def _url_alive(url):
    if not url:
        return False
    try:
        with urllib.request.urlopen(url, timeout=0.8) as resp:
            return resp.status < 500
    except Exception:
        return False


def _read_registry(app_id):
    path = _registry_path(app_id)
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(data, dict):
        return None
    if not _pid_alive(data.get("pid")) or not _url_alive(data.get("url")):
        try:
            path.unlink()
        except OSError:
            pass
        return None
    return data


def _write_registry(app_id, url):
    try:
        REGISTRY_DIR.mkdir(parents=True, exist_ok=True)
        _registry_path(app_id).write_text(
            json.dumps({"url": url, "pid": os.getpid(), "root": str(_SERVERS.get(app_id, {}).get("root", "")),
                        "started": time.time()}, ensure_ascii=False),
            encoding="utf-8")
    except OSError:
        pass


def _drop_registry(app_id, pid=None):
    path = _registry_path(app_id)
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        data = None
    if data is None or pid is None or data.get("pid") == pid:
        try:
            path.unlink()
        except OSError:
            pass


def cleanup_orphans():
    """Убирает записи реестра мёртвых процессов; чужие серверы не трогает."""
    removed = 0
    if not REGISTRY_DIR.is_dir():
        return {"ok": True, "removed": 0}
    for path in REGISTRY_DIR.glob("*.json"):
        app_id = path.stem
        if _read_registry(app_id) is None:
            removed += 1
    return {"ok": True, "removed": removed}


def _serve(app_id, root):
    with _LOCK:
        entry = _SERVERS.get(app_id)
        if entry and Path(entry["root"]) == Path(root):
            return entry["url"]
        if entry:
            try:
                entry["server"].shutdown()
            except Exception:
                pass
            _SERVERS.pop(app_id, None)
        # Создаём и регистрируем под тем же локом: иначе два одновременных
        # открытия одного приложения поднимали два сервера и текли потоком.
        handler = lambda *a, **kw: _Handler(*a, directory=str(root), **kw)  # noqa: E731
        server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        server.daemon_threads = True
        thread = threading.Thread(target=server.serve_forever,
                                  name="webapp-" + app_id, daemon=True)
        thread.start()
        url = f"http://127.0.0.1:{server.server_address[1]}/"
        _SERVERS[app_id] = {"server": server, "thread": thread,
                            "root": str(root), "url": url}
    _write_registry(app_id, url)
    return url


def start_webapp(app_id):
    app = app_by_id(app_id)
    if not app or (app.get("kind") or "web") != "web":
        return {"ok": False, "error": "Приложение не найдено"}
    root, source = _installed_dir(app, "web")
    if not root:
        return {"ok": False, "error": "Файлы приложения не установлены"}
    if not (root / "index.html").is_file():
        return {"ok": False, "error": "В приложении нет index.html"}
    # Сервер этого же процесса — переиспользуем без новых потоков.
    with _LOCK:
        entry = _SERVERS.get(app_id)
        if entry and Path(entry["root"]) == root:
            own_url = entry["url"]
        else:
            own_url = ""
    if own_url:
        return {"ok": True, "url": own_url, "version": _app_version(app, root, source),
                "source": source}
    # Сервер другого процесса оболочки — открываем его, второй не поднимаем.
    shared = _read_registry(app_id)
    if shared and shared.get("url"):
        return {"ok": True, "url": shared["url"], "version": _app_version(app, root, source),
                "source": source, "shared": True}
    return {"ok": True, "url": _serve(app_id, root), "version": _app_version(app, root, source),
            "source": source}


def stop_webapp(app_id):
    with _LOCK:
        entry = _SERVERS.pop(app_id, None)
    if not entry:
        return {"ok": True}
    # Если на этот URL уже переключился другой процесс — реестр не трогаем,
    # но собственный сервер всё равно закрываем.
    _drop_registry(app_id, os.getpid())
    try:
        entry["server"].shutdown()
        entry["server"].server_close()
    except Exception:
        pass
    return {"ok": True}


# ---------------------------------------------------------------- обновления

def _update_dirs():
    dirs = list(UPDATE_DIRS)
    media = Path("/run/media")
    if media.is_dir():
        try:
            for user_dir in media.iterdir():
                for mount in user_dir.iterdir():
                    dirs.append(mount / "InfinityOS/Updates")
                    dirs.append(mount / "infinityos-updates")
        except OSError:
            pass
    return [d for d in dirs if d.is_dir()]


def _archive_meta(path):
    """Читает манифест из архива, не распаковывая его целиком."""
    name = path.name
    meta = {}
    try:
        if name.lower().endswith(".zip"):
            with zipfile.ZipFile(path) as zf:
                names = [n for n in zf.namelist() if not n.endswith("/")]
                for candidate in ("infinity-app.json", "release.json", "manifest.json"):
                    hits = [n for n in names if n.count("/") <= 1 and n.endswith(candidate)]
                    for hit in hits:
                        try:
                            data = json.loads(zf.read(hit).decode("utf-8"))
                        except (ValueError, UnicodeDecodeError, KeyError):
                            continue
                        if isinstance(data, dict):
                            meta.update(data)
                            break
                    if meta:
                        break
        elif name.lower().endswith((".tar.gz", ".tgz", ".tar.zst", ".tar.xz")):
            mode = "r:*" if not name.lower().endswith(".tar.zst") else "r:zst"
            try:
                tf = tarfile.open(path, mode)
            except (tarfile.TarError, OSError):
                tf = tarfile.open(path, "r:*")
            with tf:
                for member in tf:
                    if not member.isfile():
                        continue
                    if member.name.count("/") > 1:
                        continue
                    base = os.path.basename(member.name)
                    if base not in ("infinity-app.json", "release.json", "manifest.json"):
                        continue
                    handle = tf.extractfile(member)
                    if not handle:
                        continue
                    try:
                        data = json.loads(handle.read(2_000_000).decode("utf-8"))
                    except (ValueError, UnicodeDecodeError):
                        continue
                    if isinstance(data, dict):
                        meta.update(data)
                        break
    except (OSError, zipfile.BadZipFile, tarfile.TarError, EOFError):
        pass
    app_id = str(meta.get("id") or meta.get("app") or "").strip()
    version = str(meta.get("version") or meta.get("semver") or meta.get("release") or "").strip()
    if not app_id or not version:
        stem = name
        for ext in ARCHIVE_EXT:
            if stem.lower().endswith(ext):
                stem = stem[: -len(ext)]
                break
        match = re.match(r"^([a-z0-9][a-z0-9._-]*?)[-_](v?\d+(?:[._-]\d+)*)$", stem, re.I)
        if match:
            app_id = app_id or match.group(1).lower()
            version = version or match.group(2).replace("_", ".").replace("-", ".")
    kind = str(meta.get("kind") or "").strip()
    return {"id": app_id, "version": version, "kind": kind, "name": meta.get("name") or ""}


def scan_updates():
    found = []
    known = {}
    for app in list_apps():
        known[app["id"]] = app
    seen = set()
    for folder in _update_dirs():
        try:
            entries = sorted(folder.iterdir(), key=lambda p: p.name.lower())
        except OSError:
            continue
        for path in entries:
            if not path.is_file() or not path.name.lower().endswith(ARCHIVE_EXT):
                continue
            key = str(path.resolve())
            if key in seen:
                continue
            seen.add(key)
            meta = _archive_meta(path)
            app = known.get(meta["id"])
            if not app:
                continue
            installed = app.get("installed_version") or ""
            newer = (not app.get("installed")) or _version_tuple(meta["version"]) > _version_tuple(installed)
            found.append({
                "id": app["id"], "name": app.get("name") or app["id"],
                "version": meta["version"], "installed_version": installed,
                "file": str(path), "filename": path.name, "size": path.stat().st_size,
                "kind": meta.get("kind") or app.get("kind") or "web",
                "newer": newer,
            })
    return found


def _safe_members_zip(zf, dest):
    dest = Path(dest).resolve()
    for info in zf.infolist():
        name = info.filename.replace("\\", "/")
        if name.startswith("/") or ".." in Path(name).parts:
            raise ValueError("небезопасный путь в архиве")
        mode = (info.external_attr >> 16) & 0o170000
        if mode == 0o120000:
            raise ValueError("символические ссылки в обновлении запрещены")
        target = (dest / name).resolve()
        if not str(target).startswith(str(dest)):
            raise ValueError("небезопасный путь в архиве")
    zf.extractall(dest)


def _safe_members_tar(tf, dest):
    dest = Path(dest).resolve()
    for member in tf.getmembers():
        name = member.name.replace("\\", "/")
        if name.startswith("/") or ".." in Path(name).parts:
            raise ValueError("небезопасный путь в архиве")
        if not (member.isfile() or member.isdir()):
            raise ValueError("в обновлении допустимы только файлы и папки")
        target = (dest / name).resolve()
        if not str(target).startswith(str(dest)):
            raise ValueError("небезопасный путь в архиве")
    tf.extractall(dest)


def _extract(path, dest):
    name = path.name.lower()
    if name.endswith(".zip"):
        with zipfile.ZipFile(path) as zf:
            _safe_members_zip(zf, dest)
        return
    if name.endswith(".tar.zst"):
        try:
            tf = tarfile.open(path, "r:zst")
        except (tarfile.TarError, OSError):
            tf = tarfile.open(path, "r:*")
    else:
        tf = tarfile.open(path, "r:*")
    with tf:
        _safe_members_tar(tf, dest)


def _find_root(base, kind, app):
    base = Path(base)
    candidates = []
    if kind == "web":
        if (base / "index.html").is_file():
            candidates.append(base)
        for child in base.iterdir():
            if child.is_dir() and (child / "index.html").is_file():
                candidates.append(child)
    else:
        entry = str(app.get("entry") or app.get("exec_name") or "").strip()
        if entry and (base / entry).is_file():
            candidates.append(base)
        for child in base.iterdir():
            if child.is_dir() and entry and (child / entry).is_file():
                candidates.append(child)
    return candidates[0] if candidates else None


ASSETS_DIR = Path("/usr/share/infinityos/shell/assets")
DESKTOP_ICON_DIR = HOME / ".local/share/icons/hicolor/scalable/apps"


def _install_desktop_icon(app, desktop):
    """Готовит значение Icon= для .desktop-файла.

    Каталог задаёт иконки web-путями (`/assets/appicons/x.svg`). Такой путь
    не существует в файловой системе, поэтому ярлык оставался без иконки.
    Копируем файл в пользовательский hicolor и возвращаем абсолютный путь
    (его понимают и наш док через /api/icon, и сторонние лаунчеры).
    """
    icon = str(app.get("icon") or "").strip()
    if not icon:
        return ""
    src = None
    if icon.startswith("/"):
        if Path(icon).is_file():
            return icon
        rel = icon[len("/assets/"):] if icon.startswith("/assets/") else ""
        if rel:
            candidate = ASSETS_DIR / rel
            if candidate.is_file():
                src = candidate
    else:
        # Имя из темы иконок — .desktop понимает его как есть.
        return icon
    if src is None:
        return icon
    try:
        DESKTOP_ICON_DIR.mkdir(parents=True, exist_ok=True)
        target = DESKTOP_ICON_DIR / (desktop + src.suffix.lower())
        if not target.is_file() or target.stat().st_size != src.stat().st_size:
            shutil.copyfile(src, target)
        return str(target)
    except OSError:
        return icon


def _desktop_override(app, executable):
    desktop = app.get("desktop")
    if not desktop:
        return
    folder = HOME / ".local/share/applications"
    folder.mkdir(parents=True, exist_ok=True)
    name = app.get("name") or app["id"]
    icon = _install_desktop_icon(app, desktop) or "application-x-executable"
    text = (
        "[Desktop Entry]\n"
        "Type=Application\n"
        f"Name={name}\n"
        f"Comment={app.get('description', '')}\n"
        f"Exec=\"{executable}\"\n"
        f"TryExec={executable}\n"
        f"Icon={icon}\n"
        "Terminal=false\n"
        f"StartupWMClass={app.get('wmclass') or ('infinity-app-' + app['id'])}\n"
        "Categories=Graphics;3DGraphics;\n"
    )
    (folder / (desktop + ".desktop")).write_text(text, encoding="utf-8")


def install_update(file_path):
    path = Path(str(file_path or ""))
    allowed = [str(p.resolve()) for p in _update_dirs()]
    try:
        resolved = str(path.resolve())
    except OSError:
        return {"ok": False, "error": "Файл обновления недоступен"}
    if resolved not in allowed and not any(resolved.startswith(a + os.sep) for a in allowed):
        return {"ok": False, "error": "Обновление должно лежать в папке Updates"}
    if not path.is_file():
        return {"ok": False, "error": "Файл обновления не найден"}
    meta = _archive_meta(path)
    app = app_by_id(meta["id"])
    if not app:
        return {"ok": False, "error": "Приложение из обновления не установлено"}
    if not meta["version"]:
        return {"ok": False, "error": "В архиве нет версии приложения"}

    kind = meta.get("kind") or app.get("kind") or "web"
    tmp = Path(tempfile.mkdtemp(prefix="inf-app-", dir=str(USER_APPS.parent if USER_APPS.parent.exists() else None)))
    backup = None
    try:
        _extract(path, tmp)
        root = _find_root(tmp, kind, app)
        if not root:
            return {"ok": False, "error": "В архиве не найдено приложение"}
        dest = _user_app_dir(app["id"])
        dest.parent.mkdir(parents=True, exist_ok=True)
        if dest.exists():
            TRASH_DIR.mkdir(parents=True, exist_ok=True)
            backup = TRASH_DIR / f"{app['id']}-{int(time.time())}"
            shutil.move(str(dest), str(backup))
        shutil.move(str(root), str(dest))
        manifest = {"id": app["id"], "version": meta["version"], "kind": kind,
                    "installed_at": time.strftime("%Y-%m-%d %H:%M:%S"),
                    "source": path.name}
        (dest / "infinity-app.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2),
                                                encoding="utf-8")
        if kind != "web":
            entry = str(app.get("entry") or app.get("exec_name") or "").strip()
            exe = dest / entry if entry else None
            if exe and exe.is_file():
                try:
                    exe.chmod(exe.stat().st_mode | 0o111)
                except OSError:
                    pass
                _desktop_override(app, exe)
        stop_webapp(app["id"])
        # Переустановка возвращает ярлык на место: снимаем NoDisplay и убираем
        # приложение из списка скрытых.
        if app["id"] in _hidden_set():
            ids = _hidden_set()
            ids.discard(app["id"])
            _hidden_write(ids)
            _set_nodisplay(app, False)
        return {"ok": True, "id": app["id"], "version": meta["version"],
                "backup": str(backup) if backup else ""}
    except (OSError, ValueError, zipfile.BadZipFile, tarfile.TarError) as exc:
        if backup and not _user_app_dir(app["id"]).exists():
            shutil.move(str(backup), str(_user_app_dir(app["id"])))
        return {"ok": False, "error": str(exc)}
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def remove_app(app_id, force=False):
    """Удаление приложения в один клик.

    - пользовательская копия (web/native) → перемещается в корзину, ярлык
      скрывается;
    - flatpak → `flatpak uninstall` (в фоне);
    - предустановленное из образа → скрывается через NoDisplay (файлы в
      /usr не трогаем: они вернутся при обновлении и защищены от записи);
    - `force=True` для системного пакета — реальное удаление через polkit
      (запрашивает пароль администратора).
    """
    app = app_by_id(app_id)
    if not app:
        return {"ok": False, "error": "Приложение не найдено"}
    if app_id in PROTECTED_IDS:
        return {"ok": False, "error": "Это системный компонент Infinity OS — удалять нельзя"}
    kind = app.get("kind") or "web"
    if kind == "flatpak":
        return remove_flatpak(app.get("flatpak_id") or app_id)
    dest = _user_app_dir(app_id)
    if dest.is_dir():
        stop_webapp(app_id)
        try:
            TRASH_DIR.mkdir(parents=True, exist_ok=True)
            target = TRASH_DIR / f"{app_id}-{int(time.time())}"
            shutil.move(str(dest), str(target))
        except OSError as exc:
            return {"ok": False, "error": str(exc)}
        # Скрываем ярлык и запоминаем это, чтобы «Вернуть» и переустановка
        # работали так же, как для предустановленных приложений. Раньше
        # NoDisplay писался, но id не попадал в hidden_apps.json — магазин
        # показывал приложение установленным и кнопку «Удалить» вместо «Вернуть».
        _hidden_write(_hidden_set() | {app_id})
        _set_nodisplay(app, True)
        return {"ok": True, "trash": str(target), "hidden": True}
    # Системная сборка из образа: файлы защищены, поэтому прячем ярлык.
    if not force:
        return hide_app(app_id)
    pkg = str(app.get("package") or "").strip()
    if not pkg:
        return hide_app(app_id)
    return remove_package(pkg)


def reset_app(app_id):
    app = app_by_id(app_id)
    if not app:
        return {"ok": False, "error": "Приложение не найдено"}
    dest = _user_app_dir(app_id)
    if not dest.exists():
        return {"ok": True, "removed": False}
    TRASH_DIR.mkdir(parents=True, exist_ok=True)
    target = TRASH_DIR / f"{app_id}-reset-{int(time.time())}"
    shutil.move(str(dest), str(target))
    stop_webapp(app_id)
    desktop = app.get("desktop")
    if desktop:
        entry = HOME / ".local/share/applications" / (desktop + ".desktop")
        if entry.is_file():
            try:
                entry.unlink()
            except OSError:
                pass
    return {"ok": True, "removed": True, "trash": str(target)}


def package_updates():
    """Flatpak and AUR updates in the same shape as local archive updates."""
    rows = []
    if shutil.which("flatpak"):
        code, out = _run(
            ["flatpak", "remote-ls", "--updates",
             "--columns=application,name,version"], timeout=20)
        if code == 0:
            for line in out.splitlines():
                parts = line.split("\t")
                if len(parts) < 2 or not parts[0].strip():
                    continue
                app_id = parts[0].strip()
                name = parts[1].strip() or app_id
                rows.append({
                    "id": "flatpak:" + app_id, "name": name,
                    "version": parts[2].strip() if len(parts) > 2 else "",
                    "installed_version": "", "file": "", "filename": "",
                    "size": 0, "kind": "flatpak", "source": "flatpak",
                    "newer": True,
                })
    helper = _aur_helper()
    if helper:
        code, out = _run([helper, "-Qua"], timeout=90)
        if code == 0:
            for line in out.splitlines():
                match = re.match(
                    r"^([A-Za-z0-9@._+:-]+)\s+(\S+)\s+->\s+(\S+)", line.strip())
                if match is None:
                    continue
                name, old, new = match.groups()
                rows.append({
                    "id": "aur:" + name, "name": name, "version": new,
                    "installed_version": old, "file": "", "filename": "",
                    "size": 0, "kind": "aur", "source": helper, "newer": True,
                })
    policy = _package_policy()
    for row in rows:
        name = str(row.get("name") or "")
        entry = policy.get(name)
        if entry:
            row["policy"] = entry["mode"]
            row["held"] = True
            if entry["mode"] == "pin" and entry.get("version"):
                row["pinned_version"] = entry["version"]
    return rows


def summary():
    data = catalog()
    apps = list_apps()
    updates = scan_updates() + package_updates()
    policy = _package_policy()
    actionable = [
        item for item in updates
        if not (item.get("kind") == "aur" and
                str(item.get("name") or "") in policy)
    ]
    return {
        "apps": apps,
        "updates": updates,
        "popular": data.get("popular") if isinstance(data.get("popular"), list) else [],
        "installed": sum(1 for a in apps if a["installed"]),
        "available": len(apps),
        "update_count": sum(1 for u in actionable if u["newer"]),
        "policy": package_policy(),
        "update_dirs": [str(d) for d in _update_dirs()],
        "pacman": bool(shutil.which("pacman")),
        "aur_helper": _aur_helper(),
        "flatpak": bool(shutil.which("flatpak")),
        "live": is_live(),
    }


def health():
    """Store backend readiness without making any network or package changes."""
    pacman = bool(shutil.which("pacman"))
    sync_dir = Path("/var/lib/pacman/sync")
    db_files = []
    try:
        db_files = [p for p in sync_dir.iterdir() if p.is_file() and p.stat().st_size > 0]
    except OSError:
        db_files = []
    arch_ready = pacman and bool(db_files)
    helper = _aur_helper()
    makepkg = bool(shutil.which("makepkg"))
    git = bool(shutil.which("git"))
    root = bool(_root_prefix())
    aur_ready = bool(helper or (makepkg and git and root))
    flatpak = bool(shutil.which("flatpak"))
    return {
        "ok": True,
        "pacman": pacman,
        "pacman_db": arch_ready,
        "arch_ready": arch_ready,
        "arch_error": "" if arch_ready else (
            "Нет базы пакетов. Нажмите «Обновить базы»." if pacman
            else "pacman не установлен"
        ),
        "aur_helper": helper,
        "aur_ready": aur_ready,
        "aur_error": "" if aur_ready else (
            "AUR необязателен: поиск по Arch работает. Для AUR установите paru/yay "
            "или используйте git + makepkg."
        ),
        "makepkg": makepkg,
        "git": git,
        "root": root,
        "flatpak": flatpak,
        "flatpak_ready": flatpak,
        "live": is_live(),
        "db_count": len(db_files),
    }


# ---------------------------------------------------------------- flatpak

_FLATPAK_CACHE = {"ts": 0.0, "ids": None}


def _flatpak_ids(force=False):
    """Кэш установленных flatpak-приложений (раз в 30 секунд)."""
    if not force and _FLATPAK_CACHE["ids"] is not None:
        if time.time() - _FLATPAK_CACHE["ts"] < 30:
            return _FLATPAK_CACHE["ids"]
    ids = set()
    if shutil.which("flatpak"):
        code, out = _run(["flatpak", "list", "--app", "--columns=application"],
                         timeout=20)
        if code == 0:
            for line in out.splitlines():
                line = line.strip()
                if line:
                    ids.add(line)
    _FLATPAK_CACHE["ids"] = ids
    _FLATPAK_CACHE["ts"] = time.time()
    return ids


def flatpak_installed(app_id):
    app_id = str(app_id or "").strip()
    if not app_id:
        return False
    return app_id in _flatpak_ids()


def install_flatpak(app_id, kind="app"):
    """Установка flatpak из Flathub в фоне (системно или в пользователя)."""
    app_id = str(app_id or "").strip()
    if not re.match(r"^[A-Za-z0-9][A-Za-z0-9._-]*$", app_id):
        return {"ok": False, "error": "Некорректный идентификатор flatpak"}
    if not shutil.which("flatpak"):
        return {"ok": False, "error": "flatpak не установлен в системе"}
    if is_live():
        return {"ok": False, "error": "В Live-режиме установка недоступна. "
                                      "Установите Infinity OS на диск."}
    # Flathub должен быть подключён; --if-not-exists идемпотентен.
    # Ставим в профиль пользователя (--user): не нужен пароль администратора,
    # а `flatpak list` и запуск видят и пользовательские, и системные сборки.
    steps = [
        ("Подключение Flathub",
         ["flatpak", "remote-add", "--user", "--if-not-exists", "flathub",
          "https://dl.flathub.org/repo/flathub.flatpakrepo"], 120),
        ("Установка " + app_id,
         ["flatpak", "install", "--user", "-y", "--noninteractive", "flathub", app_id], 3600),
    ]
    return _start_job("install", app_id, steps)


def remove_flatpak(app_id):
    app_id = str(app_id or "").strip()
    if not re.match(r"^[A-Za-z0-9][A-Za-z0-9._-]*$", app_id):
        return {"ok": False, "error": "Некорректный идентификатор flatpak"}
    if not shutil.which("flatpak"):
        return {"ok": False, "error": "flatpak не установлен в системе"}
    steps = [(f"Удаление {app_id}",
              ["flatpak", "uninstall", "-y", "--noninteractive", "--user",
               app_id], 600)]
    return _start_job("remove", app_id, steps)


def launch_flatpak(app_id):
    app_id = str(app_id or "").strip()
    if not app_id or not shutil.which("flatpak"):
        return {"ok": False, "error": "flatpak недоступен"}
    try:
        subprocess.Popen(["flatpak", "run", app_id],
                         stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                         stderr=subprocess.DEVNULL, start_new_session=True)
        return {"ok": True}
    except OSError as exc:
        return {"ok": False, "error": str(exc)}


# ------------------------------------------------ пакеты Arch / AUR (магазин)

_AUR_RPC = "https://aur.archlinux.org/rpc/v5/search/{query}?by=name-desc"
_PKG_CACHE = {"arch": (0.0, {}), "aur": (0.0, {})}
_JOBS = {}
_JOBS_LOCK = threading.Lock()
_START_LOCK = threading.Lock()
_JOB_SEQ = [0]


def _run(cmd, timeout=60, stdin=None, cwd=None, env_extra=None):
    """Запуск команды без shell, с принудительной C-локалью."""
    env = dict(os.environ)
    env.setdefault("LC_ALL", "C")
    env.setdefault("LANG", "C")
    env.setdefault("DEBIAN_FRONTEND", "noninteractive")
    if env_extra:
        env.update(env_extra)
    try:
        proc = subprocess.run(cmd, input=stdin, capture_output=True, text=True,
                              timeout=timeout, env=env, cwd=cwd)
        return proc.returncode, (proc.stdout or "") + (proc.stderr or "")
    except (OSError, subprocess.SubprocessError) as exc:
        return 127, str(exc)


def _aur_helper():
    for name in ("yay", "paru"):
        if shutil.which(name):
            return name
    return ""


def is_live():
    """Live ISO работает с read-only squashfs — ставить пакеты нельзя."""
    if Path("/run/archiso").exists():
        return True
    code, out = _run(["findmnt", "-n", "-o", "FSTYPE", "/"], timeout=5)
    if code == 0:
        fstype = out.strip().lower()
        if fstype in ("squashfs", "erofs"):
            return True
        if fstype == "overlay":
            code2, out2 = _run(["findmnt", "-n", "-o", "OPTIONS", "/"], timeout=5)
            if code2 == 0 and ("squashfs" in out2 or "erofs" in out2):
                return True
    return False


def _root_prefix():
    """Команда повышения прав: pkexec, иначе sudo -n."""
    if shutil.which("pkexec"):
        return ["pkexec"]
    if shutil.which("sudo"):
        return ["sudo", "-n"]
    return []


def _passwordless_sudo():
    """Работает ли `sudo` без запроса пароля (для AUR-хелперов)."""
    if not shutil.which("sudo"):
        return False
    code, _out = _run(["sudo", "-n", "true"], timeout=10)
    return code == 0


def _installed_versions():
    code, out = _run(["pacman", "-Q"], timeout=20)
    result = {}
    if code != 0:
        return result
    for line in out.splitlines():
        parts = line.split()
        if len(parts) >= 2:
            result[parts[0]] = parts[1]
    return result


def arch_search(query, limit=50):
    """Поиск в официальных репозиториях Arch через pacman -Ss."""
    query = (query or "").strip()
    if not query:
        return {"ok": True, "results": [], "error": ""}
    code, out = _run(["pacman", "-Ss", "--", query], timeout=30)
    if code not in (0, 1):
        return {"ok": False, "error": "pacman недоступен: " + out.strip(), "results": []}
    installed = _installed_versions()
    results = []
    current = None
    for line in out.splitlines():
        if not line.strip():
            current = None
            continue
        if line.startswith(" ") or line.startswith("\t"):
            if current is not None and not current["description"]:
                current["description"] = line.strip()
            continue
        m = re.match(r"^([^\s/]+)/([^\s]+)\s+([^\s]+)", line)
        if not m:
            current = None
            continue
        repo, name, version = m.groups()
        current = {
            "name": name,
            "repo": repo,
            "version": version,
            "description": "",
            "installed": name in installed,
            "installed_version": installed.get(name, ""),
            "source": "arch",
        }
        results.append(current)
        if len(results) >= limit:
            break
    return {"ok": True, "results": results, "error": ""}


def aur_search(query, limit=50):
    """Поиск в AUR через официальный RPC v5."""
    query = (query or "").strip()
    if not query:
        return {"ok": True, "results": [], "error": ""}
    url = _AUR_RPC.format(query=urllib.parse.quote(query))
    req = urllib.request.Request(url, headers={"User-Agent": "InfinityOS-Store/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = json.loads(resp.read().decode("utf-8", "replace"))
    except Exception as exc:  # сеть/JSON
        return {"ok": False, "error": "Нет доступа к AUR: " + str(exc), "results": []}
    installed = _installed_versions()
    results = []
    for item in (data.get("results") or [])[:limit]:
        name = item.get("Name") or ""
        if not name:
            continue
        results.append({
            "name": name,
            "repo": "aur",
            "version": item.get("Version") or "",
            "description": item.get("Description") or "",
            "votes": item.get("NumVotes") or 0,
            "popularity": round(float(item.get("Popularity") or 0), 2),
            "out_of_date": bool(item.get("OutOfDate")),
            "installed": name in installed,
            "installed_version": installed.get(name, ""),
            "source": "aur",
        })
    return {"ok": True, "results": results, "error": ""}


def installed_packages(query="", limit=400):
    """Список установленных пакетов (pacman -Q) с пометкой явных."""
    query = (query or "").strip().lower()
    code, out = _run(["pacman", "-Q"], timeout=30)
    if code != 0:
        return {"ok": False, "error": out.strip(), "results": []}
    explicit = set()
    code2, out2 = _run(["pacman", "-Qe"], timeout=30)
    if code2 == 0:
        explicit = {line.split()[0] for line in out2.splitlines() if line.strip()}
    results = []
    for line in out.splitlines():
        parts = line.split()
        if len(parts) < 2:
            continue
        name, version = parts[0], parts[1]
        if query and query not in name.lower():
            continue
        results.append({
            "name": name,
            "repo": "local",
            "version": version,
            "description": "",
            "installed": True,
            "installed_version": version,
            "explicit": name in explicit,
            "source": "local",
        })
        if len(results) >= limit:
            break
    return {"ok": True, "results": results, "error": ""}


def _package_policy():
    data = _read_json(PACKAGE_POLICY_PATH, {})
    entries = data.get("entries") if isinstance(data, dict) else {}
    clean = {}
    if isinstance(entries, dict):
        for name, value in entries.items():
            if not re.match(r"^[A-Za-z0-9@._+:-]+$", str(name)):
                continue
            if not isinstance(value, dict):
                continue
            mode = str(value.get("mode") or "hold")
            if mode not in ("hold", "ignore", "pin"):
                continue
            clean[str(name)] = {"mode": mode,
                                "version": str(value.get("version") or ""),
                                "updated": float(value.get("updated") or 0)}
    return clean


def _save_package_policy(entries):
    _write_json(PACKAGE_POLICY_PATH, {"entries": entries})


def _pacman_ignored():
    try:
        text = Path("/etc/pacman.conf").read_text(encoding="utf-8", errors="replace")
    except OSError:
        return []
    values = []
    for line in text.splitlines():
        match = re.match(r"^\s*IgnorePkg\s*=\s*(.+)$", line)
        if match:
            for name in match.group(1).replace(",", " ").split():
                if name not in values:
                    values.append(name)
    return values


def package_policy():
    entries = _package_policy()
    return {"ok": True, "entries": entries,
            "ignore": _pacman_ignored(),
            "helper": bool(shutil.which(PACKAGE_POLICY_HELPER) or
                           Path(PACKAGE_POLICY_HELPER).is_file())}


def _policy_helper(action, name):
    binary = PACKAGE_POLICY_HELPER
    if not Path(binary).is_file():
        return False, "помощник политики пакетов не установлен"
    if os.geteuid() == 0:
        code, out = _run([binary, action, name], timeout=120)
        return code == 0, out.strip()[-600:]
    if shutil.which("sudo"):
        code, out = _run(["sudo", "-n", binary, action, name], timeout=120)
        if code == 0:
            return True, out.strip()[-600:]
    root = _root_prefix()
    if not root:
        return False, "нет pkexec/sudo для изменения IgnorePkg"
    code, out = _run(root + [binary, action, name], timeout=120)
    return code == 0, out.strip()[-600:]


def set_package_policy(name, mode):
    name = str(name or "").strip()
    if not re.match(r"^[A-Za-z0-9@._+:-]+$", name):
        return {"ok": False, "error": "некорректное имя пакета"}
    if mode not in ("hold", "ignore", "pin", "none"):
        return {"ok": False, "error": "режим: hold, ignore, pin или none"}
    installed = _installed_versions()
    if name not in installed:
        return {"ok": False, "error": "пакет не установлен"}
    entries = _package_policy()
    old = entries.get(name) or {}
    if mode in ("hold", "pin"):
        ok, output = _policy_helper("add", name)
        if not ok:
            return {"ok": False, "error": output or "не удалось изменить IgnorePkg"}
        entries[name] = {"mode": mode,
                         "version": installed.get(name, ""),
                         "updated": time.time()}
    else:
        if old.get("mode") in ("hold", "pin"):
            ok, output = _policy_helper("remove", name)
            if not ok:
                return {"ok": False, "error": output or "не удалось изменить IgnorePkg"}
        if mode == "ignore":
            entries[name] = {"mode": "ignore", "version": "",
                             "updated": time.time()}
        else:
            entries.pop(name, None)
    _save_package_policy(entries)
    return {"ok": True, "policy": package_policy()}


def clear_package_policy(name):
    return set_package_policy(name, "none")


def _new_job(kind, name):
    with _JOBS_LOCK:
        _JOB_SEQ[0] += 1
        job_id = "job-%d-%d" % (int(time.time()), _JOB_SEQ[0])
        job = {
            "id": job_id,
            "kind": kind,
            "name": name,
            "status": "queued",
            "log": "",
            "code": None,
            "started": 0,
            "finished": 0,
        }
        _JOBS[job_id] = job
        # держим не больше 40 заданий, но никогда не выкидываем только что
        # созданное (у него started=0, и сортировка ставила его первым)
        if len(_JOBS) > 40:
            for old in sorted((k for k in _JOBS if k != job_id),
                              key=lambda k: _JOBS[k]["started"] or 0)[:10]:
                _JOBS.pop(old, None)
    return job


def _job_log(job, text):
    with _JOBS_LOCK:
        job["log"] = (job["log"] + text)[-20000:]


def _snapshot_before_packages(label):
    """Take a Timeshift snapshot before a package transaction when configured."""
    try:
        from . import snapshots
        state = snapshots.status()
        if not (state.get("timeshift") and state.get("configured")):
            return {"ok": True,
                    "output": "Timeshift is not configured; continuing without a system snapshot."}
        if state.get("live"):
            return {"ok": True, "output": "Live session; Timeshift snapshot skipped."}
        result = snapshots.create("Before package operation: " + str(label),
                                  requested_backend="timeshift")
        if not result.get("ok"):
            return {"ok": False,
                    "error": "Timeshift snapshot failed: " + str(
                        result.get("error") or "unknown error")}
        return {"ok": True,
                "output": "Timeshift snapshot created before " + str(label)}
    except Exception as exc:  # noqa: BLE001 - do not break package installs on snapshot errors
        return {"ok": True,
                "output": "Snapshot check skipped: " + str(exc)}


def _run_job(job, steps):
    with _JOBS_LOCK:
        job["status"] = "running"
        job["started"] = int(time.time())
    code = 0
    for step in steps:
        if callable(step):
            result = step() or {}
            code = 0 if result.get("ok") else 1
            _job_log(job, (result.get("output") or result.get("error") or "") + "\n")
            if code != 0:
                break
            continue
        label, cmd, timeout = step[:3]
        cwd = step[3] if len(step) > 3 else None
        env_extra = step[4] if len(step) > 4 else None
        _job_log(job, "\n[infinityos] %s\n$ %s\n" % (label, " ".join(cmd)))
        code, out = _run(cmd, timeout=timeout, cwd=cwd, env_extra=env_extra)
        _job_log(job, out)
        if code != 0:
            break
    with _JOBS_LOCK:
        job["code"] = code
        job["status"] = "done" if code == 0 else "error"
        job["finished"] = int(time.time())
    # После установки/удаления flatpak список установленных должен
    # перечитаться сразу, а не через 30 секунд кэша.
    try:
        _FLATPAK_CACHE["ts"] = 0.0
    except Exception:
        pass
    return job


def _start_job(kind, name, steps):
    # Двойной клик по «Установить» не должен запускать два pacman/flatpak
    # одновременно (D-Bus lock). Переиспользуем уже идущее задание.
    with _START_LOCK:
        with _JOBS_LOCK:
            for existing in _JOBS.values():
                if (existing.get("kind") == kind
                        and existing.get("name") == name
                        and existing.get("status") in ("queued", "running")):
                    return {"ok": True, "job": existing, "reused": True}
        job = _new_job(kind, name)
        thread = threading.Thread(target=_run_job, args=(job, steps), daemon=True)
        thread.start()
    return {"ok": True, "job": job}


AUR_PLAIN = "https://aur.archlinux.org/cgit/aur.git/plain/%s?h=%s"


def _aur_plain(name, filename):
    url = AUR_PLAIN % (filename, urllib.parse.quote(name))
    request = urllib.request.Request(
        url, headers={"User-Agent": "InfinityOS-Store/1.0"})
    with urllib.request.urlopen(request, timeout=15) as response:
        return response.read().decode("utf-8", "replace")


def _pkgbuild_hash(text):
    normalized = str(text or "").replace("\r\n", "\n").encode("utf-8")
    return hashlib.sha256(normalized).hexdigest()


def aur_preview(name):
    """Download a PKGBUILD for review and return a one-time review token."""
    name = str(name or "").strip()
    if not re.match(r"^[A-Za-z0-9@._+:-]+$", name):
        return {"ok": False, "error": "некорректное имя пакета"}
    try:
        pkgbuild = _aur_plain(name, "PKGBUILD")
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            return {"ok": False, "found": False,
                    "error": "пакет не найден в AUR"}
        return {"ok": False, "error": "AUR: HTTP %s" % exc.code}
    except Exception as exc:
        return {"ok": False, "error": "AUR недоступен: %s" % exc}
    if not pkgbuild.strip():
        return {"ok": False, "error": "AUR вернул пустой PKGBUILD"}
    srcinfo = ""
    try:
        srcinfo = _aur_plain(name, ".SRCINFO")[:60000]
    except Exception:
        pass
    return {"ok": True, "found": True, "name": name,
            "pkgbuild": pkgbuild[:120000],
            "srcinfo": srcinfo,
            "token": _pkgbuild_hash(pkgbuild),
            "url": "https://aur.archlinux.org/packages/%s" % name}


def _verify_cloned_pkgbuild(repo_dir, expected):
    path = Path(repo_dir) / "PKGBUILD"
    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    if _pkgbuild_hash(text) != expected:
        return {"ok": False, "error": "PKGBUILD изменился после проверки: установка отменена"}
    return {"ok": True, "output": "PKGBUILD совпадает с проверенным"}


def _aur_lookup(name):
    """Проверяет пакет в AUR до запуска сборки (RPC v5).

    Возвращает `{"found": True, "info": {...}}`, `{"found": False}` —
    пакета нет, или `{"found": None, "error": ...}` — проверить не удалось
    (нет сети, таймаут). В последнем случае установку не блокируем:
    makepkg всё равно потребует сеть и сам сообщит об ошибке.
    """
    name = (name or "").strip()
    if not name:
        return {"found": False}
    try:
        req = urllib.request.Request(
            "https://aur.archlinux.org/rpc/v5/info?arg[]="
            + urllib.parse.quote(name),
            headers={"User-Agent": "InfinityOS-Store/1.0"})
        with urllib.request.urlopen(req, timeout=10) as resp:
            data = json.loads(resp.read().decode("utf-8", "replace"))
    except Exception as exc:
        return {"found": None, "error": str(exc)}
    results = data.get("results") or []
    if not results:
        return {"found": False}
    return {"found": True, "info": results[0]}


def install_package(name, source="arch", review_token=""):
    """Установка пакета из Arch (pacman) или AUR (git + makepkg) в фоне."""
    name = (name or "").strip()
    if not re.match(r"^[A-Za-z0-9@._+:-]+$", name):
        return {"ok": False, "error": "Некорректное имя пакета"}
    if Path("/var/lib/pacman/db.lck").exists():
        return {"ok": False,
                "error": "pacman уже работает (db.lck). Дождитесь завершения другого обновления."}
    if is_live():
        return {"ok": False, "error": "В Live-режиме система только для чтения (squashfs). "
                                      "Установите Infinity OS на диск, чтобы ставить пакеты."}
    if not shutil.which("pacman"):
        return {"ok": False, "error": "pacman не найден"}
    if source == "aur":
        preview = aur_preview(name)
        if not preview.get("ok"):
            return preview
        if str(review_token or "") != str(preview.get("token") or ""):
            return {"ok": False, "needs_review": True, "review": preview,
                    "error": "Сначала просмотрите PKGBUILD и подтвердите установку."}
        root = _root_prefix()
        # Reviewed PKGBUILDs are always cloned and verified locally.  A helper
        # such as yay/paru could fetch a different revision after the review,
        # so dependency installation goes through makepkg's sudo shim instead.
        # Без хелпера (или без NOPASSWD): makepkg собирает пакет как
        # пользователь, а установку зависимостей и самого пакета делает
        # pacman через pkexec — пароль спрашивает агент polkit.
        if not (shutil.which("makepkg") and shutil.which("git")):
            return {"ok": False, "error": "Для AUR нужны git и base-devel (makepkg). "
                                          "Установите их и повторите."}
        if not root:
            return {"ok": False, "error": "Нет pkexec/sudo для установки пакетов"}
        shim_env = None
        if shutil.which("pkexec"):
            # makepkg вызывает sudo напрямую, поэтому подсовываем ему тонкий
            # шим: sudo → pkexec. Так зависимости ставятся через polkit, и
            # пароль спрашивается один раз в графическом диалоге.
            try:
                shim_dir = Path(tempfile.mkdtemp(prefix="infinityos-sudo-"))
                shim = shim_dir / "sudo"
                shim.write_text('#!/bin/sh\nexec pkexec "$@"\n', encoding="utf-8")
                shim.chmod(0o755)
                shim_env = {"PATH": str(shim_dir) + os.pathsep +
                            os.environ.get("PATH", "/usr/local/sbin:/usr/local/bin:/usr/bin")}
            except OSError:
                shim_env = None
        workdir = tempfile.mkdtemp(prefix="infinityos-aur-")
        repo_dir = os.path.join(workdir, name)
        steps = [
            lambda: _snapshot_before_packages(f"AUR {name}"),
            ("Обновление системы", root + ["pacman", "-Syu", "--noconfirm"], 900),
            (f"Загрузка PKGBUILD {name}",
             ["git", "clone", "--depth", "1",
              "https://aur.archlinux.org/%s.git" % name, repo_dir], 300),
            lambda: _verify_cloned_pkgbuild(repo_dir, str(preview.get("token") or "")),
            (f"Сборка {name}",
             ["makepkg", "-f", "--noconfirm", "-s"], 3600, repo_dir, shim_env),
        ]
        # Имя файла пакета заранее неизвестно — ставим маской в рабочей папке.
        steps.append((f"Установка {name}", root + ["sh", "-c",
                      "pacman -U --noconfirm --needed " + repo_dir + "/*.pkg.tar.*"], 1200))
        return _start_job("install", name, steps)
    root = _root_prefix()
    if not root:
        return {"ok": False, "error": "Нет pkexec/sudo для установки пакетов"}
    steps = [
        lambda: _snapshot_before_packages(f"Arch package {name}"),
        ("Обновление системы", root + ["pacman", "-Syu", "--noconfirm"], 900),
        (f"Установка {name}", root + ["pacman", "-S", "--needed", "--noconfirm", name], 3600),
    ]
    return _start_job("install", name, steps)


def remove_package(name, source="arch"):
    """Полное удаление пакета (pacman -Rns) в фоне."""
    name = (name or "").strip()
    if not re.match(r"^[A-Za-z0-9@._+:-]+$", name):
        return {"ok": False, "error": "Некорректное имя пакета"}
    safe = {
        "blender", "obs-studio", "godot", "zed", "lemon-studio", "mailcraft",
        "celluloid", "audacious", "transmission-gtk", "portproton", "mangohud",
        "gamescope", "qdrant-bin", "llama.cpp-vulkan-bin",
    }
    if name not in safe and not name.startswith(("infinityos-app-", "ai.storyteller.")):
        return {"ok": False, "error": "Этот пакет не входит в список необязательных приложений"}
    if is_live():
        return {"ok": False, "error": "В Live-режиме удаление пакетов недоступно."}
    if not shutil.which("pacman"):
        return {"ok": False, "error": "pacman не найден"}
    root = _root_prefix()
    if not root:
        return {"ok": False, "error": "Нет pkexec/sudo для удаления пакетов"}
    steps = [(f"Удаление {name}", root + ["pacman", "-Rns", "--noconfirm", name], 1200)]
    return _start_job("remove", name, steps)


def jobs():
    with _JOBS_LOCK:
        items = [dict(job) for job in _JOBS.values()]
    items.sort(key=lambda j: j.get("started") or 0, reverse=True)
    return {"ok": True, "jobs": items}


def job(job_id):
    with _JOBS_LOCK:
        item = _JOBS.get(job_id)
        return dict(item) if item else None


def pkg_details(name):
    """Краткая информация о пакете: pacman -Si / AUR RPC."""
    name = (name or "").strip()
    if not name:
        return {"ok": False, "error": "Пустое имя"}
    code, out = _run(["pacman", "-Si", "--", name], timeout=15)
    if code == 0:
        info = {}
        for line in out.splitlines():
            if ":" in line:
                key, _, value = line.partition(":")
                info[key.strip()] = value.strip()
        return {"ok": True, "source": "arch", "info": info}
    try:
        req = urllib.request.Request(
            "https://aur.archlinux.org/rpc/v5/info?arg[]=" + urllib.parse.quote(name),
            headers={"User-Agent": "InfinityOS-Store/1.0"})
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = json.loads(resp.read().decode("utf-8", "replace"))
        results = data.get("results") or []
        if results:
            return {"ok": True, "source": "aur", "info": results[0]}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": False, "error": "Пакет не найден"}
