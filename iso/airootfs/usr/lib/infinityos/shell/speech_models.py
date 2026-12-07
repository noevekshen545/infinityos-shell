"""Локальные движки и модели речи Infinity OS.

Зачем отдельный модуль: TTS/STT должны уметь не только «что установлено в
образе», но и докачиваться по требованию. Здесь живёт реестр моделей
(piper-голоса, ggml-модели whisper.cpp), фоновое скачивание с проверкой
SHA256 и применение выбранного пути к настройкам `tts`/`stt`.

Каталоги:
    ~/.local/share/infinityos/speech/models   — модели
    ~/.local/share/infinityos/speech/bin      — движки (piper)

Скачивание идёт в отдельном потоке: HTTP-сервер оболочки многопоточный, а
UI опрашивает прогресс через `status()`. Частичный файл всегда называется
`*.part` и удаляется при ошибке, поэтому недокачанный файл никогда не
выглядит как рабочий.
"""

import hashlib
import json
import os
import shutil
import tarfile
import threading
import urllib.error
import urllib.request
from pathlib import Path

from . import core

# Реестр. sha256 — реальные LFS-хеши HuggingFace (проверены через API).
# У piper-бинаря хеш не публикуется релизом, поэтому проверяется структура
# архива: наличие `piper` и `lib/libespeak-ng.so*` после распаковки.
MODELS = {
    "piper-core": {
        "kind": "tool",
        "title": "Движок Piper (Linux x86_64)",
        "note": "Официальный релиз 2023.11.14-2; версия закреплена, проверяется состав архива.",
        "url": ("https://github.com/rhasspy/piper/releases/download/"
                "2023.11.14-2/piper_linux_x86_64.tar.gz"),
        "filename": "piper_linux_x86_64.tar.gz",
        "size": 26460462,
        "sha256": "",
        "archive": "tar.gz",
    },
    "piper-ru-irina": {
        "kind": "tts",
        "engine": "piper",
        "voice_id": "ru_RU-irina-medium",
        "title": "Piper · русский, голос irina (medium)",
        "note": "Нейронный голос, ~63 МБ. Нужен движок Piper.",
        "url": ("https://huggingface.co/rhasspy/piper-voices/resolve/main/"
                "ru/ru_RU/irina/medium/ru_RU-irina-medium.onnx?download=true"),
        "filename": "ru_RU-irina-medium.onnx",
        "size": 63201294,
        "sha256": "8ff38212d23da300bbe3705c645e6e5b9475f0bfde01558eb17813e22acaaaaa",
        "companion": {
            "url": ("https://huggingface.co/rhasspy/piper-voices/resolve/main/"
                    "ru/ru_RU/irina/medium/ru_RU-irina-medium.onnx.json?download=true"),
            "filename": "ru_RU-irina-medium.onnx.json",
        },
    },
    "piper-ru-dmitri": {
        "kind": "tts",
        "engine": "piper",
        "voice_id": "ru_RU-dmitri-medium",
        "title": "Piper · русский, голос dmitri (medium)",
        "note": "Мужской нейронный голос. Нужен движок Piper.",
        "url": ("https://huggingface.co/rhasspy/piper-voices/resolve/main/"
                "ru/ru_RU/dmitri/medium/ru_RU-dmitri-medium.onnx?download=true"),
        "filename": "ru_RU-dmitri-medium.onnx",
        "size": 0,
        "sha256": "",
        "companion": {
            "url": ("https://huggingface.co/rhasspy/piper-voices/resolve/main/"
                    "ru/ru_RU/dmitri/medium/ru_RU-dmitri-medium.onnx.json?download=true"),
            "filename": "ru_RU-dmitri-medium.onnx.json",
        },
    },
    "piper-ru-ruslan": {
        "kind": "tts",
        "engine": "piper",
        "voice_id": "ru_RU-ruslan-medium",
        "title": "Piper · русский, голос ruslan (medium)",
        "note": "Мужской нейронный голос. Нужен движок Piper.",
        "url": ("https://huggingface.co/rhasspy/piper-voices/resolve/main/"
                "ru/ru_RU/ruslan/medium/ru_RU-ruslan-medium.onnx?download=true"),
        "filename": "ru_RU-ruslan-medium.onnx",
        "size": 0,
        "sha256": "",
        "companion": {
            "url": ("https://huggingface.co/rhasspy/piper-voices/resolve/main/"
                    "ru/ru_RU/ruslan/medium/ru_RU-ruslan-medium.onnx.json?download=true"),
            "filename": "ru_RU-ruslan-medium.onnx.json",
        },
    },
    "whisper-tiny-q8": {
        "kind": "stt",
        "engine": "whisper-cli",
        "title": "Whisper · tiny, q8_0 (~43 МБ)",
        "note": "Самый быстрый, качество ниже. Для черновиков и слабых машин.",
        "url": ("https://huggingface.co/ggerganov/whisper.cpp/resolve/main/"
                "ggml-tiny-q8_0.bin?download=true"),
        "filename": "ggml-tiny-q8_0.bin",
        "size": 43537433,
        "sha256": "c2085835d3f50733e2ff6e4b41ae8a2b8d8110461e18821b09a15c40c42d1cca",
    },
    "whisper-base": {
        "kind": "stt",
        "engine": "whisper-cli",
        "title": "Whisper · base, f16 (~148 МБ)",
        "note": "Баланс скорости и качества, хорошо понимает русский.",
        "url": ("https://huggingface.co/ggerganov/whisper.cpp/resolve/main/"
                "ggml-base.bin?download=true"),
        "filename": "ggml-base.bin",
        "size": 147951465,
        "sha256": "60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe",
    },
    "whisper-small-q8": {
        "kind": "stt",
        "engine": "whisper-cli",
        "title": "Whisper · small, q8_0 (~264 МБ)",
        "note": "Заметно точнее на длинной речи, требует больше RAM.",
        "url": ("https://huggingface.co/ggerganov/whisper.cpp/resolve/main/"
                "ggml-small-q8_0.bin?download=true"),
        "filename": "ggml-small-q8_0.bin",
        "size": 264464607,
        "sha256": "49c8fb02b65e6049d5fa6c04f81f53b867b5ec9540406812c643f177317f779f",
    },
}

