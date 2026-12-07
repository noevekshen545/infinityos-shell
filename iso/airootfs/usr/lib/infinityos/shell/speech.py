"""Облачный и локальный синтез/распознавание речи Infinity OS.

TTS и STT используют те же настройки, что и центр управления: секции `tts`
и `stt`. Провайдер может быть облачным (OpenAI, ElevenLabs или свой
OpenAI-совместимый сервер) или локальным.

Локальные движки — это не жёсткий `if`, а небольшой реестр:

* TTS: `espeak` (всегда в образе), `piper` (нейронный голос, движок и
  модель ставятся по кнопке в настройках), `command` (любая внешняя
  команда по шаблону — sox, festival, свой скрипт);
* STT: `whisper-cli` (whisper.cpp из extra), `whisper` (python-версия),
  `command` (любая внешняя команда).

Модули «Книги», «Заметки» и «ZIM» обращаются к общим маршрутам `/api/tts`
и `/api/stt/transcribe`, поэтому смена движка подхватывается везде.
"""
import json
import mimetypes
import os
import shlex
import shutil
import subprocess
import tempfile
import urllib.error
import urllib.request
import uuid

from . import core
from . import speech_models as models_mod

DEFAULT_OPENAI_TTS = "https://api.openai.com/v1/audio/speech"
DEFAULT_OPENAI_STT = "https://api.openai.com/v1/audio/transcriptions"
DEFAULT_ELEVEN = "https://api.elevenlabs.io/v1/text-to-speech"

CLOUD_TTS = ("openai", "elevenlabs", "custom", "cloud")
CLOUD_STT = ("openai", "custom", "cloud")


def _section(name):
    cfg = core.load_config().get(name)
    return cfg if isinstance(cfg, dict) else {}


def tts_config():
    cfg = _section("tts")
    provider = str(cfg.get("provider") or "").strip().lower()
    engine = str(cfg.get("engine") or "auto").strip().lower()
    if not provider or provider == "auto":
        if engine in CLOUD_TTS:
            provider = engine
        elif cfg.get("url"):
            provider = "custom"
        else:
            provider = "local"
    return {
        "provider": provider,
        "engine": engine,
        "url": str(cfg.get("url") or "").strip(),
        "api_key": str(cfg.get("api_key") or "").strip(),
        "model": str(cfg.get("model") or "").strip(),
        "piper_bin": str(cfg.get("piper_bin") or "").strip(),
        "command": str(cfg.get("command") or "").strip(),
        "voice": str(cfg.get("voice") or cfg.get("speaker") or "").strip(),
        "rate": float(cfg.get("rate") or 1.0),
        "pitch": int(cfg.get("pitch") or 0),
        "enabled": cfg.get("enabled", True) is not False,
    }


def stt_config():
    cfg = _section("stt")
    provider = str(cfg.get("provider") or "").strip().lower()
    engine = str(cfg.get("engine") or "local").strip().lower()
    if not provider or provider == "auto":
        if engine in CLOUD_STT:
            provider = engine
        elif cfg.get("url"):
            provider = "custom"
        else:
            provider = "local"
    return {
        "provider": provider,
        "engine": engine,
        "url": str(cfg.get("url") or "").strip(),
        "api_key": str(cfg.get("api_key") or "").strip(),
        "model": str(cfg.get("model") or "").strip(),
        "command": str(cfg.get("command") or "").strip(),
        "language": str(cfg.get("language") or "ru").strip() or "ru",
        "enabled": cfg.get("enabled", True) is not False,
    }


# ── реестр движков (для настроек и диагностики) ──────────────────────────
def _which(*names):
    for name in names:
        path = shutil.which(name)
        if path:
            return path
    return ""


