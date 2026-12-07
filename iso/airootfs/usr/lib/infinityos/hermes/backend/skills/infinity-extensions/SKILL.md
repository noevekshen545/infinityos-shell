---
name: infinity-extensions
description: "Создание расширений Infinity OS: манифест, API, UI."
version: 1.0.0
author: Infinity OS
license: MIT
platforms: [linux]
metadata:
  hermes:
    tags: [infinity, extensions, ui, api]
    category: infinity-os
    related_skills: [infinity-widgets, infinity-api]
---

# Infinity Extensions Skill

Расширение — каталог с `extension.json` и файлами `html/css/js/python`, который
оболочка открывает как отдельное окно и может включать/выключать. Скилл учит
создавать такие расширения по реальному коду `shell/extensions.py`; он не
описывает сборку ISO и администрирование системы.

## When to Use

- Пользователь просит «сделай расширение», «мини-приложение», «панель в
  Infinity OS» — то есть новое окно без правки Python-кода оболочки.
- Нужно починить или проверить существующее расширение (манифест, вход,
  права, данные).
- Нужно добавить к существующему приложению кнопку/экран, который живёт
  отдельно и переживает обновления оболочки.

## Prerequisites

- Запущена оболочка `infinity-shell`; API на `http://127.0.0.1:8787`.
- Токен: `$XDG_RUNTIME_DIR/infinityos/api.token` (fallback — `%TEMP%/infinityos`).
  Мутации требуют `X-Infinity-Token` **и** `Origin: http://127.0.0.1:8787`.
- Инструменты: `terminal`, `read_file`, `patch`, `search_files`.
- Для проверки JS — `node --check` (если node есть в системе), для Python —
  `python -m py_compile`.

## Where Extensions Live

| Что | Путь |
|---|---|
| Код расширения | `~/.local/share/infinityos/extensions/<id>/` |
| Состояние (вкл/выкл) | `~/.local/share/infinityos/extensions_state.json` |
| Данные расширения | `~/.local/share/infinityos/extension-data/<id>/` |
| SDK для Python | `~/.local/share/infinityos/extensions/.sdk/infinity_ext.py` |
| Журнал | `extension-data/<id>/extension.log` |

Пути переопределяются `INFINITY_DATA_DIR` и `INFINITY_EXTENSIONS_DIR` — в
скилле везде подразумеваются значения по умолчанию.

## Manifest

`extension.json` (все поля необязательны, кроме `id` — он всегда равен имени
каталога):

```json
{
  "id": "my-extension",
  "name": "Моё расширение",
  "version": "1.0.0",
  "description": "",
  "author": "",
  "icon": "sparkles",
  "languages": ["html", "css", "js", "python"],
  "permissions": ["storage", "notifications"],
  "entry": {"ui": "index.html", "python": "main.py"},
  "settings": [],
  "created": 1730000000.0
}
```

- `id` — `^[a-z0-9][a-z0-9._-]{1,63}$`; транслит делает `_slug()`.
- `languages` — только `html`, `css`, `js`, `python`; остальное отбрасывается.
- `permissions` — только ключи `PERMISSIONS`: `storage`, `notifications`,
  `apps`, `settings`, `files`, `network`, `ai`. Неизвестные ключи молча
  отбрасываются при создании.
- `entry.ui` пустой, если нет `html`; `entry.python` пустой, если нет `python`.

Подробно — `references/extension-manifest.md`.

## Quick Reference (API)

