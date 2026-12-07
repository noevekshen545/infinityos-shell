"""Safe updater for Hermes backend in Infinity Isolated."""
import os
import shutil
import sys
import time
from pathlib import Path
try:
    import swallow                      # внутри приложения: след в общий лог
except ImportError:
    # модуль умеет работать и вне приложения — тогда следа нет, но и падения нет
    class swallow:
        @staticmethod
        def note(*a, **k):
            pass

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "update"
DST = ROOT / "backend"
BACKUPS = ROOT / "backups"

# Папки/файлы, которые исключаются из обновления (остаются в backend как есть)
EXCLUDE_DIRS = {
    "__pycache__", ".git", "node_modules", "out",
    "hermes_agent.egg-info", ".github", "website"
}
EXCLUDE_EXTS = {".pyc", ".pyo"}

# ==============================================================================
# Локальные патчи Infinity — применяются ПОСЛЕ копирования из update/.
# Каждый патч идемпотентен: если в файле уже есть маркер, он пропускается.
# Если нужный фрагмент не найден (новая версия его изменила) — выводится
# предупреждение, но обновление не прерывается.
# ==============================================================================
PATCHES = [
    (
        "gateway/platforms/api_server.py",
        "assistant.reasoning",
        [
            (
                "reasoning-stream",
                '''        def _delta(delta: str) -> None:
            if delta:
                events.enqueue("assistant.delta", {"message_id": message_id, "delta": delta})

        def _tool_progress(event_type: str, tool_name: str | None = None, preview: str | None = None, args=None, **kwargs) -> None:
            if event_type == "reasoning.available":
                events.enqueue("tool.progress", {"message_id": message_id, "tool_name": tool_name or "_thinking", "delta": preview or ""})''',
                '''        got_reasoning = [False]  # Infinity: живой поток рассуждений уже показан -> снапшот не дублируем

        def _delta(delta: str) -> None:
            if delta:
                events.enqueue("assistant.delta", {"message_id": message_id, "delta": delta})

        def _reasoning(delta: str) -> None:
            # Infinity: настоящий стрим рассуждений (reasoning_content) -> в чат отдельным событием.
            if delta:
                got_reasoning[0] = True
                events.enqueue("assistant.reasoning", {"message_id": message_id, "delta": delta})

        def _tool_progress(event_type: str, tool_name: str | None = None, preview: str | None = None, args=None, **kwargs) -> None:
            if event_type == "reasoning.available":
                if got_reasoning[0]:
                    return
                events.enqueue("tool.progress", {"message_id": message_id, "tool_name": tool_name or "_thinking", "delta": preview or ""})''',
            ),
            (
                "reasoning-wire",
                '''                result, usage = await self._run_agent(
                    conversation_history=history, stream_delta_callback=_delta,
                    tool_progress_callback=_tool_progress, interim_assistant_callback=_commentary,
                    active_run_id=run_id, approval_notify_callback=approval_notify,
                    approval_session_key=run_id, **ctx["run_kwargs"])''',
                '''                result, usage = await self._run_agent(
                    conversation_history=history, stream_delta_callback=_delta,
                    reasoning_callback=_reasoning,
                    tool_progress_callback=_tool_progress, interim_assistant_callback=_commentary,
                    active_run_id=run_id, approval_notify_callback=approval_notify,
                    approval_session_key=run_id, **ctx["run_kwargs"])''',
            ),
        ],
    ),
    (
        "agent/turn_response_intake.py",
        "Infinity: показываем настоящие рассуждения",
        [
            (
                "reasoning-snapshot",
                '''    if content and agent.tool_progress_callback:
        _relay_thinking(agent, content)''',
                '''    # Infinity: показываем настоящие рассуждения модели, а не копию ответа (дубль в чате).
    if agent.tool_progress_callback and getattr(agent, "_delegate_depth", 0) > 0:
        _relay_thinking(agent, content)
    elif agent.tool_progress_callback:
        _reasoning_snapshot = (
            (assistant_message.get("reasoning_content") or assistant_message.get("reasoning"))
            if isinstance(assistant_message, dict)
            else (getattr(assistant_message, "reasoning_content", None)
                  or getattr(assistant_message, "reasoning", None))
        )
        if isinstance(_reasoning_snapshot, str) and _reasoning_snapshot.strip():
            _relay_thinking(agent, _reasoning_snapshot)''',
            ),
        ],
    ),
]


