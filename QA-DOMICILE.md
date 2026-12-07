# Domicile QA checklist

Checked in the design preview and in the ISO rootfs verification. The VM boot
check is the remaining manual step (Hyper-V needs elevation).

## Shell

- [x] Panel, dock, launcher, window frames, tiling and overview render.
- [x] Notifications with default action and inline reply.
- [x] Clipboard history popover, screenshots, screen recording indicator.
- [x] Control center quick toggles, media controls, night light, DND; action
      buttons use a two-column grid and stay inside the popover.
- [x] Power menu uses the styled modal for logout/reboot/shutdown/suspend.
- [x] Lock screen v2 with configurable layout/background/blur/dim, user
      avatar, actions, calendar, notes, quick note, system, media, battery,
      network and IAGENT widgets; the panel, dock, windows and desktop icons
      are hidden while locked, and global shortcuts are blocked.
- [x] On-screen keyboard with sticky Shift/Ctrl/Alt, arrows, hotkey and
      Settings → Keyboard entry (`wtype`).
- [x] IAGENT palette (`Meta+Shift+A`) shares sessions with the main agent;
      drags by its header, resizes, remembers its geometry, attaches images
      and text files, captures the full screen or a region, and transcribes
      voice into the composer. Quick notes (`Meta+Shift+N`) drags/resizes too.
      Notes (`Meta+Shift+O`) use the real notes backend. IAGENT carries no
      Hermes branding in the shell. Both palettes have a pin button that keeps
      them above all windows, survives outside clicks/Escape and is remembered
      across sessions.
- [x] Mini player and dock equalizer: draggable/resizable glass player,
      collapse to dock, animated bars above the dock, double-click to open,
      playerctl transport/seek/volume.
- [x] Global TTS (`Meta+Shift+S`) speaks the shell or primary selection via
      the configured backend; STT (`Meta+Shift+D`) records and inserts at the
      caret, with honest microphone/permission errors.
- [x] Desktop icon layer: saved positions, multi-select, rubber band, group
      drag, sorting/icon size, full context menus, create/paste/rename/delete,
      properties, send-to-desktop, and Files↔Desktop drag.
- [x] Seventeen shell design packs (Domicile, Liquid Glass, Islands, Windows 11,
      macOS, Minimal, Minimal Ring, Neon, Nordic, Paper, Retro, Compact, Noctalia,
      Notch, Atelier, Signal, Mosaic) with a live gallery.
      Domicile remains the original base look; the other sixteen rebuild the
      panel, dock, launcher, windows and popovers from scratch (Windows 11
      taskbar/Start menu, macOS menu bar/Launchpad, 90s taskbar, the Noctalia
      wallpaper-tinted bar, the notch-only shell, and the editorial/broadcast/
      bento desktops).
- [x] Wallpaper library: built-in gradients, any image, or a folder with a
      shell-owned file browser; recent images; random selection; the
      `Meta+Shift+W` quick-picker overlay with keyboard navigation.
- [x] Ten shell icon packs (Domicile, Rounded, Outline, Solid, Duotone,
      Glass, Neon, Mono, Pixel, Retro), ten generated XCursor themes
      (InfinityOS, Light, Neon, Mint, Rose, Gold, Ocean, Mono, Pixel,
      Shadow), and a system-font picker with ten common font stacks plus a
      free-form family field.
- [x] Shell backups: automatic rotating copies in
      `~/.config/infinityos/domicile/backups`, configurable keep count,
      manual create, list/restore/delete and a safety copy before restore.
- [x] Dock equalizer spans the full dock width, has no background/border and
      sits exactly on the top edge; bar count, height and opacity are editable
      in Customization → Dock.
- [x] Panel position can be top, bottom, left or right; side panels use their
      own width setting, vertical groups, popover anchoring and work-area
      exclusion.
- [x] Optional panel popovers: hover over the clock, control center,
      notifications, network, volume, clipboard, tray or power button to open
      its popover without a click; moving into the popover keeps it open and
      leaving closes it after a short delay.
- [x] Optional merged popovers: the popover grows directly out of the panel
      with no gap, a panel-coloured anchor bridge, flat touching corners and a
      stretch animation at the anchor for top, bottom, left and right panels.
- [x] “Adapt theme to wallpaper”: accent and glass tint follow the selected
      wallpaper palette and are saved in the settings store.
