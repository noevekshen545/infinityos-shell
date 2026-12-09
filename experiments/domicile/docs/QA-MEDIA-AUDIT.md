# QA audit — recording, screenshots, torrents, media, app menu, Reader

Read-only investigation plus the self-contained frontend changes listed below.
No shell/server/ISO files were edited.

## Changed files

- `experiments/domicile/src/torrent-app.ts`
  - accepts a `.torrent` path, magnet or URL handed over by the shell
    (`openSource`, `initialSource`);
  - waits for the first pieces before launching mpv;
  - fixes aria2's 1-based file index for multi-file torrents (`file.index - 1`
    matches `torrent.py:stream()`'s 0-based list position).
- `experiments/domicile/src/mini-player.ts`
  - collapse is a compact now-playing bar instead of destroying the panel;
  - close now stops playback (`stop` action) or pauses as a fallback;
  - Escape uses the same close path;
  - dock meter single click opens the player, double click toggles playback.
- `experiments/domicile/src/mini-player.css`
  - collapsed-bar styling.
- `experiments/domicile/docs/QA-MEDIA-AUDIT.md` (this report).

Verification: `npm run typecheck` pass, `npm test` 236/236 pass,
`npm run build` pass (`dist/shell.js`, 5678 KiB).  No ISO or shell.js copy was
made.

A second pass implemented the isolated backend fixes:

- `iso/airootfs/usr/lib/infinityos/shell/server.py`
  (`_torrent_stream_target`, `_torrent_stream_state`, `_serve_growing_file`,
  growing branch in `_serve_files_raw`) — close-delimited growing stream,
  Range support, aria2 completion/error polling, useful 404/416 errors.
- `iso/airootfs/usr/lib/infinityos/shell/recording.py` — XDG Videos path,
  captured `wf-recorder` log, immediate-exit detection, non-zero-file check.
- `iso/airootfs/usr/lib/infinityos/shell/screenshots.py` — XDG Pictures path,
  hidden state/trash in the data dir, error paths, no same-directory duplicate.
- The same three Python files copied to
  `E:\infinityos-build\arch-new-engine-final\airootfs\...`.
- Reader `PKGBUILD` now depends on the full GStreamer set and
  `gst-plugin-pipewire`; `audio.js`/`video.js` distinguish decode/output from
  unsupported-format errors, retry Linux media playback without CORS, and no
  longer reject WMA/AMR before decoding.
- Reader i18n area files and bundled dictionaries were regenerated for the new
  messages (`node tools/i18n-bundle.mjs`).
- Tests: Python `py_compile` pass; extracted/HTTP growing-stream harness pass
  (open-ended growth, closed Range, offset Range, normal fixed file);
  screenshot path/PNG/trash harness pass; Reader `node tools/test.mjs` 217/217
  pass; `node tools/check.mjs` pass.

---

## P0 — screen recording and screenshots

### Root causes

1. **Both features bypass Domicile's own capture API.**
   `shell.ts:12331-12414` runs `grim` / `wf-recorder` directly.  Domicile
   already exposes the correct, portal-backed APIs:
   - `capture.screenshot()` — interactive screenshot, saves to
     `$XDG_PICTURES_DIR/Screenshots/` (SDK
     `dist/desktop/system-calls.d.ts:36-45`, `dist/system.d.ts:178-195`).
   - `capture.screenRecord()` — interactive screen cast with sound, saves WebM
     to `$XDG_VIDEOS_DIR/Screen recordings/`
     (`system-calls.d.ts:46-52`).
   The shell already renders `PortalDialogHost` and
   `domicile.portals.requests` (`shell.ts:683-691`, `13615-13619`), so the
   dialogs are available.
2. **Wrong save directories.**
   - `recording.py:19`: `REC_DIR = core.DATA_DIR / "recordings"`
     (`~/.local/share/infinityos/recordings`).
   - `screenshots.py:19`: `SHOT_DIR = core.DATA_DIR / "screenshots"`.
   - `core.py:30`: `DATA_DIR = ~/.local/share/infinityos`.
   Only the quick Print screenshot uses `~/Pictures/Screenshots`
   (`shell.ts:12336`); region/editor screenshots use the hidden data dir
   (`shell.ts:12356`).
3. **Recorder failures are swallowed.**
   `recording.py:147-150` starts `wf-recorder` with
   `stdout=DEVNULL, stderr=DEVNULL` and does not check whether it stayed alive.
   `shell.ts:12401-12413` sets `recordingPid = 1` whenever HTTP returned 200,
   even if the payload says `active: false`.  If `wf-recorder` exits (missing
   codec, missing `--audio` source, output error), the UI still says
   "recording"; stop then reports a path that may be absent or zero bytes
   (`recording.py:204-243`).
4. **Live overlay is not persistent by default.**
   `profiledef.sh:25` uses `cow_spacesize=4G` (tmpfs).  A second partition
   labelled `INFINITYOS-PERSIST` activates persistence only when GRUB adds
   `cow_label=...` (`grub/grub.cfg:52-59`); the syslinux default entry does not.
   `infinityos-persistence:53-87` reports "tmpfs, settings lost after reboot".
   All recordings, screenshots and torrents under `~` are therefore lost on a
   plain live boot.
