import assert from "node:assert/strict";
import { test } from "node:test";
import { Window } from "happy-dom";

import { ConstructorLiveLayout, type ConstructorLiveSnapshot } from "../src/constructor-live";
import {
  createDefaultDoc,
  createNode,
  type ScDoc,
} from "../src/shell-constructor-model";

const installDom = (): Window => {
  const window = new Window({ url: "https://infinityos.local/" });
  for (const [name, value] of Object.entries({
    window,
    document: window.document,
    HTMLElement: window.HTMLElement,
    Element: window.Element,
    Node: window.Node,
    Event: window.Event,
    KeyboardEvent: window.KeyboardEvent,
    PointerEvent: window.PointerEvent,
  })) {
    Object.defineProperty(globalThis, name, {
      value,
      configurable: true,
      writable: true,
    });
  }
  return window;
};

const makeSnapshot = (
  patch: Partial<ConstructorLiveSnapshot> = {},
): ConstructorLiveSnapshot => ({
  volume: 45,
  muted: false,
  brightness: 60,
  battery: 76,
  charging: false,
  wifi: true,
  network: "HomeNet",
  bluetooth: false,
  mediaTitle: "Track",
  mediaPlaying: false,
  mediaPosition: 60,
  mediaDuration: 240,
  notifications: 2,
  activeTitle: "Terminal",
  dnd: false,
  nightLight: false,
  workspace: 1,
  weather: "",
  weatherIcon: "cloud",
  ...patch,
});

const makeHarness = (
  snapshot: ConstructorLiveSnapshot = makeSnapshot(),
  viewport?: { x: number; y: number; width: number; height: number },
) => {
  const window = installDom();
  const host = window.document.createElement("div");
  const popovers = window.document.createElement("div");
  const launchers = window.document.createElement("div");
  window.document.body.append(host, popovers, launchers);
  const actions: string[] = [];
  const values: { node: string; value: number }[] = [];
  const runtime = new ConstructorLiveLayout({
    host,
    popoverHost: popovers,
    launcherHost: launchers,
    viewport,
    bridge: {
      action: (action, node) => {
        actions.push(action);
        void node;
        return true;
      },
      snapshot: () => snapshot,
      language: () => "ru",
      notify: () => undefined,
      isEnabled: () => false,
      apply: () => true,
      setValue: (node, value) => {
        values.push({ node: node.id, value });
        return true;
      },
    },
  });
  return { window, host, popovers, launchers, runtime, actions, values };
};

const makeDoc = (root: ScDoc["root"]): ScDoc => ({
  version: 1,
  display: { width: 1000, height: 700, name: "Test" },
  root,
});

test("the live constructor layout renders zones and routes closed actions", () => {
  const { window, host, popovers, launchers, runtime, actions } = makeHarness();
  try {
    runtime.mount(createDefaultDoc());
    assert.ok(host.querySelector(".cl-panel") !== null);
    assert.ok(host.querySelector(".cl-dock") !== null);
    assert.ok(host.querySelectorAll(".cl-button").length >= 8);

    const launcher = host.querySelector<HTMLElement>(".cl-dock .cl-button");
    launcher?.click();
    assert.equal(launchers.classList.contains("is-open"), true);
    assert.ok(launchers.querySelector(".cl-launcher-sheet") !== null);
    const search = launchers.querySelector<HTMLInputElement>(".cl-launcher-search");
    assert.ok(search !== null);
    search.value = "Калькулятор";
    search.dispatchEvent(new window.Event("input", { bubbles: true }));
    const appTiles = [
      ...launchers.querySelectorAll<HTMLElement>(".cl-button[data-cl-kind='launcher-app']"),
    ];
    const visible = (): HTMLElement[] =>
      appTiles.filter((button) => button.dataset.clSearchHidden !== "true");
    assert.equal(visible().length, 1);
    assert.match(visible()[0]?.textContent ?? "", /Калькулятор/);
    search.value = "";
    search.dispatchEvent(new window.Event("input", { bubbles: true }));
    assert.equal(visible().length, appTiles.length);
    const tile = appTiles[0];
    assert.ok(tile !== undefined);
    tile?.click();
    assert.equal(launchers.classList.contains("is-open"), false);
    assert.equal(actions.includes("openApp"), true);

    const wifi = [...host.querySelectorAll<HTMLElement>(".cl-panel .cl-button")].find(
      (button) => button.dataset.clKind === "wifi",
    );
    assert.ok(wifi !== undefined);
    assert.equal(wifi?.getAttribute("aria-pressed"), "true");
    wifi?.click();
    assert.ok(popovers.querySelector(".cl-popover") !== null);
  } finally {
    runtime.unmount();
  }
  assert.equal(host.childElementCount, 0);
  assert.equal(popovers.childElementCount, 0);
  assert.equal(launchers.childElementCount, 0);
});

