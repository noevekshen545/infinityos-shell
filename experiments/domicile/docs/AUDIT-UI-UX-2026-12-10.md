# InfinityOS Domicile — UI/UX, customization, constructor, companions and interface sounds

**Audit date:** 2026-12-10  
**Audited tree:** `C:\Users\infinity\Desktop\infinityos-wt\infinityos-shell\experiments\domicile`  
**Scope:** read-only audit. No production shell file was changed and no ISO was rebuilt.  
**Method:** source trace, DOM/CSS/layer audit, settings coverage extraction, baseline test run (`npm test`: 243/243 pass), comparison of `dist/shell.js` with the shipped ISO bundle.

---

## Executive summary

1. **Interface sounds are wired, but the feature is effectively undiscoverable and fragile.**
   - `soundEnabled` is **false by default** (`core.ts:1095`), and the Settings "Test" button deliberately bypasses the master switch (`sounds.ts:57`, `customization.ts:3679`). A user can test a sound, close Settings, click the shell and hear nothing — the most likely explanation of “sounds do not work”.
   - There is **no fallback when Web Audio is unavailable or blocked**. `ShellSounds` returns silently if `AudioContext`/`webkitAudioContext` is missing (`sounds.ts:152-169`), and it schedules oscillators before `resume()` resolves.
   - A **custom sound overrides the selected preset even when the preset is “none”** (`sounds.ts:97-107`). Choosing “none” or another preset appears broken until the custom file is cleared.
   - Audio errors are swallowed (`audio.play().catch(() => undefined)`), and a closed `AudioContext` can throw `InvalidStateError` from a click handler, which the shell supervisor may treat as a crash-worthy unhandled error.
   - There is no diagnostic showing `AudioContext.state`, selected sink, last event or last error. WebKitGTK + PipeWire failures are therefore invisible.

2. **Companions are also off by default, and when enabled they are structurally hidden behind every normal window.**
   - `companionEnabled: false` (`core.ts:1180`).
   - The frame is `z-index: 0` and only becomes visible after the cross-origin iframe posts `infinity-companion-ready` (`style.css:12263-12289`, `companion-desktop.ts:455-466`). Any maximized window (`--layer-windows: 1`) covers the pets by design.
   - The “ready” handshake clears the CPU fallback. If the iframe is “ready” but its canvas/scene is blank or frozen, the desktop shows **nothing** and the fallback never appears.
   - Selecting **“Mix” does not reach the desktop scene**: `ensureFrame` passes `species=mix`, but `companions.html` only applies a species when `SP[species]` exists (`companions.html:855-860`). “Mix” is not in `SP`, so the previous localStorage species remains.
   - The laptop’s software-rendering/performance mode **does not directly hide companions**, but it is a strong signal that the full-screen canvas scene may be slow or blank; the host has no watchdog for “ready but no state frames”.

3. **The constructor is no longer a pure demo, but it is still presented as one and is incomplete for production.**
   - The editor is a real model-first builder with undo/redo, import/export, templates, sanitisation and a live bridge. The live runtime applies sanitised declarative nodes and closed actions.
   - Its preview canvas uses **simulated status data** and fake “opened (demo)” actions. Script presets run only in the preview; `constructor-live.ts` never executes widget scripts.
   - It supports **one global layout**, not per-monitor layouts. On a 1366×768 laptop a 1440×900 design is clamped, not proportionally reflowed.
   - Drafts live in `localStorage` only; there is no named layout library, no file-backed layout, and no visible “preview vs live” distinction.

4. **Customization has real coverage gaps, but also some dead or unreachable settings.**
   - `launcherShowRecent` has **no UI and no consumer** — it is dead.
   - `showLayoutIndicator`, `wallpaperHtmlScripts` and `wallpaperPauseOnBattery` exist and are used, but have no Customization UI.
   - Settings search indexes only `DEFINITIONS`; it cannot find custom-only content in Sounds, Companion, Animations, Lock themes, Widgets, Shortcuts or Code.
   - “Reset section” is missing for several custom sections (Companion, Animations, Shortcuts, Widgets), and “Reset all” in Advanced has **no confirmation**.
   - `windowsOverBars` is present, defaults to false, is visible in Windows and applies via `.windows-over-bars`; this part is correct.

5. **Build hygiene finding:** `dist/shell.js` is 10.12 15:19, but the ISO tree still ships `iso/.../domicile/shell.js` from 09.12 20:12. If the laptop boots that ISO, it is running a bundle older than the audited source. Rebuild the ISO for a valid end-to-end comparison (not done in this audit).

---

## 1. Interface sounds — why they do not work

### 1.1 Exact path

```
DEFAULT_SETTINGS.soundEnabled = false              core.ts:1095
DEFAULT_SETTINGS.soundVolume = 60                 core.ts:1096
DEFAULT_SETTINGS.soundEvents = {...}              core.ts:1097-1104
DEFAULT_SETTINGS.soundCustom = {...}              core.ts:1105-1112

CustomizationCenter.soundsSection()               customization.ts:3574-3715
  master checkbox  -> settings.set({soundEnabled}) 3581-3584
  volume range     -> settings.set({soundVolume})  3585-3588
  event select     -> settings.set({soundEvents})  3595-3610
  file input       -> FileReader.readAsDataURL    3644-3670
  Test button      -> tester.preview(event)       3672-3681

SettingsStore.set()                               core.ts:2203-2217
  merges patch, save(), notifies listeners

shell.ts subscription                             shell.ts:1157-1158
  -> applySettingsWithThemeWipe()                 shell.ts:2215-2232
  -> applySettings()                              shell.ts:2767
  -> this.sounds.applySettings(settings)          shell.ts:2785

ShellSounds construction                          shell.ts:631
ShellSounds.installUiClicks(this.desktop)         shell.ts:837

ShellSounds.installUiClicks()                     sounds.ts:65-88
  click capture on #desktop
  excludes .window-button, [data-sound='none']
  excludes input/textarea/select/contenteditable
  requires button/[role=button]/.dock-button/
           .panel-button/.launcher-tile/.wide-button/
           .custom-nav-item
  -> this.play("uiClick")

ShellSounds.play()/emit()                         sounds.ts:49-108
  if (!force && !soundEnabled) return
  35 ms throttle per event
  if soundCustom[event] !== "" -> new Audio(dataUrl).play()
  else preset = soundEvents[event]; if "none" return
  else playPreset()

ShellSounds.playPreset()                          sounds.ts:110-150
  ensureContext()
  createOscillator/createGain, schedule at currentTime+0.004
  chime adds a second oscillator at 1320 Hz

Window lifecycle:
  wm.ts:2568  windowRestore
  wm.ts:2765  windowClose
  wm.ts:2814  windowOpen
  wm.ts:2834  windowMinimize
  wm.ts:2882  windowMaximize/windowRestore
  wm.ts:2982  windowMaximize/windowRestore (fullscreen path)
```

### 1.2 Suspected defects, checked individually

