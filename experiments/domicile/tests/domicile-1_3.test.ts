import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const read = (name: string): string =>
  readFileSync(path.join(process.cwd(), "src", name), "utf8");

test("the 1.2 idle warning config field is gone", () => {
  assert.doesNotMatch(read("system-settings.ts"), /warn_before_seconds\s*:/);
});

test("the shell watches idle through the 1.3 session API", () => {
  const shell = read("shell.ts");
  assert.match(shell, /idleBeforeBlanking/);
  assert.match(shell, /idleAfter/);
});

test("System Settings exposes the 1.3 compositor controls", () => {
  const settings = read("system-settings.ts");
  for (const field of [
    "keyRepeatConfig(",
    "spellcheckConfig(",
    "lockdownConfig(",
    "displayVideoConfig(",
    "adaptive_sync",
    "sdr_white",
    "typing_repeat_pause_ms",
    "cursor_hide_when_typing",
  ]) {
    assert.ok(settings.includes(field), field);
  }
});

test("development source maps stay out of the ISO", () => {
  const root = path.join(process.cwd(), "..", "..");
  const cleanup = readFileSync(
    path.join(root, "iso", "airootfs", "root", "customize_airootfs.sh"),
    "utf8",
  );
  assert.match(cleanup, /-name '\*\.js\.map' -delete/);
  const luckysheet = path.join(
    root,
    "iso",
    "airootfs",
    "usr",
    "share",
    "infinityos",
    "shell",
    "static",
    "luckysheet",
  );
  assert.equal(existsSync(path.join(luckysheet, "luckysheet.esm.js.map")), false);
  assert.equal(existsSync(path.join(luckysheet, "luckysheet.umd.js.map")), false);
});

test("theme changes reach Domicile's native apps", () => {
  const root = path.join(process.cwd(), "..", "..");
  const shell = read("shell.ts");
  assert.match(shell, /\/api\/ui\/apply/);
  assert.match(shell, /\/api\/system\/theme-sync/);
  const themeSync = readFileSync(
    path.join(root, "iso", "airootfs", "usr", "lib", "infinityos", "shell", "theme_sync.py"),
    "utf8",
  );
  assert.match(themeSync, /def save_domicile_theme/);
  assert.match(themeSync, /"accent_color"/);
  assert.match(themeSync, /"reduced_motion"/);
  const server = readFileSync(
    path.join(root, "iso", "airootfs", "usr", "lib", "infinityos", "shell", "server.py"),
    "utf8",
  );
  assert.match(server, /UI_SECTIONS = \([^)]*"a11y"/);
});

test("the updater asks for a reboot after LTS or NVIDIA changes", () => {
  const root = path.join(process.cwd(), "..", "..");
  const update = readFileSync(
    path.join(root, "iso", "airootfs", "usr", "lib", "infinityos", "shell", "system_update.py"),
    "utf8",
  );
  assert.match(update, /"linux-lts"/);
  assert.match(update, /"nvidia-open-dkms"/);
  assert.match(update, /"nvidia-utils"/);
});

test("the window manager is display-aware", () => {
  const wm = read("wm.ts");
  for (const token of [
    "displayForWindow",
    "workAreaFor",
    "reconcileDisplays",
    "activeDisplay",
    "dockScope",
  ]) {
    assert.ok(wm.includes(token), token);
  }
  const shell = read("shell.ts");
  assert.ok(shell.includes("dockScope"));
});

test("workspace digits do not depend on a focused window", () => {
  const shell = read("shell.ts");
  const start = shell.indexOf("private handleChord");
  const end = shell.indexOf("private openLauncher");
  assert.ok(start !== -1 && end > start);
  const handler = shell.slice(start, end);
  const digit = handler.indexOf("/^workspace(\\d)$/");
  const gate = handler.indexOf("this.wm.focusedKey === undefined) return;");
  assert.ok(digit !== -1, "workspace digit branch");
  assert.ok(gate !== -1, "focus gate");
  assert.ok(digit < gate, "workspace digits must run before the focus gate");
});

test("reconcile keeps shell-hosted windows", () => {
  const wm = read("wm.ts");
  assert.match(wm, /window\.kind === "shell"\) continue;/);
  assert.match(wm, /this\.focus\(options\.key\);/);
});

