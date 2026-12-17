import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const root = path.join(process.cwd(), "..", "..");
const read = (relative: string): string =>
  readFileSync(path.join(root, relative), "utf8");

test("the companion builder exposes custom JavaScript and its help", () => {
  const custom = read("iso/airootfs/usr/share/infinityos/companion/js/companions-custom.js");
  for (const token of [
    "SCRIPT_LIMIT",
    "INFINITY_SCRIPT",
    "scriptEnabled",
    "compileScript",
    "makeScriptSection",
    "openScriptHelp",
    "function draw(ctx, pet, t, r, hue, glow, api)",
    "function eyes(ctx, pet, r, hue, t, api)",
    "Код получает canvas",
  ]) {
    assert.ok(custom.includes(token), token);
  }
  const page = read("iso/airootfs/usr/share/infinityos/companion/companions.html");
  for (const token of [".cb-script-code", ".cb-help-card", ".cb-help-code", ".cb-script-toggle"]) {
    assert.ok(page.includes(token), token);
  }
});

test("the infinity example compiles with draw and eyes", () => {
  const custom = read("iso/airootfs/usr/share/infinityos/companion/js/companions-custom.js");
  const match = /const INFINITY_SCRIPT = String\.raw`([\s\S]*?)`;/.exec(custom);
  assert.ok(match, "INFINITY_SCRIPT template");
  const factory = new Function(
    "api",
    `"use strict";\n${match[1]}\n; return { draw: typeof draw === "function", eyes: typeof eyes === "function" };`,
  );
  assert.deepEqual(factory({}), { draw: true, eyes: true });
});

test("the infinity companion is available in the species picker and renderer", () => {
  const data = read("iso/airootfs/usr/share/infinityos/companion/js/companions-data.js");
  assert.match(data, /id: 'infinity'/);
  assert.match(data, /infinity\(c, p, t, r, h, g\) \{/);
  assert.match(data, /infinity: \{/);
  const customization = read("experiments/domicile/src/customization.ts");
  assert.match(customization, /id: "infinity"/);
});

test("the desktop scene applies live settings, mix, popups and chat channels", () => {
  const page = read("iso/airootfs/usr/share/infinityos/companion/companions.html");
  assert.match(page, /mix:\s*flag\("mix"\)/);
  assert.match(page, /boot\.mix==='1'/);
  assert.match(page, /S\.mix=true/);
  assert.match(page, /const isDesktopEmbed=/);
  assert.match(page, /B\.l=isDesktopEmbed\?10:14/);
  assert.match(page, /html\.embed-desktop\.companion-quiet \.event-card/);
  assert.doesNotMatch(page, /html\.embed-desktop \.chat,\s*html\.embed-desktop \.toast/);
  assert.match(page, /window\.parent\.postMessage\(\{type:'infinity-companion-chat-size'/);
  assert.match(page, /window\.parent\.postMessage\(\{type:'infinity-companion-chat-close'/);
  assert.match(page, /window\.parent\.postMessage\(\{type:'infinity-companion-settings'/);
  assert.match(page, /window\.__LUMEN_MACROS__=data\.macros/);
  assert.match(page, /data\.type==='infinity-companion-reset'/);
  // The weighted decision must not select options whose precondition failed,
  // and spawning in mix mode must pick a species for each new pet.
  assert.match(page, /if\(!\(o\[1\]>0\)\)return 0;/);
  assert.match(page, /while\(WORLD\.pets\.length<next\)\{[\s\S]*?const sp=S\.mix\?mixOrder\[WORLD\.pets\.length%mixOrder\.length\]:S\.species;/);
});

test("quiet mode keeps creature visuals while popups stay toggleable", () => {
  const system = read("iso/airootfs/usr/share/infinityos/companion/js/companions-system.js");
  assert.match(system, /window\.__LUMEN_MACROS__/);
  assert.match(system, /function usableMacros/);
  assert.match(system, /app\.S\.sound = false;/);
  assert.equal(system.includes("app.S.thoughts = false"), false);
  assert.equal(system.includes("app.S.emotes = false"), false);
  assert.equal(system.includes("app.S.links = false"), false);
  assert.equal(system.includes("settings.thoughts = false"), false);
});

test("the companion layer is same-origin, live-configurable and has an offline fallback", () => {
  const desktop = read("experiments/domicile/src/companion-desktop.ts");
  const css = read("experiments/domicile/src/companion.css");
  assert.match(read("experiments/domicile/src/companion-protocol.ts"), /protocol === "http:"/);
  assert.match(read("experiments/domicile/src/companion-protocol.ts"), /protocol === "https:"/);
  const customization = read("experiments/domicile/src/customization.ts");
  const shell = read("experiments/domicile/src/shell.ts");
  assert.match(desktop, /import "\.\/companion\.css"/);
  assert.match(desktop, /companionPageCandidates/);
  assert.match(desktop, /companionDesktopParams/);
  assert.match(desktop, /companionConfigurePayload/);
  assert.match(desktop, /infinity-companion-chat-size/);
  assert.match(desktop, /infinity-companion-chat-close/);
  assert.match(desktop, /private checkWatchdog\(\)/);
  assert.match(desktop, /private renderFallback\(\)/);
  assert.match(desktop, /COMPANION_FALLBACK_SPECIES/);
  assert.match(desktop, /scheduleRetry\(true, true\)/);
  assert.match(desktop, /private startFrameLoad\(\)/);
  assert.match(desktop, /loadParams\.set\("_"/);
  // The fallback is a minimal abstract aura, never fake creatures with
  // eyes/species names that could be mistaken for the LUMEN roster.
  assert.doesNotMatch(desktop, /companion-fallback-(pet|name|eye)/);
  assert.doesNotMatch(css, /\.companion-fallback-(pet|name|eye)/);
  assert.match(css, /\.desktop \.companion-chat-layer\s*\{[^}]*z-index:\s*60;/s);
  assert.match(css, /\.companion-fallback-orb/);
  assert.match(customization, /companionPageUrl\(companionOverride\)/);
  assert.match(customization, /infinity-companion-settings/);
  assert.match(customization, /postCompanionConfig/);
  assert.match(customization, /companionConfigurePayload/);
  assert.match(shell, /companionFallbackOrigin\(\)/);
  assert.match(shell, /companionPostTargetOrigin\(/);
});

test("every ISO build path stages the companion assets beside shell.js", () => {
  const customize = read("iso/airootfs/root/customize_airootfs.sh");
  assert.match(customize, /cp -a \/usr\/share\/infinityos\/companion \/usr\/share\/infinityos\/domicile\/companion/);
});
