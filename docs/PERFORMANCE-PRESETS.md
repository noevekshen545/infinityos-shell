# Performance presets

Optimization Center → Profiles now has three explicit presets. They
change the shell look and the matching system knobs; they do not change the
theme colors, wallpaper, installed apps or user data.

| Preset | Shell | Power profile | sysctl | zram |
| --- | --- | --- | --- | --- |
| Слабый ПК / Low-end | no blur/animations, 2 workspaces, no dock equalizer | `power-saver` | `battery` | 50% of RAM, zstd, 2–16 GB |
| Средний ПК / Balanced | light blur, animations, 4 workspaces | `balanced` | `desktop` | 25% of RAM, zstd, 2–8 GB |
| Мощный ПК / High-end | full blur/effects, 6 workspaces | `performance` | `gaming` | 25% of RAM, zstd, 4–8 GB |

The system actions use the existing Optimization Center backend:

- `POST /api/optimizer/zram`
- `POST /api/optimizer/profile`
- `POST /api/optimizer/power`
- `POST /api/optimizer/service` for `ananicy-cpp` and `systemd-oomd`

If the backend or `sudo -n` is unavailable, the shell part is still applied
and the Settings card lists exactly which system actions were skipped.

The hardware check remains a one-time recommendation: a weak machine is
offered the low-end preset, a normal machine keeps its current look. The
presets can be changed at any time and apply immediately.

## GameMode

The Optimization Center uses **Feral Interactive GameMode** (the Arch
`gamemode` package): `gamemoded`, `gamemode` and `gamemoderun`.

- `shell/gamemode.py` detects the binaries and reports status.
- The Optimization Center card is a readiness/status card for Feral GameMode.
- IPlay/PortProton expose `PW_USE_GAMEMODE`, which launches a game through
  GameMode and lets it switch CPU governor, I/O priority and scheduler hints.
- `labs.gamemode` is a separate experimental flag and is off by default; the
  presence of the package does not make every application a GameMode client.

The presets do not start GameMode globally. They tune the desktop and the
system power/memory profile; GameMode remains a per-game launch option.