def tts_engines():
    espeak = _which("espeak-ng", "espeak")
    piper = models_mod.piper_bin()
    model = models_mod.configured_path("tts") or models_mod.default_model_path("tts")
    command = tts_config()["command"]
    return [
        {"id": "espeak", "label": "eSpeak NG", "kind": "local",
         "available": bool(espeak), "binary": espeak,
         "reason": "" if espeak else "пакет espeak-ng не установлен"},
        {"id": "piper", "label": "Piper (нейронный)", "kind": "local",
         "available": bool(piper and model and os.path.isfile(model)),
         "binary": piper, "model": model,
         "reason": "" if (piper and model) else
         ("нужен движок Piper" if not piper else "нужна модель голоса")},
        {"id": "command", "label": "Своя команда", "kind": "local",
         "available": bool(command), "command": command,
         "reason": "" if command else "задайте шаблон команды"},
        {"id": "openai", "label": "OpenAI TTS", "kind": "cloud",
         "available": bool(tts_config()["api_key"]), "reason": "нужен API-ключ"},
        {"id": "elevenlabs", "label": "ElevenLabs", "kind": "cloud",
         "available": bool(tts_config()["api_key"]), "reason": "нужен API-ключ"},
        {"id": "custom", "label": "Свой сервер (OpenAI API)", "kind": "cloud",
         "available": bool(tts_config()["url"]), "reason": "нужен URL сервера"},
    ]


def stt_engines():
    whisper_cli = _which("whisper-cli")
    whisper_py = _which("whisper")
    model = models_mod.configured_path("stt") or models_mod.default_model_path("stt")
    command = stt_config()["command"]
    return [
        {"id": "whisper-cli", "label": "Whisper.cpp", "kind": "local",
         "available": bool(whisper_cli and model), "binary": whisper_cli,
         "model": model,
         "reason": "" if whisper_cli else "пакет whisper-cpp не установлен"},
        {"id": "whisper", "label": "OpenAI Whisper (Python)", "kind": "local",
         "available": bool(whisper_py), "binary": whisper_py,
         "reason": "" if whisper_py else "пакет python-openai-whisper не установлен"},
        {"id": "command", "label": "Своя команда", "kind": "local",
         "available": bool(command), "command": command,
         "reason": "" if command else "задайте шаблон команды"},
        {"id": "openai", "label": "OpenAI Whisper API", "kind": "cloud",
         "available": bool(stt_config()["api_key"]), "reason": "нужен API-ключ"},
        {"id": "custom", "label": "Свой сервер (OpenAI API)", "kind": "cloud",
         "available": bool(stt_config()["url"]), "reason": "нужен URL сервера"},
    ]


def stt_status():
    """Готовность распознавания речи для `/api/stt/status`.

    `aibar_voice.js` проверяет только `r.ok`, поэтому 404 выключал голосовой
    ввод даже при установленном whisper-cli. Здесь честно сообщаем, есть ли
    локальный движок или настроенный облачный провайдер.
    """
    cfg = stt_config()
    provider = (cfg.get("provider") or "local").lower()
    engines = stt_engines()
    local = [e for e in engines if e["kind"] == "local" and e["available"]]
    cloud = (provider in CLOUD_STT and bool(cfg.get("api_key") or cfg.get("url")))
    enabled = cfg.get("enabled", True) is not False
    available = bool(enabled and (local or cloud))
    return {
        "ok": True,
        "enabled": enabled,
        "available": available,
        "provider": provider,
        "engine": cfg.get("engine") or "local",
        "model": cfg.get("model") or models_mod.default_model_path("stt"),
        "language": cfg.get("language") or "ru",
        "local_binary": local[0].get("binary", "") if local else "",
        "engines": engines,
        "status": "ready" if available else "off",
    }


def _post_bytes(url, data, headers, timeout=60):
    req = urllib.request.Request(url, data=data, headers=headers, method="POST")
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read(), resp.headers.get("Content-Type") or "application/octet-stream"


def _multipart(fields, filename, payload, content_type="application/octet-stream"):
    boundary = "----InfinityOS" + uuid.uuid4().hex
    lines = []
    for key, value in fields.items():
        lines.append(("--%s\r\nContent-Disposition: form-data; name=\"%s\"\r\n\r\n%s\r\n"
                      % (boundary, key, value)).encode("utf-8"))
    lines.append(("--%s\r\nContent-Disposition: form-data; name=\"file\"; filename=\"%s\"\r\n"
                  "Content-Type: %s\r\n\r\n" % (boundary, filename, content_type)).encode("utf-8"))
    lines.append(payload)
    lines.append(("\r\n--%s--\r\n" % boundary).encode("utf-8"))
    return b"".join(lines), "multipart/form-data; boundary=" + boundary


