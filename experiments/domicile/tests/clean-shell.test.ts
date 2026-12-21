import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { Window } from "happy-dom";

const read = (name: string): string =>
  readFileSync(path.join(process.cwd(), "src", "clean", name), "utf8");

const installDom = async (): Promise<Window> => {
  const window = new Window({ url: "https://infinityos.local/", width: 1440, height: 900 });
  for (const [name, value] of Object.entries({
    window,
    document: window.document,
    navigator: window.navigator,
    HTMLElement: window.HTMLElement,
    Element: window.Element,
    Node: window.Node,
    Event: window.Event,
    CustomEvent: window.CustomEvent,
    KeyboardEvent: window.KeyboardEvent,
    PointerEvent: window.PointerEvent,
    getComputedStyle: window.getComputedStyle.bind(window),
    localStorage: window.localStorage,
  })) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  return window;
};

type FakeWindowSource = {
  appId: string;
  desktopId?: string;
  title: string;
  width: number;
  height: number;
};

const makeHost = (windows: FakeWindowSource[]) => {
  const bounds: Array<{ appId: string; box: { x: number; y: number; width: number; height: number } }> = [];
  const calls: string[] = [];
  const listeners = new Map<string, Set<(arg?: unknown) => void>>();
  const emit = (type: string, arg?: unknown): void => {
    for (const listener of listeners.get(type) ?? []) listener(arg);
  };
  const on = (type: string, listener: (arg?: unknown) => void): (() => void) => {
    let set = listeners.get(type);
    if (set === undefined) {
      set = new Set();
      listeners.set(type, set);
    }
    set.add(listener);
    return () => set?.delete(listener);
  };
  const state = {
    windows: {
      list: windows,
      focused: undefined as string | undefined,
      focus: (appId: string) => {
        calls.push(`focus:${appId}`);
        state.windows.focused = appId;
        emit("focuschange");
      },
      focusShell: () => {
        calls.push("focusShell");
        state.windows.focused = undefined;
        emit("focuschange");
      },
      close: (appId: string) => {
        calls.push(`close:${appId}`);
      },
      setBounds: (appId: string, box: { x: number; y: number; width: number; height: number }) => {
        bounds.push({ appId, box });
      },
      on,
    },
    browser: {
      windows: [],
      on,
      close: (id: string) => calls.push(`browser-close:${id}`),
    },
    theme: {
      current: "light" as "light" | "dark" | undefined,
      set: (theme: "light" | "dark") => {
        state.theme.current = theme;
        emit("themechange");
      },
      on,
    },
    displays: {
      list: [{ name: "drm-1", x: 0, y: 0, width: 1440, height: 900 }],
      on,
    },
    processes: {
      launch: (argv: readonly string[]) => calls.push(`launch:${argv.join(" ")}`),
      run: async () => ({ stdout: "", stderr: "", code: 0 }),
      spawn: async () => {
        throw new Error("not used");
      },
    },
    files: {
      readDir: async () => ({ isOk: () => true, unwrap: () => [] }),
      readText: async () => ({ isOk: () => true, unwrap: () => "" }),
    },
    notifications: { list: [], on },
    session: { on },
    shell: { options: undefined, on },
  };
  return { state, bounds, calls, emit, on };
};

