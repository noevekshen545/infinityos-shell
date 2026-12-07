"""Safe component updates for InfinityOS.

Three components have different shapes, so each has its own path:

* Hermes is unpacked into versioned directories under
  ``~/.local/share/infinityos/hermes/releases`` by ``hermes_update``.
* llama.cpp is installed as a versioned upstream Vulkan release under
  ``~/.local/share/infinityos/llama/releases``; wrappers in ``~/.local/bin``
  point at the ``current`` symlink.
* Domicile is a distribution package.  It is installed with ``pacman -U``
  after its download is checked against the GitHub asset digest.  The old
  package is kept in the pacman cache or copied to our update storage, and
  the user's settings are copied before the package manager runs.

Nothing here edits a user's configuration.  A failed update restores the
previous release/package and the configuration backup.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
import tarfile
import tempfile
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

from . import core

DATA_DIR = core.DATA_DIR / "updates"
BACKUPS_DIR = DATA_DIR / "backups"
STATE_FILE = DATA_DIR / "state.json"
LOG_FILE = DATA_DIR / "updates.log"
LLAMA_ROOT = core.DATA_DIR / "llama"
LLAMA_RELEASES = LLAMA_ROOT / "releases"
LLAMA_CURRENT = LLAMA_ROOT / "current"
LOCAL_BIN = Path.home() / ".local" / "bin"

GITHUB = "https://api.github.com/repos"
DOMICILE_REPO = GITHUB + "/cprussin/domicile"
DOMICILE_BUILDS_REPO = GITHUB + "/cprussin/domicile-builds"
LLAMA_REPO = GITHUB + "/ggml-org/llama.cpp"

_LOCK = threading.RLock()
_BUSY = False

CONFIG_SOURCES = [
    (Path.home() / ".config" / "infinityos", "infinityos"),
    (Path.home() / ".config" / "domicile", "domicile"),
    (Path.home() / ".config" / "hermes", "hermes"),
    (Path("/etc/infinityos"), "etc-infinityos"),
    (Path.home() / ".local" / "share" / "infinityos" / "hermes" / "profile", "hermes-profile"),
]


def _now() -> float:
    return time.time()


def _read_json(path: Path, default=None):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def _write_json(path: Path, value) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp, path)


def _state() -> dict:
    data = _read_json(STATE_FILE, {})
    return data if isinstance(data, dict) else {}


def _save_state(patch: dict) -> dict:
    data = _state()
    data.update(patch)
    _write_json(STATE_FILE, data)
    return data


def _log(line: str) -> None:
    try:
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        with open(LOG_FILE, "a", encoding="utf-8") as handle:
            handle.write("[%s] %s\n" % (time.strftime("%Y-%m-%d %H:%M:%S"), line))
    except OSError:
        pass


def log_tail(limit: int = 120) -> list[str]:
    try:
        return LOG_FILE.read_text(encoding="utf-8", errors="replace").splitlines()[-max(1, limit):]
    except OSError:
        return []


def _run(argv, timeout=60):
    try:
        proc = subprocess.run(argv, capture_output=True, text=True,
                              timeout=timeout, errors="replace")
        return proc.returncode, ((proc.stdout or "") + (proc.stderr or "")).strip()
    except (OSError, subprocess.SubprocessError) as exc:
        return 127, str(exc)


def _fetch_json(url: str, timeout: int = 25):
    last_error = None
    for attempt in range(3):
        request = urllib.request.Request(url, headers={
            "User-Agent": "InfinityOS-Updates",
            "Accept": "application/vnd.github+json",
        })
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                raw = response.read(8 * 1024 * 1024)
            return json.loads(raw.decode("utf-8", "replace"))
        except Exception as exc:  # noqa: BLE001 - retry every transport error
            last_error = exc
            if attempt < 2:
                time.sleep(1.0 + attempt)
    raise ValueError("не удалось получить %s: %s" % (url, last_error))


def _fetch_text(url: str, timeout: int = 25) -> str:
    last_error = None
    for attempt in range(3):
        request = urllib.request.Request(url, headers={
            "User-Agent": "InfinityOS-Updates",
        })
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                return response.read(4 * 1024 * 1024).decode("utf-8", "replace")
        except Exception as exc:  # noqa: BLE001 - retry every transport error
            last_error = exc
            if attempt < 2:
                time.sleep(1.0 + attempt)
    raise ValueError("не удалось получить %s: %s" % (url, last_error))


def _github_asset_sha(asset: dict) -> str:
    digest = str(asset.get("digest") or "")
    if digest.startswith("sha256:"):
        return digest.split(":", 1)[1].lower()
    return ""


def _safe_slug(value: str) -> str:
    slug = "".join(c if c.isalnum() or c in "._-" else "_" for c in str(value or ""))
    return slug.strip("._") or "unknown"


def _version_key(value: str) -> tuple:
    """Order the date versions the components use, then semver, then text."""
    text = str(value or "").strip()
    dated = re.search(r"(\d{4})(\d{2})(\d{2})\.(\d{2})(\d{2})(\d{2})", text)
    if dated is not None:
        return (1, tuple(int(part) for part in dated.groups()))
    numeric = re.match(r"(\d+(?:\.\d+)*)", text)
    if numeric is not None:
        return (0, tuple(int(part) for part in numeric.group(1).split(".")))
    return (2, text)


def _is_newer(latest: str, current: str) -> bool:
    if not latest:
        return False
    if not current:
        return True
    try:
        return _version_key(latest) > _version_key(current)
    except TypeError:
        return str(latest) != str(current)


def _sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _download(url: str, dest: Path, sha256: str, timeout: int = 1800) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    part = dest.with_suffix(dest.suffix + ".part")
    try:
        part.unlink()
    except OSError:
        pass
    code, text = _run([
        "curl", "-fL", "--retry", "8", "--retry-delay", "3",
        "--connect-timeout", "30", "-C", "-", "-o", str(part), url,
    ], timeout=timeout)
    if code != 0:
        raise ValueError("загрузка не удалась: %s" % (text[-400:] or "curl error"))
    digest = _sha256_file(part)
    if sha256 and digest.lower() != sha256.lower():
        try:
            part.unlink()
        except OSError:
            pass
        raise ValueError("SHA256 не совпал: ожидался %s, получен %s" % (sha256, digest))
    os.replace(part, dest)


def _pkg_version(name: str) -> str:
    code, text = _run(["pacman", "-Q", name], timeout=12)
    if code != 0:
        return ""
    parts = text.split()
    return parts[1] if len(parts) > 1 else ""


def _installed_domicile_version() -> str:
    version = _pkg_version("domicile")
    if version:
        return version
    code, text = _run(["domicile", "--version"], timeout=12)
    if code == 0:
        match = re.search(r"(\d{8}\.\d{6}|\d+\.\d+\.\d+)", text)
        if match:
            return match.group(1)
    return ""


def _llama_current_version() -> str:
    try:
        if LLAMA_CURRENT.is_symlink():
            return LLAMA_CURRENT.resolve().name
    except OSError:
        pass
    code, text = _run(["llama-server", "--version"], timeout=12)
    if code == 0:
        match = re.search(r"(b\d{4,})", text)
        if match:
            return match.group(1)
        match = re.search(r"version\s*[:=]?\s*(\S+)", text, re.I)
        if match:
            return match.group(1)
    return _pkg_version("llama.cpp-vulkan-bin")


def _llama_running() -> bool:
    try:
        from . import agent
        return bool(agent.server_status(force=True).get("running"))
    except Exception:
        return False


def _hermes_status() -> dict:
    try:
        from . import hermes_update
        return hermes_update.status()
    except Exception as exc:
        return {"ok": False, "error": str(exc), "current": "", "running": False,
                "backups": [], "releases": []}


def status() -> dict:
    state = _state()
    hermes = _hermes_status()
    hermes_check = state.get("hermes") or {}
    llama = state.get("llama") or {}
    domicile = state.get("domicile") or {}
    installed_domicile = _installed_domicile_version()
    installed_llama = _llama_current_version()
    return {
        "ok": True,
        "busy": _BUSY,
        "components": {
            "hermes": {
                "current": hermes.get("current") or "",
                "latest": hermes_check.get("latest") or "",
                "available": _is_newer(hermes_check.get("latest") or "",
                                       hermes.get("current") or ""),
                "running": bool(hermes.get("running")),
                "backups": hermes.get("backups") or [],
                "releases": hermes.get("releases") or [],
                "error": hermes_check.get("error") or hermes.get("error") or "",
                "manifest_url": hermes_check.get("source") or "",
            },
            "llama": {
                "current": installed_llama,
                "latest": llama.get("latest") or "",
                "available": _is_newer(llama.get("latest") or "",
                                       installed_llama),
                "running": _llama_running(),
                "releases": _llama_releases(),
                "error": llama.get("error") or "",
                "manifest": llama.get("manifest") or {},
            },
            "domicile": {
                "current": installed_domicile,
                "latest": domicile.get("latest") or "",
                "available": _is_newer(domicile.get("latest") or "",
                                       installed_domicile),
                "needs_logout": True,
                "previous": domicile.get("previous_package") or "",
                "error": domicile.get("error") or "",
                "manifest": domicile.get("manifest") or {},
            },
        },
        "backups": _backup_rows(),
        "log": log_tail(160),
    }


def _llama_releases() -> list[str]:
    result = []
    if LLAMA_RELEASES.is_dir():
        for item in sorted(LLAMA_RELEASES.iterdir(), reverse=True):
            if item.is_dir() and (item / "llama-server").is_file():
                result.append(item.name)
    return result[:12]


def _latest_llama() -> dict:
    releases = _fetch_json(LLAMA_REPO + "/releases?per_page=10")
    if not isinstance(releases, list):
        raise ValueError("GitHub вернул не список релизов llama.cpp")
    for release in releases:
        tag = str(release.get("tag_name") or "").strip()
        if not tag:
            continue
        for asset in release.get("assets") or []:
            name = str(asset.get("name") or "")
            if not name.endswith("bin-ubuntu-vulkan-x64.tar.gz"):
                continue
            url = str(asset.get("browser_download_url") or "")
            if not url:
                continue
            sha = _github_asset_sha(asset)
            if not sha:
                continue
            return {
                "version": tag,
                "name": name,
                "url": url,
                "sha256": sha,
                "size": int(asset.get("size") or 0),
                "notes": "llama.cpp upstream Vulkan build",
            }
    raise ValueError("в релизах llama.cpp нет Vulkan-сборки для Linux")


def _release_version(release: dict) -> str:
    """A date version from the release, as `0.YYYYMMDD.HHMMSS`."""
    stamp = str(release.get("updated_at") or release.get("published_at") or "")
    match = re.match(r"(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})", stamp)
    if match is None:
        return ""
    year, month, day, hour, minute, second = match.groups()
    return "0.%s%s%s.%s%s%s" % (year, month, day, hour, minute, second)


def _sums_sha(sums_url: str, name: str) -> str:
    text = _fetch_text(sums_url)
    for line in text.splitlines():
        parts = line.split()
        if len(parts) >= 2 and parts[-1].lstrip("*") == name:
            return parts[0].lower()
    return ""


def _latest_domicile_latest_tag() -> dict:
    """The rolling `packages-latest` package from cprussin/domicile-builds."""
    release = _fetch_json(DOMICILE_BUILDS_REPO + "/releases/tags/packages-latest")
    if not isinstance(release, dict):
        raise ValueError("GitHub вернул не релиз packages-latest")
    assets = [asset for asset in release.get("assets") or [] if isinstance(asset, dict)]
    package = next(
        (asset for asset in assets if str(asset.get("name") or "") == "domicile-x86_64.pkg.tar.zst"),
        None,
    )
    sums = next(
        (asset for asset in assets if str(asset.get("name") or "") == "SHA256SUMS"),
        None,
    )
    if package is None:
        raise ValueError("в packages-latest нет domicile-x86_64.pkg.tar.zst")
    name = str(package.get("name"))
    sha = _github_asset_sha(package)
    if not sha and sums is not None:
        sha = _sums_sha(str(sums.get("browser_download_url") or ""), name)
    if not sha:
        raise ValueError("у packages-latest нет SHA256 для Arch-пакета")
    version = _release_version(release)
    return {
        "version": version or str(package.get("updated_at") or ""),
        "name": name,
        "url": str(package.get("browser_download_url") or ""),
        "sha256": sha,
        "size": int(package.get("size") or 0),
        "notes": "официальный пакет Domicile (stable, packages-latest)",
    }


def _latest_domicile() -> dict:
    try:
        return _latest_domicile_latest_tag()
    except Exception as exc:  # noqa: BLE001 - fall back to the older dated releases
        _log("packages-latest недоступен, пробую старый канал: %s" % exc)
    releases = _fetch_json(DOMICILE_REPO + "/releases?per_page=30")
    if not isinstance(releases, list):
        raise ValueError("GitHub вернул не список релизов")
    for release in releases:
        tag = str(release.get("tag_name") or "")
        if not tag.startswith("packages-") or tag == "packages-latest":
            continue
        for asset in release.get("assets") or []:
            name = str(asset.get("name") or "")
            match = re.match(r"domicile-(\d+\.\d{8}\.\d{6})-\d+-x86_64\.pkg\.tar\.zst$", name)
            if not match:
                continue
            sha = _github_asset_sha(asset)
            if not sha:
                continue
            return {
                "version": match.group(1),
                "name": name,
                "url": str(asset.get("browser_download_url") or ""),
                "sha256": sha,
                "size": int(asset.get("size") or 0),
                "notes": "официальный пакет Domicile",
            }
    raise ValueError("не найден официальный пакет Domicile")


def _check_component(component: str, url: str = "") -> dict:
    state = _state()
    if component == "hermes":
        from . import hermes_update
        result = hermes_update.check(url)
        state["hermes"] = {
            "latest": result.get("latest") or "",
            "manifest": result.get("manifest"),
            "source": url or "",
            "error": result.get("error") or "",
            "checked": _now(),
        }
        _save_state(state)
        return result
    if component == "llama":
        manifest = _latest_llama()
        state["llama"] = {"latest": manifest["version"], "manifest": manifest,
                          "error": "", "checked": _now()}
        _save_state(state)
        return {"ok": True, "available": _is_newer(manifest["version"], _llama_current_version()),
                "latest": manifest["version"], "manifest": manifest}
    if component == "domicile":
        manifest = _latest_domicile()
        state["domicile"] = {"latest": manifest["version"], "manifest": manifest,
                             "error": "", "checked": _now()}
        _save_state(state)
        return {"ok": True,
                "available": _is_newer(manifest["version"], _installed_domicile_version()),
                "latest": manifest["version"], "manifest": manifest}
    return {"ok": False, "error": "неизвестный компонент"}


def check(component: str, url: str = "") -> dict:
    global _BUSY
    with _LOCK:
        if _BUSY:
            return {"ok": False, "error": "операция уже выполняется"}
        _BUSY = True
        try:
            _log("проверка обновлений: " + component)
            return _check_component(component, url)
        except Exception as exc:
            state = _state()
            key = component if component in ("hermes", "llama", "domicile") else ""
            if key:
                state[key] = {**(state.get(key) or {}), "error": str(exc), "checked": _now()}
                _save_state(state)
            _log("ошибка проверки %s: %s" % (component, exc))
            return {"ok": False, "error": str(exc)}
        finally:
            _BUSY = False


def _backup_configs(label: str) -> str:
    BACKUPS_DIR.mkdir(parents=True, exist_ok=True)
    name = time.strftime("%Y%m%d-%H%M%S") + "-" + _safe_slug(label)
    dest = BACKUPS_DIR / name
    dest.mkdir(parents=True, exist_ok=True)
    copied = []
    for source, leaf in CONFIG_SOURCES:
        if not source.exists():
            continue
        target = dest / leaf
        try:
            if leaf == "hermes-profile":
                target.mkdir(parents=True, exist_ok=True)
                for name in ("config.yaml", ".env"):
                    item = source / name
                    if item.is_file():
                        shutil.copy2(item, target / name)
            elif source.is_dir():
                shutil.copytree(source, target, symlinks=True,
                                ignore=shutil.ignore_patterns("releases", "backups", "*.pyc"))
            else:
                shutil.copy2(source, target)
            copied.append(str(source))
        except OSError as exc:
            _log("резервная копия %s: %s" % (source, exc))
    _write_json(dest / "meta.json", {
        "date": time.strftime("%Y-%m-%d %H:%M:%S"),
        "label": label,
        "sources": copied,
    })
    _log("резервная копия настроек: " + str(dest))
    return str(dest)


def _restore_configs(backup: str) -> None:
    root = Path(backup)
    if not root.is_dir():
        return
    for source, leaf in CONFIG_SOURCES:
        saved = root / leaf
        if not saved.exists():
            continue
        try:
            if leaf == "hermes-profile":
                source.mkdir(parents=True, exist_ok=True)
                for name in ("config.yaml", ".env"):
                    item = saved / name
                    if item.is_file():
                        shutil.copy2(item, source / name)
            elif saved.is_dir():
                source.mkdir(parents=True, exist_ok=True)
                shutil.copytree(saved, source, dirs_exist_ok=True, symlinks=True)
            else:
                source.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(saved, source)
        except OSError as exc:
            _log("восстановление %s: %s" % (source, exc))
    _log("настройки восстановлены из " + str(root))


def _backup_rows() -> list[dict]:
    rows = []
    if not BACKUPS_DIR.is_dir():
        return rows
    for item in sorted(BACKUPS_DIR.iterdir(), reverse=True):
        if not item.is_dir():
            continue
        meta = _read_json(item / "meta.json", {}) or {}
        rows.append({
            "id": item.name,
            "path": str(item),
            "date": meta.get("date") or "",
            "label": meta.get("label") or "",
        })
    return rows[:12]


def _package_file(name: str, version: str) -> Path | None:
    if not version:
        return None
    candidate = Path("/var/cache/pacman/pkg") / ("%s-%s-x86_64.pkg.tar.zst" % (name, version))
    return candidate if candidate.is_file() else None


def _copy_previous_package(name: str, version: str) -> str:
    source = _package_file(name, version)
    if source is None:
        return ""
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    dest = DATA_DIR / ("%s-%s-previous.pkg.tar.zst" % (name, _safe_slug(version)))
    try:
        shutil.copy2(source, dest)
        return str(dest)
    except OSError as exc:
        _log("не удалось сохранить старый пакет: %s" % exc)
        return ""


def _pkexec(argv, timeout=900):
    if os.geteuid() == 0:
        return _run(argv, timeout=timeout)
    return _run(["pkexec"] + argv, timeout=timeout)


def _remove_package_session() -> None:
    _pkexec(["rm", "-f", "/usr/share/wayland-sessions/domicile.desktop"], timeout=20)


def _backup_domicile_files(version: str) -> str:
    """Keep the installed compositor files even when pacman has no old package.

    A file archive is a last-resort rollback path: it restores a working
    compositor without depending on the package cache or a network download.
    """
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    dest = DATA_DIR / "domicile" / ("files-%s.tar.zst" % _safe_slug(version))
    dest.parent.mkdir(parents=True, exist_ok=True)
    script = (
        "tar --zstd -C / -cpf %s "
        "usr/bin/domicile usr/bin/domicile-* "
        "usr/libexec/domicile "
        "usr/lib/systemd/user/domicile-* "
        "usr/lib/sysusers.d/domicile.conf "
        "etc/pam.d/domicile "
        "etc/security/limits.d/10-domicile.conf "
        "usr/share/wayland-sessions/domicile.desktop 2>/dev/null || true"
    ) % shlex_quote(str(dest))
    _pkexec(["sh", "-c", script], timeout=900)
    return str(dest) if dest.is_file() else ""


def shlex_quote(value: str) -> str:
    return "'" + str(value).replace("'", "'\\''") + "'"


def _health_domicile() -> tuple[bool, str]:
    code, text = _run(["domicile", "--version"], timeout=20)
    if code != 0:
        return False, text or "domicile --version завершился с ошибкой"
    code, text = _run(["domicile", "check-config", "/etc/infinityos/domicile.json"], timeout=30)
    if code != 0:
        return False, text or "domicile check-config завершился с ошибкой"
    return True, text


def _apply_llama(manifest: dict) -> dict:
    if not isinstance(manifest, dict) or not manifest.get("url"):
        return {"ok": False, "error": "сначала проверьте обновления llama.cpp"}
    version = _safe_slug(manifest.get("version") or "")
    archive = DATA_DIR / "llama" / (version + ".tar.gz")
    _download(manifest["url"], archive, manifest.get("sha256") or "")
    staging = Path(tempfile.mkdtemp(prefix="llama-update-", dir=str(DATA_DIR)))
    try:
        with tarfile.open(archive, "r:gz") as bundle:
            bundle.extractall(staging, filter="data")
        root = None
        for candidate in staging.rglob("llama-server"):
            if candidate.is_file():
                root = candidate.parent
                break
        if root is None:
            raise ValueError("в архиве llama.cpp нет llama-server")
        LLAMA_RELEASES.mkdir(parents=True, exist_ok=True)
        dest = LLAMA_RELEASES / version
        if dest.exists():
            shutil.rmtree(dest)
        shutil.move(str(root), str(dest))
        previous = ""
        try:
            if LLAMA_CURRENT.is_symlink():
                previous = str(LLAMA_CURRENT.resolve())
        except OSError:
            previous = ""
        _write_wrappers()
        _switch_llama(dest)
        state = _state()
        state["llama_previous"] = previous
        state["llama"] = {**(state.get("llama") or {}), "latest": version,
                          "manifest": manifest, "error": "", "checked": _now()}
        _save_state(state)
        if _llama_running():
            from . import agent
            agent.stop_server()
            result = agent.start_server()
            if not result.get("ok"):
                if previous:
                    _switch_llama(Path(previous))
                agent.start_server()
                return {"ok": False, "error": "llama-server не прошёл health-check: %s"
                        % result.get("error", ""), "rolled_back": bool(previous)}
        _log("llama.cpp обновлён: " + version)
        return {"ok": True, "version": version, "path": str(dest),
                "previous": previous, "restarted": _llama_running()}
    finally:
        shutil.rmtree(staging, ignore_errors=True)


def _write_wrappers() -> None:
    LOCAL_BIN.mkdir(parents=True, exist_ok=True)
    for name in ("llama-server", "llama-cli"):
        target = LOCAL_BIN / name
        script = (
            "#!/bin/sh\n"
            'base="$HOME/.local/share/infinityos/llama/current"\n'
            'export LD_LIBRARY_PATH="$base${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"\n'
            'exec "$base/%s" "$@"\n' % name
        )
        target.write_text(script, encoding="utf-8")
        target.chmod(0o755)


def _switch_llama(target: Path) -> None:
    LLAMA_CURRENT.parent.mkdir(parents=True, exist_ok=True)
    try:
        if LLAMA_CURRENT.is_symlink() or LLAMA_CURRENT.exists():
            LLAMA_CURRENT.unlink()
    except OSError as exc:
        raise ValueError("не удалось переключить llama.cpp: %s" % exc)
    os.symlink(target, LLAMA_CURRENT)


def _rollback_llama() -> dict:
    state = _state()
    previous = str(state.get("llama_previous") or "")
    target = Path(previous) if previous else None
    if target is None or not (target / "llama-server").is_file():
        current = _llama_current_version()
        candidates = [item for item in _llama_releases() if item != current]
        if candidates:
            target = LLAMA_RELEASES / candidates[0]
    if target is None:
        # No versioned release existed before the first update: remove the
        # wrappers and let PATH find the distribution's /usr/bin/llama-server.
        for name in ("llama-server", "llama-cli"):
            try:
                (LOCAL_BIN / name).unlink()
            except OSError:
                pass
        try:
            if LLAMA_CURRENT.is_symlink() or LLAMA_CURRENT.exists():
                LLAMA_CURRENT.unlink()
        except OSError:
            pass
        _save_state({**state, "llama_previous": ""})
        if _llama_running():
            from . import agent
            agent.stop_server()
            agent.start_server()
        _log("llama.cpp откатан к системному пакету")
        return {"ok": True, "version": _pkg_version("llama.cpp-vulkan-bin") or "system",
                "path": "/usr/bin/llama-server"}
    if not (target / "llama-server").is_file():
        return {"ok": False, "error": "предыдущая версия llama.cpp повреждена"}
    _write_wrappers()
    _switch_llama(target)
    _save_state({**state, "llama_previous": ""})
    if _llama_running():
        from . import agent
        agent.stop_server()
        agent.start_server()
    _log("llama.cpp откатан: " + target.name)
    return {"ok": True, "version": target.name, "path": str(target)}


def _apply_domicile(manifest: dict) -> dict:
    if not isinstance(manifest, dict) or not manifest.get("url"):
        return {"ok": False, "error": "сначала проверьте обновления Domicile"}
    version = _safe_slug(manifest.get("version") or "")
    package = DATA_DIR / "domicile" / (version + ".pkg.tar.zst")
    _download(manifest["url"], package, manifest.get("sha256") or "")
    old_version = _installed_domicile_version()
    old_package = _copy_previous_package("domicile", old_version)
    files_backup = _backup_domicile_files(old_version)
    backup = _backup_configs("domicile")
    code, output = _pkexec(["pacman", "-U", "--noconfirm", str(package)], timeout=900)
    if code != 0:
        _restore_configs(backup)
        return {"ok": False, "error": "pacman -U не установил Domicile: %s"
                % (output[-800:] or "unknown error")}
    _remove_package_session()
    healthy, detail = _health_domicile()
    if not healthy:
        rollback = _rollback_domicile(old_package, backup, files_backup)
        return {"ok": False, "error": "Domicile не прошёл проверку: %s" % detail,
                "rolled_back": rollback.get("ok", False), "backup": backup}
    state = _state()
    state["domicile"] = {**(state.get("domicile") or {}), "latest": manifest["version"],
                        "manifest": manifest, "error": "", "checked": _now()}
    state["domicile_previous_package"] = old_package
    state["domicile_files_backup"] = files_backup
    state["domicile_backup"] = backup
    _save_state(state)
    _log("Domicile обновлён: " + manifest["version"])
    return {"ok": True, "version": manifest["version"], "previous": old_version,
            "previous_package": old_package, "backup": backup, "needs_logout": True}


def _rollback_domicile(package: str = "", backup: str = "", files: str = "") -> dict:
    state = _state()
    package = package or str(state.get("domicile_previous_package") or "")
    backup = backup or str(state.get("domicile_backup") or "")
    files = files or str(state.get("domicile_files_backup") or "")
    if package and Path(package).is_file():
        code, output = _pkexec(["pacman", "-U", "--noconfirm", package], timeout=900)
        if code != 0:
            return {"ok": False, "error": "откат Domicile не удался: %s"
                    % (output[-800:] or "unknown error")}
    elif files and Path(files).is_file():
        code, output = _pkexec(["tar", "--zstd", "-C", "/", "-xpf", files], timeout=900)
        if code != 0:
            return {"ok": False, "error": "не удалось восстановить файлы Domicile: %s"
                    % (output[-800:] or "unknown error")}
    else:
        return {"ok": False, "error": "нет сохранённой предыдущей версии Domicile"}
    _remove_package_session()
    if backup:
        _restore_configs(backup)
    _save_state({**state, "domicile_previous_package": "",
                 "domicile_files_backup": "", "domicile_backup": ""})
    _log("Domicile откатан")
    return {"ok": True, "rolled_back": True, "needs_logout": True}


def apply(component: str, url: str = "") -> dict:
    global _BUSY
    with _LOCK:
        if _BUSY:
            return {"ok": False, "error": "операция уже выполняется"}
        _BUSY = True
        try:
            state = _state()
            _log("обновление: " + component)
            if component == "hermes":
                from . import hermes_update
                payload = {"manifest": state.get("hermes", {}).get("manifest")}
                if url:
                    payload = {"manifest": url}
                result = hermes_update.apply(payload)
                if result.get("ok"):
                    state["hermes"] = {**(state.get("hermes") or {}),
                                       "latest": result.get("version") or "",
                                       "error": ""}
                    _save_state(state)
                return result
            if component == "llama":
                return _apply_llama(state.get("llama", {}).get("manifest") or {})
            if component == "domicile":
                return _apply_domicile(state.get("domicile", {}).get("manifest") or {})
            return {"ok": False, "error": "неизвестный компонент"}
        except Exception as exc:
            _log("ошибка обновления %s: %s" % (component, exc))
            return {"ok": False, "error": str(exc)}
        finally:
            _BUSY = False


def rollback(component: str) -> dict:
    global _BUSY
    with _LOCK:
        if _BUSY:
            return {"ok": False, "error": "операция уже выполняется"}
        _BUSY = True
        try:
            _log("откат: " + component)
            if component == "hermes":
                from . import hermes_update
                return hermes_update.rollback({})
            if component == "llama":
                return _rollback_llama()
            if component == "domicile":
                return _rollback_domicile()
            return {"ok": False, "error": "неизвестный компонент"}
        except Exception as exc:
            _log("ошибка отката %s: %s" % (component, exc))
            return {"ok": False, "error": str(exc)}
        finally:
            _BUSY = False
