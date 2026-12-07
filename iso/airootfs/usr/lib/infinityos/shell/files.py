"""Файловый менеджер Infinity OS: навигация, операции, корзина-карантин.

Только стандартная библиотека, без сетевых профилей, совместного доступа и AI.
Удаление файлов — перемещение в XDG-корзину (~/.local/share/Trash), а не unlink.
"""
import mimetypes
import os
import shutil
import stat
import subprocess
import tarfile
import time
import urllib.parse
import zipfile
from pathlib import Path

from . import core

HOME = Path(os.path.expanduser("~"))
TRASH = Path(os.environ.get("INFINITY_TRASH") or (HOME / ".local/share/Trash"))
TRASH_FILES = TRASH / "files"
TRASH_INFO = TRASH / "info"

DENY_PREFIXES = ("/proc", "/sys", "/dev", "/run/user", "/run/infinityos")
ARCHIVE_EXT = (".zip", ".tar", ".tar.gz", ".tgz", ".tar.xz", ".txz",
               ".tar.zst", ".tzst", ".jar")
TEXT_EXT = {".txt", ".md", ".markdown", ".json", ".jsonc", ".js", ".mjs", ".ts",
            ".tsx", ".jsx", ".css", ".scss", ".html", ".htm", ".xml", ".yml",
            ".yaml", ".toml", ".ini", ".conf", ".cfg", ".log", ".csv", ".tsv",
            ".py", ".sh", ".bash", ".zsh", ".lua", ".c", ".h", ".cpp", ".hpp",
            ".rs", ".go", ".java", ".kt", ".rb", ".php", ".sql", ".desktop",
            ".service", ".svg", ".diff", ".patch"}
IMAGE_EXT = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".svg", ".ico",
             ".avif", ".tif", ".tiff"}
VIDEO_EXT = {".mp4", ".mkv", ".webm", ".avi", ".mov", ".m4v", ".mpg", ".mpeg"}
AUDIO_EXT = {".mp3", ".flac", ".ogg", ".opus", ".wav", ".m4a", ".aac", ".wma"}
BOOK_EXT = {".epub", ".fb2", ".pdf", ".mobi", ".azw3", ".azw", ".djvu", ".cbz"}

ICON_MAP = {
    "image": IMAGE_EXT, "video": VIDEO_EXT, "audio": AUDIO_EXT,
    "book": BOOK_EXT, "archive": set(ARCHIVE_EXT),
}


def _denied(path):
    real = os.path.realpath(path)
    return any(real == p or real.startswith(p + "/") for p in DENY_PREFIXES)


def _abs(path):
    if not path:
        return str(HOME)
    return os.path.abspath(os.path.expanduser(str(path)))


def _ok(path):
    return bool(path) and not _denied(path)


# P1-7: чтение разрешено везде, кроме DENY_PREFIXES, а запись — только в
# домашний каталог, общие каталоги пользователей, съёмные носители и /tmp.
# Дополнительные корни можно добавить через INFINITY_FS_WRITE_ROOTS
# (разделитель — os.pathsep).
_WRITE_ROOTS_DEFAULT = ("/home", "/run/media", "/media", "/mnt", "/tmp")


def _write_roots():
    roots = [str(HOME)]
    extra = os.environ.get("INFINITY_FS_WRITE_ROOTS") or ""
    roots.extend(item for item in extra.split(os.pathsep) if item)
    roots.extend(_WRITE_ROOTS_DEFAULT)
    return [os.path.realpath(root) for root in roots if root]


def _writable(path):
    """Можно ли писать в path: realpath внутри разрешённого корня.

    realpath обязателен: иначе symlink внутри домашнего каталога уводит
    запись в /etc или в чужой home.
    """
    real = os.path.realpath(str(path))
    if _denied(real):
        return False
    for root in _write_roots():
        if real == root or real.startswith(root + os.sep):
            return True
    return False


def _write_denied(path):
    return {"ok": False, "error": (
        "запись разрешена только в домашний каталог, /tmp и съёмные носители: "
        + str(path))}


def _icon_kind(path, is_dir):
    if is_dir:
        return "folder"
    ext = os.path.splitext(path)[1].lower()
    for kind, exts in ICON_MAP.items():
        if ext in exts:
            return kind
    return "file"


