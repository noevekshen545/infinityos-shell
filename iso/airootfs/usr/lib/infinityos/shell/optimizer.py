"""Optimization Center backend for InfinityOS.

The heavy lifting is delegated to small, focused command line tools:
  * BleachBit CLI  — application and system cleaners
  * gdu            — parallel disk usage analysis (JSON export)
  * fclones        — duplicate file finder with JSON reports
  * paccache       — pacman package cache pruning
  * ananicy-cpp    — automatic process priority rules
  * systemd-oomd   — PSI-based freeze protection
  * zram-generator — compressed swap in RAM
  * gamemode       — game launch optimisation
  * power-profiles-daemon — CPU/power profiles

Root-only operations go through the narrow ``infinityos-optimizer`` helper.
"""
from __future__ import annotations

import base64
import json
import os
import re
import subprocess
import threading
import time

from . import core

HELPER = "/usr/local/bin/infinityos-optimizer"
LOG_FILE = core.DATA_DIR / "optimizer.log"
ROOT_CLEANERS = {
    "system.tmp",
    "system.logs",
    "system.rotated_logs",
    "system.free_disk_space",
    "pacman.autoclean",
}
ROOT_CLEANER_PREFIXES = ("apt.", "dnf.", "yum.")
JOB_LOCK = threading.Lock()
JOB = {
    "active": False, "action": "", "phase": "", "percent": 0,
    "started": 0.0, "finished": 0.0, "result": None, "error": "",
}


def _job_set(**fields):
    with JOB_LOCK:
        JOB.update(fields)
        return dict(JOB)


def job_status():
    with JOB_LOCK:
        return dict(JOB)


def _job_busy():
    with JOB_LOCK:
        return bool(JOB["active"])


def _log(line):
    try:
        LOG_FILE.parent.mkdir(parents=True, exist_ok=True)
        stamp = time.strftime("%Y-%m-%d %H:%M:%S")
        with open(LOG_FILE, "a", encoding="utf-8") as handle:
            handle.write("[%s] %s\n" % (stamp, line))
    except OSError:
        pass


def _run(args, timeout=60):
    try:
        proc = subprocess.run(
            list(args), capture_output=True, timeout=max(3, int(timeout)),
            text=True, errors="replace",
        )
    except (OSError, subprocess.SubprocessError) as exc:
        return {"ok": False, "error": str(exc), "output": ""}
    output = ((proc.stdout or "") + "\n" + (proc.stderr or "")).strip()
    if proc.returncode != 0:
        return {"ok": False, "error": output or ("exit %d" % proc.returncode),
                "output": output}
    return {"ok": True, "output": output, "stdout": proc.stdout or ""}


def _last_json(output):
    for line in reversed((output or "").splitlines()):
        line = line.strip()
        if not line.startswith("{"):
            continue
        try:
            data = json.loads(line)
        except ValueError:
            continue
        if isinstance(data, dict):
            return data
    return None


def _helper(args, timeout=120, root=True, allow_pkexec=False):
    if not os.path.isfile(HELPER):
        return {"ok": False, "error": "Компонент оптимизации не установлен"}
    command = ([HELPER] if not root else ["sudo", "-n", HELPER]) + list(args)
    try:
        proc = subprocess.run(
            command, capture_output=True, timeout=max(5, int(timeout)),
            text=True, errors="replace",
        )
    except (OSError, subprocess.SubprocessError) as exc:
        error = str(exc)
        output = ""
    else:
        output = ((proc.stdout or "") + "\n" + (proc.stderr or "")).strip()
        data = _last_json(output)
        if data is not None:
            return data
        error = output or ("helper exited %d" % proc.returncode)
    if root and allow_pkexec:
        try:
            proc = subprocess.run(
                ["pkexec", HELPER] + list(args), capture_output=True,
                timeout=max(10, int(timeout)), text=True, errors="replace",
            )
        except (OSError, subprocess.SubprocessError) as exc:
            return {"ok": False, "error": str(exc), "needs_root": True}
        output = ((proc.stdout or "") + "\n" + (proc.stderr or "")).strip()
        data = _last_json(output)
        if data is not None:
            return data
        error = output or error
    return {"ok": False, "error": error or "helper не ответил", "needs_root": True}


def _bleachbit_direct(mode, names, timeout=180):
    exe = "bleachbit"
    flag = "--preview" if mode == "preview" else "--clean"
    return _run([exe, flag] + list(names), timeout=timeout)


