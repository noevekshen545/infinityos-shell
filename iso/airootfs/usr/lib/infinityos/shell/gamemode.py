"""GameMode detection, control, configuration and per-game wrapping.

The shell exposes this module through ``/api/system/gamemode`` and
``/api/gamemode/*``.  Detection and wrapping are safe without root.  Starting,
stopping, enabling and reloading the daemon go through ``pkexec``; the UI is
expected to show the polkit prompt.

A low-end ("weak") performance preset blocks Game Mode: on those machines the
preset disables memory savings and effects specifically to keep the desktop
usable, and enabling Game Mode would undo that trade-off.
"""
from __future__ import annotations

import json
import os
import re
import shlex
import shutil
import subprocess
import sys
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

__all__ = [
    "available", "binaries", "status", "wrap_command", "wrap_command_info",
    "start", "stop", "enable", "disable", "reload", "test",
    "config", "save_config", "reset_config", "games", "set_game",
    "remember_preset",
]

BINARIES = ("gamemoderun", "gamemoded", "gamemode")
TIMEOUT = 4.0
CONFIG_LIMIT = 64 * 1024

HOME = Path(os.path.expanduser("~"))
CONFIG_DIR = Path(os.environ.get("XDG_CONFIG_HOME", str(HOME / ".config")))
DATA_DIR = Path(os.environ.get("XDG_DATA_HOME", str(HOME / ".local/share")))
USER_CONFIG = CONFIG_DIR / "gamemode.ini"
SYSTEM_CONFIG = Path("/etc/gamemode.ini")
USER_APPS = DATA_DIR / "applications"
STATE_DIR = DATA_DIR / "infinityos"
GAME_STATE = STATE_DIR / "gamemode-games.json"
PRESET_STATE = STATE_DIR / "performance-preset.json"
OVERRIDE_MARKER = "X-InfinityOS-GameMode=true"

DEFAULT_CONFIG = """[general]
renice = 10
desktop_notifications = 1
reaper_freq = 5
default_gov_perf = 0
default_gov_powersave = 0
default_gov_hybrid = 0

[gpu]
apply_gpu_optimisations = accept-responsibility
gpu_device = 0
amd_performance_level = high

[custom]
start =
end =
"""


def _linux() -> bool:
    return sys.platform.startswith("linux")


def _as_bool(value: Any, default: bool = True) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return bool(value)
    if isinstance(value, str):
        text = value.strip().lower()
        if text in ("1", "yes", "true", "on", "enabled"):
            return True
        if text in ("0", "no", "false", "off", "disabled"):
            return False
    return default


def _run(args: List[str], timeout: float = TIMEOUT) -> Tuple[int, str, str]:
    try:
        proc = subprocess.run(
            args, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
            stderr=subprocess.PIPE, timeout=max(1.0, float(timeout)),
            check=False)
    except subprocess.TimeoutExpired:
        return 124, "", "command timed out"
    except (OSError, ValueError) as exc:
        return 127, "", str(exc)
    return (
        proc.returncode,
        proc.stdout.decode("utf-8", "replace"),
        proc.stderr.decode("utf-8", "replace"),
    )


def _root_command(args: List[str]) -> List[str]:
    """Run a privileged command directly as root or through pkexec."""
    if os.geteuid() == 0:
        return args
    pkexec = shutil.which("pkexec")
    if pkexec:
        return [pkexec, *args]
    sudo = shutil.which("sudo")
    if sudo:
        return [sudo, *args]
    return args


def _systemctl(action: str, timeout: float = 30.0) -> Dict[str, Any]:
    binary = shutil.which("systemctl")
    if not binary:
        return {"ok": False, "error": "systemctl is unavailable"}
    args = [binary, action, "gamemoded.service"]
    if action in ("start", "stop", "enable", "disable", "restart", "reload"):
        args = _root_command(args)
    code, out, err = _run(args, timeout=timeout)
    text = (out + "\n" + err).strip()
    return {
        "ok": code == 0,
        "code": code,
        "output": text[-4000:],
        "error": "" if code == 0 else (text[-1000:] or f"systemctl {action} failed"),
    }


def _service_state() -> Dict[str, Any]:
    active = _run(["systemctl", "is-active", "gamemoded.service"], timeout=3)
    enabled = _run(["systemctl", "is-enabled", "gamemoded.service"], timeout=3)
    return {
        "service_active": active[1].strip() == "active",
        "service_enabled": enabled[1].strip() == "enabled",
        "service_state": active[1].strip() or "unknown",
        "service_enable_state": enabled[1].strip() or "unknown",
    }


def available() -> bool:
    """True when GameMode client tools are installed on Linux."""
    return _linux() and any(shutil.which(name) for name in BINARIES)


