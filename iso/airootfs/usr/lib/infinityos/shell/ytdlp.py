"""yt-dlp media downloads for the InfinityOS Torrent/Downloads app.

The module owns a small job queue around the `yt-dlp` CLI.  It is deliberately
separate from the aria2/torrent RPC: media sites need yt-dlp's extractors and
ffmpeg merging, while plain HTTP/FTP links are better served by aria2.
"""
import json
import os
import re
import shutil
import signal
import subprocess
import threading
import time
import urllib.parse
import uuid
from pathlib import Path

from . import core

DATA_DIR = core.DATA_DIR / "ytdlp"
JOBS_PATH = DATA_DIR / "jobs.json"
SETTINGS_PATH = DATA_DIR / "settings.json"
DEFAULT_FOLDER = Path.home() / "Downloads" / "Media"
MAX_JOBS = 2
MODES = ("best", "1080", "720", "audio")

_lock = threading.RLock()
_cond = threading.Condition(_lock)
_jobs = []
_procs = {}
_active = 0
_saved_at = {}
_version = ""
_version_checked = 0.0


def _ensure_dir():
    DATA_DIR.mkdir(parents=True, exist_ok=True)


def available():
    return shutil.which("yt-dlp") is not None


def version():
    global _version, _version_checked
    now = time.time()
    if _version and now - _version_checked < 3600:
        return _version
    binary = shutil.which("yt-dlp")
    if binary is None:
        return ""
    try:
        done = subprocess.run([binary, "--version"], stdout=subprocess.PIPE,
                              stderr=subprocess.DEVNULL, timeout=8, text=True)
        _version = (done.stdout or "").strip().splitlines()[0] if done.returncode == 0 else ""
    except (OSError, subprocess.SubprocessError):
        _version = ""
    _version_checked = now
    return _version


def _settings():
    folder = str(DEFAULT_FOLDER)
    try:
        data = json.loads(SETTINGS_PATH.read_text(encoding="utf-8"))
        if isinstance(data, dict) and isinstance(data.get("folder"), str):
            value = data["folder"].strip()
            if value:
                folder = value
    except (OSError, ValueError, TypeError):
        pass
    return {"folder": folder}


