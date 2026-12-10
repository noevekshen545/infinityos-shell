import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const css = (): string =>
  readFileSync(path.join(process.cwd(), "src", "browser-app.css"), "utf8");

const rule = (selector: string): string => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`${escaped}\\s*\\{([^}]*)\\}`).exec(css());
  assert.ok(match !== null, `missing ${selector}`);
  return match[1];
};

test("download rows cannot widen or clip the sidebar", () => {
  for (const [selector, needles] of [
    [".browser-panel-body", ["min-width: 0", "max-width: 100%", "overflow-x: clip"]],
    [".browser-download-row", ["min-width: 0", "max-width: 100%", "overflow: hidden"]],
    [".browser-download-copy", ["flex: 1 1 80px", "min-width: 0", "overflow: hidden"]],
  ]) {
    const body = rule(selector);
    for (const needle of needles) {
      assert.ok(body.includes(needle), `${selector} must contain ${needle}`);
    }
  }
  const copy = css();
  assert.match(copy, /\.browser-download-copy b \{[^}]*text-overflow: ellipsis;[^}]*white-space: nowrap/s);
  assert.match(copy, /\.browser-download-copy small \{[^}]*text-overflow: ellipsis;[^}]*white-space: nowrap/s);
  assert.match(copy, /\.browser-download-actions \{[^}]*min-width: 0;[^}]*max-width: 100%;[^}]*flex-wrap: wrap/s);
  // Horizontal scrolling is available only when a row genuinely cannot fit.
  assert.match(copy, /\.browser-sidebar-content \{[^}]*overflow-x: auto;[^}]*overflow-y: auto/s);
});

test("the extension popup host is above the page and makes it inert while open", () => {
  assert.match(css(), /\.browser-extension-popup-host \{[^}]*z-index: 96;/s);
  assert.match(css(), /\.browser-extension-popup-backdrop \{[^}]*pointer-events: auto;[^}]*background: rgba\(4, 8, 16, \.34\);/s);
  assert.match(css(), /\.browser-app\.extension-popup-open \.browser-view-host \{[^}]*pointer-events: none;/s);
  assert.match(css(), /\.browser-app\.extension-popup-open \.browser-view,[\s\S]*?visibility: hidden;/s);
});
