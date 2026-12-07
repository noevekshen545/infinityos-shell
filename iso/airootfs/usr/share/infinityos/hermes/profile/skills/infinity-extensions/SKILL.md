---
name: infinity-extensions
description: "Use when creating, enabling or inspecting Domicile extensions (HTML/CSS/JS/Python panels, dock and menu additions)."
version: 2.0.0
license: MIT
metadata:
  hermes:
    tags: [infinity, domicile, extensions, widgets, html, python]
    related_skills: [infinity-ui-customization, infinity-actions, infinity-api]
---
# Расширения Domicile

## Когда использовать
«Сделай расширение», «добавь виджет в док», «создай панель», «включи
расширение», «что установлено». Расширения — это лёгкие UI-модули, а не
полноценные процессы.

## Инструменты
- `extensions_list` — установленные расширения и их состояние.
- `extensions_create` — создать из манифеста.
- `extensions_set_enabled` — включить/выключить.
- `extensions_list`/`widgets_state` — проверить результат.

## Манифест
```json
{
  "extension": {
    "name": "My Panel",
    "id": "my-panel",
    "version": "1.0.0",
    "description": "What it does",
    "languages": ["html", "css", "js"],
    "permissions": ["storage", "notifications"],
    "template": "blank",
    "ui": {"slot": "dock", "label": "My Panel", "icon": "apps"}
  }
}
```
Обязательно только `name`. `id` латиницей, 2–64 символа, строчные.
Разрешённые языки: `html`, `css`, `js`, `python`. Разрешения:
`storage`, `notifications`, `apps`, `settings`, `files`, `network`, `ai`,
`system`, `ui`, `ui.raw-css`, `ui.dom`.

Файлы расширения лежат в `~/.local/share/infinityos/extensions/<id>/`,
манифест — `extension.json`. Python-часть работает в песочнице и отвечает
JSON-сообщениями на `POST /bridge`; не используй `os.system`, `eval`,
`exec`, `pickle`, `shell=True` и прямые сокеты — они запрещены.

## Рабочий цикл
1. `extensions_list`, чтобы не создать дубликат id.
2. `extensions_create` с минимальным манифестом.
3. Напиши файлы через `files_write` (путь внутри папки расширения), если
   шаблона недостаточно.
4. `extensions_set_enabled {"name":"my-panel","enabled":true}`.
5. Проверь `extensions_list`; при ошибке покажи её, не пересоздавай молча.

## Ограничения
- Не проси и не используй `sudo`: расширения работают от пользователя.
- Никаких внешних `<script src="http...">`, `eval`, `document.write`,
  `window.open` — они отбрасываются.
- Не удаляй пользовательские расширения без подтверждения.
- Для смены темы/дока используй `infinity-ui-customization`, а не
  расширение-однодневку.
