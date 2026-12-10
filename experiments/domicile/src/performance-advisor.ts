import {
  DEFAULT_SETTINGS,
  type Settings,
  type SettingsStore,
} from "./core";
import type { ModalOptions } from "./modal";
import { ShellApi } from "./shell-api";

/** Facts about the machine, as `/api/system/hardware` reports them. */
export type HardwareProfile = {
  memoryTotal: number;
  memoryAvailable: number;
  swapTotal: number;
  cpus: number;
  cpu: string;
  virt: string;
  gpus: {
    card: string;
    vendor: string;
    device: string;
    driver: string;
  }[];
  software: boolean;
  live: boolean;
};

export type AdviceReason =
  | "ram-4"
  | "ram-6"
  | "ram-8"
  | "cpu-2"
  | "cpu-3"
  | "software"
  | "no-gpu";

export type PerformanceAdvice = {
  level: "lite" | "full";
  score: number;
  reasons: AdviceReason[];
};

export type PerformanceCheck = {
  version: 1;
  checkedAt: number;
  decision: "lite" | "full";
  profile: HardwareProfile;
  advice: PerformanceAdvice;
};

const CHECK_KEY = "infinityos.performance.check.v1";
const MODE_KEY = "infinityos.performance.mode.v1";
const PRESET_KEY = "infinityos.performance.preset.v1";
const BACKUP_KEY = "infinityos.performance.backup.v1";

export const PERFORMANCE_PRESETS = [
  {
    id: "weak",
    ru: "Слабый ПК",
    en: "Low-end PC",
    ruHint: "Минимум эффектов, 2 рабочих стола, zram 50% ОЗУ, экономия CPU и GPU.",
    enHint: "Minimal effects, 2 workspaces, zram at 50% RAM, CPU/GPU savings.",
  },
  {
    id: "balanced",
    ru: "Средний ПК",
    en: "Balanced PC",
    ruHint: "Умеренные размытие и анимации, 4 рабочих стола, zram 25% ОЗУ.",
    enHint: "Moderate blur and animations, 4 workspaces, zram at 25% RAM.",
  },
  {
    id: "powerful",
    ru: "Мощный ПК",
    en: "High-end PC",
    ruHint: "Полные эффекты, 6 рабочих столов, performance-профиль CPU и zram.",
    enHint: "Full effects, 6 workspaces, CPU performance profile and zram.",
  },
] as const;

export type PerformancePreset = (typeof PERFORMANCE_PRESETS)[number]["id"];

export type PerformancePresetResult = {
  preset: PerformancePreset;
  profile: HardwareProfile | null;
  system: string[];
  errors: string[];
};

const LITE_KEYS = [
  "animations",
  "reducedMotion",
  "panelBlur",
  "panelLiquidGlass",
  "panelShadow",
  "windowBlur",
  "windowShadow",
  "launcherBlur",
  "inactiveBlur",
  "inactiveDesaturate",
  "wallpaperAnimated",
  "dockMagnify",
  "dockEqualizer",
  "windowAnimationDuration",
  "shaderEffects",
  "shaderIntensity",
  "cursorEffect",
  "workspaces",
  "overviewColumns",
] as const;

type LiteKey = (typeof LITE_KEYS)[number];
type LiteValues = Pick<Settings, LiteKey>;

/** The values the lite mode changes. Everything else stays as the user set it. */
export const liteValues = (): LiteValues => ({
  animations: false,
  reducedMotion: true,
  panelBlur: 0,
  panelLiquidGlass: false,
  panelShadow: false,
  windowBlur: 0,
  windowShadow: false,
  launcherBlur: 0,
  inactiveBlur: 0,
  inactiveDesaturate: 0,
  wallpaperAnimated: false,
  dockMagnify: false,
  dockEqualizer: false,
  windowAnimationDuration: 120,
  shaderEffects: false,
  shaderIntensity: 45,
  cursorEffect: "none",
  workspaces: 3,
  overviewColumns: 2,
});

const fullValues = (): LiteValues => {
  const values = {} as Record<LiteKey, unknown>;
  for (const key of LITE_KEYS) values[key] = DEFAULT_SETTINGS[key];
  return values as LiteValues;
};

