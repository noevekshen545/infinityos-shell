"""«Глобальная речь»: чтение выделенного и голосовой ввод из любой программы.

Модуль — тонкая state machine поверх существующих движков `speech.py`.
Никаких собственных моделей и настроек: TTS/STT берутся из секций
`tts`/`stt` «Центра управления». Мастер-флаг `speech_global.enabled`
по умолчанию OFF: пока он выключен, ни микрофон, ни буфер не трогаются.

Потоки:
  read    — wl-paste --primary → speech.synthesize → pw-play/mpv;
  dictate — pw-record → speech.transcribe → wtype (вставка в активное поле).

Одновременно может идти только одно действие. Запись ограничена по
времени и всегда удаляет временный WAV, в том числе при ошибке.
"""
import os
import shutil
import signal
import subprocess
import tempfile
import threading
import time

from . import core, speech

IDLE = "idle"
READING = "reading"
LISTENING = "listening"
TRANSCRIBING = "transcribing"
MAX_LISTEN_SECONDS = 60
MAX_READ_CHARS = 8000

# ui.py/server.py назначают колбэк OSD; без него модуль работает молча.
OSD_PUSH = None

_lock = threading.RLock()
_state = {"state": IDLE, "error": "", "started": 0.0,
          "text": "", "hotkey": ""}
_reader_proc = None
_reader_path = ""
_recorder_proc = None
_rec_path = ""
_monitor = None
_monitor_stop = False
# Растёт при каждом новом действии: старый фоновый поток не должен
# сбрасывать состояние или прятать OSD уже следующего действия.
_generation = 0


def _bump_generation():
    global _generation
    with _lock:
        _generation += 1
        return _generation


def _osd(payload):
    cb = OSD_PUSH
    if cb is None or not isinstance(payload, dict):
        return
    try:
        cb(payload)
    except Exception:
        pass


def _section():
    cfg = core.load_config().get("speech_global")
    return cfg if isinstance(cfg, dict) else {}


def enabled():
    return bool(_section().get("enabled"))


def _set_state(state, **extra):
    with _lock:
        _state["state"] = state
        _state["started"] = time.time()
        _state["error"] = ""
        for key, value in extra.items():
            _state[key] = value


def _tts_available():
    cfg = speech.tts_config()
    if (cfg.get("provider") in ("openai", "custom", "cloud", "elevenlabs")
            and (cfg.get("api_key") or cfg.get("url"))):
        return True
    if not cfg.get("enabled", True):
        return False
    espeak = shutil.which("espeak-ng") or shutil.which("espeak")
    model = os.path.expanduser(cfg.get("model") or "")
    return bool(espeak or (shutil.which("piper") and model and os.path.isfile(model)))


def _stt_available():
    return bool(speech.stt_status().get("available"))


def status():
    with _lock:
        state = _state["state"]
        started = _state["started"] if state in (READING, LISTENING) else 0.0
        payload = {"ok": True, "enabled": enabled(), "state": state,
                   "error": _state["error"], "text": _state["text"],
                   "tts_available": _tts_available(),
                   "stt_available": _stt_available(),
                   "paste_available": bool(shutil.which("wtype")),
                   "record_available": bool(shutil.which("pw-record")),
                   "max_listen": MAX_LISTEN_SECONDS}
        if started:
            payload["elapsed"] = round(time.time() - started, 1)
        if state == LISTENING:
            payload["remaining"] = max(0, round(
                MAX_LISTEN_SECONDS - (time.time() - started), 1))
    return payload


def _primary_selection():
    """Текст primary selection (выделение). Пусто — None."""
    if not shutil.which("wl-paste"):
        return None
    try:
        res = subprocess.run(["wl-paste", "--primary", "--no-newline"],
                             stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                             timeout=4)
    except (OSError, subprocess.SubprocessError):
        return None
    if res.returncode != 0:
        return None
    text = res.stdout.decode("utf-8", "replace").strip()
    if not text:
        return None
    return text[:MAX_READ_CHARS]


