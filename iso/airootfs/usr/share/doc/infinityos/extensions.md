# Расширения, виджеты и MCP в InfinityOS

Документ для разработчиков: как подключиться к системе снаружи (MCP),
как устроены расширения и виджеты, какие права и журналы ведутся.

---

## 1. MCP-сервер

`infinity-mcp` — локальный stdio-сервер [Model Context Protocol](https://modelcontextprotocol.io).
Один JSON-объект на строку, ответы только в stdout, диагностика — в stderr.
Подходит для Hermes Agent, Claude Desktop и любого MCP-клиента.

### Подключение

```json
{
  "mcpServers": {
    "infinityos": {
      "command": "infinity-mcp",
      "args": []
    }
  }
}
```

Проверка вручную:

```bash
printf '%s\n' \
  '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}' \
  '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' \
  | infinity-mcp
```

### Права

Настройки лежат в `~/.config/infinityos/shell.json`, раздел `mcp`:

```json
{
  "mcp": {
    "enabled": true,
    "allow_write": false,
    "allowed_tools": [],
    "audit": true
  }
}
```

| Ключ | Смысл |
|------|-------|
| `enabled` | Полный выключатель MCP-сервера |
| `allow_write` | Разрешает инструменты, меняющие данные (по умолчанию **выключено**) |
| `allowed_tools` | Необязательный белый список; пустой — разрешены все |
| `audit` | Писать вызовы в `mcp-audit.log` |

Без `allow_write` доступны только чтение и диагностика. Ключи и токены в
`settings_get` маскируются (`***`); раздел `security` через MCP не меняется.

### Инструменты

| Имя | Доступ | Что делает |
|-----|--------|------------|
| `infinity_status` | чтение | Сводка: приложения, заметки, события, медиа, настройки MCP |
| `notes_list` | чтение | Заметки: папка, тег, поиск, сортировка |
| `notes_get` | чтение | Полная заметка по `id` |
| `notes_create` | запись | Создать заметку |
| `calendar_list` | чтение | События за диапазон `from`/`to` |
| `calendar_add` | запись | Добавить событие/задачу |
| `media_status` | чтение | Трек, позиция, громкость |
| `media_play` | запись | Воспроизвести файл |
| `media_control` | запись | play/pause/toggle/next/prev/seek/volume |
| `files_list` | чтение | Содержимое каталога |
| `files_search` | чтение | Поиск по имени или содержимому |
| `apps_list` | чтение | Приложения InfinityOS и `.desktop` |
| `apps_launch` | запись | Запустить приложение по `id` |
| `settings_get` | чтение | Настройки (секреты маскируются) |
| `settings_set` | запись | Изменить раздел настроек |
| `extensions_list` | чтение | Расширения и их состояние |
| `widgets_state` | чтение | Состояние виджетов |
| `system_metrics` | чтение | CPU, память, диск, сеть, uptime |
| `notify` | запись | Системное уведомление |

Ошибки инструмента возвращаются как MCP-контент с `isError: true`, а не
роняют сервер. Неизвестный метод — стандартная ошибка JSON-RPC `-32601`.

### Аудит

Каждый вызов пишется строкой в `mcp-audit.log` (рядом с `shell.json` в
`DATA_DIR`):

```
2026-11-07 21:14:02  ok    notes_list   {"query": "план"}  0.4 ms
2026-11-07 21:14:05  fail  media_play   {"path": "/etc/shadow"}  путь недоступен
```

Пути проверяются теми же правилами, что и файловый менеджер (`files._denied`,
`files._ok`): `/proc`, `/sys`, `/dev`, `/run/user`, `/run/infinityos` закрыты.

---

## 2. Расширения

Расширение — папка в `EXT_ROOT` с `extension.json`, UI (HTML/CSS/JS) и/или
Python-обработчиком. Ставится из ZIP через Центр управления → Расширения.

### Манифест

Обязательные поля: `id`, `name`, `version`, `api_version`, `entry`.

```json
{
  "id": "my.extension",
  "name": "Моё расширение",
  "version": "1.0.0",
  "api_version": 1,
  "description": "Короткое описание",
  "author": "you",
  "icon": "puzzle",
  "languages": ["html", "js", "python"],
  "permissions": ["storage", "notifications"],
  "entry": {"ui": "index.html", "python": "main.py"},
  "settings": [
    {"key": "limit", "label": "Лимит", "type": "number", "default": 10}
  ]
}
```

- `id` — `^[a-z0-9][a-z0-9._-]{1,63}$`, совпадает с именем папки;
- `version` — semver;
- `permissions` — подмножество: `storage`, `notifications`, `apps`,
  `settings`, `files`, `network`;
- `settings[].type` — `text`, `number`, `bool`, `select`, `color`, `password`.

Полная JSON-схема доступна в рантайме: `extensions.manifest_schema()`.

### JS API

| Вызов | Назначение |
|-------|------------|
| `infinity.ext` | `id`, `name`, `version` расширения |
| `infinity.storage.get/set/remove` | Личное JSON-хранилище |
| `infinity.config.get()/set(obj)` | Настройки расширения |
| `infinity.notify(title, body, level)` | Уведомление ОС |
| `infinity.openApp(id)` | Открыть приложение ОС |
| `infinity.openExtension(id)` | Открыть другое расширение |
| `infinity.settings.get()/patch(obj)` | Настройки InfinityOS |
| `infinity.theme()` | Тема и акцент |
| `infinity.ai(prompt)` | Запрос к локальному llama.cpp |
| `infinity.call(method, payload)` | Python-обработчик |
| `infinity.log(text)` | Журнал расширения |
| `infinity.openUrl(url)` | Ссылка в браузере |
| `infinity.emit(event, data)` | Событие для других частей расширения |

Из Python доступны `infinity_ext.notify/open_app/config/storage/ai`.

### Права и безопасность

- Запись файлов расширения разрешена только внутри его папки
  (`_safe_join`); выход за пределы блокируется.
- Статический скан исходников ищет `eval`/`exec` и опасные конструкции;
  установка с предупреждениями требует подтверждения пользователя.
- ZIP проверяется по подписи, если она есть; отозванные id/ключи блокируются.

---

## 3. Виджеты

Виджеты — карточки на рабочем столе. Системные: `clock`, `weather`, `cpu`,
`ram`, `disk`, `network`, `load`, `media`, `notes`, `ai`, `big`.
Состояние — в секции `widgets` конфига:

```json
{
  "widgets": {
    "items": ["clock", "weather", "cpu"],
    "weather": {"city": "Москва", "lat": 55.75, "lon": 37.62}
  }
}
```

Пользовательский виджет — HTML-фрагмент, который добавляется в
`widgets.custom`; он получает те же CSS-переменные (`--bg`, `--text`,
`--accent`), что и оболочка, и обновляется через `infinity.emit`.
Виджет не должен блокировать основной поток: тяжёлые данные — через
`infinity.call()` в Python и кэш в `storage`.

Проверка состояния:

```bash
python3 - <<'PY'
from shell import widgets
print(widgets.state())
print(widgets.metrics())
PY
```