def binaries() -> List[Dict[str, Any]]:
    """Return detected GameMode executables."""
    rows: List[Dict[str, Any]] = []
    for name in BINARIES:
        path = shutil.which(name) or ""
        rows.append({"name": name, "path": path, "available": bool(path)})
    return rows


def _pids() -> List[int]:
    if not _linux():
        return []
    found: List[int] = []
    try:
        names = os.listdir("/proc")
    except OSError:
        return found
    for name in names:
        if not name.isdigit():
            continue
        try:
            with open("/proc/%s/comm" % name, "r", encoding="utf-8") as handle:
                comm = handle.read().strip()
        except OSError:
            continue
        if comm in ("gamemoded", "gamemode"):
            found.append(int(name))
    found.sort()
    return found


def _query_active() -> Tuple[Optional[bool], str]:
    binary = shutil.which("gamemoded")
    if not _linux() or not binary:
        return None, ""
    code, out, err = _run([binary, "-s"])
    text = (out + "\n" + err).strip()
    lower = text.lower()
    if "gamemode is inactive" in lower:
        return False, text
    if "gamemode is active" in lower:
        return True, text
    if code != 0:
        return None, text or "gamemoded status failed"
    return None, text


def _read_json(path: Path, default: Any) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def _write_json(path: Path, value: Any) -> bool:
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding="utf-8")
        os.replace(tmp, path)
        return True
    except OSError:
        return False


def remember_preset(preset: str) -> Dict[str, Any]:
    """Remember the active shell preset so the backend can enforce weak mode."""
    preset = str(preset or "").strip()
    if preset not in ("weak", "balanced", "powerful", "extreme"):
        return {"ok": False, "error": "unknown performance preset"}
    _write_json(PRESET_STATE, {"preset": preset, "updated": int(time.time())})
    return {"ok": True, "preset": preset}


def preset() -> str:
    data = _read_json(PRESET_STATE, {})
    value = str(data.get("preset") or "") if isinstance(data, dict) else ""
    return value if value in ("weak", "balanced", "powerful", "extreme") else "balanced"


def _blocked() -> Tuple[bool, str]:
    if preset() == "weak":
        return True, (
            "Game Mode is blocked while the low-end preset is active. "
            "Switch to Balanced or Low in Optimization Center → Profiles first."
        )
    return False, ""


def _config_path() -> Path:
    if USER_CONFIG.is_file():
        return USER_CONFIG
    if SYSTEM_CONFIG.is_file():
        return SYSTEM_CONFIG
    return USER_CONFIG


def _parse_ini(text: str) -> Dict[str, Dict[str, str]]:
    rows: Dict[str, Dict[str, str]] = {}
    section = "general"
    rows[section] = {}
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith(("#", ";")):
            continue
        if line.startswith("[") and line.endswith("]"):
            section = line[1:-1].strip().lower() or "general"
            rows.setdefault(section, {})
            continue
        if "=" in line:
            key, value = line.split("=", 1)
            rows.setdefault(section, {})[key.strip()] = value.strip()
    return rows


def config() -> Dict[str, Any]:
    path = _config_path()
    content = ""
    if path.is_file():
        try:
            content = path.read_text(encoding="utf-8", errors="replace")
        except OSError as exc:
            return {"ok": False, "error": str(exc), "path": str(path)}
    return {
        "ok": True,
        "path": str(path),
        "user_path": str(USER_CONFIG),
        "system_path": str(SYSTEM_CONFIG),
        "exists": path.is_file(),
        "user_exists": USER_CONFIG.is_file(),
        "content": content,
        "sections": _parse_ini(content),
        "default": DEFAULT_CONFIG,
    }


def _reload_quiet() -> Dict[str, Any]:
    return _systemctl("reload", timeout=20)


def save_config(content: Any) -> Dict[str, Any]:
    text = str(content or "")
    if len(text.encode("utf-8")) > CONFIG_LIMIT:
        return {"ok": False, "error": "gamemode.ini is larger than 64 KiB"}
    if "\x00" in text:
        return {"ok": False, "error": "gamemode.ini contains a null byte"}
    try:
        USER_CONFIG.parent.mkdir(parents=True, exist_ok=True)
        tmp = USER_CONFIG.with_suffix(".tmp")
        tmp.write_text(text, encoding="utf-8")
        os.replace(tmp, USER_CONFIG)
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    reloaded = _reload_quiet()
    return {
        "ok": True,
        "path": str(USER_CONFIG),
        "reload": reloaded,
        "note": "" if reloaded.get("ok") else "saved; the daemon will read it on its next start",
    }


