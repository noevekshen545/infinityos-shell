"""Совместимость с API эталонного файлового менеджера (/filemanager/*).

Эталонный интерфейс (`static/js/file_manager.js`) обращается к своему бэкенду
через `/filemanager/...` и ждёт схемы вида `{items, path}`, `{disks: [...]}`,
`{quick_access: {...}}`. У нас исторически есть `/api/files/*` с другой схемой,
поэтому этот модуль переводит запросы один в один на `files.py`, не дублируя
операции с файлами.

Режим работы — «просмотр и копирование»: операции, которые меняют содержимое
диска (удаление, переименование, перемещение, создание, запись, распаковка,
загрузка, шифрование, публикация), намеренно НЕ реализованы. Оболочка отвечает
на них 403. Копирование разрешено: это явное действие пользователя, которое не
уничтожает данные.
"""
import json
import mimetypes
import os
import re
import shutil
import stat as stat_mod
import subprocess
from datetime import datetime

from . import files

# Что можно делать через файловый менеджер. Всё остальное — 403.
READONLY_ERROR = "Файловый менеджер открыт только для просмотра и копирования"

# M2: ассоциации «расширение → приложение». Хранятся в профиле, а не в
# shell.json: это настройка файлового менеджера, а не оболочки. Формат
# совместим с тем, что ждёт /filemanager/associations в эталонном ФМ.
_ASSOC_FILE = files.HOME / ".config/infinityos/file-associations.json"

_CLIPBOARD = {"items": [], "action": "copy"}

_TEXT_EXT = files.TEXT_EXT
_MEDIA_KINDS = {
    "image": files.IMAGE_EXT,
    "video": files.VIDEO_EXT,
    "audio": files.AUDIO_EXT,
    "book": files.BOOK_EXT,
    "archive": set(files.ARCHIVE_EXT),
}


def _iso(timestamp):
    try:
        return datetime.fromtimestamp(timestamp).isoformat()
    except (OSError, OverflowError, ValueError):
        return ""


def _media_type(ext, is_dir):
    if is_dir:
        return "folder"
    ext = (ext or "").lower()
    if ext and not ext.startswith("."):
        ext = "." + ext
    for kind, exts in _MEDIA_KINDS.items():
        if ext in exts:
            return kind
    return "other"


def _is_text(mime, ext):
    if (mime or "").startswith("text/"):
        return True
    return ext in _TEXT_EXT or (ext or "").lower() == ".inf"


def item(path):
    """Запись каталога в схеме эталона."""
    entry = files._entry(path)
    if not entry:
        return None
    is_dir = bool(entry["dir"])
    ext = "" if is_dir else ("." + entry["ext"] if entry["ext"] else "")
    mime = None if is_dir else (mimetypes.guess_type(path)[0] or
                                "application/octet-stream")
    result = {
        "name": entry["name"],
        "path": entry["path"],
        "type": "directory" if is_dir else "file",
        "size": entry["size"],
        "modified": _iso(entry["mtime"]),
        "created": _iso(entry["mtime"]),
        "permissions": oct(entry["mode"])[-3:],
        "mime_type": mime,
        "extension": ext,
        "is_text": False if is_dir else _is_text(mime, ext),
        "media_type": _media_type(ext, is_dir),
        "is_symlink": bool(entry.get("symlink")),
    }
    if is_dir:
        try:
            result["item_count"] = sum(1 for _ in os.scandir(path))
        except OSError:
            result["item_count"] = -1
    return result


def _safe(path):
    target = files._abs(path)
    if not files._ok(target):
        return None
    return target


def listing(path):
    target = _safe(path)
    if not target or not os.path.isdir(target):
        return None, "Каталог недоступен"
    try:
        items = []
        with os.scandir(target) as it:
            for entry in it:
                record = item(entry.path)
                if record:
                    items.append(record)
    except OSError as exc:
        return None, str(exc)
    items.sort(key=lambda x: (x["type"] != "directory", x["name"].lower()))
    parent = os.path.dirname(target) or None
    if parent == target:
        parent = None
    return {
        "path": target,
        "parent": parent,
        "items": items,
        "total": len(items),
    }, None


