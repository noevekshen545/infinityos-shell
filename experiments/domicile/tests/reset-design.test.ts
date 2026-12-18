import assert from "node:assert/strict";
import { test } from "node:test";
import { Window } from "happy-dom";

const installDom = (): Window => {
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
    CustomEvent: window.CustomEvent,
    KeyboardEvent: window.KeyboardEvent,
    MouseEvent: window.MouseEvent,
    MutationObserver: window.MutationObserver,
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    getComputedStyle: window.getComputedStyle.bind(window),
  })) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  return window;
};

test("inspector design storage reset clears every scope and restores DOM baselines", async () => {
  const window = installDom();
  const inspector = await import("../src/inspector");
  const editor = await import("../src/inspector-editor-model");
  const parts = await import("../src/design-parts");

  const panel = window.document.createElement("div");
  panel.className = "panel";
  panel.setAttribute("title", "original");
  window.document.body.append(panel);

  inspector.setInspectorScope("domicile");
  editor.setEditorScope("domicile");
  const state = {
    version: 1 as const,
    rules: {
      ".panel": {
        style: { "background-color": "rgb(1, 2, 3)" },
        classes: { add: ["leaked-class"] },
        attrs: { title: "changed" },
      },
    },
  };
  assert.equal(inspector.writeInspectorState(state), true);
  inspector.applyInspectorStyles(state);
  assert.equal(panel.classList.contains("leaked-class"), true);
  assert.equal(panel.getAttribute("title"), "changed");

  const layer = editor.createEditorLayer(
    "rect",
    { x: 10, y: 10, width: 80, height: 40 },
    { id: "rect-reset", name: "Rect" },
  );
  const doc = editor.emptyEditorDocument();
  doc.layers.push(layer);
  assert.equal(editor.writeEditorDocument(doc), true);
  const savedPart = parts.saveDesignPart("Saved panel", "panel", { ".panel": { style: { color: "red" } } });
  assert.ok(savedPart !== undefined);
  const savedPreset = inspector.saveInspectorPreset("Saved preset", { style: { color: "red" } });
  assert.ok(savedPreset !== undefined);
  // Also seed a legacy/default-scope key to prove the reset covers all scopes.
  window.localStorage.setItem(inspector.INSPECTOR_STORAGE_KEY, JSON.stringify(state));
  window.localStorage.setItem(editor.EDITOR_STORAGE_KEY, JSON.stringify(doc));

  inspector.resetInspectorDesignStorage({ presets: true, designParts: true });

  assert.deepEqual(inspector.readInspectorState().rules, {});
  assert.deepEqual(Object.keys(window.localStorage).filter((key) => key.startsWith(inspector.INSPECTOR_STORAGE_KEY)), []);
  assert.deepEqual(Object.keys(window.localStorage).filter((key) => key.startsWith(editor.EDITOR_STORAGE_KEY)), []);
  assert.equal(editor.readEditorDocument().layers.length, 0);
  assert.equal(inspector.readInspectorPresets().length, 0);
  assert.equal(parts.readDesignParts().length, 0);
  assert.equal(panel.classList.contains("leaked-class"), false);
  assert.equal(panel.getAttribute("title"), "original");
  assert.doesNotMatch(window.document.getElementById(inspector.INSPECTOR_STYLE_ID)?.textContent ?? "", /rgb\(1, 2, 3\)/);
});

const setupCenter = async () => {
  const window = installDom();
  const core = await import("../src/core");
  const { I18n } = await import("../src/i18n");
  const { AppCatalog } = await import("../src/apps");
  const { CustomizationCenter } = await import("../src/customization");
  const settings = new core.SettingsStore();
  settings.set({ language: "ru" });
  const host = window.document.createElement("div");
  window.document.body.append(host);
  const notifications: string[] = [];
  const center = new CustomizationCenter({
    settings,
    i18n: new I18n("ru"),
    catalog: new AppCatalog({} as never, async () => ""),
    domicile: {} as never,
    host,
    onNotify: (message) => notifications.push(message),
  });
  return { window, core, settings, host, center, notifications };
};