def _cleanup_file(path):
    if not path:
        return
    try:
        if os.path.isfile(path):
            os.unlink(path)
    except OSError:
        pass


def _play_audio(data, content_type):
    """Пишет озвучку во временный файл и запускает проигрывание."""
    suffix = ".wav" if "wav" in (content_type or "") else ".mp3"
    fd, path = tempfile.mkstemp(prefix="infinity-tts-", suffix=suffix)
    with os.fdopen(fd, "wb") as fh:
        fh.write(data)
    pw_play = shutil.which("pw-play") or shutil.which("paplay")
    if pw_play:
        cmd = [pw_play, path]
    elif shutil.which("mpv"):
        cmd = ["mpv", "--no-video", "--really-quiet", path]
    elif shutil.which("aplay") and suffix == ".wav":
        cmd = ["aplay", "-q", path]
    else:
        _cleanup_file(path)
        raise OSError("нет проигрывателя (pw-play/mpv)")
    try:
        proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL,
                                stderr=subprocess.DEVNULL)
    except OSError:
        _cleanup_file(path)
        raise
    return proc, path


def _read_worker(text, gen):
    global _reader_proc, _reader_path
    data, info = speech.synthesize(text)
    if data is None:
        message = (info or {}).get("error") if isinstance(info, dict) else str(info)
        with _lock:
            if gen == _generation and _state["state"] == READING:
                _state["state"] = IDLE
                _state["error"] = message or "не удалось озвучить текст"
        if gen == _generation:
            _osd({"kind": "speech", "state": "error",
                  "text": message or "Ошибка озвучки", "timeout": 2200})
        return
    try:
        proc, path = _play_audio(data, info)
    except OSError as exc:
        with _lock:
            if gen == _generation and _state["state"] == READING:
                _state["state"] = IDLE
                _state["error"] = str(exc)
        if gen == _generation:
            _osd({"kind": "speech", "state": "error", "text": str(exc),
                  "timeout": 2200})
        return
    with _lock:
        if gen != _generation or _state["state"] != READING:
            # Пользователь нажал стоп, пока шёл синтез.
            try:
                proc.terminate()
            except OSError:
                pass
            _cleanup_file(path)
            return
        _reader_proc = proc
        _reader_path = path
    _osd({"kind": "speech", "state": "reading", "text": "Читаю выделенное",
          "timeout": 0})
    try:
        proc.wait()
    except Exception:
        pass
    with _lock:
        if gen == _generation and _reader_proc is proc:
            _reader_proc = None
            _reader_path = ""
            if _state["state"] == READING:
                _state["state"] = IDLE
    _cleanup_file(path)
    if gen == _generation:
        _osd({"hide": True})


def read_selection(text=""):
    """Озвучить выделенный текст. Повторный вызов — стоп.

    `text` передаётся только кнопкой «Прочитать пробный текст» в
    настройках; бинд всегда читает primary selection.
    """
    if not enabled():
        return {"ok": False, "error": "Глобальная речь выключена"}
    with _lock:
        if _state["state"] == READING:
            stop()
            return {"ok": True, "state": IDLE, "stopped": True}
        if _state["state"] != IDLE:
            return {"ok": False, "busy": True, "state": _state["state"],
                    "error": "Уже идёт запись или распознавание"}
        _state.update({"state": READING, "started": time.time(),
                       "error": "", "text": "", "hotkey": "read"})
        gen = _bump_generation()
    text = str(text or "").strip()[:MAX_READ_CHARS] or _primary_selection()
    if not text:
        with _lock:
            if _state["state"] == READING:
                _state["state"] = IDLE
                _state["error"] = "Нет выделенного текста"
        _osd({"kind": "speech", "state": "error",
              "text": "Нет выделенного текста", "timeout": 2200})
        return {"ok": False, "error": "Нет выделенного текста"}
    _osd({"kind": "speech", "state": "reading", "text": "Готовлю чтение…",
          "timeout": 0})
    threading.Thread(target=_read_worker, args=(text, gen),
                     name="infinity-speech-read", daemon=True).start()
    return {"ok": True, "state": READING, "chars": len(text)}