def info(path):
    target = _safe(path)
    if not target or not os.path.lexists(target):
        return None
    return item(target)


def properties(path):
    target = _safe(path)
    if not target or not os.path.lexists(target):
        return None
    data = item(target)
    if not data:
        return None
    data["disk_usage"] = None
    try:
        probe = target if os.path.isdir(target) else os.path.dirname(target)
        usage = shutil.disk_usage(probe)
        data["disk_usage"] = {
            "total": usage.total,
            "used": usage.used,
            "free": usage.free,
            "percent": round(usage.used / usage.total * 100, 1) if usage.total else 0,
        }
    except OSError:
        pass
    if os.path.isdir(target):
        total_size = total_files = total_dirs = 0
        try:
            for current, subdirs, names in os.walk(target):
                total_dirs += len(subdirs)
                total_files += len(names)
                for name in names:
                    try:
                        total_size += os.path.getsize(os.path.join(current, name))
                    except OSError:
                        pass
        except OSError:
            pass
        data["total_size"] = total_size
        data["total_files"] = total_files
        data["total_dirs"] = total_dirs
    else:
        data["total_size"] = data["size"]
        data["total_files"] = 1
        data["total_dirs"] = 0
    try:
        st = os.stat(target)
        data["mode"] = oct(st.st_mode)
        if hasattr(st, "st_uid"):
            data["owner"] = st.st_uid
    except OSError:
        pass
    if data.get("is_symlink"):
        try:
            data["symlink_target"] = os.readlink(target)
        except OSError:
            pass
    return data


# N4: съёмные носители. udisks2 монтирует их в /run/media/<user>/<label>,
# ручные монтирования обычно живут в /media или /mnt. Эти корни файловый
# менеджер считает «своими» и разрешает открывать (см. isWithinRoot в JS).
MOUNT_ROOTS = ("/run/media", "/media", "/mnt")

# Точки, размонтирование которых ломает работу системы. Проверяем и по
# точке монтирования, и по устройству (корень может быть на этом же диске).
SYSTEM_MOUNTS = {
    "/", "/boot", "/boot/efi", "/efi", "/usr", "/var", "/etc", "/home",
    "/opt", "/srv", "/root", "/tmp", "/run/archiso",
}

# Псевдо-ФС и служебные форматы: показывать их в «Устройствах» бессмысленно.
_SKIP_FS = {
    "", "swap", "crypto_LUKS", "linux_raid_member", "zram", "squashfs",
    "proc", "sysfs", "tmpfs", "devtmpfs", "devpts", "cgroup", "cgroup2",
    "overlay", "efivarfs", "autofs", "binfmt_misc", "configfs", "debugfs",
    "fusectl", "hugetlbfs", "mqueue", "pstore", "securityfs", "tracefs",
}

_LSBLK_FIELDS = ("NAME,PATH,LABEL,FSTYPE,SIZE,TYPE,RM,HOTPLUG,"
                 "MOUNTPOINT,MOUNTPOINTS,TRAN,MODEL,UUID")


def _as_bool(value):
    if isinstance(value, bool):
        return value
    return str(value).strip().lower() in ("1", "true", "yes", "on")


def _as_int(value):
    try:
        return int(value)
    except (TypeError, ValueError):
        return 0


def _root_sources():
    """Устройства, на которых держатся системные точки монтирования."""
    sources = set()
    try:
        with open("/proc/mounts", "r", encoding="utf-8", errors="replace") as fh:
            for line in fh:
                fields = line.split()
                if len(fields) >= 2 and fields[1] in SYSTEM_MOUNTS:
                    try:
                        sources.add(os.path.realpath(fields[0]))
                    except OSError:
                        sources.add(fields[0])
    except OSError:
        pass
    return sources