def reset_config() -> Dict[str, Any]:
    try:
        USER_CONFIG.unlink(missing_ok=True)
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    reloaded = _reload_quiet()
    return {"ok": True, "reload": reloaded}


def status() -> Dict[str, Any]:
    """Report daemon availability, service state, config and per-game overrides."""
    items = binaries()
    active, message = _query_active()
    pids = _pids()
    service = _service_state()
    blocked, reason = _blocked()
    game_state = _read_json(GAME_STATE, {})
    games = game_state.get("games") if isinstance(game_state, dict) else {}
    path = _config_path()
    return {
        "ok": True,
        "available": bool(_linux() and any(item["available"] for item in items)),
        "active": active,
        "daemon_running": bool(pids) or service["service_active"] or active is True,
        "daemon_pids": pids,
        "binaries": items,
        "gamemoderun": shutil.which("gamemoderun") or "",
        "wrappable": bool(_linux() and shutil.which("gamemoderun")),
        "message": message[-500:],
        "error": "",
        "service": service,
        "config_path": str(path),
        "config_exists": path.is_file(),
        "preset": preset(),
        "blocked": blocked,
        "block_reason": reason,
        "games_enabled": sum(1 for value in games.values() if value is True) if isinstance(games, dict) else 0,
        "steam_launch_options": "gamemoderun %command%",
    }


def _guard() -> Optional[Dict[str, Any]]:
    blocked, reason = _blocked()
    if blocked:
        return {"ok": False, "blocked": True, "error": reason}
    return None


def start() -> Dict[str, Any]:
    blocked = _guard()
    if blocked is not None:
        return blocked
    result = _systemctl("start")
    result["status"] = status()
    return result


def stop() -> Dict[str, Any]:
    result = _systemctl("stop")
    result["status"] = status()
    return result


def enable() -> Dict[str, Any]:
    blocked = _guard()
    if blocked is not None:
        return blocked
    result = _systemctl("enable")
    started = _systemctl("start")
    if result.get("ok") and not started.get("ok"):
        result = started
    result["status"] = status()
    return result


def disable() -> Dict[str, Any]:
    result = _systemctl("disable")
    _systemctl("stop")
    result["status"] = status()
    return result


def reload() -> Dict[str, Any]:
    blocked = _guard()
    if blocked is not None:
        return blocked
    result = _systemctl("reload", timeout=25)
    if not result.get("ok"):
        result = _systemctl("restart", timeout=25)
    result["config"] = config()
    result["status"] = status()
    return result


def test() -> Dict[str, Any]:
    blocked = _guard()
    if blocked is not None:
        return blocked
    binary = shutil.which("gamemoded")
    if not binary:
        return {"ok": False, "error": "gamemoded is not installed"}
    code, out, err = _run([binary, "-t"], timeout=30)
    text = (out + "\n" + err).strip()
    lower = text.lower()
    failed = code != 0 or "fail" in lower or "error" in lower
    return {
        "ok": not failed,
        "code": code,
        "output": text[-8000:],
        "error": "" if not failed else (text[-1000:] or "GameMode self-test failed"),
    }


def _argv(command: Any) -> List[str]:
    if isinstance(command, str):
        return shlex.split(command)
    if isinstance(command, (list, tuple)):
        argv: List[str] = []
        for item in command:
            if not isinstance(item, str):
                raise TypeError("command arguments must be strings")
            argv.append(item)
        return argv
    raise TypeError("command must be a string or a sequence of strings")


def wrap_command(command: Any, enabled: Any = True) -> List[str]:
    """Return *command* prefixed with gamemoderun when enabled and present."""
    argv = _argv(command)
    if not argv or not _as_bool(enabled, True) or not _linux():
        return argv
    if preset() == "weak":
        return argv
    binary = shutil.which("gamemoderun")
    if not binary:
        return argv
    if os.path.basename(argv[0]) == "gamemoderun":
        return argv
    return [binary, *argv]


def wrap_command_info(command: Any, enabled: Any = True) -> Dict[str, Any]:
    """Dictionary form of :func:`wrap_command` for status endpoints."""
    blocked, reason = _blocked()
    if blocked:
        return {
            "ok": False,
            "available": available(),
            "wrapped": False,
            "blocked": True,
            "error": reason,
            "command": _argv(command) if command is not None else [],
        }
    argv = wrap_command(command, enabled)
    wrapped = bool(argv and os.path.basename(argv[0]) == "gamemoderun")
    return {
        "ok": bool(argv),
        "available": available(),
        "wrapped": wrapped,
        "blocked": False,
        "command": argv,
        "error": "" if argv else "empty command",
    }


def _desktop_dirs() -> List[Path]:
    return [
        USER_APPS,
        Path("/usr/local/share/applications"),
        Path("/usr/share/applications"),
    ]


