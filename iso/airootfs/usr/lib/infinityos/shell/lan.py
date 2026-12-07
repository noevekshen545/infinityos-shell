"""Infinity Social virtual LAN bridge.

The actual TAP/n2n work is done by the root-owned ``infinity-lan-helper`` via
pkexec.  This module only sanitizes the request and returns JSON to the shell
UI.  Keeping the key out of command lines and out of this layer's state is
intentional.
"""

import json
import os
import shutil
import subprocess
import time

HELPER = "/usr/bin/infinity-lan-helper"
_STATUS_CACHE = {"at": 0.0, "value": None}
_CACHE_TTL = 4.0


def _helper_available():
    return os.path.isfile(HELPER) and os.access(HELPER, os.X_OK)


def _run(args, payload=None, timeout=30):
    if not _helper_available():
        return {
            "ok": False,
            "available": False,
            "error": "Помощник виртуальной LAN не установлен",
        }
    if os.geteuid() == 0:
        command = [HELPER, *args]
    elif shutil.which("pkexec"):
        command = ["pkexec", HELPER, *args]
    else:
        return {
            "ok": False,
            "available": False,
            "error": "Нет pkexec: невозможно получить права для TAP-интерфейса",
        }
    text = None
    if payload is not None:
        text = json.dumps(payload, ensure_ascii=False)
    try:
        result = subprocess.run(
            command,
            input=text,
            capture_output=True,
            text=True,
            timeout=timeout,
        )
    except subprocess.TimeoutExpired:
        return {"ok": False, "available": True, "error": "Помощник LAN не ответил вовремя"}
    except (OSError, subprocess.SubprocessError) as exc:
        return {"ok": False, "available": True, "error": str(exc)}
    output = (result.stdout or "").strip()
    if output:
        lines = [line for line in output.splitlines() if line.strip()]
        for line in reversed(lines):
            try:
                data = json.loads(line)
                if isinstance(data, dict):
                    return data
            except ValueError:
                continue
    error = (result.stderr or "").strip() or "Помощник LAN не вернул JSON"
    return {
        "ok": False,
        "available": True,
        "error": error[-1200:],
        "returncode": result.returncode,
    }


def status(force=False):
    now = time.monotonic()
    cached = _STATUS_CACHE["value"]
    if not force and cached is not None and now - _STATUS_CACHE["at"] < _CACHE_TTL:
        return cached
    data = _run(["status"], timeout=12)
    if "available" not in data:
        data["available"] = bool(data.get("ok"))
    _STATUS_CACHE["at"] = now
    _STATUS_CACHE["value"] = data
    return data


def start(payload):
    if not isinstance(payload, dict):
        return {"ok": False, "available": True, "error": "Некорректный запрос"}
    allowed = ("community", "key", "ip", "supernode", "name", "mtu")
    data = {key: payload.get(key) for key in allowed}
    result = _run(["start"], data, timeout=40)
    _STATUS_CACHE["at"] = 0.0
    _STATUS_CACHE["value"] = None
    return result


def stop():
    result = _run(["stop"], timeout=20)
    _STATUS_CACHE["at"] = 0.0
    _STATUS_CACHE["value"] = None
    return result
