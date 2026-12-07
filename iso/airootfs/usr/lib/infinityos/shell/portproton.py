"""PortProton — обёртка-приложение в стиле «Снимки системы».

Показывает состояние PortProton (установлен ли, где данные, какие версии
Proton лежат), позволяет запустить PortProton, открыть папку данных и
скачать последнюю версию Proton-GE с GitHub. Всё — через те же привычные
экраны оболочки, без терминала.

Данные PortProton на Arch лежат в ~/.local/share/PortProton:
  data/dist     — распакованные сборки Proton/Wine
  data/prefixes — префиксы (контейнеры) игр
  data/config   — настройки
Путь можно переопределить переменной INFINITY_PORTPROTON_HOME.
"""
import json
import os
import re
import shutil
import subprocess
import tarfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

from . import core

HOME = os.path.expanduser("~")


def _discover_pp_home():
    """Реальный каталог PortProton: конфиг ~/.config/PortProton.conf → PORT_WINE_PATH.

    Лаунчер PortProton по умолчанию ставит данные в ~/PortProton (не в
    ~/.local/share/PortProton), поэтому старый путь давал пустые списки
    версий и префиксов.
    """
    env = os.environ.get("INFINITY_PORTPROTON_HOME")
    if env:
        return env
    conf = os.path.join(HOME, ".config", "PortProton.conf")
    try:
        with open(conf, "r", encoding="utf-8", errors="replace") as fh:
            path = fh.readline().strip()
        if path and os.path.isdir(path):
            return path
    except OSError:
        pass
    for candidate in (
        os.path.join(HOME, "PortProton"),
        os.path.join(HOME, ".local", "share", "PortWINE", "PortProton"),
        os.path.join(HOME, ".local", "share", "PortProton"),
    ):
        if os.path.isdir(candidate):
            return candidate
    return os.path.join(HOME, "PortProton")


PP_HOME = _discover_pp_home()
PP_DATA = os.path.join(PP_HOME, "data")
PP_DIST = os.path.join(PP_DATA, "dist")
PP_PREFIXES = os.path.join(PP_DATA, "prefixes")
PP_CONFIG = os.path.join(PP_DATA, "config")
LOG_FILE = core.DATA_DIR / "portproton.log"

STATE_FILE = core.DATA_DIR / "portproton.json"
MAX_LOG = 500

JOB_LOCK = threading.Lock()
JOB = {
    "active": False, "action": "", "phase": "", "percent": 0,
    "started": 0.0, "finished": 0.0, "result": None, "error": "",
}

# GE-Proton: самый свежий релиз от GloriousEggroll.
GE_RELEASES = "https://api.github.com/repos/GloriousEggroll/proton-ge-custom/releases/latest"
UA = "InfinityOS/1.0 (+https://infinityos.local)"


def _job_set(**fields):
    with JOB_LOCK:
        JOB.update(fields)
        return dict(JOB)


def job_status():
    with JOB_LOCK:
        return dict(JOB)


def _log(line):
    try:
        LOG_FILE.parent.mkdir(parents=True, exist_ok=True)
        stamp = time.strftime("%Y-%m-%d %H:%M:%S")
        with open(LOG_FILE, "a", encoding="utf-8") as fh:
            fh.write("[%s] %s\n" % (stamp, line))
        _trim_log()
    except OSError:
        pass


def _trim_log():
    try:
        lines = LOG_FILE.read_text(encoding="utf-8", errors="replace").splitlines()
        if len(lines) > MAX_LOG:
            LOG_FILE.write_text("\n".join(lines[-MAX_LOG:]) + "\n", encoding="utf-8")
    except OSError:
        pass


def log_tail(limit=160):
    try:
        lines = LOG_FILE.read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return []
    return lines[-max(1, int(limit)):]


# ─────────────────────────── обнаружение ───────────────────────────
def _portproton_bin():
    for name in ("portproton", "PortProton"):
        found = shutil.which(name)
        if found:
            return found
    for path in ("/usr/bin/portproton", "/usr/share/PortProton/PortProton",
                 "/opt/portproton/portproton"):
        if os.path.isfile(path) and os.access(path, os.X_OK):
            return path
    return ""


def _version_installer_marker(version):
    """Маркер готовности сборки Proton в PortProton (файл .installer)."""
    for marker in ("files", "proton", "dist"):
        if os.path.isdir(os.path.join(version, marker)):
            return True
    return False


def versions():
    """Список установленных сборок Proton/Wine в data/dist."""
    result = []
    try:
        names = sorted(os.listdir(PP_DIST))
    except OSError:
        return result
    for name in names:
        path = os.path.join(PP_DIST, name)
        if not os.path.isdir(path):
            continue
        if not _version_installer_marker(path):
            continue
        size = 0
        for root, _dirs, files in os.walk(path):
            for fname in files:
                try:
                    size += os.path.getsize(os.path.join(root, fname))
                except OSError:
                    pass
        result.append({
            "id": name,
            "name": name,
            "path": path,
            "size": size,
            "size_mb": round(size / (1024.0 * 1024.0), 1),
            "ge": name.lower().startswith("ge-"),
            "added": _safe_mtime(path),
        })
    result.sort(key=lambda x: x["added"], reverse=True)
    return result


