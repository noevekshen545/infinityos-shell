"""InfinityOS security suite backend.

One module for the local security centre: antivirus jobs, application
sandboxing, file-integrity baselines, configuration audit, rule scanning and
mandatory-access profiles.  Everything runs as the desktop user; operations
that need root use the existing polkit/sudo helpers and report the error
instead of silently pretending to work.
"""
import hashlib
import json
import os
import re
import shlex
import shutil
import signal
import subprocess
import threading
import time
from pathlib import Path

from . import core, firewall

SEC_DIR = core.DATA_DIR / "security"
QUARANTINE_DIR = SEC_DIR / "quarantine"
BASELINE_FILE = SEC_DIR / "baseline.json"
INTEGRITY_REPORT = SEC_DIR / "integrity-report.json"
AUDIT_REPORT = SEC_DIR / "audit-report.json"
RULES_REPORT = SEC_DIR / "rules-report.json"
QUARANTINE_FILE = SEC_DIR / "quarantine.json"
LOG_FILE = SEC_DIR / "security.log"
CONFIG_FILE = SEC_DIR / "config.json"
USER_RULES = core.CONFIG_DIR / "security" / "rules"
USER_PROFILES = Path(os.path.expanduser("~/.config/firejail"))
SYSTEM_PROFILES = Path("/etc/firejail")
SYSTEM_RULES = Path("/usr/share/infinityos/security/rules")

_LOCK = threading.RLock()
_JOB_LOCK = threading.Lock()
_JOB = {
    "active": False, "action": "", "phase": "", "percent": 0,
    "started": 0.0, "finished": 0.0, "result": None, "error": "",
    "pid": 0, "paused": False, "log": [],
}
_JOB_CANCEL = threading.Event()


def _job_set(**fields):
    with _JOB_LOCK:
        _JOB.update(fields)
        return dict(_JOB)


def job_status():
    with _JOB_LOCK:
        data = dict(_JOB)
        data["log"] = list(_JOB["log"])[-80:]
        return data


def _job_busy():
    with _JOB_LOCK:
        return bool(_JOB["active"])


def _log(line):
    try:
        SEC_DIR.mkdir(parents=True, exist_ok=True)
        stamp = time.strftime("%Y-%m-%d %H:%M:%S")
        with open(LOG_FILE, "a", encoding="utf-8") as handle:
            handle.write("[%s] %s\n" % (stamp, line))
        with _JOB_LOCK:
            _JOB["log"].append("[%s] %s" % (stamp[11:], line))
            del _JOB["log"][:-200]
    except OSError:
        pass


def log_tail(limit=160):
    try:
        return LOG_FILE.read_text(encoding="utf-8", errors="replace").splitlines()[-max(1, int(limit)):]
    except OSError:
        return []


# ─────────────────────────── config and helpers ───────────────────────────
def _read_json(path, default):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def _write_json(path, data):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp, path)


def _cfg():
    data = _read_json(CONFIG_FILE, {})
    return data if isinstance(data, dict) else {}


def _save_cfg(patch):
    data = _cfg()
    if isinstance(patch, dict):
        data.update(patch)
    _write_json(CONFIG_FILE, data)
    return data


def _which(name):
    return shutil.which(name) or ""


def _run(argv, timeout=30):
    try:
        proc = subprocess.run(argv, capture_output=True, text=True,
                              timeout=timeout, errors="replace")
        return proc.returncode, ((proc.stdout or "") + (proc.stderr or "")).strip()
    except (OSError, subprocess.SubprocessError) as exc:
        return 127, str(exc)


def _version(binary):
    code, text = _run([binary, "--version"], timeout=8)
    if code != 0:
        return ""
    return text.splitlines()[0].strip() if text else ""


_SUDO_TOOLS = {"freshclam", "lynis", "aa-enforce", "aa-complain",
               "aa-disable", "systemctl"}


def _privileged(argv):
    """Best effort root execution for operations that cannot run as user.

    The live image grants NOPASSWD only for the security commands listed in
    /etc/sudoers.d/99-infinityos-security; everything else asks polkit.
    """
    if os.geteuid() == 0:
        return argv
    tool = os.path.basename(str(argv[0])) if argv else ""
    if tool in _SUDO_TOOLS:
        return ["sudo", "-n"] + argv
    return ["pkexec"] + argv


def _safe_name(value, suffix=""):
    name = os.path.basename(str(value or "")).strip()
    name = re.sub(r"[^A-Za-z0-9._-]+", "", name)
    if not name or name in (".", ".."):
        return ""
    if suffix and not name.lower().endswith(suffix):
        name += suffix
    return name


def _home():
    return os.path.expanduser("~")


# ─────────────────────────── antivirus ───────────────────────────
def _clam_files():
    result = []
    for folder in ("/var/lib/clamav", str(SEC_DIR / "clamdb")):
        if not os.path.isdir(folder):
            continue
        try:
            for name in os.listdir(folder):
                if name.endswith((".cvd", ".cld", ".cud")):
                    path = os.path.join(folder, name)
                    try:
                        st = os.stat(path)
                    except OSError:
                        continue
                    result.append({"name": name, "path": path, "size": st.st_size,
                                   "modified": st.st_mtime})
        except OSError:
            pass
    return result


def antivirus_status():
    clamscan = _which("clamscan")
    freshclam = _which("freshclam")
    files = _clam_files()
    db_size = sum(item["size"] for item in files)
    db_date = max([item["modified"] for item in files] or [0])
    last = _cfg().get("last_antivirus") or {}
    return {
        "installed": bool(clamscan),
        "version": _version(clamscan) if clamscan else "",
        "freshclam": bool(freshclam),
        "database": files,
        "db_size": db_size,
        "db_date": db_date,
        "on_access": bool(_which("clamonacc")),
        "quarantine": len(quarantine_list()),
        "last": last,
    }


def _quarantine_data():
    data = _read_json(QUARANTINE_FILE, [])
    return data if isinstance(data, list) else []


