"""GGUF model catalogue and on-demand Hugging Face store.

The curated entries are only a fallback: the AI tab can also search the
Hugging Face API and download a quantisation that fits the current machine.
Every Hugging Face file is pinned by its LFS SHA256 before the local file is
moved into the selected model directory.  Speech models stay in
:mod:`speech_models`; the model page merges both lists.
"""
from __future__ import annotations

import datetime as _datetime
import hashlib
import json
import os
import re
import subprocess
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from . import core, speech_models

HF_API = "https://huggingface.co/api"
HF_REPO_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,95}/[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")
HF_FILE_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._/+=@ -]{0,240}\.gguf$", re.IGNORECASE)
# A recommendation must not point at a model family older than half a year.
RECOMMENDATION_MAX_AGE_DAYS = 180
# GGUF files split into shards cannot be used as a single llama.cpp model.
SPLIT_GGUF_RE = re.compile(r"-\d{5}-of-\d{5}\.gguf$", re.IGNORECASE)
MEDIA_TAGS = {
    "text-to-audio", "text-to-video", "image-to-video", "text-to-image",
    "music-generation", "audio-to-audio", "voice-conversion", "asr",
    "automatic-speech-recognition", "text-to-speech", "tts", "audio.cpp",
    "stable-diffusion.cpp", "transcribe.cpp",
}
# Curated with the same model families as the live HF recommendations.  These
# are the offline fallback and the source for the "recommended" cards.
CATALOG = [
    {
        "id": "qwen3.5-2b-q4",
        "title": "Qwen 3.5 2B Instruct — Q4_K_M",
        "repo": "unsloth/Qwen3.5-2B-GGUF",
        "file": "Qwen3.5-2B-Q4_K_M.gguf",
        "size": 1280835840,
        "sha256": "aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223",
        "note": "Лёгкая модель для 4–8 ГБ RAM: чат, заметки, короткие ответы.",
        "context": 131072,
    },
    {
        "id": "qwen3.5-4b-q4",
        "title": "Qwen 3.5 4B Instruct — Q4_K_M",
        "repo": "unsloth/Qwen3.5-4B-GGUF",
        "file": "Qwen3.5-4B-Q4_K_M.gguf",
        "size": 2740937888,
        "sha256": "00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4",
        "note": "Современная модель для 8 ГБ RAM: чат, код, черновики.",
        "context": 131072,
    },
    {
        "id": "qwen3.5-9b-q4",
        "title": "Qwen 3.5 9B Instruct — Q4_K_M",
        "repo": "unsloth/Qwen3.5-9B-GGUF",
        "file": "Qwen3.5-9B-Q4_K_M.gguf",
        "size": 5680522464,
        "sha256": "03b74727a860a56338e042c4420bb3f04b2fec5734175f4cb9fa853daf52b7e8",
        "note": "Баланс качества и скорости для 16 ГБ RAM или 8 ГБ VRAM.",
        "context": 131072,
    },
    {
        "id": "gemma4-e4b-q4",
        "title": "Gemma 4 E4B Instruct — Q4_K_M",
        "repo": "unsloth/gemma-4-E4B-it-GGUF",
        "file": "gemma-4-E4B-it-Q4_K_M.gguf",
        "size": 4977171584,
        "sha256": "85a896a047553e842f25297ee5b031d64ff30147d9c4af17b1e4b394cd1fab87",
        "note": "Компактная Gemma 4 для 8 ГБ RAM: хороший русский и картинки.",
        "context": 131072,
    },
    {
        "id": "gemma4-12b-q4",
        "title": "Gemma 4 12B Instruct — Q4_K_M",
        "repo": "unsloth/gemma-4-12b-it-GGUF",
        "file": "gemma-4-12b-it-Q4_K_M.gguf",
        "size": 7121861440,
        "sha256": "0a270ec9fe6b34f4a0d33992b6135117b484ebc4766ab76b51d4ae8c457e4c42",
        "note": "Сильные ответы и мультимодальность на 16–32 ГБ RAM.",
        "context": 131072,
    },
    {
        "id": "qwen3.8-27b-q4",
        "title": "Qwen 3.8 27B — UD-Q4_K_M",
        "repo": "unsloth/Qwen3.8-27B-GGUF",
        "file": "Qwen3.8-27B-UD-Q4_K_M.gguf",
        "size": 16564259744,
        "sha256": "1bce504dfecd84153666928a41d8a66706f0158d3a317bc5196b72819d7dc529",
        "note": "Флагман для 32 ГБ RAM или 24 ГБ VRAM.",
        "context": 131072,
    },
]

