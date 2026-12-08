import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const read = (relative: string): string =>
  readFileSync(path.join(process.cwd(), relative), "utf8");

test("Companion is offline and applies its embed mode before painting", () => {
  const page = read("../../iso/airootfs/usr/share/infinityos/companion/companions.html");
  assert.equal(page.includes("fonts.googleapis.com"), false);
  assert.match(page, /html\.embed-desktop/);
  assert.match(page, /html\.embed-settings/);
  assert.match(page, /infinity-companion-ready/);
  assert.match(page, /infinity-companion-state/);
  assert.match(page, /infinity-companion-configure/);
  assert.match(page, /infinity-companion-pet/);
});

test("the backend serves Companion without frame denial headers", () => {
  const server = read("../../iso/airootfs/usr/lib/infinityos/shell/server.py");
  assert.match(server, /\/companion\//);
  assert.match(server, /def _serve_companion/);
  const companion = server.slice(server.indexOf("def _serve_companion"));
  assert.equal(companion.slice(0, 1200).includes('"X-Frame-Options"'), false);
});

test("the shell and server share the API token with Domicile run commands", () => {
  assert.match(read("src/shell-api.ts"), /\.local\/share\/infinityos\/api\.token/);
  assert.match(read("../../iso/airootfs/usr/lib/infinityos/shell/core.py"), /fallback_token_paths/);
  assert.match(read("../../iso/airootfs/usr/lib/infinityos/shell/core.py"), /\.local.*share.*infinityos/);
});

test("send-shell commands are answered with their numbering", () => {
  const shell = read("src/shell.ts");
  assert.match(shell, /SHELL_COMMAND_HELP/);
  assert.match(shell, /\.commands\(SHELL_COMMAND_HELP/);
  assert.match(shell, /shell\.answer\?\./);
  assert.match(shell, /Result\.Ok/);
  const patch = read("scripts/patch-domicile-sdk.mjs");
  assert.match(patch, /call: "shell_commands"/);
  assert.match(patch, /call: "answer_shell_command"/);
  assert.match(patch, /sent: event\.sent/);
});

test("the panel layout button and the shortcut both call cycleLayout", () => {
  const shell = read("src/shell.ts");
  assert.match(shell, /dataset: \{ status: "layout" \}/);
  assert.match(shell, /on: \{ click: \(\) => void this\.cycleLayout\(\) \}/);
  assert.match(
    shell,
    /layoutChord === "alt\+shift" && isLayoutShortcut\(normalized\)[\s\S]{0,80}void this\.cycleLayout\(\);/,
  );
  assert.match(shell, /"Meta\+Shift\+L",/);
  assert.match(shell, /const layoutChord = normalizeChord\(shortcuts\.layout/);
});

test("the 1.3 removals our shell does not use stay absent", () => {
  const shell = read("src/shell.ts");
  const settings = read("src/system-settings.ts");
  assert.equal(shell.includes("idleWarnings"), false);
  assert.equal(settings.includes("inPrivate"), false);
  assert.equal(shell.includes("DOMICILE_SOCK"), false);
  assert.equal(/\("domicile",\s*"pointer"/.test(shell), false);
});

test("Companion and wallpaper use the shared, tested helpers", () => {
  assert.match(read("src/companion-desktop.ts"), /companionEmbedUrl/);
  assert.match(read("src/companion-desktop.ts"), /parseCompanionPetState/);
  assert.match(read("src/customization.ts"), /companionEmbedUrl/);
  assert.match(read("src/customization.ts"), /loadWallpaperLibrary/);
});
