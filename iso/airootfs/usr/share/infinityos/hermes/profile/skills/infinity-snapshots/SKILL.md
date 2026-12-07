---
name: infinity-snapshots
description: "Use for InfinityOS system snapshots: list, create, verify, restore and delete Timeshift or local configuration archives."
version: 1.0.0
license: MIT
metadata:
  hermes:
    tags: [infinity, domicile, snapshots, timeshift, backup, restore]
    related_skills: [infinity-actions, infinity-api]
---
# Снимки системы Infinity

## Инструменты
- `snapshots_status` — backend, список, источники и текущая задача.
- `snapshots_create {"comment","backend":"timeshift|local|"}` — создать.
- `snapshots_restore {"id","dry_run":false}` — восстановить.
- `snapshots_delete {"id"}` — удалить.
- `snapshots_log {"limit"}` — журнал.

## Два backend
- **Timeshift** — полный системный снимок, если `timeshift` установлен.
  Создание и восстановление идут через `timeshift --scripted`, это долго.
- **local** — архив каталогов конфигурации InfinityOS (`~/.config/infinityos`,
  gtk, старые конфиги), если Timeshift нет или явно выбран `local`.

`snapshots_status` показывает `backend` и `sources`; не обещай «полный
системный бэкап», если backend `local`.

## Рабочий цикл
1. `snapshots_status` → покажи backend и последние снимки.
2. `snapshots_create` → получи `job`, следи за `snapshots_status.job`
   (`active`, `phase`, `percent`).
3. Для локального снимка перед восстановлением полезен
   `snapshots_restore {"id":...,"dry_run":true}` — он проверяет архив.
4. Восстановление меняет файлы конфигурации. Подтверди у пользователя,
   назови снимок и дату.
5. После restore предложи перезапустить оболочку (`shell_reload`) или
   перелогиниться.

## Ограничения
- Не удаляй Timeshift-снимки, которые созданы не InfinityOS, без
  подтверждения.
- Не запускай `timeshift --restore` через terminal: используй инструмент.
- Локальный архив не содержит документы пользователя, только конфигурацию.
- Во время активной задачи (`active:true`) не создавай второй снимок.
