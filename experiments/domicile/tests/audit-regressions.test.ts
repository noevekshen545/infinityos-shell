import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { effectivePanelPosition, normaliseSettings } from "../src/core";
import { designThemeMode } from "../src/design-packs";
import { renderMarkdown } from "../src/notepad-markdown";

const src = (name: string): string =>
  readFileSync(path.join(process.cwd(), "src", name), "utf8");

const iso = (name: string): string =>
  readFileSync(
    path.join(process.cwd(), "..", "..", "iso", "airootfs", name),
    "utf8",
  );

test("monitor files follow the runtime UID and are resolved once", () => {
  const shell = src("shell.ts");
  assert.doesNotMatch(shell, /\/run\/user\/1000\//);
  assert.match(shell, /monitorPathList\(kind: "panel" \| "full"\)/);
  assert.match(shell, /resolveMonitorUid\(/);
  assert.match(src("tasks-app.ts"), /monitorPathsForUid\(uid\)\.full/);
  assert.match(src("widgets.ts"), /monitorPathsForUid\(uid\)/);
});

test("companions accept the local API origin but nothing else", () => {
  const shell = src("shell.ts");
  assert.match(shell, /isAllowedCompanionOrigin\(/);
  assert.match(shell, /companionApiOrigin\(\)/);
  assert.match(shell, /ownsSource\(event\.source\)/);
  const desktop = src("companion-desktop.ts");
  assert.match(desktop, /companionFrameBox\(this\.display/);
  assert.match(desktop, /recenter\(\): void/);
});

test("companions are above normal windows but below shell chrome", () => {
  const style = src("style.css");
  assert.match(style, /\.companion-desktop-frame\s*\{[^}]*z-index:\s*2;/s);
  assert.match(style, /\.companion-hits\s*\{[^}]*z-index:\s*2;/s);
  assert.match(style, /\.companion-fallback\s*\{[^}]*z-index:\s*2;/s);
  assert.match(style, /\.wm-host\s*\{\s*z-index:\s*var\(--layer-windows,\s*1\)/s);
  assert.match(style, /\.panel-layer\s*\{[^}]*z-index:\s*var\(--layer-panel,\s*30\)/s);
});

test("sounds unlock on the first gesture, await resume and report failures", () => {
  const sounds = src("sounds.ts");
  assert.match(sounds, /async prepare\(\): Promise<boolean>/);
  assert.match(sounds, /addEventListener\("pointerdown", unlock/);
  assert.match(sounds, /await context\.resume\(\)/);
  assert.match(sounds, /setErrorReporter/);
  assert.match(sounds, /fallbackWav/);
  assert.match(sounds, /destroy\(\): void/);
  assert.match(src("shell.ts"), /this\.sounds\.destroy\(\)/);
});

test("the performance advisor cancels its timers and avoids idle retries", () => {
  const advisor = src("performance-advisor.ts");
  assert.match(advisor, /private readonly timers = new Set<number>\(\)/);
  assert.match(advisor, /destroy\(\): void/);
  assert.doesNotMatch(advisor, /this\.schedule\(\(\) => void this\.checkOnce\(\), 8000\)/);
  assert.match(advisor, /if \(profile === null\)/);
  assert.match(src("shell.ts"), /this\.performance\.destroy\(\)/);
});

test("background polling never starts the backend or spawns fallback commands", () => {
  const api = src("shell-api.ts");
  assert.doesNotMatch(api, /ensureTokenWithRecovery/);
  assert.doesNotMatch(api, /result\.offline === true && method === "GET"/);
  assert.match(api, /async warmBackend\(\): Promise<void>/);
  const shell = src("shell.ts");
  assert.match(shell, /private async refreshMedia\(allowFallback = false\)/);
  assert.match(shell, /if \(!forceNetwork && this\.popover === "none"\)/);
  const apps = src("apps.ts");
  assert.match(apps, /if \(dirs\.length === 0\)/);
  assert.match(apps, /if \(!changed\) return;/);
});

test("pending notifications are capped and toast timers are cancelled", () => {
  const shell = src("shell.ts");
  assert.match(shell, /MAX_PENDING_NOTIFICATIONS = 128/);
  assert.match(shell, /queuePendingNotification/);
  assert.match(shell, /private removeToast\(toast: HTMLElement\)/);
  assert.match(shell, /this\.clearToastTimers\(\)/);
});

test("the launcher renders a real recent-apps section", () => {
  const shell = src("shell.ts");
  assert.match(shell, /RECENT_APPS_KEY/);
  assert.match(shell, /recordRecentApp\(app\)/);
  assert.match(shell, /this\.i18n\.t\("launcher\.recent"\)/);
  assert.match(src("customization.ts"), /key: "launcherShowRecent"/);
});

test("the shell never reloads after a clipboard denial", () => {
  const supervisor = src("shell-supervisor.ts");
  assert.match(supervisor, /NotAllowedError/);
  assert.match(supervisor, /clipboard/i);
  assert.match(src("clipboard.ts"), /export const copyText/);
});

test("locking closes overlays that sit above the lock screen", () => {
  const shell = src("shell.ts");
  const lock = shell.slice(shell.indexOf("private renderLock"));
  assert.match(lock, /this\.modal\.close\(\)/);
  assert.match(lock, /this\.closeContextMenus\(\)/);
  assert.match(lock, /this\.desktopIcons\?\.closeOverlays\(\)/);
});

test("desktop deletion only falls back to rm for the failed path", () => {
  const icons = src("desktop-icons.ts");
  assert.match(icons, /for \(const path of paths\)/);
  assert.match(icons, /gio trash -- \$\{shq\(path\)\}/);
  assert.doesNotMatch(icons, /rm -rf -- \$\{paths\.map/);
});

test("shrinking workspaces clamps the active workspace and windows", () => {
  const wm = src("wm.ts");
  assert.match(wm, /setWorkspaceCount\(count: number\)/);
  assert.match(wm, /window\.workspace = limit/);
  assert.match(src("shell.ts"), /this\.wm\.setWorkspaceCount\(settings\.workspaces\)/);
});

test("global shortcuts require a modifier", () => {
  const core = src("core.ts");
  assert.match(core, /export const isSafeShortcut/);
  assert.match(core, /SAFE_SHORTCUT_ALONE/);
  assert.match(src("customization.ts"), /isSafeShortcut\(chord\)/);
});

test("low-cost rendering is the safe default and covers native window cursors", () => {
  const shell = src("shell.ts");
  assert.match(
    shell,
    /if \(override === "off"\) return false;[\s\S]*?CPU-raster-safe default[\s\S]*?return true;/,
  );
  assert.doesNotMatch(shell, /getContext\("webgl2"\)/);
  assert.match(shell, /body\.classList\.add\("infinity-domicile"\)/);
  const wm = src("wm.ts");
  assert.match(wm, /paintSurfaceCursor/);
  assert.match(wm, /cursorImage/);
  const style = src("style.css");
  assert.match(style, /\.desktop\.performance-mode :not\(#infinity-performance\) \{[\s\S]*?animation: none !important/);
  const animations = src("animations.ts");
  assert.match(animations, /!this\.lowPower &&[\s\S]*?settings\.animations/);
  const clean = src("clean/ShellApp.tsx");
  assert.match(clean, /defaultPerformanceMode/);
  const cleanStyle = src("clean/clean.css");
  assert.match(cleanStyle, /\.clean-desktop\.performance-mode,\s*\.clean-desktop\.performance-mode \*,[\s\S]*?backdrop-filter: none !important/);
  assert.match(cleanStyle, /--panel-icon-shadow: none/);
  assert.match(
    cleanStyle,
    /\.clean-desktop\.performance-mode \.clean-wallpaper::before,\s*\.clean-desktop\.performance-mode \.clean-wallpaper::after,\s*\.clean-desktop\.performance-mode \.clean-wallpaper-grain \{\s*display: none !important;/,
  );
  // The clean shell must not wake its renderer main thread on every bare
  // pointermove, and drag/resize must coalesce to one commit per frame.
  assert.doesNotMatch(clean, /addEventListener\("pointermove", onPointerMove/);
  const cleanWm = src("clean/useWindowManager.ts");
  assert.match(cleanWm, /requestAnimationFrame\(\(\) => \{[\s\S]*?applyMove\(latest\)/);
});

test("cursor and icon theme names cannot inject shell code", () => {
  const injected = normaliseSettings({
    cursorTheme: "x\n$(touch /tmp/pwn)",
    iconTheme: "evil;rm -rf /",
  });
  assert.equal(injected.cursorTheme, "InfinityOS");
  assert.equal(injected.iconTheme, "Adwaita");
  const valid = normaliseSettings({
    cursorTheme: "Mine-Cursor_2",
    iconTheme: "Papirus-Dark",
  });
  assert.equal(valid.cursorTheme, "Mine-Cursor_2");
  assert.equal(valid.iconTheme, "Papirus-Dark");
  assert.match(src("shell.ts"), /XCURSOR_THEME=\$\{shellQuote\(settings\.cursorTheme\)\}/);
});

test("user and extension HTML is sanitized before entering the shell document", () => {
  const shell = src("shell.ts");
  assert.match(shell, /const DANGEROUS_HTML_TAGS = new Set\(/);
  assert.match(shell, /const sanitizeUserHtml = /);
  assert.match(shell, /const safeCustomHtml = sanitizeUserHtml\(settings\.customHtml\)/);
  assert.match(shell, /sanitizeUserHtml\(extension\.html\)/);
  assert.doesNotMatch(shell, /this\.userHtmlLayer\.innerHTML = settings\.customHtml/);
});

test("the lock screen is topmost and hides every competing overlay", () => {
  const lock = readFileSync(path.join(process.cwd(), "src", "lock-screen.css"), "utf8");
  assert.match(lock, /z-index: 2147483000/);
  const style = src("style.css");
  assert.match(style, /\.desktop\[data-locked="true"\] \.modal-backdrop/);
  assert.match(style, /\.desktop\[data-locked="true"\] \.wallpaper-picker-overlay/);
  assert.match(style, /\.desktop\[data-locked="true"\] \.code-help-backdrop/);
});

test("lazy backend start requires the explicit autostart marker", () => {
  assert.match(src("shell-api.ts"), /server\.autostart/);
  assert.match(src("notes-client.ts"), /server\.autostart/);
});

test("password prompts and Wi-Fi fields have a reveal control", () => {
  assert.match(src("modal.ts"), /modal-password-field/);
  assert.match(src("modal.ts"), /modal-reveal/);
  assert.match(src("system-settings.ts"), /private passwordField/);
  assert.match(src("system-settings.ts"), /password-reveal/);
  assert.match(src("style.css"), /\.modal-reveal/);
  assert.match(src("style.css"), /\.password-reveal/);
});

test("overview keeps minimized windows and restores them on focus", () => {
  const wm = src("wm.ts");
  assert.match(wm, /private overviewWindows\(\): ManagedWindow\[\]/);
  assert.match(wm, /overview-minimized/);
  assert.match(wm, /const wasMinimized = window\.minimized/);
  assert.match(wm, /if \(wasMinimized\) window\.minimized = false/);
});

test("layout switching is serialized and reverts on failure", () => {
  const shell = src("shell.ts");
  assert.match(shell, /private layoutPending = false/);
  assert.match(shell, /this\.layoutPending = true/);
  assert.match(shell, /this\.keymaps = previous/);
});

test("tiling scroll shortcuts are documented and reveal the focused tile", () => {
  const sheet = src("shortcut-sheet.ts");
  assert.match(sheet, /"tilingScrollPrev"/);
  assert.match(sheet, /"tilingScrollNext"/);
  assert.match(sheet, /"tilingResizePrev"/);
  assert.match(sheet, /"tilingResizeNext"/);
  assert.match(sheet, /Meta\+Wheel/);
  const core = src("core.ts");
  assert.match(core, /tilingScrollPrev: "Meta\+PageUp"/);
  assert.match(core, /tilingResizeNext: "Meta\+Ctrl\+Right"/);
  const wm = src("wm.ts");
  assert.match(wm, /private revealScrollWindow/);
  assert.match(wm, /this\.revealScrollWindow\(window\)/);
});

test("tiling mode removes window controls and macOS keeps a chrome-free menu bar", () => {
  const style = src("style.css");
  const wm = src("wm.ts");
  const macos = src(path.join("designs", "macos-tahoe.css"));
  assert.match(style, /\.window\.tiling-frame \.window-button/);
  assert.match(style, /\.window\.tiled \.titlebar[\s\S]*display: none !important/);
  assert.match(wm, /classList\.toggle\(\s*"tiling-frame"/);
  assert.match(
    macos,
    /\.panel\.panel-top \{[\s\S]*?background: transparent !important[\s\S]*?box-shadow: none !important[\s\S]*?backdrop-filter: none !important/,
  );
  assert.match(macos, /\.dock-bottom[\s\S]*?overflow: visible !important/);
  assert.match(macos, /transform 240ms cubic-bezier\(0\.22, 1, 0\.36, 1\)/);
});

test("HTML and website wallpapers stay sandboxed and opt-in", () => {
  const core = src("core.ts");
  assert.match(core, /"html",\s*"url"/);
  assert.match(core, /wallpaperHtmlScripts/);
  assert.match(core, /wallpaperPauseOnBattery/);
  const settings = normaliseSettings({
    wallpaperMode: "url",
    wallpaperUrl: "javascript:alert(1)",
  });
  assert.equal(settings.wallpaperUrl, "");
  assert.equal(
    normaliseSettings({
      wallpaperMode: "url",
      wallpaperUrl: "https://example.com/wallpaper",
    }).wallpaperUrl,
    "https://example.com/wallpaper",
  );
  assert.equal(
    normaliseSettings({ wallpaperHtmlScripts: true, developerMode: false })
      .wallpaperHtmlScripts,
    false,
  );
  const shell = src("shell.ts");
  assert.match(shell, /sandbox", scripts \? "allow-scripts" : ""/);
  assert.doesNotMatch(shell, /allow-same-origin/);
  assert.match(shell, /private suspendHtmlWallpaper/);
  assert.match(shell, /wallpaperPauseReason/);
});

test("HTML and website wallpaper modes are available in shell settings", () => {
  const customization = src("customization.ts");
  assert.match(customization, /\["html", this\.bi\("HTML-файл", "HTML file"\)\]/);
  assert.match(customization, /\["url", this\.bi\("Сайт", "Website"\)\]/);
  assert.match(customization, /private applyHtmlWallpaper/);
  assert.match(customization, /private applyUrlWallpaper/);
  assert.match(src("wallpaper-picker.ts"), /htmlTitle/);
  assert.match(src("wallpaper-picker.ts"), /this\.mode === "html"/);
});

test("portal answers match SDK 3.0", () => {
  const portal = src("portal-dialog.ts");
  assert.match(portal, /Agent: 18/);
  assert.match(portal, /Canceled: 20/);
  assert.match(portal, /Refused: 21/);
  assert.match(portal, /Agent: 15/);
});

test("settings changes only refresh widgets when widget inputs change", () => {
  assert.match(src("shell.ts"), /this\.widgets\.refresh\(\)/);
  assert.match(src("widgets.ts"), /refresh\(\): void/);
});

test("drag, resize and dock previews are cancelled cleanly", () => {
  assert.match(src("wm.ts"), /pointercancel/);
  assert.match(src("shell.ts"), /dockPreviewToken/);
});

test("backend idle defaults never re-enable blanking", () => {
  const core = iso(path.join("usr", "lib", "infinityos", "shell", "core.py"));
  const web = iso(path.join("usr", "share", "infinityos", "shell", "apps", "settings.js"));
  assert.match(core, /"idle_minutes": 0/);
  assert.match(web, /idle_minutes == null \? 0/);
});

test("LAN sharing and public media routes normalize and resolve before checks", () => {
  const sharing = iso(path.join("usr", "lib", "infinityos", "shell", "sharing.py"));
  const server = iso(path.join("usr", "lib", "infinityos", "shell", "server.py"));
  assert.match(sharing, /posixpath\.normpath\(path\)/);
  assert.match(server, /os\.path\.isabs\(str\(name\)\)/);
  assert.match(server, /ext = resolved\.suffix\.lower\(\)/);
  assert.match(server, /extension origin unavailable/);
});

test("MCP files_read cannot bypass settings_get masking", () => {
  const mcp = iso(path.join("usr", "lib", "infinityos", "shell", "mcp_server.py"));
  assert.match(mcp, /Config files are not readable through files_read/);
});

test("security passphrases never use the disk-backed cache", () => {
  const client = src("security-client.ts");
  assert.match(client, /\/dev\/shm\/infinityos-security/);
  assert.doesNotMatch(client, /\.cache\/infinityos\/security-/);
});

test("files navigation ignores stale readDir results", () => {
  assert.match(src("files-app.ts"), /navToken/);
  assert.match(src("files-app.ts"), /token !== this\.navToken/);
});

test("closing MiniAgent during permission stops the microphone", () => {
  assert.match(src("mini-agent.ts"), /if \(!this\.open\)/);
  assert.match(src("mini-agent.ts"), /track\.stop\(\)/);
});

test("per-display panel slots keep each pack's own placement", () => {
  const shell = src("shell.ts");
  assert.match(shell, /class: "panel-slot"/);
  assert.match(shell, /effectivePanelPosition\(settings\)/);
  const render = shell.slice(
    shell.indexOf("private renderPanels"),
    shell.indexOf("private renderExtraPanels"),
  );
  assert.doesNotMatch(render, /panel\.style\.setProperty\("top"/);
  assert.doesNotMatch(render, /panel\.style\.setProperty\("height"/);
  assert.match(src("wm.ts"), /effectivePanelPosition\(/);
});

test("markdown never emits markup inside link attributes", () => {
  const probe = renderMarkdown("[x](https://ok.com/`<img src=x onerror=alert(1)>`)");
  assert.doesNotMatch(probe, /<img/i);
  assert.doesNotMatch(probe, /<code/i);
  assert.equal(renderMarkdown("[x](javascript:alert(1))"), "<p>x</p>");
  assert.match(renderMarkdown("**bold**"), /<strong>bold<\/strong>/);
});

test("Domicile and XCursor clients share one pixel-hotspot cursor theme", () => {
  const system = iso(path.join("usr", "lib", "infinityos", "shell", "system.py"));
  const sync = iso(path.join("usr", "lib", "infinityos", "shell", "theme_sync.py"));
  assert.match(system, /def _engine_cursor_theme/);
  assert.match(system, /cursor_theme.*_engine_cursor_theme/);
  assert.match(system, /endswith\("-Domicile"\)/);
  assert.doesNotMatch(system, /return value \+ "-Domicile"/);
  assert.match(sync, /def engine_cursor_name/);
  assert.match(sync, /"cursor_theme": engine_cursor_name\(cursor\)/);
  assert.match(sync, /or cfg\.get\("cursor_theme"\) or "InfinityOS"/);
});

test("legacy custom themes resolve to a pack's real light or dark palette", () => {
  assert.equal(designThemeMode("macos", "custom", "#f4f4f4"), "light");
  assert.equal(designThemeMode("macos", "custom", "#101010"), "dark");
  assert.equal(designThemeMode("windows11", "custom", "#f4f4f4"), "light");
  assert.equal(designThemeMode("paper", "custom", "#101010"), "light");
  assert.equal(designThemeMode("nordic", "custom", "#f4f4f4"), "dark");
  assert.equal(designThemeMode("domicile", "custom", "#101010"), undefined);
  const shell = src("shell.ts");
  assert.match(shell, /designThemeMode\(/);
  assert.match(
    shell,
    /const customTheme = settings\.themeMode === "custom" && forcedTheme === undefined/,
  );
});

test("fixed design packs keep their panel edge", () => {
  const base = {
    shellDesign: "domicile" as const,
    panelDesign: "inherit" as const,
    panelPosition: "top" as const,
  };
  assert.equal(effectivePanelPosition({ ...base, shellDesign: "windows11" }), "bottom");
  assert.equal(effectivePanelPosition({ ...base, shellDesign: "retro" }), "bottom");
  assert.equal(effectivePanelPosition({ ...base, shellDesign: "nordic" }), "left");
  assert.equal(effectivePanelPosition({ ...base, shellDesign: "atelier" }), "left");
  assert.equal(effectivePanelPosition({ ...base, shellDesign: "macos" }), "top");
  assert.equal(
    effectivePanelPosition({ ...base, shellDesign: "macos", panelPosition: "bottom" }),
    "bottom",
  );
  assert.equal(effectivePanelPosition({ ...base, panelDesign: "windows11" }), "bottom");
  assert.equal(effectivePanelPosition({ ...base, panelPosition: "bottom" }), "bottom");
});

test("Windows 11 taskbar lists running applications", () => {
  const shell = src("shell.ts");
  assert.match(shell, /class: "panel-tasks"/);
  assert.match(shell, /private renderPanelTasks/);
  assert.match(shell, /panelTaskKey/);
  assert.match(shell, /private panelTaskButton/);
  const css = readFileSync(
    path.join(process.cwd(), "src", "designs", "windows11-24h2.css"),
    "utf8",
  );
  assert.match(css, /\.panel-tasks/);
  assert.match(css, /\.panel-task-count/);
});

test("Windows 11 left Start also left-aligns the launcher", () => {
  const css = readFileSync(
    path.join(process.cwd(), "src", "designs", "windows11-24h2.css"),
    "utf8",
  );
  assert.match(css, /data-win11-menu="left"[^{}]*\.launcher/);
  assert.match(css, /transform-origin: bottom left/);
});

test("Windows 11 menu-left CSS also matches a panel-only design", () => {
  const css = readFileSync(
    path.join(process.cwd(), "src", "designs", "windows11-24h2.css"),
    "utf8",
  );
  assert.match(
    css,
    /\[data-win11-menu="left"\] \[data-shell-design="windows11"\] \.panel-left/,
  );
});

test("Power treats an absent idle timer as never", () => {
  const settings = src("system-settings.ts");
  assert.match(settings, /blank_after_seconds \?\? 0/);
  assert.match(settings, /lock_after_seconds \?\? 0/);
});

test("personal wallpaper roots are served by the public image route", () => {
  const server = iso(path.join("usr", "lib", "infinityos", "shell", "server.py"));
  assert.match(server, /home \/ "Pictures"/);
  assert.match(server, /home \/ "Wallpapers"/);
});

test("MCP is read-only by default and guards every write tool", () => {
  const core = iso(path.join("usr", "lib", "infinityos", "shell", "core.py"));
  const mcp = iso(path.join("usr", "lib", "infinityos", "shell", "mcp_server.py"));
  assert.match(core, /"allow_write": False/);
  assert.match(mcp, /"store_flatpak"/);
  assert.match(mcp, /"docker_run"/);
  assert.match(mcp, /"docker_remove_image"/);
});