test("live zones honour detached positions, grid columns, borders, extra CSS and root style", () => {
  const { host, runtime } = makeHarness();
  const root = createNode("desktop", "Desktop");
  root.style.background = "rgb(1, 2, 3)";
  const panel = createNode("panel", "Panel", { position: "top" }, {
    height: 40,
    borderWidth: 1,
    borderColor: "#ffffff",
    extra:
      'white-space:normal; background-image:url("data:image/png;base64,AAAA"); border-image-source:\\75rl(https://evil.invalid/x); filter:image-set("https://evil.invalid/x" 1x);',
  });
  panel.x = 120;
  panel.y = 90;
  const grid = createNode("grid", "Grid", { columns: 3 });
  const free = createNode("free", "Free", {}, { width: 100, height: 80 });
  const child = createNode("label", "Label");
  child.x = 10;
  child.y = 20;
  free.children.push(child);
  grid.children.push(free);
  panel.children.push(grid);
  root.children.push(panel);
  const doc = makeDoc(root);
  try {
    runtime.mount(doc);
    const panelEl = host.querySelector<HTMLElement>(".cl-panel");
    assert.ok(panelEl !== null);
    assert.equal(panelEl?.style.position, "absolute");
    assert.equal(panelEl?.style.left, "120px");
    assert.equal(panelEl?.style.top, "90px");
    assert.equal(panelEl?.style.borderStyle, "solid");
    assert.equal(panelEl?.style.whiteSpace, "normal");
    assert.match(panelEl?.style.backgroundImage ?? "", /data:image\/png/);
    assert.equal(panelEl?.style.borderImageSource, "");
    assert.equal(panelEl?.style.filter, "");
    assert.notEqual(host.style.background, "");

    const gridEl = host.querySelector<HTMLElement>(".cl-grid");
    assert.match(gridEl?.style.gridTemplateColumns ?? "", /3/);
    const freeEl = host.querySelector<HTMLElement>(".cl-free");
    const labelEl = freeEl?.querySelector<HTMLElement>(".cl-label");
    assert.equal(labelEl?.style.position, "absolute");
    assert.equal(labelEl?.style.left, "10px");

    // Detached chrome floats, so it must not reserve window-manager space.
    assert.deepEqual(runtime.workArea({ x: 0, y: 0, width: 1000, height: 700 }), {
      x: 8,
      y: 8,
      width: 984,
      height: 684,
    });

    // A panel dragged away from its edge floats and must not reserve a strip.
    panel.x = 10;
    panel.y = 620;
    panel.props.detached = true;
    runtime.mount(doc);
    assert.deepEqual(runtime.workArea({ x: 0, y: 0, width: 1000, height: 700 }), {
      x: 8,
      y: 8,
      width: 984,
      height: 684,
    });

    panel.x = undefined;
    panel.y = undefined;
    delete panel.props.detached;
    runtime.mount(doc);
    assert.deepEqual(runtime.workArea({ x: 0, y: 0, width: 1000, height: 700 }), {
      x: 8,
      y: 58,
      width: 984,
      height: 634,
    });

    panel.style.height = 900;
    runtime.mount(doc);
    const tall = runtime.workArea({ x: 0, y: 0, width: 1000, height: 700 });
    assert.ok(tall.y >= 0 && tall.y + tall.height <= 700);
    assert.ok(tall.height > 0 && tall.width > 0);
  } finally {
    runtime.unmount();
  }
});

