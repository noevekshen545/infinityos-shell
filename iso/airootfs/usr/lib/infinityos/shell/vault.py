"""Encrypted password vault for InfinityOS.

Primary backend: GnuPG symmetric encryption (AES-256, SHA-512 S2K, no agent
cache).  The vault is a single OpenPGP file and the master password is only
kept in process memory while the vault is unlocked.  GnuPG is a small, mature
CLI tool and is already part of the live image.

A python-cryptography AES-256-GCM file is kept as a fallback for systems
without gpg and for migrating vaults created by older InfinityOS builds.
"""
from __future__ import annotations

import base64
import hashlib
import json
import os
import re
import secrets
import shutil
import string
import subprocess
import threading
import time
import uuid
from pathlib import Path

from . import core

DATA_DIR = core.DATA_DIR / "vault"
VAULT_FILE = DATA_DIR / "vault.gpg"
LEGACY_FILE = DATA_DIR / "vault.json"
SETTINGS_FILE = DATA_DIR / "settings.json"
GNUPG_HOME = DATA_DIR / "gnupg"
DEFAULT_LOCK_AFTER = 600
MIN_LOCK_AFTER = 60
MAX_LOCK_AFTER = 86400

_PASSWORD: str | None = None
_ENTRIES: list[dict] = []
_VAULT_LOCK = threading.RLock()
_LAST = 0.0


# ─────────────────────────── common helpers ───────────────────────────
def _b64(data: bytes) -> str:
    return base64.b64encode(data).decode("ascii")


def _unb64(text: str) -> bytes:
    return base64.b64decode(str(text or "").encode("ascii"))


def _gpg() -> str | None:
    if os.name != "posix":
        return None
    return shutil.which("gpg") or shutil.which("gpg2")


def backend() -> str:
    return "gpg" if _gpg() else "aes"


def _mkdir_private(path: Path) -> None:
    path.mkdir(parents=True, exist_ok=True)
    try:
        os.chmod(path, 0o700)
    except OSError:
        pass


def _write_private(path: Path, data: bytes) -> None:
    _mkdir_private(path.parent)
    tmp = path.parent / (path.name + ".tmp")
    with open(tmp, "wb") as handle:
        handle.write(data)
    try:
        os.chmod(tmp, 0o600)
    except OSError:
        pass
    os.replace(tmp, path)


def _read_private(path: Path) -> bytes | None:
    try:
        return path.read_bytes()
    except OSError:
        return None