| Suspect | Verdict | Evidence / consequence |
|---|---|---|
| Settings not applied | **No** | `shell.ts:1158` subscribes to every settings change; `shell.ts:2785` calls `sounds.applySettings`. The customization test instance is separate and refreshed before preview. |
| Default off | **Yes, primary** | `core.ts:1095`. First boot has no sound and no prompt. Test button force-plays (`preview()`), so test works while the shell stays silent. |
| Delegated listener missing | **No** | `installUiClicks` is installed on `this.desktop` with capture (`sounds.ts:86`). It covers windows, chrome, launcher and overlays because all are descendants of `.desktop`. |
| Capture/bubbling | **Works** | Capture runs before target handlers; a `stopPropagation()` inside a button does not prevent it. |
| Selector exclusions | **Partial** | `.window-button` is deliberately excluded to avoid double sounds. Non-button clickable `div`s and `<a>` elements outside the listed classes produce no click sound. Clicks inside app iframes never reach the parent document. |
| Volume | **Works** | `soundVolume / 100`; normalised 0–100 (`core.ts:2075`). At 0 the preset gain becomes 0.0001 (effectively silent) and custom audio volume is 0. |
| Preset “none” | **Bug** | `emit()` checks `soundCustom` **before** `soundEvents` (`sounds.ts:97-107`). A previously chosen custom file keeps playing even after the event is set to “none”. |
| Custom data URL | **Fragile** | 1.5 MB file limit (`customization.ts:3648`), data URL stored in localStorage. `SettingsStore.save()` swallows quota errors (`core.ts:2267-2273`), so a large sound can appear to work until reload and then vanish. `audio.play()` errors are swallowed. |
| `AudioContext` suspended/not resumed | **Real risk** | `ensureContext()` calls `resume()` but does not await it (`sounds.ts:152-169`). Oscillators are scheduled immediately. If the context is still suspended, the first event may be lost or clipped. A context in a non-`suspended` failure state (WebKit can report `interrupted`) is never resumed. |
| `AudioContext` closed | **Crash risk** | `playPreset()` has no `try/catch`; `createOscillator()` on a closed context throws. The supervisor (`shell-supervisor.ts:127-152`) reloads on unhandled errors unless the message matches its ignore list. |
| WebKit autoplay policy | **Likely on WebKitGTK** | A new `AudioContext` created inside a delegated click should be allowed, but window-open sounds triggered after an async app launch may not be. There is no unlock-on-first-gesture and no fallback. |
| Audio backend / PipeWire | **Possible** | WebKitGTK plays through GStreamer → PipeWire/PulseAudio. If the GStreamer sink is missing or the default sink is muted, `AudioContext` exists but is silent. No diagnostic surfaces this. |
| `none`/custom precedence | **Same bug as above** | UI offers “Silent” and a separate “Clear” button, but selecting “Silent” does not clear the custom mapping. |
| Custom audio format | **Silent failure** | `accept="audio/*"` accepts codecs WebKitGTK may not decode. The `Audio.play()` rejection is discarded. |

### 1.3 Ranked likely causes

1. **Master switch off by default** (`core.ts:1095`), combined with a Test button that bypasses it. This alone explains “the test works but normal sounds do not”.
2. **The custom-file mapping wins over “none” and over preset changes.** Users who tried a custom file once cannot silence or replace that event without pressing “Clear”.
3. **Web Audio is unavailable or suspended in the WebKitGTK session.** No fallback and no status; the feature is indistinguishable from “off”.
4. **The click listener is narrower than the UI.** Buttons work; clickable non-button surfaces, app iframes and titlebar buttons do not. This makes coverage feel random.
5. **Storage quota / codec failure is silent.** A custom sound may play once and disappear after reboot, or never play at all with no error.
6. **Closed/interrupted AudioContext** can silently drop events or trigger supervisor reload.

### 1.4 Robust fix (proposal, no production edit)

**A. Make sound state explicit and unlock audio on the first real gesture.**

```ts
// sounds.ts (proposed)
private context: AudioContext | null = null;
private unlocked = false;
private lastError = "";

unlock(): void {
  if (this.unlocked) return;
  this.unlocked = true;
  void this.ensureRunningContext().catch((error) => {
    this.lastError = error instanceof Error ? error.message : String(error);
  });
}

private async ensureRunningContext(): Promise<AudioContext> {
  const Ctor = audioContextConstructor();
  if (Ctor === undefined) throw new Error("Web Audio is unavailable");
  if (this.context === null || this.context.state === "closed") {
    this.context = new Ctor();
  }
  if (this.context.state !== "running") {
    await this.context.resume();
  }
  if (this.context.state !== "running") {
    throw new Error(`AudioContext is ${this.context.state}`);
  }
  return this.context;
}
```

Install `unlock()` once from the shell:

```ts
// shell.ts, next to installUiClicks
const unlock = (): void => this.sounds.unlock();
document.addEventListener("pointerdown", unlock, { capture: true, once: true });
document.addEventListener("keydown", unlock, { capture: true, once: true });
```

`playPreset` should become async and schedule **after** resume:

```ts
private async playPreset(preset, volume): Promise<void> {
  try {
    const context = await this.ensureRunningContext();
    const start = context.currentTime + 0.01;
    // ...create/schedule...
  } catch (error) {
    this.lastError = String(error);
    this.playFallback(preset, volume); // see 1.5
  }
}
```

**B. Fix precedence and add an explicit custom/override state.**

- In `emit()`, resolve `preset` first. If `preset === "none"`, return before looking at `soundCustom`.
- When the user changes an event's preset, either clear `soundCustom[event]` or show a “Custom file overrides this preset” badge and disable the preset select until Clear.
- When the user chooses “Silent”, clear the custom mapping automatically (or offer “Silent + keep file” only as an advanced action).

**C. Surface save and playback failures.**

- `SettingsStore.set()` should return a boolean or emit a `storage-error` event when `save()` fails; `CustomizationCenter` should notify “Sound saved for this session only — storage is full”.
- `audio.play().catch(error => this.report(error))` should store/report the last error.
- Reject files whose MIME/type is not decodable: preflight with `audio.canPlayType(selected.type)` or `AudioContext.decodeAudioData` before storing.

**D. Add a real diagnostic row in Sounds.**

Suggested display:

```
Engine: Web Audio / Audio fallback / unavailable
AudioContext: running | suspended | interrupted | closed | none
Sample rate: 48000 Hz
Volume: 60% (effective gain 0.60)
Sink: <pactl default sink> (<wpctl volume>)
Last event: uiClick at 14:32:05.120
Last error: —
[Play preset] [Play fallback] [Copy diagnostics]
```

- Sink information must come from the backend (`/api/system/audio`), because Web Audio does not expose the active sink in WebKit.
- Add `ShellSounds.diagnostics()` returning `{enabled, volume, contextState, sampleRate, lastEvent, lastError, fallbackActive}`.
- Add a `data-sound-diagnostic` button in the Sounds section that runs both the Web Audio preset and the `Audio` fallback, so the user can tell whether the failure is Web Audio or the system sink.

**E. Broaden click coverage safely.**

- Prefer an explicit `data-ui-sound` attribute on interactive components, with the current selector list as fallback.
- Add `a[href]` and common shell classes (`.desktop-icon`, `.widget-button`, `.settings-tab`) if the product wants click feedback there.
- Keep `.window-button` excluded (lifecycle sounds already cover them).
- Document that clicks inside app iframes are intentionally silent.

### 1.5 Fallback that does not depend on Web Audio

Use tiny embedded WAV data URLs (or generate them once into `Blob` URLs) and play them through `HTMLAudioElement`:

- 22,050 Hz, 16-bit mono, 40–180 ms → roughly 2–8 KB per preset before base64.
- Four presets: soft (520→380 Hz sine), pop (660→330 Hz), chime (880 Hz + 1320 Hz), click (1200 Hz square, 15 ms).
- Pre-create a small pool of `Audio` elements per preset (2–3) and reset `currentTime = 0` before `play()`, so rapid clicks overlap instead of cutting each other off.
- Keep volume as `soundVolume / 100`.
- If `data:` media is blocked by CSP, use `blob:` URLs created from the same bytes; if both are blocked, show the diagnostic rather than failing silently.

Important: the fallback still needs a user gesture on WebKit. The first `pointerdown`/`keydown` unlock above covers it.

### 1.6 Diagnostic test plan

**Unit tests (`tests/sounds.test.ts`, proposed):**

1. `soundEnabled: false` → `play("uiClick")` creates no `AudioContext` and no `Audio`.
2. `preview("uiClick")` → plays even when the master switch is off.
3. `soundVolume: 0` → gain is 0 (or fallback volume 0); `100` → 1.
4. `soundEvents.uiClick = "none"` and `soundCustom.uiClick = dataUrl` → **no playback** (regression test for the precedence bug).
5. `soundCustom.uiClick = dataUrl` and preset `soft` → exactly one `Audio` element with that URL, volume 0.6.
6. `AudioContext` constructor throws / is undefined → fallback `Audio` is used and `diagnostics().fallbackActive === true`.
7. `AudioContext.state === "suspended"` → `resume()` is awaited before `createOscillator`.
8. `AudioContext.state === "closed"` → no throw, fallback plays, `lastError` is set.
9. Click delegation: button inside `.desktop` triggers; click on `<input>` does not; `.window-button` does not; a button calling `stopPropagation()` still triggers because of capture.
10. Throttle: two `play("uiClick")` within 35 ms produce one sound.