def _recording_cmd(path):
    cmd = ["pw-record"]
    # 16 кГц/моно — формат, который ждут whisper-модели; меньше данных и
    # быстрее распознавание на CPU.
    cmd += ["--rate", "16000", "--channels", "1", "--format", "s16", path]
    return cmd


def _listen_monitor():
    while True:
        with _lock:
            if _monitor_stop or _state["state"] != LISTENING:
                return
            started = _state["started"]
        if time.time() - started >= MAX_LISTEN_SECONDS:
            finish_dictation()
            return
        time.sleep(0.5)


def _start_listening():
    global _recorder_proc, _rec_path, _monitor, _monitor_stop
    if not enabled():
        return {"ok": False, "error": "Глобальная речь выключена"}
    if not shutil.which("pw-record"):
        return {"ok": False, "error": "В системе нет pw-record"}
    fd, path = tempfile.mkstemp(prefix="infinity-dictate-", suffix=".wav")
    os.close(fd)
    try:
        proc = subprocess.Popen(_recording_cmd(path),
                                stdout=subprocess.DEVNULL,
                                stderr=subprocess.DEVNULL)
    except OSError as exc:
        _cleanup_file(path)
        return {"ok": False, "error": str(exc)}
    with _lock:
        _recorder_proc = proc
        _rec_path = path
        _state.update({"state": LISTENING, "started": time.time(),
                       "error": "", "text": "", "hotkey": "dictate"})
        _monitor_stop = False
        if _monitor is None or not _monitor.is_alive():
            _monitor = threading.Thread(target=_listen_monitor,
                                        name="infinity-speech-monitor",
                                        daemon=True)
            _monitor.start()
    _osd({"kind": "speech", "state": "listening",
          "text": "Слушаю… Нажмите ещё раз для распознавания", "timeout": 0})
    return {"ok": True, "state": LISTENING}


def _paste_text(text):
    wtype = shutil.which("wtype")
    if not wtype:
        return {"ok": False, "error": "В системе нет wtype"}
    text = str(text or "").strip()
    if not text:
        return {"ok": False, "error": "Пустой текст"}
    try:
        if len(text) > 1500 or "\n" in text:
            # Длинный/многострочный текст: кладём в буфер и жмём Ctrl+V.
            # Это надёжнее, чем посимвольная эмуляция, и переживает
            # ограничения длины аргументов.
            if not shutil.which("wl-copy"):
                return {"ok": False, "error": "В системе нет wl-copy"}
            subprocess.run(["wl-copy"], input=text.encode("utf-8"),
                           stdout=subprocess.DEVNULL,
                           stderr=subprocess.DEVNULL, timeout=5,
                           check=True)
            subprocess.run([wtype, "-M", "ctrl", "-k", "v", "-m", "ctrl"],
                           stdout=subprocess.DEVNULL,
                           stderr=subprocess.PIPE, timeout=10, check=True)
        else:
            subprocess.run([wtype, "--", text],
                           stdout=subprocess.DEVNULL,
                           stderr=subprocess.PIPE, timeout=10, check=True)
    except (OSError, subprocess.SubprocessError) as exc:
        return {"ok": False, "error": "wtype: %s" % exc}
    return {"ok": True}