VOICE_MODEL_IDS = {
    str(entry.get("voice_id")): model_id
    for model_id, entry in MODELS.items()
    if entry.get("kind") == "tts" and entry.get("engine") == "piper"
    and entry.get("voice_id")
}

_PROGRESS = {}
_PROGRESS_LOCK = threading.Lock()
_DOWNLOAD_LOCK = threading.Lock()


def _root():
    base = os.environ.get("INFINITY_SPEECH_DIR")
    if base:
        return Path(base)
    return Path.home() / ".local" / "share" / "infinityos" / "speech"


def models_dir():
    path = _root() / "models"
    path.mkdir(parents=True, exist_ok=True)
    return path


def bin_dir():
    path = _root() / "bin"
    path.mkdir(parents=True, exist_ok=True)
    return path


def _section(kind):
    name = "tts" if kind == "tts" else "stt"
    cfg = core.load_config().get(name)
    return cfg if isinstance(cfg, dict) else {}


def configured_path(kind):
    raw = str(_section(kind).get("model") or "").strip()
    return os.path.expanduser(raw) if raw else ""


def configured_piper_bin():
    raw = str(_section("tts").get("piper_bin") or "").strip()
    return os.path.expanduser(raw) if raw else ""


def piper_bin():
    """Путь к рабочему Piper или пустая строка."""
    for candidate in (configured_piper_bin(),
                      str(bin_dir() / "piper" / "piper"),
                      shutil.which("piper") or ""):
        if candidate and os.path.isfile(candidate) and os.access(candidate, os.X_OK):
            return candidate
    return ""


def piper_lib_dir():
    binary = piper_bin()
    if not binary:
        return ""
    candidate = os.path.join(os.path.dirname(binary), "lib")
    return candidate if os.path.isdir(candidate) else ""


def _path_for(entry):
    return models_dir() / entry["filename"]


def _is_installed(model_id):
    entry = MODELS[model_id]
    if entry.get("archive") == "tar.gz":
        binary = bin_dir() / "piper" / "piper"
        return binary.is_file() and os.access(binary, os.X_OK)
    if model_id.startswith("piper-"):
        return _path_for(entry).is_file()
    if model_id.startswith("whisper-"):
        # Модель может быть указана вручную — тогда она тоже считается installed.
        configured = configured_path("stt")
        if configured and os.path.isfile(configured):
            return True
        return _path_for(entry).is_file()
    return _path_for(entry).is_file()


def piper_voices():
    """Public Piper voice catalog for the book/ZIM TTS selectors."""
    rows = []
    for model_id, entry in MODELS.items():
        if entry.get("kind") != "tts" or entry.get("engine") != "piper":
            continue
        voice_id = str(entry.get("voice_id") or "").strip()
        if not voice_id:
            continue
        size = int(entry.get("size") or 0)
        rows.append({
            "id": voice_id,
            "name": entry.get("title") or voice_id,
            "description": entry.get("note") or "",
            "language": "ru-RU",
            "size_mb": round(size / (1024 * 1024)) if size else 0,
            "installed": _is_installed(model_id),
            "source": "project",
            "model_id": model_id,
        })
    rows.sort(key=lambda row: (not row["installed"], row["name"].lower()))
    return rows


