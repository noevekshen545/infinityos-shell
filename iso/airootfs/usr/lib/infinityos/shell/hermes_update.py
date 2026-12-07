"""Безопасное обновление backend Hermes без потери профиля и интеграции.

Обновление ставится в отдельный версионный каталог:

    ~/.local/share/infinityos/hermes/releases/<version>/
    ~/.local/share/infinityos/hermes/current -> releases/<version>

Профиль агента (`~/.local/share/infinityos/hermes/profile`) не
перемещается и не очищается: config.yaml, .env, сессии и настройки
остаются на месте. Перед установкой рядом сохраняется копия метаданных
профиля и предыдущего релиза, поэтому возможен откат.

Порядок установки:
  1) скачать архив и проверить SHA256;
  2) распаковать в staging и проверить структуру;
  3) собрать отдельный venv по requirements-module.lock;
  4) проверить импорты;
  5) атомарно переключить symlink current;
  6) перезапустить Hermes и дождаться health;
  7) при любой ошибке вернуть предыдущий релиз и перезапустить его.

Все ошибки возвращаются словарём {"ok": False, "error": ...}; частично
установленный релиз не становится активным.
"""

from __future__ import annotations

import hashlib
import json
import os
import shutil
import subprocess
import tarfile
import tempfile
import threading
import time
import urllib.parse
import urllib.request
from pathlib import Path

DATA = Path(os.environ.get("XDG_DATA_HOME") or (Path.home() / ".local" / "share")) / "infinityos" / "hermes"
RELEASES = DATA / "releases"
CURRENT = DATA / "current"
PROFILE = DATA / "profile"
BACKUPS = DATA / "backups"
UPDATES = DATA / "updates"
STATE = DATA / "update-state.json"

SYSTEM_MODULE = Path(os.environ.get("INFINITY_HERMES_DIR") or "/usr/lib/infinityos/hermes")
SYSTEM_VENV = Path(os.environ.get("INFINITY_HERMES_PYTHON") or "/opt/infinityos/hermes-venv/bin/python")
SYSTEM_PYTHON = Path("/usr/bin/python3.14")

LOCK = threading.RLock()
_BUSY = False


def _now() -> float:
    return time.time()


