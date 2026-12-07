---
name: infinity-zim
description: "Use for InfinityOS ZIM library: list archives, search inside Wikipedia/Wiktionary dumps, read articles and manage ZIM folders."
version: 1.0.0
license: MIT
metadata:
  hermes:
    tags: [infinity, domicile, zim, kiwix, wikipedia, offline, libzim]
    related_skills: [infinity-actions, infinity-knowledge, infinity-books]
---
# ZIM-библиотека InfinityOS

## Инструменты
- `zim_status` — число архивов, размер, состояние kiwix-сервера, папки.
- `zim_list {"query","limit"}` — архивы.
- `zim_search {"file","query","page","limit"}` — поиск внутри архива.
- `zim_entry {"file","path","chars":16000}` — статья по пути.
- `zim_add_folder {"path"}`, `zim_remove_folder {"path"}`, `zim_delete {"id"|"file"|"path"}`.

## Рабочий цикл
1. `zim_status` → выбери архив (`file` или `id`).
2. `zim_search` → покажи заголовки и пути.
3. `zim_entry` → прочитай статью; HTML не вставляй в ответ целиком,
   перескажи и оставь ссылку/путь.
4. Если нужен полнотекстовый контекст для Qdrant, используй
   `knowledge_index {"source":"zim","id":"<archive>"}` (долгая задача).

## Ограничения
- `zim_delete` удаляет файл с диска. Подтверди у пользователя.
- Большие архивы (Wikipedia) индексируются долго; предупреди.
- `zim_search` работает только при установленном `libzim`; если инструмент
  вернул ошибку, используй kiwix-сервер через UI.
- Не запускай kiwix-сервер вручную, если `zim_status.server.running` уже true.
