# Манифест расширения

Источник истины — `shell/extensions.py`: `_defaults()`, `_manifest()`,
`create_extension()`, `validate_extension()`.

## Расположение

```
~/.local/share/infinityos/extensions/<id>/extension.json
~/.local/share/infinityos/extensions/<id>/index.html
~/.local/share/infinityos/extensions/<id>/style.css
~/.local/share/infinityos/extensions/<id>/app.js
~/.local/share/infinityos/extensions/<id>/main.py
~/.local/share/infinityos/extensions/<id>/README.md
```

`<id>` обязан совпадать с именем каталога: `_manifest()` принудительно
записывает `manifest["id"] = <имя каталога>`, даже если в файле другое
значение.

## Поля

| Поле | Тип | По умолчанию | Примечание |
|---|---|---|---|
| `id` | string | имя каталога | `^[a-z0-9][a-z0-9._-]{1,63}$` |
| `name` | string | `id` | отображаемое имя |
| `version` | string | `"1.0.0"` | свободный формат |
| `description` | string | `""` | одна строка |
| `author` | string | `""` | |
| `icon` | string | `"sparkles"` | имя иконки, не путь |
| `languages` | list | `["html"]` | только `html`, `css`, `js`, `python` |
| `permissions` | list | `["storage","notifications"]` | только ключи ниже |
| `entry.ui` | string | `"index.html"` при наличии html | относительный путь внутри каталога |
| `entry.python` | string | `"main.py"` при наличии python | относительный путь |
| `settings` | list | `[]` | схема настроек для UI |
| `created` | float | `time.time()` | unix-время создания |

## Разрешения

```
storage        личное JSON-хранилище расширения
notifications  показ уведомлений ОС
apps           запуск приложений и окон
settings       чтение и запись настроек ОС
files          доступ к файлам пользователя
network        сетевые запросы
ai             обращения к локальному AI
```

Неизвестные ключи отбрасываются при создании (`create_extension`) и при
сохранении манифеста (`update_manifest` не проверяет список — проверяйте
сами). Разрешения — декларация: сервер не ограничивает Python-процесс.

## Шаблоны

`GET /api/extensions/templates` отдаёт:

| id | Что создаёт | Языки |
|---|---|---|
| `blank` | полный каркас + демо-вызовы API | html, css, js, python |
| `panel` | карточки со статусами и кнопками | html, css, js |
| `timer` | обратный отсчёт с уведомлением | html, js |
| `notes` | список задач с локальным хранилищем | html, css, js |
| `ai` | запросы к локальному llama.cpp | html, css, js |

Шаблон задаёт иконку и набор разрешений, если они не переданы явно.

## Состояние и данные

- `extensions_state.json`: `{ "<id>": {"enabled": true, "installed_at": ..., "calls": N, "errors": N, "last_run": ...} }`
- `extension-data/<id>/storage.json` — личное хранилище (`storage.get/set`).
- `extension-data/<id>/config.json` — настройки расширения (`config.get/set`).
- `extension-data/<id>/extension.log` — журнал (последние 200 строк по умолчанию).

## Проверка манифеста

`validate_extension()` возвращает:

- `errors`: нет файла `entry.ui`, нет файла `entry.python`.
- `warnings`: не указан ни интерфейс, ни Python; в Python нет `handle`;
  `index.html` не подключает `/assets/extension-api.js`; используется `eval()`.

Манифест с ошибками всё равно можно открыть — но вход не загрузится.
