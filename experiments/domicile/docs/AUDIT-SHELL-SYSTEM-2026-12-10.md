# InfinityOS Domicile Shell + System Audit

**Date:** 2026-12-10  
**Mode:** read-only audit. No production shell/backend code was modified.  
**Artifacts added by this audit:**
- `tests/soak-surfaces.soak.ts` — mount/unmount soak and heap/listener/timer measurements.
- `tests/soak.mjs` — dedicated `--expose-gc` runner.
- this report.

**Paths used:**
- Shell: `C:\Users\infinity\Desktop\infinityos-wt\infinityos-shell\experiments\domicile`
- Repo overlay: `C:\Users\infinity\Desktop\infinityos-wt\domicile-14\iso\airootfs`
- Current build profile: `E:\infinityos-build\arch-new-engine-final\airootfs`
- Current built shell: `E:\infinityos-build\arch-new-engine-final\airootfs\usr\share\infinityos\domicile\shell.js`

> The worktree changed while this audit ran. Another process added
> `iframe-health.ts`, `overview-chord.ts`, `pigment-file.ts` and edited
> `shell.ts`, `browser-app.ts`, `i18n.ts`. The findings below are against the
> tree as observed on 2026-12-10; line numbers can drift with those edits.
> That concurrent work is why the final typecheck/test run is not the same as
> the baseline at the start of the audit.

---

## 1. Executive summary

1. **The shell itself is structurally sound.** Panel, dock, launcher, overview,
   tiling, window controls, notifications, OSD, lock screen, screenshots,
   recording, clipboard history, power, network, Bluetooth, audio, displays,
   printers, users, updates, AI, customization, widgets, extensions,
   companions, files, browser and media all have real handlers. Most of the
   243 tests at audit start exercised real DOM/state paths and passed.
2. **The largest functional risk is live-vs-installed policy.** The installed
   target inherits the live image's `idle.blank_after_seconds = 86400` and
   `lock_after_seconds = 86400`, and `infinityos-postinstall.sh` never changes
   them. A fresh installed system therefore does not blank or auto-lock for
   24 hours by default. This is a security default, not a cosmetic issue.
3. **A set of user units is at risk of being dead.** `infinityos-portal-settings`,
   `ime`, `polkit-agent`, `xembedsniproxy` and `infinity-api.socket` reference
   `infinityos-session.target`, which is not present in either source profile
   (verify the built image with `systemctl --user cat infinityos-session.target`).
   `infinityhub.service` and `infinityos-tasks.service` are not linked either.
   Only `infinity-monitor.service` is explicitly linked into
   `default.target.wants`.
4. **The monitor path is hardcoded to UID 1000.** `MONITOR_PATHS` uses
   `/run/user/1000/...`; the daemon correctly writes to `%t`. On an installed
   system whose first user is not UID 1000, the panel silently ignores the
   monitor JSON and falls back to spawning `pactl`/`nmcli`/`bluetoothctl`
   processes on every poll.
5. **The full shell has a bounded but real lifecycle retention.** Mount/destroy
   retains about **4.1 MiB per shell instance** and leaves
   `PerformanceAdvisor` retry timers alive. This is visible only when the shell
   is destroyed without a page reload (tests/hot reload), but it is a real
   cleanup gap. Isolated surfaces (constructor, settings, customization,
   companion, file picker, mini-player) do not leak.
6. **Backend caches have two concrete unbounded paths:** `zim._ZIM_CACHE`
   keeps every opened `libzim.Archive` (and its file descriptor) forever, and
   `media._HLS` keeps ffmpeg sessions until explicitly stopped; abandoned HLS
   players keep encoding. `media._AC_JOBS` and `media._TRANSCODE` also grow
   without eviction.
7. **The resource-monitor daemon is expensive for a laptop.** It calls
   `pactl`/`playerctl` every 2 seconds and writes two JSON files every 1 second
   (with `sync_all`) even when only the panel fragment is consumed.
8. **Companions are wired but at least two real gates can hide them:**
   cross-origin companion commands are rejected by the shell's
   `event.origin !== location.origin` check (the iframe is
   `http://127.0.0.1:8787`, the shell is `domicile://shell/`), and the scene is
   laid out across the whole virtual desktop, so on a multi-monitor laptop
   pets can be placed on the external output or in the inter-monitor gap.
   Canvas 2D is used, so a WebGL fallback is not the cause.
9. **UI sounds are correctly wired but have no prewarm and no error state.**
   An `AudioContext` is created lazily inside a sound event. Window sounds that
   fire outside a user gesture can be scheduled while the context is suspended;
   custom data-URL files fail silently. A first-pointer/key resume and an
   audio diagnostic would fix the common cases.
10. **The constructor is not demo-only, but it is not production-complete.**
    Editing, undo/redo, layers, drag/resize, templates, import/export and a
    live runtime exist. What is still demo/partial: preview actions explicitly
    say “demo”, live weather is hardcoded `21°`, popovers are simplified,
    unsupported actions only toast, layouts are localStorage-only, and there
    is no per-display or live lock-screen DOM.
11. **The current build has a stale-shell hazard.** `dist/shell.js` and the
    staged `/usr/share/infinityos/domicile/shell.js` match each other
    (5,920,298 bytes, 2026-12-10 15:19), but `src/shell.ts` was modified at
    18:03 by concurrent work. The ISO shell does not contain the latest source.
12. **Baseline:** 243 tests passed in 2.47 s and `tsc --noEmit` passed at the
    start. After the concurrent edits, the suite is 253 tests with 2 Pigment
    failures and typecheck fails at `shell.ts` around the new
    `pigment-file.ts` calls. Those are not caused by this audit.

---

## 2. Audit method and baseline

### 2.1 Commands

```sh
cd experiments/domicile
npm test
npm run typecheck
node tests/soak.mjs          # dedicated soak with --expose-gc
```

### 2.2 Baseline at audit start

| Check | Result |
|---|---|
| `npm test` | **243/243 pass**, 0 fail, 2,470 ms |
| `npm run typecheck` | **pass** (no diagnostics) |
| `npm run build` | not rebuilt (read-only audit) |
| Shell source | `src/shell.ts` 14,221 lines before concurrent edits |
| Built shell | `dist/shell.js` 5,920,298 bytes |
| Staged shell | identical size/hash family; timestamp 2026-12-10 15:19 |
| Version | `version.json` 1.4.14; package `0.1.0` |

### 2.3 Current tree at end of audit (informational)

| Check | Result |
|---|---|
| `npm test` | 253 tests, 251 pass, 2 fail |
| Failing tests | `Pigment projects go to Documents...`, `file Results are unwrapped...` |
| `npm run typecheck` | 6 errors in `src/shell.ts` around lines 8061–8073 |
| Cause | concurrent uncommitted `pigment-file.ts` work, not this audit |

> Do not treat the two Pigment failures or the `directoryStat`/`written`
> type errors as shell-audit regressions. They appeared after the initial
> baseline and belong to the concurrent UI/Pigment change.

---

## 3. Surface-by-surface audit

Verdict legend: **works** = handler + state + test or strong code evidence;
**partial** = wired but limited, platform-dependent, or missing an error/edge
path; **broken** = explicit failure in the current tree; **demo-only** =
preview data/actions are not production behavior.