# ─────────────────────────── settings / auto-lock ───────────────────────────
def _settings() -> dict:
    try:
        data = json.loads(SETTINGS_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        data = {}
    return data if isinstance(data, dict) else {}


def _lock_after() -> int:
    try:
        value = int(_settings().get("auto_lock") or DEFAULT_LOCK_AFTER)
    except (TypeError, ValueError):
        value = DEFAULT_LOCK_AFTER
    return max(MIN_LOCK_AFTER, min(MAX_LOCK_AFTER, value))


def settings() -> dict:
    return {
        "ok": True,
        "auto_lock": _lock_after(),
        "min_auto_lock": MIN_LOCK_AFTER,
        "max_auto_lock": MAX_LOCK_AFTER,
        "backend": backend(),
        "gpg": bool(_gpg()),
        "gpg_path": _gpg() or "",
        "vault_path": str(VAULT_FILE if _gpg() else LEGACY_FILE),
    }


def save_settings(payload: dict) -> dict:
    if not isinstance(payload, dict):
        return {"ok": False, "error": "ожидается объект настроек"}
    try:
        value = int(payload.get("auto_lock") or DEFAULT_LOCK_AFTER)
    except (TypeError, ValueError):
        return {"ok": False, "error": "некорректный интервал автоблокировки"}
    value = max(MIN_LOCK_AFTER, min(MAX_LOCK_AFTER, value))
    _mkdir_private(DATA_DIR)
    _write_private(SETTINGS_FILE, json.dumps(
        {"auto_lock": value}, ensure_ascii=False, indent=2).encode("utf-8"))
    return {"ok": True, "settings": settings()}


def _touch() -> None:
    global _LAST
    _LAST = time.time()


def _maybe_lock() -> None:
    global _PASSWORD, _ENTRIES
    if _PASSWORD is not None and _LAST and time.time() - _LAST > _lock_after():
        _PASSWORD = None
        _ENTRIES = []


# ─────────────────────────── GnuPG backend ───────────────────────────
def _gpg_env() -> dict:
    env = os.environ.copy()
    env["GNUPGHOME"] = str(GNUPG_HOME)
    env["LC_ALL"] = "C"
    return env


def _gpg_common() -> list[str]:
    exe = _gpg()
    if not exe:
        raise ValueError("gpg не установлен")
    _mkdir_private(GNUPG_HOME)
    return [
        exe, "--batch", "--yes", "--quiet", "--no-tty",
        "--pinentry-mode", "loopback", "--no-symkey-cache",
        "--homedir", str(GNUPG_HOME),
    ]


def _gpg_run(extra: list[str], payload: bytes | None, password: str,
             output: str | None = None) -> bytes:
    if len(password) > 512:
        raise ValueError("Пароль слишком длинный")
    read_fd, write_fd = os.pipe()
    try:
        os.write(write_fd, (password + "\n").encode("utf-8"))
    finally:
        os.close(write_fd)
    command = _gpg_common() + ["--passphrase-fd", str(read_fd)] + extra
    if output is not None:
        command += ["--output", output]
    try:
        proc = subprocess.run(
            command,
            input=payload,
            capture_output=True,
            timeout=120,
            pass_fds=(read_fd,),
            env=_gpg_env(),
        )
    except (OSError, subprocess.SubprocessError) as exc:
        raise ValueError(str(exc)) from exc
    finally:
        os.close(read_fd)
    if proc.returncode != 0:
        message = (proc.stderr or b"").decode("utf-8", "replace").strip()
        raise ValueError(message or "GnuPG не смог обработать хранилище")
    return proc.stdout or b""


def _gpg_encrypt(entries: list[dict], password: str) -> None:
    payload = json.dumps(
        {"version": 2, "backend": "gpg", "entries": entries, "updated": time.time()},
        ensure_ascii=False,
    ).encode("utf-8")
    tmp = VAULT_FILE.parent / (VAULT_FILE.name + ".tmp")
    try:
        _gpg_run([
            "--symmetric", "--cipher-algo", "AES256",
            "--s2k-mode", "3", "--s2k-digest-algo", "SHA512",
            "--s2k-count", "65011712",
        ], payload, password, output=str(tmp))
        try:
            os.chmod(tmp, 0o600)
        except OSError:
            pass
        os.replace(tmp, VAULT_FILE)
    finally:
        try:
            if tmp.exists():
                tmp.unlink()
        except OSError:
            pass


def _gpg_decrypt(password: str) -> list[dict]:
    payload = _gpg_run(["--decrypt", str(VAULT_FILE)], None, password)
    data = json.loads(payload.decode("utf-8"))
    if isinstance(data, dict):
        entries = data.get("entries")
    elif isinstance(data, list):
        entries = data
    else:
        entries = None
    if not isinstance(entries, list):
        raise ValueError("повреждённый список записей")
    return [item for item in entries if isinstance(item, dict)]


# ─────────────────────────── AES fallback / legacy ───────────────────────────
def _derive(password: str, salt: bytes, n: int = 16384) -> bytes:
    return hashlib.scrypt(str(password).encode("utf-8"), salt=salt,
                          n=max(1024, int(n)), r=8, p=1, dklen=32)


def _aes():
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    return AESGCM


def _legacy_read() -> dict | None:
    payload = _read_private(LEGACY_FILE)
    if payload is None:
        return None
    try:
        data = json.loads(payload.decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        return None
    return data if isinstance(data, dict) else None


def _legacy_complete() -> bool:
    data = _legacy_read()
    return bool(data and data.get("salt") and data.get("nonce") and data.get("data"))


def _legacy_decrypt(password: str) -> list[dict]:
    data = _legacy_read()
    if not data:
        raise ValueError("хранилище не найдено")
    key = _derive(password, _unb64(data.get("salt") or ""), int(data.get("n") or 16384))
    payload = _aes()(key).decrypt(
        _unb64(data.get("nonce") or ""),
        _unb64(data.get("data") or ""),
        None,
    )
    entries = json.loads(payload.decode("utf-8"))
    if not isinstance(entries, list):
        raise ValueError("повреждённый список записей")
    return [item for item in entries if isinstance(item, dict)]


def _legacy_encrypt(entries: list[dict], password: str) -> None:
    salt = secrets.token_bytes(16)
    nonce = secrets.token_bytes(12)
    key = _derive(password, salt)
    payload = json.dumps(entries, ensure_ascii=False).encode("utf-8")
    ciphertext = _aes()(key).encrypt(nonce, payload, None)
    _write_private(LEGACY_FILE, json.dumps({
        "version": 1,
        "kdf": "scrypt",
        "n": 16384,
        "salt": _b64(salt),
        "nonce": _b64(nonce),
        "data": _b64(ciphertext),
        "updated": time.time(),
    }, ensure_ascii=False, indent=2).encode("utf-8"))


def _encrypt_current() -> None:
    if _PASSWORD is None:
        raise ValueError("хранилище заблокировано")
    if _gpg():
        _gpg_encrypt(_ENTRIES, _PASSWORD)
    else:
        _legacy_encrypt(_ENTRIES, _PASSWORD)


# ─────────────────────────── entry helpers ───────────────────────────
def _strength(password: str) -> int:
    if not password:
        return 0
    classes = sum((
        any(char.islower() for char in password),
        any(char.isupper() for char in password),
        any(char.isdigit() for char in password),
        any(not char.isalnum() for char in password),
    ))
    if len(password) >= 16 and classes >= 3:
        return 4
    if len(password) >= 12 and classes >= 2:
        return 3
    if len(password) >= 8 and classes >= 2:
        return 2
    if len(password) >= 6:
        return 1
    return 0


def _metadata(entry: dict, reused: set[str]) -> dict:
    password = str(entry.get("password") or "")
    return {
        "id": str(entry.get("id") or ""),
        "title": str(entry.get("title") or ""),
        "username": str(entry.get("username") or ""),
        "url": str(entry.get("url") or ""),
        "tags": [str(x) for x in (entry.get("tags") or []) if str(x).strip()],
        "favorite": bool(entry.get("favorite")),
        "has_password": bool(password),
        "strength": _strength(password),
        "weak": bool(password) and _strength(password) <= 1,
        "reused": bool(password) and password in reused,
        "has_totp": bool(str(entry.get("totp_secret") or "").strip()),
        "updated": float(entry.get("updated") or 0),
        "created": float(entry.get("created") or 0),
    }


def _security_summary(entries: list[dict]) -> dict:
    seen: dict[str, int] = {}
    for entry in entries:
        password = str(entry.get("password") or "")
        if password:
            seen[password] = seen.get(password, 0) + 1
    reused = {password for password, count in seen.items() if count > 1}
    weak = sum(1 for entry in entries if _strength(str(entry.get("password") or "")) <= 1)
    favorites = sum(1 for entry in entries if entry.get("favorite"))
    old = sum(1 for entry in entries
              if entry.get("updated") and time.time() - float(entry["updated"]) > 180 * 86400)
    return {
        "total": len(entries),
        "favorites": favorites,
        "weak": weak,
        "reused": sum(1 for entry in entries if str(entry.get("password") or "") in reused),
        "old": old,
        "reused_groups": len(reused),
    }


def _vault_exists() -> bool:
    if _gpg() and VAULT_FILE.is_file() and VAULT_FILE.stat().st_size > 0:
        return True
    return _legacy_complete()


# ─────────────────────────── public API ───────────────────────────
def status() -> dict:
    _maybe_lock()
    gpg = _gpg()
    return {
        "ok": True,
        "exists": _vault_exists(),
        "incomplete": _legacy_read() is not None and not _legacy_complete(),
        "unlocked": _PASSWORD is not None,
        "count": len(_ENTRIES),
        "autolock_seconds": _lock_after(),
        "remaining": max(0, int(_lock_after() - (time.time() - _LAST))) if _PASSWORD else 0,
        "backend": "gpg" if gpg else "aes",
        "gpg": bool(gpg),
        "gpg_path": gpg or "",
        "legacy": _legacy_complete() and not (VAULT_FILE.is_file() and VAULT_FILE.stat().st_size > 0),
    }


def create(password: str) -> dict:
    global _PASSWORD, _ENTRIES
    if _vault_exists():
        return {"ok": False, "error": "хранилище уже существует"}
    if len(str(password or "")) < 8:
        return {"ok": False, "error": "мастер-пароль должен быть не короче 8 символов"}
    if len(str(password or "")) > 512:
        return {"ok": False, "error": "мастер-пароль слишком длинный"}
    if _legacy_read() is not None:
        try:
            LEGACY_FILE.unlink()
        except OSError:
            pass
    _PASSWORD = str(password)
    _ENTRIES = []
    try:
        _encrypt_current()
    except Exception as exc:  # noqa: BLE001 — report the real reason
        _PASSWORD = None
        _ENTRIES = []
        try:
            if VAULT_FILE.exists():
                VAULT_FILE.unlink()
        except OSError:
            pass
        return {"ok": False, "error": str(exc)}
    _touch()
    return {"ok": True, "status": status()}


def unlock(password: str) -> dict:
    global _PASSWORD, _ENTRIES
    password = str(password or "")
    if len(password) > 512:
        return {"ok": False, "error": "Пароль слишком длинный"}
    if not _vault_exists():
        return {"ok": False, "error": "хранилище не создано или повреждено"}
    if _gpg() and VAULT_FILE.is_file() and VAULT_FILE.stat().st_size > 0:
        try:
            entries = _gpg_decrypt(password)
        except Exception:
            return {"ok": False, "error": "неверный мастер-пароль"}
        _PASSWORD = password
        _ENTRIES = entries
        _touch()
        return {"ok": True, "status": status()}
    try:
        entries = _legacy_decrypt(password)
    except Exception:
        return {"ok": False, "error": "неверный мастер-пароль"}
    _PASSWORD = password
    _ENTRIES = entries
    _touch()
    if _gpg():
        try:
            _gpg_encrypt(_ENTRIES, _PASSWORD)
            LEGACY_FILE.unlink(missing_ok=True)
        except Exception as exc:  # noqa: BLE001
            return {"ok": False, "error": "не удалось перенести хранилище в GnuPG: %s" % exc}
    return {"ok": True, "status": status(), "migrated": bool(_gpg())}


def lock() -> dict:
    global _PASSWORD, _ENTRIES
    _PASSWORD = None
    _ENTRIES = []
    return {"ok": True, "status": status()}


def entries(query: str = "") -> dict:
    _maybe_lock()
    if _PASSWORD is None:
        return {"ok": False, "error": "хранилище заблокировано"}
    seen: dict[str, int] = {}
    for entry in _ENTRIES:
        password = str(entry.get("password") or "")
        if password:
            seen[password] = seen.get(password, 0) + 1
    reused = {password for password, count in seen.items() if count > 1}
    needle = str(query or "").strip().lower()
    rows = [_metadata(entry, reused) for entry in _ENTRIES]
    if needle:
        rows = [
            row for row in rows
            if needle in " ".join([
                row["title"], row["username"], row["url"], " ".join(row["tags"]),
            ]).lower()
        ]
    rows.sort(key=lambda row: (not row["favorite"], row["title"].lower()))
    return {
        "ok": True,
        "entries": rows,
        "count": len(rows),
        "security": _security_summary(_ENTRIES),
    }


def get(entry_id: str) -> dict:
    _maybe_lock()
    if _PASSWORD is None:
        return {"ok": False, "error": "хранилище заблокировано"}
    entry = next((item for item in _ENTRIES if item.get("id") == entry_id), None)
    if not entry:
        return {"ok": False, "error": "запись не найдена"}
    return {"ok": True, "entry": entry}


def totp(entry_id: str) -> dict:
    """Return the current TOTP code for one vault entry."""
    _maybe_lock()
    if _PASSWORD is None:
        return {"ok": False, "error": "хранилище заблокировано"}
    entry = next((item for item in _ENTRIES if item.get("id") == entry_id), None)
    if not entry:
        return {"ok": False, "error": "запись не найдена"}
    secret = str(entry.get("totp_secret") or "").strip()
    if secret == "":
        return {"ok": False, "error": "у записи нет TOTP-секрета"}
    from . import tools
    return tools.totp(secret)


def save(payload: dict) -> dict:
    _maybe_lock()
    if _PASSWORD is None:
        return {"ok": False, "error": "хранилище заблокировано"}
    if not isinstance(payload, dict):
        return {"ok": False, "error": "ожидается объект записи"}
    title = str(payload.get("title") or "").strip()
    if not title:
        return {"ok": False, "error": "нужно название записи"}
    entry_id = str(payload.get("id") or "").strip() or uuid.uuid4().hex
    old = next((item for item in _ENTRIES if item.get("id") == entry_id), {})
    totp_source = payload["totp_secret"] if "totp_secret" in payload else old.get("totp_secret", "")
    totp_secret = re.sub(r"[\s-]+", "", str(totp_source or "")).upper()
    if totp_secret and not re.fullmatch(r"[A-Z2-7]+=*", totp_secret):
        return {"ok": False, "error": "TOTP-секрет должен быть в Base32"}
    entry = {
        "id": entry_id,
        "title": title[:200],
        "username": str(payload.get("username") or "")[:300],
        "password": str(payload.get("password") or "")[:2000],
        "url": str(payload.get("url") or "")[:1000],
        "notes": str(payload.get("notes") or "")[:8000],
        "tags": [str(x)[:40] for x in (payload.get("tags") or []) if str(x).strip()][:20],
        "totp_secret": totp_secret[:256],
        "favorite": bool(payload.get("favorite", old.get("favorite", False))),
        "updated": time.time(),
        "created": float(old.get("created") or time.time()),
    }
    replaced = False
    for index, item in enumerate(_ENTRIES):
        if item.get("id") == entry_id:
            _ENTRIES[index] = entry
            replaced = True
            break
    if not replaced:
        _ENTRIES.append(entry)
    try:
        _encrypt_current()
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, "error": str(exc)}
    _touch()
    return {"ok": True, "entry": entry}


def delete(entry_id: str) -> dict:
    global _ENTRIES
    _maybe_lock()
    if _PASSWORD is None:
        return {"ok": False, "error": "хранилище заблокировано"}
    before = len(_ENTRIES)
    _ENTRIES = [item for item in _ENTRIES if item.get("id") != entry_id]
    if len(_ENTRIES) == before:
        return {"ok": False, "error": "запись не найдена"}
    try:
        _encrypt_current()
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, "error": str(exc)}
    _touch()
    return {"ok": True}


