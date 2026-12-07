# Deferred work

## 2026-12-02 — Normalize XCursor hotspots for third-party cursor themes

**Status:** deferred until after final9 hardware validation  
**Priority:** P3 (visual correctness on HiDPI; built-in themes are already safe)

### Problem

Domicile's `DrmCursorFactory` passes an XCursor file's hotspot to Chromium as a
DIP value without dividing it by the image scale:

- `ui/ozone/platform/drm/domicile/drm_cursor_factory.cc`
- `GetTurnedDefaultCursor()` computes `image_scale = loaded_size / theme_size`
  but passes the raw XCursor `hotspot` to `CreateImageCursor` /
  `CreateAnimatedCursor`.

The built-in cursors are generated twice by
`experiments/domicile/packaging/mkcursors.py` (and the ISO copy in
`iso/airootfs/usr/lib/infinityos/mkcursors.py`):

- `InfinityOS*` — pixel hotspots for ordinary XCursor clients;
- `InfinityOS*-Domicile` — constant DIP hotspots for the Domicile engine.

`/etc/infinityos/domicile.json` selects `InfinityOS-Domicile`.

A third-party XCursor theme (for example a KDE/Breeze cursor pack) still stores
pixel hotspots, so at 1.5x/2x the engine can place the arrow/hand/text cursor
away from the real pointer. Switching shape over the panel, dock or a button
then looks like the cursor jumps.

### Preferred fix

Fix the engine once, upstream of the shell:

```text
dip_hotspot = round(pixel_hotspot / image_scale)
```

Pass `dip_hotspot` to `CreateImageCursor` / `CreateAnimatedCursor` and add an
engine unit test with a theme whose 48 px image has hotspot `(8, 4)` at 2x,
expecting the drawn hotspot to be `(4, 2)` DIP.

This requires rebuilding the Chromium/Domicile engine, so it is not part of a
normal shell/ISO iteration.

### Shell/ISO fallback while the engine is unchanged

When a third-party cursor theme is installed or selected:

1. Copy the theme into `~/.local/share/icons/<name>-Domicile`.
2. Rewrite every XCursor image chunk's `xhot`/`yhot` to the DIP hotspot for its
   shape (`pointer` -> `4,2`, `hand` point -> `8,2`, others -> `12,12`).
3. Write `theme.cursor_theme = "<name>-Domicile"` for the engine while keeping
   the plain `<name>` in `session.env` for XCursor clients.
4. Preserve the original theme so uninstalling/reverting works.

The existing `mkcursors.py` already has the DIP-hotspot mode; the fallback is a
normalizer for external themes, not a new cursor format.

### Acceptance

- KDE/Breeze cursor at 1.5x and 2x: arrow -> hand -> text -> resize transitions
  keep the visual tip on the pointer; no sideways/vertical jump.
- `domicile status --json` remains healthy; no extra engine crashes.
- Verifier parses an external 48 px cursor and expects `4,2` DIP.
- Built-in `InfinityOS-Domicile` continues to pass existing checks.

### Related deferred UI gap

The Customization Center's cursor/icon pickers list installed themes from
`/api/appearance/themes`, but there is no in-UI "install from file/URL" control
even though `/api/appearance/theme/upload` and
`/api/appearance/theme/download` exist in `server.py`. A small install button
could reuse those routes; keep it separate from the hotspot normalization.