def _read_file(path):
    with open(path, "rb") as fh:
        return fh.read()


def _sniff_audio(data):
    if data[:4] == b"RIFF":
        return "audio/wav"
    if data[:3] == b"ID3" or data[:2] in (b"\xff\xfb", b"\xff\xf3", b"\xff\xf2"):
        return "audio/mpeg"
    if data[:4] == b"OggS":
        return "audio/ogg"
    if data[:4] == b"fLaC":
        return "audio/flac"
    return "audio/wav"


def _run_template(template, values):
    """Запускает пользовательский шаблон команды, подставляя {поля}."""
    try:
        line = template.format(**values)
    except KeyError as exc:
        raise ValueError("в шаблоне неизвестное поле %s" % exc)
    argv = shlex.split(line)
    if not argv:
        raise ValueError("пустая команда")
    return subprocess.run(argv, input=str(values.get("text") or "").encode("utf-8"),
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=180)


# ── TTS ─────────────────────────────────────────────────────────────────
def _tts_local(cfg, text, engine, voice, fmt):
    engine = (engine or cfg["engine"] or "auto").lower()
    if engine in ("", "auto", "local"):
        # Авто: сначала нейронный piper, затем espeak.
        model = cfg["model"] or models_mod.default_model_path("tts")
        if models_mod.piper_bin() and model and os.path.isfile(model):
            engine = "piper"
        else:
            engine = "espeak"
    if engine == "command":
        if not cfg["command"]:
            return None, {"error": "Шаблон TTS-команды не задан", "fallback": True}
        out = ""
        try:
            with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
                out = tmp.name
            proc = _run_template(cfg["command"], {
                "text": text, "out": out, "voice": voice, "model": cfg["model"],
                "rate": cfg["rate"], "pitch": cfg["pitch"], "lang": "",
            })
            if os.path.isfile(out) and os.path.getsize(out) > 0:
                data = _read_file(out)
            else:
                data = proc.stdout
            if not data:
                raise ValueError((proc.stderr or b"").decode("utf-8", "replace")[:300]
                                 or "команда не вернула аудио")
            return data, _sniff_audio(data)
        except Exception as exc:
            return None, {"error": "TTS-команда: %s" % exc, "fallback": True}
        finally:
            try:
                os.unlink(out)
            except OSError:
                pass

    if engine == "piper":
        binary = models_mod.piper_bin()
        model = (models_mod.voice_model_path(voice)
                 or cfg["model"] or models_mod.default_model_path("tts"))
        if not binary:
            return None, {"error": "Piper не найден. Скачайте движок в настройках речи.",
                          "fallback": True}
        if not model or not os.path.isfile(model):
            return None, {"error": "Модель Piper не найдена. Скачайте голос в настройках речи.",
                          "fallback": True}
        try:
            with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
                out = tmp.name
            cmd = [binary, "--model", model, "--output_file", out]
            if cfg["rate"] and cfg["rate"] != 1.0:
                cmd += ["--length_scale", "%.3f" % (1.0 / max(0.1, cfg["rate"]))]
            if voice and voice.isdigit():
                cmd += ["--speaker", voice]
            env = dict(os.environ)
            lib_dir = models_mod.piper_lib_dir()
            if lib_dir:
                env["LD_LIBRARY_PATH"] = lib_dir + (
                    ":" + env["LD_LIBRARY_PATH"] if env.get("LD_LIBRARY_PATH") else "")
            subprocess.run(cmd, input=text.encode("utf-8"), check=True, env=env,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                           timeout=120)
            data = _read_file(out)
            try:
                os.unlink(out)
            except OSError:
                pass
            return data, "audio/wav"
        except Exception as exc:
            return None, {"error": "Piper: %s" % exc, "fallback": True}

    espeak = _which("espeak-ng", "espeak")
    if espeak:
        try:
            with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
                out = tmp.name
            cmd = [espeak, "-w", out, "-v", cfg["voice"] or "ru"]
            if cfg["rate"] and cfg["rate"] != 1.0:
                cmd += ["-s", str(int(175 * cfg["rate"]))]
            if cfg["pitch"]:
                cmd += ["-p", str(max(0, min(99, 50 + cfg["pitch"] * 4)))]
            subprocess.run(cmd, input=text.encode("utf-8"), check=True,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                           timeout=60)
            data = _read_file(out)
            try:
                os.unlink(out)
            except OSError:
                pass
            return data, "audio/wav"
        except Exception as exc:
            return None, {"error": "eSpeak: %s" % exc, "fallback": True}
    return None, {"error": "Локальный TTS не установлен. Выберите облачный провайдер в настройках.",
                  "fallback": True}