**Integration/VM tests:**

- Chrome/Chromium and WebKitGTK, PipeWire sink present, HDMI and USB headphone.
- First boot with sounds off → enable → click dock/panel/launcher → hear click; open/close/minimize/maximize/restore a window → hear each event.
- Set event to “Silent”, with and without a custom file → silence in both cases.
- Choose a custom WAV, then an MP3, then an unsupported codec → only supported files play; failures are visible.
- Reboot → custom file survives, or the UI reports that it could not be saved.
- Suspend/resume the laptop, switch audio sink, unplug headphones → sounds recover without restarting the shell.
- Trigger a closed `AudioContext` (if reproducible) → no shell reload.

### 1.7 Laptop commands

See section 7.

---

## 2. Companions not showing on the laptop

### 2.1 Rendering path

```
DEFAULT_SETTINGS.companionEnabled = false          core.ts:1180
DEFAULT_SETTINGS.companionCount = 8               core.ts:1185
DEFAULT_SETTINGS.companionSpecies = "mix"         core.ts:1184

applySettings()                                   shell.ts:2767
  -> syncCompanionWindow(settings)                shell.ts:3222
  -> CompanionDesktopLayer.sync(settings)         companion-desktop.ts:218

sync():
  if (!companionEnabled) { stop(); return; }      223-227
  startBackendWarm()                              231
  ensureFrame(settings)                           233
  ensureLayers()                                  234
  start()                                         235
  scheduleFallback(settings)                      236

ensureFrame():
  URL = http://127.0.0.1:8787/companion/companions.html
        ?embed=desktop&quiet=...&ai=...&agent=...
        &species=...&count=...#same params
  insert <iframe class="companion-desktop-frame"> before desktop icons
  signature change -> frame.src = url, ready = false

iframe page:
  head script applies embed class from query OR hash   companions.html:13-33
  announce() posts {type:"infinity-companion-ready", embed:"desktop"}
                                                        companions.html:533-550
  desktop scene posts {type:"infinity-companion-state", pets:[...]}
                                                        companions.html:2595-2610

host:
  onMessage -> ownsSource() -> embed === "desktop"
            -> markReady() + applyRemoteState()      companion-desktop.ts:183-205
  markReady() adds .ready, clears fallback, syncs hits
                                                        companion-desktop.ts:455-466
  syncHits() uses remoteWidth/remoteHeight and
  frame.getBoundingClientRect() to place hit circles
                                                        companion-desktop.ts:670-767

CSS:
  .companion-desktop-frame { position:fixed; inset:0;
    z-index:0; opacity:0; visibility:hidden; }
  .companion-desktop-frame.ready { opacity:1; visibility:visible; }
                                                        style.css:12263-12289
  .companion-hits { position:fixed; inset:0; z-index:0; }
                                                        style.css:12294-12300
  .companion-fallback { position:fixed; inset:0; z-index:0; }
                                                        style.css:13492-13498
```

Key consequence: the frame is **below** `.wm-host` (`--layer-windows: 1`, `.wm-host { z-index: var(--layer-windows, 1) }`, `style.css:1491-1493`). Any normal window covers the pets. This is intentional (“pets live behind windows”), but it is also the most common reason a user says “companions are not showing” while a browser or terminal is maximized.

### 2.2 Likely causes on a 1366×768 AMD laptop

Ranked by likelihood:

1. **Companions are disabled.** Default is false. Check the toggle and the stored settings. A settings reset/import can also turn them off.
2. **A maximized or fullscreen window covers them.** The layer is z-index 0, windows are z-index 1+. The user sees the desktop wallpaper only in gaps. `windowsOverBars` does not change this.
3. **The backend/iframe never becomes ready.** `http://127.0.0.1:8787/companion/companions.html` may 404 if the companion files are missing, the backend failed to start, or another service owns 8787. The 5 s fallback should show orbs; if the user does not recognize orbs as companions, it looks like “nothing”.
4. **The iframe is ready but the scene is blank/frozen.** `markReady()` is driven by an early `postMessage`, before the canvas scene proves it can draw. On llvmpipe/software rendering a full-screen canvas at 1366×768×1.5 can be very slow; a fatal Canvas 2D error leaves a transparent frame with `.ready` applied. The fallback was already cleared.
5. **The iframe is blocked by the engine’s cross-origin policy.** The shell is `domicile://shell/`; the companion is `http://127.0.0.1:8787`. If the engine refuses the frame or drops `postMessage`, the frame stays hidden and only the 5 s fallback appears. `console.warn("companion frame not created")` may be the only clue.
6. **“Mix” did not take effect.** `companionSpecies: "mix"` is passed as `species=mix`; the page only applies species when `SP[species]` exists (`companions.html:855-860`). The scene keeps the previous localStorage species. This does not make pets invisible, but it makes the species picker look broken.
7. **The laptop has an external monitor.** The host draws one companion frame for the shell viewport. If the panel/window is on the secondary display but the shell viewport is primary, the pets are on the other screen. There is no per-display companion placement.
8. **Saved off-screen positions.** The companion scene does not persist pet positions in `localStorage` (only `S` settings are saved, `companions.html:710-717`), and `resize()` clamps pets to the bounds (`companions.html:727-734`). This is unlikely to be the cause, but the host has no recenter action if a scene is restored from bfcache or a stale frame.
9. **Settings were not persisted.** `SettingsStore.save()` swallows quota errors (`core.ts:2267-2273`). If the profile is full, `companionEnabled` may revert on reboot.
10. **The scene reserves a 328 px right panel and 88 px top bar that do not exist in desktop embed.** `resize()` sets `B.t = 88` and `B.r = W - (isDesktop() ? 328 : 14)` (`companions.html:727-733`), while `html.embed-desktop .panel`, `.topbar`, `.hud` are `display:none` (`companions.html:375-387`). On 1366×768 the pets live only in x=14..1038, y=88..752 — a 24% empty strip on the right and a 88 px empty strip on top. Pets are visible but clustered away from the right/top edge, which can look like “they are not on my screen” on a small laptop.

### 2.3 Can the software-rendering warning hide companions?

**No, not directly.** The relevant code paths:

- `detectLowPowerShell()` only logs `[shell] low-power mode: <renderer>` and returns a boolean (`shell.ts:14478-14513`).
- `applySettings()` sets `.performance-mode` when the shell is in low-power mode, animations are off, reduced motion is on, or `prefers-reduced-motion: reduce` (`shell.ts:2774-2782`).
- The performance CSS removes backdrop filters, shadows and long animations (`style.css:13277-13348`). It does **not** set `display:none`, `visibility:hidden` or `opacity:0` on `.companion-desktop-frame`, `.companion-hits`, `.companion-fallback` or `.companion-fallback-orb`.
- The companion scene is inside a **separate document**; the parent’s performance CSS does not reach it.
- The only visibility gate is `.companion-desktop-frame.ready` (`style.css:12286-12289`).

So the warning is a **red herring for visibility**, but it is a valid signal that the canvas scene may be too slow or may fail to paint. The missing piece is a host-side watchdog for “ready but no state frames”, not a CSS rule.

### 2.4 Fix plan

**A. Add a real companion diagnostic card (Settings → Companion).**

Show and copy:

```
enabled: true
frame exists: true
frame class: companion-desktop-frame ready
frame src: http://127.0.0.1:8787/companion/companions.html?...
frame rect: 0,0 1366x768
opacity / visibility / z-index: 1 / visible / 0
ready: true
last state age: 320 ms
pets: 8
hits: 8
fallback: none
desktop performance-mode: true
backend HTTP: 200
settings key: infinityos.domicile.settings.v2
```

Implementation: add `CompanionDesktopLayer.diagnostics()` returning `{enabled, frameSrc, ready, readyRepairs, frameRect, petCount, lastStateAge, fallback, hits}`. Record `lastStateAt` in `applyRemoteState()`.

