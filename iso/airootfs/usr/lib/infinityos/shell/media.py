"""Медиатека: индекс файлов, воспроизведение через mpv IPC."""
import atexit
import base64
import json
import os
import random
import re
import shutil
import socket
import subprocess
import threading
import time
import urllib.parse
import urllib.request
import zipfile

from .core import load_config

AUDIO = {".mp3", ".flac", ".ogg", ".opus", ".m4a", ".aac", ".wav", ".wma", ".ape", ".mka"}
VIDEO = {".mp4", ".mkv", ".webm", ".avi", ".mov", ".m4v", ".ts", ".flv", ".wmv", ".mpg", ".mpeg"}
MEDIA = AUDIO | VIDEO

_STATE_DIR = os.environ.get("INFINITY_STATE_DIR") or os.path.join(
    os.environ.get("XDG_STATE_HOME") or os.path.expanduser("~/.local/state"), "infinityos")
PIDFILE = os.path.join(_STATE_DIR, "mpv.pid")


def _pid_alive(pid):
    if not pid:
        return False
    try:
        os.kill(int(pid), 0)
        return True
    except (OSError, ValueError):
        return False


def _cmdline(pid):
    try:
        with open(f"/proc/{int(pid)}/cmdline", "rb") as fh:
            return fh.read().replace(b"\x00", b" ").decode("utf-8", "replace")
    except (OSError, ValueError):
        return ""


def _read_pid():
    try:
        with open(PIDFILE, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        return int(data.get("pid") or 0), int(data.get("owner") or 0)
    except (OSError, ValueError, TypeError):
        return 0, 0


def _write_pid(pid):
    try:
        os.makedirs(_STATE_DIR, exist_ok=True)
        with open(PIDFILE, "w", encoding="utf-8") as fh:
            json.dump({"pid": pid, "owner": os.getpid()}, fh)
    except OSError:
        pass


def _drop_pid():
    try:
        os.unlink(PIDFILE)
    except OSError:
        pass


def cleanup_orphans():
    """Гасит mpv, оставшийся от упавшей прошлой сессии."""
    pid, owner = _read_pid()
    stopped = 0
    # Не трогаем mpv, которым владеет живой другой экземпляр оболочки.
    if pid and owner and owner != os.getpid() and _pid_alive(owner):
        return {"ok": True, "stopped": 0}
    if pid and pid != os.getpid() and "mpv" in _cmdline(pid):
        import signal
        try:
            os.kill(pid, signal.SIGTERM)
            for _ in range(20):
                if not _pid_alive(pid):
                    break
                time.sleep(0.1)
            else:
                os.kill(pid, signal.SIGKILL)
            stopped = 1
        except OSError:
            pass
    _drop_pid()
    return {"ok": True, "stopped": stopped}


class Media:
    def __init__(self):
        self.process = None
        self.playlist = []
        self.index = -1
        # 2.4: одно постоянное IPC-соединение с mpv вместо нового unix-сокета
        # на каждое свойство. status() = 8 get_property, мини-плеер опрашивает
        # раз в секунду — это были сотни connect() в минуту.
        self._ipc_sock = None
        self._ipc_buf = b""
        self._ipc_lock = threading.RLock()
        self._ipc_seq = 0
        # Общий кэш статуса: панель (2.5 с) и мини-плеер (1 с) часто
        # запрашивают одно и то же почти одновременно.
        self._status_lock = threading.RLock()
        self._status_cache = None
        self._status_ts = 0.0
        self._status_ttl = 0.7

    def socket_path(self):
        runtime = os.environ.get("XDG_RUNTIME_DIR") or "/tmp"
        return os.path.join(runtime, "infinity-mpv.sock")

    def folders(self):
        config = load_config()
        result = []
        for folder in config.get("media", {}).get("folders", []):
            path = os.path.expanduser(folder)
            if os.path.isdir(path):
                result.append(path)
        return result

    def scan(self):
        items = []
        for root in self.folders():
            for current, dirs, files in os.walk(root):
                dirs[:] = [d for d in dirs if not d.startswith(".")]
                depth = current[len(root):].count(os.sep)
                if depth >= 4:
                    dirs[:] = []
                for name in sorted(files):
                    if name.startswith("."):
                        continue
                    ext = os.path.splitext(name)[1].lower()
                    if ext not in MEDIA:
                        continue
                    path = os.path.join(current, name)
                    try:
                        stat = os.stat(path)
                    except OSError:
                        continue
                    items.append({
                        "path": path,
                        "name": os.path.splitext(name)[0],
                        "ext": ext.lstrip("."),
                        "kind": "video" if ext in VIDEO else "audio",
                        "size": stat.st_size,
                        "mtime": stat.st_mtime,
                        "folder": os.path.basename(root),
                    })
        items.sort(key=lambda i: i["name"].lower())
        return items

    def _ipc_close(self):
        sock = self._ipc_sock
        self._ipc_sock = None
        self._ipc_buf = b""
        if sock is not None:
            try:
                sock.close()
            except OSError:
                pass

    def _ipc_connect(self, timeout):
        if self._ipc_sock is not None:
            return self._ipc_sock
        path = self.socket_path()
        if not os.path.exists(path):
            return None
        sock = None
        try:
            sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
            sock.settimeout(timeout)
            sock.connect(path)
        except OSError:
            if sock is not None:
                try:
                    sock.close()
                except OSError:
                    pass
            return None
        self._ipc_sock = sock
        self._ipc_buf = b""
        return sock

    def _ipc(self, command, timeout=1.5):
        """Один запрос к mpv по постоянному соединению.

        mpv присылает события (`idle`, `end-file`) вперемешку с ответами,
        поэтому каждой команде даём `request_id` и читаем строки до ответа с
        нашим id; события пропускаем. При разрыве соединение закрывается и
        откроется заново на следующей команде.
        """
        lock = getattr(self, "_ipc_lock", None)
        if lock is None:
            # Совместимость с экземплярами, созданными до добавления полей.
            self._ipc_lock = threading.RLock()
            lock = self._ipc_lock
        with lock:
            sock = self._ipc_connect(timeout)
            if sock is None:
                return None
            self._ipc_seq += 1
            request_id = self._ipc_seq
            try:
                payload = {"command": command, "request_id": request_id}
                # Предыдущий вызов мог оставить короткий таймаут от recv.
                sock.settimeout(max(0.1, float(timeout)))
                sock.sendall((json.dumps(payload) + "\n").encode("utf-8"))
                deadline = time.monotonic() + max(0.1, float(timeout))
                while True:
                    # Сначала разбираем уже полученные строки: после ответа в
                    # буфере могли остаться события следующей команды.
                    while b"\n" in self._ipc_buf:
                        line, self._ipc_buf = self._ipc_buf.split(b"\n", 1)
                        try:
                            reply = json.loads(line.decode("utf-8", "replace") or "{}")
                        except ValueError:
                            continue
                        if not isinstance(reply, dict):
                            continue
                        rid = reply.get("request_id")
                        if rid is not None and rid != request_id:
                            continue
                        if rid is None and "event" in reply:
                            continue
                        return reply
                    remaining = deadline - time.monotonic()
                    if remaining <= 0:
                        raise socket.timeout()
                    sock.settimeout(remaining)
                    chunk = sock.recv(65536)
                    if not chunk:
                        raise OSError("mpv IPC closed")
                    self._ipc_buf += chunk
            except (OSError, ValueError):
                self._ipc_close()
                return None

    def _invalidate_status(self):
        with self._status_lock:
            self._status_cache = None
            self._status_ts = 0.0

    def _ensure_player(self):
        if self.process and self.process.poll() is None:
            return
        path = self.socket_path()
        # M1: mpv может быть запущен другим процессом оболочки (файловый
        # менеджер, окно «Медиа», мини-плеер). Раньше здесь безусловно
        # удалялся сокет — это обламывало уже играющий mpv, и звук
        # «пропадал» при открытии второго окна. Переиспользуем живой сокет.
        if os.path.exists(path):
            probe = self._ipc(["get_property", "idle-active"], timeout=1.0)
            if isinstance(probe, dict):
                return
        # Старый сокет мёртв: закрываем наше соединение, иначе следующий _ipc
        # будет писать в несуществующий/пересозданный сокет.
        self._ipc_close()
        try:
            os.unlink(path)
        except OSError:
            pass
        self.process = subprocess.Popen(
            [
                "mpv", "--idle=yes", "--no-terminal", "--really-quiet",
                "--force-window=no", "--keep-open=no",
                # Если звукового устройства нет (VM/сервер), mpv не должен
                # выходить с ошибкой: играем «в тишину», интерфейс живой.
                "--audio-fallback-to-null=yes",
                # I2: видео не должно уходить в lock по idle-таймауту.
                "--stop-screensaver=yes",
                "--input-ipc-server=" + path,
            ],
            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL, start_new_session=True,
        )
        _write_pid(self.process.pid)
        for _ in range(30):
            if os.path.exists(path):
                break
            time.sleep(0.1)

    def play(self, path, playlist=None):
        if not os.path.isfile(path):
            raise FileNotFoundError(path)
        if playlist:
            self.playlist = [p for p in playlist if os.path.isfile(p)]
            try:
                self.index = self.playlist.index(path)
            except ValueError:
                self.index = -1
        elif path not in self.playlist:
            self.playlist = [path]
            self.index = 0
        else:
            # Путь уже в плейлисте — синхронизируем индекс, иначе next()/prev()
            # продолжают с прежнего трека.
            try:
                self.index = self.playlist.index(path)
            except ValueError:
                self.index = 0
        self._ensure_player()
        if len(self.playlist) > 1:
            # Keep the whole queue inside mpv so the mini-player and
            # next/prev see the same playlist across processes.
            self._ipc(["playlist-clear"])
            for item in self.playlist:
                self._ipc(["loadfile", item, "append"])
            result = self._ipc(["playlist-play-index", str(max(0, self.index))])
        else:
            result = self._ipc(["loadfile", path, "replace"])
        self._invalidate_status()
        return bool(result)

    def toggle(self):
        reply = self._ipc(["cycle", "pause"])
        self._invalidate_status()
        return reply

    def stop(self):
        reply = self._ipc(["stop"])
        self._invalidate_status()
        return reply

    def shutdown(self):
        """Завершает mpv при закрытии окна «Медиа»."""
        self._ipc_close()
        self._invalidate_status()
        proc = self.process
        if proc is not None and proc.poll() is None:
            try:
                proc.terminate()
                try:
                    proc.wait(timeout=4)
                except subprocess.TimeoutExpired:
                    proc.kill()
            except OSError:
                pass
        self.process = None
        self.playlist = []
        self.index = 0
        _drop_pid()
        try:
            os.unlink(self.socket_path())
        except OSError:
            pass

    def seek(self, seconds):
        # Абсолютная позиция: мини-плеер и MCP присылают конкретную секунду
        # (доля дорожки × длительность), а не «+N секунд». С относительным
        # режимом клик по прогрессу уводил позицию за конец файла.
        reply = self._ipc(["seek", seconds, "absolute"])
        self._invalidate_status()
        return reply

    def volume(self, value=None):
        if value is None:
            return self._ipc(["get_property", "volume"])
        reply = self._ipc(["set_property", "volume", value])
        self._invalidate_status()
        return reply

    def next(self, step=1):
        if not self.playlist:
            reply = self._ipc(["playlist-next" if step > 0 else "playlist-prev", "weak"])
            self._invalidate_status()
            return bool(reply)
        self.index = (self.index + step) % len(self.playlist)
        return self.play(self.playlist[self.index])

    def speed(self, value=None):
        """Read or set playback speed (0.25x–4.0x)."""
        if value is None:
            reply = self._ipc(["get_property", "speed"])
            data = reply.get("data") if isinstance(reply, dict) else None
            try:
                return float(data)
            except (TypeError, ValueError):
                return 1.0
        try:
            level = max(0.25, min(4.0, float(value)))
        except (TypeError, ValueError):
            level = 1.0
        reply = self._ipc(["set_property", "speed", level])
        self._invalidate_status()
        return reply

    def tracks(self):
        """Return audio/subtitle tracks from mpv."""
        reply = self._ipc(["get_property", "track-list"])
        raw = reply.get("data") if isinstance(reply, dict) else None
        result = {"audio": [], "subtitle": [], "audio_selected": "", "subtitle_selected": ""}
        if not isinstance(raw, list):
            return result
        for item in raw:
            if not isinstance(item, dict):
                continue
            kind = str(item.get("type") or "")
            if kind not in ("audio", "subtitle"):
                continue
            ident = item.get("id")
            row = {
                "id": str(ident) if ident is not None else "",
                "title": str(item.get("title") or ""),
                "lang": str(item.get("lang") or ""),
                "codec": str(item.get("codec") or ""),
                "channels": item.get("channels") or 0,
                "external": bool(item.get("external")),
                "selected": bool(item.get("selected")),
            }
            result[kind].append(row)
            if row["selected"]:
                result[kind + "_selected"] = row["id"]
        return result

    def _set_track(self, prop, track_id):
        value = "" if track_id is None else str(track_id).strip()
        if value in ("", "auto", "no", "none"):
            setting = "no" if value in ("no", "none") else "auto"
        else:
            try:
                setting = int(value)
            except (TypeError, ValueError):
                return None
        reply = self._ipc(["set_property", prop, setting])
        self._invalidate_status()
        return reply

    def set_audio_track(self, track_id):
        return self._set_track("aid", track_id)

    def set_subtitle_track(self, track_id):
        return self._set_track("sid", track_id)

    def set_subtitles_visible(self, visible):
        reply = self._ipc(["set_property", "sub-visibility", bool(visible)])
        self._invalidate_status()
        return reply

    def status(self):
        with self._status_lock:
            now = time.monotonic()
            if (self._status_cache is not None
                    and now - self._status_ts < self._status_ttl):
                # Возвращаем копию верхнего уровня: вызывающие добавляют поля
                # (совместимость со старым API), кэш они менять не должны.
                return dict(self._status_cache)
            props = ["media-title", "pause", "time-pos", "duration", "idle-active", "path", "volume", "speed"]
            result = {}
            alive = False
            for prop in props:
                reply = self._ipc(["get_property", prop])
                if isinstance(reply, dict):
                    alive = True
                result[prop] = reply.get("data") if isinstance(reply, dict) else None
            # Очередь берём у самого mpv: список в памяти процесса пуст, если
            # воспроизведение запустил другой процесс оболочки (ФМ/Медиа).
            playlist = []
            reply = self._ipc(["get_property", "playlist"])
            raw = reply.get("data") if isinstance(reply, dict) else None
            if isinstance(raw, list):
                for item in raw:
                    if not isinstance(item, dict):
                        continue
                    path = item.get("filename") or ""
                    title = item.get("title")
                    if not title:
                        guess = _guess_title(os.path.basename(path))
                        title = guess[1] if isinstance(guess, tuple) else guess
                    playlist.append({"path": path, "title": title})
            running = self.process is not None and self.process.poll() is None
            # mpv мог быть запущен другим процессом оболочки: ориентируемся на
            # живой IPC-сокет, иначе мини-плеер считал, что «ничего не играет»,
            # хотя музыка звучала.
            running = running or alive
            volume = result.get("volume")
            current = result.get("path") or ""
            # Обложка текущего трека: мини-плеер и панель раньше всегда показывали
            # иконку ноты, потому что /api/media/status не отдавал cover. Теперь
            # проверяем сохранённую обложку по пути трека и отдаём URL, если она
            # есть. Ошибки чтения не должны ломать статус.
            cover = ""
            if current:
                try:
                    ident = _track_id(current)
                    if _track_cover_path(ident).is_file():
                        cover = "/api/media/cover/" + urllib.parse.quote(ident)
                except Exception:
                    cover = ""
            payload = {
                "running": running,
                "playing": running and not result.get("idle-active", True),
                "title": result.get("media-title") or "",
                "path": current,
                "cover": cover,
                "paused": bool(result.get("pause")),
                "position": result.get("time-pos") or 0,
                "duration": result.get("duration") or 0,
                # 0 — валидное значение (mute): раньше `or 100` превращал его в 100.
                "volume": 100 if volume is None else volume,
                "speed": result.get("speed") if result.get("speed") is not None else 1.0,
                "playlist": playlist,
            }
            self._status_cache = dict(payload)
            self._status_ts = time.monotonic()
            return dict(payload)


media = Media()


# ─────────────────── совместимость с эталонным интерфейсом ───────────────────
import hashlib
from pathlib import Path

from .core import DATA_DIR


_STATE_LOCK = threading.RLock()


def _locked(fn):
    """Сериализует «прочитал-изменил-записал»: фоновые задачи не должны
    затирать настройки, сохранённые из интерфейса."""
    def wrapper(*args, **kwargs):
        with _STATE_LOCK:
            return fn(*args, **kwargs)
    wrapper.__name__ = getattr(fn, "__name__", "locked")
    return wrapper


def _media_state_path():
    return Path(DATA_DIR) / "media_compat.json"


def _load_state():
    try:
        with open(_media_state_path(), "r", encoding="utf-8") as fh:
            data = json.load(fh)
            if isinstance(data, dict):
                return data
    except (OSError, ValueError):
        pass
    return {}


def _save_state(state):
    try:
        path = _media_state_path()
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".tmp")
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump(state, fh, ensure_ascii=False, indent=2)
        os.replace(tmp, path)
    except OSError:
        pass


