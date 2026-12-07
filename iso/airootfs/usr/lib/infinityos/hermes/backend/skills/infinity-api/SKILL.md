---
name: infinity-api
description: "Use when calling the Infinity app API at localhost:8281."
version: 1.0.0
license: MIT
metadata:
  hermes:
    tags: [infinity, api, notes, search, integration]
    related_skills: [hermes-agent, obsidian]
---
# Infinity Search API (клиент infinity_api.py)

## When to Use
Запрос затрагивает данные приложения Infinity: заметки, книги fb2, поиск по базе,
RAG-вопросы, статус системы/движка — или нужно обратиться к самому агенту программно.
Клиент и сервер описаны ниже; порт и эндпоинты проверены в живую.

Клиент: `E:\compilinfinity\dist\InfinitySearch\agent\infinity_api.py` (stdlib-only Python, печатает JSON).
Сервер Infinity: `http://localhost:8281` (НЕ 8181 — в файле была ошибка, исправлена; порт
настраивается через env `INFINITY_API_BASE`). Проверять живость: `python infinity_api.py health`.

## Профиль приложения

В системном сообщении каждого хода приходит строка
`[infinity-profile: <id> <token>]`.
`<token>` — подписанный токен профиля приложения (24 ч), от имени которого
нужно работать. Передавай его в каждом вызове:

- CLI: `python infinity_api.py --token <token> notes-list` (флаг до подкоманды);
- «сырой» запрос: заголовок `X-Infinity-Profile-Token: <token>`;
- программно: `ia.call(..., token="<token>")` или `INFINITY_PROFILE_TOKEN` в env.

Без токена сервер считает вызывающим общедоступный профиль. Чужой профиль
(параметр `profile`) доступен только администратору — иначе 403.

## Возможности (проверены в живую)

- Центр действий: `GET /api/actions` (каталог), `POST /api/actions/run`
  (`{"action":"<id>","params":{...},"profile":"<id>"}`) — календарь, задачи,
  заметки, книги, приложения, профили, мини-плеер. Профиль берётся из
  токена; `profile` нужен только для явно названного чужого (админ).
  Подробности — скилл `infinity-actions`; в CLI это `actions` и `action <id> '<json>'`.
- notes: list/search/get/save/delete/folders/tags — заметки с папками и тегами (POST /api/notes/save, body title/content/folder/tags).
- books: список fb2-книг, books-search, books-read `f=<rel_path>` `--ch N` (по главам).
- search (`q`+`p`), search-vector (`/api/search-all/semantic` POST), search-all (кириллицу в URL кодировать: `curl --get --data-urlencode`, иначе «Invalid HTTP request received»).  
- ask / ask-database: RAG-ответы поверх индекса; `ask-models` — список моделей движка.
- stats: возвращает HTML-страницу, НЕ JSON — для статистики брать `/api/health` (статус движка, индексации, TTS/STT).
- photos, profiles (профили доступа с ролями).
- media: индексные read-only эндпоинты `/api/media/*` (music-index, search, tracks-by-artist/album, lyrics, favorites, recommendations, play-log, stream). Запуск и управление мини-плеером рабочего стола — `POST /api/player/mini` (скилл `infinity-miniplayer`); старый `POST /api/media/player-command` только воспроизводит трек без панели.
- `raw <METHOD> <path> [json]` — любой эндпоинт сервера.
- Программно: `import infinity_api as ia; ia.call("GET","/api/notes/list",params={...})` — на Windows native-пути передавать как `E:/...` forward-slash.

## Архитектура интеграции Hermes (hermes_module)

```
Браузер → main.py (bridge.py, /agentai) → Hermes web UI :9120 → gateway :8642
Hermes → движок системы /openai/v1 (модель local-model, llama.cpp :8080)
```
- `/api/agent/*` — legacy, удалён. Актуальный агент = Infinity Agent: `/agentai` (JSON: `/agentai/api/status`, `/agentai/api/sessions`). Это и есть данный агент — его сессии видны в /agentai/api/sessions.
- Gateway :8642 — OpenAI-совместимый, требует `API_SERVER_KEY` (401 без ключа). Любой компонент Infinity может программно обращаться к агенту через него.
- Голос: `/agentai/api/voice/{tts,stt}` — мост к speech_engine системы (piper + whisper).
- Конфиг: `app/hermes_module/integration/config.py`, флаги `hermes.*` в config.json системы; управление: `agent_ctl.py start|stop|restart|status|logs`, `run_agent.sh`.
- Движок системы наружу: `http://localhost:8281/openai/v1` (модель `local-model`) — агент уже ходит туда за голосом.
- `integration/personas.py` — персоны агента в UI системы.

## Плагины UI

Папка `app/hermes_module/plugins/*.js` (один файл — один плагин, шапка `// @name/@desc/...`). API: api.on(send|reply|ready|session|dispose), registerCommand, toast, storeGet/Set, setInterval, reload. Проверка синтаксиса: `node --check`.

## Pitfalls
- Верить порту 8281 (проверено curl), а не числам в докстринге клиента (несостыковки в докстринге/описании argparse исправлены, но при сомнении сверяйся с живым сервером).
- Запуск музыки из агента: `POST /api/player/mini {"action":"open","query":"..."}` — страница /desktop получает команду по SSE, показывает мини-плеер и подтверждает выполнение. Работает, только когда окно приложения открыто; при `delivered:0` команда ждёт 90 с. Подробности — скилл `infinity-miniplayer`. `references/media-playback.md` остаётся описанием внутреннего протокола трёх плееров.
- `/hermes` больше не смонтирован — только `/agentai`.
- В /api/health счётчики notes/books могут быть 0 при vector_documents>0 — BM25 (Tantivy) и векторы (Qdrant) живут раздельно.