5. **`grim`/`wf-recorder` may fail on Domicile.**
   They rely on wlr-screencopy.  Domicile's own capture API removes that
   dependency entirely.  If the compositor does not expose wlr-screencopy,
   every `grim` call fails and the shell only shows a generic
   `screenshot.failed`.
6. **Portal backend is incomplete for third-party screen sharing.**
   `packages.x86_64` has `xdg-desktop-portal` + `xdg-desktop-portal-gtk`, but
   no ScreenCast implementation (`xdg-desktop-portal-wlr` or a Domicile
   portal).  This does not affect Domicile's own `capture.*` API, but browser
   screen sharing / OBS portal capture will not work.

### Exact fixes

**Preferred: use the Domicile capture API in `shell.ts`.**

Replace `takeScreenshot` / `captureForEditor` / `toggleRecording` with:

```ts
private async takeScreenshot(_region: boolean): Promise<void> {
  const capture = this.domicile.capture;
  if (capture === undefined) {
    this.showNotice(this.i18n.t("screenshot.failed"));
    return;
  }
  const kept = resultOr(await capture.screenshot(), undefined);
  if (kept === undefined) {
    this.showNotice(this.i18n.t("screenshot.failed"));
    return;
  }
  if (kept.kind === 0) {
    this.showNotice(this.i18n.t("screenshot.saved", { path: kept.path }));
    this.companionDesktop.emit("screenshot", { path: kept.path });
  } else {
    this.showNotice(this.i18n.language === "ru"
      ? "Снимок скопирован в буфер обмена"
      : "Screenshot copied to the clipboard");
  }
}

private async recordScreen(): Promise<void> {
  const capture = this.domicile.capture;
  if (capture === undefined) {
    this.showNotice(this.i18n.t("record.failed"));
    return;
  }
  this.recordingPid = 1;              // busy/indicator while the picker is up
  this.renderPanels();
  const path = resultOr(await capture.screenRecord(), "");
  this.recordingPid = null;
  this.recordingPath = path;
  this.renderPanels();
  if (path === "") {
    this.showNotice(this.i18n.t("record.failed"));
    return;
  }
  this.showNotice(this.i18n.t("record.stopped", { path }));
  this.companionDesktop.emit("record:stop", { path });
}
```

`capture.screenRecord()` owns the picker/toolbar and stops on its own; the
current pause button cannot be implemented through that API.  Either remove
pause while this API is used, or keep `wf-recorder` as a documented fallback.
`capture.screenshot()` is interactive; for a non-interactive full-screen Print
shortcut, keep `grim` but write to the XDG Pictures path below.

**If `wf-recorder`/`grim` are kept, fix paths and failure handling.**

`recording.py`:

```python
from pathlib import Path

def _xdg_dir(env_name, fallback):
    value = os.environ.get(env_name, "").strip()
    if value:
        return Path(os.path.expanduser(value))
    try:
        out = subprocess.run(["xdg-user-dir", env_name.split("_")[1]],
                             stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                             timeout=5).stdout.decode().strip()
        if out:
            return Path(out)
    except (OSError, subprocess.SubprocessError):
        pass
    return Path(os.path.expanduser(fallback))

REC_DIR = _xdg_dir("XDG_VIDEOS_DIR", "~/Videos") / "Screen recordings"
```

- `start()`: after `Popen`, wait ~0.5 s and check `proc.poll() is None`; on
  failure return `{"ok": False, "error": "wf-recorder exited: ..."}`.  Do not
  return `ok: true` for a dead process.
- `_reap_locked()`: on unexpected exit set
  `_state["error"] = f"wf-recorder exited ({code})"` so `/api/record/status`
  and the panel show it.
- `stop()`: after `proc.wait`, require `os.path.isfile(path)` and
  `os.path.getsize(path) > 0`; otherwise return
  `{"ok": False, "error": "...no file...", "path": path}`.
- Capture stderr to a file (`REC_DIR / "wf-recorder.log"`) rather than
  `DEVNULL`.

`screenshots.py`:

```python
PICTURES = _xdg_dir("XDG_PICTURES_DIR", "~/Pictures")
SHOT_DIR = PICTURES / "Screenshots"
STATE_DIR = core.DATA_DIR / "screenshots"   # hidden.json, .trash stay hidden
TRASH_DIR = STATE_DIR / ".trash"
HIDDEN_FILE = STATE_DIR / "hidden.json"
```

`_ensure_dir()` must create both `SHOT_DIR` and `STATE_DIR`.  `to_filemanager()`
should return the existing file when `target_dir == SHOT_DIR` instead of
making a `_1` duplicate.

`shell.ts:12336` and `12356`: replace the hardcoded `$HOME/Pictures/...` with:

```sh
d="$(xdg-user-dir PICTURES 2>/dev/null || printf '%s' "$HOME/Pictures")/Screenshots"
```

and use the same base for the editor.

**Shell error handling (`shell.ts:12380-12429`).**

- After `/api/record/start`, require `payload.active === true` (or
  `payload.recording` with bytes > 0); otherwise show
  `payload.error || i18n.t("record.failed")` and do not set `recordingPid`.
- After `/api/record/stop`, require `result.ok` and
  `recording.bytes > 0`; otherwise show the error and clear the indicator.
- Add a lightweight `/api/record/status` sync (e.g. in the existing status
  poll): if `recordingPid !== null` and `active === false`, clear the state and
  show the server error.  This recovers after the shell reloads or
  `wf-recorder` dies.
- On start, if `/usr/local/bin/infinityos-is-live` succeeds and
  `/proc/cmdline` has no `cow_label=`/`cow_device=`, append:
  "Live session: files are kept in RAM and will be lost on reboot. Prepare an
  INFINITYOS-PERSIST partition or copy them to a disk."
  `infinityos-is-live:5` and `infinityos-persistence:53-87` are the exact
  checks.

**Portal/package note.**  Domicile's own `capture.*` does not need a portal
backend.  If browser/OBS screen capture is required, add a ScreenCast backend
compatible with Domicile; `xdg-desktop-portal-wlr` is only appropriate if
Domicile exposes wlr-screencopy.  `gpu-screen-recorder` is not installed and is
not needed by the current shell; `wf-recorder`, `grim`, `slurp` are present in
both package lists.

---

## P0 — `.torrent` double-click / Open With

### Evidence

- `iso/.../applications/infinity-torrent.desktop:9`:
  `Exec=infinity-open --app torrent` — no `%f`.
  The file has **no `MimeType=` line**.
- `iso/.../etc/xdg/mimeapps.list` has no
  `application/x-bittorrent` or `x-scheme-handler/magnet` entry.
- `apps.ts:59-69` advertises `mimeTypes: ["application/x-bittorrent"]`, but the
  installed `.desktop` entry wins in `mergeCatalogEntries` (`apps.ts:633-650`),
  so the catalog does not add the association.
- `infinity-open:133-144` *does* forward `--app NAME PATH` as
  `OpenAppFile(name, path)`.
- `shell.ts:7839-7890 openNamedApp()` handles `notepad`, `files`, `iplay`,
  `books`, `media`, `zim`, `htmlviewer` — but not `torrent`.  It falls through
  to `launchApp()` (`7889`) → `openTorrentApp()` (`8125`), which ignores the
  path.
- `shell.ts:7521-7578 openLegacyFile()` has no `.torrent` branch; it falls to
  `xdg-open` (`7572`).  Desktop icons use `xdg-open` directly
  (`shell.ts:1037-1040`).
- `files-app.ts:3978-3986` appends the path if the command has no `%f`, so
  "Open with Torrents" sends `infinity-open --app torrent /path/file.torrent`;
  `openNamedApp` then drops the path.

### Exact patches

`.desktop` (or add a separate magnet entry):

```ini
Exec=infinity-open --app torrent %u
MimeType=application/x-bittorrent;x-scheme-handler/magnet;
```

`infinity-open` before `absolute_path` in the `--app` branch:

```sh
case "$1" in
  magnet:*|http://*|https://*|ftp://*) path=$1 ;;
  *) path=$(absolute_path "$1") ;;
esac
```

`mimeapps.list`:

```ini
[Default Applications]
application/x-bittorrent=infinity-torrent.desktop
x-scheme-handler/magnet=infinity-torrent.desktop

[Added Associations]
application/x-bittorrent=infinity-torrent.desktop;
x-scheme-handler/magnet=infinity-torrent.desktop;
```

`infinityos-mime-setup` (after the media block at line 54):

```sh
if ! grep -qs 'infinity-torrent\.desktop' "$USER_MIME"; then
    xdg-mime default infinity-torrent.desktop application/x-bittorrent 2>/dev/null || true
    xdg-mime default infinity-torrent.desktop x-scheme-handler/magnet 2>/dev/null || true
fi
```

`shell.ts`:

```ts
// openNamedApp(), after the iplay branch (around 7863)
if (clean === "torrent") {
  this.openTorrentApp(path);
  return true;
}

// openLegacyFile(), before AUDIO_EXTENSIONS (around 7547)
if (ext === ".torrent") {
  this.openTorrentApp(target);
  return true;
}

// openAppWith(), before the media branch (around 7589)
const torrent = identity.includes("infinity-torrent") ||
  identity.includes("--app torrent");
if (torrent && ext === ".torrent") {
  this.openTorrentApp(path);
  return true;
}

// change the method signature (8125)
private openTorrentApp(path = ""): void {
  ...
  if (this.wm.windows.has(key)) {
    this.wm.focus(key);
    if (path !== "") void this.torrentApp?.openSource(path);
    return;
  }
  ...
  const app = new TorrentApp({
    ...,
    initialSource: path,
  });
}
```