def prefixes():
    """Префиксы (контейнеры) игр, созданные PortProton."""
    result = []
    try:
        names = sorted(os.listdir(PP_PREFIXES))
    except OSError:
        return result
    for name in names:
        path = os.path.join(PP_PREFIXES, name)
        if not os.path.isdir(path):
            continue
        size = 0
        for root, _dirs, files in os.walk(path):
            for fname in files:
                try:
                    size += os.path.getsize(os.path.join(root, fname))
                except OSError:
                    pass
        result.append({
            "id": name,
            "name": name,
            "path": path,
            "size": size,
            "size_mb": round(size / (1024.0 * 1024.0), 1),
            "modified": _safe_mtime(path),
        })
    result.sort(key=lambda x: x["modified"], reverse=True)
    return result


def _safe_mtime(path):
    try:
        return os.path.getmtime(path)
    except OSError:
        return 0.0


def _read_json(path, default=None):
    try:
        with open(path, "r", encoding="utf-8", errors="replace") as fh:
            data = json.load(fh)
        return data if isinstance(data, dict) else (default if default is not None else {})
    except (OSError, ValueError):
        return default if default is not None else {}


def _write_json(path, data):
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2),
                       encoding="utf-8")
        os.replace(tmp, path)
    except OSError:
        pass


def _state():
    return _read_json(STATE_FILE, {})


def status():
    binary = _portproton_bin()
    vers = versions()
    prefs = prefixes()
    total = sum(v["size"] for v in vers)
    state = _state()
    return {
        "installed": bool(binary),
        "binary": binary,
        "home": PP_HOME,
        "data_dir": PP_DATA,
        "dist_dir": PP_DIST,
        "prefixes_dir": PP_PREFIXES,
        "exists": os.path.isdir(PP_HOME),
        "versions": vers,
        "version_count": len(vers),
        "prefixes": prefs,
        "prefix_count": len(prefs),
        "total_size": total,
        "total_size_mb": round(total / (1024.0 * 1024.0), 1),
        "latest_known": state.get("latest_known") or "",
        "latest_checked": state.get("latest_checked") or 0,
        "job": job_status(),
        "log": log_tail(60),
    }


# ─────────────────────────── запуск ───────────────────────────
def launch():
    binary = _portproton_bin()
    if not binary:
        return {"ok": False, "error": "PortProton не установлен в системе"}
    try:
        subprocess.Popen([binary], stdin=subprocess.DEVNULL,
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                         start_new_session=True)
        _log("Запуск PortProton: " + binary)
        return {"ok": True}
    except OSError as exc:
        return {"ok": False, "error": str(exc)}


def open_folder(which="home"):
    mapping = {"home": PP_HOME, "dist": PP_DIST,
               "prefixes": PP_PREFIXES, "config": PP_CONFIG}
    target = mapping.get(which) or PP_HOME
    if not os.path.isdir(target):
        try:
            os.makedirs(target, exist_ok=True)
        except OSError as exc:
            return {"ok": False, "error": str(exc)}
    opener = shutil.which("xdg-open")
    if not opener:
        return {"ok": False, "error": "xdg-open не найден"}
    try:
        subprocess.Popen([opener, target], stdin=subprocess.DEVNULL,
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                         start_new_session=True)
        return {"ok": True, "path": target}
    except OSError as exc:
        return {"ok": False, "error": str(exc)}


