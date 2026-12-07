"""AI-задачи файлового менеджера (`/api/fm-ai-tasks`).

Файловый менеджер умеет ставить агенту задания по расписанию и потом смотреть
транскрипт каждого выполнения. Контракт снят с `static/js/file_manager.js`:

* `GET    /api/fm-ai-tasks?include_disabled=1` -> `{ok, jobs, schedule_hints}`
* `POST   /api/fm-ai-tasks`                    -> `{ok, job}`
* `PUT    /api/fm-ai-tasks/<id>`               -> `{ok, job}`
* `DELETE /api/fm-ai-tasks/<id>`               -> `{ok}`
* `POST   /api/fm-ai-tasks/<id>/{run,pause,resume}`
* `GET    /api/fm-ai-tasks/<id>/runs`          -> `{ok, runs}`
* `GET    /api/fm-ai-tasks/<id>/output?session_id=` -> `{ok, messages}`
* `POST   /api/fm-ai-tasks/<id>/chat`          -> `{ok, session_id, reply}`

Задание — это не cron-демон: расписание хранится, а запуск выполняет сам
пользователь (кнопка «Выполнить») или `run_now` при создании. Так поведение
предсказуемо и не зависит от того, запущен ли агент в момент срабатывания.
"""
import json
import os
import re
import threading
import time
import uuid

from . import ai_bridge, core

_LOCK = threading.Lock()
_PATH = core.DATA_DIR / "fm_ai_tasks.json"
MAX_RUNS = 30
MAX_MESSAGES = 200

SCHEDULE_HINTS = [
    "every day at 2pm",
    "every monday 9am",
    "30m",
    "2h",
    "0 9 * * *",
]

_SYSTEM = (
    "Ты — файловый помощник Infinity OS. У тебя нет прямого доступа к файлам "
    "и инструментов записи. Проанализируй задачу и предложи точные команды "
    "или шаги, которые пользователь сможет выполнить. Не утверждай, что файлы "
    "уже изменены."
)


def _read():
    try:
        data = json.loads(_PATH.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {"jobs": []}
    if not isinstance(data, dict):
        return {"jobs": []}
    jobs = data.get("jobs")
    return {"jobs": jobs if isinstance(jobs, list) else []}


def _write(data):
    core.DATA_DIR.mkdir(parents=True, exist_ok=True)
    tmp = _PATH.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, _PATH)


def _find(data, job_id):
    for index, job in enumerate(data.get("jobs") or []):
        if job.get("id") == job_id:
            return index, job
    return None, None


def _next_run(schedule):
    """Грубая нормализация расписания -> (подпись, next_run timestamp)."""
    text = str(schedule or "").strip().lower()
    now = time.time()
    if not text:
        return "", now
    m = re.search(r"(\d{1,2}):(\d{2})", text)
    hour = minute = None
    if m:
        hour, minute = int(m.group(1)), int(m.group(2))
    else:
        m = re.search(r"(\d{1,2})\s*(am|pm)", text)
        if m:
            hour, minute = int(m.group(1)) % 12, 0
            if m.group(2) == "pm":
                hour += 12
    if hour is not None:
        import datetime as _dt
        target = _dt.datetime.now().replace(hour=hour % 24, minute=(minute or 0) % 60,
                                            second=0, microsecond=0)
        ts = target.timestamp()
        if ts <= now:
            ts += 86400
        return "daily", ts
    m = re.search(r"(\d+)\s*(m|min|minutes?)", text)
    if m:
        delta = int(m.group(1)) * 60
        return "interval", now + max(60, delta)
    m = re.search(r"(\d+)\s*(h|hour)", text)
    if m:
        delta = int(m.group(1)) * 3600
        return "interval", now + max(300, delta)
    return "once", now + 300


def _job_out(job, full=False):
    runs = job.get("runs") or []
    out = {
        "id": job.get("id"),
        "name": job.get("name") or "Задание",
        "schedule": job.get("schedule") or "",
        "prompt": job.get("prompt") or "",
        "workdir": job.get("workdir") or "",
        "enabled": job.get("enabled", True) is not False,
        "status": job.get("status") or "idle",
        "created": job.get("created") or 0,
        "next_run": job.get("next_run") or 0,
        "last_run": job.get("last_run") or 0,
        "run_count": len(runs),
        "last_message": (runs[-1].get("messages") or [{}])[-1].get("text", "")[:300]
        if runs else "",
    }
    if full:
        out["runs"] = [{
            "session_id": run.get("session_id"),
            "started_at": run.get("started_at"),
            "finished_at": run.get("finished_at"),
            "status": run.get("status"),
            "message_count": len(run.get("messages") or []),
        } for run in runs]
    return out


