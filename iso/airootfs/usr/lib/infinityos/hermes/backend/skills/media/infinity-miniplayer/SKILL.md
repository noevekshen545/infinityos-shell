---
name: infinity-miniplayer
description: "Open and control the Infinity Search mini player on the desktop (open a track, pause, next, close) through the local HTTP API."
version: 1.0.0
author: Hermes Agent
license: MIT
platforms: [windows]
prerequisites:
  commands: [curl]
metadata:
  hermes:
    tags: [Media, Music, Player, Infinity Search, API]
---

# Infinity Mini Player (local app API)

The mini player lives on the Infinity Search desktop (`/desktop`). It is
driven from the page itself, so an outside process cannot toggle it by poking
at storage. Instead, send a command to the app's HTTP API: the page receives it
over an event stream, performs it, and confirms it.

Base URL: `http://127.0.0.1:8281` (the desktop app must be running).

## When to use

Use this when the user asks to start music in the mini player, put a specific
track or album on, pause/resume, skip, or close the player.

Do **not** use it to search the library — that is a read-only `GET` on
`/api/media/music-index`.

## Read the contract first

```bash
curl -s http://127.0.0.1:8281/api/player/mini | jq
```

The response lists the actions, accepted fields and examples. Reading it is
cheap and avoids guessing field names.

## Actions

`GET` and `POST` share the same path; commands are `POST`.

| action | what happens |
|--------|--------------|
| `open` | shows the mini player (bottom right) and starts a track |
| `play` | plays the current track |
| `pause` | pauses playback |
| `toggle` | play/pause switch |
| `next` / `prev` | next / previous track in the queue |
| `close` | hides the panel and stops its audio |

## Opening a track

Pick one of the ways to name the track:

```bash
# by full-text query: title, artist or album (first match wins)
curl -s -X POST http://127.0.0.1:8281/api/player/mini \
  -H 'Content-Type: application/json' \
  -d '{"action":"open","query":"lofi"}'

# by catalog id (ids come from /api/media/music-index)
curl -s -X POST http://127.0.0.1:8281/api/player/mini \
  -H 'Content-Type: application/json' \
  -d '{"action":"open","track_id":"42"}'

# by exact file path
curl -s -X POST http://127.0.0.1:8281/api/player/mini \
  -H 'Content-Type: application/json' \
  -d '{"action":"open","filepath":"E:/Music/song.mp3"}'

# a stream/URL that is not in the catalog (radio, torrent)
curl -s -X POST http://127.0.0.1:8281/api/player/mini \
  -H 'Content-Type: application/json' \
  -d '{"action":"open","src":"https://example.com/stream.mp3","title":"Radio"}'
```

With no track selector at all, `open` plays the last listened track:

```bash
curl -s -X POST http://127.0.0.1:8281/api/player/mini \
  -H 'Content-Type: application/json' -d '{"action":"open"}'
```

Optional fields on `open`: `title`, `artist`, `album`, `duration`,
`cover_url`, `current_time` (seconds), `volume` (0–1), `queue` (list of
tracks), `queue_index`.

## Controls

```bash
curl -s -X POST http://127.0.0.1:8281/api/player/mini \
  -H 'Content-Type: application/json' -d '{"action":"pause"}'
```

Same shape for `play`, `toggle`, `next`, `prev`, `close`.

## Reading the response

```json
{"ok": true, "id": "pcmd_ab12cd34ef56", "revision": 3, "action": "open",
 "profile": "default", "delivered": 1, "track": {"track_id": "42", "title": "..."}}
```

- `delivered > 0` — the desktop window is listening and will apply the command.
- `delivered = 0` with a `hint` — no window is listening. Tell the user to
  open Infinity Search (`/desktop`) and resend; the command waits 90 seconds
  and is replayed when the page connects.
- `404` — the track was not found. Retry with a different `query`, or list the
  catalog: `curl -s 'http://127.0.0.1:8281/api/media/music-index?limit=20' | jq`.
- `400` — unknown action; the response lists the valid ones.

## Checking what happened

```bash
curl -s http://127.0.0.1:8281/api/player/status | jq
```

Shows the current revision, how many pages are listening, the last commands
and their acknowledgements (`ok`, `error`, age in seconds). Use it when a
command was delivered but the user says nothing played.

## Notes

- The API is loopback-only and needs no token; it targets the active profile
  of the app. Never expose it beyond `127.0.0.1`.
- An `open` while the panel is already visible switches that panel to the new
  track instead of opening a second one.
- Commands are not written to disk: an app opened later will not start playing
  because of an old command.
