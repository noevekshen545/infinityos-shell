"""HTTP bridge for the vendored InfinitySearch Education module.

InfinityOS serves its API with a ThreadingHTTPServer, while the original
Education code was mounted through FastAPI.  This module reproduces the
original route table (paths, methods, payloads and response shapes) on top of
the shell handler and calls the vendored ``legacy_module`` unchanged.
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import urllib.parse

logger = logging.getLogger("infinity.education")

PREFIX = "/api/education"


def _parts(path):
    tail = path[len(PREFIX):].strip("/")
    return [urllib.parse.unquote(item) for item in tail.split("/") if item]


def _edu():
    from . import legacy_module
    return legacy_module


def _vec():
    from . import legacy_vector
    return legacy_vector


def _send_json(handler, data, status=200):
    body = json.dumps(data, ensure_ascii=False).encode("utf-8")
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    handler.send_header("Content-Length", str(len(body)))
    handler.send_header("Cache-Control", "no-store")
    handler.end_headers()
    if handler.command != "HEAD":
        handler.wfile.write(body)


def _send_bytes(handler, data, ctype="application/octet-stream", headers=None):
    handler.send_response(200)
    handler.send_header("Content-Type", ctype)
    handler.send_header("Content-Length", str(len(data)))
    handler.send_header("Cache-Control", "no-store")
    for name, value in (headers or {}).items():
        handler.send_header(name, value)
    handler.end_headers()
    if handler.command != "HEAD":
        handler.wfile.write(data)


def _read_json(handler):
    try:
        length = int(handler.headers.get("Content-Length") or 0)
    except (TypeError, ValueError):
        length = 0
    raw = handler.rfile.read(length) if length else b"{}"
    handler._body_consumed = True
    try:
        return json.loads(raw or b"{}")
    except ValueError:
        return {}


def _read_raw(handler):
    try:
        length = int(handler.headers.get("Content-Length") or 0)
    except (TypeError, ValueError):
        length = 0
    handler._body_consumed = True
    return handler.rfile.read(length) if length else b""


def _parse_multipart(handler, body):
    """Minimal multipart parser (one uploaded file is enough here)."""
    import re
    ctype = handler.headers.get("Content-Type") or ""
    match = re.search(r"boundary=([^;]+)", ctype)
    if not match:
        return None, None
    boundary = match.group(1).strip().strip('"').encode("utf-8")
    for part in body.split(b"--" + boundary):
        if part.startswith(b"\r\n"):
            part = part[2:]
        if part.startswith(b"--"):
            continue
        if b"filename=" not in part:
            continue
        head, sep, data = part.partition(b"\r\n\r\n")
        if not sep:
            continue
        if data.endswith(b"\r\n"):
            data = data[:-2]
        found = re.search(br'filename="([^"]*)"', head)
        filename = found.group(1).decode("utf-8", "replace") if found else "file"
        return filename, data
    return None, None


def _query_one(query, name, default=""):
    values = (query or {}).get(name) or []
    return values[0] if values else default


def _attachment(filename):
    safe = urllib.parse.quote(str(filename or "course"), safe="")
    return {"Content-Disposition": "attachment; filename*=UTF-8''" + safe}


def _export(handler, course_id, fmt):
    edu = _edu()
    fmt = (fmt or "json").strip().lower()
    if fmt == "anki":
        result = edu.export_to_anki(course_id)
        if "error" in result:
            return _send_json(handler, result, 400)
        path = result.get("path") or ""
        if not path or not os.path.isfile(path):
            return _send_json(handler, {"error": "Файл не найден"}, 404)
        with open(path, "rb") as handle:
            data = handle.read()
        return _send_bytes(handler, data, "application/octet-stream",
                           _attachment(result.get("filename") or "course.apkg"))
    if fmt == "pdf":
        result = edu.export_to_pdf(course_id)
        if "error" in result:
            return _send_json(handler, result, 400)
        path = result.get("path") or ""
        if not path or not os.path.isfile(path):
            return _send_json(handler, {"error": "Файл не найден"}, 404)
        with open(path, "rb") as handle:
            data = handle.read()
        return _send_bytes(handler, data, "application/pdf",
                           _attachment(result.get("filename") or "course.pdf"))
    result = edu.export_course(course_id, fmt if fmt in ("json", "txt") else "json")
    if "error" in result:
        return _send_json(handler, result, 404)
    if fmt == "json":
        return _send_json(handler, result)
    body = str(result.get("content") or "").encode("utf-8")
    return _send_bytes(handler, body, "application/octet-stream",
                       _attachment(result.get("filename") or "course.txt"))


def _stream(handler, course_id):
    edu = _edu()
    handler.send_response(200)
    handler.send_header("Content-Type", "text/event-stream; charset=utf-8")
    handler.send_header("Cache-Control", "no-cache")
    handler.send_header("X-Accel-Buffering", "no")
    handler.send_header("Connection", "close")
    handler.end_headers()
    handler.close_connection = True

    loop = asyncio.new_event_loop()
    asyncio.set_event_loop(loop)
    generator = edu.stream_generate(course_id)
    try:
        while True:
            try:
                chunk = loop.run_until_complete(generator.__anext__())
            except StopAsyncIteration:
                break
            if isinstance(chunk, bytes):
                chunk = chunk.decode("utf-8", "replace")
            handler.wfile.write(str(chunk).encode("utf-8"))
            handler.wfile.flush()
    except (BrokenPipeError, ConnectionResetError):
        try:
            edu.pause_course(course_id)
        except Exception:
            pass
    except Exception:  # headers are already sent: only log
        logger.exception("education stream %s", course_id)
    finally:
        try:
            loop.run_until_complete(generator.aclose())
        except Exception:
            pass
        try:
            loop.close()
        except Exception:
            pass
        asyncio.set_event_loop(None)


def _tts_lesson(handler, course_id, lesson_num):
    edu = _edu()
    result = edu.get_tts_text(course_id, lesson_num)
    if "error" in result:
        return _send_json(handler, result, 404)
    text = str(result.get("text") or "").strip()
    if len(text) < 2:
        return _send_json(handler, {"error": "Нет текста для озвучки"}, 204)
    try:
        from .. import speech
        data, ctype = speech.synthesize(text[:3000])
    except Exception as exc:
        return _send_json(handler, {"error": str(exc)}, 503)
    if data is None:
        return _send_json(handler, ctype if isinstance(ctype, dict)
                          else {"error": "TTS недоступен"}, 503)
    return _send_bytes(handler, data, ctype or "audio/wav")


def handle_get(handler, path, query):
    parts = _parts(path)
    if not parts:
        return _send_json(handler, {"ok": False, "error": "not found"}, 404)
    try:
        edu = _edu()
        if parts == ["courses"]:
            return _send_json(handler, {"courses": edu.list_courses()})
        if parts == ["badge"]:
            return _send_json(handler, edu.get_badge_data())
        if parts == ["buffer"]:
            return _send_json(handler, {"materials": edu.get_buffer_materials()})
        if parts == ["profiles"]:
            return _send_json(handler, edu.list_profiles())
        if parts == ["folders"]:
            return _send_json(handler, {"folders": edu.list_folders()})
        if parts == ["gamification"]:
            return _send_json(handler, edu.get_gamification_stats())
        if parts == ["profile-tests"]:
            profile_id = _query_one(query, "profile_id", "universal") or "universal"
            return _send_json(handler, {"profile_id": profile_id,
                                        "tests": edu.list_profile_tests(profile_id)})
        if parts == ["vector", "status"]:
            return _send_json(handler, _vec().status(
                _query_one(query, "course_id", "")))
        if parts and parts[0] == "course" and len(parts) >= 2:
            course_id = parts[1]
            if len(parts) == 2:
                course = edu.get_course_short(course_id)
                if not course:
                    return _send_json(handler, {"error": "Курс не найден"}, 404)
                return _send_json(handler, course)
            action = parts[2]
            if len(parts) == 3:
                if action == "stream":
                    return _stream(handler, course_id)
                if action == "progress":
                    return _send_json(handler, edu.get_progress(course_id))
                if action == "export":
                    return _export(handler, course_id, _query_one(query, "fmt", "json"))
            if action == "lesson" and len(parts) >= 4:
                lesson_num = parts[3]
                if len(parts) == 5:
                    sub = parts[4]
                    if sub == "full":
                        return _send_json(handler, edu.get_full_lesson(course_id, lesson_num))
                    if sub == "tts":
                        return _tts_lesson(handler, course_id, lesson_num)
                    if sub == "crossword":
                        return _send_json(handler, edu.generate_crossword(course_id, lesson_num))
            if action == "flashcard" and len(parts) == 4:
                if parts[3] == "due":
                    return _send_json(handler, edu.get_due_flashcards(course_id))
                if parts[3] == "stats":
                    return _send_json(handler, edu.get_flashcard_stats(course_id))
            if action == "export" and len(parts) == 4:
                return _export(handler, course_id, parts[3])
        return _send_json(handler, {"ok": False, "error": "not found"}, 404)
    except Exception as exc:  # noqa: BLE001 - surface a readable error
        logger.exception("education GET %s", path)
        return _send_json(handler, {"ok": False, "error": str(exc)}, 500)


def handle_post(handler, path):
    parts = _parts(path)
    if not parts:
        return _send_json(handler, {"ok": False, "error": "not found"}, 404)
    try:
        edu = _edu()
        if parts == ["buffer", "clear"]:
            return _send_json(handler, edu.clear_buffer())
        if parts == ["buffer", "remove"]:
            body = _read_json(handler)
            return _send_json(handler, edu.remove_buffer_item(body.get("index", -1)))
        if parts == ["upload-material"]:
            body = _read_raw(handler)
            filename, payload = _parse_multipart(handler, body)
            if not filename:
                return _send_json(handler, {"error": "Файл не передан"}, 400)
            return _send_json(handler, edu.upload_material(payload, filename))
        if parts == ["receive-material"]:
            return _send_json(handler, edu.receive_material(_read_json(handler)))
        if parts == ["create"]:
            body = _read_json(handler)
            materials = edu.get_buffer_materials()
            if body.get("use_vector"):
                try:
                    from . import qdrant_compat
                    pieces = []
                    for scope in ("shared", "personal"):
                        collection = qdrant_compat.collection_for("default", scope)
                        piece = qdrant_compat.retrieve_context(
                            str(body.get("user_query") or ""), collection, 6, 4500)
                        if piece:
                            pieces.append(piece)
                    context = "\n\n".join(pieces)
                    if context:
                        materials.insert(0, {
                            "type": "text",
                            "title": "Контекст базы знаний",
                            "text": context,
                            "source": "vector",
                        })
                except Exception as exc:  # noqa: BLE001 - optional feature
                    logger.warning("education vector context skipped: %s", exc)
            # Start llama.cpp once, before the first SSE phase asks for it.
            try:
                from . import llm_compat
                llm_compat.ensure_ready()
            except Exception:
                pass
            edu.clear_buffer()
            course_id = edu.create_course(
                materials=materials,
                user_query=body.get("user_query", ""),
                page_range=body.get("page_range", {}),
                difficulty=body.get("difficulty", "beginner"),
                ai_only=body.get("ai_only", False),
                num_lessons=body.get("num_lessons"),
                tests_per_lesson=body.get("tests_per_lesson"),
                profile_id=body.get("profile_id", "universal"),
                content_length=body.get("content_length", "medium"),
                user_notes=body.get("user_notes", ""),
                folder_id=body.get("folder_id") or None,
            )
            return _send_json(handler, {"id": course_id})
        if parts == ["generate-tests"]:
            body = _read_json(handler)
            profile_id = body.get("profile_id", "universal") or "universal"
            try:
                count = max(1, min(50, int(body.get("count") or 20)))
            except (TypeError, ValueError):
                count = 20
            try:
                tests = edu.generate_profile_bank(
                    profile_id, count, str(body.get("description") or ""))
            except Exception as exc:
                return _send_json(handler, {"error": "Ошибка генерации тестов: %s" % exc})
            return _send_json(handler, {"tests": tests, "profile_id": profile_id})
        if parts == ["profile-tests"]:
            body = _read_json(handler)
            profile_id = body.get("profile_id", "universal") or "universal"
            return _send_json(handler, edu.save_profile_tests(
                profile_id, body.get("tests") or []))
        if parts == ["profile-bank", "ensure"]:
            body = _read_json(handler)
            profile_id = body.get("profile_id", "universal") or "universal"
            count = body.get("count") or 20
            try:
                return _send_json(handler, edu.ensure_profile_bank(profile_id, int(count)))
            except Exception as exc:
                return _send_json(handler, {"error": "Ошибка банка тестов: %s" % exc})
        if parts == ["courses", "delete-completed"]:
            return _send_json(handler, edu.delete_completed_courses())
        if parts == ["folders", "create"]:
            return _send_json(handler, edu.create_folder(_read_json(handler).get("name", "")))
        if len(parts) == 3 and parts[0] == "folders" and parts[2] == "rename":
            return _send_json(handler, edu.rename_folder(
                parts[1], _read_json(handler).get("name", "")))
        if len(parts) == 3 and parts[0] == "folders" and parts[2] == "delete":
            return _send_json(handler, edu.delete_folder(parts[1]))
        if len(parts) == 2 and parts[0] == "vector":
            body = _read_json(handler)
            if parts[1] == "settings":
                data = _vec().set_enabled(bool(body.get("enabled")))
                return _send_json(handler, {"ok": True, "enabled": bool(data.get("enabled"))})
            if parts[1] == "build":
                return _send_json(handler, _vec().start_build(body.get("course_id", "")))
            if parts[1] == "search":
                return _send_json(handler, _vec().search(
                    body.get("course_id", ""), body.get("query", ""),
                    body.get("limit", 8)))
            if parts[1] == "purge":
                return _send_json(handler, _vec().purge(
                    body.get("course_id", ""), bool(body.get("all"))))
        if parts and parts[0] == "course" and len(parts) >= 2:
            course_id = parts[1]
            if len(parts) == 3:
                action = parts[2]
                if action in ("pause", "resume"):
                    fn = edu.pause_course if action == "pause" else edu.resume_course
                    return _send_json(handler, {"ok": bool(fn(course_id))})
                if action == "ask":
                    body = _read_json(handler)
                    return _send_json(handler, edu.ask_question(
                        course_id, body.get("question", "")))
                if action == "final-exam":
                    body = _read_json(handler)
                    return _send_json(handler, edu.submit_final_exam(
                        course_id, body.get("answers", {})))
                if action in ("reset", "retry"):
                    course = edu.get_course(course_id)
                    if not course:
                        return _send_json(handler, {"error": "Курс не найден"}, 404)
                    course["status"] = "queued"
                    course["error"] = ""
                    if action == "retry":
                        course["generation_progress"] = {"phase": "", "lessons_done": 0}
                    course["updated_at"] = edu._now()
                    edu._save_course(course)
                    return _send_json(handler, {"ok": True})
                if action == "edit":
                    body = _read_json(handler)
                    course = edu.get_course(course_id)
                    if not course:
                        return _send_json(handler, {"error": "Курс не найден"}, 404)
                    title = str(body.get("title") or "").strip()
                    difficulty = body.get("difficulty", "")
                    if title:
                        course["title"] = title
                    if difficulty in ("beginner", "intermediate", "advanced"):
                        course["difficulty"] = difficulty
                    course["updated_at"] = edu._now()
                    edu._save_course(course)
                    return _send_json(handler, {"ok": True})
                if action == "delete":
                    return _send_json(handler, edu.delete_course(course_id))
                if action == "tts":
                    body = _read_json(handler)
                    return _send_json(handler, edu.get_tts_text(
                        course_id, body.get("lesson", 0)))
                if action == "extend":
                    body = _read_json(handler)
                    return _send_json(handler, edu.extend_course(
                        course_id, body.get("additional", 3)))
                if action == "repair":
                    return _send_json(handler, edu.repair_course(course_id))
                if action == "move":
                    body = _read_json(handler)
                    return _send_json(handler, edu.move_course(
                        course_id, body.get("folder_id")))
                if action == "timer":
                    body = _read_json(handler)
                    return _send_json(handler, edu.set_quiz_timer(
                        course_id, body.get("minutes", 0)))
            if len(parts) == 5 and parts[2] == "lesson":
                lesson_num = parts[3]
                sub = parts[4]
                if sub == "submit":
                    body = _read_json(handler)
                    return _send_json(handler, edu.submit_test_answer(
                        course_id, lesson_num, body.get("answer", ""),
                        bool(body.get("is_homework", False))))
                if sub == "quiz":
                    body = _read_json(handler)
                    return _send_json(handler, edu.submit_quiz(
                        course_id, lesson_num, body.get("answers", {})))
                if sub == "ai-check":
                    body = _read_json(handler)
                    return _send_json(handler, edu.check_ai_answer(
                        course_id, lesson_num, body.get("question_idx"),
                        body.get("answer", "")))
                if sub == "add-tests":
                    body = _read_json(handler)
                    return _send_json(handler, edu.add_lesson_tests(
                        course_id, lesson_num, body.get("tests", [])))
            if len(parts) == 6 and parts[2] == "lesson" and parts[4] == "regenerate":
                lesson_num = parts[3]
                action = parts[5]
                fn = {
                    "quiz": edu.regenerate_quiz,
                    "homework": edu.regenerate_homework,
                    "practice": edu.regenerate_practice,
                    "flashcards": edu.regenerate_flashcards,
                }.get(action)
                if fn is not None:
                    return _send_json(handler, fn(course_id, lesson_num))
            if len(parts) == 4 and parts[2] == "flashcard" and parts[3] == "review":
                body = _read_json(handler)
                return _send_json(handler, edu.review_flashcard(
                    course_id, body.get("lesson_num"), body.get("card_index"),
                    body.get("quality", 3)))
        return _send_json(handler, {"ok": False, "error": "not found"}, 404)
    except Exception as exc:  # noqa: BLE001
        logger.exception("education POST %s", path)
        return _send_json(handler, {"ok": False, "error": str(exc)}, 500)


def handle_delete(handler, path):
    parts = _parts(path)
    if parts and parts[0] == "course" and len(parts) == 2:
        try:
            return _send_json(handler, _edu().delete_course(parts[1]))
        except Exception as exc:  # noqa: BLE001
            logger.exception("education DELETE %s", path)
            return _send_json(handler, {"ok": False, "error": str(exc)}, 500)
    return _send_json(handler, {"ok": False, "error": "not found"}, 404)