The frontend side is already implemented in `torrent-app.ts:1581` — it reads
the `.torrent` with `base64 -w0`, adds a magnet/URL directly, and is public so
an already-open window can accept a second file.

---

## P0 — play while downloading

### Current engine

This app does **not** use WebTorrent.  `torrent-client.ts:1-7` says the backend
is aria2 over `127.0.0.1:8787`; `package.json` has no `webtorrent` dependency.
aria2 already gets sequential/head options (`torrent.py:591-599`:
`stream-piece-selector=inorder`, `bt-prioritize-piece=head`) and the stream
route uses HTTP Range (`server.py:3193-3249`).

The missing part is that `_serve_files_raw()` sends `Content-Length` equal to
the file size **at request start**; when mpv reaches that byte it sees EOF and
stops.  This is why playback of a growing file stops at the downloaded edge.
The shell also launches mpv immediately, even when `torrent.stream()` returns
`""` because the file does not exist yet (`torrent.py:785-804`).

### Implemented frontend fix

`torrent-app.ts:1688-1738` now:

- waits up to 60 s for `completedLength > 0` before launching mpv;
- reports a useful message if the file is not selected or never starts;
- passes `file.index - 1` to the stream route (aria2 file indexes are 1-based;
  the server indexes `items[idx]` from 0);
- tells the user that playback stops at the downloaded edge and Play resumes.

### Exact server fix (needed for uninterrupted playback)

Add a growing-stream mode to `/api/torrent/stream` (or make the existing
route detect an incomplete torrent):

```python
# server.py, near 2298
if path == "/api/torrent/stream":
    target = torrent.stream(query.get("hash", [""])[0],
                            query.get("file", ["0"])[0])
    if not target:
        return _json(self, {"error": "Файл ещё не скачан"}, 404)
    if query.get("wait", ["0"])[0] in ("1", "true"):
        return self._serve_growing_file(target, query)
    return self._serve_files_raw({"path": [target]})
```

`_serve_growing_file` should:

- send `200`, `Content-Type`, `Accept-Ranges: bytes`,
  `Connection: close`, **no Content-Length**;
- loop reading chunks from `pos`;
- when at EOF, poll `os.path.getsize(target)` and aria2 status every
  250–500 ms;
- stop when the torrent is complete/errored or the client disconnects
  (`BrokenPipeError`);
- support the first `Range: bytes=N-` only as the start offset; later seeks can
  reconnect.

Also make `torrent.stream()` return a path while the torrent is active even if
the file is not yet preallocated, and change the index lookup to match aria2:

```python
wanted = int(index or 1)
for item in items:
    if int(item.get("index") or 0) == wanted:
        path = item.get("path") or ""
        break
```

If that server index normalization is applied, remove the `- 1` in
`torrent-app.ts:1695`.

For true WebTorrent streaming the engine would have to be replaced (add
`webtorrent`, use `file.streamTo()`/service worker, and rewrite the app); this
is a much larger change and is not necessary with the growing HTTP stream.

---

## P1 — music mini player controls, close, restore

### Evidence

- Audio double-click intentionally opens only the mini player:
  `shell.ts:7547-7562` says "The old shell started audio in the mini player"
  and posts `/api/media/play`; it never opens the full `/apps/media` window.
  If a full player is expected, add an "Open in Media" action to
  `MiniPlayer`/`openLegacyFile`, or route audio to
  `/apps/media?play=...`; otherwise this is by design.
- Mini-player actions call `MediaPlayerService`, which shells out to
  `playerctl` (`media-player.ts:34-104`; `shell.ts:4074-4139`).
- The control center and notch also call `playerctl` directly
  (`shell.ts:10732-10782`, `5084-5118`).
- The E build package list does **not** include `playerctl` or `mpv-mpris`;
  the source ISO list does (`iso/packages.x86_64:228`, `:295`).  Without
  `playerctl`, every command is a silent no-op (`media-player.ts:99-104`), and
  without `mpv-mpris` MPRIS cannot see the InfinityOS mpv.
- Infinities mpv is controlled by the backend over its IPC socket:
  `media.py:288-391`, exposed at `/api/media/player-command`
  (`server.py:5976-6015`).  That path does not depend on playerctl.
- `MiniPlayer.requestClose()` previously just hid the widget; the shell
  callback destroyed it without stopping mpv (`shell.ts:4135-4139`).
- `DockEqualizer` single click used `onToggle` (play/pause), not `onOpen`, so
  the dock meter did not restore the window (`mini-player.ts:1050-1069` before
  the change).

### Implemented frontend fix

- Collapse now toggles `.is-collapsed` and keeps a compact now-playing bar
  (`mini-player.ts:822-846`, `mini-player.css:44-66`); the header's
  chevron/close controls remain available.
- Close calls `actions.stop()` if provided, otherwise pauses; Escape takes the
  same path (`mini-player.ts:294`, `839-846`).
- Dock meter single click opens the mini player; double click toggles playback
  (`mini-player.ts:1081-1099`).
