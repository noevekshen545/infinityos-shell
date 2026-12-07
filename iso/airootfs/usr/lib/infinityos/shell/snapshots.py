"""Снимки системы: Timeshift как основной backend и локальные архивы.

The Domicile snapshots app prefers Timeshift.  Timeshift needs root, so the
module talks to ``/usr/local/bin/infinityos-timeshift`` (a small allow-listed
helper) through ``sudo -n``.  If Timeshift is unavailable or not configured the
UI can still create the local InfinityOS configuration archive used by older
builds.

The local archive path is intentionally kept separate from Timeshift: it only
contains known configuration folders and restores only those labels.
"""
import base64
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import threading
import time

from . import core

SNAP_DIR = core.DATA_DIR / "snapshots"
META_FILE = SNAP_DIR / "index.json"
LOG_FILE = core.DATA_DIR / "snapshots.log"
MAX_LOG = 400
LOCK = threading.RLock()
JOB_LOCK = threading.Lock()

TS_CONFIG = "/etc/timeshift/timeshift.json"
TS_HELPER = "/usr/local/bin/infinityos-timeshift"
TS_LOG = "/var/log/infinityos-timeshift.log"
TS_FS = {"ext2", "ext3", "ext4", "btrfs", "xfs"}
TS_SCHEDULE_KEYS = (
    ("schedule_boot", "При загрузке"),
    ("schedule_hourly", "Каждый час"),
    ("schedule_daily", "Ежедневно"),
    ("schedule_weekly", "Еженедельно"),
    ("schedule_monthly", "Ежемесячно"),
)

JOB = {
    "active": False, "action": "", "phase": "", "percent": 0,
    "started": 0.0, "finished": 0.0, "result": None, "error": "",
}


def _job_set(**fields):
    with JOB_LOCK:
        JOB.update(fields)
        return dict(JOB)


def _job_phase(phase, percent):
    _job_set(phase=phase, percent=max(0, min(99, int(percent))))


def job_status():
    with JOB_LOCK:
        return dict(JOB)


def _job_busy():
    with JOB_LOCK:
        return bool(JOB["active"])


# ─────────────────────────── журнал ───────────────────────────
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


def _read_lines(path, limit):
    try:
        lines = open(path, "r", encoding="utf-8", errors="replace").read().splitlines()
    except OSError:
        return []
    return lines[-max(1, int(limit)):]


def log_tail(limit=120):
    limit = max(1, int(limit))
    lines = _read_lines(str(LOG_FILE), limit)
    helper = _read_lines(TS_LOG, limit)
    if helper:
        lines += ["", "──── Timeshift ────"] + helper
    return lines


# ─────────────────────────── пути конфигурации ───────────────────────────
def config_sources():
    """Известные каталоги/файлы конфигурации: (метка, путь)."""
    home = os.path.expanduser("~")
    items = [
        ("infinityos", str(core.CONFIG_DIR)),
        ("hypr", os.path.join(home, ".config", "hypr")),
        ("waybar", os.path.join(home, ".config", "waybar")),
        ("foot", os.path.join(home, ".config", "foot")),
        ("fuzzel", os.path.join(home, ".config", "fuzzel")),
        ("gtk-3.0", os.path.join(home, ".config", "gtk-3.0")),
    ]
    seen, result = set(), []
    for label, path in items:
        path = os.path.abspath(os.path.expanduser(path))
        if path in seen or not os.path.exists(path):
            continue
        seen.add(path)
        result.append((label, path))
    return result


def _is_live():
    if os.path.isdir("/run/archiso/bootmnt"):
        return True
    try:
        cmdline = open("/proc/cmdline", "r", encoding="utf-8", errors="replace").read()
    except OSError:
        return False
    return "archisobasedir=" in cmdline or "boot=casper" in cmdline or "boot=live" in cmdline


def _is_root():
    try:
        return os.geteuid() == 0
    except AttributeError:
        return False


# ─────────────────────────── локальный индекс ───────────────────────────
def _blank_index():
    return {"snapshots": []}


