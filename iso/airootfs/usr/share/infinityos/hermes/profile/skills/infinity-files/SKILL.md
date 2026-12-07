---
name: infinity-files
description: "Use for InfinityOS file operations: list, search, read/write text, create folders, rename, transfer, archive and extract."
version: 1.0.0
license: MIT
metadata:
  hermes:
    tags: [infinity, domicile, files, file-manager, archive]
    related_skills: [infinity-actions, infinity-api]
---
# Файлы в InfinityOS

## Инструменты
- `files_list {"path","hidden","sort","order","query"}`.
- `files_search {"root","query","content","limit"}`.
- `files_read {"path","chars"}` — только текстовые файлы.
- `files_write {"path","content"}`.
- `files_mkdir {"parent","name"}`.
- `files_rename {"path","name"}`.
- `files_delete {"paths"}` — в корзину.
- `files_transfer {"paths","dest","move","overwrite"}`.
- `files_archive {"paths","dest","name"}` / `files_extract {"path","dest"}`.

## Правила
- Работай только в домашнем каталоге и разрешённых местах. Системные
  каталоги (`/etc`, `/usr`, `/boot`) закрыты на запись.
- Перед `files_write` прочитай файл, если он существовал: не затирай
  пользовательские правки.
- `files_delete` перемещает в корзину, но не удаляет навсегда.
- Для больших копирований используй `files_transfer`, а не shell `cp`:
  он проверяет пути и не даёт вложить папку в себя.
- Архивы: `files_archive` создаёт ZIP; `files_extract` защищён от
  выхода за пределы каталога распаковки.

## Domicile file manager
UI поддерживает две панели, drag-and-drop, конфликты «заменить/пропустить/
переименовать», паузу и лимит скорости копирования. Если пользователь
спрашивает про эти функции — они в приложении «Файлы», не в MCP.