def apply_local_patches() -> int:
    """Применить локальные патчи Infinity к обновлённым файлам. Возвращает число правок."""
    applied = 0
    print("[*] Применяю локальные патчи Infinity (reasoning-стрим и др.)...")
    for rel, marker, changes in PATCHES:
        path = DST / rel
        if not path.exists():
            print(f"    [!] Файл не найден, патч пропущен: {rel}")
            continue
        try:
            text = path.read_text(encoding="utf-8")
        except Exception as e:
            print(f"    [!] Не удалось прочитать {rel}: {e}")
            continue
        if marker in text:
            print(f"    [=] уже применён: {rel} ({marker})")
            continue
        for name, old, new in changes:
            if old in text:
                text = text.replace(old, new, 1)
                applied += 1
                print(f"    [+] патч «{name}» -> {rel}")
            else:
                print(f"    [!] фрагмент «{name}» не найден в {rel} — обновите патч под новую версию")
        if marker in text:
            try:
                path.write_text(text, encoding="utf-8")
            except Exception as e:
                print(f"    [!] Не удалось записать {rel}: {e}")
    return applied


def is_running():
    import socket
    for port in (8642, 9120):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            s.settimeout(0.3)
            try:
                s.connect(("127.0.0.1", port))
                return True
            except OSError:
                swallow.note('updater.is_running:L148')
                pass
    return False


def get_version(folder: Path):
    pt = folder / "pyproject.toml"
    if pt.exists():
        try:
            for line in pt.read_text(encoding="utf-8", errors="replace").splitlines():
                if line.strip().startswith("version"):
                    return line.split("=", 1)[1].strip().strip('"').strip("'")
        except Exception:
            swallow.note('updater.get_version:L161')
            pass
    # Фолбэк на PKG-INFO внутри egg-info
    for egg in folder.glob("*.egg-info"):
        pkg = egg / "PKG-INFO"
        if pkg.exists():
            try:
                for line in pkg.read_text(encoding="utf-8", errors="replace").splitlines():
                    if line.startswith("Version:"):
                        return line.split(":", 1)[1].strip()
            except Exception:
                swallow.note('updater.get_version:L172')
                pass
    return "неизвестно"


def backup_backend():
    ts = time.strftime("%Y%m%d-%H%M%S")
    bdir = BACKUPS / f"hermes-{ts}"
    print(f"[*] Создаю резервную копию backend -> {bdir}...")
    bdir.mkdir(parents=True, exist_ok=True)

    copied = 0
    for root, dirs, files in os.walk(DST):
        rel_root = Path(root).relative_to(DST)
        if any(part in EXCLUDE_DIRS for part in rel_root.parts):
            dirs.clear()
            continue
        dirs[:] = [d for d in dirs if d not in EXCLUDE_DIRS]

        target_root = bdir / rel_root
        target_root.mkdir(parents=True, exist_ok=True)
        for f in files:
            if any(f.endswith(ext) for ext in EXCLUDE_EXTS):
                continue
            sf = Path(root) / f
            df = target_root / f
            try:
                shutil.copy2(sf, df)
                copied += 1
            except Exception as e:
                print(f"    [!] Ошибка бэкапа {sf.name}: {e}")

    print(f"[OK] Резервная копия готова ({copied} файлов)")
    return bdir