test("design section reset restores design defaults and clears active inspector layers", async () => {
  const { window, core, settings, host, center, notifications } = await setupCenter();
  const inspector = await import("../src/inspector");
  const editor = await import("../src/inspector-editor-model");
  const parts = await import("../src/design-parts");
  settings.set({
    shellDesign: "macos",
    panelDesign: "windows11",
    dockDesign: "neon",
    launcherDesign: "macos",
    windowDesign: "windows11",
    manualUi: ["panelRadius", "accent"],
    constructorLayoutEnabled: true,
    constructorLayoutJson: '{"root":{}}',
    constructorLayouts: { "*": '{"root":{}}' },
    themeMode: "light",
    autoThemeFromWallpaper: true,
    wallpaperCustom: true,
    wallpaperMode: "folder",
  });
  inspector.setInspectorScope("domicile");
  inspector.writeInspectorState({ version: 1, rules: { ".panel": { style: { color: "red" } } } });
  editor.setEditorScope("domicile");
  const doc = editor.emptyEditorDocument();
  doc.layers.push(editor.createEditorLayer("points", { x: 0, y: 0, width: 200, height: 40 }));
  editor.writeEditorDocument(doc);
  assert.ok(parts.saveDesignPart("Saved", "panel", { ".panel": { style: { color: "red" } } }) !== undefined);

  center.open("design");
  const reset = host.querySelector<HTMLButtonElement>(".custom-reset-button");
  assert.ok(reset !== null, "design section should expose a reset section button");
  reset.click();

  const next = settings.get();
  assert.equal(next.shellDesign, core.DEFAULT_SETTINGS.shellDesign);
  assert.equal(next.panelDesign, "inherit");
  assert.equal(next.dockDesign, "inherit");
  assert.equal(next.launcherDesign, "inherit");
  assert.equal(next.windowDesign, "inherit");
  assert.deepEqual(next.manualUi, []);
  assert.equal(next.constructorLayoutEnabled, false);
  assert.equal(next.constructorLayoutJson, "");
  assert.deepEqual(next.constructorLayouts, {});
  assert.equal(next.themeMode, core.DEFAULT_SETTINGS.themeMode);
  assert.equal(next.autoThemeFromWallpaper, false);
  assert.equal(next.wallpaperCustom, false);
  assert.equal(next.wallpaperMode, "builtin");
  assert.deepEqual(inspector.readInspectorState().rules, {});
  assert.equal(editor.readEditorDocument().layers.length, 0);
  assert.equal(parts.readDesignParts().length, 0);
  assert.deepEqual(
    Object.keys(window.localStorage).filter((key) => key.startsWith(inspector.INSPECTOR_STORAGE_KEY)),
    [],
  );
  assert.equal(window.document.documentElement.dataset.shellDesign, core.DEFAULT_SETTINGS.shellDesign);
  assert.ok(notifications.some((message) => message.includes("Настройки дизайна сброшены по умолчанию")));
});