| Surface | Verdict | Evidence / notes |
|---|---|---|
| Panel | **works** | `renderPanels`, per-display slots, top/bottom/left/right, auto/smart hide, hover popovers, merged popovers. `ui-layers.test.ts` verifies stacking. |
| Dock | **works** | Pinned/running apps, scope, auto/smart hide, magnification, context menu. Equalizer is decorative CSS, not a Web Audio tap (documented). |
| Launcher | **works, one dead setting** | Search, pinned, windows, commands, calculator, URL, web search, classic folders. `launcherShowRecent` exists in `Settings`/i18n but is never read or rendered (see P2-1). |
| Workspace overview | **works** | `wm.overview`, workspace grid, keyboard selection, drag-to-workspace. Tests cover minimized restore and overview chords. |
| Tiling / snap | **works** | `tilingMode`, dwindle/master/columns/grid/scroll, `Meta+T`, snap zones. Tests cover serialized layout switch and scroll reveal. |
| Window controls | **works** | Buttons, titlebar styles, custom titlebar buttons, per-app rules, always-on-top, no-titlebar. `wm.ts` and tests. |
| Notifications | **partial** | Toasts, center, actions, inline reply, DND, urgency/timeout, cap. `pendingNotifications` has no size cap while locked/hidden (P2-2); toast timers are not cancelled when a toast is removed by the cap (P2-3). |
| OSD | **works** | Volume/brightness/workspace/theme, position/style/timeout, enabled toggle. |
| Lock screen | **partial** | Designs, widgets, actions, PAM form, refusals, quick note, media. Auto-lock is effectively disabled by the installed idle config (P0-1); PAM must exist. |
| Screenshots | **works** | `grim`, `slurp`, region editor, save under `Pictures/Screenshots`, live-session caveat text. |
| Screen recording | **works** | `wf-recorder`, pause/resume, indicator, audio toggle; requires Wayland tools. |
| Clipboard | **works** | History popover via SDK, text copy helper, image entries. No “remove entry” action (SDK limitation documented). |
| Power | **works** | Lock/suspend/logout/reboot/shutdown, styled confirm, live readability warning. |
| Network | **partial** | Panel via `nmcli`/monitor; system settings cover Wi-Fi, hidden, enterprise, VPN, IPv4/DNS, firewall, captive portal, modem, proxy. Panel itself has no VPN route. |
| Bluetooth | **works** | Adapter, scan, pair, trust, connect, forget, battery. |
| Audio | **partial** | `pactl` volume/mute, outputs/inputs in system settings, playerctl media. No per-app routing or output picker in the panel. |
| Displays | **partial** | Scale/rotation/position/enabled, HDR, SDR white, Adaptive Sync, color temperature/colord. No mode/refresh selection (SDK limitation). |
| Printers | **works** | CUPS list, default, test, cancel; `cups.socket` enabled. |
| Users | **works** | `id`, `who`, `loginctl`, password change, lock session. |
| Updates | **partial** | System settings updater, snapshot backend, live-mode block. Requires backend/network; not verified on hardware. |
| AI / agent | **partial** | Hermes gateway client, sessions, mini agent, IAGENT, TTS/STT, model settings. Depends on Hermes venv/llama.cpp/Qdrant; no end-to-end hardware verification. |
| Settings / customization | **works** | 28 sections; ~230 `Settings` keys; live apply; export/import; backups. Some capability gaps in §7. |
| Constructor | **partial** | Full editor/live runtime exists; demo preview actions, static live data, localStorage-only, no per-display/lock DOM (see §9). |
| Widgets | **works** | 24 types, move/resize/color/opacity, expanded layouts, custom HTML/JS sandbox, import/export. |
| Extensions | **works** | Declarative CSS/HTML, sandboxed JS iframe, permissions, isolated origin, fail-closed without origin. |
| Companions | **partial** | Canvas 2D scene, native hit layer, chat iframe, fallback orbs, macros. Cross-origin command gate and multi-monitor placement are the main risks (§10). |
| Search | **partial** | Launcher searches apps/windows/actions/calculator/URL/web; no file search in the launcher (Files has its own search). `!g` tags are not implemented. |
| Quick notes | **works** | Real quick-notes API, pin/drag/resize, convert to full note. |
| Files | **works** | Tabs, list/grid, search, multi-select, copy/move queue, trash, batch rename, archives, mounts, Open With, Windows EXE via PortProton. |
| Browser | **works** | Native BrowserApp with tabs, profiles, bookmarks, downloads, extensions; webview limitations documented. |
| Media | **works** | Mini player, dock equalizer, mpv IPC/playerctl, Media page, audio/video routing. |

### 3.1 Live vs installed behavior

- The live session deliberately forces `/etc/infinityos/domicile.json` and
  ignores `~/.config/infinityos/domicile/config.json`
  (`infinity-domicile-session` lines 95–103). Settings UI writes the user
  config (`system-settings.ts` `saveDomicileIdle`), so **idle/display changes
  made in a live session appear saved but are ignored on the next live boot**.
  They apply only after installation. The UI does not explain this for the
  Power page.
- System updates, Timeshift restore, and package removal correctly block or
  warn in live mode. Those are examples of the desired pattern.
- The installed target is selected by `infinityos-is-live` (absence of
  `archisobasedir=`/`/run/archiso/bootmnt`). No accidental live service should
  survive after `infinityos-postinstall.sh`; the live-only service removals are
  present (see §6).

---

## 4. Findings and proposed fixes

### P0 — fix before calling the image production-ready

#### P0-1. Installed systems inherit the live “never blank/lock” idle policy

**Evidence**
- `iso/airootfs/etc/infinityos/domicile.json` lines 10–13:
  `blank_after_seconds: 86400`, `lock_after_seconds: 86400`.
- `infinityos-postinstall.sh` removes live logind/journald policy but does not
  touch `idle` (lines 25–38).
- `infinity-domicile-session` uses `/etc/infinityos/domicile.json` whenever no
  user config exists (lines 100–103). A fresh installed user has no user config.
- `system-settings.ts` `saveDomicileIdle` writes only the user config.

**Impact:** no screen blank, no automatic lock for 24 hours after install.
This is a security default and also wastes power on a laptop.

**Minimal patch**
1. In `infinityos-postinstall.sh`, after removing live policy, rewrite the
   installed idle defaults (or install `/etc/infinityos/domicile-installed.json`
   and select it for non-live sessions):
   ```sh
   python3 - <<'PY'
   import json, pathlib
   p = pathlib.Path('/etc/infinityos/domicile.json')
   data = json.loads(p.read_text())
   data['idle'] = {'blank_after_seconds': 300, 'lock_after_seconds': 600}
   p.write_text(json.dumps(data, indent=2) + '\n')
   PY
   ```
2. Keep the live image at 86400 (its current “keep the screen on” policy).
3. Add a verifier check: installed config must not contain 86400 for both
   fields.

**Expected behavior:** installed systems blank after 5 min and lock after
10 min by default; live media stays on until reboot.

---

### P1 — user-visible functional or performance defects

#### P1-1. User units depend on a target that is absent from both source profiles

**Evidence**
- `usr/lib/systemd/user/infinityos-portal-settings.service` lines 3–4, 16:
  `PartOf/After/WantedBy=infinityos-session.target`.
- `ime.service`, `polkit-agent.service`, `xembedsniproxy.service`,
  `infinity-api.socket` use the same target.
- No `infinityos-session.target` file exists in either the repo overlay or the
  current build profile. `customize_airootfs.sh` only creates the
  `infinity-monitor` symlink (lines 212–240).
- A package could still install the target; verify the built image with
  `systemctl --user cat infinityos-session.target`. If the unit is absent, the
  dependencies above cannot satisfy and the services do not start.
- `infinityhub.service` and `infinityos-tasks.service` are `WantedBy=default.target`
  but no symlink is created.
- `infinityos-theme.service` is `WantedBy=graphical-session.target` and is not
  enabled; `infinityos-autostart` starts `infinityos-theme-sync` manually, and
  starts a polkit agent, but not IME, portal settings, Hub or tasks.

**Impact:** Settings portal (`color-scheme`, accent), IME service, legacy
XEmbed tray, and Hub/tasks autostart never run through systemd. Some are
masked by manual autostart; portal Settings and IME are not.

**Fix options**
- Add a real `infinityos-session.target` and pull it in from
  `default.target`; or
- change `WantedBy=infinityos-session.target` to `default.target` for
  `infinityos-portal-settings.service`, `ime.service`, `polkit-agent.service`,
  `xembedsniproxy.service`, `infinity-api.socket`; or
- keep the target and explicitly start it from `infinity-domicile-session`
  before `domicile`.
- Create `/etc/systemd/user/default.target.wants` links for
  `infinityhub.service` and `infinityos-tasks.service` if they should start at
  login.
- Add verifier checks for every enabled/disabled unit.

#### P1-2. Monitor JSON paths hardcode UID 1000

**Evidence**
- `src/shell.ts` lines 309–313:
  ```ts
  const MONITOR_PATHS = [
    "/run/user/1000/infinity-panel.json",
    "/run/user/1000/infinity-monitor.json",
    "/run/infinity-monitor.json",
  ];
  ```
- `infinity-monitor.service` writes to `%t/infinity-monitor.json` (correct
  per-user path).
- `readMonitorPanel()` and `refreshLockExtras()` both iterate `MONITOR_PATHS`.