test("launcher search reaches regular app buttons and reports an empty result", () => {
  const { window, host, launchers, runtime, actions } = makeHarness();
  const root = createNode("desktop", "Desktop");
  const launcher = createNode("launcher", "Applications");
  const search = createNode("label", "Search");
  search.kind = "search";
  search.text = "Поиск приложений";
  const grid = createNode("grid", "Grid", { columns: 2 });
  const terminal = createNode("button", "Terminal", { action: "openApp", app: "Terminal" });
  terminal.kind = "app";
  terminal.text = "Terminal";
  const files = createNode("button", "Files", { action: "openApp", app: "Files" });
  files.kind = "app";
  files.text = "Files";
  grid.children.push(terminal, files);
  launcher.children.push(search, grid);
  const trigger = createNode("button", "All apps", { action: "openLauncher" }, {}, [launcher]);
  trigger.kind = "launcher";
  root.children.push(trigger);
  try {
    runtime.mount(makeDoc(root));
    host.querySelector<HTMLElement>(".cl-button")?.click();
    assert.equal(launchers.classList.contains("is-open"), true);
    const input = launchers.querySelector<HTMLInputElement>(".cl-launcher-search");
    assert.ok(input !== null);
    const tiles = [...launchers.querySelectorAll<HTMLElement>(".cl-button")];
    const terminalEl = tiles.find((tile) => tile.textContent?.includes("Terminal"));
    const filesEl = tiles.find((tile) => tile.textContent?.includes("Files"));
    assert.ok(terminalEl !== undefined && filesEl !== undefined);
    input.value = "term";
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
    assert.notEqual(terminalEl.dataset.clSearchHidden, "true");
    assert.equal(filesEl.dataset.clSearchHidden, "true");

    input.value = "zzz";
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
    assert.ok(launchers.querySelector(".cl-launcher-empty") !== null);

    input.value = "term";
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
    assert.equal(launchers.querySelector(".cl-launcher-empty"), null);
    input.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );
    assert.equal(actions.includes("openApp"), true);
  } finally {
    runtime.unmount();
  }
});

test("a launcher action without a launcher falls back to the shell bridge", () => {
  const { host, runtime, actions } = makeHarness();
  const root = createNode("desktop", "Desktop");
  const trigger = createNode("button", "All apps", { action: "openLauncher" });
  root.children.push(trigger);
  try {
    runtime.mount(makeDoc(root));
    host.querySelector<HTMLElement>(".cl-button")?.click();
    assert.deepEqual(actions, ["openLauncher"]);
  } finally {
    runtime.unmount();
  }
});

test("sliders drive live values and conditional popover content stays hidden", () => {
  const { window, host, popovers, runtime, values } = makeHarness(
    makeSnapshot({ wifi: false, volume: 45 }),
  );
  const root = createNode("desktop", "Desktop");
  const popover = createNode("popover", "Controls", { placement: "bottom" });
  const wifiOnly = createNode("label", "Wi-Fi only", { condition: "wifi" });
  wifiOnly.text = "Wi-Fi is off";
  popover.children.push(wifiOnly);
  const button = createNode("button", "Controls", { action: "openPopover" }, {}, [popover]);
  button.kind = "control";
  const hiddenRow = createNode("row", "Wi-Fi row", { condition: "wifi" });
  const wifiPopover = createNode("popover", "Wi-Fi");
  const wifi = createNode("button", "Wi-Fi", { action: "openPopover" }, {}, [wifiPopover]);
  wifi.kind = "wifi";
  hiddenRow.children.push(wifi);
  const slider = createNode("slider", "Volume", { bind: "volume" });
  slider.text = "Громкость";
  const position = createNode("slider", "Position", { bind: "media-position" });
  position.text = "Позиция";
  root.children.push(button, hiddenRow, slider, position);
  try {
    runtime.mount(makeDoc(root));
    assert.equal(runtime.openPopoverByKind("wifi"), false);
    assert.ok(runtime.openPopoverByKind("control"));
    const conditional = popovers.querySelector<HTMLElement>("[data-cl-condition]");
    assert.ok(conditional !== null);
    assert.equal(conditional?.hidden, true);

    const track = host.querySelector<HTMLElement>(".cl-slider-track");
    assert.ok(track !== null);
    track?.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
    );
    assert.deepEqual(values, [{ node: slider.id, value: 47 }]);
    assert.equal(track?.getAttribute("aria-valuenow"), "47");

    const mediaTrack = host.querySelectorAll<HTMLElement>(".cl-slider-track")[1];
    assert.ok(mediaTrack !== undefined);
    mediaTrack?.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
    );
    assert.deepEqual(values, [
      { node: slider.id, value: 47 },
      { node: position.id, value: 27 },
    ]);
  } finally {
    runtime.unmount();
  }
});

