---
name: infinity-miniplayer
description: "Legacy name for InfinityOS media control. Use the infinity-media skill and media_* MCP tools; the old :8281 mini player no longer exists."
version: 2.0.0
license: MIT
metadata:
  hermes:
    tags: [infinity, domicile, media, legacy]
    related_skills: [infinity-media, infinity-actions]
---
# Infinity media (legacy alias)

The old Infinity Search mini player on `http://127.0.0.1:8281` and
`/desktop` is gone. Domicile uses the native media module.

Use:
- `media_status` — current track and player state;
- `media_search {"query"}` — find music/video;
- `media_play {"path"}` or `media_play_query {"query"}`;
- `media_control {"action":"pause|toggle|next|prev|seek|volume","value"}`;
- `media_playlists` — playlists.

Read the `infinity-media` skill for the full workflow. Do not call
`/api/player/*`, `/api/media/player-command` or `:8281` — those endpoints
do not exist in Domicile.
