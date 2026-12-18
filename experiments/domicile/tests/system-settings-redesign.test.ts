import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { Window } from "happy-dom";

const src = (name: string): string =>
  readFileSync(path.join(process.cwd(), "src", name), "utf8");

const ALL_TABS = [
  "system",
  "programs",
  "display",
  "sharing",
  "network",
  "bluetooth",
  "sound",
  "power",
  "privacy",
  "printers",
  "drivers",
  "peripherals",
  "input",
  "language",
  "ai",
  "backends",
  "updates",
  "models",
  "users",
];

const installDom = async (): Promise<Window> => {
  const window = new Window({ url: "https://infinityos.local/" });
  for (const [name, value] of Object.entries({
    window,
    document: window.document,
    localStorage: window.localStorage,
    HTMLElement: window.HTMLElement,
    HTMLInputElement: window.HTMLInputElement,
    HTMLSelectElement: window.HTMLSelectElement,
    HTMLTextAreaElement: window.HTMLTextAreaElement,
    Element: window.Element,
    Node: window.Node,
    Event: window.Event,
    KeyboardEvent: window.KeyboardEvent,
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  })) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  window.localStorage.clear();
  window.document.documentElement.lang = "ru";
  return window;
};

const wait = (ms = 35): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

test("System Settings redesign is imported once and scopes its visual tokens", () => {
  const settings = src("system-settings.ts");
  const css = src("system-settings-redesign.css");
  assert.match(settings, /import "\.\/system-settings-redesign\.css";/);
  assert.match(css, /\.desktop \.system-settings\s*\{/);
  assert.match(css, /\.desktop\[data-theme="light"\] \.system-settings\s*\{/);
  assert.match(css, /\.system-settings \.ss-toggle-grid\s*\{/);
  assert.match(css, /\.system-settings \.rule-toggle-track\s*\{/);
  assert.match(css, /\.system-settings \.system-output:empty\s*\{\s*display: none;/);
  assert.match(css, /\.system-settings \.ai-section-nav\s*\{/);
  assert.match(settings, /private offlineState\(/);
  assert.match(settings, /private emptyState\(/);
  assert.match(settings, /const TAB_SUBTITLES: Record<Tab,/);
});

test("every System Settings tab renders polished fallback content without raw keys", async () => {
  await installDom();
  const { SettingsStore } = await import("../src/core");
  const { I18n } = await import("../src/i18n");
  const { SystemSettings } = await import("../src/system-settings");
  const settings = new SettingsStore();
  settings.set({ language: "ru" });
  const i18n = new I18n("ru");
  const host = document.createElement("div");
  document.body.append(host);
  const system = new SystemSettings({
    host,
    settings,
    i18n,
    run: async () => "",
    displays: () => [
      {
        name: "eDP-1",
        width: 1920,
        height: 1080,
        scale: 1,
        x: 0,
        y: 0,
        modeWidth: 1920,
        modeHeight: 1080,
        refreshMhz: 60000,
        adaptiveSync: "unsupported",
        hdr: "unsupported",
      },
    ],
    apps: () => [{ id: "zen-browser.desktop", name: "Браузер" }],
    getLanguage: () => "ru",
    setLanguage: () => undefined,
    showKeyboard: () => undefined,
    getLayoutIndicator: () => true,
    setLayoutIndicator: () => undefined,
    confirm: async () => false,
    prompt: async () => null,
    notify: () => undefined,
  });

  const subtitles = new Set<string>();
  for (const tab of ALL_TABS) {
    system.open(tab as never);
    await wait();
    const overlay = host.querySelector(".system-settings");
    assert.ok(overlay, `overlay for ${tab}`);
    const header = overlay.querySelector(".custom-header");
    assert.ok(header?.querySelector("h1")?.textContent, `title for ${tab}`);
    const subtitle = header?.querySelector("p")?.textContent ?? "";
    assert.ok(subtitle.length > 10, `subtitle for ${tab}`);
    subtitles.add(subtitle);
    const body = overlay.querySelector(".custom-body");
    assert.ok(body, `body for ${tab}`);
    assert.equal(body.getAttribute("data-tab"), tab);
    assert.equal(body.querySelectorAll(".ss-loading").length, 0, `loading settled for ${tab}`);
    const text = body.textContent ?? "";
    assert.ok(text.trim().length > 40, `content for ${tab}`);
    assert.doesNotMatch(text, /system\.(network|tab)\.[a-zA-Z]/, `raw i18n key on ${tab}`);
    assert.equal(
      body.querySelectorAll(".custom-body > p.empty, .custom-card > p.empty").length,
      0,
      `bare empty placeholder on ${tab}`,
    );
    assert.ok(body.querySelector(".custom-card"), `card content on ${tab}`);
  }
  assert.equal(subtitles.size, ALL_TABS.length, "every tab has its own subtitle");

  // Extensions & widgets moved to Shell Settings: no catalog tab or footer link remains here.
  system.open("system" as never);
  await wait();
  const settingsOverlay = host.querySelector(".system-settings");
  assert.ok(settingsOverlay);
  assert.equal(settingsOverlay.querySelector('.custom-nav-item[data-tab="expansions"]'), null);
  assert.equal(settingsOverlay.querySelector(".settings-sidebar-link"), null);
  assert.equal(settingsOverlay.querySelector(".settings-sidebar-footer"), null);

  // Fallback tab-specific states
  system.open("system" as never);
  await wait();
  let body = host.querySelector(".custom-body")!;
  assert.equal(body.querySelectorAll(".ss-info-tile").length, 4);
  assert.match(body.textContent ?? "", /InfinityOS/);
  assert.match(body.textContent ?? "", /Демо-режим/);
  assert.doesNotMatch(body.textContent ?? "", /^—$/);

  system.open("programs" as never);
  await wait();
  body = host.querySelector(".custom-body")!;
  assert.ok(body.querySelector(".ss-offline-card"), "programs offline state");
  assert.ok(body.querySelector(".ss-feature-grid"), "programs feature overview");
  assert.match(body.textContent ?? "", /Повторить/);

  system.open("privacy" as never);
  await wait();
  body = host.querySelector(".custom-body")!;
  assert.equal(body.querySelectorAll(".ss-toggle-grid .rule-toggle").length, 13);

  system.open("ai" as never);
  await wait();
  body = host.querySelector(".custom-body")!;
  assert.equal(body.querySelectorAll(".ai-nav-chip").length, 12);

  system.open("users" as never);
  await wait();
  body = host.querySelector(".custom-body")!;
  assert.ok(body.querySelector(".ss-account"));
  assert.match(body.textContent ?? "", /infinity/);

  system.close();
});

test("System tab shows live host, OS, kernel, session and time data when available", async () => {
  await installDom();
  const { SettingsStore } = await import("../src/core");
  const { I18n } = await import("../src/i18n");
  const { SystemSettings } = await import("../src/system-settings");
  const settings = new SettingsStore();
  settings.set({ language: "ru" });
  const i18n = new I18n("ru");
  const host = document.createElement("div");
  document.body.append(host);
  const server = {
    "hostnamectl":
      " Static hostname: infinity\nOperating System: InfinityOS 1.3\nHardware Model: ThinkPad X1 Carbon Gen 9",
    "uname": "Linux infinity 6.12.8-zen1 #1 ZEN SMP x86_64 GNU/Linux",
    "timedatectl":
      "Local time: Чт 2026-12-17 10:42:18 MSK\nTime zone: Europe/Moscow (MSK, +0300)\nSystem clock synchronized: yes\nNTP service: active",
  };
  const system = new SystemSettings({
    host,
    settings,
    i18n,
    run: async (argv) => {
      const command = argv.join(" ");
      if (argv[0] === "sh" && command.includes("os-release")) return "InfinityOS 1.3";
      if (argv[0] === "sh" && command.includes("XDG_CURRENT_DESKTOP")) {
        return "user=infinity shell=/bin/bash desktop=Infinity";
      }
      if (argv[0] in server) return server[argv[0] as keyof typeof server];
      return "";
    },
    displays: () => [],
    apps: () => [],
    getLanguage: () => "ru",
    setLanguage: () => undefined,
    confirm: async () => false,
    prompt: async () => null,
    notify: () => undefined,
  });
  system.open("system" as never);
  await wait();
  const body = host.querySelector(".custom-body")!;
  const text = body.textContent ?? "";
  assert.match(text, /ThinkPad X1 Carbon Gen 9/);
  assert.match(text, /InfinityOS 1\.3/);
  assert.match(text, /Linux 6\.12\.8-zen1/);
  assert.match(text, /infinity · Infinity/);
  assert.match(text, /Europe\/Moscow/);
  assert.match(text, /Синхронизировано/);
  assert.match(text, /Система доступна/);
  assert.doesNotMatch(text, /Демо-режим/);
  system.close();
});