**B. Add “Reset / recenter companions”.**

- A host button that:
  1. reloads the frame with a fresh `_=` URL (already supported by `ensureFrame`),
  2. posts a new `infinity-companion-reset` message,
  3. clears/reclamps the scene’s pets to the current `B` bounds.
- Add a page-side handler:

```js
if (data.type === 'infinity-companion-reset') {
  for (const p of WORLD.pets) {
    p.pos.x = clamp(p.pos.x, B.l + 40, B.r - 40);
    p.pos.y = clamp(p.pos.y, B.t + 40, B.b - 40);
    p.target = { ...p.pos };
    p.vel = { x: 0, y: 0 };
  }
  WORLD.feed?.('Компаньоны вернулись на экран');
}
```

- Also offer “Reset companion settings” (species/count/macros) separately from positions, so a recenter does not destroy preferences.

**C. Add a watchdog and a CSS/SVG fallback.**

- Current `scheduleFallback()` runs once, 5 s after enabling, and is cleared by `markReady()` (`companion-desktop.ts:260-281`, `455-466`). Add a second timer:
  - If `ready` is true but `performance.now() - lastStateAt > 3000`, show the fallback and a toast “Companion scene is not responding”.
  - If the frame has never been ready after 8 s, show the fallback with a short “Companions: backend not ready” note.
- Make the fallback more creature-like than four blurred orbs: a row of small CSS/SVG silhouettes with species colors and names, placed in a safe grid (8–16 items), `pointer-events:none`. This is CPU-only and survives software rendering.
- Consider a “Companions above windows” toggle. Keep it off by default, but it gives laptop users a way to see pets while a browser is maximized. If added, set the layer z-index to 32 (same band as `windowsOverBars`) and keep popovers/overlays above it.

**D. Fix the “Mix” protocol.**

- Pass `mix=1` in the URL when `companionSpecies === "mix"`.
- In `companions.html`, handle:
  ```js
  if (boot.mix === "1") { S.mix = true; }
  else if (typeof boot.species === "string" && SP[boot.species]) { ... }
  ```
- Add a test that `companionSpecies: "mix"` produces a URL with `mix=1` and that the page applies `S.mix = true`.

**E. Stop reloading the whole iframe for small changes.**

- `ensureFrame()` reloads when the signature changes (`companion-desktop.ts:435-452`). Species/count changes therefore discard the scene and respawn pets.
- Use the existing `infinity-companion-configure` message (`companions.html:2527-2548`) for species/count changes; reserve reload for enable/disable and recovery. Debounce count changes by 250 ms.

**F. Fix the desktop bounds.**

- In `companions.html` `resize()`, use the desktop-embed bounds:
  ```js
  const desktop = document.documentElement.classList.contains('embed-desktop');
  B.l = desktop ? 10 : 14;
  B.t = desktop ? 10 : 88;
  B.r = W - (desktop ? 10 : (isDesktop() ? 328 : 14));
  B.b = H - (desktop ? 10 : 16);
  ```
- The desktop `.panel` is hidden by CSS; reserving 328 px for it is wrong and wastes the right quarter of a 1366×768 screen.

**G. Add size/scale and per-display controls.**

- Add `companionSize` (0.6–1.6) and `companionPlacement` (`all`/`primary`/`active`) to `Settings`.
- Pass `size` and `display` in the URL; the scene applies `S.size` and positions pets within the selected display bounds.
- On a single 1366×768 laptop, this lets users shrink pets so they do not overlap the whole desktop.

### 2.5 Companion test plan

1. Enable companions from Settings → Companion; confirm the frame exists, `.ready` appears, and at least one `.companion-hit` is created.
2. Disable/enable 5 times; confirm no stale frame, no duplicate hits, no permanent `opacity:0`.
3. Maximize a window; confirm pets are intentionally hidden; enable “above windows” (if added) and confirm pets appear above normal windows but below popovers and dialogs.
4. Kill the backend; confirm the 5 s fallback appears, and the diagnostic shows HTTP 000/404.
5. Block the iframe (simulate with a devtools request block); confirm fallback and a visible error, not a blank desktop.
6. Set “Mix”, then a single species, then “Mix” again; confirm the scene changes each time (regression for the `species=mix` bug).
7. Set count 1, 8, 16; confirm no full-frame reload/flicker.
8. Drag a pet, change resolution to 1366×768, press “Recenter”; confirm the pet is clamped on-screen.
9. Run on llvmpipe (`LIBGL_ALWAYS_SOFTWARE=1` or the CPU graphics boot entry); confirm the fallback appears if the scene cannot paint, and the desktop remains responsive.
10. Lock/unlock; confirm `setPaused` stops the scene and resumes it.

---

## 3. Constructor — demo vs production

### 3.1 Current architecture

| Part | File | What it does |
|---|---|---|
| Editor overlay | `shell-constructor.ts` | Library, layers, canvas, drag/resize, inspector, undo/redo, templates, import/export, lock themes |
| Model / schema | `shell-constructor-model.ts` | `ScDoc` version 1, sanitisation, node tree, ids, CSS/props validation |
| Live runtime | `constructor-live.ts` | Renders a sanitised `ScDoc` to DOM; closed action bridge; never executes widget scripts |
| Live bridge | `shell.ts` (`applyConstructorLayout`, `constructorLayoutAction`, `constructorLiveSnapshot`) | Applies layout to the real shell, routes actions, feeds real status |
| Settings | `core.ts` (`constructorLayoutEnabled`, `constructorLayoutJson`) | Opt-in live application |
| Entry points | `inspector.ts` (`openConstructor`), desktop/macOS menu | No developer-mode gate |

### 3.2 What is still demo / fake / gated

| Item | Where | Status | Risk |
|---|---|---|---|
| Simulated status data | `shell-constructor.ts:159-174`, `898-930`, `2056-2260` | Fake Wi-Fi, battery, volume, brightness, media, notifications, weather | Editor preview only; can be mistaken for live data |
| “Demo” app/settings/lock/screenshot actions | `shell-constructor.ts:5017-5023`, `5172-5191` | Toast only | The user clicks a button in the preview and nothing real happens |
| Demo launcher | `shell-constructor.ts:730`, `1833`, `1941` | Static `LAUNCHER_APPS` list | Looks like a real launcher but is not backed by the catalog |
| Script editor / custom JS | `shell-constructor.ts:5052-5080` | Runs only in the preview sandbox | Live runtime ignores scripts; WYSIWYG is false |
| Live apply | `shell-constructor.ts:1328-1394`, `shell.ts:2256-2296` | Real, opt-in, 500 KB limit | Good foundation; no per-display and no named layouts |
| Import/export | `shell-constructor.ts:6567-6643` | JSON file, sanitised | Good; no automatic version migration beyond `version:1` |
| Undo/redo | `shell-constructor.ts:6417-6452` | In-memory, 80 entries | Lost when the editor closes |
| Lock themes | `shell-constructor.ts:1396-1440`, `constructor-themes.ts` | Saved to localStorage, applied to lock | Real, but localStorage-only |
| Developer mode | `customization.ts` (`developerEnabled`) | Hides code/extensions, not constructor | Constructor is visible to everyone via Inspector/menu |

### 3.3 Minimal productionization plan

**Keep**

- `ScDoc` model + `sanitiseDoc()` as the single trust boundary.
- `constructor-live.ts` closed action bridge; it is the right security model.
- Editor library, layers, drag/resize, undo/redo, templates, JSON import/export.
- Live apply opt-in and the “Revert layout” path.
- Lock theme save/apply flow.

**Hide / relabel**

- Put the simulation panel under “Preview data” (collapsed by default) and label the canvas `DESIGN PREVIEW`.
- When the editor is opened from the live shell (`layout` bridge present), route preview button clicks through `layout.action()` and show real effects. When no bridge is present, show a persistent “Preview only — actions are simulated” banner.
- Remove “(demo)” from production paths; use “Preview” once, not a toast per click.
- Put the script editor and custom JS behind `developerMode`, or clearly mark “Preview only; not applied to the live shell”. Do not implement arbitrary live JS.
- Disable “Lock screen” theme actions while in Shell mode (already partially enforced) and vice versa.

