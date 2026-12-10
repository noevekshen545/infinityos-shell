import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const src = (name: string): string =>
  readFileSync(path.join(process.cwd(), "src", name), "utf8");

const layerValue = (css: string, name: string): number => {
  const match = new RegExp(`--${name}:\\s*(\\d+)`).exec(css);
  assert.ok(match !== null, `missing --${name}`);
  return Number(match[1]);
};

test("shell layers keep overlays above windows in both windows-over-bars modes", () => {
  const style = src("style.css");
  const root = /\.desktop\s*\{([\s\S]*?)\n\}/.exec(style)?.[1] ?? "";
  assert.ok(root !== "", "missing .desktop layer token block");

  const windows = layerValue(root, "layer-windows");
  const panel = layerValue(root, "layer-panel");
  const dock = layerValue(root, "layer-dock");
  const popover = layerValue(root, "layer-popover");
  const toast = layerValue(root, "layer-toast");
  const launcher = layerValue(root, "layer-launcher");
  const overlay = layerValue(root, "layer-overlay");
  const dialog = layerValue(root, "layer-dialog");
  const osd = layerValue(root, "layer-osd");

  // Normal mode: window host is behind panel and dock.
  assert.ok(windows < panel, "windows must start below the panel band");
  assert.ok(windows < dock, "windows must start below the dock band");

  // Windows-over-bars must only lift the window host above panel/dock.
  const over = /\.desktop\.windows-over-bars\s*\{([^}]*)\}/.exec(style)?.[1] ?? "";
  const overWindows = layerValue(over, "layer-windows");
  assert.ok(overWindows > panel, "windows-over-bars must lift windows above the panel");
  assert.ok(overWindows > dock, "windows-over-bars must lift windows above the dock");
  assert.ok(overWindows < popover, "popovers must stay above windows");
  assert.ok(overWindows < toast, "toasts must stay above windows");
  assert.ok(overWindows < launcher, "the launcher must stay above windows");
  assert.ok(overWindows < overlay, "the overlay layer must stay above windows");
  assert.ok(overWindows < dialog, "dialogs must stay above windows");
  assert.ok(overWindows < osd, "the OSD must stay above windows");

  // .chrome must not create a stacking context that traps its children.
  assert.match(style, /\.chrome\s*\{[^}]*z-index:\s*auto/s);
  assert.doesNotMatch(style, /\.chrome\s*\{[^}]*z-index:\s*\d/s);
  assert.match(style, /\.wm-host\s*\{\s*z-index:\s*var\(--layer-windows,\s*1\)/s);
  assert.match(
    src("launcher-classic.css"),
    /\.launcher-layer\s*\{[^}]*z-index:\s*var\(--layer-launcher/s,
  );
  assert.match(style, /\.dialog-layer\s*\{[^}]*z-index:\s*var\(--layer-dialog,\s*500\)/s);
});

test("modal host and settings are parented to the always-on-top dialog layer", () => {
  const shell = src("shell.ts");
  const style = src("style.css");
  assert.match(shell, /this\.overlayLayer\.append\(this\.dialogLayer\)/);
  assert.match(shell, /this\.modal = new ModalHost\(this\.dialogLayer\)/);
  assert.match(
    shell,
    /this\.systemSettings = new SystemSettings\(\{\s*host: this\.dialogLayer/s,
  );
  assert.match(
    shell,
    /host: this\.dialogLayer,[\s\S]*?backups: this\.backups/,
  );
  // Lock screen keeps its own much larger z-index inside the same overlay.
  assert.match(src("lock-screen.css"), /z-index:\s*2147483000/);
  assert.match(style, /\.desktop\[data-locked="true"\] \.dialog-layer/);
});

test("inputFocusRing toggles the class on the document root", () => {
  const shell = src("shell.ts");
  const style = src("style.css");
  assert.match(
    shell,
    /document\.documentElement\.classList\.toggle\("no-input-focus-ring", focusRingOff\)/,
  );
  assert.match(
    style,
    /:where\(html\.no-input-focus-ring, \.desktop\.no-input-focus-ring\) input:focus-visible/s,
  );
  assert.match(
    style,
    /:where\(html\.no-input-focus-ring, \.desktop\.no-input-focus-ring\)[\s\S]*?outline:\s*none !important/,
  );
  assert.match(
    style,
    /:where\(html\.no-input-focus-ring, \.desktop\.no-input-focus-ring\)[\s\S]*?box-shadow:\s*none !important/,
  );
  assert.match(style, /\.launcher-search:focus-within/);
});

test("Notepad uses the in-shell picker before any zenity/yad fallback", () => {
  const notepad = src("notepad-app.ts");
  const shell = src("shell.ts");
  assert.match(notepad, /private async pickInShell/);
  assert.match(notepad, /mode: "open"/);
  assert.match(notepad, /mode: "save"/);
  assert.match(notepad, /--file-selection", "--modal", "--center"/);
  assert.match(shell, /pickFile: \(request\) => this\.pickNotepadFile\(request\)/);
  assert.match(
    shell,
    /new FilePickerDialog\(\{\s*host: this\.dialogLayer/s,
  );
  // The last-resort typed path prompt also prefers the shell dialog layer.
  assert.match(notepad, /document\.querySelector<HTMLElement>\("\.dialog-layer"\)/);
});

test("windows-over-bars is an opt-in shell setting, off by default", () => {
  const core = src("core.ts");
  const customization = src("customization.ts");
  const i18n = src("i18n.ts");
  assert.match(core, /windowsOverBars:\s*false/);
  assert.match(
    customization,
    /key:\s*"windowsOverBars",[\s\S]*?section:\s*"windows",[\s\S]*?kind:\s*"toggle"/,
  );
  assert.match(i18n, /"custom\.windowsOverBars":\s*"Окна могут перекрывать панель и док"/);
  assert.match(i18n, /"custom\.windowsOverBars":\s*"Windows may cover the panel and dock"/);
});