def quarantine_list():
    items = _quarantine_data()
    result = []
    for item in items:
        if not isinstance(item, dict):
            continue
        path = item.get("stored") or ""
        if path and os.path.isfile(path):
            result.append(item)
    return result


def _quarantine_add(source, signature):
    source = os.path.abspath(source)
    if not os.path.isfile(source):
        return None
    QUARANTINE_DIR.mkdir(parents=True, exist_ok=True)
    name = "%d-%s" % (int(time.time()), os.path.basename(source))
    target = os.path.join(str(QUARANTINE_DIR), name)
    try:
        mode = os.stat(source).st_mode & 0o7777
    except OSError:
        mode = 0o600
    try:
        shutil.move(source, target)
        os.chmod(target, 0o000)
    except OSError as exc:
        _log("карантин: %s: %s" % (source, exc))
        return None
    entry = {"id": name, "original": source, "stored": target,
             "signature": signature, "time": time.time(), "size": os.path.getsize(target),
             "mode": mode}
    items = _quarantine_data()
    items.append(entry)
    _write_json(QUARANTINE_FILE, items)
    return entry


def quarantine_restore(entry_id):
    items = _quarantine_data()
    entry = next((x for x in items if x.get("id") == entry_id), None)
    if not entry:
        return {"ok": False, "error": "файл не найден в карантине"}
    source = entry.get("stored") or ""
    target = entry.get("original") or ""
    if not os.path.isfile(source):
        items = [x for x in items if x.get("id") != entry_id]
        _write_json(QUARANTINE_FILE, items)
        return {"ok": False, "error": "файл карантина отсутствует"}
    if os.path.exists(target):
        stem, ext = os.path.splitext(target)
        target = "%s-restored-%d%s" % (stem, int(time.time()), ext)
    try:
        os.makedirs(os.path.dirname(target), exist_ok=True)
        shutil.move(source, target)
        os.chmod(target, int(entry.get("mode") or 0o600))
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    items = [x for x in items if x.get("id") != entry_id]
    _write_json(QUARANTINE_FILE, items)
    _log("карантин: восстановлен %s" % target)
    return {"ok": True, "path": target}


def quarantine_delete(entry_id):
    items = _quarantine_data()
    entry = next((x for x in items if x.get("id") == entry_id), None)
    if not entry:
        return {"ok": True}
    try:
        os.remove(entry.get("stored") or "")
    except OSError:
        pass
    _write_json(QUARANTINE_FILE, [x for x in items if x.get("id") != entry_id])
    return {"ok": True}


def quarantine_clear():
    for item in _quarantine_data():
        try:
            os.remove(item.get("stored") or "")
        except OSError:
            pass
    _write_json(QUARANTINE_FILE, [])
    return {"ok": True}


def _parse_clam_line(line):
    match = re.match(r"^(.*?):\s+(.+?)\s+FOUND\s*$", line)
    if not match:
        return None, ""
    return match.group(1).strip(), match.group(2).strip()