def _parse_reclaimed(output):
    match = re.search(r"Disk space (?:to be )?recovered:\s*([0-9.,]+)\s*([KMGT]?B)", output or "", re.I)
    if not match:
        return 0
    try:
        value = float(match.group(1).replace(",", "."))
    except ValueError:
        return 0
    scale = {"B": 1, "KB": 1024, "MB": 1024 ** 2, "GB": 1024 ** 3, "TB": 1024 ** 4}
    return int(value * scale.get(match.group(2).upper(), 1))


def _cleaner_labels():
    return {
        "system.cache": "Системный кэш",
        "system.tmp": "Временные файлы",
        "system.logs": "Системные журналы",
        "system.trash": "Корзина",
        "system.recent_documents": "Недавние документы",
        "system.rotated_logs": "Ротированные журналы",
        "system.desktop_entry": "Кэш меню приложений",
        "system.thumbnail_cache": "Кэш миниатюр",
        "bash.history": "История bash",
        "bash.tmp": "Временные файлы bash",
        "thumbnails.cache": "Кэш миниатюр",
        "firefox.cache": "Кэш Firefox",
        "firefox.cookies": "Cookies Firefox",
        "chromium.cache": "Кэш Chromium",
        "chromium.cookies": "Cookies Chromium",
        "google_chrome.cache": "Кэш Chrome",
        "brave.cache": "Кэш Brave",
        "zen.cache": "Кэш Zen",
        "vscode.cache": "Кэш VS Code",
        "pacman.autoclean": "Кэш pacman",
    }


def _parse_cleaners(output):
    labels = _cleaner_labels()
    items = []
    for line in (output or "").splitlines():
        line = line.strip()
        if not line or line.startswith(("#", "Disk ", "Files ")):
            continue
        name = line.split()[0]
        if not re.match(r"^[A-Za-z0-9_][A-Za-z0-9_.-]{0,120}$", name) or "." not in name:
            continue
        if name.startswith("system."):
            category = "system"
        elif name.startswith(("apt.", "pacman.", "dnf.", "yum.")):
            category = "packages"
        elif name.startswith(("firefox.", "chromium.", "google_chrome.", "brave.",
                              "vivaldi.", "opera.", "librewolf.", "zen.", "floorp.")):
            category = "browsers"
        else:
            category = "apps"
        items.append({
            "name": name,
            "label": labels.get(name, name),
            "category": category,
            "system": name.startswith("system."),
        })
    # Deduplicate while preserving order.
    seen = set()
    result = []
    for item in items:
        if item["name"] in seen:
            continue
        seen.add(item["name"])
        result.append(item)
    result.sort(key=lambda item: (item["category"], item["name"]))
    return result


def cleaners():
    data = _helper(["cleaners"], timeout=90, root=False)
    if not data.get("ok"):
        data = _helper(["cleaners"], timeout=90, root=True)
    if data.get("ok"):
        return {"ok": True, "cleaners": data.get("cleaners") or [],
                "count": data.get("count") or 0}
    direct = _run(["bleachbit", "--list-cleaners"], timeout=90)
    if direct.get("ok"):
        items = _parse_cleaners(direct.get("stdout") or "")
        return {"ok": True, "cleaners": items, "count": len(items)}
    return {"ok": False, "error": data.get("error") or direct.get("error") or "BleachBit недоступен",
            "cleaners": [], "count": 0}


def _split_cleaners(names):
    user, system = [], []
    for name in names or []:
        name = str(name or "").strip()
        if not name:
            continue
        # BleachBit also names user-scoped cleaners "system.*" (trash, recent
        # documents, thumbnails).  Only true system-wide paths may run as root,
        # otherwise the cleaner would touch root's home instead of the user's.
        if name in ROOT_CLEANERS or name.startswith(ROOT_CLEANER_PREFIXES):
            system.append(name)
        else:
            user.append(name)
    return user, system


def _cleaner_result(mode, names, direct_timeout=180, helper_timeout=1800):
    user, system = _split_cleaners(names)
    if not user and not system:
        return {"ok": False, "error": "выберите хотя бы один очиститель"}
    output = []
    reclaimed = 0
    if user:
        result = _bleachbit_direct(mode, user, timeout=direct_timeout)
        if not result.get("ok"):
            return {"ok": False, "error": result.get("error") or "BleachBit завершился с ошибкой",
                    "output": result.get("output") or ""}
        output.append(result.get("output") or "")
        reclaimed += _parse_reclaimed(result.get("output") or "")
    if system:
        result = _helper(["bleachbit", mode, *system], timeout=helper_timeout,
                         root=True, allow_pkexec=False)
        if not result.get("ok"):
            return {"ok": False, "error": result.get("error") or "BleachBit завершился с ошибкой",
                    "output": result.get("output") or ""}
        output.append(result.get("output") or "")
        reclaimed += int(result.get("reclaimed") or 0)
    return {"ok": True, "mode": mode, "cleaners": list(user) + list(system),
            "output": "\n".join(part for part in output if part).strip(),
            "reclaimed": reclaimed}