def _read_json(path: Path, default=None):
    try:
        with open(path, "r", encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return default


def _write_json(path: Path, value) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(value, fh, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


def _version_of(root: Path) -> str:
    app = _read_json(root / "app.json", {}) or {}
    version = str(app.get("version") or "").strip()
    if version:
        return version
    for name in ("VERSION", "version.txt"):
        try:
            value = (root / name).read_text(encoding="utf-8").strip()
            if value:
                return value.splitlines()[0].strip()
        except OSError:
            pass
    return root.name


def current_target() -> Path:
    """Активный каталог backend: пользовательский релиз или системный."""
    try:
        if CURRENT.is_symlink():
            target = Path(os.path.realpath(CURRENT))
            if (target / "integration").is_dir():
                return target
        elif CURRENT.is_dir() and (CURRENT / "integration").is_dir():
            return CURRENT
    except OSError:
        pass
    return SYSTEM_MODULE


def _venv_python(root: Path) -> Path:
    return root / "venv" / "bin" / "python"


def _active_python(root: Path) -> Path:
    local = _venv_python(root)
    return local if local.is_file() else SYSTEM_VENV


def _release_rows():
    rows = []
    if RELEASES.is_dir():
        for item in sorted(RELEASES.iterdir()):
            if item.is_dir() and (item / "integration").is_dir():
                rows.append({
                    "name": item.name,
                    "version": _version_of(item),
                    "path": str(item),
                    "active": os.path.realpath(item) == os.path.realpath(current_target()),
                })
    return rows


def _backup_rows():
    rows = []
    if BACKUPS.is_dir():
        for item in sorted(BACKUPS.iterdir(), reverse=True):
            meta = _read_json(item / "meta.json", {}) or {}
            rows.append({
                "name": item.name,
                "date": meta.get("date") or "",
                "from": meta.get("from") or "",
                "to": meta.get("to") or "",
            })
    return rows[:12]


def status() -> dict:
    """Состояние обновлений для карточки в настройках."""
    target = current_target()
    system = os.path.realpath(target) == os.path.realpath(SYSTEM_MODULE)
    running = False
    try:
        from . import agent
        running = bool(agent.hermes_status().get("running"))
    except Exception:
        pass
    state = _read_json(STATE, {}) or {}
    return {
        "ok": True,
        "current": _version_of(target),
        "current_path": str(target),
        "system": system,
        "profile": str(PROFILE),
        "profile_exists": (PROFILE / "config.yaml").is_file(),
        "releases": _release_rows(),
        "backups": _backup_rows(),
        "last_check": state.get("last_check") or {},
        "busy": _BUSY,
        "running": running,
        "venv": str(_active_python(target)),
        "venv_ok": _active_python(target).is_file(),
    }


def _safe_manifest(data) -> dict:
    if not isinstance(data, dict):
        raise ValueError("манифест должен быть объектом JSON")
    version = str(data.get("version") or "").strip()
    url = str(data.get("url") or "").strip()
    sha = str(data.get("sha256") or "").strip().lower()
    if not version or not url or not sha:
        raise ValueError("в манифесте нужны version, url и sha256")
    if len(sha) != 64 or any(c not in "0123456789abcdef" for c in sha):
        raise ValueError("sha256 должен быть 64 hex-символа")
    return {
        "version": version,
        "url": url,
        "sha256": sha,
        "notes": str(data.get("notes") or ""),
        "date": str(data.get("date") or ""),
        "size": int(data.get("size") or 0),
    }


def _fetch_manifest(url: str) -> dict:
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme in ("", "file"):
        target = Path(urllib.request.url2pathname(parsed.path if parsed.scheme else url))
        raw = target.read_text(encoding="utf-8")
    else:
        req = urllib.request.Request(url, headers={"User-Agent": "InfinityOS-Hermes-Updater"})
        with urllib.request.urlopen(req, timeout=20) as resp:
            raw = resp.read(1024 * 1024).decode("utf-8", "replace")
    return _safe_manifest(json.loads(raw))


def _local_bundles():
    rows = []
    if UPDATES.is_dir():
        for item in sorted(UPDATES.glob("hermes-*.tar.gz"), reverse=True):
            rows.append({
                "version": item.name[len("hermes-"):-len(".tar.gz")],
                "url": str(item),
                "sha256": _sha256_file(item),
                "notes": "локальный архив",
                "date": time.strftime("%Y-%m-%d %H:%M", time.localtime(item.stat().st_mtime)),
                "size": item.stat().st_size,
            })
    return rows


def check(url: str = "") -> dict:
    """Проверяет манифест или локальные архивы в ~/.local/share/.../updates."""
    manifest = None
    error = ""
    source = url or os.environ.get("INFINITY_HERMES_UPDATE_URL") or ""
    if not source:
        system_manifest = Path("/usr/share/infinityos/hermes/update.json")
        if system_manifest.is_file():
            source = str(system_manifest)
    if source:
        try:
            manifest = _fetch_manifest(source)
        except Exception as exc:
            error = "не удалось прочитать манифест: %s" % exc
    else:
        local = _local_bundles()
        if local:
            manifest = _safe_manifest(local[0])
    current = status()["current"]
    state = _read_json(STATE, {}) or {}
    state["last_check"] = {
        "at": _now(),
        "source": source,
        "manifest": manifest,
        "error": error,
    }
    _write_json(STATE, state)
    available = bool(manifest and manifest.get("version") != current)
    return {
        "ok": True,
        "current": current,
        "available": available,
        "latest": (manifest or {}).get("version") or current,
        "manifest": manifest,
        "error": error,
        "local": _local_bundles(),
    }


def _sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _download(url: str, dest: Path, expected_sha: str) -> None:
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme in ("", "file"):
        source = Path(urllib.request.url2pathname(parsed.path if parsed.scheme else url))
        shutil.copyfile(source, dest)
    else:
        req = urllib.request.Request(url, headers={"User-Agent": "InfinityOS-Hermes-Updater"})
        with urllib.request.urlopen(req, timeout=60) as resp, open(dest, "wb") as out:
            total = 0
            while True:
                chunk = resp.read(1024 * 1024)
                if not chunk:
                    break
                total += len(chunk)
                if total > 2 * 1024 * 1024 * 1024:
                    raise ValueError("архив больше 2 ГБ")
                out.write(chunk)
    actual = _sha256_file(dest)
    if actual.lower() != expected_sha.lower():
        raise ValueError("SHA256 не совпал: %s" % actual)


def _extract(archive: Path, dest: Path) -> Path:
    dest.mkdir(parents=True, exist_ok=True)
    with tarfile.open(archive, "r:*") as tf:
        members = tf.getmembers()
        if len(members) > 200000:
            raise ValueError("слишком много файлов в архиве")
        for member in members:
            name = member.name.replace("\\", "/")
            parts = Path(name).parts
            if name.startswith("/") or ".." in parts:
                raise ValueError("небезопасный путь в архиве: %s" % name)
            if not (member.isfile() or member.isdir() or member.issym()):
                raise ValueError("неподдерживаемый тип файла: %s" % name)
        try:
            tf.extractall(dest, filter="data")
        except TypeError:
            tf.extractall(dest)
    candidates = [dest]
    candidates += [p for p in dest.iterdir() if p.is_dir()]
    for candidate in candidates:
        if (candidate / "integration" / "webui.py").is_file() and (candidate / "requirements-module.lock").is_file():
            return candidate
    raise ValueError("в архиве нет integration/webui.py и requirements-module.lock")


def _build_venv(root: Path) -> None:
    venv = root / "venv"
    python = venv / "bin" / "python"
    if python.is_file():
        return
    lock = root / "requirements-module.lock"
    if not lock.is_file():
        raise ValueError("нет requirements-module.lock")
    uv = shutil.which("uv")
    env = dict(os.environ)
    env.setdefault("UV_CACHE_DIR", str(DATA / "uv-cache"))
    if uv:
        subprocess.run([uv, "venv", "--python", str(SYSTEM_PYTHON), str(venv)],
                       check=True, timeout=300, env=env,
                       stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        subprocess.run([uv, "pip", "install", "--python", str(python),
                        "--require-hashes", "-r", str(lock)],
                       check=True, timeout=1800, env=env,
                       stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    else:
        subprocess.run([str(SYSTEM_PYTHON), "-m", "venv", str(venv)],
                       check=True, timeout=300, env=env,
                       stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        subprocess.run([str(python), "-m", "pip", "install",
                        "--require-hashes", "-r", str(lock)],
                       check=True, timeout=1800, env=env,
                       stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    if not python.is_file():
        raise ValueError("venv не создан")


def _verify_imports(root: Path) -> None:
    python = _venv_python(root)
    if not python.is_file():
        raise ValueError("в релизе нет venv")
    env = dict(os.environ)
    env["PYTHONPATH"] = os.pathsep.join([str(root), str(root / "backend")])
    script = (
        "import integration.webui, hermes_cli.main\n"
        "print('HERMES_IMPORTS_OK')\n"
    )
    proc = subprocess.run([str(python), "-c", script], cwd=str(root), env=env,
                          timeout=120, stdout=subprocess.PIPE,
                          stderr=subprocess.STDOUT)
    if proc.returncode != 0:
        output = proc.stdout.decode("utf-8", "replace")[-4000:]
        raise ValueError("проверка импортов не прошла:\n%s" % output)


def _switch(target: Path | None) -> None:
    DATA.mkdir(parents=True, exist_ok=True)
    if target is None:
        try:
            CURRENT.unlink()
        except FileNotFoundError:
            pass
        return
    tmp = DATA / (".current-%d" % os.getpid())
    try:
        tmp.unlink()
    except FileNotFoundError:
        pass
    os.symlink(str(target), str(tmp), target_is_directory=True)
    os.replace(tmp, CURRENT)


def _restart_hermes() -> tuple[bool, str]:
    from . import agent
    agent.reload_hermes_paths()
    try:
        agent.stop_hermes()
    except Exception:
        pass
    result = agent.start_hermes()
    if not result.get("ok"):
        return False, str(result.get("error") or "Hermes не запустился")
    deadline = time.time() + 45
    while time.time() < deadline:
        try:
            if agent.hermes_status().get("running"):
                return True, ""
        except Exception:
            pass
        time.sleep(1.0)
    return False, "Hermes не ответил на health-check за 45 секунд"


def _backup_profile(previous: Path, version: str) -> Path:
    BACKUPS.mkdir(parents=True, exist_ok=True)
    name = time.strftime("%Y%m%d-%H%M%S") + "-pre-" + "".join(
        c if c.isalnum() or c in "._-" else "_" for c in version)
    dest = BACKUPS / name
    dest.mkdir(parents=True, exist_ok=True)
    for filename in ("config.yaml", ".env"):
        source = PROFILE / filename
        if source.is_file():
            shutil.copy2(source, dest / filename)
    _write_json(dest / "meta.json", {
        "date": time.strftime("%Y-%m-%d %H:%M:%S"),
        "from": str(previous),
        "to": version,
        "profile": str(PROFILE),
    })
    return dest


def _install(manifest: dict) -> dict:
    global _BUSY
    version = manifest["version"]
    slug = "".join(c if c.isalnum() or c in "._-" else "_" for c in version)
    if not slug:
        raise ValueError("некорректная версия")
    RELEASES.mkdir(parents=True, exist_ok=True)
    dest = RELEASES / slug
    previous = current_target()
    had_current = CURRENT.is_symlink() or CURRENT.exists()

    staging = Path(tempfile.mkdtemp(prefix="hermes-update-", dir=str(DATA)))
    archive = staging / "bundle.tar.gz"
    try:
        _download(manifest["url"], archive, manifest["sha256"])
        extracted = _extract(archive, staging / "unpack")
        _build_venv(extracted)
        _verify_imports(extracted)
        backup = _backup_profile(previous, version)
        if dest.exists():
            shutil.rmtree(dest)
        shutil.move(str(extracted), str(dest))
        _switch(dest)
        ok, error = _restart_hermes()
        if not ok:
            _switch(previous if had_current else None)
            _restart_hermes()
            return {"ok": False, "error": "обновление отменено: %s" % error,
                    "rolled_back": True, "backup": str(backup)}
        state = _read_json(STATE, {}) or {}
        state["previous"] = str(previous)
        state["installed"] = version
        state["installed_at"] = _now()
        _write_json(STATE, state)
        _prune_releases(keep=4)
        return {"ok": True, "updated": True, "version": version,
                "path": str(dest), "backup": str(backup),
                "restarted": True, "status": status()}
    finally:
        shutil.rmtree(staging, ignore_errors=True)


def _prune_releases(keep: int = 4) -> None:
    rows = [Path(row["path"]) for row in _release_rows() if not row["active"]]
    rows.sort(key=lambda p: p.stat().st_mtime, reverse=True)
    for old in rows[keep:]:
        shutil.rmtree(old, ignore_errors=True)


def apply(payload: dict | None = None) -> dict:
    global _BUSY
    payload = payload or {}
    with LOCK:
        if _BUSY:
            return {"ok": False, "error": "обновление уже выполняется"}
        _BUSY = True
        try:
            manifest = payload.get("manifest")
            if isinstance(manifest, str):
                manifest = _fetch_manifest(manifest)
            if not isinstance(manifest, dict):
                state = _read_json(STATE, {}) or {}
                manifest = (state.get("last_check") or {}).get("manifest")
            if not isinstance(manifest, dict):
                return {"ok": False, "error": "сначала проверьте обновление"}
            manifest = _safe_manifest(manifest)
            return _install(manifest)
        except Exception as exc:
            return {"ok": False, "error": str(exc)}
        finally:
            _BUSY = False


def rollback(payload: dict | None = None) -> dict:
    global _BUSY
    payload = payload or {}
    with LOCK:
        if _BUSY:
            return {"ok": False, "error": "обновление уже выполняется"}
        _BUSY = True
        try:
            state = _read_json(STATE, {}) or {}
            wanted = str(payload.get("version") or "").strip()
            target = None
            if wanted:
                slug = "".join(c if c.isalnum() or c in "._-" else "_" for c in wanted)
                candidate = RELEASES / slug
                if (candidate / "integration").is_dir():
                    target = candidate
            if target is None:
                previous = str(state.get("previous") or "")
                if previous and Path(previous).is_dir():
                    target = Path(previous)
            if target is None:
                rows = [row for row in _release_rows() if not row["active"]]
                if rows:
                    target = Path(rows[0]["path"])
            if target is None:
                _switch(None)
            else:
                _switch(target)
            ok, error = _restart_hermes()
            if not ok:
                return {"ok": False, "error": "откат выполнен, но Hermes не запустился: %s" % error,
                        "status": status()}
            _write_json(STATE, {**state, "previous": "", "rolled_back_at": _now()})
            return {"ok": True, "rolled_back": True, "status": status()}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}
        finally:
            _BUSY = False
