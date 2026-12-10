import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import {
  DEFAULT_SETTINGS,
  DEFAULT_SHORTCUTS,
  normaliseSettings,
  SettingsStore,
} from "../src/core";

const key = "infinityos.domicile.settings.v2";

const storage = (): Storage => {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (name) => values.get(name) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (name) => {
      values.delete(name);
    },
    setItem: (name, value) => {
      values.set(name, value);
    },
  } as Storage;
};

test("new settings include the companion and keyboard additions", () => {
  globalThis.localStorage = storage();
  const store = new SettingsStore();
  const values = store.get();
  assert.equal(values.companionSpecies, "mix");
  assert.equal(values.companionCount, 8);
  assert.equal(values.shortcuts.layout, "Alt+Shift");
  assert.equal(values.wallpaperFolder, DEFAULT_SETTINGS.wallpaperFolder);
  assert.equal(values.dockScope, "all");
  assert.equal(values.win11MenuLeft, false);
  assert.equal(normaliseSettings({ win11MenuLeft: true }).win11MenuLeft, true);
  assert.equal(values.iplay2Enabled, true);
  assert.equal(values.inputFocusRing, false);
  assert.equal(normaliseSettings({ iplay2Enabled: false }).iplay2Enabled, false);
  assert.equal(normaliseSettings({ iplay2Enabled: true }).iplay2Enabled, true);
  assert.equal(DEFAULT_SETTINGS.iplay2Enabled, true);
  assert.equal(normaliseSettings({ inputFocusRing: true }).inputFocusRing, true);
});

test("Minimal apps start fullscreen but saved application rules win", () => {
  const defaults = normaliseSettings({}).appRules;
  for (const key of ["infinityhub", "infinity", "infinity-iplay2"]) {
    assert.equal(defaults[key]?.fullscreen, true, key);
  }

  const overridden = normaliseSettings({
    appRules: {
      infinityhub: { fullscreen: false },
      "infinity.desktop": { fullscreen: false },
      steam: { floating: true },
    },
  }).appRules;
  assert.equal(overridden.infinityhub?.fullscreen, false);
  assert.equal(overridden.infinity?.fullscreen, false);
  assert.equal(overridden["infinity-iplay2"]?.fullscreen, true);
  assert.equal(overridden.steam?.floating, true);
  assert.equal(overridden["infinity.desktop"], undefined);
});

test("a saved desktop-id rule merges into the default canonical key", () => {
  const rules = normaliseSettings({
    appRules: { "infinityhub.desktop": { fullscreen: false, floating: true } },
  }).appRules;
  assert.equal(rules.infinityhub?.fullscreen, false);
  assert.equal(rules.infinityhub?.floating, true);
  assert.equal(rules["infinityhub.desktop"], undefined);
});

test("panel material settings allow a fully transparent glass bar", () => {
  const values = normaliseSettings({
    panelOpacity: 0,
    panelLiquidGlass: true,
    panelSaturation: 1.7,
    panelBorder: false,
    panelShadowStrength: 55,
    panelHeight: 120,
    panelSideWidth: 500,
    panelBlur: 200,
    panelRadius: 80,
  });
  assert.equal(values.panelOpacity, 0);
  assert.equal(values.panelLiquidGlass, true);
  assert.equal(values.panelSaturation, 1.7);
  assert.equal(values.panelBorder, false);
  assert.equal(values.panelShadowStrength, 55);
  assert.equal(values.panelHeight, 96);
  assert.equal(values.panelSideWidth, 320);
  assert.equal(values.panelBlur, 80);
  assert.equal(values.panelRadius, 40);

  const clamped = normaliseSettings({
    panelOpacity: -1,
    panelSaturation: 9,
    panelShadowStrength: -20,
  });
  assert.equal(clamped.panelOpacity, 0);
  assert.equal(clamped.panelSaturation, 2);
  assert.equal(clamped.panelShadowStrength, 0);
  assert.equal(normaliseSettings({}).panelBorder, true);
  assert.equal(normaliseSettings({}).panelShowMacMenus, true);
  assert.equal(normaliseSettings({ panelShowMacMenus: false }).panelShowMacMenus, false);
});

test("popover layout settings normalise and clamp", () => {
  const values = normaliseSettings({
    popoverCustom: true,
    popoverPlacement: "top-right",
    popoverOffsetX: 40,
    popoverOffsetY: -24,
    popoverMaxWidth: 900,
    popoverMaxHeight: 760,
    popoverSaturation: 1.6,
    popoverAnimationDuration: 240,
  });
  assert.equal(values.popoverPlacement, "top-right");
  assert.equal(values.popoverOffsetX, 40);
  assert.equal(values.popoverOffsetY, -24);
  assert.equal(values.popoverMaxWidth, 900);
  assert.equal(values.popoverMaxHeight, 760);
  assert.equal(values.popoverSaturation, 1.6);
  assert.equal(values.popoverAnimationDuration, 240);
  const fallback = normaliseSettings({
    popoverPlacement: "nope",
    popoverOffsetX: 999,
    popoverSaturation: 9,
    popoverAnimationDuration: 10,
  });
  assert.equal(fallback.popoverPlacement, "anchored");
  assert.equal(fallback.popoverOffsetX, 200);
  assert.equal(fallback.popoverSaturation, 2);
  assert.equal(fallback.popoverAnimationDuration, 60);
});

