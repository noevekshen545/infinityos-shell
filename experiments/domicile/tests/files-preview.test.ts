import assert from "node:assert/strict";
import { test } from "node:test";
import { Window } from "happy-dom";

test("the file manager preview is hidden unless explicitly enabled", async () => {
  const window = new Window({ url: "https://infinityos.local/" });
  for (const [name, value] of Object.entries({
    window,
    document: window.document,
    localStorage: window.localStorage,
    HTMLElement: window.HTMLElement,
    Element: window.Element,
    Node: window.Node,
    Event: window.Event,
  })) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }

  const { FilesApp } = await import("../src/files-app");
  const make = (): InstanceType<typeof FilesApp> =>
    new FilesApp({
      domicile: {} as never,
      lang: "en",
      run: async () => "",
      notify: () => undefined,
      confirm: async () => false,
      close: () => undefined,
    });

  window.localStorage.clear();
  assert.equal(make().element().classList.contains("preview-hidden"), true);

  window.localStorage.setItem("infinityos.domicile.files.preview", "1");
  assert.equal(make().element().classList.contains("preview-hidden"), false);

  window.localStorage.setItem("infinityos.domicile.files.preview", "0");
  assert.equal(make().element().classList.contains("preview-hidden"), true);
});