**Impact:** if the installed account is not UID 1000, the panel ignores the
daemon, then falls back to six command spawns per status poll
(`pactl` ×2, `nmcli`, battery, `bluetoothctl`, `brightnessctl`). This is slower,
noisier, and less accurate.

**Minimal patch:** resolve the UID once at startup:
```ts
private monitorPaths: string[] | null = null;
private async monitorPathList(): Promise<readonly string[]> {
  if (this.monitorPaths !== null) return this.monitorPaths;
  const uid = (await this.runText(["id", "-u"])).trim();
  this.monitorPaths = uid === ""
    ? ["/run/infinity-monitor.json"]
    : [
        `/run/user/${uid}/infinity-panel.json`,
        `/run/user/${uid}/infinity-monitor.json`,
        "/run/infinity-monitor.json",
      ];
  return this.monitorPaths;
}
```
Use it in both readers. One `id -u` call per shell, not per poll.

#### P1-3. Backend unbounded ZIM archive cache / file descriptors

**Evidence**
- `zim.py` lines 24, 433, 464–486: `_ZIM_CACHE = {}` and `_get_archive()`
  stores `Archive(path)` forever. No eviction, no `close()`.
- Each Archive holds an open ZIM file descriptor; opening several large ZIM
  libraries from the library/reader can exhaust descriptors and keep memory.

**Minimal patch:** LRU with a small cap (4–8) and close on eviction:
```python
from collections import OrderedDict
_ZIM_CACHE = OrderedDict()
MAX_ARCHIVES = 8
...
if path in _ZIM_CACHE:
    _ZIM_CACHE.move_to_end(path)
    return _ZIM_CACHE[path]
...
_ZIM_CACHE[path] = Archive(path)
while len(_ZIM_CACHE) > MAX_ARCHIVES:
    _, old = _ZIM_CACHE.popitem(last=False)
    try: old.close()
    except Exception: pass
```
Also drop cached entries in `stop()`/`cleanup_orphans()`.

#### P1-4. HLS sessions are never reaped without an explicit stop

**Evidence**
- `media.py` lines 1608–1749: `_HLS` sessions hold an ffmpeg process and a
  segment folder. `hls_stop`/`hls_shutdown_all` are the only cleanup paths.
- `hls_file()` does not update a last-access time; there is no idle timeout.
- `_AC_JOBS` (2472+) and `_TRANSCODE` (2641+) also grow without eviction.

**Impact:** a closed browser tab or a crashed client leaves ffmpeg encoding and
filling the HLS folder; repeated transcodes grow memory/disk until the backend
restarts.

**Minimal patch:** add `last_access` per HLS session, update it in `hls_file`,
and reap sessions idle > 5 min in `hls_start` or a small daemon thread. Prune
`_AC_JOBS` to the last 20 and `_TRANSCODE` to the last 20 video IDs.

#### P1-5. Companion command path is rejected cross-origin

**Evidence**
- `companion-desktop.ts` lines 102–104 hardcode
  `http://127.0.0.1:8787/companion/companions.html`.
- `shell.ts` `companionMessage` handler starts with
  `if (event.origin !== location.origin) return;`. The shell is loaded from
  `domicile://shell/` (see `companion-desktop.ts` lines 366–377), so the
  iframe's origin is `http://127.0.0.1:8787`.
- The companion page sends `infinity-companion-command` to `parent`; those
  messages are dropped before `runCompanionCommand`.

**Impact:** companion chat/macro commands that need the shell (open app,
run command, lock, etc.) do not work in the real Domicile session, even though
the desktop scene renders. Same-origin previews hide the bug.

**Fix:** validate both source and allowed origin:
```ts
const companionOrigin = new URL(COMPANION_URL, location.href).origin;
const companionMessage = (event: MessageEvent): void => {
  if (event.origin !== location.origin && event.origin !== companionOrigin) return;
  if (!this.companionDesktop.ownsSource(event.source)) return;
  ...
};
```
Prefer a single `ownsSource` check plus an explicit allowlist, and keep the
response `postMessage` target origin constrained.

#### P1-6. Companion scene spans the whole virtual desktop

**Evidence**
- `companion-desktop.ts` `syncHits()` maps pet coordinates with
  `scaleX = box.width / frame.contentWindow.innerWidth`; the frame is
  `position: fixed; inset: 0` and covers the shell page.
- There is no `companionDisplay` setting or per-output clamp. On a laptop with
  an external monitor side by side, the scene viewport is the combined width;
  a pet can be placed on the external output or in the bezel gap.
- `companions.html` clamps pets only to the iframe viewport, not to a physical
  output.

**Impact:** “companions don’t show on the laptop” is consistent with pets being
spawned on the external output or in the gap. This is a hypothesis to verify
with the diagnostic below, not a claimed hardware cause.

**Fix:** add `companionDisplay: "primary" | "active" | display-name` to
Settings and constrain spawn/click regions to that display's rectangle, or
render the scene per display. At minimum, map pets to the primary display when
the virtual desktop is wider than the primary display.

#### P1-7. Monitor daemon process churn and double JSON writes

**Evidence**
- `daemon.rs` lines 490–506: audio every 2 s (`pactl`), media every 2 s
  (`playerctl metadata`, `playerctl position`), network every 5 s (`nmcli`),
  Bluetooth every 30 s (`bluetoothctl`).
- `daemon.rs` lines 794–805: every loop writes both
  `infinity-monitor.json` (full, up to 600 processes) and
  `infinity-panel.json` (small), each with `write_atomic` + `sync_all`.
- The loop runs at 1 s when busy, 2 s when idle.

**Impact:** continuous process spawns and JSON formatting on a laptop; `pactl`
and `playerctl` every 2 s are the dominant wakeups. `/run` is tmpfs, so this is
CPU/wakeup cost rather than SSD wear.

**Fix:** make audio/media intervals 5 s, skip `playerctl` when no MPRIS player
is present, and write the full process JSON every 5 s while writing the panel
fragment every 2 s. Optionally expose one combined file.

#### P1-8. Accessibility settings are missing

**Evidence**
- `system-settings.ts` only offers an Orca launch (`pgrep orca` / `nohup orca`).
- No high-contrast, font-scale, screen-reader autostart, magnifier, sticky keys,
  or “reduce transparency” setting in `Settings`.
- `theme_sync.py` can read `a11y.high_contrast`, but the shell never sends it.
- `reducedMotion` and `inputFocusRing` exist; those are the only accessibility
  primitives exposed.

**Impact:** users who need high contrast/large text cannot configure the shell
or native apps from one place.

**Fix:** add `highContrast`, `fontScale`, `screenReader`, `reduceTransparency`
to `Settings`; apply CSS classes/tokens; send `/api/config` a11y fields; add
them to System Settings → Accessibility and to the customization search index.

#### P1-9. Hub and scheduled tasks are not started at login

**Evidence**
- `infinityhub.service` and `infinityos-tasks.service` are `WantedBy=default.target`
  but no `default.target.wants` symlink exists in the profile.
- `infinityhub-launch` starts them only when the Hub desktop entry is launched.
- `infinityos-autostart` starts theme-sync, polkit, MIME and installer, not Hub.

**Impact:** Hub pages that assume the bridge is running show “API unavailable”
until the user opens the Hub once. Scheduled security/update tasks do not run
until the launcher is opened.

**Fix:** link both units into `/etc/systemd/user/default.target.wants` in
`customize_airootfs.sh` (and `/etc/skel/...`), or start them from
`infinityos-autostart` with an idempotent check. Add a health check.

---

### P2 — polish, bounded retention, and edge cases

#### P2-1. `launcherShowRecent` is a dead setting
- Defined in `core.ts` 773/1145/2119, translated in `i18n.ts` 1089/2247, but
  no UI and no `settings.launcherShowRecent` read anywhere.
- The launcher always renders pinned + all apps; there is no recent section.
- Fix: either implement a recent-apps section (track launcher launches in
  `Settings`/localStorage, cap 8) and expose the toggle in Customization →
  Launcher, or remove the key/translations.

#### P2-2. `pendingNotifications` has no cap
- `shell.ts` 511, 14241: while locked/hidden, every unique notification is
  stored. A long lock with a noisy app grows the map without bound.
- Fix: cap at 128, drop oldest, and keep only the latest per app if desired.

