import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { isMetaRelease } from "../src/overview-chord";

const src = (name: string): string =>
  readFileSync(path.join(process.cwd(), "src", name), "utf8");

test("isMetaRelease recognises the compositor's modifier names", () => {
  assert.equal(isMetaRelease({ key: "Meta", code: "MetaLeft" }), true);
  assert.equal(isMetaRelease({ key: "OS", code: "OSLeft" }), true);
  assert.equal(isMetaRelease({ key: "Super_L", code: "Super_L" }), true);
  assert.equal(isMetaRelease({ key: "Tab", code: "Tab" }), false);
  assert.equal(isMetaRelease({ key: "Shift", code: "ShiftLeft" }), false);
});

test("Win+Tab remembers a chord-opened overview and activates it on Meta release", () => {
  const shell = src("shell.ts");
  assert.match(shell, /private overviewChordOpened = false;/);
  assert.match(shell, /cycleOverview\(direction: 1 \| -1 = 1, viaChord = false\)/);
  assert.match(shell, /if \(viaChord\) this\.overviewChordOpened = true;/);
  assert.match(shell, /cycleOverview\(1, true\)/);
  assert.match(shell, /cycleOverview\(-1, true\)/);
  // The panel button and workspace overview call setOverview directly, so they
  // must not set the hold flag.
  assert.match(shell, /this\.wm\.setOverview\(!this\.wm\.overview\)/);
  // Releasing Win activates the highlight, including from a focused webview.
  assert.match(shell, /const overviewRelease = \(event: KeyboardEvent\): void => \{/);
  assert.match(shell, /if \(!this\.overviewChordOpened\) return;/);
  assert.match(shell, /if \(!isMetaRelease\(event\)\) return;/);
  assert.match(shell, /this\.wm\.activateOverview\(\);\s*this\.overviewChordOpened = false;/);
  assert.match(shell, /document\.addEventListener\("keyup", overviewRelease, true\)/);
  assert.match(shell, /"domicile-guest-keyup" as keyof DocumentEventMap/);
  // Any close path clears the flag through onOverviewChange.
  assert.match(shell, /if \(!open\) this\.overviewChordOpened = false;/);
});

test("the overview hint mentions release-to-open in both languages", () => {
  const i18n = src("i18n.ts");
  assert.match(i18n, /"overview\.hint": "[^"]*отпустите Win — открыть/);
  assert.match(i18n, /"overview\.hint": "[^"]*release Win — open/);
});