_PROGRESS: dict[str, dict] = {}
_LOCK = threading.Lock()
_BUSY = False
_HF_CACHE: dict[str, tuple[float, object]] = {}
_HF_CACHE_TTL = 90.0


def _config():
    cfg = core.load_config()
    ai = cfg.get("ai") if isinstance(cfg.get("ai"), dict) else {}
    agent = cfg.get("agent") if isinstance(cfg.get("agent"), dict) else {}
    return ai, agent


def _models_dir() -> Path:
    ai, agent = _config()
    raw = str(ai.get("model_dir") or "").strip()
    if not raw:
        dirs = agent.get("model_dirs")
        if isinstance(dirs, list) and dirs:
            raw = str(dirs[0] or "")
    if not raw:
        raw = "~/Models"
    path = Path(os.path.expanduser(raw))
    try:
        path.mkdir(parents=True, exist_ok=True)
    except OSError:
        path = Path(os.path.expanduser("~/Models"))
        path.mkdir(parents=True, exist_ok=True)
    return path


def _model_dirs() -> list[Path]:
    ai, agent = _config()
    raw_paths = [_models_dir()]
    configured = agent.get("model_dirs")
    if isinstance(configured, list):
        raw_paths.extend(str(item) for item in configured if str(item or "").strip())
    raw_paths.append("~/Models")
    paths: list[Path] = []
    for raw in raw_paths:
        try:
            path = Path(os.path.expanduser(raw))
            path.mkdir(parents=True, exist_ok=True)
            resolved = path.resolve()
        except OSError:
            continue
        if resolved not in paths:
            paths.append(resolved)
    return paths


