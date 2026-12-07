# Domicile memory audit — v45 (2026-11-25)

This is the follow-up to `MEMORY-AUDIT.md` (v39, 4 GB VirtualBox).  It covers
the user report of **~2.1 GB with only the football app open** and the target
of **~1 GB idle** on the 8 GB Hyper-V build.

## Verdict

**There is no idle leak in v45.**  The 1.6 GB cold baseline is the normal
8 GB Hyper-V working set of the Chromium/CEF shell; 2.1 GB with a video app is
baseline + app.  **1 GB is not achievable with the current architecture.**
The realistic floor is ~1.3 GB, and 1.45–1.70 GB is the healthy 8 GB range.

The v39 leak was real: `Shmem` grew 66 MB → 738 MB and `used` 1.3 GB → 2.0 GB
in 14 minutes while live process RSS stayed flat.  Commit `e4298134` moved
status/media polling to the Rust daemon and fixed it.  v39 → v45 added no new
service: Qdrant moved from boot-enabled to lazy (**−107 MB**), packages went
1249 → 1248, Domicile/CEF versions are unchanged.

## Why 1.2 GB became 1.6 GB

1.2 GB was the **4 GB** v39 baseline (T01 1.3 GB minus Qdrant ≈ 1.2 GB).
The current VM is **8 GB** Hyper-V:

| contributor | effect |
|---|---:|
| `vmemmap` (64 B per 4 KiB page) | +64 MB |
| slab/cache, page tables, larger V8/Blink/CEF heaps | +100–250 MB |
| lazy Qdrant no longer at boot | −107 MB |
| shell/monitor/backend changes | +30–70 MB |
| OnDeviceModelService starts 3–5 min after login | +30–50 MB unique (120 MB RSS) |

Expected 8 GB baseline: **1.45–1.70 GB**.  Measured 1.6 GB.  A cold-start A/B
matrix (v39/v45 × 4/8 GB) is in the full audit transcript if a regression is
ever suspected.

## What is normal and what is a leak

Normal on 8 GB, monitor closed, no apps:

- `used` 1.45–1.70 GB, change < 100 MB from T+2 to T+30.
- `Shmem` 150–250 MB, change < 50 MB.
- 210–240 processes, 450–600 threads.
- CEF: 1 browser, 3 zygotes, 1 GPU, 1–2 brokers, network, storage,
  3 renderers, 2 crashpad; OnDeviceModel may add 2 processes once.
- `Cached`/`SReclaimable` may be several GB; do not count it as used.

Leak signature:

- `used` > 1.75–1.8 GB and rising > 20–30 MB/min.
- `Shmem` > 300 MB and rising > 20 MB/min.
- Processes +5/min or threads +10/min with no apps opened.
- Engine children `pactl`/`nmcli`/`playerctl`/`ps` every few seconds:
  this is the pre-`e4298134` fallback and the v39 leak is back.

## Build-side checks that matter

The v45 Rust daemon is the new one: 652,072 bytes and contains
`infinity-panel`, `network_ssid`, and `ppid`.  The audit found that fast ISO
build paths (`SKIP_RUST_MONITOR=1`, `build-zen-on-d.ps1`) can copy a stale
daemon, and the old verifier only checked that a file named
`infinity-monitor` existed.

Changes in this build:

- `build/verify-domicile-iso.ps1` now checks the **installed daemon binary**
  for `infinity-panel` and `network_ssid`, not only `shell.js`.
- The NVIDIA Zen module check now matches any `zen1-*` localversion.  The old
  check looked for `zen1-1`; the current kernel is `zen1-2`/`zen1-4`, so it
  could not detect a missing Zen build.
- `iso/airootfs/usr/local/bin/infinityos-autostart` skips the legacy
  GTK/WebKit `infinity-shell` when `INFINITY_SHELL=domicile`.  That shell
  started before the compositor socket existed, failed, and could leave a
  second UI stack or a retry behind.  Verified in the profile tar.

