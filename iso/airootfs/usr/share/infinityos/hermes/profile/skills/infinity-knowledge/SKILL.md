---
name: infinity-knowledge
description: "Use for the InfinityOS local knowledge base (Qdrant + llama.cpp embeddings): status, semantic search, indexing notes/books/ZIM/settings and clearing collections."
version: 1.0.0
license: MIT
metadata:
  hermes:
    tags: [infinity, domicile, qdrant, knowledge, rag, embeddings, search]
    related_skills: [infinity-actions, infinity-zim, infinity-books, infinity-api]
---
# База знаний InfinityOS (Qdrant)

## Инструменты
- `knowledge_status` — доступность Qdrant, коллекции, модель эмбеддингов,
  состояние источников.
- `knowledge_search {"query","limit":6}` — семантический поиск; возвращает
  `context` и `hits` с title/source/score.
- `knowledge_index {"source":"all|notes|books|zim|settings","mode":"partial|full","id":""}` — индексация.
- `knowledge_clear {"scope"}` — очистить коллекцию.

## Устройство
Qdrant слушает `127.0.0.1:6333`. Эмбеддинги считает отдельный
`llama-server --embeddings` (порт 8093) моделью
`multilingual-e5-small-q8_0.gguf`. Если Qdrant недоступен, поиск
возвращает пусто — это не ошибка чата.

## Рабочий цикл
1. `knowledge_status`: если `available:false`, предложи запустить Qdrant
   и модель эмбеддингов в настройках, не индексируй вслепую.
2. `knowledge_search` → используй `context` в ответе и ссылайся на хиты.
3. Индексация больших источников — долгая; после запуска проверяй статус,
   не блокируй чат.
4. `knowledge_clear` — только по явной просьбе: это удаляет индекс, но не
   исходные заметки/книги/ZIM.

## Ограничения
- Не выдумывай факты, если `knowledge_search` ничего не нашёл.
- Не отправляй в Qdrant пароли, токены и содержимое `shell.json`.
- `sources` в настройках ограничивают, что вообще попадает в индекс;
  не обходи этот фильтр.
