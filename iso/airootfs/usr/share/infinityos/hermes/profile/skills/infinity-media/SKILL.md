---
name: infinity-media
description: "Use for InfinityOS media: search the music library, inspect playlists, play a track and control the player."
version: 1.0.0
license: MIT
metadata:
  hermes:
    tags: [infinity, domicile, media, music, video, mpv, player]
    related_skills: [infinity-actions, infinity-books]
---
# Медиа в InfinityOS

## Инструменты
- `media_status` — текущий трек, позиция, громкость, состояние.
- `media_search {"query"}` — треки, видео и плейлисты.
- `media_playlists` — плейлисты.
- `media_play {"path"}` — включить файл по пути.
- `media_play_query {"query"}` — найти и включить первый трек.
- `media_control {"action":"play|pause|toggle|next|prev|seek|volume","value"}`.

## Рабочий цикл
1. `media_status` → не переключай трек, если пользователь этого не просил.
2. Поиск: `media_search`, покажи 3–5 вариантов с исполнителем и альбомом.
3. Включение: `media_play_query` или `media_play` с точным путём.
4. Громкость/пауза: `media_control`; `volume` — значение 0–100 или `null`
   для mute, `seek` — секунды.

## Ограничения
- MPV — общий плеер с другими модулями: не запускай второй экземпляр.
- Не удаляй файлы из медиатеки без подтверждения.
- `media_play` принимает только локальный файл; URL-потоки и торренты
  открывай через Torrent/Media UI.
- Плейлисты — локальный JSON; `media_playlists` не меняет очередь.