def preview(names):
    return _cleaner_result("preview", names, direct_timeout=180, helper_timeout=180)


def cache_status():
    data = _helper(["paccache", "dry"], timeout=180, root=True)
    if data.get("ok"):
        return data
    direct = _run(["paccache", "-d"], timeout=180)
    if direct.get("ok"):
        return {"ok": True, "mode": "dry", "output": direct.get("output") or "",
                "empty": "no candidate packages" in (direct.get("output") or "").lower()}
    return {"ok": False, "error": data.get("error") or direct.get("error") or "paccache недоступен"}


def zram_apply(size_mb, algorithm="zstd"):
    return _helper(["zram", str(size_mb), str(algorithm)], timeout=90,
                   root=True, allow_pkexec=False)


def service_action(unit, action):
    return _helper(["service", str(unit), str(action)], timeout=60,
                   root=True, allow_pkexec=False)


def preset_services(mode, preset=None):
    """Toggle the optional weak-preset services behind the fixed helper list.

    The selected shell preset is remembered even when the optional helper is
    unavailable, so the GameMode backend can enforce the weak-PC guard.
    """
    result = {"ok": True, "skipped": True}
    if mode in ("weak", "full"):
        result = _helper(["preset", str(mode)], timeout=120,
                         root=True, allow_pkexec=False)
    if preset in ("weak", "balanced", "powerful", "extreme"):
        try:
            from . import gamemode
            gamemode.remember_preset(str(preset))
        except Exception:  # noqa: BLE001 - the preset must not fail on this
            pass
    return result


def fstrim_now():
    """Run a one-shot TRIM on all mounted SSD filesystems."""
    command = ["fstrim", "-av"]
    if os.geteuid() != 0:
        command = ["pkexec", *command]
    return _run(command, timeout=300)


def sysctl_profile(profile):
    return _helper(["sysctl", str(profile)], timeout=60, root=True, allow_pkexec=False)


def power_profile(profile):
    return _helper(["ppd", str(profile)], timeout=30, root=True, allow_pkexec=False)


def _power_profiles():
    result = _run(["powerprofilesctl", "list"], timeout=8)
    profiles = []
    if result.get("ok"):
        for line in (result.get("output") or "").splitlines():
            match = re.match(r"^\s*\*?\s*(balanced|performance|power-saver)\s*:", line)
            if match and match.group(1) not in profiles:
                profiles.append(match.group(1))
    current = ""
    got = _run(["powerprofilesctl", "get"], timeout=5)
    if got.get("ok"):
        current = (got.get("stdout") or "").strip()
    return profiles, current


def _recommendations(status):
    recommendations = []
    zram = status.get("zram") or {}
    services = status.get("services") or {}
    cache = status.get("cache") or {}
    disk = status.get("disk") or {}
    if not zram.get("active"):
        recommendations.append({
            "id": "zram", "tone": "bad",
            "title": "Включить zram",
            "detail": "Сжатый swap в RAM уменьшает давление на диск и помогает при нехватке памяти.",
            "action": "zram",
        })
    ananicy = services.get("ananicy-cpp.service") or {}
    oomd = services.get("systemd-oomd.service") or {}
    if not (ananicy.get("active") and ananicy.get("enabled")):
        recommendations.append({
            "id": "ananicy", "tone": "warn",
            "title": "Включить приоритеты процессов",
            "detail": "ananicy-cpp автоматически понижает приоритет фоновых задач и оставляет отзывчивым браузер и чаты.",
            "action": "ananicy",
        })
    if not (oomd.get("active") and oomd.get("enabled")):
        recommendations.append({
            "id": "oomd", "tone": "warn",
            "title": "Включить защиту от фризов",
            "detail": "systemd-oomd реагирует на PSI-давление памяти и завершает зависшие cgroups.",
            "action": "oomd",
        })
    if int(cache.get("bytes") or 0) > 512 * 1024 * 1024:
        recommendations.append({
            "id": "cache", "tone": "warn",
            "title": "Очистить кэш пакетов",
            "detail": f"В /var/cache/pacman/pkg накопилось {_size(cache.get('bytes'))}.",
            "action": "cache",
        })
    if not status.get("profile"):
        recommendations.append({
            "id": "profile", "tone": "info",
            "title": "Выбрать профиль ядра",
            "detail": "Профиль настраивает swappiness, кэш, inotify и сетевые лимиты под сценарий работы.",
            "action": "profile",
        })
    total = int(disk.get("total") or 0)
    free = int(disk.get("free") or 0)
    if total > 0 and free / total < 0.10:
        recommendations.append({
            "id": "disk", "tone": "bad",
            "title": "Мало свободного места",
            "detail": f"Свободно {_size(free)} из {_size(total)}. Запустите анализ диска и очистку.",
            "action": "disk",
        })
    return recommendations