#### P2-3. Toast timers are not cancelled when a toast is removed
- `shell.ts` 14328–14399: two `setTimeout`s per toast; cap removal
  (`while toastLayer.children.length > notificationMax`) and click removal
  only remove the element. The timers still run and retain the toast.
- Fix: store timer IDs on the toast (`dataset`/`Map`), clear on every removal
  path, or use `animationend` for the leave transition.

#### P2-4. Shell destroy leaves PerformanceAdvisor timers alive
- `performance-advisor.ts` 448–450 and 603–605 use untracked
  `window.setTimeout`; `InfinityShell.destroy()` 1737+ does not call a
  `PerformanceAdvisor.destroy()`.
- Soak: 4 shell mount/destroy cycles = **+16.26 MiB**, **3 pending timers**,
  ~**4.1 MiB per shell** retained until the retry chain ends.
- Fix:
  ```ts
  private disposed = false;
  private timer: number | undefined;
  destroy(): void {
    this.disposed = true;
    if (this.timer !== undefined) window.clearTimeout(this.timer);
  }
  ```
  Guard `checkOnce`/`run` with `if (this.disposed) return;`, store and clear
  both the first-run and 8 s retry timers. Call it from `InfinityShell.destroy()`.

#### P2-5. Polling loops can reschedule after destroy
- `startMediaPolling()` 4367–4405 and `startStatusPolling()` 4672–4709:
  cleanup clears the current timer, but an in-flight `tick()` reaches
  `schedule()` after `destroyed = true`. `schedule()` checks
  `shellInactive()`, not `destroyed`, so it can create a fresh 5/15 s poll.
- Fix: add `if (this.destroyed) return;` at the top of `schedule`, `tick`,
  `resume`, and before the final `schedule()` after `await`.

#### P2-6. `CustomizationCenter` never removes its window listener
- `customization.ts` 1473–1488 adds `infinity-constructor-themes-changed`
  without a disposer. `close()` only removes DOM.
- The center is constructed once per shell, so this is small; on a shell
  reload it retains the center/settings/catalog.
- Fix: add `destroy()` that removes the listener and call it from
  `InfinityShell.destroy()`.

#### P2-7. `ShellSounds` never closes its `AudioContext`
- `sounds.ts` 152–168 creates a context lazily and keeps it forever.
- One context per shell is acceptable while the page lives; on hot reload it
  leaves a context until GC.
- Fix: add `destroy()` with `void this.context?.close()` and call it from
  `InfinityShell.destroy()`. Also prewarm/resume on the first
  `pointerdown`/`keydown` (see §10).

#### P2-8. `infinity-monitor.service` restarts forever if the binary is missing
- `Restart=always`, no `StartLimit*`, no `ConditionPathExists`.
- Repo overlay only has `monitor/daemon.rs`; the binary is produced by the build
  and exists in `E:\...\airootfs\usr\lib\infinityos\monitor\infinity-monitor`.
  A build that skips that copy loops every 2 s.
- Fix: `ConditionPathExists=/usr/lib/infinityos/monitor/infinity-monitor`,
  `Restart=on-failure`, `StartLimitIntervalSec=60`, `StartLimitBurst=5`.

#### P2-9. Firewall has no DHCPv6 allowance
- `iso/airootfs/etc/infinityos/firewall.nft` allows DHCPv4 (67→68), mDNS,
  SSDP, ICMP; no UDP 546 for DHCPv6. IPv6 SLAAC works via ICMPv6, but
  DHCPv6-only networks fail.
- Fix: add `udp dport 546 accept` (and optionally `ip6 saddr fe80::/10`).

#### P2-10. Permissive power polkit rule survives installation
- `etc/polkit-1/rules.d/49-infinityos-power.rules` grants power-off/reboot/
  suspend/hibernate to `wheel` without authentication. The comment says “live”,
  but `infinityos-postinstall.sh` does not remove the rule.
- This is common desktop behavior, but it is a policy difference from a
  password-protected power action. Decide and document it; if live-only,
  remove it in postinstall.

#### P2-11. Constructor live runtime has static/demo data
- `constructor-live.ts` 838/878: weather is always `"21°"`; popovers are
  simplified; unsupported actions show “not supported yet” (1127).
- `shell-constructor.ts` preview actions explicitly toast “demo” (1868,
  5018–5023, 5172–5191); launcher demo tiles are static `LAUNCHER_APPS`
  (118–131).
- Fix: inject real weather from the monitor/weather widget, use the real app
  catalog in the launcher, and hide/disable unsupported actions in the editor
  with a validation panel.

#### P2-12. `systemd-oomd` needs a built-ISO check
- `etc/systemd/oomd.conf.d/99-infinityos.conf` and the per-slice drop-ins exist,
  but `customize_airootfs.sh`’s enable list (lines 224–229) does not include
  `systemd-oomd.service`. An older Domicile build verified `oomd=1 wants=1`, so
  a package preset may still enable it; the current minimal profile is not
  conclusive from the source overlay alone.
- Fix: confirm with `systemctl is-enabled systemd-oomd` in the built image; if
  disabled, add it to `enable_unit` and add a verifier check.

---

## 5. Memory / performance audit

### 5.1 Test methodology

The soak test is `tests/soak-surfaces.soak.ts`; the runner is
`tests/soak.mjs`. It uses `happy-dom`, `node --expose-gc`, and
`SOAK_STRICT=1`.

For each scenario:
1. install one DOM/window with the globals the shell expects;
2. warm up the component so JIT/lazy caches are populated;
3. `clearListenerRegistry()`, then force 4 GCs and record `heapUsed`,
   `document.querySelectorAll("*").length`, live listeners, active timers;
4. run N open/close or mount/unmount cycles;
5. force 4 GCs and compare.

The test deliberately yields a macrotask (10–25 ms) after each close. **This
matters:** a naive synchronous mount/unmount loop reported 21 MiB per
constructor cycle because queued `requestAnimationFrame` callbacks still
retained the closed root. Letting frames run dropped that to ~17 KiB per cycle.
Without the yield the test measures a test-harness artifact, not a shell leak.

Run:

```sh
cd experiments/domicile
node tests/soak.mjs       # strict: heap/timer assertions
```

`npm test` intentionally does not include the full-shell soak; it runs the
normal 243-test suite in about 3 seconds. The full-shell mount/destroy cycle
needs the dedicated runner because a browser page is normally not destroyed in
production.

### 5.2 Measured numbers (2026-12-10, Node 22.23, Windows host)

| Scenario | Cycles | Heap delta | Per cycle | DOM nodes | Listeners | Active timers |
|---|---:|---:|---:|---:|---:|---:|
| `ShellConstructor` open/close | 24 | **+0.40 MiB** | 17.1 KiB | 4 → 4 | 0 → 0 | 0 |
| `SystemSettings` open/close | 40 | **+0.27 MiB** | 6.9 KiB | 4 → 4 | 0 → 0 | 0 |
| `CustomizationCenter` open/close | 20 | **−1.04 MiB** | noise | 4 → 4 | 0 → 0 | 0 |
| `CompanionDesktopLayer` sync on/off | 40 | **+1.02 MiB** | 26.0 KiB | 6 → 6 | 0 → 0 | 0 |
| `FilePickerDialog` open/close | 60 | **+0.13 MiB** | 2.2 KiB | 4 → 4 | 0 → 0 | 0 |
| `MiniPlayer` create/open/close/destroy | 60 | **+1.05 MiB** | 17.9 KiB | 4 → 4 | 0 → 0 | 0 |
| `InfinityShell` create/destroy | 4 | **+16.26 MiB** | **4.06 MiB** | 7 → 7 | 0 → 0 | **3 pending** |

Interpretation:

- The six heavy surfaces are clean. DOM node counts return to baseline,
  listener registry returns to zero once detached nodes are released, and no
  intervals survive. The small deltas are V8/happy-dom noise, not a slope.
- The full shell is the only retained path. Nodes/listeners are clean, so this
  is not DOM retention; it is the `PerformanceAdvisor` retry closures and the
  shell object graph they reference. The timer count is small but each closure
  retains settings/catalog/component maps (~4 MiB per instance).
- The timer trace at 35 s still showed an 8 s `PerformanceAdvisor.run` timer.
  `checkOnce` retries 3 times with 8 s delays and each `detectHardware` call can
  spend up to 30 s in the API timeout, so a destroyed shell can stay reachable
  for minutes.