- [x] Window motion settings: ten presets each for open (including sand
      assembly), close (including fine sand), minimize, maximize/restore and
      drag (wave, jelly, pulse, swing, wobble, ripple and more), plus
      duration, motion curve, None and Custom CSS states. Window and cursor
      effects are off by default; presets are opt-in.
- [x] Inactive-window options: adjustable dimming, blur and desaturation for
      every unfocused window, with the focused window kept crisp.
- [x] Cursor effects: glow, trail, particles, comet and sparkles, with color,
      size, density, None and Custom CSS; all respect reduced motion and hide
      while the desk is locked.
- [x] Custom motion classes (`.window.infinity-anim-open/close/minimize/
      restore/drag`, `.cursor-fx-particle`) are injected from settings, with a
      one-click example template in the Animations section.
- [x] Panel keyboard-layout indicator (EN/RU/…), click and `Meta+Shift+L`
      cycling, hide toggle in Settings.
- [x] Inspector/edit mode: click any shell element, edit computed CSS,
      classes, attributes and text, inspect event listeners/JS functions, and
      persist the overrides.

## Files

- [x] Tabs: open, switch, close, close last tab reopens home.
- [x] Breadcrumbs and back/forward/up/history.
- [x] List and grid views, sorting, hidden files.
- [x] Search by name and file contents.
- [x] Multi-select with Ctrl/Shift, keyboard shortcuts, context menus.
- [x] Copy/paste through the operation queue with progress and cancel.
- [x] Drag-and-drop move/copy, drop on a folder or sidebar place.
- [x] Trash, restore, empty trash, permanent delete.
- [x] New folder/file, rename, batch rename with `{name}`/`{n}` patterns,
      properties and permissions.
- [x] Open with, archive extraction (`7z`), archive creation (`tar.gz`).
- [x] Favorites, recent folders, udisks mounts, `gio` server mount.
- [x] Windows `.exe/.msi/.lnk/.bat/.cmd/.com/.reg` launch directly through
      PortProton, with a bottom-right progress toast; MIME defaults are
      system-wide.

## Photos

- [x] Rust/GTK4 viewer with zoom/fit, rotate, prev/next, slideshow,
      fullscreen, drag-and-drop and image MIME defaults.

## Agent and notes

- [x] Hermes gateway lazy start/key, session list/new/search/pin/delete,
      history and replies; main and mini sessions stay in sync.
- [x] Notes opens the full ported InfinityOS module (Aurora skins) in a
      Domicile `<webview>`: folder tree, tags, favorites, trash/archive,
      search, graph, daily notes, templates, versions, comments, attachments,
      Markdown editor and the real `/api/notes` store. The previous small
      list/editor UI was removed.
- [x] Quick notes add/edit/pin/delete and convert to a full note through the
      same backend; JSON fallback preserves the real quick-notes store.

## PortProton

- [x] Launcher with Games/Prefixes/Versions/Settings/Logs, presets and
      per-game `.ppdb`; GE-Proton11-12 preinstalled; direct EXE launch and
      background job progress.

## ZIM

- [x] Rail 2.0 library/reader, nine themes, rail groups, mobile drawer;
      kiwix starts automatically when the app opens; uploads/folders/delete
      are kept.

## Resource monitor

- [x] Process list, search, sorting, tree view.
- [x] Process details from `/proc` (threads, VM, priority, nice, start, exe,
      command line, disk I/O).
- [x] End task and force kill with the styled confirmation.
- [x] Suspend/resume, priority and CPU affinity.
- [x] CPU/RAM/disk/network/GPU histories and per-core bars; fresh
      `infinity-monitor.json` from the Rust daemon is preferred over `/proc`.
- [x] Services tab (start/stop/restart via polkit).
- [x] Startup tab (enable/disable autostart entries).

## System settings

- [x] System, date/time/timezone, NTP, autostart, updates, default apps,
      accessibility, updates.
- [x] Displays: profile editor (enabled, scale, rotation, position), color
      temperature, colord profiles/calibration.
- [x] Network: interfaces, saved connections, IPv4/DNS, Wi-Fi, hidden Wi-Fi,
      enterprise 802.1X, firewall, captive portal, mobile broadband, proxy.
- [x] Bluetooth adapter, device list, pairing, trust/untrust, connect/
      disconnect, battery level and forget with confirmation; sound outputs/
      inputs, power profiles, idle/lid, printers (default/test/cancel),
      peripherals (USB/PCI/cameras/scanners/gamepads/UPS, camera and
      microphone tests).
- [x] Keyboard (layout/variant/options/model, quick presets, indicator
      toggle), cursor theme/size, mouse,
      touchpad and on-screen keyboard launcher.