def _device_mounts(device):
    """Все точки монтирования устройства по /proc/mounts."""
    real = os.path.realpath(device)
    mounts = []
    try:
        with open("/proc/mounts", "r", encoding="utf-8", errors="replace") as fh:
            for line in fh:
                fields = line.split()
                if len(fields) < 2:
                    continue
                if os.path.realpath(fields[0]) != real:
                    continue
                mounts.append(fields[1].replace("\\040", " "))
    except OSError:
        pass
    return mounts


def _disk_record(device, label, fstype, size, rm, hotplug, mounts, tran,
                 model, roots, ejectable=None):
    mount = ""
    for candidate in mounts:
        if candidate and candidate != "none":
            mount = candidate
            break
    total = used = free = 0
    percent = 0.0
    if mount:
        try:
            usage = shutil.disk_usage(mount)
            total, used, free = usage.total, usage.used, usage.free
            percent = round(used / total * 100, 1) if total else 0.0
        except OSError:
            pass
    system = bool(
        mount in SYSTEM_MOUNTS
        or any(mount.startswith(prefix + "/") for prefix in
               ("/boot", "/usr", "/var", "/run/archiso"))
        or os.path.realpath(device) in roots
        or fstype in ("squashfs", "overlay")
    )
    removable = bool(rm or hotplug or tran == "usb")
    if ejectable is None:
        ejectable = removable
    caption = (label or model or "").strip()
    if not caption:
        caption = "Диск " + os.path.basename(device)
    return {
        "device": device,
        "name": mount or device,
        "label": caption,
        "mount": mount,
        "fstype": fstype,
        "size": size,
        "total": total,
        "used": used,
        "free": free,
        "percent": percent,
        "rm": bool(rm),
        "hotplug": bool(hotplug),
        "removable": removable,
        # Извлекать питание имеет смысл только у самого носителя (part/disk).
        # Для dm-crypt/LVM-обёртки достаточно «Размонтировать»: power-off
        # относится к физическому устройству, а не к mapper-узлу.
        "ejectable": bool(ejectable),
        "mounted": bool(mount),
        "system": system,
    }


def _lsblk_disks():
    """Список дисков через lsblk -J. None, если lsblk недоступен/сломан."""
    exe = shutil.which("lsblk")
    if not exe:
        return None
    try:
        proc = subprocess.run(
            [exe, "-J", "-b", "-o", _LSBLK_FIELDS],
            stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
            stderr=subprocess.PIPE, timeout=10)
    except (OSError, subprocess.SubprocessError):
        return None
    if proc.returncode != 0:
        return None
    try:
        payload = json.loads(proc.stdout.decode("utf-8", "replace") or "{}")
    except ValueError:
        return None
    roots = _root_sources()
    found = {}

    def add(node, parent_rm, parent_tran):
        node_type = str(node.get("type") or "").lower()
        rm = _as_bool(node.get("rm")) or parent_rm
        tran = str(node.get("tran") or parent_tran or "").lower()
        fstype = str(node.get("fstype") or "")
        size = _as_int(node.get("size"))
        path = str(node.get("path") or "")
        if not path and node.get("name"):
            path = "/dev/" + str(node["name"])
        if (path.startswith("/dev/") and node_type in ("part", "disk", "crypt",
                                                       "lvm", "dm")
                and fstype not in _SKIP_FS and size > 0):
            mounts = [m for m in (node.get("mountpoints") or []) if m]
            single = node.get("mountpoint")
            if single and single not in mounts:
                mounts.insert(0, single)
            if not mounts:
                mounts = _device_mounts(path)
            record = _disk_record(
                path, str(node.get("label") or ""), fstype, size, rm,
                _as_bool(node.get("hotplug")), mounts, tran,
                str(node.get("model") or ""), roots,
                ejectable=(rm or _as_bool(node.get("hotplug")) or tran == "usb")
                and node_type in ("part", "disk"))
            previous = found.get(path)
            # btrfs отдаёт одну запись на подтом: оставляем ту, где есть
            # точка монтирования, иначе первую.
            if previous is None or (record["mounted"] and not previous["mounted"]):
                found[path] = record
        for child in node.get("children") or []:
            add(child, rm, tran)

    for top in payload.get("blockdevices") or []:
        add(top, False, "")
    return list(found.values())


