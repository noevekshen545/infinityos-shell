import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const src = (name: string): string =>
  readFileSync(path.join(process.cwd(), "src", name), "utf8");

test("Infinity dock sits close to the bottom edge and clears a bottom panel", () => {
  const css = src("designs/domicile.css");
  assert.match(
    css,
    /\.desktop\[data-shell-design="domicile"\] \.dock-bottom\s*\{[\s\S]*?top:\s*calc\(100% - 14px\) !important;/,
  );
  assert.match(
    css,
    /\.desktop\[data-shell-design="domicile"\]\[data-panel="bottom"\] \.dock-bottom\s*\{[\s\S]*?top:\s*calc\(100% - var\(--panel-height, 46px\) - 8px\) !important;/,
  );
});
