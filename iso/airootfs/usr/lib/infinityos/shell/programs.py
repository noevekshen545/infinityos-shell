"""Programs settings backend.

Lists optional preinstalled applications and packages, protects system
components, and removes selected items through the real package manager or the
App Store backend.  Only allowlisted package names can be removed.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import threading
import time
from pathlib import Path

from . import apps_store

JOB_LOCK = threading.Lock()
JOB = {
    "active": False, "phase": "", "percent": 0, "log": [],
    "started": 0.0, "finished": 0.0, "error": "",
    "removed": [], "failed": [],
}
LOG_PATH = Path(os.environ.get("INFINITY_DATA_DIR", os.path.expanduser("~/.local/share/infinityos"))) / "programs.log"

# Only packages listed here (or matching a safe app prefix) can be removed.
OPTIONAL_PACKAGES = {
    "blender": ("Blender", "Творчество"),
    "obs-studio": ("OBS Studio", "Творчество"),
    "godot": ("Godot Engine", "Разработка"),
    "zed": ("Zed", "Разработка"),
    "lemon-studio": ("Lemon Studio", "Творчество"),
    "mailcraft": ("MailCraft", "Офис"),
    "celluloid": ("Celluloid", "Медиа"),
    "audacious": ("Audacious", "Медиа"),
    "transmission-gtk": ("Transmission", "Медиа"),
    "portproton": ("PortProton", "Игры"),
    "mangohud": ("MangoHud", "Игры"),
    "gamescope": ("Gamescope", "Игры"),
    "zen-browser-bin": ("Zen Browser", "Интернет"),
    "gparted": ("GParted", "Инструменты"),
    "btop": ("btop", "Инструменты"),
    "fastfetch": ("fastfetch", "Инструменты"),
    "kiwix-tools": ("Kiwix", "Инструменты"),
    "blueman": ("Blueman", "Инструменты"),
    "nm-connection-editor": ("Network Editor", "Инструменты"),
    "mousepad": ("Mousepad", "Офис"),
    "eog": ("Image Viewer", "Медиа"),
    "zathura": ("Zathura", "Офис"),
    "zathura-pdf-poppler": ("Zathura PDF", "Офис"),
    "file-roller": ("Archive Manager", "Инструменты"),
    "qdrant-bin": ("Qdrant", "AI"),
    "llama.cpp-vulkan-bin": ("llama.cpp", "AI"),
}
SAFE_PREFIXES = ("infinityos-app-", "ai.storyteller.")
PROTECTED_IDS = set(apps_store.PROTECTED_IDS) | {
    "infinity-monitor", "infinity-photos", "infinity-torrent", "infinity-notes",
    "infinity-optimizer", "infinity-service", "infinity-istart", "infinity-iplay", "infinity-calendar",
    "infinity-docker", "infinity-media", "infinity-zim", "infinity-books",
    "infinity-htmlviewer",
}
CATEGORY_ORDER = ["Творчество", "Медиа", "Игры", "Разработка", "Офис", "Интернет", "AI", "Инструменты"]


def _log(message):
    try:
        LOG_PATH.parent.mkdir(parents=True, exist_ok=True)
        stamp = time.strftime("%Y-%m-%d %H:%M:%S")
        with open(LOG_PATH, "a", encoding="utf-8") as handle:
            handle.write("[%s] %s\n" % (stamp, message))
    except OSError:
        pass


def job_status():
    with JOB_LOCK:
        data = dict(JOB)
        data["log"] = list(JOB["log"])[-80:]
        return data


def _job_set(**fields):
    with JOB_LOCK:
        JOB.update(fields)
        return dict(JOB)


def _run(args, timeout=30):
    try:
        proc = subprocess.run(
            list(args), capture_output=True, timeout=timeout,
            text=True, errors="replace",
        )
    except (OSError, subprocess.SubprocessError) as exc:
        return 127, "", str(exc)
    return proc.returncode, proc.stdout or "", proc.stderr or ""


def _root_pacman(args, timeout=600):
    if os.geteuid() == 0:
        return _run(["pacman"] + list(args), timeout=timeout)
    pkexec = shutil.which("pkexec")
    if pkexec:
        return _run([pkexec, "pacman"] + list(args), timeout=timeout)
    return _run(["sudo", "-n", "pacman"] + list(args), timeout=timeout)


def _installed_names():
    code, out, _ = _run(["pacman", "-Qq"], timeout=20)
    if code != 0:
        return set()
    return {line.strip() for line in out.splitlines() if line.strip()}


def _parse_size(text):
    match = re.search(r"([\d.,]+)\s*(B|KiB|MiB|GiB|TiB)", text or "")
    if not match:
        return 0
    try:
        value = float(match.group(1).replace(",", "."))
    except ValueError:
        return 0
    scale = {"B": 1, "KiB": 1024, "MiB": 1024 ** 2,
             "GiB": 1024 ** 3, "TiB": 1024 ** 4}
    return int(value * scale.get(match.group(2), 1))


def _package_info(names):
    if not names:
        return {}
    code, out, _ = _run(["pacman", "-Qi"] + sorted(names), timeout=60)
    if code != 0 and not out:
        return {}
    result = {}
    for block in re.split(r"\n\s*\n", out):
        info = {}
        for line in block.splitlines():
            if ":" not in line:
                continue
            key, value = line.split(":", 1)
            info[key.strip()] = value.strip()
        name = info.get("Name")
        if name:
            result[name] = {
                "version": info.get("Version") or "",
                "size": _parse_size(info.get("Installed Size") or ""),
                "description": info.get("Description") or "",
            }
    return result


def _catalog_apps():
    result = []
    try:
        for app in apps_store.list_apps():
            app_id = str(app.get("id") or "")
            if not app_id or app_id in PROTECTED_IDS:
                continue
            if app.get("installed") is not True or app.get("hidden") is True:
                continue
            result.append({
                "id": "app:" + app_id,
                "kind": "app",
                "name": str(app.get("name") or app_id),
                "label": str(app.get("name") or app_id),
                "category": str(app.get("category_label") or app.get("category") or "Приложения"),
                "version": str(app.get("effective_version") or app.get("version") or ""),
                "description": str(app.get("description") or ""),
                "size": int(float(app.get("size_mb") or 0) * 1024 * 1024),
                "protected": False,
                "app_id": app_id,
                "app_kind": str(app.get("kind") or "web"),
            })
    except Exception:  # noqa: BLE001
        pass
    return result


def status():
    installed = _installed_names()
    names = []
    for name in OPTIONAL_PACKAGES:
        if name in installed:
            names.append(name)
    for name in installed:
        if name.startswith(SAFE_PREFIXES) and name not in names:
            names.append(name)
    info = _package_info(names)
    packages = []
    for name in sorted(names):
        label, category = OPTIONAL_PACKAGES.get(
            name, (name.replace("infinityos-app-", "").replace("ai.storyteller.", ""),
                   "Творчество" if name.startswith("ai.storyteller.") else "Приложения"))
        meta = info.get(name) or {}
        packages.append({
            "id": "pkg:" + name,
            "kind": "package",
            "name": name,
            "label": label,
            "category": category,
            "version": meta.get("version") or "",
            "description": meta.get("description") or "",
            "size": int(meta.get("size") or 0),
            "protected": False,
        })
    apps = _catalog_apps()
    items = packages + apps
    categories = {}
    for item in items:
        categories.setdefault(item["category"], []).append(item)
    grouped = [{"name": name, "items": categories[name]}
               for name in CATEGORY_ORDER if name in categories]
    for name in sorted(categories):
        if name not in CATEGORY_ORDER:
            grouped.append({"name": name, "items": categories[name]})
    total = sum(int(item["size"] or 0) for item in items)
    return {
        "ok": True,
        "packages": packages,
        "apps": apps,
        "groups": grouped,
        "installed": len(items),
        "reclaim": total,
        "job": job_status(),
        "protected": sorted(PROTECTED_IDS),
    }


def _remove_package(name):
    code, out, err = _root_pacman(["-Rns", "--noconfirm", name], timeout=900)
    output = ((out or "") + "\n" + (err or "")).strip()
    if code != 0:
        return {"ok": False, "name": name,
                "error": output[-800:] or ("exit %d" % code)}
    return {"ok": True, "name": name}


def _remove_app(app_id):
    if app_id in PROTECTED_IDS:
        return {"ok": False, "id": app_id, "error": "защищённое приложение"}
    result = apps_store.remove_app(app_id)
    if not result.get("ok"):
        return {"ok": False, "id": app_id, "error": result.get("error") or "не удалено"}
    return {"ok": True, "id": app_id}


def _job_runner(packages, apps):
    removed = []
    failed = []
    total = max(1, len(packages) + len(apps))
    done = 0
    try:
        for name in packages:
            _job_set(phase="Удаление " + name, percent=int(done * 100 / total))
            result = _remove_package(name)
            if result.get("ok"):
                removed.append(result)
                _log("удалён пакет " + name)
            else:
                failed.append(result)
                _log("ошибка пакета " + name + ": " + str(result.get("error")))
            done += 1
        for app_id in apps:
            _job_set(phase="Удаление приложения " + app_id,
                     percent=int(done * 100 / total))
            result = _remove_app(app_id)
            if result.get("ok"):
                removed.append(result)
                _log("удалено приложение " + app_id)
            else:
                failed.append(result)
                _log("ошибка приложения " + app_id + ": " + str(result.get("error")))
            done += 1
        _job_set(percent=100, phase="Готово", removed=removed, failed=failed,
                 error="" if not failed else "Некоторые элементы не удалены")
    except Exception as exc:  # noqa: BLE001
        _job_set(error=str(exc), phase="Ошибка", failed=failed, removed=removed)
    finally:
        _job_set(active=False, finished=time.time())


def start_remove(packages, apps):
    if JOB.get("active"):
        return {"ok": False, "error": "Удаление уже выполняется"}
    allowed = status()
    allowed_packages = {item["name"] for item in allowed.get("packages") or []}
    allowed_apps = {item["app_id"] for item in allowed.get("apps") or []}
    selected_packages = []
    for name in packages or []:
        name = str(name or "").strip()
        if name in allowed_packages and name not in selected_packages:
            selected_packages.append(name)
    selected_apps = []
    for app_id in apps or []:
        app_id = str(app_id or "").strip()
        if app_id in allowed_apps and app_id not in selected_apps:
            selected_apps.append(app_id)
    if not selected_packages and not selected_apps:
        return {"ok": False, "error": "не выбрано ни одного элемента"}
    _job_set(active=True, phase="Подготовка", percent=1, log=[],
             started=time.time(), finished=0.0, error="",
             removed=[], failed=[])
    threading.Thread(target=_job_runner, args=(selected_packages, selected_apps),
                     daemon=True).start()
    return {"ok": True, "job": job_status(),
            "packages": selected_packages, "apps": selected_apps}


def log_tail(limit=160):
    try:
        lines = LOG_PATH.read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        lines = []
    return {"ok": True, "lines": lines[-max(1, min(500, int(limit))):]}
