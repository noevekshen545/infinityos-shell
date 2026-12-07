"""Пользовательская кастомизация оболочки Infinity OS.

Файлы лежат в ``~/.config/infinityos/custom`` (или в INFINITY_CONFIG_DIR):

- ``custom.css`` — стили, подключаемые ко всем страницам оболочки;
- ``custom.js``  — скрипт, выполняемый после загрузки каждой страницы;
- ``dock.html``  — HTML внутри дока (panel.html);
- ``menu.html``  — HTML внутри меню (menu.html);
- ``home.html``  — HTML на главной странице.

Модуль только читает и пишет файлы. Отдача по HTTP и live-reload живут в
``server.py`` и ``ui.py``: страницы перезапрашивают файлы через
``/custom/<name>`` при событии ``infinityCustomReload``.
"""
import os
from pathlib import Path

from . import core

CUSTOM_DIR = core.CONFIG_DIR / "custom"

MAX_BYTES = 512 * 1024

# Имена фиксированы: произвольные пути не отдаются и не пишутся, поэтому
# пользовательский файл не может выйти за пределы каталога.
FILES = {
    "custom.css": """/* InfinityOS — пользовательские стили.
 *
 * Файл подключается ко всем страницам оболочки (док, меню, главная,
 * поповеры). Изменения применяются в реальном времени: сохраните файл —
 * оболочка перезагрузит стили без перезапуска.
 *
 * Стабильные классы и токены:
 *   .dock                 док (panel.html)
 *   .dock .apps .app      иконка запущенного приложения
 *   .dock .right .rbtn    правые кнопки дока
 *   .menu                 окно меню приложений
 *   .menu .search         поле поиска
 *   .popover, .card       поповеры (громкость, Wi-Fi, уведомления)
 *   .hero, .nav-card      главная страница
 *
 * Токены темы: --bg, --bg2, --bg3, --bg4, --text, --text2, --text3,
 * --accent, --accent-light, --border, --radius, --shadow.
 *
 * Пример:
 *   .dock { box-shadow: 0 10px 40px rgba(0, 0, 0, .45); }
 *   .dock .right .rbtn { border-radius: 8px; }
 */
""",
    "custom.js": """/* InfinityOS — пользовательский JavaScript.
 *
 * Выполняется после загрузки каждой страницы оболочки и повторно после
 * каждого сохранения этого файла. Доступны те же DOM и fetch, что и у
 * самой страницы; токен сессии подставляется cookie автоматически.
 *
 * Пример: добавить подпись к доку.
 *   if (document.body.classList.contains('dock-page')) { ... }
 *
 * Чтобы повесить обработчики один раз (файл перезапускается), проверяйте
 * свой флаг на window:
 *   if (!window.myDockInit) {
 *     window.myDockInit = true;
 *     // ваши обработчики
 *   }
 */
""",
    "dock.html": """<!-- InfinityOS — свой HTML в доке.
     Вставляется в конец .dock (panel.html). Пустой файл ничего не меняет.
     Например:
     <button class="rbtn" onclick="fetch('/api/launch',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:'infinity-notes'})})">Заметки</button>
-->
""",
    "menu.html": """<!-- InfinityOS — свой HTML в меню приложений.
     Вставляется в .main (menu.html). Пустой файл ничего не меняет.
-->
""",
    "home.html": """<!-- InfinityOS — свой HTML на главной странице.
     Вставляется после .hero (home.html). Пустой файл ничего не меняет.
-->
""",
}


def ensure():
    """Создаёт каталог и недостающие файлы с примерами. Идемпотентно."""
    try:
        CUSTOM_DIR.mkdir(parents=True, exist_ok=True)
    except OSError:
        return False
    for name, text in FILES.items():
        path = CUSTOM_DIR / name
        if path.exists():
            continue
        try:
            path.write_text(text, encoding="utf-8")
        except OSError:
            pass
    return True


def normalize(name):
    """Возвращает безопасное имя из белого списка или пустую строку."""
    name = os.path.basename(str(name or "")).strip()
    return name if name in FILES else ""


def path(name):
    name = normalize(name)
    return CUSTOM_DIR / name if name else None


def read(name, default=""):
    target = path(name)
    if target is None:
        return default
    try:
        return target.read_text(encoding="utf-8")
    except OSError:
        return default


def read_bytes(name):
    target = path(name)
    if target is None:
        return None
    try:
        return target.read_bytes()
    except OSError:
        return None


def save(name, content):
    name = normalize(name)
    if not name:
        return {"ok": False, "error": "неизвестный файл"}
    text = str(content if content is not None else "")
    if len(text.encode("utf-8")) > MAX_BYTES:
        return {"ok": False, "error": "файл больше 512 КБ"}
    try:
        CUSTOM_DIR.mkdir(parents=True, exist_ok=True)
        tmp = CUSTOM_DIR / (name + ".tmp")
        tmp.write_text(text, encoding="utf-8")
        os.replace(tmp, CUSTOM_DIR / name)
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    return {"ok": True, "file": name}


def snapshot():
    """Все файлы разом: удобно для редактора в Центре управления."""
    ensure()
    return {
        "dir": str(CUSTOM_DIR),
        "files": {name: read(name) for name in FILES},
    }
