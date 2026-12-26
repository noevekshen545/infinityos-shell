import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { Result } from "@cprussin/option-result";
import { Window } from "happy-dom";

const cleanDir = path.join(process.cwd(), "src", "clean");
const cleanSourceFiles = (): string[] =>
  readdirSync(cleanDir)
    .filter((name) => name.endsWith(".ts") || name.endsWith(".tsx"))
    .sort();

const readCleanSource = (): string =>
  cleanSourceFiles()
    .map((name) => readFileSync(path.join(cleanDir, name), "utf8"))
    .join("\n");

const readCss = (): string =>
  readFileSync(path.join(cleanDir, "clean.css"), "utf8");

const installDom = async (): Promise<Window> => {
  const window = new Window({ url: "https://infinityos.local/", width: 1440, height: 900 });
  for (const [name, value] of Object.entries({
    window,
    document: window.document,
    navigator: window.navigator,
    HTMLElement: window.HTMLElement,
    Element: window.Element,
    Node: window.Node,
    Text: window.Text,
    DocumentFragment: window.DocumentFragment,
    Event: window.Event,
    CustomEvent: window.CustomEvent,
    KeyboardEvent: window.KeyboardEvent,
    MouseEvent: window.MouseEvent,
    PointerEvent: window.PointerEvent,
    InputEvent: window.InputEvent,
    FocusEvent: window.FocusEvent,
    getComputedStyle: window.getComputedStyle.bind(window),
    localStorage: window.localStorage,
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    MutationObserver: window.MutationObserver,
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

type FakeApps = {
  installed: () => Promise<unknown>;
  icons?: (names: readonly string[], query: unknown) => Promise<unknown>;
};

type HostExtras = {
  apps?: FakeApps;
  pointer?: { position?: () => Promise<{ x: number; y: number } | undefined> };
};

const makeHost = (windows: FakeWindowSource[], extras: HostExtras = {}) => {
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
  const state: Record<string, unknown> = {
    windows: {
      list: windows,
      focused: undefined as string | undefined,
      focus: (appId: string) => {
        calls.push(`focus:${appId}`);
        (state.windows as { focused?: string }).focused = appId;
        emit("focuschange");
      },
      focusShell: () => {
        calls.push("focusShell");
        (state.windows as { focused?: string }).focused = undefined;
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
        (state.theme as { current?: string }).current = theme;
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
  if (extras.apps !== undefined) state.apps = extras.apps;
  if (extras.pointer !== undefined) state.pointer = extras.pointer;
  return { state, bounds, calls, emit, on };
};

const renderShell = async (hostState: unknown) => {
  const window = await installDom();
  const React = await import("react");
  const { flushSync } = await import("react-dom");
  const { mountCleanShell } = await import("../src/clean/index");
  const container = document.createElement("div");
  document.body.append(container);
  const reactRoot = mountCleanShell(container, hostState as never);
  const cleanup = (): void => {
    flushSync(() => {
      reactRoot.unmount();
    });
    container.remove();
  };
  return { window, React, flushSync, container, cleanup };
};

const settle = async (): Promise<void> => {
  for (let index = 0; index < 4; index += 1) {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
};

const waitFor = async (condition: () => boolean, timeoutMs = 2000): Promise<void> => {
  const deadline = Date.now() + timeoutMs;
  while (!condition() && Date.now() < deadline) {
    await new Promise<void>((resolve) => setTimeout(resolve, 10));
  }
};

test("the clean shell is isolated, React-based and keeps the native cursor", () => {
  const source = readCleanSource();
  const style = readCss();
  assert.doesNotMatch(source, /from "\.\.\/(shell|style|design-packs|inspector|core|apps|wm)/);
  assert.doesNotMatch(source, /applyShellCursor|CURSOR_ARROW|setProperty\(["']cursor|documentElement\.style\.cursor|\.style\.cursor\s*=/);
  assert.doesNotMatch(style, /cursor\s*:\s*none/);
  assert.doesNotMatch(style, /cursor\s*:\s*url\(/);
  assert.doesNotMatch(source, /cursor\s*:\s*(none|url\()/);
  assert.match(source, /from "react"/);
  assert.match(source, /from "react-dom\/client"/);
  assert.match(source, /createRoot/);
  assert.match(source, /import "\.\/clean\.css"/);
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
  const host = makeHost([]);
  const { container, flushSync, cleanup, window } = await renderShell(host.state);
  try {
    const desktop = container.querySelector<HTMLElement>(".clean-desktop");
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

    const lab = container.querySelector<HTMLElement>('.clean-window[data-key="shell:cursor-lab"]');
    assert.ok(lab);
    assert.ok(lab.classList.contains("focused"));
    assert.equal(lab.querySelector(".clean-window-title")?.textContent, "Cursor Lab");
    assert.ok(lab.querySelectorAll(".clean-lab-tile").length >= 18);
    assert.ok(lab.querySelector(".clean-input"));
    assert.ok(lab.querySelector(".clean-puck"));
    assert.ok(lab.querySelector(".clean-resize-se"));
    assert.match(lab.querySelector(".clean-lab-footer")?.textContent ?? "", /cursor:/);

    // Pointer readout still follows pointermove, and the engine readout is
    // best-effort when the host has no pointer.position().
    const tile = lab.querySelector<HTMLElement>(".clean-lab-tile.cursor-text");
    assert.ok(tile);
    flushSync(() => {
      tile.dispatchEvent(
        new window.PointerEvent("pointermove", {
          bubbles: true,
          clientX: 120,
          clientY: 64,
        }),
      );
    });
    await settle();
    const footer = lab.querySelector(".clean-lab-footer")?.textContent ?? "";
    assert.match(footer, /x 120 · y 64/);
    assert.match(footer, /target: Text/);
    assert.match(footer, /engine: unavailable/);
  } finally {
    cleanup();
  }
});

test("native app windows get app elements, bounds, focus and close controls", async () => {
  const appWindow: FakeWindowSource = {
    appId: "native-app-1",
    desktopId: "foot.desktop",
    title: "Terminal",
    width: 820,
    height: 540,
  };
  const host = makeHost([appWindow]);
  const { container, flushSync, cleanup } = await renderShell(host.state);
  try {
    const win = container.querySelector<HTMLElement>('.clean-window[data-key="app:native-app-1"]');
    assert.ok(win);
    const surface = win.querySelector<HTMLElement>("app.clean-app-surface");
    assert.ok(surface);
    assert.equal(surface.getAttribute("app-id"), "native-app-1");
    assert.equal(win.querySelector(".clean-window-title")?.textContent, "Terminal");
    const box = host.bounds.filter((entry) => entry.appId === "native-app-1").at(-1)?.box;
    assert.ok(box);
    assert.equal(box.width, 820);
    assert.equal(box.height, 540 - 42);

    // Compositor focus changes select the native window.
    (host.state.windows as { focused?: string }).focused = "native-app-1";
    flushSync(() => host.emit("focuschange"));
    assert.ok(win.classList.contains("focused"));
    assert.equal(
      container.querySelector(".clean-menu-button.app-name")?.textContent,
      "Terminal",
    );

    flushSync(() => {
      win.querySelector<HTMLButtonElement>(".clean-tl.close")?.click();
    });
    assert.ok(host.calls.includes("close:native-app-1"));

    flushSync(() => {
      win.querySelector<HTMLButtonElement>(".clean-tl.min")?.click();
    });
    assert.equal(win.classList.contains("is-minimized"), true);
    assert.equal(
      host.bounds.filter((entry) => entry.appId === "native-app-1").at(-1)?.box.width,
      0,
    );

    // A compositor window change updates the frame and removes closed windows.
    (host.state.windows as { list: FakeWindowSource[] }).list = [];
    flushSync(() => host.emit("change"));
    assert.equal(container.querySelector('.clean-window[data-key="app:native-app-1"]'), null);
  } finally {
    cleanup();
  }
});

test("glass windows drag and resize with the native pointer", async () => {
  const host = makeHost([]);
  const { window, container, flushSync, cleanup } = await renderShell(host.state);
  try {
    const lab = container.querySelector<HTMLElement>('.clean-window[data-key="shell:cursor-lab"]');
    assert.ok(lab);
    const titlebar = lab.querySelector<HTMLElement>(".clean-titlebar");
    assert.ok(titlebar);
    const leftBefore = Number.parseFloat(lab.style.left);
    const topBefore = Number.parseFloat(lab.style.top);

    flushSync(() => {
      titlebar.dispatchEvent(
        new window.PointerEvent("pointerdown", {
          bubbles: true,
          button: 0,
          clientX: 200,
          clientY: 100,
        }),
      );
    });
    assert.ok(titlebar.classList.contains("dragging"));
    flushSync(() => {
      document.dispatchEvent(
        new window.PointerEvent("pointermove", {
          bubbles: true,
          clientX: 250,
          clientY: 140,
        }),
      );
    });
    // Pointer moves are coalesced to one commit per animation frame.
    await waitFor(() => Number.parseFloat(lab.style.left) === leftBefore + 50);
    flushSync(() => {});
    assert.equal(Number.parseFloat(lab.style.left), leftBefore + 50);
    assert.equal(Number.parseFloat(lab.style.top), topBefore + 40);
    flushSync(() => {
      document.dispatchEvent(
        new window.PointerEvent("pointerup", { bubbles: true, clientX: 250, clientY: 140 }),
      );
    });
    assert.equal(titlebar.classList.contains("dragging"), false);

    const handle = lab.querySelector<HTMLElement>(".clean-resize-se");
    assert.ok(handle);
    const widthBefore = Number.parseFloat(lab.style.width);
    const heightBefore = Number.parseFloat(lab.style.height);
    flushSync(() => {
      handle.dispatchEvent(
        new window.PointerEvent("pointerdown", {
          bubbles: true,
          button: 0,
          clientX: 1000,
          clientY: 700,
        }),
      );
    });
    flushSync(() => {
      document.dispatchEvent(
        new window.PointerEvent("pointermove", {
          bubbles: true,
          clientX: 1050,
          clientY: 730,
        }),
      );
    });
    await waitFor(() => Number.parseFloat(lab.style.width) === widthBefore + 50);
    flushSync(() => {});
    assert.equal(Number.parseFloat(lab.style.width), widthBefore + 50);
    assert.equal(Number.parseFloat(lab.style.height), heightBefore + 30);
    flushSync(() => {
      document.dispatchEvent(
        new window.PointerEvent("pointerup", { bubbles: true, clientX: 1050, clientY: 730 }),
      );
    });
  } finally {
    cleanup();
  }
});

test("clean shell menus, launcher, notes and appearance work", async () => {
  const host = makeHost([]);
  const { window, container, flushSync, cleanup } = await renderShell(host.state);
  try {
    const logo = container.querySelector<HTMLButtonElement>(".clean-menu-button.clean-logo");
    assert.ok(logo);
    flushSync(() => logo.click());
    const menu = container.querySelector<HTMLElement>(".clean-menu");
    assert.ok(menu);
    assert.match(menu.textContent ?? "", /About This InfinityOS/);
    assert.match(menu.textContent ?? "", /Cursor Lab/);
    const notesItem = [...menu.querySelectorAll<HTMLButtonElement>(".clean-menu-item")].find(
      (item) => item.textContent?.includes("Notes"),
    );
    assert.ok(notesItem);
    flushSync(() => notesItem.click());
    assert.equal(container.querySelectorAll('.clean-window[data-key^="shell:"]').length >= 2, true);
    const notes = container.querySelector<HTMLElement>('.clean-window[data-key="shell:notes"]');
    assert.ok(notes);
    const area = notes.querySelector<HTMLTextAreaElement>(".clean-notes-area");
    assert.ok(area);
    flushSync(() => {
      area.value = "cursor test";
      area.dispatchEvent(new window.Event("input", { bubbles: true }));
    });
    assert.match(notes.querySelector(".clean-notes-status")?.textContent ?? "", /11 characters/);

    // Launcher opens from the menu bar search button and filters on input.
    const search = container.querySelector<HTMLButtonElement>(".clean-status-action");
    assert.ok(search);
    flushSync(() => search.click());
    const launcher = container.querySelector<HTMLElement>(".clean-launcher");
    assert.ok(launcher?.classList.contains("open"));
    const input = launcher.querySelector<HTMLInputElement>(".clean-spotlight-input");
    assert.ok(input);
    flushSync(() => {
      input.value = "cursor";
      input.dispatchEvent(new window.Event("input", { bubbles: true }));
    });
    const rows = launcher.querySelectorAll<HTMLButtonElement>(".clean-launcher-item");
    assert.equal(rows.length >= 1, true);
    assert.match(rows[0]?.textContent ?? "", /Cursor Lab/);
    flushSync(() => {
      input.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    assert.equal(launcher.classList.contains("open"), false);

    // Dark mode switches the desktop tokens.
    const control = [...container.querySelectorAll<HTMLButtonElement>(".clean-status-action")].at(-1);
    assert.ok(control);
    flushSync(() => control.click());
    assert.equal(container.querySelector<HTMLElement>(".clean-desktop")?.dataset.theme, "dark");
    assert.equal((host.state.theme as { current?: string }).current, "dark");
  } finally {
    cleanup();
  }
});

test("the new domicile.apps catalog and icons API is used when present", async () => {
  const iconQueries: Array<{ names: readonly string[]; query: unknown }> = [];
  const host = makeHost([], {
    apps: {
      installed: async () =>
        Result.Ok([
          {
            id: "firefox.desktop",
            name: "Firefox",
            genericName: "Web Browser",
            keywords: ["web", "browser"],
            comment: "Browse the web",
            icon: "firefox",
            preview: undefined,
            windowClass: "firefox",
            mimeTypes: ["text/html"],
            terminal: false,
            noDisplay: false,
            command: ["firefox"],
          },
          {
            id: "hidden.desktop",
            name: "Hidden App",
            keywords: [],
            comment: "Should not be listed",
            icon: "hidden",
            terminal: false,
            noDisplay: true,
            command: ["hidden"],
          },
          {
            id: "htop.desktop",
            name: "Htop",
            keywords: ["process"],
            comment: "Terminal app without a configured terminal",
            icon: "htop",
            terminal: true,
            noDisplay: false,
            command: [],
          },
          {
            id: "alacritty.desktop",
            name: "Alacritty",
            keywords: ["terminal"],
            comment: "Terminal emulator",
            icon: "alacritty",
            terminal: true,
            noDisplay: false,
            command: ["alacritty"],
          },
        ]),
      icons: async (names, query) => {
        iconQueries.push({ names: [...names], query });
        return Result.Ok([
          {
            name: "firefox",
            url: "data:image/png;base64,ZmlyZWZveA==",
            symbolic: false,
          },
        ]);
      },
    },
    pointer: { position: async () => ({ x: 321, y: 123 }) },
  });
  const { window, container, flushSync, cleanup } = await renderShell(host.state);
  try {
    await settle();

    // noDisplay apps and terminal apps with empty commands are filtered out.
    const dockIds = [...container.querySelectorAll<HTMLElement>(".clean-dock-item")].map(
      (item) => item.dataset.dockApp,
    );
    assert.ok(dockIds.includes("firefox.desktop"));
    assert.ok(dockIds.includes("alacritty.desktop"));
    assert.equal(dockIds.includes("hidden.desktop"), false);
    assert.equal(dockIds.includes("htop.desktop"), false);

    // Icons are resolved in one batch call and shown as images.
    assert.equal(iconQueries.length, 1);
    assert.deepEqual([...(iconQueries[0]?.names ?? [])].sort(), ["alacritty", "firefox"]);
    assert.deepEqual(iconQueries[0]?.query, {
      contexts: ["apps", "places", "devices", "legacy", "categories"],
      size: 64,
      theme: "Adwaita",
    });
    const firefoxDock = container.querySelector<HTMLElement>(
      '.clean-dock-item[data-dock-app="firefox.desktop"]',
    );
    assert.equal(
      firefoxDock?.querySelector("img")?.getAttribute("src"),
      "data:image/png;base64,ZmlyZWZveA==",
    );

    // Launching a catalog app calls processes.launch with its argv.
    flushSync(() => firefoxDock?.click());
    assert.ok(host.calls.includes("launch:firefox"));

    // Launcher filters catalog apps too.
    const search = container.querySelector<HTMLButtonElement>(".clean-status-action");
    assert.ok(search);
    flushSync(() => search.click());
    const input = container.querySelector<HTMLInputElement>(".clean-spotlight-input");
    assert.ok(input);
    flushSync(() => {
      input.value = "fire";
      input.dispatchEvent(new window.Event("input", { bubbles: true }));
    });
    const rows = container.querySelectorAll<HTMLButtonElement>(".clean-launcher-item");
    assert.equal(rows.length, 1);
    assert.match(rows[0]?.textContent ?? "", /Firefox/);
    assert.match(rows[0]?.textContent ?? "", /Browse the web/);
    flushSync(() => {
      input.value = "htop";
      input.dispatchEvent(new window.Event("input", { bubbles: true }));
    });
    assert.match(
      container.querySelector(".clean-launcher-empty")?.textContent ?? "",
      /No results/,
    );

    // Cursor Lab reads the engine pointer position when the host provides it.
    const footer = container.querySelector(".clean-lab-footer")?.textContent ?? "";
    assert.match(footer, /engine: x 321 · y 123/);
  } finally {
    cleanup();
  }
});

test("a failing application catalog does not break shell startup", async () => {
  const host = makeHost([], {
    apps: {
      installed: async () => {
        throw new Error("catalog unavailable");
      },
      icons: async () => Result.Err("nope"),
    },
  });
  const { container, cleanup } = await renderShell(host.state);
  try {
    await settle();
    assert.ok(container.querySelector(".clean-desktop"));
    assert.ok(container.querySelector('.clean-window[data-key="shell:cursor-lab"]'));
    assert.ok(container.querySelector('.clean-dock-item[data-dock-app="cursor"]'));
  } finally {
    cleanup();
  }
});