test("shader effects normalise and the weak preset turns them off", async () => {
  assert.equal(DEFAULT_SETTINGS.shaderEffects, false);
  assert.equal(DEFAULT_SETTINGS.shaderOpenEffect, "dissolve");
  assert.equal(DEFAULT_SETTINGS.shaderCloseEffect, "smoke");
  assert.equal(DEFAULT_SETTINGS.shaderIntensity, 70);
  assert.equal(DEFAULT_SETTINGS.shaderFrost, false);
  assert.equal(DEFAULT_SETTINGS.shaderFrostEffect, "frost");
  assert.equal(DEFAULT_SETTINGS.shaderLiquidGlass, false);
  assert.equal(DEFAULT_SETTINGS.shaderOverviewDepth, false);
  assert.equal(DEFAULT_SETTINGS.shaderOverviewEffect, "depth-of-field");
  assert.equal(DEFAULT_SETTINGS.shaderThemeWipe, false);
  assert.equal(DEFAULT_SETTINGS.shaderThemeEffect, "theme-wipe");
  assert.equal(DEFAULT_SETTINGS.shaderWorkspaceEffect, "none");

  const values = normaliseSettings({
    shaderEffects: false,
    shaderOpenEffect: "smoke",
    shaderCloseEffect: "swarm",
    shaderIntensity: 140,
    shaderFrost: true,
    shaderFrostEffect: "custom-frosty",
    shaderLiquidGlass: true,
    shaderOverviewDepth: true,
    shaderOverviewEffect: "custom-bokeh",
    shaderThemeWipe: true,
    shaderThemeEffect: "custom-wipe",
    shaderWorkspaceEffect: "custom-slide",
  });
  assert.equal(values.shaderEffects, false);
  assert.equal(values.shaderOpenEffect, "smoke");
  assert.equal(values.shaderCloseEffect, "swarm");
  assert.equal(values.shaderIntensity, 100);
  assert.equal(values.shaderFrost, true);
  assert.equal(values.shaderFrostEffect, "custom-frosty");
  assert.equal(values.shaderLiquidGlass, true);
  assert.equal(values.shaderOverviewDepth, true);
  assert.equal(values.shaderOverviewEffect, "custom-bokeh");
  assert.equal(values.shaderThemeWipe, true);
  assert.equal(values.shaderThemeEffect, "custom-wipe");
  assert.equal(values.shaderWorkspaceEffect, "custom-slide");

  const fallback = normaliseSettings({
    shaderOpenEffect: "not-an-effect",
    shaderCloseEffect: "nope",
    shaderIntensity: -5,
  });
  assert.equal(fallback.shaderOpenEffect, DEFAULT_SETTINGS.shaderOpenEffect);
  assert.equal(fallback.shaderCloseEffect, DEFAULT_SETTINGS.shaderCloseEffect);
  assert.equal(fallback.shaderFrostEffect, "frost");
  assert.equal(fallback.shaderOverviewEffect, "depth-of-field");
  assert.equal(fallback.shaderThemeEffect, "theme-wipe");
  assert.equal(fallback.shaderWorkspaceEffect, "none");
  assert.equal(fallback.shaderIntensity, 0);

  const { liteValues } = await import("../src/performance-advisor");
  assert.equal(liteValues().shaderEffects, false);
});

test("the powerful preset turns shader effects on and the weak preset off", async () => {
  globalThis.localStorage = storage();
  const store = new SettingsStore();
  const { applyPerformancePresetSettings } = await import("../src/performance-advisor");
  applyPerformancePresetSettings(store, "powerful");
  assert.equal(store.get().shaderEffects, true);
  assert.equal(store.get().shaderIntensity, 85);
  applyPerformancePresetSettings(store, "weak");
  assert.equal(store.get().shaderEffects, false);
});

test("application rules keep launch, shortcut and integration options", () => {
  const values = normaliseSettings({
    appRules: {
      "firefox.desktop": {
        shortcut: "Ctrl+Alt+t",
        autostart: true,
        singleInstance: true,
        alwaysOnTop: true,
        pinned: true,
        hidden: true,
        skipTaskbar: true,
        command: "firefox --new-window",
        args: "--private-window",
        cwd: "/home/infinity",
        env: "MOZ_ENABLE_WAYLAND=1\nFONT=Big",
        floating: true,
        workspace: 3,
      },
      "*": { floating: true },
      broken: { shortcut: "not a chord!", autostart: "yes" },
    },
  });
  const rule = values.appRules["firefox.desktop"];
  assert.ok(rule);
  assert.equal(rule.shortcut, "Ctrl+Alt+t");
  assert.equal(rule.autostart, true);
  assert.equal(rule.singleInstance, true);
  assert.equal(rule.alwaysOnTop, true);
  assert.equal(rule.pinned, true);
  assert.equal(rule.hidden, true);
  assert.equal(rule.skipTaskbar, true);
  assert.equal(rule.command, "firefox --new-window");
  assert.equal(rule.args, "--private-window");
  assert.equal(rule.cwd, "/home/infinity");
  assert.equal(rule.env, "MOZ_ENABLE_WAYLAND=1\nFONT=Big");
  assert.equal(rule.floating, true);
  assert.equal(rule.workspace, 3);
  assert.deepEqual(values.appRules["*"], { floating: true });
  assert.equal(values.appRules.broken, undefined);
});

