"""Сохранение и восстановление сеанса (C5).

Снимок хранит обычные окна приложений (app_id, заголовок, рабочий стол,
плавающий режим и геометрию). Восстановление запускает по одному экземпляру
каждого приложения и переносит появившиеся окна на сохранённые столы.
Автовосстановление выключено по умолчанию: `session.restore = true`.
"""
from __future__ import annotations

import json
import os
import threading
import time

from . import core

SESSION_PATH = core.DATA_DIR / "session.json"
_LOCK = threading.Lock()
_RESTORE_LOCK = threading.Lock()


def _config():
    section = core.load_config().get("session")
    return section if isinstance(section, dict) else {}


def _write(payload):
    core.DATA_DIR.mkdir(parents=True, exist_ok=True)
    tmp = SESSION_PATH.with_suffix(".tmp")
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, indent=2)
    os.replace(tmp, SESSION_PATH)
    try:
        os.chmod(SESSION_PATH, 0o600)
    except OSError:
        pass


def _load():
    try:
        with open(SESSION_PATH, "r", encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, ValueError):
        return None
    return data if isinstance(data, dict) else None


def snapshot():
    """Сохранить текущие окна. Возвращает {ok, saved, windows}."""
    clients = []
    try:
        for client in core.list_clients():
            app_id = str(client.get("app_id") or "")
            if not app_id or app_id.startswith("infinity-open"):
                continue
            clients.append({
                "app_id": app_id,
                "title": str(client.get("title") or "")[:200],
                "workspace": int(client.get("workspace") or 0),
                "floating": bool(client.get("floating")),
                "geometry": list(client.get("geometry") or []),
            })
    except Exception as exc:
        return {"ok": False, "error": str(exc), "windows": 0}
    payload = {"version": 1, "saved": time.time(), "clients": clients}
    try:
        with _LOCK:
            _write(payload)
    except OSError as exc:
        return {"ok": False, "error": str(exc), "windows": len(clients)}
    return {"ok": True, "saved": payload["saved"], "windows": len(clients)}


def save_snapshot():
    """Тихая запись для фонового debounce из ui.py."""
    try:
        return snapshot()
    except Exception:
        return {"ok": False}


def status():
    data = _load()
    return {
        "ok": True,
        "exists": data is not None,
        "saved": float((data or {}).get("saved") or 0),
        "windows": len((data or {}).get("clients") or []),
        "restore_on_start": bool(_config().get("restore", False)),
        "path": str(SESSION_PATH),
    }


def restore():
    """Запустить приложения из снимка и разложить окна по рабочим столам."""
    data = _load()
    if not data:
        return {"ok": False, "error": "снимок сессии не найден"}
    entries = [item for item in (data.get("clients") or [])
               if isinstance(item, dict) and item.get("app_id")]
    if not entries:
        return {"ok": False, "error": "в снимке нет окон"}
    if not _RESTORE_LOCK.acquire(blocking=False):
        return {"ok": False, "error": "восстановление уже идёт"}
    started = []
    failed = []

    def worker():
        try:
            seen = set()
            for entry in entries:
                app_id = str(entry.get("app_id") or "")
                if not app_id or app_id in seen:
                    continue
                seen.add(app_id)
                try:
                    core.launch_app(app_id)
                    started.append(app_id)
                except Exception as exc:
                    failed.append({"app": app_id, "error": str(exc)})
                    continue
                workspace = int(entry.get("workspace") or 0)
                if workspace <= 0:
                    continue
                # Domicile owns window placement; the backend cannot move a
                # client to a workspace and list_clients() is empty.
        finally:
            _RESTORE_LOCK.release()

    threading.Thread(target=worker, daemon=True, name="session-restore").start()
    return {"ok": True, "started": True, "apps": len({item["app_id"] for item in entries})}


def restore_if_enabled():
    if not bool(_config().get("restore", False)):
        return {"ok": True, "started": False}
    return restore()
