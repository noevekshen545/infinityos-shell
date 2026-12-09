"""Запись экрана Infinity OS через wf-recorder.

Wayland-композитор не даёт обычному процессу писать экран, поэтому запись
делает `wf-recorder` (wlroots). Модуль держит один фоновый процесс: пока он
жив, повторный старт возвращает уже идущую запись, а `stop()` отправляет
SIGINT — wf-recorder корректно финализирует mp4. Файлы лежат в
`$XDG_VIDEOS_DIR/Screen recordings`; stderr пишется в `wf-recorder.log`, чтобы
падение кодека/источника было видно в UI. Если пакета нет, модуль честно
сообщает `available: false`, как screenshots.py для grim.
"""
import datetime as _dt
import os
import shutil
import signal
import subprocess
import threading
import time
from pathlib import Path


def _xdg_dir(env_name, xdg_name, fallback):
    """$XDG_VIDEOS_DIR (or the xdg-user-dir helper), with a home fallback."""
    value = os.environ.get(env_name, "").strip()
    if value:
        return Path(os.path.abspath(os.path.expanduser(value)))
    tool = shutil.which("xdg-user-dir")
    if tool:
        try:
            out = subprocess.run([tool, xdg_name], stdout=subprocess.PIPE,
                                 stderr=subprocess.DEVNULL, timeout=5)
            target = out.stdout.decode("utf-8", "replace").strip()
            if target and os.path.isabs(target):
                return Path(target)
        except (OSError, subprocess.SubprocessError):
            pass
    return Path(os.path.expanduser(fallback))


# Screen recordings live where the rest of the desktop's videos live.  The
# shell's legacy /api/record endpoint is a fallback for Domicile's native
# capture; both should point at the same XDG directory.
REC_DIR = _xdg_dir("XDG_VIDEOS_DIR", "VIDEOS", "~/Videos") / "Screen recordings"
REC_LOG = REC_DIR / "wf-recorder.log"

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


def _log_tail(path=REC_LOG, limit=600):
    try:
        with open(path, "rb") as fh:
            fh.seek(0, os.SEEK_END)
            size = fh.tell()
            fh.seek(max(0, size - 4096))
            text = fh.read().decode("utf-8", "replace").strip()
        return text[-limit:]
    except OSError:
        return ""


def _exit_error(code):
    detail = _log_tail()
    if detail:
        return "wf-recorder завершился (код %s): %s" % (code, detail)
    return "wf-recorder завершился (код %s); файл не создан. Смотрите %s" % (
        code, REC_LOG)


def _reap_locked():
    """Если процесс завершился сам, убирает его из состояния и сохраняет причину."""
    proc = _state["proc"]
    if proc is None:
        return None
    code = proc.poll()
    if code is None:
        return proc
    _state["proc"] = None
    _state["error"] = _state.get("error") or _exit_error(code)
    return None


def status():
    with _lock:
        proc = _reap_locked()
        active = proc is not None
        started = _state["started"] if active else 0.0
        # Keep the last path visible after an unexpected exit so the UI can
        # show where the fragment (if any) was written.
        path = _state["path"]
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
        return {"ok": False, "error": "не удалось создать папку записей %s: %s" % (REC_DIR, exc)}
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
        REC_DIR.mkdir(parents=True, exist_ok=True)
        with open(REC_LOG, "ab") as log:
            log.write(("\n--- %s ---\n" % _stamp()).encode("utf-8", "replace"))
            log.flush()
            proc = subprocess.Popen(cmd, stdout=log, stderr=log)
    except OSError as exc:
        return {"ok": False, "error": "не удалось запустить wf-recorder: %s" % exc}
    # Popen returning does not mean the encoder started: a missing codec,
    # unreadable output path or failed PipeWire source exits immediately.
    time.sleep(0.6)
    if proc.poll() is not None:
        return {"ok": False, "path": str(path),
                "error": _exit_error(proc.returncode)}
    with _lock:
        # Пока шёл slurp, запись могла успеть стартовать в другой вкладке.
        running = _state["proc"]
        if running is not None and running.poll() is None:
            proc.terminate()
            return {"ok": True, "already": True, **status()}
        _state.update({"proc": proc, "path": str(path),
                       "started": time.time(), "kind": kind, "error": "",
                       "paused": False, "paused_at": 0.0, "paused_total": 0.0})
    result = status()
    if result.get("active") is not True:
        return {"ok": False, "path": str(path),
                "error": result.get("error") or "wf-recorder не запустился"}
    return result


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
            if path and os.path.isfile(path) and os.path.getsize(path) > 0:
                return {"ok": True, "active": False, "path": path,
                        "recording": _meta(path)}
            return {"ok": False, "active": False, "path": path,
                    "error": _state.get("error") or
                             "запись не идёт и готового файла нет"}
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
    if not path:
        return {"ok": False, "active": False, "error": "wf-recorder не сообщил путь файла"}
    try:
        size = os.path.getsize(path)
    except OSError:
        size = 0
    if size <= 0:
        return {"ok": False, "active": False, "path": path,
                "error": "wf-recorder не сохранил файл %s (0 байт). Смотрите %s" % (
                    path, REC_LOG)}
    return {"ok": True, "active": False, "path": path, "recording": _meta(path)}