**Persist**

- Keep the draft in localStorage, but add:
  - a schema/version migration (`version: 1` → future);
  - named layout entries with `{id, name, updatedAt, doc}` instead of one draft;
  - a file-backed copy under `~/.config/infinityos/domicile/layouts/` via `ShellApi` for backup/export and cross-profile recovery;
  - flush on `visibilitychange`/`beforeunload` in addition to the 350 ms debounce.
- Store the last template, zoom, grid/snap and panel state (already partly in `PREFS_KEY`).

**Validate**

- Run `sanitiseDoc()` on load, import, and every live apply (already done in `shell.ts:2679`).
- Enforce `MAX_LIVE_LAYOUT_BYTES` at the UI and the bridge (already 500 KB; add a friendly error with the actual size).
- Validate per-display geometry: reject/clamp nodes outside every display; warn when a node is only visible on one monitor.
- Validate action names against the closed set; show “not supported” in the editor before apply.
- Reject remote `url()`/`@import` in extra CSS unless explicitly allowed; document the CSP.
- Validate that `doc.screen` matches the current target; already done on import.

**Live apply**

- Support **per-display layouts**: `doc.displays: { [name]: ScDoc }` or a `display` field per root zone. The live `workArea(display)` already accepts a display; use it.
- On monitor hotplug/resolution change, re-clamp and reflow instead of keeping the old absolute coordinates.
- Add a “Preview on this monitor” selector (primary/active/all) in the editor.
- Add a visible “Applied” badge and a “Revert” button in the panel, not only inside the constructor.

**Keyboard/mouse/error handling**

- Keep the current shortcuts (`Ctrl+Z`, `Ctrl+Shift+Z`, `Ctrl+D`, `Ctrl+C/V`, `Ctrl+S`, `Delete`, arrows, `Esc`).
- Replace `window.confirm`/`window.prompt` with the shell modal for apply, template replace, import replace and theme save.
- Add multi-select, alignment guides and snap-to-grid (currently single selection + resize handles).
- On live render failure, keep the native shell restored (already done) and show a “Details” action that copies the error.

**Tests to add**

- `sanitiseDoc` rejects cycles, duplicate ids, invalid nesting, non-string CSS, oversized docs.
- Import/export round-trip preserves ids, styles, props, display and lock settings.
- Undo/redo across add/delete/move/resize/field edit, including the “no-op drag” discard path.
- Live runtime renders each node type and routes each allowed action; unknown action returns false.
- Per-display clamping at 1366×768, 1920×1080 and 2560×1080.
- Storage failure: `localStorage.setItem` throws → user sees a save error, live layout stays in memory, and the native shell is not lost.
- XSS/CSS injection: `javascript:`, remote `url()`, `<script>` in text/props.
- Apply/revert/re-apply flow, including a malformed JSON payload.
- Keyboard focus trap and `Esc`/`Delete` not leaking to the shell behind the modal.

### 3.4 Laptop-specific constructor issues

- The design canvas presets are 1440×900, 1920×1080, 2560×1080, 1280×800, 1024×768 and 390×844 (`shell-constructor.ts:107-114`). There is **no 1366×768 preset**. Add one.
- `constructor-live.ts` clamps absolute positions to `window.innerWidth/innerHeight` (`1001-1030`), but does not scale widths/heights proportionally. A panel designed at 1440 px can overlap or leave a large gap at 1366 px.
- If a bottom panel was at `y=820` on a 900 px canvas, it is clamped to `768 - height - 8`; good. A free-floating widget at `x=1300` is clamped, but sibling nodes are not reflowed.
- **The live work-area calculation uses the design canvas to decide whether a zone is on an edge.** `workArea()` compares `node.y + height` and `node.x + width` with `this.doc.display` (`constructor-live.ts:936-972`), not with the actual `area` argument. A bottom panel stored at `y=760, height=48` in a 1440×900 document is considered “not on the bottom edge” on a 1366×768 laptop (808 < 820), so `workArea()` does not reserve space for it even though `positionZone()` clamps it to the bottom of the screen. Windows then overlap the panel. Use `area.width/height` for the edge test; keep `doc.display` only for editor previews.
- **The editor’s popover preview uses the design canvas, not the actual viewport.** `layoutPopovers()` reads `this.doc.display` (`shell-constructor.ts:6909-6963`). A 1440×900 document viewed on a 1366×768 laptop can place the preview popover beyond the visible canvas, where it is clipped. The live runtime is correct here: `positionPopover()` clamps to `window.innerWidth/innerHeight` (`constructor-live.ts:1180-1217`). Fix the editor preview to clamp to the canvas element’s rect; keep the live path as is.
- Add a “Responsive check” that runs the current doc at 1366×768 and 1280×800 and highlights nodes that move or clip.

---

## 4. Customization gaps

### 4.1 Settings vs UI coverage

The `Settings` type has **232 fields**; `DEFINITIONS` exposes **123** via generic rows. Custom sections cover many of the rest (sounds, animations, companion, lock, shortcuts, widgets, code, backups). The following are the meaningful gaps.

### 4.2 Settings that exist but have no Customization UI

| Setting | Default | Used by | Gap / priority |
|---|---|---|---|
| `launcherShowRecent` | `true` (`core.ts:1145`) | **No consumer found** | Dead setting. Remove it or implement “Recent apps” in the launcher. **P1** |
| `showLayoutIndicator` | `true` (`core.ts:999`) | Panel keyboard-layout button (`shell.ts:6036-6059`) | No UI. Add to Panel section. **P1** |
| `wallpaperHtmlScripts` | `false` (`core.ts:956`) | Local HTML wallpaper (`shell.ts:3404`) | No UI; gated by `developerMode`. Add to Wallpaper advanced options with a warning. **P2** |
| `wallpaperPauseOnBattery` | `true` (`core.ts:957`) | Pauses HTML/URL wallpaper on battery (`shell.ts:3434`) | No UI. Add to Wallpaper/Energy. **P2** |
| `calendarEvents` | `[]` | Calendar panel (`shell.ts:12067+`) | Edited in the calendar, not Settings. Acceptable, but document it. **P2** |
| `settingsNavCollapsed` | `false` | System Settings rail (`system-settings.ts:428-461`) | UI lives in System Settings, not Customization. Acceptable. **P2** |
| `speechGlobal` | `true` | Speech controller (`shell.ts:789`) | UI lives in System Settings → Speech. Acceptable. **P2** |
| `clockSecondsLegacy` | — | Legacy loader only | Keep for compatibility; no UI needed. **P2** |

### 4.3 Capabilities that have no Settings field (or no UI in Customization)

| Capability | Current state | Expected setting | Priority |
|---|---|---|---|
| Per-monitor panel visibility | Panel is rendered on **every** display (`shell.ts:5088-5098`) | `panelScope: all / primary / active` | **P1** |
| Per-monitor wallpaper | One `wallpaper*` set for all displays | `wallpaperPerDisplay` map | **P2** |
| Companion scale / placement / always-on-top | Only species/count; fixed z-index 0 | `companionSize`, `companionPlacement`, `companionAboveWindows` | **P1** |
| Companion recenter/reset | None | Action + diagnostic | **P0** |
| Constructor per-monitor layouts | One global JSON | `constructorLayouts` per display | **P1** |
| Constructor named layouts | One draft; only lock themes are saved by name | Layout library with names/thumbnails | **P1** |
| Tiling inner gaps / smart gaps | `gaps` only | `tilingGap`, `tilingSmartGaps` | **P1** |
| Sound coverage beyond window/UI | 6 events only | Startup, lock/unlock, notification, volume, screenshot, error | **P1** |
| Per-event sound enable/volume | One master volume | Per-event volume or mute | **P2** |
| Notification history/grouping | Popover lists current notifications; DND/max/position exist | History, grouping, per-app rules | **P1** |
| Global search | Launcher app search only | Files/settings/actions search | **P1** |
| Touchpad gestures | Touchpad settings exist; no shell gestures | 3/4-finger workspace/overview gestures | **P2** |
| Color/HDR | System Settings has per-display HDR/scale | Expose a link from Customization; no duplicate needed | **P2** |
| Per-app volume | System Settings has `/api/system/audio/streams` | Link from Customization; no duplicate needed | **P2** |
| Wallpaper rotation/slideshow | Library only | Interval, order, per-monitor | **P2** |
| Settings export as file | Advanced section copies JSON to clipboard | Download/import file + checksum | **P1** |
| Recovery UI | Supervisor auto-reloads 3×; backups exist | “Restart shell”, “Safe mode”, “Open log” | **P1** |
| Diagnostics bundle | `infinityos-diagnose` covers GPU/boot only | Add audio/companion/settings sections + one-click export | **P1** |

