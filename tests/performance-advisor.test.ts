import assert from "node:assert/strict";
import { test } from "node:test";
import { Window } from "happy-dom";

import {
  applyFullMode,
  applyLiteMode,
  applyPerformancePresetSettings,
  clearPerformanceCheck,
  evaluateHardware,
  isLiteMode,
  liteValues,
  PERFORMANCE_PRESETS,
  PerformanceAdvisor,
  readPerformanceCheck,
  readPerformancePreset,
  writePerformanceCheck,
  type HardwareProfile,
  type PerformanceCheck,
} from "../src/performance-advisor";
import { DEFAULT_SETTINGS, type Settings, type SettingsStore } from "../src/core";

type Store = SettingsStore & { values: Settings };

const profile = (overrides: Partial<HardwareProfile> = {}): HardwareProfile => ({
  memoryTotal: 8 * 1024 ** 3,
  memoryAvailable: 6 * 1024 ** 3,
  swapTotal: 0,
  cpus: 4,
  cpu: "Test CPU",
  virt: "",
  gpus: [{ card: "card0", vendor: "10de", device: "1234", driver: "nvidia" }],
  software: false,
  live: false,
  ...overrides,
});

test("the hardware advice is conservative", () => {
  assert.equal(evaluateHardware(profile()).level, "full");
  assert.equal(evaluateHardware(profile({ memoryTotal: 4 * 1024 ** 3 })).level, "lite");
  assert.equal(evaluateHardware(profile({ memoryTotal: 6 * 1024 ** 3 })).level, "full");
  assert.equal(evaluateHardware(profile({ cpus: 2 })).level, "lite");
  assert.equal(
    evaluateHardware(profile({ cpus: 4, software: true })).level,
    "lite",
    "software rendering alone should recommend lite at 8 GB / 4 cores",
  );
  assert.equal(
    evaluateHardware(profile({ cpus: 2, software: true })).level,
    "lite",
  );
  assert.equal(evaluateHardware(profile({ memoryTotal: 0, cpus: 0 })).level, "full");
});

test("lite mode changes only its keys and full mode restores them", () => {
  const window = new Window({ url: "https://infinityos.local/" });
  Object.defineProperty(globalThis, "localStorage", {
    value: window.localStorage,
    configurable: true,
    writable: true,
  });
  window.localStorage.clear();

  const store: Store = {
    values: {
      ...DEFAULT_SETTINGS,
      animations: true,
      reducedMotion: false,
      panelBlur: 22,
      panelLiquidGlass: true,
      workspaces: 6,
      overviewColumns: 3,
      customCss: "keep me",
    },
    get() {
      return this.values;
    },
    set(patch: Partial<Settings>) {
      this.values = { ...this.values, ...patch };
    },
  } as unknown as Store;

  applyLiteMode(store);
  assert.equal(isLiteMode(), true);
  assert.equal(store.values.animations, false);
  assert.equal(store.values.panelBlur, 0);
  assert.equal(store.values.panelLiquidGlass, false);
  assert.equal(store.values.workspaces, 3);
  assert.equal(store.values.customCss, "keep me");

  applyFullMode(store);
  assert.equal(isLiteMode(), false);
  assert.equal(store.values.animations, true);
  assert.equal(store.values.panelBlur, 22);
  assert.equal(store.values.panelLiquidGlass, true);
  assert.equal(store.values.workspaces, 6);
  assert.equal(store.values.customCss, "keep me");

  assert.equal(liteValues().workspaces, 3);
});

test("a completed check is stored once and can be cleared", () => {
  const window = new Window({ url: "https://infinityos.local/" });
  Object.defineProperty(globalThis, "localStorage", {
    value: window.localStorage,
    configurable: true,
    writable: true,
  });
  window.localStorage.clear();

  assert.equal(readPerformanceCheck(), null);
  const check: PerformanceCheck = {
    version: 1,
    checkedAt: 1234,
    decision: "lite",
    profile: profile(),
    advice: evaluateHardware(profile({ memoryTotal: 4 * 1024 ** 3 })),
  };
  writePerformanceCheck(check);
  const stored = readPerformanceCheck();
  assert.equal(stored?.decision, "lite");
  assert.equal(stored?.profile.cpus, 4);
  assert.equal(stored?.advice.level, "lite");
  clearPerformanceCheck();
  assert.equal(readPerformanceCheck(), null);
});

