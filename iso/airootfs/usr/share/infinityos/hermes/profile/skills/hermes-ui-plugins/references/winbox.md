# WinBox quirks in the Infinity frontend

Loading and CDN URLs are covered in SKILL.md step 4 (unversioned jsDelivr bundle, offline fallback). This file is the behavioral quirk set, from real plugin work (apps-panel).

## Title bar: name vs URL

WinBox shows the URL in the title bar by default. Setting a custom `titleBarText` replaces it with your text and hides the link. To show BOTH the app name and the URL, pass `urlTitle: true` (WinBox 0.2.x). If a CDN build predates that option, the only reliable way to keep the link visible is to not override `titleBarText` at all.

## Empty body / missing iframe

`iframe: true` does not always produce the iframe in CDN builds — the window can open with an empty `.winbox-body`. Do not trust the option; verify by DOM after creation and repair: ~300ms after `new Winbox(...)`, locate `win.el .winbox-body` and its `iframe`; if the iframe is absent, create one (`position:absolute; inset:0; border:0`) and append it to the body; if present but with no `src`, set `src` to the app URL. The delay matters: the WinBox DOM builds asynchronously, so an immediate check can miss it.

## Stale state after close (onClose not firing)

`onClose` can fail to fire when a window is closed. When a plugin's UI state (e.g. an "active" indicator derived from a JS map of open windows) depends on it, add a watchdog via `api.setInterval` (every ~2s): for each tracked instance check `document.documentElement.contains(win.el)` and drop entries whose element left the DOM, then re-render. The UI state then converges on DOM truth regardless of whether the library callback ran.

General rule: plugin state that mirrors third-party window/document liveness must be reconciled against the DOM on an interval, not against library callbacks alone.

## Renaming an app / changing its URL while a window is open

Track open windows in a `name -> Winbox` map keyed by app name. On rename, move the map entry (and any 'running' flag) to the new key before re-rendering, or the open window becomes orphaned. To detect a URL change, do NOT read `win.url` — it is not a reliable property in 0.2.x; read the actual iframe's `src` attribute from the window body and compare, setting `ifr.src = newUrl` only when it differs (an unconditional reassignment reloads the page and loses user state).

## Versioning

The unversioned jsDelivr bundle serves 0.2.8x; never pin a version (higher published versions don't exist and 404 silently — see SKILL.md step 4).