### 4.4 Design-locked sections

`customization.ts:500-539` defines:

- `DESIGN_FIXED_KEYS`: `MANUAL_UI_KEYS`, `themeMode`, `accent`, `autoThemeFromWallpaper`, `wallpaperDim`, `wallpaperAnimated`, `panelShadow`, `panelClockCentered`, `windowShadow`, `titlebarStyle`, `windowButtons`, `windowButtonSide`, `launcherLayout`, `launcherStyle`.
- `DESIGN_LOCKED_SECTIONS`: `appearance`, `panel`, `dock`, `windows`, `launcher`.

Problem: some locked keys are **behavior**, not just look:

- `windowButtons`, `titlebarStyle`, `windowButtonSide` — users may want close-only or left-side buttons regardless of the pack.
- `launcherLayout`, `launcherStyle` — behavior/discoverability.
- `panelClockCentered`, `panelShadow` — visual, but users may want the clock centered.
- `wallpaperDim`, `wallpaperAnimated` — accessibility/energy behavior.

`windowsOverBars` is deliberately **not** in `DESIGN_FIXED_KEYS`, so it stays editable under a pack. That is the right pattern.

Proposal:

1. Split the set into `DESIGN_OWNED_MATERIAL_KEYS` (shape, blur, radius, opacity, color, wallpaper) and `BEHAVIOR_KEYS` (window buttons, titlebar style, launcher layout, panel item visibility, clock centering, animations, wallpaper pause).
2. Keep the lock badge on material keys; allow behavior keys with a small “design default” badge and a “Use design default” reset.
3. Add a “Manual override for this section” action that sets `shellDesign: "domicile"` (or the relevant `*Design: "inherit"`) for users who want full control, with a clear warning.
4. Never lock accessibility/energy behavior (`reducedMotion`, `inputFocusRing`, `windowsOverBars`, `wallpaperPauseOnBattery`, sounds).

### 4.5 `windowsOverBars` — confirmed

- **Default:** `windowsOverBars: false` (`core.ts:1061`).
- **Visible:** `customization.ts:992-997`, `section: "windows"`, `kind: "toggle"`.
- **Applies:** `shell.ts:3018` toggles `.windows-over-bars`; CSS sets `--layer-windows: 32`, `--layer-constructor: 33` (`style.css:13399-13402`).
- **Safety:** panels/dock at 30/31, constructor 33, popovers 80, toast 90, launcher 99, overlay 100, OSD 120, dialog 500. The test `ui-layers.test.ts:113-124` asserts opt-in/default and `ui-layers.test.ts:15-55` asserts the stacking order.
- **Verdict:** correct. The only gap is a one-line hint that windows may cover the panel/dock and that panel auto-hide can mitigate it. The design-lock logic correctly leaves it editable.

### 4.6 Missing settings/features table (P0/P1/P2)

| Priority | Gap | Expected behavior | Files |
|---|---|---|---|
| **P0** | Sounds are off by default with a misleading Test button | First-run prompt or persistent status; Test respects/announces master state | `core.ts:1095`, `sounds.ts:57`, `customization.ts:3581` |
| **P0** | No Web Audio fallback/diagnostics | Embedded WAV fallback; `AudioContext.state`/sink/error panel | `sounds.ts:152-169`, `customization.ts:3574` |
| **P0** | Custom sound overrides “none”/preset | “None” silences; preset change clears or visibly disables custom | `sounds.ts:97-107` |
| **P0** | Companion can be “ready but blank” | Watchdog + fallback + recenter/reset | `companion-desktop.ts:260-281`, `455-466` |
| **P0** | Companion hidden behind every window | “Above windows” option or clear UX explanation | `style.css:12263-12289`, `1491-1493` |
| **P0** | Constructor preview uses fake data/actions | “Preview” label; real bridge actions when live | `shell-constructor.ts:5017-5023` |
| **P1** | Settings search misses custom sections | Index Sounds/Companion/Animations/Lock/etc. | `customization.ts:1936-1942` |
| **P1** | Reset section missing for custom sections | Reset per section incl. Companion/Animations/Shortcuts | `customization.ts:2080-2099`, `4327-4355` |
| **P1** | “Reset all” has no confirmation | Modal confirm + backup (backup already exists) | `customization.ts:9645-9652` |
| **P1** | `launcherShowRecent` dead | Remove or implement recent apps | `core.ts:773`, `1145`; no consumer |
| **P1** | `showLayoutIndicator` no UI | Panel toggle | `core.ts:625`, `999`; `shell.ts:6036` |
| **P1** | Panel per-monitor scope | all/primary/active | `shell.ts:5088-5098` |
| **P1** | Companion species “Mix” ignored | `mix=1` protocol + page handling | `companion-desktop.ts:380-395`; `companions.html:855` |
| **P1** | Companion size/placement | `companionSize`, `companionPlacement` | `core.ts:814-822`; `companion-desktop.ts:380` |
| **P1** | Constructor per-monitor | Per-display layout map + hotplug reflow | `constructor-live.ts:936-998`; `shell.ts:2319` |
| **P1** | Constructor named layouts | Save/load/rename/delete layouts | `shell-constructor.ts:6486-6516` |
| **P1** | Tiling gaps | `tilingGap` / smart gaps | `core.ts:750-754` |
| **P1** | Notification history | Center with history/grouping | `customization.ts:notifications`, `shell.ts` toast layer |
| **P1** | Settings export file | Download/import JSON with confirmation | `customization.ts:9595-9653` |
| **P1** | Diagnostics bundle | Audio/companion/settings in one report | `infinityos-diagnose` (ISO) |
| **P2** | `wallpaperHtmlScripts`/`wallpaperPauseOnBattery` no UI | Advanced wallpaper toggles | `core.ts:575-577`; `shell.ts:3404/3434` |
| **P2** | Per-event sound volume | Per-event gain/mute | `core.ts:732-736` |
| **P2** | Wallpaper rotation | Interval/order | `core.ts:566-581` |
| **P2** | Touchpad gestures | 3/4-finger actions | `system-settings.ts:4349+` |
| **P2** | Settings import validation report | Show which keys were rejected | `core.ts:2249-2265` |
| **P2** | Color/HDR/per-app volume discoverability | Cross-links to System Settings | `system-settings.ts:1592-1750`, `2962-3006` |
| **P2** | Recovery/safe mode UI | Restart shell, open log | `shell-supervisor.ts`, `system-settings.ts` |

---

## 5. Overall feature gaps (system/shell)

