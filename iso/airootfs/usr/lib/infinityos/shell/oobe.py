"""OOBE/first-run (K3): один тур, пропускаемый, 상태 в 0600-файле."""
from __future__ import annotations

import json
import os
from pathlib import Path

from . import core

PATH = Path(os.path.expanduser("~/.config/infinityos/oobe.json"))
VERSION = 1


def _load():
    try:
        data = json.loads(PATH.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        data = {}
    return data if isinstance(data, dict) else {}


def status():
    data = _load()
    return {
        "ok": True,
        "done": bool(data.get("done")),
        "version": int(data.get("version") or 0),
        "target_version": VERSION,
        "choices": data.get("choices") if isinstance(data.get("choices"), dict) else {},
    }


def complete(payload=None):
    payload = payload if isinstance(payload, dict) else {}
    choices = {
        "theme": str(payload.get("theme") or "")[:32],
        "language": str(payload.get("language") or "")[:8],
        "file_index": bool(payload.get("file_index", True)),
        "clipboard": bool(payload.get("clipboard", False)),
    }
    patch = {}
    if choices["theme"] in ("light", "dark"):
        patch["theme"] = choices["theme"]
    if choices["language"] in ("ru", "en"):
        patch["language"] = choices["language"]
    if choices["clipboard"]:
        patch["clipboard"] = {"enabled": True}
    if patch:
        core.save_config(patch)
    if choices["file_index"]:
        try:
            from . import file_index
            file_index.ensure_async()
        except Exception:
            pass
    PATH.parent.mkdir(parents=True, exist_ok=True)
    tmp = PATH.with_suffix(".tmp")
    tmp.write_text(json.dumps({"done": True, "version": VERSION,
                               "choices": choices}, ensure_ascii=False,
                              indent=2), encoding="utf-8")
    try:
        os.chmod(tmp, 0o600)
    except OSError:
        pass
    tmp.replace(PATH)
    return {"ok": True, **status()}


def reset():
    try:
        PATH.unlink()
    except OSError:
        pass
    return {"ok": True, **status()}
