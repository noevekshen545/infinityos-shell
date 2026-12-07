"""Запись экрана Infinity OS через wf-recorder.

Wayland-композитор не даёт обычному процессу писать экран, поэтому запись
делает `wf-recorder` (wlroots). Модуль держит один фоновый процесс: пока он
жив, повторный старт возвращает уже идущую запись, а `stop()` отправляет
SIGINT — wf-recorder корректно финализирует mp4. Если пакета нет, модуль
честно сообщает `available: false`, как screenshots.py для grim.
"""
import datetime as _dt
import os
import shutil
import signal
import subprocess
import threading
import time

from . import core

REC_DIR = core.DATA_DIR / "recordings"

# Один процесс записи на оболочку. Lock защищает и Popen, и чтение статуса,
# потому что панель может опрашивать /api/record/status параллельно со стопом.
_lock = threading.RLock()
_state = {"proc": None, "path": "", "started": 0.0, "kind": "", "error": "",
          "paused": False, "paused_at": 0.0, "paused_total": 0.0}


def _ensure_dir():
    REC_DIR.mkdir(parents=True, exist_ok=True)
    return REC_DIR


def _stamp():
    now = _dt.datetime.now()
    return now.strftime("rec_%Y-%m-%d_%H-%M-%S")


def _new_path():
    return _ensure_dir() / (_stamp() + ".mp4")


def available():
    return bool(shutil.which("wf-recorder"))


def _geometry(kind):
    """Геометрия области/окна в формате wf-recorder: 'x,y WxH'.

    None — писать весь экран. Для окна геометрии нет: backend не имеет IPC
    композитора под Domicile, поэтому запись откатывается на весь экран.
    Исключение ValueError означает отмену выделения (Esc в slurp) или
    отсутствие утилиты.
    """
    if kind == "window":
        return None
    if kind == "region":
        if not shutil.which("slurp"):
            raise ValueError("в системе нет slurp")
        try:
            sel = subprocess.run(["slurp"], stdout=subprocess.PIPE,
                                 stderr=subprocess.PIPE, timeout=120)
        except subprocess.TimeoutExpired:
            raise ValueError("выделение области не завершено за 2 минуты")
        if sel.returncode != 0:
            raise ValueError("запись области отменена")
        geometry = sel.stdout.decode("utf-8", "replace").strip()
        if not geometry:
            raise ValueError("область не выделена")
        return geometry
    return None


def _meta(path):
    try:
        size = os.path.getsize(path)
    except OSError:
        size = 0
    return {"name": os.path.basename(path), "path": path, "bytes": size,
            "created": os.path.getmtime(path) if size else time.time()}


def _reap_locked():
    """Если процесс завершился сам, убирает его из состояния."""
    proc = _state["proc"]
    if proc is None:
        return None
    if proc.poll() is None:
        return proc
    _state["proc"] = None
    return None


def status():
    with _lock:
        proc = _reap_locked()
        active = proc is not None
        started = _state["started"] if active else 0.0
        path = _state["path"] if active else ""
        kind = _state["kind"] if active else ""
        error = _state["error"]
        paused = bool(_state.get("paused")) if active else False
        paused_at = _state.get("paused_at") if active else 0.0
        paused_total = _state.get("paused_total") if active else 0.0
    elapsed = 0.0
    if active:
        now = time.time()
        elapsed = now - started - (paused_total or 0.0)
        if paused and paused_at:
            elapsed -= now - paused_at
    payload = {"ok": True, "available": available(), "active": active,
               "paused": paused, "path": path, "kind": kind,
               "elapsed": round(max(0.0, elapsed), 1)}
    if path and os.path.isfile(path):
        payload["recording"] = _meta(path)
    if error:
        payload["error"] = error
    return payload


def start(kind="full", audio=False):
    """Начать запись. Возвращает {ok, active, ...} или {ok: False, error}."""
    kind = str(kind or "full").strip().lower()
    if kind not in ("full", "region", "window"):
        kind = "full"
    if not available():
        return {"ok": False, "error": "В системе нет wf-recorder"}
    with _lock:
        if _reap_locked() is not None:
            return {"ok": True, "already": True, **status()}
    try:
        geometry = _geometry(kind)
    except ValueError as exc:
        return {"ok": False, "error": str(exc)}
    try:
        path = _new_path()
    except OSError as exc:
        return {"ok": False, "error": "не удалось создать папку записей: %s" % exc}
    cmd = ["wf-recorder", "-f", str(path)]
    if geometry:
        cmd[1:1] = ["-g", geometry]
    if audio:
        cmd.append("--audio")
    # I2: запись удерживает idle/sleep через systemd-inhibit.
    if shutil.which("systemd-inhibit"):
        cmd = ["systemd-inhibit", "--what=idle:sleep",
               "--why=InfinityOS screen recording", "--mode=block"] + cmd
    try:
        proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL,
                                stderr=subprocess.DEVNULL)
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    with _lock:
        # Пока шёл slurp, запись могла успеть стартовать в другой вкладке.
        running = _state["proc"]
        if running is not None and running.poll() is None:
            proc.terminate()
            return {"ok": True, "already": True, **status()}
        _state.update({"proc": proc, "path": str(path),
                       "started": time.time(), "kind": kind, "error": "",
                       "paused": False, "paused_at": 0.0, "paused_total": 0.0})
    return status()


def pause():
    """Приостановить запись (SIGSTOP), не финализируя файл."""
    with _lock:
        proc = _reap_locked()
        if proc is None:
            return {"ok": False, "error": "запись не идёт"}
        if _state.get("paused"):
            return status()
        try:
            proc.send_signal(signal.SIGSTOP)
        except (OSError, ValueError) as exc:
            return {"ok": False, "error": str(exc)}
        _state["paused"] = True
        _state["paused_at"] = time.time()
    return status()


def resume():
    """Продолжить запись после pause()."""
    with _lock:
        proc = _reap_locked()
        if proc is None:
            return {"ok": False, "error": "запись не идёт"}
        if not _state.get("paused"):
            return status()
        try:
            proc.send_signal(signal.SIGCONT)
        except (OSError, ValueError) as exc:
            return {"ok": False, "error": str(exc)}
        _state["paused_total"] = (_state.get("paused_total") or 0.0) + max(
            0.0, time.time() - (_state.get("paused_at") or time.time()))
        _state["paused"] = False
        _state["paused_at"] = 0.0
    return status()


def toggle_pause():
    return resume() if _state.get("paused") else pause()


def stop():
    """Остановить запись (SIGINT) и дождаться финализации файла."""
    with _lock:
        proc = _reap_locked()
        path = _state["path"]
        if proc is None:
            payload = {"ok": True, "active": False}
            if path and os.path.isfile(path):
                payload["recording"] = _meta(path)
            return payload
        paused = bool(_state.get("paused"))
        _state["proc"] = None
        _state["paused"] = False
        _state["paused_at"] = 0.0
        _state["paused_total"] = 0.0
    try:
        # Остановленный SIGSTOP процесс не обработает SIGINT до продолжения.
        if paused:
            proc.send_signal(signal.SIGCONT)
        proc.send_signal(signal.SIGINT)
    except (OSError, ValueError):
        try:
            proc.terminate()
        except OSError:
            pass
    try:
        proc.wait(timeout=8)
    except subprocess.TimeoutExpired:
        try:
            proc.kill()
        except OSError:
            pass
        try:
            proc.wait(timeout=3)
        except subprocess.TimeoutExpired:
            pass
    payload = {"ok": True, "active": False, "path": path}
    if path and os.path.isfile(path):
        payload["recording"] = _meta(path)
    return payload