| Priority | Area | Missing capability | Notes / files |
|---|---|---|---|
| **P0** | Sounds | No reliable audio path, no fallback, no diagnostic | `sounds.ts`, `customization.ts:3574` |
| **P0** | Companions | No visibility guarantee, no recenter, no per-monitor, “Mix” bug | `companion-desktop.ts`, `companions.html` |
| **P0** | Constructor | Single global layout; preview/live mismatch; no per-monitor | `shell-constructor.ts`, `constructor-live.ts` |
| **P0** | Accessibility | No text scale, high contrast, screen-reader navigation model for panel/dock/desktop, no focus outline option beyond inputs | `style.css`, `shell.ts` panel/dock |
| **P0** | Destructive actions | “Reset all” without confirmation; sound/custom data save failures silent | `customization.ts:9645`, `core.ts:2267` |
| **P1** | Settings | Search doesn’t index custom sections; per-section reset incomplete | `customization.ts:1936`, `2080`, `4327` |
| **P1** | Multi-monitor | Panel on every display; no per-display wallpaper/companion/constructor | `shell.ts:5088`, `constructor-live.ts` |
| **P1** | Notifications | Popover shows current items; no history/grouping/per-app rules | `shell.ts:11847-11875` |
| **P1** | Search | Launcher app search only; no files/settings/action search | `launcher` in `shell.ts` |
| **P1** | File picker | In-shell picker exists, but no recent places/favorites and limited keyboard navigation | `portal-dialog.ts`, `notepad-app.ts` |
| **P1** | Media | Mini player exists; no queue/playlists/per-app volume in shell | `mini-player.ts`, `system-settings.ts:2962` |
| **P1** | AI | Assistant exists; no unified model manager/usage limits in shell settings | `ai-settings.css`, `system-settings.ts` |
| **P1** | Updates | Updater exists; no channel/rollback UI integrated with snapshots | updater/ISO scripts, `snapshots-app.ts` |
| **P1** | Recovery | Supervisor auto-reloads 3×; no safe mode/repair UI | `shell-supervisor.ts` |
| **P1** | Diagnostics | No one-click bundle; `infinityos-diagnose` is GPU/boot-focused | ISO `infinityos-diagnose` |
| **P2** | Touchpad gestures | No 3/4-finger shell gestures | `system-settings.ts:4349` |
| **P2** | Color/HDR | Present in System Settings, not linked from Customization | `system-settings.ts:1592-1750` |
| **P2** | Per-app volume | Present in System Settings, not linked from Customization | `system-settings.ts:2962-3006` |
| **P2** | Wallpaper | No rotation/slideshow, no per-monitor | `core.ts:566-581` |
| **P2** | Keyboard shortcuts | Many shell actions not bindable (volume, brightness, notifications, panel) | `core.ts:486-532`, `customization.ts:shortcutsSection` |
| **P2** | Export/import | Settings export is clipboard-only and lives in Advanced | `customization.ts:9595-9653` |
| **P2** | Sound packs | No downloadable sound packs or per-event preview library | `sounds.ts` |

---

## 6. Dead buttons / broken UI found during the audit

No fully inert `<button>` was found in the audited paths, but these are effectively broken or misleading:

1. **Sounds → any event → “Silent” while a custom file is set.** The custom file still plays. This is the clearest “button does nothing” bug. `sounds.ts:97-107`.
2. **Sounds → change preset while a custom file is set.** The old custom file still plays; the select appears to do nothing. Same cause.
3. **Companion → Species → “Mix”.** The desktop iframe ignores `species=mix`; the previous species remains. `companions.html:855-860`.
4. **Inspector card note “Инспектор ещё не подключён хостом”.** Stale: `shell.ts:884-888` now passes `onOpenInspector`, so the note only appears if a different host mounts `CustomizationCenter`. `customization.ts:5100-5121`.
5. **Advanced → “Reset all”.** Resets immediately after a backup with no confirmation. `customization.ts:9645-9652`.
6. **Settings search for “sound”, “companion”, “animation”, “shortcut”, “widget”, or a lock theme name.** Returns no custom-section result because only `DEFINITIONS` is searched. Lock blur/dim still match because those are definition rows. `customization.ts:1936-1942`.
7. **`launcherShowRecent`.** No UI and no code reads it. It is a dead setting, not a dead button, but it produces dead expectations.
8. **Constructor preview buttons** such as “Settings”, “Lock”, “Screenshot”, “Open app” show “(demo)” toasts even when the editor is opened from the live shell and a real bridge is available. `shell-constructor.ts:5017-5023`, `5172-5191`.
9. **Test button in Sounds** bypasses the master switch by design, which makes the feature look broken when the master switch is off. `sounds.ts:57`, `customization.ts:3679`.
10. **`showLayoutIndicator`, `wallpaperHtmlScripts`, `wallpaperPauseOnBattery`** are used by the shell but have no UI; users cannot discover or change them.

---

## 7. Laptop collection commands

Run these in a terminal on the laptop. They are read-only and write one report to `/tmp`.

```sh
#!/bin/sh
# InfinityOS UI/UX audit collection — sound, companion, display
OUT=/tmp/infinity-ui-audit-$(date +%Y%m%d-%H%M%S).txt
exec >"$OUT" 2>&1

echo "== date / kernel =="
date; uname -a

echo "== session / engine =="
echo "XDG_SESSION_TYPE=$XDG_SESSION_TYPE XDG_CURRENT_DESKTOP=$XDG_CURRENT_DESKTOP"
domicile status --json 2>/dev/null || true
pacman -Q domicile webkit2gtk-4.1 gst-plugins-good gst-plugin-pipewire pipewire pipewire-pulse wireplumber 2>/dev/null || true

echo "== display / GPU =="
ls /sys/class/drm 2>/dev/null || true
lspci -nnk 2>/dev/null | grep -A3 -Ei 'VGA|3D|Display' || true
dmesg 2>/dev/null | grep -Ei 'amdgpu|radeon|i915|drm|simpledrm|efifb' | tail -40 || true
command -v glxinfo >/dev/null && glxinfo -B 2>/dev/null || true
command -v wlr-randr >/dev/null && wlr-randr 2>/dev/null || true

echo "== audio =="
command -v wpctl >/dev/null && wpctl status 2>/dev/null || true
command -v wpctl >/dev/null && wpctl get-volume @DEFAULT_AUDIO_SINK@ 2>/dev/null || true
command -v pactl >/dev/null && pactl info 2>/dev/null || true
command -v pactl >/dev/null && pactl list short sinks 2>/dev/null || true
command -v pactl >/dev/null && pactl list short sources 2>/dev/null || true
command -v aplay >/dev/null && aplay -l 2>/dev/null || true
systemctl --user --no-pager status pipewire pipewire-pulse wireplumber 2>/dev/null || true
journalctl --user -b --no-pager -u pipewire -u pipewire-pulse -u wireplumber 2>/dev/null | tail -80 || true
journalctl --user -b --no-pager 2>/dev/null | grep -iE 'pipewire|wireplumber|gstreamer|audio|sink' | tail -80 || true

echo "== GStreamer test (short beep) =="
command -v gst-launch-1.0 >/dev/null && timeout 5 gst-launch-1.0 audiotestsrc num-buffers=20 ! autoaudiosink 2>&1 || true

echo "== backend / companion =="
ss -ltnp 2>/dev/null | grep 8787 || true
curl -sS -o /dev/null -w 'companion HTTP %{http_code}\n' http://127.0.0.1:8787/companion/companions.html || true
curl -sS http://127.0.0.1:8787/companion/companions.html 2>/dev/null | head -3 || true
TOKEN=$(cat "$HOME/.local/share/infinityos/api.token" 2>/dev/null || true)
[ -n "$TOKEN" ] && curl -sS -H "X-Infinity-Token: $TOKEN" http://127.0.0.1:8787/api/system/audio || true
[ -n "$TOKEN" ] && curl -sS -H "X-Infinity-Token: $TOKEN" http://127.0.0.1:8787/api/system/info | head -c 2000 || true

echo "== session logs =="
tail -n 120 /tmp/domicile-session.log 2>/dev/null || true
tail -n 120 /tmp/infinityos-shell-server.log 2>/dev/null || true
tail -n 120 /tmp/infinityos-autostart.log 2>/dev/null || true
journalctl --user -b --no-pager 2>/dev/null | grep -iE 'domicile|companion|webkit|gstreamer|audio|sound' | tail -120 || true

echo "== settings =="
python3 - <<'PY' 2>/dev/null || true
import json, os
p = os.path.expanduser("~/.config/infinityos/domicile/settings.json")
# The browser stores settings in localStorage, not here; this is only a hint.
print("settings file:", p, "exists:", os.path.exists(p))
PY

echo "== done: $OUT =="
```

### 7.1 WebKit inspector for the shell

WebKitGTK honours `WEBKIT_INSPECTOR_SERVER`. Add it to the session environment, then log out/in:

```sh
mkdir -p ~/.config/infinityos/domicile
echo 'export WEBKIT_INSPECTOR_SERVER=127.0.0.1:9222' >> ~/.config/infinityos/domicile/session.env
```