## Real app-close leaks (not the 2.1 GB idle figure)

These are real and worth a v47 shell build, but they grow with app
open/close cycles, not while sitting idle with one app open:

1. **Listener registry pins closed app DOM.** `listener-registry.ts` keeps
   strong `target`/`listener` references in a module-level array; `prune()`
   only runs above 4000 records and “live” means `!removed`, not
   `target.isConnected`.  Closing Files/Notepad/Notes/Web Apps/Tools leaves
   their DOM reachable.  Fix: weak targets or a `releaseDetached()` pass on
   window destroy.
2. **AI app never unsubscribes.** `ai-app.ts` stores `subscribeAgentSession()`
   but has no `close()`/`destroy()`; each open/close adds two permanent
   window listeners and keeps the app + history alive.  Fix: implement
   `destroy()` and call `unsubscribe()` from a shell `onClose`.
3. **Files preview blob URLs are never revoked on close.** `files-app.ts`
   revokes only when rendering the next preview; `shell.ts` `onClose` only
   nulls the field.  PDF previews up to 20 MB and unbounded images stay
   registered until the shell reloads.  Fix: `FilesApp.close()` revokes
   `previewUrl`, clears the search timer, closes menus/dialogs.
4. **Files menus/dialogs live on `.desktop`.** Context menu, conflict dialog,
   Servers dialog, properties/confirm modals are appended outside the app
   window and keep the app alive if the window is closed with `Meta+Q`.
5. **Notes webview has no guest teardown.** Retry removes the old
   `<webview>` but never destroys the guest; the registry then pins it.
6. **`dockPreviewCache` is unbounded** and keyed by `window.key:title`; every
   browser title/screenshot adds a data URL until reload.
7. **Lock screen still spawns processes every 5 s** (`sh -c cat
   infinity-monitor.json`, notes curl) — real growth on an installed system
   with a normal lock timeout.
8. **Monitor open** rebuilds ~270 rows every 2 s and all tabs eagerly.  The
   +300–400 MB is reversible high-water, not a permanent leak; it returns on
   close.  Virtualize/diff the list and pause when minimized.

## Measurement plan (read-only)

If the slope needs to be re-checked in a guest:

```sh
free -m
awk '/^(MemTotal|MemAvailable|Shmem|Slab|SUnreclaim|PageTables|KernelStack):/{print}' /proc/meminfo
ps -e --no-headers | wc -l
ps -eLf --no-headers | wc -l
pgrep -c -f /usr/libexec/domicile/engine/chrome

systemctl --user show -p MainPID --value infinity-monitor
stat -c '%y %s %n' /run/user/1000/infinity-panel.json /run/user/1000/infinity-monitor.json
grep -o '"ppid"\|"network_ssid"\|"audio"' /run/user/1000/infinity-monitor.json | sort | uniq -c

# PSS, not RSS, for a real process total
for d in /proc/[0-9]*; do p=${d#/proc/}; [ -r "$d/smaps_rollup" ] || continue;
  awk '/^Pss:/{print $2, p}' "$d/smaps_rollup"; done | sort -rn | head -30
```

Expected v45/v46 healthy result: `used` 1.45–1.70 GB flat, `Shmem`
150–250 MB flat, daemon panel file fresh (< 2 s), no engine children for
`pactl`/`playerctl`/`ps`.

## Bottom line

- **2.1 GB with the football app = 1.6 GB engine baseline + ~0.5 GB app.**
  Not a leak, not something a service cut fixes.
- **1 GB idle is not realistic** for a full CEF desktop with compositor,
  Python backend and three renderers.  The floor is ~1.3 GB; 1.45–1.55 GB is
  the realistic 8 GB target.
- The v39 shared-memory leak is fixed.
- The build now verifies the new Rust daemon and the Zen NVIDIA DKMS modules;
  the legacy GTK shell no longer starts under Domicile.
- The remaining app-close leaks are listed above and should be a separate
  shell change with a memory A/B test, not a kernel/ISO build.