def _index():
    SNAP_DIR.mkdir(parents=True, exist_ok=True)
    try:
        data = json.loads(META_FILE.read_text(encoding="utf-8"))
        if isinstance(data, dict) and isinstance(data.get("snapshots"), list):
            return data
    except (OSError, ValueError):
        pass
    return _blank_index()


def _save_index(data):
    SNAP_DIR.mkdir(parents=True, exist_ok=True)
    tmp = META_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp, META_FILE)


def _archive_size(snapshot):
    try:
        return os.path.getsize(os.path.join(SNAP_DIR, snapshot["file"]))
    except OSError:
        return 0


def _local_snapshots():
    items = _index()["snapshots"]
    for item in items:
        item["size"] = _archive_size(item)
        item["backend"] = "local"
    items.sort(key=lambda item: item.get("created") or 0, reverse=True)
    return items


# ─────────────────────────── Timeshift helper ───────────────────────────
def _timeshift():
    return shutil.which("timeshift")


def _helper_direct(args, timeout=10):
    """Call the root helper without elevation (status/devices/log)."""
    if not os.path.isfile(TS_HELPER):
        return {"ok": False, "error": "Компонент Timeshift не установлен"}
    commands = [[TS_HELPER] + list(args)]
    if not os.access(TS_HELPER, os.X_OK):
        commands.append([sys.executable, TS_HELPER] + list(args))
    last = ""
    for command in commands:
        try:
            proc = subprocess.run(
                command, capture_output=True, timeout=max(2, int(timeout)),
                text=True, errors="replace",
            )
        except (OSError, subprocess.SubprocessError) as exc:
            last = str(exc)
            continue
        output = ((proc.stdout or "") + "\n" + (proc.stderr or "")).strip()
        data = _last_json(output)
        if data is not None:
            return data
        last = output or ("helper exited %d" % proc.returncode)
    return {"ok": False, "error": last or "Timeshift helper не ответил"}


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


def _helper_root(args, timeout=120, allow_pkexec=False):
    """Call the helper with root, first through sudo -n, then pkexec if asked."""
    if not os.path.isfile(TS_HELPER):
        return {"ok": False, "error": "Компонент Timeshift не установлен"}
    if _is_root():
        return _helper_direct(args, timeout=timeout)
    sudo = ["sudo", "-n", TS_HELPER] + list(args)
    try:
        proc = subprocess.run(
            sudo, capture_output=True, timeout=max(5, int(timeout)),
            text=True, errors="replace",
        )
        output = ((proc.stdout or "") + "\n" + (proc.stderr or "")).strip()
        data = _last_json(output)
        if data is not None:
            return data
        sudo_error = output or ("sudo exited %d" % proc.returncode)
    except (OSError, subprocess.SubprocessError) as exc:
        sudo_error = str(exc)
        output = ""
    if not allow_pkexec:
        return {"ok": False, "error": sudo_error or "Нет прав для Timeshift",
                "needs_root": True}
    try:
        proc = subprocess.run(
            ["pkexec", TS_HELPER] + list(args),
            capture_output=True, timeout=max(10, int(timeout)),
            text=True, errors="replace",
        )
    except (OSError, subprocess.SubprocessError) as exc:
        return {"ok": False, "error": str(exc), "needs_root": True}
    output = ((proc.stdout or "") + "\n" + (proc.stderr or "")).strip()
    data = _last_json(output)
    if data is not None:
        return data
    return {"ok": False, "error": output or sudo_error or "Timeshift helper не ответил",
            "needs_root": True}


def _read_ts_config():
    try:
        data = json.loads(open(TS_CONFIG, "r", encoding="utf-8").read())
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def _ts_configured(config=None):
    data = _read_ts_config() if config is None else config
    return bool(str(data.get("backup_device_uuid") or "").strip())


def _schedule_info(config):
    enabled = [label for key, label in TS_SCHEDULE_KEYS
               if str(config.get(key)) == "true"]
    counts = {}
    for key in ("boot", "hourly", "daily", "weekly", "monthly"):
        try:
            counts[key] = int(config.get("count_%s" % key) or 0)
        except (TypeError, ValueError):
            counts[key] = 0
    return {
        "enabled": enabled,
        "text": " · ".join(enabled) if enabled else "Выключено",
        "counts": counts,
        "include_home": str(config.get("include_btrfs_home")) == "true",
        "mode": "BTRFS" if str(config.get("btrfs_mode")) == "true" else "RSYNC",
    }