def _track_id(path):
    return hashlib.sha1(str(path).encode("utf-8", "replace")).hexdigest()[:16]


def _duration(path):
    """Длительность трека в секундах: wave/mutagen, затем ffprobe."""
    ext = os.path.splitext(path)[1].lower()
    if ext == ".wav":
        try:
            import wave
            with wave.open(path, "rb") as fh:
                rate = fh.getframerate() or 0
                frames = fh.getnframes() or 0
            if rate:
                return round(frames / float(rate), 1)
        except (OSError, EOFError, wave.Error):
            pass
    try:
        import mutagen  # type: ignore
        info = mutagen.File(path)
        if info is not None and getattr(info, "info", None) is not None:
            length = getattr(info.info, "length", 0) or 0
            if length:
                return round(float(length), 1)
    except Exception:
        pass
    try:
        out = subprocess.run(
            ["ffprobe", "-v", "quiet", "-show_entries", "format=duration",
             "-of", "default=noprint_wrappers=1:nokey=1", path],
            capture_output=True, text=True, timeout=6)
        value = (out.stdout or "").strip()
        if value:
            return round(float(value), 1)
    except (OSError, ValueError, subprocess.SubprocessError):
        pass
    return 0


def _guess_title(name):
    stem = os.path.splitext(os.path.basename(name))[0]
    if " - " in stem:
        artist, _, title = stem.partition(" - ")
        return artist.strip(), title.strip()
    return "", stem


def music_index(limit=0, offset=0, genre=None, mood=None):
    state = _load_state()
    favorites = set(state.get("favorite_tracks") or [])
    hidden = set(state.get("hidden_tracks") or [])
    meta_map = state.get("track_meta") if isinstance(state.get("track_meta"), dict) else {}
    tracks = []
    directories = set()
    for item in media.scan():
        if item["kind"] != "audio":
            continue
        ident = _track_id(item["path"])
        if ident in hidden or item["path"] in hidden:
            continue
        artist, title = _guess_title(item["name"])
        meta = meta_map.get(ident) if isinstance(meta_map.get(ident), dict) else {}
        cover = _track_cover_path(ident)
        directories.add(os.path.dirname(item["path"]))
        track = {
            "id": ident,
            "path": item["path"],
            "filepath": item["path"],
            "filename": os.path.basename(item["path"]),
            "title": meta.get("title") or title or item["name"],
            "artist": meta.get("artist") or artist or "Неизвестный исполнитель",
            "album": meta.get("album") or os.path.basename(os.path.dirname(item["path"])) or "Без альбома",
            "albumartist": artist,
            "genre": meta.get("genre") or "",
            "year": meta.get("year") or 0,
            "track_number": meta.get("track_number") or 0,
            "disc_number": 1,
            "duration": _duration(item["path"]),
            "file_size": item["size"],
            "has_cover": cover.is_file(),
            "has_lyrics": bool(meta.get("lyrics")),
            "favorite": ident in favorites,
            "mtime": item["mtime"],
        }
        tracks.append(track)
    if genre:
        tracks = [t for t in tracks if (t.get("genre") or "").lower() == genre.lower()]
    total = len(tracks)
    try:
        offset = max(0, int(offset))
    except (TypeError, ValueError):
        offset = 0
    if limit:
        try:
            tracks = tracks[offset:offset + int(limit)]
        except (TypeError, ValueError):
            pass
    return {"tracks": tracks, "total": total, "directories": sorted(directories),
            "indexed_at": int(time.time())}


def video_index():
    state = _load_state()
    hidden = set(state.get("hidden_videos") or [])
    meta_map = state.get("video_meta") if isinstance(state.get("video_meta"), dict) else {}
    videos = []
    directories = set(media.folders())
    for item in media.scan():
        if item["kind"] != "video":
            continue
        ident = _track_id(item["path"])
        if ident in hidden or item["path"] in hidden:
            continue
        meta = meta_map.get(ident) if isinstance(meta_map.get(ident), dict) else {}
        poster = _poster_path(ident)
        stills = []
        for name in meta.get("stills") or []:
            if name and (_posters_dir() / name).is_file():
                stills.append("/api/media/still/" + urllib.parse.quote(str(name)))
        ext = os.path.splitext(item["path"])[1].lower()
        videos.append({
            "id": ident,
            "path": item["path"],
            "filepath": item["path"],
            "filename": os.path.basename(item["path"]),
            "directory": os.path.dirname(item["path"]),
            "title": meta.get("title") or item["name"],
            "overview": meta.get("overview") or "",
            "director": meta.get("director") or "",
            "year": meta.get("year") or 0,
            "genres": list(meta.get("genres") or []),
            "actors": list(meta.get("actors") or []),
            "stills": stills,
            "duration": 0,
            "file_size": item["size"],
            "is_valid": int(meta.get("is_valid", 1)),
            "validation_error": meta.get("validation_error") or "",
            "poster_url": ("/api/media/poster/" + ident) if poster.is_file() else "",
            "backdrop_url": "",
            "has_poster": poster.is_file(),
            "needs_transcode": ext not in (".mp4", ".m4v", ".webm"),
            "mtime": item["mtime"],
        })
    return {"videos": videos, "total": len(videos),
            "directories": sorted(directories),
            "indexed_at": int(time.time())}


def search(query, limit=50):
    """Поиск по музыке и видео для строки поиска мини-плеера.

    Возвращает `results` (треки — их ждёт `aibar_player.js`), а также
    отдельные списки `tracks`, `videos`, `playlists`, чтобы страница
    «Медиа» могла показать всё найденное без второго запроса.
    """
    term = str(query or "").strip().lower()
    if not term:
        return {"ok": True, "query": "", "results": [], "tracks": [],
                "videos": [], "playlists": [], "total": 0}

    def _hit(values):
        return any(term in str(v or "").lower() for v in values)

    tracks = [t for t in music_index()["tracks"]
              if _hit((t.get("title"), t.get("artist"), t.get("album"),
                       t.get("genre"), t.get("filename")))]
    videos = [v for v in video_index()["videos"]
              if _hit((v.get("title"), v.get("filename"), v.get("overview"),
                       v.get("director"), " ".join(v.get("genres") or []),
                       " ".join(v.get("actors") or [])))]
    playlists = [p for p in get_playlists()
                 if _hit((p.get("name"), p.get("description")))]
    try:
        limit = max(0, min(int(limit or 0), 500))
    except (TypeError, ValueError):
        limit = 50
    if limit:
        tracks, videos, playlists = (tracks[:limit], videos[:limit],
                                     playlists[:limit])
    return {"ok": True, "query": str(query or ""), "results": tracks,
            "tracks": tracks, "videos": videos, "playlists": playlists,
            "total": len(tracks) + len(videos) + len(playlists)}