| Метод и путь | Что делает |
|---|---|
| `GET /api/extensions/templates` | список шаблонов (`blank`, `panel`, `timer`, `notes`, `ai`) |
| `POST /api/extensions/create` | создать: `{name, template, languages, description, icon, permissions}` |
| `GET /api/extensions/<id>` | карточка расширения |
| `GET /api/extensions/<id>/manifest` | манифест + `enabled` |
| `GET /api/extensions/<id>/files` | список файлов |
| `GET /api/extensions/<id>/files/read?path=app.js` | прочитать файл |
| `POST /api/extensions/<id>/files/save` | `{path, content}` |
| `POST /api/extensions/<id>/files/mkdir` | `{path}` |
| `POST /api/extensions/<id>/files/delete` | `{path}` |
| `POST /api/extensions/<id>/enable` / `disable` | включить/выключить |
| `POST /api/extensions/<id>/reload` | перечитать манифест и файлы |
| `GET /api/extensions/<id>/validate` | ошибки и предупреждения |
| `POST /api/extensions/<id>/call` | `{method, payload}` → Python `handle(req)` |
| `GET/POST /api/extensions/<id>/storage` | личное JSON-хранилище |
| `GET/POST /api/extensions/<id>/config` | настройки расширения |
| `GET /api/extensions/<id>/logs?lines=200` | журнал |
| `GET /api/extensions/<id>/export` | zip-архив |
| `POST /api/extensions/install` | принять zip в теле запроса |
| `POST /api/extensions/<id>/delete` | удалить каталог |

Полный список с телами — `references/extension-api.md`.

## UI and Design

Обязательно подключайте системные стили — иначе расширение выпадает из темы:

```html
<link rel="stylesheet" href="/assets/fonts.css">
<link rel="stylesheet" href="/assets/theme.css">
<script src="/assets/extension-api.js" data-ext="my-extension"></script>
<script src="app.js"></script>
```

- Цвета только через переменные: `--bg`, `--bg2`, `--bg3`, `--border`,
  `--text`, `--text2`, `--accent`, `--link`, `--card`, `--radius`, `--shadow`.
  Не хардкодьте hex — тема меняется (midnight/light/sepia/warm и др.).
- Скругления: `--radius` (14px), `--radius-sm` (8px), `--radius-lg` (20px).
- Шрифты: `--font-sans` (Inter), `--font-mono` (JetBrains Mono).
- Иконки — из набора Font Awesome (`static/css/font-awesome.min.css`),
  не рисуйте свои SVG-иконки для стандартных действий.

`window.infinity` даёт `storage`, `config`, `call`, `notify`, `openApp`,
`openExtension`, `settings`, `theme`, `ai`, `log`, `request`.

## Procedure

1. `GET /api/extensions/templates` — выбрать шаблон; `blank` — полный каркас,
   `panel`/`timer`/`notes`/`ai` — готовые примеры.
2. `POST /api/extensions/create` с `{name, template, languages, description}`.
   Ответ содержит `extension.id`; каталог уже создан и включён.
3. Править файлы: `files/read` + `files/save` или напрямую инструментом
   `patch`. Не выходите за каталог расширения и `extension-data/<id>/`.
4. Проверить: `python -m py_compile main.py`, `node --check app.js`,
   `python -m json.tool extension.json`.
5. `POST /api/extensions/<id>/reload`, затем `GET .../validate` — устранить
   все `errors` (предупреждения допустимы).
6. Открыть окно и проверить сценарий; данные должны пережить перезапуск
   оболочки (они лежат в `extension-data/<id>/`).

## Pitfalls

- `id` берётся из имени, если не передан; повторное имя → ошибка «расширение
  с таким идентификатором уже существует».
- Лимиты: пакет ≤ 64 МБ, один файл ≤ 4 МБ (`MAX_PACK`, `MAX_FILE`).
- Python-обработчик запускается отдельным процессом с таймаутом 30 с и должен
  вернуть словарь; без `handle`/`on_message` вызов успешен, но бесполезен.
- Разрешения — декларация для интерфейса. Процесс Python не изолирован
  (работает с правами пользователя), поэтому `subprocess`, сеть и файлы
  используйте только если это действительно нужно расширению.
- `eval()` в `index.html`/`app.js` даёт предупреждение при проверке.
- HTML без `<script src="/assets/extension-api.js">` не получит
  `window.infinity` — проверка об этом предупредит.

## Verification

- `GET /api/extensions/<id>/validate` → `ok: true`, `errors: []`.
- Окно открывается, тема не ломается при переключении оформления.
- Выключение/включение расширения не теряет данные.
- После перезапуска `infinity-shell` состояние (`enabled`) и данные на месте.