- `MiniPlayerActions` gained optional `stop`.

### Shell patch needed

Pass a real stop and use the backend IPC for Infinity's mpv:

```ts
// in openMiniPlayer(), actions
stop: () => {
  void this.legacyClient()
    .post("/api/media/player-command", { action: "stop" })
    .then(() => this.refreshMedia());
},
playPause: () => {
  void this.legacyClient()
    .post("/api/media/player-command", { action: "toggle" })
    .then(() => this.refreshMedia());
},
previous: () => {
  void this.legacyClient()
    .post("/api/media/player-command", { action: "prev" })
    .then(() => this.refreshMedia());
},
next: () => {
  void this.legacyClient()
    .post("/api/media/player-command", { action: "next" })
    .then(() => this.refreshMedia());
},
seek: (seconds) => {
  void this.legacyClient()
    .post("/api/media/player-command", { action: "seek", value: seconds })
    .then(() => this.refreshMedia());
},
volume: (value) => {
  void this.legacyClient()
    .post("/api/media/player-command", { action: "volume", value });
},
```

Mirror the same helper in the control center and notch so their transport
buttons work without `playerctl`.  Package fallback: add `playerctl` and
`mpv-mpris` to `E:\infinityos-build\arch-new-engine-final\packages.x86_64`
(the source list already has both).

Restore path: with the shell patch, the dock meter, control-center media row,
and notch "Open player" button all call `openMiniPlayer()`.  If the dock
equalizer is disabled in settings, the control-center media row is still a
restore path.

---

## P1 — app menu system apps

### Evidence

- `apps.ts:542-552` hides Domicile reference apps.
- `apps.ts:563-589` has `SEARCH_ONLY_APP_IDS`; `shell.ts:9184` applies it only
  to the modern launcher's browse grid (`renderLauncher`, `9169-9185`).
- The SDK already rejects `NoDisplay` entries
  (`node_modules/@domicile-desktop/system-apps/src/desktop-entry.ts:47-67`), so
  `NoDisplay=true` overrides are the cleanest way to hide a system entry
  completely.
- Package list has GUI system utilities that are not in
  `SEARCH_ONLY_APP_IDS` (e.g. `mpv`, `gdu`, `avahi` discover tools); these can
  show in the browse grid.  Terminal entries are already dropped because
  `installedApps()` is called without a terminal (`apps.ts:742`).

### Clean fix

1. Prefer `NoDisplay=true` desktop overrides for entries that should never be
   launched from the menu (screenshot/recorder/settings/diagnostic helpers).
2. Keep user apps in the catalog; classify system utilities as search-only:

```ts
// apps.ts, SEARCH_ONLY_APP_IDS
"mpv.desktop",
"gdu.desktop",
"avahi-discover.desktop",
"bssh.desktop",
"bvnc.desktop",
```

3. Add a shell setting (default false) so users can reveal them:

```ts
// core.ts Settings
launcherShowSystemApps: boolean;

// shell.ts renderLauncher(), browse grid
const others = all.filter((app) =>
  !pinnedKeys.has(app.key.toLowerCase()) &&
  (settings.launcherShowSystemApps || !isSearchOnlyApp(app.id)));
```

The existing search path intentionally keeps search-only apps findable; do not
filter them from `found` (explicit search should still find them).  A "System"
section is an alternative if hiding is not desired.

---

## P1 — double-click video / HTML / other files

### Evidence

- Video/audio MIME defaults are set (`mimeapps.list:23-33`) to
  `infinity-media-open.desktop`, whose `Exec=infinity-open --open-file %f`
  (`infinity-media-open.desktop:5`) and `MimeType=` list are good.
- `shell.ts:7547-7573` routes audio to the mini player and video to
  `/apps/media?play=...`; this part is correct.
- `infinity-browser.desktop:9` has `Exec=infinity-open --app browser` with no
  `%f`/`%u`, and no `MimeType=` line.  When `xdg-open` chooses it, the file
  argument is lost.  `shell.ts:7839-7890` has no `browser` path branch either;
  `openAppWith` (`7582-7613`) only handles media/books/zim/htmlviewer.
- `desktop-icons.ts:1296` and `shell.ts:1037-1040` send non-text desktop files
  to `xdg-open`, so desktop video/HTML double-click depends entirely on these
  associations.

### Exact patches

`infinity-browser.desktop`:

```ini
Exec=infinity-open --app browser %u
MimeType=text/html;application/xhtml+xml;x-scheme-handler/http;x-scheme-handler/https;x-scheme-handler/ftp;
```

`infinity-media.desktop` (for direct "Open with"):

```ini
Exec=infinity-open --app media %f
MimeType=audio/mpeg;audio/flac;audio/ogg;audio/opus;audio/x-wav;audio/mp4;video/mp4;video/x-matroska;video/webm;video/quicktime;video/x-msvideo;
```