def save_settings(payload):
    folder = str((payload or {}).get("folder") or "").strip()
    if folder == "":
        folder = str(DEFAULT_FOLDER)
    target = Path(os.path.expanduser(folder)).resolve()
    if not target.is_dir():
        try:
            target.mkdir(parents=True, exist_ok=True)
        except OSError as exc:
            return {"ok": False, "error": str(exc)}
    _ensure_dir()
    tmp = SETTINGS_PATH.with_suffix(".tmp")
    tmp.write_text(json.dumps({"folder": str(target)}, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, SETTINGS_PATH)
    return {"ok": True, **status()}


def _load():
    global _jobs
    _ensure_dir()
    try:
        data = json.loads(JOBS_PATH.read_text(encoding="utf-8"))
        if isinstance(data, list):
            _jobs = [item for item in data if isinstance(item, dict) and item.get("id")]
    except (OSError, ValueError, TypeError):
        _jobs = []


def _save_locked():
    _ensure_dir()
    tmp = JOBS_PATH.with_suffix(".tmp")
    # Keep the history bounded; 120 entries is enough for the Downloads UI.
    keep = _jobs[-120:]
    tmp.write_text(json.dumps(keep, ensure_ascii=False, indent=1), encoding="utf-8")
    os.replace(tmp, JOBS_PATH)


def _public(job):
    return {key: value for key, value in job.items() if not key.startswith("_")}


def list_jobs():
    with _lock:
        return [_public(job) for job in reversed(_jobs[-120:])]


def _find(job_id):
    for job in _jobs:
        if job.get("id") == job_id:
            return job
    return None


def _update(job, force=False, **fields):
    with _lock:
        job.update(fields)
        job["updated"] = time.time()
        now = time.time()
        if force or now - _saved_at.get(job["id"], 0.0) >= 1.0:
            _saved_at[job["id"]] = now
            _save_locked()


def _num(value):
    try:
        number = float(value)
        return number if number == number else 0.0
    except (TypeError, ValueError):
        return 0.0


def _parse_progress(job, line):
    line = line.strip()
    if line.startswith("before_dl:"):
        _update(job, title=line[len("before_dl:"):].strip() or job.get("title", ""))
        return
    if line.startswith("after_move:"):
        path = line[len("after_move:"):].strip()
        if path:
            _update(job, path=path, status="done", progress=1.0, speed=0, eta=0)
        return
    if line.startswith("download:"):
        fields = line[len("download:"):].split("|")
        if len(fields) >= 6:
            percent = fields[0].strip().replace("%", "")
            downloaded = _num(fields[1])
            total = _num(fields[2])
            speed = _num(fields[3])
            eta = _num(fields[4])
            status = fields[5].strip()
            progress = _num(percent) / 100.0
            if progress <= 0 and total > 0:
                progress = max(0.0, min(1.0, downloaded / total))
            if status == "finished":
                progress = 1.0
            _update(job, progress=max(0.0, min(1.0, progress)),
                    downloaded=downloaded, total=total,
                    speed=speed, eta=eta,
                    status="downloading" if status != "finished" else "merging")
        return
    for prefix in ("[download] Destination: ", "[ExtractAudio] Destination: ",
                   "[Merger] Merging formats into \""):
        if line.startswith(prefix):
            path = line[len(prefix):].strip().rstrip('"')
            if path:
                _update(job, path=path)
            return
    if line.startswith("ERROR:") or "ERROR:" in line[:40]:
        _update(job, error=line[:500], status="error", force=True)


def _command(job):
    binary = shutil.which("yt-dlp")
    if binary is None:
        raise FileNotFoundError("yt-dlp")
    folder = Path(os.path.expanduser(job["folder"])).resolve()
    folder.mkdir(parents=True, exist_ok=True)
    args = [
        binary,
        "--newline",
        "--no-colors",
        "--no-warnings",
        "--retries", "3",
        "--fragment-retries", "3",
        "--concurrent-fragments", "4",
        "--progress-template",
        "download:%(progress._percent_str)s|%(progress.downloaded_bytes)s|"
        "%(progress.total_bytes)s|%(progress.speed)s|%(progress.eta)s|"
        "%(progress.status)s",
        "--print", "before_dl:%(title)s",
        "--print", "after_move:%(filepath)s",
        "--no-mtime",
        "-P", str(folder),
        "-o", "%(title)s [%(id)s].%(ext)s",
    ]
    if not job.get("playlist"):
        args.append("--no-playlist")
    mode = job.get("mode") or "best"
    if mode == "audio":
        args += ["-x", "--audio-format", "mp3", "--audio-quality", "0"]
    else:
        if mode == "1080":
            args += ["-f", "bv*[height<=1080]+ba/b[height<=1080]"]
        elif mode == "720":
            args += ["-f", "bv*[height<=720]+ba/b[height<=720]"]
        else:
            args += ["-f", "bv*+ba/b"]
        args += ["--merge-output-format", "mp4"]
    args.append(job["url"])
    return args


def _run(job):
    global _active
    try:
        with _cond:
            while _active >= MAX_JOBS and job.get("status") == "queued":
                _cond.wait(2)
            if job.get("status") == "canceled":
                return
            _active += 1
        _update(job, status="downloading", force=True)
        command = _command(job)
        proc = subprocess.Popen(
            command,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            bufsize=1,
            start_new_session=True,
            errors="replace",
        )
        with _lock:
            _procs[job["id"]] = proc
        assert proc.stdout is not None
        for line in proc.stdout:
            _parse_progress(job, line)
        code = proc.wait()
        with _lock:
            _procs.pop(job["id"], None)
        if job.get("status") == "canceled":
            _update(job, force=True)
        elif code == 0:
            _update(job, status="done", progress=1.0, speed=0, eta=0, force=True)
        else:
            _update(job, status="error",
                    error=job.get("error") or ("yt-dlp exited with %s" % code),
                    force=True)
    except FileNotFoundError:
        _update(job, status="error", error="yt-dlp is not installed", force=True)
    except Exception as exc:  # noqa: BLE001 - a failed job must not kill the queue
        _update(job, status="error", error=str(exc)[:500], force=True)
    finally:
        with _cond:
            _active = max(0, _active - 1)
            _cond.notify_all()


def start(payload):
    payload = payload or {}
    url = str(payload.get("url") or "").strip()
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return {"ok": False, "error": "only http(s) URLs are supported"}
    if not available():
        return {"ok": False, "error": "yt-dlp is not installed"}
    mode = str(payload.get("mode") or "best").strip().lower()
    if mode not in MODES:
        mode = "best"
    folder = str(payload.get("folder") or "").strip() or _settings()["folder"]
    target = Path(os.path.expanduser(folder)).resolve()
    try:
        target.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    job = {
        "id": uuid.uuid4().hex[:12],
        "url": url,
        "mode": mode,
        "playlist": payload.get("playlist") is True,
        "title": "",
        "status": "queued",
        "progress": 0.0,
        "speed": 0.0,
        "eta": 0.0,
        "downloaded": 0.0,
        "total": 0.0,
        "path": "",
        "folder": str(target),
        "error": "",
        "created": time.time(),
        "updated": time.time(),
    }
    with _lock:
        _jobs.append(job)
        _save_locked()
    threading.Thread(target=_run, args=(job,), name="ytdlp-" + job["id"],
                     daemon=True).start()
    return {"ok": True, "job": _public(job)}


def cancel(job_id):
    job_id = str(job_id or "").strip()
    with _lock:
        job = _find(job_id)
        proc = _procs.get(job_id)
        if job is None:
            return {"ok": False, "error": "job not found"}
        job["status"] = "canceled"
        job["updated"] = time.time()
        _save_locked()
    if proc is not None:
        try:
            os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
        except OSError:
            try:
                proc.terminate()
            except OSError:
                pass
    return {"ok": True, "id": job_id}


def open_path(job_id):
    with _lock:
        job = _find(str(job_id or "").strip())
        target = (job or {}).get("path") or (job or {}).get("folder") or ""
    if not target:
        return {"ok": False, "error": "job not found"}
    opener = shutil.which("xdg-open") or shutil.which("domicile")
    if opener is None:
        return {"ok": False, "error": "no opener"}
    try:
        subprocess.Popen([opener, target], stdout=subprocess.DEVNULL,
                         stderr=subprocess.DEVNULL, start_new_session=True)
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": True, "path": target}


def status():
    with _lock:
        jobs = [_public(job) for job in reversed(_jobs[-120:])]
    return {
        "ok": True,
        "available": available(),
        "version": version(),
        "settings": _settings(),
        "modes": [
            {"id": "best", "label": "Лучшее качество"},
            {"id": "1080", "label": "1080p"},
            {"id": "720", "label": "720p"},
            {"id": "audio", "label": "Только звук (MP3)"},
        ],
        "jobs": jobs,
    }


_load()