def export_backup(target: str = "") -> dict:
    """Copy the encrypted vault file to an explicit backup path."""
    with _VAULT_LOCK:
        source = VAULT_FILE if VAULT_FILE.is_file() else LEGACY_FILE if LEGACY_FILE.is_file() else None
        if source is None:
            return {"ok": False, "error": "хранилище ещё не создано"}
        suffix = ".gpg" if source == VAULT_FILE else ".json"
        if not str(target or "").strip():
            documents = Path.home() / "Documents"
            documents.mkdir(parents=True, exist_ok=True)
            target = str(documents / ("infinityos-vault-%s%s" % (
                time.strftime("%Y%m%d-%H%M%S"), suffix)))
        destination = Path(str(target)).expanduser()
        if destination.is_dir():
            destination = destination / ("infinityos-vault-" + time.strftime("%Y%m%d-%H%M%S") + suffix)
        try:
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source, destination)
            os.chmod(destination, 0o600)
        except OSError as exc:
            return {"ok": False, "error": str(exc)}
        return {"ok": True, "path": str(destination), "backend": backend(),
                "bytes": destination.stat().st_size}


def import_backup(source: str) -> dict:
    """Replace the vault with an encrypted backup, keeping the old file."""
    with _VAULT_LOCK:
        path = Path(str(source or "")).expanduser()
        if not path.is_file():
            return {"ok": False, "error": "файл резервной копии не найден"}
        try:
            data = path.read_bytes()
        except OSError as exc:
            return {"ok": False, "error": str(exc)}
        if not data:
            return {"ok": False, "error": "файл резервной копии пуст"}
        legacy = path.suffix.lower() == ".json"
        if legacy:
            try:
                parsed = json.loads(data.decode("utf-8"))
            except (UnicodeDecodeError, ValueError):
                return {"ok": False, "error": "это не JSON-хранилище InfinityOS"}
            if not isinstance(parsed, dict) or not isinstance(parsed.get("entries"), list):
                return {"ok": False, "error": "в файле нет списка записей"}
        else:
            head = data[:200]
            if b"BEGIN PGP" not in head and not (head and head[0] & 0x80):
                return {"ok": False, "error": "это не зашифрованный файл GnuPG"}
        current = VAULT_FILE if VAULT_FILE.is_file() else LEGACY_FILE if LEGACY_FILE.is_file() else None
        if current is not None:
            try:
                shutil.copy2(current, current.with_suffix(current.suffix + ".bak-%s" % int(time.time())))
            except OSError:
                pass
        try:
            _write_private(VAULT_FILE if not legacy else LEGACY_FILE, data)
            if legacy:
                VAULT_FILE.unlink(missing_ok=True)
            else:
                LEGACY_FILE.unlink(missing_ok=True)
        except OSError as exc:
            return {"ok": False, "error": str(exc)}
        global _PASSWORD, _ENTRIES
        _PASSWORD = None
        _ENTRIES = []
        return {"ok": True, "path": str(path), "locked": True,
                "backend": "aes" if legacy else backend()}