def _fallback_status():
    config = _read_ts_config()
    version = ""
    exe = _timeshift()
    if exe:
        try:
            proc = subprocess.run(
                [exe, "--version"], capture_output=True, timeout=8,
                text=True, errors="replace",
            )
            if proc.returncode == 0:
                version = ((proc.stdout or "") + (proc.stderr or "")).strip().splitlines()[0]
        except (OSError, subprocess.SubprocessError):
            version = ""
    return {
        "ok": True,
        "version": version,
        "config_path": TS_CONFIG,
        "config": config,
        "configured": _ts_configured(config),
        "device": None,
        "live": _is_live(),
        "cron_enabled": os.path.isfile("/etc/cron.d/timeshift-infinityos"),
    }


def _timeshift_status():
    data = _helper_root(["status"], timeout=12)
    if not data.get("ok"):
        direct = _helper_direct(["status"], timeout=12)
        data = direct if direct.get("ok") else _fallback_status()
    data["install_path"] = _timeshift() or ""
    data["helper"] = os.path.isfile(TS_HELPER)
    data["live"] = bool(data.get("live") or _is_live())
    data["can_create"] = bool(_timeshift() and data.get("configured") and not data["live"])
    data["can_restore"] = bool(_timeshift() and data.get("configured") and not data["live"])
    return data


def devices():
    data = _helper_direct(["devices"], timeout=12)
    if data.get("ok"):
        return data.get("devices") or []
    # Fallback for a missing helper: the same data is available from lsblk.
    try:
        proc = subprocess.run(
            ["lsblk", "-J", "-b", "-o",
             "NAME,PATH,SIZE,FSTYPE,TYPE,MOUNTPOINT,LABEL,UUID,ROTA,TRAN,MODEL,PKNAME"],
            capture_output=True, timeout=10, text=True, errors="replace",
        )
        payload = json.loads(proc.stdout or "")
    except (OSError, subprocess.SubprocessError, ValueError):
        return []
    rows = []
    def walk(items):
        for item in items or []:
            if not isinstance(item, dict):
                continue
            rows.append(item)
            walk(item.get("children") or [])
    walk(payload.get("blockdevices") or [])
    result = []
    for row in rows:
        if row.get("type") not in ("part", "disk"):
            continue
        fstype = str(row.get("fstype") or "").lower()
        uuid = str(row.get("uuid") or "")
        size = int(row.get("size") or 0)
        path = str(row.get("path") or ("/dev/" + str(row.get("name") or "")))
        result.append({
            "path": path,
            "uuid": uuid,
            "label": str(row.get("label") or ""),
            "fstype": fstype,
            "size": size,
            "free": None,
            "mountpoint": str(row.get("mountpoint") or ""),
            "eligible": fstype in TS_FS and bool(uuid),
            "is_root": False,
            "same_disk": False,
        })
    result.sort(key=lambda item: (not item["eligible"], -item["size"]))
    return result


def _emit_listing(data):
    config = data.get("config") if isinstance(data.get("config"), dict) else _read_ts_config()
    snapshots = data.get("snapshots") if isinstance(data.get("snapshots"), list) else []
    for item in snapshots:
        item["backend"] = "timeshift"
    store = data.get("store") if isinstance(data.get("store"), dict) else {}
    local = _local_snapshots()
    total_size = int(store.get("snapshots_size") or 0)
    if total_size <= 0:
        total_size = sum(int(item.get("size") or 0) for item in snapshots)
    return {
        "backend": "timeshift",
        "snapshots": snapshots,
        "total_size": total_size,
        "local_snapshots": local,
        "local_total_size": sum(int(item.get("size") or 0) for item in local),
        "store": store,
        "config": config,
        "error": "" if data.get("ok") else str(data.get("error") or ""),
        "setup_required": bool(data.get("setup_required")),
        "needs_root": bool(data.get("needs_root")),
    }