def _legacy_disks():
    """Запасной путь без lsblk: только смонтированные устройства."""
    drives = []
    roots = _root_sources()
    for entry in (files.disks().get("items") or []):
        device = entry.get("device") or ""
        mount = entry.get("mount") or ""
        if not device.startswith("/dev/"):
            continue
        total = entry.get("total") or 0
        used = entry.get("used") or 0
        record = _disk_record(
            device, os.path.basename(mount.rstrip("/")) or device,
            entry.get("fstype") or "", total, False, False,
            [mount] if mount else [], "", "", roots)
        drives.append(record)
    return drives


def _gvfs_disks():
    """Телефоны/камеры/сетевые шары, которые GVFS уже смонтировал.

    MTP-телефон (Dolphin его видит через kio/gvfs) появляется как каталог в
    /run/user/<uid>/gvfs/mtp:host=...; lsblk такие устройства не показывает.
    """
    items = []
    runtime = os.environ.get("XDG_RUNTIME_DIR") or ("/run/user/%d" % os.getuid())
    for base in (os.path.join(runtime, "gvfs"), os.path.join(str(files.HOME), ".gvfs")):
        try:
            names = sorted(os.listdir(base))
        except OSError:
            continue
        for name in names:
            path = os.path.join(base, name)
            if not os.path.isdir(path):
                continue
            try:
                usage = shutil.disk_usage(path)
            except OSError:
                usage = None
            label = name.split(":host=")[0]
            label = {"mtp": "Телефон (MTP)", "gphoto2": "Камера",
                     "smb-share": "Сетевая папка", "sftp": "SSH"}.get(label, label)
            items.append({
                "device": "gvfs:" + name, "name": path, "label": label,
                "mount": path, "fstype": "gvfs",
                "size": usage.total if usage else 0,
                "total": usage.total if usage else 0,
                "used": usage.used if usage else 0,
                "free": usage.free if usage else 0,
                "percent": round(usage.used / usage.total * 100, 1) if usage and usage.total else 0.0,
                "rm": True, "hotplug": True, "removable": True,
                "mounted": True, "system": False, "ejectable": False,
            })
    return items


def disks():
    if os.name == "nt":
        drives = []
        for letter in "ABCDEFGHIJKLMNOPQRSTUVWXYZ":
            root = letter + ":\\"
            if not os.path.exists(root):
                continue
            try:
                usage = shutil.disk_usage(root)
                drives.append({
                    "name": root, "device": root, "label": "Диск " + letter,
                    "mount": root, "fstype": "ntfs", "size": usage.total,
                    "total": usage.total, "used": usage.used, "free": usage.free,
                    "percent": round(usage.used / usage.total * 100, 1) if usage.total else 0,
                    "mounted": True, "system": letter == "C",
                    "rm": False, "hotplug": False, "removable": False,
                    "ejectable": False,
                })
            except OSError:
                pass
        return {"disks": drives, "mount_roots": []}
    drives = _lsblk_disks()
    if drives is None:
        drives = _legacy_disks()
    drives.extend(_gvfs_disks())
    # Сначала системный диск, затем съёмные, затем остальные — так список
    # читается сверху вниз: «этот компьютер» → «флешки» → прочее.
    drives.sort(key=lambda d: (
        not d.get("system"), not d.get("removable"),
        (d.get("label") or "").lower()))
    return {"disks": drives, "mount_roots": list(MOUNT_ROOTS)}


def _block_device(device):
    device = str(device or "").strip()
    if not device.startswith("/dev/") or ".." in device or "\x00" in device:
        return None
    if not os.path.exists(device):
        return None
    try:
        if not stat_mod.S_ISBLK(os.stat(device).st_mode):
            return None
    except OSError:
        return None
    return device


