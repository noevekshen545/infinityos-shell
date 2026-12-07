---
name: infinity-api
description: "Use when calling the Domicile shell API directly at 127.0.0.1:8787 (HTTP fallback when an MCP tool is unavailable)."
version: 2.0.0
license: MIT
metadata:
  hermes:
    tags: [infinity, domicile, api, http, shell]
    related_skills: [infinity-actions, infinity-ui-customization, infinity-files]
---
# API оболочки Domicile

## Когда использовать
Когда нужного действия нет среди MCP-инструментов, или когда нужно
диагностировать саму оболочку. Для обычных задач сначала используй
`infinity-actions` и модульные скиллы.

## Адрес и авторизация
- API: `http://127.0.0.1:8787`
- Токен: `$XDG_RUNTIME_DIR/infinityos/api.token` (fallback `/run/user/$UID/infinityos/api.token`)
- Заголовки для POST: `X-Infinity-Token: <token>`, `Origin: http://127.0.0.1:8787`
- GET-запросы `/api/*` тоже требуют токен.

```bash
TOKEN=$(cat "${XDG_RUNTIME_DIR:-/run/user/$(id -u)}/infinityos/api.token")
curl -s http://127.0.0.1:8787/api/config \
  -H "X-Infinity-Token: $TOKEN"
curl -s -X POST http://127.0.0.1:8787/api/ui/apply \
  -H "X-Infinity-Token: $TOKEN" \
  -H 'Origin: http://127.0.0.1:8787' \
  -H 'Content-Type: application/json' \
  -d '{"patch":{"theme":"dark","appearance":{"accent":"#22d3ee"}}}'
```

## Основные маршруты
- Конфиг: `GET /api/config`, `POST /api/config` (объект-патч), `GET /api/config/defaults`.
- Оформление: `POST /api/ui/apply` `{"patch":{...}}`, `GET /api/custom`, `POST /api/custom/save`, `POST /api/custom/reload`, `POST /api/settings/reload`.
- Приложения: `GET /api/apps`, `POST /api/launch` `{"id":"..."}`.
- Магазин: `/api/store/summary|apps|updates|arch?q=|aur?q=|installed|jobs`, `POST /api/store/pkg/install|pkg/remove|flatpak/install|flatpak/remove|update`.
- Снимки: `GET /api/snapshots|status|log|job`, `POST /api/snapshots/create|restore|delete`.
- Docker: `GET /api/docker/status|containers|images`, `POST /api/docker/daemon/start|daemon/stop|container/action|container/run|image/remove`.
- Медиа: `GET /api/media/*`, `POST /api/media/play|toggle|next|seek|volume` (см. `infinity-media`).
- Книги: `GET /api/books`, `GET /api/books/open?id=`, `POST /api/books/progress|save-progress`.
- ZIM: `GET /api/zim/status|list|search|entry`, `POST /api/zim/folders/add|folders/remove|delete|start|stop`.
- Календарь: `GET /api/calendar/events|tasks|agenda`, `POST /api/calendar/events|tasks`, `PATCH/DELETE /api/calendar/events/<id>`.
- Файлы: `/api/files/list|search|read|write|mkdir|rename|transfer|delete|trash`.
- База знаний: `GET /api/qdrant/status|search?q=|embed-info|sources`, `POST /api/qdrant/index|clear|add|add-source|refresh`.
- Агент/Hermes: `GET /api/agent/status`, `POST /api/agent/server/start|stop`, `GET /api/agent/sessions`.

## Правила
- Не хардкоди порт 8281: в Domicile его нет.
- Не печатай токен в ответе и не клади его в файлы проекта.
- POST без `Origin` вернёт 403 — это защита от CSRF, а не поломка.
- Для тяжёлых операций проверяй `job`/`jobs`, не жди синхронного ответа.
- Если API вернул 401, перечитай токен; 423 — экран заблокирован.
