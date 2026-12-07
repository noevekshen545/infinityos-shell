import assert from "node:assert/strict";
import { test } from "node:test";
import { Window } from "happy-dom";
import { buildSelector, readInspectorState, writeInspectorState } from "../src/inspector";

test("structural inspector selectors survive persistence", () => {
  const window = new Window({ url: "https://infinityos.local/" });
  Object.defineProperty(globalThis, "window", { value: window, configurable: true });
  Object.defineProperty(globalThis, "document", { value: window.document, configurable: true });
  Object.defineProperty(globalThis, "localStorage", {
    value: window.localStorage,
    configurable: true,
  });
  window.localStorage.clear();
  window.document.body.innerHTML =
    '<div id="root"><section><span></span><span></span></section></div>';
  const element = window.document.querySelectorAll("section span")[1];
  assert.ok(element instanceof window.HTMLElement);
  const selector = buildSelector(element, { pathOnly: true });
  assert.match(selector, />/);
  writeInspectorState({ version: 1, rules: { [selector]: { style: { color: "red" } } } });
  const state = readInspectorState();
  assert.deepEqual(state.rules[selector], { style: { color: "red" } });
});