def _entry(path, with_stat=True):
    try:
        st = os.stat(path) if with_stat else os.lstat(path)
    except OSError:
        return None
    is_dir = stat.S_ISDIR(st.st_mode)
    name = os.path.basename(path.rstrip(os.sep)) or path
    return {
        "name": name,
        "path": path,
        "dir": is_dir,
        "size": 0 if is_dir else st.st_size,
        "mtime": st.st_mtime,
        "mode": stat.S_IMODE(st.st_mode),
        "hidden": name.startswith("."),
        "kind": _icon_kind(path, is_dir),
        "ext": "" if is_dir else os.path.splitext(name)[1].lower().lstrip("."),
        "symlink": os.path.islink(path),
    }


def quick_access():
    links = [
        ("home", "Домой", HOME),
        ("desktop", "Рабочий стол", HOME / "Desktop"),
        ("documents", "Документы", HOME / "Documents"),
        ("downloads", "Загрузки", HOME / "Downloads"),
        ("pictures", "Изображения", HOME / "Pictures"),
        ("music", "Музыка", HOME / "Music"),
        ("videos", "Видео", HOME / "Videos"),
    ]
    items = []
    for key, label, path in links:
        if os.path.isdir(path):
            items.append({"id": key, "label": label, "path": str(path)})
    items.append({"id": "trash", "label": "Корзина", "path": str(TRASH_FILES), "trash": True})
    return items


def desktop_dir():
    """Реальный каталог рабочего стола (~/Desktop), создаётся при необходимости."""
    target = HOME / "Desktop"
    try:
        target.mkdir(parents=True, exist_ok=True)
    except OSError:
        return str(HOME)
    return str(target)


def desktop_list():
    target = desktop_dir()
    data = list_dir(target, show_hidden=False)
    if data.get("ok"):
        for item in data.get("items") or []:
            item["desktop"] = True
    data["desktop"] = True
    return data


def desktop_create(name, is_dir=False):
    target = desktop_dir()
    return mkdir(target, name) if is_dir else create_file(target, name)


def desktop_transfer(paths, move=False):
    return transfer(paths, desktop_dir(), move=move, overwrite=False)


def list_dir(path, show_hidden=False, sort="name", order="asc", query=""):
    target = _abs(path)
    if not _ok(target) or not os.path.isdir(target):
        return {"ok": False, "error": "каталог недоступен", "path": target}
    items = []
    try:
        with os.scandir(target) as it:
            for entry in it:
                if not show_hidden and entry.name.startswith("."):
                    continue
                item = _entry(entry.path)
                if item:
                    items.append(item)
    except OSError as exc:
        return {"ok": False, "error": str(exc), "path": target}
    q = (query or "").strip().lower()
    if q:
        items = [item for item in items if q in item["name"].lower()]
    reverse = str(order).lower() == "desc"
    if sort == "size":
        items.sort(key=lambda i: (i["dir"] is False, i["size"]), reverse=reverse)
    elif sort == "mtime":
        items.sort(key=lambda i: i["mtime"], reverse=reverse)
    elif sort == "kind":
        items.sort(key=lambda i: (not i["dir"], i["kind"], i["name"].lower()),
                   reverse=reverse)
    else:
        items.sort(key=lambda i: (not i["dir"], i["name"].lower()), reverse=reverse)
    parent = os.path.dirname(target.rstrip(os.sep)) or "/"
    if parent == target:
        parent = ""
    return {"ok": True, "path": target, "parent": parent, "items": items,
            "count": len(items), "writable": os.access(target, os.W_OK)}


def _unique(dest):
    if not os.path.exists(dest):
        return dest
    base, ext = os.path.splitext(dest)
    index = 2
    while os.path.exists(f"{base} ({index}){ext}"):
        index += 1
    return f"{base} ({index}){ext}"


def mkdir(parent, name):
    name = (name or "").strip().strip("/")
    if not name or name in (".", "..") or "/" in name or "\x00" in name:
        return {"ok": False, "error": "некорректное имя"}
    target = os.path.join(_abs(parent), name)
    if not _ok(target):
        return {"ok": False, "error": "путь запрещён"}
    if not _writable(target):
        return _write_denied(target)
    try:
        os.makedirs(target, exist_ok=False)
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": True, "path": target}


def create_file(parent, name):
    name = (name or "").strip().strip("/")
    if not name or name in (".", "..") or "/" in name:
        return {"ok": False, "error": "некорректное имя"}
    target = os.path.join(_abs(parent), name)
    if not _ok(target):
        return {"ok": False, "error": "путь запрещён"}
    if not _writable(target):
        return _write_denied(target)
    try:
        with open(target, "x", encoding="utf-8"):
            pass
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": True, "path": target}