test("the work area uses the live output, not the 1440x900 design canvas", () => {
  const { host, runtime } = makeHarness();
  const root = createNode("desktop", "Desktop");
  const panel = createNode("panel", "Bottom panel", { position: "bottom" }, { height: 40 });
  // A panel stored at y=700 is 800px from the bottom of a 900px design canvas
  // but only 28px from the bottom of a 768px laptop after clamping. It must
  // still reserve a bottom strip there.
  panel.y = 700;
  root.children.push(panel);
  const doc = makeDoc(root);
  doc.display = { width: 1440, height: 900, name: "Laptop" };
  try {
    runtime.mount(doc);
    const area = runtime.workArea({ x: 0, y: 0, width: 1000, height: 700 });
    assert.equal(area.y, 8);
    assert.equal(area.height, 700 - 8 - 58);
    void host;
  } finally {
    runtime.unmount();
  }
});

test("zones and popovers clamp to the runtime output rectangle", () => {
  const { window, host, popovers, runtime } = makeHarness(makeSnapshot(), {
    x: 100,
    y: 50,
    width: 800,
    height: 600,
  });
  const root = createNode("desktop", "Desktop");
  const floating = createNode("free", "Outside", {}, { width: 400, height: 60 });
  floating.x = 1200;
  floating.y = 800;
  const wifiPopover = createNode("popover", "Wi-Fi");
  const wifi = createNode("button", "Wi-Fi", { action: "openPopover" }, {}, [wifiPopover]);
  wifi.kind = "wifi";
  floating.children.push(wifi);
  root.children.push(floating);
  try {
    runtime.mount(makeDoc(root));
    const zone = host.querySelector<HTMLElement>(".cl-free");
    assert.equal(zone?.style.left, `${800 - 400 - 8}px`);
    assert.equal(zone?.style.top, `${600 - 60 - 8}px`);
    host.querySelector<HTMLElement>(".cl-button[data-cl-kind='wifi']")?.click();
    const popover = popovers.querySelector<HTMLElement>(".cl-popover");
    assert.ok(popover !== null);
    // The popover layer is global; its clamp starts at the output origin, not
    // the browser viewport origin.
    assert.ok(Number.parseFloat(popover?.style.left ?? "0") >= 108);
    void window;
  } finally {
    runtime.unmount();
  }
});

test("weather shows a neutral placeholder until real data arrives", () => {
  const { host, runtime } = makeHarness(makeSnapshot({ weather: "" }));
  const root = createNode("desktop", "Desktop");
  const weather = createNode("label", "Weather", { bind: "weather" });
  root.children.push(weather);
  try {
    runtime.mount(makeDoc(root));
    const label = host.querySelector<HTMLElement>(".cl-label-text");
    assert.equal(label?.textContent, "—");
    assert.notEqual(label?.textContent, "21°");
  } finally {
    runtime.unmount();
  }
});

test("real weather and its icon are rendered in the live layout", () => {
  const { host, runtime } = makeHarness(
    makeSnapshot({ weather: "-3°", weatherIcon: "snow" }),
  );
  const root = createNode("desktop", "Desktop");
  const weather = createNode("label", "Weather", { bind: "weather" });
  root.children.push(weather);
  try {
    runtime.mount(makeDoc(root));
    const label = host.querySelector<HTMLElement>(".cl-label-text");
    assert.equal(label?.textContent, "-3°");
    assert.ok(host.querySelector(".cl-label svg") !== null);
  } finally {
    runtime.unmount();
  }
});