### 5.3 Backend lifecycle and cache findings

| Location | Finding | Risk | Fix |
|---|---|---|---|
| `zim.py` 24, 433, 464–486 | `_ZIM_CACHE` unbounded; each entry is an open `libzim.Archive` | File descriptor + memory leak | LRU 4–8, close on eviction |
| `media.py` 1608–1749 | `_HLS` holds ffmpeg processes/folders; no idle reaper | CPU/disk/process leak | last-access + 5 min reaper |
| `media.py` 2472–2636 | `_AC_JOBS` grows per autoclean run | Slow memory growth | keep last 20 |
| `media.py` 2641–2733 | `_TRANSCODE` grows per video ID | Slow memory growth | keep last 20 |
| `html_viewer.py` 38–41, 247–249 | `_META_CACHE`/`_TEXT_CACHE` are unbounded but `_LIST_CACHE` clears at 16 | Books/library growth | cap metadata/text caches or key by file signature + LRU |
| `books_compat.py` 40, 490–530 | `_META_CACHE` unbounded by book path | Library-size growth | cap ~200 |
| `server.py` 77–95 | `_ICON_CACHE` bounded 192; `_HOT_CACHE` bounded 64 | OK | — |
| `server.py` 104–160 | `_RATE_HITS` bounded 4096 with stale cleanup | OK | — |
| `server.py` 2933–2966 | One thread per SSE client; shell has one, AgentAI watches can add more | bounded but uncapped | cap subscribers / idle timeout |
| `apps_store.py` 1419–1777 | `_JOBS` capped 40; `_SERVERS` one per webapp and closed on stop | OK | — |
| `torrent.py` 42–43, 1036–1040 | `_TASKS` capped 20 | OK | — |
| `docker_ui.py` 32–34, 294–299 | `_STATS` per container, history capped 120 | keys grow with containers | evict removed containers |
| `server.py` 6967–6984 | calendar reminder loop every 20 s, state pruned | OK | — |

### 5.4 Shell-side caches that are already bounded

`notificationsSeen` and `notificationsRecent` are capped at 512; dock preview
cache at 32; battery history at 9,000 points/31 days; app icon cache is bounded;
`contextMenuClosers` is a set with delete-on-close; `legacyViews` deletes on
window close; `extensionFrames` is rebuilt on signature change. These are good
patterns to keep.

### 5.5 Performance observations beyond memory

- **Monitor daemon:** 2 process spawns every 2 s (audio/media) plus 2 JSON
  writes every 1–2 s. On battery this is a continuous wakeup source.
- **Status fallback:** when monitor JSON is missing (UID mismatch or daemon
  down), every 15 s the shell runs up to 6 commands; when a popover is open it
  is every 5 s. The monitor UID fix removes the common cause.
- **Shell parse:** `dist/shell.js` is ~5.9 MB; `build.mjs` minifies. The shell
  is a single parse before first paint. No code-splitting for settings/
  constructor/companion.
- **Companion assets:** `companions.html` pulls multi-megabyte `facts.js`
  (4 MB), `rag-index-full.js` (8.4 MB), `lexicon-extra.js` (0.5 MB), etc. The
  scene itself is light, but first load competes with the shell and backend.
  On a slow laptop this can exceed the 5 s fallback window; the shell then
  shows orbs and later replaces them. Consider loading the chat/RAG assets
  lazily after the desktop scene is ready.
- **Companion hit-test loop:** while companions are enabled,
  `CompanionDesktopLayer.start()` runs a `requestAnimationFrame` loop and a
  33 ms fallback interval, calling `syncHits()` up to 30 times per second even
  when the scene is static or has no pets (`companion-desktop.ts` 559–590).
  This is intentional for dragging, but on battery it is a continuous wakeup.
  Gate it on scene readiness and pause when the frame is hidden or when there
  are no movable pets.
- **Settings slider writes:** `SettingsStore.set()` serializes the full settings
  object and synchronously notifies; `applySettings()` then sets dozens of CSS
  variables and re-renders chrome. Dragging a customization slider can fire
  this on every `input` event (`customization.ts` range helper). Coalesce
  slider updates to one `requestAnimationFrame`/`set` per frame to keep
  dragging smooth on low-end laptops.

---

## 6. System audit

### 6.1 Services: enabled vs dead

**Enabled by `customize_airootfs.sh` (current profile, lines 224–229):**
`ananicy-cpp`, `thermald`, `fstrim.timer`, `apparmor`, `NetworkManager`,
`infinityos-gpu-load`, `infinityos-nvidia-load`, `systemd-resolved`, `avahi`,
`cups.socket`, `bluetooth`, `power-profiles-daemon`, `fwupd-refresh.timer`,
`infinityos-firewall`; plus `getty@tty3` and `infinity-monitor` (user).

**Missing from that explicit list (verify on the built ISO):**
- `systemd-oomd.service` — drop-ins exist; the current minimal profile's
  explicit `enable_unit` list does not include it, while older Domicile builds
  verify `oomd=1 wants=1`. Check the final ISO before calling this a regression.
- `infinityhub.service`, `infinityos-tasks.service` — not linked.
- `infinityos-theme.service` — not linked; manual autostart covers it.
- `infinityos-portal-settings.service` — target absent from source; verify ISO.
- `ime.service`, `polkit-agent.service`, `xembedsniproxy.service`,
  `infinity-api.socket` — same target risk; polkit is manually started by
  `infinityos-autostart`, so its symptom is masked.

**Live-only services/policy correctly removed by postinstall:**
`livecd-alsa-unmuter`, `livecd-talk`, `livecd-sound`, `scx_lavd` wants,
VirtualBox/Hyper-V guest wants, `logind.conf.d/do-not-suspend.conf`,
`journald.conf.d/volatile-storage.conf`, `getty@tty1` drop-in, Calamares,
installer entry, live sudoers, remote-support key/rule. This part is correct.

**But:** `infinityos-selftest.service` is not removed. It is gated by
`ConditionKernelCommandLine=infinityos.selftest=1`, so it is inert on normal
installed boots; acceptable, but a verifier may want to confirm the condition.

### 6.2 `infinity-monitor` and `/run/user` JSON

- Unit: `usr/lib/systemd/user/infinity-monitor.service`, `ExecStart=...
  --out %t/infinity-monitor.json`, `Restart=always`, `Nice=5`.
- Daemon writes:
  - `%t/infinity-monitor.json` (full process list, up to 600 processes),
  - `%t/infinity-panel.json` (panel fragment, derived by replacing the name).
- `write_atomic` uses a temp file + `sync_all` + rename, so readers do not see
  torn JSON.
- Shell checks freshness (`timestamp` within 20 s) and falls back to commands.
- **Bug:** shell searches `/run/user/1000`, not `%t` / actual UID (P1-2).
- **Build artifact:** repo overlay has `daemon.rs` but not the compiled
  `infinity-monitor`; the current build profile has the 656 KB binary. A
  source-only build must run the Rust compile/copy step.

### 6.3 Live vs installed policy

| Policy | Live | Installed | Verdict |
|---|---|---|---|
| Session entry | tty1 autologin, `infinity-domicile-session` | SDDM + `infinityos-domicile.desktop`, tty1 drop-in removed | Correct |
| Idle blank/lock | 86,400 s, logind inhibitor + wake watchdog | Same config copied, postinstall does not change | **P0** |
| Journal | volatile (`journald.conf.d`) | postinstall removes volatile | Correct |
| Suspend/lid | logind `Handle*=ignore` | postinstall removes | Correct |
| Firewall | enabled | enabled | Correct, IPv6 DHCP gap |
| Root | locked | Calamares sets root password | Correct |
| Live sudoers | NOPASSWD pacman/docker/chmod/calamares for wheel | removed by postinstall | Correct, but verify Calamares runs shellprocess |
| Remote support key | present in live home | removed by postinstall | Correct |
| Installer | autostart | removed by postinstall | Correct |
| `systemd-oomd` | drop-ins present | not in the minimal profile's explicit enable list; verify ISO | Verify |
| Hub/tasks | not enabled | not enabled | Gap |
| Portal Settings/IME | target absent from source | target absent from source | Verify ISO |

### 6.4 sudoers / helpers / security defaults