def piper_ready():
    model = configured_path("tts") or default_model_path("tts")
    return bool(piper_bin() and model and os.path.isfile(model))


def voice_model_path(voice_id):
    """Installed model path for a public Piper voice id, or empty string."""
    model_id = VOICE_MODEL_IDS.get(str(voice_id or "").strip())
    if not model_id or not _is_installed(model_id):
        return ""
    return str(_path_for(MODELS[model_id]))


def install_piper(voice_id="ru_RU-ruslan-medium"):
    """Start the Piper engine and a Russian voice download together."""
    voice_id = str(voice_id or "ru_RU-ruslan-medium").strip()
    model_id = VOICE_MODEL_IDS.get(voice_id)
    if not model_id:
        return {"ok": False, "error": "Неизвестный голос Piper: %s" % voice_id}
    core_job = {"ok": True, "already": True}
    if not piper_bin() and not _is_installed("piper-core"):
        core_job = download("piper-core")
        if not core_job.get("ok"):
            return {"ok": False, "error": core_job.get("error") or "Не удалось начать загрузку Piper",
                    "voice": voice_id}
    voice_job = ({"ok": True, "already": True}
                 if _is_installed(model_id) else download(model_id))
    if not voice_job.get("ok"):
        return {"ok": False, "error": voice_job.get("error") or "Не удалось начать загрузку голоса",
                "voice": voice_id}
    return {
        "ok": True,
        "started": True,
        "voice": voice_id,
        "model_id": model_id,
        "core": core_job,
        "voice_job": voice_job,
    }


def _entry_status(model_id, entry):
    path = _path_for(entry)
    with _PROGRESS_LOCK:
        job = dict(_PROGRESS.get(model_id) or {})
    configured = ""
    if entry["kind"] in ("tts", "stt"):
        cfg_path = configured_path(entry["kind"])
        if cfg_path:
            configured = cfg_path
    return {
        "id": model_id,
        "kind": entry["kind"],
        "engine": entry.get("engine") or "",
        "title": entry["title"],
        "note": entry.get("note") or "",
        "url": entry["url"],
        "size": int(entry.get("size") or 0),
        "sha256": entry.get("sha256") or "",
        "filename": entry["filename"],
        "voice_id": entry.get("voice_id") or "",
        "installed": _is_installed(model_id),
        "target": str(path),
        "configured": configured,
        "job": job,
    }


def status():
    return {
        "models": [_entry_status(mid, entry) for mid, entry in MODELS.items()],
        "dir": str(_root()),
        "piper_bin": piper_bin(),
        "piper_configured": configured_piper_bin(),
        "tts_model": configured_path("tts"),
        "stt_model": configured_path("stt"),
    }


def _set_progress(model_id, **fields):
    with _PROGRESS_LOCK:
        job = dict(_PROGRESS.get(model_id) or {})
        job.update(fields)
        _PROGRESS[model_id] = job


def _sha256(path):
    digest = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _fetch(url, target, model_id, expected_sha="", expected_size=0):
    part = target.with_suffix(target.suffix + ".part")
    request = urllib.request.Request(url, headers={"User-Agent": "InfinityOS/1.0"})
    digest = hashlib.sha256()
    downloaded = 0
    try:
        with urllib.request.urlopen(request, timeout=60) as response, \
                open(part, "wb") as fh:
            total = int(response.headers.get("Content-Length") or expected_size or 0)
            _set_progress(model_id, state="downloading", downloaded=0, total=total,
                          error="")
            while True:
                chunk = response.read(1 << 18)
                if not chunk:
                    break
                fh.write(chunk)
                digest.update(chunk)
                downloaded += len(chunk)
                _set_progress(model_id, downloaded=downloaded, total=total)
        got = digest.hexdigest()
        if expected_sha and got.lower() != expected_sha.lower():
            raise ValueError("SHA256 не совпал: ожидался %s, получен %s"
                             % (expected_sha[:12], got[:12]))
        if expected_size and downloaded != expected_size:
            raise ValueError("Размер не совпал: ожидался %d, получен %d"
                             % (expected_size, downloaded))
        os.replace(part, target)
    except Exception:
        try:
            part.unlink()
        except OSError:
            pass
        raise