const presetValues = (preset: PerformancePreset): Partial<Settings> => {
  if (preset === "weak") {
    return {
      ...liteValues(),
      workspaces: 2,
      overviewColumns: 2,
    };
  }
  if (preset === "balanced") {
    return {
      animations: true,
      reducedMotion: false,
      panelBlur: 12,
      panelShadow: true,
      windowBlur: 10,
      windowShadow: true,
      launcherBlur: 16,
      inactiveBlur: 0,
      inactiveDesaturate: 0,
      wallpaperAnimated: false,
      dockMagnify: true,
      dockEqualizer: false,
      windowAnimationDuration: 200,
      shaderEffects: false,
      cursorEffect: "none",
      workspaces: 4,
      overviewColumns: 3,
    };
  }
  return {
    animations: true,
    reducedMotion: false,
    wallpaperAnimated: true,
    dockMagnify: true,
    dockEqualizer: true,
    shaderEffects: true,
    shaderIntensity: 85,
    windowAnimationDuration: DEFAULT_SETTINGS.windowAnimationDuration,
    workspaces: 6,
    overviewColumns: 3,
  };
};

const asRecord = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const asNumber = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) ? value : 0;

const asText = (value: unknown): string => (typeof value === "string" ? value : "");

/**
 * A conservative score. A normal 8 GB / 4-core machine stays on the full look;
 * only a clearly small machine, a very low core count, or a software-rendered
 * machine gets the lite suggestion.
 */
export const evaluateHardware = (profile: HardwareProfile): PerformanceAdvice => {
  let score = 0;
  const reasons: AdviceReason[] = [];
  const ramGb = profile.memoryTotal / 1024 ** 3;
  if (ramGb > 0 && ramGb < 4) {
    score += 4;
    reasons.push("ram-4");
  } else if (ramGb > 0 && ramGb < 6) {
    score += 3;
    reasons.push("ram-6");
  } else if (ramGb > 0 && ramGb < 8) {
    score += 1;
    reasons.push("ram-8");
  }
  if (profile.cpus > 0 && profile.cpus <= 2) {
    score += 3;
    reasons.push("cpu-2");
  } else if (profile.cpus === 3) {
    score += 1;
    reasons.push("cpu-3");
  }
  if (profile.software) {
    // Software compositing alone is enough to recommend lite: the full blur,
    // shadows and animations are unusable at 1080p and up on llvmpipe.
    score += 3;
    reasons.push("software");
  } else if (profile.gpus.length === 0) {
    score += 1;
    reasons.push("no-gpu");
  }
  return { level: score >= 3 ? "lite" : "full", score, reasons };
};

export const readPerformanceCheck = (): PerformanceCheck | null => {
  try {
    const raw = localStorage.getItem(CHECK_KEY);
    if (raw === null || raw.trim() === "") return null;
    const parsed = JSON.parse(raw) as unknown;
    const row = asRecord(parsed);
    if (row.version !== 1) return null;
    if (row.decision !== "lite" && row.decision !== "full") return null;
    const decision = row.decision;
    const profile = asRecord(row.profile);
    const advice = asRecord(row.advice);
    if (advice.level !== "lite" && advice.level !== "full") return null;
    const level = advice.level;
    return {
      version: 1,
      checkedAt: asNumber(row.checkedAt),
      decision,
      profile: {
        memoryTotal: asNumber(profile.memoryTotal),
        memoryAvailable: asNumber(profile.memoryAvailable),
        swapTotal: asNumber(profile.swapTotal),
        cpus: asNumber(profile.cpus),
        cpu: asText(profile.cpu),
        virt: asText(profile.virt),
        gpus: Array.isArray(profile.gpus)
          ? profile.gpus.map((item) => {
              const gpu = asRecord(item);
              return {
                card: asText(gpu.card),
                vendor: asText(gpu.vendor),
                device: asText(gpu.device),
                driver: asText(gpu.driver),
              };
            })
          : [],
        software: profile.software === true,
        live: profile.live === true,
      },
      advice: {
        level,
        score: asNumber(advice.score),
        reasons: Array.isArray(advice.reasons)
          ? advice.reasons.filter(
              (item): item is AdviceReason =>
                item === "ram-4" || item === "ram-6" || item === "ram-8" ||
                item === "cpu-2" || item === "cpu-3" ||
                item === "software" || item === "no-gpu",
            )
          : [],
      },
    };
  } catch {
    return null;
  }
};

export const writePerformanceCheck = (check: PerformanceCheck): void => {
  try {
    localStorage.setItem(CHECK_KEY, JSON.stringify(check));
  } catch {
    // A read-only profile still gets the prompt; it just repeats next login.
  }
};

export const clearPerformanceCheck = (): void => {
  try {
    localStorage.removeItem(CHECK_KEY);
  } catch {
    // Nothing to clear.
  }
};