def list_snapshots():
    if not _timeshift():
        local = _local_snapshots()
        return {
            "backend": "local",
            "snapshots": [],
            "total_size": 0,
            "local_snapshots": local,
            "local_total_size": sum(int(item.get("size") or 0) for item in local),
            "store": {},
            "config": {},
            "error": "",
            "setup_required": False,
            "needs_root": False,
        }
    data = _helper_root(["list"], timeout=45)
    return _emit_listing(data)


def status():
    ts = _timeshift()
    ts_status = _timeshift_status() if ts else {}
    config = ts_status.get("config") if isinstance(ts_status.get("config"), dict) else _read_ts_config()
    device = ts_status.get("device") if isinstance(ts_status.get("device"), dict) else None
    schedule = _schedule_info(config)
    local = _local_snapshots()
    return {
        "backend": "timeshift" if ts else "local",
        "timeshift": bool(ts),
        "timeshift_path": ts_status.get("install_path") or (ts or ""),
        "timeshift_version": str(ts_status.get("version") or "").strip(),
        "timeshift_helper": bool(ts_status.get("helper")),
        "configured": bool(ts_status.get("configured") or _ts_configured(config)),
        "config": config,
        "device": device,
        "schedule": schedule,
        "live": bool(ts_status.get("live") if ts else _is_live()),
        "can_create": bool(ts_status.get("can_create") if ts else True),
        "can_restore": bool(ts_status.get("can_restore") if ts else True),
        "cron_enabled": bool(ts_status.get("cron_enabled")),
        "local_dir": str(SNAP_DIR),
        "local_count": len(local),
        "sources": [{"label": label, "path": path} for label, path in config_sources()],
        "error": "" if ts_status.get("ok", True) else str(ts_status.get("error") or ""),
    }


def configure(payload):
    if not _timeshift():
        return {"ok": False, "error": "Timeshift не установлен"}
    if not isinstance(payload, dict):
        return {"ok": False, "error": "Некорректные параметры настройки"}
    encoded = base64.b64encode(json.dumps(payload, ensure_ascii=False).encode("utf-8")).decode("ascii")
    result = _helper_root(["configure", encoded], timeout=60, allow_pkexec=True)
    if result.get("ok"):
        _log("Timeshift настроен: %s (%s)" % (
            (result.get("device") or {}).get("path", "?"),
            (result.get("config") or {}).get("btrfs_mode") == "true" and "BTRFS" or "RSYNC"))
    return result


# ─────────────────────────── создание / восстановление ───────────────────────────
def create(comment="", requested_backend=None, tag="O"):
    with LOCK:
        use = requested_backend or (
            "timeshift" if _timeshift() and _timeshift_status().get("configured") else "local")
        if use == "timeshift":
            if not _timeshift():
                return {"ok": False, "error": "Timeshift не установлен"}
            if _is_live():
                return {"ok": False,
                        "error": "Timeshift не создаёт системные снимки в live-сессии. Установите InfinityOS или используйте локальный архив.",
                        "live": True, "fallback": "local"}
            if not _timeshift_status().get("configured"):
                return {"ok": False,
                        "error": "Timeshift не настроен. Выберите устройство хранения снимков.",
                        "setup_required": True}
            _job_phase("Timeshift создаёт снимок…", 25)
            encoded = base64.b64encode((comment or "").encode("utf-8")).decode("ascii")
            result = _helper_root(
                ["create", encoded, str(tag or "O").upper()],
                timeout=1800, allow_pkexec=True,
            )
            if not result.get("ok"):
                _log("Timeshift create failed: " + str(result.get("error")))
                return {
                    "ok": False,
                    "error": result.get("error") or "Timeshift не создал снимок",
                    **({"setup_required": True} if result.get("setup_required") else {}),
                }
            _job_phase("Обновление списка снимков…", 92)
            _log("Timeshift создал снимок: " + (comment or "(без комментария)"))
            return {"ok": True, "backend": "timeshift", "output": result.get("output") or ""}
        return _create_local(comment)