def _download_url(repo: str, file: str) -> str:
    return "https://huggingface.co/%s/resolve/main/%s?download=true" % (
        repo, urllib.parse.quote(file, safe="/"))


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(4 * 1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _target(entry: dict) -> Path:
    return _models_dir() / str(entry["file"])


def _progress(model_id: str) -> dict:
    with _LOCK:
        return dict(_PROGRESS.get(model_id) or {})


def _set_progress(model_id: str, **fields) -> None:
    with _LOCK:
        job = dict(_PROGRESS.get(model_id) or {})
        job.update(fields)
        _PROGRESS[model_id] = job


def _local_models() -> list[dict]:
    result = []
    seen: set[str] = set()
    for root in _model_dirs():
        for path in sorted(root.rglob("*.gguf")):
            try:
                key = str(path.resolve())
                st = path.stat()
            except OSError:
                continue
            if key in seen:
                continue
            seen.add(key)
            result.append({
                "path": key,
                "name": path.name,
                "size": st.st_size,
                "modified": st.st_mtime,
            })
    return result


def _selected() -> str:
    ai, agent = _config()
    return str(ai.get("model") or ai.get("model_path") or agent.get("model") or "")


def _hardware() -> dict:
    info = core.system_info()
    memory = info.get("memory") if isinstance(info.get("memory"), dict) else {}
    ram_mb = max(1, int((memory.get("total") or 0) // (1024 * 1024)))
    vram_mb = 0
    gpu = ""
    try:
        proc = subprocess.run(
            ["nvidia-smi", "--query-gpu=name,memory.total",
             "--format=csv,noheader,nounits"],
            capture_output=True, text=True, timeout=4, errors="replace",
        )
        if proc.returncode == 0 and proc.stdout.strip():
            first = proc.stdout.splitlines()[0]
            name, _, total = first.partition(",")
            gpu = name.strip()
            vram_mb = max(vram_mb, int(float(total.strip() or 0)))
    except (OSError, ValueError, subprocess.SubprocessError):
        pass
    if vram_mb == 0:
        for card in sorted(Path("/sys/class/drm").glob("card[0-9]")):
            try:
                total = int((card / "device/mem_info_vram_total").read_text().strip())
            except (OSError, ValueError):
                continue
            if total > 0:
                vram_mb = max(vram_mb, int(total // (1024 * 1024)))
                try:
                    gpu = (card / "device/uevent").read_text(errors="replace")
                except OSError:
                    gpu = ""
                break
    return {
        "ram_mb": ram_mb,
        "vram_mb": vram_mb,
        "gpu": gpu,
        "cpu": str(info.get("cpu") or ""),
        "cpus": int(info.get("cpus") or 0),
    }


def _budget_mb(hardware: dict | None = None) -> int:
    hw = hardware or _hardware()
    ram = int(hw.get("ram_mb") or 0)
    vram = int(hw.get("vram_mb") or 0)
    if vram > 0:
        # Let llama.cpp offload most layers to VRAM and keep a small CPU/RAM
        # reserve for the KV cache and the rest of the desktop.
        return max(2048, int(vram * 0.85 + ram * 0.15))
    return max(2048, int(ram * 0.55))


def _fit_label(entry: dict, budget_mb: int) -> str:
    size_mb = max(1, int(entry.get("size") or 0) // (1024 * 1024))
    if size_mb <= budget_mb:
        return "fits"
    return "needs_%d" % size_mb


def recommendations() -> dict:
    hardware = _hardware()
    budget = _budget_mb(hardware)
    selected = _selected()
    items = []
    for entry in CATALOG:
        target = _target(entry)
        items.append({
            **entry,
            "url": _download_url(entry["repo"], entry["file"]),
            "target": str(target),
            "installed": target.is_file(),
            "selected": bool(selected and os.path.realpath(selected) == os.path.realpath(target)),
            "fit": _fit_label(entry, budget),
            "size_mb": int(entry["size"] // (1024 * 1024)),
            "job": _progress(entry["id"]),
        })
    items.sort(key=lambda row: (row["fit"] != "fits", row["size"]))
    return {
        "ok": True,
        "hardware": hardware,
        "budget_mb": budget,
        "items": items,
    }


def status() -> dict:
    local = _local_models()
    selected = _selected()
    rows = []
    for entry in CATALOG:
        target = _target(entry)
        rows.append({
            **entry,
            "url": _download_url(entry["repo"], entry["file"]),
            "target": str(target),
            "installed": target.is_file(),
            "selected": bool(selected and os.path.realpath(selected) == os.path.realpath(target)),
            "job": _progress(entry["id"]),
        })
    recs = recommendations()
    return {
        "ok": True,
        "busy": _BUSY,
        "dir": str(_models_dir()),
        "dirs": [str(path) for path in _model_dirs()],
        "selected": selected,
        "catalog": rows,
        "local": local,
        "hardware": recs["hardware"],
        "budget_mb": recs["budget_mb"],
        "recommendations": recs["items"],
        "speech": speech_models.status(),
    }


def _http_json(url: str, timeout: float = 20.0):
    request = urllib.request.Request(url, headers={
        "User-Agent": "InfinityOS-Models",
        "Accept": "application/json",
    })
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.loads(response.read().decode("utf-8", "replace"))


def _hf_cached(key: str, loader):
    now = time.monotonic()
    cached = _HF_CACHE.get(key)
    if cached is not None and now - cached[0] < _HF_CACHE_TTL:
        return cached[1]
    value = loader()
    _HF_CACHE[key] = (now, value)
    return value


def _parse_modified(value) -> tuple[float, int]:
    raw = str(value or "").strip()
    if raw == "":
        return 0.0, -1
    try:
        stamp = _datetime.datetime.fromisoformat(raw.replace("Z", "+00:00"))
        ts = stamp.timestamp()
        age = max(0, int((time.time() - ts) // 86400))
        return ts, age
    except (ValueError, OSError):
        return 0.0, -1


def _hf_search(query: str, limit: int = 24) -> list[dict]:
    text = str(query or "").strip()
    if text == "":
        return []
    limit = max(1, min(60, int(limit)))
    url = ("%s/models?search=%s&filter=gguf&sort=downloads&direction=-1&limit=%d"
           % (HF_API, urllib.parse.quote(text), limit))

    def load():
        return _http_json(url, timeout=25)

    data = _hf_cached("search:" + text.lower() + ":" + str(limit), load)
    if not isinstance(data, list):
        return []
    result = []
    for item in data:
        if not isinstance(item, dict):
            continue
        repo = str(item.get("id") or "").strip()
        if not HF_REPO_RE.match(repo):
            continue
        tags = [str(tag).lower() for tag in (item.get("tags") or [])]
        if any(tag in MEDIA_TAGS for tag in tags):
            continue
        modified, age = _parse_modified(item.get("lastModified"))
        result.append({
            "repo": repo,
            "name": repo.split("/")[-1],
            "downloads": int(item.get("downloads") or 0),
            "likes": int(item.get("likes") or 0),
            "modified": modified,
            "age_days": age,
            "fresh": 0 <= age <= RECOMMENDATION_MAX_AGE_DAYS,
            "tags": tags[:12],
        })
    result.sort(key=lambda row: (not row["fresh"], -row["downloads"]))
    return result


def search_hf(query: str, limit: int = 24) -> dict:
    try:
        items = _hf_search(query, limit)
    except (OSError, ValueError, urllib.error.URLError) as exc:
        return {"ok": False, "error": str(exc), "items": []}
    return {"ok": True, "items": items}


def _hf_files(repo: str) -> list[dict]:
    repo = str(repo or "").strip()
    if not HF_REPO_RE.match(repo):
        raise ValueError("некорректный репозиторий Hugging Face")
    url = "%s/models/%s/tree/main?recursive=true" % (
        HF_API, urllib.parse.quote(repo, safe="/"))
    data = _hf_cached("tree:" + repo, lambda: _http_json(url, timeout=30))
    if not isinstance(data, list):
        raise ValueError("Hugging Face не вернул список файлов")
    files = []
    for item in data:
        if not isinstance(item, dict):
            continue
        path = str(item.get("path") or "")
        if not HF_FILE_RE.match(path):
            continue
        lower = path.lower()
        if "mmproj" in lower or lower.startswith("mtp/") or SPLIT_GGUF_RE.search(path):
            continue
        size = int(item.get("size") or 0)
        if size <= 0:
            continue
        sha = str((item.get("lfs") or {}).get("oid") or "").strip().lower()
        files.append({
            "path": path,
            "name": path.rsplit("/", 1)[-1],
            "size": size,
            "sha256": sha,
        })
    files.sort(key=lambda row: (row["size"], row["path"]))
    return files


def files_hf(repo: str) -> dict:
    try:
        files = _hf_files(repo)
    except (OSError, ValueError, urllib.error.URLError) as exc:
        return {"ok": False, "error": str(exc), "files": []}
    return {"ok": True, "repo": repo, "files": files}


def _pick_file(files: list[dict], hardware: dict | None = None) -> dict | None:
    if not files:
        return None
    budget = _budget_mb(hardware) * 1024 * 1024
    preferred = []
    for item in files:
        name = item["name"].upper()
        if any(token in name for token in (
                "BF16", "F16", "F32", "Q8_0")):
            continue
        if any(token in name for token in (
                "Q4_K_M", "UD-Q4_K_M", "Q5_K_M", "IQ4_XS", "Q3_K_M",
                "UD-Q4_K_XL", "Q4_0")):
            preferred.append(item)
    pool = preferred or [item for item in files
                         if "BF16" not in item["name"].upper()]
    fitting = [item for item in pool if item["size"] <= budget]
    if fitting:
        return max(fitting, key=lambda item: item["size"])
    return min(pool or files, key=lambda item: item["size"])


def _download_worker(entry: dict) -> None:
    global _BUSY
    model_id = str(entry["id"])
    target = _target(entry)
    part = target.with_suffix(target.suffix + ".part")
    try:
        _set_progress(model_id, state="downloading", percent=0, bytes=0,
                      total=int(entry["size"]), speed=0, error="")
        request = urllib.request.Request(
            _download_url(entry["repo"], entry["file"]),
            headers={"User-Agent": "InfinityOS-Models"})
        started = time.time()
        received = 0
        last = 0.0
        with urllib.request.urlopen(request, timeout=60) as response, open(part, "wb") as handle:
            total = int(response.headers.get("Content-Length") or entry["size"] or 0)
            while True:
                chunk = response.read(1024 * 1024)
                if not chunk:
                    break
                handle.write(chunk)
                received += len(chunk)
                now = time.time()
                if now - last > 0.4 or received == total:
                    percent = min(99, int(received * 100 / total)) if total else 0
                    speed = received / max(0.2, now - started)
                    _set_progress(model_id, state="downloading", percent=percent,
                                  bytes=received, total=total, speed=int(speed))
                    last = now
        _set_progress(model_id, state="verifying", percent=99)
        if entry.get("sha256"):
            digest = _sha256(part)
            if digest.lower() != str(entry["sha256"]).lower():
                part.unlink(missing_ok=True)
                raise ValueError("SHA256 не совпал")
        os.replace(part, target)
        try:
            from . import agent as agent_mod
            agent_mod.invalidate_models()
        except Exception:
            pass
        _set_progress(model_id, state="done", percent=100, bytes=received,
                      total=received, error="", path=str(target))
    except Exception as exc:  # noqa: BLE001
        try:
            part.unlink(missing_ok=True)
        except OSError:
            pass
        _set_progress(model_id, state="error", error=str(exc), percent=0)
    finally:
        with _LOCK:
            _BUSY = False


def _start_download(entry: dict) -> dict:
    global _BUSY
    with _LOCK:
        if _BUSY:
            return {"ok": False, "error": "другая модель уже загружается"}
        _BUSY = True
    threading.Thread(target=_download_worker, args=(entry,), daemon=True).start()
    return {"ok": True, "job": _progress(str(entry["id"]))}


def download(model_id: str) -> dict:
    entry = next((x for x in CATALOG if x["id"] == model_id), None)
    if entry is None:
        return {"ok": False, "error": "модель не найдена"}
    if _target(entry).is_file():
        return {"ok": True, "already": True, "path": str(_target(entry))}
    return _start_download(entry)


def download_hf(repo: str, file: str = "", sha256: str = "", title: str = "") -> dict:
    repo = str(repo or "").strip()
    if not HF_REPO_RE.match(repo):
        return {"ok": False, "error": "некорректный репозиторий Hugging Face"}
    file = str(file or "").strip()
    sha256 = str(sha256 or "").strip().lower()
    size = 0
    if file == "":
        try:
            files = _hf_files(repo)
        except (OSError, ValueError, urllib.error.URLError) as exc:
            return {"ok": False, "error": str(exc)}
        chosen = _pick_file(files, _hardware())
        if chosen is None:
            return {"ok": False, "error": "в репозитории нет GGUF-файлов"}
        file = chosen["path"]
        sha256 = chosen["sha256"]
        size = int(chosen["size"])
        title = title or chosen["name"]
    else:
        if not HF_FILE_RE.match(file) or SPLIT_GGUF_RE.search(file):
            return {"ok": False, "error": "некорректный файл модели"}
        # Never install a file whose hash is unknown: the API supplies the
        # LFS object id, and the downloader checks it before the rename.
        if not sha256 or size <= 0:
            try:
                files = _hf_files(repo)
            except (OSError, ValueError, urllib.error.URLError) as exc:
                return {"ok": False, "error": str(exc)}
            match = next((item for item in files if item["path"] == file), None)
            if match is None:
                return {"ok": False, "error": "этот файл не найден в репозитории Hugging Face"}
            sha256 = str(match.get("sha256") or "")
            size = int(match.get("size") or 0)
        title = title or file.rsplit("/", 1)[-1]
    if not sha256:
        return {"ok": False, "error": "Hugging Face не отдал SHA256 для файла"}
    model_id = "hf:" + hashlib.sha1((repo + ":" + file).encode("utf-8")).hexdigest()[:20]
    target = _models_dir() / Path(file).name
    if target.is_file():
        _set_progress(model_id, state="done", percent=100, path=str(target))
        return {"ok": True, "already": True, "path": str(target), "id": model_id}
    entry = {
        "id": model_id,
        "title": title,
        "repo": repo,
        "file": file,
        "size": size,
        "sha256": sha256,
    }
    result = _start_download(entry)
    result["id"] = model_id
    result["target"] = str(target)
    return result


def _start_autostart_if_needed() -> None:
    try:
        from . import agent as agent_mod
        agent_mod.start_autostart_if_enabled()
    except Exception:
        pass


def apply(model_id: str) -> dict:
    entry = next((x for x in CATALOG if x["id"] == model_id), None)
    if entry is None:
        return {"ok": False, "error": "модель не найдена"}
    target = _target(entry)
    if not target.is_file():
        return {"ok": False, "error": "сначала скачайте модель"}
    core.save_config({"ai": {"model": str(target)}})
    _start_autostart_if_needed()
    return {"ok": True, "path": str(target), "title": entry["title"]}


def delete(model_id: str) -> dict:
    entry = next((x for x in CATALOG if x["id"] == model_id), None)
    if entry is None:
        return {"ok": False, "error": "модель не найдена"}
    target = _target(entry)
    selected = _selected()
    if selected and os.path.realpath(selected) == os.path.realpath(target):
        # Never leave llama/Hermes pointing at a file that is about to vanish.
        core.save_config({"ai": {"model": ""}})
    try:
        target.unlink(missing_ok=True)
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    try:
        from . import agent as agent_mod
        agent_mod.invalidate_models()
        agent_mod.invalidate_status()
    except Exception:
        pass
    return {"ok": True}


def set_selected_path(path: str) -> dict:
    target = os.path.expanduser(str(path or ""))
    if not os.path.isfile(target):
        return {"ok": False, "error": "файл модели не найден"}
    core.save_config({"ai": {"model": target}})
    try:
        from . import agent as agent_mod
        agent_mod.invalidate_status()
    except Exception:
        pass
    _start_autostart_if_needed()
    return {"ok": True, "path": target}


def delete_local(path: str) -> dict:
    raw = os.path.expanduser(str(path or ""))
    try:
        target = Path(raw).resolve()
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    roots = []
    for root in _model_dirs():
        try:
            roots.append(root.resolve())
        except OSError:
            roots.append(root)
    if not any(target == root or root in target.parents for root in roots):
        return {"ok": False, "error": "файл находится вне папки моделей"}
    if str(target).startswith("/usr/"):
        return {"ok": False, "error": "системные модели удаляются только пакетным менеджером"}
    if target.suffix.lower() != ".gguf":
        return {"ok": False, "error": "можно удалять только .gguf"}
    if _selected() and os.path.realpath(_selected()) == str(target):
        core.save_config({"ai": {"model": ""}})
    try:
        target.unlink()
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    try:
        from . import agent as agent_mod
        agent_mod.invalidate_models()
        agent_mod.invalidate_status()
    except Exception:
        pass
    return {"ok": True, "path": str(target)}


def set_dir(path: str) -> dict:
    raw = os.path.expanduser(str(path or "").strip())
    if raw == "":
        return {"ok": False, "error": "пустой путь"}
    target = Path(raw)
    try:
        target.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    if not target.is_dir():
        return {"ok": False, "error": "это не папка"}
    resolved = str(target.resolve())
    ai, agent = _config()
    old_dirs = agent.get("model_dirs")
    dirs = [resolved]
    if isinstance(old_dirs, list):
        for item in old_dirs:
            item = str(item or "").strip()
            if item and os.path.exists(os.path.expanduser(item)):
                expanded = str(Path(os.path.expanduser(item)).resolve())
                if expanded not in dirs:
                    dirs.append(expanded)
    core.save_config({
        "ai": {**ai, "model_dir": resolved},
        "agent": {**agent, "model_dirs": dirs},
    })
    try:
        from . import agent as agent_mod
        agent_mod.invalidate_models()
    except Exception:
        pass
    return {"ok": True, "dir": resolved, "dirs": dirs,
            "models": _local_models()}