def statistics():
    idx = music_index()
    vidx = video_index()
    tracks = idx["tracks"]
    genres = {}
    for track in tracks:
        name = track.get("genre") or "Без жанра"
        genres[name] = genres.get(name, 0) + 1
    state = _load_state()
    return {
        "music": {
            "total_tracks": len(tracks),
            "total_size": sum(t.get("file_size") or 0 for t in tracks),
            "total_duration": sum(t.get("duration") or 0 for t in tracks),
            "artists": len({t["artist"] for t in tracks}),
            "albums": len({(t["artist"], t["album"]) for t in tracks}),
            "genres": genres,
            "top_tracks": [],
            "top_artists": [],
        },
        "video": {
            "total_videos": len(vidx["videos"]),
            "valid_videos": len(vidx["videos"]),
            "corrupted": [],
            "total_size": sum(v.get("file_size") or 0 for v in vidx["videos"]),
            "total_duration": 0,
        },
        "favorites": {"tracks": len(state.get("favorite_tracks") or []),
                      "videos": len(state.get("favorite_videos") or [])},
    }


def get_settings():
    config = load_config()
    media_cfg = config.get("media") if isinstance(config.get("media"), dict) else {}
    folders = list(media_cfg.get("folders") or [])
    out = {"folders": folders, "music_dirs": folders,
           "video_dirs": folders, "theme": media_cfg.get("theme") or "light"}
    # Остальные ключи (тема, поиск, LLM-описания, транскодер…) не теряем:
    # панель настроек показывает их и ждёт, что они сохранятся.
    for key, value in media_cfg.items():
        if key not in out:
            out[key] = value
    return out


def save_settings(patch):
    if not isinstance(patch, dict):
        return {"ok": False, "error": "Нужен объект настроек"}
    patch = dict(patch)
    folders = patch.get("folders")
    if folders is None:
        folders = patch.get("music_dirs")
    if folders is None:
        folders = patch.get("video_dirs")
    for key in ("folders", "music_dirs", "video_dirs"):
        patch.pop(key, None)
    data = {str(k): v for k, v in patch.items() if isinstance(k, str)}
    if isinstance(folders, list):
        data["folders"] = [str(p) for p in folders]
    try:
        from . import core
        core.save_config({"media": data})
        return {"ok": True, "settings": get_settings()}
    except (OSError, ValueError, TypeError) as exc:
        return {"ok": False, "error": str(exc)}


def get_playlists():
    return _load_state().get("playlists") or []


def favorite_ids():
    """ID избранного — именно их ждёт раздел «Избранное» на странице «Медиа»."""
    state = _load_state()
    return {
        "tracks": sorted(set(state.get("favorite_tracks") or [])),
        "videos": sorted(set(state.get("favorite_videos") or [])),
    }


def favorites():
    """Полные объекты избранного (для карточек фильмов/серий)."""
    state = _load_state()
    track_ids = set(state.get("favorite_tracks") or [])
    video_ids = set(state.get("favorite_videos") or [])
    return {
        "tracks": [t for t in music_index()["tracks"] if t["id"] in track_ids],
        "videos": [v for v in video_index()["videos"] if v["id"] in video_ids],
    }


def _favorite_set(kind, item_id):
    if not item_id:
        return None, None
    state = _load_state()
    key = "favorite_tracks" if kind == "track" else "favorite_videos"
    items = set(state.get(key) or [])
    return state, (key, items)


@_locked
def favorite_add(kind, item_id):
    state, bucket = _favorite_set(kind, item_id)
    if state is None:
        return {"ok": False, "error": "Пустой id"}
    key, items = bucket
    items.add(item_id)
    state[key] = sorted(items)
    _save_state(state)
    return {"ok": True, "favorite": True}


@_locked
def favorite_remove(kind, item_id):
    state, bucket = _favorite_set(kind, item_id)
    if state is None:
        return {"ok": False, "error": "Пустой id"}
    key, items = bucket
    items.discard(item_id)
    state[key] = sorted(items)
    _save_state(state)
    return {"ok": True, "favorite": False}


@_locked
def favorite_toggle(kind, item_id):
    state, bucket = _favorite_set(kind, item_id)
    if state is None:
        return {"ok": False, "error": "Пустой id"}
    key, items = bucket
    enabled = item_id not in items
    if enabled:
        items.add(item_id)
    else:
        items.discard(item_id)
    state[key] = sorted(items)
    _save_state(state)
    return {"ok": True, "favorite": enabled}


# ───────────────────────────── рекомендации ─────────────────────────────

_RECOMMEND_KINDS = ("music", "video", "series")
_SERIES_EPISODE_RE = re.compile(
    r"(?i)(?:^|[._\s\-\[\(])s(\d{1,2})e(\d{1,3})(?=[._\s\-\]\)]|$)"
    r"|(?<!\d)(\d{1,2})[xх](\d{1,3})(?!\d)")


def recommend_state():
    cfg = load_config().get("media")
    cfg = cfg if isinstance(cfg, dict) else {}
    return {"ok": True, "music": True,
            "video": bool(cfg.get("recommend_video_enabled")),
            "profile": "default"}


def recommend_flag(enabled):
    enabled = bool(enabled)
    from . import core
    cfg = core.load_config().get("media")
    patch = dict(cfg) if isinstance(cfg, dict) else {}
    patch["recommend_video_enabled"] = enabled
    core.save_config({"media": patch})
    return {"ok": True, "enabled": enabled}


def _series_groups(videos):
    """Группирует видео в сериалы по S01E02 / 1x02 в имени файла."""
    groups = {}
    for video in videos:
        name = os.path.basename(str(video.get("path") or video.get("filename") or ""))
        match = _SERIES_EPISODE_RE.search(name)
        if not match:
            continue
        prefix = re.sub(r"[._]+", " ", name[:match.start(0)]).strip(" ._-[]()")
        if not prefix:
            continue
        season = int(match.group(1) or match.group(3) or 1)
        group = groups.setdefault(prefix.lower(), {
            "name": prefix, "seasons": set(), "episodes": []})
        group["seasons"].add(season)
        group["episodes"].append(video)
    return groups


def _rec_why(label, value):
    return "%s: %s" % (label, value)


def _actor_name(value):
    if isinstance(value, dict):
        return str(value.get("name") or value.get("actor") or "").strip()
    return str(value or "").strip()


def _actor_names(values):
    return {_actor_name(v) for v in (values or []) if _actor_name(v)}


def _rec_page(scored, limit, offset):
    scored.sort(key=lambda item: (-item.get("_rec_score", 0),
                                  str(item.get("title") or "").lower()))
    total = len(scored)
    page = scored[offset:offset + limit] if limit else scored[offset:]
    for item in page:
        item.pop("_rec_score", None)
    return {"recommendations": page, "total": total,
            "reason": "" if total else "no_match"}


def _recommend_music(limit, offset):
    state = _load_state()
    favorites = set(state.get("favorite_tracks") or [])
    pool = music_index()["tracks"]
    seeds = [t for t in pool if t.get("id") in favorites]
    if not seeds:
        return {"recommendations": [], "total": 0, "reason": "no_interests"}
    artists = {t.get("artist") for t in seeds if t.get("artist")}
    albums = {(t.get("artist"), t.get("album")) for t in seeds
              if t.get("album")}
    genres = {str(t.get("genre") or "").lower() for t in seeds if t.get("genre")}
    scored = []
    for track in pool:
        if track.get("id") in favorites:
            continue
        score = 0
        why = []
        artist = track.get("artist")
        if artist and artist in artists:
            score += 4
            why.append(_rec_why("Исполнитель", artist))
        if (track.get("artist"), track.get("album")) in albums:
            score += 2
            why.append(_rec_why("Альбом", track.get("album")))
        genre = track.get("genre") or ""
        if genre and genre.lower() in genres:
            score += 3
            why.append(_rec_why("Жанр", genre))
        if score:
            item = dict(track)
            item["why"] = why[:3]
            item["_rec_score"] = score
            scored.append(item)
    return _rec_page(scored, limit, offset)


def _recommend_movies(limit, offset):
    state = _load_state()
    favorites = set(state.get("favorite_videos") or [])
    videos = video_index()["videos"]
    groups = _series_groups(videos)
    episode_ids = {v["id"] for g in groups.values() for v in g["episodes"]}
    pool = [v for v in videos if v["id"] not in episode_ids]
    seeds = [v for v in pool if v["id"] in favorites]
    if not seeds:
        return {"recommendations": [], "total": 0, "reason": "no_interests"}
    directors = {v.get("director") for v in seeds if v.get("director")}
    actors = set()
    for video in seeds:
        actors |= _actor_names(video.get("actors"))
    genres = set()
    for video in seeds:
        genres.update(str(g).lower() for g in (video.get("genres") or []) if g)
    scored = []
    for video in pool:
        if video["id"] in favorites:
            continue
        score = 0
        why = []
        if video.get("director") and video["director"] in directors:
            score += 5
            why.append(_rec_why("Режиссёр", video["director"]))
        common_actors = sorted(_actor_names(video.get("actors")) & actors)
        if common_actors:
            score += 2 * len(common_actors)
            why.append(_rec_why("Актёр", common_actors[0]))
        common_genres = [g for g in (video.get("genres") or [])
                         if str(g).lower() in genres]
        if common_genres:
            score += 3
            why.append(_rec_why("Жанр", common_genres[0]))
        if score:
            item = dict(video)
            item["why"] = why[:3]
            item["_rec_score"] = score
            scored.append(item)
    return _rec_page(scored, limit, offset)


def _recommend_series(limit, offset):
    state = _load_state()
    favorites = set(state.get("favorite_videos") or [])
    videos = video_index()["videos"]
    groups = _series_groups(videos)
    if not groups:
        return {"recommendations": [], "total": 0, "reason": "no_interests"}
    series_meta = _meta_map(state, "series_meta")
    catalog = []
    for group in groups.values():
        meta = series_meta.get(group["name"]) or {}
        genres = set(meta.get("genres") or [])
        actors = _actor_names(meta.get("actors"))
        directors = {meta["director"]} if meta.get("director") else set()
        overview = meta.get("overview") or ""
        poster = ""
        for episode in group["episodes"]:
            if not poster and episode.get("poster_url"):
                poster = episode["poster_url"]
            genres.update(episode.get("genres") or [])
            actors |= _actor_names(episode.get("actors"))
            if episode.get("director"):
                directors.add(episode["director"])
            if not overview:
                overview = episode.get("overview") or ""
        catalog.append({
            "series": group["name"],
            "title": group["name"],
            "poster_url": poster,
            "episodes": len(group["episodes"]),
            "seasons": len(group["seasons"]),
            "number_of_seasons": len(group["seasons"]),
            "genres": sorted(genres),
            "overview": overview,
            "_ids": {e["id"] for e in group["episodes"]},
            "_actors": actors,
            "_directors": directors,
        })
    seeds = [s for s in catalog if s["_ids"] & favorites]
    if not seeds:
        return {"recommendations": [], "total": 0, "reason": "no_interests"}
    actors = set()
    directors = set()
    genres = set()
    for seed in seeds:
        actors |= seed["_actors"]
        directors |= seed["_directors"]
        genres.update(str(g).lower() for g in seed["genres"] if g)
    scored = []
    for series in catalog:
        if series in seeds:
            continue
        score = 0
        why = []
        common_directors = sorted(series["_directors"] & directors)
        if common_directors:
            score += 5
            why.append(_rec_why("Режиссёр", common_directors[0]))
        common_actors = sorted(series["_actors"] & actors)
        if common_actors:
            score += 2 * len(common_actors)
            why.append(_rec_why("Актёр", common_actors[0]))
        common_genres = [g for g in series["genres"]
                         if str(g).lower() in genres]
        if common_genres:
            score += 3
            why.append(_rec_why("Жанр", common_genres[0]))
        if score:
            item = dict(series)
            item.pop("_ids", None)
            item.pop("_actors", None)
            item.pop("_directors", None)
            item["why"] = why[:3]
            item["_rec_score"] = score
            scored.append(item)
    return _rec_page(scored, limit, offset)


def recommendations(kind="music", limit=20, offset=0):
    kind = str(kind or "music").lower()
    if kind not in _RECOMMEND_KINDS:
        kind = "music"
    try:
        limit = max(0, min(100, int(limit or 20)))
    except (TypeError, ValueError):
        limit = 20
    try:
        offset = max(0, int(offset or 0))
    except (TypeError, ValueError):
        offset = 0
    if kind == "video":
        return _recommend_movies(limit, offset)
    if kind == "series":
        return _recommend_series(limit, offset)
    return _recommend_music(limit, offset)