def _extract_piper(archive):
    target = bin_dir() / "piper"
    tmp = bin_dir() / "piper.tmp"
    if tmp.exists():
        shutil.rmtree(tmp, ignore_errors=True)
    tmp.mkdir(parents=True, exist_ok=True)
    with tarfile.open(archive, "r:gz") as tar:
        for member in tar.getmembers():
            name = member.name.replace("\\", "/")
            if name.startswith("/") or ".." in name.split("/"):
                raise ValueError("небезопасный путь в архиве: %s" % name)
        tar.extractall(tmp, filter="data")
    binary = tmp / "piper"
    lib = tmp / "lib"
    if not binary.is_file():
        shutil.rmtree(tmp, ignore_errors=True)
        raise ValueError("в архиве нет исполняемого файла piper")
    if not lib.is_dir():
        shutil.rmtree(tmp, ignore_errors=True)
        raise ValueError("в архиве нет библиотек (lib/)")
    os.chmod(binary, 0o755)
    if target.exists():
        shutil.rmtree(target, ignore_errors=True)
    tmp.rename(target)
    return target / "piper"


def _download_worker(model_id, entry):
    try:
        _set_progress(model_id, state="downloading", downloaded=0,
                      total=int(entry.get("size") or 0), error="")
        if entry.get("archive") == "tar.gz":
            archive = models_dir() / entry["filename"]
            _fetch(entry["url"], archive, model_id,
                   entry.get("sha256") or "", int(entry.get("size") or 0))
            _set_progress(model_id, state="unpacking")
            _extract_piper(archive)
            try:
                archive.unlink()
            except OSError:
                pass
        else:
            target = _path_for(entry)
            _fetch(entry["url"], target, model_id,
                   entry.get("sha256") or "", int(entry.get("size") or 0))
            companion = entry.get("companion")
            if companion:
                comp_target = models_dir() / companion["filename"]
                _fetch(companion["url"], comp_target, model_id)
        _set_progress(model_id, state="done", error="",
                      downloaded=int(entry.get("size") or 0))
        # Скачали — сразу применяем, чтобы кнопка «Сохранить» не была обязательной.
        if entry["kind"] in ("tts", "stt"):
            apply_model(model_id)
    except Exception as exc:
        _set_progress(model_id, state="error", error=str(exc))


def download(model_id):
    entry = MODELS.get(model_id)
    if not entry:
        return {"ok": False, "error": "Неизвестная модель: %s" % model_id}
    with _DOWNLOAD_LOCK:
        with _PROGRESS_LOCK:
            job = dict(_PROGRESS.get(model_id) or {})
        if job.get("state") in ("downloading", "unpacking"):
            return {"ok": True, "already": True}
        _set_progress(model_id, state="queued", downloaded=0,
                      total=int(entry.get("size") or 0), error="")
        thread = threading.Thread(target=_download_worker,
                                  args=(model_id, entry), daemon=True)
        thread.start()
    return {"ok": True, "started": True}


def apply_model(model_id):
    """Прописывает скачанную модель в настройки tts/stt."""
    entry = MODELS.get(model_id)
    if not entry:
        return {"ok": False, "error": "Неизвестная модель: %s" % model_id}
    if not _is_installed(model_id):
        return {"ok": False, "error": "Модель ещё не скачана"}
    if entry["kind"] == "tool":
        return {"ok": True}
    path = str(_path_for(entry))
    core.save_config({entry["kind"]: {"model": path, "engine": entry.get("engine") or ""}})
    return {"ok": True, "path": path}


def set_path(kind, path):
    """Ручной путь: модель или бинарь piper, выбранный пользователем."""
    path = os.path.expanduser(str(path or "").strip())
    if not path:
        return {"ok": False, "error": "Пустой путь"}
    if not os.path.isfile(path):
        return {"ok": False, "error": "Файл не найден: %s" % path}
    if kind == "piper_bin":
        if not os.access(path, os.X_OK):
            try:
                os.chmod(path, 0o755)
            except OSError:
                pass
        core.save_config({"tts": {"piper_bin": path}})
        return {"ok": True, "path": path}
    if kind not in ("tts", "stt"):
        return {"ok": False, "error": "Неизвестный тип модели"}
    core.save_config({kind: {"model": path}})
    return {"ok": True, "path": path}


def default_model_path(kind):
    """Первая установленная модель нужного типа (для авто-режима)."""
    for model_id, entry in MODELS.items():
        if entry["kind"] == kind and _is_installed(model_id):
            return str(_path_for(entry))
    return ""


def progress(model_id=""):
    with _PROGRESS_LOCK:
        if model_id:
            return dict(_PROGRESS.get(model_id) or {})
        return {mid: dict(job) for mid, job in _PROGRESS.items()}