def _desktop_fields(path: Path) -> Dict[str, str]:
    fields: Dict[str, str] = {}
    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return fields
    in_entry = False
    for line in text.splitlines():
        line = line.strip()
        if line == "[Desktop Entry]":
            in_entry = True
            continue
        if line.startswith("[") and line != "[Desktop Entry]":
            break
        if not in_entry or "=" not in line:
            continue
        key, value = line.split("=", 1)
        fields[key.strip()] = value.strip()
    return fields


def _is_game(fields: Dict[str, str]) -> bool:
    if str(fields.get("NoDisplay", "")).lower() in ("true", "1"):
        return False
    if str(fields.get("Hidden", "")).lower() in ("true", "1"):
        return False
    categories = str(fields.get("Categories", ""))
    return any(part in ("Game", "Games", "Emulator") for part in categories.split(";"))


def _desktop_id(path: Path) -> str:
    return path.name


def games() -> Dict[str, Any]:
    """List desktop entries in game categories and whether they are wrapped."""
    rows: Dict[str, Dict[str, Any]] = {}
    for folder in _desktop_dirs():
        if not folder.is_dir():
            continue
        try:
            entries = sorted(folder.glob("*.desktop"))
        except OSError:
            continue
        for path in entries:
            fields = _desktop_fields(path)
            if not fields or not _is_game(fields):
                continue
            key = _desktop_id(path)
            if key in rows:
                continue
            exec_line = str(fields.get("Exec", ""))
            wrapped = exec_line.startswith("gamemoderun ") or OVERRIDE_MARKER in path.read_text(encoding="utf-8", errors="replace")
            rows[key] = {
                "id": key,
                "name": str(fields.get("Name") or key[:-8]),
                "exec": exec_line,
                "icon": str(fields.get("Icon") or ""),
                "path": str(path),
                "wrapped": wrapped,
                "user_override": folder == USER_APPS and OVERRIDE_MARKER in path.read_text(encoding="utf-8", errors="replace"),
            }
    return {"ok": True, "games": sorted(rows.values(), key=lambda row: row["name"].lower())}


def _override_path(desktop_id: str) -> Path:
    return USER_APPS / re.sub(r"[^A-Za-z0-9._-]+", "_", desktop_id)


def _system_entry(desktop_id: str) -> Optional[Path]:
    for folder in (Path("/usr/share/applications"), Path("/usr/local/share/applications")):
        candidate = folder / desktop_id
        if candidate.is_file():
            return candidate
    return None


def set_game(desktop_id: str, enabled: Any) -> Dict[str, Any]:
    blocked, reason = _blocked()
    if blocked:
        return {"ok": False, "blocked": True, "error": reason}
    desktop_id = re.sub(r"[^A-Za-z0-9._-]+", "_", str(desktop_id or ""))
    if not desktop_id.endswith(".desktop"):
        return {"ok": False, "error": "invalid desktop id"}
    source = _system_entry(desktop_id)
    if source is None:
        source = _override_path(desktop_id)
    if not source.is_file():
        return {"ok": False, "error": "desktop entry not found"}
    target = _override_path(desktop_id)
    want = _as_bool(enabled, True)
    if not want:
        try:
            text = target.read_text(encoding="utf-8", errors="replace")
            if OVERRIDE_MARKER in text:
                target.unlink()
        except OSError:
            pass
        state = _read_json(GAME_STATE, {})
        games_state = state.get("games") if isinstance(state, dict) else {}
        if not isinstance(games_state, dict):
            games_state = {}
        games_state[desktop_id] = False
        _write_json(GAME_STATE, {"games": games_state})
        return {"ok": True, "id": desktop_id, "wrapped": False}

    text = source.read_text(encoding="utf-8", errors="replace")
    if OVERRIDE_MARKER not in text:
        lines = text.splitlines()
        for index, line in enumerate(lines):
            if line.startswith("Exec="):
                command = line[5:].strip()
                if command and not command.startswith("gamemoderun "):
                    lines[index] = "Exec=gamemoderun " + command
                break
        else:
            return {"ok": False, "error": "desktop entry has no Exec line"}
        lines.append(OVERRIDE_MARKER)
        text = "\n".join(lines) + "\n"
    try:
        USER_APPS.mkdir(parents=True, exist_ok=True)
        target.write_text(text, encoding="utf-8")
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    state = _read_json(GAME_STATE, {})
    games_state = state.get("games") if isinstance(state, dict) else {}
    if not isinstance(games_state, dict):
        games_state = {}
    games_state[desktop_id] = True
    _write_json(GAME_STATE, {"games": games_state})
    return {"ok": True, "id": desktop_id, "wrapped": True, "path": str(target)}