- [x] Language/locale/timezone.
- [x] AI and speech: provider/cloud/local llama.cpp, model discovery and
      path selection, generation/sampling, memory/cache, GPU/CPU, server and
      agent flags, real URL check/start/stop/log/help/command-preview, TTS/STT
      providers, model paths, availability probes, global speech master
      switch, real TTS/STT test actions, Qdrant service/status.
- [x] Users and sessions, password change, lock session.

## Customization

- [x] Gradient palettes and per-surface direction/style controls.
- [x] Window icon file/SVG pickers.
- [x] Custom titlebar buttons: add up to eight buttons in Customization →
      Windows, pick a preset action (pin, fullscreen, maximize, minimize,
      close, snap left/right, center, workspace 1–4) or write a JavaScript
      action, choose an icon/emoji/URL and a left/right side; buttons render
      in every window and actions run live.
- [x] Python extension part behind the risk modal.
- [x] DOM JavaScript only through the explicit unsafe runner.
- [x] Widgets add/configure/remove with presets/search/import/export and a
      custom HTML/CSS/JS editor; Python widget behind the risk modal.
- [x] Extensions: CSS/HTML declarative, sandboxed JS, metadata, templates,
      preview and import/export.
- [x] Inspector/edit mode with live style, element, events and text tabs;
      saved overrides are injected before the first paint.

## ISO checks

- [x] Shell hash matches `dist/shell.js` (3 725 268 bytes,
      `216F29AE…949BB842`).
- [x] Zen ISO 5 562 376 192 bytes, SHA256 `fdd4393e…78480ed28`;
      all 30 verification checks PASS.
- [x] Cursor theme, correct `Name=InfinityOS`, and default pointer.
- [x] Domicile session launcher, autostart helper and tty1 profile.
- [x] Legacy session files and units absent.
- [x] Old `infinity-shell` app host and its Python modules present.
- [x] Portals routed through Domicile; Secret through gnome-keyring.
- [x] Rust/GTK4 Photos binary, Photos desktop entry and image MIME defaults.
- [x] Rust resource-monitor daemon installed (Zen build no longer skips it).
- [x] GE-Proton11-12 and PortWINE scripts preinstalled for PortProton.
- [x] ZIM rail 2.0 assets present.
- [x] zram-generator installed and configured (`min(ram/2, 8192)`, zstd).
- [x] Performance sysctl and fstrim/oomd/PPD/thermald services enabled.
- [x] Separate Torrent UI present in `shell.js`; media module backend untouched.
- [x] Infinity branding in shell UI, SDDM session entry and MOTD.
- [x] Normal/Zen kernel module checks.
- [ ] Boot the final ISO in Hyper-V and repeat the smoke test (needs UAC).

## Preview verification (2026-11-16)

- [x] Launcher renders 20 apps, with built-in SVG fallbacks where the icon
      theme has no asset.
- [x] Files renders rows, multi-selects, and batch rename with `{name}`/`{n}`
      emits the expected `mv` calls.
- [x] On-screen keyboard sends `wtype -- a`, `wtype -- !`,
      `wtype -k BackSpace` and `wtype -M ctrl -- c`.
- [x] Bluetooth shows connected/paired/trusted/battery chips and pair,
      connect, trust and forget actions for known devices.
- [x] Portals: file chooser, access, app chooser, screencast and print dialogs
      render and route answers.
- [x] Settings: all twelve tabs render without command errors; Monitors
      shows the physical mode, the logical resolution and the fixed-mode note.
- [x] Customization → Control center hides/shows individual quick toggles,
      sliders and action buttons; the popover follows the saved list.
- [x] Panel layout indicator switches EN→RU on click and through
      `Meta+Shift+L`; the Keyboard settings show quick layout presets and the
      show/hide toggle.
- [x] Notes opens the full ported web module in a 1180×740 window; the
      loading/error states, retry and “open in browser” actions are shown
      when the service is unavailable. IAGENT, quick notes and the inspector
      still open from their shortcuts; the inspector launches from
      Customization → Inspector.
- [x] Design gallery: all 11 packs apply distinct panel/dock/window/launcher
      styling, the active card follows the saved pack, and every pack keeps
      the panel, dock and launcher inside 1024×768 with no document overflow.
- [x] macOS pack refined as a modern macOS shell: 30px translucent menu bar
      with an app mark, floating glass dock with magnification, Sonoma-style
      Launchpad with page dots/large squircle icons, and 12px windows with
      30px titlebars and traffic lights.