def _udisks_error(text):
    message = " ".join(str(text or "").split())
    lowered = message.lower()
    if "not authorized" in lowered or "authentication" in lowered \
            or "not permitted" in lowered:
        return ("Нет прав на операцию с диском. Войдите в сеанс как обычный "
                "пользователь (udisks2 работает через polkit)")
    if "busy" in lowered or "in use" in lowered or "currently in use" in lowered:
        return ("Устройство занято: закройте файлы и программы, которые его "
                "используют, и повторите")
    if "already mounted" in lowered:
        return "Устройство уже смонтировано"
    if "not mounted" in lowered:
        return "Устройство не смонтировано"
    if "no such device" in lowered or "not found" in lowered:
        return "Устройство не найдено — возможно, флешка уже извлечена"
    if "not a block device" in lowered:
        return "Это не блочное устройство"
    return message[:300] or "udisks2 не смог выполнить операцию"


def _udisks(*args):
    exe = shutil.which("udisksctl")
    if not exe:
        return None, "udisksctl не найден: установите пакет udisks2"
    try:
        proc = subprocess.run(
            [exe] + list(args), stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=45)
    except subprocess.TimeoutExpired:
        return None, "Устройство не ответило за 45 секунд"
    except (OSError, subprocess.SubprocessError) as exc:
        return None, str(exc)
    out = (proc.stdout or b"").decode("utf-8", "replace").strip()
    err = (proc.stderr or b"").decode("utf-8", "replace").strip()
    if proc.returncode != 0:
        return None, _udisks_error(err or out)
    return {"output": out}, None


def _mountpoint_for(device, output=""):
    mounts = _device_mounts(device)
    if mounts:
        return mounts[0]
    match = re.search(r"\bat\s+(.+?)\.?\s*$", output or "")
    return match.group(1).strip() if match else ""


def mount_disk(device):
    """Смонтировать носитель через udisks2. Возвращает (result, error)."""
    dev = _block_device(device)
    if not dev:
        return None, "Неверное устройство: ожидается /dev/…"
    data, error = _udisks("mount", "-b", dev)
    if error:
        return None, error
    mount = _mountpoint_for(dev, data.get("output") or "")
    if not mount:
        return None, "udisks2 смонтировал устройство, но точка монтирования не найдена"
    return {"ok": True, "device": dev, "mount": mount}, None


def _system_conflict(dev, mounts):
    if os.path.realpath(dev) in _root_sources():
        return "Это системный диск — размонтировать его нельзя"
    for mount in mounts:
        if mount in SYSTEM_MOUNTS:
            return "Это системная точка монтирования — размонтировать её нельзя"
    return ""


def unmount_disk(device):
    """Размонтировать носитель через udisks2. Возвращает (result, error)."""
    dev = _block_device(device)
    if not dev:
        return None, "Неверное устройство: ожидается /dev/…"
    mounts = _device_mounts(dev)
    conflict = _system_conflict(dev, mounts)
    if conflict:
        return None, conflict
    # Для неразмонтированного устройства udisksctl сообщает «not mounted» —
    # для пользователя это не ошибка, цель уже достигнута.
    data, error = _udisks("unmount", "-b", dev)
    if error and "не смонтировано" not in error.lower():
        return None, error
    return {"ok": True, "device": dev, "mounts": mounts}, None


def eject_disk(device):
    """Безопасно извлечь носитель: размонтировать и выключить питание."""
    dev = _block_device(device)
    if not dev:
        return None, "Неверное устройство: ожидается /dev/…"
    mounts = _device_mounts(dev)
    conflict = _system_conflict(dev, mounts)
    if conflict:
        return None, conflict
    if mounts:
        data, error = _udisks("unmount", "-b", dev)
        if error and "не смонтировано" not in error.lower():
            return None, error
        # После размонтирования даём udisks2 завершить синхронизацию, иначе
        # power-off может вернуть «busy» на медленных флешках.
        data, error = _udisks("power-off", "-b", dev)
    else:
        data, error = _udisks("power-off", "-b", dev)
    if error:
        return None, error
    return {"ok": True, "device": dev, "ejected": True}, None