def _clam_scan_job(targets, options):
    clamscan = _which("clamscan")
    if not clamscan:
        return {"ok": False, "error": "антивирусный движок не установлен"}
    argv = [clamscan, "-r", "--stdout", "--infected"]
    if options.get("archives", True):
        argv.append("--scan-archive=yes")
    else:
        argv.append("--scan-archive=no")
    if options.get("pua", True):
        argv.append("--detect-pua=yes")
    if options.get("follow_symlinks"):
        argv.append("--follow-dir-symlinks=yes")
    max_size = str(options.get("max_size") or "").strip()
    if max_size:
        argv.append("--max-filesize=" + max_size + "M")
    for exclude in options.get("exclude") or []:
        if str(exclude).strip():
            argv.append("--exclude=" + str(exclude).strip())
    argv += [str(t) for t in (targets or [_home()]) if str(t).strip()]
    _job_set(phase="Запуск проверки", percent=5)
    _log("антивирус: запуск " + " ".join(argv[-3:]))
    threats = []
    scanned = 0
    try:
        proc = subprocess.Popen(argv, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                text=True, errors="replace", start_new_session=True)
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    _job_set(pid=proc.pid, phase="Сканирование", percent=20)
    try:
        for line in proc.stdout:
            line = line.rstrip()
            if not line:
                continue
            scanned += 1
            if scanned % 40 == 0:
                _job_set(phase="Сканирование: %d строк" % scanned, percent=min(88, 20 + scanned // 20))
            path, signature = _parse_clam_line(line)
            if path:
                threats.append({"path": path, "signature": signature})
                _job_set(phase="Найдено: %s" % os.path.basename(path), percent=min(92, 20 + len(threats)))
                _log("антивирус: %s (%s)" % (path, signature))
                if options.get("quarantine", True):
                    _quarantine_add(path, signature)
        proc.wait()
    except Exception as exc:  # noqa: BLE001
        try:
            proc.kill()
        except OSError:
            pass
        return {"ok": False, "error": str(exc)}
    if _JOB_CANCEL.is_set():
        return {"ok": False, "cancelled": True, "threats": threats,
                "scanned_lines": scanned, "targets": targets,
                "error": "остановлено пользователем"}
    result = {"ok": True, "threats": threats, "scanned_lines": scanned,
              "targets": targets, "returncode": proc.returncode}
    _save_cfg({"last_antivirus": {"time": time.time(), "threats": len(threats),
                                  "scanned": scanned, "targets": targets}})
    _log("антивирус: завершено, угроз %d" % len(threats))
    return result


def start_antivirus(targets=None, options=None):
    return _start_job("antivirus", "Проверка файлов",
                      lambda: _clam_scan_job([os.path.expanduser(str(t)) for t in (targets or [_home()])],
                                             options or {}))


def _freshclam_job():
    freshclam = _which("freshclam")
    if not freshclam:
        return {"ok": False, "error": "установщик баз не найден"}
    argv = _privileged([freshclam, "--stdout"])
    _log("антивирус: обновление баз")
    try:
        proc = subprocess.Popen(argv, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                text=True, errors="replace", start_new_session=True)
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    _job_set(pid=proc.pid, phase="Обновление баз", percent=20)
    lines = []
    try:
        for line in proc.stdout:
            line = line.rstrip()
            if not line:
                continue
            lines.append(line)
            _job_set(phase=line[:90], percent=min(90, 20 + len(lines) // 3))
        code = proc.wait()
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, "error": str(exc)}
    _log("антивирус: freshclam код %d" % code)
    return {"ok": code == 0, "output": "\n".join(lines[-40:]),
            "error": "" if code == 0 else "обновление завершилось с ошибкой"}


def start_update():
    return _start_job("update", "Обновление баз", _freshclam_job)


# ─────────────────────────── sandbox ───────────────────────────
def _profile_paths():
    result = []
    for folder, system in ((SYSTEM_PROFILES, True), (USER_PROFILES, False)):
        if not os.path.isdir(folder):
            continue
        try:
            for name in sorted(os.listdir(folder)):
                if not name.endswith(".profile"):
                    continue
                path = os.path.join(folder, name)
                if not os.path.isfile(path):
                    continue
                result.append({"name": name[:-8], "path": path, "system": system,
                               "size": os.path.getsize(path)})
        except OSError:
            pass
    return result


def firejail_status():
    exe = _which("firejail")
    profiles = _profile_paths()
    sessions = firejail_sessions()
    return {"installed": bool(exe), "version": _version(exe) if exe else "",
            "profiles": len(profiles), "sessions": len(sessions),
            "default": _cfg().get("firejail_default") or ""}


def firejail_profiles():
    return _profile_paths()


def firejail_sessions():
    exe = _which("firejail")
    if not exe:
        return []
    code, text = _run([exe, "--list"], timeout=8)
    result = []
    if code != 0:
        return result
    for line in text.splitlines():
        line = line.strip()
        if not line or ":" not in line:
            continue
        parts = line.split(":", 2)
        if len(parts) == 3 and parts[0].isdigit():
            result.append({"pid": int(parts[0]), "user": parts[1], "command": parts[2]})
    return result


def _app_command(app_id):
    target = str(app_id or "").strip()
    for app in core.list_apps():
        if target not in (str(app.get("id") or ""), str(app.get("name") or "")):
            continue
        template = re.sub(r"%[fFuUiIckKdDnNvm]", "",
                          str(app.get("exec") or "")).strip()
        if not template:
            return []
        if app.get("terminal"):
            template = "foot -e " + template
        try:
            return shlex.split(template)
        except ValueError:
            return []
    return []


def firejail_apps():
    result = []
    for app in core.list_apps():
        app_id = str(app.get("id") or "")
        # InfinityOS shell apps must not be nested inside another shell
        # process: they would start a second UI and fight over the API port.
        if app_id.startswith(("infinity-", "infinityos-")):
            continue
        command = _app_command(app_id)
        if not command:
            continue
        result.append({"id": app_id, "name": app.get("name") or "",
                       "command": command, "icon": app.get("icon") or ""})
    return result[:120]


def _resolve_profile(name):
    name = _safe_name(name, ".profile")
    if not name:
        return ""
    for folder in (USER_PROFILES, SYSTEM_PROFILES):
        path = os.path.join(str(folder), name)
        if os.path.isfile(path):
            return path
    return ""


def firejail_launch(app_id, profile=""):
    exe = _which("firejail")
    if not exe:
        return {"ok": False, "error": "песочница не установлена"}
    command = _app_command(app_id)
    if not command:
        return {"ok": False, "error": "приложение не найдено"}
    argv = [exe]
    profile = profile or (_cfg().get("firejail_default") or "")
    path = _resolve_profile(profile) if profile else ""
    if path:
        argv.append("--profile=" + path)
    argv += command
    try:
        SEC_DIR.mkdir(parents=True, exist_ok=True)
        log = open(SEC_DIR / "sandbox.log", "ab")
        proc = subprocess.Popen(argv, stdout=log, stderr=subprocess.STDOUT,
                                stdin=subprocess.DEVNULL, start_new_session=True)
        log.close()
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    _log("песочница: запуск %s (pid %d)" % (app_id, proc.pid))
    return {"ok": True, "pid": proc.pid, "command": argv}


def firejail_stop(pid):
    try:
        pid = int(pid)
    except (TypeError, ValueError):
        return {"ok": False, "error": "некорректный pid"}
    exe = _which("firejail")
    if exe:
        _run([exe, "--shutdown=" + str(pid)], timeout=8)
    try:
        os.killpg(pid, signal.SIGTERM)
    except OSError:
        pass
    _log("песочница: остановлена сессия %d" % pid)
    return {"ok": True}


def firejail_default(name):
    if str(name or "").strip() == "":
        _save_cfg({"firejail_default": ""})
        return {"ok": True, "default": ""}
    path = _resolve_profile(name)
    if not path:
        return {"ok": False, "error": "профиль не найден"}
    clean = os.path.basename(path)[:-8]
    _save_cfg({"firejail_default": clean})
    _log("песочница: профиль по умолчанию " + clean)
    return {"ok": True, "default": clean}


def firejail_profile_get(name):
    name = _safe_name(name, ".profile")
    if not name:
        return {"error": "некорректное имя профиля"}
    for folder in (USER_PROFILES, SYSTEM_PROFILES):
        path = os.path.join(str(folder), name)
        if os.path.isfile(path):
            try:
                return {"name": name[:-8], "path": path,
                        "content": Path(path).read_text(encoding="utf-8", errors="replace"),
                        "system": folder == SYSTEM_PROFILES}
            except OSError as exc:
                return {"error": str(exc)}
    return {"error": "профиль не найден"}


def firejail_profile_save(name, content):
    name = _safe_name(name, ".profile")
    if not name:
        return {"ok": False, "error": "некорректное имя профиля"}
    USER_PROFILES.mkdir(parents=True, exist_ok=True)
    path = USER_PROFILES / name
    try:
        path.write_text(str(content or ""), encoding="utf-8")
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    _log("песочница: профиль сохранён " + name)
    return {"ok": True, "name": name[:-8], "path": str(path)}


def firejail_profile_delete(name):
    name = _safe_name(name, ".profile")
    if not name:
        return {"ok": False, "error": "некорректное имя профиля"}
    path = USER_PROFILES / name
    try:
        if path.exists():
            path.unlink()
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": True}


def firejail_test(name):
    exe = _which("firejail")
    if not exe:
        return {"ok": False, "error": "песочница не установлена"}
    path = _resolve_profile(name)
    if not path:
        return {"ok": False, "error": "профиль не найден"}
    code, text = _run([exe, "--profile=" + path, "true"], timeout=20)
    return {"ok": code == 0, "output": text[-2000:],
            "error": "" if code == 0 else "тест профиля завершился с ошибкой"}


# ─────────────────────────── integrity ───────────────────────────
_EXCLUDES = {".git", "node_modules", ".cache", ".local/share/Trash",
             "__pycache__", ".venv", "venv", "target"}


def _walk_files(roots, excludes):
    exclude_parts = {str(x).strip() for x in (excludes or []) if str(x).strip()}
    for root in roots:
        root = os.path.abspath(os.path.expanduser(str(root)))
        if not os.path.isdir(root):
            continue
        for current, dirs, files in os.walk(root):
            dirs[:] = [d for d in dirs if d not in _EXCLUDES
                       and os.path.join(current, d) not in exclude_parts]
            for name in files:
                path = os.path.join(current, name)
                if path in exclude_parts or os.path.islink(path):
                    continue
                try:
                    st = os.lstat(path)
                except OSError:
                    continue
                yield path, st


def _hash_file(path, algorithm="sha256"):
    digest = hashlib.new(algorithm)
    try:
        with open(path, "rb") as handle:
            while True:
                chunk = handle.read(1024 * 1024)
                if not chunk:
                    break
                digest.update(chunk)
        return digest.hexdigest()
    except OSError:
        return ""


def _integrity_entries(roots, excludes, algorithm="sha256"):
    entries = {}
    count = 0
    for path, st in _walk_files(roots, excludes):
        if not os.path.isfile(path):
            continue
        digest = _hash_file(path, algorithm)
        if not digest:
            continue
        entries[path] = {"hash": digest, "size": st.st_size,
                         "mtime": int(st.st_mtime), "mode": int(st.st_mode),
                         "uid": st.st_uid, "gid": st.st_gid}
        count += 1
        if count % 300 == 0:
            _job_set(phase="Хеширование: %d файлов" % count, percent=min(90, 10 + count // 100))
    return entries


def _integrity_baseline_job(roots, excludes, algorithm):
    entries = _integrity_entries(roots, excludes, algorithm)
    data = {"version": 1, "created": time.time(), "roots": roots,
            "excludes": excludes, "algorithm": algorithm, "entries": entries}
    _write_json(BASELINE_FILE, data)
    _save_cfg({"last_integrity": {"time": time.time(), "changes": 0,
                                  "detail": "эталон обновлён", "count": len(entries)}})
    _log("целостность: эталон сохранён, файлов %d" % len(entries))
    return {"ok": True, "count": len(entries), "size": BASELINE_FILE.stat().st_size}


def integrity_baseline(roots=None, excludes=None, algorithm="sha256"):
    roots = roots or [str(_home())]
    return _start_job("integrity-baseline", "Создание эталона",
                      lambda: _integrity_baseline_job(roots, excludes or [], algorithm))


def _integrity_scan_job(roots=None, excludes=None):
    baseline = _read_json(BASELINE_FILE, None)
    if not isinstance(baseline, dict) or not isinstance(baseline.get("entries"), dict):
        return {"ok": False, "error": "эталонная база не создана"}
    roots = roots or baseline.get("roots") or [str(_home())]
    excludes = excludes if excludes is not None else baseline.get("excludes") or []
    algorithm = str(baseline.get("algorithm") or "sha256")
    current = _integrity_entries(roots, excludes, algorithm)
    old = baseline.get("entries") or {}
    added = sorted(set(current) - set(old))[:500]
    removed = sorted(set(old) - set(current))[:500]
    changed = []
    for path in set(current) & set(old):
        if current[path].get("hash") != old[path].get("hash") or \
                current[path].get("mode") != old[path].get("mode"):
            changed.append(path)
            if len(changed) >= 500:
                break
    report = {"time": time.time(), "added": added, "removed": removed,
              "changed": sorted(changed), "scanned": len(current),
              "baseline_created": baseline.get("created")}
    _write_json(INTEGRITY_REPORT, report)
    _save_cfg({"last_integrity": {"time": report["time"],
                                  "changes": len(added) + len(removed) + len(changed),
                                  "detail": "добавлено %d · изменено %d · удалено %d" %
                                            (len(added), len(changed), len(removed)),
                                  "count": len(current)}})
    _log("целостность: проверено %d, изменений %d" %
         (len(current), len(added) + len(removed) + len(changed)))
    return {"ok": True, "report": report}


def integrity_scan(roots=None, excludes=None):
    return _start_job("integrity", "Проверка целостности",
                      lambda: _integrity_scan_job(roots, excludes))


def integrity_status():
    baseline = _read_json(BASELINE_FILE, None)
    report = _read_json(INTEGRITY_REPORT, None)
    return {"baseline": bool(baseline), "size": BASELINE_FILE.stat().st_size
            if BASELINE_FILE.exists() else 0,
            "created": (baseline or {}).get("created") or 0,
            "entries": len((baseline or {}).get("entries") or {}),
            "last": _cfg().get("last_integrity") or {},
            "report": report or {}}


# ─────────────────────────── audit ───────────────────────────
def _audit_job():
    lynis = _which("lynis")
    if not lynis:
        return {"ok": False, "error": "модуль аудита не установлен"}
    argv = _privileged([lynis, "audit", "system", "--quick", "--no-colors"])
    _job_set(phase="Аудит системы", percent=10)
    _log("аудит: запуск")
    try:
        proc = subprocess.Popen(argv, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                text=True, errors="replace", start_new_session=True)
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    lines = []
    score = 0
    findings = []
    try:
        for line in proc.stdout:
            line = line.rstrip()
            if not line:
                continue
            lines.append(line)
            if len(lines) % 8 == 0:
                _job_set(phase=line[:90], percent=min(88, 10 + len(lines) // 8))
            match = re.search(r"Hardening index\s*:\s*(\d+)", line, re.I)
            if match:
                score = int(match.group(1))
            if re.search(r"suggestion|warning|vulnerability", line, re.I):
                findings.append(line[:300])
        code = proc.wait()
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, "error": str(exc)}
    result = {"ok": code == 0, "score": score, "findings": findings[:80],
              "output": "\n".join(lines[-80:]), "time": time.time()}
    _write_json(AUDIT_REPORT, result)
    _save_cfg({"last_audit": {"time": result["time"], "score": score,
                              "findings": len(findings)}})
    _log("аудит: завершён, индекс %d" % score)
    return result


def start_audit():
    return _start_job("audit", "Аудит системы", _audit_job)


def audit_status():
    report = _read_json(AUDIT_REPORT, {})
    return {"installed": bool(_which("lynis")), "report": report or {},
            "last": _cfg().get("last_audit") or {}}


# ─────────────────────────── rules ───────────────────────────
def _rule_files():
    result = []
    for folder, system in ((SYSTEM_RULES, True), (USER_RULES, False)):
        if not os.path.isdir(folder):
            continue
        try:
            for name in sorted(os.listdir(folder)):
                if not name.lower().endswith((".yar", ".yara")):
                    continue
                path = os.path.join(folder, name)
                if not os.path.isfile(path):
                    continue
                try:
                    text = Path(path).read_text(encoding="utf-8", errors="replace")
                except OSError:
                    text = ""
                result.append({"name": name, "path": path, "system": system,
                               "size": os.path.getsize(path),
                               "rules": len(re.findall(r"(?m)^\s*rule\s+", text))})
        except OSError:
            pass
    return result


def rules_status():
    files = _rule_files()
    report = _read_json(RULES_REPORT, {})
    return {"installed": bool(_which("yara")), "version": _version(_which("yara")) if _which("yara") else "",
            "files": files, "rules": sum(x["rules"] for x in files),
            "last": report or {}, "last_scan": _cfg().get("last_rules") or {}}


def rules_save(name, content):
    name = _safe_name(name, ".yar")
    if not name:
        return {"ok": False, "error": "некорректное имя файла правил"}
    USER_RULES.mkdir(parents=True, exist_ok=True)
    path = USER_RULES / name
    try:
        path.write_text(str(content or ""), encoding="utf-8")
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    _log("правила: сохранён " + name)
    return {"ok": True, "name": name, "path": str(path)}


def rules_delete(name):
    name = _safe_name(name, ".yar")
    path = USER_RULES / name
    try:
        if path.exists():
            path.unlink()
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": True}


def _rules_scan_job(target):
    yara = _which("yara")
    if not yara:
        return {"ok": False, "error": "движок правил не установлен"}
    files = _rule_files()
    if not files:
        return {"ok": False, "error": "нет файлов правил"}
    target = os.path.abspath(os.path.expanduser(str(target or _home())))
    argv = [yara, "-r", "-w", "-f"] + [x["path"] for x in files] + [target]
    _job_set(phase="Сканирование правилами", percent=15)
    _log("правила: сканирование " + target)
    try:
        proc = subprocess.Popen(argv, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                text=True, errors="replace", start_new_session=True)
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    matches = []
    lines = []
    try:
        for line in proc.stdout:
            line = line.rstrip()
            if not line:
                continue
            lines.append(line)
            if len(lines) % 20 == 0:
                _job_set(phase="Сканирование: %d" % len(lines), percent=min(88, 15 + len(lines) // 5))
            if len(line.split()) >= 2 and not line.startswith("error"):
                parts = line.split(None, 1)
                matches.append({"rule": parts[0], "file": parts[1]})
        code = proc.wait()
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, "error": str(exc)}
    result = {"ok": code in (0, 1), "matches": matches[:500], "count": len(matches),
              "output": "\n".join(lines[-60:]), "time": time.time(), "target": target}
    _write_json(RULES_REPORT, result)
    _save_cfg({"last_rules": {"time": result["time"], "matches": len(matches),
                              "target": target}})
    _log("правила: совпадений %d" % len(matches))
    return result


def start_rules_scan(target=None):
    return _start_job("rules", "Сканирование правилами",
                      lambda: _rules_scan_job(target or _home()))


# ─────────────────────────── access control ───────────────────────────
def _apparmor_profiles():
    result = []
    path = "/sys/kernel/security/apparmor/profiles"
    try:
        for line in Path(path).read_text(encoding="utf-8", errors="replace").splitlines():
            line = line.strip()
            if not line:
                continue
            match = re.match(r"^(.+?)\s+\((enforce|complain|disable)\)$", line)
            if match:
                result.append({"name": match.group(1), "mode": match.group(2)})
    except OSError:
        pass
    return result


def access_status():
    aa = _which("aa-status")
    profiles = _apparmor_profiles()
    enforce = sum(1 for x in profiles if x["mode"] == "enforce")
    complain = sum(1 for x in profiles if x["mode"] == "complain")
    selinux = ""
    getenforce = _which("getenforce")
    if getenforce:
        code, text = _run([getenforce], timeout=3)
        if code == 0:
            selinux = text.strip()
    return {"apparmor": bool(aa), "profiles": profiles,
            "loaded": len(profiles), "enforce": enforce, "complain": complain,
            "selinux": selinux, "selinux_available": bool(getenforce)}


def access_mode(profile, mode):
    name = str(profile or "").strip()
    if not name or "/" in name:
        return {"ok": False, "error": "некорректное имя профиля"}
    mapping = {"enforce": "aa-enforce", "complain": "aa-complain",
               "disable": "aa-disable"}
    binary = _which(mapping.get(str(mode), ""))
    if not binary:
        return {"ok": False, "error": "режим недоступен"}
    code, text = _run(_privileged([binary, name]), timeout=15)
    if code != 0:
        return {"ok": False, "error": text[-500:] or "не удалось изменить режим"}
    _log("доступ: %s -> %s" % (name, mode))
    return {"ok": True, "output": text[-500:]}


def access_reload():
    systemctl = _which("systemctl") or "systemctl"
    argv = _privileged([systemctl, "reload", "apparmor"])
    code, text = _run(argv, timeout=20)
    return {"ok": code == 0, "output": text[-1000:]}


# ─────────────────────────── schedules and status ───────────────────────────
# ---------------- rootkits, USB control and CVE tracking ----------------
SEC_HELPER = "/usr/local/bin/infinityos-security"
VULN_REPORT = SEC_DIR / "vulnerabilities.json"
ONACCESS_QUARANTINE = Path("/var/lib/infinityos/security/onaccess-quarantine")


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


def _security_helper(args, timeout=90):
    if not os.path.isfile(SEC_HELPER):
        return {"ok": False, "error": "Security helper не установлен", "missing": True}
    argv = ([SEC_HELPER] if os.geteuid() == 0
            else ["sudo", "-n", SEC_HELPER]) + list(args)
    try:
        proc = subprocess.run(argv, capture_output=True, timeout=max(5, int(timeout)),
                              text=True, errors="replace")
    except (OSError, subprocess.SubprocessError) as exc:
        return {"ok": False, "error": str(exc)}
    output = ((proc.stdout or "") + "\n" + (proc.stderr or "")).strip()
    data = _last_json(output)
    if data is not None:
        return data
    return {"ok": False, "error": output[-800:] or "helper не ответил"}


def _parse_usbguard_devices(text):
    devices = []
    pattern = re.compile(
        r"^(\d+):\s+(allow|block)\s+id\s+([0-9a-fA-F]{4}:[0-9a-fA-F]{4})\s*(.*)$")
    for line in (text or "").splitlines():
        match = pattern.match(line.strip())
        if not match:
            continue
        rest = match.group(4) or ""
        serial = re.search(r'serial\s+"([^"]*)"', rest)
        name = re.search(r'name\s+"([^"]*)"', rest)
        devices.append({
            "id": int(match.group(1)),
            "state": match.group(2),
            "vendor_product": match.group(3),
            "serial": serial.group(1) if serial else "",
            "name": name.group(1) if name else "",
        })
    return devices


def _local_rootkits_status():
    exe = _which("rkhunter")
    report = _read_json(SEC_DIR / "rootkits.json", {})
    log_lines = []
    try:
        log_lines = Path("/var/log/infinityos-rkhunter.log").read_text(
            encoding="utf-8", errors="replace").splitlines()[-60:]
    except OSError:
        pass
    return {"ok": True, "installed": bool(exe),
            "version": _version(exe) if exe else "",
            "last": report or {},
            "warnings": (report or {}).get("warning_lines") or [],
            "log": log_lines}


def rootkits_status():
    data = _security_helper(["rootkits", "status"], timeout=20)
    if data.get("ok"):
        return data
    return _local_rootkits_status()


def _rootkits_scan_job():
    _job_set(phase="Проверка руткитов", percent=10)
    data = _security_helper(["rootkits", "scan"], timeout=1900)
    if not data.get("ok"):
        return data
    warnings = int(data.get("warnings") or 0)
    _save_cfg({"last_rootkits": {"time": data.get("time") or time.time(),
                                 "warnings": warnings}})
    _log("Руткиты: проверка завершена, предупреждений %d" % warnings)
    return data


def start_rootkits_scan():
    return _start_job("rootkits", "Проверка руткитов", _rootkits_scan_job)


def _rootkits_update_job():
    _job_set(phase="Обновление баз rkhunter", percent=15)
    return _security_helper(["rootkits", "update"], timeout=320)


def start_rootkits_update():
    return _start_job("rootkits-update", "Обновление rkhunter", _rootkits_update_job)


def _local_usbguard_status():
    exe = _which("usbguard")
    state = "unknown"
    active = False
    enabled = False
    code, text = _run(["systemctl", "is-active", "usbguard.service"], timeout=6)
    active = text.strip() == "active"
    state = text.strip() or "unknown"
    code, text = _run(["systemctl", "is-enabled", "usbguard.service"], timeout=6)
    enabled = text.strip() == "enabled"
    devices = []
    if exe:
        code, text = _run([exe, "list-devices"], timeout=10)
        if code == 0:
            devices = _parse_usbguard_devices(text)
    policy_lines = []
    try:
        policy_lines = [line for line in Path("/etc/usbguard/rules.conf").read_text(
            encoding="utf-8", errors="replace").splitlines()
            if line.strip() and not line.strip().startswith("#")]
    except OSError:
        pass
    return {"ok": True, "installed": bool(exe), "active": active,
            "enabled": enabled, "state": state,
            "policy": bool(policy_lines), "rules": len(policy_lines),
            "devices": devices[:40], "count": len(devices),
            "allowed": sum(1 for item in devices if item["state"] == "allow"),
            "blocked": sum(1 for item in devices if item["state"] == "block")}


def usbguard_status():
    data = _security_helper(["usbguard", "status"], timeout=25)
    if data.get("ok"):
        return data
    return _local_usbguard_status()


def usbguard_generate():
    data = _security_helper(["usbguard", "generate"], timeout=90)
    if not data.get("ok"):
        return data
    _log("USBGuard: политика сгенерирована")
    return data


def usbguard_service(action):
    if str(action or "") not in ("start", "stop", "restart", "enable", "disable"):
        return {"ok": False, "error": "некорректное действие"}
    data = _security_helper(["usbguard", "service", str(action)], timeout=60)
    if data.get("ok"):
        _log("USBGuard: служба %s" % action)
    return data


def usbguard_device(device_id, action):
    if str(action or "") not in ("allow", "block"):
        return {"ok": False, "error": "некорректное действие"}
    data = _security_helper(["usbguard", "device", str(device_id), str(action)],
                            timeout=45)
    if data.get("ok"):
        _log("USBGuard: устройство %s -> %s" % (device_id, action))
    return data


def _local_onaccess_status():
    installed = bool(_which("clamonacc"))

    def unit(unit_name):
        code, text = _run(["systemctl", "is-active", unit_name], timeout=6)
        state = text.strip() or "unknown"
        return {"active": state == "active", "state": state, "enabled": False}

    daemon = unit("clamav-daemon.service")
    scanner = unit("clamav-clamonacc.service")
    database = any(os.path.isfile(path) for path in (
        "/var/lib/clamav/main.cvd", "/var/lib/clamav/main.cld",
        "/var/lib/clamav/daily.cvd", "/var/lib/clamav/daily.cld"))
    quarantine = 0
    try:
        quarantine = len([name for name in os.listdir(ONACCESS_QUARANTINE)
                          if (ONACCESS_QUARANTINE / name).is_file()])
    except OSError:
        pass
    config = ""
    try:
        config = Path("/etc/clamav/clamd.conf").read_text(
            encoding="utf-8", errors="replace")
    except OSError:
        pass
    return {"ok": True, "installed": installed, "daemon": daemon,
            "scanner": scanner, "running": daemon["active"] and scanner["active"],
            "database": database,
            "prevention": bool(re.search(r"(?m)^\s*OnAccessPrevention\s+yes", config)),
            "include_home": bool(re.search(r"(?m)^\s*OnAccessIncludePath\s+/home", config)),
            "quarantine": quarantine,
            "quarantine_path": str(ONACCESS_QUARANTINE)}


def onaccess_status():
    data = _security_helper(["onaccess", "status"], timeout=25)
    if data.get("ok"):
        return data
    return _local_onaccess_status()


def onaccess_action(action):
    if str(action or "") not in ("start", "stop"):
        return {"ok": False, "error": "некорректное действие"}
    data = _security_helper(["onaccess", str(action)], timeout=180)
    if data.get("ok"):
        _log("ClamAV on-access: %s" % action)
    return data


def onaccess_config(key, enabled):
    key = str(key or "")
    if key not in ("prevention", "include_home"):
        return {"ok": False, "error": "некорректный параметр on-access"}
    value = "yes" if bool(enabled) else "no"
    data = _security_helper(["onaccess", "config", key, value], timeout=180)
    if data.get("ok"):
        _log("ClamAV on-access config: %s=%s" % (key, value))
    return data


def _vuln_job():
    exe = _which("arch-audit")
    if not exe:
        return {"ok": False, "error": "arch-audit не установлен"}
    _job_set(phase="Чтение Arch Security Tracker", percent=15)
    code, text = _run([exe, "--json"], timeout=180)
    if code != 0:
        return {"ok": False, "error": text[-1000:] or "arch-audit завершился с ошибкой"}
    try:
        entries = json.loads(text)
    except ValueError:
        return {"ok": False, "error": "arch-audit вернул некорректный JSON"}
    if not isinstance(entries, list):
        entries = []
    rank = {"critical": 0, "high": 1, "medium": 2, "low": 3, "unknown": 4}
    advisories = []
    counts = {"critical": 0, "high": 0, "medium": 0, "low": 0, "unknown": 0}
    for entry in entries:
        if not isinstance(entry, dict):
            continue
        severity = str(entry.get("severity") or "Unknown").strip().lower()
        if severity not in counts:
            severity = "unknown"
        counts[severity] += 1
        advisories.append({
            "name": str(entry.get("name") or ""),
            "packages": [str(item) for item in (entry.get("packages") or [])][:8],
            "severity": severity,
            "type": str(entry.get("type") or ""),
            "status": str(entry.get("status") or ""),
            "fixed": entry.get("fixed"),
            "issues": [str(item) for item in (entry.get("issues") or [])][:12],
        })
    advisories.sort(key=lambda item: (rank.get(item["severity"], 4),
                                      item["packages"][0] if item["packages"] else ""))
    report = {"time": time.time(), "total": len(advisories),
              "counts": counts, "advisories": advisories[:200]}
    _write_json(VULN_REPORT, report)
    _save_cfg({"last_vulnerabilities": {"time": report["time"],
                                        "total": report["total"],
                                        "counts": counts}})
    _log("CVE: найдено %d записей (high=%d, medium=%d)" %
         (report["total"], counts["high"], counts["medium"]))
    return {"ok": True, "report": report}


def start_vulnerabilities():
    return _start_job("vulnerabilities", "Проверка CVE", _vuln_job)


def vulnerabilities_status():
    report = _read_json(VULN_REPORT, {})
    return {"installed": bool(_which("arch-audit")),
            "last": _cfg().get("last_vulnerabilities") or {},
            "report": report or {}}


def schedules():
    data = _cfg().get("schedules")
    return data if isinstance(data, list) else []


def schedule_save(item):
    if not isinstance(item, dict):
        return {"ok": False, "error": "ожидается объект расписания"}
    kind = str(item.get("type") or "").strip().lower()
    if kind not in ("antivirus", "integrity", "audit", "rules"):
        return {"ok": False, "error": "неизвестный тип расписания"}
    time_text = str(item.get("time") or "03:00").strip()
    if not re.match(r"^\d{1,2}:\d{2}$", time_text):
        return {"ok": False, "error": "время должно быть HH:MM"}
    entry = {
        "id": str(item.get("id") or "sch-%d" % int(time.time() * 1000)),
        "type": kind,
        "time": time_text,
        "days": [int(x) for x in (item.get("days") or [0, 1, 2, 3, 4, 5, 6])
                 if str(x).isdigit() and 0 <= int(x) <= 6],
        "target": str(item.get("target") or _home()),
        "enabled": bool(item.get("enabled", True)),
        "last": 0,
    }
    items = [x for x in schedules() if x.get("id") != entry["id"]]
    items.append(entry)
    _save_cfg({"schedules": items})
    return {"ok": True, "schedule": entry, "schedules": items}


def schedule_delete(schedule_id):
    items = [x for x in schedules() if x.get("id") != schedule_id]
    _save_cfg({"schedules": items})
    return {"ok": True, "schedules": items}


def _scheduler_tick():
    now = time.localtime()
    due = []
    items = schedules()
    for item in items:
        if not item.get("enabled", True):
            continue
        try:
            hour, minute = [int(x) for x in str(item.get("time", "03:00")).split(":")[:2]]
        except (ValueError, TypeError):
            continue
        if now.tm_hour != hour or now.tm_min != minute:
            continue
        days = item.get("days") or []
        if days and now.tm_wday not in days:
            continue
        last = float(item.get("last") or 0)
        if time.time() - last < 3600:
            continue
        kind = item.get("type")
        item["last"] = time.time()
        due.append(kind)
    if due:
        _save_cfg({"schedules": items})
    for kind in due:
        if _job_busy():
            break
        if kind == "antivirus":
            start_antivirus([_home()], {"quarantine": True})
        elif kind == "integrity":
            integrity_scan()
        elif kind == "audit":
            start_audit()
        elif kind == "rules":
            start_rules_scan(_home())


def _scheduler_loop():
    while True:
        try:
            _scheduler_tick()
        except Exception:
            pass
        time.sleep(30)


def status():
    av = antivirus_status()
    sandbox = firejail_status()
    integrity = integrity_status()
    audit = audit_status()
    rules = rules_status()
    access = access_status()
    rootkits = rootkits_status()
    usbguard = usbguard_status()
    onaccess = onaccess_status()
    vulnerabilities = vulnerabilities_status()
    firewall_status = firewall.status()
    firewall_on = bool(firewall_status.get("active")
                       and firewall_status.get("preset") != "off")
    vuln_total = int((vulnerabilities.get("report") or {}).get("total") or 0)
    score = 100
    if not av["installed"]:
        score -= 15
    if not av["database"]:
        score -= 10
    elif av.get("db_date") and time.time() - float(av["db_date"]) > 14 * 86400:
        score -= 5
    if not (av.get("last") or {}).get("time"):
        score -= 5
    if av["quarantine"]:
        score -= 4
    if not firewall_on:
        score -= 10
    if usbguard.get("installed") and not usbguard.get("active"):
        score -= 4
    if onaccess.get("installed") and not onaccess.get("running"):
        score -= 4
    if onaccess.get("running") and not onaccess.get("prevention"):
        score -= 2
    if integrity["last"].get("changes"):
        score -= 4
    if not integrity.get("baseline"):
        score -= 3
    elif not integrity.get("last", {}).get("time"):
        score -= 2
    if audit.get("last", {}).get("score") and audit["last"]["score"] < 80:
        score -= 6
    if not access["apparmor"]:
        score -= 6
    if not rootkits.get("installed"):
        score -= 4
    elif not (rootkits.get("last") or {}).get("time"):
        score -= 3
    elif int((rootkits.get("last") or {}).get("warnings") or 0) > 0:
        score -= 6
    if vuln_total:
        score -= min(10, max(2, vuln_total // 10))
    return {"tools": {"antivirus": av["installed"], "sandbox": sandbox["installed"],
                      "integrity": True, "audit": audit["installed"],
                      "rules": rules["installed"], "access": access["apparmor"],
                      "rootkits": rootkits.get("installed", False),
                      "usbguard": usbguard.get("installed", False),
                      "onaccess": onaccess.get("installed", False),
                      "onaccess_prevention": onaccess.get("prevention", False),
                      "firewall": firewall_on,
                      "cve": vulnerabilities.get("installed", False)},
            "antivirus": av, "sandbox": sandbox, "integrity": integrity,
            "audit": audit, "rules": rules, "access": access,
            "rootkits": rootkits, "usbguard": usbguard, "onaccess": onaccess,
            "firewall": firewall_status, "vulnerabilities": vulnerabilities,
            "job": job_status(), "score": max(0, min(100, score))}


def _start_job(action, title, fn):
    with _JOB_LOCK:
        if _JOB["active"]:
            return {"ok": False, "error": "другая операция уже выполняется"}
        _JOB_CANCEL.clear()
        _JOB.update(active=True, action=action, phase=title, percent=2,
                    started=time.time(), finished=0.0, result=None, error="",
                    pid=0, paused=False, log=[])
    _log("задача: " + title)
    def runner():
        try:
            result = fn()
            if _JOB_CANCEL.is_set() or (isinstance(result, dict) and result.get("cancelled")):
                _job_set(phase="Отменено", percent=100, result=result,
                         error=str((result or {}).get("error") or "остановлено пользователем"))
            else:
                ok = bool(result.get("ok")) if isinstance(result, dict) else True
                _job_set(phase="Готово" if ok else "Ошибка", percent=100,
                         result=result,
                         error="" if ok else str((result or {}).get("error") or "ошибка"))
        except Exception as exc:  # noqa: BLE001
            _job_set(phase="Ошибка", error=str(exc), result={"ok": False, "error": str(exc)})
        finally:
            _JOB_CANCEL.clear()
            _job_set(active=False, finished=time.time(), pid=0, paused=False)
    threading.Thread(target=runner, daemon=True).start()
    return {"ok": True, "job": job_status()}


def job_pause(paused=True):
    with _JOB_LOCK:
        pid = int(_JOB.get("pid") or 0)
        _JOB["paused"] = bool(paused)
    if pid > 0:
        try:
            os.killpg(pid, signal.SIGSTOP if paused else signal.SIGCONT)
        except OSError:
            try:
                os.kill(pid, signal.SIGSTOP if paused else signal.SIGCONT)
            except OSError:
                pass
    return job_status()


def job_stop():
    with _JOB_LOCK:
        pid = int(_JOB.get("pid") or 0)
        _JOB_CANCEL.set()
        _JOB["error"] = "остановлено пользователем"
    if pid > 0:
        try:
            os.killpg(pid, signal.SIGTERM)
        except OSError:
            try:
                os.kill(pid, signal.SIGTERM)
            except OSError:
                pass
    _log("задача остановлена пользователем")
    return {"ok": True}


threading.Thread(target=_scheduler_loop, name="infinity-security-scheduler", daemon=True).start()