def synthesize(text, engine="", voice="", speaker="", fmt="wav"):
    """Возвращает (bytes, content_type) или (None, error-json)."""
    text = str(text or "").strip()
    if not text:
        return None, {"error": "Пустой текст", "fallback": True}
    cfg = tts_config()
    if not cfg["enabled"]:
        return None, {"error": "TTS выключен в настройках", "fallback": True}
    key = cfg["api_key"]
    url = cfg["url"]
    provider = cfg["provider"]
    chosen = (engine or cfg["engine"] or "").lower()
    if chosen.startswith("custom:"):
        provider = "custom"
    voice = voice or speaker or cfg["voice"] or "alloy"

    if provider in CLOUD_TTS:
        try:
            if provider == "elevenlabs":
                endpoint = (url or DEFAULT_ELEVEN).rstrip("/") + "/" + voice
                body = json.dumps({
                    "text": text,
                    "model_id": cfg["model"] or "eleven_multilingual_v2",
                }).encode("utf-8")
                headers = {"Content-Type": "application/json", "Accept": "audio/mpeg"}
                if key:
                    headers["xi-api-key"] = key
                data, ctype = _post_bytes(endpoint, body, headers)
                return data, ctype
            endpoint = url or DEFAULT_OPENAI_TTS
            if not endpoint.rstrip("/").endswith("/audio/speech"):
                endpoint = endpoint.rstrip("/") + "/audio/speech"
            body = json.dumps({
                "model": cfg["model"] or "tts-1",
                "input": text[:4000],
                "voice": voice or "alloy",
                "response_format": fmt if fmt in ("wav", "mp3", "opus", "aac", "flac") else "wav",
            }).encode("utf-8")
            headers = {"Content-Type": "application/json", "Accept": "audio/*"}
            if key:
                headers["Authorization"] = "Bearer " + key
            data, ctype = _post_bytes(endpoint, body, headers)
            return data, ctype
        except urllib.error.HTTPError as exc:
            detail = ""
            try:
                detail = exc.read().decode("utf-8", "replace")[:300]
            except Exception:
                pass
            return None, {"error": "TTS HTTP %s %s" % (exc.code, detail), "fallback": True}
        except Exception as exc:
            return None, {"error": "Облачный TTS недоступен: %s" % exc, "fallback": True}

    return _tts_local(cfg, text, engine, voice, fmt)