def decode_path(encoded):
    """Декодировать base64url-путь из /api/media/stream/<...>."""
    if not encoded:
        return ""
    data = str(encoded).replace("-", "+").replace("_", "/")
    data += "=" * (-len(data) % 4)
    try:
        return base64.b64decode(data).decode("utf-8")
    except (ValueError, UnicodeDecodeError):
        return ""


def _find_path(ident):
    ident = str(ident or "")
    if not ident:
        return ""
    if os.path.isabs(ident) and os.path.isfile(ident):
        # P1-7: поток не должен отдавать /proc, /sys, /dev и runtime-секреты.
        from . import files as _files
        if _files._denied(ident):
            return ""
        try:
            # Files may open a user's own media outside the library. Never
            # serve root-owned system files such as /etc/passwd.
            if os.stat(ident).st_uid != getattr(os, "getuid", lambda: 0)():
                return ""
        except OSError:
            return ""
        return ident
    for item in media.scan():
        if _track_id(item["path"]) == ident or item["path"] == ident:
            return item["path"]
    return ""


def _media_roots():
    roots = []
    for root in media.folders():
        try:
            roots.append(os.path.realpath(os.path.abspath(root)))
        except OSError:
            continue
    return roots


def _media_path(path):
    """True when *path* resolves inside a configured media folder."""
    if not path:
        return False
    try:
        real = os.path.realpath(os.path.abspath(str(path)))
    except OSError:
        return False
    return any(real == root or real.startswith(root + os.sep)
               for root in _media_roots())


def photos_state():
    """Совместимость: состояние загрузки личных фото теперь в photos.py."""
    from . import photos as _photos
    return _photos.upload_state()


# ─────────────────────────── метаданные и файлы обложек ───────────────────────────

_ROOT_LOCK = threading.RLock()


def _media_root():
    return Path(DATA_DIR) / "media"


def _covers_dir():
    return _media_root() / "covers"


def _posters_dir():
    return _media_root() / "posters"


def _sessions_dir():
    return _media_root() / "upload_sessions"


def _media_key(ident):
    return hashlib.sha1(str(ident).encode("utf-8", "replace")).hexdigest()[:16]


def _track_cover_path(ident):
    return _covers_dir() / (_media_key(ident) + ".jpg")


def _poster_path(ident):
    return _posters_dir() / (_media_key(ident) + ".jpg")


def _decode_data_url(data_url):
    text = str(data_url or "")
    if not text:
        return b""
    if text.startswith("data:"):
        head, _, payload = text.partition(",")
        if ";base64" not in head:
            return b""
        text = payload
    text = re.sub(r"\s+", "", text)
    try:
        return base64.b64decode(text + "=" * (-len(text) % 4), validate=False)
    except (ValueError, TypeError):
        return b""


def _save_image_data(data_url, target):
    """Декодирует data-url и сохраняет как JPEG. Возвращает (ok, error)."""
    payload = _decode_data_url(data_url)
    if not payload:
        return False, "Пустое изображение"
    try:
        from PIL import Image  # type: ignore
        import io
        with Image.open(io.BytesIO(payload)) as image:
            if image.mode not in ("RGB", "L"):
                image = image.convert("RGB")
            target.parent.mkdir(parents=True, exist_ok=True)
            image.thumbnail((1400, 1400))
            image.save(target, "JPEG", quality=90, optimize=True)
        return True, ""
    except ImportError:
        return False, "Не установлен Pillow"
    except Exception as exc:
        return False, str(exc)


def _meta_map(state, key):
    value = state.get(key)
    if not isinstance(value, dict):
        value = {}
        state[key] = value
    return value


def _list_map(state, key):
    value = state.get(key)
    if not isinstance(value, list):
        value = []
        state[key] = value
    return value


# ──────────────────────────────── плейлисты ────────────────────────────────

def _playlist_by_id(state, playlist_id):
    for item in state.get("playlists") or []:
        if isinstance(item, dict) and item.get("id") == str(playlist_id):
            return item
    return None


def _playlist_cover_url(state, playlist):
    cover_file = playlist.get("cover_file")
    if cover_file and (_covers_dir() / str(cover_file)).is_file():
        return ("/api/media/playlist-cover/" +
                urllib.parse.quote(str(playlist.get("id"))) +
                "?v=%d" % int(os.path.getmtime(str(_covers_dir() / str(cover_file)))))
    for track_id in playlist.get("tracks") or []:
        if _track_cover_path(track_id).is_file():
            return "/api/media/cover/" + urllib.parse.quote(str(track_id))
    return ""


def _playlist_public(state, playlist):
    tracks = [str(t) for t in (playlist.get("tracks") or []) if t]
    cover_kind = "user" if playlist.get("cover_file") else "track"
    return {
        "id": str(playlist.get("id") or ""),
        "name": playlist.get("name") or "Без названия",
        "description": playlist.get("description") or "",
        "tracks": tracks,
        "track_count": len(tracks),
        "cover_url": _playlist_cover_url(state, playlist),
        "cover_kind": cover_kind,
        "created": playlist.get("created") or "",
    }


def get_playlists():
    state = _load_state()
    return [_playlist_public(state, p) for p in (state.get("playlists") or [])
            if isinstance(p, dict)]


def playlist_one(playlist_id):
    state = _load_state()
    playlist = _playlist_by_id(state, playlist_id)
    if not playlist:
        return {"error": "Плейлист не найден"}
    return _playlist_public(state, playlist)


@_locked
def playlist_create(name, tracks=None):
    name = str(name or "").strip()
    if not name:
        return {"ok": False, "error": "Укажите название плейлиста"}
    if len(name) > 200:
        return {"ok": False, "error": "Слишком длинное название"}
    state = _load_state()
    playlist_id = hashlib.sha1(("%s|%s" % (name, time.time())).encode()).hexdigest()[:12]
    playlist = {
        "id": playlist_id,
        "name": name,
        "description": "",
        "tracks": [],
        "created": int(time.time()),
    }
    for track_id in tracks or []:
        track_id = str(track_id or "").strip()
        if track_id and track_id not in playlist["tracks"]:
            playlist["tracks"].append(track_id)
    _list_map(state, "playlists").append(playlist)
    _save_state(state)
    return {"ok": True, "playlist": _playlist_public(state, playlist)}


@_locked
def playlist_update(playlist_id, name=None, description=None):
    state = _load_state()
    playlist = _playlist_by_id(state, playlist_id)
    if not playlist:
        return {"ok": False, "error": "Плейлист не найден"}
    if name is not None:
        cleaned = str(name).strip()
        if not cleaned:
            return {"ok": False, "error": "Пустое название"}
        if len(cleaned) > 200:
            return {"ok": False, "error": "Слишком длинное название"}
        playlist["name"] = cleaned
    if description is not None:
        playlist["description"] = str(description)
    _save_state(state)
    return {"ok": True, "playlist": _playlist_public(state, playlist)}


@_locked
def playlist_delete(playlist_id):
    state = _load_state()
    items = state.get("playlists")
    if not isinstance(items, list):
        return {"ok": False, "error": "Плейлист не найден"}
    before = len(items)
    state["playlists"] = [p for p in items
                          if not (isinstance(p, dict) and p.get("id") == str(playlist_id))]
    if len(state["playlists"]) == before:
        return {"ok": False, "error": "Плейлист не найден"}
    for item in items:
        if isinstance(item, dict) and item.get("id") == str(playlist_id):
            cover = item.get("cover_file")
            if cover:
                try:
                    (_covers_dir() / str(cover)).unlink()
                except OSError:
                    pass
    _save_state(state)
    return {"ok": True}


@_locked
def playlist_add_track(playlist_id, track_id):
    if not track_id:
        return {"ok": False, "error": "Не указан трек"}
    state = _load_state()
    playlist = _playlist_by_id(state, playlist_id)
    if not playlist:
        return {"ok": False, "error": "Плейлист не найден"}
    track_id = str(track_id)
    if track_id not in (playlist.get("tracks") or []):
        playlist.setdefault("tracks", []).append(track_id)
        _save_state(state)
    return {"ok": True, "playlist": _playlist_public(state, playlist)}


@_locked
def playlist_remove_track(playlist_id, track_id):
    state = _load_state()
    playlist = _playlist_by_id(state, playlist_id)
    if not playlist:
        return {"ok": False, "error": "Плейлист не найден"}
    tracks = playlist.get("tracks") or []
    if str(track_id) not in tracks:
        return {"ok": False, "error": "Этого трека в плейлисте нет"}
    playlist["tracks"] = [t for t in tracks if t != str(track_id)]
    _save_state(state)
    return {"ok": True, "playlist": _playlist_public(state, playlist)}


def playlist_cover_path(playlist_id):
    state = _load_state()
    playlist = _playlist_by_id(state, playlist_id)
    if not playlist:
        return ""
    cover = playlist.get("cover_file")
    if not cover:
        return ""
    target = _covers_dir() / str(cover)
    return str(target) if target.is_file() else ""


@_locked
def playlist_cover_set(playlist_id, data_url):
    state = _load_state()
    playlist = _playlist_by_id(state, playlist_id)
    if not playlist:
        return {"ok": False, "error": "Плейлист не найден"}
    name = "playlist_%s.jpg" % _media_key(playlist_id)
    ok, error = _save_image_data(data_url, _covers_dir() / name)
    if not ok:
        return {"ok": False, "error": error}
    playlist["cover_file"] = name
    _save_state(state)
    return {"ok": True, "cover_url": _playlist_cover_url(state, playlist)}


@_locked
def playlist_cover_clear(playlist_id):
    state = _load_state()
    playlist = _playlist_by_id(state, playlist_id)
    if not playlist:
        return {"ok": False, "error": "Плейлист не найден"}
    cover = playlist.pop("cover_file", None)
    if cover:
        try:
            (_covers_dir() / str(cover)).unlink()
        except OSError:
            pass
    _save_state(state)
    return {"ok": True, "cover_url": _playlist_cover_url(state, playlist)}


# ─────────────────────────────── тексты песен ───────────────────────────────

# ─────────────────────────────── коллекции ───────────────────────────────

def _collection_by_id(state, cid):
    for item in state.get("collections") or []:
        if isinstance(item, dict) and str(item.get("id")) == str(cid):
            return item
    return None


def _collection_public(state, collection, with_videos=False):
    items = [str(x) for x in (collection.get("items") or []) if x]
    data = {
        "id": str(collection.get("id") or ""),
        "name": collection.get("name") or "Без названия",
        "description": collection.get("description") or "",
        "items": items,
        "item_count": len(items),
        "created": collection.get("created") or 0,
    }
    if with_videos:
        by_id = {v["id"]: v for v in video_index()["videos"]}
        data["videos"] = [by_id[x] for x in items if x in by_id]
    return data


def get_collections():
    state = _load_state()
    return [_collection_public(state, c) for c in (state.get("collections") or [])
            if isinstance(c, dict)]


def collection_one(cid):
    state = _load_state()
    collection = _collection_by_id(state, cid)
    if not collection:
        return {"ok": False, "error": "Коллекция не найдена"}
    return _collection_public(state, collection, with_videos=True)


@_locked
def collection_create(name, description="", items=None):
    name = str(name or "").strip()
    if not name:
        return {"ok": False, "error": "Укажите название коллекции"}
    if len(name) > 200:
        return {"ok": False, "error": "Слишком длинное название"}
    state = _load_state()
    cid = hashlib.sha1(("%s|%s" % (name, time.time())).encode()).hexdigest()[:12]
    collection = {"id": cid, "name": name,
                  "description": str(description or ""), "items": [],
                  "created": int(time.time())}
    for item in items or []:
        item = str(item or "").strip()
        if item and item not in collection["items"]:
            collection["items"].append(item)
    _list_map(state, "collections").append(collection)
    _save_state(state)
    return {"ok": True, "id": cid,
            "collection": _collection_public(state, collection)}


@_locked
def collection_delete(cid):
    state = _load_state()
    items = state.get("collections")
    if not isinstance(items, list):
        return {"ok": False, "error": "Коллекция не найдена"}
    before = len(items)
    state["collections"] = [c for c in items
                            if not (isinstance(c, dict)
                                    and str(c.get("id")) == str(cid))]
    if len(state["collections"]) == before:
        return {"ok": False, "error": "Коллекция не найдена"}
    _save_state(state)
    return {"ok": True}