def list_jobs(include_disabled=False):
    with _LOCK:
        jobs = _read()["jobs"]
    items = [_job_out(job) for job in jobs
             if include_disabled or job.get("enabled", True) is not False]
    items.sort(key=lambda j: -(j.get("last_run") or j.get("created") or 0))
    return {"ok": True, "jobs": items, "schedule_hints": SCHEDULE_HINTS}


def _validate(payload):
    prompt = str(payload.get("prompt") or "").strip()
    if not prompt:
        return "Опишите, что должен сделать агент"
    name = str(payload.get("name") or "").strip() or prompt.splitlines()[0][:60]
    return None, name, prompt


def create(payload):
    checked = _validate(payload)
    if checked[0]:
        return {"ok": False, "error": checked[0]}
    _err, name, prompt = checked
    run_type, next_run = _next_run(payload.get("schedule"))
    job = {
        "id": uuid.uuid4().hex[:10],
        "name": name,
        "schedule": str(payload.get("schedule") or ""),
        "run_type": run_type,
        "next_run": next_run,
        "prompt": prompt,
        "workdir": str(payload.get("workdir") or ""),
        "enabled": True,
        "status": "idle",
        "created": time.time(),
        "last_run": 0,
        "runs": [],
    }
    with _LOCK:
        data = _read()
        data["jobs"].append(job)
        _write(data)
    if payload.get("run_now"):
        run(job["id"])
    return {"ok": True, "job": _job_out(job)}


def update(job_id, payload):
    checked = _validate(payload)
    if checked[0]:
        return {"ok": False, "error": checked[0]}
    _err, name, prompt = checked
    with _LOCK:
        data = _read()
        _index, job = _find(data, job_id)
        if job is None:
            return {"ok": False, "error": "Задание не найдено"}
        job["name"] = name
        job["prompt"] = prompt
        job["schedule"] = str(payload.get("schedule") or "")
        job["workdir"] = str(payload.get("workdir") or "")
        job["run_type"], job["next_run"] = _next_run(job["schedule"])
        _write(data)
        return {"ok": True, "job": _job_out(job)}


def delete(job_id):
    with _LOCK:
        data = _read()
        index, _job = _find(data, job_id)
        if index is None:
            return {"ok": False, "error": "Задание не найдено"}
        data["jobs"].pop(index)
        _write(data)
    return {"ok": True}


def set_enabled(job_id, enabled):
    with _LOCK:
        data = _read()
        _index, job = _find(data, job_id)
        if job is None:
            return {"ok": False, "error": "Задание не найдено"}
        job["enabled"] = bool(enabled)
        job["status"] = "idle" if enabled else "paused"
        _write(data)
    return {"ok": True}


def _context(job):
    workdir = str(job.get("workdir") or "").strip()
    if not workdir or not os.path.isdir(workdir):
        return ""
    lines = []
    agents = os.path.join(workdir, "AGENTS.md")
    if os.path.isfile(agents):
        try:
            with open(agents, encoding="utf-8", errors="replace") as fh:
                lines.append(fh.read()[:4000])
        except OSError:
            pass
    try:
        names = sorted(os.listdir(workdir))[:80]
    except OSError:
        names = []
    if names:
        lines.append("Файлы в папке: " + ", ".join(names))
    return "\n\n".join(lines)


def _execute(job_id, run_id):
    with _LOCK:
        data = _read()
        _index, job = _find(data, job_id)
        if job is None:
            return
        run_entry = next((r for r in job.get("runs") or []
                          if r.get("session_id") == run_id), None)
        if run_entry is None:
            return
        workdir = job.get("workdir") or ""
        prompt = job.get("prompt") or ""
        context = _context(job)
        job["status"] = "running"
        _write(data)

    system = _SYSTEM
    if workdir:
        system += "\nРабочая папка: %s" % workdir
    messages = [{"role": "system", "content": system}]
    user_text = prompt
    if context:
        user_text += "\n\nКонтекст папки:\n" + context
    messages.append({"role": "user", "content": user_text})

    result = {"ok": False, "error": "AI недоступен"}
    try:
        result = ai_bridge.chat(messages, timeout=180)
    except Exception as exc:  # noqa: BLE001 - задание не должно ронять сервер
        result = {"ok": False, "error": str(exc)}

    reply = result.get("text") if result.get("ok") else ""
    now = time.time()
    with _LOCK:
        data = _read()
        _index, job = _find(data, job_id)
        if job is None:
            return
        run_entry = next((r for r in job.get("runs") or []
                          if r.get("session_id") == run_id), None)
        if run_entry is None:
            return
        run_entry["messages"].append({"role": "user", "text": prompt})
        if reply:
            run_entry["messages"].append({"role": "assistant", "text": reply})
        else:
            run_entry["messages"].append({
                "role": "assistant",
                "text": "⚠ " + (result.get("error") or "агент не ответил"),
                "err": True,
            })
        run_entry["finished_at"] = now
        run_entry["status"] = "completed" if reply else "failed"
        job["last_run"] = now
        job["status"] = "idle"
        _write(data)