export const isLiteMode = (): boolean => {
  try {
    return localStorage.getItem(MODE_KEY) === "lite";
  } catch {
    return false;
  }
};

export const readPerformancePreset = (): PerformancePreset | null => {
  try {
    const value = localStorage.getItem(PRESET_KEY);
    if (value === "weak" || value === "balanced" || value === "powerful") return value;
    return isLiteMode() ? "weak" : null;
  } catch {
    return null;
  }
};

/** Enable the lite look, keeping a one-time snapshot of the values it changes. */
export const applyLiteMode = (settings: SettingsStore): void => {
  if (!isLiteMode()) {
    try {
      if (localStorage.getItem(BACKUP_KEY) === null) {
        const current = settings.get();
        const values = {} as Record<LiteKey, unknown>;
        for (const key of LITE_KEYS) values[key] = current[key];
        localStorage.setItem(BACKUP_KEY, JSON.stringify({ version: 1, values }));
      }
    } catch {
      // Without a snapshot, full mode still returns the shipped defaults.
    }
  }
  settings.set(liteValues());
  try {
    localStorage.setItem(MODE_KEY, "lite");
    localStorage.setItem(PRESET_KEY, "weak");
  } catch {
    // The live session still has the lite values.
  }
};

/** Restore the settings from before lite mode was enabled. */
export const applyFullMode = (settings: SettingsStore): void => {
  let values = fullValues();
  try {
    const raw = localStorage.getItem(BACKUP_KEY);
    if (raw !== null) {
      const parsed = asRecord(JSON.parse(raw));
      const backup = asRecord(parsed.values);
      const restored = {} as Record<LiteKey, unknown>;
      for (const key of LITE_KEYS) {
        restored[key] = key in backup ? backup[key] : DEFAULT_SETTINGS[key];
      }
      values = restored as LiteValues;
    }
  } catch {
    values = fullValues();
  }
  settings.set(values);
  try {
    localStorage.removeItem(MODE_KEY);
    localStorage.removeItem(BACKUP_KEY);
    localStorage.removeItem(PRESET_KEY);
  } catch {
    // Nothing else to do.
  }
};

/** Apply the shell part of a preset and remember the choice. */
export const applyPerformancePresetSettings = (
  settings: SettingsStore,
  preset: PerformancePreset,
): void => {
  if (preset === "weak") applyLiteMode(settings);
  else if (isLiteMode()) applyFullMode(settings);
  settings.set(presetValues(preset));
  try {
    localStorage.setItem(PRESET_KEY, preset);
  } catch {
    // The live session still has the preset values.
  }
};

/** Read `/api/system/hardware`, tolerating an older backend. */
export const detectHardware = async (api: ShellApi): Promise<HardwareProfile | null> => {
  const response = await api
    .get<Record<string, unknown>>("/api/system/hardware")
    .catch(() => null);
  if (response === null || !response.ok || response.value === null) return null;
  const value = asRecord(response.value);
  const memory = asRecord(value.memory);
  const generated = {
    memoryTotal: asNumber(memory.total),
    memoryAvailable: asNumber(memory.available),
    swapTotal: asNumber(memory.swap_total),
    cpus: asNumber(value.cpus),
    cpu: asText(value.cpu),
    virt: asText(value.virt),
    gpus: Array.isArray(value.gpus)
      ? value.gpus.map((item) => {
          const gpu = asRecord(item);
          return {
            card: asText(gpu.card),
            vendor: asText(gpu.vendor),
            device: asText(gpu.device),
            driver: asText(gpu.driver),
          };
        })
      : [],
    software: value.software === true,
    live: value.live === true,
  };
  if (generated.memoryTotal <= 0 && generated.cpus <= 0) return null;
  return generated;
};

type AdvisorOptions = {
  settings: SettingsStore;
  api: ShellApi;
  modal: {
    confirm(options: ModalOptions): Promise<boolean>;
  };
  lang: () => "ru" | "en";
  notify?: (message: string) => void;
  isLocked?: () => boolean;
};

const formatGb = (bytes: number): string => (bytes / 1024 ** 3).toFixed(1);

/**
 * One-shot hardware check with an opt-in lite mode. The result is stored in
 * localStorage so a normal login never asks again; Settings can run it again.
 */
export class PerformanceAdvisor {
  private readonly options: AdvisorOptions;
  private busy = false;
  private detectionRetries = 0;
  private disposed = false;
  private readonly timers = new Set<number>();