def rename(path, new_name):
    src = _abs(path)
    new_name = (new_name or "").strip()
    if not _ok(src) or not new_name or "/" in new_name or new_name in (".", ".."):
        return {"ok": False, "error": "некорректное имя"}
    if not _writable(src):
        return _write_denied(src)
    if not os.path.lexists(src):
        return {"ok": False, "error": "файл не найден"}
    dst = os.path.join(os.path.dirname(src), new_name)
    if os.path.exists(dst):
        return {"ok": False, "error": "такое имя уже существует"}
    try:
        os.rename(src, dst)
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": True, "path": dst}


def _copy_one(src, dst_dir, overwrite=False):
    base = os.path.basename(src.rstrip(os.sep)) or "item"
    target = os.path.join(dst_dir, base)
    if not overwrite:
        target = _unique(target)
    if os.path.isdir(src) and not os.path.islink(src):
        shutil.copytree(src, target, symlinks=True,
                        ignore=shutil.ignore_patterns(".git", "__pycache__"))
    else:
        shutil.copy2(src, target, follow_symlinks=False)
    return target


def transfer(paths, dest, move=False, overwrite=False):
    dest = _abs(dest)
    if not _ok(dest) or not os.path.isdir(dest):
        return {"ok": False, "error": "каталог назначения недоступен"}
    if not _writable(dest):
        return _write_denied(dest)
    done, errors = [], []
    for raw in paths or []:
        src = _abs(raw)
        if not _ok(src) or not os.path.lexists(src):
            errors.append({"path": src, "error": "не найден"})
            continue
        if move and not _writable(src):
            errors.append({"path": src, "error": "перемещение из этого места запрещено"})
            continue
        if os.path.isdir(src):
            real_src = os.path.realpath(src)
            real_dst = os.path.realpath(dest)
            if real_dst == real_src or real_dst.startswith(real_src + os.sep):
                errors.append({"path": src, "error": "нельзя вложить каталог в себя"})
                continue
        try:
            if move:
                base = os.path.basename(src.rstrip(os.sep))
                target = os.path.join(dest, base)
                if os.path.exists(target) and not overwrite:
                    target = _unique(target)
                shutil.move(src, target)
                done.append(target)
            else:
                done.append(_copy_one(src, dest, overwrite))
        except (OSError, shutil.Error) as exc:
            errors.append({"path": src, "error": str(exc)})
    return {"ok": not errors, "done": done, "errors": errors}


def _trash_info_path(name):
    return TRASH_INFO / (name + ".trashinfo")


def _trash_name(path):
    base = os.path.basename(path.rstrip(os.sep)) or "item"
    candidate = base
    index = 2
    while (TRASH_FILES / candidate).exists() or _trash_info_path(candidate).exists():
        root, ext = os.path.splitext(base)
        candidate = f"{root}.{index}{ext}"
        index += 1
    return candidate


def delete(paths):
    TRASH_FILES.mkdir(parents=True, exist_ok=True)
    TRASH_INFO.mkdir(parents=True, exist_ok=True)
    moved, errors = [], []
    for raw in paths or []:
        src = _abs(raw)
        if not _ok(src) or not os.path.lexists(src):
            errors.append({"path": src, "error": "не найден"})
            continue
        if not _writable(src):
            errors.append({"path": src, "error": "удаление из этого места запрещено"})
            continue
        if src == str(HOME) or src == "/":
            errors.append({"path": src, "error": "нельзя переместить в корзину"})
            continue
        name = _trash_name(src)
        target = TRASH_FILES / name
        info = _trash_info_path(name)
        try:
            info.write_text("[Trash Info]\nPath={}\nDeletionDate={}\n".format(
                urllib.parse.quote(src), time.strftime("%Y-%m-%dT%H:%M:%S")),
                encoding="utf-8")
            shutil.move(src, str(target))
            moved.append({"path": src, "trash": str(target)})
        except (OSError, shutil.Error) as exc:
            try:
                info.unlink()
            except OSError:
                pass
            errors.append({"path": src, "error": str(exc)})
    return {"ok": not errors, "moved": moved, "errors": errors}