def run(job_id):
    with _LOCK:
        data = _read()
        _index, job = _find(data, job_id)
        if job is None:
            return {"ok": False, "error": "Задание не найдено"}
        if job.get("enabled", True) is False:
            return {"ok": False, "error": "Задание на паузе"}
        if job.get("status") == "running":
            return {"ok": False, "error": "Задание уже выполняется"}
        run_id = uuid.uuid4().hex[:12]
        run_entry = {"session_id": run_id, "started_at": time.time(),
                     "finished_at": 0, "status": "running", "messages": []}
        job.setdefault("runs", []).insert(0, run_entry)
        job["runs"] = job["runs"][:MAX_RUNS]
        job["status"] = "running"
        job["next_run"] = _next_run(job.get("schedule"))[1]
        _write(data)
    thread = threading.Thread(target=_execute, args=(job_id, run_id), daemon=True)
    thread.start()
    return {"ok": True, "session_id": run_id}


def get_runs(job_id):
    with _LOCK:
        data = _read()
        _index, job = _find(data, job_id)
        if job is None:
            return {"ok": False, "error": "Задание не найдено"}
        runs = [{
            "session_id": run.get("session_id"),
            "started_at": run.get("started_at"),
            "finished_at": run.get("finished_at"),
            "status": run.get("status"),
            "message_count": len(run.get("messages") or []),
        } for run in job.get("runs") or []]
    return {"ok": True, "runs": runs}


def get_output(job_id, session_id=""):
    with _LOCK:
        data = _read()
        _index, job = _find(data, job_id)
        if job is None:
            return {"ok": False, "error": "Задание не найдено"}
        runs = job.get("runs") or []
        if not runs:
            return {"ok": False, "error": "Задание ещё не выполнялось"}
        target = next((r for r in runs if r.get("session_id") == session_id), runs[0])
        messages = [{"role": m.get("role") or "assistant",
                     "text": m.get("text") or "",
                     "err": bool(m.get("err"))}
                    for m in target.get("messages") or []]
    return {"ok": True, "session_id": target.get("session_id"),
            "messages": messages}


def chat(job_id, session_id, message):
    message = str(message or "").strip()
    if not message:
        return {"ok": False, "error": "Пустое сообщение"}
    with _LOCK:
        data = _read()
        _index, job = _find(data, job_id)
        if job is None:
            return {"ok": False, "error": "Задание не найдено"}
        run_entry = next((r for r in job.get("runs") or []
                          if r.get("session_id") == session_id), None)
        if run_entry is None:
            return {"ok": False, "error": "Сессия не найдена"}
        history = list(run_entry.get("messages") or [])
        history.append({"role": "user", "text": message})
        messages = [{"role": "system", "content": _SYSTEM}]
        messages += [{"role": m.get("role") or "user", "content": m.get("text") or ""}
                     for m in history]
        workdir = job.get("workdir") or ""
        job_id_local = job_id

    if workdir:
        messages[0]["content"] += "\nРабочая папка: %s" % workdir
    try:
        result = ai_bridge.chat(messages, timeout=180)
    except Exception as exc:  # noqa: BLE001
        result = {"ok": False, "error": str(exc)}
    if not result.get("ok"):
        return {"ok": False, "error": result.get("error") or "Агент не ответил"}

    reply = result.get("text") or ""
    with _LOCK:
        data = _read()
        _index, job = _find(data, job_id_local)
        if job is None:
            return {"ok": False, "error": "Задание не найдено"}
        run_entry = next((r for r in job.get("runs") or []
                          if r.get("session_id") == session_id), None)
        if run_entry is None:
            return {"ok": False, "error": "Сессия не найдена"}
        msgs = run_entry.setdefault("messages", [])
        msgs.append({"role": "user", "text": message})
        msgs.append({"role": "assistant", "text": reply})
        del msgs[:-MAX_MESSAGES]
        _write(data)
    return {"ok": True, "session_id": session_id, "reply": reply}
