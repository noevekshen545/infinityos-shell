---
name: infinity-actions
description: "Use for any InfinityOS Domicile action: modules (Store, Snapshots, Docker, Media, Books, ZIM, Calendar, Knowledge), files, notes, apps, settings and UI changes."
version: 2.0.0
license: MIT
metadata:
  hermes:
    tags: [infinity, domicile, actions, modules, automation]
    related_skills: [infinity-store, infinity-snapshots, infinity-docker, infinity-media, infinity-books, infinity-zim, infinity-calendar, infinity-ui-customization, infinity-files, infinity-knowledge]
---
# Действия в InfinityOS / Domicile

## Когда использовать
Любой запрос вида «установи приложение», «сделай снимок», «запусти контейнер»,
«включи музыку», «найди книгу», «открой ZIM-статью», «добавь встречу»,
«поменяй тему», «поправь CSS оболочки», «скопируй файлы». Сначала пробуй
готовый MCP-инструмент, а не shell-команду.

## Главное правило
Domicile — единственная сессия. Старые адреса `:8281`, `/desktop`,
`E:\compilinfinity` и `infinity_api.py` **не используются**. Всё общение —
через MCP-инструменты (`mcp_servers.infinityos`) или локальный API оболочки
`http://127.0.0.1:8787`.

Изменяющие инструменты требуют `mcp.allow_write=true` (по умолчанию включено).
Если инструмент отвечает «изменяющие инструменты выключены», попроси
пользователя включить MCP-write в настройках, не обходи ограничение.

## Карта инструментов

| Задача | Инструменты |
|---|---|
| Оформление, темы, CSS | `ui_status`, `ui_apply`, `ui_custom_get`, `ui_custom_set`, `shell_reload` |
| Расширения и виджеты | `extensions_list`, `extensions_create`, `extensions_set_enabled`, `widgets_state`, `widgets_save` |
| Магазин | `store_status`, `store_catalog`, `store_search`, `store_install`, `store_remove`, `store_update`, `store_jobs`, `store_flatpak` |
| Снимки | `snapshots_status`, `snapshots_create`, `snapshots_restore`, `snapshots_delete`, `snapshots_log` |
| Docker/Podman | `docker_status`, `docker_containers`, `docker_images`, `docker_action`, `docker_logs`, `docker_start`, `docker_stop`, `docker_run` |
| Медиа | `media_status`, `media_search`, `media_playlists`, `media_play`, `media_play_query`, `media_control` |
| Книги | `books_list`, `books_open`, `books_progress` |
| ZIM | `zim_status`, `zim_list`, `zim_search`, `zim_entry`, `zim_add_folder`, `zim_remove_folder`, `zim_delete` |
| Календарь | `calendar_list`, `calendar_add`, `calendar_update`, `calendar_delete`, `calendar_toggle` |
| Заметки | `notes_list`, `notes_get`, `notes_create`, `notes_update`, `notes_delete` |
| Файлы | `files_list`, `files_search`, `files_read`, `files_write`, `files_mkdir`, `files_rename`, `files_delete`, `files_transfer`, `files_archive`, `files_extract` |
| База знаний | `knowledge_search`, `knowledge_status`, `knowledge_index`, `knowledge_clear` |
| Система | `apps_list`, `apps_launch`, `settings_get`, `settings_set`, `system_metrics`, `notify` |

## Рабочий цикл
1. Прочитай состояние (`*_status`, список, `settings_get`), не выдумывай его.
2. Если действие меняет данные — назови пользователю последствие и выполни.
3. Для фоновых задач (`store_install`, `snapshots_create`, `knowledge_index`)
   верни id/статус и проверь `*_jobs`/`job`, не утверждай «готово» сразу.
4. Проверь результат повторным чтением.
5. Кратко отчитайся: что сделано, где смотреть, что осталось.

## Модульные скиллы
Подробности и ограничения — в `infinity-store`, `infinity-snapshots`,
`infinity-docker`, `infinity-media`, `infinity-books`, `infinity-zim`,
`infinity-calendar`, `infinity-files`, `infinity-knowledge`,
`infinity-ui-customization`, `infinity-extensions`, `infinity-api`.

## Ошибки
- Не запускай `pacman -Syu`, `docker rm -f` по маске, `rm -rf` или
  `timeshift --restore` без явного подтверждения пользователя.
- Не используй `sudo`/`pkexec` в обход инструментов магазина и снимков.
- Не читай и не пересылай `~/.config/infinityos/shell.json` целиком:
  там могут быть API-ключи. `settings_get` уже маскирует их.
- Если MCP-инструмент вернул `error`, покажи ошибку и предложи следующий шаг,
  а не повторяй вызов с теми же аргументами.