- `/etc/sudoers.d/99-infinityos-live` is broad but live-only: package update,
  Docker, `kill`, `chmod 0666 /home/*`, Calamares. It is removed by
  `infinityos-postinstall.sh` line 8. Ensure Calamares `shellprocess` cannot be
  skipped/fail silently; a failed postinstall leaves a passwordless wheel
  policy. The build verifier should assert the file is absent in the installed
  target.
- `/etc/sudoers.d/99-infinityos-remote-support` is removed line 16; the
  authorized key is removed line 11–15.
- `polkit-1/rules.d/49-infinityos-power.rules` remains installed (P2-10).
- Firewall default-drop inbound; allows established, ICMP, DHCPv4, mDNS, SSDP,
  and SSH/24 from RFC1918/link-local. No DHCPv6. SSDP from any source is a
  small attack surface; consider restricting to link-local.
- USBGuard and ClamAV on-access are intentionally disabled until user opt-in;
  good.
- AppArmor is enabled but the profile does not ship enforce profiles; it is
  effectively “enabled but unused” unless the package provides profiles.
- Root password locked live; user password `infinity` is public by design;
  SDDM/Calamares prompts for a real password on install.

### 6.5 Boot loader / initramfs / disk

- GRUB theme, 1920×1080, `nvidia_drm.modeset=1`, `module_blacklist=nouveau`,
  `zswap.enabled=0`, `copytoram=n`; installed postinstall regenerates
  `grub.cfg`.
- `mkinitcpio` hooks: `base udev autodetect microcode modconf kms plymouth
  keyboard keymap consolefont block encrypt lvm2 filesystems fsck`.
  No `sd-encrypt`, so FIDO2/LUKS2 system disks cannot boot with the current
  initramfs. Report as feature gap, not a bug for ordinary LUKS.
- Only `linux-zen` is present in the current minimal profile; the installed
  postinstall loops all kernels and copies `vmlinuz-<pkgbase>`. Fine.
- Disk layout is installer-defined (Calamares); no fixed layout to audit here.
  The build verifier should check ESP size, `/boot` space and Timeshift target.

### 6.6 Packages / missing dependencies

Current minimal profile (`E:\...\packages.x86_64`, 351 lines) includes:
`domicile=1.3.1-2`, `infinity`, `NetworkManager`, `bluez`, `pipewire` +
`wireplumber`, `brightnessctl`, `playerctl`, `wl-clipboard`, `wtype`, `grim`,
`slurp`, `wf-recorder`, `ffmpeg`, `7zip`, `udisks2`, `cups`, `cups-filters`,
`cups-pk-helper`, `sane`, `simple-scan`, `gnome-keyring`, `xdg-desktop-portal`
+ gtk, `polkit-gnome`, `fcitx5` + gtk/qt, `qt6-wayland`, `webkit2gtk-4.1`,
`gtk4`, `nftables`, `apparmor`, `usbguard`, `clamav`, `lynis`, `yara`,
`timeshift`, `zram-generator`, `power-profiles-daemon`, `thermald`,
`ananicy-cpp`, `fwupd`, `python-*` dependencies, `nodejs`, `jq`, `ripgrep`,
`fd`, `lsof`, `xdg-utils`, `xdg-user-dirs`.

Gaps / risks:
- No `zen-browser`/`firefox` package, but the shell has its own BrowserApp and
  `infinity-browser.desktop`; `xdg-open`/text/html default points at
  `infinity-browser.desktop`. Fine for the native path, but external apps that
  hardcode a browser may fail.
- `iptables` absent in current minimal profile but `nftables` present; scripts
  using `iptables` would fail. Check `infinityos-firewall` uses `nft`.
- `systemd-oomd` package/unit not enabled despite config.
- `sane-airscan`, `simple-scan` present; printer drivers depend on user device.
- `python-legacy-cgi` present; backend compatibility.
- The repo overlay lacks compiled `infinity-monitor`, `infinity-photos`,
  `fractique`, `fractique-server`; these come from `build.sh`. Document the
  compile step as mandatory.

### 6.7 Logs / error paths

- `/tmp/domicile-session.log` is truncated at session start and includes
  kernel/cmdline/DRI/NVIDIA/module/free/df and GPU-load tail. Good diagnostic.
- `/tmp/infinityos-shell-server.log` is capped at 1 MiB by the supervisor
  (256 KiB retained on trim). Good.
- `/tmp/infinityos-autostart.log` is not capped, but only a few lines per
  login.
- Lifecycle: if Domicile exits non-zero, the session retries with CPU
  compositing once, then prints diagnostics and drops to a shell. Good.
- `shell-supervisor.ts` limits recovery to 3 reloads in 5 minutes and handles
  clipboard denial without reload. Good.
- Missing: a user-facing “diagnostics” page that collects the above into one
  archive. `infinityos-diagnose` exists but is CLI-only.

---

## 7. Features / settings gap analysis

### 7.1 Schema vs UI

- `Settings` has ~230 keys. The customization center has 28 sections and about
  127 declarative `key:` definitions plus many custom controls, so most
  geometry/appearance keys are exposed.
- Dead key: **`launcherShowRecent`** (definition, default, i18n, no reader, no
  UI).
- Internal/legacy keys that should not be UI: `manualUi`, `customNavCollapsed`,
  `settingsNavCollapsed`, `clockSecondsLegacy`, `wallpaperRecent`.
- Exposed outside customization (fine, but worth knowing): `speechGlobal`,
  `showLayoutIndicator`, `saveDomicileIdle`, display mode/refresh, cursor hide,
  keyboard repeat, spellcheck, lockdown, network profiles, printer jobs,
  updates, users.

### 7.2 Capabilities with no setting

| Capability | Missing setting / behavior | Priority |
|---|---|---|
| Accessibility | high contrast, font scale, screen reader autostart, magnifier, sticky keys, reduce transparency | **P0** |
| Installed vs live idle | installed defaults not controlled; live writes ignored | **P0** |
| Per-display desktop | wallpaper, panel/dock scope, new-window target, companion display | P1 |
| Notifications | per-app DND, sound, position per display, history export | P1 |
| Tiling | per-workspace layout, smart gaps, app-specific tiling, keyboard move/resize beyond prev/next | P1 |
| Sounds | event coverage (notification/lock/OSD/error), output device, prewarm, custom-file validation | P1 |
| Lock screen | live constructor DOM, idle timers in customization, per-user PAM service | P1 |
| Constructor | per-display layout, live validation, unsupported-action UI, file-backed persistence | P1 |
| Displays | physical mode/refresh selection | P2 (SDK lacks list) |
| Wallpaper | slideshow/rotation, per-monitor, video wallpaper | P2 |
| Launcher | recent apps, file search, `!g` tags | P2 |
| Multi-monitor | window placement policy, overview per display | P2 |
| Network panel | VPN/proxy quick access | P2 |
| Updates | channel/auto-update schedule in customization (system settings only) | P2 |
| Session | “restart shell”, “safe mode”, “collect diagnostics” | P2 |

### 7.3 Proposed prioritized settings

**P0**
1. `idleBlankSeconds`, `idleLockSeconds` applied on installed systems and shown
   in Customization → Lock/Power (not only System Settings).
2. `highContrast`, `fontScale`, `screenReader` with live apply and portal sync.
3. `serviceHealth` diagnostics: monitor/Hub/tasks/portal/IME status.

**P1**
4. `wallpaperPerDisplay`, `panelScope`, `newWindowDisplay`, `companionDisplay`.
5. `notificationPerAppDnd`, `notificationSound`, `notificationHistoryLimit`.
6. `tilingPerWorkspace`, `tilingSmartGaps`, `tilingAppRules`.
7. `soundOutput`, `soundPrewarm`, `soundEvent.notification/lock/osd`.
8. `constructorLayoutPersistPath`, `constructorLayoutPerDisplay`,
   `constructorUnsupportedActionPolicy`.
9. `lockIdleSeconds`, `lockLayoutThemeLive`.

**P2**
10. `wallpaperRotation`, `wallpaperVideo`.
11. `launcherRecent`, `launcherFileSearch`.
12. `displayMode`, `displayRefresh` when the SDK exposes a mode list.
13. `sessionDiagnostics`, `shellRestart`.

---

## 8. Constructor productionization plan

### 8.1 What already works