test("dockScope accepts every monitor and rejects unknown scopes", () => {
  assert.equal(normaliseSettings({ dockScope: "all" }).dockScope, "all");
  assert.equal(normaliseSettings({ dockScope: "active" }).dockScope, "active");
  assert.equal(normaliseSettings({ dockScope: "nope" }).dockScope, DEFAULT_SETTINGS.dockScope);
});

test("settings from the v1 key still load", () => {
  globalThis.localStorage = storage();
  globalThis.localStorage.setItem(
    "infinityos.domicile.settings.v1",
    JSON.stringify({ language: "en", themeMode: "light", companionCount: 4 }),
  );
  const store = new SettingsStore();
  const values = store.get();
  assert.equal(values.language, "en");
  assert.equal(values.themeMode, "light");
  assert.equal(values.companionCount, 4);
});

test("a corrupt settings blob falls back to defaults", () => {
  globalThis.localStorage = storage();
  globalThis.localStorage.setItem(key, "{not json");
  const store = new SettingsStore();
  assert.deepEqual(store.get(), { ...DEFAULT_SETTINGS });
});

test("saved settings are normalized and companion count is clamped", () => {
  globalThis.localStorage = storage();
  globalThis.localStorage.setItem(
    key,
    JSON.stringify({
      companionSpecies: "cat",
      companionCount: 99,
      companionEnabled: true,
      dockScope: "active",
      wallpaperFolder: "/home/infinity/Walls",
      wallpaperRecent: ["/home/infinity/Walls/a.jpg", 7, "/home/infinity/Walls/b.jpg"],
      shortcuts: { layout: "Alt+Shift+Shift_L" },
    }),
  );
  const store = new SettingsStore();
  const values = store.get();
  assert.equal(values.companionSpecies, "cat");
  assert.equal(values.companionCount, 16);
  assert.equal(values.companionEnabled, true);
  assert.equal(values.dockScope, "active");
  assert.equal(values.wallpaperFolder, "/home/infinity/Walls");
  assert.deepEqual(values.wallpaperRecent, [
    "/home/infinity/Walls/a.jpg",
    "/home/infinity/Walls/b.jpg",
  ]);
  assert.equal(values.shortcuts.layout, "Alt+Shift+Shift_L");
});

test("custom shader names survive settings normalization", () => {
  const values = normaliseSettings({
    shaderOpenEffect: "custom-moy-shader",
    shaderCloseEffect: "custom-missing",
  });
  assert.equal(values.shaderOpenEffect, "custom-moy-shader");
  assert.equal(values.shaderCloseEffect, "custom-missing");

  const invalid = normaliseSettings({
    shaderOpenEffect: "not a valid shader",
    shaderCloseEffect: "custom-",
  });
  assert.equal(invalid.shaderOpenEffect, "dissolve");
  assert.equal(invalid.shaderCloseEffect, "smoke");
});

test("workspace activation does not restore the previous workspace window", () => {
  const source = readFileSync(
    path.join(process.cwd(), "src", "shell.ts"),
    "utf8",
  );
  assert.match(source, /this\.closeWorkspaceOverview\(false\)/);
});

test("global shortcuts require a modifier", () => {
  const values = normaliseSettings({
    shortcuts: { launcher: "a", close: "Meta+q", screenshot: "Print" },
    appRules: {
      bad: { shortcut: "q" },
      good: { shortcut: "Ctrl+Alt+t" },
      print: { shortcut: "Shift+Print" },
    },
  });
  assert.equal(values.shortcuts.launcher, DEFAULT_SHORTCUTS.launcher);
  assert.equal(values.shortcuts.close, "Meta+q");
  assert.equal(values.shortcuts.screenshot, "Print");
  assert.equal(values.appRules.bad?.shortcut, undefined);
  assert.equal(values.appRules.good?.shortcut, "Ctrl+Alt+t");
  assert.equal(values.appRules.print?.shortcut, "Shift+Print");
});

test("custom theme background images survive normalization", () => {
  const image = `data:image/png;base64,${"A".repeat(3000)}`;
  const values = normaliseSettings({
    customTheme: { ...DEFAULT_SETTINGS.customTheme, backgroundImage: image },
  });
  assert.equal(values.customTheme.backgroundImage, image);
});