def platform_info():
    home = str(files.HOME)
    quick = {}
    for key, folder in (("desktop", "Desktop"), ("documents", "Documents"),
                        ("downloads", "Downloads"), ("pictures", "Pictures"),
                        ("music", "Music"), ("videos", "Videos")):
        candidate = os.path.join(home, folder)
        if os.path.isdir(candidate):
            quick[key] = candidate
    return {
        "platform": "windows" if os.name == "nt" else "linux",
        "is_windows": os.name == "nt",
        "is_wsl": False,
        "home": home,
        "quick_access": quick,
    }


def profile_root():
    return {"root": str(files.HOME), "profile_id": "infinityos"}


def search(path, query, max_results=200):
    try:
        max_results = int(max_results)
    except (TypeError, ValueError):
        max_results = 200
    data = files.search(path, query, content=False, max_results=max_results)
    result = []
    for entry in data.get("items") or []:
        record = item(entry["path"])
        if record:
            result.append(record)
    return {"items": result, "total": len(result),
            "truncated": data.get("truncated", False)}


def search_content(path, query, max_results=100):
    try:
        max_results = int(max_results)
    except (TypeError, ValueError):
        max_results = 100
    data = files.search(path, query, content=True, max_results=max_results)
    result = []
    for entry in data.get("items") or []:
        record = item(entry["path"])
        if not record:
            continue
        line, content = "", ""
        try:
            target = record["path"]
            if record["type"] != "directory" and os.path.getsize(target) < 2 * 1024 * 1024:
                with open(target, "r", encoding="utf-8", errors="ignore") as fh:
                    for number, text in enumerate(fh, 1):
                        if query.lower() in text.lower():
                            line = str(number)
                            content = text.strip()[:300]
                            break
        except OSError:
            pass
        record["line"] = line
        record["content"] = content
        record["match"] = "content"
        result.append(record)
    return {"items": result, "total": len(result)}


def read(path):
    data = files.read_text(path)
    if not data.get("ok"):
        return None, data.get("error") or "Не удалось прочитать файл"
    data["path"] = files._abs(path)
    return data, None


def _load_associations():
    try:
        with open(_ASSOC_FILE, encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, ValueError):
        return {}
    assoc = data.get("associations") if isinstance(data, dict) else None
    if not isinstance(assoc, dict):
        return {}
    return {str(k).lower(): v for k, v in assoc.items() if isinstance(v, dict)}


def _save_associations(assoc):
    try:
        _ASSOC_FILE.parent.mkdir(parents=True, exist_ok=True)
        tmp = _ASSOC_FILE.with_name(_ASSOC_FILE.name + ".tmp")
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump({"associations": assoc}, fh, ensure_ascii=False, indent=2)
        os.replace(tmp, _ASSOC_FILE)
    except OSError:
        return False
    return True


def _xdg_default_for(target):
    """Best-effort .desktop-id для exe-цели, чтобы синхронизировать mimeapps."""
    exe = target[4:] if target.startswith("exe:") else ""
    if not exe:
        return ""
    base = os.path.basename(exe).lower()
    roots = [os.path.expanduser("~/.local/share/applications"),
             "/usr/share/applications", "/usr/local/share/applications"]
    for root in roots:
        try:
            names = sorted(os.listdir(root))
        except OSError:
            continue
        for name in names:
            if not name.endswith(".desktop"):
                continue
            try:
                with open(os.path.join(root, name), encoding="utf-8",
                          errors="replace") as fh:
                    text = fh.read(8192)
            except OSError:
                continue
            for line in text.splitlines():
                if not line.startswith("Exec="):
                    continue
                cmd = line[5:].strip().split()[0] if line[5:].strip() else ""
                if os.path.basename(cmd).lower() == base:
                    return name
    return ""