- Model-first `ScDoc` with sanitization, node count limit, ID regeneration.
- Library, layers tree, drag/drop, resize handles, snap/grid, multi-select,
  copy/paste, undo/redo, inspector, CSS/JS editors, script presets.
- Shell/lock targets, templates, saved constructor themes, JSON import/export.
- Live runtime `ConstructorLiveLayout`: mounts zones, buttons, labels, sliders,
  separators, spacers, popovers, launcher; routes actions through a closed
  bridge; work-area override; native panel/dock hidden while active.
- Persistence: localStorage draft + backup; live apply stores
  `constructorLayoutJson` in `Settings`; size limit 500 KB; invalid layout
  falls back to native shell with a notice.

### 8.2 What still blocks production use

1. **Preview is explicitly demo.** Launcher preview opens `“App” (demo)`,
   settings/lock/screenshot/etc. toast “(demo)” (`shell-constructor.ts`
   1868, 5018–5023, 5172–5191). This is fine for a preview, but there is no
   “this is live” indicator in the editor and the same action names exist in
   live.
2. **Live runtime is a subset.** Weather is `21°`; popovers are simplified;
   some actions return “not supported yet”; no per-display layout; no live
   lock-screen DOM (`applyConstructorLayout` rejects `doc.screen === "lock"`).
3. **Persistence is localStorage-only.** No `~/.config/infinityos/domicile/layout.json`,
   no versioned migration, no file import/export path beyond browser download.
   A profile clear or storage quota loss loses the layout.
4. **No validation panel.** Unsupported actions/nodes only surface at runtime
   via toast. There is no “problems” list, no per-action capability matrix, no
   “test layout” mode.
5. **No per-display layout.** `workArea` receives the display but the doc is
   global; multi-monitor users cannot pin a layout to the laptop vs external.
6. **Lock themes are settings patches, not live DOM.** The constructor can
   save a lock theme, but live lock rendering still uses `LockScreen` and the
   `lock*` settings, not arbitrary constructor nodes.
7. **Accessibility/keyboard.** Buttons are tabbable, but focus trapping in
   popovers/menus and screen-reader labels for generated nodes need a pass.
8. **Import/export schema.** `serialiseDoc`/`parseDoc` are good, but there is no
   public schema version, migration, or signature. Add `schema: 1`, `app:
   "infinityos-shell"`, `minShellVersion`.

### 8.3 Minimal implementation phases

**Phase 0 — truth in the editor (1–2 days)**
- Add a `live`/`preview` badge to the constructor top bar.
- Mark demo-only preview actions with a small “preview” chip.
- Disable unsupported live actions in the property inspector and show why.

**Phase 1 — durable persistence (2–3 days)**
- Add `layout.json` under `~/.config/infinityos/domicile/` via
  `domicile.files.write`; keep localStorage as a cache.
- Version the document (`schema: 1`), add migration for old drafts.
- Add “Save to file”, “Load from file”, “Reset to native”.
- On startup, validate the file; on failure show a one-time notice and fall
  back to native.

**Phase 2 — live data parity (4–6 days)**
- Feed weather from the widget/monitor data instead of `21°`.
- Render real popover contents: notifications, calendar, volume, network,
  battery; keep the closed action set.
- Use the real app catalog in the live launcher and filter by app name/icon.
- Add a capability matrix and runtime warnings for unsupported actions.

**Phase 3 — multi-display + lock (4–6 days)**
- Add `display: "primary" | "all" | display-name` to the doc metadata and a
  display selector in the top bar.
- Mount one `ConstructorLiveLayout` per display or constrain zones to the
  selected work area.
- Either support live lock DOM via `LockScreen` slots or explicitly scope the
  constructor’s lock target to settings-only and label it.

**Phase 4 — quality gates (2–3 days)**
- Add a “Validate” button that walks nodes/actions and lists problems.
- Add screenshot/golden tests for library nodes and templates.
- Add a keyboard-only test: Tab/Shift+Tab, Enter/Space, Escape, arrow nudge,
  multi-select, undo/redo.
- Add an import/export round-trip test with a 500 KB document and malformed
  input.

**Definition of done:** a saved layout survives a reboot, applies on the
selected display, every visible button works in live mode, unsupported
operations are rejected in the editor, and the native shell remains a
one-click fallback.

---

## 9. Companions and sounds diagnosis

### 9.1 Companions: what the code does

- `CompanionDesktopLayer` creates a transparent same-origin/ cross-origin
  iframe at `http://127.0.0.1:8787/companion/companions.html`.
- It adds a native hit layer (`companion-hits`) and a chat iframe. The scene
  itself is Canvas 2D (`companions.html` uses `getContext('2d')`), not WebGL.
- It warms the local backend, retries the frame up to 4 times
  (1.2/2.5/5/10 s), and shows CPU-only fallback orbs after 5 s if no ready
  message arrives.
- It accepts ready/state messages from the frame source only; it does not
  require same origin.

### 9.2 Ranked possible causes on a laptop

1. **Backend not running / wrong port.** `COMPANION_URL` is hardcoded to
   `127.0.0.1:8787`. If the supervisor did not start (missing
   `~/.config/infinityos/server.autostart`, port occupied, Python import
   error), the iframe is a 404/connection error and only the fallback orbs
   appear. Check the URL directly.
2. **Multi-monitor virtual viewport.** The scene covers the whole shell page.
   Pets are spawned in `B = {l,t,r,b}` of the iframe viewport and can be on the
   external output or the gap. A user looking only at the laptop panel may see
   none. This is consistent with the code; verify by disabling the external
   output or setting the laptop as primary.
3. **Scale / DPR.** `companions.html` caps DPR at 1.5 in embed mode
   (`DPR = min(embed-desktop ? 1.5 : 2, devicePixelRatio)`), while
   `syncHits` maps with `box.width / innerWidth`. A fractional scale mismatch
   moves the hit circles relative to the drawn pets; the scene can look empty
   if the hit layer covers it. Check at 100% scale and at the laptop's native
   scale.
4. **Settings not actually enabled.** `companionEnabled` defaults false;
   `shell_options` can override it; the customization status chip reads
   “off”. Check the toggle and the status text.
5. **Iframe blocked/blank.** A cross-origin frame policy, a proxy, or a
   content blocker can leave the frame without `ready`. The 5 s fallback then
   shows orbs; the real scene never replaces them. Check the backend response
   headers and the session console.
6. **Reduced motion.** The hit layer switches to a 250 ms interval; the scene
   still renders, but pets move slowly. Not a “missing” cause.
7. **Saved species/count invalid.** `companionSpecies` is only trimmed, not
   validated against the page's species list. An old/unknown species id can
   produce no pets. Reset to `mix` and count 6–8.

### 9.3 Companion diagnostic commands (laptop)

```sh
# Backend and companion asset
curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8787/companion/companions.html
curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8787/api/health
ls -l ~/.config/infinityos/server.autostart
tail -n 120 /tmp/infinityos-shell-server.log

# Session / frame / GPU
tail -n 200 /tmp/domicile-session.log
journalctl -b --no-pager -n 300 | grep -Ei 'domicile|drm|gpu|swiftshader|llvmpipe|companion'
grep -E 'DOMICILE_ENGINE_ARGS|DOMICILE_SOFTWARE' /tmp/domicile-session.log

# Display layout and scale
# (use the display names from Settings -> Monitors)
grep -R "scale\|position\|output" -n ~/.config/infinityos/domicile/config.json 2>/dev/null

# Settings state: open Customization -> Companions and read the status chip.
# In the shell preview/DevTools, check:
#   localStorage['infinityos.domicile.settings.v2']
#   -> companionEnabled, companionSpecies, companionCount
```

### 9.4 Sounds: what the code does

- `ShellSounds` synthesizes presets with Web Audio (`soft/pop/chime/click`) or
  plays a user data URL in an `Audio` element.
- `installUiClicks` delegates clicks on buttons/role=button/dock/panel/launcher
  tiles, skipping inputs and `.window-button`.
- `wm.ts` calls `sounds.play()` on window open/close/minimize/maximize/restore.
- `applySettings` feeds the current `Settings` snapshot to the sound engine.
- Defaults: `soundEnabled: false`, `soundVolume: 60`, every event has a preset.

### 9.5 Ranked possible causes of “no sound after enabling”