def _trash_original(name):
    info = _trash_info_path(name)
    try:
        for line in info.read_text(encoding="utf-8").splitlines():
            if line.startswith("Path="):
                return urllib.parse.unquote(line[5:])
    except OSError:
        pass
    return ""


def trash_list():
    TRASH_FILES.mkdir(parents=True, exist_ok=True)
    items = []
    try:
        names = os.listdir(TRASH_FILES)
    except OSError:
        names = []
    for name in sorted(names):
        path = TRASH_FILES / name
        item = _entry(str(path))
        if not item:
            continue
        item["original"] = _trash_original(name)
        item["trash_name"] = name
        items.append(item)
    total = sum(item["size"] for item in items if not item["dir"])
    return {"ok": True, "items": items, "count": len(items), "size": total}


def trash_restore(names=None):
    restored, errors = [], []
    targets = names if names else [p.name for p in TRASH_FILES.iterdir()] if TRASH_FILES.is_dir() else []
    for name in targets:
        src = TRASH_FILES / os.path.basename(str(name))
        if not src.exists():
            errors.append({"name": name, "error": "не найден"})
            continue
        original = _trash_original(os.path.basename(str(name)))
        if not original or not _ok(original):
            errors.append({"name": name, "error": "неизвестный исходный путь"})
            continue
        if not _writable(original):
            errors.append({"name": name, "error": "восстановление в это место запрещено"})
            continue
        os.makedirs(os.path.dirname(original), exist_ok=True)
        target = _unique(original)
        try:
            shutil.move(str(src), target)
            try:
                _trash_info_path(os.path.basename(str(name))).unlink()
            except OSError:
                pass
            restored.append(target)
        except (OSError, shutil.Error) as exc:
            errors.append({"name": name, "error": str(exc)})
    return {"ok": not errors, "restored": restored, "errors": errors}


def trash_empty():
    removed = 0
    for folder in (TRASH_FILES, TRASH_INFO):
        if not folder.is_dir():
            continue
        for child in folder.iterdir():
            try:
                if child.is_dir() and not child.is_symlink():
                    shutil.rmtree(child)
                else:
                    child.unlink()
                removed += 1
            except OSError:
                pass
    return {"ok": True, "removed": removed}


def search(root, query, content=False, max_results=300):
    root = _abs(root)
    query = (query or "").strip()
    if not _ok(root) or not os.path.isdir(root) or not query:
        return {"ok": False, "error": "нужен каталог и запрос", "items": []}
    low = query.lower()
    results = []
    started = time.time()
    for current, dirs, files in os.walk(root):
        dirs[:] = [d for d in dirs if not d.startswith(".") and d not in ("node_modules", "__pycache__")]
        if time.time() - started > 20:
            break
        for name in dirs + files:
            full = os.path.join(current, name)
            try:
                if len(results) >= max_results:
                    raise StopIteration
                if low in name.lower():
                    item = _entry(full)
                    if item:
                        results.append(item)
                elif content and name.lower().endswith(tuple(TEXT_EXT)):
                    try:
                        if os.path.getsize(full) < 2 * 1024 * 1024:
                            with open(full, "r", encoding="utf-8", errors="ignore") as fh:
                                if low in fh.read().lower():
                                    item = _entry(full)
                                    if item:
                                        item["match"] = "content"
                                        results.append(item)
                    except OSError:
                        pass
            except StopIteration:
                break
        else:
            continue
        break
    return {"ok": True, "items": results, "count": len(results), "truncated": len(results) >= max_results}


def properties(path):
    target = _abs(path)
    if not _ok(target) or not os.path.lexists(target):
        return {"ok": False, "error": "файл не найден"}
    item = _entry(target)
    if not item:
        return {"ok": False, "error": "нет доступа"}
    if item["dir"]:
        total, files, dirs = 0, 0, 0
        try:
            for current, subdirs, names in os.walk(target):
                dirs += len(subdirs)
                files += len(names)
                for name in names:
                    try:
                        total += os.path.getsize(os.path.join(current, name))
                    except OSError:
                        pass
        except OSError:
            pass
        item.update({"size": total, "files": files, "dirs": dirs})
    else:
        item.update({"files": 1, "dirs": 0})
    item["mime"] = mimetypes.guess_type(target)[0] or "application/octet-stream"
    item["ext"] = os.path.splitext(target)[1].lower().lstrip(".")
    return {"ok": True, **item}


