---
name: infinity-widgets
description: "Создание виджетов Infinity OS: схема, лимиты, проверка."
version: 1.0.0
author: Infinity OS
license: MIT
platforms: [linux]
metadata:
  hermes:
    tags: [infinity, widgets, desktop, config]
    category: infinity-os
    related_skills: [infinity-extensions]
---

# Infinity Widgets Skill

Виджет — плитка на полотне Infinity OS: системная (процессор, память, диск,
сеть, загрузка, медиа, заметки, AI) или пользовательская (карточка с текстом
и ссылкой). Скилл описывает схему, лимиты и проверку по реальному коду
`shell/widgets.py`.

## When to Use

- Нужно добавить на рабочий стол карточку со ссылкой, счётчиком или статусом.
- Нужно включить/выключить или переставить существующие плитки.
- Нужно понять, почему пользовательский виджет не появился или потерялся.

## Prerequisites

- Запущена оболочка (`infinity-shell`, API `127.0.0.1:8787`).
- Токен для мутаций: `X-Infinity-Token` + `Origin`, как у остальных `/api/*`.
- Инструменты: `terminal`, `read_file`.

## Where Widgets Live

Виджеты не имеют собственного каталога: всё хранится в общем конфиге
`~/.local/share/infinityos/config.json`, в секции `widgets`:

```json
{
  "widgets": {
    "enabled": true,
    "big": true,
    "floating": true,
    "items": ["cpu", "ram", "my-card"],
    "custom": [
      {"id": "my-card", "name": "Моя карточка", "icon": "layers",
       "text": "Текст", "link": "https://example.org", "accent": "#6366f1",
       "value": "42"}
    ],
    "positions": {"my-card": {"x": 40, "y": 120}},
    "sizes": {"my-card": {"w": 2, "h": 1}},
    "weather": {"city": "Москва", "lat": 55.7558, "lon": 37.6173, "units": "metric"}
  }
}
```

Пользовательский виджет — такой же элемент полотна, как системный: он обязан
быть в `items`, иначе не отрисуется.

## Schema

`POST /api/widgets/custom` (создать или обновить по `id`):

| Поле | Тип | Лимит | По умолчанию |
|---|---|---|---|
| `id` | string | — | `u<unix_ms>` |
| `name` | string | 60 символов | «Мой виджет» |
| `icon` | string | 40 символов | `layers` |
| `text` | string | 2000 символов | `""` |
| `link` | string | 800 символов | `""` |
| `accent` | string | 40 символов | `""` |
| `value` | string | 200 символов | `""` |

- `id` стабильный: по нему идёт обновление (совпадение заменяет запись).
- Новый виджет автоматически добавляется в `widgets.items`.
- `DELETE`-а нет: удаление — `POST /api/widgets/custom/delete {id}`,
  он убирает запись из `custom` и из `items`.

Подробно — `references/widget-schema.md`.

## Quick Reference (API)

| Метод и путь | Что делает |
|---|---|
| `GET /api/widgets` | сводка: состояние, каталог, метрики |
| `GET /api/widgets/state` | `enabled`, `big`, `floating`, `items`, `custom`, `positions`, `sizes`, `weather` |
| `POST /api/widgets` | патч состояния (`save_state`) |
| `POST /api/widgets/toggle` | переключить `enabled` |
| `POST /api/widgets/custom` | создать/обновить пользовательский виджет |
| `POST /api/widgets/custom/delete` | `{id}` |
| `GET /api/widgets/system` | живые метрики (cpu, ram, disk, network, load, uptime) |
| `GET /api/widgets/weather?refresh=1` | погода с кэшем |

## Procedure

1. Прочитать текущее состояние: `GET /api/widgets/state`.
2. Создать или обновить карточку: `POST /api/widgets/custom` с `{id, name,
   text, link, icon, accent, value}`. Использовать осмысленный `id`
   (`weather-home`, `backup-status`), а не `u<timestamp>`, если карточка
   должна обновляться.
3. Включить и разместить: `POST /api/widgets` с
   `{items: [...], positions: {...}, sizes: {...}}`. В `items` попадают только
   известные id (`cpu`, `ram`, `disk`, `network`, `load`, `media`, `notes`,
   `ai`) и id пользовательских виджетов; `big` в списке запрещён.
4. Проверить вид на рабочем столе и после перезапуска оболочки.
5. Удалить ненужное: `POST /api/widgets/custom/delete`.

## Pitfalls

- `items` фильтруется по фактически существующим id: опечатка в id = плитка
  молча исчезнет.
- `big` — составной режим, а не элемент списка; в `items` он отбрасывается.
- Сервер обрезает длину полей, но **не санитизирует** `text` и `link`.
  Не вставляйте HTML в `text`; `link` держите в виде `http(s)://…` или
  внутреннего маршрута — за это отвечает автор виджета.
- `positions`/`sizes` — свободные словари: оболочка сама решает, как их
  применять; не полагайтесь на конкретные единицы.
- Погода ходит в сеть с кэшем; при отсутствии сети отдаётся последний кэш.

## Verification

- `GET /api/widgets/state` содержит созданный `id` и в `custom`, и в `items`.
- Плитка видна на рабочем столе, тема не ломается.
- После `POST /api/widgets/toggle` плитки скрываются и возвращаются.
- После перезапуска `infinity-shell` карточка и её позиция на месте.