# ── STT ─────────────────────────────────────────────────────────────────
def _stt_local(cfg, payload, filename, lang, engine):
    engine = (engine or cfg["engine"] or "local").lower()
    model_path = cfg["model"] or models_mod.default_model_path("stt")
    suffix = os.path.splitext(filename or "")[1] or ".webm"
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as src:
        src.write(payload)
        src_path = src.name
    try:
        if engine == "command":
            if not cfg["command"]:
                return {"ok": False, "error": "Шаблон STT-команды не задан"}
            out_base = src_path + ".out"
            proc = _run_template(cfg["command"], {
                "audio": src_path, "out": out_base, "model": model_path,
                "lang": lang, "text": "",
            })
            text = ""
            if os.path.isfile(out_base):
                with open(out_base, "r", encoding="utf-8", errors="replace") as fh:
                    text = fh.read().strip()
            else:
                text = (proc.stdout or b"").decode("utf-8", "replace").strip()
            return ({"ok": True, "text": text, "provider": "command"} if text else
                    {"ok": False, "error": "STT-команда не распознала речь"})
        if engine == "whisper-cli":
            exe = _which("whisper-cli") or _which("whisper")
        elif engine == "whisper":
            exe = _which("whisper") or _which("whisper-cli")
        else:
            exe = _which("whisper-cli")
        if not exe:
            return {"ok": False,
                    "error": "Локальный Whisper не установлен. Скачайте движок в настройках речи."}
        out_base = src_path + ".out"
        if os.path.basename(exe) == "whisper-cli":
            cmd = [exe, "-f", src_path, "-otxt", "-of", out_base]
            if model_path:
                cmd += ["-m", model_path]
            if lang and lang != "auto":
                cmd += ["-l", lang[:2]]
            txt_path = out_base + ".txt"
        else:
            out_dir = os.path.dirname(src_path)
            cmd = [exe, src_path, "--output_format", "txt", "--output_dir", out_dir]
            if model_path:
                cmd += ["--model", model_path]
            if lang and lang != "auto":
                cmd += ["--language", lang[:2]]
            txt_path = os.path.join(out_dir,
                                    os.path.splitext(os.path.basename(src_path))[0] + ".txt")
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL,
                       stderr=subprocess.DEVNULL, timeout=600)
        text = ""
        if os.path.isfile(txt_path):
            with open(txt_path, "r", encoding="utf-8", errors="replace") as fh:
                text = fh.read().strip()
        for path in (txt_path, out_base):
            try:
                os.unlink(path)
            except OSError:
                pass
        if not text:
            return {"ok": False, "error": "Whisper не распознал речь"}
        return {"ok": True, "text": text, "provider": "local"}
    except Exception as exc:
        return {"ok": False, "error": "Ошибка локального STT: %s" % exc}
    finally:
        try:
            os.unlink(src_path)
        except OSError:
            pass


def transcribe(payload, filename="audio.webm", language="", model=""):
    """Распознаёт аудио. Возвращает {ok,text} или {ok:False,error}."""
    if not payload:
        return {"ok": False, "error": "Пустой аудиофайл"}
    cfg = stt_config()
    if not cfg["enabled"]:
        return {"ok": False, "error": "STT выключен в настройках"}
    lang = (language or cfg["language"] or "ru").strip()
    provider = cfg["provider"]
    key = cfg["api_key"]
    if provider in CLOUD_STT:
        try:
            endpoint = cfg["url"] or DEFAULT_OPENAI_STT
            if not endpoint.rstrip("/").endswith("/audio/transcriptions"):
                endpoint = endpoint.rstrip("/") + "/audio/transcriptions"
            fields = {"model": model or cfg["model"] or "whisper-1"}
            if lang and lang != "auto":
                fields["language"] = lang[:2]
            ctype = mimetypes.guess_type(filename)[0] or "application/octet-stream"
            body, boundary = _multipart(fields, filename or "audio.webm", payload, ctype)
            headers = {"Content-Type": boundary, "Accept": "application/json"}
            if key:
                headers["Authorization"] = "Bearer " + key
            data, _ = _post_bytes(endpoint, body, headers, timeout=180)
            try:
                parsed = json.loads(data.decode("utf-8", "replace") or "{}")
            except ValueError:
                parsed = {"text": data.decode("utf-8", "replace").strip()}
            text = str(parsed.get("text") or "").strip()
            if not text:
                return {"ok": False, "error": "Сервис не вернул текст"}
            return {"ok": True, "text": text, "provider": provider}
        except urllib.error.HTTPError as exc:
            detail = ""
            try:
                detail = exc.read().decode("utf-8", "replace")[:300]
            except Exception:
                pass
            return {"ok": False, "error": "STT HTTP %s %s" % (exc.code, detail)}
        except Exception as exc:
            return {"ok": False, "error": "Облачный STT недоступен: %s" % exc}

    return _stt_local(cfg, payload, filename, lang, cfg.get("engine") or "local")