test("appearance reset restores all appearance settings including theme, fonts and wallpaper extras", async () => {
  const { core, settings, host, center } = await setupCenter();
  const current = settings.get();
  settings.set({
    developerMode: true,
    themeMode: "light",
    accent: "#ff0000",
    animations: false,
    customTheme: { ...current.customTheme, background: "#111111", accent: "#ff0000" },
    gradientOptions: {
      ...current.gradientOptions,
      panel: { style: "conic", angle: 20, palette: "fire" },
    },
    fontFamily: "monospace",
    iconPack: "neon",
    iconTheme: "InfinityOS-Light",
    cursorTheme: "Adwaita",
    cursorSize: 40,
    wallpaperMode: "image",
    wallpaperImage: "/tmp/custom.jpg",
    wallpaperFolder: "/tmp/walls",
    wallpaperCustom: true,
    wallpaperHtml: "/tmp/w.html",
    wallpaperUrl: "https://example.com/wallpaper",
    wallpaperHtmlScripts: true,
    wallpaperRecent: ["one", "two"],
  });
  center.open("appearance");
  const reset = host.querySelector<HTMLButtonElement>(".custom-reset-button");
  assert.ok(reset !== null, "appearance section should expose a reset section button");
  reset.click();

  const next = settings.get();
  assert.equal(next.themeMode, core.DEFAULT_SETTINGS.themeMode);
  assert.equal(next.accent, core.DEFAULT_SETTINGS.accent);
  assert.equal(next.animations, true);
  assert.deepEqual(next.customTheme, core.DEFAULT_SETTINGS.customTheme);
  assert.deepEqual(next.gradientOptions, core.DEFAULT_SETTINGS.gradientOptions);
  assert.equal(next.fontFamily, core.DEFAULT_SETTINGS.fontFamily);
  assert.equal(next.iconPack, core.DEFAULT_SETTINGS.iconPack);
  assert.equal(next.iconTheme, core.DEFAULT_SETTINGS.iconTheme);
  assert.equal(next.cursorTheme, core.DEFAULT_SETTINGS.cursorTheme);
  assert.equal(next.cursorSize, core.DEFAULT_SETTINGS.cursorSize);
  assert.equal(next.wallpaperMode, core.DEFAULT_SETTINGS.wallpaperMode);
  assert.equal(next.wallpaperImage, "");
  assert.equal(next.wallpaperFolder, core.DEFAULT_SETTINGS.wallpaperFolder);
  assert.equal(next.wallpaperCustom, false);
  assert.equal(next.wallpaperHtml, "");
  assert.equal(next.wallpaperUrl, "");
  assert.equal(next.wallpaperHtmlScripts, false);
  assert.deepEqual(next.wallpaperRecent, []);
  assert.equal(next.developerMode, true, "unrelated sections must stay untouched");
});

test("reset everything clears design libraries and external design storage", async () => {
  const { window, core, settings, host, center } = await setupCenter();
  settings.set({ developerMode: true, iplay2Enabled: false, fontFamily: "monospace", shellDesign: "macos" });
  const storageKeys = [
    "infinityos.domicile.design-parts.v1",
    "infinityos.domicile.inspector.presets.v1:domicile",
    "infinityos.domicile.inspector.v1:domicile",
    "infinityos.domicile.inspector.editor.v1:domicile",
    "infinityos.domicile.shaders.v1",
    "infinityos.domicile.widget-code.v1",
    "infinityos.domicile.constructor-themes.v1",
    "infinityos.domicile.shell-constructor.v1",
    "infinityos.domicile.shell-constructor.layouts.v1",
  ];
  for (const key of storageKeys) window.localStorage.setItem(key, "[]");
  center.open("advanced");
  const buttons = [...host.querySelectorAll<HTMLButtonElement>("button")];
  const resetAll = buttons.find((button) => button.textContent?.trim() === "Сбросить всё");
  assert.ok(resetAll !== undefined, "advanced section should expose reset everything");
  resetAll.click();
  await new Promise((resolve) => setTimeout(resolve, 0));

  const next = settings.get();
  assert.equal(next.iplay2Enabled, core.DEFAULT_SETTINGS.iplay2Enabled);
  assert.equal(next.developerMode, false);
  assert.equal(next.fontFamily, core.DEFAULT_SETTINGS.fontFamily);
  assert.equal(next.shellDesign, core.DEFAULT_SETTINGS.shellDesign);
  assert.equal(next.themeMode, core.DEFAULT_SETTINGS.themeMode);
  assert.deepEqual(next.pinned, core.DEFAULT_SETTINGS.pinned);
  for (const key of storageKeys) {
    assert.equal(window.localStorage.getItem(key), null, key);
  }
});
