---
name: infinity-calendar
description: "Use for the InfinityOS Calendar: list events and tasks, create, update, complete or delete them."
version: 1.0.0
license: MIT
metadata:
  hermes:
    tags: [infinity, domicile, calendar, events, tasks, reminders]
    related_skills: [infinity-actions, infinity-api]
---
# Календарь InfinityOS

## Инструменты
- `calendar_list {"from","to","type","query"}` — события/задачи.
- `calendar_add {"title","date","time","duration","type","notes"}`.
- `calendar_update {"id", ...}` — частичное изменение.
- `calendar_toggle {"id","done"}` — задача выполнена/снова активна.
- `calendar_delete {"id"}`.

## Формат
- `date` — `YYYY-MM-DD`, `time` — `HH:MM`.
- `type`: `event`, `task`, `reminder`, `shopping`, `note`.
- `repeat`: `none`, `daily`, `weekly`, `monthly`, `yearly`.
- `duration` — минуты.

## Рабочий цикл
1. Перед созданием проверь `calendar_list` на дубликат в тот же день.
2. Создавай через `calendar_add`; верни дату, время и тип.
3. Для «что у меня завтра» вызывай `calendar_list` с `from` и `to`.
4. Завершение задачи — `calendar_toggle {"done":true}`, не удаление.

## Ограничения
- Локальный JSON, без сети и аккаунта. Не обещай синхронизацию с Google.
- Не удаляй события без подтверждения.
- Если пользователь не указал год, используй текущий (2026).
- Время без даты не создавай: сначала уточни дату.