def _sync_mimeapps(ext, target="", delete=False):
    """Пишет xdg-mime default для exe-ассоциаций (внутренние приложения —
    только внутри InfinityOS). Ошибки не фатальны."""
    mime = mimetypes.guess_type("file" + ext)[0]
    if not mime:
        return
    if delete:
        path = os.path.expanduser("~/.config/mimeapps.list")
        try:
            with open(path, encoding="utf-8") as fh:
                lines = fh.readlines()
            kept = [ln for ln in lines if not ln.strip().startswith(mime + "=")]
            if kept != lines:
                with open(path, "w", encoding="utf-8") as fh:
                    fh.writelines(kept)
        except OSError:
            pass
        return
    desktop = _xdg_default_for(target)
    if not desktop:
        return
    try:
        subprocess.run(["xdg-mime", "default", desktop, mime],
                       stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                       stderr=subprocess.DEVNULL, timeout=5)
    except (OSError, subprocess.SubprocessError):
        pass


def association_map():
    return {"associations": _load_associations()}


def set_association(ext, target, method="auto", label="", delete=False):
    """Сохраняет/удаляет ассоциацию расширения. Возвращает (result, error)."""
    ext = (ext or "").strip().lower()
    if ext and not ext.startswith("."):
        ext = "." + ext
    if ext in ("", "."):
        return None, "У файла нет расширения — ассоциацию сохранить нельзя"
    assoc = _load_associations()
    if delete:
        previous = (assoc.pop(ext, None) or {}).get("target", "")
        if str(previous).startswith("exe:"):
            _sync_mimeapps(ext, "system", delete=True)
    else:
        if not target:
            return None, "Приложение не выбрано"
        assoc[ext] = {
            "target": target,
            "method": method or "auto",
            "label": label or target,
        }
        # Внутренние приложения InfinityOS живут только в своём ФМ; писать их
        # в системный mimeapps.list нельзя — .desktop-файла у них нет.
        if target.startswith("exe:"):
            _sync_mimeapps(ext, target)
    if not _save_associations(assoc):
        return None, "Не удалось сохранить ассоциации"
    return {"ok": True, "associations": assoc}, None


def clipboard_set(items, action="copy"):
    if action and action != "copy":
        return None, "Вырезание отключено: файловый менеджер работает только на копирование"
    _CLIPBOARD["items"] = [files._abs(path) for path in (items or [])]
    _CLIPBOARD["action"] = "copy"
    return {"ok": True, "items": list(_CLIPBOARD["items"]), "action": "copy"}, None


def clipboard_get():
    return {"items": list(_CLIPBOARD["items"]), "action": _CLIPBOARD["action"]}


def _copy(source, destination, overwrite=False):
    src = _safe(source)
    dst = files._abs(destination)
    if not src or not os.path.lexists(src) or not files._ok(dst):
        return None, "Источник или назначение недоступны"
    if not files._writable(dst):
        return None, "Запись в этот каталог запрещена"
    parent = os.path.dirname(dst)
    if not os.path.isdir(parent):
        return None, "Папка назначения не существует"
    if os.path.exists(dst):
        if not overwrite:
            return None, "Target exists"
        try:
            if os.path.isdir(dst) and not os.path.islink(dst):
                shutil.rmtree(dst)
            else:
                os.remove(dst)
        except OSError as exc:
            return None, str(exc)
    try:
        if os.path.isdir(src):
            shutil.copytree(src, dst)
        else:
            shutil.copy2(src, dst)
    except (OSError, shutil.Error) as exc:
        return None, str(exc)
    return {"success": True, "destination": dst}, None


def copy(source, destination):
    return _copy(source, destination, overwrite=False)


def paste_item(src, dest_dir, action="copy", force=False):
    if action and action != "copy":
        return None, "Перемещение отключено: файловый менеджер работает только на копирование"
    name = os.path.basename(str(src).rstrip("/\\"))
    if not name:
        return None, "Некорректный источник"
    destination = os.path.join(files._abs(dest_dir), name)
    return _copy(src, destination, overwrite=bool(force))
