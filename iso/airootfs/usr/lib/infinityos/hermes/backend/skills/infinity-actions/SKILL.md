---
name: infinity-actions
description: "Run Infinity actions (calendar, tasks, notes) via API."
version: 1.0.0
license: MIT
metadata:
  hermes:
    tags: [infinity, actions, calendar, tasks, notes, automation]
    related_skills: [infinity-api, infinity-miniplayer, note-taking]
---
# Центр действий Infinity

## When to Use
Пользователь просит что-то сделать в приложении: создать событие или задание,
посмотреть календарь, найти/сохранить заметку, найти книгу, посмотреть
приложения или профили, включить музыку. Не ищи отдельные модули и не
угадывай эндпоинты — у сервера есть один каталог действий.

Сервер: `http://localhost:8281`. Клиент:
`E:\compilinfinity\dist\InfinitySearch\agent\infinity_api.py`.

## Как работать

1. Каталог: `GET /api/actions` (или `python infinity_api.py actions`).
   Возвращает `actions[]` с `id`, `title`, `description`, `params`
   (тип, обязательность, choices) и `examples`.
2. Полная инструкция текстом: `GET /api/actions/docs`
   (`python infinity_api.py action-docs`).
3. Запуск: `POST /api/actions/run`
   тело `{"action":"<id>","params":{...},"profile":"<id>"}`.
   CLI: `python infinity_api.py --token <token> action calendar.event.create "{\"title\":\"...\",\"date\":\"2026-10-27\",\"time\":\"11:00\"}"`.
4. Ответ: `{ok, action, profile, result}`. Ошибка: `{ok:false, error, ...}`;
   при неизвестных параметрах сервер перечисляет `allowed` и `examples`.

## Профиль приложения (обязательно)

Пользователь работает в профиле приложения. В системном сообщении каждого
хода приходит строка

    [infinity-profile: <id> <token>]

`<token>` — подписанный токен этого профиля (действует 24 часа). Передавай
его в КАЖДОМ вызове API: глобальным флагом CLI `--token <token>` (до
подкоманды) или заголовком `X-Infinity-Profile-Token: <token>` у «сырого»
запроса. Без токена сервер считает вызывающим общедоступный профиль, и
пользователь увидит чужие данные.

`profile` в теле действия нужен, только если пользователь явно назвал другой
профиль. Свой профиль подставлять не обязательно — он берётся из токена;
чужой без прав администратора вернёт 403.

## Действия

- calendar: `calendar.events.list`, `calendar.event.get`, `calendar.event.create`,
  `calendar.event.update`, `calendar.event.delete`, `calendar.agenda`.
  `type`: tasks|reminders|shopping|notes, `repeat`: none|daily|weekly|monthly|yearly.
- tasks: `task.create`, `task.list` (status pending|done|all), `task.done`
  (`done` без значения переключает).
- notes: `note.create`, `note.search`. Заметки лежат в общей папке заметок
  (NOTES_DIR), а не в данных профиля — профиль на них не влияет.
- books: `book.search`, `book.list`.
- apps: `app.list` (скрытые «только админ» не попадают), `profile.list`,
  `profile.current`.
- media: `player.mini` — открыть мини-плеер и включить музыку.

## Pitfalls

- Сначала посмотри каталог: набор действий расширяется, `id` стабильнее
  описаний в этом файле. Схема одного действия — `GET /api/actions/{id}`.
- Даты `YYYY-MM-DD`, время `HH:MM`; без `time` событие на весь день.
- `player.mini` выполняет команду, только когда открыто окно /desktop;
  `delivered:0` значит, что команду ждут до 90 с (см. `infinity-miniplayer`).
- Календарь и задачи хранятся по профилям, поэтому `profile` реально меняет
  результат; для заметок и книг он только фиксируется в ответе.
- Музыку и заметки можно делать и «сырыми» эндпоинтами, но центр действий
  проверяет параметры и возвращает понятную ошибку вместо 422.