def _create_local(comment):
    try:
        SNAP_DIR.mkdir(parents=True, exist_ok=True)
        stamp = time.strftime("%Y-%m-%d_%H-%M-%S")
        ident = "local-" + stamp
        counter = 1
        while os.path.exists(os.path.join(SNAP_DIR, ident + ".tar.gz")):
            ident = "local-%s-%d" % (stamp, counter)
            counter += 1
        archive = os.path.join(SNAP_DIR, ident + ".tar.gz")
        sources = config_sources()
        if not sources:
            return {"ok": False, "error": "Нет доступных каталогов конфигурации"}
        manifest = {"id": ident, "comment": comment or "Локальный снимок",
                    "created": time.time(), "sources": []}
        with tarfile.open(archive, "w:gz") as tar:
            for index, (label, path) in enumerate(sources, 1):
                manifest["sources"].append({"label": label, "path": path})
                if _job_busy():
                    _job_set(phase="Архивация: " + label,
                             percent=15 + int(75 * index / len(sources)))
                tar.add(path, arcname="snapshot/" + label,
                        recursive=True)
            payload = json.dumps(manifest, ensure_ascii=False).encode("utf-8")
            info = tarfile.TarInfo("snapshot/manifest.json")
            info.size = len(payload)
            info.mtime = int(time.time())
            tar.addfile(info, _bytes_reader(payload))
        size = os.path.getsize(archive)
        entry = {
            "id": ident,
            "name": ident,
            "comment": comment or "Локальный снимок",
            "created": manifest["created"],
            "backend": "local",
            "file": os.path.basename(archive),
            "size": size,
            "sources": [{"label": label, "path": path} for label, path in sources],
        }
        data = _index()
        data["snapshots"].append(entry)
        _save_index(data)
        _log("Локальный снимок создан: %s (%d байт, %d источников)" %
             (ident, size, len(sources)))
        return {"ok": True, "backend": "local", "snapshot": entry}
    except (OSError, tarfile.TarError) as exc:
        _log("Локальный снимок не создан: %s" % exc)
        return {"ok": False, "error": str(exc)}


class _bytes_reader:
    def __init__(self, data):
        self._data = data
        self._pos = 0

    def read(self, size=-1):
        if size < 0:
            size = len(self._data) - self._pos
        chunk = self._data[self._pos:self._pos + size]
        self._pos += len(chunk)
        return chunk


def delete(snapshot_id):
    with LOCK:
        if not str(snapshot_id).startswith("local-") and _timeshift():
            result = _helper_root(["delete", str(snapshot_id)], timeout=300, allow_pkexec=True)
            if not result.get("ok"):
                return {"ok": False, "error": result.get("error") or "Не удалось удалить снимок"}
            _log("Timeshift удалил снимок: " + str(snapshot_id))
            return {"ok": True, "backend": "timeshift"}
        data = _index()
        target = next((item for item in data["snapshots"] if item.get("id") == snapshot_id), None)
        if not target:
            return {"ok": False, "error": "Снимок не найден"}
        archive = os.path.join(SNAP_DIR, target.get("file") or "")
        try:
            if os.path.isfile(archive):
                os.remove(archive)
        except OSError as exc:
            return {"ok": False, "error": str(exc)}
        data["snapshots"] = [item for item in data["snapshots"] if item.get("id") != snapshot_id]
        _save_index(data)
        _log("Локальный снимок удалён: " + snapshot_id)
        return {"ok": True, "backend": "local"}


def check(snapshot_id):
    if not str(snapshot_id).startswith("local-") and _timeshift():
        result = _helper_root(["check", str(snapshot_id)], timeout=45, allow_pkexec=True)
        if not result.get("ok"):
            return {"ok": False, "error": result.get("error") or "Снимок не найден"}
        return result
    return restore(snapshot_id, dry_run=True)