  constructor(options: AdvisorOptions) {
    this.options = options;
  }

  /** Call once after the desktop is up. */
  scheduleFirstRun(delayMs = 3500): void {
    if (this.disposed || readPerformanceCheck() !== null || isLiteMode()) return;
    this.schedule(() => void this.checkOnce(), Math.max(0, delayMs));
  }

  /** Cancel the first-run timer and every retry chain. */
  destroy(): void {
    this.disposed = true;
    for (const timer of this.timers) window.clearTimeout(timer);
    this.timers.clear();
    this.busy = false;
  }

  private schedule(callback: () => void, delayMs: number): void {
    if (this.disposed) return;
    const timer = window.setTimeout(() => {
      this.timers.delete(timer);
      if (this.disposed) return;
      callback();
    }, Math.max(0, delayMs));
    this.timers.add(timer);
  }

  mode(): "lite" | "full" {
    return isLiteMode() ? "lite" : "full";
  }

  setMode(mode: "lite" | "full"): void {
    if (mode === "lite") applyLiteMode(this.options.settings);
    else applyFullMode(this.options.settings);
  }

  preset(): PerformancePreset | null {
    return readPerformancePreset();
  }

  /**
   * Apply the desktop values and the matching system tuning. The shell values
   * are applied even when the backend is unavailable; system failures are
   * returned so Settings can show exactly what was skipped.
   */
  async setPreset(preset: PerformancePreset): Promise<PerformancePresetResult> {
    const previous = readPerformancePreset();
    applyPerformancePresetSettings(this.options.settings, preset);
    const profile = this.lastCheck()?.profile ?? await detectHardware(this.options.api);
    const system: string[] = [];
    const errors: string[] = [];
    const call = async (
      path: string,
      body: Record<string, unknown>,
      label: string,
      timeoutSeconds = 30,
    ): Promise<void> => {
      try {
        const response = await this.options.api.post(path, body, { timeoutSeconds });
        if (response.ok) system.push(label);
        else errors.push(`${label}: ${response.error}`);
      } catch (error) {
        errors.push(`${label}: ${error instanceof Error ? error.message : String(error)}`);
      }
    };

    const ramMb = profile !== null && profile.memoryTotal > 0
      ? profile.memoryTotal / 1024 / 1024
      : 8192;
    const factor = preset === "weak" ? 0.5 : 0.25;
    const minimum = preset === "powerful" ? 4096 : 2048;
    const maximum = preset === "weak" ? 16384 : 8192;
    const zramMb = Math.min(maximum, Math.max(minimum, Math.round((ramMb * factor) / 256) * 256));
    const sysctlProfile = preset === "weak" ? "battery" : preset === "balanced" ? "desktop" : "gaming";
    const powerProfile = preset === "weak" ? "power-saver" : preset === "balanced" ? "balanced" : "performance";

    const calls = [
      call("/api/optimizer/zram", { size_mb: zramMb, algorithm: "zstd" }, `zram ${zramMb} MB`, 90),
      call("/api/optimizer/profile", { profile: sysctlProfile }, `sysctl ${sysctlProfile}`),
      call("/api/optimizer/power", { profile: powerProfile }, `power ${powerProfile}`),
      call("/api/optimizer/service", { unit: "ananicy-cpp.service", action: "start" }, "ananicy-cpp"),
      call("/api/optimizer/service", { unit: "systemd-oomd.service", action: "start" }, "systemd-oomd"),
    ];
    // Remember the exact preset even when no optional service changes.  The
    // backend uses it to block Game Mode on weak hardware.  Only the weak
    // preset removes optional desktop services; restore them when leaving it,
    // but do not re-enable a service the user turned off while already on
    // balanced/powerful.
    calls.push(call(
      "/api/optimizer/preset",
      {
        mode: preset === "weak" ? "weak" : previous === "weak" ? "full" : "",
        preset,
      },
      this.t("профиль служб", "service profile"),
      120,
    ));
    if (preset === "weak") {
      calls.push(call(
        "/docker/api/config",
        { autostart_daemon: false, auto_start_containers: false },
        this.t("контейнеры по требованию", "containers on demand"),
      ));
    }
    await Promise.all(calls);
    return { preset, profile, system, errors };
  }

  lastCheck(): PerformanceCheck | null {
    return readPerformanceCheck();
  }

  /** Automatic path: never repeats and never asks a strong machine. */
  async checkOnce(): Promise<void> {
    if (this.disposed || readPerformanceCheck() !== null || isLiteMode()) return;
    await this.run(false);
  }