Expand `infinity-media-open.desktop` and `mimeapps.list` with the missing
types: `audio/aac`, `audio/x-m4a`, `audio/wav`, `video/x-m4v`, `video/ogg`,
`video/x-flv`, `video/mp2t`, `video/x-ms-wmv`.

`shell.ts` desktop-icon routing (around 1037):

```ts
openFile: (path) => {
  if (/\.(exe|msi|lnk|bat|cmd|com|reg)$/i.test(path)) {
    void this.openWindowsFile(path);
    return;
  }
  // Let the native router handle audio/video/torrent/books/text before
  // falling back to xdg-open; this also avoids re-entering infinity-open.
  this.openLegacyFile(path);
},
```

`shell.ts`:

```ts
// openNamedApp(), path branch
if (clean === "browser") {
  this.openBrowserTarget(path);
  return true;
}

// openLegacyFile(), before the generic xdg-open
if (ext === ".html" || ext === ".htm" || ext === ".xhtml") {
  this.openBrowserTarget(target);
  return true;
}

// openAppWith(), identity branch
const browser = identity.includes("infinity-browser") ||
  identity.includes("zen") || identity.includes("--app browser");
if (browser && /\.(html?|xhtml)$/i.test(ext)) {
  this.openBrowserTarget(path);
  return true;
}

private openBrowserTarget(path: string): void {
  const target = /^[a-z][a-z0-9+.-]*:/i.test(path)
    ? path
    : `file://${encodeURI(path)}`;
  try {
    if (this.domicile.browser.openApp !== undefined) {
      this.domicile.browser.openApp(target, { id: "infinity-browser", reuse: 1 });
    } else {
      this.domicile.browser.open(target);
    }
  } catch (error) {
    this.showNotice(error instanceof Error ? error.message : String(error));
  }
}
```

Also add `MimeType=` to `infinity-browser.desktop` and include the browser in
`infinityos-mime-setup` (the current script hardcodes `zen.desktop` at
`infinityos-mime-setup:80-87`; update that block for the browser that is
actually installed).

---

## Reader / GStreamer audit

### Error path

`INFINITY-READER/src/apps/reader/js/audio.js:795-800` chooses the message by
`HTMLMediaElement.error.code` but only distinguishes code 2.  Any other error
on Linux becomes the GStreamer-plugin advice, even when the plugins are
installed and the real problem is a missing audio sink, a CORS failure, or a
damaged file.  `audio.js:806` also rejects WMA/AMR before trying, even though
`gst-plugins-ugly`/`gst-libav` can decode them.

Reader uses a custom `media://` scheme with Range responses
(`src-tauri/src/media.rs:40-76`, `216-298`) and marks it CORS-enabled on Linux
(`src-tauri/src/main.rs:650-660`, `748`).  `<audio>`/`<video>` set
`crossOrigin='anonymous'` (`audio.js:771`, `video.js:552`, `824`); if the CORS
registration does not run before the first load, playback fails even with all
codecs.

### Package sufficiency

`E:\infinityos-build\arch-new-engine-final\packages.x86_64` now has:

- `gstreamer`, `gst-plugins-base`, `gst-plugins-good`,
  `gst-plugins-bad`, `gst-plugins-ugly`, `gst-libav`
  (lines 277-281, 317-321);
- `gst-plugin-pipewire` (line 281), which pulls `pipewire`,
  `pipewire-audio` and a session manager;
- `pipewire-pulse` (188), `pipewire-alsa` (187), `wireplumber` (226),
  `alsa-ucm-conf` (227), `rtkit` (246), `ffmpeg` (317), `x264`/`x265`
  (288-289), `webkit2gtk-4.1` (333), `infinity` (332).

This is sufficient for the requested formats:

| Format | Decoder package/plugin |
| --- | --- |
| MP3 | `gst-plugins-good` (`libgstmpg123.so`) / `gst-libav` |
| AAC/M4A | `gst-plugins-bad` (`libgstfaad.so`), `gst-libav`; demux `gst-plugins-good` (`libgstisomp4.so`) |
| FLAC | `gst-plugins-good` (`libgstflac.so`) |
| OGG/Opus | `gst-plugins-base` (`libgstogg.so`, `libgstopus.so`, `libgstvorbis.so`) |
| WAV | `gst-plugins-good` (`libgstwavparse.so`), `gst-plugins-base` (`audioconvert`) |
| MP4/H.264 | `gst-plugins-good` (`libgstisomp4.so`), `gst-plugins-bad` (`libgstopenh264.so`), `gst-libav` (`libgstlibav.so`) |
| MKV/H.265 | `gst-plugins-good` (`libgstmatroska.so`), `gst-plugins-bad` (`libgstde265.so`, `libgstx265.so`), `gst-libav` |
| WebM/VP9 | `gst-plugins-good` (`libgstmatroska.so`, `libgstvpx.so`), `gst-plugins-base` (`opus`) |
| sink | `gst-plugin-pipewire` (`libgstpipewire.so`), `gst-plugins-good` (`libgstpulseaudio.so`), `gst-plugins-base` (`libgstalsa.so`) |

