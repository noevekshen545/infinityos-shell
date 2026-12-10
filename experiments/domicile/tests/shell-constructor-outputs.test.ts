import assert from "node:assert/strict";
import { test } from "node:test";
import { Window } from "happy-dom";

import { ShellConstructor } from "../src/shell-constructor";
import { CONSTRUCTOR_LAYOUTS_CACHE_KEY } from "../src/constructor-layouts";
import type { ConstructorLiveBridge, ConstructorLiveDisplay } from "../src/constructor-live";

const installDom = (): Window => {
  const window = new Window({ url: "https://infinityos.local/" });
  const globals: Record<string, unknown> = {
    window,
    document: window.document,
    localStorage: window.localStorage,
    sessionStorage: window.sessionStorage,
    location: window.location,
    navigator: window.navigator,
    HTMLElement: window.HTMLElement,
    HTMLInputElement: window.HTMLInputElement,
    HTMLTextAreaElement: window.HTMLTextAreaElement,
    HTMLSelectElement: window.HTMLSelectElement,
    HTMLButtonElement: window.HTMLButtonElement,
    HTMLIFrameElement: window.HTMLIFrameElement,
    HTMLImageElement: window.HTMLImageElement,
    Element: window.Element,
    Node: window.Node,
    Event: window.Event,
    CustomEvent: window.CustomEvent,
    KeyboardEvent: window.KeyboardEvent,
    MouseEvent: window.MouseEvent,
    PointerEvent: window.PointerEvent,
    FocusEvent: window.FocusEvent,
    InputEvent: window.InputEvent,
    MutationObserver: window.MutationObserver,
    ResizeObserver: window.ResizeObserver,
    getComputedStyle: window.getComputedStyle.bind(window),
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    matchMedia: window.matchMedia.bind(window),
    innerWidth: 1280,
    innerHeight: 800,
    devicePixelRatio: 1,
    Image: window.Image,
    Audio: window.Audio,
    URL: window.URL,
    Blob: window.Blob,
  };
  for (const [name, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  return window;
};

const makeDisplays = (): ConstructorLiveDisplay[] => [
  { name: "Laptop", x: 0, y: 0, width: 1366, height: 768, primary: true },
  { name: "HDMI-1", x: 1366, y: 0, width: 1920, height: 1080 },
];

test("the editor switches outputs and saves named layouts to the durable bridge", async () => {
  const window = installDom();
  window.localStorage.clear();
  const displays = makeDisplays();
  const saved: string[] = [];
  const bridge: ConstructorLiveBridge = {
    action: () => true,
    snapshot: () => ({
      volume: 50,
      muted: false,
      brightness: 60,
      battery: 80,
      charging: false,
      wifi: true,
      network: "test",
      bluetooth: false,
      mediaTitle: "",
      mediaPlaying: false,
      mediaPosition: 0,
      mediaDuration: 0,
      notifications: 0,
      activeTitle: "",
      dnd: false,
      nightLight: false,
      workspace: 1,
    }),
    language: () => "en",
    notify: () => undefined,
    isEnabled: () => false,
    apply: () => true,
    displays: () => displays,
    activeDisplay: () => "Laptop",
    apps: () => [{ name: "Terminal", icon: "terminal", hint: "Command line" }],
    loadLayouts: async () => "",
    saveLayouts: async (json) => {
      saved.push(json);
      return true;
    },
  };
  const host = document.createElement("div");
  document.body.append(host);
  const prompt = window.prompt;
  let promptAnswer = "Desk layout";
  window.prompt = () => promptAnswer;
  const constructor = new ShellConstructor({
    host,
    notify: () => undefined,
    language: () => "en",
    layout: bridge,
  });
  try {
    constructor.open();
    const output = document.querySelector<HTMLSelectElement>(".sc-output-select");
    assert.ok(output !== null);
    assert.deepEqual(
      [...output.options].map((option) => option.value),
      ["Laptop", "HDMI-1"],
    );
    assert.equal(output.value, "Laptop");
    assert.equal(document.querySelector<HTMLElement>(".sc-mode-badge")?.textContent, "Live bridge · real actions");

    output.value = "HDMI-1";
    output.dispatchEvent(new window.Event("change", { bubbles: true }));
    assert.equal(output.value, "HDMI-1");

    const buttons = [...document.querySelectorAll<HTMLButtonElement>(".sc-layouts-menu .sc-mini-button")];
    const saveAs = buttons.find((button) => button.textContent === "Save as…");
    assert.ok(saveAs !== undefined);
    saveAs.click();
    await new Promise((resolve) => window.setTimeout(resolve, 0));

    assert.equal(saved.length, 1);
    const file = JSON.parse(saved[0] ?? "{}") as {
      version: number;
      layouts: { name: string; output: string; doc: { output?: string } }[];
    };
    assert.equal(file.version, 1);
    assert.equal(file.layouts.length, 1);
    assert.equal(file.layouts[0]?.name, "Desk layout");
    assert.equal(file.layouts[0]?.output, "HDMI-1");
    assert.equal(file.layouts[0]?.doc.output, "HDMI-1");
    assert.ok(window.localStorage.getItem(CONSTRUCTOR_LAYOUTS_CACHE_KEY)?.includes("Desk layout"));

    // Unplug the external output: the editor must move back to the laptop
    // without discarding the HDMI layout stored moments ago.
    displays.splice(1, 1);
    window.dispatchEvent(new window.CustomEvent("infinity-displays-changed"));
    const remaining = document.querySelector<HTMLSelectElement>(".sc-output-select");
    assert.ok(remaining !== null);
    assert.deepEqual([...remaining.options].map((option) => option.value), ["Laptop"]);
    assert.equal(remaining.value, "Laptop");

    displays.push({ name: "HDMI-1", x: 1366, y: 0, width: 1920, height: 1080 });
    window.dispatchEvent(new window.CustomEvent("infinity-displays-changed"));
    const reconnected = document.querySelector<HTMLSelectElement>(".sc-output-select");
    assert.deepEqual(
      [...(reconnected?.options ?? [])].map((option) => option.value),
      ["Laptop", "HDMI-1"],
    );
    if (reconnected !== null) {
      reconnected.value = "HDMI-1";
      reconnected.dispatchEvent(new window.Event("change", { bubbles: true }));
    }
    promptAnswer = "Desk copy";
    saveAs.click();
    await new Promise((resolve) => window.setTimeout(resolve, 0));
    const second = JSON.parse(saved[saved.length - 1] ?? "{}") as {
      layouts: { name: string; output: string }[];
    };
    assert.equal(second.layouts[0]?.output, "HDMI-1");
  } finally {
    constructor.close();
    window.prompt = prompt;
    host.remove();
  }
});