# ─────────────────────────── последний Proton-GE ───────────────────────────
def latest_release(timeout=12):
    """Спрашивает GitHub API о последнем релизе Proton-GE."""
    req = urllib.request.Request(GE_RELEASES, headers={
        "User-Agent": UA, "Accept": "application/vnd.github+json"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            data = json.loads(resp.read().decode("utf-8", "replace"))
    except (urllib.error.URLError, urllib.error.HTTPError, ValueError, TimeoutError) as exc:
        return {"ok": False, "error": "Не удалось связаться с GitHub: %s" % exc}
    tag = str(data.get("tag_name") or "").strip()
    assets = data.get("assets") or []
    tarball = ""
    for asset in assets:
        name = str(asset.get("name") or "")
        if name.endswith(".tar.gz") and "proton" in name.lower():
            tarball = asset.get("browser_download_url") or ""
            break
    if not tarball:
        for asset in assets:
            name = str(asset.get("name") or "")
            if name.endswith(".tar.gz"):
                tarball = asset.get("browser_download_url") or ""
                break
    if not tag:
        return {"ok": False, "error": "В ответе GitHub нет тега релиза"}
    state = _state()
    state["latest_known"] = tag
    state["latest_checked"] = time.time()
    _write_json(STATE_FILE, state)
    return {
        "ok": True,
        "tag": tag,
        "name": data.get("name") or tag,
        "url": tarball,
        "published": data.get("published_at") or "",
        "body": (data.get("body") or "")[:2000],
        "installed": any(v["id"] == tag for v in versions()),
    }


def _download_progress(url, dest, on_progress=None):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as resp:
        total = int(resp.headers.get("Content-Length") or 0)
        done = 0
        with open(dest, "wb") as fh:
            while True:
                chunk = resp.read(1024 * 512)
                if not chunk:
                    break
                fh.write(chunk)
                done += len(chunk)
                if on_progress:
                    on_progress(done, total)
    return done


def _run_download(url, tag):
    _job_set(active=True, action="download", phase="Скачивание " + tag,
             percent=0, started=time.time(), finished=0.0,
             result=None, error="")
    tmp = None
    try:
        if not url:
            raise RuntimeError("не найдена ссылка на архив релиза")
        os.makedirs(PP_DIST, exist_ok=True)
        tmp = os.path.join(PP_DIST, ".download-%s.tar.gz" % re.sub(
            r"[^A-Za-z0-9._-]", "_", tag))
        _log("Скачивание %s из %s" % (tag, url))

        def progress(done, total):
            pct = int(done * 100 / total) if total else 0
            _job_set(percent=max(0, min(99, pct)),
                     phase="Скачивание %s — %.1f МБ" % (
                         tag, done / (1024.0 * 1024.0)))

        _download_progress(url, tmp, progress)
        _job_set(phase="Распаковка %s" % tag, percent=99)
        if not re.match(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$", tag):
            raise RuntimeError("некорректный тег релиза")
        target_dir = os.path.join(PP_DIST, tag)
        if not os.path.realpath(target_dir).startswith(os.path.realpath(PP_DIST) + os.sep):
            raise RuntimeError("тег релиза выходит за каталог Proton")
        if os.path.isdir(target_dir):
            shutil.rmtree(target_dir, ignore_errors=True)
        with tarfile.open(tmp, "r:gz") as tar:
            members = tar.getmembers()
            for member in members:
                name = member.name.replace("\\", "/")
                if (name.startswith("/") or ".." in name.split("/")
                        or member.issym() or member.islnk()):
                    raise RuntimeError("небезопасный архив Proton")
            root_name = ""
            if members:
                root_name = members[0].name.split("/")[0]
            if root_name and all(m.name == root_name or m.name.startswith(root_name + "/")
                                 for m in members):
                tar.extractall(path=PP_DIST, filter="data")
                extracted = os.path.join(PP_DIST, root_name)
                if extracted != target_dir:
                    os.replace(extracted, target_dir)
            else:
                os.makedirs(target_dir, exist_ok=True)
                tar.extractall(path=target_dir, filter="data")
        _log("Proton %s установлен в %s" % (tag, target_dir))
        _job_set(active=False, phase="Готово", percent=100,
                 finished=time.time(),
                 result={"tag": tag, "path": target_dir})
        return {"ok": True, "tag": tag, "path": target_dir}
    except (OSError, RuntimeError, tarfile.TarError, urllib.error.URLError) as exc:
        _log("Ошибка установки Proton: %s" % exc)
        _job_set(active=False, phase="Ошибка", finished=time.time(),
                 error=str(exc))
        return {"ok": False, "error": str(exc)}
    finally:
        if tmp and os.path.isfile(tmp):
            try:
                os.remove(tmp)
            except OSError:
                pass


def download_latest():
    """Фоновая установка последнего Proton-GE."""
    with JOB_LOCK:
        if JOB["active"]:
            return {"ok": False, "error": "Уже выполняется: " + (JOB.get("phase") or "")}
    info = latest_release()
    if not info.get("ok"):
        return {"ok": False, "error": info.get("error") or "GitHub недоступен"}
    tag, url = info.get("tag") or "", info.get("url") or ""
    if not url:
        return {"ok": False, "error": "У релиза нет архива .tar.gz"}
    if any(v["id"] == tag for v in versions()):
        return {"ok": True, "already": True, "tag": tag}
    job = _job_set(active=True, action="download", phase="Подготовка",
                   percent=0, started=time.time(), finished=0.0,
                   result=None, error="")
    threading.Thread(target=_run_download, args=(url, tag), daemon=True).start()
    return {"ok": True, "job": job, "tag": tag}


def remove_version(version_id):
    """Удаляет сборку Proton из data/dist (только внутри каталога PortProton)."""
    version_id = str(version_id or "").strip()
    if not version_id or "/" in version_id or ".." in version_id:
        return {"ok": False, "error": "Некорректное имя сборки"}
    target = os.path.abspath(os.path.join(PP_DIST, version_id))
    base = os.path.abspath(PP_DIST)
    if not target.startswith(base + os.sep):
        return {"ok": False, "error": "Путь вне каталога PortProton"}
    if not os.path.isdir(target):
        return {"ok": False, "error": "Сборка не найдена"}
    try:
        shutil.rmtree(target)
        _log("Удалена сборка Proton: " + version_id)
        return {"ok": True}
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