def _size(value):
    try:
        number = float(value or 0)
    except (TypeError, ValueError):
        number = 0
    units = ["Б", "КБ", "МБ", "ГБ", "ТБ"]
    index = 0
    while number >= 1024 and index < len(units) - 1:
        number /= 1024
        index += 1
    return f"{number:.0f} {units[index]}" if number >= 100 else f"{number:.1f} {units[index]}"


def _score(status):
    score = 100
    recommendations = status.get("recommendations") or []
    for item in recommendations:
        if item.get("id") in ("zram", "disk"):
            score -= 15
        elif item.get("id") in ("ananicy", "oomd", "cache"):
            score -= 8
        elif item.get("id") == "profile":
            score -= 4
    return max(0, min(100, score))


def status():
    data = _helper(["status"], timeout=45, root=False)
    if not data.get("ok"):
        data = _helper(["status"], timeout=45, root=True)
    if not data.get("ok"):
        return {"ok": False, "error": data.get("error") or "Optimization helper недоступен"}
    profiles, current = _power_profiles()
    data["power"] = {"profiles": profiles, "profile": current}
    data["recommendations"] = _recommendations(data)
    data["score"] = _score(data)
    data["backend"] = {
        "bleachbit": (data.get("versions") or {}).get("bleachbit", ""),
        "gdu": (data.get("versions") or {}).get("gdu", ""),
        "fclones": (data.get("versions") or {}).get("fclones", ""),
        "paccache": bool(shutil_which("paccache")),
        "ananicy": bool(shutil_which("ananicy-cpp")),
        "zram": bool(shutil_which("zramctl")),
    }
    return data


def shutil_which(name):
    try:
        from shutil import which
        return which(name)
    except Exception:  # noqa: BLE001
        return None


def log_tail(limit=120):
    data = _helper(["log", str(limit)], timeout=15, root=False)
    if not data.get("ok"):
        data = _helper(["log", str(limit)], timeout=15, root=True)
    if data.get("ok"):
        return {"ok": True, "lines": data.get("lines") or []}
    return {"ok": True, "lines": []}


def _start_job(action, title, fn):
    with JOB_LOCK:
        if JOB["active"]:
            return {"ok": False, "error": "Операция уже выполняется"}
        JOB.update(active=True, action=action, phase=title, percent=3,
                   started=time.time(), finished=0.0, result=None, error="")
    _log("Задача: " + title)

    def runner():
        try:
            _job_set(phase=title, percent=10)
            result = fn()
            if result and result.get("ok"):
                _job_set(phase="Готово", percent=100, result=result)
            else:
                _job_set(error=(result or {}).get("error") or "Операция не выполнена",
                         result=result)
        except Exception as exc:  # noqa: BLE001
            _job_set(error=str(exc), result={"ok": False, "error": str(exc)})
        finally:
            _job_set(active=False, finished=time.time())

    threading.Thread(target=runner, daemon=True).start()
    return {"ok": True, "job": job_status()}


def start_clean(names):
    return _start_job("clean", "Очистка BleachBit",
                      lambda: _cleaner_result("clean", names, direct_timeout=1800,
                                              helper_timeout=1800))


def start_cache_clean(keep="3"):
    def run_clean():
        data = _helper(["paccache", "clean", str(keep)], timeout=900,
                       root=True, allow_pkexec=False)
        return data
    return _start_job("cache", "Очистка кэша пакетов", run_clean)


def start_disk_scan(path):
    def run_scan():
        return _helper(["gdu", str(path)], timeout=600, root=True, allow_pkexec=False)
    return _start_job("disk", "Анализ диска", run_scan)


def start_duplicates_scan(payload):
    encoded = base64.b64encode(json.dumps(payload, ensure_ascii=False).encode("utf-8")).decode("ascii")

    def run_scan():
        return _helper(["fclones", "scan", encoded], timeout=1800,
                       root=True, allow_pkexec=False)
    return _start_job("duplicates", "Поиск дубликатов", run_scan)


def start_duplicates_remove(report_id, priority="newest"):
    def run_remove():
        return _helper(["fclones", "remove", str(report_id), str(priority)],
                       timeout=1800, root=True, allow_pkexec=False)
    return _start_job("duplicates-remove", "Удаление дубликатов", run_remove)
