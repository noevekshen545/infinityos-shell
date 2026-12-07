# Схема виджета

Источник истины — `shell/widgets.py`: `WIDGETS`, `_custom_list()`,
`save_custom()`, `delete_custom()`, `save_state()`, `state()`.

## Каталог системных виджетов

| id | Имя | Тип |
|---|---|---|
| `cpu` | Процессор | metric |
| `ram` | Память | metric |
| `disk` | Диск | metric |
| `network` | Сеть (LAN) | metric |
| `load` | Загрузка системы | metric |
| `media` | Медиа | media |
| `notes` | Заметки | notes |
| `ai` | AI и llama.cpp | ai |
| `big` | Большой (составной) | big — режим, не элемент `items` |

`WIDGET_IDS` собирается из этого списка; всё остальное в `items`
отбрасывается, если не совпадает с id пользовательского виджета.

## Пользовательский виджет

Создаётся и обновляется одним вызовом:

```
POST /api/widgets/custom
{
  "id": "backup-status",
  "name": "Резервная копия",
  "icon": "layers",
  "text": "Последняя: сегодня, 04:00",
  "link": "https://example.org/backups",
  "accent": "#6366f1",
  "value": "ok"
}
```

Ответ: `{"ok": true, "widget": {...}, "state": {...}}`.

Правила:

- нет `id` → `"u" + int(time.time()*1000)`;
- совпадение `id` заменяет запись (обновление), иначе добавляется новая;
- новый `id` сразу добавляется в `widgets.items` (в конец);
- длины обрезаются: `name` 60, `icon` 40, `text` 2000, `link` 800,
  `accent` 40, `value` 200;
- значения приводятся к строке.

## Состояние

`GET /api/widgets/state`:

```json
{
  "enabled": true,
  "big": true,
  "floating": true,
  "items": ["cpu", "ram", "backup-status"],
  "weather": {"city": "Москва", "lat": 55.7558, "lon": 37.6173, "units": "metric"},
  "positions": {},
  "sizes": {},
  "custom": [ ... ],
  "catalog": [ ... ]
}
```

`POST /api/widgets` (`save_state`) понимает только:

| Поле | Тип | Поведение |
|---|---|---|
| `enabled` | bool | общая видимость полотна |
| `big` | bool | составной режим |
| `floating` | bool | свободное размещение |
| `items` | list[str] | фильтруется по известным id, `big` отбрасывается |
| `weather` | dict | `city`, `units`, `lat`, `lon` (lat/lon — float) |
| `positions` | dict | сохраняется как есть |
| `sizes` | dict | сохраняется как есть |

Неизвестные ключи игнорируются; возвращается новое `state()`.
`POST /api/widgets/toggle` переключает только `enabled`.

## Удаление

```
POST /api/widgets/custom/delete  {"id": "backup-status"}
```

Удаляет запись из `widgets.custom` и её id из `widgets.items`.
`positions`/`sizes` остаются — мусор в них безвреден, но лучше чистить.

## Хранение

Всё лежит в `config.json` (`widgets`), запись идёт через `core.save_config`,
то есть атомарно и с общей блокировкой конфига. Отдельного файла состояния
у виджетов нет.

## Ограничения

- Сервер не проверяет `link` и не экранирует `text` — это ответственность
  автора виджета.
- Погодный виджет использует кэш; `GET /api/widgets/weather?refresh=1`
  заставляет обновить.
- Живые метрики (`/api/widgets/system`) читаются из `/proc`; на системах без
  `/proc` поля будут нулевыми, а не ошибкой.
