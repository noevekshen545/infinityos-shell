# Idle memory audit (v39)

Audit: `tools/memory-audit.ps1`, ISO
`E:\infinityos-build\out-domicile-zen-v39\infinityos-zen-2026.11.24-x86_64.iso`,
VirtualBox 4 GB / 4 vCPU, no applications opened, no monitor window, no widgets.
Samples at 0/1/5/10/15 minutes after the desktop session appeared.

Transcript: `E:\infinityos-build\memory-audit-v39.txt`.

## Results

| sample | used | available | processes | threads | chrome RSS (top) |
| --- | ---: | ---: | ---: | ---: | ---: |
| T00 | 926 MB | 2.9 GB | 191 | 264 | 80 MB |
| T01 | 1.3 GB | 2.5 GB | 212 | 479 | 330 MB |
| T05 | 1.4 GB | 2.5 GB | 221 | 573 | 255 MB |
| T10 | 1.8 GB | 2.0 GB | 251 | 693 | 254 MB |
| T15 | 2.0 GB | 1.8 GB | 281 | 814 | 268 MB |

Stable or small:

- `qdrant`: 109 MB, flat for the whole run;
- `python3` shell backend: 96 MB, flat;
- `infinity-monitor`: 1–2 MB, flat;
- `domicile-compositor`: 101 → 112 MB.

Growing:

- the Chromium engine (`/usr/libexec/domicile/engine/chrome`) gained renderer,
  utility and GPU helper processes plus hundreds of threads;
- shared memory grew from 196 MB to 738 MB;
- `/proc` process count grew by 90 and threads by 550.

The shell had **no application windows and no monitor window**. The only
background work was its status/media polling:

- status every 10 s: `pactl` × 2, `nmcli`, battery files,
  `bluetoothctl`, `brightnessctl` — six `processes.run` calls;
- media every 3 s: `playerctl metadata` (and sometimes `position`).

That is roughly 840 engine process launches in 15 minutes. The growth is
consistent with a per-`processes.run` allocation/thread leak inside the
Domicile engine: about 1.3 MB and 0.6 thread per call. The monitor app made it
much worse: its 2-second refresh launched `cat` for seven `/proc` files, `ps`,
a sensors script and a GPU script (about 10 processes every 2 seconds).

## Fix

1. **The Rust monitor daemon now carries the panel state.** It samples
   audio, MPRIS media, NetworkManager connection name/SSID, battery,
   brightness and Bluetooth; it writes a small
   `infinity-panel.json` next to the existing full
   `infinity-monitor.json`, plus the complete process table.
2. **The shell reads the panel JSON through the files API.** Status and media
   polling no longer call `processes.run`; there is no engine process per
   poll. The old commands remain only as a fallback for an older daemon.
3. **Widgets read the same panel JSON.** Volume, network, media, battery and
   processes widgets no longer spawn `pactl`, `nmcli`, `playerctl` or `ps`
   on every refresh. User actions (volume buttons, play/pause) still use the
   normal commands.
4. **The monitor app uses the daemon process table and files reads.** It
   launches `ps` only when the daemon is unavailable or too old, and sensors
   / GPU scripts only on the Performance tab with their own 5–10 s cache.
5. **Closed apps are released.** Files, Store, Notepad, Notes, Monitor,
   Torrents, Security, Optimizer, Service, Vault, Snapshots, Web Apps, Tools
   and Translator now have `onClose` cleanup that stops timers and clears the
   shell's last reference to the detached app DOM.

Expected effect on a fresh v40 boot: the 10-second/3-second polling bursts are
replaced by small JSON reads; the panel state still updates every 10 s and
media every 3 s. The daemon's own sampler runs in a separate long-lived
process, so process creation no longer accumulates in the Chromium engine.
The monitor window still refreshes from the daemon without spawning `ps`
unless the daemon is missing.

The audit is repeatable:

```powershell
powershell -File tools/memory-audit.ps1 `
  -Iso E:\infinityos-build\out-domicile-zen-v40\infinityos-zen-2026.11.24-x86_64.iso `
  -OutFile E:\infinityos-build\memory-audit-v40.txt
```