def restore(snapshot_id, dry_run=False):
    with LOCK:
        if not str(snapshot_id).startswith("local-") and _timeshift():
            if _is_live():
                return {"ok": False,
                        "error": "Восстановление Timeshift доступно из установленной системы, а не из live-сессии."}
            if dry_run:
                return check(snapshot_id)
            _job_phase("Timeshift восстанавливает снимок…", 25)
            result = _helper_root(["restore", str(snapshot_id)], timeout=3600, allow_pkexec=True)
            if not result.get("ok"):
                _log("Timeshift restore failed: " + str(result.get("error")))
                return {"ok": False, "error": result.get("error") or "Не удалось восстановить снимок"}
            _log("Timeshift восстановил снимок: " + str(snapshot_id))
            _job_phase("Восстановление завершено", 98)
            return {"ok": True, "backend": "timeshift", "reboot_required": True,
                    "output": result.get("output") or ""}
        data = _index()
        entry = next((item for item in data["snapshots"] if item.get("id") == snapshot_id), None)
        if not entry:
            return {"ok": False, "error": "Снимок не найден"}
        archive = os.path.join(SNAP_DIR, entry.get("file") or "")
        if not os.path.isfile(archive):
            return {"ok": False, "error": "Файл снимка отсутствует"}
        return _restore_local(archive, dry_run=dry_run)


def _restore_local(archive, dry_run=False):
    known = dict((label, path) for label, path in config_sources())
    tmp = tempfile.mkdtemp(prefix="infinity-restore-")
    try:
        with tarfile.open(archive, "r:gz") as tar:
            for member in tar.getmembers():
                name = member.name.replace("\\", "/")
                parts = name.split("/")
                if not parts or parts[0] != "snapshot" or ".." in parts:
                    continue
                if member.issym() or member.islnk():
                    continue
                tar.extract(member, tmp)
        manifest_path = os.path.join(tmp, "snapshot", "manifest.json")
        try:
            manifest = json.loads(open(manifest_path, "r", encoding="utf-8").read())
        except (OSError, ValueError):
            manifest = {"sources": []}
        restored = []
        for index, source in enumerate(manifest.get("sources") or [], 1):
            label = source.get("label")
            target = known.get(label)
            if not label or not target:
                continue
            origin = os.path.join(tmp, "snapshot", label)
            if not os.path.exists(origin):
                continue
            restored.append({"label": label, "target": target})
            if _job_busy():
                _job_set(phase="Восстановление: " + label,
                         percent=15 + int(75 * index / max(1, len(manifest.get("sources") or []))))
            if dry_run:
                continue
            try:
                if os.path.isdir(origin):
                    shutil.copytree(origin, target, dirs_exist_ok=True)
                else:
                    os.makedirs(os.path.dirname(target), exist_ok=True)
                    shutil.copy2(origin, target)
            except OSError as exc:
                return {"ok": False, "error": "%s: %s" % (label, exc)}
        action = "проверен" if dry_run else "восстановлен"
        _log("Локальный снимок %s: %s (%s)" % (action, archive, ", ".join(
            item["label"] for item in restored) or "нет данных"))
        return {"ok": True, "backend": "local", "restored": restored, "dry_run": bool(dry_run)}
    except (OSError, tarfile.TarError) as exc:
        return {"ok": False, "error": str(exc)}
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


# ─────────────────────────── фоновые задачи ───────────────────────────
def _start_job(action, title, fn):
    if _job_busy():
        return {"ok": False, "error": "Операция уже выполняется"}
    _job_set(active=True, action=action, phase=title, percent=5,
             started=time.time(), finished=0.0, result=None, error="")

    def runner():
        try:
            _job_set(phase=title, percent=10)
            result = fn()
            if result and result.get("ok"):
                _job_set(phase="Готово", percent=100, result=result)
            else:
                _job_set(error=(result or {}).get("error") or "Операция не выполнена",
                         result=result)
        except Exception as exc:  # noqa: BLE001 — задача не должна ронять оболочку
            _job_set(error=str(exc), result={"ok": False, "error": str(exc)})
        finally:
            _job_set(active=False, finished=time.time())

    threading.Thread(target=runner, daemon=True).start()
    return {"ok": True, "job": job_status()}


def start_create(comment="", requested_backend=None, tag="O"):
    return _start_job("create", "Создание снимка",
                      lambda: create(comment, requested_backend, tag))


def start_restore(snapshot_id, dry_run=False):
    return _start_job("restore", "Восстановление снимка",
                      lambda: restore(snapshot_id, dry_run))