def batch_rename(paths, find="", replace="", prefix="", suffix="", numbering=False):
    renamed, errors = [], []
    index = 1
    for raw in paths or []:
        src = _abs(raw)
        if not _ok(src) or not os.path.lexists(src):
            continue
        if not _writable(src):
            errors.append({"path": src, "error": "переименование здесь запрещено"})
            continue
        directory = os.path.dirname(src)
        name = os.path.basename(src)
        stem, ext = os.path.splitext(name)
        new_stem = stem.replace(find, replace) if find else stem
        new_stem = prefix + new_stem + suffix
        if numbering:
            new_stem = f"{new_stem}{index:03d}"
            index += 1
        dst = os.path.join(directory, new_stem + ext)
        if dst == src:
            continue
        if os.path.exists(dst):
            errors.append({"path": src, "error": "имя занято"})
            continue
        try:
            os.rename(src, dst)
            renamed.append(dst)
        except OSError as exc:
            errors.append({"path": src, "error": str(exc)})
    return {"ok": not errors, "renamed": renamed, "errors": errors}


def read_text(path, limit=512 * 1024):
    target = _abs(path)
    if not _ok(target) or not os.path.isfile(target):
        return {"ok": False, "error": "файл не найден"}
    if os.path.splitext(target)[1].lower() not in TEXT_EXT:
        return {"ok": False, "error": "это не текстовый файл"}
    try:
        with open(target, "r", encoding="utf-8", errors="replace") as fh:
            data = fh.read(limit)
        return {"ok": True, "content": data, "size": os.path.getsize(target),
                "truncated": os.path.getsize(target) > limit}
    except OSError as exc:
        return {"ok": False, "error": str(exc)}


def write_text(path, content):
    target = _abs(path)
    if not _ok(target):
        return {"ok": False, "error": "путь запрещён"}
    if not _writable(target):
        return _write_denied(target)
    try:
        with open(target, "w", encoding="utf-8") as fh:
            fh.write(content or "")
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": True, "path": target}


def archive_preview(path):
    target = _abs(path)
    if not _ok(target) or not os.path.isfile(target):
        return {"ok": False, "error": "архив не найден"}
    low = target.lower()
    entries = []
    try:
        if low.endswith((".zip", ".jar")):
            with zipfile.ZipFile(target) as zf:
                for info in zf.infolist()[:500]:
                    entries.append({"name": info.filename, "size": info.file_size,
                                    "dir": info.is_dir()})
        elif tarfile.is_tarfile(target):
            with tarfile.open(target) as tf:
                for member in tf.getmembers()[:500]:
                    entries.append({"name": member.name, "size": member.size,
                                    "dir": member.isdir()})
        else:
            return {"ok": False, "error": "формат архива не поддерживается"}
    except (OSError, zipfile.BadZipFile, tarfile.TarError) as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": True, "items": entries, "count": len(entries)}


def _safe_extract_member(dest, name):
    real_dest = os.path.realpath(dest)
    target = os.path.realpath(os.path.join(dest, name))
    return target == real_dest or target.startswith(real_dest + os.sep)


def extract(path, dest=""):
    target = _abs(path)
    if not _ok(target) or not os.path.isfile(target):
        return {"ok": False, "error": "архив не найден"}
    dest = _abs(dest) if dest else os.path.join(os.path.dirname(target),
                                                os.path.splitext(os.path.basename(target))[0])
    if not _ok(dest):
        return {"ok": False, "error": "путь распаковки запрещён"}
    if not _writable(dest):
        return _write_denied(dest)
    os.makedirs(dest, exist_ok=True)
    low = target.lower()
    try:
        if low.endswith((".zip", ".jar")):
            with zipfile.ZipFile(target) as zf:
                for info in zf.infolist():
                    if not _safe_extract_member(dest, info.filename):
                        return {"ok": False, "error": "небезопасный путь в архиве"}
                zf.extractall(dest)
        elif tarfile.is_tarfile(target):
            with tarfile.open(target) as tf:
                for member in tf.getmembers():
                    if not _safe_extract_member(dest, member.name):
                        return {"ok": False, "error": "небезопасный путь в архиве"}
                tf.extractall(dest)
        else:
            return {"ok": False, "error": "формат архива не поддерживается"}
    except (OSError, zipfile.BadZipFile, tarfile.TarError) as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": True, "path": dest}


