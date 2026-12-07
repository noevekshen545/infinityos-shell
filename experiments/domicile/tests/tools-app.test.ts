import assert from "node:assert/strict";
import { test } from "node:test";
import { Window } from "happy-dom";

test("the tools app renders every section without replacement characters", async () => {
  const window = new Window({ url: "https://infinityos.local/" });
  for (const [name, value] of Object.entries({
    window,
    document: window.document,
    HTMLElement: window.HTMLElement,
    Element: window.Element,
    Node: window.Node,
    Event: window.Event,
  })) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }

  const { ToolsApp } = await import("../src/tools-app");
  const empty = {
    ok: true,
    status: 200,
    value: {},
    error: "",
  };
  const app = new ToolsApp({
    api: { get: async () => empty, post: async () => empty } as never,
    lang: "ru",
    run: async () => "",
    notify: () => {},
    confirm: async () => true,
  });
  const root = app.element();
  app.open();
  await new Promise((resolve) => window.setTimeout(resolve, 0));

  assert.ok(root.querySelector(".tools-dashboard"));
  assert.match(root.textContent ?? "", /Инструменты/);
  assert.ok(!(root.textContent ?? "").includes("\uFFFD"), "the UI must not contain replacement characters");

  for (const tab of ["network", "security", "storage", "files", "vault"] as const) {
    app.setTab(tab);
    await new Promise((resolve) => window.setTimeout(resolve, 0));
    assert.ok(root.querySelector(".tools-dashboard"), `${tab} should keep the rail`);
    assert.ok(!(root.textContent ?? "").includes("\uFFFD"), `${tab} must not contain replacement characters`);
  }
});
