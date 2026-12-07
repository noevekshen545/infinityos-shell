---
name: infinity-books
description: "Use for the InfinityOS Books module: list the library, open EPUB/FB2/PDF/comic books and save reading progress."
version: 1.0.0
license: MIT
metadata:
  hermes:
    tags: [infinity, domicile, books, epub, fb2, pdf, library]
    related_skills: [infinity-actions, infinity-knowledge]
---
# Книги в InfinityOS

## Инструменты
- `books_list {"query","limit"}` — книги с id, автором, форматом, прогрессом.
- `books_open {"id","chapters":8,"chars":6000}` — книга и текст глав.
- `books_progress {"id","position","percent"}` — сохранить позицию.

## Рабочий цикл
1. `books_list` → найди книгу по названию/автору.
2. `books_open` → прочитай метаданные и нужные главы.
3. Если пользователь просит продолжить чтение, используй `progress.position`
   и `progress.percent` из `books_list`.
4. Для конспекта/поиска по книге передай текст в `knowledge_index` нельзя
   напрямую; используй `books_open` + `knowledge_search` по заметкам.

## Форматы
EPUB, FB2, MOBI/AZW3 (нужен Calibre `ebook-convert`), PDF (нужен poppler),
CBZ/CBR (страницы), аудиокниги M4B/MP3/FLAC/OGG.

## Ограничения
- Библиотека сканируется из папок книг; не перемещай файлы во время чтения.
- `books_open` возвращает текст главы, а не файл целиком.
- Не обещай текст PDF, если он состоит из сканов и `error` сообщает об этом.
- Прогресс — локальный JSON; не синхронизируй его в облако без запроса.