test("the clean shell is isolated and keeps the native cursor", () => {
  const source = read("index.ts");
  const style = read("clean.css");
  assert.doesNotMatch(source, /from "\.\.\/(shell|style|design-packs|inspector|core|apps|wm)/);
  assert.doesNotMatch(source, /applyShellCursor|CURSOR_ARROW|setProperty\(["']cursor/);
  assert.doesNotMatch(style, /cursor\s*:\s*none/);
  assert.doesNotMatch(style, /cursor\s*:\s*url\(/);
  assert.match(style, /--clean-font:/);
  assert.match(style, /\.clean-desktop\s*\{[\s\S]*?position:\s*fixed/);
  assert.match(style, /\.clean-wallpaper\s*\{/);
  assert.match(style, /\.clean-panel\s*\{/);
  assert.match(style, /\.clean-dock\s*\{/);
  assert.match(style, /\.clean-titlebar\s*\{/);
  assert.match(style, /\.clean-launcher\s*\{/);
  for (const cls of [
    "cursor-default",
    "cursor-pointer",
    "cursor-text",
    "cursor-crosshair",
    "cursor-grab",
    "cursor-grabbing",
    "cursor-not-allowed",
    "cursor-ew-resize",
    "cursor-ns-resize",
    "cursor-nwse-resize",
    "cursor-nesw-resize",
  ]) {
    assert.match(style, new RegExp(`\\.clean-desktop \\.${cls}\\s*\\{[^}]*cursor:`), cls);
  }
});

test("the clean shell renders a macOS-style desktop, menu bar, dock and cursor lab", async () => {
  await installDom();
  const { CleanShell } = await import("../src/clean/index");
  const host = makeHost([]);
  const root = document.createElement("div");
  document.body.append(root);
  const shell = new CleanShell(root, host.state as never);
  try {
    const desktop = root.querySelector<HTMLElement>(".clean-desktop");
    assert.ok(desktop);
    assert.equal(desktop.dataset.cleanShell, "v2");
    assert.equal(desktop.dataset.shellDesign, "macos");
    assert.equal(desktop.dataset.theme, "light");
    assert.ok(desktop.querySelector(".clean-wallpaper"));
    assert.ok(desktop.querySelector(".clean-panel .clean-logo"));
    assert.equal(
      desktop.querySelector(".clean-menu-button.app-name")?.textContent,
      "Cursor Lab",
    );
    assert.equal(desktop.querySelectorAll(".clean-dock-item").length >= 3, true);
    assert.ok(desktop.querySelector('.clean-dock-item[data-dock-app="cursor"]'));
    assert.ok(desktop.querySelector('.clean-dock-item[data-dock-app="notes"]'));
    assert.ok(desktop.querySelector(".clean-desktop-icon"));
    assert.ok(desktop.querySelector(".clean-clock")?.textContent?.trim());

    const lab = root.querySelector<HTMLElement>('.clean-window[data-key="shell:cursor-lab"]');
    assert.ok(lab);
    assert.ok(lab.classList.contains("focused"));
    assert.equal(lab.querySelector(".clean-window-title")?.textContent, "Cursor Lab");
    assert.ok(lab.querySelectorAll(".clean-lab-tile").length >= 18);
    assert.ok(lab.querySelector(".clean-input"));
    assert.ok(lab.querySelector(".clean-puck"));
    assert.ok(lab.querySelector(".clean-resize-se"));
    assert.match(lab.querySelector(".clean-lab-footer")?.textContent ?? "", /cursor:/);
  } finally {
    shell.destroy();
    root.remove();
  }
});

test("native app windows get app elements, bounds, focus and close controls", async () => {
  await installDom();
  const { CleanShell } = await import("../src/clean/index");
  const appWindow: FakeWindowSource = {
    appId: "native-app-1",
    desktopId: "foot.desktop",
    title: "Terminal",
    width: 820,
    height: 540,
  };
  const host = makeHost([appWindow]);
  const root = document.createElement("div");
  document.body.append(root);
  const shell = new CleanShell(root, host.state as never);
  try {
    const win = root.querySelector<HTMLElement>('.clean-window[data-key="app:native-app-1"]');
    assert.ok(win);
    const surface = win.querySelector<HTMLElement>("app.clean-app-surface");
    assert.ok(surface);
    assert.equal(surface.getAttribute("app-id"), "native-app-1");
    assert.equal(win.querySelector(".clean-window-title")?.textContent, "Terminal");
    const box = host.bounds.filter((entry) => entry.appId === "native-app-1").at(-1)?.box;
    assert.ok(box);
    assert.equal(box.width, 820);
    assert.equal(box.height, 540 - 42);

    win.querySelector<HTMLButtonElement>(".clean-tl.close")?.click();
    assert.ok(host.calls.includes("close:native-app-1"));

    win.querySelector<HTMLButtonElement>(".clean-tl.min")?.click();
    assert.equal(win.classList.contains("is-minimized"), true);
    assert.equal(
      host.bounds.filter((entry) => entry.appId === "native-app-1").at(-1)?.box.width,
      0,
    );

    // A compositor window change updates the frame and removes closed windows.
    host.state.windows.list = [];
    host.emit("change");
    assert.equal(root.querySelector('.clean-window[data-key="app:native-app-1"]'), null);
  } finally {
    shell.destroy();
    root.remove();
  }
});

test("clean shell menus, launcher, notes and appearance work", async () => {
  await installDom();
  const { CleanShell } = await import("../src/clean/index");
  const host = makeHost([]);
  const root = document.createElement("div");
  document.body.append(root);
  const shell = new CleanShell(root, host.state as never);
  try {
    const logo = root.querySelector<HTMLButtonElement>(".clean-menu-button.clean-logo");
    assert.ok(logo);
    logo.click();
    const menu = root.querySelector<HTMLElement>(".clean-menu");
    assert.ok(menu);
    assert.match(menu.textContent ?? "", /About This InfinityOS/);
    assert.match(menu.textContent ?? "", /Cursor Lab/);
    const notesItem = [...menu.querySelectorAll<HTMLButtonElement>(".clean-menu-item")].find(
      (item) => item.textContent?.includes("Notes"),
    );
    notesItem?.click();
    assert.equal(root.querySelectorAll('.clean-window[data-key^="shell:"]').length >= 2, true);
    const notes = root.querySelector<HTMLElement>('.clean-window[data-key="shell:notes"]');
    assert.ok(notes);
    const area = notes.querySelector<HTMLTextAreaElement>(".clean-notes-area");
    assert.ok(area);
    area.value = "cursor test";
    area.dispatchEvent(new window.Event("input", { bubbles: true }));
    assert.match(notes.querySelector(".clean-notes-status")?.textContent ?? "", /11 characters/);

    // Launcher opens from the menu bar search button and filters on input.
    const search = root.querySelector<HTMLButtonElement>(".clean-status-action");
    assert.ok(search);
    search.click();
    const launcher = root.querySelector<HTMLElement>(".clean-launcher");
    assert.ok(launcher?.classList.contains("open"));
    const input = launcher.querySelector<HTMLInputElement>(".clean-spotlight-input");
    assert.ok(input);
    input.value = "cursor";
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
    const rows = launcher.querySelectorAll<HTMLButtonElement>(".clean-launcher-item");
    assert.equal(rows.length >= 1, true);
    assert.match(rows[0]?.textContent ?? "", /Cursor Lab/);
    input.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    assert.equal(launcher.classList.contains("open"), false);

    // Dark mode switches the desktop tokens.
    const control = [...root.querySelectorAll<HTMLButtonElement>(".clean-status-action")].at(-1);
    assert.ok(control);
    control.click();
    assert.equal(root.querySelector<HTMLElement>(".clean-desktop")?.dataset.theme, "dark");
  } finally {
    shell.destroy();
    root.remove();
  }
});