On the laptop, open `http://127.0.0.1:9222` in a browser and select the shell page.

**Sound console snippet:**

```js
(() => {
  const s = JSON.parse(localStorage.getItem('infinityos.domicile.settings.v2') || '{}');
  const C = window.AudioContext || window.webkitAudioContext;
  let ctx = null;
  try { ctx = C ? new C() : null; } catch (error) { console.warn(error); }
  const custom = {};
  for (const [key, value] of Object.entries(s.soundCustom || {})) {
    custom[key] = value ? `${value.slice(0, 32)}… (${value.length} chars)` : '';
  }
  console.table({
    soundEnabled: s.soundEnabled,
    soundVolume: s.soundVolume,
    soundEvents: JSON.stringify(s.soundEvents),
    soundCustom: JSON.stringify(custom),
    audioContext: !!C,
    state: ctx ? ctx.state : 'none',
    sampleRate: ctx ? ctx.sampleRate : 0,
  });
  ctx?.close();
})();
```

**Companion console snippet:**

```js
(() => {
  const s = JSON.parse(localStorage.getItem('infinityos.domicile.settings.v2') || '{}');
  const f = document.querySelector('.companion-desktop-frame');
  const d = document.querySelector('.desktop');
  const cs = f ? getComputedStyle(f) : null;
  console.table({
    companionEnabled: s.companionEnabled,
    companionCount: s.companionCount,
    companionSpecies: s.companionSpecies,
    frameExists: !!f,
    frameClass: f?.className || '',
    frameSrc: f?.src || '',
    ready: f?.classList.contains('ready') || false,
    rect: f ? JSON.stringify(f.getBoundingClientRect().toJSON()) : '',
    opacity: cs?.opacity || '',
    visibility: cs?.visibility || '',
    zIndex: cs?.zIndex || '',
    hits: document.querySelectorAll('.companion-hit').length,
    fallback: !!document.querySelector('.companion-fallback'),
    performanceMode: d?.classList.contains('performance-mode') || false,
  });
})();
```

**Manual audio unlock test:**

```js
// Paste in the shell console after a click; should print "running".
(async () => {
  const C = window.AudioContext || window.webkitAudioContext;
  const ctx = new C();
  await ctx.resume();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  gain.gain.value = 0.05;
  osc.connect(gain).connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + 0.12);
  console.log('AudioContext:', ctx.state, 'sampleRate:', ctx.sampleRate);
})();
```

### 7.2 Companion-page check

Open `http://127.0.0.1:8787/companion/companions.html?embed=desktop&quiet=1&species=mix&count=8` directly in a browser on the laptop:

- If pets appear there but not on the desktop, the problem is the iframe handshake/z-index/backend route, not the scene.
- If the page is blank there too, the problem is the scene/Canvas/backend assets.

Check `curl -I` and the browser console for `UNSAFE`/CSP/frame errors.

### 7.3 Display / scaling check

```sh
domicile status --json
ls -l /dev/dri
cat /sys/class/drm/*/status
command -v wlr-randr && wlr-randr
command -v kscreen-doctor && kscreen-doctor -o
```

If the laptop uses fractional scaling (125%/150%), run the shell inspector snippet and record `window.devicePixelRatio`, `window.innerWidth`, `window.innerHeight` and `screen.width/height`. Compare with the companion frame rect.

---

## Appendix A — Exact diagnostic additions (design, not applied)

**`ShellSounds.diagnostics()`**

```ts
export type SoundDiagnostics = {
  enabled: boolean;
  volume: number;
  context: "none" | AudioContextState | "unknown";
  sampleRate: number;
  fallback: boolean;
  lastEvent: SoundEvent | "";
  lastError: string;
  lastPlayedAt: number;
};
```

**`CompanionDesktopLayer.diagnostics()`**

```ts
export type CompanionDiagnostics = {
  enabled: boolean;
  frameSrc: string;
  ready: boolean;
  readyRepairs: number;
  frameRect: { x: number; y: number; width: number; height: number } | null;
  pets: number;
  hits: number;
  lastStateAgeMs: number;
  fallback: boolean;
  backendWarm: boolean;
};
```

Both should be surfaced as a “Copy diagnostics” button and included in `infinityos-diagnose` output.

---

## Appendix B — Test snippet for sounds (proposed, not added)

```ts
// tests/sounds.test.ts (sketch)
import assert from "node:assert/strict";
import { test } from "node:test";
import { ShellSounds } from "../src/sounds";
import { DEFAULT_SETTINGS } from "../src/core";

const settings = (patch = {}) => ({
  ...DEFAULT_SETTINGS,
  soundEnabled: true,
  soundVolume: 60,
  ...patch,
});

test("disabled sounds do not create an AudioContext", () => {
  let created = 0;
  class FakeContext {
    state = "running";
    currentTime = 0;
    createOscillator() { created += 1; return { frequency: {}, connect() {}, start() {}, stop() {} }; }
    createGain() { return { gain: {}, connect() {} }; }
    destination = {};
    resume() { return Promise.resolve(); }
  }
  (globalThis as any).AudioContext = FakeContext;
  const sounds = new ShellSounds(settings({ soundEnabled: false }));
  sounds.play("uiClick");
  assert.equal(created, 0);
});

test("preview bypasses the master switch", () => {
  // ...same fake, assert one oscillator...
});

test("none silences a custom file", () => {
  // ...settings soundEvents.uiClick = "none", soundCustom.uiClick = "data:..."...
  // assert no Audio and no oscillator.
});
```

---

## Appendix C — File/line index

| Area | File | Lines |
|---|---|---|
| Sound defaults | `src/core.ts` | 1095-1112 |
| Sound settings normalisation | `src/core.ts` | 1684-1717 |
| Settings store / save | `src/core.ts` | 2188-2273 |
| Shell sound wiring | `src/shell.ts` | 631, 837, 1158, 2767-2785 |
| `ShellSounds` | `src/sounds.ts` | 17-169 |
| Window lifecycle sounds | `src/wm.ts` | 2568, 2765, 2814, 2834, 2882, 2982 |
| Sounds UI | `src/customization.ts` | 3574-3715 |
| Sound CSS | `src/style.css` | 13527+ |
| Companion defaults | `src/core.ts` | 1180-1190 |
| Companion layer | `src/companion-desktop.ts` | 218-281, 380-466, 670-767 |
| Companion protocol | `src/companion-protocol.ts` | 26-70 |
| Companion page | `iso/.../companion/companions.html` | 13-33, 515-550, 855-860, 2523-2610 |
| Companion CSS | `src/style.css` | 12263-12300, 13492-13525 |
| Companion settings UI | `src/customization.ts` | 6282-6545 |
| Performance detection | `src/shell.ts` | 14478-14513 |
| Performance CSS | `src/style.css` | 13277-13348 |
| Constructor editor | `src/shell-constructor.ts` | 1-40, 5017-5023, 6417-6643 |
| Constructor model | `src/shell-constructor-model.ts` | 1473-1544 |
| Constructor live | `src/constructor-live.ts` | 1-58, 936-1030 |
| Constructor bridge | `src/shell.ts` | 2256-2334, 2488-2639, 2662-2758 |
| Settings definitions | `src/customization.ts` | 552-1250 |
| Design locks | `src/customization.ts` | 500-539, 1632-1718 |
| Section rendering/search | `src/customization.ts` | 1929-2103 |
| Definition rows | `src/customization.ts` | 4185-4325 |
| Reset section | `src/customization.ts` | 4327-4355 |
| Backups | `src/backups.ts` | 25-100 |
| Supervisor | `src/shell-supervisor.ts` | 99-153 |
| Layer CSS | `src/style.css` | 148-173, 13388-13402 |
| Windows-over-bars test | `tests/ui-layers.test.ts` | 15-55, 113-124 |

---

## Appendix D — Baseline test run

```
npm test
# tests 243
# pass 243
# fail 0
```

No sound or companion visibility tests exist in the current suite. The constructor and layer tests pass. The audit found no existing regression that the test suite would catch for the sound precedence or companion “Mix” bugs.
