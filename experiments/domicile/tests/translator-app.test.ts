import assert from "node:assert/strict";
import { test } from "node:test";
import { Window } from "happy-dom";

test("the translator app renders OCR languages and a translated result", async () => {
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

  const { TranslatorApp } = await import("../src/translator-app");
  const app = new TranslatorApp({
    api: {
      async get() {
        return {
          ok: true,
          status: 200,
          error: "",
          value: {
            ocr: [{ code: "eng", name: "English" }, { code: "rus", name: "Русский" }],
            targets: [{ code: "en", name: "English" }, { code: "ru", name: "Русский" }],
            default_source: "eng+rus",
          },
        };
      },
      async post() {
        return {
          ok: true,
          status: 200,
          error: "",
          value: {
            ok: true,
            original: "Settings",
            translated: "Настройки",
            output_path: "/home/infinity/Pictures/Translator/translated.png",
            preview: "",
            coverage: 100,
            unknown: [],
          },
        };
      },
    } as never,
    lang: "ru",
    initialPath: "/tmp/test.png",
    run: async () => "",
    notify: () => {},
  });
  const root = app.element();
  app.open();
  await new Promise((resolve) => window.setTimeout(resolve, 0));

  assert.ok(root.querySelector(".translator-dashboard"));
  assert.ok(!(root.textContent ?? "").includes("\uFFFD"));
  assert.match(root.textContent ?? "", /Переводчик/);
  const selects = Array.from(root.querySelectorAll("select")) as HTMLSelectElement[];
  assert.equal(selects[0]?.value, "eng");
  assert.equal(selects[1]?.value, "en");
  assert.equal(selects[2]?.value, "ru");

  const internals = app as unknown as {
    imagePath: string;
    translate: () => Promise<void>;
    tab: string;
    result: Record<string, unknown>;
  };
  internals.imagePath = "/tmp/test.png";
  await internals.translate();
  assert.equal(internals.result.ok, true);
  assert.equal(internals.tab, "image");
  assert.match(root.textContent ?? "", /translated\.png/);
});