test("the advisor asks once and applies lite mode on a weak machine", async () => {
  const window = new Window({ url: "https://infinityos.local/" });
  Object.defineProperty(globalThis, "localStorage", {
    value: window.localStorage,
    configurable: true,
    writable: true,
  });
  window.localStorage.clear();

  const store: Store = {
    values: {
      ...DEFAULT_SETTINGS,
      animations: true,
      panelBlur: 22,
      workspaces: 6,
    },
    get() {
      return this.values;
    },
    set(patch: Partial<Settings>) {
      this.values = { ...this.values, ...patch };
    },
  } as unknown as Store;
  let prompts = 0;
  const advisor = new PerformanceAdvisor({
    settings: store,
    api: {
      async get() {
        return {
          ok: true,
          status: 200,
          value: {
            memory: { total: 4 * 1024 ** 3, available: 2 * 1024 ** 3, swap_total: 0 },
            cpus: 2,
            cpu: "Weak CPU",
            virt: "",
            gpus: [],
            software: true,
            live: false,
          },
          error: "",
        };
      },
    } as never,
    modal: {
      async confirm() {
        prompts += 1;
        return true;
      },
    },
    lang: () => "en",
  });

  await advisor.checkNow();
  assert.equal(prompts, 1);
  assert.equal(isLiteMode(), true);
  assert.equal(store.values.animations, false);
  assert.equal(readPerformanceCheck()?.decision, "lite");

  await advisor.checkOnce();
  assert.equal(prompts, 1, "the one-shot check must not ask again");
});

test("the three performance presets change only performance keys", () => {
  const window = new Window({ url: "https://infinityos.local/" });
  Object.defineProperty(globalThis, "localStorage", {
    value: window.localStorage,
    configurable: true,
    writable: true,
  });
  window.localStorage.clear();

  const store: Store = {
    values: {
      ...DEFAULT_SETTINGS,
      customCss: "keep me",
      dockEqualizer: true,
      panelLiquidGlass: true,
    },
    get() {
      return this.values;
    },
    set(patch: Partial<Settings>) {
      this.values = { ...this.values, ...patch };
    },
  } as unknown as Store;

  assert.equal(PERFORMANCE_PRESETS.length, 3);
  applyPerformancePresetSettings(store, "weak");
  assert.equal(readPerformancePreset(), "weak");
  assert.equal(store.values.animations, false);
  assert.equal(store.values.panelBlur, 0);
  assert.equal(store.values.panelLiquidGlass, false);
  assert.equal(store.values.workspaces, 2);
  assert.equal(store.values.customCss, "keep me");

  applyPerformancePresetSettings(store, "balanced");
  assert.equal(readPerformancePreset(), "balanced");
  assert.equal(store.values.animations, true);
  assert.equal(store.values.panelBlur, 12);
  assert.equal(store.values.workspaces, 4);
  assert.equal(store.values.customCss, "keep me");

  applyPerformancePresetSettings(store, "powerful");
  assert.equal(readPerformancePreset(), "powerful");
  assert.equal(store.values.animations, true);
  assert.equal(store.values.dockEqualizer, true);
  assert.equal(store.values.panelLiquidGlass, true);
  assert.equal(store.values.workspaces, 6);
  assert.equal(store.values.customCss, "keep me");
});

test("a preset also applies zram, power and sysctl through the backend", async () => {
  const window = new Window({ url: "https://infinityos.local/" });
  Object.defineProperty(globalThis, "localStorage", {
    value: window.localStorage,
    configurable: true,
    writable: true,
  });
  window.localStorage.clear();

  const store: Store = {
    values: { ...DEFAULT_SETTINGS },
    get() {
      return this.values;
    },
    set(patch: Partial<Settings>) {
      this.values = { ...this.values, ...patch };
    },
  } as unknown as Store;
  writePerformanceCheck({
    version: 1,
    checkedAt: Date.now(),
    decision: "lite",
    profile: profile({ memoryTotal: 4 * 1024 ** 3, cpus: 2, software: true }),
    advice: evaluateHardware(profile({ memoryTotal: 4 * 1024 ** 3, cpus: 2, software: true })),
  });
  const calls: { path: string; body: Record<string, unknown> }[] = [];
  const advisor = new PerformanceAdvisor({
    settings: store,
    api: {
      async get() {
        throw new Error("hardware should come from the stored check");
      },
      async post(path: string, body: Record<string, unknown>) {
        calls.push({ path, body });
        return { ok: true, status: 200, value: {}, error: "" };
      },
    } as never,
    modal: {
      async confirm() {
        return true;
      },
    },
    lang: () => "en",
  });

  const result = await advisor.setPreset("weak");
  assert.equal(result.errors.length, 0);
  assert.equal(result.system.length, 7);
  assert.deepEqual(
    calls.find((entry) => entry.path === "/api/optimizer/zram")?.body,
    { size_mb: 2048, algorithm: "zstd" },
  );
  assert.deepEqual(
    calls.find((entry) => entry.path === "/api/optimizer/preset")?.body,
    { mode: "weak", preset: "weak" },
  );
  assert.deepEqual(
    calls.find((entry) => entry.path === "/docker/api/config")?.body,
    { autostart_daemon: false, auto_start_containers: false },
  );
  assert.deepEqual(
    calls.find((entry) => entry.path === "/api/optimizer/profile")?.body,
    { profile: "battery" },
  );
  assert.deepEqual(
    calls.find((entry) => entry.path === "/api/optimizer/power")?.body,
    { profile: "power-saver" },
  );
});