@_locked
def collection_add(cid, video_id):
    video_id = str(video_id or "").strip()
    if not video_id:
        return {"ok": False, "error": "Не указано видео"}
    state = _load_state()
    collection = _collection_by_id(state, cid)
    if not collection:
        return {"ok": False, "error": "Коллекция не найдена"}
    items = collection.setdefault("items", [])
    if video_id not in items:
        items.append(video_id)
        _save_state(state)
    return {"ok": True, "collection": _collection_public(state, collection)}


@_locked
def collection_remove(cid, video_id):
    state = _load_state()
    collection = _collection_by_id(state, cid)
    if not collection:
        return {"ok": False, "error": "Коллекция не найдена"}
    items = [str(x) for x in (collection.get("items") or [])]
    if str(video_id) not in items:
        return {"ok": False, "error": "Видео нет в коллекции"}
    collection["items"] = [x for x in items if x != str(video_id)]
    _save_state(state)
    return {"ok": True, "collection": _collection_public(state, collection)}


# ─────────────────────────────── субтитры ───────────────────────────────

_SUBTITLE_EXT = (".srt", ".vtt", ".ass", ".ssa", ".sub")


def subtitle_file(encoded, ext):
    """Файл субтитров рядом с видео: <base>.<ext> (base — base64url-путь)."""
    ext = "." + str(ext or "").lower().lstrip(".")
    if ext not in _SUBTITLE_EXT:
        return ""
    base = decode_path(str(encoded or "").rstrip("/"))
    if not base:
        return ""
    target = base + ext
    if not os.path.isfile(target):
        return ""
    real = os.path.realpath(target)
    allowed = [os.path.realpath(os.path.expanduser(f)) for f in
               (load_config().get("media", {}).get("folders") or [])]
    if not any(real == b or real.startswith(b + os.sep) for b in allowed):
        return ""
    return real


# ─────────────────────────── HLS-транскодирование ───────────────────────────

_HLS = {}
_HLS_LOCK = threading.Lock()


def hls_root():
    return _media_root() / "hls"


def vlc_check():
    """Честная проверка движков: ffmpeg и наличие HLS-муксера."""
    ffmpeg = shutil.which("ffmpeg") is not None
    vlc = shutil.which("vlc") is not None or shutil.which("cvlc") is not None
    hls = False
    if ffmpeg:
        try:
            out = subprocess.run(["ffmpeg", "-hide_banner", "-muxers"],
                                 capture_output=True, text=True, timeout=12)
            hls = bool(re.search(r"\bhls\b", out.stdout or ""))
        except (OSError, subprocess.SubprocessError):
            hls = False
    if ffmpeg:
        note = "FFmpeg найден" + (", HLS-муксер есть" if hls else ", HLS-муксера нет")
    else:
        note = "FFmpeg не найден — HLS-транскодирование недоступно"
    return {"available": ffmpeg, "ffmpeg_available": ffmpeg,
            "vlc_available": vlc, "hls_muxer": hls, "note": note}


def _hls_cleanup(folder):
    try:
        shutil.rmtree(str(folder), ignore_errors=True)
    except OSError:
        pass