def compress(paths, dest_dir, name="archive.zip"):
    dest_dir = _abs(dest_dir)
    if not _ok(dest_dir) or not os.path.isdir(dest_dir):
        return {"ok": False, "error": "каталог недоступен"}
    if not _writable(dest_dir):
        return _write_denied(dest_dir)
    name = os.path.basename((name or "archive.zip").strip()) or "archive.zip"
    if not name.endswith(".zip"):
        name += ".zip"
    target = _unique(os.path.join(dest_dir, name))
    try:
        with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as zf:
            for raw in paths or []:
                src = _abs(raw)
                if not _ok(src) or not os.path.exists(src):
                    continue
                if os.path.isdir(src):
                    for current, _dirs, files in os.walk(src):
                        for file_name in files:
                            full = os.path.join(current, file_name)
                            zf.write(full, os.path.relpath(full, os.path.dirname(src)))
                else:
                    zf.write(src, os.path.basename(src))
    except (OSError, zipfile.BadZipFile) as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": True, "path": target}


def disks():
    items = []
    try:
        with open("/proc/mounts", "r", encoding="utf-8") as fh:
            for line in fh:
                fields = line.split()
                if len(fields) < 3:
                    continue
                device, mount, fstype = fields[0], fields[1], fields[2]
                if not device.startswith("/dev/"):
                    continue
                if fstype in ("squashfs", "proc", "sysfs", "tmpfs", "devtmpfs"):
                    continue
                mount = mount.replace("\\040", " ")
                try:
                    usage = shutil.disk_usage(mount)
                except OSError:
                    usage = None
                items.append({
                    "device": device, "mount": mount, "fstype": fstype,
                    "total": usage.total if usage else 0,
                    "free": usage.free if usage else 0,
                    "used": usage.used if usage else 0,
                })
    except OSError:
        pass
    if not any(item["mount"] == "/" for item in items):
        try:
            usage = shutil.disk_usage("/")
            items.insert(0, {"device": "/", "mount": "/", "fstype": "root",
                             "total": usage.total, "free": usage.free, "used": usage.used})
        except OSError:
            pass
    return {"ok": True, "items": items}


def open_target(path):
    target = _abs(path)
    if not os.path.lexists(target):
        return {"ok": False, "error": "файл не найден"}
    import subprocess
    try:
        subprocess.Popen(["infinity-open", "--open-file", target],
                         stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                         stderr=subprocess.DEVNULL, start_new_session=True)
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": True}


def open_with(path, app_id):
    """Открывает файл в выбранном приложении («Открыть с помощью»)."""
    target = _abs(path)
    if not os.path.lexists(target):
        return {"ok": False, "error": "файл не найден"}
    if not app_id:
        return {"ok": False, "error": "приложение не выбрано"}
    try:
        app = core.launch_app_with(app_id, target)
    except KeyError:
        return {"ok": False, "error": "приложение не найдено"}
    except (OSError, ValueError, subprocess.SubprocessError) as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": True, "app": app.get("name") or app_id}


def open_terminal(path):
    target = _abs(path)
    if not os.path.isdir(target):
        target = os.path.dirname(target)
    import subprocess
    try:
        subprocess.Popen(["foot", "--working-directory", target],
                         stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                         stderr=subprocess.DEVNULL, start_new_session=True)
        core.watch_new_floating()
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": True}


# ---------------------------------------------------------------- буфер обмена

_CLIPBOARD = {"mode": "", "paths": []}


def clipboard(mode=None, paths=None):
    if mode is not None:
        _CLIPBOARD["mode"] = mode if mode in ("copy", "cut") else ""
        _CLIPBOARD["paths"] = [_abs(p) for p in (paths or [])]
    return {"ok": True, "mode": _CLIPBOARD["mode"], "paths": list(_CLIPBOARD["paths"])}


def paste(dest):
    if not _CLIPBOARD["paths"]:
        return {"ok": False, "error": "буфер пуст"}
    result = transfer(_CLIPBOARD["paths"], dest, move=_CLIPBOARD["mode"] == "cut")
    if _CLIPBOARD["mode"] == "cut" and result["ok"]:
        _CLIPBOARD["paths"] = []
        _CLIPBOARD["mode"] = ""
    return result


def thumbnail(path):
    """Без Pillow: возвращаем сам файл для картинок, иконку — для остальных."""
    target = _abs(path)
    if _ok(target) and os.path.isfile(target):
        ext = os.path.splitext(target)[1].lower()
        if ext in IMAGE_EXT:
            return target
    return ""
