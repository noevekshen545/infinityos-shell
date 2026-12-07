import assert from "node:assert/strict";
import { test } from "node:test";
import { Window } from "happy-dom";

test("application rules render a shortcut recorder and extra settings", async () => {
  const window = new Window({ url: "https://infinityos.local/" });
  for (const [name, value] of Object.entries({
    window,
    document: window.document,
    localStorage: window.localStorage,
    HTMLElement: window.HTMLElement,
    HTMLInputElement: window.HTMLInputElement,
    HTMLTextAreaElement: window.HTMLTextAreaElement,
    HTMLSelectElement: window.HTMLSelectElement,
    Element: window.Element,
    Node: window.Node,
    Event: window.Event,
    KeyboardEvent: window.KeyboardEvent,
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  })) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }

  const { SettingsStore } = await import("../src/core");
  const { I18n } = await import("../src/i18n");
  const { AppCatalog } = await import("../src/apps");
  const { CustomizationCenter } = await import("../src/customization");
  const settings = new SettingsStore();
  settings.set({ language: "ru" });
  settings.set({
    appRules: {
      "firefox.desktop": {
        shortcut: "Ctrl+Alt+t",
        autostart: true,
        singleInstance: true,
        alwaysOnTop: true,
        pinned: true,
        hidden: false,
        skipTaskbar: true,
        command: "firefox",
        args: "--private-window",
        cwd: "/home/infinity",
        env: "MOZ_ENABLE_WAYLAND=1",
        floating: true,
        workspace: 2,
      },
    },
  });
  const host = window.document.createElement("div");
  window.document.body.append(host);
  const notifications: string[] = [];
  const i18n = new I18n("ru");
  const catalog = new AppCatalog({} as never, async () => "");
  const center = new CustomizationCenter({
    settings,
    i18n,
    catalog,
    domicile: {} as never,
    host,
    onNotify: (message) => notifications.push(message),
  });
  center.open("rules");

  const card = host.querySelector(".rule-card");
  assert.ok(card, "rule card");
  assert.match(card.textContent ?? "", /firefox\.desktop/);
  assert.match(card.textContent ?? "", /Сочетание клавиш/);
  assert.match(card.textContent ?? "", /Запускать при входе/);
  assert.match(card.textContent ?? "", /Поверх окон/);
  assert.match(card.textContent ?? "", /Не показывать в доке/);

  const shortcut = card.querySelector<HTMLInputElement>(".shortcut-input");
  assert.ok(shortcut, "shortcut input");
  assert.equal(shortcut.value, "Ctrl+Alt+t");
  shortcut.dispatchEvent(
    new window.KeyboardEvent("keydown", {
      key: "m",
      code: "KeyM",
      ctrlKey: true,
      altKey: true,
      bubbles: true,
    }),
  );
  const updated = host.querySelector<HTMLInputElement>(".shortcut-input");
  assert.ok(updated, "re-rendered shortcut input");
  assert.equal(updated.value, "Ctrl+Alt+m");
  assert.equal(settings.get().appRules["firefox.desktop"]?.shortcut, "Ctrl+Alt+m");
  assert.equal(notifications.length, 0);
  center.close();
});