def change_password(old: str, new: str) -> dict:
    global _PASSWORD
    if len(str(new or "")) < 8:
        return {"ok": False, "error": "новый пароль должен быть не короче 8 символов"}
    if len(str(new or "")) > 512:
        return {"ok": False, "error": "новый пароль слишком длинный"}
    if str(old or "") == "":
        return {"ok": False, "error": "введите текущий мастер-пароль"}
    unlocked = unlock(old)
    if not unlocked.get("ok"):
        return {"ok": False, "error": "неверный текущий пароль"}
    _PASSWORD = str(new)
    try:
        _encrypt_current()
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, "error": str(exc)}
    _touch()
    return {"ok": True, "status": status()}


def generate(length: int = 20, symbols: bool = True, digits: bool = True,
             uppercase: bool = True, lowercase: bool = True,
             exclude_ambiguous: bool = False) -> dict:
    try:
        length = max(8, min(128, int(length)))
    except (TypeError, ValueError):
        length = 20
    pools: list[str] = []
    if lowercase:
        pools.append(string.ascii_lowercase)
    if uppercase:
        pools.append(string.ascii_uppercase)
    if digits:
        pools.append(string.digits)
    if symbols:
        pools.append("!@#$%^&*()-_=+[]{};:,.?")
    if not pools:
        pools = [string.ascii_letters + string.digits]
    if exclude_ambiguous:
        amb = set("Il1O0o")
        pools = ["".join(char for char in pool if char not in amb) for pool in pools]
        pools = [pool or "abcdefghjkmnpqrstuvwxyz23456789" for pool in pools]
    alphabet = "".join(pools)
    while True:
        value = "".join(secrets.choice(alphabet) for _ in range(length))
        if all(any(char in pool for char in value) for pool in pools):
            return {"ok": True, "password": value,
                    "strength": _strength(value)}


def _serialized(fn):
    def wrapper(*args, **kwargs):
        with _VAULT_LOCK:
            return fn(*args, **kwargs)
    return wrapper


# ThreadingHTTPServer handles requests concurrently; serialize every public
# vault operation so two saves cannot overwrite the same temp file or lose an
# entry.  RLock makes nested calls (change_password -> unlock, lock -> status)
# safe.
for _public_name in (
    "status", "settings", "save_settings", "create", "unlock", "lock",
    "entries", "get", "totp", "save", "delete", "change_password", "generate",
):
    globals()[_public_name] = _serialized(globals()[_public_name])
