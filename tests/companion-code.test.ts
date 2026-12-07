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
