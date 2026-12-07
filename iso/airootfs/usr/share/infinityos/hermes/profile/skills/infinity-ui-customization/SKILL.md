---
name: infinity-ui-customization
description: "Use when changing the Domicile shell: theme, accent, wallpaper, dock, panel, menu, windows, fonts, custom CSS/JS/HTML."
version: 2.0.0
license: MIT
metadata:
  hermes:
    tags: [infinity, domicile, ui, theme, appearance, css, customization]
    related_skills: [infinity-actions, infinity-extensions, infinity-api]
---
# Настройка оболочки Domicile

## Когда использовать
«Сделай тёмную тему», «поставь акцент #22d3ee», «уменьши док»,
«включи плавающие окна», «добавь свой CSS», «поменяй приветствие»,
«создай расширение». Видимое имя системы — **Infinity**, внутренние
пути остаются `infinityos`.

## Инструменты
- `ui_status` — текущие theme, accent, panel, menu, window, knowledge, mcp.
- `ui_apply` — применить патч. Это основной путь: он валидирует значения
  и сразу перерисовывает открытые окна.
- `ui_custom_get` / `ui_custom_set` — пользовательские файлы:
  `custom.css`, `custom.js`, `dock.html`, `menu.html`, `home.html`.
- `shell_reload` — перечитать конфиг, если менял файлы вручную.
- `extensions_list/create/set_enabled` — расширения (см. `infinity-extensions`).

Второй MCP-сервер `infinity-shell` даёт живые команды Domicile:
`shell_set` (произвольный патч Settings), `shell_theme`, `shell_accent`,
`shell_wallpaper`, `shell_tiling`, `shell_open` (`settings`/`system`),
`shell_notify`. Они применяются в следующем кадре без перезапуска.
Если оба пути доступны, предпочитай `ui_apply` для конфигурации и
`shell_*` для мгновенных визуальных переключений.

## Патч `ui_apply`
```json
{"patch": {
  "theme": "dark",
  "appearance": {"accent": "#22d3ee", "radius": 18, "glass": 80},
  "panel": {"height": 46, "mode": "dock", "position": "bottom", "icon_size": 52},
  "menu": {"columns": 4},
  "window": {"mode": "floating", "rounding": 16, "gaps_out": 12, "blur": true},
  "home": {"greeting": "Добрый вечер", "subtitle": "InfinityOS"}
}}
```
Поля можно передавать частично. Темы: `light, dark, sepia, warm, paper,
ocean, forest, midnight, rose`. `appearance.accent` — только `#rgb` или
`#rrggbb`; `radius` 0–32; `glass` 0–100.

Основные разделы: `appearance`, `display`, `home`, `panel`, `menu`,
`widgets`, `window`, `theme`. Не меняй через `ui_apply` разделы `ai`,
`tts`, `stt`, `knowledge`, `mcp` — для них есть отдельные инструменты.

## Свой CSS/JS/HTML
1. Прочитай текущий файл: `ui_custom_get {"file":"custom.css"}`.
2. Собери новый текст, не удаляя пользовательские правила без просьбы.
3. Запиши: `ui_custom_set {"file":"custom.css","content":"..."}`.
4. Оболочка перезагрузит файл автоматически; если нет — `shell_reload`.

CSS применяется ко всем окнам Domicile. Не вставляй внешние URL, `@import`
и скрипты из интернета: CSP их заблокирует. Для точечных изменений
используй переменные темы (`--accent`, `--surface`, `--text`, `--border`).

## Правила
- Сначала прочитай состояние, потом меняй: не угадывай текущую тему.
- Не трогай `~/.config/infinityos/shell.json` напрямую, если есть `ui_apply`.
- Не отключай анимации и не уменьшай элементы «на всякий случай»: это
  ухудшает доступность. Спроси, если пользователь не указал размер.
- После изменения проверь `ui_status` и опиши, что именно применилось.