`libavif` and `libjxl` are hard dependencies of `webkit2gtk-4.1`; `libwebp` is
already present.  `libheif` is not needed for audio/video.  Reader's HEIC
support is Windows-only (`src-tauri/src/photo.rs:28-31`), so `libheif` would not
make HEIC work in Reader on Linux; add it only if another image viewer needs
GdkPixbuf HEIF/AVIF thumbnails.

### Reader package/app fixes

- `packaging/arch/PKGBUILD:13-19`: move `gst-plugins-bad`,
  `gst-plugins-ugly`, `gst-libav` from `optdepends` to `depends` (and add
  `gst-plugin-pipewire`, or at least keep it as a documented optdepend).
  Otherwise `pacman -S infinity` on an installed system does not install the
  codecs that the ISO now has.
- `audio.js:795-800`: distinguish code 3 (decode/device) from code 4
  (unsupported format); do not tell users to install plugins for a sink/CORS
  failure.  Suggested patch:

```js
function cantPlay(T, err) {
  const f = (T.I && T.I.fmt) || extOf(T.name).toUpperCase();
  if (err && err.code === 2) return t("The song couldn't be read from the disk.");
  if (err && err.code === 3) return t("The audio could not be decoded. Check the output device (PipeWire/WirePlumber); if other players work, the file may be damaged.");
  if (err && err.code === 4) return t("This audio format is not installed. On Linux install gst-plugins-good, -bad, -ugly and gst-libav.");
  if (/Linux/i.test(navigator.userAgent)) return t("This system can't play this file. Check GStreamer plugins and the audio output (PipeWire/WirePlumber).");
  return t("This system can't play this file. It may be damaged, or its codec isn't installed.");
}
```

- `audio.js:806`: remove the unconditional WMA/AMR rejection; let GStreamer
  try.  Keep the AIFF `canPlayType` fallback.
- If the error persists only on Linux, verify `media_cors` runs before the
  first load; if not, remove `crossOrigin='anonymous'` from the audio element
  (playback does not need CORS) and keep it only for video frame capture, or
  call the CORS registration before building the window.
- `src-tauri/src/media.rs:40-60`: the extension list is narrower than
  `audio.js:607`/`video.js:25` (`.wma`, `.mka`, `.amr`, `.ac3`, `.alac`, `.caf`,
  `.avi`, `.wmv`, `.ts`, `.m2ts`, `.mpg`, `.flv`).  Add types only for formats
  the app advertises; representative formats already work.
- Reader `infinity.desktop` already includes `audio/*` and `video/*`
  MIME types, but it is not the default handler; `mimeapps.list` keeps
  `infinity-media-open.desktop` for audio/video.  That is intentional.

### Reader test commands (live session)

```sh
# Package/plugin presence
gst-inspect-1.0 | grep -E 'mpg123|faad|flac|ogg|opus|vpx|isomp4|matroska|openh264|de265|avdec_h26|pipewiresink|pulsesink'
gst-inspect-1.0 pipewiresink
gst-inspect-1.0 pulsesink

# Audio sink / session
systemctl --user status pipewire pipewire-pulse wireplumber
wpctl status
pactl info
gst-launch-1.0 audiotestsrc ! autoaudiosink
gst-launch-1.0 filesrc location=/path/song.mp3 ! decodebin ! autoaudiosink
gst-launch-1.0 playbin uri=file:///path/movie.mkv

# Reader itself
GST_DEBUG=3 infinity /path/song.mp3
journalctl --user -b --no-pager | grep -Ei 'gst|pipewire|webkit'
```

If `audiotestsrc` fails, fix PipeWire/WirePlumber before blaming codecs.  If
`gst-inspect-1.0` shows the decoder but Reader fails, capture the Reader error
code and test the same file with `gst-play-1.0`; then decide between CORS and
sink.

---

## Archives

`E` has `7zip`, `file-roller`, `unrar`, `unzip`, `zip` (lines 180-184), so
ZIP/RAR/7z/TAR are covered by `file-roller` (`org.gnome.FileRoller.desktop`,
installed by the package; It uses `7z`, `unrar`, `unzip`/`zip`, `tar`).
The source ISO list has `file-roller`, `7zip`, `unzip`, `zip` but **no
`unrar`** (`iso/packages.x86_64:147-151`); add `unrar` there.

MIME defaults are missing, so double-click may show "Open with" instead of
opening directly.  Add to `mimeapps.list` and `infinityos-mime-setup`:

```ini
application/zip=org.gnome.FileRoller.desktop
application/x-7z-compressed=org.gnome.FileRoller.desktop
application/vnd.rar=org.gnome.FileRoller.desktop
application/x-tar=org.gnome.FileRoller.desktop
application/gzip=org.gnome.FileRoller.desktop
application/x-bzip2=org.gnome.FileRoller.desktop
application/x-xz=org.gnome.FileRoller.desktop
application/x-compressed-tar=org.gnome.FileRoller.desktop
application/x-bzip-compressed-tar=org.gnome.FileRoller.desktop
application/x-xz-compressed-tar=org.gnome.FileRoller.desktop
```