def _transcribe_worker(path, gen):
    payload = b""
    try:
        with open(path, "rb") as fh:
            payload = fh.read()
    except OSError:
        payload = b""
    _cleanup_file(path)
    if len(payload) < 200:
        with _lock:
            if gen == _generation:
                _state["state"] = IDLE
                _state["error"] = "Запись пустая"
        if gen == _generation:
            _osd({"kind": "speech", "state": "error", "text": "Запись пустая",
                  "timeout": 2200})
        return
    _osd({"kind": "speech", "state": "transcribing",
          "text": "Распознаю…", "timeout": 0})
    result = speech.transcribe(payload, filename="dictation.wav")
    text = (result or {}).get("text") if isinstance(result, dict) else None
    if not result or not result.get("ok") or not text:
        message = (result or {}).get("error") or "Не удалось распознать речь"
        with _lock:
            if gen == _generation:
                _state["state"] = IDLE
                _state["error"] = message
        if gen == _generation:
            _osd({"kind": "speech", "state": "error", "text": message,
                  "timeout": 2600})
        return
    if not enabled():
        # Пользователь выключил мастер, пока шло распознавание: текст уже
        # получен, но вставлять его без разрешения нельзя.
        with _lock:
            if gen == _generation:
                _state["state"] = IDLE
                _state["text"] = text
                _state["error"] = ""
        if gen == _generation:
            _osd({"hide": True})
        return
    pasted = _paste_text(text)
    with _lock:
        if gen == _generation:
            _state["state"] = IDLE
            _state["text"] = text
            _state["error"] = "" if pasted.get("ok") else pasted.get("error", "")
    if gen != _generation:
        return
    if pasted.get("ok"):
        _osd({"kind": "speech", "state": "done", "text": "Распознано и вставлено",
              "timeout": 1800})
    else:
        _osd({"kind": "speech", "state": "error",
              "text": pasted.get("error") or "Не удалось вставить текст",
              "timeout": 2600})


def finish_dictation():
    """Останавливает запись и запускает распознавание в фоне."""
    global _recorder_proc, _rec_path, _monitor_stop
    with _lock:
        if _state["state"] != LISTENING:
            return {"ok": False, "state": _state["state"]}
        proc = _recorder_proc
        path = _rec_path
        _recorder_proc = None
        _rec_path = ""
        _monitor_stop = True
        _state["state"] = TRANSCRIBING
        _state["started"] = time.time()
        gen = _bump_generation()
    if proc is not None:
        try:
            proc.send_signal(signal.SIGINT)
        except (OSError, ValueError):
            try:
                proc.terminate()
            except OSError:
                pass
        try:
            proc.wait(timeout=6)
        except subprocess.TimeoutExpired:
            try:
                proc.kill()
            except OSError:
                pass
    _osd({"kind": "speech", "state": "transcribing", "text": "Распознаю…",
          "timeout": 0})
    threading.Thread(target=_transcribe_worker, args=(path, gen),
                     name="infinity-speech-transcribe", daemon=True).start()
    return {"ok": True, "state": TRANSCRIBING}


def dictate():
    """Toggle: старт записи, повторный вызов — стоп и распознавание."""
    if not enabled():
        return {"ok": False, "error": "Глобальная речь выключена"}
    with _lock:
        state = _state["state"]
    if state == LISTENING:
        return finish_dictation()
    if state == IDLE:
        return _start_listening()
    return {"ok": False, "busy": True, "state": state,
            "error": "Сейчас идёт другое действие"}


def stop():
    """Останавливает чтение или запись (распознавание не прерывается)."""
    global _reader_proc, _reader_path, _monitor_stop
    with _lock:
        state = _state["state"]
        proc = _reader_proc
        path = _reader_path
    if state == READING:
        with _lock:
            _state["state"] = IDLE
            _reader_proc = None
            _reader_path = ""
        if proc is not None:
            try:
                proc.terminate()
            except OSError:
                pass
        _cleanup_file(path)
        _osd({"hide": True})
        return {"ok": True, "state": IDLE, "stopped": "reading"}
    if state == LISTENING:
        return finish_dictation()
    return {"ok": True, "state": state}


def set_enabled(value):
    value = bool(value)
    core.save_config({"speech_global": {"enabled": value}})
    if not value:
        stop()
        with _lock:
            if _state["state"] == TRANSCRIBING:
                # Распознавание доиграет и вернёт idle; флаг уже выключен,
                # поэтому новые действия не начнутся.
                pass
            _state["error"] = ""
    return status()