def hls_start(video_id):
    if shutil.which("ffmpeg") is None:
        return {"ok": False, "error": "FFmpeg не установлен"}
    target = _find_path(video_id)
    if not target or not os.path.isfile(target):
        return {"ok": False, "error": "Видео не найдено"}
    with _HLS_LOCK:
        for sid, session in list(_HLS.items()):
            proc = session.get("proc")
            if session.get("path") == target and proc and proc.poll() is None:
                return {"ok": True, "session_id": sid, "engine": "ffmpeg",
                        "stream_url": "/api/media/hls/%s/index.m3u8" % sid}
        sid = os.urandom(8).hex()
        folder = hls_root() / sid
        try:
            folder.mkdir(parents=True, exist_ok=True)
        except OSError as exc:
            return {"ok": False, "error": str(exc)}
        try:
            proc = subprocess.Popen(
                ["ffmpeg", "-y", "-v", "error", "-i", target,
                 "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
                 "-c:a", "aac", "-b:a", "160k", "-ac", "2",
                 "-f", "hls", "-hls_time", "4", "-hls_list_size", "0",
                 "-hls_segment_filename", str(folder / "seg%05d.ts"),
                 str(folder / "index.m3u8")],
                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except OSError as exc:
            _hls_cleanup(folder)
            return {"ok": False, "error": str(exc)}
        _HLS[sid] = {"proc": proc, "folder": str(folder), "path": target,
                     "started": int(time.time())}
    return {"ok": True, "session_id": sid, "engine": "ffmpeg",
            "stream_url": "/api/media/hls/%s/index.m3u8" % sid}


def hls_status(sid):
    with _HLS_LOCK:
        session = _HLS.get(str(sid))
    if not session:
        return {"ok": False, "error": "Сессия не найдена"}
    folder = Path(session.get("folder") or "")
    try:
        segments = sorted(folder.glob("seg*.ts"))
    except OSError:
        segments = []
    proc = session.get("proc")
    alive = bool(proc) and proc.poll() is None
    last = 0
    if segments:
        try:
            last = int(segments[-1].stat().st_mtime)
        except OSError:
            last = 0
    return {"ok": True, "alive": alive, "eos": not alive,
            "segments": len(segments), "last_seg_mtime": last}


def hls_stop(sid):
    with _HLS_LOCK:
        session = _HLS.pop(str(sid), None)
    if not session:
        return {"ok": False, "error": "Сессия не найдена"}
    proc = session.get("proc")
    if proc and proc.poll() is None:
        try:
            proc.terminate()
            proc.wait(timeout=4)
        except (OSError, subprocess.SubprocessError):
            try:
                proc.kill()
            except OSError:
                pass
    _hls_cleanup(session.get("folder") or "")
    return {"ok": True}


def hls_file(sid, name):
    with _HLS_LOCK:
        session = _HLS.get(str(sid))
    if not session:
        return ""
    name = os.path.basename(str(name or ""))
    if not name or name.startswith("."):
        return ""
    if not name.endswith((".m3u8", ".ts", ".m4s", ".mp4")):
        return ""
    target = Path(session.get("folder") or "") / name
    return str(target) if target.is_file() else ""


def hls_shutdown_all():
    """Завершает все HLS-сессии (в т.ч. при выходе из оболочки)."""
    with _HLS_LOCK:
        sessions = list(_HLS.values())
        _HLS.clear()
    for session in sessions:
        proc = session.get("proc")
        if proc and proc.poll() is None:
            try:
                proc.terminate()
            except OSError:
                pass
        _hls_cleanup(session.get("folder") or "")


atexit.register(hls_shutdown_all)
atexit.register(media.shutdown)


def lyrics_get(track_id):
    state = _load_state()
    meta = _meta_map(state, "track_meta").get(str(track_id)) or {}
    return {
        "track_id": str(track_id),
        "lyrics": meta.get("lyrics") or "",
        "synced": bool(meta.get("lyrics_synced")),
        "source": meta.get("lyrics_source") or "",
    }


@_locked
def lyrics_save(track_id, text, payload=None):
    if not track_id:
        return {"ok": False, "error": "Не указан трек"}
    payload = payload if isinstance(payload, dict) else {}
    state = _load_state()
    meta = _meta_map(state, "track_meta").setdefault(str(track_id), {})
    meta["lyrics"] = str(text or payload.get("lyrics") or "")
    meta["lyrics_synced"] = bool(payload.get("synced"))
    meta["lyrics_source"] = str(payload.get("source") or "manual")
    lines = payload.get("lines")
    if isinstance(lines, list):
        meta["lyrics_lines"] = lines
    _save_state(state)
    return {"ok": True, "track_id": str(track_id)}


def lyrics_fetch(artist, title):
    """Ищет текст в LRCLIB. Сеть может быть недоступна — это не ошибка сервера."""
    if not (artist or title):
        return {"ok": False, "error": "Не указаны исполнитель и название", "lyrics": ""}
    query = urllib.parse.urlencode({
        "artist_name": artist or "",
        "track_name": title or "",
    })
    url = "https://lrclib.net/api/search?" + query
    try:
        request = urllib.request.Request(url, headers={
            "User-Agent": "InfinityOS-Media/1.0 (local)",
            "Accept": "application/json",
        })
        with urllib.request.urlopen(request, timeout=6) as response:
            data = json.loads(response.read(2 * 1024 * 1024).decode("utf-8", "replace"))
    except Exception as exc:
        return {"ok": False, "lyrics": "", "error": "Поиск недоступен: %s" % exc}
    if not isinstance(data, list) or not data:
        return {"ok": False, "lyrics": "", "error": "Текст не найден"}
    for item in data:
        if not isinstance(item, dict):
            continue
        text = item.get("plainLyrics") or item.get("syncedLyrics") or ""
        if text.strip():
            return {"ok": True, "lyrics": text, "source": "lrclib",
                    "synced": bool(item.get("syncedLyrics")),
                    "lines": []}
    return {"ok": False, "lyrics": "", "error": "Текст не найден"}


@_locked
def track_cover_set(track_id, data_url):
    state = _load_state()
    target = _track_cover_path(track_id)
    ok, error = _save_image_data(data_url, target)
    if not ok:
        return {"ok": False, "error": error}
    meta = _meta_map(state, "track_meta").setdefault(str(track_id), {})
    meta["cover"] = target.name
    _save_state(state)
    return {"ok": True, "cover_url": "/api/media/cover/" + urllib.parse.quote(str(track_id))}


def track_cover_file(track_id):
    target = _track_cover_path(track_id)
    return str(target) if target.is_file() else ""


@_locked
def track_delete(track_id, remove_file=False):
    state = _load_state()
    target = _find_path(track_id)
    if not target:
        return {"ok": False, "error": "Трек не найден"}
    ident = _track_id(target)
    hidden = _list_map(state, "hidden_tracks")
    if ident not in hidden:
        hidden.append(ident)
    for playlist in state.get("playlists") or []:
        if isinstance(playlist, dict):
            playlist["tracks"] = [t for t in (playlist.get("tracks") or [])
                                  if t != ident]
    for key in ("favorite_tracks",):
        state[key] = [t for t in (state.get(key) or []) if t != ident]
    if isinstance(state.get("track_meta"), dict):
        state["track_meta"].pop(ident, None)
    removed = False
    if remove_file:
        allowed = [os.path.realpath(os.path.expanduser(f))
                   for f in (load_config().get("media", {}).get("folders") or [])]
        real = os.path.realpath(target)
        if any(real == base or real.startswith(base + os.sep) for base in allowed):
            try:
                os.unlink(real)
                removed = True
            except OSError as exc:
                _save_state(state)
                return {"ok": False, "error": "Не удалось удалить файл: %s" % exc}
        else:
            _save_state(state)
            return {"ok": False, "error": "Файл вне папок медиатеки — удаление запрещено"}
    try:
        _track_cover_path(ident).unlink()
    except OSError:
        pass
    _save_state(state)
    return {"ok": True, "removed_file": removed}


# ─────────────────────────── видео, постеры, сериалы ───────────────────────────

@_locked
def video_meta_save(video_id, fields):
    if not video_id:
        return {"ok": False, "error": "Не указано видео"}
    state = _load_state()
    meta = _meta_map(state, "video_meta").setdefault(str(video_id), {})
    for key in ("overview", "director", "title", "filepath"):
        if key in fields:
            meta[key] = str(fields.get(key) or "")
    for key in ("year", "track_number"):
        if key in fields:
            try:
                meta[key] = int(fields.get(key) or 0)
            except (TypeError, ValueError):
                meta[key] = 0
    for key in ("genres", "actors"):
        if key in fields:
            value = fields.get(key)
            if isinstance(value, list):
                meta[key] = value[:100]
    meta["edited"] = True
    _save_state(state)
    return {"ok": True, "video_id": str(video_id)}


@_locked
def video_poster_set(ident, data_url, image_type="poster"):
    ident = str(ident or "").strip()
    if not ident:
        return {"ok": False, "error": "Не указан объект"}
    image_type = "still" if str(image_type) == "still" else "poster"
    if image_type == "poster":
        target = _poster_path(ident)
    else:
        try:
            index = len([n for n in os.listdir(_posters_dir())
                         if n.startswith(_media_key(ident) + "_still")])
        except OSError:
            index = 0
        target = _posters_dir() / ("%s_still%d.jpg" % (_media_key(ident), index + 1))
    ok, error = _save_image_data(data_url, target)
    if not ok:
        return {"ok": False, "error": error}
    if image_type == "still":
        state = _load_state()
        meta = _meta_map(state, "video_meta").setdefault(ident, {})
        meta.setdefault("stills", []).append(target.name)
        _save_state(state)
    return {"ok": True, "url": "/api/media/poster/" + urllib.parse.quote(ident)}


def poster_file(ident):
    target = _poster_path(str(ident or ""))
    return str(target) if target.is_file() else ""


def still_file(name):
    name = os.path.basename(str(name or ""))
    target = _posters_dir() / name
    return str(target) if name and target.is_file() else ""


def series_get(name):
    name = str(name or "").strip()
    state = _load_state()
    meta = _meta_map(state, "series_meta").get(name) or {}
    result = {
        "name": name,
        "overview": meta.get("overview") or "",
        "director": meta.get("director") or "",
        "genres": list(meta.get("genres") or []),
        "actors": list(meta.get("actors") or []),
        "first_air_date": meta.get("first_air_date") or "",
        "episode_ids": list(meta.get("episode_ids") or []),
        "vote_average": meta.get("vote_average") or 0,
        "poster_url": "",
    }
    if _poster_path(name).is_file():
        result["poster_url"] = "/api/media/poster/" + urllib.parse.quote(name)
    return result


@_locked
def series_save(data):
    if not isinstance(data, dict):
        return {"ok": False, "error": "Нужен объект"}
    name = str(data.get("name") or "").strip()
    if not name:
        return {"ok": False, "error": "Не указано название сериала"}
    state = _load_state()
    meta = _meta_map(state, "series_meta").setdefault(name, {})
    for key in ("overview", "director", "first_air_date"):
        if key in data:
            meta[key] = str(data.get(key) or "")
    for key in ("genres", "actors", "episode_ids"):
        if key in data and isinstance(data.get(key), list):
            meta[key] = data.get(key)
    meta["edited"] = True
    _save_state(state)
    # Правки сериала видны и на карточках серий.
    video_meta = _meta_map(state, "video_meta")
    for video_id in meta.get("episode_ids") or []:
        entry = video_meta.setdefault(str(video_id), {})
        for key in ("overview", "director", "first_air_date"):
            if key in data and key != "first_air_date":
                entry[key] = str(data.get(key) or "")
        if "genres" in data:
            entry["genres"] = list(data.get("genres") or [])
        if "actors" in data:
            entry["actors"] = list(data.get("actors") or [])
        if "first_air_date" in data:
            entry["year"] = str(data.get("first_air_date") or "")
    _save_state(state)
    return {"ok": True, "series": series_get(name)}


# ─────────────────────────── индекс: удаление и пересборка ───────────────────────────

_INDEX = {"active": False, "current": 0, "total": 0, "message": "Нет активной индексации",
          "phase": "idle", "progress": 100}
_INDEX_LOCK = threading.Lock()


def _set_index(**patch):
    with _INDEX_LOCK:
        _INDEX.update(patch)


def index_progress():
    with _INDEX_LOCK:
        return dict(_INDEX)


def _start_indexing(message, worker):
    if _INDEX.get("active"):
        return {"ok": False, "error": "Индексация уже идёт", **index_progress()}
    _set_index(active=True, current=0, total=0, message=message,
               phase="scan", progress=0)
    thread = threading.Thread(target=worker, daemon=True)
    thread.start()
    return {"ok": True, **index_progress()}


def _finish_indexing(message, total=0):
    _set_index(active=False, current=total, total=total, message=message,
               phase="idle", progress=100)


@_locked
def delete_music_index():
    state = _load_state()
    hidden = set(state.get("hidden_tracks") or [])
    for item in media.scan():
        if item["kind"] == "audio":
            hidden.add(_track_id(item["path"]))
    state["hidden_tracks"] = sorted(hidden)
    _save_state(state)
    return {"ok": True, "hidden": len(state["hidden_tracks"])}


@_locked
def delete_video_index():
    state = _load_state()
    hidden = set(state.get("hidden_videos") or [])
    for item in media.scan():
        if item["kind"] == "video":
            hidden.add(_track_id(item["path"]))
    state["hidden_videos"] = sorted(hidden)
    _save_state(state)
    return {"ok": True, "hidden": len(state["hidden_videos"])}


def _apply_dirs(dirs):
    if not isinstance(dirs, list):
        return
    cleaned = []
    for item in dirs:
        text = str(item or "").strip()
        if not text:
            continue
        path = os.path.expanduser(text)
        if os.path.isdir(path) and path not in cleaned:
            cleaned.append(path)
    if cleaned:
        try:
            from . import core
            core.save_config({"media": {"folders": cleaned}})
        except (OSError, ValueError):
            pass


@_locked
def rebuild_music(dirs=None):
    _apply_dirs(dirs)
    state = _load_state()
    state["hidden_tracks"] = []
    _save_state(state)

    def worker():
        try:
            count = len(music_index()["tracks"])
            _finish_indexing("Музыка проиндексирована: %d" % count, count)
        except Exception as exc:
            _finish_indexing("Ошибка индексации: %s" % exc)

    return _start_indexing("Индексация музыки…", worker)


@_locked
def rebuild_video(dirs=None):
    _apply_dirs(dirs)
    state = _load_state()
    state["hidden_videos"] = []
    _save_state(state)

    def worker():
        try:
            count = len(video_index()["videos"])
            _finish_indexing("Видео проиндексировано: %d" % count, count)
        except Exception as exc:
            _finish_indexing("Ошибка индексации: %s" % exc)

    return _start_indexing("Индексация видео…", worker)


def random_video():
    videos = video_index()["videos"]
    if not videos:
        return {"error": "В медиатеке нет видео"}
    item = random.choice(videos)
    return {"id": item["id"], "title": item.get("title") or ""}


def validate_all():
    state = _load_state()
    meta_map = _meta_map(state, "video_meta")
    validated = 0
    corrupted = []
    for item in video_index()["videos"]:
        path = item.get("path") or ""
        validated += 1
        problem = ""
        if not os.path.isfile(path):
            problem = "Файл не найден"
        elif os.path.getsize(path) <= 0:
            problem = "Пустой файл"
        else:
            try:
                out = subprocess.run(
                    ["ffprobe", "-v", "error", "-show_entries", "format=duration",
                     "-of", "default=noprint_wrappers=1:nokey=1", path],
                    capture_output=True, text=True, timeout=12)
                if out.returncode != 0 or not (out.stdout or "").strip():
                    problem = (out.stderr or "Файл не читается").strip()[:300]
            except (OSError, subprocess.SubprocessError) as exc:
                problem = str(exc)[:300]
        entry = meta_map.setdefault(item["id"], {})
        entry["is_valid"] = 0 if problem else 1
        entry["validation_error"] = problem
        if problem:
            corrupted.append({"id": item["id"], "title": item.get("title") or "",
                              "error": problem})
    _save_state(state)
    return {"ok": True, "validated": validated, "corrupted": len(corrupted),
            "items": corrupted}


def convert_avi():
    videos = [v for v in video_index()["videos"]
              if os.path.splitext(v.get("path") or "")[1].lower() in
              (".avi", ".wmv", ".flv", ".mpg", ".mpeg", ".ts")]
    if not videos:
        return {"ok": True, "message": "Нет файлов, требующих перекодирования", "task_id": ""}
    if shutil.which("ffmpeg") is None:
        return {"ok": False, "error": "ffmpeg не установлен"}

    def worker():
        converted = 0
        failed = 0
        total = len(videos)
        for index, item in enumerate(videos, 1):
            source = item["path"]
            target = os.path.splitext(source)[0] + ".mp4"
            if os.path.exists(target):
                failed += 1
                continue
            _set_index(active=True, current=index - 1, total=total,
                       message="Перекодирование: %s" % os.path.basename(source),
                       phase="convert", progress=int((index - 1) * 100 / total))
            try:
                out = subprocess.run(
                    ["ffmpeg", "-y", "-v", "error", "-i", source,
                     "-c:v", "libx264", "-preset", "veryfast", "-crf", "22",
                     "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", target],
                    capture_output=True, text=True, timeout=6 * 3600)
                if out.returncode == 0 and os.path.isfile(target) and os.path.getsize(target) > 0:
                    try:
                        os.unlink(source)
                    except OSError:
                        pass
                    converted += 1
                else:
                    failed += 1
                    try:
                        if os.path.isfile(target):
                            os.unlink(target)
                    except OSError:
                        pass
            except (OSError, subprocess.SubprocessError):
                failed += 1
        message = "Перекодировано: %d" % converted
        if failed:
            message += ", ошибок: %d" % failed
        _finish_indexing(message, total)

    result = _start_indexing("Перекодирование…", worker)
    if result.get("ok"):
        result["message"] = "Перекодирование запущено"
    return result


# ──────────────────────────── обнаружение музыки ────────────────────────────

_MD = {"active": False, "progress": {"percent": 0, "message": ""},
       "result": {"dirs": []}, "error": ""}
_MD_LOCK = threading.Lock()


def _music_discovery_enabled():
    cfg = load_config().get("media")
    if isinstance(cfg, dict):
        value = cfg.get("music_discovery")
        if isinstance(value, dict) and "enabled" in value:
            return bool(value.get("enabled"))
        if value is not None:
            return str(value).strip().lower() in ("1", "true", "yes", "on")
    return True


def music_discovery_state():
    with _MD_LOCK:
        data = dict(_MD)
    data["enabled"] = _music_discovery_enabled()
    data["auto_index"] = data["enabled"]
    return data


def _known_media_dirs():
    return {os.path.realpath(os.path.expanduser(f))
            for f in (load_config().get("media", {}).get("folders") or [])}


def music_discovery_start():
    if not _music_discovery_enabled():
        return {"ok": False, "error": "Обнаружение музыки выключено в настройках"}
    with _MD_LOCK:
        if _MD.get("active"):
            return {"ok": False, "error": "Обход уже идёт"}
        _MD.update(active=True, error="",
                   progress={"percent": 0, "message": "Обход дисков…"},
                   result={"dirs": []})

    def worker():
        roots = []
        home = os.path.expanduser("~")
        for name in ("Music", "Музыка", "Downloads", "Загрузки", "Documents", "Видео"):
            path = os.path.join(home, name)
            if os.path.isdir(path):
                roots.append(path)
        if os.path.isdir(home):
            roots.append(home)
        known = _known_media_dirs()
        found = {}
        visited = 0
        try:
            for root in roots:
                for current, subdirs, files in os.walk(root):
                    subdirs[:] = [d for d in subdirs
                                  if not d.startswith(".") and d not in
                                  ("node_modules", "__pycache__", ".git", "AppData")]
                    depth = current[len(root):].count(os.sep)
                    if depth >= 3:
                        subdirs[:] = []
                    visited += 1
                    audio = [f for f in files
                             if os.path.splitext(f)[1].lower() in AUDIO]
                    if not audio:
                        continue
                    real = os.path.realpath(current)
                    if real in known or real == os.path.realpath(home):
                        continue
                    size = 0
                    count = 0
                    for name in audio:
                        try:
                            size += os.path.getsize(os.path.join(current, name))
                            count += 1
                        except OSError:
                            pass
                    entry = found.get(real)
                    if entry:
                        entry["files"] += count
                        entry["size_mb"] = round(entry["size_mb"] + size / 1048576.0, 1)
                    else:
                        found[real] = {"path": real, "files": count,
                                       "size_mb": round(size / 1048576.0, 1)}
                    if visited % 40 == 0:
                        with _MD_LOCK:
                            _MD["progress"] = {"percent": min(90, visited // 4),
                                               "message": "Просмотрено папок: %d" % visited}
            dirs = sorted(found.values(), key=lambda x: (-x["files"], x["path"]))
            with _MD_LOCK:
                _MD.update(active=False,
                           progress={"percent": 100, "message": "Найдено папок: %d" % len(dirs)},
                           result={"dirs": dirs})
        except Exception as exc:
            with _MD_LOCK:
                _MD.update(active=False, error=str(exc),
                           progress={"percent": 100, "message": "Ошибка обхода"})

    threading.Thread(target=worker, daemon=True).start()
    return {"ok": True, "started": True}


def music_discovery_index(dirs):
    if not _music_discovery_enabled():
        return {"ok": False, "error": "Обнаружение музыки выключено в настройках"}
    if not isinstance(dirs, list) or not dirs:
        return {"ok": False, "message": "Не выбрано ни одной папки"}
    folders = list(load_config().get("media", {}).get("folders") or [])
    added = 0
    for item in dirs:
        path = os.path.abspath(os.path.expanduser(str(item or "")))
        if os.path.isdir(path) and path not in folders:
            folders.append(path)
            added += 1
    if not added:
        return {"ok": False, "message": "Эти папки уже в медиатеке"}
    try:
        from . import core
        core.save_config({"media": {"folders": folders}})
    except (OSError, ValueError) as exc:
        return {"ok": False, "error": str(exc)}
    result = rebuild_music(folders)
    result["task_id"] = "index-%d" % int(time.time() * 1000)
    result["added"] = added
    return result


# ──────────────────────────────── загрузка ────────────────────────────────

_UPLOAD_LOCK = threading.Lock()


def upload_enabled():
    cfg = load_config().get("media")
    raw = cfg.get("media_upload_enabled") if isinstance(cfg, dict) else None
    return str(raw).strip().lower() in ("1", "true", "yes", "on")


def _upload_target(category, relpath, filename):
    category = str(category or "music")
    name = os.path.basename(str(filename or "file"))
    name = re.sub(r"[^\w.\- ()]+", "_", name)[:160] or "file"
    relative = str(relpath or "")
    parts = []
    for part in relative.replace("\\", "/").split("/"):
        part = part.strip()
        if not part or part in (".", ".."):
            continue
        parts.append(re.sub(r"[^\w.\- ()]+", "_", part)[:120])
    if parts and parts[-1] == name:
        parts = parts[:-1]
    if category == "photos":
        from . import photos as _photos
        base = str(_photos._upload_dir())
    elif category == "video":
        folders = [os.path.expanduser(f) for f in
                   (load_config().get("media", {}).get("folders") or [])]
        folders = [f for f in folders if os.path.isdir(f)]
        base = folders[0] if folders else os.path.expanduser("~/Videos")
    else:
        folders = [os.path.expanduser(f) for f in
                   (load_config().get("media", {}).get("folders") or [])]
        folders = [f for f in folders if os.path.isdir(f)]
        base = folders[0] if folders else os.path.expanduser("~/Music")
    target_dir = os.path.join(base, *parts) if parts else base
    destination = os.path.join(target_dir, name)
    counter = 1
    while os.path.exists(destination):
        stem, suffix = os.path.splitext(name)
        destination = os.path.join(target_dir, "%s-%d%s" % (stem, counter, suffix))
        counter += 1
    return destination


def upload_begin(category, filename, relpath, size):
    if not upload_enabled():
        return {"ok": False, "error": "Загрузка в медиатеку выключена"}
    if str(category or "") not in ("music", "video", "photos"):
        return {"ok": False, "error": "Неизвестная категория"}
    if category == "photos":
        from . import photos as _photos
        if not _photos.upload_state().get("enabled"):
            return {"ok": False, "error": "Загрузка личных фото выключена"}
    ext = os.path.splitext(str(filename or ""))[1].lower()
    allowed = AUDIO if category == "music" else (
        VIDEO if category == "video" else
        (".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp", ".tiff", ".tif"))
    if ext not in allowed:
        return {"ok": False, "error": "Формат не подходит для этой категории"}
    try:
        size = int(size or 0)
    except (TypeError, ValueError):
        size = 0
    session_id = hashlib.sha1(("%s|%s|%s" % (filename, time.time(), os.urandom(8)))
                              .encode()).hexdigest()[:16]
    folder = _sessions_dir() / session_id
    try:
        folder.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    meta = {"session_id": session_id, "category": str(category),
            "filename": str(filename or ""), "relpath": str(relpath or ""),
            "size": size, "received": 0, "created": int(time.time())}
    with open(folder / "meta.json", "w", encoding="utf-8") as fh:
        json.dump(meta, fh, ensure_ascii=False)
    (folder / "data.part").touch()
    return {"ok": True, "session_id": session_id, "chunk": 8 * 1024 * 1024}


def _load_session(session_id):
    if not re.match(r"^[a-f0-9]{16}$", str(session_id or "")):
        return None, None
    folder = _sessions_dir() / session_id
    try:
        with open(folder / "meta.json", "r", encoding="utf-8") as fh:
            meta = json.load(fh)
    except (OSError, ValueError):
        return None, None
    return folder, meta if isinstance(meta, dict) else None


def upload_chunk(session_id, data):
    if not upload_enabled():
        return {"ok": False, "error": "Загрузка в медиатеку выключена"}
    folder, meta = _load_session(session_id)
    if not folder or not meta:
        return {"ok": False, "error": "Сессия загрузки не найдена"}
    if not isinstance(data, (bytes, bytearray)):
        data = bytes(data or b"")
    try:
        with open(folder / "data.part", "ab") as fh:
            fh.write(data)
        meta["received"] = int(meta.get("received") or 0) + len(data)
        with open(folder / "meta.json", "w", encoding="utf-8") as fh:
            json.dump(meta, fh, ensure_ascii=False)
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": True, "received": meta["received"]}


def upload_finish(session_id):
    if not upload_enabled():
        return {"ok": False, "error": "Загрузка в медиатеку выключена"}
    folder, meta = _load_session(session_id)
    if not folder or not meta:
        return {"ok": False, "error": "Сессия загрузки не найдена"}
    part = folder / "data.part"
    if not part.is_file() or part.stat().st_size <= 0:
        return {"ok": False, "error": "Файл пуст"}
    destination = _upload_target(meta.get("category"), meta.get("relpath"),
                                 meta.get("filename"))
    try:
        os.makedirs(os.path.dirname(destination), exist_ok=True)
        shutil.move(str(part), destination)
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    shutil.rmtree(folder, ignore_errors=True)
    if meta.get("category") == "photos":
        from . import photos as _photos
        # Индекс фото хранится отдельно от живого сканирования — обновляем.
        _photos.scan()
    # Индекс музыки/видео строится на лету из папок, поэтому переиндексация
    # после загрузки не нужна: новый файл виден сразу.
    return {"ok": True, "files": [os.path.basename(destination)],
            "path": destination}


def upload_abort(session_id):
    folder, _meta = _load_session(session_id)
    if not folder:
        return {"ok": False, "error": "Сессия загрузки не найдена"}
    shutil.rmtree(folder, ignore_errors=True)
    return {"ok": True}


# ─────────────────────────── чистка битого (autoclean) ───────────────────────────

_AC_JOBS = {}
_AC_LOCK = threading.Lock()


def _forget_stamp():
    return int(time.time())


@_locked
def autoclean_flag(enabled):
    state = _load_state()
    settings = state.get("autoclean")
    if not isinstance(settings, dict):
        settings = {}
        state["autoclean"] = settings
    settings["enabled"] = bool(enabled)
    _save_state(state)
    return autoclean_state()


def autoclean_state():
    state = _load_state()
    settings = state.get("autoclean") if isinstance(state.get("autoclean"), dict) else {}
    ignored = settings.get("ignored") if isinstance(settings.get("ignored"), dict) else {}
    with _AC_LOCK:
        active = [dict(job, task_id=task_id) for task_id, job in _AC_JOBS.items()
                  if job.get("status") == "running"]
    result = {
        "enabled": bool(settings.get("enabled")),
        "ignored": {"total": len(ignored)},
        "running": bool(active),
        "task_id": active[0]["task_id"] if active else "",
    }
    if active:
        result["job"] = active[0]
    return result


def autoclean_job(task_id):
    with _AC_LOCK:
        job = _AC_JOBS.get(str(task_id))
        if not job:
            return {"ok": False, "error": "Задача не найдена"}
        return {"ok": True, "job": dict(job)}


@_locked
def autoclean_forget():
    state = _load_state()
    settings = state.get("autoclean") if isinstance(state.get("autoclean"), dict) else {}
    ignored = settings.get("ignored") if isinstance(settings.get("ignored"), dict) else {}
    total = len(ignored)
    settings["ignored"] = {}
    state["autoclean"] = settings
    _save_state(state)
    return {"ok": True, "cleared": {"total": total}}


@_locked
def autoclean_start(apply=False, deep=True):
    state = _load_state()
    settings = state.get("autoclean") if isinstance(state.get("autoclean"), dict) else {}
    if not settings.get("enabled"):
        return {"ok": False, "error": "Чистка битого выключена"}
    with _AC_LOCK:
        for job in _AC_JOBS.values():
            if job.get("status") == "running":
                return {"ok": False, "error": "Чистка уже идёт"}
        task_id = "ac-%d" % int(time.time() * 1000)
        _AC_JOBS[task_id] = {"status": "running", "progress": 1,
                             "message": "Проверка библиотеки…", "apply": bool(apply),
                             "started": int(time.time())}

    def check_file(path, deep_check):
        if not path or not os.path.exists(path):
            return "missing"
        try:
            if os.path.getsize(path) <= 0:
                return "empty"
        except OSError:
            return "unreadable"
        if deep_check:
            try:
                with open(path, "rb") as fh:
                    fh.read(4096)
            except OSError:
                return "unreadable"
        return ""

    def worker():
        result = {"categories": {}, "deleted": 0, "remembered": 0}
        try:
            state_now = _load_state()
            settings_now = state_now.get("autoclean") if isinstance(state_now.get("autoclean"), dict) else {}
            ignored = settings_now.get("ignored") if isinstance(settings_now.get("ignored"), dict) else {}
            hidden_tracks = set(state_now.get("hidden_tracks") or [])
            hidden_videos = set(state_now.get("hidden_videos") or [])
            scan_items = media.scan()
            categories = {
                "music": [i for i in scan_items if i["kind"] == "audio"],
                "video": [i for i in scan_items if i["kind"] == "video"],
            }
            total_steps = sum(len(v) for v in categories.values()) + 1
            step = 0
            for category, items in categories.items():
                report = {"rows": len(items), "found": 0, "missing": 0, "empty": 0,
                          "unreadable": 0, "deleted_rows": 0}
                for item in items:
                    step += 1
                    ident = _track_id(item["path"])
                    if ident in ignored or item["path"] in ignored:
                        continue
                    problem = check_file(item["path"], deep)
                    if not problem:
                        continue
                    report["found"] += 1
                    report[problem] = report.get(problem, 0) + 1
                    ignored[ident] = {"path": item["path"], "problem": problem,
                                      "stamp": _forget_stamp()}
                    if apply:
                        if category == "music":
                            hidden_tracks.add(ident)
                        else:
                            hidden_videos.add(ident)
                        report["deleted_rows"] += 1
                result["categories"][category] = report
                with _AC_LOCK:
                    _AC_JOBS[task_id].update(
                        progress=min(95, int(step * 100 / max(1, total_steps))),
                        message="Проверено: %s" % category)
            try:
                from . import photos as _photos
                report = _photos.autoclean(apply=apply, deep=deep, ignored=ignored)
                result["categories"]["photos"] = report
            except Exception as exc:
                result["categories"]["photos"] = {"error": str(exc)}
            if apply:
                # Перечитываем состояние под замком: пока шла проверка,
                # пользователь мог сменить настройки или плейлисты.
                with _STATE_LOCK:
                    fresh = _load_state()
                    fresh["hidden_tracks"] = sorted(hidden_tracks)
                    fresh["hidden_videos"] = sorted(hidden_videos)
                    fresh_settings = fresh.get("autoclean")
                    if not isinstance(fresh_settings, dict):
                        fresh_settings = {}
                    fresh_settings["ignored"] = ignored
                    fresh_settings.setdefault("enabled", settings_now.get("enabled", False))
                    fresh["autoclean"] = fresh_settings
                    _save_state(fresh)
            result["deleted"] = sum((c.get("deleted_rows") or 0)
                                    for c in result["categories"].values())
            result["remembered"] = sum(
                1 for value in ignored.values()
                if isinstance(value, dict) and value.get("stamp"))
            with _AC_LOCK:
                _AC_JOBS[task_id].update(status="done", progress=100,
                                         message="Готово", result=result)
        except Exception as exc:
            with _AC_LOCK:
                _AC_JOBS[task_id].update(status="error", progress=100,
                                         message="Ошибка", error=str(exc))

    threading.Thread(target=worker, daemon=True).start()
    return {"ok": True, "task_id": task_id}


# ─────────────────────────── перекодирование (transcode) ───────────────────────────

_TRANSCODE = {}
_TRANSCODE_LOCK = threading.Lock()


def transcode_progress(video_id):
    with _TRANSCODE_LOCK:
        data = dict(_TRANSCODE.get(str(video_id)) or {})
    if not data:
        return {"active": False, "progress": 0, "message": ""}
    return data


def transcode_start(video_id):
    target = _find_path(video_id)
    if not target:
        return {"ok": False, "error": "Видео не найдено"}
    if shutil.which("ffmpeg") is None:
        return {"ok": False, "error": "ffmpeg не установлен"}
    ext = os.path.splitext(target)[1].lower()
    if ext in (".mp4", ".m4v", ".webm"):
        return {"ok": False, "error": "Файл уже в поддерживаемом формате"}
    final = os.path.splitext(target)[0] + ".mp4"
    if os.path.exists(final):
        return {"ok": False, "error": "Файл с таким именем уже существует; перекодирование отменено"}
    with _TRANSCODE_LOCK:
        current = _TRANSCODE.get(str(video_id))
        if current and current.get("active"):
            return {"ok": False, "error": "Перекодирование уже идёт"}
        _TRANSCODE[str(video_id)] = {"active": True, "progress": 0,
                                     "message": "Запуск ffmpeg…", "error": ""}

    def worker():
        output = os.path.splitext(target)[0] + ".infinityos.mp4"
        duration = 0
        try:
            probe = subprocess.run(
                ["ffprobe", "-v", "error", "-show_entries", "format=duration",
                 "-of", "default=noprint_wrappers=1:nokey=1", target],
                capture_output=True, text=True, timeout=15)
            duration = float((probe.stdout or "0").strip() or 0)
        except (OSError, ValueError, subprocess.SubprocessError):
            duration = 0
        try:
            process = subprocess.Popen(
                ["ffmpeg", "-y", "-v", "error", "-i", target,
                 "-c:v", "libx264", "-preset", "veryfast", "-crf", "22",
                 "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart",
                 "-progress", "pipe:1", "-nostats", output],
                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
            assert process.stdout is not None
            for line in process.stdout:
                line = line.strip()
                if line.startswith("out_time_ms=") and duration:
                    try:
                        seconds = int(line.split("=", 1)[1]) / 1000000.0
                    except (TypeError, ValueError):
                        continue
                    percent = max(1, min(99, int(seconds * 100 / duration)))
                    with _TRANSCODE_LOCK:
                        _TRANSCODE[str(video_id)].update(
                            progress=percent,
                            message="Перекодирование: %d%%" % percent)
            code = process.wait()
            if code != 0 or not os.path.isfile(output) or os.path.getsize(output) <= 0:
                error = ""
                try:
                    error = (process.stderr.read() or "").strip()[:300]
                except Exception:
                    pass
                if os.path.isfile(output):
                    try:
                        os.unlink(output)
                    except OSError:
                        pass
                with _TRANSCODE_LOCK:
                    _TRANSCODE[str(video_id)] = {"active": False, "progress": 0,
                                                 "message": "Ошибка перекодирования",
                                                 "error": error or "ffmpeg failed"}
                return
            os.replace(output, final)
            with _TRANSCODE_LOCK:
                _TRANSCODE[str(video_id)] = {"active": False, "progress": 100,
                                             "message": "Готово", "output": final,
                                             "ok": True}
        except Exception as exc:
            try:
                if os.path.isfile(output):
                    os.unlink(output)
            except OSError:
                pass
            with _TRANSCODE_LOCK:
                _TRANSCODE[str(video_id)] = {"active": False, "progress": 0,
                                             "message": "Ошибка", "error": str(exc)}

    threading.Thread(target=worker, daemon=True).start()
    return {"ok": True, "started": True}


# ─────────────────────────────── шифрование ───────────────────────────────

_ENC_MAGIC = b"INFENC1\n"


def _encryption_available():
    try:
        import cryptography  # noqa: F401
        return True
    except Exception:
        return False


def _encryption_key():
    path = _media_root() / "fernet.key"
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        if path.is_file():
            data = path.read_bytes()
            if len(data) >= 32:
                return data[:32]
        data = os.urandom(32)
        path.write_bytes(data)
        try:
            os.chmod(path, 0o600)
        except OSError:
            pass
        return data
    except OSError:
        return b""


def encryption_status():
    state = _load_state()
    settings = state.get("encryption") if isinstance(state.get("encryption"), dict) else {}
    return {"enabled": bool(settings.get("enabled")),
            "available": _encryption_available()}


@_locked
def encryption_settings(enabled):
    if not _encryption_available():
        return {"ok": False, "error": "Модуль cryptography не установлен",
                "available": False, "enabled": False}
    state = _load_state()
    settings = state.get("encryption")
    if not isinstance(settings, dict):
        settings = {}
        state["encryption"] = settings
    settings["enabled"] = bool(enabled)
    _save_state(state)
    return {"ok": True, "enabled": bool(enabled), "available": True}


def encryption_list(kind, q="", limit=500):
    try:
        limit = max(1, min(2000, int(limit or 500)))
    except (TypeError, ValueError):
        limit = 500
    q = str(q or "").strip().lower()
    items = []
    source = (video_index()["videos"] if str(kind) == "video"
              else music_index()["tracks"])
    for item in source:
        title = item.get("title") or ""
        artist = item.get("artist") or ""
        path = item.get("path") or ""
        if q and q not in (title + " " + artist + " " + path).lower():
            continue
        encrypted = bool(path) and os.path.isfile(path + ".enc")
        plain = bool(path) and os.path.isfile(path)
        items.append({"path": path, "title": title, "artist": artist,
                      "encrypted": encrypted, "plain": plain})
        if len(items) >= limit:
            break
    # Encrypted files disappear from the media indexes; scan the library for
    # *.enc so the Decrypt action remains reachable after a reload.
    seen = {item.get("path") for item in items}
    for root in _media_roots():
        for current, _dirs, names in os.walk(root):
            for name in names:
                if not name.endswith(".enc"):
                    continue
                original = os.path.join(current, name[:-4])
                if original in seen:
                    continue
                if os.path.splitext(original)[1].lower() not in MEDIA:
                    continue
                if q and q not in original.lower():
                    continue
                items.append({
                    "path": original,
                    "title": os.path.splitext(os.path.basename(original))[0],
                    "artist": "",
                    "encrypted": True,
                    "plain": os.path.isfile(original),
                })
                seen.add(original)
                if len(items) >= limit:
                    break
            if len(items) >= limit:
                break
        if len(items) >= limit:
            break
    return {"ok": True, "items": items, "total": len(items)}


def _encrypt_stream(source, target, key, decrypt=False):
    """AES-256-CBC потоково. Шифрованный файл: INFENC1 + IV + данные."""
    from cryptography.hazmat.primitives import padding
    from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
    if decrypt:
        with open(source, "rb") as src:
            header = src.read(len(_ENC_MAGIC))
            if header != _ENC_MAGIC:
                raise ValueError("Неверный формат шифрованного файла")
            iv = src.read(16)
            if len(iv) != 16:
                raise ValueError("Повреждён заголовок")
            decryptor = Cipher(algorithms.AES(key), modes.CBC(iv)).decryptor()
            with open(target, "wb") as dst:
                pending = b""
                while True:
                    chunk = src.read(1024 * 1024)
                    if not chunk:
                        break
                    pending += decryptor.update(chunk)
                    while len(pending) > 16:
                        dst.write(pending[:len(pending) - 16])
                        pending = pending[len(pending) - 16:]
                pending += decryptor.finalize()
                unpadder = padding.PKCS7(128).unpadder()
                dst.write(unpadder.update(pending) + unpadder.finalize())
    else:
        padder = padding.PKCS7(128).padder()
        iv = os.urandom(16)
        encryptor = Cipher(algorithms.AES(key), modes.CBC(iv)).encryptor()
        with open(source, "rb") as src, open(target, "wb") as dst:
            dst.write(_ENC_MAGIC)
            dst.write(iv)
            while True:
                chunk = src.read(1024 * 1024)
                if not chunk:
                    break
                dst.write(encryptor.update(padder.update(chunk)))
            dst.write(encryptor.update(padder.finalize()) + encryptor.finalize())


@_locked
def encryption_apply(action, path):
    if not _encryption_available():
        return {"ok": False, "error": "Модуль cryptography не установлен"}
    path = str(path or "")
    if not os.path.isabs(path):
        return {"ok": False, "error": "Файл не найден"}
    if not _media_path(path):
        return {"ok": False, "error": "Шифровать можно только файлы медиатеки"}
    # При расшифровке исходного файла уже нет — есть только <path>.enc.
    if action == "encrypt" and not os.path.isfile(path):
        return {"ok": False, "error": "Файл не найден"}
    if action == "decrypt" and not os.path.isfile(path + ".enc"):
        return {"ok": False, "error": "Шифрованная копия не найдена"}
    state = _load_state()
    settings = state.get("encryption") if isinstance(state.get("encryption"), dict) else {}
    if action == "encrypt" and not settings.get("enabled"):
        return {"ok": False, "error": "Шифрование выключено в настройках"}
    if action not in ("encrypt", "decrypt"):
        return {"ok": False, "error": "Неизвестное действие"}
    key = _encryption_key()
    if not key:
        return {"ok": False, "error": "Не удалось получить ключ"}
    encrypted_path = path + ".enc"
    temp = path + ".infinityos-tmp"
    try:
        if action == "encrypt":
            if os.path.isfile(encrypted_path):
                return {"ok": False, "error": "Файл уже зашифрован"}
            _encrypt_stream(path, temp, key, decrypt=False)
            os.replace(temp, encrypted_path)
            os.unlink(path)
            try:
                _track_cover_path(_track_id(path)).unlink()
            except OSError:
                pass
        else:
            if not os.path.isfile(encrypted_path):
                return {"ok": False, "error": "Шифрованная копия не найдена"}
            _encrypt_stream(encrypted_path, temp, key, decrypt=True)
            os.replace(temp, path)
            os.unlink(encrypted_path)
    except Exception as exc:
        try:
            if os.path.isfile(temp):
                os.unlink(temp)
        except OSError:
            pass
        return {"ok": False, "error": str(exc)}
    return {"ok": True, "path": path, "encrypted": action == "encrypt"}


# ─────────────────────────────── скачивание ───────────────────────────────

def music_download(ident):
    path = _find_path(ident)
    if not path or not os.path.isfile(path) or not _media_path(path):
        return ""
    return path


def video_download(ident):
    return music_download(ident)


def build_zip(kind, ids, name=""):
    """Собирает ZIP набора. Возвращает путь к временному файлу или ('' , error)."""
    kind = str(kind or "music")
    id_list = [item.strip() for item in str(ids or "").split(",") if item.strip()][:300]
    if not id_list:
        return "", "Пустой список"
    pool = video_index()["videos"] if kind == "video" else music_index()["tracks"]
    by_id = {item["id"]: item.get("path") for item in pool}
    files = []
    for ident in id_list:
        path = by_id.get(ident) or _find_path(ident)
        if path and os.path.isfile(path) and _media_path(path):
            files.append(path)
    if not files:
        return "", "Файлы не найдены"
    temp_dir = _media_root() / "tmp"
    try:
        temp_dir.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        return "", str(exc)
    archive = temp_dir / ("set-%d.zip" % int(time.time() * 1000))
    used = {}
    try:
        with zipfile.ZipFile(archive, "w", zipfile.ZIP_STORED, allowZip64=True) as zf:
            for path in files:
                base = os.path.basename(path)
                stem, suffix = os.path.splitext(base)
                count = used.get(base, 0)
                used[base] = count + 1
                name_in_zip = base if count == 0 else "%s-%d%s" % (stem, count, suffix)
                zf.write(path, name_in_zip)
    except OSError as exc:
        try:
            archive.unlink()
        except OSError:
            pass
        return "", str(exc)
    return str(archive), ""


def safe_zip_name(name):
    cleaned = re.sub(r"[^\w.\- ()]+", "_", str(name or "")).strip(" .")
    return (cleaned or "media-set")[:80] + ".zip"