Files app "Open with" already works: `files-app.ts:3978-3986` replaces `%U`
with the path; `file-roller` accepts a local path and its own `%U` command.
`openAppWith` returns false for file-roller and the generic launch path is
correct.  Test:

```sh
xdg-mime query default application/zip
xdg-mime query default application/vnd.rar
file-roller /tmp/test.zip
7z l /tmp/test.7z
unrar l /tmp/test.rar
```

---

## Live-SD persistence

- Plain live boot: overlay is tmpfs (`profiledef.sh:25`), home is writable but
  volatile.  Recordings (`~/.local/share/infinityos/recordings` today), screenshots
  (`~/.local/share/infinityos/screenshots`), torrents
  (`~/Downloads/Torrents`) and XDG Pictures/Videos are all on that overlay and
  disappear at reboot.
- Persistent boot: a partition labelled `INFINITYOS-PERSIST` is added by GRUB
  as `cow_label=INFINITYOS-PERSIST` (`grub/grub.cfg:52-59`); the syslinux
  default entry does not add it.  `infinityos-persistence status` reports the
  mode (`infinityos-persistence:53-87`).
- Recommendation: put the save UI under the existing persistence helper:
  detect live + no `cow_label`/`cow_device`, show a banner in Recording,
  Screenshots, Torrents and Files, and offer "Prepare persistence" / "Save a
  copy to a disk".  Until then, use `$XDG_VIDEOS_DIR` and
  `$XDG_PICTURES_DIR` (as above) and show the warning when starting a
  recording or saving a screenshot.

---

## Manual test matrix

1. **Torrent association**
   - `xdg-mime query default application/x-bittorrent` →
     `infinity-torrent.desktop`.
   - Double-click `test.torrent` in Files and on the desktop; the Torrents
     window opens and the torrent appears in the list.
   - `infinity-open --app torrent /tmp/test.torrent` and
     `xdg-open magnet:?xt=...`; both add correctly.
2. **Torrent playback**
   - Add a multi-file torrent; select the first media file; Play.  Confirm
     mpv opens that file, not its neighbour.
   - Start playback at 1-5%; confirm it plays the downloaded prefix.  After
     the server growing-stream patch, confirm it continues past the initial
     edge.
3. **Recording/screenshots**
   - `capture.screenRecord()` → picker → stop; check
     `$XDG_VIDEOS_DIR/Screen recordings/*.webm` with `ffprobe`.
   - `capture.screenshot()` → check `$XDG_PICTURES_DIR/Screenshots/*.png`.
   - If keeping `wf-recorder`, record 10 s and verify the file is non-zero and
     playable; kill `wf-recorder` mid-recording and verify the UI reports the
     failure.
   - Live boot without `INFINITYOS-PERSIST`: record/screenshot, reboot, verify
     the warning and expected loss.
4. **Mini player**
   - Double-click an MP3; Play/Pause, Next/Previous, seek, volume.
   - Close X: audio stops (or pauses with the fallback); no background sound.
   - Collapse: compact bar remains; click chevron/dock meter to restore.
   - Escape closes and stops.
5. **Reader**
   - Run the GStreamer commands above; open MP3, M4A/AAC, FLAC, OGG/Opus, WAV,
     MP4/H.264, MKV/H.265, WebM/VP9.
   - If all fail, test `gst-launch-1.0 audiotestsrc ! autoaudiosink` and
     `wpctl status`; if only some fail, check the decoder plugin and Reader's
     `error.code` message.
6. **Archives**
   - Double-click ZIP/RAR/7z/TAR; `file-roller` opens.  Test `unrar`/`7z`
     extraction and Files app "Open with".
7. **App menu**
   - Open the launcher browse grid; confirm system utilities are absent (or
     under a "System" setting), search still finds them, and user apps
     (Files, Torrents, Reader, etc.) remain.

---

## Package-change summary

- E profile:
  - add `playerctl`, `mpv-mpris` (source list already has them);
  - `gst-plugin-pipewire`, `gst-plugins-bad`, `gst-plugins-ugly`,
    `gst-libav`, `gstreamer`, `gst-plugins-base`, `gst-plugins-good` are
    already present;
  - `pipewire` is pulled by `pipewire-pulse`/`gst-plugin-pipewire`; adding it
    explicitly is harmless;
  - `libavif`/`libjxl`/`libwebp` are pulled by `webkit2gtk-4.1`; `libheif` is
    not required for audio/video and would not fix Reader HEIC on Linux.
- Source ISO:
  - add `unrar` (E already has it);
  - add `playerctl`/`mpv-mpris` if the source list is used for a build;
  - consider `gst-plugin-pipewire` if the source list does not already pull it.
- Reader package:
  - move `gst-plugins-bad`, `gst-plugins-ugly`, `gst-libav` to `depends`;
  - add `gst-plugin-pipewire` (or documented optdepend).