- [x] Radical layout smoke test: Windows 11 becomes a bottom taskbar with a
      hidden dock and a left Start menu; Retro becomes a 90s taskbar/Start
      list; macOS becomes a menu bar + Launchpad; Nordic/Neon become vertical
      rails; all 11 pass at 1024×768 with zero document overflow. The default
      Domicile pack intentionally remains the original `style.css` look.
- [x] Partial design application: every design card offers whole pack,
      top panel, dock or application menu only. Component CSS is isolated on
      the panel/dock/launcher layers, active parts are shown on the card and
      can be reset independently from the design section.
- [x] Launcher layouts: Modern Domicile remains the default. Classic Infinity
      renders a sidebar with pinned apps and user folders, search/all apps,
      folder creation/rename/delete, drag-and-drop apps into folders, a
      folder popup with per-app removal, and folders persisted in settings.
- [x] Manual UI settings win over design packs: moving panel height,
      panel side width/opacity/blur/radius, dock size/opacity/radius, window
      radius/opacity/blur/border, titlebar height, active border, launcher
      width/columns/icons/opacity/blur or gaps records the setting as a manual
      override, forces it over the pack and can be reset from the design
      section. Untouched values keep the pack's original geometry. Custom
      palette colours (panel, dock, window, launcher, accent, text, borders)
      also apply over all eleven packs.
- [x] Panel positions left and right: the panel becomes a vertical 64px rail
      (width configurable), groups stack, windows are clamped into the work
      area, and side popovers anchor beside the rail.
- [x] Wallpaper library: built-in cards, image path, folder scanning, recent
      items, quick `Meta+Shift+W` picker, file/folder browser, image URL
      application and folder random selection were exercised in preview.
- [x] Appearance: the wallpaper-adaptive checkbox toggles `--accent` and
      `--wallpaper-tint` from the wallpaper palette (Aurora/Midnight/
      Graphite/Ocean) and persists the choice.
- [x] Lock screen: covers the shell chrome, renders its widgets/actions, and
      unlocks through the PAM-backed session; shortcuts stay blocked while
      locked.
- [x] Desktop icons appear from `~/Desktop`, context menus list create,
      paste, sort/icon-size, terminal/settings and properties actions, and
      Ctrl multi-select works.
- [x] AI and speech tab renders 11 cards / 99 rows at 1024 px and 800 px with
      no horizontal overflow; its HTTP actions are wired to the shell API.
- [x] Global read-selection posts the actual DOM selection text
      (`{"action":"read","text":"this selected sentence"}`) rather than
      relying only on the Wayland primary selection; the dictation pill
      reports missing microphones instead of pretending to record.
- [x] Animations: opening Notes plays the open preset and leaves no lingering
      animation; minimize keeps the window visible during the genie, then
      sets `display:none`; dock focus restores it with the restore preset;
      closing keeps the window for the particle/scale animation, spawns 12
      shards for the particle preset and removes it afterwards. Cursor
      particles are capped, follow the pointer and use the configured color.
      Custom open CSS applies `infinity-anim-open` and the user keyframes.
- [x] Keyboard settings render the cursor card (theme, size).
- [x] All 49 shortcut grabs are registered (capitalized `Meta+Shift+…` form);
      launcher, lock, theme, overview, notifications, tiling, layout, mini
      agent, notes, quick notes, OSK and customization respond.

## Inspector

- Open the control center → **Настройки оболочки** (or press
  `Meta+Shift+C`) → **Инспектор** → **Включить режим редактирования**.
- Hover an element and click it; use the Style, Element, Events and Text
  tabs. `Esc` or **Сохранить** exits. Rules persist across sessions; the
  section also has “Показать все” and “Очистить правила”.

## Known limits

- Interface languages are Russian and English.
- Domicile's current config has no HDR/VRR/tearing controls, and it cannot
  change the physical DRM mode or refresh rate; display scale only changes the
  logical resolution.
- File copy progress is per queue item, not per byte.
- Per-process network columns are not available; disk I/O is in details.
- Real TTS playback and STT microphone capture require an audio device; the
  Hyper-V preview host has none, so those paths are verified through the real
  backend contract and UI states, not by listening to audio.
- The dock equalizer is a decorative CSS animation: the player is owned by
  playerctl and the shell has no Web Audio tap into external playback.
- The final lock/unlock PAM flow needs a boot test on the built ISO; the
  preview exercises the component with a fake session.