test("closing a client waits for the compositor", () => {
  const wm = read("wm.ts");
  assert.match(wm, /pendingClose/);
  assert.match(wm, /close-requested/);
  assert.doesNotMatch(
    wm,
    /domicile\.windows\.close\(window\.appId\);\s*\} catch \{\s*\/\/ Already gone\.\s*\}\s*this\.dismissWindow/,
  );
});

test("legacy pages stop their backends after close", () => {
  const shell = read("shell.ts");
  for (const route of [
    "/api/zim/stop",
    "/api/agent/server/stop",
    "/api/fractique/stop",
  ]) {
    assert.ok(shell.includes(route), route);
  }
  assert.match(shell, /domicile-close/);
});

test("Fractalis server stop route and orphan cleanup exist", () => {
  const root = path.join(process.cwd(), "..", "..");
  const server = readFileSync(
    path.join(root, "iso", "airootfs", "usr", "lib", "infinityos", "shell", "server.py"),
    "utf8",
  );
  assert.match(server, /\/api\/fractique\/stop/);
  const fractique = readFileSync(
    path.join(root, "iso", "airootfs", "usr", "lib", "infinityos", "shell", "fractique.py"),
    "utf8",
  );
  assert.match(fractique, /def cleanup_orphans/);
  assert.match(fractique, /fractique-server\.pid/);
});

test("the system tray button is visible with no items", () => {
  const shell = read("shell.ts");
  assert.match(shell, /if \(settings\.panelShowTray\) \{/);
  assert.doesNotMatch(shell, /settings\.panelShowTray && tray\.length > 0/);
  assert.match(shell, /icon\("tray", 17\)/);
});

test("file manager keyboard navigation and Open With routing", () => {
  const files = read("files-app.ts");
  for (const token of [
    "moveSelection(",
    "ArrowDown",
    "PageDown",
    "data-window-autofocus",
    "openWith?.",
  ]) {
    assert.ok(files.includes(token), token);
  }
  assert.match(files, /this\.go\(target, false\)/);
  const wm = read("wm.ts");
  assert.ok(wm.includes("data-window-autofocus"));
});

test("audio opens the native mini player and Media handles chosen files", () => {
  const shell = read("shell.ts");
  assert.match(shell, /AUDIO_EXTENSIONS = new Set\(\[/);
  assert.match(shell, /"\.wav"/);
  assert.match(shell, /this\.openMiniPlayer\(\);/);
  assert.doesNotMatch(shell, /api\/miniplayer", \{ action: "open" \}/);
  assert.match(shell, /openAppWith\(/);
  assert.match(shell, /identity\.includes\("--app media"\)/);
});

test("companions survive a cached frame on every enable", () => {
  const companions = read("companion-desktop.ts");
  assert.match(companions, /loadParams\.set\("_"/);
  assert.match(companions, /this\.frame !== frame \|\| this\.ready/);
});

test("lock screen system stats do not wait for notes", () => {
  const shell = read("shell.ts");
  const start = shell.indexOf("private async refreshLockExtras");
  const end = shell.indexOf("private showLockError");
  const body = shell.slice(start, end);
  const monitor = body.indexOf('for (const path of await this.monitorPathList("panel"))');
  const notes = body.indexOf("// Notes are comparatively expensive");
  assert.ok(monitor !== -1, "monitor read");
  assert.ok(notes !== -1, "notes block");
  assert.ok(monitor < notes, "monitor must be read before notes");
});

test("widgets expose expanded layouts and richer monitor/weather data", () => {
  const widgets = read("widgets.ts");
  for (const token of [
    "toggleExpanded(",
    "EXPANDED_SIZE",
    "EXPANDABLE_WIDGETS",
    "monitorFull(",
    "onOpenTaskManager",
    "widget-weather-hero",
    "widget-weather-details-grid",
    "widget-hourly",
    "widget-cores",
    "widget-disk-mounts",
    "widget-media-progress",
    "forecast_days=7",
    "weatherVisual(",
  ]) {
    assert.ok(widgets.includes(token), token);
  }
  const core = read("core.ts");
  assert.ok(core.includes("compactWidth"));
  assert.ok(core.includes("expanded: item.expanded === true"));
  const css = read("style.css");
  for (const token of [".widget-weather-hero", ".widget-detail-row", ".widget-cores", ".widget-hourly"]) {
    assert.ok(css.includes(token), token);
  }
});