1. **Master switch/volume.** `soundEnabled` false or `soundVolume` 0. The
   customization Test buttons call `preview()` with `force = true`, so they
   should still sound; if they don't, the problem is audio output or
   AudioContext, not the master switch.
2. **AudioContext suspended / no user activation.** The context is created on
   the first `play()`. A window event caused by autostart or a keyboard launch
   may not carry a transient user activation; Chromium keeps the context
   suspended. UI clicks later resume it, so click sounds may work while window
   sounds are silent or delayed.
3. **Wrong default sink / muted PipeWire.** `pactl` may point at HDMI without
   speakers, a disconnected Bluetooth sink, or a muted sink. The shell does
   not check the sink before playing.
4. **Custom file invalid or too large.** A non-audio data URL or a file whose
   `Audio.play()` rejects is silently ignored (`catch` in `sounds.ts` 99–102).
   The UI shows the file name but no error.
5. **localStorage quota.** A 1.5 MB audio file becomes ~2 MB base64; the
   settings save swallows the quota error, so the file appears selected for the
   session and disappears after restart.
6. **Preset `none` for the event.** The master switch can be on while
   `soundEvents.uiClick` is `none` or the custom slot is empty and the preset
   is none.
7. **Output server not running.** PipeWire/WirePlumber/PulseAudio not active;
   `pactl` works but no device.
8. **Volume very low.** Preset gains are 0.05–0.14 × 0.6 ≈ 0.03–0.08; on a
   low-gain sink this is quiet. Compare with `pactl set-sink-volume` at 100%.

### 9.6 Sound diagnostic commands (laptop)

```sh
pactl info
pactl list short sinks
pactl get-sink-volume @DEFAULT_SINK@
pactl get-sink-mute @DEFAULT_SINK@
wpctl status
systemctl --user status pipewire wireplumber
journalctl --user -b -u pipewire -u wireplumber --no-pager -n 120

# Test the shell audio path
# 1. Customization -> Sounds -> master on, volume 80, every event "chime".
# 2. Click "Test" for uiClick and windowOpen.
# 3. Open/close a window; click a dock icon.
# 4. If Test works but window sounds do not, the issue is user activation /
#    AudioContext timing, not the sink.
```

### 9.7 Proposed fixes

**Companions**
- Resolve the backend origin from one constant, not a hardcoded URL; expose a
  health check in Customization → Companions.
- Add `companionDisplay` and clamp spawn/hit coordinates to that display.
- Accept companion commands from the frame's verified origin/source, not
  `location.origin`.
- Add a visible “scene loaded / falling back / backend offline” status in the
  companion settings card.
- Lazy-load RAG/chat assets after the desktop scene is ready.

**Sounds**
- Prewarm the `AudioContext` on the first `pointerdown`/`keydown` at document
  capture; call `resume()` there. Keep one context.
- For custom files, decode to an `AudioBuffer` and report decode/play errors in
  the UI instead of a silent `catch`.
- Add notification/lock/OSD/error sound events; add output-device selection or
  at least show the current default sink.
- Add a “Test output” button that plays a short tone and reports the sink and
  context state.
- Close the context in `ShellSounds.destroy()`.

---

## 10. Fix order

1. **P0-1 installed idle defaults** — security, one postinstall change + verifier.
2. **P1-1 user units** — add the missing target or change `WantedBy`, enable
   Hub/tasks/portal/IME deliberately, add verifier checks.
3. **P1-2 monitor UID** — one cached `id -u`, both readers.
4. **P1-3/P1-4 backend caches** — ZIM LRU + HLS reaper + job pruning.
5. **P1-5/P1-6 companion origin + display** — unblocks commands and laptop
   visibility.
6. **P1-7 monitor daemon cost** — increase intervals, split full/panel writes.
7. **P1-8 accessibility** — high contrast/font scale/screen reader.
8. **P2-4/P2-5 lifecycle** — PerformanceAdvisor destroy + polling guards;
   then `node tests/soak.mjs` should pass.
9. **P2-1 dead launcher setting** and P2-2/P2-3 notification bounds.
10. **P2-8/P2-9/P2-10/P2-12 service/firewall/polkit/oomd polish.**
11. **Constructor phases** (§8) after the P0/P1 system work.

---

## 11. What to collect on the laptop

Run these in the live/installed session. Attach the outputs to a bug report;
do not paste secrets (the API token is not printed by these commands).

```sh
# 1. Session and backend
cat /proc/cmdline
/usr/local/bin/infinityos-is-live; echo "is-live=$?"
systemctl --user --failed
systemctl --failed
systemctl --user status infinity-monitor infinityhub infinityos-tasks \
  infinityos-portal-settings ime polkit-agent xembedsniproxy
journalctl --user -b --no-pager -n 300
journalctl -b --no-pager -n 500 | grep -Ei 'domicile|drm|gpu|pipewire|wireplumber|bluetooth|NetworkManager|companion'
tail -n 200 /tmp/domicile-session.log
tail -n 200 /tmp/infinityos-shell-server.log
tail -n 100 /tmp/infinityos-autostart.log

# 2. Resource monitor
id -u
ls -l /run/user/$(id -u)/infinity-monitor.json /run/user/$(id -u)/infinity-panel.json
head -c 600 /run/user/$(id -u)/infinity-panel.json; echo
systemctl --user status infinity-monitor
journalctl --user -b -u infinity-monitor --no-pager -n 120

# 3. Companion
curl -sS -o /dev/null -w 'companion=%{http_code}\n' \
  http://127.0.0.1:8787/companion/companions.html
curl -sS -o /dev/null -w 'health=%{http_code}\n' http://127.0.0.1:8787/api/health
ls -l ~/.config/infinityos/server.autostart
# Open Customization -> Companions and note the status chip.
# Toggle off/on 3 times; note whether the scene or fallback orbs appear.

# 4. Sound
pactl info
pactl list short sinks
pactl get-sink-volume @DEFAULT_SINK@
pactl get-sink-mute @DEFAULT_SINK@
wpctl status
systemctl --user status pipewire wireplumber
# Test buttons in Customization -> Sounds; then window open/close.

# 5. Display / scale / GPU
journalctl -b --no-pager | grep -Ei 'swiftshader|llvmpipe|virgl|nvidia|amdgpu|i915'
grep -E 'DOMICILE_ENGINE_ARGS|DOMICILE_SOFTWARE' /tmp/domicile-session.log

# 6. Security / system
systemctl status infinityos-firewall
sudo nft list ruleset
sudo -l
ls -l /etc/sudoers.d
cat /etc/infinityos/domicile.json
systemd-analyze blame | head -30
df -h / /boot /boot/efi 2>/dev/null
lsblk -f
free -h
```

For a shell-only visual bug, also run the repo preview in a desktop browser
(Chromium) and capture the DevTools console/Network log; the preview uses the
same `shell.js`/CSS with fake `<app>`/`<webview>`.

---

## 12. Artifacts and reproducibility

### Added by this audit

| File | Purpose |
|---|---|
| `tests/soak-surfaces.soak.ts` | Happy-dom mount/unmount soak for constructor, settings, customization, companion, file picker, mini-player, full shell, SettingsStore subscriptions. |
| `tests/soak.mjs` | Builds the soak file and runs it with `node --expose-gc --test --test-force-exit`, `SOAK_STRICT=1`. |
| `docs/AUDIT-SHELL-SYSTEM-2026-12-10.md` | This report. |

### Run

```sh
cd C:\Users\infinity\Desktop\infinityos-wt\infinityos-shell\experiments\domicile
npm test                 # normal suite; does not include the full-shell soak
node tests/soak.mjs      # strict soak; currently fails on full-shell retention
```

The strict soak is expected to fail on the current tree because of P2-4.
After adding `PerformanceAdvisor.destroy()` and the polling guards, it should
pass. The six isolated surfaces already pass with <30 KiB/cycle noise.

### Limitations

- No real Domicile/Wayland/GPU/PAM/audio devices on the Windows audit host.
  Hardware behavior is inferred from code, profile files and the build
  verifier; it is not claimed as tested here.
- The ISO was not rebuilt or modified.
- The live laptop's exact package set/ISO hash was not available; findings use
  the current `arch-new-engine-final` profile and the repo overlay.
- The worktree was edited concurrently during the audit; line numbers may
  shift. Use function names when applying patches.
