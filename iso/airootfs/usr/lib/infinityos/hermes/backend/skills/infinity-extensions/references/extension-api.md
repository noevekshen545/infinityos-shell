# API расширений

Все пути — от `http://127.0.0.1:8787`. Мутации (`POST`/`PUT`/`DELETE`)
требуют `X-Infinity-Token` и `Origin: http://127.0.0.1:8787`. Интерфейс
расширения получает токен автоматически через cookie, поэтому из браузера
достаточно `fetch`.

## Галерея и страницы

| Путь | Что |
|---|---|
| `GET /extensions` | галерея расширений (`apps/extensions.html`) |
| `GET /extensions/<id>/` | файлы расширения (статика, только чтение) |

`/extensions/<id>/index.html` подключается как обычная страница; мост
`window.infinity` появляется, если в HTML есть
`<script src="/assets/extension-api.js" data-ext="<id>"></script>`.

## Список и создание

```
GET  /api/extensions                  → {extensions: [...], stats, api, languages, permissions}
GET  /api/extensions/templates        → {templates: [{id, name, description, icon, languages, permissions}]}
GET  /api/extensions/api-docs         → {api, languages, permissions}
POST /api/extensions/create           → {ok, extension}
```

Тело `create`: `{name, id?, template?, languages?, description?, author?,
icon?, permissions?, version?, settings?}`. Обязательно только `name`.
`id` по умолчанию — транслит имени. Существующий `id` → `{ok: false,
error}`.

## Работа с расширением

```
GET  /api/extensions/<id>                    → карточка (404 если нет)
GET  /api/extensions/<id>/manifest           → {ok, extension, enabled}
GET  /api/extensions/<id>/icon               → SVG
GET  /api/extensions/<id>/files              → {ok, files: [...]}
GET  /api/extensions/<id>/files/read?path=…  → {ok, content}
POST /api/extensions/<id>/files/save         → {path, content} → {ok}
POST /api/extensions/<id>/files/mkdir        → {path}
POST /api/extensions/<id>/files/delete       → {path}
POST /api/extensions/<id>/enable | disable
POST /api/extensions/<id>/reload
GET  /api/extensions/<id>/validate           → {ok, errors, warnings}
POST /api/extensions/<id>/duplicate          → {name}
POST /api/extensions/<id>/delete
GET  /api/extensions/<id>/export             → zip (Content-Type: application/zip)
POST /api/extensions/install | upload        → zip в теле (или multipart, поле file)
```

`files/save` и `files/read` работают только внутри каталога расширения:
`_safe_join()` отбрасывает `..` и не выпускает за пределы `<id>/`.

## Хранилище и настройки

```
GET  /api/extensions/<id>/storage            → {ключ: значение, ...}
GET  /api/extensions/<id>/storage/<key>      → {value}
POST /api/extensions/<id>/storage            → {key, value}
POST /api/extensions/<id>/storage            → {clear: true}  (очистить)
GET  /api/extensions/<id>/config             → {ok, config}
POST /api/extensions/<id>/config             → патч настроек
```

Из JS это `window.infinity.storage.get/set/remove/clear` и
`window.infinity.config.get/set/patch`.

## Python-обработчик

```
POST /api/extensions/<id>/call   {method, payload}  → произвольный JSON
```

Сервер запускает `sys.executable -c <harness>` с `cwd=<каталог расширения>`,
таймаут 30 с. В stdin уходит:

```json
{"method": "...", "payload": {}, "hook": "handle", "extension": "<id>"}
```

Окружение:

```
INFINITY_EXT_ID, INFINITY_EXT_DIR, INFINITY_EXT_ENTRY,
INFINITY_EXT_DATA, INFINITY_API_URL, INFINITY_API_TOKEN,
PYTHONPATH = .sdk + каталог расширения
```

`main.py` должен определить `handle(req)` (или `on_message`). Возвращаемое
значение оборачивается в `{"ok": true, "result": ...}`; словарь уходит как
есть, исключение — `{"ok": false, "error": "<traceback>"}`. Результат
передаётся строкой-маркером `__INFINITY_RESULT__` во stdout; обычный
`print()` тоже попадёт в `extension.log`.

## SDK

`~/.local/share/infinityos/extensions/.sdk/infinity_ext.py` — тонкая обёртка
над HTTP API: `request()`, `storage_get/set/delete()`, `notify()`,
`open_app()`, `config`, `ai()`. Токен берётся из `INFINITY_API_TOKEN`,
поэтому из расширения не нужно читать файл токена вручную.

## Ошибки

Формат — `{"ok": false, "error": "текст"}`. Отдельные маршруты отвечают
`{"error": "not found"}` и HTTP 404 (карточка, манифест, экспорт). Для
неподдерживаемого действия — 404 без тела.