def copy_update():
    print(f"[*] Копирую обновлённые файлы из update/ в backend/...")
    copied = 0
    updated = 0
    skipped = 0

    for root, dirs, files in os.walk(SRC):
        rel_root = Path(root).relative_to(SRC)
        if any(part in EXCLUDE_DIRS for part in rel_root.parts):
            dirs.clear()
            continue
        dirs[:] = [d for d in dirs if d not in EXCLUDE_DIRS]

        target_root = DST / rel_root
        target_root.mkdir(parents=True, exist_ok=True)

        for f in files:
            if any(f.endswith(ext) for ext in EXCLUDE_EXTS):
                continue
            sf = Path(root) / f
            df = target_root / f
            try:
                if not df.exists():
                    shutil.copy2(sf, df)
                    copied += 1
                else:
                    # Проверяем, изменился ли файл
                    s_stat = sf.stat()
                    d_stat = df.stat()
                    if s_stat.st_mtime > d_stat.st_mtime or s_stat.st_size != d_stat.st_size:
                        shutil.copy2(sf, df)
                        updated += 1
                    else:
                        skipped += 1
            except Exception as e:
                print(f"    [!] Ошибка копирования {sf.name}: {e}")

    print(f"[OK] Обновление завершено: скопировано новых: {copied}, обновлено: {updated}, без изменений: {skipped}")


def verify_backend():
    print("[*] Проверка импортов и целостности обновлённого backend...")
    sys.path.insert(0, str(DST))
    # 1) Синтаксис патченных файлов
    for rel in sorted({rel for rel, _m, _c in PATCHES}):
        path = DST / rel
        if path.exists():
            try:
                compile(path.read_text(encoding="utf-8"), str(path), "exec")
                print(f"[OK] синтаксис: {rel}")
            except SyntaxError as e:
                print(f"[!] СИНТАКТИЧЕСКАЯ ОШИБКА в {rel}: {e}")
                return False
    # 2) Импорты ключевых модулей
    try:
        import hermes_cli.main  # noqa: F401
        import gateway.run  # noqa: F401
        import gateway.platforms.api_server  # noqa: F401
        import agent.turn_response_intake  # noqa: F401
        print("[OK] Модули hermes_cli.main / gateway.run / api_server импортируются")
        return True
    except Exception as e:
        print(f"[!] Ошибка проверки: {e}")
        return False


def main():
    force = "--force" in sys.argv
    dry = "--dry" in sys.argv

    print("=" * 64)
    print("  Обновление Hermes Backend (из update/ в backend/)")
    print("=" * 64)

    if not SRC.exists() or not (SRC / "hermes_cli" / "main.py").exists():
        print("[ERROR] В папке update/ не найдены исходники Hermes!")
        print("Положите новую версию Hermes в папку update/ и запустите скрипт снова.")
        sys.exit(1)

    v_old = get_version(DST)
    v_new = get_version(SRC)
    print(f"Текущая версия:  {v_old}")
    print(f"Новая версия:    {v_new}")
    print()

    if is_running() and not force:
        print("[!] ВНИМАНИЕ: Порты 8642 или 9120 заняты — приложение Infinity запущено!")
        print("Пожалуйста, закройте Infinity перед обновлением файлов ядра.")
        print("(или запустите с флагом --force, если хотите продолжить)")
        sys.exit(2)

    if dry:
        print("[DRY-RUN] Режим симуляции, файлы не изменены.")
        sys.exit(0)

    # 1. Бэкап
    bdir = backup_backend()

    # 2. Обновление
    copy_update()

    # 2.5. Локальные патчи Infinity (reasoning-стрим, /v1/skills, снапшот рассуждений)
    apply_local_patches()

    # 3. Проверка
    ok = verify_backend()
    print("=" * 64)
    if ok:
        print("УСПЕХ! Hermes backend успешно обновлен.")
        print(f"Версия изменена: {v_old} -> {v_new}")
        print(f"Резервная копия сохранена в: {bdir}")
        print("Пользовательские настройки (.hermes-portable/) НЕ затронуты.")
        print("Теперь можно запустить: start_infinity.bat")
    else:
        print("[!] Внимание: при проверке импортов возникли ошибки.")
        print(f"Вы можете восстановить предыдущую версию из: {bdir}")
    print("=" * 64)


if __name__ == "__main__":
    main()