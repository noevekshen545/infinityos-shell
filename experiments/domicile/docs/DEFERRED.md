# Deferred work

## 2026-12-17 - XCursor hotspots and the shell cursor pipeline

**Status:** resolved in the shell/ISO tree  
**Area:** cursor themes, settings sync, Domicile DRM pointer

### What was wrong

An earlier note assumed Domicile's `DrmCursorFactory` treated an XCursor
hotspot as a DIP value. It does not:

- `ui/ozone/platform/drm/domicile/drm_cursor_factory.cc` passes the XCursor
  file's `hotspot` to `CreateImageCursor` / `CreateAnimatedCursor` unchanged.
- `BitmapCursorFactory::CreateImageCursor` stores that point unchanged, and
  `DrmCursor::GetBitmapLocationLocked()` subtracts it from the pointer's panel
  pixels before calling `drmModeSetCursor2`. The engine unit test expects the
  raw `(3, 4)` hotspot at scale 2.0.

The generated `InfinityOS*-Domicile` themes therefore had half-size hotspots
at 2x (for example `4,2` in a 48 px arrow instead of `8,4`), so arrow, hand
and text transitions jumped away from the pointer on HiDPI displays.

At the same time the shell painted only the default arrow as a CSS data URL
(`applyShellCursor`). Moving over a button switched from Chromium's custom
image-cursor path to Domicile's native XCursor theme path, mixing sizes,
hotspots and cursor-plane updates on every arrow -> hand transition.

### Fix

- `mkcursors.py` generates pixel-scaled hotspots for every nominal size, and
  both copies in the shell and ISO trees are identical. The `-Domicile`
  directories remain as byte-identical compatibility aliases for older user
  configs rather than a second hotspot format.
- `/etc/infinityos/domicile*.json`, `system.py`, `theme_sync.py`,
  `system-settings.ts` and `theme_sync.engine_cursor_name()` select the base
  theme (`InfinityOS`) for Domicile and fold legacy `-Domicile` names back to
  it. GTK/Qt, XSETTINGS, session.env and the engine now share one pixel-hotspot
  theme.
- `shell.ts` no longer overrides root/desktop with a CSS cursor image; all
  pointer shapes come from the same XCursor theme as native windows. Cursor
  theme/size changes persist through the settings API and session.env and
  apply when the session next starts (the settings UI already says so).

### Remaining engine work

Domicile's `DrmCursorFactory::GetTurnedDefaultCursor()` returns a fresh
`BitmapCursor` for every native cursor request and `CursorLoader` does not
cache platform cursors on unrotated outputs. A shape change therefore still
uploads a cursor bitmap and calls `drmModeSetCursor2`; on NVIDIA 620 that path
can block the DRM thread. That needs an engine change (cache platform cursors
or amortize cursor-plane updates) and hardware verification, not a shell
rebuild.

### Related deferred UI gap

The Customization Center's cursor/icon pickers list installed themes from
`/api/appearance/themes`, but there is no in-UI "install from file/URL" control
even though `/api/appearance/theme/upload` and
`/api/appearance/theme/download` exist in `server.py`. A small install button
could reuse those routes.