  /** Settings button: always probes again and reports the result. */
  async checkNow(): Promise<void> {
    if (this.disposed) return;
    await this.run(true);
  }

  private t(ru: string, en: string): string {
    return this.options.lang() === "ru" ? ru : en;
  }

  describe(profile: HardwareProfile, advice: PerformanceAdvice): string[] {
    const ru = this.options.lang() === "ru";
    const lines: string[] = [];
    for (const reason of advice.reasons) {
      switch (reason) {
        case "ram-4":
          lines.push(ru
            ? `ОЗУ ${formatGb(profile.memoryTotal)} ГБ — меньше 4 ГБ`
            : `${formatGb(profile.memoryTotal)} GB RAM — under 4 GB`);
          break;
        case "ram-6":
          lines.push(ru
            ? `ОЗУ ${formatGb(profile.memoryTotal)} ГБ — меньше 6 ГБ`
            : `${formatGb(profile.memoryTotal)} GB RAM — under 6 GB`);
          break;
        case "ram-8":
          lines.push(ru
            ? `ОЗУ ${formatGb(profile.memoryTotal)} ГБ — меньше 8 ГБ`
            : `${formatGb(profile.memoryTotal)} GB RAM — under 8 GB`);
          break;
        case "cpu-2":
          lines.push(ru
            ? `${profile.cpus} ядра — мало для тяжёлых эффектов`
            : `${profile.cpus} CPU cores — little headroom for effects`);
          break;
        case "cpu-3":
          lines.push(ru
            ? `${profile.cpus} ядра — средний запас`
            : `${profile.cpus} CPU cores — moderate headroom`);
          break;
        case "software":
          lines.push(ru
            ? "нет аппаратного ускорения — интерфейс рисуется CPU"
            : "no hardware acceleration — the desktop is drawn on the CPU");
          break;
        case "no-gpu":
          lines.push(ru ? "GPU не обнаружен" : "no GPU detected");
          break;
      }
    }
    return lines;
  }

  private async run(force: boolean): Promise<void> {
    if (this.disposed || this.busy) return;
    if (this.options.isLocked?.() === true) return;
    this.busy = true;
    try {
      const profile = await detectHardware(this.options.api);
      if (this.disposed) return;
      if (profile === null) {
        if (!force && this.detectionRetries < 3) {
          this.detectionRetries += 1;
          this.schedule(() => void this.checkOnce(), 8000);
        }
        if (force) {
          this.options.notify?.(this.t(
            "Не удалось определить оборудование",
            "Could not detect the hardware",
          ));
        }
        return;
      }
      this.detectionRetries = 0;
      const advice = evaluateHardware(profile);
      const check: PerformanceCheck = {
        version: 1,
        checkedAt: Date.now(),
        decision: advice.level,
        profile,
        advice,
      };
      if (advice.level === "full") {
        writePerformanceCheck(check);
        if (force) {
          this.options.notify?.(this.t(
            "ПК подходит для полного режима",
            "This PC is fine for the full mode",
          ));
        }
        return;
      }
      if (isLiteMode()) {
        writePerformanceCheck(check);
        if (force) {
          this.options.notify?.(this.t(
            "Облегчённый режим уже включён",
            "Lite mode is already on",
          ));
        }
        return;
      }
      const reasons = this.describe(profile, advice);
      const yes = await this.options.modal.confirm({
        title: this.t("Похоже, ПК не самый быстрый", "This PC looks modest"),
        message: this.t(
          "Облегчённый режим отключит размытие и анимации, оставит 3 рабочих стола и ускорит отклик. Включить его?",
          "Lite mode turns off blur and animations, keeps 3 workspaces and makes the desktop feel faster. Enable it?",
        ),
        detail: [
          ...reasons,
          this.t(
            "Это разовая проверка. Режим можно изменить в Настройках → Система → Производительность.",
            "This is a one-time check. You can change the mode in Settings → System → Performance.",
          ),
        ].join("\n"),
        confirmText: this.t("Включить облегчённый режим", "Enable lite mode"),
        cancelText: this.t("Оставить полный", "Keep full mode"),
        danger: false,
      });
      if (this.disposed) return;
      check.decision = yes ? "lite" : "full";
      writePerformanceCheck(check);
      if (yes) {
        applyLiteMode(this.options.settings);
        this.options.notify?.(this.t(
          "Облегчённый режим включён",
          "Lite mode enabled",
        ));
      }
    } finally {
      this.busy = false;
    }
  }
}
